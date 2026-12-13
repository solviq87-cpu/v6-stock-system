'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyReviewCases,buildHypothesisDraft}=require('../src/core/review-case-contract');
const row=(role,changePct,extra={})=>({code:'000001',freezeHash:'a'.repeat(64),role,windows:[{status:'observed',changePct,target:'2026-01-05'}],...extra});

test('four case types classified descriptively with caller thresholds',()=>{
 const r=classifyReviewCases([row('selected',5),row('selected',-2),row('near',8,{scanStatus:'timeout'}),row('blocked',-3,{excludedBy:'risk-gate',exclusionReason:'liquidity'})],{successPct:0,missedPct:5});
 assert.deepEqual(r.counts,{success:1,failure:1,missed:1,'correct-rejection':1,'ordinary-non-hit':0,unknown:0});
 assert.equal(r.cases[2].missedReason,'missed-scan');
 assert.equal(r.thresholdsStatus,'caller-declared');
});

test('no declared thresholds or immature outcome => unknown, never invented',()=>{
 const r=classifyReviewCases([row('selected',5),{code:'000002',freezeHash:'b'.repeat(64),role:'selected',windows:[{status:'pending-close'}]}],{});
 assert.equal(r.counts.unknown,2);assert.equal(r.thresholds,null);
 const r2=classifyReviewCases([{code:'000002',freezeHash:'b'.repeat(64),role:'selected',windows:[{status:'pending-close'}]}],{successPct:0,missedPct:5});
 assert.equal(r2.cases[0].reason,'outcome-not-mature-or-missing');
});

test('missed reason taxonomy requires evidence; design defect never inferred',()=>{
 const base={successPct:0,missedPct:5};
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished'})],base).cases[0].missedReason,'normal-exclusion');
 assert.equal(classifyReviewCases([row('contrast',9,{scanStatus:'finished'})],base).cases[0].missedReason,'unknown');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',missingData:true})],base).cases[0].missedReason,'missing-data');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',lateSignal:true})],base).cases[0].missedReason,'late-signal');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',outOfScope:true})],base).cases[0].missedReason,'out-of-scope');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',designDefect:true})],base).cases[0].missedReason,'design-defect');
});

test('54 hypothesis draft binds identity/hash/target/refutation/budget, pending ruling',()=>{
 const c=classifyReviewCases([row('selected',-2)],{successPct:0,missedPct:5}).cases[0];
 const d=buildHypothesisDraft(c,{hypothesis:'入选后收低与量能衰减相关',target:'下一成熟窗口复核',refutation:'同窗对照无差异则推翻',budget:{maxTrials:3}});
 assert.equal(d.status,'pending-owner-ruling');assert.equal(d.originalHash,'a'.repeat(64));assert.equal(d.autoPromotion,false);
 assert.equal(buildHypothesisDraft(c,{hypothesis:'x'}).status,'rejected');
 assert.equal(buildHypothesisDraft({type:'unknown'},{}).status,'rejected');
});

test('not risen is not correct-rejection; ordinary non-hit is not missed',()=>{
 const base={successPct:0,missedPct:5};
 // blocked 无明确排除原因 + 未涨 => unknown，不得标正确拒绝
 let c=classifyReviewCases([row('blocked',-3)],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'exclusion-reason-missing');assert.equal(c.learningEligible,false);
 // near 未涨 => 普通未命中，不是正确拒绝/漏选
 c=classifyReviewCases([row('near',1)],base).cases[0];
 assert.equal(c.type,'ordinary-non-hit');assert.equal(c.learningEligible,false);
 // contrast 明显上涨但不在扫描范围 => unknown，不是漏选
 c=classifyReviewCases([row('contrast',9)],base).cases[0];
 assert.equal(c.type,'unknown');
 // blocked 有排除原因但明显上涨 => 漏选（排除后效反证）
 c=classifyReviewCases([row('blocked',9,{excludedBy:'risk-gate'})],base).cases[0];
 assert.equal(c.type,'missed');assert.equal(c.learningEligible,true);
 // 无冻结信号身份 => unknown
 c=classifyReviewCases([{code:'000001',role:'selected',windows:[{status:'observed',changePct:5}]}],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'frozen-signal-identity-missing');
});

test('multi-horizon requires declared horizon, uses that window only',()=>{
 const r={code:'000001',freezeHash:'a'.repeat(64),role:'selected',windows:[{status:'observed',changePct:-5,horizonDays:1},{status:'observed',changePct:8,horizonDays:20}]};
 assert.equal(classifyReviewCases([r],{successPct:0,missedPct:5}).cases[0].type,'unknown');
 const c=classifyReviewCases([r],{successPct:0,missedPct:5,horizonDays:20}).cases[0];
 assert.equal(c.type,'success');assert.equal(c.changePct,8);assert.equal(c.horizonDays,20);
});
