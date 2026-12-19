// 326 第 18 路 C6 STATE7+UI05 供数回归（2026-12-19）：
// STATE 无生产归档=隔离注入复跑+生产真值 missing 如实；
// UI05 无归档=全流程离线复跑，缺步 undecided 不填假 ready；
// 归档（合成记录模拟宿主注入，非真实证据）原件复验合格只到
// 候选，自报/fixture/串项/原反例全拒；转完整 0、签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  C6_STATE_UI05_IDS, C6_STATE_IDS,
  produceC6Item, produceC6StateUi05Evidence, c6ProducerStatus,
} from '../public/nova/muse-p3bc21-producer.mjs';
import { runStateInjection, STATE_STAGES }
  from '../public/nova/muse-p3bc15-isolated.mjs';

const NOW = Date.parse('2026-12-19T10:00:00Z');
const REV = 'rev-c6';
const DAY = '2026-12-18', CODE = '600000';

test('C6 范围：8=STATE01-06/08+UI05，STATE07 明确拒绝', () => {
  assert.deepEqual([...C6_STATE_UI05_IDS],
    ['STATE01', 'STATE02', 'STATE03', 'STATE04', 'STATE05',
     'STATE06', 'STATE08', 'UI05']);
  assert.equal(C6_STATE_IDS.length, 7);
  const r = produceC6Item('STATE07', { nowMs: NOW });
  assert.equal(r.state, 'invalid');
  assert.match(r.issues[0], /STATE07 不在内/);
  assert.equal(produceC6Item(null).state, 'invalid');
  assert.equal(produceC6Item('UI05', null).state, 'offline-undecided');
});

test('C6 空载荷：STATE7 隔离 ok+生产真值 missing，UI05 离线 undecided', () => {
  const r = produceC6StateUi05Evidence({ revision: REV, nowMs: NOW });
  assert.equal(r.ok, false);
  assert.deepEqual(r.counts, { total8: 8, localJudgable: 8,
    isolatedOk: 7, offlineReady: 0, offlineUndecided: 1,
    archiveCandidate: 0, invalid: 0, productionTruthMissing: 8,
    converted: 0 });
  assert.equal(r.formalSignoffDelta, 0);
  assert.equal(r.signoffAllowed, false);
  for (const row of r.rows.filter(x => x.id !== 'UI05')) {
    assert.equal(row.state, 'isolated-ok', row.id);
    assert.equal(row.productionTruth, 'missing', row.id);
    assert.equal(row.countsAsReal, false, row.id);
    assert.equal(row.readyForReview, false, row.id);
    assert.ok(row.externalBlocker, row.id);
    assert.equal(row.externalBlockerLifted, false, row.id);
    assert.deepEqual(row.trace.map(x => x.stage), [...STATE_STAGES]);
    assert.equal(row.crossCheck.unmet, true, row.id);
    assert.equal(row.crossCheck.closeoutReady, false, row.id);
  }
  const ui = r.rows.find(x => x.id === 'UI05');
  assert.equal(ui.state, 'offline-undecided');
  assert.equal(ui.payload.readySteps, 0);
  assert.equal(ui.payload.totalSteps, 7);
  assert.equal(ui.issues.length, 7);
  assert.equal(ui.session.scenariosOk, true);
  assert.deepEqual(ui.session.scenarios.map(s => s.scenario),
    ['ok', 'change-clears', 'late-response', 'cross-day']);
  assert.match(r.reason, /生产真值仍缺 8\/8/);
  assert.match(r.reason, /转完整 0\/8/);
  const st = c6ProducerStatus(r);
  assert.equal(st.total8, 8);
  assert.equal(st.counts.converted, 0);
});

// 合成全链载荷（模拟离线注入回包形状，非真实回包确认）
const bars70 = () => { const out = [];
  const t = Date.parse(DAY + 'T00:00:00Z');
  for (let i = 69; i >= 0; i--) {
    const d = new Date(t - i * 864e5).toISOString().slice(0, 10);
    const c = 10 + (69 - i) * 0.02;
    out.push({ date: d, open: c, high: c * 1.01, low: c * 0.99,
      close: c, volume: 1000000 });
  } return out; };
const fullUi05 = () => ({
  market: { dashboard: { indices: [{ name: '上证指数', price: 3400 }] } },
  poolPayload: { '/api/state': { snapshotDay: DAY,
      marketClock: { day: DAY } },
    '/api/quant-picks': { snapshotDay: DAY,
      candidates: [{ code: CODE, pattern: '箱体突破' }] } },
  role: 'view', code: CODE, day: DAY,
  klineRows: bars70(), klineCode: CODE,
  analyzePayload: { code: CODE, fourteenReview: { code: CODE,
    tradeDate: DAY, status: 'available',
    items: Array.from({ length: 14 }, (_, i) => ({ i: i + 1,
      name: '条件' + (i + 1), val: 2, threshold: 1, op: '>=',
      ok: true, at: DAY + 'T10:00:00+08:00' })) } },
  analyzeCode: CODE,
  strategy36Payload: {
    catalog: { strategies: Array.from({ length: 36 }, (_, i) =>
      ({ id: 'S' + (i + 1), name: '规则' + (i + 1) })) },
    result: { code: CODE, tradeDate: DAY,
      evaluations: Array.from({ length: 36 }, (_, i) =>
        ({ id: 'S' + (i + 1), name: '规则' + (i + 1),
          status: i < 3 ? 'research_candidate'
            : i < 30 ? 'not_matched'
            : i < 34 ? 'insufficient_data' : 'disabled',
          checks: [] })) } },
  strategy36Code: CODE, strategy36Date: DAY });

test('C6 UI05 离线复跑：全链齐备 offline-ready 仍非真实，缺步如实', () => {
  const r = produceC6Item('UI05',
    { nowMs: NOW, revision: REV, ui05Input: fullUi05() });
  assert.equal(r.state, 'offline-ready');
  assert.equal(r.payload.readySteps, 7);
  assert.equal(r.productionTruth, 'missing');
  assert.equal(r.countsAsReal, false);
  assert.equal(r.readyForReview, false);
  assert.deepEqual(r.issues, []);
  const partial = fullUi05(); partial.strategy36Payload = null;
  const p = produceC6Item('UI05',
    { nowMs: NOW, ui05Input: partial });
  assert.equal(p.state, 'offline-undecided');
  assert.ok(p.issues.some(s => s.startsWith('rules36 undecided')));
  assert.ok(p.issues.some(s => s.startsWith('kline-basis undecided')));
  const cross = fullUi05(); cross.klineCode = '000001';
  const c = produceC6Item('UI05', { nowMs: NOW, ui05Input: cross });
  assert.equal(c.state, 'offline-undecided');
  assert.ok(c.issues.some(s => s.startsWith('patterns undecided')));
});

const stateArchive = (id, mutate) => {
  const payload = structuredClone(
    runStateInjection(id, { nowMs: NOW }).payload);
  if (mutate) mutate(payload);
  return { id, provenance: 'fault-injection', capturedAt: NOW - 60000,
    revision: REV, data: payload };
};

test('C6 STATE 归档：原件复验合格只到候选，阻断不解除不认证', () => {
  const archive = C6_STATE_IDS.map(id => stateArchive(id));
  const r = produceC6StateUi05Evidence(
    { archive, revision: REV, nowMs: NOW });
  assert.equal(r.counts.archiveCandidate, 7);
  assert.equal(r.counts.productionTruthMissing, 1); // 只剩 UI05
  assert.equal(r.counts.converted, 0);
  for (const row of r.rows.filter(x => x.id !== 'UI05')) {
    assert.equal(row.state, 'archive-candidate', row.id);
    assert.equal(row.productionTruth, 'archive-claimed-unverified');
    assert.equal(row.provenanceAuthenticated, false, row.id);
    assert.equal(row.externalBlockerLifted, false, row.id);
    assert.equal(row.payload.stageCount, 7, row.id);
    assert.match(row.evidenceHash, /^[0-9a-f]{64}$/);
  }
});

test('C6 STATE 原反例归档全拒：假零/平均/冒充实时/自愈/复发/自报', () => {
  const cases = [
    ['STATE02', p => { p.displayedValue = 0; }],
    ['STATE04', p => { p.displayedValue = 10.85; }],
    ['STATE03', p => { p.labeledRealtime = true; }],
    ['STATE05', p => { p.trace[3].state = 'normal'; }],
    ['STATE08', p => { p.trace[6].state = 'offline'; }],
    ['STATE01', p => { p.trace = p.trace.slice(0, 2); }],
    ['STATE06', p => { p.httpStatus = 200; }],
  ];
  for (const [id, mutate] of cases) {
    const r = produceC6Item(id, { nowMs: NOW, revision: REV,
      archiveRecord: stateArchive(id, mutate) });
    assert.equal(r.state, 'invalid', id);
    assert.equal(r.readyForReview, false, id);
    assert.equal(r.productionTruth, 'missing', id);
  }
  for (const provenance of ['self-reported', 'fixture', 'real-return']) {
    const rec = { ...stateArchive('STATE01'), provenance };
    const r = produceC6Item('STATE01',
      { nowMs: NOW, revision: REV, archiveRecord: rec });
    assert.equal(r.state, 'invalid', provenance);
  }
  const stale = { ...stateArchive('STATE01'), revision: 'other' };
  assert.equal(produceC6Item('STATE01',
    { nowMs: NOW, revision: REV, archiveRecord: stale }).state,
    'invalid');
  const future = { ...stateArchive('STATE01'),
    capturedAt: NOW + 3600000 };
  assert.equal(produceC6Item('STATE01',
    { nowMs: NOW, revision: REV, archiveRecord: future }).state,
    'invalid');
  const wrongId = { ...stateArchive('STATE02'), id: 'STATE03' };
  assert.equal(produceC6Item('STATE03',
    { nowMs: NOW, revision: REV, archiveRecord: wrongId }).state,
    'invalid');
});

test('C6 UI05 归档：正式入口全链候选，缺步/串股/自报全拒', () => {
  const steps = ['market', 'pools', 'select', 'patterns', 'fourteen',
    'rules36', 'kline-basis'].map(step => ({ step, state: 'ready' }));
  const good = { id: 'UI05', provenance: 'formal-entry-replay',
    capturedAt: NOW - 60000, revision: REV,
    data: { code: CODE, day: DAY, steps } };
  const r = produceC6Item('UI05',
    { nowMs: NOW, revision: REV, archiveRecord: good });
  assert.equal(r.state, 'archive-candidate');
  assert.equal(r.payload.readySteps, 7);
  assert.equal(r.externalBlockerLifted, false);
  assert.equal(r.provenanceAuthenticated, false);
  const undecided = structuredClone(good);
  undecided.data.steps[5].state = 'undecided';
  assert.equal(produceC6Item('UI05', { nowMs: NOW, revision: REV,
    archiveRecord: undecided }).state, 'invalid');
  const cross = structuredClone(good);
  cross.data.steps[2].code = '000001';
  assert.equal(produceC6Item('UI05', { nowMs: NOW, revision: REV,
    archiveRecord: cross }).state, 'invalid');
  const self = { ...good, provenance: 'self-reported' };
  assert.equal(produceC6Item('UI05', { nowMs: NOW, revision: REV,
    archiveRecord: self }).state, 'invalid');
  const dup = produceC6StateUi05Evidence({ revision: REV, nowMs: NOW,
    archive: [good, good, { id: 'STATE07' }, null] });
  assert.equal(dup.counts.archiveCandidate, 1);
  assert.equal(dup.archiveIssues.length, 3);
  assert.equal(produceC6StateUi05Evidence(null).counts.total8, 8);
  assert.equal(produceC6StateUi05Evidence({ archive: 'x' })
    .archiveIssues.length, 1);
});
