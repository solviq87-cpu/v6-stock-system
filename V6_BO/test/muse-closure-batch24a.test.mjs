// batch24a 第十二轮红A+蓝A 永久回归：独立反例实测确认后修复。
// 高风险：严格日期崩溃 / 非http连接串脱敏 / getter TOCTOU。
// 中风险：code ERR / 旧数据标志 / 模拟裸标志 / takeover 类型与未来数据 / 卡号分组。
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnvelope, semanticsEntryGate } from '../public/nova/muse-wiring-envelope.mjs';
import { isStrictDateString, payloadRejection, simulatedMarker, hasAccessorProperty }
  from '../public/nova/muse-wiring-state.mjs';
import { redactText, isSensitiveKey, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { fuseQuotes, failoverState, calcSpeed, sectorMove } from '../public/nova/takeover-03.mjs';
import { dedupeMoves, validateBars, poolState } from '../public/nova/takeover-02.mjs';

test('H1 非法日历日严格日期不抛错、信封判 invalid 不崩溃', () => {
  for (const d of ['2026-13-01', '2026-00-10', '2026-12-00', '2026-02-30'])
    assert.equal(isStrictDateString(d), false, d);
  assert.equal(isStrictDateString('2026-12-19'), true);
  const r = validateEnvelope({ ok: true, date: '2026-13-01', data: { x: 1 } });
  assert.equal(r.ok, false);
});

test('H2 非http连接串凭据脱敏与连接串/云密钥键敏感', () => {
  for (const u of ['postgres://u:SECRETVALUE123@h/db', 'redis://:SECRETVALUE123@h:6379/0',
    'mongodb://u:SECRETVALUE123@h/db', 'amqp://u:SECRETVALUE123@h/vh',
    'ftp://u:SECRETVALUE123@h/f', 'mysql://u:SECRETVALUE123@h/db'])
    assert.ok(!redactText(u).includes('SECRETVALUE123'), u);
  for (const k of ['databaseUrl', 'connectionString', 'redisUrl', 'mongoUri',
    'gcpKey', 'azureKey', 'wifiKey', 'psk', 'preSharedKey', 'certPem',
    'caKey', 'authorizedKeys', 'knownHosts', 'serviceAccountKey'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ databaseUrl: 'postgres://u:SECRETVALUE123@h/db',
    gcpKey: 'SECRETVALUE123', name: 'ok' });
  assert.ok(!JSON.stringify(out).includes('SECRETVALUE123'));
  assert.equal(out.name, 'ok');
});

test('H3 getter 翻转信封/门禁/判定真源 fail-closed', () => {
  let n = 0;
  const g = { data: { x: 1 } };
  Object.defineProperty(g, 'ok', { enumerable: true, get: () => (++n <= 50) });
  assert.equal(hasAccessorProperty(g), true);
  assert.equal(validateEnvelope(g).ok, false);
  assert.equal(validateEnvelope(g, { structuralOnly: true }).ok, false);
  assert.equal(semanticsEntryGate('T1', g).ok, false);
  assert.equal(payloadRejection(g), 'error');
  assert.equal(simulatedMarker(g), true);
  // 嵌套 getter 同口径；普通 JSON 载荷不受影响
  const nested = { ok: true, data: {} };
  Object.defineProperty(nested.data, 'price', { enumerable: true, get: () => 10 });
  assert.equal(validateEnvelope(nested).ok, false);
  assert.equal(validateEnvelope({ ok: true, data: { price: 10 } }).ok, true);
});

test('M1 code ERR 与 ok:true 并存拒绝', () => {
  assert.equal(validateEnvelope({ ok: true, code: 'ERR', data: { x: 1 } }).ok, false);
  assert.equal(validateEnvelope({ ok: true, code: 'ERR_TIMEOUT', data: { x: 1 } }).ok, false);
  assert.equal(validateEnvelope({ ok: true, code: '600000', data: { x: 1 } }).ok, true);
});

test('M2 旧数据/模拟裸标志信封层拒绝，业务行不误杀', () => {
  for (const p of [{ delayed: true }, { cached: true }, { historical: true },
    { isDelayed: true }, { test: true }])
    assert.equal(validateEnvelope({ ok: true, data: { x: 1 }, ...p }).ok, false,
      JSON.stringify(p));
  // 无信封佐证单实体 delayed 字段不误杀为拒绝
  assert.equal(payloadRejection({ name: 'x', delayed: true }), null);
});

test('M3 takeover 类型/未来/异常值守卫', () => {
  const now = Date.now();
  assert.equal(fuseQuotes([{ code: 600000, price: 10, at: now, source: 'a' }], now).kind,
    'missing');
  assert.equal(fuseQuotes([{ code: '600000', price: 10, at: now, source: 'a' }], now).value, 10);
  // 熔断 ok 字符串 false 不重置
  const f = failoverState({ fails: 2, openUntil: 0 }, 'false', now);
  assert.notEqual(f.mode, 'closed');
  assert.equal(f.fails, 2);
  assert.equal(failoverState({ fails: NaN, openUntil: 0 }, false, now).fails, 1);
  // 涨速缺代码点串股不可证
  assert.equal(calcSpeed([{ code: '600000', price: 10, at: now - 5000 },
    { price: 11, at: now }], 60000, now).kind, 'missing');
  assert.equal(calcSpeed([{ code: '600000', price: 10, at: now - 5000 },
    { code: '600000', price: 11, at: now }], 60000, now).kind, 'calculated');
  // 板块异常涨幅不判 calculated
  assert.equal(sectorMove([{ pct: 1e9 }, { pct: 1e9 }]).kind, 'missing');
  assert.equal(sectorMove([{ pct: 1 }, { pct: 2 }]).kind, 'calculated');
  // 异动未来时间戳不胜出
  const moves = dedupeMoves([{ code: '600000', type: 'x', at: now - 1000 },
    { code: '600000', type: 'x', at: now + 1e9 }], now);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].at, now - 1000);
  // 未来 K 线拒绝、过去 K 线放行
  assert.equal(validateBars([{ code: '600000', date: '2999-01-01',
    open: 1, high: 1, low: 1, close: 1 }], '600000').ok, false);
  assert.equal(validateBars([{ code: '600000', date: '2020-01-02',
    open: 1, high: 1, low: 1, close: 1 }], '600000').ok, true);
  // 池行非规范代码不计 hit
  assert.notEqual(poolState({ rows: [{ code: 'sh600000' }] }).state, 'hit');
  assert.equal(poolState({ rows: [{ code: '600000' }] }).state, 'hit');
});

test('M4 卡号分组与自然语言验证码脱敏', () => {
  assert.ok(!redactText('4111_1111_1111_1111').includes('4111'));
  assert.ok(!redactText('4111/1111/1111/1111').includes('4111'));
  assert.ok(!redactText('code is 123456').includes('123456'));
  assert.ok(!redactText('verification is 123456').includes('123456'));
});
