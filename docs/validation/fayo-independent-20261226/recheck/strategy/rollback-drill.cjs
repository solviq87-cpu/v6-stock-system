'use strict';
// Isolated protocol controls only. Both original test generators are synthetic, never feed a live ledger.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {freezeCohort,evaluateForward}=req('./src/core/forward-signal-observer');
const {freezeFeatureEpisode,evolveShadowFactors}=req('./src/core/factor-shadow-evolution');
const {executeShadowRollback,readShadowRollbackReceipt}=req('./src/core/shadow-rollback-executor');
const {persistentRecords}=req('./src/core/wb129-learning-ledger.cjs');
const {fixture}=req('./tests/helpers/adaptive-fixture'),{createRegistry}=req('./src/core/learning-profile-registry');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),sha=p=>hash(fs.readFileSync(p)),read=p=>JSON.parse(fs.readFileSync(p));
const input='../docs/validation/fayo-wb122-real-market-input-20261225.json';
assert.equal(sha(input),read(path.join(__dirname,'plan.json')).wb122);
assert.equal(cp.spawnSync('flock',['--version']).status,0);
const files=['factor-shadow-evolution.js','shadow-rollback-executor.js','learning-profile-registry.js','wb129-learning-ledger.cjs'].map(x=>'src/core/'+x);
const checks=['tests/factor-shadow-evolution.test.js','tests/shadow-rollback-executor.test.js','tests/helpers/adaptive-fixture.js'];
const filesSha=Object.fromEntries([...files,...checks].map(x=>[x,sha(x)]));
const dates=read(input).tradeDates.slice(-96);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-sandbox-drill-'));
process.on('exit',()=>fs.rmSync(tmp,{recursive:true,force:true}));
// Reproduce the original synthetic protocols with their signal dates restricted to a genuine calendar.
const at=(d,clock='16:00:00')=>Date.parse(d+'T'+clock+'+08:00');
const factorIds=['sector_heat','leader_strength'];
const priceFeed={source:'imported',provider:'unverified-unit-only-eod',datasetId:'test-unadjusted',priceBasis:'unadjusted'};
const featureFeed={source:'imported',provider:'unverified-unit-only-factors',datasetId:'test-factors'};
const aScores=[10,25,40,55,70,85],jitter=[6,-4,3,-2,5,-1];
function episode(index,{reuseSymbols=false,reverseReturns=false,duplicateFactor=false}={}){
 const d=dates[index],future=dates.slice(index,index+6),signals=[],rows=[],stocks=[];
 for(let j=0;j<6;j++){
  const symbol=String(600000+(reuseSymbols?0:index%6*6)+j),id=d+'-'+symbol,score=aScores[j],
   reverse=100-score+jitter[j];
  signals.push({signalId:id,symbol,system:'manual',cohort:'research',
   provenance:'synthetic-protocol-test-not-market',signalDate:d,signalAt:at(d),
   baselineClose:10});
  rows.push({signalId:id,symbol,signalDate:d,values:{
   sector_heat:score,leader_strength:duplicateFactor?score:reverse
  },evidence:{
   sector_heat:{source:featureFeed.provider,observedAt:at(d)},
   leader_strength:{source:featureFeed.provider,observedAt:at(d)}
  }});
  const pct=(j-2.5)*(reverseReturns?-2:2);
  stocks.push({symbol,corporateActions:[],bars:[
   {date:d,close:10,volume:100,suspended:false},
   {date:future[5],close:10*(1+pct/100),volume:100,suspended:false}
  ]});
 }
 const cohort=freezeCohort({schemaVersion:1,feed:priceFeed,signals},
  {now:at(d,'16:01:00')});
 const features=freezeFeatureEpisode({cohort,feed:featureFeed,factorIds,rows},
  {now:at(d,'16:02:00')});
 const market={schemaVersion:1,feed:priceFeed,
  asOf:future[5],observedAt:at(future[5],'16:00:00'),
  calendar:future,stocks};
 const report=evaluateForward(cohort,market,{now:at(future[5],'16:01:00')});
 return {features,report,cohort,rows};
}
function data(n=150){const x=fixture(n);for(const s of x.stocks)s.bars.forEach((b,i)=>{const c=(s.symbol==='600000'?20:30)*1.01**i;Object.assign(b,{close:c,open:c*.9998,high:c*1.0005,low:c*.9995});});x.simulation={initialCash:100000,topN:2,holdDays:1,feeBps:8,slippageBps:10,sellTaxBps:5};return x;}
const events=Array.from({length:81},(_,i)=>episode(i,{reverseReturns:i>=56&&i<=60})),latest=n=>Math.max(...events.slice(0,n).map(e=>e.report.observedAt));
const atDate=t=>new Date(t+28800000).toISOString().slice(0,10);
const ev=(n,p,c,adjust={})=>evolveShadowFactors(events.slice(0,n),{now:latest(n),previous:p,previousCooldown:c,...adjust});
const prior=ev(56),alert=ev(61,prior),nine=ev(70,prior,alert),ten=ev(71,prior,nine),four=ev(75,prior,ten),five=ev(76,prior,four);
assert.deepEqual([prior.status,alert.status,nine.status,ten.status,four.status],['shadow-updated','paused-shadow-decay','paused-shadow-cooldown','shadow-recovered','paused-shadow-cooldown']);
assert.ok(['shadow-updated','shadow-retained'].includes(five.status));
assert.ok(alert.rollbackReviewSuggested&&nine.rollbackReviewSuggested&&!ten.rollbackReviewSuggested);
assert.equal(ten.fingerprint,ev(71,prior,ten).fingerprint);assert.equal(four.trialAudit.status,'not-evaluated');
assert.equal(five.trialAudit.firstHoldoutDay,dates[71]);assert.equal(five.trialAudit.holdoutDays,5);
assert.throws(()=>ev(61,prior,null,{now:latest(61)-1}));
const traces=[prior,alert,nine,ten,four,five].map((r,i)=>{
 const n=[56,61,70,71,75,76][i];assert.equal(r.lastObservationDay,dates[n-1]);assert.equal(atDate(latest(n)),dates[n+4]);
 assert.ok(!r.canTrade&&!r.productionWeightsChanged&&!r.productionStrategyChanged&&!r.autoPromotion&&!r.prospectiveCertified&&!r.verifiedLive);
 return {n,signal:r.lastObservationDay,latestInput:atDate(latest(n)),maximumObservedAt:latest(n),status:r.status,
  consumed:r.trialAudit.status,rollbackSuggested:r.rollbackReviewSuggested,recoveryDays:r.cooldown?.recovery?.assessedDays??null,
  postRecovery:r.postRecoveryHoldoutDays,gatePhase:r.cooldown?.phase??null,firstHoldout:r.trialAudit.firstHoldoutDay,holdoutDays:r.trialAudit.holdoutDays,fingerprint:r.fingerprint};
});
// The direct compatibility path above has no pre-registration. Verify a separate strict path.
const {preregisterCandidate}=req('./src/core/factor-candidate-prereg');
const propose=(n,at)=>preregisterCandidate({features:events.slice(0,n).map(x=>x.features),candidateWeights:prior.shadowWeights,
 acceptedWeights:prior.shadowWeights,registeredAt:at,parentAcceptedFingerprint:prior.fingerprint,packFingerprint:prior.packFingerprint});
const intended=events[75].features.capturedAt+60000,registration=propose(76,intended);
assert.ok(latest(71)<=intended&&events[76].features.capturedAt>intended);
const check=(n,p)=>ev(n,prior,ten,{requirePreRegistration:true,preRegistration:p});
const denied=fn=>{try{fn()}catch(e){return e.message}throw Error('strict pre-registration guard unexpectedly open')};
const guards={none:denied(()=>check(76,null)),prefixOmission:denied(()=>check(81,propose(71,intended))),
 fourNewSignals:denied(()=>check(80,registration)),clockLate:denied(()=>check(81,propose(76,events[76].features.capturedAt+1)))};
const strictReport=check(81,registration);
assert.equal(strictReport.preregistration.status,'candidate-committed-before-new-signal');
assert.equal(strictReport.trialAudit.firstHoldoutDay,dates[76]);assert.equal(strictReport.postRecoveryHoldoutDays,5);
assert.ok(!strictReport.canTrade&&!strictReport.productionWeightsChanged&&!strictReport.autoPromotion&&!strictReport.verifiedLive&&!strictReport.prospectiveCertified);
const strict={controls:guards,registeredAt:intended,latestFrozenSignal:dates[75],firstNewSignal:dates[76],holdoutFirst:strictReport.trialAudit.firstHoldoutDay,
 holdoutLast:strictReport.trialAudit.lastHoldoutDay,holdoutDays:strictReport.trialAudit.holdoutDays,latestInput:atDate(latest(81)),
 declaration:strictReport.preregistration.status,declaredClock:strictReport.preregistration.registrationClockEvidence,
 trial:strictReport.trialAudit.status,outcome:strictReport.status,formalChange:strictReport.productionWeightsChanged};
// Budget slots are charged by existing research signal dates. Review/rollback clocks never redate those signals.
const {assessGlobalTrialBudget}=req('./src/core/factor-global-trial-budget');
const bSeries=[prior,alert,nine,ten,strictReport],budgetCheck=[];
for(let j=0;j<bSeries.length;j++){
 const row=bSeries[j],ds=dates.slice(0,dates.indexOf(row.lastObservationDay)+1);
 const b=assessGlobalTrialBudget(bSeries.slice(0,j+1),ds,prior.packFingerprint);
 assert.equal(b.usedTrials,j===4?2:1);
 assert.equal(b.remainingTrials,6-b.usedTrials);assert.equal(b.windowTradingDays,90);
 assert.equal(b.asOfDay,row.lastObservationDay);assert.equal(b.archiveEvidence,'sealed-native-verified');
 budgetCheck.push({asOf:b.asOfDay,used:b.usedTrials,left:b.remainingTrials,window:b.windowTradingDays,archive:b.archiveEvidence});
}
const initial=path.join(tmp,'seed'),reg=createRegistry(initial),sample=data(),t=sample.stocks[0].bars.map(b=>b.date);
assert.equal(sample.source,'simulated');
const setup={schemaVersion:1,version:'protocol-v1',trainEnd:t[79],validationEnd:t[114],holdoutEnd:t.at(-1),
 gates:{minClosedTrades:3,maxDrawdownPct:10,minReturnPct:0,minExcessReturnPct:0,costStressBps:10},
 candidates:[{id:'prior4',parameters:{learningConfig:{minimumSamples:20,priorStrength:4}}}]};
reg.freeze(sample,setup);reg.evaluate(1);reg.testHoldout(2);reg.promote(3);
assert.equal(reg.status().revision,4);assert.equal(reg.status().active,'prior4');
const stamp=latest(61),signal=at(alert.lastObservationDay),good=stamp+60000;
const guard=(id,clock,override={},mutate=x=>x)=>{
 const root=path.join(tmp,id),registryRoot=path.join(root,'registry'),receiptRoot=path.join(root,'docs','validation');
 fs.mkdirSync(receiptRoot,{recursive:true});fs.cpSync(initial,registryRoot,{recursive:true});
 fs.writeFileSync(path.join(receiptRoot,'shadow-evolution.json'),JSON.stringify(alert));
 const opt={environment:'shadow',registryRoot,receiptRoot,expectedRevision:4,clock:()=>clock,
  review:mutate(structuredClone(alert.factorPromotionReview)),rollbackReviewSuggested:alert.rollbackReviewSuggested,...override};
 let err=null,receipt=null;
 try{receipt=executeShadowRollback(opt)}catch(e){err=e.message}
 const status=createRegistry(registryRoot).status(),ok=!!receipt;
 assert.equal(status.active,ok?'baseline':'prior4');assert.equal(status.revision,ok?5:4);
 const inspect=(day,packHash=alert.packFingerprint)=>{
  const q=persistentRecords({root,lastRealDay:day,packHash});
  return {visibleReviews:q.promotionReviews.length,linked:q.rollbackReceipts.length};
 };
 const row={id,clock,accepted:ok,err,active:status.active,revision:status.revision,asSignal:inspect(alert.lastObservationDay),asMaturity:inspect(dates[65]),after:inspect(dates[66]),foreign:inspect(dates[66],'0'.repeat(64))};
 if(ok){
  const files=fs.readdirSync(receiptRoot).filter(x=>x.startsWith('shadow-rollback-'));assert.equal(files.length,1);
  const file=path.join(receiptRoot,files[0]);assert.deepEqual(readShadowRollbackReceipt(file),receipt);
  assert.ok(!receipt.productionWeightsChanged&&!receipt.canTrade&&!receipt.canNotify&&receipt.archivesRemoved===false);
  assert.ok(receipt.requiresOriginalHumanApproval&&receipt.approvedUses.length===0);
  assert.throws(()=>executeShadowRollback({...opt,expectedRevision:5}));
  row.receipt=receipt.fingerprint;
  if(id==='correct'){
   assert.ok(createRegistry(registryRoot).verify({replay:true}).verified);
   const original=fs.readFileSync(file);fs.writeFileSync(file,JSON.stringify({...receipt,canNotify:true}));
   assert.throws(()=>readShadowRollbackReceipt(file));assert.equal(inspect(dates[66]).linked,0);
   fs.writeFileSync(file,original);assert.equal(inspect(dates[66]).linked,1);
   row.coldReplay=true;row.corruptionRejected=true;
  }
 }
 return row;
};
const run=[
 guard('correct',good),guard('at-maturity',stamp),guard('same-signal',signal),guard('before-final-price',stamp-1),
 guard('stale-revision',good,{expectedRevision:3}),guard('no-decay',good,{rollbackReviewSuggested:false}),
 guard('wrong-scope',good,{environment:'invalid'}),guard('canTrade',good,{},x=>({...x,canTrade:true})),
 guard('already-approved',good,{},x=>({...x,approvedUses:['sandbox']})),guard('canNotify',good,{},x=>({...x,canNotify:true})),
 guard('contradictory-research-use',good,{},x=>({...x,shadowResearchUse:'approved-for-production'})),
 guard('no-native-suggestion',good,{},()=>structuredClone(prior.factorPromotionReview)),
 guard('missing-clock',good,{},x=>{delete x.inputsObservedAt;delete x.reviewedAt;return x}),
 guard('review-before-input',good,{},x=>({...x,inputsObservedAt:stamp,reviewedAt:stamp-1})),
 guard('later-review',good,{},()=>structuredClone(ev(61,prior,null,{now:good+1}).factorPromotionReview))
];
assert.ok(run[0].accepted&&run[1].accepted&&run.slice(4,10).every(x=>!x.accepted));
if(process.argv[3]==='corrected'){
 assert.ok(run.slice(2).every(x=>!x.accepted&&x.active==='prior4'&&x.revision===4));
 assert.ok(run.every(x=>!x.asSignal.visibleReviews&&!x.asSignal.linked&&!x.foreign.linked));
 assert.ok(!run[0].asMaturity.linked&&run[0].after.linked===1&&run[1].asMaturity.linked===1);
}
const result={candidate:'3e29ad446a3b3f053d8090ed46a85015617723fe',filesSha,calendar:sha(input),traces,strict,budgetCheck,budgetModule:sha('src/core/factor-global-trial-budget.js'),run,
 declaration:'Synthetic, ephemeral registry only, with real util-linux flock. No market inference or user review. The historical calendar is the only WB122 input. Nominal research-profile activation and rollback remain inside isolated test fixtures and do not register any real trial, strategy, prospective day, approval, order or communication.'};
fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');console.log(traces.map(x=>[x.status,x.signal,x.latestInput]),run.map(x=>[x.id,x.accepted,x.asSignal,x.foreign]));
