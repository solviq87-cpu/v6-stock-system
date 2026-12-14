'use strict';
// Defect batch C: environment-matrix supportStatus alignment + fair-basis
// placeholder/collision counterexamples; ablation dead-chain wiring through
// the original workspace action dispatch and complete-workbench entry.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { declaredLeaves, buildStrategyRegistry, buildEnvironmentMatrix } =
  require('../src/core/strategy-registry-coverage');
const { evaluatePlaybooks } = require('../src/strategy/research-playbook-engine');
const { saveSettings, workspaceView } = require('../src/core/research-workspace');
const { runCompleteWorkbench } = require('../src/core/complete-workbench');

const BARS_ONLY = ['playbook:platform_breakout', 'playbook:trend_pullback', 'playbook:momentum_acceleration'];
const fair = { windowStart: '2026-01-01', windowEnd: '2026-06-30', benchmarkId: 'csi300-total-return-v1',
  executionBasis: 'next-open-cost-v1', dataFingerprint: 'a'.repeat(64), sampleCount: 120, metric: 0.01 };

test('registry: exactly the 3 bars-only playbooks are engine-wired, native wired stays 8', () => {
  const leaves = declaredLeaves();
  assert.deepEqual(leaves.filter(l => l.supportStatus === 'engine-wired').map(l => l.declaredKey), BARS_ONLY);
  assert.ok(leaves.filter(l => l.tier === 'playbook' && !BARS_ONLY.includes(l.declaredKey))
    .every(l => l.supportStatus === 'not-wired'));
  const r = buildStrategyRegistry();
  assert.equal(r.wiredLeafCount, 8); assert.equal(r.engineWiredLeafCount, 3);
  assert.equal(r.notWiredLeafCount, 43);
  assert.equal(r.wiredLeafCount + r.engineWiredLeafCount + r.notWiredLeafCount, r.declaredLeafCount);
  // Real engine really evaluates the 3 leaves from bars alone (no scores):
  // verdicts are candidate/not_matched, never insufficient_data.
  const bars = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    open: 10 + i * 0.1, high: 10.6 + i * 0.1, low: 9.6 + i * 0.1, close: 10.4 + i * 0.1, volume: 2000000 }));
  const out = evaluatePlaybooks({ code: '600001', bars });
  for (const key of BARS_ONLY) {
    const p = out.playbooks.find(x => 'playbook:' + x.id === key);
    assert.ok(['candidate', 'not_matched'].includes(p.status), key + ' ' + p.status);
  }
});

test('matrix: engine-wired leaf can be observed and rank on identical fair basis; not-wired still rejected', () => {
  const r = buildEnvironmentMatrix({ environments: ['up'], cells: [
    { declaredKey: 'native:fourteen', environment: 'up', status: 'observed', ...fair },
    { declaredKey: 'playbook:platform_breakout', environment: 'up', status: 'observed', ...fair },
    { declaredKey: 'playbook:low_vol_quality', environment: 'up', status: 'observed', ...fair },
  ] });
  assert.equal(r.observedCells, 2);
  assert.equal(r.rankingGate.up.rankingAllowed, true);
  assert.deepEqual(r.rankingGate.up.comparableGroups[0].sort(),
    ['native:fourteen', 'playbook:platform_breakout']);
  assert.ok(r.rejected.some(x => x.declaredKey === 'playbook:low_vol_quality' &&
    x.reasons.includes('not-wired-leaf-cannot-be-observed')));
  const missing = r.rows.find(x => x.declaredKey === 'playbook:trend_pullback');
  assert.equal(missing.cells.up.status, 'unknown-not-supplied');
  const unsupported = r.rows.find(x => x.declaredKey === 'playbook:low_vol_quality');
  assert.equal(unsupported.cells.up.status, 'unsupported-not-wired');
});

test('matrix fair gate: placeholder benchmark/execution on every leaf cannot manufacture comparability', () => {
  for (const patch of [{ benchmarkId: 'unknown' }, { benchmarkId: 'unknown-pending-qs' },
      { executionBasis: 'pending' }, { executionBasis: '待定' }, { dataFingerprint: 'placeholder' }]) {
    const r = buildEnvironmentMatrix({ environments: ['up'], cells: [
      { declaredKey: 'native:fourteen', environment: 'up', status: 'observed', ...fair, ...patch },
      { declaredKey: 'playbook:platform_breakout', environment: 'up', status: 'observed', ...fair, ...patch },
    ] });
    assert.equal(r.observedCells, 0, JSON.stringify(patch));
    assert.equal(r.rankingGate.up.rankingAllowed, false);
    assert.equal(r.rows.find(x => x.declaredKey === 'native:fourteen').cells.up.status, 'unknown-not-supplied');
    assert.ok(r.rejected.every(x => x.reasons.some(reason => reason.startsWith('observed-placeholder-'))));
  }
});

test('matrix fair gate: separator-crafted fields do not collide; invalid window dates rejected', () => {
  const r = buildEnvironmentMatrix({ environments: ['up'], cells: [
    { declaredKey: 'native:fourteen', environment: 'up', status: 'observed', ...fair,
      benchmarkId: 'bench|next-open', executionBasis: 'cost-v1' },
    { declaredKey: 'native:bazi', environment: 'up', status: 'observed', ...fair,
      benchmarkId: 'bench', executionBasis: 'next-open|cost-v1' },
    { declaredKey: 'playbook:trend_pullback', environment: 'up', status: 'observed', ...fair,
      windowStart: '2026-02-30' },
  ] });
  assert.equal(r.observedCells, 2);
  assert.equal(r.rankingGate.up.rankingAllowed, false);
  assert.ok(r.rejected.some(x => x.reasons.includes('window-date-invalid-windowStart')));
});

test('workspace actions: register + run ablation reachable, archived, consumed by workspaceView; no authority writes nothing', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-defect-c-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const registration = { experimentId: 'abl-c', kind: 'subcondition-ablation',
    hypothesis: { statement: 'drop volume gate changes pass set', falsification: 'pass set identical' },
    budget: { maxTrials: 1, maxInputRows: 120 } };
  // Fail-closed without writer authority: no registration, no driver spawn.
  assert.throws(() => saveSettings(root, { action: 'register-research-experiment', value: registration }),
    e => e.code === 'WORKSPACE_AUTHORIZATION');
  assert.throws(() => saveSettings(root, { action: 'run-ablation-experiment', value: { experimentId: 'abl-c' } }),
    e => e.code === 'WORKSPACE_AUTHORIZATION');
  assert.equal(workspaceView(root).experimentResults.registrations, 0);

  const beforeCommit = () => true;
  const reg = saveSettings(root, { action: 'register-research-experiment', value: registration }, { beforeCommit });
  assert.ok(/^[a-f0-9]{64}$/.test(reg.hash)); assert.ok(Number.isSafeInteger(reg.revision));
  const run = saveSettings(root, { action: 'run-ablation-experiment', value: { experimentId: 'abl-c' } }, { beforeCommit });
  assert.ok(/^[a-f0-9]{64}$/.test(run.hash)); assert.equal(run.trialNumber, 1);
  // Subcondition ablation is not with-vs-without data-kind removal: both
  // projections stay honest unknown, archived with the result.
  assert.equal(run.summary.dataKindContribution.status, 'unknown');
  assert.equal(run.summary.dataFactorIncrementalStudy.status, 'unknown');
  assert.equal(run.summary.dataFactorIncrementalStudy.independentContributionVerified, false);
  const view = workspaceView(root);
  assert.equal(view.experimentResults.results.length, 1);
  assert.equal(view.experimentResults.results[0].summary.dataFactorIncrementalStudy.status, 'unknown');
  // Budget still enforced through the action dispatch.
  assert.throws(() => saveSettings(root,
    { action: 'run-ablation-experiment', value: { experimentId: 'abl-c' } }, { beforeCommit }), /预算已耗尽/);
});

test('complete-workbench: incremental study unknown without paired arms, descriptive with valid paired originals', () => {
  const dates = Array.from({ length: 44 }, (_, i) => new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10));
  const history = { source: 'fixture', asOf: dates.at(-1),
    stocks: [{ code: '600001', bars: dates.map((date, i) => ({ date, open: 10 + i * .01,
      close: 10 + i * .01, high: 10.5 + i * .01, low: 9.5 + i * .01, volume: 100000 })) }] };
  const bare = runCompleteWorkbench({ history });
  const study = bare.finalEvaluation80.dataFactorIncrement80j.incrementalStudy;
  assert.equal(study.status, 'unknown');
  assert.equal(study.reason, 'paired-with-without-originals-not-supplied');
  assert.equal(bare.finalEvaluation80.historicalEvaluation80e.engineWiredLeafCount, 3);

  const fp = 'b'.repeat(64);
  const pair = (i, withValuePct, withoutValuePct) => ({ pairId: 'p' + i, symbol: String(600000 + i),
    signalDate: '2026-12-01', targetDate: '2026-12-08',
    outcomeKnownAt: Date.parse('2026-12-08T16:00:00+08:00'), receiptHash: fp, withValuePct, withoutValuePct });
  const arms = [{ dataKind: 'market-quote', scope: 'with-vs-without-data-kind',
    cohortFingerprint: fp, windowFingerprint: 'c'.repeat(64), costFingerprint: fp,
    horizonDays: 5, source: 'archive', pairs: [pair(1, 3, 2), pair(2, 4, 2)] }];
  const future=runCompleteWorkbench({history,dataKindArms:arms,dataKindQs:{minPairs:2}});
  assert.equal(future.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.status,'unknown');
  for(const p of arms[0].pairs)Object.assign(p,{signalDate:'2025-02-06',targetDate:'2025-02-13',
    outcomeKnownAt:Date.parse('2025-02-13T16:00:00+08:00')});
  const supplied = runCompleteWorkbench({ history, dataKindArms: arms, dataKindQs: { minPairs: 2 } });
  const s2 = supplied.finalEvaluation80.dataFactorIncrement80j.incrementalStudy;
  assert.equal(s2.status, 'descriptive-only');
  assert.equal(s2.independentContributionVerified, false);
  assert.equal(supplied.finalEvaluation80.dataFactorIncrement80j.incrementalStudySupply,
    'caller-supplied-paired-originals-not-source-authenticated');
});

test('workspace rejects direct draft registration and retains an under-budget ablation failure', t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-bounded-c-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const options={beforeCommit:()=>true};
 const registration={experimentId:'bounded-c',kind:'subcondition-ablation',
  hypothesis:{statement:'drop volume gate changes pass set',falsification:'pass set identical'},
  budget:{maxTrials:1,maxInputRows:10}};
 assert.throws(()=>saveSettings(root,{action:'register-research-experiment',
  value:{...registration,kind:'review-case-hypothesis'}},options),/adopt-hypothesis-draft/);
 assert.equal(workspaceView(root).experimentResults.registrations,0);
 const saved=saveSettings(root,{action:'register-research-experiment',value:registration},options);
 assert.equal(saved.revision,1);
 const run=()=>saveSettings(root,{action:'run-ablation-experiment',value:{experimentId:registration.experimentId}},options);
 assert.throws(run,/超出已登记输入预算/);
 assert.throws(run,/预算已耗尽/);
 const events=require('../src/core/research-workspace-store').readEvents(root);
 assert.equal(events.length,3);
 assert.match(events.at(-1).data.mode,/fail/);
});
