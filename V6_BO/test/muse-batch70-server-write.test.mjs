// batch70 服务端写：L10-02/03/05/07/09/10 原反例回归。
// 全部隔离假件：不连生产、不发通知、不碰真实账户。签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import {
  createWriteExecutor, createMemoryIdempotencyStore,
} from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createIsolatedWriteLoop } from '../public/nova/muse-closure-batch3.mjs';

const SECRET = 'batch70-test-secret-0123456789abcdef-XYZ!';
const RECORD_SECRET = 'batch70-record-secret-0123456789abcdef';
const BODY = { action: 'add', code: '600000', qty: 100, price: 10.5, accountId: 'acc-1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fixture(executorOpts = {}) {
  const auth = createServerAuth({ ownerSubject: 'writer', secret: SECRET });
  const { session, token } = auth.createSession(
    { sub: 'writer', role: 'edit', ttlMs: 3600000, accountIds: ['acc-1'] });
  const executor = createWriteExecutor({
    sessionAuthority: auth.sessionAuthority,
    accountAuthority: async () => true,
    ...executorOpts,
  });
  return { auth, session, token, executor };
}
function args(f, over = {}) {
  return {
    session: f.session, route: '/api/holdings', body: { ...BODY },
    idempotencyKey: 'batch70-key-01',
    apply: async (body) => ({ ok: true, id: 'h1', ...body }),
    readback: async () => ({ positions: [{ id: 'h1', ...BODY }] }),
    ...over,
  };
}
const validClaim = (over = {}) => ({
  ok: true, fencingToken: 'fence-1', expiresAt: Date.now() + 30000,
  renew: async () => ({ ok: true }), release: async () => true, ...over,
});

test('L10-02 意图 set 抛错：503 store-unavailable、apply 0 次、恢复后同键可重试', async () => {
  const inner = createMemoryIdempotencyStore();
  let failSet = true;
  const store = {
    get: (k) => inner.get(k),
    set: (k, v) => { if (failSet) throw new Error('disk'); inner.set(k, v); },
    delete: (k) => inner.delete(k), entries: () => inner.entries(),
  };
  const f = fixture({ store });
  let applied = 0;
  const a = args(f, { apply: async (b) => { applied++; return { ok: true, ...b }; } });
  const r1 = await f.executor.execute(a);
  assert.equal(r1.ok, false); assert.equal(r1.status, 503);
  assert.equal(r1.state, 'store-unavailable'); assert.equal(applied, 0);
  failSet = false;
  const r2 = await f.executor.execute(a);
  assert.equal(r2.state, 'verified'); assert.equal(applied, 1);
  assert.equal(r2.durability, 'store-confirmed');
});

test('L10-02 意图验读失败（set 静默无-op / get 读不到）：503、apply 0 次', async () => {
  for (const store of [
    { get: () => null, set: () => {}, delete: () => {}, entries: () => [] },
    (() => { const inner = createMemoryIdempotencyStore(); return {
      get: () => null, set: (k, v) => inner.set(k, v),
      delete: (k) => inner.delete(k), entries: () => [] }; })(),
  ]) {
    const f = fixture({ store });
    let applied = 0;
    const r = await f.executor.execute(args(f, {
      apply: async () => { applied++; return { ok: true }; } }));
    assert.equal(r.status, 503); assert.equal(r.state, 'store-unavailable');
    assert.equal(applied, 0);
  }
});

test('L10-02 无 store / 显式内存 store 为内存模式 verified 且标注 memory-only', async () => {
  const a = fixture(); // 无 store
  assert.equal(a.executor.durability, 'memory-only');
  const r1 = await a.executor.execute(args(a));
  assert.equal(r1.state, 'verified'); assert.equal(r1.durability, 'memory-only');
  const b = fixture({ store: createMemoryIdempotencyStore() });
  assert.equal(b.executor.durability, 'memory-only');
  const r2 = await b.executor.execute(args(b));
  assert.equal(r2.state, 'verified'); assert.equal(r2.durability, 'memory-only');
});

test('L10-02 终态落盘未确认：影子不得 verified，降 error-unknown 且重放不重执行', async () => {
  const inner = createMemoryIdempotencyStore();
  let sets = 0;
  const store = {
    get: (k) => inner.get(k),
    set: (k, v) => { if (++sets > 1) throw new Error('disk-after-intent'); inner.set(k, v); },
    delete: (k) => inner.delete(k), entries: () => inner.entries(),
  };
  const f = fixture({ store });
  let applied = 0;
  const a = args(f, { apply: async (b) => { applied++; return { ok: true, ...b }; } });
  const r1 = await f.executor.execute(a);
  assert.equal(applied, 1);
  assert.equal(r1.ok, false); assert.equal(r1.state, 'error-unknown');
  assert.equal(r1.status, 503); assert.equal(r1.durability, 'memory-shadow');
  assert.match(r1.note, /禁止换键/);
  const r2 = await f.executor.execute(a);
  assert.equal(r2.state, 'error-unknown'); assert.equal(r2.replayed, true);
  assert.equal(applied, 1);
});

test('L10-03 claim 形状不合格一律 503 不 apply；合格 claim 正常 verified', async () => {
  const badClaims = [
    { ok: true },
    validClaim({ renew: null }),
    validClaim({ release: undefined }),
    validClaim({ fencingToken: '' }),
    validClaim({ fencingToken: '   ' }),
    validClaim({ fencingToken: null }),
    validClaim({ fencingToken: 0 }),
    validClaim({ expiresAt: Date.now() - 1000 }),
    validClaim({ expiresAt: NaN }),
    validClaim({ expiresAt: Infinity }),
    validClaim({ expiresAt: 'tomorrow' }),
  ];
  for (const claim of badClaims) {
    const f = fixture({
      store: createMemoryIdempotencyStore(), recordSecret: RECORD_SECRET,
      claimStore: { claim: async () => claim },
    });
    let applied = 0;
    const r = await f.executor.execute(args(f, {
      apply: async () => { applied++; return { ok: true }; } }));
    assert.equal(r.status, 503, JSON.stringify(claim));
    assert.equal(r.state, 'claim-unavailable');
    assert.equal(applied, 0);
  }
  const f = fixture({
    store: createMemoryIdempotencyStore(), recordSecret: RECORD_SECRET,
    claimStore: { claim: async () => validClaim({ fencingToken: 7 }) },
  });
  let seenFence = null;
  const r = await f.executor.execute(args(f, {
    apply: async (b, ctx) => { seenFence = ctx.fencingToken; return { ok: true, ...b }; } }));
  assert.equal(r.state, 'verified'); assert.equal(seenFence, 7);
});

test('L10-05 账户复核窗口内吊销会话：不 verified、降 error-unknown', async () => {
  let authRef; let sessionRef; let calls = 0;
  const f = fixture({
    accountAuthority: async () => {
      if (++calls === 2) authRef.revokeSession(sessionRef.sid);
      return true;
    },
  });
  authRef = f.auth; sessionRef = f.session;
  let applied = 0;
  const r = await f.executor.execute(args(f, {
    apply: async (b) => { applied++; return { ok: true, ...b }; } }));
  assert.equal(applied, 1);
  assert.equal(r.ok, false); assert.equal(r.state, 'error-unknown');
  assert.equal(r.reason, 'session-revoked-mid-write');
});

test('L10-05 verify 回调窗口吊销 / claim 租约 finish 前已过期：finish 统一复检降级', async () => {
  const f = fixture();
  const r1 = await f.executor.execute(args(f, {
    verify: () => { f.auth.revokeSession(f.session.sid); return true; } }));
  assert.equal(r1.ok, false); assert.equal(r1.state, 'error-unknown');

  // claim expiresAt 在 readback 后翻为过去（续租未及 abort），
  // finish 前租约复检必须拦下 verified。
  let expired = false;
  const claim = validClaim();
  Object.defineProperty(claim, 'expiresAt', {
    get: () => expired ? Date.now() - 1 : Date.now() + 30000 });
  const g = fixture({
    store: createMemoryIdempotencyStore(), recordSecret: RECORD_SECRET,
    claimStore: { claim: async () => claim },
  });
  const r2 = await g.executor.execute(args(g, {
    readback: async () => { expired = true; return { positions: [{ id: 'h1', ...BODY }] }; } }));
  assert.equal(r2.ok, false); assert.equal(r2.state, 'error-unknown');
  assert.equal(r2.reason, 'claim-lost-mid-write');
});

test('L10-03/05 续租失败 abort 在账户复核等待中发生：不 verified', async () => {
  const claim = validClaim({
    expiresAt: Date.now() + 180, renew: async () => ({ ok: false }) });
  let calls = 0;
  const f = fixture({
    store: createMemoryIdempotencyStore(), recordSecret: RECORD_SECRET,
    claimStore: { claim: async () => claim },
    accountAuthority: async () => { if (++calls === 2) await sleep(250); return true; },
  });
  const r = await f.executor.execute(args(f));
  assert.equal(r.ok, false); assert.equal(r.state, 'error-unknown');
  assert.equal(r.reason, 'claim-lost-mid-write');
});

test('L10-07 handler outcome 一致性：矛盾映射 unknown/502，一致透传', async () => {
  const f = fixture();
  const headers = { authorization: `Bearer ${f.token}` };
  const mk = (outcome) => createServerHandler({
    auth: f.auth, writeExecutor: { execute: async () => outcome },
    writeHandlers: { '/api/holdings': { apply: async () => ({ ok: true }) } },
  });
  const post = (outcome) => mk(outcome).handle({
    method: 'POST', url: '/api/holdings', headers,
    body: { ...BODY, idempotencyKey: 'batch70-key-02' } });
  for (const bad of [
    { ok: true, state: 'error-unknown', status: 500 },
    { ok: true, status: 200 },
    { ok: false, state: 'verified', status: 502 },
    { ok: false, state: 'error-unknown', status: 200 },
    { ok: true, state: 'verified', status: 201 },
    { ok: false, state: 'mystery', status: 500 },
    { ok: 'yes', state: 'verified', status: 200 },
    { ok: false, state: 'conflict' },
  ]) {
    const r = await post(bad);
    assert.equal(r.status, 502, JSON.stringify(bad));
    assert.equal(r.body.ok, false); assert.equal(r.body.state, 'unknown');
  }
  const ok = await post({ ok: true, state: 'verified', status: 200, result: { id: 'h1' } });
  assert.equal(ok.status, 200); assert.equal(ok.body.state, 'verified');
  const unknown = await post({ ok: false, state: 'error-unknown', status: 500 });
  assert.equal(unknown.status, 500); assert.equal(unknown.body.state, 'error-unknown');
});

test('L10-10 readback 回调增补 body/ack/idempotencyKey/fencingToken（隔离副本）', async () => {
  const f = fixture({
    store: createMemoryIdempotencyStore(), recordSecret: RECORD_SECRET,
    claimStore: { claim: async () => validClaim() },
  });
  let seen = null;
  const r = await f.executor.execute(args(f, {
    readback: async (ctx) => {
      seen = ctx;
      ctx.body.code = 'MUTATED'; ctx.ack.id = 'MUTATED';
      return { positions: [{ id: 'h1', ...BODY }] };
    } }));
  assert.equal(r.state, 'verified');
  assert.equal(seen.route, '/api/holdings');
  assert.equal(seen.idempotencyKey, 'batch70-key-01');
  assert.equal(seen.fencingToken, 'fence-1');
  assert.ok(seen.session && seen.signal);
  assert.equal(r.result.id, 'h1'); // ack 副本改写不污染 outcome
});

const watch = { route: '/api/fast-stock-moves/watch', role: 'edit',
  body: { code: '600000', enabled: true }, confirmed: true, subject: 'u1' };

test('L10-09 隔离闭环超时 unknown+禁止换键+机器标注，同键等待者不挂死不重执行', async () => {
  let applied = 0;
  const loop = createIsolatedWriteLoop({
    timeoutMs: 30,
    apply: async () => { applied++; return new Promise(() => {}); },
    readback: async () => ({ items: [] }),
  });
  const a = { ...watch, idempotencyKey: 'iso-key-0001' };
  const [r1, r2] = await Promise.all([loop.execute(a), loop.execute(a)]);
  for (const r of [r1, r2]) {
    assert.equal(r.ok, false); assert.equal(r.state, 'unknown');
    assert.equal(r.isolated, true); assert.equal(r.proof, 'isolated');
    assert.equal(r.countsAsReal, false);
    assert.match(r.note, /禁止换键/);
  }
  assert.equal(applied, 1);
  const replay = await loop.execute(a);
  assert.equal(replay.state, 'unknown'); assert.equal(replay.replayed, true);
  assert.equal(applied, 1);
});

test('L10-09 隔离闭环 canonical digest 键序无关（含嵌套），异常提示禁止换键', async () => {
  let applied = 0;
  const loop = createIsolatedWriteLoop({
    apply: async (route, body) => { applied++; return { ok: true, ...body }; },
    readback: async () => ({ items: [{ code: '600000', enabled: true }] }),
  });
  const r1 = await loop.execute({ ...watch, idempotencyKey: 'iso-key-0002' });
  assert.equal(r1.state, 'verified-isolated');
  assert.equal(r1.isolated, true); assert.equal(r1.proof, 'isolated');
  const r2 = await loop.execute({ ...watch,
    body: { enabled: true, code: '600000' }, idempotencyKey: 'iso-key-0002' });
  assert.equal(r2.replayed, true); assert.equal(applied, 1);

  // 嵌套 prefs 键序不同同样回放不冲突
  const prefsLoop = createIsolatedWriteLoop({
    apply: async () => { applied++; return { ok: true }; },
    readback: async () => ({ prefs: { enabled: true, feishu: false } }),
  });
  const base = { route: '/api/opportunity-radar/receiver', role: 'edit',
    confirmed: true, subject: 'u1', idempotencyKey: 'iso-key-0003' };
  await prefsLoop.execute({ ...base,
    body: { action: 'preferences', prefs: { enabled: true, feishu: false } } });
  const before = applied;
  const rp = await prefsLoop.execute({ ...base,
    body: { prefs: { feishu: false, enabled: true }, action: 'preferences' } });
  assert.equal(rp.replayed, true); assert.equal(applied, before);

  const boom = createIsolatedWriteLoop({
    apply: async () => { throw new Error('boom'); },
    readback: async () => ({ items: [] }),
  });
  const rb = await boom.execute({ ...watch, idempotencyKey: 'iso-key-0004' });
  assert.equal(rb.state, 'unknown');
  assert.match(rb.note, /禁止换键/);
  assert.doesNotMatch(rb.reason, /换键重试/);
  assert.equal(rb.isolated, true); assert.equal(rb.proof, 'isolated');
});

test('L10-09 隔离闭环 records TTL 过期回收 + 上限淘汰最旧', async () => {
  let nowMs = 1000000;
  let applied = 0;
  const loop = createIsolatedWriteLoop({
    recordTtlMs: 1000, maxRecords: 2, now: () => nowMs,
    apply: async (route, body) => { applied++; return { ok: true, ...body }; },
    readback: async () => ({ items: [{ code: '600000', enabled: true }] }),
  });
  await loop.execute({ ...watch, idempotencyKey: 'iso-key-0010' });
  await loop.execute({ ...watch, idempotencyKey: 'iso-key-0011' });
  await loop.execute({ ...watch, idempotencyKey: 'iso-key-0012' });
  assert.equal(loop.size(), 2); // 上限
  assert.equal(applied, 3);
  nowMs += 1001;
  assert.equal(loop.size(), 0); // TTL 回收
  const r = await loop.execute({ ...watch, idempotencyKey: 'iso-key-0012' });
  assert.equal(r.state, 'verified-isolated');
  assert.equal(applied, 4); // 过期后同键重新执行（隔离口径）
});

test('A late acknowledgement after an isolated timeout does not start readback or a second write', async () => {
  let resolveApply, applied = 0, reads = 0;
  const loop = createIsolatedWriteLoop({timeoutMs: 10,
    apply: () => { applied++; return new Promise(resolve => { resolveApply = resolve; }); },
    readback: async () => { reads++; return {items:[]}; },
  });
  const req = {...watch,idempotencyKey:'iso-late-key-0001'};
  assert.equal((await loop.execute(req)).state,'unknown');
  resolveApply({ok:true,applied:true,...watch.body});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await loop.execute(req)).state,'unknown');
  assert.equal(applied,1);
  assert.equal(reads,0);
});
