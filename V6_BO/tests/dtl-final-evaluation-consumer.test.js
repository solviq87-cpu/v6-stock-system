'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {loadDataFactorIncrement80j,FINAL_EVALUATION_ARTIFACT_ALLOWLIST}=require('../src/core/final-evaluation-artifacts');
function history(n=65){return {source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',volumeUnit:'shares',bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,close:p+.05,volume:100000,amount:1000000};})}]};}
test('80.d/e/j final evaluation is consumed by original complete workbench entry',()=>{
  const r=runCompleteWorkbench({history:history()});
  const f=r.finalEvaluation80;
  assert.equal(f.runEvidence80p.denominator,15);assert.equal(f.runEvidence80p.traceable,0);
  assert.equal(f.runEvidence80p.completeness,'incomplete');
  assert.equal(f.environmentMatrix80d.leafCount,54);
  assert.equal(f.environmentMatrix80d.cellCount,378);
  assert.equal(f.environmentMatrix80d.observedCells,0);
  assert.equal(f.environmentMatrix80d.status,'unknown');
  assert.equal(f.historicalEvaluation80e.declaredLeafCount,54);
  assert.equal(f.historicalEvaluation80e.completeness,'pending-owner-ruling');
  const j=f.dataFactorIncrement80j;
  assert.equal(j.status,'formed-with-gaps');
  assert.equal(j.artifacts.length,4);
  assert.ok(j.artifacts.every(a=>a.verified&&a.bytes>0));
  assert.equal(j.dataKinds.length,7);
  assert.ok(j.dataKinds.every(k=>k.independentContribution==='unknown-not-proved'));
  assert.equal(j.ablationSummary.ablation500.bars,500);
  assert.equal(j.ablationSummary.ablation500.summaryCount,4);
  assert.equal(j.ablationSummary['native-subcondition-ablation-independent'].state,'matched');
  assert.equal(j.contributionVerified,false);
  assert.equal(f.canTrade,false);
});
test('80.j forged all-a sha256 reference is rejected, stays unknown',()=>{
  const r=runCompleteWorkbench({history:history(),finalEvaluationArtifacts:[
    {path:'V6_BO/docs/validation/digital-twin-20261211/ablation500-20261212.json',
     sha256:'a'.repeat(64),scope:'single-security-500-bars-ablation-archive'}]});
  const j=r.finalEvaluation80.dataFactorIncrement80j;
  assert.equal(j.status,'unknown');
  assert.equal(j.reason,'artifact-reference-rejected');
  assert.equal(j.rejectedRefs[0].reason,'artifact-sha256-mismatch');
  assert.equal(j.ablationSummary,null);
});
test('80.j non-allowlisted path and scope mismatch are rejected',()=>{
  for(const ref of [
    {path:'V6_BO/docs/validation/digital-twin-20261211/acceptance-80.json',sha256:'b'.repeat(64),scope:'x'},
    {...FINAL_EVALUATION_ARTIFACT_ALLOWLIST[0],scope:'wrong-scope'}]){
    const j=loadDataFactorIncrement80j([ref]);
    assert.equal(j.status,'unknown');
    assert.equal(j.rejectedRefs.length,1);
  }
});
test('80.j correct allowlisted reference verifies; self-reported differences ignored',()=>{
  const j=loadDataFactorIncrement80j([FINAL_EVALUATION_ARTIFACT_ALLOWLIST[0]]);
  assert.equal(j.status,'formed-with-gaps');
  const r=runCompleteWorkbench({history:history(),pairedDifferences:[1,2,3]});
  assert.equal(r.finalEvaluation80.dataFactorIncrement80j.contributionVerified,false);
  assert.equal(r.finalEvaluation80.dataFactorIncrement80j.independentContribution,'unknown-not-proved');
});
test('80.j missing artifact files stay unknown',()=>{
  const j=loadDataFactorIncrement80j(undefined,{rootDir:'/nonexistent-root'});
  assert.equal(j.status,'unknown');
  assert.ok(j.artifacts.every(a=>!a.verified&&a.reason==='artifact-file-missing'));
});

test('80.d/e evidence fill: per-leaf real engine evaluation and observed environment cells',()=>{
  const r=runCompleteWorkbench({history:history()});
  const e=r.finalEvaluation80.historicalEvaluation80e;
  assert.equal(e.leafEvaluations.length,54);
  assert.equal(e.evaluatedLeafCount+e.unknownLeafCount,54);
  assert.ok(e.evaluatedLeafCount>=3);
  assert.ok(e.leafEvaluations.filter(x=>x.tier==='playbook').some(x=>x.evaluated>0));
  assert.ok(e.leafEvaluations.every(x=>x.engine&&x.wiringBasis));
  const m=r.finalEvaluation80.environmentMatrix80d.observedEvidence;
  assert.equal(m.cellCount,108);
  assert.ok(m.observedCells>0);
  assert.equal(m.observedCells+m.unknownCells,108);
  for(const row of m.rows)for(const c of Object.values(row.cells)){
    if(c.status==='observed'){assert.ok(c.evaluated>0);assert.ok(c.passH5n<=c.pass);}
    else assert.equal(c.passMeanH5Pct,null);
  }
});

test('existing research paths retain the original audit scope without changing the 54-leaf matrices',()=>{
  const h=history();
  h.priceAdjustment={mode:'unadjusted',provider:'fixture'};
  const options={windows:1,testDays:8,horizons:[1,3],includeLinkedRules:true,includeQualityRules:true,includeSignalConfirmation:true};
  const r=runCompleteWorkbench({history:h,validatePublicRules:true,publicRuleAuditOptions:options});
  const audit=r.publicRuleForwardAudit,paths=r.finalEvaluation80.existingResearchPaths;
  assert.equal(audit.rules.length,10);
  const original=r.strategies.strategyRegistry.entries.map(x=>x.sourceId);
  assert.equal(original.length,54);
  assert.ok(audit.rules.every(x=>!original.includes(x.id)));
  assert.ok(paths,'actual audit IDs missing from the workbench coverage: '+audit.rules.map(x=>x.id).join(', '));
  assert.equal(paths.fairComparisonVerified,false);
  assert.equal(paths.canTrade,false);
  const pub=paths.publicAudit;
  assert.equal(pub.source,'fixture');
  assert.equal(pub.datasetFingerprint,r.finalEvaluation80.dataFingerprint);
  assert.deepEqual(pub.configuration,audit.configuration);
  assert.deepEqual(pub.folds,audit.folds.map(({statistics,...window})=>window));
  assert.deepEqual(pub.rules.map(x=>x.sourceId),audit.rules.map(x=>x.id));
  for(const row of pub.rules){
    const source=audit.rules.find(x=>x.id===row.sourceId);
    assert.equal(row.status,'audited');
    assert.deepEqual(row.byHorizon,source.byHorizon);
    assert.deepEqual(row.byMarketRegime,source.byMarketRegime);
    assert.deepEqual(row.inputDiagnostics,audit.ruleInputDiagnostics?.[source.id]??null);
  }
  const relative=pub.rules.find(x=>x.sourceId==='sector_market_relative20');
  assert.equal(relative.outcomeStatus,'unknown');
  assert.equal(relative.inputDiagnostics.unverifiedInputDays,8);
  assert.equal(relative.byHorizon[1].averageNetReturnPct,null);
  const trend=pub.rules.find(x=>x.sourceId==='linear_trend_quality20');
  assert.ok(trend.byHorizon[1].blocked['unverified-corporate-actions']>0);
  assert.equal(trend.byHorizon[1].modeled,0);
  assert.equal(trend.outcomeStatus,'unknown');
  assert.deepEqual(Object.keys(trend.byHorizon),['1','3']);
  assert.equal(pub.rules.filter(x=>x.ledgerRoute).length,1);
  const reversal=pub.rules.find(x=>x.sourceId==='rsv14_reversal_confirmation');
  assert.equal(reversal.alias,'quality:rsv14_reversal_confirmation');
  assert.equal(reversal.ledgerRoute.status,'not-run');
  assert.ok(original.includes('oversold'));
  assert.deepEqual(paths.adaptive.rules.map(x=>x.sourceId),['ma_cross','donchian_breakout','bollinger_reentry']);
  assert.equal(paths.adaptive.status,'not-run');
  const off=runCompleteWorkbench({history:h,publicRuleForwardAudit:audit,adaptive:{status:'audited'}});
  assert.deepEqual(off.finalEvaluation80.environmentMatrix80d,r.finalEvaluation80.environmentMatrix80d);
  assert.deepEqual(off.finalEvaluation80.historicalEvaluation80e,r.finalEvaluation80.historicalEvaluation80e);
  assert.equal(off.strategies.strategyRegistry.systems.length,4);
  assert.equal(off.finalEvaluation80.existingResearchPaths.adaptive.status,'not-run');
  assert.ok(off.finalEvaluation80.existingResearchPaths.publicAudit.rules.every(x=>x.status==='not-run'&&x.byHorizon===null));
});

test('existing research paths do not infer results from inactive switches or an unavailable audit',()=>{
  const h=history(),options={windows:1,testDays:5,horizons:[1],includeLinkedRules:true};
  const read=()=>runCompleteWorkbench({history:h,validatePublicRules:true,publicRuleAuditOptions:options})
    .finalEvaluation80.existingResearchPaths.publicAudit;
  const missing=read();
  assert.equal(missing.status,'unavailable');
  assert.equal(missing.rules.filter(x=>x.status==='unavailable').length,5);
  assert.ok(missing.rules.every(x=>x.byHorizon===null));
  h.priceAdjustment={mode:'unadjusted',provider:'fixture'};
  h.stocks[0].corporateActionsVerified=true;
  h.stocks[0].limitPct=10;
  options.includeLinkedRules=false;
  options.includeQualityRules=true;
  const enabled=read();
  assert.equal(enabled.rules.find(x=>x.sourceId==='linear_trend_quality20').outcomeStatus,'modeled');
  assert.equal(enabled.rules.filter(x=>x.status==='audited').length,5);
  assert.equal(enabled.rules.filter(x=>x.status==='not-run').length,5);
  assert.ok(enabled.rules.filter(x=>x.status==='not-run').every(x=>x.byMarketRegime===null));
});

test('51.a-d imports with identical declarations cannot authorize native rankings',()=>{
  const cells=['native:fourteen','native:bazi'].map(declaredKey=>({declaredKey,environment:'up',
    status:'observed',windowStart:'2026-04-01',windowEnd:'2026-04-20',benchmarkId:'000300',
    executionBasis:'next-open',dataFingerprint:'a'.repeat(64),sampleCount:2,metric:1}));
  const result=runCompleteWorkbench({history:history(),environmentMatrix:{environments:['up'],cells}});
  const matrix=result.finalEvaluation80.environmentMatrix80d;
  assert.equal(matrix.observedCells,2);
  assert.equal(matrix.rankingGate.up.declaredBasisMatches,true);
  assert.equal(matrix.rankingGate.up.rankingAllowed,false);
  assert.equal(matrix.rankingGate.up.allStrategiesCertified,false);
  assert.equal(matrix.rankingGate.up.reason,'caller-basis-not-verified-against-native-run');
});
