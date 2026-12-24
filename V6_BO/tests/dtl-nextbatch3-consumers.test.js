'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectRecentMarketCoverage}=require('../src/core/factor-daily-research-cycle');
const {projectCaseFeatureEvidence,projectStrategyDegradationEvidence,projectFourTypeSampleStudy,projectRecentStrategyCaseEvidence}=require('../src/core/evolution-research-statistics');
const {classifyReviewCases,buildHypothesisDraft,designDefectEvidenceDigest,projectFourTypeHypothesisFormation}=require('../src/core/review-case-contract');
const {projectEventOutcomeWindows}=require('../src/core/event-path-review');
const {projectDataKindContribution}=require('../src/core/factor-shadow-evolution');
const fp='a'.repeat(64),fp2='b'.repeat(64),fp3='c'.repeat(64);

test('09 recent coverage: receipt/close-scope gated, missing unknown, future excluded',()=>{
 const cal=['2026-12-01','2026-12-02','2026-12-03'];
 const snap=(d,p={})=>({tradeDate:d,source:'authorized',licenseScope:'research',snapshotScope:'close',
  receiptHash:fp,universeBasis:'all-a-share-listed',indexId:'000985',
  knownAt:Date.parse(d+'T16:00:00+08:00'),recordedAt:Date.parse(d+'T16:05:00+08:00'),
  indexChangePct:1,advancers:3000,decliners:1500,flat:500,universeCount:5000,limitUp:80,limitDown:5,brokenLimit:20,
  turnoverAmount:1e12,turnoverScope:'all-a-share',turnoverUnit:'CNY',fundNetFlow:1e9,fundScope:'all-a-share',...p});
 const asOf=Date.parse('2026-12-04T00:00:00+08:00');
 const r=projectRecentMarketCoverage({calendar:cal,asOf,
  snapshots:[snap(cal[0]),snap(cal[1],{fundNetFlow:null,fundScope:null}),snap(cal[2],{advancers:9000})]});
 assert.equal(r.denominator,3);assert.equal(r.completeDays,1);
 assert.equal(r.days[1].fundNetFlow,null);assert.equal(r.dimensionCoverage.fundNetFlow.knownDays,1);
 assert.equal(r.days[2].status,'unknown');assert.equal(r.fundsInferredFromPrice,false);
 const dup=projectRecentMarketCoverage({calendar:cal,asOf,snapshots:[snap(cal[0]),snap(cal[0])]});
 assert.deepEqual(dup.duplicateDays,[cal[0]]);assert.equal(dup.days[0].status,'unknown');
 // intraday / no receipt / future calendar never observed
 assert.equal(projectRecentMarketCoverage({calendar:cal,asOf,snapshots:[snap(cal[0],{snapshotScope:'intraday'})]}).days[0].status,'unknown');
 assert.equal(projectRecentMarketCoverage({calendar:cal,asOf,snapshots:[snap(cal[0],{receiptHash:null})]}).days[0].status,'unknown');
 const fut=projectRecentMarketCoverage({calendar:[...cal,'2026-12-31'],asOf,snapshots:[snap(cal[0])]});
 assert.equal(fut.denominator,3);assert.deepEqual(fut.futureCalendarDays,['2026-12-31']);
 assert.equal(projectRecentMarketCoverage({calendar:['2026-02-30'],snapshots:[],asOf}).status,'invalid');
 assert.equal(projectRecentMarketCoverage({calendar:['2026-11-30'],snapshots:[],asOf}).status,'invalid');
});

test('41/42/44/45 case evidence: re-verified, denominator retained, design-defect unverified downgraded',()=>{
 const row=(code,role,changePct,p={})=>({code,role,freezeHash:fp,score:80,sector:'bank',
  windows:[{status:'observed',horizonDays:5,changePct,benchmarkPct:2,target:'2026-12-10'}],...p});
 const rows=[row('600001','selected',10),row('600002','selected',-5),
  row('600003','near',12,{scanStatus:'finished'}),row('600004','blocked',-3,{excludedBy:'risk-gate'}),
  row('600005','blocked',15,{excludedBy:'risk-gate',missingData:true}),
  row('600006','near',1,{scanStatus:'finished'}),
  row('600007','near',15,{scanStatus:'finished',designDefect:true,designDefectEvidence:'x'})];
 const cls=classifyReviewCases(rows,{successPct:5,missedPct:8,horizonDays:5});
 assert.equal(cls.cases[6].missedReason,'design-defect'); // method layer (44.g)
 const asOf=Date.parse('2026-12-12T00:00:00+08:00');
 const r=projectCaseFeatureEvidence({classification:cls,asOf});
 assert.equal(r.denominator,7);assert.equal(r.reconciled,true);
 assert.equal(r.classes.success.samples,1);assert.equal(r.classes.missed.samples,3);
 assert.equal(r.missedReasons['design-defect'].samples,0); // unverified never counted
 assert.equal(r.missedReasons.unknown.samples,1);
 assert.equal(r.unverifiedMissedReasonExcluded,1);
 assert.equal(r.benchmarkComparison.status,'unknown');
 assert.equal(r.statisticalAdvantageVerified,false);assert.equal(r.filterValueVerified,false);
 const ready=projectCaseFeatureEvidence({classification:cls,minSamples:1,asOf});
 assert.equal(ready.benchmarkComparison.status,'descriptive-only');
 // tampered type, tampered reason, duplicate identity (incl. horizon change) fail closed
 const tampered={cases:[{...cls.cases[0],type:'failure'},cls.cases[0],{...cls.cases[0],horizonDays:1}]};
 const t=projectCaseFeatureEvidence({classification:tampered,asOf});
 assert.equal(t.verifiedCases,0);assert.equal(t.reconciled,true);
 const reasonTamper={cases:[{...cls.cases[2],missedReason:'design-defect'}]};
 assert.equal(projectCaseFeatureEvidence({classification:reasonTamper,asOf})
  .missedReasons['design-defect'].samples,0);
 // draft admission rejects unverified design-defect
 const draft=buildHypothesisDraft(cls.cases[6],
  {hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3},asOf});
 assert.equal(draft.status,'rejected');
 // archived QS/C evidence verifies and counts
 const decidedAt=Date.parse('2026-12-11T10:00:00+08:00');
 const body={mode:'dtl-design-defect-evidence-v1',kind:'dtl-design-defect-evidence-v1',
  owner:'QS',decision:'confirmed',decidedAt,validUntil:decidedAt+30*86400000,
  supersedes:null,defectCode:'scan-rule-gap',summary:'archived ruling',
  caseRefs:[{freezeHash:fp,code:'600007',role:'near',horizonDays:5,
   targetDate:'2026-12-10',ruleFingerprint:null}]};
 const event={hash:fp2,revision:3,recordedAt:decidedAt+1000,inputHash:fp3,data:body};
 const ref={kind:body.kind,evidenceId:fp2,sourceInputHash:fp3,sourceRevision:3,
  owner:'QS',decision:'confirmed',decidedAt,recordedAt:decidedAt+1000,
  validUntil:body.validUntil,supersedes:null,defectCode:'scan-rule-gap',
  contentHash:designDefectEvidenceDigest(body),caseRef:body.caseRefs[0]};
 const verifiedCls=classifyReviewCases(
  [row('600007','near',15,{scanStatus:'finished',designDefect:true,designDefectEvidenceRef:ref})],
  {successPct:5,missedPct:8,horizonDays:5});
 const vr=projectCaseFeatureEvidence({classification:verifiedCls,asOf,evidenceIndex:[event]});
 assert.equal(vr.missedReasons['design-defect'].samples,1);
 // 80.i must apply the same evidence clock and archive to the same case.
 const context={classification:verifiedCls,
  thresholds:{successPct:5,missedPct:8,horizonDays:5},asOf,evidenceIndex:[event],period:{from:'2026-12-10',to:'2026-12-10'}};
 const study=overrides=>projectFourTypeSampleStudy({...context,...overrides});
 assert.equal(projectRecentStrategyCaseEvidence(context).missedOpportunities.missedReasons['design-defect'],1);
 assert.equal(projectFourTypeHypothesisFormation(context).types.missed.verifiedCasesPresent,1);
 assert.deepEqual(study({}).missedReasons,vr.missedReasons);
 for(const override of [{asOf:body.validUntil},{evidenceIndex:[]},{asOf:decidedAt}]){
  const sample=study(override);
  assert.equal(projectRecentStrategyCaseEvidence({...context,...override}).denominator.unverifiedExcluded,1);
  assert.equal(projectFourTypeHypothesisFormation({...context,...override}).types.missed.verifiedCasesPresent,0);
  assert.equal(sample.types.missed.samples,1);
  assert.equal(sample.missedReasons['design-defect'].samples,0);
  assert.equal(sample.missedReasons.unknown.samples,1);
 }
 // same evidence pasted onto another case fails binding
 const pasted=classifyReviewCases(
  [row('600008','near',15,{scanStatus:'finished',designDefect:true,designDefectEvidenceRef:ref})],
  {successPct:5,missedPct:8,horizonDays:5});
 assert.equal(projectCaseFeatureEvidence({classification:pasted,asOf,evidenceIndex:[event]})
  .missedReasons['design-defect'].samples,0);
});

test('09.p/53.e degradation: ordered non-overlapping same-basis mature periods only',()=>{
 const mk=(regime,vals,off,signalDate,targetDate)=>vals.map((v,i)=>({
  symbol:String(600000+off+i),signalDate,targetDate,
  outcomeKnownAt:Date.parse(targetDate+'T16:00:00+08:00'),regime,netReturnPct:v}));
 const period=(periodId,startDate,endDate,rows,p={})=>({periodId,startDate,endDate,
  strategyId:'s1',version:'v1',costFingerprint:fp,horizonDays:5,
  regimeDefinitionFingerprint:fp2,priceBasis:'unadjusted',rows,...p});
 const baseline=period('b','2026-11-02','2026-11-06',
  [...mk('up',[10,10],0,'2026-11-02','2026-11-09'),...mk('down',[0,0],10,'2026-11-03','2026-11-10')]);
 const mixOnly=period('c','2026-12-01','2026-12-04',
  [...mk('up',[10],20,'2026-12-01','2026-12-08'),...mk('down',[0,0,0],30,'2026-12-02','2026-12-09')]);
 const asOf=Date.parse('2026-12-12T00:00:00+08:00');
 const r=projectStrategyDegradationEvidence({baseline,current:mixOnly,asOf});
 assert.equal(r.withinRegimeEffectPct,0);assert.ok(r.regimeMixEffectPct<0);
 assert.equal(r.verdict,'unknown');assert.equal(r.degradationVerified,false);
 const declined=period('c','2026-12-01','2026-12-04',
  [...mk('up',[0,0],20,'2026-12-01','2026-12-08'),...mk('down',[-10,-10],30,'2026-12-02','2026-12-09')]);
 const d=projectStrategyDegradationEvidence({baseline,current:declined,
  qs:{minSamples:2,declineThresholdPct:5},asOf});
 assert.equal(d.withinRegimeEffectPct,-10);assert.equal(d.verdict,'within-regime-decline-descriptive');
 // overlap / inversion / mixed version / immature all unknown, no conclusion
 const overlap=period('c','2026-12-01','2026-12-04',
  mk('up',[0],0,'2026-11-02','2026-12-08'));
 assert.equal(projectStrategyDegradationEvidence({baseline,current:overlap,asOf}).status,'unknown');
 assert.equal(projectStrategyDegradationEvidence({baseline:declined,current:baseline,asOf}).status,'unknown');
 assert.equal(projectStrategyDegradationEvidence({baseline,
  current:{...declined,version:'v2'},asOf}).status,'unknown');
 const immature=period('c','2026-12-01','2026-12-04',
  mk('up',[0,0],20,'2026-12-01','2026-12-20'));
 assert.equal(projectStrategyDegradationEvidence({baseline,current:immature,asOf}).status,'unknown');
});

test('23.a event windows: calendar maturity, price recompute, pending immature',()=>{
 const receivedAt=Date.parse('2026-12-01T10:00:00+08:00');
 const calendar=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08'];
 const review={rows:[{event:{source:'s',id:'e1',revision:1},symbol:'600000',receivedAt},
  {event:{source:'s',id:'e2',revision:1},symbol:'600001',receivedAt}]};
 const out={source:'s',id:'e1',revision:1,symbol:'600000',horizonDays:5,
  startDate:'2026-12-02',endDate:'2026-12-08',startPrice:10,endPrice:10.6,
  postReturnPct:6,benchmarkPostPct:2,priceBasis:'unadjusted',priceSource:'archive',
  receiptHash:fp,outcomeKnownAt:Date.parse('2026-12-08T16:00:00+08:00'),
  benchmark:{symbol:'000985',source:'archive',startDate:'2026-12-02',endDate:'2026-12-08',
   priceBasis:'unadjusted',startPrice:100,endPrice:102,
   knownAt:Date.parse('2026-12-08T16:00:00+08:00')}};
 const asOf=Date.parse('2026-12-09T00:00:00+08:00');
 const r=projectEventOutcomeWindows({review,outcomes:[out],calendar,asOf});
 assert.equal(r.windows[0].status,'observed');
 assert.ok(Math.abs(r.windows[0].excessPostPct-4)<1e-9);
 assert.equal(r.windows[1].status,'unknown');
 assert.equal(r.causalClaim,false);assert.equal(r.impactDirection,null);
 // horizon 5 known after 1 day / before maturity: pending, never observed
 const early=projectEventOutcomeWindows({review,calendar,
  outcomes:[{...out,outcomeKnownAt:receivedAt+86400000}],asOf:receivedAt+2*86400000});
 assert.equal(early.windows[0].status,'pending');
 // tampered return does not recompute
 const tampered=projectEventOutcomeWindows({review,calendar,
  outcomes:[{...out,postReturnPct:60}],asOf});
 assert.equal(tampered.windows[0].status,'unknown');
 const dup=projectEventOutcomeWindows({review,outcomes:[out,out],calendar,asOf});
 assert.equal(dup.windows[0].reason,'duplicate-outcome-identity');
 // pre-window known after receipt is future leakage
 const leak=projectEventOutcomeWindows({review,calendar,asOf,outcomes:[{...out,
  preReturnPct:1,preWindow:{startDate:'2026-11-25',endDate:'2026-12-01',
   startPrice:10,endPrice:10.1,knownAt:receivedAt+1000}}]});
 assert.equal(leak.windows[0].status,'unknown');
});

test('49.a/f data-kind contribution: paired originals recomputed, self-report rejected',()=>{
 const pair=(i,withValuePct,withoutValuePct,p={})=>({pairId:'p'+i,
  symbol:String(600000+i),signalDate:'2026-12-01',targetDate:'2026-12-08',
  outcomeKnownAt:Date.parse('2026-12-08T16:00:00+08:00'),receiptHash:fp,
  withValuePct,withoutValuePct,...p});
 const arm=(dataKind,pairs,p={})=>({dataKind,scope:'with-vs-without-data-kind',
  cohortFingerprint:fp,windowFingerprint:fp2,costFingerprint:fp3,horizonDays:5,
  source:'archive',pairs,...p});
 const asOf=Date.parse('2026-12-09T00:00:00+08:00');
 const r=projectDataKindContribution({asOf,arms:[
  arm('market-quote',[pair(1,3,2),pair(2,4,2),pair(3,0,1)]),
  arm('technical-pattern',[pair(4,1.5,1)])]});
 assert.equal(r.results[0].meanPairedDifferencePct,2/3);
 assert.equal(r.results[0].verdict,'unknown');assert.equal(r.contributionVerified,false);
 const ready=projectDataKindContribution({asOf,qs:{minPairs:2},
  arms:[arm('market-quote',[pair(1,3,2),pair(2,4,2)])]});
 assert.equal(ready.results[0].verdict,'descriptive-only');assert.equal(ready.autoPromotion,false);
 // self-reported differences without originals: unknown, no mean
 const self=projectDataKindContribution({asOf,arms:[{dataKind:'market-quote',
  scope:'with-vs-without-data-kind',cohortFingerprint:fp,windowFingerprint:fp2,
  costFingerprint:fp3,horizonDays:5,source:'x',pairedDifferences:[100]}]});
 assert.equal(self.results[0].status,'unknown');
 assert.equal(self.results[0].meanPairedDifferencePct,null);
 // subcondition ablation scope, duplicate pair, tampered claimed diff
 assert.equal(projectDataKindContribution({asOf,arms:[
  arm('technical-pattern',[pair(1,3,2)],{scope:'subcondition-ablation'})]})
  .results[0].status,'unknown');
 assert.equal(projectDataKindContribution({asOf,arms:[
  arm('market-quote',[pair(1,3,2),pair(1,4,2,{symbol:'600009'})])]})
  .results[0].status,'unknown');
 assert.equal(projectDataKindContribution({asOf,arms:[
  arm('market-quote',[pair(1,3,2,{claimedDifferencePct:99})])]})
  .results[0].status,'unknown');
 assert.equal(projectDataKindContribution({asOf,arms:[arm('news-sentiment',[pair(1,3,2)])]})
  .results[0].status,'unknown');
});
