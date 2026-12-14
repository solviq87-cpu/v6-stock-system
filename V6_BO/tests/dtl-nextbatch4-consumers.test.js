'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyReviewCases,projectFourTypeHypothesisFormation}=require('../src/core/review-case-contract');
const {projectRecentStrategyCaseEvidence,projectFourTypeSampleStudy}=require('../src/core/evolution-research-statistics');
const {projectReboundDeclineClassification,projectCapitalRecoveryOrder,projectRecoveryResearchCandidate}=require('../src/core/observed-market-regime');
const {projectEnvironmentStrategyMatrix,projectAllStrategyEvaluation,declaredLeaves}=require('../src/core/strategy-registry-coverage');
const {projectDataFactorIncrementalStudy}=require('../src/core/factor-shadow-evolution');
const {projectRunEvidenceTraceability}=require('../src/core/acceptance-ledger-validator');
const fp='a'.repeat(64),fp2='b'.repeat(64);
const row=(code,role,changePct,p={})=>({code,role,freezeHash:fp,score:80,sector:'bank',
 windows:[{status:'observed',horizonDays:5,changePct,benchmarkPct:2,target:'2026-12-10'}],...p});
const rows=[row('600001','selected',10),row('600002','selected',-5),
 row('600003','near',12,{scanStatus:'finished'}),
 row('600004','blocked',-3,{excludedBy:'risk-gate'}),
 row('600005','blocked',15,{excludedBy:'risk-gate',missingData:true}),
 row('600006','near',1,{scanStatus:'finished'})];
const cls=classifyReviewCases(rows,{successPct:5,missedPct:8,horizonDays:5});

test('09.j/l/m/n/o/r recent case evidence: denominator gate, anomaly candidate only',()=>{
 const r=projectRecentStrategyCaseEvidence({classification:cls,
  period:{from:'2026-12-01',to:'2026-12-31'}});
 assert.equal(r.denominator.verifiedInPeriod,6);
 assert.equal(r.denominator.completeness,'unknown'); // no declared frozen denominator
 assert.equal(r.strategyPerformance.samples,2);
 assert.equal(r.strategyPerformance.success,1);assert.equal(r.strategyPerformance.failure,1);
 assert.equal(r.identifiedOpportunities.samples,1);
 assert.equal(r.missedOpportunities.samples,2);
 assert.equal(r.failureSignals.samples,1);
 assert.equal(r.correctRejections.samples,1);
 assert.equal(r.anomalyMissedCandidates.samples,1); // missing-data subset
 assert.equal(r.anomalyMissedCandidates.verdict,'unknown');
 assert.equal(r.identifiedOpportunities.verdict,'unknown'); // QS/completeness gate
 const ready=projectRecentStrategyCaseEvidence({classification:cls,
  period:{from:'2026-12-01',to:'2026-12-31'},
  declaredDenominator:{frozenSignals:6},qs:{minSamples:1}});
 assert.equal(ready.denominator.completeness,'declared-denominator-reconciled');
 assert.equal(ready.identifiedOpportunities.verdict,'descriptive-only');
 assert.equal(ready.anomalyMissedCandidates.verdict,'unknown'); // never causal
 const conflict=projectRecentStrategyCaseEvidence({classification:cls,
  period:{from:'2026-12-01',to:'2026-12-31'},declaredDenominator:{frozenSignals:3}});
 assert.equal(conflict.denominator.completeness,'denominator-conflict');
 const out=projectRecentStrategyCaseEvidence({classification:cls,
  period:{from:'2026-11-01',to:'2026-11-30'}});
 assert.equal(out.denominator.outOfPeriod,6);assert.equal(out.status,'unknown');
 const tampered={cases:[{...cls.cases[0],type:'failure'},cls.cases[1],cls.cases[1]]};
 const t=projectRecentStrategyCaseEvidence({classification:tampered,
  period:{from:'2026-12-01',to:'2026-12-31'}});
 assert.equal(t.denominator.verifiedInPeriod,0);assert.equal(t.denominator.reconciled,true);
});

test('54.a four-type hypothesis formation: per-type, no invented text',()=>{
 const decl=code=>({code,freezeHash:fp,hypothesis:'h-'+code,target:'t',refutation:'r',budget:{maxTrials:5}});
 const r=projectFourTypeHypothesisFormation({classification:cls,
  declarations:[decl('600001'),decl('600002'),decl('600003'),decl('600004')]});
 assert.equal(r.formationComplete,true);
 assert.equal(r.status,'formed-pending-owner-ruling');
 for(const t of ['success','failure','missed','correct-rejection'])
  assert.equal(r.types[t].draftsFormed,1,t);
 assert.equal(r.acceptanceRegistered,false);assert.equal(r.autoPromotion,false);
 const partial=projectFourTypeHypothesisFormation({classification:cls,declarations:[decl('600001')]});
 assert.equal(partial.formationComplete,false);
 assert.deepEqual(partial.unformedTypes,['failure','missed','correct-rejection']);
 const none=projectFourTypeHypothesisFormation({classification:{cases:[]},declarations:[]});
 assert.equal(none.missingTypes.length,4);assert.equal(none.drafts.length,0);
 // ordinary-non-hit can never form a draft
 const ord=projectFourTypeHypothesisFormation({classification:cls,declarations:[decl('600006')]});
 assert.equal(ord.drafts.length,0);assert.equal(ord.rejected.length,1);
});

test('22.b rebound/decline: QS definition gate, measurements only without it',()=>{
 const sess=(d,pct,amount,adv=3000,dec=1500)=>({tradeDate:d,indexChangePct:pct,amount,advancers:adv,decliners:dec});
 const weak=[sess('2026-12-01',-4,2e12),sess('2026-12-02',-2,2e12),sess('2026-12-03',1,8e11,2000,2500)];
 const noQs=projectReboundDeclineClassification({sessions:weak});
 assert.equal(noQs.classification,'unknown');
 assert.equal(noQs.reason,'qs-falsifiable-definition-not-declared');
 assert.ok(noQs.reboundFromTroughPct>0);assert.ok(noQs.volumeRatio<1);
 const qs={weakReboundMaxPct:3,trendRepairMinPct:5,trueReversalMinPct:10,
  shrinkVolumeRatioMax:0.7,expandVolumeRatioMin:1.5,riskReleaseDeclinePct:-5,
  confirmationSessions:3,breadthConfirmRatioMin:0.6};
 assert.equal(projectReboundDeclineClassification({sessions:weak,qs}).classification,'weak-rebound');
 const reversal=[sess('2026-12-01',-6,2e12),sess('2026-12-02',4,2.5e12),
  sess('2026-12-03',4,2.5e12),sess('2026-12-04',4,2.5e12)];
 assert.equal(projectReboundDeclineClassification({sessions:reversal,qs}).classification,'true-reversal');
 const crash=[sess('2026-12-01',1,1e12),sess('2026-12-02',-7,3e12,500,4500)];
 assert.equal(projectReboundDeclineClassification({sessions:crash,qs}).classification,'risk-release');
 const dup=projectReboundDeclineClassification({sessions:[...weak,weak[0]],qs});
 assert.deepEqual(dup.duplicateDays,['2026-12-01']);
 assert.equal(projectReboundDeclineClassification({sessions:[sess('2026-02-30',1,1)]}).status,'unknown');
 assert.equal(projectReboundDeclineClassification({sessions:[sess('2026-13-01',1,1),sess('2026-12-02',1,1)]}).invalidRows,1); // no RangeError
 assert.equal(projectCapitalRecoveryOrder({tradeDates:['2026-13-01'],troughDate:'2026-13-01',capital:{scope:'s',rows:[]}}).status,'invalid');
});

test('30.c capital recovery: explicit net flow only, missing day unknown',()=>{
 const cal=['2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
 const capital={scope:'all-a-share',rows:[
  {tradeDate:'2026-12-02',netFlow:-5e9},{tradeDate:'2026-12-03',netFlow:8e9},
  {tradeDate:'2026-12-04',netFlow:4e9}]};
 const r=projectCapitalRecoveryOrder({tradeDates:cal,troughDate:'2026-12-01',
  capital,qs:{cumulativeRecoveryThreshold:5e9}});
 assert.equal(r.recoveryDate,'2026-12-04');assert.equal(r.sessionsToRecover,3);
 assert.equal(r.capitalInferredFromPrice,false);
 const noQs=projectCapitalRecoveryOrder({tradeDates:cal,troughDate:'2026-12-01',capital});
 assert.equal(noQs.recoveryVerdict,'unknown');assert.equal(noQs.recoveryDate,null);
 const missing=projectCapitalRecoveryOrder({tradeDates:cal,troughDate:'2026-12-01',
  capital:{scope:'all-a-share',rows:capital.rows.slice(0,2)},
  qs:{cumulativeRecoveryThreshold:1}});
 assert.deepEqual(missing.missingDays,['2026-12-04']);
 assert.equal(missing.recoveryDate,null);assert.equal(missing.recoveryVerdict,'unknown');
 const scopeMix=projectCapitalRecoveryOrder({tradeDates:cal,troughDate:'2026-12-01',
  capital:{scope:'all-a-share',rows:[{tradeDate:'2026-12-02',netFlow:9e9,scope:'northbound'}]},
  qs:{cumulativeRecoveryThreshold:1}});
 assert.equal(scopeMix.invalidRows,1);assert.equal(scopeMix.recoveryDate,null);
 assert.equal(projectCapitalRecoveryOrder({tradeDates:cal,troughDate:'2026-12-01',
  capital:{rows:capital.rows}}).status,'unknown'); // scope required
});

test('30.h recovery candidate: never fabricated without declaration',()=>{
 const cal=['2026-12-01','2026-12-02'];
 const recovery=projectCapitalRecoveryOrder({tradeDates:cal,troughDate:'2026-12-01',
  capital:{scope:'all-a-share',rows:[{tradeDate:'2026-12-02',netFlow:6e9}]},
  qs:{cumulativeRecoveryThreshold:5e9}});
 const none=projectRecoveryResearchCandidate({recovery});
 assert.equal(none.candidate,null);assert.equal(none.status,'no-declaration');
 const r=projectRecoveryResearchCandidate({recovery,declaration:{
  hypothesis:'资金累计转正后广度修复',target:'5日内广度比>0.6',refutation:'广度比未达标',
  budget:{maxTrials:5}}});
 assert.equal(r.status,'pending-qs-ruling');assert.equal(r.candidate.validated,false);
 assert.ok(/^[a-f0-9]{64}$/.test(r.evidenceFingerprint));
 const over=projectRecoveryResearchCandidate({recovery,declaration:{
  hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:999}}});
 assert.equal(over.status,'rejected');
});

test('80.d environment-strategy matrix: unknown cells retained',()=>{
 const leaves=declaredLeaves();
 const r=projectEnvironmentStrategyMatrix({environments:['up','down'],cells:[
  {declaredKey:leaves[0].declaredKey,environment:'up',evidenceHash:fp,scope:'hist',samples:10,meanNetReturnPct:1.5},
  {declaredKey:'bogus',environment:'up',evidenceHash:fp,scope:'hist'},
  {declaredKey:leaves[1].declaredKey,environment:'up',evidenceHash:'nope',scope:'hist'}]});
 assert.equal(r.formed,true);assert.equal(r.suppliedCells,1);
 assert.equal(r.unknownCells,r.totalCells-1);
 assert.equal(r.unregisteredCells,1);assert.equal(r.invalidCells,1);
 assert.equal(r.allStrategiesEvaluated,false);assert.equal(r.contentMature,false);
 assert.equal(r.matrix[0].cells.down.status,'unknown-not-supplied');
 assert.equal(projectEnvironmentStrategyMatrix({}).status,'unknown');
});

test('80.e all-strategy evaluation: pending/unknown listed, not all verified',()=>{
 const leaves=declaredLeaves();
 const wired=leaves.find(l=>l.supportStatus==='wired');
 const r=projectAllStrategyEvaluation({evaluations:[
  {declaredKey:wired.declaredKey,status:'evaluated',evidenceHash:fp,scope:'hist',samples:20},
  {declaredKey:'bogus',status:'evaluated',evidenceHash:fp,scope:'hist'}]});
 assert.equal(r.evaluated,1);assert.equal(r.unregisteredEvaluations,1);
 assert.ok(r.pendingOwnerRuling>0);assert.ok(r.unknownNotSupplied>0);
 assert.equal(r.allStrategiesIndependentlyVerified,false);
 assert.equal(r.declaredLeaves,leaves.length);
});

test('80.i four-type sample study assembly',()=>{
 const r=projectFourTypeSampleStudy({classification:cls});
 assert.equal(r.formed,true);assert.equal(r.realSamplesEstablished,false);
 assert.equal(r.types.success.samples,1);assert.equal(r.types.missed.samples,2);
 assert.deepEqual(r.missingTypes,[]);
 assert.ok(/^[a-f0-9]{64}$/.test(r.studyFingerprint));
 const empty=projectFourTypeSampleStudy({classification:{cases:[]}});
 assert.equal(empty.missingTypes.length,4);assert.equal(empty.status,'unknown');
});

test('80.j data/factor incremental study assembly',()=>{
 const pair=(i,withValuePct,withoutValuePct)=>({pairId:'p'+i,
  symbol:String(600000+i),signalDate:'2026-12-01',targetDate:'2026-12-08',
  outcomeKnownAt:Date.parse('2026-12-08T16:00:00+08:00'),receiptHash:fp,
  withValuePct,withoutValuePct});
 const arms=[{dataKind:'market-quote',scope:'with-vs-without-data-kind',
  cohortFingerprint:fp,windowFingerprint:fp2,costFingerprint:fp,horizonDays:5,
  source:'archive',pairs:[pair(1,3,2),pair(2,4,2),pair(3,0,1)]}];
 const r=projectDataFactorIncrementalStudy({arms,qs:{minPairs:2},
  asOf:Date.parse('2026-12-09T00:00:00+08:00')});
 assert.equal(r.formed,true);assert.equal(r.independentContributionVerified,false);
 assert.deepEqual(r.missingKinds,['technical-pattern']);
 assert.equal(r.kinds[0].pairedSamples,3);
 assert.equal(projectDataFactorIncrementalStudy({}).status,'unknown');
});

test('80.p run-evidence traceability: report-only never traceable',()=>{
 const ev=(id,p={})=>({conditionId:id,runId:'run-1',evidenceHash:fp,scope:'hist',
  entryPoint:'runDailyCycle',...p});
 const r=projectRunEvidenceTraceability({declaredConditionIds:['09.j','22.b','30.c'],
  evidence:[ev('09.j'),ev('22.b',{reportOnly:true}),ev('99.x')]});
 assert.equal(r.traceable,1);assert.equal(r.completeness,'incomplete');
 assert.deepEqual(r.undeclaredEvidence,['99.x']);
 assert.equal(r.rows[1].status,'not-traceable');
 assert.equal(r.rows[2].status,'unknown-not-supplied');
 assert.equal(r.acceptanceRegistered,false);
 const noDenom=projectRunEvidenceTraceability({evidence:[ev('09.j')]});
 assert.equal(noDenom.completeness,'unknown-denominator-not-declared');
 assert.equal(noDenom.denominator,null);
 const dup=projectRunEvidenceTraceability({declaredConditionIds:['09.j'],
  evidence:[ev('09.j'),ev('09.j')]});
 assert.equal(dup.rows[0].status,'unknown-duplicate-evidence');assert.equal(dup.traceable,0);
});
