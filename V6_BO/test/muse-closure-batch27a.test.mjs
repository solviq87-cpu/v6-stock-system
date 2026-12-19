// 第十五轮红A（batch27a）：状态类键拒绝语义/嵌套原型污染/数组命名属性
// 与超大集合/宽对象去重/CLI 口令脱敏/uiState 权限形态/证据 Map 否定依据。
// 反例经 API sol 构造 + 探针实测确认后修复；source replica/mirror/
// fallback/model 口径待主工程登记未擅改，redactText 大文本耗时登记。
import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, simulatedMarker, rowRejection }
  from '../public/nova/muse-wiring-state.mjs';
import { validateEnvelope, semanticsEntryGate }
  from '../public/nova/muse-wiring-envelope.mjs';
import { redactText } from '../public/nova/muse-wiring-sensitive.mjs';
import { uiState, judgeEvidence } from '../public/nova/takeover-02.mjs';

test('27a-H1 状态类键强拒绝值与 status 同口径', () => {
  for (const p of [
    { ok: true, verdict: 'quarantined', items: [] },
    { ok: true, outcome: { verdict: 'denied' } },
    { ok: true, decision: 'rejected' },
    { ok: true, disposition: 'blocked' },
    { ok: true, health: 'critical', items: [] },
    { ok: true, healthStatus: 'down', items: [] },
    { ok: true, serviceStatus: 'outage' },
    { ok: true, availability: 'unavailable', items: [] },
    { ok: true, access: 'revoked' },
    { ok: true, permissionState: 'denied' },
    { ok: true, authState: 'expired' },
    { ok: true, sessionState: 'invalid' },
    { ok: true, tokenState: 'revoked' },
    { ok: true, status: '服务中断' },
  ]) assert.ok(payloadRejection(p), JSON.stringify(p));
  // 不误杀：健康/可用/业务 outcome 弱状态/业务行弱状态
  assert.equal(payloadRejection({ ok: true, health: 'healthy', items: [] }), null);
  assert.equal(payloadRejection({ ok: true, availability: 'available' }), null);
  assert.equal(payloadRejection({ ok: true, verdict: 'hit' }), null);
  assert.equal(payloadRejection({ valuationStatus: 'missing' }), null);
  assert.equal(payloadRejection({ ok: true, outcome: { result: 'pending' } }), null);
  assert.equal(payloadRejection(
    { ok: true, rows: [{ status: 'pending', code: '600000' }] }), null);
  assert.ok(rowRejection({ verdict: 'denied' }));
  assert.ok(rowRejection({ healthStatus: 'down' }));
  assert.equal(rowRejection({ status: 'pending', code: '600000' }), null);
});

test('27a-H2 嵌套原型污染键信封 invalid', () => {
  for (const s of [
    '{"ok":true,"payload":{"__proto__":{"polluted":1}}}',
    '{"ok":true,"data":{"constructor":{"prototype":{"polluted":1}}}}',
    '{"ok":true,"items":[{"__proto__":{"polluted":1}}]}',
  ]) assert.equal(validateEnvelope(JSON.parse(s)).ok, false, s);
  assert.equal(validateEnvelope({ ok: true, items: [{ code: '600000' }] }).ok, true);
  assert.equal({}.polluted, undefined);
});

test('27a-H3 数组命名属性信封/模拟标志不绕过', () => {
  const a = [{ code: '600000' }]; a.denied = true;
  assert.ok(payloadRejection({ ok: true, items: a }));
  const b = [{ code: '600000' }]; b.ok = false;
  assert.ok(payloadRejection(b));
  const c = [{ id: 'X1' }]; c.simulated = true;
  assert.equal(simulatedMarker({ items: c }), true);
  assert.equal(semanticsEntryGate('X1', c).ok, false);
  assert.equal(payloadRejection({ ok: true, items: [{ code: '600000' }] }), null);
});

test('27a-H4 超大/稀疏集合 fail-closed 不逐项扫', () => {
  const huge = Array(5000000);
  const t = Date.now();
  assert.equal(payloadRejection({ ok: true, items: huge }), 'error');
  assert.equal(simulatedMarker({ items: huge }), true);
  assert.equal(validateEnvelope({ ok: true, items: huge }).ok, false);
  assert.ok(Date.now() - t < 2000, '超大集合不得二次/逐项耗时');
});

test('27a-M1 CLI 口令形态脱敏', () => {
  for (const s of [
    'gpg --passphrase hunter2secret -c file',
    'redis-cli -a hunter2secret ping',
    'redis-cli --pass hunter2secret ping',
    'zip -P hunter2secret a.zip f',
    '7z a -phunter2secret a.7z f',
    'rar a -phunter2secret a.rar f',
    'docker login -u user --password-stdin <<< hunter2secret',
    'kubectl --token hunter2secret get pods',
  ]) assert.ok(!redactText(s).includes('hunter2secret'), s);
});

test('27a-M2 uiState permission 否定形态同口径', () => {
  const rows = [{ code: '600000' }];
  for (const permission of [{ allowed: false }, { granted: false },
    ['denied'], 'not-allowed', 'unauthorized', -1, new Boolean(false)])
    assert.equal(uiState({ rows, permission }), 'noPermission',
      String(permission));
  assert.equal(uiState({ rows, permission: true }), 'ready');
  assert.equal(uiState({ rows, permission: { allowed: true } }), 'ready');
});

test('27a-M3 judgeEvidence Map/Set 否定依据与装箱 op', () => {
  const base = { id: 'a', value: 2, threshold: 1, op: '>=' };
  assert.equal(judgeEvidence([{ ...base,
    basis: new Map([['note', '无证据']]) }])[0].status, 'unknown');
  assert.equal(judgeEvidence([{ ...base,
    basis: new Set(['无证据']) }])[0].status, 'unknown');
  assert.equal(judgeEvidence([{ ...base, op: new String('>='),
    basis: '量价齐升证据' }])[0].status, 'unknown');
  assert.equal(judgeEvidence([{ ...base,
    basis: '量价齐升证据' }])[0].status, 'hit');
});
