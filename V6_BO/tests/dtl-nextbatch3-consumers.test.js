'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectRecentMarketCoverage}=require('../src/core/factor-daily-research-cycle');
const {projectCaseFeatureEvidence,projectStrategyDegradationEvidence}=require('../src/core/evolution-research-statistics');
const {classifyReviewCases}=require('../src/core/review-case-contract');
const {projectEventOutcomeWindows}=require('../src/core/event-path-review');
const {projectDataKindContribution}=require('../src/core/factor-shadow-evolution');
const fp='a'.repeat(64),fp2='b'.repeat(64);

test('09 recent coverage: missing/fund-unknown stay unknown, counts over universe rejected',()=>{
 const cal=['2026-12-01','2026-12-02','2026-12-03'];
 const snap=(d,p={})=>({tradeDate:d,source:'authorized',licenseScope:'research',knownAt:Date.parse(d+'T16:00:00+08:00'),
  indexChangePct:1,advancers:3000,decliners:1500,flat:500,universeCount:5000,limitUp:80,limitDown:5,brokenLimit:20,
  turnoverAmount:1e12,fundNetFlow:1e9,fundScope:'all-a-share',...p});
 const r=projectRecentMarketCoverage({calendar:cal,asOf:Date.parse('2026-12-04T00:00:00+08:00'),
  snapshots:[snap(cal[0]),snap(cal[1],{fundNetFlow:null,fundScope:null}),snap(cal[2],{advancers:9000})]});
 assert.equal(r.denominator,3);assert.equal(r.completeDays,1);
 assert.equal(r.days[1].fundNetFlow,null);assert.equal(r.dimensionCoverage.fundNetFlow.knownDays,1);
 assert.equal(r.days[2].status,'unknown');assert.equal(r.fundsInferredFromPrice,false);
 const dup=projectRecentMarketCoverage({calendar:cal,asOf:Date.parse('2026-12-04T00:00:00+08:00'),
  snapshots:[snap(cal[0]),snap(cal[0])]});
 assert.deepEqual(dup.duplicateDays,[cal[0]]);assert.equal(dup.days[0].status,'unknown');
 assert.equal(projectRecentMarketCoverage({calendar:['2026-02-30'],snapshots:[],asOf:1}).status,'invalid');
 assert.equal(projectRecentMarketCoverage({calendar:['2026-11-30'],snapshots:[],asOf:1}).status,'invalid');
});

test('41/42/44/45 case evidence: re-verified, denominator retained, no advantage claim',()=>{
 const row=(code,role,changePct,p={})=>({code,role,freezeHash:fp,score:80,sector:'bank',
  windows:[{status:'observed',horizonDays:5,changePct,benchmarkPct:2,target:'2026-12-10'}],...p});
 const rows=[row('600001','selected',10),row('600002','selected',-5),
  row('600003','near',12,{scanStatus:'finished'}),row('600004','blocked',-3,{excludedBy:'risk-gate'}),
  row('600005','blocked',15,{excludedBy:'risk-gate',missingData:true}),
  row('600006','near',1,{scanStatus:'finished'})];
 const cls=classifyReviewCases(rows,{successPct:5,missedPct:8,horizonDays:5});
 const r=projectCaseFeatureEvidence({classification:cls});
 assert.equal(r.denominator,6);assert.equal(r.reconciled,true);
 assert.equal(r.classes.success.samples,1);assert.equal(r.classes.failure.samples,1);
 assert.equal(r.classes.missed.samples,2);assert.equal(r.classes['correct-rejection'].samples,1);
 assert.equal(r.classes['ordinary-non-hit'].samples,1);
 assert.equal(r.classes.success.excessPct.mean,8);
 assert.equal(r.benchmarkComparison.status,'unknown'); // no QS minSamples
 assert.equal(r.statisticalAdvantageVerified,false);assert.equal(r.filterValueVerified,false);
 assert.equal(r.missedReasons['missing-data'].samples,1);
 const ready=projectCaseFeatureEvidence({classification:cls,minSamples:1});
 assert.equal(ready.benchmarkComparison.status,'descriptive-only');
 assert.equal(ready.benchmarkComparison.statisticalAdvantageVerified,false);
 // tampered self-reported type and duplicate identity fail closed
 const tampered={cases:[{...cls.cases[0],type:'failure'},cls.cases[0],cls.cases[0]]};
 const t=projectCaseFeatureEvidence({classification:tampered});
 assert.equal(t.verifiedCases,0);assert.equal(t.reconciled,true);
});

test('09.p/53.e degradation: mix shift separated from within-regime decline, QS gate',()=>{
 const mk=(regime,vals,off)=>vals.map((v,i)=>({symbol:String(600000+off+i),signalDate:'2026-12-01',regime,netReturnPct:v}));
 const baseline={version:'v1',costFingerprint:fp,rows:[...mk('up',[10,10],0),...mk('down',[0,0],10)]};
 const mixOnly={version:'v1',costFingerprint:fp,rows:[...mk('up',[10],0),...mk('down',[0,0,0],10)]};
 const r=projectStrategyDegradationEvidence({baseline,current:mixOnly});
 assert.equal(r.withinRegimeEffectPct,0);assert.ok(r.regimeMixEffectPct<0);
 assert.equal(r.verdict,'unknown');assert.equal(r.degradationVerified,false);
 const declined={version:'v1',costFingerprint:fp,rows:[...mk('up',[0,0],0),...mk('down',[-10,-10],10)]};
 const d=projectStrategyDegradationEvidence({baseline,current:declined,qs:{minSamples:2,declineThresholdPct:5}});
 assert.equal(d.withinRegimeEffectPct,-10);assert.equal(d.verdict,'within-regime-decline-descriptive');
 assert.equal(projectStrategyDegradationEvidence({baseline,current:{...declined,version:'v2'}}).status,'unknown');
});

test('23.a event windows: identity/known-at gated, missing unknown, no causal claim',()=>{
 const receivedAt=Date.parse('2026-12-01T10:00:00+08:00');
 const review={rows:[{event:{source:'s',id:'e1',revision:1},symbol:'600000',receivedAt},
  {event:{source:'s',id:'e2',revision:1},symbol:'600001',receivedAt}]};
 const out={source:'s',id:'e1',revision:1,symbol:'600000',horizonDays:5,preReturnPct:1,
  postReturnPct:6,benchmarkPostPct:2,priceBasis:'unadjusted',outcomeKnownAt:receivedAt+86400000};
 const r=projectEventOutcomeWindows({review,outcomes:[out],asOf:receivedAt+2*86400000});
 assert.equal(r.windows[0].excessPostPct,4);assert.equal(r.windows[1].status,'unknown');
 assert.equal(r.causalClaim,false);assert.equal(r.impactDirection,null);
 const early=projectEventOutcomeWindows({review,outcomes:[{...out,outcomeKnownAt:receivedAt-1}],asOf:receivedAt+2*86400000});
 assert.equal(early.windows[0].status,'unknown');
 const dup=projectEventOutcomeWindows({review,outcomes:[out,out],asOf:receivedAt+2*86400000});
 assert.equal(dup.windows[0].reason,'duplicate-outcome-identity');
});

test('49.a/f data-kind contribution: paired only, QS min-pairs gate, scope enforced',()=>{
 const arm=(dataKind,diffs)=>({dataKind,cohortFingerprint:fp,windowFingerprint:fp2,costFingerprint:fp,
  outcomeKnownAt:1000,pairedDifferences:diffs});
 const r=projectDataKindContribution({arms:[arm('market-quote',[1,2,-1]),arm('technical-pattern',[0.5])],asOf:2000});
 assert.equal(r.results[0].meanPairedDifferencePct,2/3);
 assert.equal(r.results[0].verdict,'unknown');assert.equal(r.contributionVerified,false);
 const ready=projectDataKindContribution({arms:[arm('market-quote',[1,2])],qs:{minPairs:2},asOf:2000});
 assert.equal(ready.results[0].verdict,'descriptive-only');assert.equal(ready.autoPromotion,false);
 assert.equal(projectDataKindContribution({arms:[arm('news-sentiment',[1])],asOf:2000}).results[0].status,'unknown');
 assert.equal(projectDataKindContribution({arms:[arm('market-quote',[1]),arm('market-quote',[2])],asOf:2000})
  .results[0].reason,'duplicate-arm-identity');
});
