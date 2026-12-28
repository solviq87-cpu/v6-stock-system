// 第十六轮红A（batch28a）：前端判定/信封/脱敏独立反例（sol 构造 +
// node 探针实测确认），不复用蓝方旧测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, simulatedMarker, rowRejection }
  from '../public/nova/muse-wiring-state.mjs';
import { validateEnvelope, semanticsEntryGate, writePostcondition,
  idempotencyScope } from '../public/nova/muse-wiring-envelope.mjs';
import { redactText, stripSensitive }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { uiState, dedupeMoves, BATCH2_IDS } from '../public/nova/takeover-02.mjs';
import { PIPELINE_STAGES } from '../public/nova/muse-pipeline.mjs';

test('28a-H1 stripSensitive 共享 DAG 不指数爆炸', () => {
  let o = { x: 1, token: 'SECRET' };
  for (let i = 0; i < 20; i++) o = { a: o, b: o };
  const t = Date.now();
  const out = stripSensitive(o);
  assert.ok(Date.now() - t < 2000, 'DAG 净化不得指数耗时');
  assert.ok(!JSON.stringify(out).includes('SECRET'));
  const circ = { a: 1 }; circ.self = circ;
  assert.deepEqual(stripSensitive(circ), { a: 1, self: {} });
});

test('28a-H2 semanticsEntryGate 空数组命名属性不绕过', () => {
  for (const fn of [(a) => a.denied = true, (a) => a.ok = false,
    (a) => a.simulated = true, (a) => a.error = 'x']) {
    const a = []; fn(a);
    assert.equal(semanticsEntryGate('X', a).ok, false);
  }
  assert.deepEqual(semanticsEntryGate('X', []), { ok: true, empty: true });
});

test('28a-H3 状态键字符串 falsey 与 outcome/authResult 强拒绝', () => {
  for (const p of [{ status: '0' }, { status: '-1' }, { result: 'false' },
    { state: 'false' }, { status: 'no' }, { verdict: 'no' },
    { decision: 'no' }, { access: 'none' }, { permission: 'none' },
    { health: 'none' }, { availability: 'none' }, { disposition: 'none' },
    { outcome: 'denied' }, { conclusion: 'rejected' },
    { authResult: 'denied' }, { finalVerdict: 'rejected' }])
    assert.ok(payloadRejection(p), JSON.stringify(p));
  assert.ok(rowRejection({ authResult: 'denied' }));
  // 不误杀
  assert.equal(payloadRejection({ valuationStatus: 'missing' }), null);
  assert.equal(payloadRejection({ ok: true, outcome: { result: 'pending' } }), null);
  assert.equal(payloadRejection({ ok: true, outcome: 'hit' }), null);
  assert.equal(payloadRejection(
    { ok: true, rows: [{ status: 'pending', code: '600000' }] }), null);
});

test('28a-H4 显式非真实标志判模拟', () => {
  for (const p of [{ isReal: false }, { real: false },
    { isProduction: false }, { production: false }, { actual: false },
    { genuine: false }, { authentic: false }, { data: { isReal: false } }])
    assert.equal(simulatedMarker(p), true, JSON.stringify(p));
  assert.equal(simulatedMarker({ isReal: true, ok: true }), false);
  assert.equal(validateEnvelope({ ok: true, isReal: false }).ok, false);
});

test('28a-M1 coverage 对象包装与 ack 非标量不放行', () => {
  for (const p of [{ ok: true, coverage: { pct: 50 } },
    { ok: true, coverage: [50] }, { ok: true, coverage: { value: 0.5 } },
    { ok: true, completeness: { pct: 50 } }])
    assert.equal(validateEnvelope(p).ok, false, JSON.stringify(p));
  assert.equal(validateEnvelope({ ok: true, coverage: 100 }).ok, true);
  for (const ack of [0n, Symbol('x'), {}, []])
    assert.equal(validateEnvelope({ ok: true, ack }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, ack: true }, { kind: 'ack' }).ok, true);
});

test('28a-M2 writePostcondition 缺席 id 数字形态与 prefs 异常 fail-closed', () => {
  assert.equal(writePostcondition('/api/risk-workbench/alerts',
    { action: 'ack', id: '01' }, { items: [{ id: 1, state: 'open' }] }).ok, false);
  assert.equal(writePostcondition('/api/lock/revoke',
    { id: '01' }, { items: [{ id: 1 }] }).ok, false);
  assert.equal(writePostcondition('/api/lock/pending-approve',
    { req: '01' }, { items: [{ req: 1 }] }).ok, false);
  assert.equal(writePostcondition('/api/holdings',
    { action: 'remove', id: '01' }, { items: [{ id: 1, code: '600000' }] }).ok, false);
  assert.equal(writePostcondition('/api/lock/revoke',
    { id: '2' }, { items: [{ id: 1 }] }).ok, true);
  const circ = {}; circ.self = circ;
  assert.equal(writePostcondition('/api/opportunity-radar/receiver',
    { prefs: circ }, { items: [{ prefs: circ }] }).ok, false);
  assert.equal(writePostcondition('/api/opportunity-radar/receiver',
    { prefs: { x: 1n } }, { items: [{ prefs: { x: 1n } }] }).ok, false);
});

test('28a-M3 idempotencyScope DAG/深嵌/隐藏键', () => {
  let o = { x: 1 }; for (let i = 0; i < 18; i++) o = { a: o, b: o };
  const t = Date.now();
  assert.throws(() => idempotencyScope('u', '/x', o), /fail-closed/);
  assert.ok(Date.now() - t < 2000);
  let deep = {}; let c = deep;
  for (let i = 0; i < 200; i++) { c.a = {}; c = c.a; }
  assert.throws(() => idempotencyScope('u', '/x', deep), /fail-closed/);
  const named = [1]; named.qty = 999;
  assert.notEqual(idempotencyScope('u', '/x', named),
    idempotencyScope('u', '/x', [1]));
  assert.notEqual(idempotencyScope('u', '/x', { [Symbol('qty')]: 999 }),
    idempotencyScope('u', '/x', {}));
  assert.notEqual(idempotencyScope('u', '/x',
    Object.defineProperty({}, 'qty', { value: 999, enumerable: false })),
    idempotencyScope('u', '/x', {}));
  assert.equal(idempotencyScope('u', '/x', { a: 1, b: 2 }),
    idempotencyScope('u', '/x', { b: 2, a: 1 }));
});

test('28a-M4 uiState 权限 BigInt/Symbol/Map/Set 否定', () => {
  const rows = [{ code: '600000' }];
  for (const permission of [0n, -1n, Symbol('denied'), { allowed: 0n },
    new Set(['denied']), new Map([['allowed', false]])])
    assert.equal(uiState({ rows, permission }), 'noPermission', String(permission));
  assert.equal(uiState({ rows, permission: true }), 'ready');
});

test('28a-M5 多层编码凭据脱敏', () => {
  for (const s of ['Bearer%20abc123secretxyz', 'Bearer%2520abc123secretxyz',
    'Authorization%253A%20Bearer%20abc123secret',
    'password%2525253Dabc123secret', 'token%25253Dabc123secret',
    'password&#37;3Dabc123secret'])
    assert.ok(!redactText(s).includes('abc123secret'), s);
});

test('28a-M6 导出常量冻结与 dedupeMoves 版本/时间类型', () => {
  assert.ok(Object.isFrozen(PIPELINE_STAGES));
  assert.ok(Object.isFrozen(BATCH2_IDS));
  assert.ok(Object.values(BATCH2_IDS).every((v) => Object.isFrozen(v)));
  assert.equal(dedupeMoves([
    { code: '600000', type: 'x', at: 1000, ruleVersion: { a: 1 } },
    { code: '600000', type: 'x', at: 2000, ruleVersion: { b: 2 } }], 3000).length, 0);
  assert.equal(dedupeMoves(
    [{ code: '600000', type: 'x', at: 1000n }], 3000).length, 0);
  assert.equal(dedupeMoves(
    [{ code: '600000', type: 'x', at: 1000, ruleVersion: 'v1' }], 3000).length, 1);
});
