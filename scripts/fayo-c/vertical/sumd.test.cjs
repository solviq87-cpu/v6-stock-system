'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verifyFit,inputs,run,observe,reconcile,eligible}=require('./sumd.cjs');
const args=inputs(),result=run(args);
const {ctx:{frame},fit,queue,archived,monitor}=args;
const pair=day=>result.pairs.find(r=>r.day===day);
const positive=pair('2026-11-09'),negative=pair('2026-11-10');
test('原登记、21 根数值与可用性分开，未认证元数据和仅 20 根前缀拒绝',()=>{
  assert.equal(result.definition.id,'qlib_sumd20');
  assert.equal(result.definition.minBars,21);
  assert.equal(result.fit.training,259);
  assert.ok(result.fit.last<result.fit.firstOutOfSample);
  const examples=result.pairs.flatMap(p=>p.examples);
  assert.equal(examples.length,14);
  for(const {input} of examples){
    assert.equal(input.insufficientPrefix,'INSUFFICIENT_REAL_BAR_PREFIX');
    assert.ok(input.unverifiedFixtureOnly && Number.isFinite(input.value));
    assert.equal(input.sessions,21);
    assert.deepEqual(input.rawConsumer,{status:'unavailable',reasons:['SOURCE_METADATA_REQUIRED'],canTrade:false});
  }
});
test('共同 24 股同批候选与未入选，去因子后 12 日名单有差异',()=>{
  assert.equal(result.disclosedDays,109);
  assert.equal(result.pairs.length,20);
  assert.equal(result.changedMembership,12);
  assert.ok(result.pairs.every(p=>p.cohort.verified && p.signalCount===24 && p.shadow.action===false));
  assert.deepEqual(positive.added,['600000']);
  assert.deepEqual(positive.removed,['600006']);
  assert.deepEqual(negative.added,['601318','002594']);
  assert.deepEqual(negative.removed,['600884','000002']);
});
test('先冻结再观察，目标日收盘的原价观察与后日开盘的模拟结算分开',()=>{
  const p=positive.examples[0],n=negative.examples[0];
  assert.equal(p.asOfSignal.signalId,'WB129-2026-11-09-600000');
  for(const x of [p,n]){
    assert.equal(x.asOfSignal.status,'pending');
    assert.equal(x.asOfSignal.priceReturnPct,null);
    assert.equal(x.asOfTarget.status,'observed');
    assert.equal(x.asOfTarget.signalId,x.asOfSignal.signalId);
  }
  assert.equal(p.asOfTarget.targetDate,'2026-11-10');
  assert.equal(positive.exit,'2026-11-11');
  assert.ok(p.asOfTarget.priceReturnPct>0 && n.asOfTarget.priceReturnPct<0);
  assert.deepEqual(positive.paperFull.netCents,{1:120824,2:58049,4:-67504});
  assert.equal(positive.paperWithout.netCents[1],-95479);
  assert.equal(negative.paperFull.netCents[1],-459867);
  assert.equal(negative.paperWithout.netCents[1],-90580);
});
test('冻结正文被改、过早查询、分数与后效错日及名单变造均拒绝',()=>{
  const i=frame.dates.indexOf(positive.day),entry=structuredClone(queue.cohorts.get(i));
  entry.cohort.signals[0].baselineClose++;
  assert.throws(()=>observe(frame,entry,i,i+1));
  assert.throws(()=>observe(frame,queue.cohorts.get(i),i,i-1));
  const r=structuredClone(archived.find(x=>x.day===positive.day));
  const s=monitor.sensitivity.byDay.find(x=>x.signal===positive.day);
  assert.throws(()=>reconcile(frame,fit,queue,r,{...s,day:r.day}),assert.AssertionError);
  assert.throws(()=>reconcile(frame,fit,queue,r,{...s,shadow:s.baseline}),assert.AssertionError);
  r.arms.full=r.arms.qlib_sumd20;
  assert.throws(()=>reconcile(frame,fit,queue,r,s),assert.AssertionError);
});
test('剔除含权益断点、不可成交及未成熟记录，不用零回报代替未知',()=>{
  for(const day of ['2026-07-20','2026-12-01','2026-12-25']) assert.equal(eligible(archived.find(x=>x.day===day)),false);
  assert.equal(result.exclusions.priorAction.featureWarning,true);
  assert.equal(result.exclusions.execution.full,'below-lot');
  assert.equal(result.exclusions.execution.without,'below-lot');
  const valid=archived.find(x=>x.day===positive.day);
  assert.ok(eligible(valid));
  assert.equal(eligible({...valid,featureWarning:true}),false);
  const bad=structuredClone(valid);
  bad.results.qlib_sumd20.action=true;
  assert.equal(eligible(bad),false);
});
test('净化和增益分开，保留无可估验证日及净差跨零',()=>{
  assert.equal(result.purification.suppressed,false);
  assert.equal(result.purification.residualSummary.candidateFactor,result.definition.id);
  assert.equal(result.purification.residualSummary.trainDays,259);
  assert.equal(result.purification.residualSummary.evaluatedDays,108);
  assert.equal(result.assessment.validation.featureAndPathScreen.n,0);
  const {n,ci95}=result.assessment.holdout.featureAndPathScreen.disjoint;
  assert.equal(n,6);
  assert.ok(ci95[0]<0 && ci95[1]>0);
  assert.equal(result.assessment.verdict,'unknown');
});
test('影子监测不等于持久试验，原自动提案拒绝未封存来源，保留审批未知',()=>{
  assert.deepEqual(result.shadow,{mature:108,comparable:25,warnings:0,daysPaused:0});
  const d=result.disposition;
  assert.equal(d.officialMember,false);
  assert.equal(d.learningLedgerHealthMember,false);
  assert.equal(d.archiveEvidence,'empty-input');
  assert.equal(d.trialArchives+d.registrations+d.promotionReviews,0);
  assert.match(d.monitorAsSealedSourceNegativeControl,/缺少有效的历史封存训练报告/);
  assert.equal(d.formalApproval,null);
  assert.equal(d.formalRejection,null);
  assert.equal(result.forwardDaysAdded,0);
  for(const k of ['independentBlindTest','autoPromotion','canTrain','canTrade','productionWeightsChanged'])assert.equal(result[k],false);
});
test('原指纹与现行指纹分别核对，错移训练日或替换任一指纹会失败',()=>{
  const altered=structuredClone(fit);
  altered.fitDays[result.definition.id].pop();
  assert.throws(()=>verifyFit(altered,monitor,result.archive),assert.AssertionError);
  assert.throws(()=>verifyFit(fit,{...monitor,fit:'0'.repeat(64)},result.archive),assert.AssertionError);
  assert.throws(()=>verifyFit({...fit,fingerprint:'0'.repeat(64)},monitor,result.archive),assert.AssertionError);
  assert.equal(result.fit.samePolicy,result.fit.archivedFingerprint===result.fit.currentFingerprint);
});
