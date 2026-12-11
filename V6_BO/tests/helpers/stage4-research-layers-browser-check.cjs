'use strict';
// Original native routes + authenticated HTTP/worker/journal. Synthetic source
// observations, local model disabled, original response bytes never fabricated.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createFixture}=require('./v6-studio-fixture');
const S=require('../../src/core/research-workspace-store'),D=require('../../src/core/research-workspace-decision'),J=require('../../src/core/news-evidence-journal');
const {fixture}=require('./research-workspace-fixtures');
function bounded(p,stage){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('controlled original response not reached: '+stage)),20000);})]).finally(()=>clearTimeout(timer));}
(async()=>{
 const output=process.env.FAYO_LAYERS_QA_DIR||path.join(require('node:os').tmpdir(),'fayo-research-layer-browser');fs.mkdirSync(output,{recursive:true});
 const before=process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL,views=[];let app,browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const width of [1366,390]){
   process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL='0';app=await createFixture({count:0});
   if(process.env.FAYO_LAYERS_ORIGINAL_RECORDS==='1')fs.writeFileSync(path.join(app.tmp,'public/nova/research-records.js'),require('node:child_process').execFileSync('git',['show','569db5c47695ee909c9bb743a95aa79773c83a59:V6_BO/public/nova/research-records.js'],{cwd:path.resolve(__dirname,'../../..')}));
   if(before===undefined)delete process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;else process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL=before;
   const root=path.join(app.tmp,'data/research-workspace'),newsRoot=path.join(app.tmp,'data/news-evidence'),d=D.buildWorkspaceDecision(fixture());d.evidence=[];d.conditions=[];
   const raw={schemaVersion:1,source:'declared-isolated-source',eventId:'original-news',sourceRevisionId:'first',kind:'original',supersedes:null,url:'https://example.test/isolated',title:'合成原报告',body:'隔离样本，不代表真实披露',bodyScope:'declared-body',securities:[d.symbol],publishedAt:d.asOf-4000,receivedAt:d.asOf-3000,revisedAt:null};
   const original=J.appendBatch(newsRoot,[raw],{now:d.asOf-2000}).results[0].eventHash;
   for(const [id,system,field,value,op,threshold] of [['strength','research36','strength',80,'>=',70],['gpt:3:risk','gpt','riskScore',0,'<=',45],['fourteen:11','fourteen','11',2,'<',4]]){
    const n={symbol:d.symbol,source:id==='strength'?raw.source:d.provider,availableAt:d.asOf-1,receivedAt:d.asOf-1,sourceTimestamp:d.asOf-2,periodEnd:d.asOf-2,status:'observed-unverified',value,unit:'score-points',field,evidenceRef:id==='strength'?'news:'+original:d.observationHash};n.id=S.digest(n);d.evidence.push(n);
    d.conditions.push({id,system,version:'original-v1',field,value,op,threshold,status:'pass',evidenceIds:[n.id]});
   }
   const event=S.appendEvent(root,'analysis',d,{now:d.asOf,requestId:'layers-native-browser'}),origin='http://127.0.0.1:'+app.port;
   const metadataSaved=await app.request('/api/research/workspace','POST',{action:'preferences',requestId:'lineage-native-settings',expectedRevision:0,value:{objective:'LINEAGE_FREE_REQUEST_NEVER_COPY',horizonDays:20,excludedSymbols:['600001'],unresolved:['LINEAGE_PRIVATE_NOTE_NEVER_COPY']}});
   assert.equal(metadataSaved.status,200);assert.equal(metadataSaved.body.ok,true);
   const metadataRead=await app.request('/api/research/workspace'),lineage=metadataRead.body.result.storageReview.records.rows.find(r=>r.runId===metadataSaved.body.recordId)?.lineage;
   assert.equal(metadataRead.status,200);assert.equal(lineage.execution.status,'observed-local-worker');assert.equal(lineage.parameters.requested.expectedRevision,0);assert.equal(lineage.parameters.effective.horizonDays,20);assert.equal(lineage.output.recordHash,metadataSaved.body.recordId);
   const oldLineage=metadataRead.body.result.storageReview.records.rows.find(r=>r.runId===event.hash)?.lineage;assert.equal(oldLineage.execution.status,'unknown');assert.equal(oldLineage.workerIdentity,null);
   const archived=JSON.stringify(S.readEvents(root));
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),external=[],errors=[];
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},app.token);
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
   const pending=(endpoint,method='GET',accept=()=>true)=>page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()===method&&accept(r));
   const settled=()=>page.waitForFunction(()=>![...document.querySelectorAll('button')].find(b=>b.textContent==='读取研究档案')?.disabled);
   const automaticRead=async()=>{const r=pending('/api/research/workspace');await page.evaluate(()=>{document.activeElement?.blur();dispatchEvent(new Event('online'));});await r;await settled();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
   await page.goto(origin+(width===390?'/m':'/')+'#/lab/records',{waitUntil:'domcontentloaded'});
   const initial=pending('/api/research/workspace');await page.getByRole('button',{name:'读取研究档案',exact:true}).click();await initial;await settled();await page.getByRole('button',{name:'读取研究档案',exact:true}).focus();
   const storage=page.locator('[data-storage-review="true"]');await storage.locator(':scope > summary').click();await storage.getByText('本页原记录与血缘',{exact:true}).click();
   const observed=storage.locator('[data-research-lineage="observed-local-worker"]');await observed.waitFor({state:'attached'});assert.equal(await observed.count(),1,'actual worker record is observed, not an empty test subset');
   await observed.locator('..').locator(':scope > summary').click();await observed.locator(':scope > summary').click();
   for(const title of ['白名单请求参数','白名单实际参数','本地源码与输出摘要'])await observed.getByText(title,{exact:true}).click();
   const field=(label)=>observed.getByText(label,{exact:true}).locator('..').locator('dd');
   assert.equal(await field('线程ID').innerText(),String(lineage.workerIdentity.threadId));assert.equal(await field('Node版本').innerText(),lineage.workerIdentity.nodeVersion);assert.equal(await field('原作业ID').innerText(),lineage.workerIdentity.jobId);assert.equal(await field('原traceId').innerText(),lineage.workerIdentity.traceId);
   assert.equal(await field('预期版本').innerText(),'0');assert.equal(await field('原事件种类').innerText(),'preferences');assert.equal(await field('输出数据摘要').innerText(),lineage.output.dataHash);assert.equal(await field('输出记录摘要').innerText(),lineage.output.recordHash);
   assert.equal(await field('原工作器模块').innerText(),lineage.execution.source.modules.find(m=>m.id==='worker').sha256);assert.match(await field('运行发布SHA').innerText(),/未知/);assert.match(await field('随机种子').innerText(),/未知/);
   assert.doesNotMatch(await observed.innerText(),/LINEAGE_FREE_REQUEST|LINEAGE_PRIVATE_NOTE|\[object Object\]/);assert.ok(!(await observed.innerText()).includes(app.tmp));
   const legacy=storage.locator('[data-research-lineage="unknown"]');assert.equal(await legacy.count(),1);await legacy.locator('..').locator(':scope > summary').click();await legacy.locator(':scope > summary').click();assert.match(await legacy.innerText(),/未知（旧记录/);assert.doesNotMatch(await legacy.innerText(),/node-worker-thread|\[object Object\]/);
   const lineageGeometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(lineageGeometry.scroll<=lineageGeometry.width+2,'expanded actual lineage must fit PC and mobile');
   await page.screenshot({path:path.join(output,'research-lineage-'+width+'.png'),fullPage:true});await storage.locator(':scope > summary').click();
   await page.getByRole('heading',{name:'研究证据五问',exact:true}).waitFor();await page.getByRole('button',{name:'为什么入选？',exact:true}).click();
   let release,markHeld;const held=new Promise(resolve=>{markHeld=resolve;}),gate=new Promise(resolve=>{release=resolve;});
   const routePattern='**/api/research/evidence-workbench';
   await page.route(routePattern,async route=>{if(route.request().method()!=='POST')return route.continue();const response=await route.fetch();markHeld({status:response.status(),body:await response.json()});await gate;await route.fulfill({response});});
   const responsePromise=pending('/api/research/evidence-workbench','POST');await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).click();
   const originalReply=await bounded(held,'held-post/'+width);assert.equal(originalReply.status,200);assert.equal(originalReply.body.result.modelCalled,false);
   await automaticRead();assert.equal(await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).isDisabled(),true,'unchanged original source must retain the pending controls');
   release();const result=(await(await responsePromise).json()).result;await page.unroute(routePattern);
   assert.equal(result.comparison.modelCalls,0);assert.equal(result.researchLayers.runId,event.hash);assert.equal(result.counterEvidence.expectedDirections,4);
   await page.getByText('事实、计算与研究推断',{exact:true}).waitFor();await page.getByText('事实、计算与研究推断',{exact:true}).click();await page.getByText('四方向反证核验',{exact:true}).click();
   await page.locator('details').filter({has:page.getByText('事实、计算与研究推断',{exact:true})}).last().locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   await page.locator('details').filter({has:page.getByText('四方向反证核验',{exact:true})}).last().locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   await automaticRead();assert.equal(await page.getByText('事实、计算与研究推断',{exact:true}).count(),1,'same source retains completed result after automatic read');
   const body=await page.locator('.fy-main').innerText();for(const text of ['80 >= 70','原证据节点','本次说明查看截点','未取得已接受的模型推断','已核对 / 范围分母','同条件失败样本','无可核对成熟成本后样本'])assert.ok(body.includes(text),text);
   assert.doesNotMatch(body,/undefined|\[object Object\]/);const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=geometry.width+2);
   await page.screenshot({path:path.join(output,'research-layers-'+width+'.png'),fullPage:true});assert.equal(JSON.stringify(S.readEvents(root)),archived);
   const revisedAt=Date.now();J.appendBatch(newsRoot,[{...raw,sourceRevisionId:'withdrawn',kind:'retracted',supersedes:original,receivedAt:revisedAt,revisedAt}],{now:revisedAt});
   await automaticRead();assert.equal(await page.getByText('事实、计算与研究推断',{exact:true}).count(),0,'actual source withdrawal invalidates the old result');await page.getByText(/旧研究说明已失效/).waitFor();
   const secondData={...structuredClone(d),asOf:d.asOf+1,name:'合成后续版本'},second=S.appendEvent(root,'analysis',secondData,{now:Date.now(),requestId:'layers-native-second'});
   // Keep the real previous-run read in flight without charging its latency to
   // the latest-button response timeout. Neither response body is fabricated.
   let releaseOldRead;const oldReadGate=new Promise(resolve=>{releaseOldRead=resolve;}),oldReadPattern='**/api/research/workspace?runId='+event.hash;
   await page.route(oldReadPattern,async route=>{const response=await route.fetch();await oldReadGate;await route.fulfill({response});});
   const oldRequested=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/research/workspace'&&r.method()==='GET'&&new URL(r.url()).searchParams.get('runId')===event.hash);
   const oldRead=page.evaluate(async runId=>{const r=await fetch('/api/research/workspace?runId='+runId,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}});if(!r.ok)throw Error('isolated concurrent read failed');return r.json();},event.hash);
   oldRead.catch(()=>{}); // Observed below; avoid an unhandled rejection during failed-page cleanup.
   // Arm the unchanged HTTP response deadline at actual request dispatch.
   // Playwright's click retains its own unchanged action deadline. A transparent
   // route arms the listener before the request continues, without holding,
   // fetching, replacing or manufacturing the latest response body.
   let latest,markLatest;const latestStarted=new Promise(resolve=>{markLatest=resolve;}),latestPattern=/\/api\/research\/workspace(?:\?.*)?$/;
   await page.route(latestPattern,route=>{
    if(route.request().method()!=='GET'||new URL(route.request().url()).searchParams.has('runId'))return route.fallback();
    latest=pending('/api/research/workspace','GET',r=>!new URL(r.url()).searchParams.has('runId'));
    latest.catch(()=>{});markLatest();return route.fallback();
   });
   try{
    await oldRequested;
    await Promise.all([bounded(latestStarted,'latest-request-start/'+width).then(()=>releaseOldRead()),page.getByRole('button',{name:'返回最新版本',exact:true}).click()]);
    const latestBody=await(await latest).json();await settled();assert.equal(latestBody.result.selectedRun.id,second.hash);
    assert.equal((await oldRead).result.selectedRun.id,event.hash,'the concurrent original response retains its old run identity');
    await page.getByRole('heading',{name:'合成后续版本 600000',exact:true}).waitFor();assert.equal(await page.getByText('事实、计算与研究推断',{exact:true}).count(),0);
   }finally{releaseOldRead();await page.unroute(latestPattern);await page.unroute(oldReadPattern);}
   await page.getByRole('button',{name:'为什么入选？',exact:true}).click();const last=pending('/api/research/evidence-workbench','POST');await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).click();await last;await page.getByText('事实、计算与研究推断',{exact:true}).waitFor();
   const cutoff=new Date(d.asOf+28800000).toISOString().slice(0,16),cutoffValue=Date.parse(cutoff+':00+08:00'),cutoffRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/workspace'&&new URL(r.url()).searchParams.get('asOf')===String(cutoffValue));
   await page.getByLabel('历史时点 · 北京时间',{exact:true}).fill(cutoff);const cutoffBody=await(await cutoffRead).json();await settled();assert.equal(cutoffBody.result.asOf,cutoffValue);assert.equal(await page.getByText('事实、计算与研究推断',{exact:true}).count(),0,'explicit cutoff change cannot retain the prior result');
   const clearCutoff=pending('/api/research/workspace');await page.getByLabel('历史时点 · 北京时间',{exact:true}).fill('');await clearCutoff;await settled();
   await page.getByRole('button',{name:'为什么入选？',exact:true}).click();const fresh=pending('/api/research/evidence-workbench','POST');await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).click();await fresh;await page.getByText('事实、计算与研究推断',{exact:true}).waitFor();
   const access=JSON.parse(fs.readFileSync(path.join(app.tmp,'access.json'))),ids=Object.keys(access.devices);assert.equal(ids.length,1);
   const revoke=await app.request('/api/lock/revoke','POST',{id:ids[0]});assert.equal(revoke.body.ok,true);
   await page.locator('.fy-gate').waitFor({state:'visible',timeout:12000});assert.equal(await page.getByText('事实、计算与研究推断',{exact:true}).count(),0,'revocation removes retained private detail');assert.equal(await page.locator('[data-research-lineage]').count(),0,'revocation removes retained private lineage');assert.equal(await page.evaluate(()=>localStorage.getItem('qd_device')),null);
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(S.readEvents(root).slice(0,JSON.parse(archived).length),JSON.parse(archived));
   views.push({width,path:width===390?'/m#/lab/records':'/#/lab/records',actualWorkerLineageFromOriginalHTTP:true,allowlistedParametersZeroAndOutputMatchHTTP:true,oldRecordWorkerUnknown:true,noFreeRequestOrPrivatePathInLineage:true,noFakeReleaseOrSeed:true,originalHTTPAndWorker:true,originalResponseHeldWithoutBodyChanges:true,pendingAndCompletedSurviveSameSourceAutomaticRead:true,realSourceRetractionInvalidates:true,explicitRunChangeInvalidates:true,explicitCutoffChangeInvalidates:true,revocationClearsPrivateDOM:true,modelCalls:0,overflow:false});
   await context.close();await app.close();app=null;
  }
  const result={scope:'native PC/mobile routes and original isolated backend; synthetic source inputs, not physical iPhone or market effect',views,originalRecordsUnmodified:true,explicitFixtureNewRunAppended:true,originalNewsRetractionAppended:true,realNotificationsSent:0,productionDeployed:false};fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 }finally{if(before===undefined)delete process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;else process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL=before;if(browser)await browser.close();if(app)await app.close();}
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
