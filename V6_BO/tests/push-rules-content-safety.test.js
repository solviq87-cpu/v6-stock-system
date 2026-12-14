'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewPushContent, MAX_TEXT_BYTES } = require('../src/core/push-rules/content-safety');

const privateOptions = Object.freeze({ privateChannel: true, sensitiveKind: 'none' });
const otpOptions = Object.freeze({ privateChannel: true, sensitiveKind: 'otp', allowOtp: true });

function blocked(body, ruleId, options = privateOptions) {
  const result = reviewPushContent(body, options);
  assert.equal(result.ok, false);
  if (ruleId) assert.equal(result.ruleId, ruleId);
  assert.deepEqual(Object.keys(result).sort(), ['ok', 'reason', 'ruleId']);
  assert.ok(!JSON.stringify(result).includes('fixture'));
  return result;
}

test('clear labelled passwords with multiple words or quoted newlines are rejected whole', () => {
  for (const body of [
    '密码：fixture meadow words', '新密码: fixture meadow words',
    'password="fixture meadow words"', '{"password":"fixture\\nmultiple words"}',
    'pwd=fixture first, additional text', "passwd: 'fixture\nsecond line'",
    'password: *** fixture remaining words'
  ]) blocked(body, 'C04.01');
});

test('signing keys, full webhooks and shared secrets are rejected', () => {
  for (const body of [
    '签名密钥：fixture signing words', 'secret=fixture long secret',
    'feishuSecSecret: fixture-signature', 'api_key=fixture-key',
    'machineKey: fixture-key', 'private_key=fixture-key', '私钥：fixture words',
    '签名：fixture-signature', 'webhook: fixture-private-endpoint',
    'https://open.feishu.cn/open-apis/bot/v2/hook/fixture-hook',
    'open.feishu.cn/open-apis/bot/v2/hook/fixture-hook',
    'https://hooks.slack.com/services/fixture-a/fixture-b/fixture-c'
  ]) blocked(body, 'C04.02');
});

test('login tokens, device credentials and session cookies are rejected', () => {
  for (const body of [
    '登录令牌：fixture-login-token', 'deviceCredential: fixture words',
    '设备凭证：fixture-device', 'access_token=fixture-access',
    'refreshToken=fixture-refresh', 'deviceToken: fixture-device',
    'authCode=fixture-auth', 'recoveryCode=fixture-recovery',
    'Cookie: session=fixture-session; next=value',
    'Set-Cookie: sid=fixture-session; HttpOnly', 'sessionId=fixture-session',
    'session_key: fixture permanent key words', '登录令牌为 fixture-login-token'
  ]) blocked(body, 'C04.03');
});

test('authorization headers and recognisable private key/token formats are rejected', () => {
  for (const body of [
    'Authorization: Bearer fixture-auth-value', 'Basic Zml4dHVyZTpub3QtcmVhbA==',
    'eyJmaXh0dXJlIjp0cnVlfQ.Zml4dHVyZQ.Zml4dHVyZQ',
    'FYR1-' + 'f'.repeat(43),
    '-----BEGIN PRIVATE KEY-----\nfixture-not-a-key\n-----END PRIVATE KEY-----',
    '-----BEGIN ENCRYPTED PRIVATE KEY-----\nfixture-not-a-key'
  ]) blocked(body, 'C04.03');
});

test('secret URL query keys, credentials and fragments are rejected', () => {
  for (const body of [
    'https://fixture-user:fixture-pass@example.test/article',
    'https://example.test/article?token=fixture-token',
    'https://example.test/article?%74oken=fixture-token',
    'https://example.test/article?%2574oken=fixture-token',
    'https://example.test/article?id=1&amp;secret=fixture-secret',
    'https://example.test/article#access_token=fixture-token',
    'https://example.test/#/reset?sharecode=fixture-code',
    'https://example.test/article?X-Amz-Signature=fixture-signature',
    'https://example.test/article?credential=fixture-credential'
  ]) blocked(body, 'C04.02');
});

test('recognizable secrets cannot hide in an ordinary URL parameter value', () => {
  for (const body of [
    'https://example.test/article?data=FYR1-' + 'f'.repeat(43),
    'https://example.test/article?data=eyJmaXh0dXJlIjp0cnVlfQ.Zml4dHVyZQ.Zml4dHVyZQ',
    'https://example.test/article?data=password%3Afixture-secret',
    'https://example.test/?target=https%3A%2F%2Fexample.test%2Fprivate%3Ftoken%3Dfixture-secret'
  ]) blocked(body, 'C04.02');
});

test('ordinary source URL queries and fragments remain admissible', () => {
  for (const body of [
    '来源：https://example.test/news?id=123&code=600519&date=2026-11-30#section',
    'https://example.test/search?q=token+research&keyword=密码安全',
    '公告 https://example.test/news?a=1&amp;page=2',
    '来源：https://example.test/secret-research?topic=public-policy',
    'https://example.test/?target=https%3A%2F%2Fexample.test%2Fnews%3Fid%3D123'
  ]) assert.equal(reviewPushContent(body, privateOptions).ok, true);
});

test('normal market language, negations and quoted policies are admissible', () => {
  for (const body of [
    '不保证盈利，不保证涨停；此处仅为历史研究。',
    '制度要求禁止使用“保证盈利”“保证涨停”等表述。',
    'A 股涨停潜力研究：存在重大反面证据时不参与。',
    '禁止推送明文密码、完整 Webhook、签名密钥、登录令牌和设备凭证。',
    '验证码只能发送至本人授权的私密通道，不得主动生成。',
    '政策引用：不得暴露 Basic token，禁止泄漏 Bearer token。',
    '密码：不得出现在消息正文中。',
    '规则要求：password: must never be logged',
    '密码是敏感信息。',
    'Basic research remains a topic for public discussion.',
    '密码修改成功，请检查账户安全设置。',
    '  \n涨幅 <3% 且 >0%，成交变化仍需核验。\t\n',
    '研究<b>标注</b>保持原样，本函数不负责 HTML 净化。',
    '多行研究\r\n股票代码 600000\t数据待核验。',
    ' \t\r\n'
  ]) assert.deepEqual(reviewPushContent(body, privateOptions), { ok: true, ruleId: null, reason: 'CONTENT_CHECK_PASSED' });
});

test('masked credential statuses do not become false leaks', () => {
  for (const body of [
    '密码：****', '密码：已修改', 'password: [REDACTED]',
    '密码：（已设置，未变更）', '密码：****（已打码）', '密码：禁止发送',
    '账户找回标识：***1234'
  ]) assert.equal(reviewPushContent(body, privateOptions).ok, true);
});

test('OTP requires an explicit allowed request and a verified private channel', () => {
  for (const options of [
    {}, { privateChannel: true }, { privateChannel: false, allowOtp: true },
    { privateChannel: 'true', allowOtp: true }, { privateChannel: true, allowOtp: 'true' }
  ]) blocked('本次验证码：123456', 'C04.05', options);
});

test('login authorization and alternate OTP labels receive the same restriction', () => {
  for (const body of ['登录授权码：123456', '验证码 123456', '校验码: 123456', 'OTP:123456', '验证码：ABC123', '本次验证码为123456', 'Your verification code is 123456', 'verification_code="123456"', 'one-time-code: 123456', 'one-time-password: ABC123']) {
    blocked(body, 'C04.05', { privateChannel: true, allowOtp: false });
    assert.equal(reviewPushContent(body, otpOptions).ok, true);
  }
});

test('the real recovery message shape passes only with a currently allowed private OTP', () => {
  const body = '🔐 绯曜身份验证 · 找回密码\n账户找回标识：***1234\n本次验证码：123456\n有效期 5 分钟，仅可使用一次。';
  assert.equal(reviewPushContent(body, otpOptions).ok, true);
  blocked(body, 'C04.05', { sensitiveKind: 'otp', privateChannel: false, allowOtp: true });
  blocked(body, 'C04.05', { sensitiveKind: 'otp', privateChannel: true, allowOtp: false });
});

test('typed OTP cannot bypass authorization by hiding its label or digits', () => {
  blocked('身份验证通知', 'C04.05', { privateChannel: true, sensitiveKind: 'otp' });
  blocked('身份验证通知', 'C04.05', { privateChannel: false, sensitiveKind: 'otp', allowOtp: true });
});

test('an OTP exception never authorizes a long-term secret in the same body', () => {
  for (const body of [
    '本次验证码：123456\n密码：fixture several words',
    '本次验证码：123456\n设备凭证：fixture-device',
    '本次验证码：123456\nhttps://example.test/?token=fixture-token',
    '本次验证码：123456\nCookie: sid=fixture-session'
  ]) blocked(body, undefined, otpOptions);
});

test('multiline formatting never hides a credential from the shared diagnostic detector', () => {
  for (const body of [
    '研究备注\nrequest failed with Bearer fixture-auth-value',
    '研究备注\r\nCookie: session=fixture-session',
    '本次验证码：123456\n联系电话 13812345678'
  ]) blocked(body, undefined, otpOptions);
});

test('account and holdings privacy is enforced by the trusted typed context', () => {
  for (const sensitiveKind of ['account', 'holdings', 'assets', 'portfolio', 'positions']) {
    blocked('隔离摘要：风险发生变化。', 'C04.06', { privateChannel: false, sensitiveKind });
    assert.equal(reviewPushContent('隔离摘要：风险发生变化。', { privateChannel: true, sensitiveKind }).ok, true);
  }
});

test('security, device and personal contexts also require the private channel', () => {
  for (const sensitiveKind of ['security', 'device', 'private', 'personal', 'pii']) {
    blocked('隔离安全通知', 'C04.08', { privateChannel: false, sensitiveKind });
    assert.equal(reviewPushContent('隔离安全通知', { privateChannel: true, sensitiveKind }).ok, true);
  }
});

test('UTF-8 size boundary is 64 KiB and no secret beyond a truncation boundary is ignored', () => {
  assert.equal(reviewPushContent('x'.repeat(MAX_TEXT_BYTES), privateOptions).ok, true);
  blocked('x'.repeat(MAX_TEXT_BYTES + 1), 'D01');
  blocked('中'.repeat(Math.floor(MAX_TEXT_BYTES / 3) + 1), 'D01');
  blocked(' '.repeat(60000) + 'password: fixture-last-secret', 'C04.01');
});

test('invalid inputs and sensitivity types fail closed without coercing objects', () => {
  const hostile = { toString() { throw new Error('must not coerce'); } };
  for (const body of [undefined, null, 123, ['x'], hostile]) blocked(body, 'D01');
  blocked('正常研究', 'D09', null);
  blocked('正常研究', 'D09', { sensitiveKind: hostile });
  blocked('正常研究', 'D09', { sensitiveKind: 'unknown-privacy-kind' });
});

test('normalization detects zero-width and full-width credential/OTP evasions', () => {
  blocked('pass\u200bword：fixture secret', 'C04.01');
  blocked('ｐａｓｓｗｏｒｄ＝fixture secret', 'C04.01');
  blocked('本次验证码：１２３４５６', 'C04.05');
});

test('repeated evaluation is deterministic and leaves frozen context intact', () => {
  const before = JSON.stringify(otpOptions);
  for (let i = 0; i < 3; i++) {
    assert.equal(reviewPushContent('本次验证码：123456', otpOptions).ok, true);
    blocked('本次验证码：123456', 'C04.05', privateOptions);
    assert.equal(reviewPushContent('正常研究', privateOptions).ok, true);
  }
  assert.equal(JSON.stringify(otpOptions), before);
});
