// 蓝方整改 batch23b 永久回归：红 B H1-H3/M1-M7 + mutex TOCTOU 评估。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServerAuth, createMemorySessionStore }
  from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { createRequestLayer, writeReadback }
  from '../public/nova/muse-wiring-runtime.mjs';

const SECRET = 'batch23b-secret-0123456789-abcdefghij-klmnop';
const RECORD_SECRET = 'b23b-record-secret-71ac09e3f5b648d2a90c1e7f34b68502';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BODY = { action: 'add', code: '600519', qty: 100, accountId: 'A' };
const READBACK = async () => ({ items: [{ id: 'h1', code: '600519',
  qty: 100, accountId: 'A' }] });
function setup(opts = {}) {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { token, session } = auth.createSession(
    { sub: 'alice', role: 'edit', accountIds: ['A'] });
  const store = opts.store ?? createMemoryIdempotencyStore();
  const ex = createWriteExecutor({ store,
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET,
    ...opts.executor });
  const args = (over = {}) => ({ session, route: '/api/holdings',
    body: BODY, idempotencyKey: 'key-23b-00001',
    apply: async () => ({ ok: true, id: 'h1' }), readback: READBACK,
    ...over });
  return { auth, token, session, store, ex, args };
}

// ---------- H1 崩溃窗口意图记录 ----------
test('H1 apply 后终态前崩溃：同键重试见意图 error-unknown 不重执行，异载荷 conflict', async () => {
  const map = new Map();
  // 终态 set 抛错模拟崩溃前终态未落盘；意图须真落盘
  const store = { get: (k) => map.get(k) ?? null, delete: (k) => map.delete(k),
    entries: () => [...map.entries()],
    set: (k, rec) => { if (rec.kind !== 'intent') throw new Error('crash');
      map.set(k, rec); } };
  const { auth, session, ex, args } = setup({ store });
  let applied = 0;
  const apply = async () => { applied++; return { ok: true, id: 'h1' }; };
  await ex.execute(args({ apply }));
  assert.equal(applied, 1);
  const intent = [...map.values()][0];
  assert.equal(intent.kind, 'intent');
  assert.equal(typeof intent.mac, 'string');
  // 新 executor = 进程重启（memFallback 影子丢失）
  const ex2 = createWriteExecutor({ store,
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET });
  const r = await ex2.execute(args({ apply }));
  assert.equal(applied, 1);
  assert.equal(r.ok, false);
  assert.equal(r.state, 'error-unknown');
  assert.equal(r.status, 409);
  assert.match(r.note, /禁止换键/);
  const rDiff = await ex2.execute(args({ apply,
    body: { ...BODY, qty: 200 } }));
  assert.equal(rDiff.state, 'conflict');
  assert.equal(applied, 1);
  // 意图篡改（伪造 verified）MAC 不符 store-corrupt 不执行
  const [k, rec] = [...map.entries()][0];
  map.set(k, { ...rec, outcome: { ok: true, state: 'verified', status: 200 } });
  const rTamper = await ex2.execute(args({ apply }));
  assert.equal(rTamper.status, 503);
  assert.equal(rTamper.state, 'store-corrupt');
  assert.equal(applied, 1);
  assert.ok(session);
});

test('H1 意图过期清理口径：TTL 内防重放，过期 prune 后同键可重新执行', async () => {
  let nowMs = Date.now();
  const map = new Map();
  const store = { get: (k) => map.get(k) ?? null, delete: (k) => map.delete(k),
    entries: () => [...map.entries()],
    set: (k, rec) => { if (rec.kind !== 'intent') throw new Error('crash');
      map.set(k, rec); } };
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, now: () => nowMs });
  const { session } = auth.createSession(
    { sub: 'alice', role: 'edit', accountIds: ['A'] });
  const mk = () => createWriteExecutor({ store, now: () => nowMs,
    ttlMs: 1000, sessionAuthority: auth.sessionAuthority,
    recordSecret: RECORD_SECRET });
  let applied = 0;
  const apply = async () => { applied++; return { ok: true, id: 'h1' }; };
  const a = { session, route: '/api/holdings', body: BODY,
    idempotencyKey: 'key-23b-exp1', apply, readback: READBACK };
  await mk().execute(a);
  assert.equal((await mk().execute(a)).state, 'error-unknown');
  assert.equal(applied, 1);
  nowMs += 2000; // 意图过期
  const r = await mk().execute(a);
  assert.equal(applied, 2);
  // batch70 终态未确认落盘降 error-unknown，不报 verified
  assert.equal(r.ok, false); assert.equal(r.state, 'error-unknown');
});

// ---------- H2 重入 ----------
test('H2 apply 回调重入同键：同载荷不重执行、异载荷 conflict', async () => {
  const { ex, args } = setup();
  let applied = 0, innerSame, innerDiff;
  const apply = async () => {
    applied++;
    innerSame = await ex.execute(args({ apply: async () => {
      applied++; return { ok: true, id: 'h1' }; } }));
    innerDiff = await ex.execute(args({ body: { ...BODY, qty: 200 },
      apply: async () => { applied++; return { ok: true, id: 'h1' }; } }));
    return { ok: true, id: 'h1' };
  };
  const r = await ex.execute(args({ apply }));
  assert.equal(r.ok, true);
  assert.equal(applied, 1);
  assert.equal(innerSame.ok, false);
  assert.equal(innerSame.state, 'error-unknown');
  assert.equal(innerDiff.state, 'conflict');
});

// ---------- H3 等待回放复核 ----------
test('H3 inFlight 等待期吊销/归属移除：等待者不回放 verified', async () => {
  const { auth, session, ex, args } = setup();
  let release;
  const slow = async () => { await new Promise((r) => { release = r; });
    return { ok: true, id: 'h1' }; };
  const p1 = ex.execute(args({ apply: slow }));
  const p2 = ex.execute(args({ apply: slow }));
  await sleep(20);
  auth.revokeSession(session.sid);
  release();
  const [, r2] = await Promise.all([p1, p2]);
  assert.equal(r2.ok, false);
  assert.equal(r2.status, 401);
  assert.notEqual(r2.state, 'verified');

  let owned = true, release2;
  const s2 = setup({ executor: { accountAuthority: async () => owned } });
  const slow2 = async () => { await new Promise((r) => { release2 = r; });
    return { ok: true, id: 'h1' }; };
  const q1 = s2.ex.execute(s2.args({ apply: slow2 }));
  const q2 = s2.ex.execute(s2.args({ apply: slow2 }));
  await sleep(20);
  owned = false;
  release2();
  const [, w2] = await Promise.all([q1, q2]);
  assert.equal(w2.ok, false);
  assert.equal(w2.status, 403);
  assert.notEqual(w2.state, 'verified');
});

test('H3 claim 等待 settled 回放前复核吊销', async () => {
  const { auth, session, store, args } = setup();
  const inner = createWriteExecutor({ store,
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET });
  let applied = 0;
  const apply = async () => { applied++; return { ok: true, id: 'h1' }; };
  const claimStore = { claim: async () => {
    await inner.execute(args({ apply }));
    auth.revokeSession(session.sid);
    return { ok: true, fencingToken: 1, expiresAt: Date.now() + 30000,
      renew: async () => ({ ok: true }), release: async () => true };
  } };
  const ex = createWriteExecutor({ store, claimStore,
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET });
  const r = await ex.execute(args({ apply }));
  assert.equal(applied, 1);
  assert.equal(r.ok, false);
  assert.equal(r.status, 401);
});

// ---------- M1 会话记录 MAC ----------
test('M1 store 篡改 role/revoked/无 MAC 旧记录 fail-closed，flipping getter 不扩张', () => {
  const store = createMemorySessionStore();
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: store });
  const v = auth.createSession({ sub: 'alice', role: 'edit', accountIds: ['A'] });
  const rec = store.get(v.session.sid);
  assert.equal(typeof rec.mac, 'string');
  store.set(v.session.sid, { ...rec, role: 'view' });
  assert.equal(auth.verifyToken(v.token).ok, false);
  store.set(v.session.sid, { ...rec, accountIds: ['A', 'VICTIM'] });
  assert.equal(auth.verifyToken(v.token).ok, false);
  const { mac, ...noMac } = rec;
  store.set(v.session.sid, noMac);
  assert.equal(auth.verifyToken(v.token).ok, false); // 旧记录 fail-closed
  store.set(v.session.sid, rec);
  assert.equal(auth.verifyToken(v.token).ok, true);
  assert.equal(auth.revokeSession(v.session.sid), true);
  const revokedRec = store.get(v.session.sid);
  store.set(v.session.sid, { ...revokedRec, revoked: false });
  const auth2 = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: store });
  assert.equal(auth2.verifyToken(v.token).ok, false); // 重启不复活

  // flipping getter：首读 benign、次读扩张，快照只读一次
  const store2 = createMemorySessionStore();
  const a2 = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: store2 });
  const s = a2.createSession({ sub: 'alice', role: 'edit', accountIds: ['A'] });
  const orig = store2.get(s.session.sid);
  let roleReads = 0, acctReads = 0;
  const flip = { ...orig };
  Object.defineProperty(flip, 'role',
    { enumerable: true, get: () => (++roleReads === 1 ? 'edit' : 'view') });
  Object.defineProperty(flip, 'accountIds',
    { enumerable: true, get: () => (++acctReads === 1 ? ['A'] : ['A', 'VICTIM']) });
  store2.set(s.session.sid, flip);
  const verified = a2.verifyToken(s.token);
  assert.equal(verified.ok, true);
  assert.equal(verified.session.role, 'edit');
  assert.deepEqual(verified.session.accountIds, ['A']);
  // 首读即扩张值与 MAC 不符拒绝
  roleReads = 1; acctReads = 0;
  assert.equal(a2.verifyToken(s.token).ok, false);
});

// ---------- M2 revokeSession 静默 no-op ----------
test('M2 revokeSession 静默 no-op 验读失败墓碑 fail-closed', () => {
  const store = createMemorySessionStore();
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: store });
  const { token, session } = auth.createSession(
    { sub: 'alice', role: 'edit', accountIds: ['A'] });
  const realSet = store.set;
  store.set = () => {}; // 静默吞写
  assert.equal(auth.revokeSession(session.sid), false);
  store.set = realSet;
  assert.equal(auth.verifyToken(token).ok, false);
  assert.equal(auth.authorize(session, 'POST', '/api/holdings').allow, false);
  assert.equal(auth.sessionAuthority.gate({ session }).ok, false);
});

// ---------- M3 容量回收 ----------
test('M3 store 无 entries/size：过期回收计数不永久 capacity', async () => {
  let nowMs = Date.now();
  const map = new Map();
  const store = { get: (k) => map.get(k) ?? null,
    set: (k, v) => map.set(k, v), delete: (k) => map.delete(k) };
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, now: () => nowMs });
  const { session } = auth.createSession(
    { sub: 'alice', role: 'edit', accountIds: ['A'] });
  const ex = createWriteExecutor({ store, now: () => nowMs, ttlMs: 1000,
    maxEntries: 1, sessionAuthority: auth.sessionAuthority,
    recordSecret: RECORD_SECRET });
  const a = (key) => ({ session, route: '/api/holdings', body: BODY,
    idempotencyKey: key, apply: async () => ({ ok: true, id: 'h1' }),
    readback: READBACK });
  assert.equal((await ex.execute(a('key-23b-cap1'))).ok, true);
  assert.equal((await ex.execute(a('key-23b-cap2'))).state, 'capacity');
  nowMs += 2000;
  assert.equal((await ex.execute(a('key-23b-cap2'))).ok, true);
});

// ---------- M4 前端超时分类 ----------
test('M4 layer timeout/AbortError 统一 error-unknown+禁止换键 note', async () => {
  const { auth, session } = setup();
  const layer = createRequestLayer(
    { api: () => new Promise((r) => setTimeout(() => r({ ok: true }), 200)) },
    { timeoutMs: 20 });
  const r = await executeWrite({ client: layer, route: '/api/holdings',
    role: 'edit', body: BODY, confirmed: true, writeEnabled: true,
    session, sessionAuthority: auth.sessionAuthority });
  assert.equal(r.state, 'error-unknown');
  assert.match(r.note, /禁止换键/);
  assert.ok(r.idempotencyKey);

  const abortClient = { api: async () => {
    throw Object.assign(new Error('aborted'), { name: 'AbortError' }); } };
  const r2 = await executeWrite({ client: abortClient,
    route: '/api/holdings', role: 'edit',
    body: { ...BODY, qty: 101 }, confirmed: true, writeEnabled: true,
    session, sessionAuthority: auth.sessionAuthority });
  assert.equal(r2.state, 'error-unknown');
  assert.match(r2.note, /禁止换键/);

  const layer2 = { api: async () => {
    throw Object.assign(new Error('timeout'), { code: 'TIMEOUT' }); } };
  const r3 = await writeReadback(layer2, { route: '/api/holdings',
    body: BODY, role: 'edit', confirm: true, session,
    sessionAuthority: auth.sessionAuthority });
  assert.equal(r3.state, 'error-unknown');
  assert.match(r3.note, /禁止换键/);
});

// ---------- M5 WeakRef 淘汰 ----------
test('M5 同 sid 301 存活对象不误杀，吊销覆盖全部', () => {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { token, session } = auth.createSession(
    { sub: 'alice', role: 'edit', accountIds: ['A'] });
  const sessions = [session];
  for (let i = 0; i < 300; i++) sessions.push(auth.verifyToken(token).session);
  assert.equal(auth.authorize(sessions[0], 'POST', '/api/holdings').allow, true);
  assert.equal(auth.sessionAuthority.gate({ session: sessions[0] }).ok, true);
  assert.equal(auth.revokeSession(session.sid), true);
  assert.equal(auth.authorize(sessions[0], 'POST', '/api/holdings').allow, false);
  assert.equal(auth.sessionAuthority.gate({ session: sessions[0] }).ok, false);
  assert.equal(auth.sessionAuthority.gate({ session: sessions[300] }).ok, false);
});

// ---------- M6 超大 reason ----------
test('M6 超大 apply 错误 reason 截断不撑爆记录，重放不 store-corrupt', async () => {
  const { ex, args } = setup();
  let applied = 0;
  const apply = async () => { applied++;
    throw new Error('x'.repeat(200000)); };
  const r = await ex.execute(args({ apply }));
  assert.equal(r.state, 'error-unknown');
  assert.ok(r.reason.length <= 4200);
  const replay = await ex.execute(args({ apply }));
  assert.equal(applied, 1);
  assert.equal(replay.state, 'error-unknown');
  assert.equal(replay.replayed, true);
});

// ---------- M7 renew 慢成功 ----------
test('M7 claim renew 慢成功（超续租间隔未过期）不误中止 apply', async () => {
  let exp = Date.now() + 900;
  const claimStore = { claim: async () => ({
    ok: true, fencingToken: 1,
    get expiresAt() { return exp; },
    renew: async () => { await sleep(500); exp = Date.now() + 5000;
      return { ok: true, expiresAt: exp }; },
    release: async () => true }) };
  const { ex, args } = setup({ executor: { claimStore,
    applyTimeoutMs: 5000 } });
  let aborted = false;
  const r = await ex.execute(args({ apply: async (body, ctx) => {
    ctx.signal.addEventListener('abort', () => { aborted = true; });
    await sleep(750);
    return { ok: true, id: 'h1' };
  } }));
  assert.equal(aborted, false);
  assert.equal(r.ok, true);
});

// ---------- mutex owner/TOCTOU ----------
test('mutex 并发 claim 只一持有人，释放后 gen 推进不复用', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'batch23b-claims-'));
  const cs = createAtomicClaimStore({ dir, ttlMs: 5000, graceMs: 100 });
  const results = await Promise.all(
    Array.from({ length: 20 }, () => cs.claim('same-key')));
  const winners = results.filter((r) => r.ok);
  assert.equal(winners.length, 1);
  assert.equal(await winners[0].release(), true);
  const next = await cs.claim('same-key');
  assert.equal(next.ok, true);
  assert.equal(next.gen, winners[0].gen + 1);
  const renewed = await next.renew();
  assert.equal(renewed.ok, true);
  assert.equal(await next.release(), true);
  const third = await cs.claim('same-key');
  assert.equal(third.ok, true);
  assert.ok(third.gen > next.gen);
  await third.release();
});
