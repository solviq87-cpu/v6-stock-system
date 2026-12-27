import { test } from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, isStrictDateString, isNegativeBasisText } from '../public/nova/muse-wiring-state.mjs';
import { redactText, stripSensitive, isSensitiveKey, maskSensitiveValue } from '../public/nova/muse-wiring-sensitive.mjs';
import { createIsolatedWriteLoop } from '../public/nova/muse-closure-batch3.mjs';
import { validateBoundCard, fetchSinaQuotes } from '../public/nova/muse-closure-batch4.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';
import { permissionFor, EDIT_ONLY_ROUTES } from '../public/nova/muse-wiring-permissions.mjs';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor } from '../server/muse-server-write.mjs';

test('batch12 拒绝语义变体/嵌套/时区/否定语', () => {
  for (const p of [{ locked: 'locked' }, { stale: 'stale' }, { failed: 'failed' },
    { status: 'permission_denied' }, { status: 'HTTP 500' }, { data: [{ ok: false }] },
    { payload: { ok: false } }, { code: 'E_TIMEOUT' }, { allowed: false }])
    assert.ok(payloadRejection(p), JSON.stringify(p));
  assert.equal(payloadRejection({ error: 0 }), null);
  assert.equal(payloadRejection({ code: 201 }), null);
  assert.equal(isStrictDateString('2026-01-01T10:00+99:99'), false);
  assert.equal(isStrictDateString('2026-01-01T10:00+08:00'), true);
  assert.equal(isNegativeBasisText('无依据'), true);
  assert.equal(isNegativeBasisText('insufficient evidence'), true);
});

test('batch12 脱敏键表/形态/结构绕过/ReDoS', () => {
  for (const k of ['smsCode', 'cvv', 'idCard', 'bankCard', 'signature', 'csrf', 'totp'])
    assert.equal(isSensitiveKey(k), true, k);
  for (const s of ['Authorization: Token SECRETX', 'Cookie: a=1; b=SECRETX',
    'password: alpha beta', 'https://x/?key=K1&sign=S2', 'PHPSESSID=abc',
    'id 110101199001011234', 'card 6222021234567890123', '验证码：654321'])
    assert.ok(!/SECRETX|alpha|K1|S2|abc|110101|622202|654321/.test(redactText(s)), s);
  const out = stripSensitive(JSON.parse('{"__proto__":{"isAdmin":true},"name":"x","toJSON":1}'));
  assert.equal(out.isAdmin, undefined);
  assert.equal(maskSensitiveValue(false), '—');
  const t = Date.now(); redactText('a'.repeat(32000) + '!');
  assert.ok(Date.now() - t < 1000, 'redactText 不得二次回溯');
});

test('batch12 写闭环并发/跨对象/克隆', async () => {
  let applies = 0;
  const loop = createIsolatedWriteLoop({
    apply: async () => { applies++; await new Promise(r => setTimeout(r, 20)); return { ok: true, applied: true, id: 'h1', code: '600000' }; },
    readback: async () => ({ items: [{ id: 'h1', action: 'add', code: '600000', qty: 100, note: 'orig' }] }),
  });
  const args = { route: '/api/holdings', role: 'edit', subject: 'u1',
    body: { action: 'add', code: '600000', qty: 100 }, confirmed: true,
    idempotencyKey: 'key-12345678' };
  const [a, b] = await Promise.all([loop.execute(args), loop.execute({ ...args })]);
  assert.equal(applies, 1);
  a.readback.items[0].note = 'HACKED';
  const replay = await loop.execute(args);
  assert.equal(replay.readback.items[0].note, 'orig');
  const cross = createIsolatedWriteLoop({ apply: async () => ({ ok: true, applied: true, id: 'h2', code: '600000' }),
    readback: async () => ({ holdings: [{ code: '600000', qty: 1 }], ops: [{ action: 'add', qty: 100 }] }) });
  assert.equal((await cross.execute({ ...args, idempotencyKey: 'key-cross-123' })).ok, false);
});

test('batch12 绑定卡嵌套拒绝/新浪HTTP矛盾/权限集不可变', async () => {
  assert.notEqual(validateBoundCard('C27', { action: { ok: false, name: 'x' } }).status, 'partial');
  const r = await fetchSinaQuotes(['sh600000'], { fetchImpl: async () =>
    ({ ok: true, status: 500, arrayBuffer: async () => new ArrayBuffer(0) }) });
  assert.equal(r.status, 'error');
  assert.throws(() => EDIT_ONLY_ROUTES.delete('/api/config'));
  assert.equal(permissionFor('view', 'GET', '/api/config').allow, false);
});

test('batch12 候选链依据/身份/零量', async () => {
  const D = '2026-12-18';
  const bar = { date: D, open: 10, high: 11, low: 9, close: 10.5, volume: 100 };
  const mk = (evidence) => createCandidateChain({ role: 'edit', expectedDate: D, fetchers: {
    market: async () => ({ ok: true, date: D, summary: 'm' }),
    pool: async () => ({ ok: true, date: D, poolId: 'p1', members: ['600000'] }),
    stock: async () => ({ ok: true, date: D, code: '600000', bars: [bar] }),
    evidence,
  } }).run({ poolId: 'p1', code: '600000' });
  assert.notEqual((await mk(async () => ({ ok: true, date: D, code: '600000',
    basis: { verdict: '未通过', reason: '放量' }, bars: [bar] }))).status, 'partial-ok');
  assert.equal((await mk(async () => ({ ok: true, date: D, code: '600000',
    basis: '放量突破', bars: [bar] }))).status, 'partial-ok');
});

test('batch12 服务端伪造会话/配置/存储失败', async () => {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: 'arch-test-secret-0123456789abcdef-XYZ!' });
  assert.equal(auth.authorize({ role: 'edit' }, 'POST', '/api/holdings').allow, false);
  const s = auth.createSession({ sub: 'u1', role: 'edit' });
  assert.equal(auth.authorize(s.session, 'POST', '/api/holdings').allow, true);
  let n = 0;
  const store = { get: () => null, set: () => { throw new Error('disk'); },
    delete: () => {}, entries: () => [] };
  const exec = createWriteExecutor({ store, ttlMs: NaN, maxEntries: 0, sessionAuthority: auth.sessionAuthority, accountAuthority: async () => true });
  const a = () => exec.execute({ session: s.session, route: '/api/holdings',
    body: { action: 'add', code: '600000', qty: 1, accountId: 'acc-1' }, idempotencyKey: 'store-key-123',
    apply: async () => { n++; return { ok: true }; },
    readback: async () => ({ holdings: [{ action: 'add', code: '600000', qty: 1, accountId: 'acc-1' }] }) });
  const r1=await a(); const r2=await a();
  // batch70 L10-02：意图未确认落盘禁止 apply（旧口径影子 verified 已推翻）
  assert.equal(n, 0); assert.equal(r1.state,'store-unavailable'); assert.equal(r2.state,'store-unavailable');
});
