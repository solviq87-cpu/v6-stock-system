// 服务端真实身份/权限/写入回读 + 候选入口专项测试（含红方自攻反例）。
// 口径：伪造角色、过期 token、篡改签名、重放写入、敏感泄漏必须被拦；
// 任一反例放行即测试失败。全部隔离运行：不连生产、不发通知、不操作账户。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  createServerAuth, createMemorySessionStore,
} from '../server/muse-server-auth.mjs';
import {
  createWriteExecutor, createMemoryIdempotencyStore, canonicalJson,
} from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';

const SECRET = 'test-only-secret-0123456789abcdef-0123456789abcdef';
const T0 = 1797600000000;

function fixture() {
  let nowMs = T0;
  const sessionStore = createMemorySessionStore();
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET, sessionStore, now: () => nowMs });
  const logs = [];
  const idemStore = createMemoryIdempotencyStore();
  const writeExecutor = createWriteExecutor({
    store: idemStore, logger: (line) => logs.push(line), now: () => nowMs,
    sessionAuthority: auth.sessionAuthority, accountAuthority: async () => true,
  });
  return {
    auth, sessionStore, writeExecutor, idemStore, logs,
    advance: (ms) => { nowMs += ms; },
    now: () => nowMs,
  };
}
const bearer = (token) => ({ authorization: `Bearer ${token}` });
const decodePayload = (token) =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));

// ---------- 身份：签发与验证 ----------
test('身份:签发token不含角色,角色只从服务端会话取', () => {
  const f = fixture();
  const { token, session } = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const payload = decodePayload(token);
  assert.equal('role' in payload, false);
  assert.equal(payload.sub, 'u1');
  const v = f.auth.verifyToken(token);
  assert.equal(v.ok, true);
  assert.equal(v.session.role, 'edit');
  assert.equal(v.session.sid, session.sid);
});

test('身份:无默认密钥/短密钥/未知角色/超长TTL一律fail-closed', () => {
  assert.throws(() => createServerAuth({ ownerSubject: 'u1' }), /secret/);
  assert.throws(() => createServerAuth({ ownerSubject: 'u1', secret: 'short' }), /secret/);
  const f = fixture();
  assert.throws(() => createServerAuth({ secret: SECRET }), /ownerSubject/);
  assert.throws(() => f.auth.createSession({ sub: 'u1', role: 'admin' }), /role/);
  assert.throws(() => f.auth.createSession({ sub: 'other', role: 'edit' }), /唯一所有者/);
  const otherHost = createServerAuth({ ownerSubject: 'other', secret: SECRET,
    sessionStore: f.sessionStore, now: () => T0 });
  const external = otherHost.createSession({ sub: 'other', role: 'edit' });
  assert.equal(f.auth.verifyToken(external.token).ok, false);
  assert.throws(() => f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 13 * 3600 * 1000 }), /ttlMs/);
  assert.throws(() => f.auth.createSession({ sub: 'bad sub', role: 'edit' }), /sub/);
});

// ---------- 红方:伪造角色 ----------
test('红方:退役角色无法签发，自报 edit 不能访问任何业务读写', () => {
  const f = fixture();
  assert.throws(() => f.auth.createSession({ sub: 'u1', role: 'view' }), /role/);
  const token = 'retired-view';
  for (const claimed of ['edit', 'admin', 'EDIT', true, { role: 'edit' }]) {
    const gate = f.auth.authenticateAndAuthorize({
      headers: { ...bearer(token), 'x-role': 'edit' },
      method: 'POST', route: '/api/holdings', claimedRole: claimed,
    });
    assert.equal(gate.ok, false, JSON.stringify(claimed));
    assert.equal(gate.status, 401);
  }
  const editRead = f.auth.authenticateAndAuthorize({
    headers: bearer(token), method: 'GET', route: '/api/holdings', claimedRole: 'edit',
  });
  assert.equal(editRead.ok, false);
  assert.equal(editRead.status, 401);
  // 原查看白名单也不可达
  const okRead = f.auth.authenticateAndAuthorize({
    headers: bearer(token), method: 'GET', route: '/api/state', claimedRole: 'edit',
  });
  assert.equal(okRead.ok, false);
  assert.equal(okRead.status, 401);
});

test('红方:payload注入role=edit不重签被签名拦;会话吊销立即生效', () => {
  const f = fixture();
  const { token, session } = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const [ver, , sig] = token.split('.');
  const forgedPayload = Buffer.from(JSON.stringify({
    sub: 'u1', sid: session.sid, iat: T0, exp: T0 + 60000, role: 'edit',
  })).toString('base64url');
  assert.equal(f.auth.verifyToken(`${ver}.${forgedPayload}.${sig}`).ok, false);
  assert.equal(f.auth.setSessionRole, undefined);
  assert.equal(f.auth.revokeSession(session.sid), true);
  const gate = f.auth.authenticateAndAuthorize({
    headers: bearer(token), method: 'POST', route: '/api/paper',
  });
  assert.equal(gate.ok, false);
  assert.equal(gate.status, 401);
  assert.equal(f.auth.verifyToken(token).ok, false);
});

// ---------- 红方:过期 ----------
test('红方:过期token/会话先过期/未来iat均被拦', () => {
  const f = fixture();
  const a = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  f.advance(60000);
  assert.deepEqual(f.auth.verifyToken(a.token), { ok: false, reason: 'token-expired' });

  const g = fixture();
  const b = g.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 3600000 });
  const rec = g.sessionStore.get(b.session.sid);
  g.sessionStore.set(b.session.sid, { ...rec, expiresAt: T0 + 1000 }); // 会话先于 token 过期
  g.advance(2000);
  assert.equal(g.auth.verifyToken(b.token).ok, false);

  const h = fixture();
  const c = h.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  // 时钟回拨到签发前（iat 在未来且超容差）拒绝
  const backAuth = createServerAuth({ ownerSubject: 'u1',
    secret: SECRET, sessionStore: h.sessionStore, now: () => T0 - 3600000,
  });
  assert.equal(backAuth.verifyToken(c.token).ok, false);
});

// ---------- 红方:篡改签名 ----------
test('红方:篡改签名/换密钥/alg混淆/畸形token均被拦', () => {
  const f = fixture();
  const { token } = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const [ver, payload, sig] = token.split('.');
  const flipped = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
  assert.equal(f.auth.verifyToken(`${ver}.${payload}.${flipped}`).ok, false);
  assert.equal(f.auth.verifyToken(`${ver}.${payload}.${sig.slice(0, -2)}`).ok, false);
  assert.equal(f.auth.verifyToken(`v2.${payload}.${sig}`).ok, false);
  assert.equal(f.auth.verifyToken(`${token}.extra`).ok, false);
  assert.equal(f.auth.verifyToken(`none.${payload}.`).ok, false);
  assert.equal(f.auth.verifyToken('').ok, false);
  assert.equal(f.auth.verifyToken(null).ok, false);
  assert.equal(f.auth.verifyToken('x'.repeat(3000)).ok, false);
  const other = createServerAuth({ ownerSubject: 'u1',
    secret: 'other-secret-0123456789abcdef-0123456789abcdef00',
    sessionStore: f.sessionStore, now: () => T0,
  });
  assert.equal(other.verifyToken(token).ok, false);
  // 未知会话（服务端无记录）拒绝，即便签名有效
  const ghost = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  f.sessionStore.delete(ghost.session.sid);
  assert.equal(f.auth.verifyToken(ghost.token).ok, false);
  // 主体不一致（会话记录被改 sub）拒绝
  const d = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const rec = f.sessionStore.get(d.session.sid);
  f.sessionStore.set(d.session.sid, { ...rec, sub: 'someone-else' });
  assert.equal(f.auth.verifyToken(d.token).ok, false);
  // Authorization 头形态严格
  assert.equal(f.auth.authenticate({ authorization: token }).ok, false);
  assert.equal(f.auth.authenticate({ authorization: `bearer ${token}` }).ok, false);
  assert.equal(f.auth.authenticate({ cookie: `session=${token}` }).ok, false);
  assert.equal(f.auth.authenticate({}).reason, 'missing-token');
});

test('权限:白名单默认拒绝(未知路由/未知方法/敏感写仅edit)', () => {
  const f = fixture();
  const edit = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const view = { token: 'retired-view' };
  const check = (t, method, route) =>
    f.auth.authenticateAndAuthorize({ headers: bearer(t), method, route }).ok;
  assert.equal(check(edit.token, 'GET', '/api/not-exist'), false);
  assert.equal(check(edit.token, 'DELETE', '/api/holdings'), false);
  assert.equal(check(edit.token, 'PUT', '/api/state'), false);
  assert.equal(check(edit.token, 'POST', '/api/state'), false);
  assert.equal(check(edit.token, 'POST', '/api/lock/revoke'), true);
  assert.equal(check(view.token, 'POST', '/api/lock/revoke'), false);
  assert.equal(check(view.token, 'GET', '/api/kline'), false);
  assert.equal(check(edit.token, 'GET', '/api/kline?code=600000'), true);
});

// ---------- 写入:幂等与回读 ----------
function writeFixture() {
  const f = fixture();
  const { session } = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 3600000 });
  return { ...f, session, viewSession: { ...session, role: 'view' } };
}
const HOLD_BODY = { action: 'add', code: '600000', qty: 100, price: 10.5, accountId: 'acc-1' };

test('写入:正常闭环verified,apply只执行一次', async () => {
  const f = writeFixture();
  let applied = 0;
  const out = await f.writeExecutor.execute({
    session: f.session, route: '/api/holdings', body: HOLD_BODY,
    idempotencyKey: 'key-0001-abcd',
    apply: async (body) => { applied++; return { ok: true, ...body }; },
    readback: async () => ({ positions: [{ code: '600000', qty: 100, price: 10.5, action: 'add', accountId: 'acc-1' }] }),
  });
  assert.equal(out.ok, true);
  assert.equal(out.state, 'verified');
  assert.equal(applied, 1);
});

test('红方:重放写入不重复执行(顺序重放+并发重放+键序不同)', async () => {
  const f = writeFixture();
  let applied = 0;
  const args = {
    session: f.session, route: '/api/holdings',
    idempotencyKey: 'key-replay-01',
    apply: async (body) => { applied++; await new Promise((r) => setTimeout(r, 20)); return { ok: true, ...body }; },
    readback: async () => ({ positions: [{ ...HOLD_BODY }] }),
  };
  const [r1, r2] = await Promise.all([
    f.writeExecutor.execute({ ...args, body: HOLD_BODY }),
    f.writeExecutor.execute({ ...args, body: { price: 10.5, qty: 100, code: '600000', action: 'add', accountId: 'acc-1' } }),
  ]);
  assert.equal(applied, 1);
  assert.equal(r1.ok && r2.ok, true);
  assert.equal([r1, r2].filter((r) => r.replayed).length, 1);
  const r3 = await f.writeExecutor.execute({ ...args, body: HOLD_BODY });
  assert.equal(r3.replayed, true);
  assert.equal(applied, 1);
});

test('红方:同幂等键异载荷conflict且不执行;缺键/短键拒绝', async () => {
  const f = writeFixture();
  let applied = 0;
  const base = {
    session: f.session, route: '/api/holdings',
    apply: async (body) => { applied++; return { ok: true, ...body }; },
    readback: async () => ({ positions: [{ ...HOLD_BODY }] }),
  };
  await f.writeExecutor.execute({ ...base, body: HOLD_BODY, idempotencyKey: 'key-conflict1' });
  const conflict = await f.writeExecutor.execute({
    ...base, body: { ...HOLD_BODY, qty: 999 }, idempotencyKey: 'key-conflict1',
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.state, 'conflict');
  assert.equal(conflict.status, 409);
  assert.equal(applied, 1);
  for (const badKey of [undefined, '', 'short', 'has space key!', 'x'.repeat(129)]) {
    const out = await f.writeExecutor.execute({ ...base, body: HOLD_BODY, idempotencyKey: badKey });
    assert.equal(out.ok, false, String(badKey));
  }
  assert.equal(applied, 1);
  // 同一所有者的不同设备共用业务幂等键
  const other = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 3600000 });
  const out2 = await f.writeExecutor.execute({
    ...base, session: other.session, body: HOLD_BODY, idempotencyKey: 'key-conflict1',
  });
  assert.equal(out2.ok, true);
  assert.equal(out2.replayed, true);
  assert.equal(applied, 1);
});

test('写入:view角色/敏感字段/自报role字段/规格外字段均拒绝且不执行', async () => {
  const f = writeFixture();
  let applied = 0;
  const base = {
    route: '/api/holdings', idempotencyKey: 'key-deny-0001',
    apply: async () => { applied++; return { ok: true }; },
    readback: async () => ({}),
  };
  const cases = [
    { session: f.viewSession, body: HOLD_BODY },
    { session: f.session, body: { ...HOLD_BODY, token: 'sk-should-not-pass' } },
    { session: f.session, body: { ...HOLD_BODY, role: 'edit' } },
    { session: f.session, body: { ...HOLD_BODY, phone: '13800000000' } },
    { session: f.session, body: { action: 'add', code: 'ABC', qty: -1 } },
    { session: null, body: HOLD_BODY },
  ];
  for (const c of cases) {
    const out = await f.writeExecutor.execute({ ...base, ...c });
    assert.equal(out.ok, false, JSON.stringify(c.body));
  }
  assert.equal(applied, 0);
});

test('写入:回读不一致/无回读/业务拒绝/apply抛错均不报成功且重放不重写', async () => {
  const scenarios = [
    {
      name: 'mismatch', state: 'readback-mismatch',
      apply: async (b) => ({ ok: true, ...b }),
      readback: async () => ({ positions: [{ code: '000001', qty: 1 }] }),
    },
    {
      // batch26b：无 readback 在 apply 前拒绝（不落库），非终态不回放
      name: 'no-readback', state: 'not-registered', preApply: true,
      apply: async (b) => ({ ok: true, ...b }), readback: undefined,
    },
    {
      name: 'rejected', state: 'rejected',
      apply: async () => ({ ok: false, error: 'insufficient' }),
      readback: async () => ({ positions: [{ ...HOLD_BODY }] }),
    },
    {
      name: 'apply-throws', state: 'error-unknown',
      apply: async () => { throw new Error('db down token=sk-abcdefgh12345678'); },
      readback: async () => ({ positions: [{ ...HOLD_BODY }] }),
    },
    {
      name: 'readback-throws', state: 'readback-failed',
      apply: async (b) => ({ ok: true, ...b }),
      readback: async () => { throw new Error('read fail'); },
    },
  ];
  for (const s of scenarios) {
    const f = writeFixture();
    let applied = 0;
    const args = {
      session: f.session, route: '/api/holdings', body: HOLD_BODY,
      idempotencyKey: 'key-' + s.name + '-01',
      apply: async (b, ctx) => { applied++; return s.apply(b, ctx); },
      readback: s.readback,
    };
    const out = await f.writeExecutor.execute(args);
    assert.equal(out.ok, false, s.name);
    assert.equal(out.state, s.state, s.name);
    const replay = await f.writeExecutor.execute(args);
    if (s.preApply) {
      assert.equal(replay.state, s.state, s.name);
      assert.equal(applied, 0, s.name + ' apply 前拒绝不得落库');
    } else {
      assert.equal(replay.replayed, true, s.name);
      assert.equal(replay.state, s.state, s.name);
      assert.equal(applied, 1, s.name + ' 重放不得重执行');
    }
    assert.equal(JSON.stringify(out).includes('sk-abcdefgh'), false, s.name + ' 错误信息须脱敏');
  }
});

test('红方:apply超时不占键且重放不重写;apply篡改body不影响回读基准', async () => {
  const f = writeFixture();
  const fast = createWriteExecutor({
    store: createMemoryIdempotencyStore(), now: f.now, applyTimeoutMs: 30,
    sessionAuthority: f.auth.sessionAuthority, accountAuthority: async () => true,
  });
  let applied = 0;
  const args = {
    session: f.session, route: '/api/holdings', body: HOLD_BODY,
    idempotencyKey: 'key-timeout-01',
    apply: async () => { applied++; await new Promise((r) => setTimeout(r, 200)); return { ok: true }; },
    readback: async () => ({ positions: [{ ...HOLD_BODY }] }),
  };
  const out = await fast.execute(args);
  assert.equal(out.ok, false);
  assert.equal(out.state, 'error-unknown');
  const replay = await fast.execute(args);
  assert.equal(replay.replayed, true);
  assert.equal(applied, 1);

  // apply 篡改传入 body 后，回读仍按原始冻结载荷核对
  const g = writeFixture();
  const out2 = await g.writeExecutor.execute({
    session: g.session, route: '/api/holdings', body: { ...HOLD_BODY },
    idempotencyKey: 'key-mutate-001',
    apply: async (b) => { b.qty = 99999; b.code = '000001'; return { ok: true }; },
    readback: async () => ({ positions: [{ ...HOLD_BODY }] }),
  });
  assert.equal(out2.ok, true);
  assert.equal(out2.state, 'verified');
});

// ---------- 红方:敏感泄漏 ----------
test('红方:敏感值不进结果/幂等存储/日志', async () => {
  const f = writeFixture();
  const LEAKS = ['sk-liveleak12345678', '13812345678', new URL('/open-apis/bot/v2/hook/' + 'SECRETXYZ', 'https://open.feishu.cn').href];
  const out = await f.writeExecutor.execute({
    session: f.session, route: '/api/holdings', body: HOLD_BODY,
    idempotencyKey: 'key-leak-0001',
    apply: async (b) => ({
      ok: true, ...b, token: LEAKS[0], phone: LEAKS[1], webhookUrl: LEAKS[2],
      note: `callback ${LEAKS[2]} phone=${LEAKS[1]}`,
    }),
    readback: async () => ({
      positions: [{ ...HOLD_BODY }], apiKey: LEAKS[0], boundPhone: LEAKS[1],
    }),
  });
  assert.equal(out.ok, true);
  const stored = JSON.stringify(f.idemStore.entries());
  const logged = f.logs.join('\n');
  for (const leak of [...LEAKS, SECRET]) {
    assert.equal(JSON.stringify(out).includes(leak), false, '结果泄漏 ' + leak);
    assert.equal(stored.includes(leak), false, '存储泄漏 ' + leak);
    assert.equal(logged.includes(leak), false, '日志泄漏 ' + leak);
  }
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
});

// ---------- 处理层闭环 ----------
test('处理层:401/403/404/405/501默认拒绝,处理器不被误调用', async () => {
  const f = fixture();
  let calls = 0;
  const handler = createServerHandler({
    auth: f.auth, writeExecutor: f.writeExecutor,
    readHandlers: { '/api/state': async () => { calls++; return { ok: true, sessionRole: 'edit' }; } },
    writeHandlers: {},
  });
  const edit = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const view = { token: 'retired-view' };
  assert.equal((await handler.handle({ method: 'GET', url: '/api/state', headers: {} })).status, 401);
  assert.equal((await handler.handle({ method: 'GET', url: '/api/state', headers: bearer('bad.token.here') })).status, 401);
  assert.equal((await handler.handle({ method: 'DELETE', url: '/api/state', headers: bearer(edit.token) })).status, 405);
  assert.equal((await handler.handle({ method: 'GET', url: '/etc/passwd', headers: bearer(edit.token) })).status, 404);
  assert.equal((await handler.handle({ method: 'GET', url: '/api%2fstate', headers: bearer(edit.token) })).status, 404);
  assert.equal((await handler.handle({ method: 'GET', url: '/api/diag', headers: bearer(edit.token) })).status, 501);
  assert.equal(calls, 0);
  const ok = await handler.handle({ method: 'GET', url: '/api/state?role=edit', headers: { ...bearer(edit.token), 'x-role': 'edit' } });
  assert.equal(ok.status, 200);
  assert.equal(calls, 1);
  // 退役身份查编辑路由:401 且处理器不调用
  const denied = await handler.handle({ method: 'GET', url: '/api/holdings', headers: { ...bearer(view.token), 'x-role': 'edit' } });
  assert.equal(denied.status, 401);
});

test('处理层:GET结果脱敏/业务拒绝422/异常500不泄漏', async () => {
  const f = fixture();
  const handler = createServerHandler({
    auth: f.auth, writeExecutor: f.writeExecutor,
    readHandlers: {
      '/api/state': async () => ({ ok: true, token: 'sk-leak123456789', nested: { phone: '13900001111', v: 1 } }),
      '/api/diag': async () => ({ ok: false, error: 'diag failed' }),
      '/api/kline': async () => { throw new Error('boom secret=abc123456789'); },
    },
  });
  const edit = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const h = bearer(edit.token);
  const s = await handler.handle({ method: 'GET', url: '/api/state', headers: h });
  assert.equal(s.status, 200);
  assert.equal(JSON.stringify(s.body).includes('sk-leak'), false);
  assert.equal(JSON.stringify(s.body).includes('13900001111'), false);
  assert.equal(s.body.nested.v, 1);
  assert.equal((await handler.handle({ method: 'GET', url: '/api/diag', headers: h })).status, 422);
  const k = await handler.handle({ method: 'GET', url: '/api/kline', headers: h });
  assert.equal(k.status, 500);
  assert.equal(JSON.stringify(k.body).includes('abc123456789'), false);
});

test('处理层:POST写入闭环+重放+伪造角色头被拦', async () => {
  const f = fixture();
  let applied = 0;
  const handler = createServerHandler({
    auth: f.auth, writeExecutor: f.writeExecutor,
    writeHandlers: {
      '/api/holdings': {
        apply: async (b) => { applied++; return { ok: true, ...b }; },
        readback: async () => ({ positions: [{ ...HOLD_BODY }] }),
      },
    },
  });
  const edit = f.auth.createSession({ sub: 'u1', role: 'edit', ttlMs: 60000 });
  const view = { token: 'retired-view' };
  const req = (token, key) => ({
    method: 'POST', url: '/api/holdings',
    headers: { ...bearer(token), 'x-role': 'edit', 'x-idempotency-key': key },
    body: HOLD_BODY,
  });
  const denied = await handler.handle(req(view.token, 'key-h-000001'));
  assert.equal(denied.status, 401);
  assert.equal(applied, 0);
  const first = await handler.handle(req(edit.token, 'key-h-000002'));
  assert.equal(first.status, 200);
  assert.equal(first.body.state, 'verified');
  const replay = await handler.handle(req(edit.token, 'key-h-000002'));
  assert.equal(replay.body.replayed, true);
  assert.equal(applied, 1);
  const noKey = await handler.handle({
    method: 'POST', url: '/api/holdings', headers: bearer(edit.token), body: HOLD_BODY,
  });
  assert.equal(noKey.status, 400);
  assert.equal(applied, 1);
});

// ---------- 候选入口页静态核查 ----------
test('候选页:闭环四段/standalone/双端/只读/转义齐备且脚本语法有效', () => {
  const html = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  for (const marker of [
    'secMarket', 'secPools', 'secStock', 'secKline',
    'marketOverview', 'poolBoard', 'analyzeView', 'klineFieldView',
    'fourteenEvidenceView', 'hitReasons', 'evidenceBoard', 'aggregateKline',
    'permissionFor', 'escapeHtml', 'standalone', 'client.js',
    '@media(max-width:640px)', 'safe-area-inset-bottom', '未签收',
    '不冒充正式信号', '缺失显 —',
  ]) {
    assert.ok(html.includes(marker), '候选页缺 ' + marker);
  }
  // 只读口径:不调用写路由、不自报角色
  assert.equal(/method:\s*'POST'/.test(html), false);
  assert.equal(html.includes('x-role'), false);
  // 仅隔离模拟链可传入固定角色。真实请求依赖服务端会话。
  const live = html.replace(/const simChain = await createCandidateChain\(\{ role: 'edit',[\s\S]*?fetchers: \{ simulated: true,/, '');
  assert.equal(/role:\s*'edit'/.test(live), false);
  // 脚本语法校验(抽 module 脚本做 node --check)
  const m = /<script type="module">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, '未找到 module 脚本');
  const dir = mkdtempSync(join(tmpdir(), 'muse-candidate-'));
  const file = join(dir, 'candidate.mjs');
  writeFileSync(file, m[1]);
  execFileSync(process.execPath, ['--check', file]);
});
