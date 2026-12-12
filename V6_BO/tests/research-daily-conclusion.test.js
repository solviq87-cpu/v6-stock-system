'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildDailyConclusion:build,renderDailyConclusion:render}=require('../src/core/research-daily-conclusion');
const D=require('../src/core/research-workspace-decision'),W=require('../src/core/research-workspace'),S=require('../src/core/research-workspace-store');
const {at,dates,fixture,native,event}=require('./helpers/research-workspace-fixtures');
const A=require('../src/core/research-workspace-analytics');
function item(symbol='600000'){
 return {symbol,name:'合成验证',signalId:'signal-'+symbol,horizon:5,expiresAt:at(71),quality:{usable:true},blockedBySafety:false,tradable:true,
  strategy:{version:'synthetic-v1',pass:true,riskFilter:{pass:true}},
  rationale:{symbol,asOf:at(70),rationaleVersion:'synthetic-rationale-v1',strategyVersion:'synthetic-v1',
   selection:{watchEligible:true,officialCandidate:false},reviewPriority:{lane:'observed-watch',order:0,missing:[],riskReasons:[],sourceStatus:'unique'},
   sector:{name:'合成行业',status:'imported-unverified'},conditions:{satisfied:[{id:'test',status:'reported-match'}],waiting:[],invalidation:['原证据失效']},risks:[],
   evidenceReferences:['feed','market','sector'].map(kind=>({kind,source:'tencent',tradeDate:dates[70],observedAt:at(70),knownAt:at(70),status:'observed-unverified'})),
   evidenceIndependence:{independenceCertified:false,independentConfirmations:null},limitations:['合成验证，不是市场效果证据']}};
}
function screen(items,sequence=1,time=at(70)){const data=D.screeningRecord({items},{asOf:time,provenance:'synthetic-test-only'});return {kind:'screen',data,sequence,recordedAt:time+sequence,hash:S.digest({data,sequence})};}
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-daily-conclusion-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {workspaceRoot:path.join(dir,'workspace'),observationRoot:path.join(dir,'observations')};}
test('daily conclusion consumes frozen scanner evidence, retains full denominator and applies ceilings without a quota',()=>{
 const rows=Array.from({length:6},(_,i)=>item(String(600000+i)));
 rows[4].rationale.conditions.waiting=['等待原公告核验'];rows[5].tradable=false;
 const e=screen(rows),summary=build([e],{asOf:at(70)+10});
 assert.equal(e.data.rows[0].researchContext.status,'recorded');
 assert.equal(summary.priority.length,3);assert.equal(summary.watch.length,1);assert.equal(summary.coverage.eligible,4);
 assert.equal(summary.coverage.input,6);assert.equal(summary.coverage.omitted,1);assert.equal(summary.coverage.rejected,1);
 assert.equal(summary.priority[0].signalId,'signal-600000');assert.equal(summary.priority[0].evidenceIndependence.independentConfirmations,null);
 assert.equal(summary.priority[0].sourceScreenId,e.hash);assert.equal(summary.canTrade,false);assert.equal(summary.canNotify,false);
 assert.equal(summary.delivery.messageId,null);assert.match(render(summary),/研究观察不提供成交许可或上涨概率/);
 const no=build([screen([rows[4]])],{asOf:at(70)+10});assert.equal(no.priority.length,0);assert.ok(no.noOpportunityReason);
});
test('historical, incomplete, future-clock and expired candidates never appear as current qualified opportunities',()=>{
 const old=screen([item()]);assert.equal(build([old],{asOf:at(69)}).coverage.input,0);
 const expired=build([old],{asOf:at(71)});assert.equal(expired.priority.length,0);assert.equal(expired.coverage.expired,1);
 const missing=item();delete missing.horizon;assert.equal(build([screen([missing])],{asOf:at(70)+5}).priority.length,0);
 const future=item();future.rationale.evidenceReferences[1].knownAt=at(71);
 const summary=build([screen([future])],{asOf:at(70)+5});assert.equal(summary.priority.length,0);assert.equal(summary.watch.length,1);
 assert.ok(summary.watch[0].reasons.some(x=>/上下文/.test(x)));
});
test('changed screen membership is not fabricated withdrawal; later records cannot enter an earlier summary',()=>{
 const first=screen([item('600000'),item('600001')]),second=screen([item('600001')],2,at(70)+1);
 const before=build([first],{asOf:at(70)+2}),replay=build([first,second],{asOf:at(70)+2});assert.deepEqual(replay,before);
 const latest=build([first,second],{asOf:at(70)+4});
 assert.equal(latest.changes.screen.rows[0].kind,'not-reobserved');assert.match(latest.changes.screen.rows[0].reason,/不自动视为撤销/);
});
test('existing workspace view, pagination and export share one original daily conclusion',t=>{
 const options=root(t),e=screen(Array.from({length:7},(_,i)=>item(String(600000+i))));
 S.appendEvent(options.workspaceRoot,'screen',e.data,{requestId:'daily_source_screen',now:at(70)+1});
 const first=W.workspaceView(options.workspaceRoot,{asOf:at(70)+2,limit:1});
 const paged=W.workspaceView(options.workspaceRoot,{asOf:at(70)+2,offset:6,limit:1,symbol:'600006'});
 assert.equal(paged.screening.rows.length,0);assert.equal(paged.dailyConclusion.coverage.input,7);
 assert.deepEqual(paged.dailyConclusion,first.dailyConclusion);
 assert.deepEqual(W.exportResearch(first).dailyConclusion,first.dailyConclusion);
});
test('analysis saves freeze the original protocol and retain it on repeat without retrospectively preregistering legacy signals',async t=>{
 const options=root(t),saved=W.saveObservation(fixture(),options,{requestId:'original_daily_capture'});
 const repeated=W.saveObservation(fixture(),options,{requestId:'original_daily_capture'});assert.equal(repeated.runId,saved.runId);assert.equal(repeated.reused,true);
 const e=S.readEvents(options.workspaceRoot).find(x=>x.kind==='analysis');assert.ok(e.data.evaluationProtocol);
 assert.equal(A.validateEvaluationProtocol(e.data.evaluationProtocol,e.data,{recordedAt:e.recordedAt}),true);
 assert.equal(e.data.evaluationProtocol.preregistered,false);assert.equal(e.data.evaluationProtocol.registrationStatus,'after-entry');
 const input={symbol:'600000',provider:'tencent',requestId:'review_original_protocol',nativeEvidence:native()};
 const reviewed=await W.reviewStored(input,options,{read:async()=>({ok:true,result:fixture()})});assert.equal(reviewed.ok,true);
 const v=W.workspaceView(options.workspaceRoot,{limit:1});assert.equal(v.scorecard.attempts.length,1);assert.ok(v.scorecard.attemptTotal>=16);
 assert.equal(v.dailyConclusion.market.status,'historical-or-unknown');
 const legacy=event(D.buildWorkspaceDecision(fixture()));assert.equal(Object.hasOwn(legacy.data,'evaluationProtocol'),false);
 assert.equal(A.scorecards([legacy],{asOf:at(71)}).evaluation.legacyAttempts,16);
});

test('invalid expiry or observation later than its archival receipt cannot qualify',()=>{
 const a=screen([item()]);a.recordedAt=a.data.asOf-1;
 assert.equal(build([a],{asOf:at(70)+10}).coverage.input,0);
 const b=screen([item()]);b.data.rows[0].researchContext.expiresAt='2026-11-05T24:00:00+08:00';
 b.data.rows[0].researchContext.validUntil=at(71);
 assert.equal(build([b],{asOf:at(70)+10}).priority.length,0);
});

test('A32/A48 archived adverse aliases cannot regain daily priority',()=>{
 const cutoff=at(70)+10;
 const cases=[{quoteSourceConflict:true},{quoteSourceConflict:'unknown'},{quality:{sourceConflict:true}},
  {quality:{status:'withdrawn'}},{revokedAt:at(70)},{withdrawnAt:at(70)},
  {sourceConflict:'not-a-boolean'},{firstKnownAt:at(71)},{retrievedAt:at(71)}];
 for(const patch of cases){
  const source=item();Object.assign(source.rationale.evidenceReferences[1],patch);
  const frozen=screen([source]);assert.equal(build([frozen],{asOf:cutoff}).priority.length,0,JSON.stringify(patch));
  const old=screen([item()]);Object.assign(old.data.rows[0].researchContext.evidenceReferences[1],patch);
  assert.equal(build([old],{asOf:cutoff}).priority.length,0,JSON.stringify(patch));
 }
 const normal=item();normal.rationale.evidenceReferences[1].quoteSourceConflict=false;
 normal.rationale.evidenceReferences[1].quality={sourceConflict:false};
 assert.equal(build([screen([normal])],{asOf:cutoff}).priority.length,1);
});

// Explicit synthetic archival records exercise the real store/view path. They
// are not market observations or evidence of strategy performance.
function marketObservation(patch={},asOf=at(70)){
 return {schemaVersion:1,symbol:'600000',provider:'tencent',priceBasis:'unadjusted',tradeDate:dates[70],asOf,
  regime:'index-up',systems:[],conditions:[],evidence:[],bars:[],tradeDates:[dates[70]],...patch};
}
function linkedDirection(e){return {tradeDate:e.data.tradeDate,sourceRunId:e.hash,asOf:e.data.asOf,
 boards:[{category:'industry',code:'test-industry',name:'合成行业',relativeReturn:0,breadth:{coverage:1}}]};}
test('withdrawn archived market observations stay unknown in the real workspace and do not fall back to the prior direction',t=>{
 const options=root(t),normal=S.appendEvent(options.workspaceRoot,'analysis',marketObservation(),{requestId:'daily_market_normal',now:at(70)});
 const prefix=W.workspaceView(options.workspaceRoot,{asOf:at(70)+1});
 assert.equal(prefix.dailyConclusion.market.regime,'index-up');
 const withdrawn=S.appendEvent(options.workspaceRoot,'analysis',marketObservation({withdrawn:true},at(70)+2),{requestId:'daily_market_withdrawn',now:at(70)+2});
 const view=W.workspaceView(options.workspaceRoot,{asOf:at(70)+3});
 assert.equal(view.dailyConclusion.market.regime,'unknown');
 assert.equal(view.dailyConclusion.market.status,'historical-or-unknown');
 assert.equal(view.dailyConclusion.market.sourceRunId,withdrawn.hash);
 assert.doesNotMatch(view.dailyConclusion.market.conclusion,/方向向上/);
 assert.deepEqual(W.workspaceView(options.workspaceRoot,{asOf:at(70)+1}).dailyConclusion,prefix.dailyConclusion);
 const records=S.readEvents(options.workspaceRoot);
 assert.deepEqual(records.map(e=>e.hash),[normal.hash,withdrawn.hash]);assert.equal(records[1].data.withdrawn,true);
 assert.equal(build(records,{asOf:at(70)+3,marketLinkage:linkedDirection(withdrawn)}).directions.length,0);
});
test('declared market source and nested quality problems cannot support daily direction without imposing missing optional metadata',t=>{
 const cases=[{withdrawn:true},{sourceConflict:true},{sourceConflict:'unknown'},{quoteSourceConflict:true},{closed:false},{complete:false},
  {quality:{usable:false}},{quality:{fresh:false}},{quality:{withdrawn:true}},{quality:{status:'withdrawn'}},
  {quality:{sourceConflict:true}},{quality:{closed:false}},{quality:{provider:'eastmoney'}},{quality:{knownAt:at(70)+1}},
  {knownAt:at(70)+1}];
 for(let i=0;i<cases.length;i++){
  const options=root(t),e=S.appendEvent(options.workspaceRoot,'analysis',marketObservation(cases[i]),{requestId:'daily_market_bad_'+i,now:at(70)});
  const daily=W.workspaceView(options.workspaceRoot,{asOf:at(70)+10}).dailyConclusion;
  assert.equal(daily.market.regime,'unknown',JSON.stringify(cases[i]));
  assert.equal(daily.market.sourceRunId,e.hash);assert.equal(daily.canTrade,false);assert.equal(daily.canNotify,false);
  assert.equal(build([e],{asOf:at(70)+10,marketLinkage:linkedDirection(e)}).directions.length,0,JSON.stringify(cases[i]));
 }
 for(const patch of [{},{quality:null},{quality:{}},{quality:{usable:true,fresh:true,sourceConflict:false,knownAt:at(70)}},{sourceConflict:false}]){
  const e=event(marketObservation(patch)),summary=build([e],{asOf:at(70)+10,marketLinkage:linkedDirection(e)});
  assert.equal(summary.market.regime,'index-up',JSON.stringify(patch));assert.equal(summary.directions.length,1);
 }
 for(const regime of ['index-down','index-flat'])assert.equal(build([event(marketObservation({regime}))],{asOf:at(70)+10}).market.regime,regime);
 const independent=build([screen([item()]),event(marketObservation({withdrawn:true}))],{asOf:at(70)+10});
 assert.equal(independent.market.regime,'unknown');assert.equal(independent.coverage.input,1);assert.equal(independent.priority.length,1);
});
