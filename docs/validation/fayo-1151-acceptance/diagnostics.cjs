'use strict';
const {fixture,start,page,wait,write,mono}=require('./app.cjs');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const engine=process.argv[2]||'chromium', results=[],file='timings/diagnostics-'+engine+'.json';
(async()=>{
 const x=await fixture();let b;
 try{
  b=await start(engine);
  const html=x.tmp+'/public/nova/tianshu.html',original=fs.readFileSync(html);
  const patch=path.join(__dirname,'diagnostics.patch');
  cp.execFileSync('patch',['--batch','--forward','-p2','-i',patch],{cwd:x.tmp});
  const patched=fs.readFileSync(html);
  for(const [i,lag] of [2000,2000,2000,0,-1,...(engine==='chromium'?[16000]:[])].entries()){
   for(const testPatch of (i%2?[true,false]:[false,true])){
    fs.writeFileSync(html,testPatch?patched:original);
    const a=await page(x,b,390,'light',{intercept:async(r,u)=>{
     if(u.pathname!=='/api/diag')return false;
     if(lag===-1)await r.fulfill({status:503,json:{ok:false,error:'隔离故障'}});
     else{await wait(lag);await r.continue().catch(()=>{})}
     return true;
    }});
    try{
     a.p.setDefaultTimeout(32000);
     await x.publish({base:3290+i});
     const t=await a.open();
     const initial=await a.p.locator('#detectStamp').textContent();
     const start=mono();
     if(testPatch)await a.p.waitForFunction(()=>!document.querySelector('#runAllDetect').disabled&&document.querySelector('#detectList').children.length>0);
     const diag=await a.p.locator('#detectStamp').textContent();
     const list=await a.p.locator('#detectList .detect-item').count();
     const requests=a.hits.filter(h=>h.path==='/api/diag').length;
     const state=t.http.find(h=>h[0]==='/api/state')?.[3];
     const sample={testPatch,lag,index:t.firstIndex,firstAction:t.interactive,stateEnd:state,waitAfterState:t.firstIndex?t.firstIndex-state:null,initial,diag,list,requests,additionalWait:mono()-start,errors:a.errors,blocked:a.blocked};
     results.push(sample);write(file,results);
     console.log(engine,i,lag,testPatch,t.firstIndex,sample.waitAfterState,initial,diag,list,requests,a.errors.length);
     assert.ok(list);assert.equal(requests,1);assert.deepEqual(a.blocked,[]);assert.deepEqual(a.errors,[]);
    }finally{await a.close()}
   }
  }
 }finally{await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
