// 架构收敛第五轮红方独立永久回归（中风险清仓）：planWrite 嵌套 prefs
// 白名单/跨账户归属、apply 超时迟到落库、前端信任自铸、幂等存储故障面、
// 跨进程原子占键接线 executor；跨模块/异常/权限/状态污染/虚假成功复攻。
// 反例均为本轮新构造，不复用蓝方测试。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { planWrite, executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { createSessionTrustAuthority } from '../public/nova/muse-wiring-envelope.mjs';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore, payloadDigest, canonicalJson }
  from '../server/muse-server-write.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';

const SECRET = 'batch16-test-secret-0123456789abcdef-XYZ!';
const P = (route, body) => planWrite({ route, role: 'edit', body });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mkExec(store, opts = {}, sessionOpts = {}) {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { session } = auth.createSession({ sub: 'u1', role: 'edit', ...sessionOpts });
  const ex = createWriteExecutor({ store, sessionAuthority: auth.sessionAuthority,
    ...('accountAuthority' in opts ? {} : { accountAuthority: async () => true }), ...opts });
  return { auth, session, ex };
}
const paperArgs = (session, apply, extra = {}) => ({
  session, route: '/api/paper', body: { action: 'start', accountId: 'paper-a' },
  idempotencyKey: 'key-12345678', apply,
  readback: async () => ({ paper: { accountId: 'paper-a', state: 'running' } }),
  ...extra,
});

test('红方16 prefs 白名单/类型域/原型键/per-action 夹带/别名矛盾', () => {
  const R = '/api/opportunity-radar/receiver';
  for (const prefs of [
    { targetUser: 'victim' }, { account: 'other' }, { owner: 'other' },
    { uid: 'x' }, { tenantId: 't' }, { isAdmin: true }, { threshold: -999 },
    { channels: ['a'] }, { notifyTarget: 'victim' }, { minimumPriority: 'high' },
    { minimumPriority: -1 }, { minimumPriority: 1.5 }, { feishu: 'yes' },
    { focus: { nested: 1 } }, { constructor: { prototype: 1 } },
    JSON.parse('{"__proto__":{"polluted":1},"feishu":true}'),
  ]) assert.equal(P(R, { action: 'preferences', prefs }).ok, false, JSON.stringify(prefs));
  assert.equal({}.polluted, undefined);
  assert.equal(P(R, { action: 'preferences', prefs: { feishu: true, minimumPriority: 3 } }).ok, true);
  assert.equal(P(R, { action: 'read', prefs: { feishu: false } }).ok, false);
  assert.equal(P(R, { action: 'read', enabled: false, revision: 9 }).ok, false);
  assert.equal(P(R, { action: 'preferences', prefs: { feishu: true },
    preferences: { feishu: false } }).ok, false);
  assert.equal(P(R, { action: 'preferences', prefs: { enabled: true }, enabled: false }).ok, false);
  assert.equal(P('/api/risk-workbench/alerts',
    { action: 'ack', id: 'a1', level: 'critical', code: '600519' }).ok, false);
  assert.equal(P('/api/risk-workbench/alerts',
    { action: 'create', id: 'forged', code: '600519', level: 'high' }).ok, false);
  assert.equal(P('/api/holdings',
    { action: 'remove', code: '600519', qty: 100, price: 10 }).ok, false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600519',
    qty: 100, quantity: 1, accountId: 'a' }).ok, false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600519',
    qty: 100, price: 10, cost: 99, accountId: 'a' }).ok, false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600519',
    qty: 100, quantity: 100, price: 10, cost: 10, accountId: 'a' }).ok, true);
  assert.equal(P('/api/paper', { action: 'start', accountId: '' }).ok, false);
  assert.equal(P('/api/paper', { action: 'start', accountId: ' paper-a ' }).ok, false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600519', qty: 1,
    prefs: { feishu: true } }).ok, false);
});

test('红方16 跨账户归属：会话清单/权威/强制模式', async () => {
  // 会话清单不含目标账户 -> 403 不执行
  let applied = 0;
  const a = mkExec(createMemoryIdempotencyStore(), {}, { accountIds: ['paper-b'] });
  const r1 = await a.ex.execute(paperArgs(a.session, async () => { applied++; return { ok: true }; }));
  assert.equal(r1.status, 403); assert.equal(applied, 0);
  // 清单含目标 -> 正常
  const b = mkExec(createMemoryIdempotencyStore(), {}, { accountIds: ['paper-a'] });
  assert.equal((await b.ex.execute(paperArgs(b.session, async () => ({ ok: true })))).ok, true);
  // 登记后篡改 accountIds -> 401
  const c = mkExec(createMemoryIdempotencyStore(), {}, { accountIds: ['paper-b'] });
  c.session.accountIds.push('paper-a');
  assert.equal((await c.ex.execute(paperArgs(c.session, async () => ({ ok: true })))).status, 401);
  // accountAuthority 覆盖 id 类资源（alerts ack 他人提醒）
  const d = mkExec(createMemoryIdempotencyStore(), {
    accountAuthority: async ({ body }) => body.id !== 'victim-alert',
  });
  const r4 = await d.ex.execute({ session: d.session, route: '/api/risk-workbench/alerts',
    body: { action: 'ack', id: 'victim-alert' }, idempotencyKey: 'key-12345678',
    apply: async () => { applied++; return { ok: true }; },
    readback: async () => ({ alerts: [] }) });
  assert.equal(r4.status, 403);
  // 权威抛错 -> 503 不执行
  const e = mkExec(createMemoryIdempotencyStore(), {
    accountAuthority: async () => { throw new Error('down'); } });
  assert.equal((await e.ex.execute(paperArgs(e.session,
    async () => { applied++; return { ok: true }; }))).status, 503);
  // 强制模式无核定来源 -> 403
  const f = mkExec(createMemoryIdempotencyStore(), { requireAccountOwnership: true, accountAuthority: null });
  assert.equal((await f.ex.execute(paperArgs(f.session,
    async () => { applied++; return { ok: true }; }))).status, 403);
  assert.equal(applied, 0);
  // 归属撤销后同键重放不回 verified
  const store = createMemoryIdempotencyStore();
  const g = mkExec(store, {}, { accountIds: ['paper-a'] });
  assert.equal((await g.ex.execute(paperArgs(g.session, async () => ({ ok: true })))).ok, true);
  const revoked = g.auth.createSession({ sub: 'u1', role: 'edit', accountIds: [] }).session;
  const rr = await g.ex.execute(paperArgs(revoked, async () => { applied++; return { ok: true }; }));
  assert.equal(rr.status, 403); assert.equal(applied, 0);
});

test('红方16 apply 超时迟到落库：记录更新/重放可见/不重执行', async () => {
  const { session, ex } = mkExec(createMemoryIdempotencyStore(), { applyTimeoutMs: 30 });
  let landed = false; let applies = 0;
  const slow = async () => { applies++; await sleep(120); landed = true; return { ok: true }; };
  const r = await ex.execute(paperArgs(session, slow));
  assert.equal(r.state, 'error-unknown');
  assert.equal(r.lateSettlement, 'pending');
  assert.equal(landed, false);
  await sleep(200);
  assert.equal(landed, true);
  const replay = await ex.execute(paperArgs(session, async () => { applies++; return { ok: true }; }));
  assert.equal(replay.replayed, true);
  assert.equal(replay.state, 'error-unknown');
  assert.equal(replay.lateSettlement, 'completed-unverified');
  assert.equal(applies, 1);
  // 迟到失败同样更新
  const g = mkExec(createMemoryIdempotencyStore(), { applyTimeoutMs: 30 });
  const r2 = await g.ex.execute(paperArgs(g.session,
    async () => { await sleep(80); throw new Error('late boom'); }));
  assert.equal(r2.lateSettlement, 'pending');
  await sleep(160);
  const replay2 = await g.ex.execute(paperArgs(g.session, async () => ({ ok: true })));
  assert.equal(replay2.lateSettlement, 'failed');
  // 前端写超时同口径
  const authority = createSessionTrustAuthority();
  const sess = authority.register({ sub: 'u1', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 1e6 });
  const fr = await executeWrite({
    client: { api: async () => { await sleep(120); return { ok: true }; } },
    route: '/api/paper', role: 'edit', body: { action: 'start', accountId: 'paper-a' },
    confirmed: true, writeEnabled: true, session: sess,
    sessionAuthority: authority, timeoutMs: 30 });
  assert.equal(fr.ok, false); assert.equal(fr.state, 'error-unknown');
  assert.ok(fr.idempotencyKey);
});

test('红方16 前端信任自铸：trusted 恒 false/未验证不报 done', async () => {
  const authority = createSessionTrustAuthority();
  const sess = authority.register({ sub: 'victim', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 1e6 });
  const client = { api: async (r, o) => o.method === 'POST' ? { ok: true, accountId: 'paper-a' }
    : { paper: { accountId: 'paper-a', state: 'running' } } };
  const r = await executeWrite({ client, route: '/api/paper', role: 'edit',
    body: { action: 'start', accountId: 'paper-a' }, confirmed: true,
    writeEnabled: true, session: sess, sessionAuthority: authority });
  assert.equal(r.trusted, false);
  assert.equal(r.authorityRegistered, true);
  const gate = authority.gate({ session: sess, role: 'edit' });
  assert.equal(gate.trusted, false); assert.equal(gate.registered, true);
  // 旧开关不能授权发起请求。
  let calls = 0;
  const r2 = await executeWrite({ client: { api: async () => { calls++; } }, route: '/api/paper', role: 'edit',
    body: { action: 'start', accountId: 'paper-a' }, confirmed: true,
    writeEnabled: true, allowUntrusted: true });
  assert.equal(calls, 0);
  assert.equal(r2.ok, false); assert.equal(r2.state, 'unauthorized');
  assert.equal(r2.trusted, false);
});

test('红方16 幂等存储故障面：毒化/损坏/entries/set 静默/异步/容量', async () => {
  const scope = createHash('sha256').update('u1\n/api/paper\nkey-12345678').digest('hex');
  const digest = payloadDigest('/api/paper', { action: 'start', accountId: 'paper-a' });
  let applied = 0;
  const apply = async () => { applied++; return { ok: true }; };
  // 毒化 verified（远期过期）不回放不执行
  let store = createMemoryIdempotencyStore();
  store.set(scope, { digest, createdAt: Date.now(), expiresAt: Date.now() + 1e12,
    outcome: { ok: true, state: 'verified', status: 200 } });
  let m = mkExec(store);
  let r = await m.ex.execute(paperArgs(m.session, apply));
  assert.equal(r.status, 503); assert.equal(r.state, 'store-corrupt');
  // outcome 缺失不抛错
  store = createMemoryIdempotencyStore();
  store.set(scope, { digest, createdAt: Date.now(), expiresAt: Date.now() + 1e6 });
  m = mkExec(store);
  r = await m.ex.execute(paperArgs(m.session, apply));
  assert.equal(r.status, 503);
  // ok/state 矛盾记录拒绝
  store = createMemoryIdempotencyStore();
  store.set(scope, { digest, createdAt: Date.now(), expiresAt: Date.now() + 1e6,
    outcome: { ok: true, state: 'error-unknown', status: 500 } });
  m = mkExec(store);
  assert.equal((await m.ex.execute(paperArgs(m.session, apply))).status, 503);
  // entries 抛错 fail-closed 不执行
  store = { get: () => null, set: () => {}, delete: () => {},
    entries: () => { throw new Error('entries down'); } };
  m = mkExec(store);
  r = await m.ex.execute(paperArgs(m.session, apply));
  assert.equal(r.status, 503); assert.equal(applied, 0);
  // prune delete 抛错不穿透；set 静默无-op 意图未确认落盘 batch70 禁止 apply
  store = { get: () => null, set: () => {}, delete: () => { throw new Error('del'); },
    entries: () => [['k', { expiresAt: 1 }]] };
  m = mkExec(store);
  r = await m.ex.execute(paperArgs(m.session, apply));
  assert.equal(r.state, 'store-unavailable'); assert.equal(applied, 0);
  // set 静默无-op：batch70 意图验读失败禁止 apply，不落影子冒充 verified
  store = { get: () => null, set: () => {}, delete: () => {}, entries: () => [] };
  m = mkExec(store);
  const before = applied;
  r = await m.ex.execute(paperArgs(m.session, apply));
  assert.equal(r.state, 'store-unavailable'); assert.equal(applied, before);
  // 异步 store（get 返回 Promise）fail-closed
  store = { get: async () => null, set: () => {}, delete: () => {} };
  m = mkExec(store);
  r = await m.ex.execute(paperArgs(m.session, apply));
  assert.equal(r.status, 503); assert.equal(applied, before);
  // 无 entries/size 容量计数生效
  store = { get: () => null, set: () => { throw new Error('disk'); }, delete: () => {} };
  m = mkExec(store, { maxEntries: 1 });
  // batch70 store 恒抛错：意图未落盘 503，不执行不占容量冒充成功
  assert.equal((await m.ex.execute(paperArgs(m.session, apply))).state, 'store-unavailable');
  r = await m.ex.execute(paperArgs(m.session, apply, { idempotencyKey: 'key-87654321' }));
  assert.equal(r.state, 'store-unavailable'); assert.equal(applied, before);
  // canonical 区分 NaN/null/undefined/Map 与普通对象
  assert.notEqual(canonicalJson({ a: NaN }), canonicalJson({ a: null }));
  assert.notEqual(canonicalJson({ a: undefined }), canonicalJson({ a: null }));
  assert.notEqual(canonicalJson({ a: new Map([['x', 1]]) }), canonicalJson({ a: {} }));
});

test('红方16 跨进程原子占键接线 executor：双进程模拟只执行一次', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'claim16-'));
  const claimStore = createAtomicClaimStore({ dir, ttlMs: 5000, graceMs: 100 });
  // 两个 store 门面共享同一 Map（模拟跨进程共享持久化），inFlight 不共享
  const shared = new Map();
  const facade = () => ({
    get: (k) => shared.get(k) ?? null,
    set: (k, v) => { shared.set(k, v); },
    delete: (k) => { shared.delete(k); },
    entries: () => [...shared.entries()],
  });
  const a = mkExec(facade(), { claimStore, recordSecret: 'b16-record-secret-71ac09e3f5b648d2a90c1e7f34b68502' });
  const b = mkExec(facade(), { claimStore, recordSecret: 'b16-record-secret-71ac09e3f5b648d2a90c1e7f34b68502' });
  let applies = 0; const fences = [];
  const slowApply = async (body, ctx) => {
    applies++; fences.push(ctx.fencingToken);
    await sleep(150); return { ok: true };
  };
  const [r1, r2] = await Promise.all([
    a.ex.execute(paperArgs(a.session, slowApply)),
    b.ex.execute(paperArgs(b.session, slowApply)),
  ]);
  assert.equal(applies, 1);
  assert.equal(r1.ok, true); assert.equal(r2.ok, true);
  assert.ok(r1.replayed === true || r2.replayed === true);
  assert.ok(Number.isSafeInteger(fences[0]));
  // 占键故障 fail-closed 不执行
  const c = mkExec(createMemoryIdempotencyStore(), {
    recordSecret: 'b16-record-secret-71ac09e3f5b648d2a90c1e7f34b68502',
    claimStore: { claim: async () => { throw new Error('fs down'); } } });
  const r3 = await c.ex.execute(paperArgs(c.session,
    async () => { applies++; return { ok: true }; }));
  assert.equal(r3.status, 503); assert.equal(applies, 1);
  // 占键被他人持有且无终态：等待超时 409 不执行
  const held = await claimStore.claim('held-key-scope');
  assert.equal(held.ok, true);
  const d = mkExec(createMemoryIdempotencyStore(), {
    recordSecret: 'b16-record-secret-71ac09e3f5b648d2a90c1e7f34b68502',
    claimStore: { claim: async () => ({ ok: false, reason: 'held' }) },
    claimWaitMs: 120 });
  const r4 = await d.ex.execute(paperArgs(d.session,
    async () => { applies++; return { ok: true }; }));
  assert.equal(r4.status, 409); assert.equal(r4.state, 'in-progress');
  assert.equal(applies, 1);
  await held.release();
  // 续租失败中止 apply，结果未知不报成功
  const e2 = mkExec(createMemoryIdempotencyStore(), {
    recordSecret: 'b16-record-secret-71ac09e3f5b648d2a90c1e7f34b68502',
    applyTimeoutMs: 5000,
    claimStore: { claim: async () => ({ ok: true, gen: 1, fencingToken: 1,
      expiresAt: Date.now() + 300, renew: async () => ({ ok: false }),
      release: async () => {} }) } });
  let aborted = false;
  const r5 = await e2.ex.execute(paperArgs(e2.session, async (body, ctx) => {
    await new Promise((res) => {
      ctx.signal.addEventListener('abort', () => { aborted = true; res(); });
      setTimeout(res, 3000).unref?.();
    });
    return { ok: true };
  }));
  assert.equal(r5.state, 'error-unknown');
  assert.equal(aborted, true);
});

test('红方16 跨模块：handler 头体幂等键不一致/自报角色仍拒绝', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { token } = auth.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['paper-a'] });
  const ex = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority, accountAuthority: async () => true });
  let applied = 0;
  const handler = createServerHandler({ auth, writeExecutor: ex,
    writeHandlers: { '/api/paper': {
      apply: async () => { applied++; return { ok: true }; },
      readback: async () => ({ paper: { accountId: 'paper-a', state: 'running' } }),
    } } });
  const bad = await handler.handle({ method: 'POST', url: '/api/paper',
    headers: { authorization: `Bearer ${token}`, 'x-idempotency-key': 'header-key-1' },
    body: { action: 'start', accountId: 'paper-a', idempotencyKey: 'body-key-999' } });
  assert.equal(bad.status, 400); assert.equal(applied, 0);
  const good = await handler.handle({ method: 'POST', url: '/api/paper',
    headers: { authorization: `Bearer ${token}`, 'x-idempotency-key': 'header-key-1',
      'x-role': 'view' },
    body: { action: 'start', accountId: 'paper-a', idempotencyKey: 'header-key-1' } });
  assert.equal(good.status, 200); assert.equal(applied, 1);
  // 跨账户经 handler 同样拒绝
  const cross = await handler.handle({ method: 'POST', url: '/api/paper',
    headers: { authorization: `Bearer ${token}`, 'x-idempotency-key': 'header-key-2' },
    body: { action: 'start', accountId: 'paper-victim' } });
  assert.equal(cross.status, 403); assert.equal(applied, 1);
});
