#!/usr/bin/env node
'use strict';
// Original immutable report files -> real original HTTP/worker -> real nova DOM.
// All data below is an isolated contract fixture, not market/source certification.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {financialFixtureRoots,archiveFinancialRevision}=require('../tests/helpers/financial-linkage-fixture');
const report={complete:false,originalTask:'L17',fixtureOnly:true,originalHttp:true,originalWorker:true,nativePage:true,
 sourceAuthenticityCertified:false,productionWrites:0,externalRequests:[],pageErrors:[],consoleErrors:[],viewports:[]};
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
(async()=>{let app,browser,clockRoot,failedPage;const originalNow=Date.now;try{
 let now=Date.parse('2026-11-20T10:00:00+08:00');Date.now=()=>now;
 clockRoot=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-l17-browser-clock-'));const clockFile=path.join(clockRoot,'now');fs.writeFileSync(clockFile,String(now));
 app=await createFixture({count:2,clockFile});const roots=financialFixtureRoots(app.tmp),origin='http://127.0.0.1:'+app.port;
 const original=archiveFinancialRevision(roots,{reportDate:'2026-06-30'});archiveFinancialRevision(roots,{code:'600001',reportDate:'2026-06-30',roe:7});
 const firstAt=now,originalFile=path.join(roots.observationRoot,'source-responses',original.financials.datasets.period.rawHash+'.json'),originalBytes=fs.readFileSync(originalFile);
 browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const views=[];
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(report.externalRequests.push(new URL(route.request().url()).origin),route.abort()));
  await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});},app.token);
  const page=await context.newPage();failedPage=page;page.setDefaultTimeout(20000);
  page.on('pageerror',error=>report.pageErrors.push({width,message:error.message}));
  page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push({width,message:message.text()});});
  await page.goto(origin+(width===390?'/m':'/')+'#/lab/evolution');const root=page.locator('[data-testid="evolution-workbench"]');await root.waitFor();
  await page.waitForFunction(()=>{const button=[...document.querySelectorAll('.fy-evolution button')].find(el=>el.textContent==='保存双端布局');return button&&!button.disabled;});
  const script=await page.request.get(origin+'/nova/evolution-view.js');assert.equal(script.status(),200);
  const servedHash=hash(await script.body());assert.equal(servedHash,hash(fs.readFileSync(path.join(app.root,'public/nova/evolution-view.js'))));
  const entry={width,readings:[],loadedOriginalViewSha256:servedHash};report.viewports.push(entry);views.push({page,root,entry,context});
 }
 async function refresh(view,{label,expected,symbol='600000',asOf,reportDate,risk}){
  const {page,root,entry}=view;failedPage=page;
  await root.getByLabel('研究证券代码',{exact:true}).fill(symbol);
  await root.getByLabel('历史时点（北京时间）',{exact:true}).fill(asOf===undefined?'':new Date(asOf+28800000).toISOString().slice(0,16));
  const received=page.waitForResponse(response=>{const u=new URL(response.url());return u.pathname==='/api/research/evolution'&&u.searchParams.get('symbol')===symbol&&response.request().method()==='GET';});
  await root.getByRole('button',{name:'刷新证据',exact:true}).click();const response=await received,body=await response.json();assert.equal(response.status(),200);assert.equal(body.ok,true,JSON.stringify(body));
  const result=body.result,metric=result.market.financialHealth.metrics.find(row=>row.id==='roePct');assert.equal(metric.value,expected);assert.equal(result.canTrade,false);
  if(asOf!==undefined)assert.equal(result.asOf,asOf);if(reportDate)assert.equal(metric.evidence.reportDate,reportDate);
  await page.waitForFunction(()=>{const output=document.querySelector('.fy-evolution output');return output&&/已读取|证据已刷新/.test(output.textContent);});
  await root.locator('details[data-section="market"]').evaluate(el=>el.open=true);
  const panel=root.locator('section').filter({has:page.getByRole('heading',{name:'财务健康',exact:true})}).last();
  const row=panel.getByRole('row').filter({has:page.getByRole('cell',{name:'净资产收益率',exact:true})});await row.waitFor();
  const cells=await row.getByRole('cell').allTextContents();assert.equal(cells[1],expected===null?'未知':Number(expected).toFixed(2)+' percent');
  if(reportDate)assert.ok(cells[3].includes(reportDate));if(risk)assert.ok(cells[2].includes(risk));
  if(expected===null){assert.equal(cells[3],'缺少原始回执');assert.equal(cells[2],'待证据');}
  const overflow=await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth));assert.ok(overflow<=1,'original '+entry.width+' page overflow: '+overflow);
  entry.readings.push({label,symbol,asOf:result.asOf,value:metric.value,reportDate:metric.evidence?.reportDate??null,
   originalReceivedAt:metric.evidence?.recordedAt??null,sourceReason:result.market.financialHealth.sourceReason??null,visibleCells:cells,overflow});
  if(process.env.V6_UI_QA_DIR&&['negative-revision','withdrawn-current','historical-original'].includes(label)){
   fs.mkdirSync(process.env.V6_UI_QA_DIR,{recursive:true});
   await row.scrollIntoViewIfNeeded();
   const roeVisible=await row.evaluate(el=>{const box=el.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;});assert.equal(roeVisible,true);
   await page.screenshot({path:path.join(process.env.V6_UI_QA_DIR,'l17-'+entry.width+'-'+label+'.png')});
  }
 }
 const both=async step=>{for(const view of views)await refresh(view,step);};
 const advance=()=>{now+=60000;fs.writeFileSync(clockFile,String(now));};
 await both({label:'initial-report',expected:12,reportDate:'2026-06-30'});
 advance();archiveFinancialRevision(roots,{roe:0});const newAt=now;await both({label:'new-report-zero',expected:0,reportDate:'2026-09-30'});
 advance();archiveFinancialRevision(roots,{roe:-2,updatedDate:'2026-11-20'});const revisedAt=now;await both({label:'negative-revision',expected:-2,reportDate:'2026-09-30',risk:'亏损侵蚀权益'});
 advance();archiveFinancialRevision(roots,{roe:null,updatedDate:'2026-11-20'});await both({label:'current-missing',expected:null});
 advance();archiveFinancialRevision(roots,{roe:15,updatedDate:'2026-11-20',extra:{retracted:true}});await both({label:'withdrawn-current',expected:null});
 await both({label:'historical-original',expected:12,reportDate:'2026-06-30',asOf:firstAt});
 await both({label:'historical-zero',expected:0,reportDate:'2026-09-30',asOf:newAt});
 await both({label:'historical-negative',expected:-2,reportDate:'2026-09-30',asOf:revisedAt,risk:'亏损侵蚀权益'});
 await both({label:'other-security',symbol:'600001',expected:7,reportDate:'2026-06-30'});
 await both({label:'return-to-withdrawn-security',expected:null});
 assert.deepEqual(fs.readFileSync(originalFile),originalBytes);report.originalArchiveBytesPreserved=true;
 assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);
 for(const view of views){assert.equal(view.entry.readings.length,10);await view.context.close();}
 report.complete=true;
}catch(error){if(process.env.V6_UI_QA_DIR&&failedPage){fs.mkdirSync(process.env.V6_UI_QA_DIR,{recursive:true});await failedPage.screenshot({path:path.join(process.env.V6_UI_QA_DIR,'l17-failure.png')}).catch(()=>{});}throw error;
}finally{Date.now=originalNow;await browser?.close();await app?.close();if(clockRoot)fs.rmSync(clockRoot,{recursive:true,force:true});
 if(process.env.V6_UI_QA_DIR){fs.mkdirSync(process.env.V6_UI_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.V6_UI_QA_DIR,'l17-financial-browser.json'),JSON.stringify(report,null,2)+'\n');}}
 console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
