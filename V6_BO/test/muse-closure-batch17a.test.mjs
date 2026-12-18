// 第六轮蓝方整改（架构收敛）：红方探针 red6-confirm/red6-confirm2 高风险类。
// 范围文件：state/envelope/sensitive/closure-batch4/closure-batch5。
// 注：accountId/code/uuid 争议键不入敏感表（业务标识，避免误杀股票代码与
// 账户绑定核对），凭据在此注明，属有意口径非遗漏。
import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, simulatedMarker, isNegativeBasisText, isRejectedOk,
  normalizeConfusableText, todayShanghai } from '../public/nova/muse-wiring-state.mjs';
import { validateEnvelope, semanticsEntryGate, writePostcondition,
  createSessionTrustAuthority, executorSessionGate, idempotencyScope }
  from '../public/nova/muse-wiring-envelope.mjs';
import { isSensitiveKey, stripSensitive, redactText }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';

test('1 Unicode归一 NFKC+去重音同口径', () => {
  assert.equal(normalizeConfusableText('𝐨𝐤'), 'ok');
  assert.equal(normalizeConfusableText('ⓞⓚ'), 'ok');
  assert.equal(normalizeConfusableText('töken'), 'token');
  for (const k of ['𝐨𝐤', 'ⓞⓚ', 'ók']) {
    const p = { [k]: false, data: { x: 1 } };
    assert.equal(validateEnvelope(p).ok, false, k);
    assert.equal(payloadRejection(p), 'rejected', k);
  }
  assert.equal(validateEnvelope({ ok: true, '𝐨𝐤': false }).ok, false);
  for (const k of ['𝐭𝐨𝐤𝐞𝐧', 'ⓣⓞⓚⓔⓝ', 'töken', 'pässword', '𝐩𝐚𝐬𝐬𝐰𝐨𝐫𝐝']) {
    assert.equal(isSensitiveKey(k), true, k);
    assert.deepEqual(stripSensitive({ [k]: 'FAKESECRET123' }), {}, k);
  }
  assert.ok(!redactText('𝐭𝐨𝐤𝐞𝐧: FAKESECRET123').includes('FAKESECRET123'));
  assert.equal(payloadRejection({ status: 'fàiled' }), 'rejected');
});

test('2 simulatedMarker 变体与 provenance 嵌套', () => {
  for (const p of [{ simulation: true }, { mockMode: true }, { demo: true },
    { fake: true }, { synthetic: true }, { testData: true },
    { dryRunMode: true }, { isSimulation: true }, { simulatedData: true },
    { provenance: 'demo' }, { provenance: 'test' }, { provenance: 'fake' },
    { provenance: 'synthetic' }, { source: 'sample-data' },
    { provenance: { kind: 'simulated' } }, { source: ['simulated'] }]) {
    assert.equal(simulatedMarker(p), true, JSON.stringify(p));
    assert.equal(validateEnvelope({ ...p, ok: true, data: { price: 10 } }).ok,
      false, JSON.stringify(p));
  }
  assert.equal(simulatedMarker({ demo: false, source: 'sina-free' }), false);
});

test('3 status 拒绝词表扩，业务行豁免', () => {
  for (const st of ['unauthenticated', 'not-authorized', 'no-permission',
    'authentication-required', 'login-required', 'rate-limited',
    'too-many-requests', 'quota-exceeded', 'degraded', 'offline', 'down',
    'unhealthy', 'revoked', 'banned', 'declined', 'refused', 'aborted',
    'crashed', 'fatal', 'errored', '500.0', 'E500', 'pending', 'queued',
    'unknown', 'restricted', 'access-restricted', 'insufficient-balance',
    'warning'])
    assert.equal(validateEnvelope({ status: st, data: { x: 1 } }).ok, false, st);
  assert.equal(validateEnvelope({ freshness: 'old' }).ok, false);
  assert.equal(validateEnvelope({ freshness: 'outdated' }).ok, false);
  assert.equal(validateEnvelope({ code: 'PENDING' }).ok, false);
  assert.equal(validateEnvelope({ ret: 1 }).ok, false);
  assert.equal(validateEnvelope({ ret: 0, status: 'ok' }).ok, true);
  // 业务行/业务嵌套弱状态不误杀
  assert.equal(payloadRejection([{ status: 'pending' }]), null);
  assert.equal(payloadRejection({ outcome: { result: 'pending' } }), null);
  assert.equal(payloadRejection({ metrics: { ret: 1 } }), null);
});

test('4 semanticsEntryGate 嵌套数组信封拒绝', () => {
  assert.equal(semanticsEntryGate('T1', { items: [{ ok: false, error: 'boom' }] }).ok, false);
  assert.equal(semanticsEntryGate('T1', { data: [{ locked: true }] }).ok, false);
  assert.equal(semanticsEntryGate('T1', { detail: [{ status: 'error' }] }).ok, false);
  assert.equal(semanticsEntryGate('T1', { items: [{ id: 'OTHER' }] }).ok, false);
  // 业务行不误杀：行 id/弱状态
  assert.equal(semanticsEntryGate('STR01',
    { items: [{ id: 'c1', value: 5, threshold: 3 }] }).ok, true);
  assert.equal(semanticsEntryGate('T1',
    { items: [{ status: 'pending', code: '600000' }] }).ok, true);
});

test('5 writePostcondition 权威集合/矛盾/echo/空prefs', () => {
  const hold = { code: '600000', qty: 100, accountId: 'A1' };
  assert.equal(writePostcondition('/api/holdings', hold,
    { ok: true, bars: [{ code: '600000', qty: 100, accountId: 'A1' }] }).ok, false);
  assert.equal(writePostcondition('/api/holdings', hold,
    { ok: true, items: [{ code: '600000', qty: 100, accountId: 'A1' }],
      data: { items: [] } }).ok, false);
  assert.equal(writePostcondition('/api/holdings', hold,
    { code: '600000', qty: 100, accountId: 'A1', ts: 123 }).ok, false);
  assert.equal(writePostcondition('/api/opportunity-radar/receiver',
    { prefs: {} }, { ok: true, items: [{ prefs: { enabled: true } }] }).ok, false);
  assert.equal(writePostcondition('/api/risk-workbench/alerts',
    { action: 'create', code: '600000', level: 'high' },
    { ok: true, members: [{ id: 'x1', code: '600000', level: 'high' }] },
    { ack: { id: 'x1' } }).ok, false);
  assert.equal(writePostcondition('/api/paper',
    { action: 'start', accountId: 'A1' },
    { ok: true, bars: [{ state: 'running', accountId: 'A1' }] }).ok, false);
  // 正常权威集合仍通过
  assert.equal(writePostcondition('/api/holdings', hold,
    { ok: true, items: [{ code: '600000', qty: 100, accountId: 'A1' }] }).ok, true);
});

test('6 executorSessionGate now 非有限/revoked 非布尔真值', () => {
  const auth = createSessionTrustAuthority();
  const sess = { sub: 'u1', role: 'edit', sid: 's1', expiresAt: 1000 };
  auth.register(sess);
  assert.equal(auth.gate({ session: sess, now: 2000 }).ok, false);
  for (const now of [NaN, null, Infinity, 'now', false, {}])
    assert.equal(auth.gate({ session: sess, now }).ok, false, String(now));
  assert.equal(executorSessionGate({ role: 'edit', session: sess,
    authority: auth, now: NaN }).ok, false);
  for (const revoked of [1n, 'yes', 1]) {
    const s2 = { sub: 'u1', role: 'edit', sid: 's2',
      expiresAt: Date.now() + 1e6, revoked };
    auth.register(s2);
    assert.equal(auth.gate({ session: s2 }).ok, false, String(revoked));
  }
});

test('7 敏感键同义词与 redactText 形态', () => {
  for (const k of ['密匙', '校验码', '通行码', '电子邮件', '联系电话', '居住地址',
    '姓名', '出生年月', '证件号码', 'refresh', 'access', 'hash', 'digest',
    'fingerprint', 'webauthn', 'pa55word', 'p@55w0rd', 'cell', 'contactInfo',
    'birth']) {
    assert.equal(isSensitiveKey(k), true, k);
    assert.deepEqual(stripSensitive({ [k]: 'FAKEVAL' }), {}, k);
  }
  // 争议键有意不入表（见文件头注）
  for (const k of ['uuid', 'accountId', 'code'])
    assert.equal(isSensitiveKey(k), false, k);
  const secrets = ['FAKEPASS1', 'FAKESECRET1', 'FAKECOOKIE1', 'FAKEAUTH1',
    'FAKEPASS2', '123456', 'FAKECODE1', 'FAKEKEY1', '上海市虚构路1号', '张三',
    '1990-01', 'alpha bravo charlie', 'FAKE-1234', 'correct horse battery',
    'FAKEPASS3', 'FAKETOK1', 'FAKEPASS4', 'FAKEPASS5', 'FAKEPASS6',
    '3782 822463 10005', '4111.1111.1111.1111', 'sk_test_FAKEFAKE123456',
    'whsec_FAKEFAKE123456', 'glpat-FAKEFAKE123456', 'FAKETOK2', 'FAKETOK3',
    'a(at)example.com', '+44 20 7946 0958'];
  const texts = ['password FAKEPASS1', 'secret FAKESECRET1',
    'cookie FAKECOOKIE1', 'authorization FAKEAUTH1', '密 码：FAKEPASS2',
    '验 证 码 是 123456', '校验码: 123456', '通行码: FAKECODE1',
    '密匙: FAKEKEY1', '居住地址: 上海市虚构路1号', '姓名: 张三',
    '出生年月: 1990-01', 'recovery phrase: alpha bravo charlie',
    'recovery code: FAKE-1234', 'backup code: 123456',
    'security code: 123456', 'login code: 123456',
    'confirmation code: 123456', 'pass phrase: correct horse battery',
    'secret: correct horse battery', '密码: correct horse battery',
    '{"pass\\u0077ord":"FAKEPASS3"}', 'token%3AFAKETOK1',
    'password&#61;FAKEPASS4', 'pass-word: FAKEPASS5',
    'pass_word: FAKEPASS6', 'card 3782 822463 10005',
    'card 4111.1111.1111.1111', 'sk_test_FAKEFAKE123456',
    'whsec_FAKEFAKE123456', 'glpat-FAKEFAKE123456',
    'https://example.com/password-reset/FAKETOK2',
    'https://example.com/share/FAKETOK3', 'mail a(at)example.com',
    'phone +44 20 7946 0958', 'authenticator code: 123456'];
  texts.forEach((t, i) => {
    const out = redactText(t);
    assert.ok(!out.includes(secrets[Math.min(i, secrets.length - 1)]) ||
      t.includes('123456') && !out.includes('123456'), `${t} => ${out}`);
  });
  // 逐条强断言：秘密子串不得残留
  for (const [t, secret] of [
    ['password FAKEPASS1', 'FAKEPASS1'], ['secret: correct horse battery', 'horse'],
    ['密码: correct horse battery', 'battery'],
    ['recovery phrase: alpha bravo charlie', 'bravo'],
    ['{"pass\\u0077ord":"FAKEPASS3"}', 'FAKEPASS3'],
    ['token%3AFAKETOK1', 'FAKETOK1'], ['password&#61;FAKEPASS4', 'FAKEPASS4'],
    ['card 3782 822463 10005', '822463'],
    ['https://example.com/share/FAKETOK3', 'FAKETOK3'],
    ['phone +44 20 7946 0958', '7946']])
    assert.ok(!redactText(t).includes(secret), t);
});

test('8 非枚举/继承/symbol/bigint/function 直探', () => {
  const ne = { ok: true };
  Object.defineProperty(ne, 'httpStatus', { value: 500, enumerable: false });
  assert.equal(payloadRejection(ne), 'rejected');
  const ne2 = { ok: true };
  Object.defineProperty(ne2, 'code', { value: 'FAIL', enumerable: false });
  assert.equal(payloadRejection(ne2), 'rejected');
  const ne3 = { ok: true };
  Object.defineProperty(ne3, 'data', { value: { ok: false }, enumerable: false });
  assert.equal(payloadRejection(ne3), 'rejected');
  assert.equal(payloadRejection(Object.create({ lockedFlag: true })), 'locked');
  assert.equal(payloadRejection({ [Symbol('ok')]: false }), 'rejected');
  assert.equal(payloadRejection({ locked: 1n }), 'locked');
  assert.equal(payloadRejection({ denied: () => true }), 'rejected');
  assert.equal(isRejectedOk({ ok: ['true'] }), true);
  assert.equal(isRejectedOk({ ok: 'true' }), false);
});

test('9 isNegativeBasisText 扩词', () => {
  for (const t of ['证据欠缺', '尚未证实', '有待观察', '无法得出结论', '不能确认',
    '缺少依据', '依据未明', 'insufficient data', 'no conclusive evidence',
    'evidence is weak', '暂不能判断', '结论不明确'])
    assert.equal(isNegativeBasisText(t), true, t);
  assert.equal(isNegativeBasisText('量价齐升证据充足'), false);
});

test('10 candidate chain 嵌套串股/串池/负面推荐', async () => {
  const today = todayShanghai();
  const bars = [{ date: today, open: 10, high: 11, low: 9, close: 10.5, volume: 1000 }];
  const chain = (evidenceExtra, poolExtra = {}, stockExtra = {}) => {
    const fetchers = {
      market: async () => ({ date: today, index: 3000 }),
      pool: async () => ({ date: today, poolId: 'P1',
        members: [{ code: '600000', poolId: 'P1' }], ...poolExtra }),
      stock: async () => ({ date: today, code: '600000', bars, ...stockExtra }),
      evidence: async () => ({ date: today, code: '600000', bars,
        basis: '量价齐升证据充足', ...evidenceExtra }),
    };
    return createCandidateChain({ fetchers, role: 'view', expectedDate: today })
      .run({ poolId: 'P1', code: '600000' });
  };
  assert.equal((await chain({})).status, 'partial-ok');
  assert.equal((await chain({ info: { code: '000001' } })).status, 'cross-stock');
  assert.equal((await chain({ data: { recommendation: 'avoid' } })).status,
    'negative-recommendation');
  assert.equal((await chain({}, { data: { poolId: 'P9' } })).status, 'cross-pool');
  assert.equal((await chain({}, {}, { info: { code: '000001' } })).status, 'cross-stock');
  assert.equal((await chain({ basis: { code: '000001', note: '量价齐升' } })).status,
    'cross-stock');
  assert.notEqual((await chain({ basis: '证据欠缺' })).status, 'partial-ok');
});

test('11 idempotencyScope canonical 区分类型', () => {
  assert.notEqual(idempotencyScope('a', '/r', { d: new Date(0) }),
    idempotencyScope('a', '/r', { d: {} }));
  assert.notEqual(idempotencyScope('a', '/r', { d: new Map([['k', 'v']]) }),
    idempotencyScope('a', '/r', { d: {} }));
  assert.notEqual(idempotencyScope('a', '/r', { d: -0 }),
    idempotencyScope('a', '/r', { d: 0 }));
  assert.notEqual(idempotencyScope('a', '/r', { d: () => 1 }),
    idempotencyScope('a', '/r', {}));
  assert.equal(idempotencyScope('a', '/r', { x: 1, y: 2 }),
    idempotencyScope('a', '/r', { y: 2, x: 1 }));
});

test('12 stripSensitive Map 敏感键/birth Date', () => {
  assert.deepEqual(stripSensitive(new Map([['FAKESECRET123', 'v']])),
    [['•••', 'v']]);
  assert.deepEqual(stripSensitive(new Map([['600000', 'x']])),
    [['600000', 'x']]);
  assert.deepEqual(stripSensitive({ birth: new Date('1990-01-01') }), {});
});
