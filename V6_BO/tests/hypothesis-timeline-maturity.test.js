'use strict';
// Fixed synthetic receipt clocks; not historical market returns.
const test=require('node:test'),assert=require('node:assert/strict');
const {buildHypothesisTimeline}=require('../src/core/research-decision-review');
const target='2026-11-13',close=Date.parse(target+'T15:00:00+08:00'),decision=Date.parse('2026-11-12T17:00:00+08:00');
function state(knownAt,patch={}){return {hypotheses:[{hypothesisHash:'a'.repeat(64),signalDate:'2026-11-12',targetDate:target,decisionAt:decision,recordedAt:decision,dueAt:close+70*60000,...patch}],outcomes:[{hypothesisHash:'a'.repeat(64),targetDate:patch.targetDate??target,knownAt,recordedAt:close+5*60000,outcome:'up',matched:true}],corrections:[]};}
test('a receipt before the target daily close cannot mature a frozen hypothesis',()=>{
 const input=state(close-1),before=JSON.stringify(input),row=buildHypothesisTimeline(input,close+80*60000).rows[0];
 assert.equal(row.status,'awaiting-evidence');assert.equal(row.outcome,null);assert.equal(JSON.stringify(input),before);
});
test('invalid or missing target days cannot turn a raw outcome into evaluated evidence',()=>{
 for(const targetDate of ['2026-02-30','invalid',undefined]){
  const input=state(close,{targetDate});input.outcomes[0].targetDate=targetDate;
  const row=buildHypothesisTimeline(input,close+80*60000).rows[0];
  assert.equal(row.outcome,null);assert.notEqual(row.status,'evaluated');
 }
});
test('a valid close receipt can mature before the later scheduled review deadline',()=>{
 const row=buildHypothesisTimeline(state(close),close+5*60000).rows[0];
 assert.equal(row.status,'evaluated');assert.equal(row.outcome.matched,true);
});
test('a later duplicate does not conceal the original premature outcome receipt',()=>{
 const input=state(close-1);input.outcomes.push({...input.outcomes[0],knownAt:close,recordedAt:close+10*60000});
 const row=buildHypothesisTimeline(input,close+80*60000).rows[0];assert.equal(row.outcome,null);
});
test('premature correction clocks cannot add to the valid frozen outcome count',()=>{
 const input=state(close);input.corrections=[{hypothesisHash:'a'.repeat(64),knownAt:close-1,recordedAt:close+10*60000},{hypothesisHash:'a'.repeat(64),knownAt:close+1,recordedAt:close+10*60000}];
 const row=buildHypothesisTimeline(input,close+80*60000).rows[0];assert.equal(row.status,'evaluated');assert.equal(row.corrections,1);
});
