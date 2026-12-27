// 326 波次 12 路 · C2c research handler16 经 p1b82 执行层真执行+回读
// 专项（合成载荷，零真实 POST）：16 条逐条 dispatch 落盘、readback
// 核心全等、同键重放不重复执行、重启重放恢复、逐条反例拒绝且
// 不入日志不占键。countsAsReal 恒 false，不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B82_HANDLER16_IDS, createP1b82Execution,
  createP1b82MemoryStorage } from '../public/nova/muse-p1b82-execution.mjs';
import { RESEARCH16_IDS, research16Contract }
  from '../public/nova/muse-p1b-research16-idem-readback.mjs';

const E = { accountId: 'acct-a', permissions: ['E'] };
const V = { accountId: 'acct-a', permissions: ['V'] };
const PAYLOAD = {
  FN095: { datasetId: 'ds1', window: { from: '2026-01-01', to: '2026-06-30' } },
  FN096: { datasetId: 'ds1', window: { from: '2026-01-01', to: '2026-06-30' } },
  FN099: { datasetId: 'ds1', window: { from: '2026-01-01', to: '2026-06-30' } },
  FN103: { rows: [{ code: '600000', pct: 1.2 }] },
  FN104: { rows: [{ code: '600000', equity: 100 }] },
  FN106: { cash: 40, marketValue: 60, equity: 100 },
  FN109: { cash: 40, marketValue: 60, equity: 100 },
  FN111: { rows: [{ regime: 'range', from: '2026-01-01' }] },
  FN113: { marketCodes: ['600000', '000001'],
    candidateCodes: ['600000', '300750'] },
  FN116: { rows: [{ code: '600000', tradeDate: '2026-06-30' }] },
  FN117: { rows: [{ code: '600000', qty: 100 }] },
  FN090: { rows: [{ code: '600000', rule: 'r1' }] },
  FN115: { rows: [{ system: 'native', score: 1 },
    { system: 'reference', score: 2 }] },
  FN110: { from: '2026-01-01', to: '2026-06-30' },
  // 部分阶段（stagesComplete:false）是本波修复的原反例：
  // 此前 result.complete=false 被信封真源误判，委托已执行却
  // 不入日志，重启重放序号不一致致日志 corrupt。
  FN114: { stages: ['market', 'scan', 'judgement'] },
  FN107: { code: '600000',
    bars: [{ open: 10, high: 11, low: 9, close: 10.5, volume: 1000 }] },
};
// 逐条反例：语义无效载荷必须拒绝（非贴标放行）。
const BAD = {
  FN095: { datasetId: 'ds1', window: { from: '2026-02-30', to: '2026-06-30' } },
  FN096: { datasetId: 'ds1', window: { from: 'not-a-date', to: 'zzz' } },
  FN099: { window: { from: '2026-01-01', to: '2026-06-30' } },
  FN103: { rows: [{}] },
  FN104: { rows: [{ code: '600000' }] },
  FN106: { cash: 1, marketValue: 1, equity: 99 },
  FN109: { cash: 1, marketValue: 1, equity: 99 },
  FN111: { rows: [{ regime: 'range', from: '2026-13-01' }] },
  FN113: { marketCodes: [], candidateCodes: [] },
  FN116: { rows: [{ code: '600000', tradeDate: '30/06/2026' }] },
  FN117: { rows: [{ qty: 100 }] },
  FN090: { rows: [{ code: '600000' }] },
  FN115: { rows: [{ system: 'native', score: 1 }] },
  FN110: { from: 'zzz', to: 'zzz2' },
  FN114: { stages: [] },
  FN107: { code: '600000',
    bars: [{ open: 10, high: 11, low: 9, close: 10.5, volume: -1 }] },
};

test('C2c 恰 16 且与 RESEARCH16_IDS 同序同集', () => {
  assert.equal(P1B82_HANDLER16_IDS.length, 16);
  assert.deepEqual([...P1B82_HANDLER16_IDS], [...RESEARCH16_IDS]);
  assert.deepEqual(Object.keys(PAYLOAD).sort(),
    [...RESEARCH16_IDS].sort());
  assert.deepEqual(Object.keys(BAD).sort(), [...RESEARCH16_IDS].sort());
});

test('16 条逐条真执行+落盘+回读核心全等+同键重放不重复', () => {
  const storage = createP1b82MemoryStorage();
  const ex = createP1b82Execution({ storage });
  const receipts = {};
  RESEARCH16_IDS.forEach((id, i) => {
    const r = ex.dispatch(id,
      { payload: PAYLOAD[id], idempotencyKey: `k-${id}` }, E);
    assert.equal(r.state, 'executed-isolated', `${id}:${r.error}`);
    assert.equal(r.ok, true, id);
    assert.equal(r.executed, true, id);
    assert.equal(r.persisted, true, id);
    assert.equal(r.group, 'handler16', id);
    assert.equal(r.journalSeq, i + 1, id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.proof, 'local-persisted-isolated', id);
    assert.equal(r.signoffDelta, 0, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.equal(r.route, research16Contract(id).route, id);
    receipts[id] = r;
    assert.equal(ex.readback(r.executionReceiptId, V).error, 'permission-denied');
    const back = ex.readback(r.executionReceiptId, E);
    assert.equal(back.readback, true, id);
    assert.equal(back.executed, false, id);
    assert.deepEqual(back.result, r.result, id);
    assert.equal(back.receiptId, r.receiptId, id);
    assert.equal(back.receiptHash, r.receiptHash, id);
  });
  assert.equal(receipts.FN114.result.stagesComplete, false);
  assert.equal(receipts.FN114.result.stageCount, 3);
  assert.deepEqual(receipts.FN113.result.intersection, ['600000']);
  assert.equal(ex.status().journalEntries, 16);
  assert.deepEqual(ex.status().byGroup,
    { research38: 0, handler16: 16, ledgerRoute28: 0 });
  // 同键同载荷重放原收据，不追加日志、不重执行
  for (const id of RESEARCH16_IDS) {
    const r = ex.dispatch(id,
      { payload: PAYLOAD[id], idempotencyKey: `k-${id}` }, E);
    assert.equal(r.replayed, true, id);
    assert.equal(r.executed, false, id);
    assert.equal(r.executionReceiptId,
      receipts[id].executionReceiptId, id);
  }
  assert.equal(ex.status().journalEntries, 16);
  // 同键异载荷冲突拒绝
  const conflict = ex.dispatch('FN113',
    { payload: { marketCodes: ['000001'], candidateCodes: ['000001'] },
      idempotencyKey: 'k-FN113' }, E);
  assert.equal(conflict.state, 'rejected');
  assert.equal(conflict.error, 'idempotency-key-conflict');
  assert.equal(ex.status().journalEntries, 16);
  const snap = ex.snapshot(E);
  assert.equal(snap.research16.receiptCount, 16);
  assert.equal(Object.keys(snap.research16.byHandler).length, 16);
});

test('重启恢复：16 条日志重放重建不 corrupt，回读/幂等延续', () => {
  const storage = createP1b82MemoryStorage();
  const ex1 = createP1b82Execution({ storage });
  const receipts = {};
  for (const id of RESEARCH16_IDS)
    receipts[id] = ex1.dispatch(id,
      { payload: PAYLOAD[id], idempotencyKey: `k-${id}` }, E);
  const ex2 = createP1b82Execution({ storage });
  assert.equal(ex2.status().state, 'ready');
  assert.equal(ex2.status().journalEntries, 16);
  for (const id of RESEARCH16_IDS) {
    const back = ex2.readback(receipts[id].executionReceiptId, E);
    assert.equal(back.readback, true, id);
    assert.deepEqual(back.result, receipts[id].result, id);
    const again = ex2.dispatch(id,
      { payload: PAYLOAD[id], idempotencyKey: `k-${id}` }, E);
    assert.equal(again.replayed, true, id);
  }
  assert.equal(ex2.status().journalEntries, 16);
  // 跨账号回读与不存在同报，不泄露存在性
  assert.equal(ex2.readback(receipts.FN095.executionReceiptId,
    { accountId: 'acct-b', permissions: ['E'] }).error,
    'receipt-not-found');
});

test('16 条逐条反例拒绝：不入日志、不占键，修正后同键可执行', () => {
  const ex = createP1b82Execution(
    { storage: createP1b82MemoryStorage() });
  for (const id of RESEARCH16_IDS) {
    const bad = ex.dispatch(id,
      { payload: BAD[id], idempotencyKey: `bad-${id}` }, E);
    assert.equal(bad.state, 'rejected', `${id}:${bad.state}`);
    assert.equal(bad.ok, false, id);
    assert.equal(bad.persisted, false, id);
    assert.equal(bad.countsAsReal, false, id);
  }
  assert.equal(ex.status().journalEntries, 0);
  for (const id of RESEARCH16_IDS) {
    const fixed = ex.dispatch(id,
      { payload: PAYLOAD[id], idempotencyKey: `bad-${id}` }, E);
    assert.equal(fixed.state, 'executed-isolated', `${id}:${fixed.error}`);
  }
  assert.equal(ex.status().journalEntries, 16);
});

test('权限/缺键/空载荷如实拒绝，不贴标冒充执行', () => {
  const ex = createP1b82Execution(
    { storage: createP1b82MemoryStorage() });
  for (const id of RESEARCH16_IDS) {
    assert.equal(ex.dispatch(id,
      { payload: PAYLOAD[id], idempotencyKey: `v-${id}` }, V).state,
      'rejected', id);
    assert.equal(ex.dispatch(id, { payload: PAYLOAD[id] }, E).error,
      'idempotency-key-required', id);
    assert.equal(ex.dispatch(id,
      { payload: {}, idempotencyKey: `e-${id}` }, E).state,
      'rejected', id);
  }
  assert.equal(ex.status().journalEntries, 0);
});
