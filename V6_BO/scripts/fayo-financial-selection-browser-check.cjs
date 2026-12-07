#!/usr/bin/env node
'use strict';
// Reuse the original private archive, HTTP worker and native candidate page.
// The upstream state is an isolated fixture; no live supplier is certified.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {NOW,CODE,completeFinancialExtras,archiveSelectionFinancials,createSelectionFixture,readSelectionReady}=require('../tests/helpers/financial-selection-fixture');
const output=process.env.V6_UI_QA_DIR;
const report={complete:false,originalTasks:['A12','A21','L18'],fixtureOnly:true,originalHttp:true,originalWorker:true,nativePage:true,
 sourceAuthenticityCertified:false,productionWrites:0,externalRequests:[],browserWrites:[],pageErrors:[],consoleErrors:[],viewports:[]};
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
(async()=>{let app,browser;try{
 app=await createSelectionFixture();const origin='http://127.0.0.1:'+app.port;
 const original=archiveSelectionFinancials(app.roots,{risk:true});archiveSelectionFinancials(app.roots,{code:'600001'});
 const raw=path.join(app.roots.observationRoot,'source-responses',original.financials.datasets.period.rawHash+'.json'),bytes=fs.readFileSync(raw);
 await readSelectionReady(app,c=>c.financialReview?.status==='risk-review');
 browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const views=[];
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(report.externalRequests.push(new URL(route.request().url()).origin),route.abort()));
  await context.addInitScript(({token,at})=>{
   localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');
   const OriginalDate=Date;window.__financialNow=Number(sessionStorage.getItem('financial-clock'))||at;
   window.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[window.__financialNow]));}static now(){return window.__financialNow;}};
   Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});
  },{token:app.token,at:NOW});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('pageerror',error=>report.pageErrors.push({width,message:error.message}));
  page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push({width,message:message.text()});});
  page.on('request',request=>{if(!['GET','HEAD'].includes(request.method()))report.browserWrites.push({width,method:request.method(),path:new URL(request.url()).pathname});});
  const entry={width,readings:[]};report.viewports.push(entry);views.push({page,context,entry});
  await page.goto(origin+(width===390?'/m':'/'),{waitUntil:'domcontentloaded'});
  const served=await page.request.get(origin+'/nova/decision-view.mjs');assert.equal(served.status(),200);
  entry.loadedOriginalViewSha256=hash(await served.body());assert.equal(entry.loadedOriginalViewSha256,hash(fs.readFileSync(path.join(app.root,'public/nova/decision-view.mjs'))));
 }
 async function inspect(view,label){
  const {page,entry}=view,card=page.locator('.fy-decision-card[data-code="'+CODE+'"]'),panel=card.locator('[aria-label="候选财务排雷"]');
  await panel.locator('[data-financial-risk-summary]').waitFor();
  const payload=await app.request('/api/decision-center'),expected=payload.body.cards.find(row=>row.code===CODE);
  await page.waitForFunction(({code,digest})=>document.querySelector('.fy-decision-card[data-code="'+code+'"] [data-financial-evidence-hash]')?.getAttribute('data-financial-evidence-hash')===digest,{code:CODE,digest:expected.financialReview.evidenceHash});
  const text=await panel.innerText();assert.ok(text.includes('财务风险待复核'));assert.ok(text.includes('高负债'));
  assert.equal(await panel.getAttribute('data-financial-status'),'risk-review');
  assert.equal(await panel.evaluate(node=>!!node.closest('details')),false,'risk and missing evidence remain outside collapsed details');
  const clean=page.locator('.fy-decision-card[data-code="600001"] [aria-label="候选财务排雷"]');
  assert.equal(await clean.getAttribute('data-financial-status'),'no-rule-risk-observed');
  if(label==='initial-risk'){assert.ok(text.includes('保留意见'));assert.equal(expected.fundamentalEvidence.score,100);}
  else {assert.ok(text.includes('待核证据：审计意见'));assert.ok(!text.includes('保留意见'));}
  const overflow=await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth));assert.ok(overflow<=1,'horizontal overflow '+entry.width+': '+overflow);
  entry.readings.push({label,sourceAsOf:expected.calculatedAt,evidenceHash:expected.financialReview.evidenceHash,
   sourceRiskIds:expected.financialReview.risks.map(r=>r.id),sourceMissing:expected.financialReview.missing,visibleText:text,overflow});
  if(output){fs.mkdirSync(output,{recursive:true});await panel.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'financial-'+entry.width+'-'+label+'.png')});}
 }
 for(const view of views)await inspect(view,'initial-risk');
 app.advance(NOW+1000);const extra=completeFinancialExtras({receivedAt:app.now-1,risk:true});extra.disclosures[0].withdrawn=true;
 archiveSelectionFinancials(app.roots,{at:app.now,risk:true,extra});await readSelectionReady(app,c=>c.financialReview?.missing.includes('审计意见'));
 for(const view of views){await view.page.evaluate(at=>sessionStorage.setItem('financial-clock',String(at)),app.now);await view.page.reload({waitUntil:'domcontentloaded'});await inspect(view,'withdrawn-disclosure');}
 assert.deepEqual(fs.readFileSync(raw),bytes);report.originalArchiveBytesPreserved=true;
 assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.browserWrites,[]);assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);
 report.complete=true;
}finally{
 await browser?.close();await app?.close();
 if(output){fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'financial-browser.json'),JSON.stringify(report,null,2)+'\n');}
}
 console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
