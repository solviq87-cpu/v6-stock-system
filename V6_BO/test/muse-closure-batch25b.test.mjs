// 第十三轮红B永久回归：回读毒化值抛错穿透、超时溢出、abort 不取消、
// auth 大数组 DoS/毒化入口、handler 畸形 outcome、canonical 碰撞、
// 原子占键墓碑 epoch/fencing 双耗尽复位。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServerAuth, createMemorySessionStore }
  from '../server/muse-server-auth.mjs';
import { createWriteExecutor, canonicalJson }
  from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { executeWrite, writeVerification }
  from '../public/nova/muse-wiring-write.mjs';
import { createRequestLayer, writeReadback, strictReadbackMatch }
  from '../public/nova/muse-wiring-runtime.mjs';

const SECRET = 'batch25b-secret-0123456789-abcdefghij-klmnop';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BODY = { action: 'add', code: '600000', qty: 100, accountId: 'A' };
const bigintBack = { ok: true, items: [{ code: '600000', qty: 100n, accountId: 'A', action: 'add' }] };

test('strictReadbackMatch 毒化回读不抛：BigInt/循环判不匹配，NaN≠null', () => {
  assert.equal(strictReadbackMatch({ qty: 100 }, { qty: 100n }), false);
  const c = {}; c.self = c;
  assert.equal(strictReadbackMatch({ qty: 100 }, { qty: c }), false);
  assert.equal(strictReadbackMatch({ qty: NaN }, { qty: null }), false);
  assert.equal(strictReadbackMatch({ qty: 100 }, { qty: 100 }), true);
});

test('writeVerification body=null/prefs BigInt 不抛穿', () => {
  assert.equal(writeVerification('/api/holdings', null, { ok: true }, { ok: true }).ok, false);
  const r = writeVerification('/api/opportunity-radar/receiver',
    { action: 'preferences', prefs: { minimumPriority: 5 } },
    { ok: true, receiver: { prefs: { minimumPriority: 5n } } }, { ok: true });
  assert.equal(r.ok, false);
});

test('服务端 executor 回读 BigInt 落终态，重放不重执行', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  let applies = 0;
  const args = { session: s.session, route: '/api/holdings', body: BODY,
    idempotencyKey: 'key-25b-0001',
    apply: async () => { applies++; return { ok: true }; },
    readback: async () => bigintBack };
  const r1 = await ex.execute(args);
  assert.equal(r1.ok, false);
  assert.notEqual(r1.state, 'error-unknown'); // 有终态，非 intent 残留
  const r2 = await ex.execute(args);
  assert.equal(applies, 1);
  assert.equal(r2.replayed, true);
});

test('前端 executeWrite/writeReadback 回读 BigInt 不抛、保留幂等键', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const client = { api: async (route, opts) =>
    opts.method === 'POST' ? { ok: true } : bigintBack };
  const r = await executeWrite({ client, route: '/api/holdings', role: 'edit',
    body: BODY, confirmed: true, writeEnabled: true,
    session: s.session, sessionAuthority: auth.sessionAuthority });
  assert.equal(r.ok, false);
  assert.notEqual(r.state, 'error');
  const auth2 = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s2 = auth2.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const r2 = await writeReadback(client, { route: '/api/holdings', body: BODY,
    role: 'edit', confirm: true, session: s2.session,
    sessionAuthority: auth2.sessionAuthority });
  assert.equal(r2.ok, false);
  assert.ok(r2.idempotencyKey);
});

test('超时钳制：timeoutMs=2^31 不溢出误超时（请求层/executor）', async () => {
  const layer = createRequestLayer(
    { api: async () => { await sleep(30); return { ok: true }; } },
    { timeoutMs: 2 ** 31 });
  assert.deepEqual(await layer.api('/api/holdings', { role: 'edit' }), { ok: true });
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority,
    applyTimeoutMs: 2 ** 31 });
  const r = await ex.execute({ session: s.session, route: '/api/holdings',
    body: BODY, idempotencyKey: 'key-25b-0002',
    apply: async () => { await sleep(30); return { ok: true }; },
    readback: async () => ({ ok: true, items: [{ code: '600000', qty: 100, accountId: 'A', action: 'add' }] }) });
  assert.equal(r.state, 'verified');
});

test('maxRetries=Infinity 不无限重试', async () => {
  let calls = 0;
  const layer = createRequestLayer(
    { api: async () => { calls++; const e = new Error('x'); e.status = 503; throw e; } },
    { maxRetries: Infinity, backoffMs: 0, sleep: async () => {} });
  await assert.rejects(layer.api('/api/holdings', { role: 'edit' }));
  assert.ok(calls <= 11, `calls=${calls}`);
});

test('调用方 abort 竞速取消：client 忽略 signal 不报成功', async () => {
  const ctrl = new AbortController();
  const layer = createRequestLayer(
    { api: async () => { await sleep(200); return { ok: true }; } },
    { timeoutMs: 5000 });
  const p = layer.api('/api/holdings', { role: 'edit', signal: ctrl.signal });
  setTimeout(() => ctrl.abort(), 10);
  await assert.rejects(p, /aborted/);
});

test('auth：稀疏大 accountIds 不展开 DoS、毒化入口 fail-closed、缺 acct 拒绝', async () => {
  const store = createMemorySessionStore();
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET, sessionStore: store });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const rec = { ...store.get(s.session.sid), accountIds: new Array(5_000_000) };
  const authBig = createServerAuth({ ownerSubject: 'u1', secret: SECRET,
    sessionStore: { get: () => rec, set: () => {}, delete: () => {} } });
  const t0 = Date.now();
  assert.equal(authBig.verifyToken(s.token).ok, false);
  assert.ok(Date.now() - t0 < 2000, 'verifyToken 不应被大数组拖住');
  assert.equal(auth.authenticate(
    Object.defineProperty({}, 'authorization', { get() { throw new Error('boom'); } })).ok, false);
  assert.equal(auth.authenticate(null).ok, false);
  const authPoison = createServerAuth({ ownerSubject: 'u1', secret: SECRET,
    sessionStore: { get: () => null, set: () => {}, delete: () => {},
      entries: function* () { yield ['x', null]; throw new Error('iter-boom'); } } });
  assert.equal(typeof authPoison.pruneExpired(), 'number');
  // 缺 acct 的签名载荷（旧签发形态）不跳过账户绑定
  const good = store.get(s.session.sid);
  const payload = { sub: 'u5', sid: s.session.sid,
    iat: good.createdAt, exp: good.expiresAt };
  const pb = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', Buffer.from(SECRET))
    .update('v1.' + pb).digest('base64url');
  assert.equal(auth.verifyToken(`v1.${pb}.${sig}`).ok, false);
});

test('handler POST 畸形 outcome：502 state unknown；BigInt outcome JSON 安全', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const headers = { authorization: 'Bearer ' + s.token };
  const mk = (execute) => createServerHandler({ auth,
    writeExecutor: { execute },
    writeHandlers: { '/api/holdings': { apply: async () => ({ ok: true }) } } });
  for (const bad of [async () => null, async () => ({ ok: true, status: '200' })]) {
    const r = await mk(bad).handle({ method: 'POST', url: '/api/holdings',
      headers, body: BODY });
    assert.equal(r.status, 502);
    assert.equal(r.body.state, 'unknown');
  }
  const r = await mk(async () => ({ ok: true, state: 'verified', status: 200, result: { qty: 100n } }))
    .handle({ method: 'POST', url: '/api/holdings', headers, body: BODY });
  assert.equal(r.status, 200);
  assert.equal(r.body.result.qty, '100');
  assert.doesNotThrow(() => JSON.stringify(r.body));
});

test('server-write prune 迭代器抛错如实 503 不抛穿；canonical 无碰撞且 JSON 安全值不变', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority,
    store: { get: () => null, set: () => {}, delete: () => {},
      entries: function* () { yield ['k', null]; throw new Error('iter-boom'); } } });
  const r = await ex.execute({ session: s.session, route: '/api/holdings',
    body: BODY, idempotencyKey: 'key-25b-0003',
    apply: async () => ({ ok: true }), readback: async () => ({ ok: true }) });
  assert.equal(r.status, 503);
  assert.notEqual(canonicalJson(new Map([['a', 1]])), canonicalJson({ __map: [['a', 1]] }));
  assert.notEqual(canonicalJson({ a: undefined }), canonicalJson({ a: '~u' }));
  assert.notEqual(canonicalJson(123n), canonicalJson('~i123'));
  assert.notEqual(canonicalJson(new Set([1])), canonicalJson({ __set: [1] }));
  assert.equal(canonicalJson({ b: 1, a: 'x' }), '{"a":"x","b":1}');
  assert.equal(canonicalJson([1, 'a', null, true]), '[1,"a",null,true]');
});

test('atomic-claim 旧记录 epoch 缺失 release 后可再占；双耗尽不复位 fencing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'claim25b-'));
  const cs = createAtomicClaimStore({ dir, ttlMs: 60000, graceMs: 0 });
  const h1 = await cs.claim('k1');
  assert.equal(h1.ok, true);
  const f = (await readdir(dir)).find((x) => x.endsWith('.claim'));
  const meta = JSON.parse(await readFile(join(dir, f), 'utf8'));
  delete meta.epoch; // 旧记录形态
  await writeFile(join(dir, f), JSON.stringify(meta));
  assert.equal(await h1.release(), true);
  const h2 = await cs.claim('k1');
  assert.equal(h2.ok, true);
  assert.equal(h2.gen, meta.gen + 1);
  await h2.release();

  const dir2 = await mkdtemp(join(tmpdir(), 'claim25b-'));
  const cs2 = createAtomicClaimStore({ dir: dir2, ttlMs: 1000, graceMs: 0 });
  const g1 = await cs2.claim('k2');
  const f2 = (await readdir(dir2)).find((x) => x.endsWith('.claim'));
  const m2 = JSON.parse(await readFile(join(dir2, f2), 'utf8'));
  m2.gen = Number.MAX_SAFE_INTEGER;
  m2.epoch = Number.MAX_SAFE_INTEGER;
  m2.at = Date.now() - 5000; m2.expiresAt = m2.at + 1000; m2.ttlMs = 1000;
  await writeFile(join(dir2, f2), JSON.stringify(m2));
  const g2 = await cs2.claim('k2');
  assert.equal(g2.ok, false); // 不回收复位 fencingToken=1 碰撞
  assert.equal(g1.fencingToken, 1);
});
