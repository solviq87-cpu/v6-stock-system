'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessSignalOverlap,frozenTopKSelection}=require('../src/core/factor-redundancy');
const {compareFrozenRankModels}=require('../src/core/factor-rank-baselines');
const {buildWalkForward,intersectMarketDates}=require('../src/core/intelligence-research');
const defaults=require('../config/intelligence-center.json');
const at=d=>Date.parse(d+'T15:10:00+08:00');
function fixture(){
 const days=[];for(let t=Date.parse('2026-07-01');days.length<38;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))days.push(new Date(t).toISOString().slice(0,10));
 const rows=(start,n)=>days.slice(start,start+n).flatMap((day,i)=>Array.from({length:6},(_,j)=>({market:'CN',code:String(600000+j),day,targetDay:days[start+i+1],signalAt:at(day),labelKnownAt:at(days[start+i+1])+1000,values:{A:j,B:[0,3,1,5,2,4][j]},returnPct:j-2})));
 return {days,input:{phases:{train:rows(0,15),validation:rows(17,5),test:rows(24,5)},factorIds:['A','B'],markets:['CN'],trainingFingerprint:'a'.repeat(64),redundancy:{suppressedFactors:[],canTrade:false,productionWeightsChanged:false},trainCutoff:at(days[17])-3600000,validationCutoff:at(days[24])-3600000,asOf:at(days[31])}};
}
test('B18 original rank consumer measures actual same-universe factor and model selections with unchanged labels and gates',t=>{
 const {input}=fixture(),before=JSON.stringify(input),r=compareFrozenRankModels(input);
 assert.equal(r.status,'descriptive-fold-comparison');assert.ok(r.marginalContribution.factors.length===2);
 for(const phase of ['training','validation','test'])for(const d of r[phase].days)for(const cell of d.cells){
  const overlap=cell.signalOverlap;assert.equal(overlap.status,'measured');assert.equal(overlap.universeRows,6);assert.equal(overlap.trainingFingerprint,r.weights.fingerprint);
  assert.deepEqual(overlap.signals.map(s=>s.id),['model:equal','model:linear','factor:A','factor:B']);
  for(const kind of ['equal','linear']){const members=overlap.signals.find(s=>s.id==='model:'+kind).members;
   const actual=members.reduce((n,m)=>n+(Number(m.code)-600000-2)*m.weight/3,0);
   assert.ok(Math.abs(actual-cell[kind].topKReturnPct)<1e-12);}
  assert.equal(overlap.changesOriginalSuppression,false);assert.equal(overlap.canTrade,false);
 }
 const pair=r.test.days[0].cells[0].signalOverlap.pairs.find(p=>p.signalA==='factor:A'&&p.signalB==='factor:B');
 assert.equal(pair.intersectionRows,2);assert.equal(pair.unionRows,4);assert.equal(pair.weightedJaccard,.5);
 assert.equal(r.productionWeightsChanged,false);assert.equal(r.outOfSampleCertified,false);assert.equal(JSON.stringify(input),before);
 t.diagnostic(JSON.stringify({task:'B18',scope:'original-rank-consumer-on-isolated-causal-folds',trainingFingerprint:r.weights.fingerprint,
  phases:Object.fromEntries(['training','validation','test'].map(name=>[name,{attemptedRows:r[name].coverage.attemptedRows,evaluatedDays:r[name].coverage.evaluatedDays,
    measuredCells:r[name].days.reduce((n,d)=>n+d.cells.filter(c=>c.signalOverlap.status==='measured').length,0)}])),
  observedFactorPair:pair,canTrade:false,productionWeightsChanged:false,outOfSampleCertified:false}));
});
test('B18 fractional boundary ties preserve selected slots and weighted overlap without arbitrary profitable security choice',()=>{
 const universe=Array.from({length:6},(_,i)=>({market:'CN',code:String(600000+i)}));
 const tied=frozenTopKSelection([5,5,5,5,5,5],3),strict=frozenTopKSelection([1,2,3,4,5,6],3);
 const r=assessSignalOverlap({universe,signals:[{id:'tied',weights:tied.weights},{id:'strict',weights:strict.weights}]});
 assert.equal(r.signals[0].selectedRows,6);assert.equal(r.signals[0].selectedSlots,3);
 assert.equal(r.pairs[0].intersectionRows,3);assert.equal(r.pairs[0].intersectionSlots,1.5);assert.equal(r.pairs[0].unionSlots,4.5);
 assert.equal(r.pairs[0].weightedJaccard,1/3);assert.equal(r.pairs[0].sharedFractionA,.5);
 const {input}=fixture();for(const row of input.phases.test)row.values={A:1,B:1};
 const model=compareFrozenRankModels(input);assert.equal(model.test.days[0].cells[0].signalOverlap.signals[0].members.length,6);
 assert.equal(model.test.equal.meanRankIC,null);assert.ok(Math.abs(model.test.equal.meanTopKPriceLabelPct-.5)<1e-12);
});
test('B18 untouched holdout outcomes never choose overlap membership or refit the original training version',()=>{
 const {input}=fixture(),before=compareFrozenRankModels(input);
 for(const r of input.phases.test)r.returnPct=-r.returnPct*7;
 const after=compareFrozenRankModels(input);assert.deepEqual(after.weights,before.weights);
 assert.deepEqual(after.test.days.map(d=>d.cells.map(c=>c.signalOverlap)),before.test.days.map(d=>d.cells.map(c=>c.signalOverlap)));
 assert.notDeepEqual(after.test.equal,before.test.equal);
});
test('B18 future or duplicate observations and incomplete same-day cross sections cannot enter the overlap denominator',()=>{
 for(const mutate of [x=>x.phases.test[0].labelKnownAt=x.asOf,x=>x.phases.train.push({...x.phases.train[0]}),x=>x.phases.validation[0].signalAt=x.trainCutoff-1]){
  const {input}=fixture();mutate(input);const r=compareFrozenRankModels(input);assert.equal(r.status,'unknown');assert.equal(r.test,null);
 }
 const {input}=fixture();input.phases.test[0].values.A=null;const r=compareFrozenRankModels(input);
 assert.equal(r.test.coverage.attemptedRows,30);assert.equal(r.test.coverage.excludedRows,6);assert.equal(r.test.days.length,4);
 assert.ok(r.test.days.every(d=>d.day!==input.phases.test[0].day));
});
test('B18 overlap identities distinguish markets, reject duplicate securities and preserve null for two empty selections',()=>{
 const universe=[{market:'CN',code:'000001'},{market:'HK',code:'000001'}];
 let r=assessSignalOverlap({universe,signals:[{id:'a',weights:[1,0]},{id:'b',weights:[0,1]}]});assert.equal(r.pairs[0].intersectionRows,0);
 r=assessSignalOverlap({universe,signals:[{id:'a',weights:[0,0]},{id:'b',weights:[0,0]}]});assert.equal(r.pairs[0].weightedJaccard,null);
 assert.equal(assessSignalOverlap({universe:[universe[0],universe[0]],signals:[{id:'a',weights:[1,0]},{id:'b',weights:[0,1]}]}).status,'unknown');
 assert.equal(assessSignalOverlap({universe,signals:[{id:'a',weights:[1]},{id:'b',weights:[0,1]}]}).status,'unknown');
});
test('B18 original intelligence walk-forward report consumes overlap receipts under its original causal phase cutoffs',()=>{
 const {days}=fixture(),samples=days.slice(0,32).flatMap((day,i)=>Array.from({length:6},(_,j)=>({id:'original-'+i+'-'+j,market:'CN',code:String(600000+j),day,targetDay:days[i+1],signalAt:at(day),labelKnownAt:at(days[i+1])+1000,values:{'TL-01':j*10,'ZJ-01':[0,3,1,5,2,4][j]*10},returnPct:j-2})));
 const now=at(days.at(-1)),config=structuredClone(defaults);Object.assign(config.walkforward,{trainDays:15,validationDays:5,testDays:5,stepDays:5,maxFolds:1});
 const alignment=intersectMarketDates({CN:{days,source:'isolated-explicit-calendar',knownAt:at(days[0])-86400000}},{now});
 const report=buildWalkForward(samples,alignment,{config,now}),fold=report.folds[0];assert.ok(fold);
 assert.equal(fold.rankBaselines.status,'descriptive-fold-comparison');
 assert.ok(fold.rankBaselines.test.days.every(d=>d.cells.every(c=>c.signalOverlap.status==='measured')));
 assert.ok(fold.rankBaselines.test.days.every(d=>d.day>=fold.ranges.test.start&&d.day<=fold.ranges.test.end));
 assert.ok(fold.maxTrainingLabelKnownAt<Date.parse(fold.trainLabelCutoff));assert.equal(fold.rankBaselines.canApprove,false);
});
