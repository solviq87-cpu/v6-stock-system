'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {marketStateAt,compareStateAdaptation:compare}=require('../src/core/research-state-review');
const date=i=>new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
const at=(d,h='15:01:00')=>Date.parse(d+'T'+h+'+08:00');
function fixture(){
 const phases={},rank={status:'descriptive-fold-comparison',canTrade:false,productionWeightsChanged:false};
 for(const [name,start,n] of [['train',0,20],['validation',23,8],['test',34,8]]){
  const rows=[],days=[];for(let j=start;j<start+n;j++){
   const d=date(j),targetDate=date(j+1),signalAt=at(d,'15:02:00'),labelKnownAt=at(targetDate);
   const raw={date:d,trend:'多头',adv:70,dec:40,source:'provider-index',knownAt:at(d),availableAt:at(d),recordedAt:at(d)};
   const marketStateEvidence=marketStateAt(raw,d,signalAt);
   for(let k=0;k<5;k++)rows.push({market:'CN',code:String(600001+k),day:d,targetDay:targetDate,signalAt,labelKnownAt,marketStateEvidence});
   days.push({day:d,targetDate,cells:[{market:'CN',equal:{rows:5,topKReturnPct:1},linear:{rows:5,topKReturnPct:2}}]});
  }
  phases[name]=rows;rank[name==='train'?'training':name]={coverage:{attemptedDays:n},days};
 }
 return {phases,rank,options:{trainCutoff:at(date(23),'09:30:00'),validationCutoff:at(date(34),'09:30:00'),asOf:at(date(45))}};
}
const run=({phases,rank,options}=fixture())=>compare(phases,rank,options);
test('fixed disjoint original folds preserve training-only policy and assumed switch cost',()=>{const v=run();assert.equal(v.status,'descriptive-state-comparison');assert.equal(v.policy['多头'].model,'linear');assert.equal(v.test.comparable,8);assert.equal(v.test.daily[0].switchPenaltyPct,.2);assert.equal(v.canTrade,false);assert.equal(v.actualTradingCostsVerified,false);});
test('reusing earlier training days as validation or validation days as test is rejected',()=>{for(const phase of ['validation','test']){const x=fixture();const earlier=phase==='validation'?'train':'validation';x.phases[phase]=x.phases[earlier];x.rank[phase]=x.rank[earlier==='train'?'training':earlier];assert.equal(run(x).status,'unknown');}});
test('phase cannot reuse original earlier signal time with later labels',()=>{const x=fixture();x.phases.test[0].signalAt=x.options.validationCutoff-1;assert.equal(run(x).status,'unknown');});
test('training target cannot extend across next phase boundary',()=>{const x=fixture();x.rank.training.days.at(-1).targetDate=date(23);assert.equal(run(x).status,'unknown');});
test('target label known before its original market close is not mature',()=>{const x=fixture();for(const r of x.phases.test)r.labelKnownAt=at(r.targetDay,'09:31:00');const v=run(x);assert.notEqual(v.status,'descriptive-state-comparison');assert.equal(v.test.comparable,0);});
test('explicitly revoked/conflicting state evidence cannot supply the state',()=>{const d=date(1),t=at(d,'15:03:00'),raw={date:d,trend:'多头',adv:70,dec:40,source:'provider-index',knownAt:at(d),availableAt:at(d),recordedAt:at(d)};assert.ok(marketStateAt(raw,d,t));for(const f of [{revoked:true},{withdrawn:true},{quoteSourceConflict:true},{status:'retracted'}])assert.equal(marketStateAt({...raw,...f},d,t),null);});

test('invalid copied training test phase keeps explicit zero comparable test coverage',()=>{const x=fixture();x.phases.test=x.phases.train;x.rank.test=x.rank.training;const r=run(x);assert.equal(r.status,'unknown');assert.equal(r.test.comparable,0);assert.equal(r.test.incrementVsEqualPct,null);assert.equal(r.canTrade,false);});
test('24:00 and invalid time-zone offset are not valid original market timestamps',()=>{const d=date(1),t=at(d,'15:03:00'),raw={date:d,trend:'多头',adv:70,dec:40,source:'provider-index',knownAt:at(d),availableAt:at(d),recordedAt:at(d)};assert.equal(marketStateAt({...raw,knownAt:date(0)+'T24:00:00+08:00'},d,t),null);assert.equal(marketStateAt({...raw,knownAt:d+'T15:00:00+07:60'},d,t),null);});
