// 第十二轮红B+蓝B永久回归：请求层去重串户变体、前端写闭环中途吊销、
// 服务端重入 authority 递归、session getter 翻转、handler 快照、
// 原子占键 gen 非法 fencing 复位、吊销墓碑合法 sid 限定。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { createRequestLayer, writeReadback }
  from '../public/nova/muse-wiring-runtime.mjs';

const SECRET = 'batch24b-secret-0123456789-abcdefghij-klmnop';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BODY = { action: 'add', code: '600000', qty: 1, accountId: 'A' };
const READBACK = async () => ({ items: [{ id: 'h1', code: '600000', qty: 1, accountId: 'A' }] });

test('请求层头值强转碰撞不去重：逗号串 vs 数组/数字串 vs 数字', async () => {
  let calls = 0;
  const layer = createRequestLayer({ api: async (r, o) => {
    calls++; await sleep(15); return { calls, hdr: o.headers }; } });
  const [a, b] = await Promise.all([
    layer.api('/api/holdings', { role: 'edit', headers: { authorization: 'Bearer x,y' } }),
    layer.api('/api/holdings', { role: 'edit', headers: { authorization: ['Bearer x', 'y'] } }),
  ]);
  assert.equal(calls, 2);
  assert.notDeepEqual(a.hdr, b.hdr);
  let calls2 = 0;
  const layer2 = createRequestLayer({ api: async () => { calls2++; await sleep(15); return { calls2 }; } });
  await Promise.all([
    layer2.api('/api/holdings', { role: 'edit', headers: { 'x-n': '1' } }),
    layer2.api('/api/holdings', { role: 'edit', headers: { 'x-n': 1 } }),
  ]);
  assert.equal(calls2, 2);
});

test('请求层 opts 快照：调用后改写 body/getter 翻转不串户', async () => {
  const layer = createRequestLayer({ api: async (r, o) => {
    await sleep(10); return { seen: o.body?.accountId }; } });
  const body = { accountId: 'A' };
  const p1 = layer.api('/api/holdings', { role: 'edit', body });
  body.accountId = 'VICTIM';
  const p2 = layer.api('/api/holdings', { role: 'edit', body: { accountId: 'A' } });
  assert.equal((await p1).seen, 'A');
  assert.equal((await p2).seen, 'A');

  let n = 0;
  const layer2 = createRequestLayer({ api: async (r, o) => ({ seen: o.body?.accountId }) });
  const opts = { role: 'edit',
    get body() { return { accountId: (++n === 1 ? 'A' : 'VICTIM') }; } };
  assert.equal((await layer2.api('/api/holdings', opts)).seen, 'A');
  assert.equal(n, 1);
});

test('前端写闭环写期间吊销：executeWrite/writeReadback 不报成功', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { session } = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const client = { api: async (route, o) => {
    if (o.method === 'POST') { auth.revokeSession(session.sid); return { ok: true, id: 'h1' }; }
    return { items: [{ id: 'h1', code: '600000', qty: 1, accountId: 'A' }] }; } };
  const r = await executeWrite({ client, route: '/api/holdings', role: 'edit',
    confirmed: true, writeEnabled: true, session,
    sessionAuthority: auth.sessionAuthority, body: { ...BODY } });
  assert.equal(r.ok, false);
  assert.equal(r.state, 'error-unknown');
  assert.equal(r.reason, 'session-revoked-mid-write');

  const auth2 = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s2 = auth2.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] }).session;
  const layer = { api: async (route, o) => {
    if (o?.method === 'POST') { auth2.revokeSession(s2.sid); return { ok: true, id: 'h1' }; }
    return { items: [{ id: 'h1', code: '600000', qty: 1, accountId: 'A' }] }; } };
  const r2 = await writeReadback(layer, { route: '/api/holdings', role: 'edit',
    confirm: true, session: s2, sessionAuthority: auth2.sessionAuthority,
    body: { ...BODY } });
  assert.equal(r2.ok, false);
  assert.equal(r2.state, 'error-unknown');
});

test('服务端重入同键在 accountAuthority 前拦截，不递归放大', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { session } = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  let authCalls = 0, applies = 0, inner;
  const ex = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority,
    // 旧顺序内层 execute 会先触发本 authority（其再重入可递归放大）；
    // 新顺序内层在 authority 前被拦截，计数只含外层初检+回读复核。
    accountAuthority: async () => { authCalls++; return true; } });
  const r = await ex.execute({ session, route: '/api/holdings', body: { ...BODY },
    idempotencyKey: 'key-24b-reentry',
    apply: async () => {
      applies++;
      inner = await ex.execute({ session, route: '/api/holdings', body: { ...BODY },
        idempotencyKey: 'key-24b-reentry',
        apply: async () => { applies++; return { ok: true, id: 'h1' }; },
        readback: READBACK });
      return { ok: true, id: 'h1' };
    },
    readback: READBACK });
  assert.equal(r.ok, true);
  assert.equal(applies, 1);
  assert.equal(inner.state, 'error-unknown');
  // 外层 1 次 + 回读后复核 1 次；内层不得再触发 authority 递归
  assert.equal(authCalls, 2);
});

test('服务端 session 身份 getter 翻转拒绝，apply 不见伪 sid', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { session } = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const realSid = session.sid;
  let reads = 0;
  Object.defineProperty(session, 'sid', { configurable: true,
    get() { reads++; return reads === 4 ? 'VICTIM-SID' : realSid; } });
  const ex = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority, accountAuthority: async () => true });
  let applied = 0;
  const r = await ex.execute({ session, route: '/api/holdings', body: { ...BODY },
    idempotencyKey: 'key-24b-sidflip',
    apply: async () => { applied++; return { ok: true, id: 'h1' }; },
    readback: READBACK });
  assert.equal(r.ok, false);
  assert.equal(r.status, 401);
  assert.equal(applied, 0);
});

test('服务端 body 嵌套 getter 翻转：校验与 apply 同一份克隆', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { session } = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const ex = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority });
  let reads = 0;
  const prefs = {};
  Object.defineProperty(prefs, 'enabled', { enumerable: true,
    get() { reads++; return reads === 1 ? true : false; } });
  let appliedBody;
  const r = await ex.execute({ session, route: '/api/opportunity-radar/receiver',
    body: { action: 'preferences', prefs },
    idempotencyKey: 'key-24b-prefsflip',
    apply: async (b) => { appliedBody = b; return { ok: true }; },
    readback: async () => ({ prefs: { enabled: true } }) });
  assert.equal(appliedBody.prefs.enabled, true);
  assert.equal(reads, 1);
});

test('handler 正文/头快照：apply 期间改写不影响复核口径', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { token } = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  const ex = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority });
  const body = { ...BODY, idempotencyKey: 'key-24b-handler' };
  const headers = { authorization: 'Bearer ' + token };
  const handler = createServerHandler({ auth, writeExecutor: ex,
    writeHandlers: { '/api/holdings': {
      apply: async () => {
        body.accountId = null; // 旧口径 ownedBefore 被改写跳过复核
        headers.authorization = 'Bearer forged';
        return { ok: true, id: 'h1' };
      },
      readback: READBACK } } });
  const r = await handler.handle({ method: 'POST', url: '/api/holdings', headers, body });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  // 毒化 headers getter 如实 400 不抛穿
  const poison = {};
  Object.defineProperty(poison, 'authorization', { enumerable: true,
    get() { throw new Error('boom'); } });
  const r2 = await handler.handle({ method: 'GET', url: '/api/holdings', headers: poison });
  assert.equal(r2.status, 400);
});

test('原子占键 gen/epoch 非法 held-unknown，fencing 不复位', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'batch24b-claims-'));
  const fileFor = (key) => join(dir,
    createHash('sha256').update(key).digest('hex') + '.claim');
  const now = Date.now();
  const cs = createAtomicClaimStore({ dir, ttlMs: 5000, graceMs: 0 });
  await writeFile(fileFor('k-badgen'), JSON.stringify({ token: 'old', pid: 1,
    at: now - 10000, gen: 'x', epoch: 'y', ttlMs: 1000, expiresAt: now - 9000 }));
  const c1 = await cs.claim('k-badgen');
  assert.equal(c1.ok, false);
  assert.equal(c1.reason, 'held-unknown');
  await writeFile(fileFor('k-neggen'), JSON.stringify({ token: 'old', pid: 1,
    at: now - 10000, gen: -3, epoch: 0, ttlMs: 1000, expiresAt: now - 9000 }));
  assert.equal((await cs.claim('k-neggen')).ok, false);
  // 合法过期占位仍可回收且 gen 推进
  await writeFile(fileFor('k-good'), JSON.stringify({ token: 'old', pid: 1,
    at: now - 10000, gen: 7, epoch: 0, ttlMs: 1000, expiresAt: now - 9000 }));
  const c3 = await cs.claim('k-good');
  assert.equal(c3.ok, true);
  assert.equal(c3.gen, 8);
  await c3.release();
});

test('吊销墓碑只记合法 sid，合法会话吊销仍生效', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const { token, session } = auth.createSession({ sub: 'u1', role: 'edit' });
  assert.equal(auth.revokeSession('x'.repeat(100000)), false);
  assert.equal(auth.revokeSession('bad sid with spaces'), false);
  assert.equal(auth.verifyToken(token).ok, true);
  assert.equal(auth.revokeSession(session.sid), true);
  assert.equal(auth.verifyToken(token).ok, false);
});
