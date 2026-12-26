#!/usr/bin/env node
'use strict';
// Original private journals -> authenticated worker/HTTP -> actual nova route.
// Inputs are synthetic; this is not a production or market-effectiveness claim.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {seedPickLinkage}=require('../tests/helpers/pick-linkage-fixture');
const {clock,seedMatureForecasts,registerModelCounterexamples,freezeManualSelection}=require('../tests/helpers/review-case-fixture');
const {dailyReview}=require('../src/core/daily-pick-review');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-workspace');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const output=process.argv[2]||process.env.FAYO_REVIEW_LINKAGE_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'review-linkage'):null);
const endpoint=(day,query={})=>'/api/decision-center/pick-review?'+new URLSearchParams({day,...query});
function journalState(f){
 return {research:S.readEvents(f.cfg.workspaceRoot),forecasts:S.readEvents(require('../src/core/model-forward-evaluation').rootFor(f.cfg.workspaceRoot)),
  manual:S.readEvents(f.cfg.manualRoot),picks:Object.fromEntries(f.selectionDays.map(day=>[day,S.readEvents(path.join(f.cfg.root,day))]))};
}
async function run(){
 if(!output)throw Error('需要隔离浏览器核验输出目录');fs.mkdirSync(output,{recursive:true});
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-review-linkage-browser-'));
 let browser,server;const readers=[],errors=[],consoleErrors=[],external=[],writes=[],assetPromises=[];
 try{
  const forecasts=seedMatureForecasts(path.join(root,'research')),f=seedPickLinkage(root,{extraControls:12}),mainDay=f.selectionDays[1];
  f.cfg.manualRoot=path.join(root,'manual');
  const manual=freezeManualSelection(f.cfg.manualRoot,{at:Date.parse(mainDay+'T10:10:00+08:00'),signalId:'2'.repeat(64)});
  manual.recordNotExecuted(Date.parse(mainDay+'T10:11:00+08:00'));
  const knowledge=registerModelCounterexamples(f.cfg.workspaceRoot,forecasts,{now:f.after+100});
  const saved=dailyReview({...f.cfg,day:mainDay,now:f.after+1200,save:true});
  f.now=f.after+1500;fs.writeFileSync(f.clockFile,String(f.now));
  const env={V6_DAILY_PICK_DIR:f.cfg.root,V6_RESEARCH_WORKSPACE_DIR:f.cfg.workspaceRoot,V6_RESEARCH_CALENDAR_FILE:f.cfg.calendarFile,V6_MANUAL_DECISION_LOOP_DIR:f.cfg.manualRoot};
  const prior=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  try{Object.assign(process.env,env);server=await createFixture({count:0,clockFile:f.clockFile});}
  finally{for(const k of Object.keys(env))if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];}
  const origin='http://127.0.0.1:'+server.port,read=async(day=mainDay,query={})=>{
   const response=await server.request(endpoint(day,query));assert.equal(response.status,200);assert.equal(response.body.ok,true,JSON.stringify(response.body));
   assert.match(response.headers['cache-control'],/private.*no-store/);return response.body.result;
  };
  const original=await read(),initialJournal=journalState(f),initialCases=original.caseIndex,caseIds=initialCases.cases.map(c=>c.id);
  assert.equal(original.reviewHash,saved.reviewHash);assert.equal(initialCases.counts.loss,1);assert.equal(initialCases.counts.missing,61);
  assert.equal(initialCases.counts.nonexecution,1);assert.equal(initialCases.counts.modelCounterexample,2);assert.equal(initialCases.counts.total,65);
  assert.equal(initialCases.pagination.hasMore,true);assert.equal(original.counts.selected,1);assert.equal(original.counts.down,1);
  const wholePeriod=await read(f.day),group=wholePeriod.strategyEvaluation.groups.find(g=>g.strategy==='volume'&&g.horizon===1);
  assert.deepEqual([group.expectedSamples,group.observed,group.up,group.down,group.unknown],[3,2,1,1,1]);
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  async function open(width){
   const context=await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'});
   await context.route('**/*',route=>{const request=route.request(),url=new URL(request.url());if(url.origin!==origin){external.push(url.href);return route.abort();}
    if(request.method()!=='GET')writes.push({method:request.method(),path:url.pathname});return route.continue();});
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},server.token);
   const page=await context.newPage(),reads=[];page.setDefaultTimeout(15000);
   page.on('pageerror',e=>errors.push({width,message:e.message}));page.on('console',m=>{if(m.type()==='error')consoleErrors.push({width,message:m.text(),url:m.location().url});});
   page.on('response',response=>{
    const url=new URL(response.url());
    if(url.pathname==='/api/decision-center/pick-review')reads.push({query:url.search,status:response.status()});
    if(['/nova/daily-pick-review.mjs','/nova/operations.js','/nova/app.js'].includes(url.pathname))assetPromises.push(response.body().then(bytes=>({width,path:url.pathname,sha256:sha(bytes)})));
   });
   const route='/nova/index.html'+'#/assets/daily-review';await page.goto(origin+route);
   const section=page.locator('.fy-pick-review');
   // Let the initial detail query finish before asking the same worker for a
   // different day. The intentional out-of-order case is exercised below.
   const opened=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/decision-center/pick-review'&&r.ok());
   await section.getByText('逐股依据和后续走势',{exact:true}).click();
   const initial=await (await opened).json();assert.equal(initial.ok,true);
   await section.locator('button:enabled').filter({hasText:'重新读取原复盘'}).waitFor();
   if(initial.result.day!==f.day)await requestVia({page,section},()=>section.getByLabel('冻结名单日期',{exact:true}).fill(f.day),f.day);
   const evaluationPanel=section.locator('[data-review-strategy-evaluation]'),evaluation=wholePeriod.strategyEvaluation;
   await evaluationPanel.getByText(/冻结 3 条/).waitFor();
   await evaluationPanel.getByText('查看 '+evaluation.groups.length+' / '+evaluation.totalGroups+' 组只读评估',{exact:true}).click();
   for(const g of evaluation.groups){
    const row=evaluationPanel.locator('details > p').filter({hasText:'volume · T+'+g.horizon+' ·'});assert.equal(await row.count(),1);
    assert.match(await row.innerText(),new RegExp(' · '+g.source+' / 未复权 ·'));assert.equal(g.priceBasis,'unadjusted');
   }
   assert.equal(await evaluationPanel.getByText(/另有 .* 组本次未展开/).count(),evaluation.truncatedGroups?1:0);
   assert.match(await evaluationPanel.innerText(),/正式权重保持不变/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'expanded original strategy source/basis must not overflow');
   await evaluationPanel.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'review-strategy-'+width+'.png')});
   const r={width,route,page,context,section,reads};readers.push(r);await changeDay(r,mainDay);return r;
  }
  async function requestVia(r,action,day=mainDay,query={}){
   const response=r.page.waitForResponse(response=>{
    const url=new URL(response.url());return url.pathname==='/api/decision-center/pick-review'&&url.searchParams.get('day')===day&&
     Object.entries(query).every(([k,v])=>url.searchParams.get(k)===String(v));
   });
   await action();const result=await (await response).json();assert.equal(result.ok,true,JSON.stringify(result));
   // The network response may finish before the application has rendered it.
   // A source-only withdrawal keeps the old receipt hash, so that hash alone
   // cannot distinguish the stale DOM from the current read.
   await r.section.locator('button:enabled').filter({hasText:'重新读取原复盘'}).waitFor();
   return result.result;
  }
  async function changeDay(r,day){
   const result=await requestVia(r,()=>r.section.getByLabel('冻结名单日期',{exact:true}).fill(day),day);
   await r.section.getByRole('heading',{name:new RegExp('所选日期选股复盘.*'+day)}).waitFor();
   await r.section.locator('[data-review-case-index]').waitFor();return result;
  }
  async function search(r,{code='',category=''}={}){
   await r.section.getByLabel('案例证券代码',{exact:true}).fill(code);await r.section.getByLabel('案例类型',{exact:true}).selectOption(category);
   const result=await requestVia(r,()=>r.section.getByRole('button',{name:'检索原案例',exact:true}).click(),mainDay,
    {...(code?{caseCode:code}:{}),...(category?{caseCategory:category}:{})});
   await r.section.locator('[data-review-case-index]').getByText(new RegExp('匹配 '+result.caseIndex.matchedCases+' 条')).waitFor();
   assert.deepEqual(result.caseIndex.counts,initialCases.counts);assert.equal(result.counts.selected,1);assert.equal(result.counts.down,1);return result;
  }
  async function assertCaseBasis(r,result){
   const panel=r.section.locator('[data-review-case-index]'),receipt=panel.locator('[data-review-case-receipt]');
   const matches=result.reviewHistory.rows.filter(row=>row.reviewHash===result.caseIndex.reviewHash);assert.equal(matches.length,1);
   await receipt.filter({hasText:new RegExp(result.caseIndex.reviewHash)}).waitFor();
   assert.equal(await receipt.getAttribute('data-recorded-at'),String(matches[0].recordedAt));
   assert.match(await receipt.innerText(),/案例所用原回验：保存时点/);
   assert.equal(await r.section.getByLabel('回验记录',{exact:true}).locator('option[value=""]').innerText(),'最新已保存回验记录');
   assert.match(await panel.locator('[data-review-case-basis]').innerText(),/窗口结果和执行案例按所用已保存回验读取；模型反例按查阅截止时点的原知识版本读取。旧回验记录不认证当前价格来源仍有效。/);
   assert.match(await r.section.locator('[data-review-strategy-cutoff]').innerText(),/按查阅截止 .* 重核原行情档案/);
  }
  for(const width of [1440,390]){
   const r=await open(width),panel=r.section.locator('[data-review-case-index]');
   await assertCaseBasis(r,original);
   for(const kind of ['window-loss','window-evidence','manual-nonexecution','model-counterexample'])assert.ok(await panel.locator('[data-review-case="'+kind+'"]').count()>0);
   assert.match(await panel.innerText(),/原范围 65 条/);assert.match(await panel.innerText(),/仅按同股同源关联，不认证该次选股误判/);
   const model=panel.locator('[data-review-case="model-counterexample"]').first();await model.getByText('原证据引用',{exact:true}).click();
   const originalModel=initialCases.cases.find(c=>c.kind==='model-counterexample');
   for(const key of ['forecastId','modelKey','outcomeRunId','knowledgeRecordId','knowledgeKey','sourceId','sourceFingerprint'])assert.match(await model.innerText(),new RegExp(originalModel[key]));
   assert.match(await model.innerText(),/结果知晓时点 .*知识记录时点 .*知识有效期至/);
   const notExecuted=panel.locator('[data-review-case="manual-nonexecution"]');await notExecuted.getByText('原证据引用',{exact:true}).click();
   assert.match(await notExecuted.innerText(),new RegExp(manual.frozen.recordId));
   const summary=await r.section.locator('.fy-pick-review-summary').innerText();
   const next=await requestVia(r,()=>panel.getByRole('button',{name:'下一页案例',exact:true}).click(),mainDay,{caseOffset:50});
   await panel.getByText('匹配 65 条 · 当前 51–65',{exact:true}).waitFor();assert.equal(next.caseIndex.cases.length,15);
   assert.equal(new Set([...caseIds,...next.caseIndex.cases.map(c=>c.id)]).size,65);assert.deepEqual(next.caseIndex.counts,initialCases.counts);
   const filter=await search(r,{code:'600000',category:'modelCounterexample'});assert.equal(filter.caseIndex.pagination.offset,0);assert.equal(filter.caseIndex.matchedCases,2);
   assert.equal(await panel.locator('[data-review-case]').count(),2);assert.equal(await r.section.locator('.fy-pick-review-summary').innerText(),summary);
   const blank=await search(r,{code:'000001',category:'nonexecution'});assert.equal(blank.caseIndex.matchedCases,0);assert.equal(await panel.locator('[data-review-case]').count(),0);
   await search(r);assert.equal(await panel.locator('[data-review-case]').count(),50);
   // Actual HTTP responses are held after the worker has finished. The stale
   // result must not replace a later selected day when it finally arrives.
   let release,seen,finished,held=false;const gate=new Promise(resolve=>{release=resolve;}),intercepted=new Promise(resolve=>{seen=resolve;}),settled=new Promise(resolve=>{finished=resolve;});
   const matcher='**/api/decision-center/pick-review?**',handler=async route=>{
    const url=new URL(route.request().url());if(held||url.searchParams.get('day')!==f.selectionDays[0])return route.continue();
    held=true;const response=await route.fetch();seen();await gate;try{await route.fulfill({response});}catch{}finally{finished();}
   };
   await r.page.route(matcher,handler);await r.section.getByLabel('冻结名单日期',{exact:true}).fill(f.selectionDays[0]);await intercepted;
   await changeDay(r,f.day);release();await settled;await r.page.unroute(matcher,handler);
   assert.match(await r.section.locator('h2').innerText(),new RegExp(f.day));assert.equal(await panel.locator('[data-review-case="window-loss"]').count(),0);
   assert.equal(await r.section.getByRole('heading',{name:/600000.*首次入选/}).count(),0);await changeDay(r,mainDay);
   // Display-only metadata negatives use the actual read response. Missing or
   // unmatched case hashes must not borrow the latest history time or asOf.
   for(const unknownHash of [null,'f'.repeat(64)]){
    const metadataOnly=async route=>{const response=await route.fetch(),body=await response.json();body.result.caseIndex.reviewHash=unknownHash;await route.fulfill({response,json:body});};
    await r.page.route(matcher,metadataOnly);
    await requestVia(r,()=>r.section.getByRole('button',{name:'检索原案例',exact:true}).click());
    const receipt=panel.locator('[data-review-case-receipt]');await receipt.filter({hasText:/保存时点未知，未找到唯一匹配的原回验记录/}).waitFor();
    assert.equal(await receipt.getAttribute('data-recorded-at'),'');
    assert.match(await receipt.innerText(),unknownHash?new RegExp(unknownHash):/回验哈希未知/);
    await r.page.unroute(matcher,metadataOnly);
   }
   await requestVia(r,()=>r.section.getByRole('button',{name:'检索原案例',exact:true}).click());await assertCaseBasis(r,original);
   assert.ok(await r.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'native viewport must not overflow');
   await panel.scrollIntoViewIfNeeded();await r.page.screenshot({path:path.join(output,'review-linkage-'+width+'.png')});
  }
  assert.deepEqual(journalState(f),initialJournal,'browser review/search/pagination are pure reads');
  // An original source withdrawal and a real later outcome receipt keep the
  // old failure addressable via the existing review-history selector.
  f.append([],f.after+2000,{status:'withdrawn'});
  f.now=f.after+2500;fs.writeFileSync(f.clockFile,String(f.now));
  const sourceOnly=await read(),sourceOnlyPeriod=await read(f.day),sourceOnlyGroup=sourceOnlyPeriod.strategyEvaluation.groups.find(g=>g.strategy==='volume'&&g.horizon===1);
  const oldLoss=initialCases.cases.find(c=>c.kind==='window-loss'),retainedLoss=sourceOnly.caseIndex.cases.find(c=>c.id===oldLoss.id);
  assert.deepEqual(retainedLoss,oldLoss);assert.equal(sourceOnly.reviewHash,original.reviewHash);
  assert.deepEqual(sourceOnly.caseIndex.counts,initialCases.counts);assert.deepEqual([sourceOnlyGroup.expectedSamples,sourceOnlyGroup.observed,sourceOnlyGroup.unknown],[3,0,3]);
  const sourceOnlyJournal=journalState(f);assert.deepEqual(sourceOnlyJournal.picks,initialJournal.picks,'price withdrawal alone has no new outcome receipt');
  for(const r of readers){
   await requestVia(r,()=>r.section.getByRole('button',{name:'检索原案例',exact:true}).click());await assertCaseBasis(r,sourceOnly);
   const panel=r.section.locator('[data-review-case-index]');assert.equal(await panel.locator('[data-review-case="window-loss"]').count(),1);
   const evaluation=r.section.locator('[data-review-strategy-evaluation]'),groups=sourceOnly.strategyEvaluation.groups;
   const group=groups.find(g=>g.strategy==='volume'&&g.horizon===1);assert.equal(group.observed,0);
   const sourceRow=evaluation.locator('details > p').filter({hasText:'volume · T+1 ·'});
   assert.deepEqual([group.expectedSamples,group.down,group.unknown],[2,0,2]);
   // The original disclosure may stay open across a redraw. Wait for the
   // withdrawn-source counts to arrive before opening the current section.
   await sourceRow.filter({hasText:'已回验 0，收低 0，未知 '+group.unknown}).waitFor({state:'attached'});
   const disclosure=evaluation.getByText('查看 '+groups.length+' / '+sourceOnly.strategyEvaluation.totalGroups+' 组只读评估',{exact:true});
   if(!await disclosure.evaluate(el=>el.closest('details').open))await disclosure.click();
   await sourceRow.waitFor({state:'visible'});
   assert.match(await sourceRow.innerText(),new RegExp('已回验 0，收低 0，未知 '+group.unknown));
   assert.ok(await r.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await panel.locator('[data-review-case-receipt]').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
   const receiptBox=await panel.locator('[data-review-case-receipt]').boundingBox(),basisBox=await panel.locator('[data-review-case-basis]').boundingBox();
   assert.ok(receiptBox&&basisBox&&receiptBox.y>=0&&basisBox.y+basisBox.height<=r.page.viewportSize().height,'saved receipt time/hash and evidence basis must be inside the new scenario screenshot');
   await r.page.screenshot({path:path.join(output,'review-linkage-source-withdrawn-only-'+r.width+'.png')});
  }
  assert.deepEqual(journalState(f),sourceOnlyJournal,'current source recheck and saved case reads never write new outcomes');
  const changed=dailyReview({...f.cfg,day:mainDay,now:f.after+3000,save:true});
  const withdrawn=clock(f.after+4000,()=>W.saveSettings(f.cfg.workspaceRoot,{action:'withdraw-knowledge',requestId:'review_browser_knowledge_withdrawal',expectedRevision:2,
   value:{recordId:knowledge.saved.hash}},{beforeCommit:()=>true}));
  f.now=f.after+5000;fs.writeFileSync(f.clockFile,String(f.now));
  const current=await read(),currentPeriod=await read(f.day),currentGroup=currentPeriod.strategyEvaluation.groups.find(g=>g.strategy==='volume'&&g.horizon===1);
  assert.deepEqual([currentGroup.expectedSamples,currentGroup.observed,currentGroup.unknown],[3,0,3]);
  assert.equal(current.reviewHash,changed.reviewHash);assert.equal(current.caseIndex.counts.loss,0);
  const withdrawnCases=current.caseIndex.cases.filter(c=>c.kind==='model-counterexample');assert.equal(withdrawnCases.length,2);
  for(const c of withdrawnCases){assert.equal(c.status,'withdrawn');assert.equal(c.usableForResearch,false);assert.equal(c.withdrawal.id,withdrawn.hash);}
  const currentJournal=journalState(f);
  for(const r of readers){
   const panel=r.section.locator('[data-review-case-index]');
   await requestVia(r,()=>r.section.getByRole('button',{name:'检索原案例',exact:true}).click());
   await panel.getByText(new RegExp('原范围 '+current.caseIndex.counts.total+' 条')).waitFor();
   assert.equal(await panel.locator('[data-review-case="window-loss"]').count(),0);
   assert.equal(await panel.locator('[data-review-case="model-counterexample"]').filter({hasText:'已撤回'}).count(),2);
   const history=r.section.getByLabel('回验记录',{exact:true});await history.waitFor();
   const replay=await requestVia(r,()=>history.selectOption(String(f.after+1200)),mainDay,{asOf:f.after+1200});
   await panel.locator('[data-review-case="window-loss"]').waitFor();assert.equal(replay.reviewHash,original.reviewHash);
   await assertCaseBasis(r,replay);
   assert.deepEqual(replay.caseIndex.counts,original.caseIndex.counts);
   assert.ok(replay.caseIndex.cases.filter(c=>c.kind==='model-counterexample').every(c=>c.status==='current-research'&&c.usableForResearch));
   await requestVia(r,()=>history.selectOption(''));await panel.getByText(new RegExp('原范围 '+current.caseIndex.counts.total+' 条')).waitFor();
   await assertCaseBasis(r,current);
   assert.equal(await panel.locator('[data-review-case="window-loss"]').count(),0);
   assert.ok(await r.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await panel.scrollIntoViewIfNeeded();await r.page.screenshot({path:path.join(output,'review-linkage-withdrawn-'+r.width+'.png')});
  }
  assert.deepEqual(journalState(f),currentJournal);assert.deepEqual(currentJournal.research.slice(0,initialJournal.research.length),initialJournal.research);
  for(const day of f.selectionDays)assert.deepEqual(currentJournal.picks[day].slice(0,initialJournal.picks[day].length),initialJournal.picks[day]);
  assert.equal((await server.request(endpoint(mainDay,{asOf:f.now+1}))).body.ok,false,'future replay is rejected by the original HTTP route');
  const denials=[];for(const [role,token] of [['anonymous',''],['view',server.viewerToken]]){
   const denial=await server.request(endpoint(mainDay),'GET',null,token);assert.equal(denial.body.result,undefined);assert.equal(denial.body.locked,true);
   if(role==='anonymous')assert.equal(denial.body.needPassword,true);else{assert.equal(denial.status,403);assert.equal(denial.body.ok,false);assert.equal(denial.body.needPassword,true);}
   denials.push({role,status:denial.status,locked:denial.body.locked,readOnly:denial.body.readOnly??null,needPassword:denial.body.needPassword??null});
  }
  const viewer=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),viewerRequests=[];
  await viewer.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','view');},server.viewerToken);
  await viewer.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const viewerPage=await viewer.newPage();viewerPage.on('request',r=>{if(new URL(r.url()).pathname==='/api/decision-center/pick-review')viewerRequests.push(r.url());});
  await viewerPage.goto(origin+'/nova/index.html#/assets/daily-review');await viewerPage.locator('.fy-gate input[name=password]').waitFor();
  assert.equal(await viewerPage.locator('[data-review-case-index]').count(),0);assert.deepEqual(viewerRequests,[]);await viewer.close();
  const assets=await Promise.all(assetPromises);assert.ok(assets.filter(a=>a.path==='/nova/daily-pick-review.mjs').length>=2);
  for(const asset of assets)assert.equal(asset.sha256,sha(fs.readFileSync(path.join(__dirname,'../public',asset.path))),'actual native asset bytes match source');
  assert.deepEqual(external,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.deepEqual(consoleErrors,[]);
  const report={passed:true,formalAcceptance:false,scope:'synthetic-original-journals-authenticated-worker-http-native-nova',productionDeployed:false,physicalDevices:false,realMarketCertified:false,
   views:readers.map(r=>({width:r.width,route:r.route,reads:r.reads,overflow:false})),originalReviewHash:original.reviewHash,currentReviewHash:current.reviewHash,
   originalCaseCounts:initialCases.counts,withdrawnCaseCounts:current.caseIndex.counts,strategyBefore:[3,2,1],strategyAfter:[3,0,3],
   sourceWithdrawalBeforeNewOutcome:{savedReviewHash:sourceOnly.reviewHash,retainedLossCaseId:retainedLoss.id,savedReceiptRecordedAt:sourceOnly.reviewHistory.rows.find(r=>r.reviewHash===sourceOnly.reviewHash).recordedAt,
    originalStatus:retainedLoss.status,originalReceiptUsableForResearch:retainedLoss.usableForResearch,currentStrategy:[3,0,3],noNewOutcomes:true,bothViewportsExplicitlyDistinguishSavedReceipt:true},
   exactSavedReceiptHashAndTimeVisible:true,modelOutcomeAndKnowledgeTimeLabelsDistinct:true,unknownReceiptMetadataDisplay:{nullHash:true,unmatchedHash:true,scope:'display-only-negative-response-over-original-read'},
   strategyGroupDisplay:{shown:wholePeriod.strategyEvaluation.groups.length,total:wholePeriod.strategyEvaluation.totalGroups,omitted:wholePeriod.strategyEvaluation.truncatedGroups,
    originalSourceBasisVisible:true,expandedCountVerified:true,truncatedGroupNoticeExercised:wholePeriod.strategyEvaluation.truncatedGroups>0},
   allFourCaseKindsVisible:true,originalReferencesVerified:true,paginationPreservesDenominators:true,filtersBeforePagination:true,lateDayResponseIgnored:true,
   sourceWithdrawalRechecked:true,withdrawnKnowledgeAuditable:true,historicalReviewSelectorVerified:true,futureReplayRejected:true,viewerPrivateReads:0,denials,
   originalJournalPrefixesPreserved:true,browserReadWrites:writes,consoleErrors,pageErrors:errors,externalRequests:external,actualAssets:assets};
  fs.writeFileSync(path.join(output,'review-linkage-browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }catch(error){
  for(const r of readers){try{fs.writeFileSync(path.join(output,'failure-'+r.width+'.txt'),String(error.stack)+'\n'+await r.page.locator('body').innerText());await r.page.screenshot({path:path.join(output,'failure-'+r.width+'.png'),fullPage:true});}catch{}}
  throw error;
 }finally{for(const r of readers)await r.context.close();await browser?.close();await server?.close();fs.rmSync(root,{recursive:true,force:true});}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
