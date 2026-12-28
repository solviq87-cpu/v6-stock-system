// 架构收敛第六轮蓝方整改回归：跨账户省略绕过、缺席/echo 假 verified、
// revoked 非布尔真值、容量预留、损坏记录/MAC、issuedSessions 有界、
// atomic claim 毒化/gen 耗尽/ttl 界、late settle 代次守卫、权威/占键超时、
// handler recheck 归属、verifyToken store 抛错 503。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { planWrite, executeWrite, writeVerification }
  from '../public/nova/muse-wiring-write.mjs';
import { createSessionTrustAuthority } from '../public/nova/muse-wiring-envelope.mjs';
import { createServerAuth, createMemorySessionStore }
  from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore, payloadDigest }
  from '../server/muse-server-write.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';

const SECRET = 'batch17b-test-secret-0123456789abcdef-XYZ!';
const RECORD_SECRET = 'batch17b-record-secret-0123456789abcdef!';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ackOk = async () => ({ ok: true });

function setup(opts = {}, sessionOpts = { accountIds: ['acct-A'] }) {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { token, session } = auth.createSession(
    { sub: 'alice', role: 'edit', ...sessionOpts });
  const store = opts.store || createMemoryIdempotencyStore();
  const ex = createWriteExecutor(
    { sessionAuthority: auth.sessionAuthority,
      ...('accountAuthority' in opts ? {} : { accountAuthority: async () => true }),
      ...opts, store });
  return { auth, token, session, store, ex };
}
const watch = { route: '/api/fast-stock-moves/watch',
  body: { code: '600519', enabled: true },
  readback: async () => ({ items: [{ code: '600519', enabled: true }] }) };

test('H1 require 模式省略 accountId/id 资源一律拒绝，权威核定放行', async () => {
  const { session, ex } = setup({ requireAccountOwnership: true, accountAuthority: null });
  let n = 0;
  const apply = async () => { n++; return { ok: true, id: 'x', existed: true }; };
  for (const [route, body, key] of [
    ['/api/holdings', { action: 'remove', id: 'victim-h' }, 'key-h1-0001'],
    ['/api/holdings', { action: 'remove', code: '600519' }, 'key-h1-0002'],
    ['/api/holdings', { action: 'update', id: 'victim-h', code: '600519', qty: 1 }, 'key-h1-0003'],
    ['/api/paper', { action: 'stop' }, 'key-h1-0004'],
    ['/api/paper', { action: 'start' }, 'key-h1-0005'],
    ['/api/paper', { action: 'pause' }, 'key-h1-0006'],
    ['/api/paper', { action: 'resume' }, 'key-h1-0007'],
    ['/api/risk-workbench/alerts', { action: 'ack', id: 'victim-a' }, 'key-h1-0008'],
    ['/api/risk-workbench/alerts', { action: 'update', id: 'victim-a', level: 'high' }, 'key-h1-0009'],
    ['/api/lock/revoke', { id: 'victim-d' }, 'key-h1-0010'],
    ['/api/lock/pending-approve', { req: 'victim-r', allow: true }, 'key-h1-0011'],
    ['/api/lock/devices', { action: 'prune' }, 'key-h1-0012'],
    // id 资源仅靠自报本账户 accountId 也不放行（无权威核 id）
    ['/api/holdings', { action: 'remove', id: 'victim-h', accountId: 'acct-A' }, 'key-h1-0013'],
  ]) {
    const r = await ex.execute({ session, route, body,
      idempotencyKey: key, apply, readback: async () => ({ items: [] }) });
    assert.equal(r.status, 403, `${route} ${JSON.stringify(body)}`);
  }
  assert.equal(n, 0);
  // 本账户 accountId 且无 id 资源：放行
  const ok = await ex.execute({ session, route: '/api/paper',
    body: { action: 'stop', accountId: 'acct-A' }, idempotencyKey: 'key-h1-0014',
    apply, readback: async () => ({ items: [{ accountId: 'acct-A', state: 'stopped' }] }) });
  assert.equal(ok.ok, true);
  // 有 accountAuthority：传 id 资源核定，拒绝他人、放行本人
  const seen = [];
  const b = setup({ requireAccountOwnership: true,
    accountAuthority: async ({ body }) => { seen.push(body.id); return body.id === 'mine-h'; } });
  const denied = await b.ex.execute({ session: b.session, route: '/api/holdings',
    body: { action: 'remove', id: 'victim-h' }, idempotencyKey: 'key-h1-0015',
    apply, readback: async () => ({ items: [] }) });
  assert.equal(denied.status, 403);
  const allowed = await b.ex.execute({ session: b.session, route: '/api/holdings',
    body: { action: 'remove', id: 'mine-h' }, idempotencyKey: 'key-h1-0016',
    apply: async () => ({ ok: true, id: 'mine-h' }),
    readback: async () => ({ items: [] }) });
  assert.equal(allowed.ok, true);
  // batch22 P4：authority 写前+写后复核，allowed 键被核两次
  assert.deepEqual(seen, ['victim-h', 'mine-h', 'mine-h']);
  // paper 无 accountId 有权威核定放行；非 require 无权威也拒绝
  const c = setup({ accountAuthority: async () => true });
  const paperAuth = await c.ex.execute({ session: c.session, route: '/api/paper',
    body: { action: 'stop' }, idempotencyKey: 'key-h1-0017', apply: ackOk,
    readback: async () => ({ items: [{ accountId: 'acct-A', state: 'stopped' }] }) });
  assert.equal(paperAuth.ok, true);
  const d = setup({ accountAuthority: null });
  const paperNoAuth = await d.ex.execute({ session: d.session, route: '/api/paper',
    body: { action: 'stop' }, idempotencyKey: 'key-h1-0018', apply,
    readback: async () => ({ items: [{ accountId: 'acct-B', state: 'stopped' }] }) });
  assert.equal(paperNoAuth.status, 403);
  // holdings add 禁自铸 id；身份字段内部空白拒绝
  assert.equal(planWrite({ route: '/api/holdings', role: 'edit',
    body: { action: 'add', code: '600519', qty: 1, accountId: 'acct-A', id: 'victim' } }).ok, false);
  assert.equal(planWrite({ route: '/api/paper', role: 'edit',
    body: { action: 'start', accountId: 'a b' } }).ok, false);
  // 非 require 无核定来源：日志 ownership-unverified，不冒充已核
  const logs = [];
  const e = setup({ logger: (s) => logs.push(s), requireAccountOwnership: false, accountAuthority: null });
  await e.ex.execute({ session: e.session, route: '/api/holdings',
    body: { action: 'remove', id: 'h1' }, idempotencyKey: 'key-h1-0019',
    apply: async () => ({ ok: true, id: 'h1' }),
    readback: async () => ({ items: [] }) });
  assert.ok(logs.some((l) => l.includes('ownership-unverified')));
});

test('H2 缺席类须 ack 绑定/存在性证明，echo 路由真实后置条件', async () => {
  const { session, ex } = setup();
  let i = 0;
  const run = (route, body, apply, readback) => ex.execute(
    { session, route, body, idempotencyKey: `key-h2-${String(++i).padStart(4, '0')}`,
      apply, readback });
  // ack 仅 ok + 回读空：不 verified
  for (const [route, body] of [
    ['/api/lock/revoke', { id: 'never' }],
    ['/api/risk-workbench/alerts', { action: 'ack', id: 'never' }],
    ['/api/lock/pending-approve', { req: 'never', allow: true }],
    ['/api/holdings', { action: 'remove', id: 'never', accountId: 'acct-A' }],
  ]) {
    const r = await run(route, body, ackOk, async () => ({ items: [] }));
    assert.equal(r.ok, false, route);
    assert.match(r.reason, route === '/api/lock/pending-approve' ? /unknown-route/ : /binding|绑定|存在性|postcondition/);
  }
  // ack 绑定 id / 存在性证明：verified
  assert.equal((await run('/api/lock/revoke', { id: 'd1' },
    async () => ({ ok: true, id: 'd1' }), async () => ({ items: [] }))).ok, true);
  assert.equal((await run('/api/risk-workbench/alerts', { action: 'ack', id: 'a1' },
    async () => ({ ok: true, existed: true }), async () => ({ items: [] }))).ok, true);
  assert.equal((await run('/api/lock/pending-approve', { req: 'r1', allow: false },
    async () => ({ ok: true, req: 'r1', allow: false }),
    async () => ({ items: [] }))).ok, false);
  // 已退役的审批路由对任何载荷均拒绝
  assert.equal((await run('/api/lock/pending-approve', { req: 'r2', allow: true },
    async () => ({ ok: true, req: 'r2', allow: false }),
    async () => ({ items: [] }))).ok, false);
  // alerts 回读行存在且已处理：存在+状态证明
  assert.equal((await run('/api/risk-workbench/alerts', { action: 'ack', id: 'a2' },
    ackOk, async () => ({ items: [{ id: 'a2', state: 'acked' }] }))).ok, true);
  // prune：echo 不证明；ack prunedIds 且回读缺席才 verified
  assert.equal((await run('/api/lock/devices', { action: 'prune' }, ackOk,
    async () => ({ action: 'prune', items: [{ id: 'd1' }] }))).ok, false);
  assert.equal((await run('/api/lock/devices', { action: 'prune' },
    async () => ({ ok: true, prunedIds: ['d0'], remainingCount: 1 }),
    async () => ({ items: [{ id: 'd1' }] }))).ok, true);
  assert.equal((await run('/api/lock/devices', { action: 'prune' },
    async () => ({ ok: true, prunedIds: ['d1'] }),
    async () => ({ items: [{ id: 'd1' }] }))).ok, false);
  // paper toggle：echo+任意状态不证明；ack 绑定结果状态才 verified
  assert.equal((await run('/api/paper', { action: 'toggle', accountId: 'acct-A' },
    ackOk, async () => ({ items: [{ accountId: 'acct-A', state: 'running', action: 'toggle' }] }))).ok, false);
  assert.equal((await run('/api/paper', { action: 'toggle', accountId: 'acct-A' },
    async () => ({ ok: true, nextState: 'stopped', accountId: 'acct-A' }),
    async () => ({ items: [{ accountId: 'acct-A', state: 'stopped' }] }))).ok, true);
  assert.equal((await run('/api/paper', { action: 'toggle', accountId: 'acct-A' },
    async () => ({ ok: true, nextState: 'stopped' }),
    async () => ({ items: [{ accountId: 'acct-A', state: 'running' }] }))).ok, false);
  // receiver read 不是写 verified（不执行 apply）
  let applied = 0;
  const rd = await run('/api/opportunity-radar/receiver', { action: 'read' },
    async () => { applied++; return { ok: true }; },
    async () => ({ action: 'read', enabled: true, revision: 5 }));
  assert.equal(rd.ok, false); assert.equal(applied, 0);
  // receiver prefs 顶层 enabled 一并核对
  assert.equal((await run('/api/opportunity-radar/receiver',
    { action: 'preferences', prefs: { feishu: true }, enabled: false }, ackOk,
    async () => ({ prefs: { feishu: true }, enabled: true, revision: 5 }))).ok, false);
  assert.equal((await run('/api/opportunity-radar/receiver',
    { action: 'preferences', prefs: { feishu: true }, enabled: false }, ackOk,
    async () => ({ prefs: { feishu: true }, enabled: false, revision: 5 }))).ok, true);
  // backtest 无运行绑定不 verified，绑定才 verified
  assert.equal((await run('/api/backtest', {}, ackOk,
    async () => ({ items: [{ result: { sharpe: 1.2 } }] }))).ok, false);
  assert.equal((await run('/api/backtest', {},
    async () => ({ ok: true, runId: 'run-1' }),
    async () => ({ items: [{ runId: 'run-1', result: { sharpe: 1.2 } }] }))).ok, true);
  // 前端 overlay 同口径
  assert.equal(writeVerification('/api/lock/revoke', { id: 'd1' },
    { items: [] }, { ok: true }).ok, false);
  const authority = createSessionTrustAuthority();
  const sess = authority.register({ sub: 'alice', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 1e6 });
  const fe = await executeWrite({
    client: { api: async (r, o) => o.method === 'POST' ? { ok: true }
      : { items: [{ accountId: 'acct-A', state: 'running', action: 'toggle' }] } },
    route: '/api/paper', role: 'edit',
    body: { action: 'toggle', accountId: 'acct-A' },
    confirmed: true, writeEnabled: true, session: sess,
    sessionAuthority: authority });
  assert.equal(fe.ok, false);
});

test('H3 revoked 非布尔真值按吊销判定，publicSession 透传归一化', async () => {
  for (const v of [1, 'true', 'yes', 'revoked', -1]) {
    const ss = createMemorySessionStore();
    const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: ss });
    const { token, session } = auth.createSession({ sub: 'alice', role: 'edit' });
    assert.equal(session.revoked, false);
    const rec = ss.get(session.sid);
    ss.set(session.sid, { ...rec, revoked: v });
    assert.equal(auth.verifyToken(token).ok, false, JSON.stringify(v));
    assert.equal(auth.authorize(session, 'POST', '/api/holdings').allow, false);
    assert.equal(auth.setSessionRole, undefined);
  }
  for (const v of [false, 0, 'false', 'no', null]) {
    const ss = createMemorySessionStore();
    const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: ss });
    const { token, session } = auth.createSession({ sub: 'alice', role: 'edit' });
    ss.set(session.sid, { ...ss.get(session.sid), revoked: v });
    assert.equal(auth.verifyToken(token).ok, true, JSON.stringify(v));
  }
});

test('H4 容量预留：并发不同键不超额，损坏计入，outcome 上限', async () => {
  const { session, ex, store } = setup({ maxEntries: 2 });
  let n = 0;
  const rs = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    ex.execute({ session, ...watch, idempotencyKey: `key-h4-${i}-xxxx`,
      apply: async () => { n++; await sleep(30); return { ok: true }; } })));
  assert.equal(rs.filter((r) => r.ok).length, 2);
  assert.equal(n, 2);
  assert.equal(store.size(), 2);
  assert.ok(rs.some((r) => r.state === 'capacity'));
  // 损坏未过期记录计入容量
  const b = setup({ maxEntries: 2 });
  const t = Date.now();
  for (let i = 0; i < 5; i++)
    b.store.set('poison' + i, { digest: 'zz', createdAt: t,
      expiresAt: t + 3600e3, outcome: { ok: true, state: 'verified', status: 200 } });
  const r = await b.ex.execute({ session: b.session, ...watch,
    idempotencyKey: 'key-h4-corrupt', apply: ackOk });
  assert.equal(r.state, 'capacity');
  // outcome 超上限截断存储，状态保留且可重放
  const c = setup();
  const big = await c.ex.execute({ session: c.session, ...watch,
    idempotencyKey: 'key-h4-big1',
    apply: async () => ({ ok: true, blob: 'x'.repeat(200_000) }) });
  assert.equal(big.ok, true);
  assert.equal(big.truncated, true);
  const replay = await c.ex.execute({ session: c.session, ...watch,
    idempotencyKey: 'key-h4-big1', apply: ackOk });
  assert.equal(replay.replayed, true);
  assert.equal(replay.ok, true);
  // 伪造超大 outcome 记录判损坏
  const d = setup({ accountAuthority: null });
  const scope = createHash('sha256')
    .update('alice\n/api/fast-stock-moves/watch\nkey-h4-big2').digest('hex');
  d.store.set(scope, { digest: payloadDigest(watch.route, watch.body),
    createdAt: t, expiresAt: t + 3600e3,
    outcome: { ok: true, state: 'verified', status: 200,
      result: { blob: 'y'.repeat(200_000) } } });
  const forged = await d.ex.execute({ session: d.session, ...watch,
    idempotencyKey: 'key-h4-big2', apply: ackOk });
  assert.equal(forged.status, 503);
});

test('H5 prune 不删损坏记录，recordSecret MAC 防伪造', async () => {
  const { session, ex, store } = setup();
  let n = 0;
  const args = { session, ...watch, idempotencyKey: 'key-h5-0001',
    apply: async () => { n++; return { ok: true }; } };
  assert.equal((await ex.execute(args)).ok, true);
  const [k, rec] = store.entries()[0];
  store.set(k, { ...rec, expiresAt: 'garbage' });
  const r2 = await ex.execute(args);
  assert.equal(r2.status, 503);
  assert.equal(r2.state, 'store-corrupt');
  assert.equal(n, 1); // 不重执行
  assert.equal(store.size(), 1); // prune 未删损坏记录
  assert.equal(ex.recordMac, 'hmac-sha256-ephemeral'); // 第七轮：未注入亦恒 MAC
  // 有 recordSecret：伪造规整 verified（无 MAC/错 MAC）拒绝，真记录可重放
  const b = setup({ recordSecret: RECORD_SECRET });
  assert.equal(b.ex.recordMac, 'hmac-sha256');
  const scope = createHash('sha256')
    .update('alice\n/api/fast-stock-moves/watch\nkey-h5-0002').digest('hex');
  const t = Date.now();
  b.store.set(scope, { digest: payloadDigest(watch.route, watch.body),
    createdAt: t, expiresAt: t + 3600e3,
    outcome: { ok: true, state: 'verified', status: 200, result: { forged: true } } });
  let applied = 0;
  const forged = await b.ex.execute({ session: b.session, ...watch,
    idempotencyKey: 'key-h5-0002',
    apply: async () => { applied++; return { ok: true }; } });
  assert.equal(forged.status, 503);
  assert.equal(applied, 0);
  const good = { session: b.session, ...watch, idempotencyKey: 'key-h5-0003',
    apply: async () => { applied++; return { ok: true }; } };
  assert.equal((await b.ex.execute(good)).ok, true);
  const replay = await b.ex.execute(good);
  assert.equal(replay.replayed, true);
  assert.equal(applied, 1);
  // 篡改已签记录 outcome 后 MAC 不符判损坏
  const [k2, rec2] = b.store.entries().find(([key]) => key !== scope);
  b.store.set(k2, { ...rec2, outcome: { ...rec2.outcome, result: { forged: 1 } } });
  assert.equal((await b.ex.execute(good)).status, 503);
  assert.throws(() => setup({ recordSecret: 'short' }), /recordSecret/);
});

test('H6 issuedSessions 弱引用有界，verifyToken 不泄漏', async () => {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, maxIssuedSessionsPerSid: 8 });
  const { token, session } = auth.createSession({ sub: 'alice', role: 'edit' });
  const refs = [];
  for (let i = 0; i < 500; i++) refs.push(new WeakRef(auth.verifyToken(token).session));
  if (typeof global.gc === 'function') {
    global.gc(); await sleep(10); global.gc();
    assert.ok(refs.filter((r) => r.deref()).length <= 10,
      '会话对象不应被强引用保留');
  }
  // batch23b M5 口径变更：淘汰不误杀存活会话（软上限），最旧存活
  // 登记 authorize 仍可用，吊销后全部失效（见下）
  const sessions = [];
  for (let i = 0; i < 20; i++) sessions.push(auth.verifyToken(token).session);
  assert.equal(auth.authorize(sessions[0], 'POST', '/api/holdings').allow, true);
  assert.equal(auth.authorize(sessions[19], 'POST', '/api/holdings').allow, true);
  assert.equal(auth.authorize(session, 'POST', '/api/holdings').allow, true);
  // 吊销后全部失效
  assert.equal(auth.revokeSession(session.sid), true);
  assert.equal(auth.authorize(sessions[19], 'POST', '/api/holdings').allow, false);
  assert.equal(auth.verifyToken(token).ok, false);
});

test('中风险 atomic claim：未来毒化/gen 耗尽回收/ttl 界/renew 推进 at', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'claim17b-'));
  const fileFor = (key) => join(dir,
    createHash('sha256').update(String(key).normalize('NFC')).digest('hex') + '.claim');
  assert.throws(() => createAtomicClaimStore({ dir, ttlMs: 8 * 86400e3 }), /ttlMs/);
  assert.throws(() => createAtomicClaimStore({ dir, ttlMs: 40 }), /ttlMs/);
  const cs = createAtomicClaimStore({ dir, ttlMs: 30000 });
  const now = Date.now();
  writeFileSync(fileFor('k-future'), JSON.stringify({ token: 'x', pid: 1,
    at: now + 100 * 365 * 86400e3, gen: 1, ttlMs: 7 * 86400e3,
    expiresAt: now + 100 * 365 * 86400e3 + 7 * 86400e3 }));
  assert.equal((await cs.claim('k-future')).ok, true); // 远期毒化立即回收
  writeFileSync(fileFor('k-gen'), JSON.stringify({ token: 'x', pid: 1,
    at: now - 100000, gen: Number.MAX_SAFE_INTEGER, ttlMs: 30000,
    expiresAt: now - 70000 }));
  const reclaimed = await cs.claim('k-gen');
  assert.equal(reclaimed.ok, true);
  assert.equal(reclaimed.epoch, 1);
  assert.equal(reclaimed.gen, 1);
  assert.equal((await cs.claim('k-gen')).ok, false); // 新持有人受保护
  await reclaimed.release();
  // renew 推进 at 后他人仍判 held（不因 expires-at 超界误偷）
  const short = createAtomicClaimStore({ dir, ttlMs: 1000, graceMs: 0 });
  const held = await short.claim('k-renew');
  assert.equal(held.ok, true);
  await sleep(600);
  assert.equal((await held.renew()).ok, true);
  assert.equal((await short.claim('k-renew')).ok, false);
  await held.release();
});

test('中风险 late settle 代次守卫不覆盖更新记录', async () => {
  // 中央集成:时序窗口放大防负载 flaky(ttl200/sleep150 在并行
  // 全量下 r2 记录先过期致 replayed 丢失);语义不变。
  const { session, ex } = setup({ ttlMs: 900, applyTimeoutMs: 30 });
  let n = 0;
  const base = { session, ...watch, idempotencyKey: 'key-late-001' };
  const r1 = await ex.execute({ ...base,
    apply: async () => { n++; await sleep(1200); return { ok: true }; } });
  assert.equal(r1.state, 'error-unknown');
  await sleep(950); // 首记录过期
  const r2 = await ex.execute({ ...base,
    apply: async () => { n++; return { ok: true }; } });
  assert.equal(r2.state, 'verified');
  await sleep(400); // 迟到 settle 发生，不得覆盖 r2 记录
  const r3 = await ex.execute({ ...base,
    apply: async () => { n++; return { ok: true }; } });
  assert.equal(r3.state, 'verified');
  assert.equal(r3.replayed, true);
  assert.equal(n, 2);
});

test('中风险 accountAuthority/claim 超时截止，readback-failed 带禁换键 note', async () => {
  const a = setup({ accountAuthority: () => new Promise(() => {}),
    accountAuthorityTimeoutMs: 50 });
  const r1 = await a.ex.execute({ session: a.session, ...watch,
    idempotencyKey: 'key-to-0001', apply: ackOk });
  assert.equal(r1.status, 503);
  const b = setup({ recordSecret: RECORD_SECRET, claimStore: { claim: () => new Promise(() => {}) },
    claimWaitMs: 100, applyTimeoutMs: 50 });
  const r2 = await b.ex.execute({ session: b.session, ...watch,
    idempotencyKey: 'key-to-0002', apply: ackOk });
  assert.equal(r2.status, 409);
  const c = setup({ applyTimeoutMs: 25 });
  const r3 = await c.ex.execute({ session: c.session, ...watch,
    idempotencyKey: 'key-to-0003', apply: ackOk,
    readback: async () => { await sleep(80); return { items: [] }; } });
  assert.equal(r3.state, 'readback-failed');
  assert.match(r3.note, /禁止换键/);
});

test('中风险 handler recheck 归属，verifyToken store 抛错 503 不穿透', async () => {
  const ss = createMemorySessionStore();
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: ss });
  const { token, session } = auth.createSession(
    { sub: 'alice', role: 'edit', accountIds: ['acct-A'] });
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority,
    requireAccountOwnership: true });
  const h = createServerHandler({ auth, writeExecutor: ex,
    writeHandlers: { '/api/holdings': {
      apply: async () => {
        ss.set(session.sid, { ...ss.get(session.sid), accountIds: [] });
        return { ok: true, id: 'h1' };
      },
      readback: async () => ({ items: [{ id: 'h1', code: '600519', qty: 100, accountId: 'acct-A' }] }),
    } } });
  const r = await h.handle({ method: 'POST', url: '/api/holdings',
    headers: { authorization: 'Bearer ' + token },
    body: { action: 'add', code: '600519', qty: 100, accountId: 'acct-A',
      idempotencyKey: 'key-hnd-001' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.state, 'unknown');
  // session store 抛错：verifyToken 不抛、handler 503 不 400
  const badStore = { get: () => { throw new Error('db down'); },
    set: () => {}, delete: () => {} };
  const auth2 = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: badStore });
  const v = auth2.verifyToken(token);
  assert.equal(v.ok, false);
  assert.equal(v.reason, 'session-store-unavailable');
  assert.equal(v.status, 503);
  const h2 = createServerHandler({ auth: auth2,
    writeExecutor: createWriteExecutor({ sessionAuthority: auth2.sessionAuthority }),
    writeHandlers: { '/api/holdings': { apply: ackOk,
      readback: async () => ({ items: [] }) } } });
  const r2 = await h2.handle({ method: 'POST', url: '/api/holdings',
    headers: { authorization: 'Bearer ' + token },
    body: { action: 'add', code: '600519', qty: 1, idempotencyKey: 'key-hnd-002' } });
  assert.equal(r2.status, 503);
  // 路径点段原始串拒绝、方法大小写严格
  const dot = await h.handle({ method: 'POST', url: '/api/./holdings',
    headers: { authorization: 'Bearer ' + token }, body: {} });
  assert.equal(dot.status, 404);
  const lower = await h.handle({ method: 'post', url: '/api/holdings',
    headers: { authorization: 'Bearer ' + token }, body: {} });
  assert.equal(lower.status, 405);
});
