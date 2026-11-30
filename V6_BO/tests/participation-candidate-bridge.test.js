'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {fixture}=require('./helpers/participation-plan-fixture');
const {createParticipationPlan}=require('../src/core/participation-plan');
const Bridge=require('../src/core/participation-candidate-bridge');
const {createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
const server=require.resolve('../server.js'),source=fs.readFileSync(server,'utf8');
function actual(name){const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start,name+' must be an actual server function');return source.slice(start,end);}

// Load the real server's recommendation wrappers, adapter and final formatter.
// Durable candidate/monitor state is private and temporary; no transport exists.
function setup(t,mode='pullback'){
  const input=fixture(mode),plan=createParticipationPlan(input),directory=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-candidate-bridge-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  let now=input.now;
  const quotes={[plan.code]:{...input.quote,mode:'public-live-unverified',volume:2000000,amount:20000000}};
  const signals=[{...input.signal,knownAt:input.signal.dataAt,confirmations:{...input.confirmations}}];
  const manual={revision:0,headHash:null,positions:[],plans:[]};
  const runtime=createParticipationLifecycleRuntime({root:directory,clock:()=>now,isPrimary:()=>true,readManual:async()=>manual,
    readManualHead:()=>manual.headHash,readQuotes:()=>quotes,readSignals:()=>signals,session:()=>({continuous:true}),calendar:{isOpen:()=>true}});
  runtime.stateStore.update(state=>{state.settings=input.settings;});
  class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
  const c=vm.createContext({Date:Clock,require:createRequire(server),structuredClone,console:{log(){},warn(){},error(){}},
    S:{config:{},lastPx:new Map(),nextplan:{}},participationLifecycleRuntime:()=>runtime,participationQuotes:()=>quotes,
    participationSignals:()=>signals,participationRiskFacts:()=>[],isContinuousTrading:()=>true,
    extractStockCodes:message=>String(message).match(/\b\d{6}\b/g)||[]});
  require('./helpers/news-known-empty-fixture').install(c);
  for(const name of ['reviewRecommendation','reviewSnapshotFields','freezeRecommendationRows','freezeNewsRecommendationRows',
    'newsRecommendationSendOptions','recommendationSendOptions','recommendationNewsReview','bindParticipationRows',
    'reviewParticipationDelivery','prepareRecommendationDelivery','auctionSendOptions','nextPlanNewsOptions'])
    vm.runInContext(actual(name),c,{filename:'actual-participation-server-'+name+'.js'});
  const row=(patch={})=>({...quotes[plan.code],name:plan.name,ts:now,signalId:plan.signalId,strategyId:plan.strategyId,
    signal:input.signal,historyEvidence:input.history,marketEvidence:input.market,participationPlan:plan,...patch});
  function options(kind,rows){
    if(kind==='recommendation')return c.recommendationSendOptions(rows,{private:true});
    if(kind==='news')return c.newsRecommendationSendOptions(rows,{private:true});
    if(kind==='auction')return c.auctionSendOptions({strong:rows,ztInfers:[]},rows.map(r=>r.code).join(' '));
    c.S.nextplan={plan:{picked:rows},relay:[]};return c.nextPlanNewsOptions();
  }
  return {c,input,plan,quotes,signals,runtime,row,options,now:()=>now,
    advance(ms=1000){now+=ms;},setQuote(patch){Object.assign(quotes[plan.code],patch);},
    prepare(opts,message='旧固定止损3% 9.9134 · LEGACY_BUY_TEXT'){return c.prepareRecommendationDelivery(message,opts,now);}};
}

test('a legacy candidate with no verifiable research contract remains an observation without invented prices or cost assumptions',()=>{
  const f=fixture(),row={...f.quote,name:'原始观察',mode:'public-live-unverified',volume:10000};
  const plan=Bridge.candidatePlanFromRow(row,{now:f.now});
  assert.equal(plan.state,'observe');assert.equal(plan.entry,null);assert.equal(plan.riskReward,null);assert.equal(plan.costAssumptions,null);
  assert.ok(plan.missing.length>0);assert.equal(row.participationPlan,undefined);
  const reviewed=Bridge.reviewCandidateParticipation([row],{now:f.now});assert.equal(reviewed.canParticipate,false);
  assert.match(reviewed.text,/仅观察|依据不足/);assert.doesNotMatch(reviewed.text,/冻结参考区间/);
});

test('even complete structure cannot invent a user cost comparison when cost assumptions are absent',()=>{
  const f=fixture(),row={...f.quote,signal:f.signal,historyEvidence:f.history,marketEvidence:f.market};
  const missing=Bridge.candidatePlanFromRow(row,{now:f.now});
  assert.equal(missing.canParticipate,false);assert.equal(missing.costAssumptions,null);assert.equal(missing.riskReward,null);
  const configured=Bridge.candidatePlanFromRow(row,{now:f.now,settings:f.settings});
  assert.ok(configured.entry);assert.ok(configured.riskReward);assert.equal(configured.riskReward.personalizedPosition,false);
});

test('the researchSignal container already accepted by server signal collection retains its exact research identity in the bridge',()=>{
  const f=fixture(),row={...f.quote,name:f.signal.name,researchSignal:f.signal,historyEvidence:f.history,marketEvidence:f.market};
  const plan=Bridge.candidatePlanFromRow(row,{now:f.now,settings:f.settings});
  assert.equal(plan.signalId,f.signal.signalId);assert.equal(plan.strategyId,f.signal.strategyId);
  assert.equal(plan.strategyVersion,f.signal.strategyVersion);assert.ok(plan.entry,'complete supported research input must reach plan generation');
});

test('the actual current recommendation gate replaces old fixed-stop wording with the frozen complete participation plan',t=>{
  const f=setup(t),opts=f.options('recommendation',[f.row({stopRef:9.9134})]);
  const delivered=f.prepare(opts);
  assert.equal(delivered.ok,true);assert.equal(delivered.canRecommend,true);assert.equal(delivered.kind,'intraday-recommendation');
  assert.match(delivered.text,/参与条件确认/);assert.ok(delivered.text.includes('初始风险线 '+f.plan.risk.initialStop));
  assert.ok(delivered.text.includes('冻结参考区间 '+f.plan.entry.low+'–'+f.plan.entry.high));
  assert.doesNotMatch(delivered.text,/LEGACY_BUY_TEXT|旧固定止损|9\.9134/);
  assert.equal(opts.recommendationRows[0].participationPlan.planId,f.plan.planId);
});

test('a fresh original quote cannot turn an incomplete legacy candidate into an actionable recommendation',t=>{
  const f=setup(t),legacy=f.row({participationPlan:undefined,signal:undefined,signalId:undefined,historyEvidence:undefined,marketEvidence:undefined});
  const delivered=f.prepare(f.options('recommendation',[legacy]));
  assert.equal(delivered.ok,true);assert.equal(delivered.canRecommend,false);assert.equal(delivered.kind,'dated-stock-observation');
  assert.match(delivered.text,/仅观察|依据不足/);assert.doesNotMatch(delivered.text,/LEGACY_BUY_TEXT|旧固定止损/);
});

test('entering a pullback range without rebound confirmation stays waiting',t=>{
  const f=setup(t);f.signals[0].confirmations.values={...f.signals[0].confirmations.values,reboundConfirmed:false};
  const delivered=f.prepare(f.options('recommendation',[f.row()]));
  assert.equal(delivered.canRecommend,false);assert.match(delivered.text,/等待回调|回升/);assert.doesNotMatch(delivered.text,/═══ 参与条件确认/);
});

test('a current price above the frozen no-chase limit stops the original participation text',t=>{
  const f=setup(t);f.setQuote({price:f.plan.entry.noChase+.2});
  const delivered=f.prepare(f.options('recommendation',[f.row()]));
  assert.equal(delivered.canRecommend,false);assert.match(delivered.text,/超过计划上限|不追高上限/);
  assert.doesNotMatch(delivered.text,/LEGACY_BUY_TEXT|═══ 参与条件确认/);
});

test('a high opening gap remains over-limit even when the current price returns inside the range',t=>{
  const f=setup(t);f.setQuote({open:f.plan.entry.noChase+.5});
  const delivered=f.prepare(f.options('recommendation',[f.row()]));
  assert.equal(delivered.canRecommend,false);assert.match(delivered.text,/超过计划上限|本次开盘超过/);
});

test('a breakout-looking price without held breakout and volume confirmation is not a participating candidate',t=>{
  const f=setup(t,'breakout');f.signals[0].confirmations.values={...f.signals[0].confirmations.values,breakoutHeld:false,volumeConfirmed:false};
  const delivered=f.prepare(f.options('recommendation',[f.row()]));
  assert.equal(delivered.canRecommend,false);assert.match(delivered.text,/等待突破确认|站稳突破/);
  assert.doesNotMatch(delivered.text,/═══ 参与条件确认/);
});

test('stale queued candidate evidence cannot borrow a newer quote to regain the original current recommendation',t=>{
  const f=setup(t),opts=f.options('recommendation',[f.row()]);f.advance(16000);
  f.setQuote({quoteAt:f.now(),receivedAt:f.now()});f.signals[0].confirmations={...f.signals[0].confirmations,dataAt:f.now(),availableAt:f.now()};
  const delivered=f.prepare(opts);
  assert.equal(delivered.canRecommend,false);assert.equal(delivered.kind,'historical-trigger-observation');
  assert.match(delivered.text,/历史触发观察/);assert.doesNotMatch(delivered.text,/LEGACY_BUY_TEXT|旧固定止损|═══ 参与条件确认/);
});

for(const kind of ['recommendation','news','auction','next-plan'])test(kind+' preserves two distinct strategy plans for the same security',t=>{
  const f=setup(t),otherInput={...f.input,signal:{...f.input.signal,signalId:'signal-second-strategy',strategyId:'second-strategy',strategyName:'第二独立策略'}};
  const other=createParticipationPlan(otherInput);
  f.signals.push({...otherInput.signal,knownAt:otherInput.signal.dataAt,confirmations:{...f.input.confirmations,signalId:other.signalId}});
  const rows=[f.row(),f.row({strategyId:other.strategyId,signalId:other.signalId,signal:otherInput.signal,participationPlan:other})];
  const opts=f.options(kind,rows),planned=opts.recommendationRows||opts.participationRows;
  assert.equal(planned.length,2,'same code/price/time is not the identity of two separate strategy plans');
  const ids=planned.map(row=>row.participationPlan.planId);assert.equal(new Set(ids).size,2);
  const delivered=f.prepare(opts);assert.equal(delivered.ok,true);
  for(const id of ids)assert.ok(delivered.text.includes(id),kind+' should retain each strategy plan in its frozen text');
  assert.doesNotMatch(delivered.text,/LEGACY_BUY_TEXT|旧固定止损/);
});

for(const kind of ['recommendation','news','auction','next-plan'])test(kind+' retains the original current news veto before any participation wording',t=>{
  const f=setup(t),opts=f.options(kind,[f.row()]);f.c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
  const delivered=f.prepare(opts);assert.equal(delivered.ok,false);assert.equal(delivered.canRecommend,false);
  assert.equal(delivered.kind,'news-risk-unknown');assert.equal(delivered.text,'');
});

for(const state of ['invalid','gap','withdraw'])test('the final recommendation recheck respects persisted '+state+' after its options were frozen',t=>{
  const f=setup(t),opts=f.options('recommendation',[f.row()]);
  if(state==='withdraw'){
    const candidate=f.runtime.candidates()[0];
    f.runtime.withdraw({candidateKey:candidate.candidateKey,requestId:'candidate_final_withdraw',expectedRevision:f.runtime.stateStore.read().revision,
      reason:'用户本人决定撤回参与'},candidate,()=>true);
  }else f.runtime.stateStore.update(saved=>{saved.planStates[f.plan.planId+':'+f.plan.planVersion]={planId:f.plan.planId,planVersion:f.plan.planVersion,
    code:f.plan.code,state:state==='invalid'?'invalid':'over-limit',stateLabel:state==='invalid'?'计划失效':'超过计划上限',
    reason:state==='invalid'?'原有效报价已触及风险线':'本次开盘超过不追高上限',gapAboveLimit:state==='gap',alerts:[]};});
  const delivered=f.prepare(opts);assert.equal(delivered.canRecommend,false,'a frozen old candidate cannot erase later durable risk facts');
  assert.doesNotMatch(delivered.text,/═══ 参与条件确认|LEGACY_BUY_TEXT/);
  assert.match(delivered.text,state==='gap'?/超过计划上限|不追高/:/计划失效|撤回|失效/);
});

test('rebinding an existing active strategy keeps its frozen entry ceiling instead of following the current price upward',t=>{
  const f=setup(t),first=f.c.bindParticipationRows([f.row()])[0].participationPlan;
  f.advance();f.setQuote({price:first.entry.noChase+1,quoteAt:f.now(),receivedAt:f.now()});
  const rebound=f.c.bindParticipationRows([f.row({participationPlan:undefined})])[0].participationPlan;
  assert.equal(rebound.planId,first.planId);assert.equal(rebound.planVersion,first.planVersion);
  assert.equal(rebound.termsHash,first.termsHash);assert.equal(rebound.entry.noChase,first.entry.noChase);
});
