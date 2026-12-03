'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateCandidate}=require('../src/strategy/strategy-service');
const factors=require('../strategies/extended-factor-pack.json').factors;
const now=Date.parse('2026-12-03T10:00:00+08:00');
// Isolated complete historical prices, not a provider connectivity assertion.
function evaluate(patch={},strict=true){
 const stock={code:'600000',close:10,bars:Array.from({length:35},(_,i)=>({date:new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10),open:10,high:11,low:9,close:10,volume:100000})),feed:{source:'eastmoney',timestamp:now}};
 for(const f of factors)stock[f.field]=80;
 stock.factorEvidence=Object.fromEntries(factors.map(f=>[f.field,{source:'eastmoney',timestamp:now,availableAt:now,...patch}]));
 return evaluateCandidate({stock,factorOptions:{requireFeedValidation:strict,asOf:now}});
}
for(const field of ['firstKnownAt'])for(const value of [now+1,now-1,'invalid-clock','2026-04-31T10:00:00+08:00'])
 test('original strategy factor fusion excludes '+field+'='+JSON.stringify(value)+' despite earlier availability',()=>{
  const row=evaluate({[field]:value});
  assert.equal(row.feedQuality.usable,true);assert.equal(row.extendedFactors.available,0);
  assert.equal(row.factorFusion.applied,false);assert.equal(row.finalScore,row.legacyScore);
 });
test('same-source legal knowledge aliases, null legacy unknown and absent legacy aliases preserve the original factor fusion',()=>{
 for(const patch of [{},{firstKnownAt:now},{firstKnownAt:'2026-12-03T10:00:00+08:00'},{firstKnownAt:null},{retrievedAt:now+1}]){
  const row=evaluate(patch);assert.equal(row.extendedFactors.available,15);assert.equal(row.factorFusion.weight,.2);assert.equal(row.finalScore,16);
 }
 assert.equal(evaluate({firstKnownAt:now+1},false).finalScore,16,'original opt-in evidence gate does not change default legacy scoring');
});
for(const revisedAt of [now+1,'invalid-clock','2026-04-31T10:00:00+08:00'])
 test('registered original proof revision '+JSON.stringify(revisedAt)+' is not usable before that revision',()=>{
  assert.equal(evaluate({revisedAt}).extendedFactors.available,0);
 });
test('an already-known revision can precede the later source observation, as in the original frozen proof contract',()=>{
 const row=evaluate({revisedAt:now-1000});assert.equal(row.extendedFactors.available,15);assert.equal(row.finalScore,16);
});
