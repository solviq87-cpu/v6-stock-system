'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {joinObservedCandidates,freezeCandidateInputScope}=require('../src/core/live-candidate-bridge');
const snapshot={date:'2026-11-05',source:'eastmoney-unverified',stocks:[
 {code:'000001',pctChange:2},{code:'000002',pctChange:1},{code:'000004',pctChange:4,sourceConflict:true}]};
test('display cap preserves every evaluated candidate disposition and missing denominator',()=>{
 const candidates=[{code:'000001',finalScore:72},{code:'000002',finalScore:70},{code:'000003'},
  {code:'000001',finalScore:100},{code:'not-a-stock'},{code:'000004'}];
 const before=JSON.stringify(candidates),result=joinObservedCandidates(snapshot,{usable:true},candidates,{limit:1});
 assert.equal(result.matched,1);assert.equal(result.totalMatched,2);assert.equal(result.missing,2);
 assert.deepEqual(result.dispositions.map(x=>x.reason),['displayed','display-limit','missing-observation','duplicate-candidate','invalid-security','rejected-observation']);
 assert.equal(result.dispositions[3].originalRank,1);assert.equal(result.items[0].candidateScore,72);
 assert.deepEqual(result.coverage,{provided:6,evaluated:6,validUnique:4,invalid:1,duplicate:1,matched:2,displayed:1,displayOmitted:1,missing:2,inputOmitted:0,inputLimit:1000});
 assert.equal(JSON.stringify(candidates),before);
});
test('caller resource cap exposes the full supplied scope and freezes before asynchronous market collection',()=>{
 const rows=Array.from({length:73},(_,i)=>({code:String(600000+i),finalScore:80-i,risk:{status:'original'}}));
 const scope=freezeCandidateInputScope(rows,{capturedAt:1000});
 assert.equal(scope.candidates.length,50);assert.equal(scope.coverage.provided,73);assert.equal(scope.coverage.omitted,23);
 assert.equal(scope.coverage.dispositions[72].code,'600072');assert.equal(scope.coverage.dispositions[72].reason,'caller-input-budget');
 rows[0].risk.status='changed-after-request';rows[0].code='600999';rows.reverse();
 assert.equal(scope.candidates[0].code,'600000');assert.equal(scope.candidates[0].risk.status,'original');
 assert.equal(scope.coverage.dispositions[0].code,'600000');
});
test('a contradictory candidate identity is rejected and remains in the disposition denominator',()=>{
 const result=joinObservedCandidates(snapshot,{usable:true},[{code:'000001',symbol:'000002',name:'wrong-security'}]);
 assert.equal(result.items.length,0);assert.equal(result.coverage.invalid,1);assert.equal(result.dispositions[0].reason,'invalid-security');
});
test('bounded input exposes unprocessed range rather than pretending the whole universe was reviewed',()=>{
 const result=joinObservedCandidates(snapshot,{usable:true},Array.from({length:1002},(_,i)=>({code:String(i+1).padStart(6,'0')})),{limit:1});
 assert.equal(result.coverage.provided,1002);assert.equal(result.coverage.evaluated,1000);
 assert.equal(result.coverage.inputOmitted,2);assert.equal(result.dispositions.length,1000);
 assert.deepEqual(result.unprocessedRange,{firstRank:1001,lastRank:1002,reason:'input-budget'});
 assert.equal(result.coverage.validUnique,result.coverage.matched+result.coverage.missing);
});
