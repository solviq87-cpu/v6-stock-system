'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {journal}=require('../src/server/diagnostic-journal');
function temporaryJournal(t){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'client-diagnostic-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {clientJournal:journal(dir),read:()=>fs.readFileSync(path.join(dir,'client_errors.jsonl'),'utf8')};
}
const diagnostics = require('../src/server/client-error-diagnostics');
const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
function route(start, next) {
  const offset = source.indexOf(start);
  assert.ok(offset >= 0);
  const end = source.indexOf(next, offset + start.length);
  assert.ok(end > offset);
  return source.slice(offset, end);
}
const similar = route("  if (p === '/api/similar') {", "  if (p === '/api/shortline') {");
const clientError = route("  if (p === '/api/client-error') {", "  // 数据源自检快照");

const publicationCheck = route('function similarPublicationCurrent(', 'async function findSimilarStocks()');
async function similarRequest(role, force, { stale = false } = {}) {
  let scans = 0, result;
  const context = {
    p: '/api/similar', req: { __tok: 'fixture-' + role }, res: {},
    u: new URL('http://fixture/api/similar' + (force ? '?force=1' : '')),
    scanSimilarPush: async () => { scans++; },
    requireEditor: (_, token) => {
      assert.equal(token, 'fixture-' + role);
      if (role === 'edit') return true;
      result = { ok: false, readOnly: true }; return false;
    },
    S: { stocks: [{ code: '000001' }], stocksAt: 100, stocksVersion: 'fixture-v1', similar: { time: 'fixture-time', items: [{ code: '000001' }] }, learn: {} },
    _govCfg: () => 70, json: (_, value) => { result = value; }, console
  };
  context._similarPublished = { rows: context.S.stocks, at: context.S.stocksAt, version: stale ? 'fixture-v0' : context.S.stocksVersion };
  await vm.runInNewContext(publicationCheck + '\n(async()=>{' + similar + '})()', context);
  return { scans, result };
}

test('view forced similar request cannot scan, learn, or dispatch a notification', async () => {
  const r = await similarRequest('view', true);
  assert.equal(r.scans, 0); assert.equal(r.result.readOnly, true);
});
test('view ordinary similar query retains the existing result without a scan', async () => {
  const r = await similarRequest('view', false);
  assert.equal(r.scans, 0); assert.equal(r.result.ok, true);
  assert.equal(r.result.items[0].code, '000001');
  assert.equal(r.result.freshness, 'current');
  const held = await similarRequest('view', false, { stale: true });
  assert.equal(held.scans, 0); assert.equal(held.result.ok, true);
  assert.equal(held.result.freshness, 'held'); assert.equal(held.result.items.length, 0);
  assert.equal(held.result.lastTime, 'fixture-time'); assert.equal(held.result.time, '');
});
test('editor can still explicitly force the similar scan', async () => {
  const r = await similarRequest('edit', true);
  assert.equal(r.scans, 1); assert.equal(r.result.ok, true);
});

test('diagnostic URL retains origin and path while dropping credentials, query and fragment', () => {
  assert.equal(diagnostics.diagnosticUrl('https://fixture-user:fixture-pass@example.test/nova/app.js?token=fixture-query#fixture-hash'), 'https://example.test/nova/app.js');
  assert.equal(diagnostics.diagnosticUrl('javascript:fixture-secret'), '');
  assert.equal(diagnostics.diagnosticUrl('/relative?token=fixture-secret'), '');
});
test('diagnostic text redacts bearer and common serialized credential fields', () => {
  const fields = ['token', 'access_token', 'refreshToken', 'deviceToken', 'resetToken', 'recoveryCode', 'otpToken', 'authCode', 'password', 'passwd', 'pwd', 'secret', 'api_key', 'machineKey', 'sharecode'];
  for (const field of fields) {
    for (const value of [field + '=fixture-secret', '"' + field + '":"fixture secret with space"', field + ':fixture-secret']) {
      const redacted = diagnostics.diagnosticText(value, 500);
      assert.ok(!redacted.includes('fixture'), field + ' was not redacted');
      assert.match(redacted, /REDACTED/);
    }
  }
  assert.ok(!diagnostics.diagnosticText('Authorization: Bearer fixture.header.signature', 500).includes('fixture.header.signature'));
});
test('diagnostic stack preserves source locations without URL secrets', () => {
  const result = diagnostics.sanitizeClientError({ msg: 'Failed to fetch', stack: 'at refresh (https://example.test/nova/app.js?token=fixture-query#fragment:7:12)', where: 'refresh', ua: 'Fixture Browser', url: 'https://example.test/nova/?sharecode=fixture-share#fixture-fragment' });
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes('fixture-query')); assert.ok(!serialized.includes('fixture-share'));
  assert.ok(!serialized.includes('fixture-fragment')); assert.match(result.stack, /example\.test\/nova\/app\.js/);
  assert.equal(result.msg, 'Failed to fetch'); assert.equal(result.where, 'refresh');
});
test('anonymous error route sanitizes both persisted diagnostics and console output', async t => {
  const {clientJournal,read}=temporaryJournal(t);
  let logged = '', response;
  const context = {
    p: '/api/client-error', __dirname: '/fixture',
    body: JSON.stringify({ msg: 'password=fixture-password Bearer fixture-bearer', stack: 'GET https://example.test/api?token=fixture-token#fixture-fragment', where: 'sharecode=fixture-share', url: 'https://example.test/nova/?token=fixture-url#fixture-hash' }),
    res: {}, Date,
    clientJournal,
    require: name => name === './src/server/client-error-diagnostics' ? diagnostics : require(name),
    console: { error: (...args) => { logged += args.join(' '); } },
    json: (_, value) => { response = value; }
  };
  await vm.runInNewContext('(async()=>{' + clientError + '})()', context);
  assert.equal(response.ok, true);
  const saved=read();
  assert.ok(saved.length > 0); assert.ok(logged.length > 0);
  for (const marker of ['fixture-password', 'fixture-bearer', 'fixture-token', 'fixture-fragment', 'fixture-share', 'fixture-url', 'fixture-hash']) {
    assert.ok(!saved.includes(marker), marker + ' persisted');
    assert.ok(!logged.includes(marker), marker + ' logged');
  }
  assert.equal(JSON.parse(saved).url, 'https://example.test/nova/');
});
test('diagnostic fields remain bounded on oversized or malformed reports', () => {
  assert.deepEqual(diagnostics.sanitizeClientError(null), { msg: '', stack: '', where: '', ua: '', url: '' });
  const report = diagnostics.sanitizeClientError(Object.fromEntries(['msg','stack','where','ua','url'].map(k => [k, 'x'.repeat(50000)])));
  assert.equal(report.msg.length, 500); assert.equal(report.stack.length, 4000);
  assert.equal(report.where.length, 60); assert.equal(report.ua.length, 300); assert.equal(report.url, '');
});

// Synthetic credentials only: no request is made to any external service.
const secretPathUrls = [
  'https://open.feishu.cn/open-apis/bot/v2/hook/fixture-path-secret',
  'https://open.larksuite.com/open-apis/bot/v2/hook/fixture-path-secret/extra',
  'https://example.test/webhooks/fixture-path-secret',
  'https://hooks.slack.com/services/fixture-path-secret/more',
  'https://open.feishu.cn/open-apis/bot/v2/%68ook/fixture-path-secret',
  'https://open.feishu.cn/open-apis/bot/v2/%2568ook%252ffixture-path-secret'
];
test('diagnostics remove path credentials including encoded webhook routes', () => {
  for (const url of secretPathUrls) {
    const result = diagnostics.sanitizeClientError(Object.fromEntries(['msg','stack','where','ua','url'].map(k => [k, url])));
    assert.ok(!JSON.stringify(result).includes('fixture-path-secret'), url);
    assert.match(result.url, /REDACTED/);
    assert.equal(new URL(result.url).origin, new URL(url).origin);
  }
  assert.equal(diagnostics.diagnosticUrl('https://example.test/nova/hooks.js'), 'https://example.test/nova/hooks.js');
});
test('original anonymous error route never persists or logs webhook path credentials', async t => {
  for (const url of secretPathUrls) {
    const {clientJournal,read}=temporaryJournal(t);
    let logged = '';
    const context = {
      p: '/api/client-error', __dirname: '/fixture', res: {}, Date,
      body: JSON.stringify(Object.fromEntries(['msg','stack','where','ua','url'].map(k => [k, url]))),
      clientJournal,
      require: name => name === './src/server/client-error-diagnostics' ? diagnostics : require(name),
      console: { error: (...args) => { logged += args.join(' '); } },
      json: () => {}
    };
    await vm.runInNewContext('(async()=>{' + clientError + '})()', context);
    const saved=read();
    assert.ok(saved.length && logged.length);
    assert.ok(!saved.includes('fixture-path-secret'), 'credential persisted');
    assert.ok(!logged.includes('fixture-path-secret'), 'credential logged');
  }
});

test('diagnostics redact Basic authorization credentials before serialized field handling', () => {
  const credential = Buffer.from('fixture-user:fixture-password').toString('base64');
  for (const value of ['Authorization: Basic ' + credential, 'request failed with Basic ' + credential, '"authorization":"Basic ' + credential + '"']) {
    assert.ok(!diagnostics.diagnosticText(value, 500).includes(credential));
  }
});

test('ops: cookie/session/sign/otp/phone and log-forging newlines are redacted',()=>{
 const {diagnosticText}=require('../src/server/client-error-diagnostics');
 const out=diagnosticText('cookie: session=SECRET1 sign=SECRET2 otp: 123456 验证码：654321 手机13812345678\n伪造行',500);
 for(const secret of ['SECRET1','SECRET2','123456','654321','13812345678'])assert.ok(!out.includes(secret),secret);
 assert.ok(!out.includes('\n'));
});

test('multiline notification content survives the credential detector, never forges log lines',()=>{
 const {redactDiagnosticText,sanitizeClientError}=require('../src/server/client-error-diagnostics');
 const benign='收盘复盘\n涨2500 / 跌1500\n风险提示';
 assert.equal(redactDiagnosticText(benign),benign);
 assert.equal(sanitizeClientError({msg:benign}).msg,benign.replaceAll('\n',' '));
});
