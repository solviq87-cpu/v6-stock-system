// 第十五轮红B永久回归：permissionFor 类型强转放行、URL 控制字符
// 归一化放行、大写幂等头忽略、GET/apply/回读结果无大小上限致
// 多轮递归扫描挂死、claim FIFO 占位挂死、backoff sleep 永不
// resolve 挂起、planWrite getter 翻转与超大键 reason 放大。
// 反例均先探针实测确认（sol 构造 + 独立探针），修复后原反例复测。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor } from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { createRequestLayer, strictReadbackMatch }
  from '../public/nova/muse-wiring-runtime.mjs';
import { planWrite, writeVerification }
  from '../public/nova/muse-wiring-write.mjs';
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';

const SECRET = 'batch27b-secret-0123456789-abcdefghij-klmnop';
const mk = () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  return { auth, s };
};
const paperSpec = (counter) => ({
  apply: async () => { counter.n++; return { ok: true, state: 'running', accountId: 'A' }; },
  readback: async () => ({ ok: true, accountId: 'A', state: 'running' }),
});

test('27b-H1 permissionFor 数组/装箱/toString 对象不强转放行', () => {
  assert.equal(permissionFor('view', 'GET', ['/api/state']).allow, false);
  assert.equal(permissionFor('view', 'GET', new String('/api/state')).allow, false);
  assert.equal(permissionFor('edit', ['POST'], '/api/holdings').allow, false);
  assert.equal(permissionFor('view', 'GET', { toString: () => '/api/state' }).allow, false);
  const { auth, s } = mk();
  assert.equal(auth.authorize(s.session, 'GET', ['/api/holdings']).allow, false);
  // 原始字符串口径不变
  assert.equal(permissionFor('view', 'GET', '/api/state').allow, false);
  assert.equal(auth.authorize(s.session, 'GET', '/api/holdings').allow, true);
});

test('27b-H2 handler URL 控制字符/空格不经解析器归一化放行', async () => {
  const { auth, s } = mk();
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const h = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => ({ ok: true }) } });
  const H = { authorization: 'Bearer ' + s.token };
  for (const u of ['/api/sta\tte', '/api/sta\nte', ' /api/state', '/api/state '])
    assert.equal((await h.handle({ method: 'GET', url: u, headers: H })).status, 404, JSON.stringify(u));
  assert.equal((await h.handle({ method: 'GET', url: '/api/state', headers: H })).status, 200);
});

test('27b-H3 大写幂等头与 body 键不一致拒绝、AUTHORIZATION 变体认账且冲突拒绝', async () => {
  const { auth, s } = mk();
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const counter = { n: 0 };
  const h = createServerHandler({ auth, writeExecutor: exec,
    writeHandlers: { '/api/paper': paperSpec(counter) } });
  const r = await h.handle({ method: 'POST', url: '/api/paper',
    headers: { authorization: 'Bearer ' + s.token, 'X-IDEMPOTENCY-KEY': 'header-key-AAAA' },
    body: { action: 'start', accountId: 'A', idempotencyKey: 'body-key-BBBB' } });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'idempotency-key-mismatch');
  assert.equal(counter.n, 0);
  // 大写头单独提供幂等键可用
  const r2 = await h.handle({ method: 'POST', url: '/api/paper',
    headers: { AUTHORIZATION: 'Bearer ' + s.token, 'X-IDEMPOTENCY-KEY': 'header-key-CCCC' },
    body: { action: 'start', accountId: 'A' } });
  assert.equal(r2.status, 200);
  assert.equal(counter.n, 1);
  // authenticate 大小写变体冲突拒绝
  assert.equal(auth.authenticate({ AUTHORIZATION: 'Bearer ' + s.token }).ok, true);
  assert.equal(auth.authenticate({ authorization: 'Bearer ' + s.token,
    AUTHORIZATION: 'Bearer bogus.token.here' }).ok, false);
});

test('27b-M1 GET 结果超节点/深度上限 502 不透传，正常回包不受影响', async () => {
  const { auth, s } = mk();
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const H = { authorization: 'Bearer ' + s.token };
  const rows = Array.from({ length: 20000 }, (_, i) => ({ code: '600000', qty: i }));
  const h = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => ({ ok: true, items: rows }) } });
  const t0 = Date.now();
  const r = await h.handle({ method: 'GET', url: '/api/state', headers: H });
  assert.equal(r.status, 502);
  assert.equal(r.body.error, 'result-too-large');
  assert.ok(Date.now() - t0 < 3000, '超限预扫描应快速拒绝');
  let deep = { ok: true }; let cur = deep;
  for (let i = 0; i < 30000; i++) { cur.next = { v: i }; cur = cur.next; }
  const h2 = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => deep } });
  assert.equal((await h2.handle({ method: 'GET', url: '/api/state', headers: H })).body.error,
    'result-too-large');
  const h3 = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => ({ ok: true, items: [{ code: '600000' }] }) } });
  assert.equal((await h3.handle({ method: 'GET', url: '/api/state', headers: H })).status, 200);
});

test('27b-H4 executor 超大回读/apply 结果快速落终态不挂死不重执行', async () => {
  const { auth, s } = mk();
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const rows = Array.from({ length: 50000 },
    (_, i) => ({ id: i, accountId: 'other', state: 'stopped' }));
  let applied = 0;
  const args = { session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' }, idempotencyKey: 'huge-rb-27b-01',
    apply: async () => { applied++; return { ok: true, state: 'running', accountId: 'A' }; },
    readback: async () => ({ ok: true, items: rows }) };
  const t0 = Date.now();
  const r = await exec.execute(args);
  assert.equal(r.ok, false);
  assert.equal(r.state, 'readback-failed');
  assert.equal(r.reason, 'readback-too-large');
  assert.ok(Date.now() - t0 < 3000, `超大回读应快速终态，实际 ${Date.now() - t0}ms`);
  const replay = await exec.execute(args);
  assert.equal(replay.replayed, true);
  assert.equal(applied, 1);
  // 超大 apply 结果同样终态
  const exec2 = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const r2 = await exec2.execute({ session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' }, idempotencyKey: 'huge-ack-27b-1',
    apply: async () => ({ ok: true, state: 'running', accountId: 'A', items: rows }),
    readback: async () => ({ ok: true, accountId: 'A', state: 'running' }) });
  assert.equal(r2.state, 'invalid-ack');
  assert.equal(r2.reason, 'apply-result-too-large');
});

test('27b-M2 strictReadbackMatch/writeVerification 超大集合快速判不通过', () => {
  const rows = Array.from({ length: 200000 }, (_, i) => ({ id: i, a: 1 }));
  const t0 = Date.now();
  assert.equal(strictReadbackMatch({ code: '600000', qty: 100 }, { items: rows }), false);
  assert.ok(Date.now() - t0 < 3000, 'strict 超大集合应快速返回');
  assert.equal(strictReadbackMatch({ qty: 100 }, { qty: 100 }), true);
  const t1 = Date.now();
  const v = writeVerification('/api/paper', { action: 'toggle', accountId: 'A' },
    { ok: true, items: rows }, { ok: true, state: 'running', accountId: 'A' });
  assert.equal(v.ok, false);
  assert.ok(Date.now() - t1 < 3000, 'writeVerification 超大集合应快速返回');
});

test('27b-M3 atomic-claim FIFO 占位宽限后回收不挂死', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'claim27b-'));
  try {
    const key = 'fifo-key-27b';
    const file = join(dir,
      createHash('sha256').update(key.normalize('NFC')).digest('hex') + '.claim');
    await promisify(execFile)('mkfifo', [file]);
    const store = createAtomicClaimStore({ dir, ttlMs: 5000, graceMs: 0,
      mutexWaitMs: 2000, mutexStaleMs: 1000 });
    const claim = await Promise.race([store.claim(key),
      new Promise((_, rej) => setTimeout(() => rej(new Error('claim 挂死')), 5000))]);
    assert.equal(claim.ok, true);
    await claim.release();
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('27b-M4 请求层注入 sleep 永不 resolve 不挂起、invalidate 可唤醒', async () => {
  let calls = 0;
  const layer = createRequestLayer(
    { api: async () => { calls++; const e = new Error('srv'); e.status = 500; throw e; } },
    { maxRetries: 2, backoffMs: 10, sleep: () => new Promise(() => {}) });
  const p = layer.api('/api/state', { role: 'edit' })
    .then(() => 'resolved', () => 'rejected');
  await new Promise((r) => setTimeout(r, 50));
  layer.invalidate();
  const res = await Promise.race([p,
    new Promise((r) => setTimeout(() => r('pending'), 3000))]);
  assert.equal(res, 'rejected');
  assert.ok(calls >= 1);
});

test('27b-M5 planWrite getter 单次快照、超大键数短 reason 拒绝', () => {
  let n = 0;
  const body = { code: '600000', qty: 100, accountId: 'A' };
  Object.defineProperty(body, 'action',
    { enumerable: true, get() { n++; return n <= 3 ? 'add' : 'remove'; } });
  const plan = planWrite({ route: '/api/holdings', role: 'edit', body });
  assert.equal(n, 1);
  assert.equal(plan.ok, true);
  assert.equal(plan.body.action, 'add');
  const big = { action: 'start', accountId: 'A' };
  for (let i = 0; i < 200000; i++) big['k' + i] = i;
  const p2 = planWrite({ route: '/api/paper', role: 'edit', body: big });
  assert.equal(p2.ok, false);
  assert.ok(p2.reason.length < 100, `reason 不得放大，实际 ${p2.reason.length}`);
  // prefs 嵌套 getter 快照：校验值与 plan.body 一致
  let m = 0;
  const prefs = {};
  Object.defineProperty(prefs, 'enabled',
    { enumerable: true, get() { m++; return m === 1; } });
  const p3 = planWrite({ route: '/api/opportunity-radar/receiver', role: 'edit',
    body: { action: 'preferences', prefs } });
  assert.equal(p3.ok, true);
  assert.equal(p3.body.prefs.enabled, true);
});
