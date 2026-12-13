'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyReviewCases,buildHypothesisDraft}=require('../src/core/review-case-contract');
const row=(role,changePct,extra={})=>({code:'000001',freezeHash:'a'.repeat(64),role,windows:[{status:'observed',changePct,target:'2026-01-05'}],...extra});

test('four case types classified descriptively with caller thresholds',()=>{
 const r=classifyReviewCases([row('selected',5),row('selected',-2),row('near',8,{scanStatus:'timeout'}),row('blocked',-3)],{successPct:0,missedPct:5});
 assert.deepEqual(r.counts,{success:1,failure:1,missed:1,'correct-rejection':1,unknown:0});
 assert.equal(r.cases[2].missedReason,'missed-scan');
 assert.equal(r.thresholdsStatus,'caller-declared');
});

test('no declared thresholds or immature outcome => unknown, never invented',()=>{
 const r=classifyReviewCases([row('selected',5),{code:'000002',role:'selected',windows:[{status:'pending-close'}]}],{});
 assert.equal(r.counts.unknown,2);assert.equal(r.thresholds,null);
 const r2=classifyReviewCases([{code:'000002',role:'selected',windows:[{status:'pending-close'}]}],{successPct:0,missedPct:5});
 assert.equal(r2.cases[0].reason,'outcome-not-mature-or-missing');
});

test('missed reason taxonomy requires evidence; design defect never inferred',()=>{
 const base={successPct:0,missedPct:5};
 assert.equal(classifyReviewCases([row('near',9)],base).cases[0].missedReason,'normal-exclusion');
 assert.equal(classifyReviewCases([row('contrast',9)],base).cases[0].missedReason,'unknown');
 assert.equal(classifyReviewCases([row('near',9,{missingData:true})],base).cases[0].missedReason,'missing-data');
 assert.equal(classifyReviewCases([row('near',9,{lateSignal:true})],base).cases[0].missedReason,'late-signal');
 assert.equal(classifyReviewCases([row('near',9,{outOfScope:true})],base).cases[0].missedReason,'out-of-scope');
 assert.equal(classifyReviewCases([row('near',9,{designDefect:true})],base).cases[0].missedReason,'design-defect');
});

test('54 hypothesis draft binds identity/hash/target/refutation/budget, pending ruling',()=>{
 const c=classifyReviewCases([row('selected',-2)],{successPct:0,missedPct:5}).cases[0];
 const d=buildHypothesisDraft(c,{hypothesis:'入选后收低与量能衰减相关',target:'下一成熟窗口复核',refutation:'同窗对照无差异则推翻',budget:{maxTrials:3}});
 assert.equal(d.status,'pending-owner-ruling');assert.equal(d.originalHash,'a'.repeat(64));assert.equal(d.autoPromotion,false);
 assert.equal(buildHypothesisDraft(c,{hypothesis:'x'}).status,'rejected');
 assert.equal(buildHypothesisDraft({type:'unknown'},{}).status,'rejected');
});
