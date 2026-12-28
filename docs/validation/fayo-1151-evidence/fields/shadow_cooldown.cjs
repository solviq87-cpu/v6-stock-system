'use strict';
// #168 STR13. Node 22 in V6_BO. Isolated unit-only native research episodes
// exercise alert, cooling, recovery, then later unseen holdouts. No formal run.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=path.resolve('tests/factor-shadow-evolution.test.js');
const req=require('node:module').createRequire(fixture),src=fs.readFileSync(fixture,'utf8');
const a=src.indexOf('\ntest('),b=src.indexOf('function resealCooldownTest('),c=src.indexOf('\ntest(',b);
assert.ok(a>0&&b>a&&c>b);
const {episode,evolveShadowFactors:evolve,dates,finalClock:now,resealCooldownTest:seal,latestCooldown,latestAccepted}=
 Function('require',src.slice(0,a)+src.slice(b,c)+
 '\nreturn {episode,evolveShadowFactors,dates,finalClock,resealCooldownTest,latestCooldown,latestAccepted}')(req);
const initial=Array.from({length:56},(_,i)=>episode(i)),previous=evolve(initial,{now});
const history=[...initial,...Array.from({length:5},(_,i)=>episode(56+i,{reverseReturns:true}))];
const alert=evolve(history,{now,previous});
const nine=[...history,...Array.from({length:9},(_,i)=>episode(61+i))];
const cooling=evolve(nine,{now,previous,previousCooldown:alert});
const ten=[...nine,episode(70)],recovered=evolve(ten,{now,previous,previousCooldown:cooling});
assert.deepEqual([previous,alert,cooling,recovered].map(x=>x.status),
 ['shadow-updated','paused-shadow-decay','paused-shadow-cooldown','shadow-recovered']);

const {runOnce:run}=req('../scripts/factor-shadow-worker');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fayo-str13-'));
let serial=0;
try{
 const refs=ten.map((e,i)=>{
  const featuresFile=path.join(root,'f'+i+'.json'),reportFile=path.join(root,'r'+i+'.json');
  fs.writeFileSync(featuresFile,JSON.stringify(e.features));
  fs.writeFileSync(reportFile,JSON.stringify(e.report));
  return {featuresFile,reportFile};
 });
 function archive(rows,records){
  const outputDir=path.join(root,'archive-'+(++serial));
  const manifestFile=path.join(root,'m'+serial+'.json');
  fs.mkdirSync(outputDir);
  fs.writeFileSync(manifestFile,JSON.stringify({schemaVersion:1,episodes:refs.slice(0,rows.length)}));
  for(const r of records)fs.writeFileSync(path.join(outputDir,'shadow-'+r.trainingEnd+'-'+r.fingerprint.slice(0,12)+'.json'),JSON.stringify(r));
  return {outputDir,manifestFile,now};
 }

 const groups=[
  [history,[previous],alert],
  [nine,[previous,alert],cooling],
  [ten,[previous,alert,cooling],recovered]
 ];
 const probes=[
  ['auto-promotion',r=>r.autoPromotion=true],
  ['production-strategy',r=>r.productionStrategyChanged=true],
  ['can-notify',r=>r.canNotify=true],
  ['verified-live',r=>r.verifiedLive=true],
  ['production-weights',r=>r.productionWeightsChanged=true],
  ['shadow-only',r=>r.shadowOnly=false],
  ['incorrect-decline',r=>r.shadowDecay.alert=!r.shadowDecay.alert],
  ['shadow-frequency',r=>r.shadowDecay.assessedDays++],
  ['shadow-ic',r=>r.shadowDecay.deltaIC+=.2],
  ['rollback',r=>r.rollbackReviewSuggested=!r.rollbackReviewSuggested],
  ['phase',r=>r.pausedForShadowDecay=!r.pausedForShadowDecay],
  ['observed-day',r=>r.factorPromotionReview.inputsObservedAt=now+1],
  ['approved',r=>r.factorPromotionReview.approvedUses=['formal']],
  ['wrong-parent',r=>r.trialAudit.previousAcceptedFingerprint='b'.repeat(64)],
  ['consumption',r=>r.globalTrialBudget.consumedThisRun=true],
  ['promotion',r=>r.factorPromotionReview.requiresOriginalHumanApproval=false],
  ['change',r=>r.shadowWeightsChanged=true],
  ['already-spent',r=>r.holdout.candidateEvaluated=true],
  ['change-weight',r=>r.shadowWeights.sector_heat+=.05],
  ['nested-upgrade',r=>r.factorPromotionReview.canTrade=true]
 ];
 const fields=[
  ['recovery-count',r=>r.cooldown.recovery.assessedDays=1],
  ['recovery-ready',r=>r.cooldown.recovery.recovered=!r.cooldown.recovery.recovered],
  ['recovery-rights',r=>r.cooldown.recovery.canTrade=true]
 ];
 const blocks=[
  ['second-block-delta',r=>r.cooldown.recovery.secondBlock.deltaIC=-1],
  ['first-block-status',r=>r.cooldown.recovery.firstBlock.passed=false],
  ['second-block-days',r=>r.cooldown.recovery.secondBlock.days=3],
  ['first-block-support',r=>r.cooldown.recovery.firstBlock.positiveDayPct=0]
 ];
 const core=[],worker=[],controls=[];
 let denials=0;
 for(const [rows,records,source] of groups){
  const basis=source.status;
  const conf=archive(rows,[...records,source]);
  assert.equal(run(conf).status,'skipped-identical-evidence');
  assert.equal(latestAccepted(conf.outputDir).fingerprint,previous.fingerprint);
  const read=evolve(rows,{now,previous,previousCooldown:source});
  assert.equal(read.fingerprint,source.fingerprint);assert.equal(read.autoPromotion,false);
  assert.deepEqual(read.shadowWeights,previous.shadowWeights);
  controls.push(basis);
  for(const [name,edit] of [...probes,...(source.cooldown.recovery?fields:[]),...(source===recovered?blocks:[])]){
   denials++;
   const payload=structuredClone(source);edit(payload);
   const altered=seal(payload,{});
   assert.notEqual(altered.fingerprint,source.fingerprint);
   const options=archive(rows,[...records,altered]),prefix=basis+':'+name;
   try{evolve(rows,{now,previous,previousCooldown:altered});core.push(prefix)}catch(e){
    if(!/衰减|档案|冷却|恢复|权限|研究模型|试验/.test(e.message))throw e;
   }
   try{const result=run(options);if(result.ok)worker.push(prefix)}catch(e){
    if(!/衰减|档案|冷却|恢复|权限|研究模型|试验/.test(e.message))throw e;
   }
  }
 }
 const legacy=structuredClone(alert);delete legacy.cooldown;
 const resumed=evolve([...history,episode(61)],{now,previous,previousCooldown:seal(legacy,{})});
 assert.equal(resumed.status,'paused-shadow-cooldown');
 assert.equal(resumed.cooldown.alertDay,alert.lastObservationDay);
 controls.push('previous-format-alert');
 console.log(JSON.stringify({controlled:true,formal:false,dispatch:false,controls,denials,
  coreMisses:core.length,workerMisses:worker.length,core,worker}));
 if(core.length||worker.length)process.exitCode=1;

}finally{fs.rmSync(root,{recursive:true,force:true})}
