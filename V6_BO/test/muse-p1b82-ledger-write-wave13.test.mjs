// wave13 · C2d 账本写链持久化（holdings FN022–032 + paper
// FN035–039 共 16 条）：逐条真执行+落盘、幂等重放/冲突、重启
// 恢复延续、FN032 incomplete 如实呈现、双实例分歧 fail-closed、
// 毒化快照拒绝。本地隔离证据，countsAsReal 恒 false，不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createP1b82Execution, createP1b82MemoryStorage }
  from '../public/nova/muse-p1b82-execution.mjs';
import { P1B_LEDGER_IDS, P1B_LEDGER_HOLDINGS_IDS,
  P1B_LEDGER_PAPER_IDS } from '../public/nova/muse-p1b-ledger-isolation.mjs';

const E = { accountId: 'acct-a', permissions: ['E'] };
const V = { accountId: 'acct-a', permissions: ['V'] };

test('C2d 账本面恰 holdings11+paper5=16', () => {
  assert.deepEqual([...P1B_LEDGER_HOLDINGS_IDS], ['FN022', 'FN023',
    'FN024', 'FN025', 'FN026', 'FN027', 'FN028', 'FN029', 'FN030',
    'FN031', 'FN032']);
  assert.deepEqual([...P1B_LEDGER_PAPER_IDS],
    ['FN035', 'FN036', 'FN037', 'FN038', 'FN039']);
  assert.equal(P1B_LEDGER_IDS.length, 16);
});

test('16 条逐条写链+幂等重放/冲突+重启恢复延续', () => {
  const storage = createP1b82MemoryStorage();
  const ex = createP1b82Execution({ storage });
  const receipts = new Map();
  let journal = 0;
  // 写一条：成功落盘→同键同载荷重放不追加→同键异载荷冲突拒绝
  const write = (id, payload, rev, state = 'executed-isolated') => {
    const key = `w13-${id}-${rev}`;
    const r = ex.dispatch(id,
      { payload, idempotencyKey: key, expectedRevision: rev }, E);
    assert.equal(r.state, state, `${id} ${JSON.stringify(r)}`);
    assert.equal(r.persisted, true, id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.signoffDelta, 0, id);
    journal++;
    assert.equal(ex.status().journalEntries, journal, id);
    const replay = ex.dispatch(id,
      { payload, idempotencyKey: key, expectedRevision: rev }, E);
    assert.equal(replay.replayed, true, id);
    assert.equal(replay.executionReceiptId, r.executionReceiptId, id);
    assert.equal(ex.status().journalEntries, journal, `${id} 重放不追加`);
    const conflict = ex.dispatch(id,
      { payload: { ...payload, __diff: 1 }, idempotencyKey: key,
        expectedRevision: rev }, E);
    assert.equal(conflict.error, 'idempotency-key-conflict', id);
    receipts.set(`${id}@${rev}`, r);
    return r;
  };

  // paper 未初始化 reset 拒绝不占键不入日志（同键初始化后可用）
  const early = ex.dispatch('FN035',
    { payload: {}, idempotencyKey: 'w13-FN035-early',
      expectedRevision: 0 }, E);
  assert.equal(early.state, 'rejected');
  assert.equal(ex.status().journalEntries, 0);

  // ---- holdings 11 条（revision 0→14）----
  write('FN022', { code: '600000', qty: 100, cost: 10 }, 0);
  write('FN023', { code: '600000', qty: 150 }, 1);
  write('FN027', { code: '600000', muted: true }, 2);
  write('FN022', { code: '000001', qty: 50, cost: 5 }, 3);
  const locked = write('FN029', { code: '000001' }, 4); // 快捷锁仓
  assert.equal(locked.result.holding.locked, true); // locked 不误杀
  write('FN028', { code: '000001', locked: false }, 5); // 解锁
  write('FN024', { code: '000001' }, 6);
  write('FN022', { code: '300750', qty: 10, cost: 200 }, 7);
  write('FN022', { code: '688001', qty: 10, cost: 50 }, 8);
  write('FN025', { codes: ['300750', '688001'] }, 9);
  write('FN030', { capital: 100000 }, 10);
  write('FN031', { cfg: { maxDrawdownPct: 10,
    maxSinglePositionPct: 50, maxTotalPositionPct: 90 } }, 11);
  // FN032 巡检 ok（150×11=1650，权重 1.65%）
  const patrolOk = ex.dispatch('FN032',
    { payload: { prices: { '600000': 11 } } }, E);
  assert.equal(patrolOk.state, 'patrol-isolated');
  assert.equal(patrolOk.result.status, 'ok');
  assert.equal(patrolOk.ok, true);
  assert.equal(patrolOk.persisted, true);
  journal++;
  // FN032 缺价 incomplete：如实呈现不误报 rejected（wave13 原反例）
  const patrolInc = ex.dispatch('FN032',
    { payload: { prices: {} } }, E);
  assert.equal(patrolInc.state, 'patrol-isolated',
    JSON.stringify(patrolInc));
  assert.equal(patrolInc.result.status, 'incomplete');
  assert.deepEqual(patrolInc.result.missingPrices, ['600000']);
  assert.equal(patrolInc.ok, false); // incomplete 不报正常
  assert.equal(patrolInc.persisted, true);
  journal++;
  assert.equal(ex.status().journalEntries, journal);
  write('FN026', {}, 12); // clear，capital/cfg 保留
  write('FN022', { code: '600000', qty: 100, cost: 10 }, 13);

  // ---- paper 5 条（独立 revision 0→5，不受 holdings 干扰）----
  write('FN036', { initial: 50000 }, 0);
  write('FN038', { ledgerPositions: [{ code: '600000', qty: 100,
      cost: 10 }], cash: 49000,
    trades: [
      { tradeId: 't-phantom', code: '600000', side: 'buy', qty: 100,
        price: 10, phantom: true },
      { tradeId: 't-suspect', code: '000001', side: 'sell', qty: 10,
        price: 5, settled: false }] }, 1);
  const arch = write('FN039', {}, 2);
  assert.equal(arch.result.archived, 1);
  assert.deepEqual(arch.result.suspects, ['t-suspect']); // 不删证据
  const keep = write('FN037', { initial: 60000 }, 3);
  assert.equal(keep.result.paper.cash, 59000);
  assert.equal(keep.result.paper.equityAtCost, 60000); // 恒等不破
  const reset = ex.dispatch('FN035',
    { payload: {}, idempotencyKey: 'w13-FN035-early',
      expectedRevision: 4 }, E); // 早先拒绝未占键
  assert.equal(reset.state, 'executed-isolated', reset.error);
  assert.equal(reset.result.paper.cash, 60000);
  assert.equal(reset.result.archivedRetained, 1);
  journal++;
  receipts.set('FN035@4', reset);
  assert.equal(ex.status().journalEntries, journal);
  assert.equal(ex.status().byGroup.ledgerRoute28, journal);

  // ---- 重启恢复：新实例同 storage 重放重建 ----
  const ex2 = createP1b82Execution({ storage });
  assert.equal(ex2.status().state, 'ready');
  assert.equal(ex2.status().journalEntries, journal);
  assert.equal(ex2.snapshot(V).error, 'permission-denied');
  const snap = ex2.snapshot(E);
  assert.equal(snap.ok, true);
  assert.equal(snap.ledger.holdings.revision, 14);
  assert.deepEqual(snap.ledger.holdings.rows,
    [{ code: '600000', qty: 100, cost: 10, muted: false,
      locked: false }]);
  assert.equal(snap.ledger.holdings.capital, 100000);
  assert.equal(snap.ledger.holdings.cfg.maxDrawdownPct, 10);
  assert.equal(snap.ledger.paper.revision, 5);
  assert.equal(snap.ledger.paper.initial, 60000);
  assert.equal(snap.ledger.paper.cash, 60000);
  assert.equal(snap.ledger.paper.archivedTrades.length, 1);
  // 旧收据回读 + 跨账号 not-found
  const first = receipts.get('FN022@0');
  assert.equal(ex2.readback(first.executionReceiptId, V).error, 'permission-denied');
  assert.equal(ex2.readback(first.executionReceiptId, E).readback,
    true);
  assert.equal(ex2.readback(patrolInc.executionReceiptId, E)
    .result.status, 'incomplete'); // incomplete 收据重启后可回读
  assert.equal(ex2.readback(first.executionReceiptId,
    { accountId: 'acct-b', permissions: ['E'] }).error,
    'receipt-not-found');
  // 重启后同键重放不重复执行（持仓不翻倍）
  const again = ex2.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'w13-FN022-13', expectedRevision: 13 }, E);
  assert.equal(again.replayed, true);
  assert.equal(ex2.snapshot(E).ledger.holdings.rows[0].qty, 100);
  // revision 延续：过期拒绝、当前 revision 可写
  assert.equal(ex2.dispatch('FN023',
    { payload: { code: '600000', qty: 200 },
      idempotencyKey: 'w13-after-restart', expectedRevision: 13 }, E)
    .state, 'rejected');
  const cont = ex2.dispatch('FN023',
    { payload: { code: '600000', qty: 200 },
      idempotencyKey: 'w13-after-restart', expectedRevision: 14 }, E);
  assert.equal(cont.state, 'executed-isolated', cont.error);
  // 再重启一次仍延续
  const ex3 = createP1b82Execution({ storage });
  assert.equal(ex3.snapshot(E).ledger.holdings.rows[0].qty, 200);
  assert.equal(ex3.snapshot(E).ledger.holdings.revision, 15);
});

test('双实例同 storage：过期实例账本写 fail-closed 不覆盖丢账', () => {
  const storage = createP1b82MemoryStorage();
  const x1 = createP1b82Execution({ storage });
  const x2 = createP1b82Execution({ storage });
  assert.equal(x1.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'k1', expectedRevision: 0 }, E).state,
    'executed-isolated');
  // x2 状态已过期：写拒绝且不覆盖 x1 已落盘账
  const stale = x2.dispatch('FN022',
    { payload: { code: '000001', qty: 50, cost: 5 },
      idempotencyKey: 'k2', expectedRevision: 0 }, E);
  assert.equal(stale.state, 'rejected');
  assert.equal(stale.error, 'execution-journal-diverged');
  assert.equal(stale.persisted, false);
  // 过期实例快照同样拒绝，不回显过期账面
  assert.equal(x2.snapshot(E).error,
    'persistence-failed-instance-poisoned');
  // 重启只见 x1 的账，未丢、未被覆盖
  const x3 = createP1b82Execution({ storage });
  assert.deepEqual(x3.snapshot(E).ledger.holdings.rows.map(r => r.code),
    ['600000']);
  assert.equal(x3.status().journalEntries, 1);
  // 以存储重建后可正常续写
  assert.equal(x3.dispatch('FN022',
    { payload: { code: '000001', qty: 50, cost: 5 },
      idempotencyKey: 'k2', expectedRevision: 1 }, E).state,
    'executed-isolated');
});

test('落盘失败毒化：snapshot 不回显未落盘持仓', () => {
  const failing = { getItem: () => null,
    setItem: () => { throw new Error('quota'); },
    removeItem: () => {} };
  const ex = createP1b82Execution({ storage: failing });
  const r = ex.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'k', expectedRevision: 0 }, E);
  assert.equal(r.error, 'persistence-write-failed');
  const snap = ex.snapshot(E);
  assert.equal(snap.ok, false);
  assert.equal(snap.error, 'persistence-failed-instance-poisoned');
  assert.equal(snap.ledger, undefined);
});
