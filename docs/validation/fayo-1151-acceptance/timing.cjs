'use strict';
const {fixture,start,page,mono,wait,stats,write}=require('./app.cjs');
const assert=require('node:assert/strict');
const engine=process.argv[2]||'chromium',kind=process.argv[3]||'cold';
const out='timings/'+kind+'-'+engine+'.json';
async function cold(b,x,results){
 const variants=Array(7).fill(0);
 for(const width of [390,1280]){
  for(const [i,lag] of variants.entries()){
   if(process.argv.includes('--resume')&&results.filter(e=>e.width===width).length>i)continue;
   const a=await page(x,b,width,i%2?'light':'dark',{intercept:async(r,u)=>{
    if(lag&&u.pathname==='/api/diag'){await wait(lag);await r.continue();return true}
   }});
   try{
    await x.publish({base:3250+i});
    const time=await a.open();
    await a.p.locator('#refreshCapsule').click();
    const drawer=a.p.locator('#refreshDrawer.open');
    const firstClick=await drawer.waitFor({timeout:1200}).then(()=>true,()=>false);
    if(!firstClick)await a.p.locator('#refreshCapsule').click();
    const opened=await drawer.waitFor({timeout:1200}).then(()=>true,()=>false);
    const index=await a.p.locator('#indexRow .vl').first().textContent();
    const end=k=>time.http.find(t=>t[0]===k)?.[3]??null;
    const stateMs=end('/api/state'),diagMs=end('/api/diag');
    const sample={width,firstClick,opened,lag,index,...time,afterState:time.firstIndex&&stateMs?time.firstIndex-stateMs:null,diagMs,blocked:a.blocked,errors:a.errors};
    results.push(sample);write(out,results);
    console.log(engine,width,i,lag,index,time.modules,time.http.length,stateMs,diagMs,time.firstIndex,sample.afterState);
    assert.equal(+index.replaceAll(',',''),3250+i);
   }finally{await a.close()}
  }
 }
}
async function updates(b,x,results){
 for(const width of [390,1280]){
  const a=await page(x,b,width,'dark');
  try{
   await x.publish();await a.open();
   const p=a.p;
   await p.evaluate(()=>{
    const el=document.querySelector('#indexRow');
    window.changes=[];
    new MutationObserver(()=>{const v=el.querySelector('.vl')?.textContent;if(v&&window.changes.at(-1)?.[0]!==v)requestAnimationFrame(()=>window.changes.push([v,performance.now()]))}).observe(el,{subtree:true,characterData:true,childList:true});
   });
   const get=()=>p.evaluate(()=>document.querySelector('#indexRow .vl')?.textContent);
   for(const [i,phase] of [150,4100,2300,900,3500,4500,1100,2900,500,3200].entries()){
    if(process.argv.includes("--resume")&&results.some(r=>r.width===width&&r.base===3300+i))continue;
    await wait(phase);
    const base=3300+i,start=a.hits.length;
    const {at,sourceAgeAtAck}=await x.publish({base});
    const old=await get();
    let failure=null;
    try{await p.waitForFunction(base=>window.changes.some(([v])=>Number(v.replaceAll(',',''))===base),base,{timeout:11900})}
    catch(e){failure=e.name}
    const elapsed=mono()-at;
    const hit=a.hits.slice(start).find(t=>t.path==='/api/state');
    const timing=await p.evaluate(base=>{
     const frame=window.changes.find(([v])=>Number(v.replaceAll(',',''))===base)?.[1];
     const last=performance.getEntriesByType('resource').filter(e=>e.name.endsWith('/api/state')&&e.responseEnd<=frame).at(-1);
     if(!last)return null;
     return {requestToEnd:Math.round(last.duration),endToFrame:Math.round(frame-last.responseEnd)};
    },base);
    results.push({width,phase,base,old,current:await get(),sourceAgeAtAck,elapsed,ackToStateRequest:hit?hit.t-at:null,timing,failure,errors:a.errors.slice(),blocked:a.blocked.slice()});
    write(out,results);
    console.log(engine,width,i,phase,elapsed,hit?.t-at,failure,JSON.stringify(timing));
    if(failure&&i>0&&results.at(-2)?.failure)break;
   }
  }finally{await a.close()}
 }
}
(async()=>{
 const x=await fixture();let b;
 try{b=await start(engine);const rows=process.argv.includes('--resume')?require('./'+out):[];
  await (kind==='cold'?cold:updates)(b,x,rows);
  for(const w of [390,1280])console.log(w,stats(rows.filter(r=>r.width===w&&!r.lag&&!r.failure).map(r=>r.elapsed??r.firstIndex)))
 }finally{await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
