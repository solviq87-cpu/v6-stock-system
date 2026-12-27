import { ownerWriteSession } from './muse-owner-session.mjs';
// 第十六轮红 B 永久回归：共享引用 DAG 展开爆炸（预扫描 WeakSet
// 去重计数后 strip/JSON 展开）、prune 每 execute 全表验 MAC 二次方、
// method/url/route 数组与 toString 强转放行、claim tombstone 无界
// 增长无回收、超大 headers/url 放大。反例均先探针实测确认
// （sol 构造 + 独立探针），修复后原反例复测。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir, writeFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { planWrite, executeWrite, expandedTooLarge }
  from '../public/nova/muse-wiring-write.mjs';

const SECRET = 'batch28b-secret-0123456789-abcdefghij-klmnop';
const mk = () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const s = auth.createSession({ sub: 'u1', role: 'edit', accountIds: ['A'] });
  return { auth, s };
};
const dag = (depth, leaf = { ok: true, v: 'x' }) => {
  let cur = leaf;
  for (let i = 0; i < depth; i++) cur = { a: cur, b: cur };
  return cur;
};
const paperSpec = (counter) => ({
  apply: async () => { counter.n++;
    return { ok: true, state: 'running', accountId: 'A' }; },
  readback: async () => ({ ok: true, accountId: 'A', state: 'running' }),
});

test('28b-H1 expandedTooLarge 展开计数：DAG/环超限、合法共享不误杀', () => {
  assert.equal(expandedTooLarge(dag(16),
    { maxNodes: 5000, maxChars: 1e6, maxDepth: 64 }), true);
  const cyc = { ok: true }; cyc.self = cyc;
  assert.equal(expandedTooLarge(cyc,
    { maxNodes: 5000, maxChars: 1e6, maxDepth: 64 }), true);
  const row = { code: '600000', price: 10 };
  assert.equal(expandedTooLarge({ ok: true, items: Array(100).fill(row) },
    { maxNodes: 10000, maxChars: 8e6, maxDepth: 64 }), false);
  assert.equal(expandedTooLarge({ ok: true, items: [row, row] },
    { maxNodes: 10000, maxChars: 8e6, maxDepth: 64 }), false);
});

test('28b-H1b GET/executor/executeWrite/outcome DAG 快速拒绝不挂死不透传', async () => {
  const { auth, s } = mk();
  const H = { authorization: 'Bearer ' + s.token };
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  // GET 结果 DAG（旧口径深度 12 实测 5s，深度 16 分钟级）
  const h = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => ({ ok: true, data: dag(16) }) } });
  let t = Date.now();
  const r = await h.handle({ method: 'GET', url: '/api/state', headers: H });
  assert.equal(r.status, 502);
  assert.ok(Date.now() - t < 5000, 'GET DAG 应快速拒绝');
  // 环结果 502 而非 500
  const cyc = { ok: true }; cyc.self = cyc;
  const h2 = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => cyc } });
  assert.equal((await h2.handle(
    { method: 'GET', url: '/api/state', headers: H })).status, 502);
  // executor apply 结果 DAG 落终态、重放不重执行
  const counter = { n: 0 };
  const spec = { apply: async () => { counter.n++;
      return { ok: true, data: dag(16) }; },
    readback: async () => ({ ok: true, accountId: 'A', state: 'running' }) };
  const args = { session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' },
    idempotencyKey: 'key-28b-dag-1', ...spec };
  const w = await exec.execute(args);
  assert.equal(w.ok, false);
  assert.equal(w.state, 'invalid-ack');
  const w2 = await exec.execute(args);
  assert.equal(w2.replayed, true);
  assert.equal(counter.n, 1);
  // 回读 DAG 同口径
  const w3 = await exec.execute({ session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' },
    idempotencyKey: 'key-28b-dag-2',
    apply: async () => ({ ok: true, accountId: 'A', state: 'running' }),
    readback: async () => ({ ok: true, data: dag(16) }) });
  assert.equal(w3.ok, false);
  assert.equal(w3.state, 'readback-failed');
  // executeWrite ack DAG
  const e = await executeWrite({
    client: { api: async () => ({ ok: true, data: dag(16) }) },
    route: '/api/paper', role: 'edit',
    body: { action: 'start', accountId: 'A' },
    confirmed: true, writeEnabled: true, ...ownerWriteSession(),
    requireReadback: false });
  assert.equal(e.ok, false);
  assert.equal(e.state, 'invalid-ack');
  // handler 伪 executor outcome DAG 不透传、state unknown
  const fake = { execute: async () => ({ ok: true, state: 'verified',
    status: 200, result: dag(16) }) };
  const h3 = createServerHandler({ auth, writeExecutor: fake,
    writeHandlers: { '/api/paper': paperSpec({ n: 0 }) } });
  const o = await h3.handle({ method: 'POST', url: '/api/paper', headers: H,
    body: { action: 'start', accountId: 'A', idempotencyKey: 'key-28b-out1' } });
  assert.equal(o.status, 502);
  assert.equal(o.body.state, 'unknown');
  // 正文 DAG 在 stringify 前拒绝、apply 不执行
  const counter2 = { n: 0 };
  const h4 = createServerHandler({ auth, writeExecutor: exec,
    writeHandlers: { '/api/paper': paperSpec(counter2) } });
  const b = await h4.handle({ method: 'POST', url: '/api/paper', headers: H,
    body: { action: 'start', accountId: 'A', prefs: dag(16) } });
  assert.equal(b.status, 413);
  assert.equal(counter2.n, 0);
  const b2 = await exec.execute({ session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A', prefs: dag(16) },
    idempotencyKey: 'key-28b-body1', ...paperSpec(counter2) });
  assert.equal(b2.ok, false);
  assert.equal(counter2.n, 0);
});

test('28b-H2 prune 未过期记录不验 MAC（outcome 零读取）、过期仍回收', async () => {
  const { auth, s } = mk();
  const inner = createMemoryIdempotencyStore();
  let outcomeReads = 0;
  const store = {
    get: (k) => inner.get(k),
    set: (k, v) => inner.set(k, v),
    delete: (k) => inner.delete(k),
    entries: () => inner.entries().map(([k, rec]) => [k,
      { ...rec, get outcome() { outcomeReads++; return rec.outcome; } }]),
  };
  const exec = createWriteExecutor(
    { store, sessionAuthority: auth.sessionAuthority, maxEntries: 100000 });
  const spec = paperSpec({ n: 0 });
  for (let i = 0; i < 80; i++)
    await exec.execute({ session: s.session, route: '/api/paper',
      body: { action: 'start', accountId: 'A' },
      idempotencyKey: 'key-28b-fill-' + i, ...spec });
  outcomeReads = 0;
  const replay = await exec.execute({ session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' },
    idempotencyKey: 'key-28b-fill-0', ...spec });
  assert.equal(replay.replayed, true);
  // 旧口径 prune 对 80 条逐条 validateRecord 读 outcome 算 MAC
  assert.equal(outcomeReads, 0);
  outcomeReads = 0;
  const fresh = await exec.execute({ session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' },
    idempotencyKey: 'key-28b-fill-new', ...spec });
  assert.equal(fresh.ok, true);
  assert.equal(outcomeReads, 0);
  // 过期记录仍经 MAC 校验后回收、同键可重新执行（口径不变）
  let clock = Date.now();
  const counter = { n: 0 };
  const store2 = createMemoryIdempotencyStore();
  const exec2 = createWriteExecutor({ store: store2,
    sessionAuthority: auth.sessionAuthority,
    ttlMs: 1000, now: () => clock });
  const args = { session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' },
    idempotencyKey: 'key-28b-expire1', ...paperSpec(counter) };
  assert.equal((await exec2.execute(args)).ok, true);
  clock += 2000;
  exec2.prune();
  assert.equal(store2.size(), 0);
  const again = await exec2.execute(args);
  assert.equal(again.ok, true);
  assert.notEqual(again.replayed, true);
  assert.equal(counter.n, 2);
});

test('28b-M1 method/url/route 数组与 toString 对象不强转放行', async () => {
  const { auth, s } = mk();
  const H = { authorization: 'Bearer ' + s.token };
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const counter = { n: 0 };
  const h = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => ({ ok: true }) },
    writeHandlers: { '/api/paper': paperSpec(counter) } });
  assert.equal((await h.handle(
    { method: ['GET'], url: '/api/state', headers: H })).status, 405);
  assert.equal((await h.handle(
    { method: { toString: () => 'GET' }, url: '/api/state',
      headers: H })).status, 405);
  assert.equal((await h.handle(
    { method: 'GET', url: ['/api/state'], headers: H })).status, 404);
  assert.equal((await h.handle(
    { method: 'GET', url: '/api/state', headers: H })).status, 200);
  const w = await exec.execute({ session: s.session, route: ['/api/paper'],
    body: { action: 'start', accountId: 'A' },
    idempotencyKey: 'key-28b-route1', ...paperSpec(counter) });
  assert.equal(w.ok, false);
  assert.equal(counter.n, 0);
  assert.equal(planWrite({ route: ['/api/paper'], role: 'edit',
    body: { action: 'start', accountId: 'A' } }).ok, false);
  // String 对象路由保留 batch26b 快照口径（plan route 为字符串）
  assert.equal(typeof planWrite({ route: new String('/api/paper'),
    role: 'edit', body: { action: 'start', accountId: 'A' } }).route,
    'string');
  // executeWrite readRoute 数组在 POST 前拒绝、client 不调用
  let called = 0;
  const e = await executeWrite({
    client: { api: async () => { called++; return { ok: true }; } },
    route: '/api/paper', role: 'edit', readRoute: ['/api/paper'],
    body: { action: 'start', accountId: 'A' },
    confirmed: true, writeEnabled: true, ...ownerWriteSession() });
  assert.equal(e.ok, false);
  assert.equal(called, 0);
});

test('28b-M2 超大 headers/url 拒绝、正常与重复冲突口径不变', async () => {
  const { auth, s } = mk();
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const h = createServerHandler({ auth, writeExecutor: exec,
    readHandlers: { '/api/state': async () => ({ ok: true }) } });
  const big = { authorization: 'Bearer ' + s.token };
  for (let i = 0; i < 600; i++) big['x-h-' + i] = 'v';
  const r = await h.handle({ method: 'GET', url: '/api/state', headers: big });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'too-many-headers');
  assert.equal(auth.authenticate(big).ok, false);
  assert.equal(auth.authenticate(
    { authorization: 'Bearer ' + s.token }).ok, true);
  const long = await h.handle({ method: 'GET',
    url: '/api/state?x=' + 'a'.repeat(9000),
    headers: { authorization: 'Bearer ' + s.token } });
  assert.equal(long.status, 414);
  // 重复头冲突仍拒绝、同值重复仍放行
  const conflict = await h.handle({ method: 'GET', url: '/api/state',
    headers: { authorization: 'Bearer ' + s.token,
      AUTHORIZATION: 'Bearer other-token-value' } });
  assert.equal(conflict.status, 400);
  const same = await h.handle({ method: 'GET', url: '/api/state',
    headers: { authorization: 'Bearer ' + s.token,
      AUTHORIZATION: 'Bearer ' + s.token } });
  assert.equal(same.status, 200);
  // 无关头毒化 getter 不触发
  const poisoned = { authorization: 'Bearer ' + s.token };
  Object.defineProperty(poisoned, 'x-poison',
    { enumerable: true, get() { throw new Error('poison'); } });
  assert.equal((await h.handle(
    { method: 'GET', url: '/api/state', headers: poisoned })).status, 200);
});

test('28b-M3 claim prune 只删过 retention 墓碑、活跃与新墓碑保留', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'claim28b-'));
  try {
    const cs = createAtomicClaimStore({ dir });
    const a = await cs.claim('key-a');
    await a.release();
    const b = await cs.claim('key-b'); // 活跃占位
    const c = await cs.claim('key-c');
    await c.release();
    assert.equal((await readdir(dir)).filter(
      (n) => n.endsWith('.claim')).length, 3);
    // retention 未到：不删
    let r = await cs.prune({ retentionMs: 3600_000 });
    assert.equal(r.deleted, 0);
    // 孤儿 tmp 超 1 小时回收、新 tmp 保留
    const orphan = join(dir, 'dead.claim.tmp-orphan');
    await writeFile(orphan, 'x');
    const old = new Date(Date.now() - 2 * 3600_000);
    await utimes(orphan, old, old);
    await new Promise((res) => setTimeout(res, 5));
    r = await cs.prune({ retentionMs: 0 });
    assert.equal(r.deleted, 2); // a/c 墓碑
    assert.equal(r.tmpDeleted, 1);
    const left = (await readdir(dir)).filter((n) => n.endsWith('.claim'));
    assert.equal(left.length, 1); // 只剩活跃 key-b
    assert.equal((await cs.claim('key-b')).ok, false); // 活跃不被偷
    await b.release();
    // 墓碑回收后同键可重新 claim（retention 已过口径）
    const a2 = await cs.claim('key-a');
    assert.equal(a2.ok, true);
    await a2.release();
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('28b-M3b executor 节流调用 claimStore.prune 且 retention=ttlMs', async () => {
  const { auth, s } = mk();
  const calls = [];
  const claimStore = {
    claim: async () => ({ ok: true, fencingToken: 1,
      expiresAt: Date.now() + 30000, renew: async () => ({ ok: true }),
      release: async () => true }),
    prune: async (opts) => { calls.push(opts); return { deleted: 0 }; },
  };
  const exec = createWriteExecutor({ sessionAuthority: auth.sessionAuthority,
    claimStore, recordSecret: 'batch28b-record-secret-0123456789-abcd',
    ttlMs: 123456 });
  const r = await exec.execute({ session: s.session, route: '/api/paper',
    body: { action: 'start', accountId: 'A' },
    idempotencyKey: 'key-28b-prune1', ...paperSpec({ n: 0 }) });
  assert.equal(r.ok, true);
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].retentionMs, 123456);
});
