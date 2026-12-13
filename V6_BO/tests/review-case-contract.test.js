'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyReviewCases,classifyFrozenReview,classifyReviewCasesMultiHorizon,buildHypothesisDraft,LEARNING_ELIGIBLE_TYPES}=require('../src/core/review-case-contract');
const row=(role,changePct,extra={})=>({code:'000001',freezeHash:'a'.repeat(64),role,windows:[{status:'observed',changePct,target:'2026-01-05'}],...extra});

test('four case types classified descriptively with caller thresholds',()=>{
 const r=classifyReviewCases([row('selected',5),row('selected',-2,{code:'000002'}),row('near',8,{code:'000003',scanStatus:'timeout'}),row('blocked',-3,{code:'000004',excludedBy:'risk-gate',exclusionReason:'liquidity'})],{successPct:0,missedPct:5});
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
 assert.equal(c.type,'unknown');assert.equal(c.reason,'frozen-signal-identity-missing-or-invalid');
});

test('multi-horizon requires declared horizon, uses that window only',()=>{
 const r={code:'000001',freezeHash:'a'.repeat(64),role:'selected',windows:[{status:'observed',changePct:-5,horizonDays:1},{status:'observed',changePct:8,horizonDays:20}]};
 assert.equal(classifyReviewCases([r],{successPct:0,missedPct:5}).cases[0].type,'unknown');
 const c=classifyReviewCases([r],{successPct:0,missedPct:5,horizonDays:20}).cases[0];
 assert.equal(c.type,'success');assert.equal(c.changePct,8);assert.equal(c.horizonDays,20);
});

test('learning eligibility gates hypothesis draft admission for all case types',()=>{
 const base={successPct:0,missedPct:5};
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const cases=classifyReviewCases([
  row('selected',5),row('selected',-2,{code:'000002'}),
  row('near',8,{code:'000003',scanStatus:'timeout'}),
  row('blocked',-3,{code:'000004',excludedBy:'risk-gate'}),
  row('near',1,{code:'000005'}),row('blocked',-3,{code:'000006'}),
 ],base).cases;
 assert.deepEqual(cases.map(c=>c.type),['success','failure','missed','correct-rejection','ordinary-non-hit','unknown']);
 assert.deepEqual(LEARNING_ELIGIBLE_TYPES,['success','failure','missed','correct-rejection']);
 // 四类可学习案例经分类->准入全链路入草案，资格随草案传递、不自动晋级
 for(const c of cases.slice(0,4)){
  const d=buildHypothesisDraft(c,draft);
  assert.equal(d.status,'pending-owner-ruling',c.type);
  assert.equal(d.learningEligible,true);assert.equal(d.autoPromotion,false);assert.equal(d.canTrade,false);
 }
 // 普通未命中与 unknown 不得入草案，拒绝原因可追溯（含上游分类原因）
 let d=buildHypothesisDraft(cases[4],draft);
 assert.equal(d.status,'rejected');assert.equal(d.reason,'ordinary-non-hit-not-learning-eligible');
 assert.equal(d.caseType,'ordinary-non-hit');assert.equal(d.learningEligible,false);assert.equal(d.hypothesis,undefined);
 d=buildHypothesisDraft(cases[5],draft);
 assert.equal(d.status,'rejected');assert.equal(d.reason,'case-type-unknown-not-learning-eligible');
 assert.equal(d.caseReason,'exclusion-reason-missing');
});

test('draft admission fail-closed on flag false/missing/forged/conflicting identity',()=>{
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const ok={type:'failure',code:'000001',freezeHash:'a'.repeat(64),learningEligible:true,reason:null};
 assert.equal(buildHypothesisDraft(ok,draft).status,'pending-owner-ruling');
 // 资格 false / 历史行缺标志 / 非布尔伪造真值 => 拒绝（历史行须重分类）
 for(const bad of [{...ok,learningEligible:false},{type:'failure',code:ok.code,freezeHash:ok.freezeHash},
   {...ok,learningEligible:'true'},{...ok,learningEligible:1},{...ok,learningEligible:null}]){
  const d=buildHypothesisDraft(bad,draft);
  assert.equal(d.status,'rejected');assert.equal(d.reason,'learning-eligible-flag-not-true');
 }
 // 类型与标志冲突：普通未命中/unknown 自报 eligible=true 仍拒绝
 assert.equal(buildHypothesisDraft({...ok,type:'ordinary-non-hit'},draft).reason,'ordinary-non-hit-not-learning-eligible');
 assert.equal(buildHypothesisDraft({...ok,type:'unknown',reason:'x'},draft).reason,'case-type-unknown-not-learning-eligible');
 // 可学习类型却带上游拒绝 reason => 身份冲突拒绝
 assert.equal(buildHypothesisDraft({...ok,reason:'exclusion-reason-missing'},draft).reason,'case-identity-conflict-reason-present');
 // 异常输入不抛错
 for(const bad of [null,undefined,'x',42,[],{type:'bogus'}])
  assert.equal(buildHypothesisDraft(bad,draft).status,'rejected');
});

test('draft admission idempotent and does not mutate input',()=>{
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const c=Object.freeze({type:'missed',code:'000001',freezeHash:'a'.repeat(64),learningEligible:true,reason:null,missedReason:'missed-scan'});
 const a=buildHypothesisDraft(c,draft),b=buildHypothesisDraft(c,draft);
 assert.deepEqual(a,b);assert.equal(a.status,'pending-owner-ruling');
 const rejected=Object.freeze({...c,type:'ordinary-non-hit',learningEligible:false});
 assert.deepEqual(buildHypothesisDraft(rejected,draft),buildHypothesisDraft(rejected,draft));
});

test('duplicate identity conflict, forged hash, feature passthrough, draft fingerprint',()=>{
 const dup=classifyReviewCases([row('selected',5),row('selected',-2)],{successPct:0,missedPct:5});
 assert.deepEqual(dup.cases.map(c=>c.type),['unknown','unknown']);
 assert.equal(dup.cases[0].reason,'duplicate-case-conflict');
 assert.equal(dup.cases[0].learningEligible,false);
 const forged=classifyReviewCases([{...row('selected',5),freezeHash:'not-a-hash'}],{successPct:0,missedPct:5});
 assert.equal(forged.cases[0].type,'unknown');
 const feat=classifyReviewCases([row('selected',5,{score:88,sector:'SW_A'})],{successPct:0,missedPct:5}).cases[0];
 assert.equal(feat.score,88);assert.equal(feat.sector,'SW_A');assert.equal(feat.grossOnly,true);
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const d1=buildHypothesisDraft(feat,draft),d2=buildHypothesisDraft(feat,draft);
 assert.equal(d1.draftFingerprint,d2.draftFingerprint);
 assert.match(d1.draftFingerprint,/^[a-f0-9]{64}$/);
 assert.equal(d1.discoveryCaseRefs[0].freezeHash,feat.freezeHash);
 assert.equal(buildHypothesisDraft({...feat,freezeHash:'x'},draft).status,'rejected');
});
test('frozen adapter injects scan status, denominator disclosed, text reason not guessed',()=>{
 const ev={hash:'c'.repeat(64),data:{scan:{status:'finished'},blockedCounts:{risk:2},reasons:['x']}};
 const r=classifyFrozenReview(ev,[
  {code:'000001',role:'near',windows:[{status:'observed',changePct:9,target:'2026-01-05'}]},
  {code:'000002',role:'blocked',reason:'风险门禁',windows:[{status:'observed',changePct:-3,target:'2026-01-05'}]},
 ],{successPct:0,missedPct:5});
 assert.equal(r.cases[0].type,'missed');
 assert.equal(r.cases[1].type,'unknown');
 assert.equal(r.cases[1].reason,'exclusion-reason-missing');
 assert.deepEqual(r.denominator.blockedCounts,{risk:2});
});
test('multi-horizon matrix flags cross-horizon contradiction',()=>{
 const r={code:'000001',freezeHash:'a'.repeat(64),role:'selected',
  windows:[{status:'observed',changePct:-5,horizonDays:5},{status:'observed',changePct:8,horizonDays:20}]};
 const m=classifyReviewCasesMultiHorizon([r],{successPct:0,missedPct:5},[5,20]);
 assert.equal(m.cases[0].byHorizon[5],'failure');
 assert.equal(m.cases[0].byHorizon[20],'success');
 assert.equal(m.cases[0].crossHorizonContradiction,true);
});
