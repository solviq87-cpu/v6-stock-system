'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../src/core/participation-plan');
const N=require('../nextplan');
const {fixture}=require('./helpers/participation-plan-fixture');

test('a complete structure plan freezes costs, evidence and stages but a price in range alone stays waiting',()=>{
  const x=fixture(),p=P.createParticipationPlan(x);
  assert.deepEqual(p.missing,[]);assert.equal(p.state,'wait-pullback');assert.equal(p.planVersion,1);
  assert.ok(p.entry.low<=x.quote.price&&x.quote.price<=p.entry.high);assert.ok(p.risk.initialStop<p.entry.low);
  assert.equal(p.targets.length,2);assert.ok(p.targets[0].high<p.targets[1].low);
  assert.ok(p.riskReward.ratio>=1.5);assert.equal(p.riskReward.personalizedPosition,false);assert.equal(p.positionReference,null);
  assert.equal(p.profitProtection.activationPrice,p.targets[0].low);assert.ok(p.profitProtection.trailingDistance>0);
  assert.equal(p.calculationEvidence.source,'eastmoney');assert.equal(p.calculationEvidence.priceBasis,'raw');assert.equal(P.verifyPlanIntegrity(p),true);
  const ready=P.evaluateParticipationPlan(p,{quote:x.quote,confirmations:x.confirmations,now:x.now});
  assert.equal(ready.state,'ready');assert.equal(ready.canParticipate,true);assert.equal(ready.canTrade,false);
});

test('breakout needs held breakout and volume independently of pullback confirmations',()=>{
  const x=fixture('breakout'),p=P.createParticipationPlan(x);assert.deepEqual(p.missing,[]);assert.equal(p.state,'wait-breakout');
  const q={...x.quote,price:(p.entry.low+p.entry.high)/2};
  const partial={...x.confirmations,values:{supportHeld:true,reboundConfirmed:true,marketAcceptable:true}};
  assert.equal(P.evaluateParticipationPlan(p,{quote:q,confirmations:partial,now:x.now}).state,'wait-breakout');
  assert.equal(P.evaluateParticipationPlan(p,{quote:q,confirmations:x.confirmations,now:x.now}).state,'ready');
  assert.equal(P.evaluateParticipationPlan(p,{quote:q,confirmations:{...x.confirmations,values:{...x.confirmations.values,breakoutHeld:false}},now:x.now}).canParticipate,false);
});

test('below range is observation, above no-chase blocks, gap above upper bound cannot revive on a later lower quote',()=>{
  const x=fixture(),p=P.createParticipationPlan(x),evalAt=quote=>P.evaluateParticipationPlan(p,{quote,confirmations:x.confirmations,now:x.now});
  assert.equal(evalAt({...x.quote,price:p.entry.low-.01}).state,'observe');
  assert.equal(evalAt({...x.quote,price:p.entry.high+.01}).state,'over-limit');
  const gap=evalAt({...x.quote,open:p.entry.high+.2});assert.equal(gap.state,'over-limit');
  const retry=P.evaluateParticipationPlan(gap,{quote:x.quote,confirmations:x.confirmations,now:x.now});
  assert.equal(retry.state,'over-limit');assert.equal(retry.gapAboveLimit,true);
});

test('the exact existing 15-second quote boundary applies; receipt refresh, missing time, future time and wrong stock fail closed',()=>{
  const x=fixture(),p=P.createParticipationPlan(x);
  for(const delta of [15001,3600000]){
    const q={...x.quote,quoteAt:x.now-delta,receivedAt:x.now};
    const r=P.evaluateParticipationPlan(p,{quote:q,confirmations:x.confirmations,now:x.now});
    assert.equal(r.state,'observe');assert.equal(r.monitoringDegraded,true);assert.equal(r.quoteQuality.quoteAt,x.now-delta);
  }
  for(const patch of [{quoteAt:null},{quoteAt:x.now+1},{code:'000001'},{canTrade:false},{canNotify:false},{quoteSource:null},{receivedAt:x.now-1}]){
    assert.equal(P.evaluateParticipationPlan(p,{quote:{...x.quote,...patch},confirmations:x.confirmations,now:x.now}).canParticipate,false);
  }
  const q={...x.quote,quoteAt:x.now-15000,receivedAt:x.now-15000};
  const c={...x.confirmations,dataAt:x.now-15000,availableAt:x.now-15000};
  // Confirmation must also be after the original signal; use a genuinely earlier signal.
  const earlier={...x,signal:{...x.signal,dataAt:x.now-16000,evidence:[{source:'eastmoney',dataAt:x.now-17000,availableAt:x.now-16000}]},
    market:{...x.market,dataAt:x.now-17000,availableAt:x.now-16000}};
  const original=P.createParticipationPlan(earlier);
  assert.equal(P.evaluateParticipationPlan(original,{quote:q,confirmations:c,now:x.now}).state,'ready');
});

test('every declared quote identity must agree; a conflicting identity cannot trigger or latch any plan boundary',()=>{
  const x=fixture(),p=P.createParticipationPlan(x);
  for(const patch of [{code:p.code,symbol:'000001'},{code:'000001',symbol:p.code},{code:null,symbol:null}]){
    for(const price of [x.quote.price,p.entry.high+.1,p.risk.initialStop-.1]){
      const result=P.evaluateParticipationPlan(p,{quote:{...x.quote,...patch,price,open:p.entry.high+.2},confirmations:x.confirmations,now:x.now});
      assert.equal(result.state,'observe');assert.equal(result.monitoringDegraded,true);
      assert.equal(result.canParticipate,false);assert.equal(result.canNotify,false);assert.equal(result.gapAboveLimit,false);
    }
  }
  const matching=P.evaluateParticipationPlan(p,{quote:{...x.quote,symbol:p.code},confirmations:x.confirmations,now:x.now});
  assert.equal(matching.state,'ready');assert.equal(matching.gapAboveLimit,false);
  const symbolOnly=P.evaluateParticipationPlan(p,{quote:{...x.quote,code:null,symbol:p.code},confirmations:x.confirmations,now:x.now});
  assert.equal(symbolOnly.state,'ready');
});

test('withdrawal, replacement, expiry and independent risk invalidate; repair observations cannot override risk',()=>{
  const x=fixture(),p=P.createParticipationPlan(x);
  for(const signal of [{...x.signal,retracted:true},{...x.signal,withdrawn:true},{...x.signal,revoked:true},{...x.signal,status:'invalid'},
    {...x.signal,signalVersion:2},{...x.signal,signalId:'replacement'}])
    assert.equal(P.evaluateParticipationPlan(p,{quote:x.quote,signal,now:x.now}).state,'invalid');
  assert.equal(P.evaluateParticipationPlan(p,{quote:x.quote,now:p.expiresAt}).state,'invalid');
  const risk=P.evaluateParticipationPlan(p,{quote:x.quote,confirmations:x.confirmations,riskFacts:[{triggered:true,code:p.code,reason:'原判断失效',dataAt:x.now}],now:x.now});
  assert.equal(risk.state,'invalid');assert.equal(P.evaluateParticipationPlan(risk,{quote:x.quote,confirmations:x.confirmations,now:x.now}).state,'invalid');
  const repair=P.createParticipationPlan({...x,signal:{...x.signal,stage:'repair-observation'}});
  assert.equal(P.evaluateParticipationPlan(repair,{quote:x.quote,confirmations:x.confirmations,now:x.now}).state,'observe');
  assert.throws(()=>P.createParticipationPlan({...x,previousPlan:risk,revisionReason:'价格恢复重新观察'}),/失效计划不能原样恢复/);
});

test('missing signal version, expiry, structured conditions, costs, market or historical basis produce observation with null levels',()=>{
  const x=fixture();
  for(const patch of [{signal:{...x.signal,signalVersion:null}},{signal:{...x.signal,expiresAt:null}},
    {signal:{...x.signal,confirmation:null}},{settings:{}},{market:{}},{history:{...x.history,priceBasis:'qfq'}},
    {history:{...x.history,rows:x.history.rows.slice(0,12)}}]){
    const p=P.createParticipationPlan({...x,...patch});assert.equal(p.state,'observe');assert.equal(p.entry,null);
    assert.equal(p.risk,null);assert.deepEqual(p.targets,[]);assert.ok(p.missing.length>0);
  }
});

test('late or future history and evidence cannot be backfilled into a frozen signal',()=>{
  const x=fixture();
  for(const patch of [{availableAt:x.now},{rows:x.history.rows.map((r,i)=>i===29?{...r,availableAt:x.now+1}:r)},
    {rows:x.history.rows.map((r,i)=>i===29?{...r,date:'2026-11-03'}:r)}]){
    const p=P.createParticipationPlan({...x,history:{...x.history,...patch}});assert.equal(p.entry,null);assert.ok(p.missing.includes('history-not-known-at-signal'));
  }
  const late=P.createParticipationPlan({...x,signal:{...x.signal,evidence:[{source:'eastmoney',dataAt:x.now-2000,availableAt:x.now}]}});
  assert.equal(late.entry,null);assert.ok(late.missing.includes('insufficient-signal-evidence'));
});

test('explicit wrong-security, adjusted-price and synthetic declarations cannot be hidden behind a plausible envelope',()=>{
  const x=fixture();
  for(const patch of [{code:'000001'},{symbol:'000001'},{source:'synthetic-history'},{simulated:true},{adjust:'qfq'},
    {rows:x.history.rows.map((r,i)=>i===10?{...r,code:'000001'}:r)},
    {rows:x.history.rows.map((r,i)=>i===10?{...r,priceBasis:'qfq'}:r)}]){
    const p=P.createParticipationPlan({...x,history:{...x.history,...patch}});assert.equal(p.entry,null);assert.ok(p.missing.length>0);
  }
  const source=P.createParticipationPlan({...x,signal:{...x.signal,evidence:[{source:'mock-provider',dataAt:x.now-2000,availableAt:x.now-1000}]}});
  assert.equal(source.entry,null);assert.ok(source.missing.includes('insufficient-signal-evidence'));
});

test('liquidity, actual structural risk and costs veto a plan instead of moving stop or inventing targets',()=>{
  const x=fixture();
  const illiquid=P.createParticipationPlan({...x,history:{...x.history,rows:x.history.rows.map(r=>({...r,amount:1000}))}});
  assert.equal(illiquid.entry,null);assert.ok(illiquid.missing.includes('insufficient-liquidity'));
  const costly=P.createParticipationPlan({...x,settings:{...x.settings,costAssumptions:{...x.settings.costAssumptions,slippageBps:500}}});
  assert.equal(costly.entry,null);assert.ok(costly.missing.includes('insufficient-net-risk-space'));
  const narrow=P.createParticipationPlan({...x,settings:{...x.settings,maxRiskPct:0.05}});
  assert.equal(narrow.entry,null);assert.ok(narrow.missing.includes('structural-risk-exceeds-configured-budget'));
  const noTargets=P.createParticipationPlan({...x,history:{...x.history,rows:x.history.rows.map((r,i)=>[5,11,17].includes(i)?{...r,high:10}:r)}});
  assert.equal(noTargets.entry,null);assert.ok(noTargets.missing.includes('insufficient-staged-resistance-targets'));
});

test('configured parameters are preserved and revisions are distinct, explicit and never chase current price',()=>{
  const x=fixture(),p=P.createParticipationPlan(x);const before=structuredClone(p);
  assert.throws(()=>P.createParticipationPlan({...x,previousPlan:p}),/明确理由/);
  const revised=P.createParticipationPlan({...x,previousPlan:p,revisionReason:'用户核对费用假设',settings:{...x.settings,minNetRewardRisk:2}});
  assert.equal(revised.planId,p.planId);assert.equal(revised.planVersion,2);assert.equal(revised.parameterSnapshot.minNetRewardRisk,2);
  assert.equal(revised.revision.previousTermsHash,p.termsHash);assert.deepEqual(p,before);
  const highQuote=P.createParticipationPlan({...x,quote:{...x.quote,price:99}});
  assert.deepEqual(highQuote.entry,p.entry);assert.equal(highQuote.state,'over-limit');
  const shifted={...x,history:{...x.history,rows:x.history.rows.map(r=>({...r,open:r.open+.3,close:r.close+.3,high:r.high+.3,low:r.low+.3}))},
    previousPlan:p,revisionReason:'随当前价格上调'};
  assert.throws(()=>P.createParticipationPlan(shifted),/禁止为追随现价抬高区间/);
  assert.throws(()=>P.evaluateParticipationPlan({...p,entry:{...p.entry,high:99}},{quote:x.quote,now:x.now}),/完整性/);
});

test('multiple strategies for one stock retain independent plan and signal identities',()=>{
  const x=fixture(),a=P.createParticipationPlan(x),b=P.createParticipationPlan({...x,signal:{...x.signal,signalId:'other-signal',strategyId:'other-strategy',strategyName:'另一策略'}});
  assert.notEqual(a.planId,b.planId);assert.equal(a.code,b.code);
  assert.equal(P.evaluateParticipationPlan(a,{quote:x.quote,confirmations:{...x.confirmations,signalId:b.signalId},now:x.now}).canParticipate,false);
});

test('settings preserve the explicit fee scenario, reject unknown fields and inherit saved parameters on a reasoned revision',()=>{
  const x=fixture(),saved=P.validateParticipationSettings({...x.settings,minNetRewardRisk:2,parameterVersion:'my-policy-2'});
  assert.equal(saved.costAssumptions.referenceQuantity,1000);assert.equal(saved.parameterVersion,'my-policy-2');
  assert.deepEqual(P.validateParticipationSettings({}),{});
  for(const settings of [{entryPct:1},{...x.settings,costAssumptions:{...x.settings.costAssumptions,personalPosition:500}},
    {...x.settings,costAssumptions:{...x.settings.costAssumptions,feePolicy:{...x.settings.costAssumptions.feePolicy,unknown:true}}},
    {maxRiskPct:-1},{lookbackBars:3},{...x.settings,costAssumptions:{...x.settings.costAssumptions,referenceQuantity:0}}])
    assert.throws(()=>P.validateParticipationSettings(settings));
  const p=P.createParticipationPlan({...x,settings:saved});
  const revised=P.createParticipationPlan({...x,settings:undefined,previousPlan:p,revisionReason:'核对原计划并保留参数'});
  assert.deepEqual(revised.parameterSnapshot,saved);assert.equal(revised.planVersion,2);
});

test('rechecking a frozen nextplan candidate preserves its version and creation time',()=>{
  const x=fixture(),p=P.createParticipationPlan(x),later=x.now+1000;
  const result=N.evaluate({stock:{...x.quote,name:x.signal.name,pct:3,turnover:9},rows:x.history.rows,now:later,
    quote:{...x.quote,quoteAt:later,receivedAt:later},frozenParticipationPlan:p,
    confirmations:{...x.confirmations,dataAt:later,availableAt:later}},{});
  assert.equal(result.participationPlan.planVersion,p.planVersion);assert.equal(result.participationPlan.createdAt,p.createdAt);
  assert.equal(result.participationPlan.termsHash,p.termsHash);assert.equal(result.participationPlan.state,'ready');
});

test('server-owned candidate revision binds the previous plan and cannot reprice merely by refreshing an old history receipt',()=>{
  const x=fixture(),p=P.createParticipationPlan(x),later=x.now+5000;
  const candidate=P.createParticipationPlan({...x,now:later,settings:{...x.settings,minNetRewardRisk:2}});
  const revised=P.reviseParticipationPlanFromCandidate(candidate,p,{reason:'用户核对原成本假设',now:later});
  assert.equal(revised.planId,p.planId);assert.equal(revised.planVersion,2);assert.equal(revised.createdAt,later);
  assert.equal(revised.state,'observe');assert.equal(revised.canParticipate,false);assert.equal(P.verifyPlanIntegrity(revised),true);
  assert.equal(revised.revision.sourceCandidateTermsHash,candidate.termsHash);assert.equal(p.planVersion,1);
  assert.throws(()=>P.reviseParticipationPlanFromCandidate(candidate,p,{reason:'',now:later}),/明确理由/);
  assert.throws(()=>P.reviseParticipationPlanFromCandidate({...candidate,entry:{...candidate.entry,high:99}},p,{reason:'用户核对原成本假设',now:later}),/完整性/);
  const shifted=P.createParticipationPlan({...x,now:later,
    signal:{...x.signal,signalVersion:2,dataAt:later-1,evidence:[{source:'eastmoney',dataAt:later-2,availableAt:later-1}]},
    history:{...x.history,availableAt:later-2,rows:x.history.rows.map(r=>({...r,open:r.open+.3,close:r.close+.3,high:r.high+.3,low:r.low+.3}))},
    market:{...x.market,dataAt:later-2,availableAt:later-1}});
  assert.ok(shifted.entry.high>p.entry.high);
  assert.throws(()=>P.reviseParticipationPlanFromCandidate(shifted,p,{reason:'跟随现价抬高区间',now:later}),/禁止为追随现价/);
  const observed=P.createParticipationPlan({...x,settings:{}});
  const downgrade=P.reviseParticipationPlanFromCandidate(observed,p,{reason:'成本参数尚待核验',now:later});
  assert.equal(downgrade.entry,null);assert.equal(downgrade.planVersion,2);assert.equal(downgrade.state,'observe');
});

test('the original nextplan entry actually projects the complete plan and legacy inputs stay visible as observation',()=>{
  const x=fixture(),common={stock:{...x.quote,name:x.signal.name,pct:3,turnover:9},rows:x.history.rows,sector:{name:'隔离板块',ztCount:3,pct:2,mainInflow:1e7}};
  const result=N.evaluate({...common,...x},{participation:x.settings});
  assert.ok(result.participationPlan);assert.deepEqual(result.entry,[result.participationPlan.entry.low,result.participationPlan.entry.high]);
  assert.equal(result.stop,result.participationPlan.risk.initialStop);assert.equal(result.canTrade,false);
  const legacy=N.evaluate(common,{});assert.deepEqual(legacy.entry,[null,null]);assert.equal(legacy.stop,null);assert.equal(legacy.target,null);
  assert.equal(legacy.grade,'仅观察');assert.match(N.formatPlan({picked:[legacy],count:1}),/仅观察/);
  assert.ok(!/null~null|止损 null|无条件走/.test(N.formatPlan({picked:[legacy],count:1})));
});


test('next plan separates missing sector data, real zero, signed flows and invalid counts',()=>{
 const x=fixture(),stock={...x.quote,name:x.signal.name,pct:3,turnover:9,mainInflow:0};
 const run=sector=>N.evaluate({stock,rows:x.history.rows,sector:{name:'核验',...sector}});
 const why=r=>r.reasons.join('；');
 for(const missing of [null,undefined,'',false,NaN,'3']){
  const result=run({ztCount:missing,pct:missing,mainInflow:missing});
  assert.equal(result.dims.板块,0);
  assert.match(why(result),/涨停家数缺失、涨跌幅缺失、主力资金缺失/);
  assert.doesNotMatch(why(result),/净流出|净流入|当日0只/);
 }
 const zero=run({ztCount:0,pct:0,mainInflow:0});
 assert.match(why(zero),/当日0只涨停、涨跌幅0%、主力净额为0/);
 assert.doesNotMatch(why(zero),/净流出|净流入|主力净流入/);
 assert.equal(run({ztCount:3,pct:2,mainInflow:1e7}).dims.板块,24);
 assert.match(why(run({ztCount:1,pct:-1,mainInflow:-1e7})),/净流出 1000万/);
});

test('expired frozen levels remain historical evidence and are not current instructions',()=>{
 const x=fixture(),p=P.createParticipationPlan(x);
 const r=N.evaluate({stock:{...x.quote,name:x.signal.name,pct:3,turnover:9},rows:x.history.rows,now:p.expiresAt,
  quote:x.quote,frozenParticipationPlan:p},{});
 assert.equal(r.participationPlan.state,'invalid');
 assert.deepEqual(r.entry,[p.entry.low,p.entry.high]);
 const text=N.formatPlan({picked:[r],count:1});
 assert.match(text,/暂停参与提示，计划已到期/);
 assert.doesNotMatch(text,/条件计划：参考区间/);
});
