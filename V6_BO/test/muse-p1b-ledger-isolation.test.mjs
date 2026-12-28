// 任务7 P1-B 持仓 FN022-032 + 模拟 FN035-039 账本隔离闭环专项
// （合成数据，只验隔离逻辑；原反例复跑：通用映射/浅层状态机缺陷）
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B_LEDGER_IDS, P1B_LEDGER_HOLDINGS_IDS,
  P1B_LEDGER_PAPER_IDS, p1bLedgerContract, computeHoldingsRisk,
  createP1bLedgerIsolation }
  from '../public/nova/muse-p1b-ledger-isolation.mjs';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';

const E = { accountId: 'acct-a', permissions: ['E'] };
const V = { accountId: 'acct-a', permissions: ['V'] };
let seq = 0;
// 便捷写：自动带当前 revision（从快照读）与唯一幂等键
function writer(backend, ctx = E) {
  return (id, payload, extra = {}) => {
    const c = p1bLedgerContract(id);
    const snap = backend.snapshot(ctx);
    return backend.dispatch(id, { method: 'POST', route: c.route,
      action: c.titleAction, payload,
      idempotencyKey: `k-${++seq}`,
      expectedRevision: snap[c.ledger].revision, ...extra }, ctx);
  };
}

test('注册表恰 16=11+5、唯一、标题动作与 C329 真源逐条一致', () => {
  assert.equal(P1B_LEDGER_HOLDINGS_IDS.length, 11);
  assert.equal(P1B_LEDGER_PAPER_IDS.length, 5);
  assert.equal(P1B_LEDGER_IDS.length, 16);
  assert.equal(new Set(P1B_LEDGER_IDS).size, 16);
  const byId = new Map(C329_BINDINGS.map(b => [b.id, b.title]));
  for (const id of P1B_LEDGER_IDS) {
    const c = p1bLedgerContract(id);
    assert.ok(byId.get(id)?.startsWith(`${c.titleAction} ·`),
      `${id} ${byId.get(id)}`);
    assert.ok(byId.get(id).endsWith(`POST ${c.route}`), id);
  }
  assert.equal(p1bLedgerContract('FN033'), null);
  assert.equal(p1bLedgerContract('FN040'), null);
});

test('持仓全闭环：add/update/mute/lock/capital/cfg/check/removeMany/clear', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  let r = w('FN030', { capital: 100000 });
  assert.equal(r.state, 'executed-isolated');
  r = w('FN022', { code: '600000', qty: 1000, cost: 10 });
  assert.equal(r.result.holding.qty, 1000);
  assert.equal(r.result.overCapitalByCost, false);
  w('FN022', { code: '000001', qty: 500, cost: 12.345 }); // ETF 毫元价
  r = w('FN023', { code: '600000', qty: 1200 });
  assert.equal(r.result.holding.cost, 10); // 未改字段保留
  r = w('FN031', { cfg: { maxDrawdownPct: 10,
    maxSinglePositionPct: 20, maxTotalPositionPct: 50 } });
  assert.deepEqual(r.result.missingThresholds, []);
  // 巡检：600000 跌 20% 触发回撤+单仓超限，000001 正常
  r = w('FN032', { prices: { '600000': 8, '000001': 13 } });
  assert.equal(r.state, 'patrol-isolated');
  assert.equal(r.result.status, 'alerts');
  assert.equal(r.result.notifySent, false);
  const kinds = r.result.alerts.map(a => a.kind).sort();
  assert.deepEqual(kinds, ['drawdown']); // 单仓 9600/100000=9.6% 未超
  assert.equal(r.result.risk.totalMarketValue, 9600 + 6500);
  // 静默后回撤告警被抑制且计数可见，状态转 ok
  w('FN027', { code: '600000', muted: true });
  r = w('FN032', { prices: { '600000': 8, '000001': 13 } });
  assert.equal(r.result.status, 'ok');
  assert.equal(r.result.suppressedByMute, 1);
  // 锁定仓不可删/批量删/清空，解锁后可删
  w('FN029', { code: '000001' });
  assert.equal(w('FN024', { code: '000001' }).error, 'holding-locked');
  assert.equal(w('FN025', { codes: ['600000', '000001'] }).error,
    'holding-locked');
  assert.equal(w('FN026', {}).error, 'holding-locked');
  assert.equal(b.snapshot(E).holdings.rows.length, 2); // 原子：未半删
  w('FN028', { code: '000001', locked: false });
  r = w('FN025', { codes: ['600000', '000001'] });
  assert.deepEqual(r.result.removed, ['600000', '000001']);
  // clear 保留 capital/cfg 并显式回读
  w('FN022', { code: '600000', qty: 100, cost: 10 });
  r = w('FN026', {});
  assert.equal(r.result.cleared, 1);
  assert.equal(r.result.capitalRetained, 100000);
  assert.equal(r.result.cfgRetained.maxDrawdownPct, 10);
  assert.equal(b.verifyAudit(E).holdings.ok, true);
});

test('持仓反例：浮点股数/亚分/重复/僵尸仓/no-op 不 bump/未知 cfg', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  assert.equal(w('FN022', { code: '600000', qty: 100.5, cost: 10 })
    .error, 'qty-not-positive-integer');
  assert.equal(w('FN022', { code: '600000', qty: 0, cost: 10 })
    .error, 'qty-not-positive-integer');
  assert.equal(w('FN022', { code: '60000', qty: 100, cost: 10 })
    .error, 'code6-required');
  assert.equal(w('FN022', { code: '600000', qty: 100, cost: 10.0001 })
    .error, 'cost-invalid');
  w('FN022', { code: '600000', qty: 100, cost: 10 });
  assert.equal(w('FN022', { code: '600000', qty: 100, cost: 10 })
    .error, 'holding-exists');
  assert.equal(w('FN030', { capital: 100.001 }).error,
    'capital-invalid'); // 亚分不四舍五入
  assert.equal(w('FN031', { cfg: { foo: 1 } }).error,
    'cfg-unknown-key:foo');
  assert.equal(w('FN031', { cfg: { maxDrawdownPct: 101 } }).error,
    'cfg-out-of-range:maxDrawdownPct');
  assert.equal(w('FN023', { code: '600000' }).error,
    'nothing-to-update');
  // no-op：revision 与审计不变
  const before = b.snapshot(E).holdings;
  const r = w('FN023', { code: '600000', qty: 100, cost: 10 });
  assert.equal(r.state, 'unchanged-isolated');
  const after = b.snapshot(E).holdings;
  assert.equal(after.revision, before.revision);
  assert.equal(after.auditLength, before.auditLength);
  assert.equal(w('FN027', { code: '600000', muted: 'yes' }).error,
    'muted-not-boolean');
  assert.equal(w('FN029', { code: '600000', locked: false }).error,
    'lock-shortcut-lock-only');
  assert.equal(w('FN025', { codes: ['600000', '600000'] }).error,
    'codes-duplicated');
  // update qty=0 移除不留僵尸
  const r2 = w('FN023', { code: '600000', qty: 0 });
  assert.equal(r2.result.viaQtyZero, true);
  assert.equal(b.snapshot(E).holdings.rows.length, 0);
  // 空 clear 为 no-op
  assert.equal(w('FN026', {}).state, 'unchanged-isolated');
});

test('巡检诚实性：缺价/缺资金/缺阈值恒 incomplete，绝不报 ok', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  w('FN022', { code: '600000', qty: 100, cost: 10 });
  let r = w('FN032', { prices: {} });
  assert.equal(r.result.status, 'incomplete');
  assert.deepEqual(r.result.missingPrices, ['600000']);
  assert.equal(r.result.risk.totalMarketValue, null); // 缺价不显零
  r = w('FN032', { prices: { '600000': 11 } });
  assert.equal(r.result.status, 'incomplete'); // 缺 capital+阈值
  assert.ok(r.result.alerts.some(a => a.kind === 'capital-missing'));
  assert.equal(r.result.missingThresholds.length, 3);
  assert.equal(w('FN032', { prices: { '600000': -1 } }).error,
    'price-invalid:600000');
  // 巡检不 bump revision
  const rev = b.snapshot(E).holdings.revision;
  w('FN032', { prices: { '600000': 11 } });
  assert.equal(b.snapshot(E).holdings.revision, rev);
});

test('模拟盘闭环：setInitial/repair 双向 diff/setInitialKeep 恒等/归档/reset', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  // 未初始化：reset/repair/keep/archive 全拒，不冒充执行
  assert.equal(w('FN035', {}).error, 'paper-not-initialized');
  assert.equal(w('FN037', { initial: 50000 }).error,
    'paper-not-initialized');
  assert.equal(w('FN038', { ledgerPositions: [] }).error,
    'paper-not-initialized');
  assert.equal(w('FN039', {}).error, 'paper-not-initialized');
  let r = w('FN036', { initial: 100000 });
  assert.equal(r.result.paper.cash, 100000);
  assert.equal(r.result.paper.equityAtCost, 100000);
  // repair 导入持仓+现金+交易账
  r = w('FN038', { cash: 80000,
    ledgerPositions: [{ code: '600000', qty: 1000, cost: 10 },
      { code: '000001', qty: 500, cost: 20 }],
    trades: [
      { tradeId: 't1', code: '600000', side: 'buy', qty: 1000,
        price: 10, settled: true },
      { tradeId: 't2', code: '999999', side: 'buy', qty: 100,
        price: 1, settled: false, phantom: true },
      { tradeId: 't3', code: '000002', side: 'sell', qty: 100,
        price: 5, settled: false }] });
  assert.equal(r.result.paper.equityAtCost, 80000 + 10000 + 10000);
  assert.equal(r.result.diffs.filter(d => d.kind === 'added').length, 2);
  // repair 双向 diff：改量 + 移除 + 现金校准
  r = w('FN038', { cash: 90000,
    ledgerPositions: [{ code: '600000', qty: 800, cost: 10 }] });
  const kinds = r.result.diffs.map(d => d.kind).sort();
  assert.deepEqual(kinds, ['cash', 'changed', 'removed']);
  assert.equal(r.result.paper.equityAtCost, 90000 + 8000);
  // 同账再 repair = no-op
  assert.equal(w('FN038', { cash: 90000,
    ledgerPositions: [{ code: '600000', qty: 800, cost: 10 }] })
    .state, 'unchanged-isolated');
  // setInitialKeep：本金 +20000 现金同步 +20000，持仓保留，恒等不破
  r = w('FN037', { initial: 120000 });
  assert.equal(r.result.initialDelta, 20000);
  assert.equal(r.result.paper.cash, 110000);
  assert.equal(r.result.paper.positions.length, 1);
  assert.equal(r.result.paper.equityAtCost, 110000 + 8000);
  // 本金砍到现金转负拒绝且账不变
  assert.equal(w('FN037', { initial: 1000 }).error,
    'cash-would-go-negative');
  assert.equal(b.snapshot(E).paper.cash, 110000);
  // archive：只归档显式 phantom，未结算无持仓 t3 只列 suspect
  r = w('FN039', {});
  assert.equal(r.result.archived, 1);
  assert.deepEqual(r.result.archivedIds, ['t2']);
  assert.deepEqual(r.result.suspects, ['t3']);
  assert.equal(r.result.activeTrades, 2);
  assert.equal(w('FN039', {}).state, 'unchanged-isolated');
  // reset：清仓清交易、现金回本金、归档保留、epoch 递增
  const epoch = b.snapshot(E).paper.epoch;
  r = w('FN035', {});
  assert.equal(r.result.paper.cash, 120000);
  assert.equal(r.result.paper.positions.length, 0);
  assert.equal(r.result.paper.epoch, epoch + 1);
  assert.equal(r.result.archivedRetained, 1);
  assert.equal(w('FN035', {}).state, 'unchanged-isolated');
  // setInitial 清空并改本金
  w('FN038', { ledgerPositions: [{ code: '600000', qty: 100,
    cost: 10 }] });
  r = w('FN036', { initial: 50000 });
  assert.equal(r.result.paper.cash, 50000);
  assert.equal(r.result.paper.positions.length, 0);
  assert.equal(b.verifyAudit(E).paper.ok, true);
});

test('模拟盘反例：重复码/重复 tradeId/缺成本/亚分本金全拒且账不变', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  assert.equal(w('FN036', { initial: 100.001 }).error,
    'initial-invalid');
  assert.equal(w('FN036', { initial: 0 }).error, 'initial-invalid');
  w('FN036', { initial: 100000 });
  const snap = () => JSON.stringify(b.snapshot(E).paper);
  const before = snap();
  assert.equal(w('FN038', { ledgerPositions: [
    { code: '600000', qty: 100, cost: 10 },
    { code: '600000', qty: 200, cost: 10 }] }).error,
    'ledger-position-duplicated:600000');
  assert.equal(w('FN038', { ledgerPositions: [
    { code: '600000', qty: 100 }] }).error,
    'ledger-position-cost-invalid:600000');
  assert.equal(w('FN038', { ledgerPositions: [
    { code: '600000', qty: 100.5, cost: 10 }] }).error,
    'ledger-position-invalid');
  assert.equal(w('FN038', { ledgerPositions: [], trades: [
    { tradeId: 'x', code: '600000', side: 'buy', qty: 100, price: 10 },
    { tradeId: 'x', code: '600000', side: 'buy', qty: 100, price: 10 }] })
    .error, 'trade-duplicated:x');
  assert.equal(snap(), before);
});

test('双账隔离：持仓写不碰模拟盘 revision/字段，反之亦然', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  w('FN036', { initial: 100000 });
  const paperBefore = JSON.stringify(b.snapshot(E).paper);
  w('FN022', { code: '600000', qty: 100, cost: 10 });
  w('FN030', { capital: 50000 });
  assert.equal(JSON.stringify(b.snapshot(E).paper), paperBefore);
  const holdingsBefore = JSON.stringify(b.snapshot(E).holdings);
  w('FN038', { ledgerPositions: [{ code: '000001', qty: 100,
    cost: 5 }] });
  assert.equal(JSON.stringify(b.snapshot(E).holdings), holdingsBefore);
});

test('写门禁：权限/路由/动作/串户/自报剥离/revision/幂等', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  const c = p1bLedgerContract('FN022');
  const base = { method: 'POST', route: c.route, action: 'add',
    payload: { code: '600000', qty: 100, cost: 10 },
    idempotencyKey: 'g1', expectedRevision: 0 };
  assert.equal(b.dispatch('FN022', base, V).error, 'permission-denied');
  assert.equal(b.dispatch('FN022', { ...base, method: 'GET' }, E)
    .error, 'method-not-allowed');
  assert.equal(b.dispatch('FN022', { ...base, route: '/api/paper' }, E)
    .error, 'route-mismatch');
  assert.equal(b.dispatch('FN022', { ...base, action: 'remove' }, E)
    .error, 'action-mismatch');
  assert.equal(b.dispatch('FN022', { ...base,
    payload: { ...base.payload, accountId: 'acct-b' } }, E)
    .error, 'account-mismatch');
  assert.equal(b.dispatch('FN022',
    { ...base, expectedRevision: undefined }, E)
    .error, 'expected-revision-required');
  assert.equal(b.dispatch('FN022', { ...base, expectedRevision: 9 }, E)
    .error, 'revision-conflict');
  assert.equal(b.dispatch('FN022',
    { ...base, idempotencyKey: undefined }, E)
    .error, 'idempotency-key-required');
  assert.equal(b.dispatch('FN999', base, E).state, 'out-of-scope');
  // 自报权限/密钥剥离不回显，正常执行
  const r = b.dispatch('FN022', { ...base, payload: { ...base.payload,
    permissions: ['E'], actor: 'x', apiKey: 'should-not-echo' } }, E);
  assert.equal(r.state, 'executed-isolated');
  assert.ok(!JSON.stringify(r).includes('should-not-echo'));
  assert.ok(r.strippedSelfReported.includes('apiKey'));
  // 幂等重放不重复执行；同键异载荷冲突
  const replay = b.dispatch('FN022', { ...base, payload: {
    ...base.payload, permissions: ['E'], actor: 'x',
    apiKey: 'should-not-echo' } }, E);
  assert.equal(replay.replayed, true);
  assert.equal(b.snapshot(E).holdings.rows.length, 1);
  assert.equal(b.dispatch('FN024', { method: 'POST', route: c.route,
    payload: { code: '600000' }, idempotencyKey: 'g1',
    expectedRevision: 1 }, E).error, 'idempotency-key-conflict');
  // 失败不占键：修正后同键可重试
  const bad = w('FN022', { code: '000001', qty: -1, cost: 10 },
    { idempotencyKey: 'retry-1' });
  assert.equal(bad.state, 'rejected');
  const good = w('FN022', { code: '000001', qty: 100, cost: 10 },
    { idempotencyKey: 'retry-1' });
  assert.equal(good.state, 'executed-isolated');
});

test('账号隔离与回读权限：跨账号 receipt-not-found，快照不串户', () => {
  const b = createP1bLedgerIsolation(); const w = writer(b);
  const r = w('FN022', { code: '600000', qty: 100, cost: 10 });
  assert.equal(b.readback(r.receiptId, V).error, 'permission-denied');
  assert.equal(b.snapshot(V).error, 'permission-denied');
  assert.equal(b.verifyAudit(V).error, 'permission-denied');
  assert.equal(b.readback(r.receiptId, E).readback, true);
  assert.equal(b.readback(r.receiptId,
    { accountId: 'acct-b', permissions: ['E'] }).error,
    'receipt-not-found');
  assert.equal(b.readback(r.receiptId,
    { accountId: 'acct-a', permissions: [] }).error,
    'permission-denied');
  assert.equal(b.snapshot({ accountId: 'acct-b',
    permissions: ['E'] }).holdings.rows.length, 0);
  assert.equal(b.snapshot({ accountId: 'acct-a', permissions: [] })
    .error, 'permission-denied');
  // 红线字段恒定
  assert.equal(r.isolated, true);
  assert.equal(r.countsAsReal, false);
  assert.equal(r.formallyAcceptedNew, 0);
});

test('computeHoldingsRisk 纯函数：缺价停显、权重/集中度复算', () => {
  const rows = [{ code: '600000', qty: 1000, costMilli: 10000,
    muted: false, locked: false },
    { code: '000001', qty: 500, costMilli: 20000,
      muted: false, locked: false }];
  const full = computeHoldingsRisk(rows, 10000000, {},
    { '600000': 12, '000001': 18 });
  assert.equal(full.totalMarketValue, 12000 + 9000);
  assert.equal(full.totalPnl, 1000);
  assert.equal(full.maxSingle.code, '600000');
  assert.equal(full.totalPositionPct, 21);
  const miss = computeHoldingsRisk(rows, 10000000, {},
    { '600000': 12 });
  assert.equal(miss.totalMarketValue, null);
  assert.deepEqual(miss.missingPrices, ['000001']);
  const noCap = computeHoldingsRisk(rows, null, {},
    { '600000': 12, '000001': 18 });
  assert.equal(noCap.totalPositionPct, null);
  assert.equal(noCap.rows[0].weightPct, null);
});
