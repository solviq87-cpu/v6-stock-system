// 架构收敛第七轮永久回归：清登记中风险
// 1) 未注入 recordSecret 亦恒 MAC，伪造规整记录必拒；同 store 多实例互验；
//    claimStore 跨进程无固定 secret 构造期拒绝。
// 2) parseSinaQuote 未传期望日期默认上海当日，旧行情 stale 不报 ok。
// 3) accountId/uuid 文本标签脱敏，结构化绑定值保留，敏感形态值按值脱敏。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore, payloadDigest }
  from '../server/muse-server-write.mjs';
import { parseSinaQuote } from '../public/nova/muse-closure-batch4.mjs';
import { redactText, stripSensitive, isSensitiveKey }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { todayShanghai } from '../public/nova/muse-wiring-state.mjs';

const SECRET = 'b18-auth-secret-9f27c1a84e6d4052b7a19c3e58f06d24';
const watch = { route: '/api/fast-stock-moves/watch', body: { code: '600519', enabled: true },
  readback: async () => ({ items: [{ code: '600519', enabled: true }] }) };
function setup(store = createMemoryIdempotencyStore(), opts = {}) {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { session } = auth.createSession({ sub: 'alice', role: 'edit' });
  const ex = createWriteExecutor({ store, sessionAuthority: auth.sessionAuthority, ...opts });
  return { auth, session, ex, store };
}
const ackOk = async () => ({ ok: true });

test('第七轮 未注入 recordSecret 伪造规整 verified 记录必拒不执行', async () => {
  const { session, ex, store } = setup();
  assert.equal(ex.recordMac, 'hmac-sha256-ephemeral');
  const scope = createHash('sha256')
    .update('alice\n/api/fast-stock-moves/watch\nkey-b18-0001').digest('hex');
  const t = Date.now();
  store.set(scope, { digest: payloadDigest(watch.route, watch.body),
    createdAt: t, expiresAt: t + 3600e3,
    outcome: { ok: true, state: 'verified', status: 200, result: { forged: true } } });
  let applied = 0;
  const r = await ex.execute({ session, ...watch, idempotencyKey: 'key-b18-0001',
    apply: async () => { applied++; return { ok: true }; } });
  assert.equal(r.status, 503);
  assert.equal(r.state, 'store-corrupt');
  assert.equal(applied, 0);
});

test('第七轮 同 store 多 executor 临时密钥共享互验重放', async () => {
  const store = createMemoryIdempotencyStore();
  const a = setup(store);
  let n = 0;
  const args = { session: a.session, ...watch, idempotencyKey: 'key-b18-0002',
    apply: async () => { n++; return { ok: true }; } };
  assert.equal((await a.ex.execute(args)).ok, true);
  const b = setup(store); // 不同 authority 实例、同一 store 对象
  const replay = await b.ex.execute({ ...args, session: b.session });
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);
  assert.equal(n, 1);
});

test('第七轮 claimStore 跨进程无固定 recordSecret 构造期拒绝', () => {
  assert.throws(() => setup(createMemoryIdempotencyStore(),
    { claimStore: { claim: async () => ({ ok: true }) } }), /recordSecret/);
  const ok = setup(createMemoryIdempotencyStore(),
    { claimStore: { claim: async () => ({ ok: true }) },
      recordSecret: 'b18-record-secret-71ac09e3f5b648d2a90c1e7f34b68502' });
  assert.equal(ok.ex.recordMac, 'hmac-sha256');
});

test('第七轮 parseSinaQuote 无期望日期旧行情 stale、当日 ok', () => {
  const mk = (date) => {
    const p = Array(33).fill('0');
    p[0] = '浦发银行'; p[1] = '10.00'; p[2] = '9.90'; p[3] = '10.10';
    p[4] = '10.20'; p[5] = '9.95'; p[8] = '1000'; p[9] = '10100';
    p[30] = date; p[31] = '00:01:00';
    return `hq_str_sh600000="${p.join(',')}";`;
  };
  assert.equal(parseSinaQuote(mk('2020-01-02')).sh600000.status, 'stale');
  assert.equal(parseSinaQuote(mk(todayShanghai())).sh600000.status, 'ok');
  // 显式历史期望日期仍可解析历史行情
  assert.equal(parseSinaQuote(mk('2020-01-02'), '2020-01-02').sh600000.status, 'ok');
});

test('第七轮 accountId/uuid 文本标签脱敏、结构值保留、敏感形态按值脱敏', () => {
  assert.ok(!redactText('accountId: acct-secret-123').includes('acct-secret-123'));
  assert.ok(!redactText('uuid=550e8400-e29b-41d4-a716-446655440000')
    .includes('550e8400'));
  assert.ok(!redactText('{"accountId":"acct-999"}').includes('acct-999'));
  assert.ok(!redactText('uuid 550e8400-e29b-41d4-a716-446655440000')
    .includes('550e8400'));
  assert.equal(isSensitiveKey('accountId'), false);
  assert.equal(stripSensitive({ accountId: 'paper-a' }).accountId, 'paper-a');
  assert.ok(!JSON.stringify(stripSensitive({ accountId: '13812345678' }))
    .includes('13812345678'));
});

// ---- 红方独立第七轮 H1-H6 + 中风险 ----
import { readFileSync } from 'node:fs';
import { simulatedMarker, payloadRejection } from '../public/nova/muse-wiring-state.mjs';
import { validateEnvelope } from '../public/nova/muse-wiring-envelope.mjs';
import { createRequestLayer, writeReadback } from '../public/nova/muse-wiring-runtime.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createMemorySessionStore } from '../server/muse-server-auth.mjs';
import { createIsolatedWriteLoop } from '../public/nova/muse-closure-batch3.mjs';

test('H1 预览 errText 不自递归', () => {
  const html = readFileSync(new URL('../public/nova/muse-wiring-preview.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('redactText(errText(e))'));
  assert.ok(html.includes('const errText=e=>redactText(e?.message||e);'));
});

test('H2 模拟标记 mode/kind/environment 形态全拦', () => {
  for (const p of [{ mode: 'simulation' }, { environment: 'demo' },
    { kind: 'simulated' }, { dataKind: 'mock' }, { originType: 'synthetic' },
    { mode: 'demo', items: [{ code: '600000' }] }]) {
    assert.equal(simulatedMarker(p), true, JSON.stringify(p));
    assert.equal(validateEnvelope(p).ok, false, JSON.stringify(p));
  }
  assert.equal(simulatedMarker({ mode: 'real', kind: 'native', environment: 'production' }), false);
});

test('H4 writeReadback 未知路由/paper无账户/夹带token拒绝不发请求', async () => {
  let calls = 0;
  const layer = { api: async () => { calls++; return { ok: true, id: 'a1' }; } };
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { session } = auth.createSession({ sub: 'alice', role: 'edit', accountIds: ['A'] });
  const base = { role: 'edit', confirm: true, session, sessionAuthority: auth.sessionAuthority };
  assert.equal((await writeReadback(layer, { ...base, route: '/api/evil-write', body: { x: 1 } })).ok, false);
  assert.equal((await writeReadback(layer, { ...base, route: '/api/paper', body: { action: 'start' } })).ok, false);
  assert.equal((await writeReadback(layer, { ...base, route: '/api/paper',
    body: { action: 'start', accountId: 'A', token: 'leak' } })).ok, false);
  assert.equal(calls, 0);
});

test('H5 请求层去重键含 headers 跨账户不串用', async () => {
  let calls = 0;
  const layer = createRequestLayer({ api: async (r, o) => {
    calls++; await new Promise((res) => setTimeout(res, 20));
    return { account: o.headers['x-account'] };
  } });
  const [a, b] = await Promise.all([
    layer.api('/api/state', { role: 'edit', headers: { 'x-account': 'A' } }),
    layer.api('/api/state', { role: 'edit', headers: { 'x-account': 'B' } })]);
  assert.equal(a.account, 'A'); assert.equal(b.account, 'B'); assert.equal(calls, 2);
});

test('H6 归属默认强制：无核定来源跨账户写拒绝', async () => {
  const { session, ex } = setup();
  let applied = 0;
  const r = await ex.execute({ session, route: '/api/holdings',
    body: { action: 'add', code: '600000', qty: 1, accountId: 'B' },
    idempotencyKey: 'key-b18-h6-01',
    apply: async () => { applied++; return { ok: true }; },
    readback: async () => ({ items: [] }) });
  assert.equal(r.status, 403); assert.equal(applied, 0);
});

test('中风险 信封 partial/throttled/halted 不报 ok', () => {
  for (const p of [{ status: 'partial', items: [1] }, { status: 'throttled' },
    { halted: true }, { paused: true }, { freshness: 'delayed' },
    { code: 'PARTIAL' }, { result: 'partial-success' }])
    assert.ok(payloadRejection(p), JSON.stringify(p));
});

test('中风险 敏感同义词键与文本形态脱敏', () => {
  for (const k of ['imei', 'securityAnswer', 'latitude', 'clientId', 'userId',
    'authenticator', 'driversLicense'])
    assert.equal(isSensitiveKey(k), true, k);
  assert.ok(!redactText('recovery: LEAK1').includes('LEAK1'));
  assert.ok(!redactText('IMEI: 123456789012345').includes('123456789012345'));
  assert.ok(!JSON.stringify(stripSensitive({ imei: '123', latitude: 31.2 }))
    .includes('123'));
});

test('中风险 auth store 静默写失败吊销/降级如实 false、签发抛错', () => {
  const store = createMemorySessionStore();
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: store });
  const { token, session } = auth.createSession({ sub: 'alice', role: 'edit' });
  const realSet = store.set;
  store.set = () => {}; // 静默 no-op
  assert.equal(auth.revokeSession(session.sid), false);
  assert.equal(auth.setSessionRole, undefined);
  assert.throws(() => auth.createSession({ sub: 'alice', role: 'edit' }), /未落盘/);
  store.set = realSet;
  assert.equal(auth.revokeSession(session.sid), true);
  assert.equal(auth.verifyToken(token).ok, false);
});

test('中风险 隔离写 receiver read/paper无账户不 verified', async () => {
  let applied = 0;
  const loop = createIsolatedWriteLoop({
    apply: async () => { applied++; return { ok: true, applied: true, id: 'x1' }; },
    readback: async () => ({ items: [{ action: 'start' }] }) });
  assert.equal((await loop.execute({ route: '/api/opportunity-radar/receiver',
    role: 'edit', body: { action: 'read' }, confirmed: true, subject: 'u1',
    idempotencyKey: 'key-b18-iso1' })).ok, false);
  assert.equal((await loop.execute({ route: '/api/paper', role: 'edit',
    body: { action: 'start' }, confirmed: true, subject: 'u1',
    idempotencyKey: 'key-b18-iso2' })).ok, false);
  assert.equal(applied, 0);
});

test('中风险 handler 绝对URL拒绝、BigInt响应可序列化', async () => {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { token } = auth.createSession({ sub: 'alice', role: 'edit' });
  const { ex } = setup();
  const h = createServerHandler({ auth, writeExecutor: ex,
    readHandlers: { '/api/state': async () => ({ ok: true, big: 10n }) } });
  const headers = { authorization: `Bearer ${token}` };
  assert.equal((await h.handle({ method: 'GET', url: 'https://evil.test/api/state', headers })).status, 404);
  assert.equal((await h.handle({ method: 'GET', url: '//evil.test/api/state', headers })).status, 404);
  const ok = await h.handle({ method: 'GET', url: '/api/state', headers });
  assert.equal(ok.status, 200);
  assert.doesNotThrow(() => JSON.stringify(ok.body));
});

test('H3 pipeline 旧池/旧账/超量证据/锁定账户/无code持仓不 candidate', () => {
  const NOW = 1797600000000;
  const ev = (pre, n) => Array.from({ length: n }, (_, i) =>
    ({ id: `${pre}${i + 1}`, code: '600000', value: 2, threshold: 1, op: '>=', time: NOW - 1000, basis: '量价齐升证据' }));
  const ledger = { account: 'A', date: '2026-12-18', revision: 1,
    fingerprint: 'a'.repeat(64), status: 'reconciled', cash: 100000,
    availableCash: 80000, reservedCash: 20000, equity: 110000, marketValue: 10000,
    positions: [{ code: '600000', shares: 1000, cost: 9, available: 1000, frozen: 0 }] };
  const base = () => ({ provenance: 'real', now: NOW, code: '600000', role: 'edit',
    dataDay: '2026-12-18', targetDay: '2026-12-18', isTradingDay: true, minutes: 600,
    quotes: [{ code: '600000', price: 10, prevClose: 9.9, at: NOW - 2000, source: 'src-a' },
      { code: '600000', price: 10.01, prevClose: 9.9, at: NOW - 1000, source: 'src-b' }],
    pools: { '系统精选': { date: '2026-12-18', rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } },
    bars: [{ code: '600000', date: '2026-12-17', open: 9.8, high: 10.1, low: 9.7, close: 10, volume: 1000 }],
    patterns: ev('P', 6), fourteen: ev('F', 14), rules36: ev('R', 36),
    radar: [{ code: '600000', type: 'surge', at: NOW - 3000 }],
    ledgerA: ledger, ledgerB: JSON.parse(JSON.stringify(ledger)),
    positions: [{ code: '600000', qty: 1000, cost: 9, date: '2026-12-17' }],
    account: { accountId: 'A', verified: true, locked: false } });
  assert.equal(runPipeline(base()).verdict.status, 'candidate');
  const oldPool = base(); oldPool.pools = { '系统精选': { date: '2020-01-02', rows: [{ code: '600000', date: '2020-01-02' }] } };
  assert.notEqual(runPipeline(oldPool).verdict.status, 'candidate');
  const oldLedger = base();
  oldLedger.ledgerA = { ...ledger, date: '2020-01-02' };
  oldLedger.ledgerB = { ...ledger, date: '2020-01-02' };
  assert.notEqual(runPipeline(oldLedger).verdict.status, 'candidate');
  const excess = base(); excess.fourteen = ev('F', 28);
  assert.notEqual(runPipeline(excess).verdict.status, 'candidate');
  const locked = base(); locked.account = { verified: true, locked: true };
  assert.notEqual(runPipeline(locked).verdict.status, 'candidate');
  const noCode = base(); noCode.positions = [...base().positions, { qty: 1000000, price: 100 }];
  assert.notEqual(runPipeline(noCode).verdict.status, 'candidate');
  const simBars = base(); simBars.bars = [{ ...base().bars[0], simulated: true }];
  assert.notEqual(runPipeline(simBars).verdict.status, 'candidate');
  const simMode = base(); simMode.quotes = base().quotes.map((q) => ({ ...q, mode: 'simulation' }));
  assert.notEqual(runPipeline(simMode).verdict.status, 'candidate');
});
