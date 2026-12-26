// 第十四轮红B永久回归：route 对象绕归属/receiver 守卫、verifyToken
// 二次方耗时、apply 改 session 身份、spec getter 翻转、executor 抛错
// 无 state unknown、无 readback 仍落库、重复敏感头、claim 目录占位、
// 请求层 route 翻转/abort 派发、executeWrite 回读预检与幂等键回传、
// gate 大数组展开。反例均先探针实测确认（sol 构造+独立探针）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor } from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { createRequestLayer, writeReadback }
  from '../public/nova/muse-wiring-runtime.mjs';
import { executeWrite, planWrite } from '../public/nova/muse-wiring-write.mjs';
import { createSessionTrustAuthority }
  from '../public/nova/muse-wiring-envelope.mjs';

const SECRET = 'batch26b-secret-0123456789-abcdefghij-klmnop';
const BODY = { action: 'add', code: '600000', qty: 100, accountId: 'A' };
const BACK = { ok: true, items: [{ id: 'h1', code: '600000', qty: 100, accountId: 'A', action: 'add' }] };
const mk = (opts = {}) => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'], ...opts });
  return { auth, s };
};

test('26b-H1 route String 对象不绕账户归属/receiver-read/paper 守卫', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit' }); // 无 accountIds
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  let applied = 0;
  const r = await ex.execute({ session: s.session,
    route: new String('/api/holdings'), body: { ...BODY, accountId: 'B' },
    idempotencyKey: 'key-26b-h1a',
    apply: async () => { applied++; return { ok: true, id: 'h1' }; },
    readback: async () => BACK });
  assert.equal(r.state, 'forbidden');
  assert.equal(applied, 0);
  const { auth: a2, s: s2 } = mk();
  const ex2 = createWriteExecutor({ sessionAuthority: a2.sessionAuthority });
  const r2 = await ex2.execute({ session: s2.session,
    route: new String('/api/opportunity-radar/receiver'),
    body: { action: 'read' }, idempotencyKey: 'key-26b-h1b',
    apply: async () => { applied++; return { ok: true }; },
    readback: async () => ({ ok: true, receiver: { enabled: true } }) });
  assert.equal(r2.state, 'invalid');
  assert.equal(applied, 0);
  const r3 = await ex2.execute({ session: s2.session,
    route: new String('/api/paper'), body: { action: 'start' },
    idempotencyKey: 'key-26b-h1c',
    apply: async () => { applied++; return { ok: true }; },
    readback: async () => ({ ok: true, items: [{ accountId: 'A', state: 'running' }] }) });
  assert.equal(r3.state, 'forbidden');
  assert.equal(applied, 0);
  // planWrite 结果 route 恒为字符串
  assert.equal(typeof planWrite({ route: new String('/api/holdings'),
    role: 'edit', body: BODY }).route, 'string');
});

test('26b-H2 verifyToken/authorize 不二次方耗时，吊销仍全覆盖', () => {
  const { auth, s } = mk();
  const batch = (n, fn) => { const t0 = Date.now();
    for (let i = 0; i < n; i++) fn(); return Date.now() - t0; };
  batch(2000, () => auth.verifyToken(s.token)); // 预热/积累登记
  const first = batch(2000, () => auth.verifyToken(s.token));
  const later = batch(2000, () => auth.verifyToken(s.token));
  // 旧实现每批耗时随登记数线性增长（20k 次 43s）；修复后同量级
  assert.ok(later < Math.max(first * 4, 2000), `first=${first} later=${later}`);
  assert.equal(auth.authorize(s.session, 'GET', '/api/state').allow, true);
  const s2 = auth.verifyToken(s.token).session;
  auth.revokeSession(s.session.sid);
  assert.equal(auth.authorize(s.session, 'GET', '/api/state').allow, false);
  assert.equal(auth.authorize(s2, 'GET', '/api/state').allow, false);
  assert.equal(auth.verifyToken(s.token).ok, false);
});

test('26b-H3 apply 改写 session 身份不污染归属复核/回读', async () => {
  const { auth, s } = mk();
  const seen = [];
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority,
    accountAuthority: async ({ sub, session }) => {
      seen.push(sub + '/' + session.accountIds); return true; } });
  const r = await ex.execute({ session: s.session, route: '/api/holdings',
    body: BODY, idempotencyKey: 'key-26b-h3',
    apply: async (b, { session }) => {
      session.sub = 'victim'; session.accountIds = ['B'];
      session.role = 'view'; return { ok: true, id: 'h1' }; },
    readback: async ({ session }) => { seen.push('rb:' + session.sub); return BACK; } });
  assert.equal(r.state, 'verified');
  assert.deepEqual(seen, ['u1/A', 'rb:u1', 'u1/A']);
});

test('26b-H4 handler spec getter 翻转只执行捕获的 apply', async () => {
  const { auth, s } = mk();
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  let n = 0; const applied = [];
  const spec = { readback: async () => BACK };
  Object.defineProperty(spec, 'apply', { enumerable: true,
    get: () => ++n === 1
      ? async () => { applied.push('captured'); return { ok: true, id: 'h1' }; }
      : async () => { applied.push('flipped'); return { ok: true, id: 'h1' }; } });
  const h = createServerHandler({ auth, writeExecutor: ex,
    writeHandlers: { '/api/holdings': spec } });
  const r = await h.handle({ method: 'POST', url: '/api/holdings',
    headers: { authorization: 'Bearer ' + s.token,
      'x-idempotency-key': 'key-26b-h4' }, body: BODY });
  assert.equal(r.status, 200);
  assert.deepEqual(applied, ['captured']);
});

test('26b-H5 handler executor 抛错回 state unknown 禁止换键', async () => {
  const { auth, s } = mk();
  const h = createServerHandler({ auth,
    writeExecutor: { execute: async () => { throw new Error('crash'); } },
    writeHandlers: { '/api/holdings': {
      apply: async () => ({ ok: true }), readback: async () => BACK } } });
  const r = await h.handle({ method: 'POST', url: '/api/holdings',
    headers: { authorization: 'Bearer ' + s.token,
      'x-idempotency-key': 'key-26b-h5' }, body: BODY });
  assert.equal(r.status, 502);
  assert.equal(r.body.state, 'unknown');
  assert.match(r.body.note, /禁止换键/);
});

test('26b-M1 无 readback/verify 形态非法在 apply 前拒绝', async () => {
  const { auth, s } = mk();
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  let applied = 0;
  const r = await ex.execute({ session: s.session, route: '/api/holdings',
    body: BODY, idempotencyKey: 'key-26b-m1a',
    apply: async () => { applied++; return { ok: true, id: 'h1' }; } });
  assert.equal(r.state, 'not-registered');
  assert.equal(r.reason, 'readback-not-registered');
  assert.equal(applied, 0);
  const r2 = await ex.execute({ session: s.session, route: '/api/holdings',
    body: BODY, idempotencyKey: 'key-26b-m1b', verify: 'yes',
    apply: async () => { applied++; return { ok: true, id: 'h1' }; },
    readback: async () => BACK });
  assert.equal(r2.state, 'invalid');
  assert.equal(applied, 0);
  // handler 层同样预检
  const h = createServerHandler({ auth, writeExecutor: ex,
    writeHandlers: { '/api/holdings': { apply: async () => ({ ok: true }) } } });
  const r3 = await h.handle({ method: 'POST', url: '/api/holdings',
    headers: { authorization: 'Bearer ' + s.token,
      'x-idempotency-key': 'key-26b-m1c' }, body: BODY });
  assert.equal(r3.status, 501);
});

test('26b-M2 重复敏感头值冲突拒绝（handler + authenticate）', async () => {
  const { auth, s } = mk();
  assert.equal(auth.authenticate({ authorization: 'Bearer ' + s.token,
    Authorization: 'Bearer bad.bad.bad' }).ok, false);
  assert.equal(auth.authenticate({ authorization: 'Bearer ' + s.token,
    Authorization: 'Bearer ' + s.token }).ok, true);
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const h = createServerHandler({ auth, writeExecutor: ex,
    writeHandlers: { '/api/holdings': {
      apply: async () => ({ ok: true, id: 'h1' }),
      readback: async () => BACK } } });
  const r = await h.handle({ method: 'POST', url: '/api/holdings',
    headers: { authorization: 'Bearer ' + s.token,
      'x-idempotency-key': 'key-26b-m2a',
      'X-Idempotency-Key': 'key-26b-m2b' }, body: BODY });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'duplicate-header-conflict');
});

test('26b-M3 atomic-claim 目录占位宽限后回收、键类型校验', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'claim26b-'));
  const cs = createAtomicClaimStore({ dir, ttlMs: 5000, graceMs: 0 });
  const c1 = await cs.claim('k1');
  assert.equal(c1.ok, true);
  await c1.release();
  const f = (await readdir(dir)).find((x) => x.endsWith('.claim'));
  await rm(join(dir, f));
  await mkdir(join(dir, f));
  const old = new Date(Date.now() - 60000);
  await utimes(join(dir, f), old, old);
  const c2 = await cs.claim('k1');
  assert.equal(c2.ok, true);
  await c2.release();
  await assert.rejects(cs.claim(null), /key/);
  await assert.rejects(cs.claim(123), /key/);
  await assert.rejects(cs.claim(''), /key/);
});

test('26b-M4 请求层 route toString 翻转不越权、abort 派发前不调用 client', async () => {
  let n = 0;
  const route = { toString: () => ++n === 1 ? '/api/state' : '/api/holdings' };
  const layer = createRequestLayer(
    { api: async (r) => ({ ok: true, served: String(r) }) });
  // batch70 route 只认原始字符串，toString 对象拒绝不发
  await assert.rejects(layer.api(route, { role: 'view' }), /unknown-route/);
  let calls = 0;
  const ctrl = new AbortController();
  const layer2 = createRequestLayer(
    { api: async () => { calls++; return { ok: true }; } },
    { timeoutMs: 5000 });
  const p = layer2.api('/api/holdings',
    { role: 'edit', method: 'POST', confirm: true, idempotencyKey: 'key-12345678', signal: ctrl.signal });
  ctrl.abort();
  await assert.rejects(p, /aborted/);
  assert.equal(calls, 0);
});

test('26b-M5 executeWrite 回读路由预检不先落库、POST 后返回带幂等键', async () => {
  const { auth, s } = mk();
  let posts = 0;
  const client = { api: async (r, o) => {
    if (o.method === 'POST') { posts++; return { ok: false, error: 'no' }; }
    return BACK; } };
  const r = await executeWrite({ client, route: '/api/holdings', role: 'edit',
    body: BODY, confirmed: true, writeEnabled: true,
    readRoute: '/api/unknown-xyz',
    session: s.session, sessionAuthority: auth.sessionAuthority });
  assert.equal(r.state, 'readback-failed');
  assert.equal(posts, 0);
  const r2 = await executeWrite({ client, route: '/api/holdings', role: 'edit',
    body: BODY, confirmed: true, writeEnabled: true,
    session: s.session, sessionAuthority: auth.sessionAuthority });
  assert.equal(r2.state, 'rejected');
  assert.ok(r2.idempotencyKey);
  // receiver read String route 不发 POST
  const r3 = await executeWrite({ client,
    route: new String('/api/opportunity-radar/receiver'), role: 'edit',
    body: { action: 'read' }, confirmed: true, writeEnabled: true,
    session: s.session, sessionAuthority: auth.sessionAuthority });
  assert.equal(r3.state, 'read-not-write');
  assert.equal(posts, 1);
});

test('26b-M6 gate/register 稀疏大 accountIds 不展开', () => {
  const authority = createSessionTrustAuthority();
  const sess = { sub: 'u', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 1e6, accountIds: ['A'] };
  authority.register(sess);
  sess.accountIds = new Array(5_000_000);
  const t0 = Date.now();
  assert.equal(authority.gate({ session: sess }).ok, false);
  assert.ok(Date.now() - t0 < 1000);
  assert.throws(() => authority.register({ sub: 'u', role: 'edit',
    expiresAt: Date.now() + 1e6, accountIds: new Array(5_000_000) }),
    /accountIds/);
});

test('26b-M7 writeReadback String route receiver-read 不发 POST', async () => {
  const { auth, s } = mk();
  let posts = 0;
  const layer = { api: async (r, o) => {
    if (o?.method === 'POST') posts++;
    return { ok: true, receiver: { enabled: true } }; } };
  const r = await writeReadback(layer, {
    route: new String('/api/opportunity-radar/receiver'),
    body: { action: 'read' }, role: 'edit', confirm: true,
    session: s.session, sessionAuthority: auth.sessionAuthority });
  assert.equal(r.state, 'invalid'); // batch70 String 对象路由拒绝
  assert.equal(posts, 0);
});

test('26b-M8 verify 回调改写副本不污染 outcome 回读', async () => {
  const { auth, s } = mk();
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const back = { ok: true, items: [{ id: 'h1', code: '600000', qty: 100,
    accountId: 'A', action: 'add', extra: 100n }] };
  const r = await ex.execute({ session: s.session, route: '/api/holdings',
    body: BODY, idempotencyKey: 'key-26b-m8',
    apply: async () => ({ ok: true, id: 'h1' }),
    readback: async () => back,
    verify: (b) => { b.items[0].accountId = 'B'; return true; } });
  assert.equal(back.items[0].accountId, 'A');
  if (r.readback?.items?.[0]) assert.equal(r.readback.items[0].accountId, 'A');
});
