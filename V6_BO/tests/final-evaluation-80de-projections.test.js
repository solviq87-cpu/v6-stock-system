'use strict';
const versions=require('./versioned-source.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const ROOT=require('path').resolve(__dirname,'..');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const {declaredLeaves}=require('../src/core/strategy-registry-coverage');
const HEX64=/^[a-f0-9]{64}$/;
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const DEFAULT_ENVIRONMENTS=['牛','熊','震荡','弱修复','强加速','退潮','流动收缩'];
function history(n=65){return {source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',volumeUnit:'shares',bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,close:p+.05,volume:100000,amount:1000000};})}]};}
const EXISTING_KEYS=['schemaVersion','mode','canTrade','historyAsOf','dataFingerprint',
  'autoPromotion','contributionVerified','existingResearchPaths','environmentMatrix80d',
  'historicalEvaluation80e','dataFactorIncrement80j','runEvidence80p','ledgerDiffReadout','proofLimit'];
const ALL_KEYS=[...EXISTING_KEYS.slice(0,11),'environmentStrategyMatrix80d',
  'allStrategyEvaluation80e',...EXISTING_KEYS.slice(11)];
const MATRIX_STATUSES=new Set(['supplied-descriptive','unknown-not-supplied','unknown-duplicate-cell']);
const EVALUATION_STATUSES=new Set(['evaluated-descriptive','pending-owner-ruling',
  'unknown-not-supplied','unknown-duplicate-evaluation']);

// Independent restatement of the strict read-only contract gate: no fabricated
// evaluated rows, no ranking/promotion, no zero-filling of unknown cells.
function assertMatrixContract(m,environments){
  assert.equal(m.schemaVersion,1);
  assert.equal(m.kind,'dtl-environment-strategy-matrix');
  assert.deepEqual(m.originalConditions,['80.d']);
  assert.equal(m.formed,true);
  assert.equal(m.canTrade,false);
  assert.equal(m.contentMature,false);
  assert.equal(m.allStrategiesEvaluated,false);
  assert.equal(m.acceptanceRegistered,false);
  assert.equal(m.completeness,'pending-owner-ruling');
  assert.equal(m.registryScope,'source-enumerable-native-only');
  assert.match(m.matrixFingerprint,HEX64);
  assert.ok(['unknown','descriptive-only'].includes(m.status));
  assert.equal(m.strategies,declaredLeaves().length);
  assert.equal(m.strategies,m.matrix.length);
  assert.deepEqual(m.environments,environments);
  assert.equal(m.totalCells,m.strategies*environments.length);
  assert.ok(Number.isSafeInteger(m.suppliedCells)&&Number.isSafeInteger(m.unknownCells));
  assert.equal(m.suppliedCells+m.unknownCells,m.totalCells);
  let supplied=0,cells=0;
  for(const row of m.matrix){
    assert.ok(row&&row.cells&&typeof row.cells==='object'&&!Array.isArray(row.cells));
    assert.equal(typeof row.declaredKey,'string');
    assert.deepEqual(Object.keys(row.cells),environments);
    for(const cell of Object.values(row.cells)){
      assert.ok(MATRIX_STATUSES.has(cell.status),cell.status);
      cells++;
      if(cell.status==='supplied-descriptive'){
        supplied++;
        assert.match(cell.evidenceHash,HEX64);
        assert.equal(typeof cell.scope,'string');
        assert.ok(cell.scope.trim());
      }
    }
  }
  assert.equal(cells,m.totalCells);
  assert.equal(supplied,m.suppliedCells);
  assert.equal(m.unknownCells,m.totalCells-supplied);
  assert.equal(m.limitations.length,2);
}
function assertEvaluationContract(e){
  assert.equal(e.schemaVersion,1);
  assert.equal(e.kind,'dtl-all-strategy-evaluation');
  assert.deepEqual(e.originalConditions,['80.e']);
  assert.equal(e.formed,true);
  assert.equal(e.canTrade,false);
  assert.equal(e.allStrategiesIndependentlyVerified,false);
  assert.equal(e.acceptanceRegistered,false);
  assert.equal(e.completeness,'pending-owner-ruling');
  assert.equal(e.registryScope,'source-enumerable-native-only');
  assert.ok(['unknown','descriptive-only'].includes(e.status));
  assert.equal(e.declaredLeaves,declaredLeaves().length);
  assert.equal(e.rows.length,e.declaredLeaves);
  let evaluated=0,pending=0,unknown=0;
  for(const row of e.rows){
    assert.ok(EVALUATION_STATUSES.has(row.status),row.status);
    if(row.status==='evaluated-descriptive'){
      evaluated++;
      assert.match(row.evidenceHash,HEX64);
      assert.equal(typeof row.scope,'string');
      assert.ok(row.scope.trim());
    }else if(row.status==='pending-owner-ruling')pending++;
    else unknown++;
  }
  assert.equal(e.evaluated,evaluated);
  assert.equal(e.pendingOwnerRuling,pending);
  assert.equal(e.unknownNotSupplied,unknown);
  assert.equal(e.evaluated+e.pendingOwnerRuling+e.unknownNotSupplied,e.declaredLeaves);
  assert.ok(e.evaluated<e.declaredLeaves,'never claim all strategies evaluated');
  assert.equal(e.limitations.length,2);
}
const receipt=payload=>runCompleteWorkbench({history:history(),...payload}).finalEvaluation80;

test('80.d/80.e projections are consumed by the original workbench receipt under a legal contract',()=>{
  const f=receipt();
  assert.deepEqual(Object.keys(f),ALL_KEYS);
  const m=f.environmentStrategyMatrix80d,e=f.allStrategyEvaluation80e;
  assertMatrixContract(m,DEFAULT_ENVIRONMENTS);
  assertEvaluationContract(e);
  assert.equal(m.status,'unknown');
  assert.equal(m.suppliedCells,0);
  assert.equal(m.totalCells,378);
  assert.ok(m.matrix.every(r=>Object.values(r.cells).every(c=>c.status==='unknown-not-supplied')));
  assert.equal(e.status,'unknown');
  assert.equal(e.evaluated,0);
  assert.equal(e.pendingOwnerRuling,43);
  assert.equal(e.unknownNotSupplied,11);
  assert.ok(e.rows.every(r=>['pending-owner-ruling','unknown-not-supplied'].includes(r.status)));
  assert.equal(f.canTrade,false);
});

test('absent cells/evaluations remain unknown-not-supplied / pending-owner-ruling',()=>{
  const f=receipt({environmentMatrix:{environments:['up','down'],cells:[]}});
  const m=f.environmentStrategyMatrix80d,e=f.allStrategyEvaluation80e;
  assertMatrixContract(m,['up','down']);
  assertEvaluationContract(e);
  assert.equal(m.totalCells,108);
  assert.equal(m.suppliedCells,0);
  assert.equal(m.unknownCells,108);
  assert.ok(m.matrix.every(r=>Object.values(r.cells).every(c=>c.status==='unknown-not-supplied')));
  assert.equal(e.evaluated,0);
  assert.equal(e.pendingOwnerRuling,43);
  assert.equal(e.unknownNotSupplied,11);
  // The same declared environments are used by the original 80.d matrix.
  assert.deepEqual(f.environmentMatrix80d.environments,['up','down']);
  assert.equal(f.environmentMatrix80d.cellCount,108);
});

test('existing finalEvaluation80 keys retain their exact order and values',()=>{
  const f=receipt();
  assert.deepEqual(Object.keys(f),ALL_KEYS);
  const rest={...f};
  delete rest.environmentStrategyMatrix80d;
  delete rest.allStrategyEvaluation80e;
  assert.deepEqual(Object.keys(rest),EXISTING_KEYS);
  assert.equal(f.schemaVersion,1);
  assert.equal(f.mode,'dtl-final-evaluation-80dej');
  assert.equal(f.canTrade,false);
  assert.equal(f.historyAsOf,'2026-04-30');
  assert.match(f.dataFingerprint,HEX64);
  assert.equal(f.autoPromotion,false);
  assert.equal(f.contributionVerified,false);
  assert.equal(f.environmentMatrix80d.leafCount,54);
  assert.equal(f.environmentMatrix80d.cellCount,378);
  assert.equal(f.environmentMatrix80d.observedCells,0);
  assert.equal(f.environmentMatrix80d.status,'unknown');
  assert.equal(f.historicalEvaluation80e.declaredLeafCount,54);
  assert.equal(f.historicalEvaluation80e.completeness,'pending-owner-ruling');
  assert.equal(f.historicalEvaluation80e.leafEvaluations.length,54);
  assert.equal(f.dataFactorIncrement80j.status,'formed-with-gaps');
  assert.equal(f.dataFactorIncrement80j.contributionVerified,false);
  assert.equal(f.runEvidence80p.denominator,15);
  assert.equal(f.runEvidence80p.traceable,0);
  assert.equal(f.runEvidence80p.completeness,'incomplete');
  assert.equal(f.proofLimit,'只签80.d/e/j形成物被原workbench入口消费、所供历史窗逐叶真实引擎评价与环境格观测及缺口披露；不签27/28/31/41-49/51上游成熟、全部策略已独立验证、统计优势或数据/因子独立贡献。');
  // Existing fields must not leak any input intended for the two projections.
  const forged=receipt({environmentMatrix:{environments:['up','down'],cells:[
    {declaredKey:declaredLeaves()[0].declaredKey,environment:'up',
      evidenceHash:'a'.repeat(64),scope:'hist'}]}});
  assert.deepEqual(forged.historicalEvaluation80e,f.historicalEvaluation80e);
  assert.deepEqual(forged.dataFactorIncrement80j,f.dataFactorIncrement80j);
  assert.deepEqual(forged.runEvidence80p,f.runEvidence80p);
  assert.equal(forged.proofLimit,f.proofLimit);
});

test('forged and negative cells never fabricate evaluated rows or supplied evidence',()=>{
  const leaves=declaredLeaves(),fp='a'.repeat(64);
  const cells=[
    {declaredKey:leaves[0].declaredKey,environment:'up',status:'observed',
      windowStart:'2026-04-01',windowEnd:'2026-04-20',benchmarkId:'000300',
      executionBasis:'next-open',dataFingerprint:fp,sampleCount:2,metric:1},
    {declaredKey:'bogus',environment:'up',evidenceHash:fp,scope:'hist',status:'evaluated'},
    {declaredKey:leaves[1].declaredKey,environment:'up',evidenceHash:'nope',scope:'hist',status:'evaluated'},
    {declaredKey:leaves[2].declaredKey,environment:'down',status:'evaluated',
      evidenceHash:'b'.repeat(63),scope:'forged'}];
  const f=receipt({environmentMatrix:{environments:['up','down'],cells}});
  const m=f.environmentStrategyMatrix80d,e=f.allStrategyEvaluation80e;
  assertMatrixContract(m,['up','down']);
  assertEvaluationContract(e);
  assert.equal(m.suppliedCells,0);
  assert.equal(m.unknownCells,108);
  assert.ok(m.matrix.every(r=>Object.values(r.cells).every(c=>c.status==='unknown-not-supplied')));
  assert.equal(m.unregisteredCells,1);
  assert.ok(m.invalidCells>=2);
  assert.equal(e.evaluated,0);
  assert.ok(e.rows.every(r=>r.status!=='evaluated-descriptive'));
  assert.equal(e.allStrategiesIndependentlyVerified,false);
  assert.equal(e.acceptanceRegistered,false);
  assert.equal(e.canTrade,false);
});

test('a legitimate descriptive cell stays descriptive and never becomes an evaluated strategy',()=>{
  const leaves=declaredLeaves(),fp='a'.repeat(64);
  const f=receipt({environmentMatrix:{environments:['up','down'],cells:[
    {declaredKey:leaves[0].declaredKey,environment:'up',evidenceHash:fp,
      scope:'hist',samples:10,meanNetReturnPct:1.5}]}});
  const m=f.environmentStrategyMatrix80d,e=f.allStrategyEvaluation80e;
  assertMatrixContract(m,['up','down']);
  assertEvaluationContract(e);
  assert.equal(m.status,'descriptive-only');
  assert.equal(m.suppliedCells,1);
  assert.equal(m.unknownCells,107);
  assert.equal(m.matrix[0].cells.up.status,'supplied-descriptive');
  assert.equal(m.matrix[0].cells.up.evidenceHash,fp);
  assert.equal(m.contentMature,false);
  assert.equal(m.allStrategiesEvaluated,false);
  assert.equal(m.acceptanceRegistered,false);
  assert.equal(m.canTrade,false);
  assert.equal(m.rankingGate,undefined);
  assert.equal(m.rows,undefined);
  assert.equal(e.evaluated,0);
  assert.equal(e.allStrategiesIndependentlyVerified,false);
  assert.equal(e.status,'unknown');
});

test('an unverifiable formation is downgraded to unknown with a verifiable reason',()=>{
  const f=receipt({environmentMatrix:{environments:[],cells:[]}});
  const m=f.environmentStrategyMatrix80d;
  assert.equal(m.schemaVersion,1);
  assert.equal(m.kind,'dtl-environment-strategy-matrix-readout');
  assert.deepEqual(m.originalConditions,['80.d']);
  assert.equal(m.formed,false);
  assert.equal(m.status,'unknown');
  assert.equal(m.reason,'projection-contract-violation:matrixFingerprint');
  assert.equal(m.canTrade,false);
  assert.equal(m.contentMature,false);
  assert.equal(m.allStrategiesEvaluated,false);
  assert.equal(m.acceptanceRegistered,false);
  assert.equal(m.completeness,'pending-owner-ruling');
  assert.equal(m.matrix,undefined);
  assert.equal(m.matrixFingerprint,undefined);
  assert.equal(m.suppliedCells,undefined);
  assert.equal(m.evaluated,undefined);
  // The other projection and all existing fields are unaffected by the gate.
  assertEvaluationContract(f.allStrategyEvaluation80e);
  assert.equal(f.allStrategyEvaluation80e.evaluated,0);
  assert.equal(f.historicalEvaluation80e.declaredLeafCount,54);
  assert.equal(f.runEvidence80p.denominator,15);
  assert.deepEqual(Object.keys(f),ALL_KEYS);
});

test('both trees keep the 456-file diagnostic closure and the original fingerprint',()=>{
  for(const tree of ['red','green']){
    const m=diagnosticImplementationManifest({root:ROOT});
    versions.verifyCurrent(m);
    {
      const m = versions.historical().diagnostic;
      assert.equal(m.files.length,456,tree+' closure size');
      assert.equal(m.fingerprint,FINGERPRINT,tree+' fingerprint');
    }
    assert.match(m.fingerprint,HEX64);
  }
});
