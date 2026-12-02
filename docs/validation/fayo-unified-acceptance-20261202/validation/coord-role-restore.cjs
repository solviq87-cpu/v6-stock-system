'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require(path.resolve('V6_BO/tests/helpers/v6-studio-fixture'));
const sentinel='isolated-ui-role-state-marker';
const fields=['myrules','signals','nextplan','yierList','lianbanList','systemReadiness','dashboard'];
const observer=`
window.__qaLogoutCallbacks=[];
window.__qaWatchLogout=()=>{
 const reader=channelReader;
 if(!reader)throw Error('missing editor channel subscription');
 reader.subscribe(()=>{
  if(reader.snapshot().reason==='会话已结束'){
   window.__qaLogoutCallbacks.push({role,statePresent:state!==null});
  }
 },sessionController.signal);
};
window.__qaRoleEvidence=()=>({
 role,stateRole:state?.sessionRole||null,statePresent:state!==null,viewportStarts:window.__qaViewportStarts,
 fields:Object.fromEntries(${JSON.stringify(fields)}.map(key=>[key,JSON.stringify(state?.[key]??null).includes('${sentinel}')])),
 caches:[...poolCache.values(),...Object.values(decisionPools),decisionPayload,fastFrame,favorites,decisionSelection,selectedStock].some(x=>JSON.stringify(x??null).includes('${sentinel}')),
});
`;
(async()=>{
 const f=await createFixture(),out=[];
 let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   const page=await context.newPage();page.setDefaultTimeout(8000);
   const stats={editor:0,viewer:0};
   await page.route(/\/nova\/mobile-viewport\.mjs(?:\?|$)/,async route=>{
    const res=await route.fetch(),source=await res.text();
    const start='export function attachMobileViewport(win=window,doc=document){';
    assert.equal(source.split(start).length,2);
    await route.fulfill({response:res,body:source.replace(start,start+'\n globalThis.__qaViewportStarts=(globalThis.__qaViewportStarts??0)+1;')});
   });
   await page.route(/\/nova\/app\.js(?:\?|$)/,async route=>{
    const res=await route.fetch();await route.fulfill({response:res,body:(await res.text())+'\n'+observer});
   });
   const url='http://127.0.0.1:'+f.port+(width===390?'/m':'/')+'#/pulse/overview';
   await page.route(/\/api\/state(?:\?|$)/,async route=>{
    const res=await route.fetch();const body=await res.json();
    if(body.sessionRole==='edit'){
     stats.editor++;
     for(const key of fields){
      if(key==='dashboard')body.dashboard={...body.dashboard,pushes:[{qaTest:sentinel}]};
      else if(Array.isArray(body[key]))body[key]=[...body[key],{code:'600000',qaTest:sentinel}];
      else body[key]={...body[key],qaTest:sentinel};
     }
    }
    if(body.sessionRole==='view')stats.viewer++;
    await route.fulfill({response:res,json:body});
   });
   await page.goto(url);
   await page.locator('.fy-gate input[name=password]').fill(f.password);
   await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
   await page.waitForFunction(()=>window.__qaRoleEvidence?.().stateRole==='edit');
   const edit=await page.evaluate(()=>window.__qaRoleEvidence());
   assert.ok(fields.every(key=>edit.fields[key]));assert.equal(edit.viewportStarts,1);
   await page.evaluate(()=>window.__qaWatchLogout());
   // Replace only the local credential. The real HTTP server decides the new role.
   await page.evaluate(token=>localStorage.setItem('qd_device',token),f.viewerToken);
   await page.getByRole('button',{name:'刷新云端数据',exact:true}).click();
   await page.waitForFunction(()=>window.__qaRoleEvidence().role===null);
   const gate=await page.evaluate(()=>window.__qaRoleEvidence());
   const logoutCallbacks=await page.evaluate(()=>window.__qaLogoutCallbacks);
   assert.deepEqual(logoutCallbacks,[{role:null,statePresent:false}]);
   assert.equal(gate.viewportStarts,1);assert.equal(gate.statePresent,false);assert.equal(gate.caches,false);
   assert.ok(fields.every(key=>!gate.fields[key]));
   await page.evaluate(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','view');},f.viewerToken);
   await page.reload();
   await page.waitForFunction(()=>window.__qaRoleEvidence?.().stateRole==='view');
   const view=await page.evaluate(()=>window.__qaRoleEvidence());
   assert.ok(fields.every(key=>!view.fields[key]));
   assert.equal(view.caches,false);assert.equal(view.role,'view');assert.equal(view.viewportStarts,1);
   assert.equal(await page.getByRole('button',{name:'收藏工作区',exact:true}).count(),0);
   assert.ok(stats.editor>=1&&stats.viewer>=2);
   out.push({width,edit,gate,logoutCallbacks,restoredViewer:view,http:{edit:stats.editor,viewer:stats.viewer}});
   await context.close();
  }
  console.log(JSON.stringify({versions:{node:process.version,browser:browser.version()},fixture:'private-disposable',fields,scenarios:out}));
 }finally{await browser?.close();await f.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
