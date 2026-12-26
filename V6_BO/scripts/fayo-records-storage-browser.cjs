#!/usr/bin/env node
'use strict';
// Original GET/worker/store and records UI. No extra read/scan/cleanup route.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-workspace');
const {fixture:observation}=require('../tests/helpers/research-workspace-fixtures');
async function run(){
 const out=process.env.FAYO_PRODUCT_QA_DIR;if(out)fs.mkdirSync(out,{recursive:true});
 let app,browser;const results=[];
 try{
  const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
  assert.equal(source.split(anchor).length,2);
  // Seed an explicitly synthetic legacy opening only inside the disposable
  // server. Its original boot path migrates it to the original account ledger.
  const opening="fs.writeFileSync(path.join(__dirname,'paper.json'),JSON.stringify({pool:{cash:99000,realized:0,enabled:true,positions:{'000001':{name:'合成私密持仓',shares:100,buyPrice:10,cost:10,buyTs:Date.now()-86400000}},trades:[]}}));"+
   "setImmediate(()=>S.lastPx.set('000001',{price:10.1,wireQuote:{code:'000001',price:10.1,quoteAt:Date.now()-1,receivedAt:Date.now(),quoteSource:'tencent',canTrade:true}}));";
  app=await createFixture({count:0,serverSource:source.replace(anchor,opening+anchor)});const root=path.join(app.tmp,'data','research-workspace');
  const valid=W.saveObservation(observation({symbol:'000001'}),{workspaceRoot:root});
  const at=Date.now(),legacy=S.appendEvent(root,'analysis',{symbol:'000001',name:'合成旧结构保留',asOf:at,tradeDate:'2026-11-20',provider:'tencent',
   conditions:[null],evidence:[null],systems:null},{requestId:'product_legacy_storage_browser',now:at});
  const url='/api/research/workspace?symbol=000001',original=JSON.stringify(S.readEvents(root)),http=await app.request(url+'&runId='+legacy.hash);
  assert.equal(http.status,200,JSON.stringify(http.body));assert.equal(http.body?.ok,true);assert.equal(http.body.result.selectedRun.id,legacy.hash);
  assert.equal(http.body.result.readCompatibility.selected.numericalEvaluation,'unavailable');assert.equal(http.body.result.storageReview.counts.physicalCommitted,2);
  assert.equal(http.body.result.defense.rows[0].status,'research-structure-unavailable');
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+app.port;
  for(const width of process.env.FAYO_STORAGE_BASELINE==='1'?[1440]:[1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',acceptDownloads:true}),errors=[],calls=[],requestIds=new WeakMap();
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},app.token);
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/api/research/workspace')requestIds.set(r,calls.push({method:r.method(),export:u.searchParams.has('export')}));});
   await page.goto(origin+'/nova/index.html'+'?symbol=000001#/lab/records');
   const records=page.locator('.fy-record-layout').locator('..'),status=records.getByRole('status').first();
   const beforeRead=calls.length,nativeRead=page.waitForResponse(r=>(requestIds.get(r.request())||0)>beforeRead&&new URL(r.url()).pathname==='/api/research/workspace'&&r.request().method()==='GET'&&!new URL(r.url()).searchParams.has('export'));
   await records.getByRole('button',{name:'读取研究档案',exact:true}).click();
   const nativeBody=await (await nativeRead).json();assert.equal(nativeBody.ok,true);assert.equal(nativeBody.result.selectedRun.id,legacy.hash);
   await page.waitForFunction(()=>{const s=document.querySelector('.fy-record-layout')?.parentElement.querySelector('p[role=status]');return s&&!/正在/.test(s.textContent);});
   assert.match(await status.innerText(),/已读取/,'a preserved legacy run must render unknowns instead of being discarded by a UI exception');
   await records.getByText('原记录结构待核验',{exact:true}).waitFor();assert.match(await records.innerText(),new RegExp(legacy.hash));
   // An ordinary automatic GET may finish after the user opens a disclosure.
   // Hold that real response so this does not depend on the CI poll timing.
   const storage=records.locator('[data-storage-review]'),readPattern=origin+'/api/research/workspace?*';
   let releaseAutomatic;const release=new Promise(resolve=>{releaseAutomatic=resolve;});
   let holdNext=true;
   const delayRead=async route=>{
    if(!holdNext||route.request().method()!=='GET'||new URL(route.request().url()).searchParams.has('export'))return route.continue();
    holdNext=false;const response=await route.fetch();await release;await route.fulfill({response});
   };
   await page.route(readPattern,delayRead);const beforeAutomatic=calls.length;
   const automaticStarted=page.waitForRequest(r=>(requestIds.get(r)||0)>beforeAutomatic&&new URL(r.url()).pathname==='/api/research/workspace'&&r.method()==='GET');
   await page.evaluate(()=>{document.activeElement?.blur();window.dispatchEvent(new Event('online'));});await automaticStarted;
   await storage.locator('summary').first().click();
   assert.match(await storage.innerText(),/完整链核验后逻辑筛选/);assert.match(await storage.innerText(),/没有物理分区读取/);
   assert.match(await storage.innerText(),/完整历史覆盖未知/);
   assert.equal(await storage.getByText('稳定视图文件数',{exact:true}).count(),1,'committed file count must describe the last stable physical view');
   assert.match(await storage.innerText(),/提交 JSON 体积不是累计读取量/);
   const cost=nativeBody.result.storageReview.readCost,counter=v=>Number.isSafeInteger(v)&&v>=0?String(v):'未知';
   for(const [label,key]of [['稳定视图文件数','verifiedFiles'],['已提交 JSON 字节','committedJsonBytes'],['截点可见提交字节','cutoffVisibleBytes'],['读取尝试次数','attempts'],['累计完整缓冲读取次数','completeBufferReads'],['累计完整缓冲读取字节','completeBufferBytes']]){
    const fact=storage.locator('.fy-fact').filter({has:page.getByText(label,{exact:true})});assert.equal(await fact.locator('dd').innerText(),counter(cost[key]),'same native GET must supply '+label);
   }
   if(process.env.FAYO_EXPECT_STORAGE_READ_COST==='1')for(const key of ['attempts','completeBufferReads','completeBufferBytes'])assert.ok(Number.isSafeInteger(cost[key])&&cost[key]>=0,'new native projection must provide '+key);
   assert.match(await storage.innerText(),/可删除记录[\s\S]*0/);
   await storage.getByText('写入日增长（不是交易日）',{exact:true}).click();
   assert.match(await storage.innerText(),/写入日，不是交易日/);
   const priorStorage=await storage.elementHandle(),automaticRead=page.waitForResponse(r=>(requestIds.get(r.request())||0)>beforeAutomatic&&new URL(r.url()).pathname==='/api/research/workspace'&&r.request().method()==='GET');
   releaseAutomatic();const automaticBody=await (await automaticRead).json();assert.equal(automaticBody.ok,true);assert.equal(automaticBody.result.selectedRun.id,legacy.hash);
   await page.waitForFunction(node=>!node.isConnected,priorStorage);
   await page.unroute(readPattern,delayRead);
   assert.equal(await storage.evaluate(node=>node.open),true,'a late automatic GET must retain the opened storage disclosure');
   assert.equal(await storage.getByText('写入日增长（不是交易日）',{exact:true}).evaluate(node=>node.parentElement.open),true,'the nested disclosure remains open after the same-record read');
   assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'写入日增长（不是交易日）','the same-record background read retains the summary keyboard focus');
   await storage.getByText('本页原记录与血缘',{exact:true}).click();
   await storage.getByText('000001 · analysis · '+legacy.hash.slice(0,12),{exact:true}).click();
   assert.match(await storage.innerText(),new RegExp(legacy.hash));assert.match(await storage.innerText(),/不等于已重验外部对象/);
   const beforeTabs=calls.length;
   assert.ok(beforeTabs>0,'observe the original nonempty GET scope before checking zero additional tab reads');
   for(const tab of ['体系分歧','市场位置']){
    await records.getByRole('tab',{name:tab,exact:true}).click();await records.getByText('原记录结构待核验',{exact:true}).waitFor();
    assert.match(await records.innerText(),new RegExp(legacy.hash));
   }
   assert.equal(calls.length,beforeTabs,'local tabs must not add GETs or scan the archive again');
   await records.getByRole('tab',{name:'持仓防守',exact:true}).click();
   await records.getByText(/当前研究未知（结构不完整）/).click();
   await records.getByText(/未知，不回退此前正常结论/).waitFor();
   assert.equal(calls.length,beforeTabs,'private holding status comes from the same GET');
   if(out)await records.screenshot({path:path.join(out,'records-storage-legacy-'+width+'.png')});
   const downloaded=page.waitForEvent('download');await records.getByRole('button',{name:'导出当前证据',exact:true}).click();
   const raw=JSON.parse(fs.readFileSync(await (await downloaded).path(),'utf8'));assert.equal(raw.run.id,legacy.hash);assert.deepEqual(raw.run.conditions,[null]);
   assert.equal(raw.run.systems,null,'export preserves raw legacy fields');
   if(!await storage.evaluate(node=>node.open))await storage.locator('summary').first().click();
   const oldPanel=await storage.elementHandle(),manualRead=page.waitForResponse(response=>{
    const url=new URL(response.url());
    return url.pathname==='/api/research/workspace'&&response.request().method()==='GET'&&
     url.searchParams.get('runId')===valid.runId&&!url.searchParams.has('export');
   });
   await records.locator('button.fy-record-choice').filter({hasText:new RegExp(valid.runId.slice(0,10))}).click();
   const manualBody=await (await manualRead).json();
   assert.equal(manualBody.ok,true);assert.equal(manualBody.result.selectedRun.id,valid.runId);
   await page.waitForFunction(node=>!node.isConnected,oldPanel);
   // The shell also applies disclosure preferences on the next animation frame.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   await page.waitForFunction(()=>{const s=document.querySelector('.fy-record-layout')?.parentElement.querySelector('p[role=status]');return s&&!/正在/.test(s.textContent);});
   assert.match(await status.innerText(),/已读取/);assert.equal(await records.getByText('原记录结构待核验',{exact:true}).count(),0,'a valid original run remains usable');
   assert.equal(await storage.evaluate(node=>node.open),false,'manual version selection starts fresh instead of restoring a different record disclosure');
   await records.getByRole('tab',{name:'封存证据',exact:true}).click();
   assert.equal(await records.getByText('原记录结构待核验',{exact:true}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'records metadata stays inside the native mobile viewport');
   if(out)await records.screenshot({path:path.join(out,'records-storage-'+width+'.png')});
   assert.deepEqual(errors,[]);assert.equal(calls.some(c=>c.method!=='GET'),false);
   results.push({width,legacyRun:legacy.hash,validRun:valid.runId,legacyRawExportPreserved:true,automaticReadDisclosureRetained:true,tabReads:0,stableViewFiles:cost.verifiedFiles,committedJsonBytes:cost.committedJsonBytes,readAttempts:cost.attempts??null,completeBufferReads:cost.completeBufferReads??null,completeBufferBytes:cost.completeBufferBytes??null,errors});await context.close();
  }
  assert.equal(JSON.stringify(S.readEvents(root)),original,'view/export does not rewrite or delete committed records');
  const result={scope:'native-workspace-GET-original-records-legacy-and-storage',actualDevice:false,synthetic:true,externalMessages:0,results};
  if(out)fs.writeFileSync(path.join(out,'records-storage-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await browser?.close();await app?.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
