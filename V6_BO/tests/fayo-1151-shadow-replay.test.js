'use strict';
// #168 STR13. Use the existing immutable research episode fixture as a
// producer. Each case writes its own private archive, never the source.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'factor-shadow-evolution.test.js'),'utf8');
const begin=source.indexOf('\ntest('),helper=source.indexOf('function resealCooldownTest('),end=source.indexOf('\ntest(',helper);
assert.ok(begin>0&&helper>begin&&end>helper);
const {episode,evolveShadowFactors:evolve,finalClock:now,resealCooldownTest:seal,latestAccepted,latestCooldown,runShadowWorker:run}=
 Function('require',source.slice(0,begin)+source.slice(helper,end)+
 '\nreturn {episode,evolveShadowFactors,finalClock,resealCooldownTest,latestAccepted,latestCooldown,runShadowWorker}')(require);
const input=Array.from({length:71},(_,i)=>episode(i,{reverseReturns:i>=56&&i<61}));
const initial=input.slice(0,56),history=input.slice(0,61),nine=input.slice(0,70);
const previous=evolve(initial,{now}),alert=evolve(history,{now,previous});
const cooling=evolve(nine,{now,previous,previousCooldown:alert});
const recovered=evolve(input,{now,previous,previousCooldown:cooling});
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-shadow-restart-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const manifestFile=path.join(dir,'manifest.json');
 // A strict restart must reject conflicts before asking for a candidate
 // or opening any holdout. Deliberately omit any forward report paths.
 fs.writeFileSync(manifestFile,JSON.stringify({schemaVersion:1,episodes:input.map((e,i)=>{
  const featuresFile=path.join(dir,'feature-'+i+'.json');
  fs.writeFileSync(featuresFile,JSON.stringify(e.features));
  return {featuresFile,reportFile:path.join(dir,'never-open-'+i+'.json')};
 })}));
 let n=0;
 return (...records)=>{
  const outputDir=path.join(dir,'models-'+n++);
  fs.mkdirSync(outputDir);
  for(const r of records)fs.writeFileSync(path.join(outputDir,'shadow-'+r.trainingEnd+'-'+r.fingerprint.slice(0,12)+'.json'),JSON.stringify(r));
  return {manifestFile,outputDir,now,requirePreRegistration:true};
 };
}
const edit=(record,change)=>{const copy=structuredClone(record);change(copy);return seal(copy,{})};

test('STR13 strict restart checks the sealed recovery before an early skip, even with no holdout files',t=>{
 const archive=fixture(t),prior=[previous,alert,cooling];
 const normal=archive(...prior,recovered);
 assert.equal(latestCooldown(normal.outputDir,previous,now).status,'shadow-recovered');
 assert.throws(()=>run(normal),/候选预注册缺失/);
 const edits=[
  r=>r.cooldown.recovery.assessedDays=1,r=>r.cooldown.recovery.missingDays=1,
  r=>r.cooldown.recovery.windowDays=9,r=>r.cooldown.recovery.firstBlock.passed=false,
  r=>r.cooldown.recovery.secondBlock.revoked=true,r=>r.cooldown.recovery.canTrade=true,
  r=>r.cooldown.recovery.firstBlock.quality={firstKnownAt:now+1},
  r=>r.factorPromotionReview.approvedUses=['formal'],r=>r.factorPromotionReview.reviewedAt=now+1,
  r=>r.shadowWeights.sector_heat++,r=>r.shadowWeightsChanged=true,
  r=>r.globalTrialBudget.consumedThisRun=true,r=>r.trialAudit.previousAcceptedFingerprint='f'.repeat(64),
  r=>r.productionStrategyChanged=true,r=>r.autoPromotion=true,r=>r.shadowOnly=false
 ];
 for(const change of edits){
  const conf=archive(...prior,edit(recovered,change));
  const list=fs.readdirSync(conf.outputDir);
  assert.throws(()=>latestCooldown(conf.outputDir,previous,now),/研究冷却/,String(change));
  assert.throws(()=>run(conf),/研究冷却/,String(change));
  assert.deepEqual(fs.readdirSync(conf.outputDir),list);
 }
});
test('STR13 the original observation day controls decay and both recovery blocks across later windows',()=>{
 for(const [report,edits] of [[alert,[
  r=>r.shadowDecay.alert=false,r=>r.shadowDecay.baselineMeanIC+=.1,r=>r.shadowDecay.windowDays=4,
  r=>r.rollbackReviewSuggested=false,r=>r.shadowDecay.negativeDeltaPct=50
 ]],[cooling,[
  r=>r.cooldown.recovery.assessedDays=8,r=>r.cooldown.recovery.recovered=true
 ]],[recovered,[
  r=>r.cooldown.recovery.firstBlock.shadowMeanIC-=.1,r=>r.cooldown.recovery.secondBlock.deltaIC+=.1,
  r=>r.cooldown.recovery.secondBlock.positiveDayPct=80,r=>r.factorPromotionReview.inputsObservedAt--
 ]]]){
  for(const change of edits){
   const modified=edit(report,change);
   assert.throws(()=>evolve([...input,episode(71)],{now,previous,previousCooldown:modified}),/历史衰减冷却证据/,String(change));
  }
 }
 const state=evolve([...input,episode(71)],{now,previous,previousCooldown:recovered});
 assert.equal(state.status,'paused-shadow-cooldown');
 assert.equal(state.postRecoveryHoldoutDays,1);
 assert.equal(state.globalTrialBudget.consumedThisRun,false);
 assert.deepEqual(state.shadowWeights,previous.shadowWeights);
});
test('STR13 old alert without review clocks, cooldown or new coverage fields still restricts learning',()=>{
 const old=edit(alert,r=>{
  delete r.cooldown;
  delete r.shadowDecay.coverageComplete;
  delete r.shadowDecay.missingDays;
  delete r.factorPromotionReview.reviewedAt;
  delete r.factorPromotionReview.inputsObservedAt;
  delete r.factorPromotionReview.rollbackReviewSuggested;
 });
 const before=JSON.stringify(old);
 const state=evolve(nine,{now,previous,previousCooldown:old});
 assert.equal(state.status,'paused-shadow-cooldown');
 assert.equal(state.cooldown.recovery.assessedDays,9);
 assert.equal(state.productionWeightsChanged,false);
 assert.equal(JSON.stringify(old),before);
});
test('STR13 rejected source or conflicting rights cannot come back as an accepted parent',t=>{
 const archive=fixture(t);
 for(const change of [r=>r.productionStrategyChanged=true,r=>r.autoPromotion=true,
  r=>r.factorPromotionReview.inputsObservedAt=now+1,r=>r.factorPromotionReview.feed={withdrawn:true}]){
  const bad=edit(previous,change),conf=archive(bad);
  assert.throws(()=>latestAccepted(conf.outputDir,now),/研究模型/);
  assert.throws(()=>evolve(history,{now,previous:bad}),/上一个沙盒模型/);
 }
});


test('STR13 a second deterioration after recovery starts a new pause on the original signal day',t=>{
 const archive=fixture(t);
 const next=[...input,...Array.from({length:10},(_,i)=>episode(71+i,{reverseReturns:true}))];
 const paused=evolve(next,{now,previous,previousCooldown:recovered});
 assert.equal(paused.status,'paused-shadow-cooldown');
 assert.equal(paused.shadowDecay.alert,true);
 assert.equal(paused.cooldown.alertDay,paused.lastObservationDay);
 assert.equal(paused.cooldown.recovery,null);
 assert.equal(paused.globalTrialBudget.consumedThisRun,false);
 assert.deepEqual(paused.shadowWeights,previous.shadowWeights);
 const conf=archive(previous,alert,cooling,recovered,paused);
 assert.equal(latestCooldown(conf.outputDir,previous,now).fingerprint,paused.fingerprint);
 assert.equal(evolve(next,{now,previous,previousCooldown:paused}).fingerprint,paused.fingerprint);
 const resumed=evolve([...next,episode(81)],{now,previous,previousCooldown:paused});
 assert.equal(resumed.cooldown.alertDay,paused.lastObservationDay);
 assert.equal(resumed.cooldown.recovery.assessedDays,1);
 assert.equal(resumed.rollbackReviewSuggested,true);
 assert.equal(resumed.canTrade,false);
});
