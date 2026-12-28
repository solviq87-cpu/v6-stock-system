import { ownerWriteSession } from './muse-owner-session.mjs';
// batch70 P2-B/P3 前端写闭环永久回归（line09 F1/F2/F3/F4、line10
// L10-01/04/06 原反例）。真实签收新增 0：均为离线 mock，不接生产、
// 不发真实通知、不操作真实账户。
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnvelope, createSessionTrustAuthority }
  from '../public/nova/muse-wiring-envelope.mjs';
import { simulatedMarker } from '../public/nova/muse-wiring-state.mjs';
import { executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { createRequestLayer, writeReadback }
  from '../public/nova/muse-wiring-runtime.mjs';

const mkSession = (sub) => {
  const authority = createSessionTrustAuthority();
  const session = authority.register(
    { sub, role: 'edit', sid: 's-' + sub, expiresAt: Date.now() + 1e6 });
  return { authority, session };
};

// 1) envelope ack：服务端 verified 仅 ok 严格 true；replayed 不命中
//    模拟标记，isReplay/replayMode 等仍拒。
test('batch70-1 ack verified/replayed 口径', () => {
  assert.equal(validateEnvelope(
    { ok: true, state: 'verified', replayed: true }, { kind: 'ack' }).ok, true);
  assert.equal(validateEnvelope(
    { ok: true, state: 'verified' }, { kind: 'ack' }).ok, true);
  assert.equal(validateEnvelope(
    { state: 'verified' }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope(
    { ok: 1, state: 'verified' }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope(
    { ok: 'true', state: 'verified' }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope(
    { ok: false, state: 'verified' }, { kind: 'ack' }).ok, false);
  assert.equal(simulatedMarker({ ok: true, replayed: true }), false);
  assert.equal(simulatedMarker({ a: { replayed: true } }), false);
  for (const bad of [{ isReplay: true }, { replayMode: true },
      { replay: true }, { replayed: 'simulated' },
      { simulated: true, replayed: true }])
    assert.equal(simulatedMarker(bad), true, JSON.stringify(bad));
  assert.equal(validateEnvelope(
    { ok: true, isReplay: true }, { kind: 'ack' }).ok, false);
});

// 1b) executeWrite × 服务端 verified+replayed：done + 前端 GET 回读 +
//     成功后释放幂等键（同意图再写生成新键，不重放首次结果）。
test('batch70-1b executeWrite 服务端 verified 闭环', async () => {
  const { authority, session } = mkSession('b70-1b');
  const calls = [];
  const client = { api: async (r, o) => {
    calls.push([r, o.method]);
    return o.method === 'POST'
      ? { ok: true, state: 'verified', replayed: true,
          result: { accountId: 'paper-b70a', state: 'running' } }
      : { ok: true, paper: { accountId: 'paper-b70a', state: 'running' } };
  } };
  const args = { client, route: '/api/paper', role: 'edit',
    body: { action: 'start', accountId: 'paper-b70a' },
    confirmed: true, writeEnabled: true, session, sessionAuthority: authority };
  const r1 = await executeWrite(args);
  assert.equal(r1.ok, true);
  assert.equal(r1.state, 'done');
  assert.deepEqual(calls, [['/api/paper', 'POST'], ['/api/paper', 'GET']]);
  const r2 = await executeWrite(args);
  assert.equal(r2.state, 'done');
  assert.notEqual(r2.idempotencyKey, r1.idempotencyKey,
    '成功终态后释放键，同意图再写不重放');
});

// 2) POST 后一切传输异常默认 error-unknown+禁止换键；显式键写入
//    保留表，省略键重试沿用原键。
test('batch70-2 传输异常 error-unknown 与显式键保留', async () => {
  const keys = [];
  const bad = { api: async (r, o) => {
    keys.push(o.body.idempotencyKey);
    throw Object.assign(new Error('socket reset'), { code: 'ECONNRESET' });
  } };
  const base = { client: bad, route: '/api/paper', role: 'edit',
    confirmed: true, writeEnabled: true, ...ownerWriteSession() };
  const r1 = await executeWrite({ ...base,
    body: { action: 'toggle', accountId: 'paper-b70b',
      idempotencyKey: 'explicit-key-123' } });
  assert.equal(r1.state, 'error-unknown');
  assert.match(r1.note, /禁止换键/);
  const r2 = await executeWrite({ ...base,
    body: { action: 'toggle', accountId: 'paper-b70b' } });
  assert.equal(r2.state, 'error-unknown');
  assert.deepEqual(keys, ['explicit-key-123', 'explicit-key-123'],
    '断链后省略键重试必须沿用原显式键');
  // writeReadback 同口径
  const wr = await writeReadback(
    { api: async () => { throw new Error('down'); } },
    { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'b70-down' },
      role: 'edit', confirm: true });
  assert.equal(wr.state, 'error-unknown');
  assert.match(wr.note, /禁止换键/);
  assert.ok(wr.idempotencyKey);
});

// 2b) stale-generation（POST 已应用后代次失效）同样 error-unknown。
test('batch70-2b stale-generation error-unknown', async () => {
  let applied = 0; let layer;
  layer = createRequestLayer({ api: async (r, o) => {
    if (o.method === 'POST') {
      applied++; layer.invalidate();
      return { ok: true, state: 'verified',
        result: { accountId: 'paper-b70c', state: 'running' } };
    }
    return { ok: true, paper: { accountId: 'paper-b70c', state: 'running' } };
  } });
  const r = await executeWrite({ client: layer, route: '/api/paper',
    role: 'edit', body: { action: 'start', accountId: 'paper-b70c' },
    confirmed: true, writeEnabled: true, ...ownerWriteSession() });
  assert.equal(applied, 1);
  assert.equal(r.state, 'error-unknown');
  assert.match(r.note, /禁止换键/);
  assert.ok(r.idempotencyKey);
});

// 2c) 显式幂等键格式预检：非法键 POST 前拒绝、不发请求。
test('batch70-2c 显式幂等键格式预检', async () => {
  let posts = 0;
  const client = { api: async () => { posts++; return { ok: true }; } };
  for (const key of ['x', '中文键中文键中文', 'has space key1',
      'a'.repeat(129), 12345678]) {
    const r = await executeWrite({ client, route: '/api/paper',
      role: 'edit', body: { action: 'start', accountId: 'paper-b70d',
        idempotencyKey: key },
      confirmed: true, writeEnabled: true, ...ownerWriteSession() });
    assert.equal(r.state, 'invalid', String(key));
    const wr = await writeReadback(client,
      { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'b70k', idempotencyKey: key },
        role: 'edit', confirm: true });
    assert.equal(wr.state, 'invalid', String(key));
  }
  assert.equal(posts, 0);
});

// 3) 服务端终态透传不压 rejected；未知 state fail-closed error-unknown。
test('batch70-3 服务端终态透传', async () => {
  for (const st of ['error-unknown', 'in-progress', 'conflict',
      'readback-mismatch', 'readback-failed']) {
    const client = { api: async (r, o) =>
      o.method === 'POST' ? { ok: false, state: st } : {} };
    const r = await executeWrite({ client, route: '/api/paper',
      role: 'edit', body: { action: 'toggle', accountId: 'paper-' + st },
      confirmed: true, writeEnabled: true, ...ownerWriteSession() });
    assert.equal(r.ok, false, st);
    assert.equal(r.state, st, st);
    assert.match(r.note, /禁止换键|同键/, st);
    assert.ok(r.idempotencyKey, st);
    const wr = await writeReadback(client,
      { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'b70-' + st },
        role: 'edit', confirm: true });
    assert.equal(wr.state, st, 'writeReadback ' + st);
  }
  const unknownClient = { api: async (r, o) =>
    o.method === 'POST' ? { ok: false, state: 'weird-xyz' } : {} };
  const ru = await executeWrite({ client: unknownClient,
    route: '/api/paper', role: 'edit',
    body: { action: 'toggle', accountId: 'paper-b70-unknown' },
    confirmed: true, writeEnabled: true, ...ownerWriteSession() });
  assert.equal(ru.state, 'error-unknown');
  assert.match(ru.note, /禁止换键/);
});

// 4) writeReadback 路由原始字符串、/local/ 仅精确、回读显式 GET、
//    POST 头体同键、expandedTooLarge 预扫描。
test('batch70-4 writeReadback 路由与回读口径', async () => {
  let posts = 0;
  const layer = { api: async (r, o) => {
    if (o.method === 'POST') posts++;
    return { ok: true };
  } };
  for (const route of [['/api/fast-stock-moves/watch'],
      new String('/api/paper'), '/local/../api/holdings',
      '/local/%2e%2e/api/holdings', '/local/other', '/local/pref/extra',
      '/api%2fholdings', '/api/./holdings']) {
    const r = await writeReadback(layer,
      { route, body: { action: 'start', accountId: 'a' },
        role: 'edit', confirm: true, ...ownerWriteSession() });
    assert.equal(r.ok, false, String(route));
    assert.equal(r.state, 'invalid', String(route));
  }
  assert.equal(posts, 0, '数组/穿越路由一律不发 POST');
  // 精确 /local/pref：POST 头体同键 + confirm，回读显式 GET
  const seen = []; let data = null;
  const local = createRequestLayer({ api: async (r, o) => {
    seen.push([r, o.method, o.body?.idempotencyKey,
      o.headers?.['x-idempotency-key'], o.confirm]);
    if (o.method === 'POST') { data = { theme: o.body.theme }; return { ok: true }; }
    return data;
  } });
  const ok = await writeReadback(local,
    { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'b70-dark' },
      role: 'edit', confirm: true, verify: (b) => b.theme === 'b70-dark' });
  assert.equal(ok.ok, true);
  assert.equal(seen[0][1], 'POST');
  assert.ok(seen[0][2]);
  assert.equal(seen[0][2], seen[0][3], 'POST 头体同键');
  assert.equal(seen[0][4], true);
  assert.deepEqual(seen[1].slice(0, 2), ['/local/pref', 'GET'],
    '回读显式 GET');
  // DAG ack / readback 展开预扫描
  const dag = (d) => d === 0 ? { x: 1 }
    : (() => { const p = dag(d - 1); return { a: p, b: p }; })();
  const dagAck = await writeReadback(
    { api: async () => ({ ok: true, data: dag(14) }) },
    { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'b70-dag1' },
      role: 'edit', confirm: true });
  assert.equal(dagAck.state, 'invalid-ack');
  const dagBack = await writeReadback(
    { api: async (r, o) => o.method === 'POST'
        ? { ok: true } : { ok: true, data: dag(14) } },
    { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'b70-dag2' },
      role: 'edit', confirm: true });
  assert.equal(dagBack.state, 'readback-failed');
});

// 4b) writeReadback × 服务端 verified+replayed 闭环（holdings）。
test('batch70-4b writeReadback 服务端 verified 闭环', async () => {
  const { authority, session } = mkSession('b70-4b');
  const seen = [];
  const layer = { api: async (r, o) => {
    seen.push([r, o.method, o.headers?.['x-idempotency-key'],
      o.body?.idempotencyKey]);
    return o.method === 'POST'
      ? { ok: true, state: 'verified', replayed: true, result: { id: 'h-b70' } }
      : { ok: true, holdings: [{ id: 'h-b70', code: '600000', qty: 100,
          accountId: 'acc-b70' }] };
  } };
  const r = await writeReadback(layer,
    { route: '/api/holdings',
      body: { action: 'add', code: '600000', qty: 100, accountId: 'acc-b70' },
      role: 'edit', confirm: true, session, sessionAuthority: authority });
  assert.equal(r.ok, true);
  assert.equal(r.state, 'verified');
  assert.equal(seen[0][2], seen[0][3], 'POST 头体同键');
  assert.equal(seen[1][1], 'GET');
});

// 5) runtime.api POST 写路由守卫 + method/route 原始字符串 + 出口大写。
test('batch70-5 runtime.api 写守卫', async () => {
  let calls = 0;
  const layer = createRequestLayer({ api: async (r, o) => {
    calls++; return { ok: true, method: o.method };
  } });
  // 无 confirm 无键直发敏感写：拒绝不发
  await assert.rejects(
    layer.api('/api/lock/revoke',
      { role: 'edit', method: 'POST', body: { id: 'd1' } }),
    /write-guard/);
  // 只有 confirm 无键
  await assert.rejects(
    layer.api('/api/lock/revoke',
      { role: 'edit', method: 'POST', confirm: true, body: { id: 'd1' } }),
    /write-guard/);
  // 只有键无 confirm
  await assert.rejects(
    layer.api('/api/lock/revoke',
      { role: 'edit', method: 'POST',
        body: { id: 'd1', idempotencyKey: 'key-12345678' } }),
    /write-guard/);
  // confirm 非严格 true
  await assert.rejects(
    layer.api('/api/lock/revoke',
      { role: 'edit', method: 'POST', confirm: 'true',
        body: { id: 'd1', idempotencyKey: 'key-12345678' } }),
    /write-guard/);
  // 键格式非法
  await assert.rejects(
    layer.api('/api/lock/revoke',
      { role: 'edit', method: 'POST', confirm: true,
        body: { id: 'd1', idempotencyKey: 'x' } }),
    /write-guard/);
  // 头体键不一致
  await assert.rejects(
    layer.api('/api/lock/revoke',
      { role: 'edit', method: 'POST', confirm: true,
        body: { id: 'd1', idempotencyKey: 'key-12345678' },
        headers: { 'x-idempotency-key': 'key-87654321' } }),
    /write-guard/);
  assert.equal(calls, 0, '守卫拒绝一律不发');
  // confirm+合法键放行，method 出口大写
  const ok = await layer.api('/api/lock/revoke',
    { role: 'edit', method: ' post ', confirm: true,
      body: { id: 'd1', idempotencyKey: 'key-12345678' },
      headers: { 'x-idempotency-key': 'key-12345678' } });
  assert.equal(ok.method, 'POST');
  assert.equal(calls, 1);
  // route/method 只认原始字符串
  await assert.rejects(layer.api(['/api/state'], { role: 'view' }),
    /permission-denied/);
  await assert.rejects(
    layer.api(new String('/api/state'), { role: 'view' }),
    /permission-denied/);
  await assert.rejects(
    layer.api('/api/state', { role: 'view', method: ['GET'] }),
    /permission-denied/);
  // GET 出口大写归一
  const got = await layer.api('/api/state', { role: 'edit', method: ' get ' });
  assert.equal(got.method, 'GET');
});

test('自报角色、旧测试开关和撤销会话不能执行写入或读取确认', async () => {
  for (const name of ['executeWrite', 'writeReadback']) {
    let calls = 0;
    const args = { route: '/api/holdings', role: 'edit',
      body: { action: 'add', code: '600000', qty: 1 },
      confirmed: true, writeEnabled: true, confirm: true };
    const run = (opts, api) => name === 'executeWrite'
      ? executeWrite({ client: { api }, ...args, ...opts })
      : writeReadback({ api }, { ...args, ...opts });
    const api = async () => { calls++; return { ok: true }; };
    for (const opts of [{}, { allowUntrusted: true }, { role: 'view', allowUntrusted: true },
      { session: { role: 'edit' }, sessionAuthority: {
        gate: () => ({ ok: true, registered: true, role: 'edit', sub: 'owner' }) } }]) {
      const result = await run(opts, api);
      assert.equal(result.state, 'unauthorized', name);
    }
    const before = ownerWriteSession('before-' + name);
    const pending = run(before, api);
    before.sessionAuthority.revoke(before.session);
    assert.equal((await pending).state, 'unauthorized', name);
    assert.equal(calls, 0);
    const after = ownerWriteSession('after-' + name);
    const result = await run(after, async () => {
      calls++;
      after.sessionAuthority.revoke(after.session);
      return { ok: true, id: 'unavailable-after-revocation' };
    });
    assert.equal(calls, 1);
    assert.equal(result.state, 'error-unknown');
    assert.equal(result.reason, 'session-revoked-mid-write');
    assert.equal('result' in result || 'readback' in result, false);
    assert.equal(JSON.stringify(result).includes('unavailable-after-revocation'), false);
  }
});

test('每个会话登记实例仅关联同一主体的设备，本地偏好不绕过会话', async () => {
  const { sessionAuthority } = ownerWriteSession('principal');
  const device = { sub: 'principal', role: 'edit', sid: 'other-device', expiresAt: Date.now() + 60000 };
  assert.equal(sessionAuthority.gate({ session: sessionAuthority.register(device) }).ok, true);
  assert.throws(() => sessionAuthority.register({ ...device, sub: 'other' }));
  assert.throws(() => sessionAuthority.register({ ...device, role: 'view' }));
  let calls = 0;
  const denied = await writeReadback({ api: async () => { calls++; } }, {
    route: '/local/pref', role: 'edit', confirm: true, body: { theme: 'local' }, allowUntrusted: true,
  });
  assert.equal(denied.state, 'unauthorized');
  assert.equal(calls, 0);
});
