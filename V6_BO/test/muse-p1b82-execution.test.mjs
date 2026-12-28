// 任务F p1b82 真实执行层专项：research38+handler16+ledgerRoute28
// 同步真执行、本地持久化、重启重放、回读幂等、countsAsReal 边界。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B82_IDS } from '../public/nova/muse-p1b82-isolation.mjs';
import { P1B82_GROUPS, P1B82_HANDLER16_IDS,
  P1B82_LEDGER_ROUTE28_IDS, p1b82GroupOf, createP1b82Execution,
  createP1b82MemoryStorage } from '../public/nova/muse-p1b82-execution.mjs';
import { dispatchIntegrated, dispatchP1b82Isolated,
  createP1b82HubExecution, P1B82_WIRING }
  from '../public/nova/muse-integration-hub.mjs';

const E = { accountId: 'acct-a', permissions: ['E'] };
const V = { accountId: 'acct-a', permissions: ['V'] };
const row42 = i => ({ sampleId: `S${i}`, code: '600000',
  tradeDate: '2026-06-30', tier: 'native', featureAt: 1000,
  decisionAt: 2000, outcomeAt: 3000, benchmarkPct: 1,
  outcomePct: 2, excessPct: 1, excessPositive: true });
const samples42 = { rows: [row42(1), row42(2)], datasetId: 'ds1',
  source: 'src1', window: { from: '2026-06-01', to: '2026-06-30' } };

test('分组恰 38+16+28=82、互斥、并集=P1B82_IDS', () => {
  assert.equal(P1B82_GROUPS.research38.length, 38);
  assert.equal(P1B82_HANDLER16_IDS.length, 16);
  assert.equal(P1B82_LEDGER_ROUTE28_IDS.length, 28);
  const all = Object.values(P1B82_GROUPS).flat();
  assert.equal(new Set(all).size, 82);
  assert.deepEqual([...all].sort(), [...P1B82_IDS].sort());
  assert.equal(p1b82GroupOf('42.b'), 'research38');
  assert.equal(p1b82GroupOf('FN113'), 'handler16');
  assert.equal(p1b82GroupOf('FN022'), 'ledgerRoute28');
  assert.equal(p1b82GroupOf('RT071'), 'ledgerRoute28');
  assert.equal(p1b82GroupOf('R01'), null);
  assert.equal(P1B82_WIRING.handler16, 16);
  assert.equal(P1B82_WIRING.ledgerRoute28, 28);
  assert.equal(P1B82_WIRING.countsAsReal, false);
});

test('三组真执行+落盘+回读+幂等重放/冲突，countsAsReal 恒 false', () => {
  const storage = createP1b82MemoryStorage();
  const ex = createP1b82Execution({ storage });
  assert.equal(ex.status().persistence, 'injected-storage');
  // research38
  const r1 = ex.dispatch('42.b',
    { payload: samples42, idempotencyKey: 'k-r' },
    { ...E, trusted: { minSamples: 2 } });
  assert.equal(r1.state, 'computed', JSON.stringify(r1.errors));
  assert.equal(r1.ratePct, 50 + 50); // 两行均命中
  assert.equal(r1.persisted, true);
  assert.equal(r1.countsAsReal, false);
  assert.equal(r1.proof, 'local-persisted-isolated');
  assert.equal(r1.signoffDelta, 0);
  const replay = ex.dispatch('42.b',
    { payload: samples42, idempotencyKey: 'k-r' },
    { ...E, trusted: { minSamples: 2 } });
  assert.equal(replay.replayed, true);
  assert.equal(replay.executionReceiptId, r1.executionReceiptId);
  assert.equal(ex.status().journalEntries, 1); // 重放不追加
  const conflict = ex.dispatch('42.b',
    { payload: { ...samples42, datasetId: 'ds2' },
      idempotencyKey: 'k-r' }, { ...E, trusted: { minSamples: 2 } });
  assert.equal(conflict.state, 'rejected');
  assert.equal(conflict.error, 'idempotency-key-conflict');
  // handler16 FN113 交集复算
  const h1 = ex.dispatch('FN113',
    { payload: { marketCodes: ['600000', '000001'],
        candidateCodes: ['600000', '300750'] },
      idempotencyKey: 'k-h' }, E);
  assert.equal(h1.state, 'executed-isolated', h1.error);
  assert.deepEqual(h1.result.intersection, ['600000']);
  // ledgerRoute28：持仓 FN022（账本16）+ 权威 FN042 + 路由 RT071
  const l1 = ex.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'k-l', expectedRevision: 0 }, E);
  assert.equal(l1.state, 'executed-isolated', l1.error);
  const a1 = ex.dispatch('FN042',
    { payload: { limits: { maxExposurePct: 80 } },
      idempotencyKey: 'k-a', expectedRevision: 0 }, E);
  assert.equal(a1.state, 'executed-isolated', a1.error);
  const rt = ex.dispatch('RT071',
    { method: 'POST', payload: { date: '2026-06-30', total: 10,
        up: 6, down: 3, flat: 1 }, idempotencyKey: 'k-rt' },
    { ...E, today: '2026-06-30' });
  assert.equal(rt.state, 'allowed-isolated', rt.error);
  assert.equal(rt.result.breadthPct, 60);
  assert.equal(rt.countsAsReal, false);
  // 回读限所有者。撤销身份、声明冲突和缺权限均不得重放或获取快照。
  const prior = ex.status().journalEntries;
  for (const ctx of [V, { ...E, role: 'view' }, { ...E, sessionRole: 'view' },
      { ...E, permissions: ['M'] }, { accountId: E.accountId }]) {
    assert.equal(ex.readback(l1.executionReceiptId, ctx).error, 'permission-denied');
    assert.equal(ex.snapshot(ctx).error, 'permission-denied');
    assert.equal(ex.dispatch('42.b', { payload: samples42, idempotencyKey: 'k-r' }, ctx).error,
      'permission-denied');
    assert.equal(ex.dispatch('FN113', { payload: {}, idempotencyKey: 'k-h' }, ctx).error,
      'permission-denied');
    assert.equal(ex.status().journalEntries, prior);
  }
  const back = ex.readback(l1.executionReceiptId, E);
  assert.equal(back.readback, true);
  assert.equal(back.result.holding.qty, 100);
  assert.equal(ex.readback(l1.executionReceiptId,
    { accountId: 'acct-b', permissions: ['E'] }).error,
    'receipt-not-found');
  assert.equal(ex.readback(l1.executionReceiptId,
    { accountId: 'acct-a', permissions: [] }).error,
    'permission-denied');
  const snap = ex.snapshot(E);
  assert.deepEqual(snap.byGroup,
    { research38: 1, handler16: 1, ledgerRoute28: 3 });
  assert.equal(snap.ledger.holdings.rows.length, 1);
});

test('重启恢复：同 storage 新实例重放重建，幂等/回读/状态延续', () => {
  const storage = createP1b82MemoryStorage();
  const ex1 = createP1b82Execution({ storage });
  const l1 = ex1.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'k1', expectedRevision: 0 }, E);
  assert.equal(l1.state, 'executed-isolated');
  // 预检→导入跨重启（时点入日志，重放确定性）
  const pv = ex1.dispatch('FN044',
    { payload: { evidence: [{ kind: 'risk', ref: 'ev1' }],
        requiredKinds: ['risk'] },
      idempotencyKey: 'k-pv', expectedRevision: 0 },
    { ...E, nowMs: 1_000_000 });
  assert.equal(pv.state, 'executed-isolated', pv.error);
  const ex2 = createP1b82Execution({ storage });
  assert.equal(ex2.status().state, 'ready');
  assert.equal(ex2.status().journalEntries, 2);
  // 重放同键不重复执行
  const again = ex2.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'k1', expectedRevision: 0 }, E);
  assert.equal(again.replayed, true);
  assert.equal(ex2.snapshot(E).ledger.holdings.rows.length, 1);
  // 回读旧收据
  assert.equal(ex2.readback(l1.executionReceiptId, E).readback, true);
  // 预检令牌重启后仍可消费（nowMs 在 TTL 内）
  const imp = ex2.dispatch('FN045',
    { payload: { previewToken: pv.result.previewToken,
        evidence: [{ kind: 'risk', ref: 'ev1' }] },
      idempotencyKey: 'k-imp', expectedRevision: 0 },
    { ...E, nowMs: 1_100_000 });
  assert.equal(imp.state, 'executed-isolated', imp.error);
  // revision 延续：持仓下一写须 expectedRevision=1
  const stale = ex2.dispatch('FN030',
    { payload: { capital: 100000 }, idempotencyKey: 'k2',
      expectedRevision: 0 }, E);
  assert.equal(stale.state, 'rejected');
  const okWrite = ex2.dispatch('FN030',
    { payload: { capital: 100000 }, idempotencyKey: 'k2',
      expectedRevision: 1 }, E);
  assert.equal(okWrite.state, 'executed-isolated', okWrite.error);
});

test('拒绝不占键不入日志；无键写拒绝；权限只认 ctx', () => {
  const ex = createP1b82Execution(
    { storage: createP1b82MemoryStorage() });
  assert.equal(ex.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      expectedRevision: 0 }, E).error, 'idempotency-key-required');
  const bad = ex.dispatch('FN022',
    { payload: { code: '600000', qty: -1, cost: 10 },
      idempotencyKey: 'k', expectedRevision: 0 }, E);
  assert.equal(bad.state, 'rejected');
  assert.equal(ex.status().journalEntries, 0);
  const fixed = ex.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'k', expectedRevision: 0 }, E);
  assert.equal(fixed.state, 'executed-isolated');
  // 载荷自报权限不放行 view
  const denied = ex.dispatch('FN023',
    { payload: { code: '600000', qty: 200, permissions: ['E'] },
      idempotencyKey: 'k3', expectedRevision: 1 }, V);
  assert.equal(denied.state, 'rejected');
  // 样本不足不占键
  const ins = ex.dispatch('42.b',
    { payload: samples42, idempotencyKey: 'k-r' },
    { ...E, trusted: { minSamples: 99 } });
  assert.equal(ins.state, 'insufficient-samples');
  assert.equal(ins.persisted, false);
  const enough = ex.dispatch('42.b',
    { payload: samples42, idempotencyKey: 'k-r' },
    { ...E, trusted: { minSamples: 2 } });
  assert.equal(enough.state, 'computed');
  // RT 缺方法拒绝（字母由方法决定不猜）
  assert.equal(ex.dispatch('RT071', { payload: {} }, E).error,
    'method-required-for-route-contract');
});

test('日志损坏/篡改 fail-closed；落盘失败毒化不报假成功', () => {
  const storage = createP1b82MemoryStorage();
  const ex1 = createP1b82Execution({ storage });
  ex1.dispatch('FN022',
    { payload: { code: '600000', qty: 100, cost: 10 },
      idempotencyKey: 'k1', expectedRevision: 0 }, E);
  const key = 'fayo-p1b82-execution-v1';
  const doc = JSON.parse(storage.getItem(key));
  doc.entries[0].receipt.result.holding.qty = 999; // 篡改收据
  storage.setItem(key, JSON.stringify(doc));
  const ex2 = createP1b82Execution({ storage });
  assert.equal(ex2.status().state, 'corrupt');
  assert.equal(ex2.dispatch('FN022',
    { payload: { code: '000001', qty: 1, cost: 1 },
      idempotencyKey: 'k2', expectedRevision: 1 }, E).error,
    'execution-journal-corrupt');
  assert.equal(ex2.readback('x', E).error,
    'execution-journal-corrupt');
  // 非 JSON 同样 fail-closed，不静默清空
  storage.setItem(key, '{broken');
  assert.equal(createP1b82Execution({ storage }).status().state,
    'corrupt');
  // 落盘失败：拒绝+毒化
  const failing = { getItem: () => null,
    setItem: () => { throw new Error('quota'); },
    removeItem: () => {} };
  const ex3 = createP1b82Execution({ storage: failing });
  const r = ex3.dispatch('FN113',
    { payload: { marketCodes: ['600000'],
        candidateCodes: ['600000'] }, idempotencyKey: 'k' }, E);
  assert.equal(r.state, 'rejected');
  assert.equal(r.error, 'persistence-write-failed');
  assert.equal(r.persisted, false);
  assert.equal(ex3.dispatch('FN113',
    { payload: { marketCodes: [], candidateCodes: [] },
      idempotencyKey: 'k2' }, E).error,
    'persistence-failed-instance-poisoned');
  // 未注入 storage 明示 memory-only
  assert.equal(createP1b82Execution().status().persistence,
    'memory-only');
});

test('密钥/自报身份不落盘', () => {
  const storage = createP1b82MemoryStorage();
  const ex = createP1b82Execution({ storage });
  const r = ex.dispatch('FN113',
    { payload: { marketCodes: ['600000'],
        candidateCodes: ['600000'], apiKey: 'SECRET-VALUE',
        actor: 'mallory' }, idempotencyKey: 'k' }, E);
  assert.equal(r.state, 'executed-isolated', r.error);
  const raw = storage.getItem('fayo-p1b82-execution-v1');
  assert.ok(!raw.includes('SECRET-VALUE'));
  assert.ok(!raw.includes('mallory'));
});

test('hub 接线：注入执行实例同步真执行，未注入如实贴标，畸形注入拒绝', () => {
  const storage = createP1b82MemoryStorage();
  const ex = createP1b82HubExecution({ storage });
  const opts = { p1b82Execution: ex, p1b82Ctx: E,
    p1b82Req: { idempotencyKey: 'hub-k1', expectedRevision: 0 } };
  // FN022 为 hub 分支编号：同步派发真执行
  const r = dispatchIntegrated('FN022',
    { code: '600000', qty: 100, cost: 10 }, opts);
  assert.equal(r.route, 'p1b82-execution');
  assert.equal(r.state, 'executed-isolated', r.error);
  assert.equal(r.persisted, true);
  assert.equal(r.countsAsReal, false);
  assert.equal(r.p1b82.group, 'holdings');
  // 命名派发 handler16 / research38 同样真执行
  const h = dispatchP1b82Isolated('FN113',
    { marketCodes: ['600000'], candidateCodes: ['600000'] },
    { p1b82Execution: ex, p1b82Ctx: E,
      p1b82Req: { idempotencyKey: 'hub-k2' } });
  assert.equal(h.state, 'executed-isolated', h.error);
  const s = dispatchP1b82Isolated('42.b', samples42,
    { p1b82Execution: ex, p1b82Ctx: E,
      p1b82Req: { idempotencyKey: 'hub-k3' },
      p1b82Trusted: { minSamples: 2 } });
  assert.equal(s.state, 'computed');
  // 未注入：保持贴标不冒充执行（既有口径）
  assert.equal(dispatchIntegrated('FN022', {}).state,
    'classified-isolated-contract');
  assert.equal(dispatchP1b82Isolated('FN110').state,
    'classified-isolated-contract');
  // 畸形注入 fail-closed，不回落贴标
  const bad = dispatchIntegrated('FN022', {},
    { p1b82Execution: { nope: true } });
  assert.equal(bad.state, 'rejected');
  assert.equal(bad.error, 'p1b82-execution-instance-invalid');
  // 重启后 hub 执行延续（新实例同 storage）
  const ex2 = createP1b82HubExecution({ storage });
  const back = ex2.readback(r.executionReceiptId, E);
  assert.equal(back.readback, true);
  assert.equal(back.result.holding.code, '600000');
});

test('隔离执行层不会把旧权限、冲突身份或账号名直接转交注入实例', () => {
  let calls = 0;
  const p1b82Execution = { dispatch() { calls++; return { ok: true }; } };
  for (const opts of [{ p1b82Ctx: V }, { p1b82Ctx: { accountId: E.accountId } },
      { p1b82Ctx: E, role: 'view' }, { p1b82Ctx: { ...E, role: 'view' } },
      { p1b82Ctx: { ...E, sessionRole: 'view' } }]) {
    for (const run of [dispatchIntegrated, dispatchP1b82Isolated]) {
      const result = run('FN022', {}, { ...opts, p1b82Execution });
      assert.equal(result.error, 'permission-denied');
      assert.equal(result.executed, false);
    }
  }
  assert.equal(calls, 0);
});

test('隔离回执重放前复核 E 和路由原有的 M 条件，禁用 V', () => {
  const ex = createP1b82Execution();
  const req = { method: 'GET', payload: {}, idempotencyKey: 'read-contract' };
  const market = { ...E, permissions: ['E', 'M'] };
  const old = ex.dispatch('RT041', req, market);
  assert.equal(old.state, 'allowed-isolated');
  assert.equal(ex.dispatch('RT041', req, E).error, 'permission-denied');
  assert.equal(ex.dispatch('RT041', req, market).replayed, true);
  assert.equal(ex.dispatch('RT042', req, E).state, 'allowed-isolated');
  assert.equal(ex.dispatch('RT042', req, V).error, 'permission-denied');
  assert.equal(ex.status().journalEntries, 2);
});
