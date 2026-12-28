'use strict';
// Synthetic protocol cases only. Use the existing six-symbol research fixture
// from V6_BO/tests/factor-shadow-evolution.test.js for the same transitions.
const test=require('node:test'),assert=require('node:assert/strict');
const core=process.cwd()+'/V6_BO/src/core/';
const {freezeCohort,evaluateForward}=require(core+'forward-signal-observer');
const {evolveShadowFactors,freezeFeatureEpisode}=require(core+'factor-shadow-evolution');
const at=(d,clock='16:00:00')=>Date.parse(d+'T'+clock+'+08:00');
const factorIds=['sector_heat','leader_strength'];
const priceFeed={source:'imported',provider:'unverified-unit-only-eod',datasetId:'test-unadjusted',priceBasis:'unadjusted'};
const featureFeed={source:'imported',provider:'unverified-unit-only-factors',datasetId:'test-factors'};
const aScores=[10,25,40,55,70,85],jitter=[6,-4,3,-2,5,-1];
function weekdays(n){
 const result=[];let day=Date.parse('2026-05-04T00:00:00Z');
 while(result.length<n){
  const d=new Date(day),w=d.getUTCDay();
  if(w>0&&w<6)result.push(d.toISOString().slice(0,10));
  day+=86400000;
 }
 return result;
}
const dates=weekdays(100);
function episode(index,{reuseSymbols=false,reverseReturns=false,duplicateFactor=false}={}){
 const d=dates[index],future=dates.slice(index,index+6),signals=[],rows=[],stocks=[];
 for(let j=0;j<6;j++){
  const symbol=String(600000+(reuseSymbols?0:index%6*6)+j),id=d+'-'+symbol,score=aScores[j],
   reverse=100-score+jitter[j];
  signals.push({signalId:id,symbol,system:'manual',cohort:'research',
   provenance:'synthetic-protocol-test-not-market',signalDate:d,signalAt:at(d),
   baselineClose:10});
  rows.push({signalId:id,symbol,signalDate:d,values:{
   sector_heat:score,leader_strength:duplicateFactor?score:reverse
  },evidence:{
   sector_heat:{source:featureFeed.provider,observedAt:at(d)},
   leader_strength:{source:featureFeed.provider,observedAt:at(d)}
  }});
  const pct=(j-2.5)*(reverseReturns?-2:2);
  stocks.push({symbol,corporateActions:[],bars:[
   {date:d,close:10,volume:100,suspended:false},
   {date:future[5],close:10*(1+pct/100),volume:100,suspended:false}
  ]});
 }
 const cohort=freezeCohort({schemaVersion:1,feed:priceFeed,signals},
  {now:at(d,'16:01:00')});
 const features=freezeFeatureEpisode({cohort,feed:featureFeed,factorIds,rows},
  {now:at(d,'16:02:00')});
 const market={schemaVersion:1,feed:priceFeed,
  asOf:future[5],observedAt:at(future[5],'16:00:00'),
  calendar:future,stocks};
 const report=evaluateForward(cohort,market,{now:at(future[5],'16:01:00')});
 return {features,report,cohort,rows};
}
const finalClock=at('2026-11-10');
const all=Array.from({length:76},(_,i)=>episode(i,{reverseReturns:i>=56&&i<=60}));
const first=evolveShadowFactors(all.slice(0,56),{now:finalClock});
const run=(n,previousCooldown=null,extra={})=>evolveShadowFactors(all.slice(0,n),
  {now:finalClock,previous:first,previousCooldown,...extra});
const alarm=run(61),cool=run(70,alarm),recovered=run(71,cool),waiting=run(75,recovered);
function check(r,t) {
  t.diagnostic(JSON.stringify({scope:'synthetic controls',status:r.status,trial:r.trialAudit.status,
    charged:r.globalTrialBudget.consumedThisRun,monitored:r.shadowDecay.assessedDays,
    scored:r.holdout.evolved.days,proposedIC:r.holdout.evolved.meanIC,compared:r.modelComparison.assessedDays,
    marginal:r.factorMarginalContribution.factors.map(x=>x.holdout.comparedDays)}));
  assert.equal(r.trialAudit.status,'not-evaluated');
  assert.equal(r.globalTrialBudget.consumedThisRun,false);
  assert.deepEqual(r.shadowWeights,first.shadowWeights);
  assert.equal(r.productionWeightsChanged,false);
  assert.equal(r.holdout.evolved.meanIC,null);
  assert.equal(r.holdout.evolved.days,0);
  assert.equal(r.holdout.deltaIC,null);
  assert.equal(r.modelComparison.assessedDays,0);
  assert.equal(r.sizeStyleComparison.pairedDays,0);
  assert.ok(r.factorMarginalContribution.factors.every(f=>!f.holdout.comparedDays));
  assert.equal(r.holdout.firstFreshDay,null);
  assert.equal(r.holdout.candidateEvaluated,false);
}
test('STR13 newly triggered decay is baseline monitoring only',t=>{
  assert.equal(alarm.shadowDecay.assessedDays,5);
  assert.equal(alarm.status,'paused-shadow-decay');check(alarm,t);
});
test('SYS46 exhausted 6/90 budget allows monitoring but no candidate scores',t=>{
  const trialBudget={maxTrials:6,windowTradingDays:90,usedTrials:6,remainingTrials:0,
    status:'budget-exhausted',windowStartDay:dates[0],asOfDay:dates[69]};
  const result=run(70,alarm,{trialBudget,requirePreRegistration:true});
  assert.equal(result.cooldown.recovery.assessedDays,9);
  assert.equal(result.globalTrialBudget.remainingAfterRun,0);check(result,t);
});
test('STR13 actual recovery day cannot supply a challenger metric',t=>{
  assert.equal(recovered.cooldown.phase,'recovered');
  assert.equal(recovered.cooldown.recoveryDay,dates[70]);check(recovered,t);
});
test('STR08 four pending holdout days cannot be scored before a trial is charged',t=>{
  assert.equal(waiting.postRecoveryHoldoutDays,4);
  assert.equal(waiting.testDays,4);check(waiting,t);
});
test('SYS46 fifth unseen day restores normal paired scoring exactly once',()=>{
  const result=run(76,waiting);
  assert.equal(result.trialAudit.status,'consumed');
  assert.equal(result.globalTrialBudget.consumedThisRun,true);
  assert.equal(result.trialAudit.firstHoldoutDay,dates[71]);
  assert.equal(result.trialAudit.lastHoldoutDay,dates[75]);
  assert.equal(result.modelComparison.assessedDays,5);
  assert.equal(result.holdout.evolved.days,5);
  assert.equal(result.productionWeightsChanged,false);
});
