// 第十三轮红A（batch25a）：标志值域/Map-Set/模拟来源/凭据键/类型严格
import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, simulatedMarker, rowRejection, hasRevokedRow,
  isNegativeBasisText } from '../public/nova/muse-wiring-state.mjs';
import { validateEnvelope, writePostcondition, idempotencyScope,
  createSessionTrustAuthority } from '../public/nova/muse-wiring-envelope.mjs';
import { isSensitiveKey, redactText, stripSensitive }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { dedupeMoves, moveFreshness, uiState } from '../public/nova/takeover-02.mjs';
import { fuseQuotes, mainFundFlow, radarEvents, screenSources, rateLimit,
  failoverState, canCall, scheduleDue, sectorMove, orderBook, cacheGet }
  from '../public/nova/takeover-03.mjs';
const now = Date.now();

test('25a-H1 负标志 enabled/live/available 不放行，正标志反义值不放行', () => {
  for (const p of [{ locked: 'enabled' }, { denied: 'enabled' },
    { revoked: 'enabled' }, { blocked: 'live' }, { failed: 'available' },
    { stale: 'enabled' }])
    assert.notEqual(payloadRejection({ ...p, rows: [] }), null, JSON.stringify(p));
  for (const p of [{ available: 'disabled' }, { ready: 'disabled' },
    { valid: 'invalid' }, { verified: 'unverified' },
    { authorized: 'unauthorized' }, { online: 'offline' },
    { healthy: 'unhealthy' }, { enabled: 'disabled' },
    { active: 'inactive' }, { fresh: 'stale' }, { complete: 'disabled' }])
    assert.notEqual(payloadRejection({ ...p, rows: [] }), null, JSON.stringify(p));
  assert.equal(rowRejection({ locked: 'enabled' }), 'rejected');
  assert.equal(hasRevokedRow({ items: [{ revoked: 'enabled' }] }), true);
  // 防误杀：反义词/实体状态/业务行弱状态
  assert.equal(payloadRejection({ locked: 'unlocked', rows: [] }), null);
  assert.equal(payloadRejection({ stale: 'fresh', rows: [] }), null);
  assert.equal(payloadRejection({ denied: 'allowed', rows: [] }), null);
  assert.equal(payloadRejection({ enabled: false }), null);
  assert.equal(payloadRejection({ rows: [{ status: 'pending' }] }), null);
  assert.equal(payloadRejection({ available: true, rows: [] }), null);
});

test('25a-H1 ack applied/changed disabled 与 session revoked enabled', () => {
  assert.equal(validateEnvelope({ ok: true, applied: 'disabled' },
    { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, changed: 'disabled' },
    { kind: 'ack' }).ok, false);
  const a = createSessionTrustAuthority();
  const s = { sub: 'u', role: 'edit', expiresAt: now + 60000, revoked: 'enabled' };
  a.register(s);
  assert.equal(a.gate({ session: s, now }).ok, false);
});

test('25a-H2 Map/Set 载荷拒绝同口径', () => {
  assert.notEqual(payloadRejection(new Map([['ok', false]])), null);
  assert.notEqual(payloadRejection(new Map([['valid', false], ['rows', []]])), null);
  assert.notEqual(payloadRejection(new Set([{ denied: true }])), null);
  assert.equal(payloadRejection({ data: new Map([['locked', true]]), rows: [] }),
    'locked');
  assert.equal(rowRejection(new Map([['locked', 'enabled']])), 'rejected');
  assert.equal(hasRevokedRow(new Map([['revoked', true]])), true);
  assert.equal(payloadRejection(new Map([['ok', true], ['rows', []]])), null);
});

test('25a-H3 模拟标志前缀/环境模式/非真实来源', () => {
  for (const p of [{ useMockData: true }, { enableMock: true },
    { withDemoData: true }, { forceMock: true }, { devMode: true },
    { shadowMode: true }, { previewMode: true }, { qaMode: true },
    { mocking: true }, { source: 'cache' }, { source: 'archive' },
    { source: 'snapshot' }, { source: 'llm' }, { source: '缓存' },
    { source: '预测' }, { env: 'shadow' }])
    assert.equal(simulatedMarker(p), true, JSON.stringify(p));
  assert.equal(simulatedMarker({ kind: 'paper' }), false);
  assert.equal(simulatedMarker({ source: 'tencent' }), false);
  assert.equal(simulatedMarker({ useMockData: false }), false);
  assert.equal(cacheGet({ value: 10, at: now, kind: 'native', source: 'cache' },
    now).kind, 'estimated');
  assert.equal(isNegativeBasisText('待观察'), true);
  assert.equal(isNegativeBasisText('preliminary evidence'), true);
  assert.equal(isNegativeBasisText('not yet verified'), true);
});

test('25a-H4 凭据文件/无线磁盘产品密钥键与文本脱敏', () => {
  for (const k of ['keytab', 'kubeconfig', 'netrc', 'pgpass', 'htpasswd',
    'keychain', 'wpaKey', 'wepKey', 'bitlockerKey', 'decryptKey', 'encryptKey',
    'cipherKey', 'cryptoKey', 'consumerKey', 'productKey', 'registrationKey',
    'luksKey', 'macKey', 'serialNumber'])
    assert.equal(isSensitiveKey(k), true, k);
  assert.deepEqual(stripSensitive({ keytab: 'SECRET', code: '600000' }),
    { code: '600000' });
  assert.ok(!redactText('key ASIA1234567890ABCDEF end').includes('ASIA'));
  assert.ok(!redactText('key ABIA1234567890ABCDEF end').includes('ABIA'));
  assert.ok(!redactText('https://x.example/auth/token/SECRETVALUE123')
    .includes('SECRETVALUE123'));
  assert.ok(!redactText('https://x.example/share/code/SECRETVALUE123')
    .includes('SECRETVALUE123'));
  assert.ok(!redactText('wpaKey: abc123secret').includes('abc123secret'));
  assert.ok(!redactText('mail a(at)b(dot)com end').includes('a(at)'));
  assert.equal(stripSensitive({ hasToken: true }).hasToken, true);
});

test('25a-H5 fuse 空白/数字 source 不计独立源，mainFund/radar 类型严格', () => {
  for (const src of ['  ', '\t', '​', 123]) {
    const f = fuseQuotes([{ code: '600000', price: 10, at: now, source: src },
      { code: '600000', price: 10, at: now, source: 'tencent' }], now);
    assert.equal(f.kind, 'native', String(src));
    assert.equal(f.confidence, 'low');
  }
  const two = fuseQuotes([{ code: '600000', price: 10, at: now, source: 'tencent' },
    { code: '600000', price: 10, at: now, source: 'sina' }], now);
  assert.equal(two.kind, 'calculated');
  assert.equal(mainFundFlow([{ code: 600000, amount: 100, side: 'buy' }], 50).kind,
    'missing');
  assert.deepEqual(radarEvents([{ code: 600000, type: 'surge', at: now }], now), []);
  assert.deepEqual(radarEvents([{ code: '600000', type: 123, at: now }], now), []);
  assert.equal(screenSources([{ id: '  ', cost: 'free', license: 'explicit',
    reachable: true, fields: ['price'], evidence: 'doc' }]).accepted.length, 0);
  assert.equal(screenSources([{ id: 123, cost: 'free', license: 'explicit',
    reachable: true, fields: ['price'], evidence: 'doc' }]).accepted.length, 0);
});

test('25a-M1 takeover02 类型严格与 uiState 标量行', () => {
  assert.deepEqual(dedupeMoves([{ code: '600000', type: 123, at: now }], now), []);
  assert.deepEqual(dedupeMoves([{ code: 600000, type: 'x', at: now }], now), []);
  assert.equal(moveFreshness(new Date(now).toISOString(),
    new Date(now).toISOString(), -1), 'unknown');
  assert.equal(uiState({ rows: [null] }), 'error');
  assert.equal(uiState({ rows: [undefined] }), 'error');
  assert.equal(uiState({ rows: ['x'] }), 'error');
  assert.equal(uiState({ rows: new Array(2) }), 'error');
  assert.equal(uiState({ rows: [{ code: '600000' }] }), 'ready');
  assert.equal(uiState({ rows: [] }), 'empty');
});

test('25a-M2 限频/熔断/调度非法状态 fail-closed', () => {
  assert.equal(rateLimit({ tokens: '5', at: now }, now).allowed, false);
  assert.equal(rateLimit({ tokens: NaN, at: now }, now).allowed, false);
  assert.equal(rateLimit({ tokens: 5, at: now }, now).allowed, true);
  assert.equal(failoverState({ fails: 2, openUntil: 0 }, false, NaN).mode, 'open');
  assert.equal(failoverState({ fails: 0, openUntil: '9999999999999' }, true, now)
    .mode, 'open');
  assert.equal(canCall({ openUntil: 'x' }, now), false);
  assert.equal(canCall({ openUntil: 0 }, now), true);
  assert.equal(scheduleDue(now, NaN, 'full').due, true);
  assert.equal(scheduleDue(now + 600000, now, 'full').due, true);
  assert.equal(scheduleDue(now, now, 'full').due, false);
});

test('25a-M3 sectorMove 重复/无效 code 与 orderBook 畸形/零量档', () => {
  const dup = sectorMove([{ code: '600000', pct: 10 },
    { code: '600000', pct: 10 }, { code: '600001', pct: -10 }]);
  assert.equal(dup.count, 2); assert.equal(dup.value, 0);
  assert.equal(sectorMove([{ code: 'x', pct: 5 }, { code: 'y', pct: 5 }]).kind,
    'missing');
  assert.equal(sectorMove([{ pct: 1 }, { pct: 2 }]).kind, 'calculated');
  assert.equal(orderBook({ code: '600000', at: now,
    bids: [{ price: 10, vol: 5 }, { price: 'x', vol: 999 }],
    asks: [{ price: 10.1, vol: 5 }] }, now).kind, 'missing');
  assert.equal(orderBook({ code: '600000', at: now,
    bids: [{ price: 10, vol: 0 }], asks: [{ price: 10.1, vol: 5 }] }, now).kind,
    'missing');
  assert.equal(orderBook({ code: '600000', at: now,
    bids: [{ price: 10, vol: 5 }], asks: [{ price: 10.1, vol: 5 }] }, now).kind,
    'calculated');
});

test('25a-M4 写后置布尔冒充与幂等身份碰撞', () => {
  assert.equal(writePostcondition('/api/holdings',
    { code: '600000', qty: true, accountId: 'a1' },
    { items: [{ code: '600000', qty: 1, accountId: 'a1' }] }).ok, false);
  assert.equal(writePostcondition('/api/fast-stock-moves/watch',
    { code: '600000', enabled: 'true' },
    { items: [{ code: '600000', enabled: false }] }).ok, false);
  assert.equal(writePostcondition('/api/fast-stock-moves/watch',
    { code: '600000', enabled: true },
    { items: [{ code: '600000', enabled: true }] }).ok, true);
  assert.notEqual(idempotencyScope('a', '/x', { s: Symbol('k') }),
    idempotencyScope('a', '/x', { s: Symbol('k') }));
  const f1 = () => 1; const f2 = () => 1;
  assert.notEqual(idempotencyScope('a', '/x', { f: f1 }),
    idempotencyScope('a', '/x', { f: f2 }));
  assert.equal(idempotencyScope('a', '/x', { f: f1 }),
    idempotencyScope('a', '/x', { f: f1 }));
});
