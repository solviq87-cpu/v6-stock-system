// 架构收敛第三轮永久回归：红A（中文脱敏/truthy/真源fail-open/ack变体/
// gate绕过/脱敏缺口/会话自登记/否定依据）+ 红B（服务端ack+后置条件/
// 前端权威集合/planWrite必填/无会话执行/幂等重试/影子记录/权限门面/
// 候选链/原子占键续租fencing）。反例逐条对应红方发现。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { payloadRejection, isNegativeBasisText } from '../public/nova/muse-wiring-state.mjs';
import { isSensitiveKey, redactText, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { validateEnvelope, writePostcondition, semanticsEntryGate,
  createSessionTrustAuthority, executorSessionGate, registerTrustedSession }
  from '../public/nova/muse-wiring-envelope.mjs';
import { planWrite, executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { dispatchBinding, C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';
import { dispatch423 } from '../public/nova/muse-semantics-423.mjs';
import { EDIT_ONLY_ROUTES, permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore } from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';

const SECRET = 'batch14-test-secret-0123456789abcdef-XYZ!';
const mkAuth = () => createServerAuth({ ownerSubject: 'u1', secret: SECRET });

test('红A致命：中文敏感键名/标签脱敏', () => {
  for (const k of ['密码', '用户验证码', '密钥', '令牌', '身份证号', '银行卡号'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ '密码': 'hunter2', '验证码': '123456', ok: 1 });
  assert.deepEqual(out, { ok: 1 });
  for (const t of ['密码: hunter2', '验证码是123456', '密钥=abc123', '令牌 abc123',
    '口令：hunter2', '身份证号：110101199001011234'])
    assert.ok(!/hunter2|123456|abc123|110101199001011234/.test(redactText(t)), t);
});

test('红A高：locked/stale/denied/failed truthy 不过宽', () => {
  assert.equal(payloadRejection({ locked: 2 }), 'locked');
  assert.equal(payloadRejection({ locked: -1 }), 'locked');
  assert.equal(payloadRejection({ blocked: 'blocked!' }), 'rejected');
  assert.equal(payloadRejection({ stale: 'stale!' }), 'stale');
  assert.equal(payloadRejection({ denied: 2 }), 'rejected');
  assert.equal(payloadRejection({ failed: 'yes' }), 'rejected');
  assert.equal(payloadRejection({ locked: 'unlocked' }), null);
  assert.equal(payloadRejection({ stale: 'fresh' }), null);
  assert.equal(payloadRejection({ expired: '2999-01-01' }), null);
});

test('红A高：payloadRejection 真源 fail-closed（重复键顺序/深嵌）', () => {
  assert.ok(payloadRejection({ ok: true, OK: false }));
  assert.ok(payloadRejection({ OK: false, ok: true }));
  assert.ok(payloadRejection({ status: 'ok', STATUS: 'failed' }));
  let deep = { ok: false };
  for (let i = 0; i < 15; i++) deep = { a: deep };
  assert.ok(payloadRejection(deep));
  assert.equal(payloadRejection({ '名称': 'x', '代码': '600000' }), null);
  assert.equal(payloadRejection({ constructor: 1, ok: true }), null);
});

test('红A高：ack 变体不报成功', () => {
  const ack = (x) => validateEnvelope(x, { kind: 'ack' }).ok;
  for (const x of [{ status: 'in_progress' }, { status: '处理中', ok: true },
    { status: 'waiting', ok: true }, { ok: true, dryRun: 'true' },
    { ok: true, noop: 1 }, { ok: true, applied: 'false' },
    { ok: true, data: { simulated: true } }, { ok: true, result: { applied: false } },
    { ok: true, data: { status: 'queued' } }, { data: { foo: 1 } }, {}])
    assert.equal(ack(x), false, JSON.stringify(x));
  assert.equal(ack({ ok: true }), true);
  assert.equal(ack({ status: 'done' }), true);
});

test('红A高：semantics gate 包装层/身份变体/数组载荷不绕过', () => {
  const id = C329_BINDINGS[0].id;
  for (const p of [{ data: { status: 'failed' } }, { data: { denied: true } },
    { data: { locked: true } }, { data: { code: 403 } }, { meta: { ok: false } },
    { ID: 'OTHER' }, { task_id: 'OTHER' }, { 'ＩＤ': 'OTHER' },
    { data: { id: 'OTHER' } }, { data: { meta: { ok: false } } }, { errorFlag: true }, { isFailed: true },
    [{ ok: false }], [{ id: 'OTHER' }]])
    assert.equal(semanticsEntryGate(id, p).ok, false, JSON.stringify(p));
  assert.equal(dispatchBinding(id, [{ ok: false }]).ok, false);
  assert.equal(dispatch423('FN011', { data: { status: 'failed' } }).state, 'rejected');
  assert.equal(dispatch423('FN011', { ID: 'OTHER' }).state, 'rejected');
});

test('红A高：脱敏缺口（ssn/passport/同形字/空格形态/连字符卡号/逗号/hook/pass=）', () => {
  for (const k of ['ssn', 'passportNo', 'homeAddress', 'realName', 'openid', 'tοken'])
    assert.equal(isSensitiveKey(k), true, k);
  const leaks = [
    ['verification code: 123456', '123456'], ['verification code 123456', '123456'],
    ['卡 6222-0200-1234-5678', '6222-0200'], ['token=abc,defghij rest', 'defghij'],
    ['https://x.com/hook/SECRET123/a', 'SECRET123'], ['pass=hunter2', 'hunter2'],
    ['tοken=abc123xyz', 'abc123xyz'], ['ssn: 123-45-6789', '123-45-6789'],
  ];
  for (const [t, leak] of leaks) assert.ok(!redactText(t).includes(leak), t);
});

test('红A高：会话自登记废弃，登记后改 role 拒绝', () => {
  assert.throws(() => registerTrustedSession({ sub: 'u', role: 'edit' }));
  const authority = createSessionTrustAuthority();
  assert.throws(() => authority.register({ sub: 'u1', role: 'view', expiresAt: Date.now() + 60000 }));
  const sess = authority.register({ sub: 'u1', role: 'edit', expiresAt: Date.now() + 60000 });
  sess.role = 'view';
  assert.equal(executorSessionGate({ session: sess, authority }).ok, false);
  const sess2 = authority.register({ sub: 'u1', role: 'edit', expiresAt: Date.now() + 60000 });
  assert.equal(executorSessionGate({ session: sess2, authority }).role, 'edit');
  assert.equal(executorSessionGate({ role: 'edit' }).ok, false); // 无会话自报不执行
});

test('红A高：isNegativeBasisText 补漏', () => {
  for (const t of ['没有证据', '缺乏依据', '待确认', '未确认', '无法核实',
    'insufficient-evidence', 'no-evidence', 'insufficient evidence'])
    assert.equal(isNegativeBasisText(t), true, t);
  assert.equal(isNegativeBasisText('放量突破且站上均线'), false);
});

test('红B致命F1：服务端写执行器 ack 信封+后置条件，echo 不 verified', async () => {
  const auth = mkAuth();
  const { session } = auth.createSession({ sub: 'u1', role: 'edit' });
  const body = { action: 'add', code: '600000', qty: 100, price: 10.5, accountId: 'acc-1' };
  const goodBack = async () => ({ positions: [{ code: '600000', qty: 100, price: 10.5, accountId: 'acc-1' }] });
  const cases = [
    ['simulated', async () => ({ ok: true, simulated: true }), goodBack],
    ['undefined', async () => undefined, goodBack],
    ['array', async () => [{ ok: true }], goodBack],
    ['queued', async () => ({ status: 'queued' }), goodBack],
    ['dup-key', async () => ({ ok: true, OK: false }), goodBack],
    ['echo-back', async () => ({ ok: true }), async () => ({ ...body })],
    ['pending-echo', async () => ({ ok: true }),
      async () => ({ items: [{ id: 'a1', state: 'pending' }] })],
  ];
  for (const [name, apply, readback] of cases) {
    const exec = createWriteExecutor({ store: createMemoryIdempotencyStore(), accountAuthority: async () => true });
    const route = name === 'pending-echo' ? '/api/risk-workbench/alerts' : '/api/holdings';
    const b = name === 'pending-echo' ? { action: 'ack', id: 'a1' } : body;
    const out = await exec.execute({ session, sessionAuthority: auth.sessionAuthority,
      route, body: b, idempotencyKey: 'key-f1-' + name, apply, readback,
      verify: () => true }); // verify 不能覆盖
    assert.equal(out.ok, false, name);
    assert.notEqual(out.state, 'verified', name);
  }
  // 深嵌 ok:false
  let deep = { ok: false };
  for (let i = 0; i < 15; i++) deep = { a: deep };
  const exec = createWriteExecutor({ store: createMemoryIdempotencyStore(), accountAuthority: async () => true });
  const out = await exec.execute({ session, sessionAuthority: auth.sessionAuthority,
    route: '/api/holdings', body, idempotencyKey: 'key-f1-deep1',
    apply: async () => ({ ok: true, deep }), readback: goodBack });
  assert.equal(out.ok, false);
  // 正常闭环仍 verified
  const exec2 = createWriteExecutor({ store: createMemoryIdempotencyStore(), accountAuthority: async () => true });
  const ok = await exec2.execute({ session, sessionAuthority: auth.sessionAuthority,
    route: '/api/holdings', body, idempotencyKey: 'key-f1-good1',
    apply: async () => ({ ok: true }), readback: goodBack });
  assert.equal(ok.state, 'verified');
});

test('红B致命F1：handler GET 信封校验', async () => {
  const auth = mkAuth();
  const handler = createServerHandler({
    auth, writeExecutor: createWriteExecutor({}),
    readHandlers: {
      '/api/state': async () => ({ items: [1, 2], total: 1 }),
      '/api/diag': async () => ({ ok: false, error: 'down' }),
      '/api/mobile-digest': async () => ({ ok: true, items: [] }),
    },
    writeHandlers: {},
  });
  const { token } = auth.createSession({ sub: 'u1', role: 'edit' });
  const h = { authorization: `Bearer ${token}` };
  assert.equal((await handler.handle({ method: 'GET', url: '/api/state', headers: h })).status, 502);
  assert.equal((await handler.handle({ method: 'GET', url: '/api/diag', headers: h })).status, 422);
  assert.equal((await handler.handle({ method: 'GET', url: '/api/mobile-digest', headers: h })).status, 200);
});

test('红B致命F2：前端后置条件权威集合/字段核对/串账/旧metrics', () => {
  const P = writePostcondition;
  assert.equal(P('/api/holdings', { action: 'add', code: '600000', qty: 100 },
    { ops: [{ code: '600000', qty: 100 }] }).ok, false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600000', qty: 100 },
    { history: { items: [{ code: '600000', qty: 100 }] } }).ok, false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600000', qty: 100, price: 10 },
    { items: [{ code: '600000', qty: 100 }] }).ok, false); // price 不跳过
  assert.equal(P('/api/holdings', { action: 'add', code: '600000', qty: 100, accountId: 'A' },
    { items: [{ code: '600000', qty: 100 }] }).ok, false); // 无账户绑定
  assert.equal(P('/api/holdings', { action: 'remove', id: 'h1' },
    { items: [{ id: 'h1', code: '600000' }] }).ok, false); // remove 按 id
  assert.equal(P('/api/holdings', { action: 'remove', id: 'h1' },
    { items: [{ id: 'h2', code: '600000' }] }).ok, true);
  assert.equal(P('/api/risk-workbench/alerts', { action: 'ack' }, { items: [] }).ok, false);
  assert.equal(P('/api/paper', { action: 'start', accountId: 'A' },
    { paper: { accountId: 'B', state: 'running' } }).ok, false);
  assert.equal(P('/api/paper', { action: 'start', accountId: 'A' },
    { state: 'running' }).ok, false); // 无账户实体串账
  assert.equal(P('/api/opportunity-radar/receiver',
    { action: 'preferences', prefs: { feishu: true } },
    { prefs: { feishu: false } }).ok, false);
  assert.equal(P('/api/backtest', {}, { metrics: { ret: 1 }, id: 'old' },
    { ack: { ok: true, id: 'new' } }).ok, false);
  assert.equal(P('/api/backtest', {}, { history: { metrics: { ret: 1 } } }).ok, false);
});

test('红B致命F2：planWrite 必填缺口', () => {
  const P = (route, body) => planWrite({ route, role: 'edit', body }).ok;
  assert.equal(P('/api/risk-workbench/alerts', { action: 'create' }), false);
  assert.equal(P('/api/risk-workbench/alerts', { action: 'ack' }), false);
  assert.equal(P('/api/opportunity-radar/receiver', { action: 'preferences' }), false);
  assert.equal(P('/api/holdings', { action: 'update', code: '600000' }), false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600000', qty: 0 }), false);
  assert.equal(P('/api/holdings', { action: 'add', code: 600000, qty: 1 }), false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600000', qty: 1, date: '2026-02-31' }), false);
  assert.equal(P('/api/holdings', { action: 'add', code: '600000', qty: 1 }), true);
  assert.equal(P('/api/risk-workbench/alerts', { action: 'create', code: '600000', level: 'high' }), true);
});

test('红B高：executeWrite 无会话不执行；服务端 executor 缺 sid/expiresAt 拒绝', async () => {
  let calls = 0;
  const r = await executeWrite({ client: { api: async () => { calls++; return { ok: true }; } },
    route: '/api/paper', role: 'edit', body: { action: 'start', accountId: 'A' },
    confirmed: true, writeEnabled: true });
  assert.equal(r.state, 'unauthorized');
  assert.equal(calls, 0);
  const exec = createWriteExecutor({});
  for (const session of [
    { sub: 'u', role: 'edit', expiresAt: Date.now() + 60000 },
    { sub: 'u', sid: 's1', role: 'edit' },
    { sub: 'u', sid: 's1', role: 'edit', expiresAt: Date.now() - 1 },
  ]) {
    const out = await exec.execute({ session, route: '/api/holdings',
      body: { action: 'add', code: '600000', qty: 1 }, idempotencyKey: 'key-sess-01',
      apply: async () => ({ ok: true }), readback: async () => ({}) });
    assert.equal(out.status, 401);
  }
});

test('红B高：前端重试复用幂等键', async () => {
  const keys = [];
  let attempt = 0;
  const client = { api: async (route, o) => {
    if (o.method === 'POST') {
      keys.push(o.body.idempotencyKey);
      attempt++;
      if (attempt === 1) throw new Error('network down');
      return { ok: true, code: '600001', accountId: 'acc-1' };
    }
    return { items: [{ code: '600001', qty: 10, accountId: 'acc-1' }] };
  } };
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub: 'u1', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 1e6 });
  const args = { client, route: '/api/holdings', role: 'edit',
    body: { action: 'add', code: '600001', qty: 10, accountId: 'acc-1' },
    confirmed: true, writeEnabled: true, session, sessionAuthority: authority };
  assert.equal((await executeWrite(args)).ok, false);
  assert.equal((await executeWrite(args)).ok, true);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]); // 重试不换键
});

test('红B高：memFallback 影子记录过期重放不重执行', async () => {
  const auth = mkAuth();
  const { session } = auth.createSession({ sub: 'u1', role: 'edit' });
  let nowMs = Date.now();
  let applied = 0;
  const store = { get: () => null, set: () => { throw new Error('disk'); },
    delete: () => {}, entries: () => [] };
  const exec = createWriteExecutor({ store, ttlMs: 1000, now: () => nowMs, accountAuthority: async () => true });
  const args = { session, sessionAuthority: auth.sessionAuthority,
    route: '/api/holdings', body: { action: 'add', code: '600000', qty: 1, accountId: 'acc-1' },
    idempotencyKey: 'key-shadow-1',
    apply: async () => { applied++; return { ok: true }; },
    readback: async () => ({ positions: [{ code: '600000', qty: 1, accountId: 'acc-1' }] }) };
  // batch70 L10-02：store 恒失败意图未落盘，禁止 apply 不报 verified
  assert.equal((await exec.execute(args)).state, 'store-unavailable');
  nowMs += 60_000;
  const replay = await exec.execute(args);
  assert.equal(replay.state, 'store-unavailable');
  assert.equal(applied, 0);
});

test('红B高：权限 Set.prototype.delete 绕不过不可变门面', () => {
  assert.throws(() => Set.prototype.delete.call(EDIT_ONLY_ROUTES, '/api/config'));
  assert.throws(() => EDIT_ONLY_ROUTES.delete('/api/config'));
  assert.equal(permissionFor('view', 'GET', '/api/config').allow, false);
  assert.ok(EDIT_ONLY_ROUTES.has('/api/config'));
});

test('红B高：候选链 simulated/成员串池/负面推荐不放行', async () => {
  const D = '2026-12-18';
  const bar = { date: D, open: 10, high: 11, low: 9, close: 10.5, volume: 100 };
  const mk = (patch) => createCandidateChain({ role: 'edit', expectedDate: D, fetchers: {
    market: async () => ({ ok: true, date: D, summary: 'm' }),
    pool: async () => ({ ok: true, date: D, poolId: 'p1', members: ['600000'] }),
    stock: async () => ({ ok: true, date: D, code: '600000', bars: [bar] }),
    evidence: async () => ({ ok: true, date: D, code: '600000', basis: '放量突破', bars: [bar] }),
    ...patch,
  } }).run({ poolId: 'p1', code: '600000' });
  const sim = await mk({ stock: async () => ({ ok: true, date: D, code: '600000', simulated: true, bars: [bar] }) });
  assert.equal(sim.status, 'simulated');
  assert.equal(sim.simulated, true);
  const cross = await mk({ pool: async () => ({ ok: true, date: D, poolId: 'p1',
    members: [{ code: '600000', poolId: 'OTHER' }] }) });
  assert.notEqual(cross.status, 'partial-ok');
  const neg = await mk({ evidence: async () => ({ ok: true, date: D, code: '600000',
    basis: '放量', recommendation: '不推荐', bars: [bar] }) });
  assert.notEqual(neg.status, 'partial-ok');
  assert.equal((await mk({})).status, 'partial-ok');
});

test('红B高：原子占键续租+fencing，旧持有人释放/续租无效', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'claim14-'));
  let nowMs = Date.now();
  const store = createAtomicClaimStore({ dir, ttlMs: 1000, now: () => nowMs });
  const a = await store.claim('k1');
  assert.equal(a.ok, true);
  const gen1 = a.fencingToken;
  const renewed = await a.renew();
  assert.equal(renewed.ok, true);
  assert.ok(renewed.fencingToken > gen1);
  nowMs += 500; // 续租后未过期（原到期已过一半以上仍持有）
  assert.equal((await store.claim('k1')).ok, false);
  nowMs += 2000; // 过期后可回收，gen 推进
  const b = await store.claim('k1');
  assert.equal(b.ok, true);
  assert.ok(b.fencingToken > renewed.fencingToken);
  assert.equal(await a.release(), false); // 旧持有人不能释放新占位
  assert.equal((await a.renew()).ok, false);
  assert.equal(await b.release(), true);
  // 并发抢同一键只有一个赢
  const rs = await Promise.all(Array.from({ length: 8 }, () => store.claim('k2')));
  assert.equal(rs.filter((r) => r.ok).length, 1);
  await rs.find((r) => r.ok).release();
});
