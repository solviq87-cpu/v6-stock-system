'use strict';
// Synthetic admission controls, not market evidence or strategy performance.
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/core/evolution-research-statistics');
const returns=()=>Array.from({length:40},(_,i)=>i%2?1:-1);
const matrix=()=>Array.from({length:32},(_,i)=>[.02+i%4*.001,.005+i%4*.001]);
const dsr=(r,t=[-.1,0,.1])=>S.deflatedSharpe({returns:r,trialSharpes:t,independentTrials:3,completeTrialHistory:true,independentObservations:true});
const pbo=m=>S.probabilityOfBacktestOverfitting({matrix:m,blocks:4,completeTrialHistory:true,independentObservations:true});
test('bootstrap rejects a missing observation instead of counting it as zero',()=>{
 const r=returns();delete r[8];assert.throws(()=>S.blockBootstrap(r,{replications:100}),/bootstrap/);
});
test('DSR requires every return and disclosed trial observation',()=>{
 const r=returns();delete r[8];assert.throws(()=>dsr(r),/DSR/);
 const t=[-.1,0,.1];delete t[1];assert.throws(()=>dsr(returns(),t),/DSR/);
});
test('PBO rejects a missing row before constructing equal-size partitions',()=>{
 const m=matrix();delete m[8];assert.throws(()=>pbo(m),/矩阵/);
});
test('PBO rejects a missing candidate in an otherwise rectangular matrix',()=>{
 const m=matrix();delete m[8][1];assert.throws(()=>pbo(m),/矩阵/);
});
test('inherited array values cannot supply a missing observation',()=>{
 const r=returns(),proto=Object.create(Array.prototype);proto[8]=-1;
 delete r[8];Object.setPrototypeOf(r,proto);
 assert.throws(()=>S.blockBootstrap(r,{replications:100}),/bootstrap/);
});
test('complete zero observations retain their original meaning and denominator',()=>{
 const zeros=Array(40).fill(0),before=structuredClone(zeros);
 const b=S.blockBootstrap(zeros,{replications:100});
 assert.equal(b.status,'evaluated');assert.equal(b.observations,40);
 assert.equal(b.estimate,0);assert.deepEqual(b.interval,[0,0]);assert.deepEqual(zeros,before);
 assert.equal(dsr(zeros).status,'not-evaluated');
 const m=matrix(),copy=structuredClone(m),p=pbo(m);
 assert.equal(p.status,'evaluated');assert.equal(p.observations,32);assert.equal(p.totalSplits,6);assert.equal(p.probability,0);
 assert.deepEqual(m,copy);assert.equal(p.canTrade,false);assert.equal(p.autoPromotion,false);
});

// A textual/structured statement is not affirmative statistical evidence.
const unconfirmedEvidence=[false,undefined,null,0,'','false','true',1,[],{},new Boolean(true)];
function noInference(result){
 assert.equal(result.status,'not-evaluated');
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 assert.equal(Object.hasOwn(result,'probability'),false);
}
test('DSR requires literal affirmative evidence for each statistical premise',()=>{
 const input={returns:returns(),trialSharpes:[-.1,0,.1],independentTrials:3,completeTrialHistory:true,independentObservations:true};
 const admitted=S.deflatedSharpe(input);assert.equal(admitted.status,'evaluated');
 for(const key of ['completeTrialHistory','independentObservations'])for(const value of unconfirmedEvidence)
  noInference(S.deflatedSharpe({...input,[key]:value}));
 assert.deepEqual(S.deflatedSharpe(input),admitted,'negative controls do not alter valid data or formulas');
});
test('PBO requires literal affirmative evidence for each statistical premise',()=>{
 const input={matrix:matrix(),blocks:4,completeTrialHistory:true,independentObservations:true};
 const admitted=S.probabilityOfBacktestOverfitting(input);assert.equal(admitted.status,'evaluated');
 for(const key of ['completeTrialHistory','independentObservations'])for(const value of unconfirmedEvidence)
  noInference(S.probabilityOfBacktestOverfitting({...input,[key]:value}));
 assert.deepEqual(S.probabilityOfBacktestOverfitting(input),admitted);
});
function sealedStudyInput(){
 const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
 const day=i=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),at=i=>Date.parse(day(i)+'T16:30:00+08:00');
 const packFingerprint=digest(require('../strategies/extended-factor-pack.json'));
 const trialReports=Array.from({length:3},(_,i)=>({mode:'v6-factor-shadow-evolution-v1',status:'shadow-retained',
  packFingerprint,fingerprint:digest('trial-'+i),lastObservationDay:day(i*6+5),trialAudit:{schemaVersion:1,status:'consumed',
   firstHoldoutDay:day(i*6),lastHoldoutDay:day(i*6+5),holdoutDays:6,candidateFingerprint:digest('candidate-'+i)}}));
 const dates=Array.from({length:32},(_,i)=>day(21+2*i));
 return {trialReports,signalDays:Array.from({length:100},(_,i)=>day(i)),packFingerprint,
  trialReturns:{matrix:dates.map((_,i)=>[.02+i%4*.001,.005+i%4*.001,-.01+i%4*.001]),dates,
   intervals:dates.map((exitDate,i)=>({entryDate:day(20+2*i),exitDate})),outcomeKnownAt:dates.map((_,i)=>at(21+2*i)),
   trialFingerprints:trialReports.map(r=>r.fingerprint),blocks:4},independentTrials:3,completeTrialHistory:true,asOf:at(100)};
}
test('overfitting consumer with unconfirmed history withholds every inferential result',()=>{
 const input=sealedStudyInput(),before=structuredClone(input),admitted=S.overfittingStudy(input);
 assert.equal(admitted.status,'research-only');assert.equal(admitted.dsr.status,'evaluated');
 assert.equal(admitted.pbo.status,'evaluated');assert.equal(admitted.bootstrap.status,'evaluated');
 for(const value of unconfirmedEvidence){
  const result=S.overfittingStudy({...input,completeTrialHistory:value});noInference(result);
  for(const key of ['dsr','pbo','bootstrap'])noInference(result[key]);
 }
 assert.deepEqual(input,before);assert.deepEqual(S.overfittingStudy(input),admitted);
});
