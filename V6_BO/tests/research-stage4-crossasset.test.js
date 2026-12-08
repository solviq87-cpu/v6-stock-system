'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const R=require('../src/core/research-stage4-crossasset'),S=require('../src/core/research-workspace-store');
const D=require('../src/core/research-workspace-decision'),P=require('../src/core/research-evaluation-protocol');
const {fixture,native,event,at}=require('./helpers/research-workspace-fixtures');
const T=Date.parse('2026-01-05T07:00:00Z'),H=x=>S.digest(x),asOf=T+10*86400000;
const ref=(extra={})=>({hash:H(extra),source:'declared-public-document',publishedAt:T-1000,receivedAt:T,...extra});
const m=(value,extra={})=>ref({value,unit:'currency-per-fund-unit',currency:'CNY',symbol:'159915',valuationAt:T-2000,...extra});
const etf=()=>({symbol:'159915',identity:ref({symbol:'159915'}),price:m(1.1),nav:m(1,{kind:'official-nav'}),shares:m(0,{unit:'fund-units',shareScope:'total'}),previousShares:m(10,{unit:'fund-units',shareScope:'total',valuationAt:T-86400000})});
test('D04 same-valued NAV premium and explicit zero shares are distinct from flow',()=>{
 const r=R.etfReview([etf()],asOf).metrics.rows[0];assert.ok(Math.abs(r.premiumPct-10)<1e-10);assert.equal(r.shareChange,-10);assert.equal(r.realTimeFundFlow,null);assert.equal(r.netSubscriptions,null);assert.equal(r.valuationAt,T-2000);
 assert.equal(r.shareChangeScope,'total');
 // 159915 2026 Q2/Q3 issuer reports, §6: actual quantities; fixture clocks/hashes only.
 const e=etf();e.shares=m(20615471290,{unit:'fund-units',shareScope:'total'});
 e.previousShares=m(10746454936,{unit:'fund-units',shareScope:'exchange-listed',valuationAt:T-86400000});
 let row=R.etfReview([e],asOf).metrics.rows[0];assert.equal(row.shareChange,null);assert.equal(row.shareChangeScope,null);assert.ok(Math.abs(row.premiumPct-10)<1e-10);
 e.previousShares=m(10750023559,{unit:'fund-units',shareScope:'total',valuationAt:T-86400000});
 row=R.etfReview([e],asOf).metrics.rows[0];assert.equal(row.shareChange,9865447731);assert.equal(row.shareChangeScope,'total');
 delete e.shares.shareScope;delete e.previousShares.shareScope;
 row=R.etfReview([e],asOf).metrics.rows[0];assert.equal(row.shareChange,null);assert.equal(row.shareChangeScope,null);
});
for(const defect of ['valuation','currency','unit','late-nav','missing-nav','no-currency','conflict'])test('D04 '+defect+' cannot create premium',()=>{
 const e=etf();if(defect==='valuation')e.nav.valuationAt--;
 if(defect==='currency')e.nav.currency='HKD';if(defect==='unit')e.nav.unit='CNY-ten-thousand';if(defect==='late-nav')e.nav.receivedAt=asOf+1;
 if(defect==='missing-nav')e.nav=null;if(defect==='no-currency'){delete e.price.currency;delete e.nav.currency;}if(defect==='conflict')e.nav.conflict=true;
 const r=R.etfReview([e],asOf).metrics.rows[0];assert.equal(r.premiumPct,null);assert.equal(r.status,'partial-evidence');assert.equal(r.shareChange,-10);
});
function ah(){
 const quote=T-2000,session=market=>ref({market,openAt:T-3600000,closeAt:T+3600000,publishedAt:T-3600001});
 return {a:m(11,{symbol:'600000',unit:'currency-per-share',priceBasis:'unadjusted'}),h:m(10,{symbol:'09988',currency:'HKD',unit:'currency-per-share',priceBasis:'unadjusted'}),
  fx:m(.9,{baseCurrency:'HKD',quoteCurrency:'CNY',unit:'CNY-per-HKD'}),mapping:ref({issuerId:'issuer-example',aSymbol:'600000',hSymbol:'09988',aCurrency:'CNY',hCurrency:'HKD',shareRightsComparable:true,hUnitsPerAUnit:1,validFrom:quote-86400000,validThrough:quote+86400000}),aSession:session('CN'),hSession:session('HK')};
}
test('D05 known same-issuer, rights, open sessions and FX yield descriptive relative price only',()=>{
 const r=R.ahReview([ah()],asOf);assert.ok(Math.abs(r.metrics.rows[0].premiumPct-100*(11/9-1))<1e-10);assert.equal(r.canTrade,false);assert.equal(r.verifiedLive,false);
});
for(const defect of ['wrong-issuer-map','rights','expired-map','future-close','foreign-after-close','stale-fx','bad-basis'])test('D05 '+defect+' remains unknown',()=>{
 const e=ah();if(defect==='wrong-issuer-map')e.mapping.aSymbol='600001';if(defect==='rights')e.mapping.shareRightsComparable=false;if(defect==='expired-map')e.mapping.validThrough=T-3000;
 if(defect==='future-close')e.h.valuationAt++;if(defect==='foreign-after-close')e.hSession.closeAt=T-2500;if(defect==='stale-fx')e.fx.valuationAt-=86400000;if(defect==='bad-basis')e.a.priceBasis='hfq';
 assert.equal(R.ahReview([e],asOf).metrics.rows[0].premiumPct,null);
});
function pair(i){
 const open=T+i*86400000,close=open+6*3600000;
 const x=(value,seriesId,valuationAt,known)=>m(value,{symbol:undefined,seriesId,unit:'CNY',valuationAt,publishedAt:known,receivedAt:known});
 return {id:'pair_'+i,driverBefore:x(100,'commodity',open-2*86400000,open-86400000),driverAfter:x(101+i,'commodity',open-86400000,open-1),industryBefore:x(100,'industry',open,open),industryAfter:x(102+i,'industry',close,close),baselineBefore:x(100,'market',open,open),baselineAfter:x(101,'market',close,close)};
}
test('D06 only driver already public before target open contributes; opposite and flat cases retained',()=>{
 const rows=Array.from({length:22},(_,i)=>pair(i));rows[0].industryAfter.value=99;rows[1].industryAfter.value=101;
 const p=ref({hypothesisId:'predeclared-industry-driver',registeredAt:T-86400000,receivedAt:T-86400000,publishedAt:T-86400001,direction:'positive',rows});
 const r=R.sensitivityReview([p],T+23*86400000).metrics.hypotheses[0];assert.equal(r.denominator,22);assert.equal(r.matched,22);assert.equal(r.oppositeCoMovement,1);assert.equal(r.noSignedCoMovement,1);assert.equal(r.causalInferenceVerified,false);assert.equal(r.registeredBeforeObservations,false);
 rows[4].driverAfter.receivedAt=rows[4].industryBefore.valuationAt+1;
 const q=R.sensitivityReview([p],T+23*86400000).metrics.hypotheses[0];assert.equal(q.denominator,22);assert.equal(q.matched,21);assert.equal(q.excluded[0].id,'pair_4');
});
test('D06 duplicate pair identities are all quarantined, constant drivers do not yield correlation',()=>{
 const rows=Array.from({length:22},(_,i)=>pair(i));rows.push(structuredClone(rows[3]));
 let r=R.sensitivityReview([{rows}],T+23*86400000).metrics.hypotheses[0];assert.equal(r.matched,21);assert.equal(r.excluded.filter(x=>x.id==='pair_3').length,2);
 for(const x of rows)x.driverAfter.value=101;
 r=R.sensitivityReview([{rows}],T+23*86400000).metrics.hypotheses[0];assert.equal(r.driverVsExcessCorrelation,null);assert.equal(r.status,'insufficient-matched-evidence');
});
function stress(){
 const kinds=['industry-concentration','index-contribution','cross-market-volatility','single-name-risk'];
 return ref({id:'stress_1',registeredAt:T-86400000,snapshotAt:T-2000,expected:kinds.map((kind,i)=>({id:'s'+i,kind,operator:'gte',threshold:i,unit:'percentage-points'})),observations:kinds.map((kind,i)=>m(i,{id:'s'+i,kind,unit:'percentage-points'})),originalMarketModel:ref({state:'risk-off',valuationAt:T-2000})});
}
test('D08 joint snapshot retains complete denominator, missing member and old regime do not pass',()=>{
 const p=stress();let r=R.commonStressReview([p],asOf).metrics.snapshots[0];assert.equal(r.status,'descriptive-common-snapshot');assert.equal(r.jointThreshold,true);assert.equal(r.denominator,4);assert.equal(r.covered,4);assert.equal(r.registeredBeforeSnapshot,false);
 p.observations.pop();r=R.commonStressReview([p],asOf).metrics.snapshots[0];assert.equal(r.covered,3);assert.equal(r.denominator,4);assert.equal(r.jointThreshold,null);
 p.observations.push(m(3,{id:'s3',kind:'single-name-risk',unit:'percentage-points'}));p.originalMarketModel.valuationAt--;
 r=R.commonStressReview([p],asOf).metrics.snapshots[0];assert.equal(r.status,'incomplete-common-snapshot');assert.equal(r.originalMarketState,null);assert.equal(r.jointThreshold,null);
});
test('F06/F07 consume original strategy decision and frozen protocol; missing classifications stay unknown',()=>{
 const d=D.buildWorkspaceDecision(fixture(),native());d.name='隔离合同证券';d.evaluationProtocol=P.buildEvaluationProtocol(d,{recordedAt:at(70)});const e=event(d,70,at(70));
 const r=R.buildCrossAssetResearch({events:[e],asOf:at(71)}),coverage=r.items.find(x=>x.taskId==='F06'),blind=r.items.find(x=>x.taskId==='F07');
 assert.deepEqual(r.items.map(x=>x.taskId),R.TASKS);assert.equal(coverage.metrics.attempts,4);assert.equal(coverage.metrics.candidateDenominator,1);assert.equal(coverage.metrics.coverageMap.industry[0].stratum,'unknown');assert.equal(coverage.metrics.coverageMap.industry[0].attempts,4);assert.equal(coverage.metrics.independentTestVerified,false);
 assert.equal(blind.metrics.registered,1);assert.equal(blind.metrics.rows[0].protocolHash,d.evaluationProtocol.fingerprint);
 d.evaluationProtocol.specification.costs.feeBps=0;assert.equal(R.buildCrossAssetResearch({events:[e],asOf:at(71)}).items.find(x=>x.taskId==='F07').metrics.invalid,1);
});
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-crossasset-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'private-research');}
const plan=()=>({trialId:'bounded-ebm-1',hypothesis:'single-additive-trend-contrast',objective:'heldout-return-error',sourceSha:'a'.repeat(40),datasetFingerprint:H('dataset'),featureFingerprint:H('features'),baseline:['ridge','extraTrees','histBoost'],trainStart:T-9*86400000,trainEnd:T-7*86400000,validationStart:T-6*86400000,validationEnd:T-4*86400000,testStart:T+86400000,testEnd:T+20*86400000,maxTrials:1,stoppingRule:'fixed-cutoff-or-max-trials',acceptance:{metric:'heldout-mse-vs-best-frozen-baseline',minimumImprovementPct:0}});
test('original journal import is idempotent, no separate storage, future evidence and denied write rejected',t=>{
 const workspaceRoot=setup(t),input={asOf:T,source:'explicit-manual-review',etfs:[etf()]},options={workspaceRoot,input,requestId:'crossasset_import_001',now:T,beforeCommit:()=>true};
 const a=R.importCrossAssetEvidence(options),b=R.importCrossAssetEvidence(options);assert.equal(a.recordId,b.recordId);assert.equal(b.reused,true);
 const events=S.readEvents(workspaceRoot,{asOf:T}),result=R.buildCrossAssetResearch({events,asOf:T});assert.equal(events.length,1);assert.equal(events[0].kind,'diagnostic');assert.equal(result.items[0].metrics.covered,1);
 assert.equal(R.buildCrossAssetResearch({events,asOf:T-1}).inputRecords,0);
 assert.throws(()=>R.importCrossAssetEvidence({...options,beforeCommit:()=>false}),/授权/);
 const bad=structuredClone(input);bad.etfs[0].nav.receivedAt=T+1;assert.throws(()=>R.importCrossAssetEvidence({...options,input:bad,requestId:'crossasset_bad_001'}),/尚不可知/);
 const polluted=structuredClone(input);polluted.command='cat account.json';assert.throws(()=>R.validateImport(polluted,T),/边界/);
});
test('F07 prospective freeze, failed attempts, immutable objective and actual server time are read from journal',t=>{
 const workspaceRoot=setup(t),input={asOf:T,source:'explicit-manual-review',blindReviewPlans:[plan()]},opts={workspaceRoot,input,requestId:'crossasset_blind_001',now:T,beforeCommit:()=>true};
 R.importCrossAssetEvidence(opts);
 const attempted={asOf:T+1,source:'explicit-manual-review',ebm:{status:'failed',attempts:[{trialId:'bounded-ebm-1',attemptId:'failed_1',status:'failed'}]}};
 R.importCrossAssetEvidence({...opts,input:attempted,now:T+1,requestId:'crossasset_trial_001'});
 let r=R.buildCrossAssetResearch({events:S.readEvents(workspaceRoot),asOf:T+2}).items.find(x=>x.taskId==='F07').metrics.blindPlans[0];assert.equal(r.status,'prospective-plan-frozen');assert.equal(r.failedAttempts,1);assert.equal(r.startedAttempts,1);assert.equal(r.independentTestVerified,false);
 const changed=structuredClone(input);changed.blindReviewPlans[0].acceptance.minimumImprovementPct=2;
 assert.throws(()=>R.importCrossAssetEvidence({...opts,input:changed,requestId:'crossasset_changed_001'}),/不可改写/);
 const budget={...attempted,asOf:T+3,ebm:{status:'failed',attempts:[{trialId:'bounded-ebm-1',attemptId:'failed_2',status:'failed'}]}};
 R.importCrossAssetEvidence({...opts,input:budget,now:T+3,requestId:'crossasset_trial_002'});
 r=R.buildCrossAssetResearch({events:S.readEvents(workspaceRoot),asOf:T+4}).items.find(x=>x.taskId==='F07').metrics.blindPlans[0];assert.equal(r.status,'trial-budget-exceeded');assert.equal(r.failedAttempts,2);
});
test('future received analysis and altered diagnostic payload cannot enter original projection',()=>{
 const d=D.buildWorkspaceDecision(fixture(),native()),e=event(d,70,at(70)-1);assert.equal(R.buildCrossAssetResearch({events:[e],asOf:at(71)}).items.find(x=>x.taskId==='F06').metrics.attempts,0);
 const ev={hash:H('receipt'),recordedAt:T,data:{asOf:T,protocol:R.PROTOCOL,evidence:{asOf:T,source:'explicit',etfs:[etf()]},inputFingerprint:H('wrong')}};
 assert.equal(R.buildCrossAssetResearch({events:[ev],asOf:T}).inputRecords,0);
});
test('explicit local producer imports bounded file into original journal then review reads same seven tasks',t=>{
 const workspaceRoot=setup(t),inputFile=path.join(path.dirname(workspaceRoot),'input.json');
 fs.writeFileSync(inputFile,JSON.stringify({asOf:T,source:'explicit-manual-review',etfs:[etf()]}));
 const {main}=require('../src/core/research-stage4-crossasset-cli');
 const r=main(['import','--workspace',workspaceRoot,'--input',inputFile,'--request-id','crossasset_cli_001']);assert.equal(r.ok,true);
 const read=main(['review','--workspace',workspaceRoot]);assert.deepEqual(read.items.map(x=>x.taskId),R.TASKS);assert.equal(read.items[0].metrics.covered,1);
 assert.throws(()=>main(['import','--workspace',workspaceRoot,'--input',inputFile,'--request-id','crossasset_cli_001','--as-of',String(T)]),/参数无效/);
});
test('D04 original ETF monthly values remain descriptive turnover with explicit unknown NAV and historical availability',()=>{
 const comparison={symbol:'159915',exchange:'SZSE',decisionAt:T,unit:'万元人民币',frequency:'calendar-month',months:[{month:'2025-03',receipt:H('march'),availableAt:T-1,row:{symbol:'159915',trackingIndex:'399006',monthlyTurnoverWanCny:100}},{month:'2025-04',receipt:H('april'),availableAt:T,row:{symbol:'159915',trackingIndex:'399006',monthlyTurnoverWanCny:150}}]};
 let r=R.etfReview([],T,[comparison]);assert.equal(r.metrics.covered,0);assert.equal(r.metrics.monthlyCovered,1);assert.equal(r.metrics.monthlyComparisons[0].turnoverRatio,1.5);assert.equal(r.metrics.monthlyComparisons[0].nav,null);assert.equal(r.metrics.monthlyComparisons[0].sourcePublishedAt,null);assert.equal(r.inputKnownAt,T);
 r=R.etfReview([],T-1,[comparison]);assert.equal(r.metrics.monthlyCovered,0);assert.equal(r.metrics.monthlyComparisons[0].turnoverRatio,null);
 comparison.months[0].row.monthlyTurnoverWanCny=0;r=R.etfReview([],T,[comparison]);assert.equal(r.metrics.monthlyCovered,0);assert.equal(r.metrics.monthlyComparisons[0].turnoverRatio,null);
 comparison.months[0].row.monthlyTurnoverWanCny=100;comparison.months[1].row.trackingIndex='000300';r=R.etfReview([],T,[comparison]);assert.equal(r.metrics.monthlyCovered,0);
});
test('original teaching markers and synthetic security identity cannot inflate F06/F07 observations',()=>{
 const d=D.buildWorkspaceDecision(fixture(),native()),e=event(d,70,at(70));
 let r=R.buildCrossAssetResearch({events:[e],asOf:at(71)});assert.equal(r.items.find(x=>x.taskId==='F06').metrics.attempts,0);assert.equal(r.items.find(x=>x.taskId==='F07').metrics.rows.length,0);
 d.name='隔离合同证券';d.testSample=true;r=R.buildCrossAssetResearch({events:[e],asOf:at(71)});assert.equal(r.items.find(x=>x.taskId==='F06').metrics.attempts,0);
 assert.equal(R.coverageReview([e],at(71)).metrics.attempts,0);
 const fund=etf();fund.synthetic=true;assert.equal(R.etfReview([fund],T).metrics.covered,0);
 const sameIssuer=ah();sameIssuer.testSample=true;assert.equal(R.ahReview([sameIssuer],T).metrics.covered,0);
});
test('D06 preregistration requires original server freeze, exact objective/panel/cohort hash and interval',t=>{
 const workspaceRoot=setup(t),rows=Array.from({length:21},(_,i)=>pair(i+1)),p={hypothesisId:'driver-prospective-1',direction:'positive',rows,expectedPairIds:rows.map(x=>x.id)};
 const panel=R.sensitivityReview([p],T+31*86400000).metrics.hypotheses[0].panelFingerprint,frozen={...plan(),trialId:p.hypothesisId,objective:'industry-driver-matched-excess-correlation',testEnd:T+30*86400000,baseline:['market-index'],
  featureFingerprint:H({method:'known-before-open-driver-excess-v1',panelFingerprint:panel,direction:p.direction}),datasetFingerprint:H({method:'known-before-open-driver-excess-v1',expectedPairIds:p.expectedPairIds.slice().sort()}),acceptance:{metric:'matched-driver-excess-correlation',minimumAbsoluteCorrelation:.3,maximumOppositeFraction:.4,minimumMatched:20}};
 p.protocolFingerprint=H(frozen);
 R.importCrossAssetEvidence({workspaceRoot,input:{asOf:T,source:'explicit-contract-review',blindReviewPlans:[frozen]},now:T,requestId:'crossasset_driver_plan_001',beforeCommit:()=>true});
 R.importCrossAssetEvidence({workspaceRoot,input:{asOf:T+31*86400000,source:'explicit-contract-review',sensitivity:[p]},now:T+31*86400000,requestId:'crossasset_driver_data_001',beforeCommit:()=>true});
 let r=R.buildCrossAssetResearch({events:S.readEvents(workspaceRoot),asOf:T+32*86400000}).items.find(x=>x.taskId==='D06').metrics.hypotheses[0];
 assert.equal(r.registeredBeforeObservations,true);assert.equal(r.registeredAt,T);assert.ok(r.registrationEvidenceId);assert.equal(r.expectedDenominator,21);
 const altered=structuredClone(p);altered.expectedPairIds.push('extra-unregistered-pair');
 R.importCrossAssetEvidence({workspaceRoot,input:{asOf:T+32*86400000,source:'explicit-contract-review',sensitivity:[altered]},now:T+32*86400000,requestId:'crossasset_driver_changed_001',beforeCommit:()=>true});
 r=R.buildCrossAssetResearch({events:S.readEvents(workspaceRoot),asOf:T+33*86400000}).items.find(x=>x.taskId==='D06').metrics.hypotheses.at(-1);assert.equal(r.registeredBeforeObservations,false);assert.deepEqual(r.missingExpectedIds,['extra-unregistered-pair']);
 const wrong=structuredClone(frozen);wrong.acceptance={metric:'heldout-mse-vs-best-frozen-baseline',minimumImprovementPct:0};assert.equal(R.validBlindPlan(wrong),false);
 const mixed=structuredClone(p);mixed.rows[0].driverBefore.seriesId=mixed.rows[0].driverAfter.seriesId='different-commodity';r=R.sensitivityReview([mixed],T+32*86400000).metrics.hypotheses[0];assert.equal(r.status,'conflicting-panel-identity');assert.equal(r.driverVsExcessCorrelation,null);
});
