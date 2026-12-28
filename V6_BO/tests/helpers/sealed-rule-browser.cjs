'use strict';
// Exercise the existing editor workspace with local original observations.
// The browser may only issue local GET requests. No research runs in it.
const assert=require('node:assert/strict'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');
const {fixture,dates}=require('./research-workspace-fixtures');
const Workspace=require('../../src/core/research-workspace'),Store=require('../../src/core/research-workspace-store');
const {compileObservation}=require('../../src/strategy/research36-observation');
function prepare(kind,root){
 const f=fixture();
 if(kind==='none')delete f.research36;
 else if(kind!=='legacy')f.research36=compileObservation(f,{
  tradingDates:kind==='insufficient'?[]:dates,config:kind==='zero'?{ma_trend:{weight:0}}:{}
 }).result;
 const receipt=Workspace.saveObservation(f,{workspaceRoot:root},{requestId:'rule_edition_'+kind});
 return receipt.runId;
}
async function checkSealedRules(browser){
 const app=await createFixture({count:1}),origin='http://127.0.0.1:'+app.port;
 const checks=[],errors=[],external=[],writes=[];
 try{
  const root=path.join(app.tmp,'data','research-workspace');
  for(const kind of ['hit','zero','insufficient','legacy','none']){
   const id=prepare(kind,root),before=JSON.stringify(Store.readEvents(root));
   for(const width of [1440,390])for(const role of kind==='hit'?['edit','view']:['edit']){
    const touch=width===390,ctx=await browser.newContext({viewport:{width,height:900},isMobile:touch,hasTouch:touch,timezoneId:'UTC',serviceWorkers:'block'});
    try{
     await ctx.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin){external.push(url.origin);return route.abort();}
      if(!['GET','HEAD'].includes(req.method())){writes.push(url.pathname);return route.abort();}
      return route.continue();
     });
     await ctx.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},
      {token:role==='edit'?app.token:app.viewerToken,role});
     const page=await ctx.newPage();page.setDefaultTimeout(15000);
     page.on('pageerror',e=>errors.push(e.message));
     const reads=[];
     page.on('response',r=>{if(new URL(r.url()).pathname==='/api/research/workspace')reads.push(r);});
     await page.goto(origin+'/nova/index.html#/lab/strategies');
     if(role==='view'){
      await page.locator('.fy-gate input[name=password]').waitFor();
      assert.doesNotMatch(await page.locator('body').innerText(),/合成验证股票|均线多头|原规则汇总/);
      assert.equal(reads.length,0);checks.push({width,kind,retiredDenied:true});continue;
     }
     const panel=page.locator('.fy-signal-research-bench').filter({has:page.getByRole('button',{name:'当前标的规则结果',exact:true})}).first();
     await panel.getByLabel('研究股票').fill('600000');
     const read=panel.getByRole('button',{name:'读取封存规则',exact:true});
     if(touch)await read.tap();else await read.click();
     await panel.locator('[data-research-state="archive"],[data-research-state="insufficient"],[data-research-state="missing"],[data-research-state="error"]').first().waitFor();
     const text=(await panel.innerText()).replace(/\s+/g,' ');
     assert.ok(reads.length>0,text.slice(0,185));
     const result=(await reads.at(-1).json()).result;
     assert.equal(result.selectedRun.id,id);assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
     if(kind==='legacy'||kind==='none'){
      assert.match(text,kind==='legacy'?/仅保留 1 条条件记录/:/缺少36项战法运行结果/);
      assert.doesNotMatch(text,/满足研究条件\s*0|战法研究 ·/);
     }else{
      assert.match(text,/战法研究 · 600000/);
      assert.match(text,/正式选股另行核验/);assert.match(text,/规则总数\s*36/);
      assert.match(text,kind==='hit'?/满足研究条件\s*1/:kind==='zero'?/满足研究条件\s*0/:/满足研究条件\s*未判定/);
      if(kind==='hit'){
       assert.match(text,/规则编号\s*ma_trend/);assert.match(text,/规则版本\s*1\.0\.0/);
       const proof=panel.locator('summary').filter({hasText:'逐项证据'}).first();
       if(touch)await proof.tap();else await proof.click();
       assert.match(await panel.textContent(),/daily-prefix:/);
      }
      if(kind==='zero')assert.match(text,/已停用\s*1/);
      if(kind==='insufficient')assert.match(text,/证据不足\s*36/);
     }
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+width);
     checks.push({width,kind,matched:result.selectedRun.research36?.matched??null});
    }finally{await ctx.close();}
   }
   assert.equal(JSON.stringify(Store.readEvents(root)),before);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.deepEqual(external,[]);
  return {checks,errors,writes,external,unchanged:true};
 }finally{await app.close();}
}
module.exports={checkSealedRules};
