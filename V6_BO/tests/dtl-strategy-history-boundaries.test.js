'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { runCompleteWorkbench } = require('../src/core/complete-workbench');
const { buildEnvironmentMatrix } = require('../src/core/strategy-registry-coverage');

function history() {
  const bars = Array.from({ length: 42 }, (_, i) => ({
    date: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10),
    open: 10 + i * 0.1,
    high: 10.3 + i * 0.1,
    low: 9.9 + i * 0.1,
    close: 10.1 + i * 0.1,
    volume: 10000,
    amount: 120000,
  }));
  return { source: 'fixture', asOf: bars.at(-1).date, stocks: [{ code: '600001', market: 'main', bars }] };
}
const report = (h, extra = {}) => runCompleteWorkbench({ history: h, ...extra }).finalEvaluation80;
const leaf = (r, key) => r.historicalEvaluation80e.leafEvaluations.find((x) => x.declaredKey === key);
const cell = (declaredKey) => ({
  declaredKey,
  environment: 'down',
  status: 'observed',
  sampleCount: 5,
  metric: 0,
  dataFingerprint: 'input-v1',
  windowStart: '2025-01-01',
  windowEnd: '2025-02-05',
  benchmarkId: 'cash',
  executionBasis: 'next-open',
});
const a = cell('native:fourteen'),
  b = cell('native:bazi');
const matrix = (cells) => buildEnvironmentMatrix({ environments: ['down'], cells });
test('51.a-d require a non-conflicting common basis and actual metric, including real zero', () => {
  assert.equal(matrix([a, b]).rankingGate.down.rankingAllowed, true);
  for (const patch of [
    { windowStart: '2025-01-03' },
    { windowEnd: '2025-02-06' },
    { benchmarkId: 'index' },
    { executionBasis: 'close' },
    { dataFingerprint: 'another' },
    { metric: null },
  ]) {
    assert.equal(
      matrix([a, { ...b, ...patch }]).rankingGate.down.rankingAllowed,
      false,
      JSON.stringify(patch),
    );
  }
  for (const duplicate of [
    { ...a, metric: 6 },
    { ...a, status: 'unknown' },
    { ...a, sampleCount: -1 },
  ]) {
    for (const cells of [
      [duplicate, a, b],
      [a, duplicate, b],
    ]) {
      const r = matrix(cells);
      assert.equal(r.rankingGate.down.rankingAllowed, false);
      assert.equal(r.observedCells, 1);
      assert.equal(r.rows.find((x) => x.declaredKey === a.declaredKey).cells.down.metric, null);
    }
  }
  const res = matrix([a, b, { ...b, declaredKey: 'playbook:platform_breakout', benchmarkId: 'index' }]);
  assert.equal(res.rankingGate.down.comparableGroups.length, 1);
  assert.equal(res.rankingGate.down.allDeclaredLeavesComparable, false);
  assert.equal(res.rankingGate.down.basisGroups.length, 2);
  assert.equal(res.rankingGate.down.basisGroups[0].leaves.length, 2);
});
test('27.a/31.b a current stock score cannot leak backwards into all historical playbooks', () => {
  const h = history();
  Object.assign(h.stocks[0], {
    lowVolatilityScore: 98,
    roeQualityScore: 87,
    leaderStrengthScore: 90,
    sectorHeatScore: 89,
  });
  const r = report(h);
  for (const k of ['playbook:low_vol_quality', 'playbook:leader_sector']) {
    const item = leaf(r, k);
    assert.equal(item.evaluated, 0);
    assert.equal(item.unknown, 42);
  }
});
function feature(code, date, value, unit) {
  const at = Date.parse(date + 'T15:00:00+08:00');
  return {
    code,
    source: 'isolated-contract',
    unit,
    value,
    evidenceId: code + '-' + date + '-' + value,
    observedAt: at,
    availableAt: at,
    recordedAt: at,
  };
}
test('31.b original research36 and score-based playbooks consume only dated evidence of this security', () => {
  const h = history(),
    date = h.stocks[0].bars[32].date;
  const fields = Object.fromEntries(
    ['ma5Over10', 'ma10Over20', 'closeOver20', 'leaderStrengthScore', 'sectorHeatScore'].map((k, i) => [
      k,
      feature('600001', date, i < 3 ? 1.1 + i * 0.1 : 85 + i, i < 3 ? 'ratio' : 'score'),
    ]),
  );
  const call = () => report(h, { evidenceByDate: { [date]: { 600001: fields } } });
  const r = call();
  for (const key of ['research36:ma_trend', 'playbook:leader_sector']) {
    assert.equal(leaf(r, key).pass, 1);
    assert.equal(leaf(r, key).unknown, 41);
  }
  fields.ma5Over10.recordedAt++;
  fields.sectorHeatScore.code = '600002';
  assert.equal(leaf(call(), 'research36:ma_trend').pass, 0);
  assert.equal(leaf(call(), 'playbook:leader_sector').pass, 0);
  fields.sectorHeatScore.code = '600001';
  fields.sectorHeatScore.retracted = true;
  assert.equal(leaf(call(), 'playbook:leader_sector').pass, 0);
  assert.throws(() => report(h, { evidenceByDate: { '2030-01-02': { 600001: fields } } }), /日期/);
  assert.throws(() => report(h, { evidenceByDate: { [date]: { 600002: fields } } }), /证券/);
});
test('explicitly late bars neither define a formation environment nor complete an H5 observation', () => {
  const h = history(),
    bars = h.stocks[0].bars;
  bars[30].recordedAt = Date.parse('2030-01-01T00:00:00Z');
  const r = report(h),
    m = r.environmentMatrix80d.observedEvidence;
  const row = m.rows.find((x) => x.declaredKey === 'playbook:momentum_acceleration');
  assert.equal(row.cells.up.evaluated, 4);
  assert.equal(leaf(r, row.declaredKey).evaluated, 4);
  assert.ok(
    m.rows.every((x) =>
      Object.values(x.cells).every((c) => c.pass === c.passH5n + c.immaturePass + c.unavailablePass),
    ),
  );
  assert.equal(r.historicalEvaluation80e.evidenceScope.environmentDays.unknown, 32);
});

test('an unavailable ledger cannot pass for a paper session or hide a conflicting receipt', () => {
  const h = history();
  const original = structuredClone(h);
  for (const field of ['recordedAt','receivedAt','availableAt','knownAt']) {
    const copy = structuredClone(h);
    copy.stocks[0].bars[30][field] = Date.now()+86400000;
    const view = runCompleteWorkbench({history:copy});
    assert.equal(view.backtest.status,'unavailable');
    assert.equal(view.paper.status,'unavailable');
    assert.equal(view.backtest.metrics,undefined);
    assert.equal(view.releaseEligible,false);
    assert.equal(view.unavailableRawBars,1);
    assert.equal(view.finalEvaluation80.autoPromotion,false);
  }
  const bad = structuredClone(h);
  bad.stocks[0].bars[30].quality = {receivedAt:Date.now()+86400000};
  assert.throws(()=>runCompleteWorkbench({history:bad}),/原始凭据/);
  assert.deepEqual(h,original);
  assert.ok(runCompleteWorkbench({history:h}).backtest.metrics);
});

test('51 workbench rejects both duplicates even when the conflicting row lies beyond history', () => {
  const h = history();
  for (const cells of [
    [a, b, { ...a, windowEnd: '2030-01-01' }],
    [{ ...a, windowEnd: '2030-01-01' }, a, b],
  ]) {
    const matrix = report(h, { environmentMatrix: { environments: ['down'], cells } }).environmentMatrix80d;
    assert.equal(matrix.observedCells, 1);
    assert.equal(matrix.rankingGate.down.rankingAllowed, false);
    assert.equal(matrix.rejectedCells.length, 2);
    assert.ok(matrix.rejectedCells.every((c) => c.reasons.includes('duplicate-cell')));
    assert.ok(
      matrix.rejectedCells.some((c) => c.reasons.includes('observed-window-not-bound-to-history-asof')),
    );
  }
});
test('31.b explicit conflicting field and signal-day aliases override any positive score', () => {
  const h = history(),
    date = h.stocks[0].bars[32].date;
  const fields = Object.fromEntries(
    ['ma5Over10', 'ma10Over20', 'closeOver20', 'leaderStrengthScore', 'sectorHeatScore'].map((k, i) => [
      k,
      feature('600001', date, i < 3 ? 1.1 + i * 0.1 : 85 + i, i < 3 ? 'ratio' : 'score'),
    ]),
  );
  for (const patch of [
    { date: '2025-03-01' },
    { tradeDate: '2025-02-01' },
    { field: 'different' },
    { knownAt: fields.ma5Over10.recordedAt + 1 },
    { revisedAt: fields.ma5Over10.recordedAt + 1 },
    { withdrawnAt: fields.ma5Over10.recordedAt - 1 },
    { expiredAt: fields.ma5Over10.recordedAt - 1 },
    { observedThrough: '2030-01-01' },
    { source: 'unknown' },
    { feedStatus: 'unavailable' },
  ]) {
    const input = Object.fromEntries(Object.entries(fields).map(([k, p]) => [k, { ...p, ...patch }]));
    const r = report(h, { evidenceByDate: { [date]: { 600001: input } } });
    assert.equal(leaf(r, 'research36:ma_trend').pass, 0, JSON.stringify(patch));
    assert.equal(leaf(r, 'playbook:leader_sector').pass, 0, JSON.stringify(patch));
  }
});

test('31.a/b explicit bar withdrawal and stale aliases break the native and playbook windows', () => {
  const { barVisibleAt } = require('../src/core/native-strategy-daily-runner');
  const h = history(),
    bar = h.stocks[0].bars[30];
  const t = Date.parse(bar.date + 'T15:00:00+08:00');
  for (const patch of [
    { withdrawn: true },
    { withdrawnAt: t },
    { invalidated: true },
    { stale: true },
    { expiredAt: t },
    { status: 'retracted' },
    { quality: { status: 'conflict' } },
    { expiresAt: t },
    { evidenceStatus: 'stale' },
    { observedThrough: h.stocks[0].bars[31].date },
  ]) {
    for (const simulated of [true, false]) {
      assert.equal(
        barVisibleAt({ ...bar, ...patch }, '600001', bar.date, simulated),
        false,
        JSON.stringify(patch),
      );
    }
  }
  const { runNativeDaily } = require('../src/core/native-strategy-daily-runner');
  const native = runNativeDaily(h);
  bar.withdrawn = true;
  // The full backtest refuses a withdrawn input. Check the original research
  // consumers separately to ensure their own window boundaries still hold.
  assert.throws(() => report(h), /历史行情冲突、失效或未闭合证据: 600001\/2025-01-31/);
  assert.throws(() => runNativeDaily(h), /历史行情冲突、失效或未闭合证据/);
  const evidence = require('../src/core/final-evaluation-evidence').buildFinalEvaluationEvidence(h, native);
  // Even a previously calculated native receipt cannot restore the withdrawn bar.
  assert.equal(evidence.leafEvaluations.find(x => x.declaredKey === 'playbook:momentum_acceleration').evaluated, 4);
  assert.equal(evidence.scope.environmentDays.unknown, 32);
});
