// 架构收敛第九轮永久回归：红方 H1-H6 + 中风险相邻面。
// H1 writeReadback/隔离写统一 writeVerification overlay；H2 请求去重
// Headers/accountId；H3 模拟标记盲区；H4 弱状态任意包装/完整性；
// H5 stripSensitive 键位秘密/*Key/Map hex；H6 pipeline 串户/模拟扫描/
// 池行日期/account 缺失/被拒源/T+1 字符串 qty。
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeReadback, createRequestLayer, strictReadbackMatch }
  from '../public/nova/muse-wiring-runtime.mjs';
import { createSessionTrustAuthority } from '../public/nova/muse-wiring-envelope.mjs';
import { simulatedMarker, payloadRejection } from '../public/nova/muse-wiring-state.mjs';
import { stripSensitive, isSensitiveKey, redactText }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { createIsolatedWriteLoop } from '../public/nova/muse-closure-batch3.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';

const auth = createSessionTrustAuthority();
const session = { sub: 'alice', role: 'edit',
  expiresAt: Date.now() + 3600e3, accountIds: ['A'] };
auth.register(session);
const runWrite = (route, body, ack, back) => writeReadback(
  { api: async (r, o = {}) => (o.method === 'POST' ? ack : back) },
  { route, body, role: 'edit', confirm: true, session, sessionAuthority: auth });

test('H1 writeReadback paper toggle/prune archive echo 不 verified，绑定才 verified', async () => {
  assert.equal((await runWrite('/api/paper', { action: 'toggle', accountId: 'A' },
    { ok: true },
    { archive: { action: 'toggle', accountId: 'A' },
      paper: { accountId: 'A', state: 'running' } })).ok, false);
  assert.equal((await runWrite('/api/paper', { action: 'toggle', accountId: 'A' },
    { ok: true, nextState: 'running', accountId: 'A' },
    { paper: { accountId: 'A', state: 'running' } })).ok, true);
  assert.equal((await runWrite('/api/lock/devices', { action: 'prune' },
    { ok: true },
    { archive: { action: 'prune' }, devices: [{ id: 'd1' }] })).ok, false);
  assert.equal((await runWrite('/api/lock/devices', { action: 'prune' },
    { ok: true, prunedIds: ['d9'], remainingCount: 1 },
    { devices: [{ id: 'd1' }] })).ok, true);
  // prune 空清单无 remaining 绑定不 verified（中风险）
  assert.equal((await runWrite('/api/lock/devices', { action: 'prune' },
    { ok: true, prunedIds: [] }, { devices: [{ id: 'd1' }] })).ok, false);
});

test('H1 writeReadback 缺席类无 ack 绑定不 verified（remove/ack/revoke/approve）', async () => {
  assert.equal((await runWrite('/api/holdings',
    { action: 'remove', code: '600000', accountId: 'A' },
    { ok: true }, { items: [] })).ok, false);
  assert.equal((await runWrite('/api/holdings',
    { action: 'remove', id: 'h1', accountId: 'A' },
    { ok: true, id: 'h1', existed: true }, { items: [] })).ok, true);
  assert.equal((await runWrite('/api/risk-workbench/alerts',
    { action: 'ack', id: 'a1' }, { ok: true }, { items: [] })).ok, false);
  assert.equal((await runWrite('/api/lock/revoke', { id: 'd1' },
    { ok: true }, { devices: [] })).ok, false);
  assert.equal((await runWrite('/api/lock/pending-approve',
    { req: 'r1', allow: true }, { ok: true }, { pending: [] })).ok, false);
  let calls = 0;
  const retired = await writeReadback({ api: async (route, opts) => {
    calls++;
    return opts?.method === 'POST' ? { ok: true, req: 'r1', allow: true, decided: true } : { pending: [] };
  } }, { route: '/api/lock/pending-approve', body: { req: 'r1', allow: true },
    role: 'edit', confirm: true, session, sessionAuthority: auth });
  assert.equal(retired.ok, false);
  assert.equal(calls, 0, '审批已撤销，不写入也不回读');
});

test('H1 writeReadback receiver read 不发请求不 verified；watch 模拟行不 verified', async () => {
  let calls = 0;
  const r = await writeReadback(
    { api: async () => { calls++; return { ok: true, prefs: { feishu: true } }; } },
    { route: '/api/opportunity-radar/receiver', body: { action: 'read' },
      role: 'edit', confirm: true, session, sessionAuthority: auth });
  assert.equal(r.ok, false);
  assert.equal(r.state, 'read-not-write');
  assert.equal(calls, 0);
  assert.equal((await runWrite('/api/fast-stock-moves/watch',
    { code: '600000', enabled: true }, { ok: true },
    { items: [{ code: '600000', enabled: true, sourceType: 'paper' }] })).ok, false);
  assert.equal((await runWrite('/api/fast-stock-moves/watch',
    { code: '600000', enabled: true }, { ok: true },
    { items: [{ code: '600000', enabled: true }] })).ok, true);
});

test('H1 strictReadbackMatch archive/snapshot/echo/模拟节点不拼凑', () => {
  const body = { action: 'toggle', accountId: 'A' };
  assert.equal(strictReadbackMatch(body,
    { archive: { action: 'toggle', accountId: 'A' } }), false);
  assert.equal(strictReadbackMatch(body,
    { snapshot: { action: 'toggle', accountId: 'A' } }), false);
  assert.equal(strictReadbackMatch(body,
    { echo: { action: 'toggle', accountId: 'A' } }), false);
  assert.equal(strictReadbackMatch(body,
    { paper: { action: 'toggle', accountId: 'A', isPaper: true } }), false);
  assert.equal(strictReadbackMatch(body,
    { paper: { action: 'toggle', accountId: 'A' } }), true);
});

test('H1 隔离写闭环统一 overlay（toggle echo 不 verified）', async () => {
  const loop = createIsolatedWriteLoop({
    apply: async () => ({ ok: true }),
    readback: async () => ({ archive: { action: 'toggle', accountId: 'A' },
      paper: { accountId: 'A', state: 'running' } }),
  });
  const r = await loop.execute({ route: '/api/paper', role: 'edit',
    body: { action: 'toggle', accountId: 'A' }, confirmed: true,
    idempotencyKey: 'idem-toggle-1', subject: 'alice' });
  assert.equal(r.ok, false);
});

test('H2 请求去重 Headers 实例/数组头/accountId 跨户不串用，同户仍去重', async () => {
  let n = 0;
  const client = { api: async (r, o) => {
    n++; await new Promise((res) => setTimeout(res, 10));
    return { n, account: o.headers instanceof Headers
      ? o.headers.get('x-account')
      : (Array.isArray(o.headers) ? o.headers[0][1] : o.accountId) };
  } };
  const layer = createRequestLayer(client);
  const [a, b] = await Promise.all([
    layer.api('/api/state', { role: 'edit', headers: new Headers({ 'x-account': 'A' }) }),
    layer.api('/api/state', { role: 'edit', headers: new Headers({ 'x-account': 'B' }) })]);
  assert.equal(a.account, 'A'); assert.equal(b.account, 'B');
  const [c, d] = await Promise.all([
    layer.api('/api/state', { role: 'edit', headers: [['x-account', 'A']] }),
    layer.api('/api/state', { role: 'edit', headers: [['x-account', 'B']] })]);
  assert.equal(c.account, 'A'); assert.equal(d.account, 'B');
  const [e, f] = await Promise.all([
    layer.api('/api/state', { role: 'edit', accountId: 'A' }),
    layer.api('/api/state', { role: 'edit', accountId: 'B' })]);
  assert.equal(e.account, 'A'); assert.equal(f.account, 'B');
  const before = n;
  const [g, h] = await Promise.all([
    layer.api('/api/state', { role: 'edit', accountId: 'A' }),
    layer.api('/api/state', { role: 'edit', accountId: 'A' })]);
  assert.equal(g.account, 'A'); assert.equal(h.account, 'A');
  assert.equal(n, before + 1, '同户同请求仍去重');
});

test('H3 模拟标记来源键/值/布尔键盲区全拦，真实与账本 kind 不误杀', () => {
  for (const p of [
    { sourceType: 'paper' }, { dataSourceType: 'paper-trading' },
    { originKind: 'virtual' }, { dataNature: 'backtest' },
    { source: 'replay' }, { sourceType: '虚拟盘' },
    { dataNature: '仿真' }, { originKind: '纸面交易' },
    { accountType: 'paper' }, { mode: 'paper' }, { kind: 'paper-trading' },
    { isPaper: true }, { paperTrading: true }, { virtual: true },
    { isVirtual: true }, { sandboxMode: true }, { isTest: true },
    { testing: true }, { simMode: true },
    { items: [{ code: '600000', isPaper: true }] },
    { sourceType: '虚拟' }, { isSandboxMode: true }, { paperAccount: true },
  ]) assert.equal(simulatedMarker(p), true, JSON.stringify(p));
  for (const p of [
    { kind: 'paper' }, { kind: 'declared' }, { sourceType: 'real' },
    { isPaper: false }, { mode: 'real', kind: 'native' },
    { sourceType: 'live' },
  ]) assert.equal(simulatedMarker(p), false, JSON.stringify(p));
});

test('H3 模拟标记非枚举/symbol/Map 容器不绕过（中风险）', () => {
  const p = {};
  Object.defineProperty(p, 'simulated', { value: true, enumerable: false });
  assert.equal(simulatedMarker(p), true);
  assert.equal(simulatedMarker({ [Symbol('isPaper')]: true }), true);
  assert.equal(simulatedMarker(new Map([['isPaper', true]])), true);
  assert.equal(simulatedMarker(new Map([['sourceType', 'paper']])), true);
  assert.equal(simulatedMarker(new Set([{ isPaper: true }])), true);
});

test('H4 弱状态任意包装键/信封形节点拒绝，业务嵌套与行不误杀', () => {
  for (const p of [
    { payload: { status: 'partial', items: [1] } },
    { response: { status: 'pending' } },
    { content: { ok: true, status: 'unknown' } },
    { foo: { status: 'partial', items: [1] } },
    { body: { state: '处理中', items: [1] } },
    { envelope: { code: 'partial', items: [1] } },
    { xyz: { status: 'partial', price: 10 } },
  ]) assert.equal(payloadRejection(p), 'rejected', JSON.stringify(p));
  for (const p of [
    { outcome: { result: 'pending' } },
    [{ status: 'pending' }],
    { items: [{ status: 'pending', code: '600000' }] },
    { status: 'ok', items: [1] },
  ]) assert.equal(payloadRejection(p), null, JSON.stringify(p));
});

test('H4 complete/isComplete/truncated/dataQuality/coverage 低拒绝', () => {
  for (const p of [
    { complete: false, items: [1] },
    { payload: { isComplete: false, items: [1] } },
    { truncated: true, items: [1] },
    { dataQuality: 'partial', items: [1] },
    { meta: { dataQuality: { level: 'low' } }, items: [1] },
    { coverage: 0.5, items: [1] },
    { coverage: 50, items: [1] },
    { meta: { coverage: '80%' }, items: [1] },
    { partial: true, items: [1] },
  ]) assert.equal(payloadRejection(p), 'rejected', JSON.stringify(p));
  for (const p of [
    { complete: true, items: [1] },
    { coverage: 1, items: [1] },
    { coverage: 100, items: [1] },
    { dataQuality: { learningEligible: false }, items: [1] },
    { sources: [{ coveragePct: 80 }] },
  ]) assert.equal(payloadRejection(p), null, JSON.stringify(p));
});

test('H5 *Key 复合键敏感，业务键不误杀；文本标签脱敏', () => {
  for (const k of ['gpgKey', 'keyMaterial', 'keystore', 'tlsKey', 'certKey',
    'walletKey', 'encryptionMaterial'])
    assert.equal(isSensitiveKey(k), true, k);
  for (const k of ['sortKey', 'cacheKey', 'primaryKey', 'monkey', 'keyboard',
    'accountId', 'code'])
    assert.equal(isSensitiveKey(k), false, k);
  assert.deepEqual(stripSensitive({ gpgKey: 'FAKE', walletKey: 'FAKE2' }), {});
  assert.ok(!redactText('gpgKey: FAKEVAL1').includes('FAKEVAL1'));
  assert.ok(!redactText('keyMaterial=FAKEVAL2').includes('FAKEVAL2'));
});

test('H5 普通对象键位秘密与 Map hex 键掩码，股票代码键保留', () => {
  const out = stripSensitive({
    'sk-FAKEFAKE123456': { a: 1 },
    'user@example.com': 2,
    '13812345678': 3,
    'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6': 4,
    '600000': { price: 10 },
    pattern6Count: 5,
  });
  const text = JSON.stringify(out);
  for (const secret of ['sk-FAKEFAKE123456', 'user@example.com',
    '13812345678', 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6'])
    assert.ok(!text.includes(secret), secret);
  assert.deepEqual(out['600000'], { price: 10 });
  assert.equal(out.pattern6Count, 5);
  assert.deepEqual(
    stripSensitive(new Map([['a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', 'v']])),
    [['•••', 'v']]);
  assert.deepEqual(stripSensitive(new Map([['600000', 'x']])),
    [['600000', 'x']]);
});

// ---- H6 pipeline ----
const NOW = 1797600000000;
const ev = (pre, n) => Array.from({ length: n }, (_, i) =>
  ({ id: `${pre}${i + 1}`, code: '600000', value: 2, threshold: 1,
     op: '>=', time: NOW - 1000, basis: '量价齐升证据' }));
const ledger = { account: 'A', date: '2026-12-18', revision: 1,
  fingerprint: 'a'.repeat(64), status: 'reconciled', cash: 100000,
  availableCash: 80000, reservedCash: 20000, equity: 110000,
  marketValue: 10000,
  positions: [{ code: '600000', shares: 1000, cost: 9, available: 1000, frozen: 0 }] };
const base = () => ({ provenance: 'real', now: NOW, code: '600000',
  role: 'edit', dataDay: '2026-12-18', targetDay: '2026-12-18',
  isTradingDay: true, minutes: 600,
  quotes: [{ code: '600000', price: 10, prevClose: 9.9, at: NOW - 2000, source: 'src-a' },
    { code: '600000', price: 10.01, prevClose: 9.9, at: NOW - 1000, source: 'src-b' }],
  pools: { '系统精选': { date: '2026-12-18',
    rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } },
  bars: [{ code: '600000', date: '2026-12-17', open: 9.8, high: 10.1,
    low: 9.7, close: 10, volume: 1000 }],
  patterns: ev('P', 6), fourteen: ev('F', 14), rules36: ev('R', 36),
  radar: [{ code: '600000', type: 'surge', at: NOW - 3000 }],
  ledgerA: ledger, ledgerB: JSON.parse(JSON.stringify(ledger)),
  positions: [{ code: '600000', qty: 1000, cost: 9, date: '2026-12-17' }],
  account: { accountId: 'A', verified: true, locked: false } });

test('H6 pipeline 基线 candidate；串户/account 缺失/未绑定阻断', () => {
  assert.equal(runPipeline(base()).verdict.status, 'candidate');
  const cross = base();
  cross.account = { accountId: 'B', verified: true, locked: false };
  assert.equal(runPipeline(cross).verdict.status, 'blocked');
  const posCross = base();
  posCross.positions = [{ code: '600000', qty: 1000, cost: 9,
    date: '2026-12-17', accountId: 'B' }];
  assert.equal(runPipeline(posCross).verdict.status, 'blocked');
  const noAccount = base(); delete noAccount.account;
  assert.equal(runPipeline(noAccount).verdict.status, 'blocked');
  const unbound = base();
  unbound.account = { verified: true, locked: false };
  assert.notEqual(runPipeline(unbound).verdict.status, 'candidate');
});

test('H6 pipeline 模拟扫描 book/trades/series/primary 上限 simulated', () => {
  const book = base();
  book.book = { code: '600000', at: NOW - 1000, sourceType: 'paper',
    bids: [{ price: 9.99, vol: 100 }], asks: [{ price: 10.01, vol: 80 }] };
  assert.equal(runPipeline(book).verdict.status, 'candidate-simulated');
  const trades = base();
  trades.trades = [{ code: '600000', amount: 100, side: 'buy', isPaper: true }];
  assert.equal(runPipeline(trades).verdict.status, 'candidate-simulated');
  const series = base();
  series.series = [{ code: '600000', price: 10, at: NOW - 1000,
    dataNature: 'replay' }];
  assert.equal(runPipeline(series).verdict.status, 'candidate-simulated');
  const primary = base();
  primary.primary = { code: '600000', price: 10, quoteAt: NOW - 1000,
    virtual: true };
  assert.equal(runPipeline(primary).verdict.status, 'candidate-simulated');
});

test('H6 pipeline 池行日期缺失不入池；被拒源报价不用', () => {
  const noDate = base();
  noDate.pools = { '系统精选': { rows: [{ code: '600000', price: 10 }] } };
  assert.notEqual(runPipeline(noDate).verdict.status, 'candidate');
  const rejected = base();
  rejected.sourcesMeta = [
    { id: 'src-a', evidence: 'x', cost: 'free', license: 'explicit',
      reachable: true, fields: ['price'], latencyMs: 10 },
    { id: 'src-b', cost: 'paid' }];
  const r = runPipeline(rejected);
  assert.equal(r.stages.market.detail.droppedRejectedQuotes, 1);
  assert.deepEqual(r.stages.market.detail.fused.sources, ['src-a']);
  const allRejected = base();
  allRejected.sourcesMeta = [{ id: 'src-a', cost: 'paid' },
    { id: 'src-b', cost: 'paid' }];
  assert.equal(runPipeline(allRejected).verdict.status, 'blocked');
});

test('H6 pipeline T+1 字符串 qty 核对，非法 qty 阻断', () => {
  const over = base();
  over.order = { code: '600000', side: 'sell', qty: '2000', amount: 20000 };
  over.limitUp = 10.89; over.limitDown = 8.91; over.volume = 100000;
  assert.equal(runPipeline(over).verdict.status, 'blocked');
  const within = base();
  within.order = { code: '600000', side: 'sell', qty: '500', amount: 5000 };
  within.limitUp = 10.89; within.limitDown = 8.91; within.volume = 100000;
  assert.equal(runPipeline(within).verdict.status, 'candidate');
  const posStr = base();
  posStr.positions = [{ code: '600000', qty: '1000', cost: 9, date: '2026-12-17' }];
  posStr.order = { code: '600000', side: 'sell', qty: 2000, amount: 20000 };
  posStr.limitUp = 10.89; posStr.limitDown = 8.91; posStr.volume = 100000;
  assert.equal(runPipeline(posStr).verdict.status, 'blocked');
  const bad = base();
  bad.order = { code: '600000', side: 'sell', qty: 'abc', amount: 20000 };
  bad.limitUp = 10.89; bad.limitDown = 8.91; bad.volume = 100000;
  assert.equal(runPipeline(bad).verdict.status, 'blocked');
});
