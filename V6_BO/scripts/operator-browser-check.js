#!/usr/bin/env node
'use strict';
// Historical research page in an isolated recovery fixture only. Both readers
// must log in again with their own device and the same owner's password.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
(async()=>{
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10),prior=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
 const calendar={schemaVersion:1,exchange:'SSE',source:'test-fixture-not-official',from:prior,to:today,sessions:[{date:prior,open:true},{date:today,open:true}]};
 const widths=[1536,390];
 const fixture=await createFixture({count:0,legacyFrontend:true,enrolled:widths.map(width=>'operator-browser-'+width),
  extraGuard:`{
   const path=require('node:path');
   process.env.V6_ORDER_ACCOUNTS_DIR=path.join(__dirname,'data/order-accounts');
   process.env.V6_RESEARCH_CACHE_DIR=path.join(__dirname,'empty-cache');
   process.env.V6_TRADING_CALENDAR_FILE=path.join(__dirname,'calendar.json');
   require('node:fs').writeFileSync(process.env.V6_TRADING_CALENDAR_FILE,JSON.stringify(${JSON.stringify(calendar)}));
  }`});
 const {port}=fixture;
 let browser;const report=[];
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||undefined,headless:true,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
  for(const width of widths){
   const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const {body:auth}=await fixture.relogin('operator-browser-'+width);
   assert.equal(auth.ok,true);assert.equal(auth.role,'edit');
   assert.notEqual(auth.token,fixture.token);
   await page.goto(`http://127.0.0.1:${port}/research.html`);await page.locator('#token').fill(auth.token);
   const api=async(action,extra={})=>{const r=await page.request.post(`http://127.0.0.1:${port}/api/research/order-account`,{headers:{Authorization:'Bearer '+auth.token},data:{accountId:'pool',action,...extra}});const result=await r.json();assert.equal(result.ok,true,result.error);return result.result;};
   await page.locator('#authorityRead').click();await page.waitForFunction(()=>document.getElementById('authorityStatus').textContent.includes('主账户已刷新'));
   await page.getByText('调整新增仓位风控',{exact:true}).click();
   for(const [id,value] of [['riskGross','80'],['riskSector','20'],['riskDrawdown','10'],['riskDailyLoss','3']])await page.locator('#'+id).fill(value);
   await page.locator('#authorityConfigure').click();await page.waitForFunction(()=>document.getElementById('authorityStatus').textContent.includes('已保存'));
   const before=await api('read');assert.equal(before.riskPolicy.maxDrawdownPausePct,10);assert.equal(before.riskPolicy.maxDailyLossPausePct,3);
   await page.getByText('行业与前收盘证据',{exact:true}).click();
   const sector={schemaVersion:1,source:'imported',kind:'sector',provider:'browser-fixture',version:'sector-'+width,sourceRecordId:'sector-'+width,tradeDate:today,publishedAt:prior+'T08:00:00Z',knownAt:prior+'T08:01:00Z',classificationAsOf:prior,sectors:{600000:'fixture-sector'}};
   const close={...sector,kind:'previous-close',version:'close-'+width,sourceRecordId:'close-'+width,observedThrough:prior,priorEquity:100000,priorPeak:100000,previousEquity:100000};
   await page.locator('#evidenceFile').setInputFiles({name:'fixture-evidence.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([sector,close]))});
   assert.equal(await page.locator('#evidenceImport').isDisabled(),true);await page.locator('#evidencePreview').click();await page.waitForFunction(()=>document.getElementById('authorityStatus').textContent.includes('预检通过'));
   assert.equal(await page.locator('#evidenceImport').isEnabled(),true);assert.equal((await api('read')).revision,before.revision);
   await page.locator('#evidenceImport').click();await page.waitForFunction(()=>document.getElementById('authorityStatus').textContent.includes('整组证据已导入'));
   const after=await api('read');assert.equal(after.revision,before.revision+1);assert.equal(after.account.cash,100000);assert.equal(Object.keys(after.orders).length,0);
   await page.locator('#evidenceDate').fill(today);await page.locator('#evidenceSymbol').fill('600000');await page.locator('#evidenceCheck').click();await page.waitForFunction(()=>document.getElementById('authorityStatus').textContent.includes('证据齐备'));
   const adaptiveInput=require('../tests/helpers/adaptive-fixture').fixture(65);adaptiveInput.simulation={start:45,end:64,topN:2};
   const beforeAdaptive=await api('read');await page.locator('#adaptiveFile').setInputFiles({name:'adaptive-fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(adaptiveInput))});await page.locator('#adaptiveRun').click();await page.waitForFunction(()=>document.getElementById('adaptiveStatus').textContent.includes('研究完成'));
   assert.equal(await page.locator('#adaptiveSummary article').count(),8);assert.equal((await api('read')).revision,beforeAdaptive.revision);
   await page.locator('#authorityAccount').selectOption('pre');assert.equal(await page.locator('#evidenceImport').isDisabled(),true);assert.equal(await page.locator('#authorityOutput').textContent(),'');
   const layout=await page.evaluate(()=>({viewport:innerWidth,bodyWidth:document.body.scrollWidth}));assert.ok(layout.bodyWidth<=width);assert.deepEqual(errors,[]);
   report.push({width,...layout,previewReadOnly:true,importAtomic:true,cashUnchanged:true,noOrders:true,readiness:true,adaptiveForecastCards:8,researchRevisionUnchanged:true,accountSwitchInvalidates:true,uncaughtErrors:errors.length});await page.close();
  }
 }finally{try{await browser?.close();}finally{await fixture.close();}}
 console.log(JSON.stringify({ok:true,fixtureOnly:true,scope:'legacy recovery only',report},null,2));
})().catch(e=>{console.error(String(e.stack||e));process.exitCode=1;});
