'use strict';
// Actual immutable analysis -> original forecast writer -> workspace consumer.
// All inputs are explicit synthetic controls, with no provider or model request.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../../src/core/research-workspace-store'),D=require('../../src/core/research-workspace-decision'),F=require('../../src/core/model-forward-evaluation'),W=require('../../src/core/research-workspace');
const {fixture,dates,at}=require('./research-workspace-fixtures');
module.exports=async({browser,origin})=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-forecast-horizons-'));
 try{
  const data=D.buildWorkspaceDecision(fixture()),e=S.appendEvent(root,'analysis',data,{requestId:'horizon_origin_001',now:data.asOf}),input=F.prepareInput(e),baseline=input.bars.at(-1).close;
  const prediction={schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:e.recordedAt+1000,
   model:{id:'horizon_control',revision:'synthetic-browser-only',weightsHash:'a'.repeat(64),trainingCutoff:dates[69],seed:0},
   forecasts:input.targets.filter(x=>[1,5].includes(x.horizon)).map(x=>({...x,point:baseline*(x.horizon===1?.9:1.1)}))};
  const now=e.recordedAt+2000,realNow=Date.now;let saved;
  Date.now=()=>now;try{saved=F.freezeForecast(root,[e],{action:'freeze-forecast',runId:e.hash,requestId:'horizon_forecast_001',prediction},{now});}finally{Date.now=realNow;}
  // The records page requests the latest edition until a version bookmark
  // is chosen. Keep both original responses at each cutoff, before appending
  // the repeat, so later receipts cannot leak into the earlier observation.
  const defaults={symbol:input.symbol,offset:0,limit:20,status:'all',minScore:0};
  const pending=W.workspaceView(root,defaults,{now}),early=W.workspaceView(root,defaults,{now:e.recordedAt});
  const laterData=D.buildWorkspaceDecision(fixture({index:71}));S.appendEvent(root,'analysis',laterData,{requestId:'horizon_outcome_001',now:laterData.asOf});
  const partialLatest=W.workspaceView(root,defaults,{now:at(75)});
  const partial=W.workspaceView(root,{...defaults,runId:e.hash,asOf:partialLatest.asOf},{now:at(75)});
  assert.equal(pending.forecastEvaluation.horizonContexts.rows[0].forecastId,saved.forecastId);
  assert.equal(pending.forecastEvaluation.horizonContexts.rows[0].mixedDirections,true);
  assert.deepEqual(partial.forecastEvaluation.horizonContexts.rows[0].horizons.map(x=>x.observationStatus),['observed-unverified','missing-outcome']);
  const replayPrediction={...prediction,generatedAt:e.recordedAt+2500,forecasts:prediction.forecasts.map(f=>({...f,point:f.point*1.01}))};
  Date.now=()=>e.recordedAt+3000;try{F.freezeForecast(root,[e],{action:'freeze-forecast',runId:e.hash,requestId:'horizon_repeat_001',prediction:replayPrediction},{now:e.recordedAt+3000});}finally{Date.now=realNow;}
  const repeatedLatest=W.workspaceView(root,defaults,{now:at(75)});
  const repeated=W.workspaceView(root,{...defaults,runId:e.hash,asOf:repeatedLatest.asOf},{now:at(75)});
  assert.ok(repeated.forecastEvaluation.horizonContexts.rows.some(c=>c.horizons.every(h=>h.observationStatus==='repeated-origin')));
  const pages=[];
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:900}}),errors=[],outbound=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(outbound.push(r.request().url()),r.abort()));
   try{
    await page.goto(origin);await page.evaluate(async()=>{document.body.classList.add('fayo-app','fy-product-shell');document.getElementById('mount').classList.add('fy-main');const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/nova/product-shell.css';document.head.append(sheet);await new Promise((resolve,reject)=>{sheet.onload=resolve;sheet.onerror=reject;});});await page.evaluate(async view=>{
     const {renderRecords}=await import('/nova/research-records.js');window.activeHorizonView=view;window.horizonCalls=[];
     window.mountHorizonRecords=(latest=activeHorizonView)=>{
      window.horizonAbort?.abort();window.horizonAbort=new AbortController();
      const ctx={role:'edit',stock:'600000',state:{},signal:horizonAbort.signal,onState(){},notify(){},api:async(url,o={})=>{
       horizonCalls.push({url,method:o.method||'GET'});
       if(!url.startsWith('/api/research/workspace?'))return {ok:false,error:'isolated optional evidence unavailable'};
       const q=new URL(url,location.origin).searchParams,run=q.get('runId'),next=run?activeHorizonView:latest;
       if(q.get('symbol')!==next.selectedRun.symbol||run&&(run!==next.selectedRun.id||Number(q.get('asOf'))!==next.asOf))
        return {ok:false,error:'original version request mismatch'};
       return {ok:true,result:next};
      }};
      document.getElementById('mount').replaceChildren(renderRecords(ctx));
     };mountHorizonRecords();
    },pending);
    const selectOrigin=async(latest,originView)=>{
     assert.equal(latest.selectedRun.id,latest.runs.rows[0].id);
     assert.notEqual(latest.selectedRun.id,e.hash);assert.equal(originView.selectedRun.id,e.hash);
     await page.evaluate(([current,original])=>{activeHorizonView=original;mountHorizonRecords(current);},[latest,originView]);
     const active=page.locator('#mount .fy-record-choice[aria-pressed=true]');
     await active.filter({hasText:latest.selectedRun.id.slice(0,10)}).waitFor();
     await page.locator('#mount .fy-record-choice').filter({hasText:e.hash.slice(0,10)}).click();
     await active.filter({hasText:e.hash.slice(0,10)}).waitFor();
     const request=await page.evaluate(()=>horizonCalls.filter(x=>x.url.startsWith('/api/research/workspace?')).at(-1).url);
     const q=new URL(request,origin).searchParams;
     assert.equal(q.get('runId'),e.hash);assert.equal(Number(q.get('asOf')),originView.asOf);
    };
    const ready=async()=>{await page.waitForFunction(()=>document.querySelector('#mount [role=status]')?.textContent.startsWith('已读取'));await page.getByRole('tab',{name:'前向评测',exact:true}).click();};
    await ready();const panel=page.locator('[data-forecast-horizons]');await panel.waitFor({timeout:3000});
    assert.match(await panel.innerText(),/1日尚未到期/);assert.match(await panel.innerText(),/5日尚未到期/);assert.match(await panel.innerText(),/结果未知/);
    await page.locator('details').evaluateAll(xs=>xs.forEach(x=>x.open=true));
    assert.match(await panel.innerText(),/期限方向相反/);assert.match(await panel.innerText(),/1 个交易日/);assert.match(await panel.innerText(),/5 个交易日/);assert.match(await panel.innerText(),/尚未到期/);assert.match(await panel.innerText(),/不合并为交易票数/);
    assert.ok((await panel.innerText()).includes(input.inputFingerprint));assert.ok((await panel.innerText()).includes(saved.forecastId));
    const before=await page.evaluate(()=>horizonCalls.length);const summary=panel.locator(':scope > details > summary').first();await summary.focus();await page.keyboard.press('Enter');await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>horizonCalls.length),before,'opening original evidence is a passive local disclosure');
    await selectOrigin(partialLatest,partial);await ready();assert.match(await panel.innerText(),/缺少到期行情/);assert.match(await panel.innerText(),/结果未知/);await page.locator('details').evaluateAll(xs=>xs.forEach(x=>x.open=true));
    assert.match(await panel.innerText(),/已有未认证观察/);assert.match(await panel.innerText(),/缺少到期行情/);assert.match(await panel.innerText(),/方向不一致/);assert.match(await panel.innerText(),/结果未知/);
    if(process.env.V6_HORIZON_OUTPUT){fs.mkdirSync(process.env.V6_HORIZON_OUTPUT,{recursive:true});for(const theme of ['light','dark']){await page.evaluate(t=>document.documentElement.dataset.fyTheme=t,theme);await panel.screenshot({path:path.join(process.env.V6_HORIZON_OUTPUT,'horizons-'+width+'-'+theme+'.png')});}}
    for(const theme of ['light','dark'])for(const w of [320,360,375,390,430,768,1024,1280,1440]){await page.setViewportSize({width:w,height:900});await page.evaluate(theme=>document.documentElement.dataset.fyTheme=theme,theme);assert.equal(await panel.evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'original hashes and horizon facts must wrap');}
    await selectOrigin(repeatedLatest,repeated);await ready();assert.match(await panel.innerText(),/同起点重复记录/);assert.match(await panel.innerText(),/期限方向关系未知/);
    await page.evaluate(view=>{activeHorizonView=view;mountHorizonRecords();},early);await ready();assert.match(await panel.innerText(),/没有本截点可知的封存预测/);assert.equal(await panel.locator('details').count(),0);
    await page.evaluate(view=>{activeHorizonView={...view,forecastEvaluation:{...view.forecastEvaluation,horizonContexts:undefined}};mountHorizonRecords();},pending);await ready();assert.match(await panel.innerText(),/原服务未提供多期限上下文/);
    assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);assert.equal(await page.evaluate(()=>horizonCalls.some(x=>x.method!=='GET')),false);
    pages.push({width,actualFrozenForecast:true,pendingAndMissingSeparated:true,oppositeHorizonsKept:true,historicalCutoff:true,keyboardPassive:true,noMutation:true});
   }finally{await page.close();}
  }
  console.log(JSON.stringify({forecastHorizonContexts:pages}));return pages;
 }finally{fs.rmSync(root,{recursive:true,force:true});}
};
