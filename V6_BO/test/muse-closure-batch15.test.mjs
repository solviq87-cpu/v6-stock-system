// 架构收敛第四轮红方独立复攻永久回归（致命6类/高11类整改锁定）
import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, simulatedMarker, isNegativeBasisText } from '../public/nova/muse-wiring-state.mjs';
import { isSensitiveKey, redactText, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { validateEnvelope, semanticsEntryGate, writePostcondition, idempotencyScope }
  from '../public/nova/muse-wiring-envelope.mjs';
import { EDIT_ONLY_ROUTES, WRITE_ROUTE_SET, permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { dispatch423, distribution423 } from '../public/nova/muse-semantics-423.mjs';
import { parseSinaQuote } from '../public/nova/muse-closure-batch4.mjs';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore } from '../server/muse-server-write.mjs';

test('红A致命：ack任意嵌套模拟/未生效、gate深层拒绝、敏感整类', () => {
  assert.equal(validateEnvelope({ ok: true, detail: { simulated: true, applied: false } }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, applied: '尚未生效' }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, data: { applied: [false] } }, { kind: 'ack' }).ok, false);
  assert.equal(semanticsEntryGate('X1', { detail: { ok: false, locked: true } }).ok, false);
  assert.equal(semanticsEntryGate('X1', { detail: { id: 'OTHER' } }).ok, false);
  for (const k of ['passcode', 'accountNumber', 'iban', 'seed', 'mfa', '微信号', '账号', 'fullName'])
    assert.equal(isSensitiveKey(k), true, k);
  assert.equal(stripSensitive({ accountNumber: '123456789', passcode: '123456' }).accountNumber, undefined);
  for (const t of ['passcode: 123456', 'seed phrase: alpha bravo', '微信号: wxid_abc',
    'refresh_token RTLEAK111', 'signing key is SKLEAK222'])
    assert.ok(!/123456|alpha|wxid|RTLEAK|SKLEAK/.test(redactText(t)), t);
});

test('红A高：拒绝变体/行内豁免不传染/423垃圾入参/分布如实', () => {
  for (const p of [{ status: '权限不足' }, { status: 'accessDenied' }, { status: 'frozen' },
    { code: 'FAIL' }, { code: '500.0' }, { httpStatus: 'OK 500' }, { ret: 'error' },
    { lockedFlag: true }, { dataStale: true }, { freshness: 'stale' },
    { items: [{ code: '600000', detail: { status: 'error', code: 500 } }] },
    { error: new Error('denied') }, { ok: [true] }])
    assert.ok(payloadRejection(p), JSON.stringify(p));
  assert.equal(isNegativeBasisText('依据不充分，样本不足'), true);
  assert.equal(dispatch423('EV08', { poolId: 'x', rowCount: 5, poolState: 'zero-hit' }).state, 'rejected');
  assert.equal(dispatch423('EV02', { code: '600000', day: '2026-12-18',
    conditions: Array(14).fill({ verdict: 'fail', evidence: '无证据' }) }).state, 'rejected');
  assert.deepEqual(distribution423(), { generic: 0, missing: 40, partial: 383, total: 423, specs: 188 });
  assert.notEqual(idempotencyScope('a|/x', '/y', {}), idempotencyScope('a', '/x|/y', {}));
});

test('红B致命：权限门面forEach不泄漏、模拟回读不verified、executor无权威fail-closed', async () => {
  EDIT_ONLY_ROUTES.forEach((v, v2, set) => { try { set.delete('/api/holdings'); } catch {} });
  assert.equal(permissionFor('view', 'GET', '/api/holdings').allow, false);
  WRITE_ROUTE_SET.forEach((v, v2, set) => { try { set.add('/api/paper/evil'); } catch {} });
  assert.equal(permissionFor('edit', 'POST', '/api/paper/evil').allow, false);
  const auth = createServerAuth({ ownerSubject: 'u1', secret: 'batch15-test-secret-0123456789abcdef-XYZ!' });
  const { session } = auth.createSession({ sub: 'u1', role: 'edit' });
  const body = { action: 'add', code: '600000', qty: 100, accountId: 'acc-1' };
  const exec = createWriteExecutor({ store: createMemoryIdempotencyStore(), accountAuthority: async () => true });
  const forged = await exec.execute({ session: { sub: 'attacker', sid: 'forged', role: 'edit',
    expiresAt: Date.now() + 60000 }, route: '/api/holdings', body,
    idempotencyKey: 'key-forged-01', apply: async () => ({ ok: true, id: 'h1' }),
    readback: async () => ({ holdings: [{ id: 'h1', ...body }] }) });
  assert.equal(forged.status, 401);
  const sim = await exec.execute({ session, sessionAuthority: auth.sessionAuthority,
    route: '/api/holdings', body, idempotencyKey: 'key-simback-01',
    apply: async () => ({ ok: true, id: 'h1' }),
    readback: async () => ({ ok: true, simulated: true,
      holdings: [{ id: 'h1', code: '600000', qty: 100, accountId: 'acc-1' }] }) });
  assert.equal(sim.ok, false);
  assert.notEqual(sim.state, 'verified');
  // 降级后缓存会话快照失效
  auth.revokeSession(session.sid);
  const demoted = await exec.execute({ session, sessionAuthority: auth.sessionAuthority,
    route: '/api/holdings', body, idempotencyKey: 'key-demote-01',
    apply: async () => ({ ok: true, id: 'h1' }),
    readback: async () => ({ holdings: [{ id: 'h1', code: '600000', qty: 100, accountId: 'acc-1' }] }) });
  assert.equal(demoted.status, 401);
});

test('红B高：ack身份绑定旧行不冒充、新浪跨午夜不误判', () => {
  assert.equal(writePostcondition('/api/risk-workbench/alerts',
    { action: 'create', code: '600000', level: 'high' },
    { items: [{ id: 'OLD', code: '600000', level: 'high' }] },
    { ack: { ok: true, id: 'NEW' } }).ok, false);
  assert.equal(writePostcondition('/api/holdings',
    { action: 'add', code: '600000', qty: 100 },
    { code: '600000', qty: 100, ts: 123 }).ok, false);
  const p = Array(33).fill('0');
  p[1] = '10'; p[2] = '9'; p[3] = '10'; p[4] = '11'; p[5] = '9';
  p[8] = '100'; p[9] = '1000';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
  p[30] = today; p[31] = '00:00:01';
  assert.notEqual(parseSinaQuote(`hq_str_sh600000="${p.join(',')}"`, today).sh600000.status, 'invalid');
  assert.equal(simulatedMarker({ detail: { provenance: '模拟数据' } }), true);
});
