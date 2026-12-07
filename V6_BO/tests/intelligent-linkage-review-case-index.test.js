'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildReviewCaseIndex}=require('../src/core/pick-review-diagnostics');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const S=require('../src/core/research-workspace-store'),K=require('../src/core/research-knowledge-index');
const W=require('../src/core/research-workspace');
const {clock,seedKnowledge,freezeManualSelection}=require('./helpers/review-case-fixture');
const {executionEvidence}=require('../src/core/pick-execution-evidence');
const researchFixture=require('./helpers/research-workspace-fixtures');
const close=d=>Date.parse(d+'T15:10:00+08:00'),end=d=>Date.parse(d+'T16:30:00+08:00');
// All prices, forecasts and calendars below are synthetic. The actual private
// journal writers, readers, original projections and as-of checks are used.
function setup(t,day='2026-11-02'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-review-cases-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const at=Date.parse(day+'T10:00:00+08:00'),dates=Array.from({length:43},(_,i)=>new Date(Date.parse(day)+(i-1)*86400000).toISOString().slice(0,10));
 const sessions=dates.filter(d=>d>day&&![0,6].includes(new Date(d).getUTCDay())).slice(0,20),calendarFile=path.join(dir,'synthetic-calendar.json');
 fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-review-case-calendar',from:dates[0],to:dates.at(-1),
  firstObservedAt:new Date(at-2*86400000).toISOString(),sessions:dates.map(date=>({date,open:![0,6].includes(new Date(date).getUTCDay())}))}));
 const cfg={dir,root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),manualRoot:path.join(dir,'manual'),calendarFile,day,at,sessions,authorize:()=>true,sequence:0};
 const decisionId='a'.repeat(64),board={authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'synthetic-review-case-v1',
  scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green'},reasons:[],reviewControls:[],cards:[{authority:'fayo-decision-center',code:'600000',day,decisionId,reason:'合成冻结选择',
   priceBasis:'unadjusted',plan:{decisionId,buyLow:9,buyHigh:10,target:12,stop:8},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}]};
 cfg.frozen=freezeBoard(cfg.root,board,{now:at,authorize:cfg.authorize,calendarFile});return cfg;
}
const bars=cfg=>cfg.sessions.map(date=>({date,open:10,high:12,low:8,close:10.5,volume:100,knownAt:close(date)+1000,corporateAction:false,corporateActionKnownAt:close(date)}));
function observe(cfg,rows,now=end(cfg.sessions.at(-1))){
 return S.appendEvent(cfg.workspaceRoot,'analysis',{asOf:now-1,symbol:'600000',provider:'tencent',priceBasis:'unadjusted',observationHash:'f'.repeat(64),bars:rows},
  {requestId:'review_case_observation_'+(++cfg.sequence),now});
}
const review=(cfg,now=end(cfg.sessions.at(-1))+1000,save=true)=>dailyReview({...cfg,now,save});
const index=(cfg,r,asOf,extra={})=>buildReviewCaseIndex({day:cfg.day,rows:r.rows,reviewHash:r.reviewHash,asOf,knowledge:K.readKnowledgeIndex(cfg.workspaceRoot,{asOf}),...extra});
const copy=x=>structuredClone(x);
function snapshots(cfg){return {picks:S.readEvents(path.join(cfg.root,cfg.day)),research:S.readEvents(cfg.workspaceRoot),manual:S.readEvents(cfg.manualRoot)};}

test('L33 original five-window losses are indexed without changing the original T+1 denominator or inferring a prediction error',t=>{
 const cfg=setup(t),rows=bars(cfg),now=end(cfg.sessions.at(-1))+1000;
 for(const [h,value] of [[3,9.2],[5,9],[10,9.6],[20,9.4]])rows[h-1].close=value;
 observe(cfg,rows);const r=review(cfg,now),prior=copy(r),journal=snapshots(cfg),result=index(cfg,r,now);
 assert.equal(result.status,'available');assert.deepEqual(result.cases.map(c=>c.horizon),[3,5,10,20]);assert.equal(result.counts.loss,4);
 assert.equal(result.counts.modelCounterexample,0);assert.equal(result.counts.nonexecution,0);
 assert.equal(r.diagnostics.recent.failureCounts.down,0);assert.deepEqual(r.diagnostics.failureCases,[]);
 for(const c of result.cases){assert.equal(c.freezeHash,cfg.frozen.hash);assert.equal(c.kind,'window-loss');assert.equal(c.selectionErrorCertified,false);assert.equal(c.reviewHash,r.reviewHash);assert.ok(c.archiveHash);}
 assert.deepEqual(index(cfg,review(cfg,now,false),now),result);assert.deepEqual(r,prior);assert.deepEqual(snapshots(cfg),journal);
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);assert.equal(result.changesWeights,false);
});

test('L33 missing original intermediate evidence persists in the journal and replays at the original cutoff after later completion',t=>{
 const cfg=setup(t),original=bars(cfg),now=end(cfg.sessions.at(-1))+1000;
 observe(cfg,original.filter((_,i)=>i!==1));const first=review(cfg,now),oldIndex=index(cfg,first,now),oldJournal=snapshots(cfg);
 assert.deepEqual(oldIndex.cases.map(c=>[c.horizon,c.status]),[[3,'missing-bar'],[5,'missing-bar'],[10,'missing-bar'],[20,'missing-bar']]);
 observe(cfg,original,now+1000);const latest=review(cfg,now+2000);assert.equal(index(cfg,latest,now+2000).counts.missing,0);
 const replay=review(cfg,now,false);assert.deepEqual(index(cfg,replay,now),oldIndex);
 assert.deepEqual(S.readEvents(path.join(cfg.root,cfg.day)).slice(0,oldJournal.picks.length),oldJournal.picks);
 assert.deepEqual(S.readEvents(cfg.workspaceRoot).slice(0,oldJournal.research.length),oldJournal.research);
});

test('L33 actual manual not-executed receipt keeps its plan and clock; unknown and future executions never become nonexecution',t=>{
 const cfg=setup(t),manual=freezeManualSelection(cfg.manualRoot,{at:cfg.at,signalId:'a'.repeat(64)}),{plan,frozen}=manual;
 const before=review(cfg,cfg.at+500),beforeIndex=index(cfg,before,cfg.at+500);assert.equal(beforeIndex.counts.nonexecution,0);
 manual.recordNotExecuted(cfg.at+1000);
 const r=review(cfg,cfg.at+2000),journal=snapshots(cfg),result=index(cfg,r,cfg.at+2000),receipt=result.cases.find(c=>c.kind==='manual-nonexecution');
 assert.equal(result.counts.nonexecution,1);assert.equal(receipt.planRecordId,frozen.recordId);assert.equal(receipt.knownAt,cfg.at+1000);
 assert.equal(receipt.decisionId,plan.signalId);assert.equal(receipt.code,plan.code);assert.equal(receipt.brokerVerified,false);
 assert.match(receipt.nonexecutionReason,/条件未满足/);assert.equal(receipt.selectionErrorCertified,false);
 for(const patch of [{planRecordId:null},{recordedAt:cfg.at+2001},{symbol:'000001'},{decisionId:'b'.repeat(64)}]){
  const altered=copy(r);Object.assign(altered.rows[0].execution.settledReturn,patch);
  const x=index(cfg,altered,cfg.at+2000);assert.equal(x.counts.nonexecution,0);assert.ok(x.cases.some(c=>c.kind==='execution-evidence'&&c.usableForResearch===false));
 }
 assert.equal(index(cfg,review(cfg,cfg.at+500,false),cfg.at+500).counts.nonexecution,0);assert.deepEqual(snapshots(cfg),journal);
});

test('L33 original paper intent expiry/cancellation requires its own identity and update receipt; a pending plan is not a failed fill',t=>{
 const cfg=setup(t),now=cfg.at+10000,r=review(cfg,now),pick=r.rows[0];
 const item={code:pick.code,decisionId:pick.decisionId,planId:'original-plan',intendedDate:cfg.day,state:'waiting-condition',reason:'原条件计划状态',
  intent:{id:'original-intent',status:'pending',createdAt:cfg.at+100,updatedAt:cfg.at+200,expiresAt:cfg.at+100000},entry:null};
 const project=linked=>({...r,rows:[{...pick,execution:executionEvidence(pick,cfg.day,{paper:{reportHash:'c'.repeat(64),checklist:{items:[linked]}}},now)}]});
 assert.equal(index(cfg,project(item),now).counts.nonexecution,0);
 for(const status of ['cancelled','expired','unauthorized']){
  const linked={...item,intent:{...item.intent,status,expiresAt:status==='expired'?cfg.at+150:item.intent.expiresAt}},x=index(cfg,project(linked),now),c=x.cases.find(c=>c.kind==='paper-nonexecution');
  assert.equal(x.counts.nonexecution,1);assert.equal(c.status,status);assert.equal(c.planId,item.planId);assert.equal(c.reportHash,'c'.repeat(64));
  assert.equal(c.knownAt,item.intent.updatedAt);assert.equal(c.unfillableCertified,false);
  const altered=project(linked);altered.rows[0].execution.observationExecution.nonexecution.reportHash=null;
  assert.equal(index(cfg,altered,now).counts.nonexecution,0);
 }
 const premature=project({...item,intent:{...item.intent,status:'expired'}});
 assert.equal(index(cfg,premature,now).counts.nonexecution,0);
 const fill={eventId:'original-fill',source:'original-paper-ledger',price:10,quantity:100,executionAt:cfg.at+500,tradeDate:cfg.day};
 assert.equal(index(cfg,project({...item,intent:{...item.intent,status:'cancelled'},entry:fill}),now).counts.nonexecution,0);
});

test('L33 stable case identity deduplicates exact inputs and quarantines contradictory positive/negative receipts in either input order',t=>{
 const cfg=setup(t),rows=bars(cfg),now=end(cfg.sessions.at(-1))+1000;rows[2].close=9;observe(cfg,rows);const r=review(cfg,now),a=r.rows[0];
 const once=index(cfg,r,now),twice=index(cfg,{...r,rows:[a,copy(a)]},now);assert.deepEqual(twice.cases,once.cases);assert.equal(twice.coverage.duplicateRows,1);
 const changed=copy(a),w=changed.windows.find(w=>w.days===3);w.ohlc.close=11;w.changePct=10;w.rawChangePct=10;
 const x=index(cfg,{...r,rows:[a,changed]},now),y=index(cfg,{...r,rows:[changed,a]},now);
 assert.deepEqual(x.cases,y.cases);assert.equal(x.status,'partial');assert.equal(x.counts.loss,0);assert.equal(x.counts.missing,1);
 assert.equal(x.cases[0].id,once.cases[0].id);assert.equal(x.cases[0].status,'conflict');assert.equal(x.cases[0].changePct,null);assert.equal(x.cases[0].usableForResearch,false);
 const duplicated=copy(a);duplicated.windows.push(copy(duplicated.windows[1]));assert.equal(index(cfg,{...r,rows:[duplicated]},now).cases[0].status,'conflict');
});

test('L33 bounded pagination reports all inspected case counts and over-budget work without changing input or deleting archives',t=>{
 const cfg=setup(t),now=cfg.at+1000,r=review(cfg,now),template=r.rows[0],inputs=Array.from({length:2001},(_,i)=>({...template,freezeHash:S.digest(['synthetic-case-budget',i]),windows:[]}));
 const prior=copy(inputs),journal=snapshots(cfg),paged=index(cfg,{...r,rows:inputs},now,{offset:9998,limit:2});
 assert.equal(paged.status,'partial');assert.equal(paged.coverage.inspectedRows,2000);assert.equal(paged.coverage.rowsOverBudget,1);
 assert.equal(paged.counts.total,10000);assert.equal(paged.counts.missing,10000);assert.equal(paged.cases.length,2);assert.equal(paged.pagination.hasMore,false);
 assert.equal(paged.pagination.total,10000);assert.deepEqual(inputs,prior);assert.deepEqual(snapshots(cfg),journal);
 const page1=index(cfg,{...r,rows:inputs.slice(0,1)},now,{limit:2}),page2=index(cfg,{...r,rows:inputs.slice(0,1)},now,{offset:page1.pagination.nextOffset,limit:2});
 assert.equal(page1.counts.total,5);assert.equal(page1.pagination.nextOffset,2);assert.equal(new Set([...page1.cases,...page2.cases].map(c=>c.id)).size,4);
 for(const options of [{limit:101},{offset:-1},{limit:0},{offset:24001}])assert.equal(index(cfg,r,now,options).status,'unavailable');
});

test('L33 code and category filters run before pagination while preserving every original case denominator',t=>{
 const cfg=setup(t),observations=bars(cfg),now=end(cfg.sessions.at(-1))+1000;for(const h of [3,5,10,20])observations[h-1].close=9;
 observe(cfg,observations);const r=review(cfg,now),other=copy(r.rows[0]);other.code='000001';other.windows[0].status='missing-bar';
 const rows=[...r.rows,other],unfiltered=index(cfg,{...r,rows},now),options={code:'600000',category:'loss',limit:2};
 const first=index(cfg,{...r,rows},now,options),second=index(cfg,{...r,rows},now,{...options,offset:first.pagination.nextOffset});
 assert.deepEqual(first.filters,{code:'600000',category:'loss'});assert.equal(first.matchedCases,4);assert.equal(first.pagination.total,4);
 assert.equal(first.pagination.hasMore,true);assert.equal(second.pagination.hasMore,false);assert.equal(first.counts.loss,8);assert.equal(first.counts.missing,1);
 assert.deepEqual(first.counts,unfiltered.counts);assert.deepEqual(second.counts,unfiltered.counts);
 const expected=unfiltered.cases.filter(c=>c.code==='600000'&&c.category==='loss');assert.deepEqual([...first.cases,...second.cases],expected);
 const absent=index(cfg,{...r,rows},now,{code:'300001',category:'nonexecution'});assert.equal(absent.matchedCases,0);assert.deepEqual(absent.cases,[]);assert.deepEqual(absent.counts,unfiltered.counts);
 for(const filter of [{code:'60000'},{code:600000},{code:null},{category:'all'},{category:null}])assert.equal(index(cfg,r,now,filter).status,'unavailable');
 assert.deepEqual(r.diagnostics.failureCases,[]);assert.equal(r.diagnostics.recent.failureCounts.down,0);
});

test('L33 real knowledge counterexamples retain original forecast/model/outcome and version references without claiming selection misjudgment',t=>{
 const cfg=setup(t,researchFixture.dates[70]),seed=seedKnowledge(cfg),r=review(cfg,seed.now),knowledge=K.readKnowledgeIndex(cfg.workspaceRoot,{asOf:seed.now});
 const prior=snapshots(cfg),result=index(cfg,r,seed.now),cases=result.cases.filter(c=>c.kind==='model-counterexample');
 assert.equal(result.status,'available');assert.equal(cases.length,2);assert.equal(result.counts.modelCounterexample,2);
 for(const c of cases){
  const original=knowledge.rows[0].summary.errors.find(e=>e.forecastId===c.forecastId);
  for(const key of ['forecastId','modelKey','horizon','originDate','targetDate','pointKind','outcomeRunId','outcomeKnownAt','absoluteError','naiveError','inputFingerprint'])assert.deepEqual(c[key],original[key]);
  assert.equal(c.knowledgeKey,knowledge.rows[0].knowledgeKey);assert.equal(c.knowledgeRecordId,seed.saved.hash);assert.equal(c.knowledgeVersion,1);
  assert.equal(c.sourceId,seed.problem.problemId);assert.equal(c.sourceFingerprint,knowledge.rows[0].sourceFingerprint);assert.equal(c.usableForResearch,true);
  assert.equal(c.association,'related-original-model-counterexample');assert.equal(c.selectionErrorCertified,false);assert.equal(c.freezeHash,null);
  assert.equal(c.relatedSelections[0].freezeHash,cfg.frozen.hash);assert.equal(c.relatedSelections[0].knowledgeKnownBySelection,false);assert.equal(c.relatedSelections[0].originalSelectionUsageVerified,false);
  assert.deepEqual(c.references[0],knowledge.rows[0].references[0]);
 }
 assert.deepEqual(snapshots(cfg),prior);
 const wrong=copy(r);wrong.rows[0].source='eastmoney';const unmatched=index(cfg,wrong,seed.now);
 assert.equal(unmatched.counts.modelCounterexample,0);assert.equal(unmatched.coverage.unmatchedCounterexamples,2);
 assert.equal(index(cfg,r,seed.now,{knowledge:undefined}).status,'partial');assert.equal(index(cfg,r,seed.now,{knowledge:undefined}).counts.modelCounterexample,0);
});

test('L33 withdrawn and expired original knowledge stays auditable, unusable and stable across restart and historical replay',t=>{
 const cfg=setup(t,researchFixture.dates[70]),seed=seedKnowledge(cfg),r=review(cfg,seed.now),before=index(cfg,r,seed.now),modelCases=x=>x.cases.filter(c=>c.kind==='model-counterexample');
 const expired=index(cfg,r,seed.expiry);assert.equal(modelCases(expired).length,2);assert.ok(modelCases(expired).every(c=>c.status==='expired'&&c.usableForResearch===false));
 const withdrawn=clock(seed.now+1,()=>W.saveSettings(cfg.workspaceRoot,{action:'withdraw-knowledge',requestId:'review_case_knowledge_withdrawal',expectedRevision:2,value:{recordId:seed.saved.hash}},{beforeCommit:()=>true}));
 const journal=snapshots(cfg);delete require.cache[require.resolve('../src/core/pick-review-diagnostics')];
 const reopened=require('../src/core/pick-review-diagnostics').buildReviewCaseIndex({day:cfg.day,rows:r.rows,reviewHash:r.reviewHash,asOf:seed.now+1,knowledge:K.readKnowledgeIndex(cfg.workspaceRoot,{asOf:seed.now+1})});
 assert.deepEqual(modelCases(reopened).map(c=>c.id),modelCases(before).map(c=>c.id));
 for(const c of modelCases(reopened)){assert.equal(c.status,'withdrawn');assert.equal(c.usableForResearch,false);assert.equal(c.withdrawal.id,withdrawn.hash);assert.equal(c.knowledgeRecordId,seed.saved.hash);}
 assert.deepEqual(index(cfg,r,seed.now),before);assert.deepEqual(snapshots(cfg),journal);
});

test('L33 later correction keeps archived original model counterexamples but removes current usability and cannot backfill an earlier cutoff',t=>{
 const cfg=setup(t,researchFixture.dates[70]),seed=seedKnowledge(cfg),r=review(cfg,seed.now),before=index(cfg,r,seed.now);
 seed.analysis(73,seed.now+1,d=>{d.bars.at(-1).close+=.1;});
 const current=index(cfg,r,seed.now+1),cases=current.cases.filter(c=>c.kind==='model-counterexample');
 assert.equal(cases.length,2);assert.ok(cases.every(c=>c.status==='source-unavailable'&&c.usableForResearch===false));assert.deepEqual(index(cfg,r,seed.now),before);
 const futureKnowledge=K.readKnowledgeIndex(cfg.workspaceRoot,{asOf:seed.now+1});assert.equal(index(cfg,r,seed.now,{knowledge:futureKnowledge}).counts.modelCounterexample,0);
 const oldKnowledge=K.readKnowledgeIndex(cfg.workspaceRoot,{asOf:seed.now}),stale=index(cfg,r,seed.now+1,{knowledge:oldKnowledge});
 assert.equal(stale.status,'partial');assert.equal(stale.coverage.knowledgeStatus,'older-cutoff');assert.ok(stale.cases.filter(c=>c.kind==='model-counterexample').every(c=>c.usableForResearch===false));
});
