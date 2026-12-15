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
