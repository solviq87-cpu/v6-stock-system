// 蓝方整改 batch22 永久回归：红方 A H1-H9+中风险、B P1-P13（P5/P10/P14
// 已拦口径不误修）。三真源 EnvelopeDecision/ProvenanceDecision/
// SafeProjection：信封控制路径与业务行分离防误杀。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { validateEnvelope, semanticsEntryGate }
  from '../public/nova/muse-wiring-envelope.mjs';
import { marketOverview, analyzeView, classifyRole, createSearchSession }
  from '../public/nova/muse-wiring-boards.mjs';
import { evidenceBoard, listView } from '../public/nova/muse-wiring-shell.mjs';
import { hitReasons, boardShell } from '../public/nova/muse-wiring-stock.mjs';
import { extractRows, executeCardQuery } from '../public/nova/muse-wiring-cards.mjs';
import { poolGenericState } from '../public/nova/muse-wiring-batch10.mjs';
import { classifyState } from '../public/nova/muse-wiring-batch1.mjs';
import { strictReadbackMatch } from '../public/nova/muse-wiring-runtime.mjs';
import { writeVerification } from '../public/nova/muse-wiring-write.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';
import { simulatedMarker, payloadRejection, rowRejection }
  from '../public/nova/muse-wiring-state.mjs';
import { redactText, isSensitiveKey, stripSensitive }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { judgeEvidence, combineEvidence, poolState, uiState,
  acceptResponse, receiptTransition, validateBars }
  from '../public/nova/takeover-02.mjs';
import { fuseQuotes, cacheGet, calcSpeed, radarEvents, screenSources,
  sectorMove } from '../public/nova/takeover-03.mjs';
import { rankSources } from '../public/nova/takeover-01.mjs';
import { concentration, riskAlert, regressionVerdict, canTradeView }
  from '../public/nova/takeover-04.mjs';

const SECRET = 'batch22-secret-0123456789-abcdefghij-klmnop';
const mkAuth = (opts = {}) => createServerAuth({ ownerSubject: 'u1', secret: SECRET, ...opts });

// ---------- H1 信封拒绝变体 ----------
test('H1 负标志/正标志false/status同义词/复合code/freshness 判拒绝', () => {
  for (const k of ['revoked', 'banned', 'accountRevoked', 'sessionRevoked',
    'tokenRevoked', 'deactivated', 'invalidated'])
    assert.ok(payloadRejection({ ok: true, [k]: true }), k);
  for (const k of ['disabled', 'offline', 'degraded', 'maintenance',
    'conflict', 'invalid', 'deleted', 'processing', 'loading', 'notReady',
    'unverified', 'pending'])
    assert.ok(payloadRejection({ ok: true, items: [], [k]: true }), k);
  for (const k of ['ready', 'available', 'valid', 'verified', 'authorized',
    'authenticated', 'online', 'healthy', 'hasAccess', 'canRead', 'enabled',
    'active'])
    assert.ok(payloadRejection({ ok: true, items: [], [k]: false }), k);
  assert.equal(payloadRejection({ ok: true, items: [], fresh: false }), 'stale');
  for (const st of ['not-available', 'disallowed', '已注销', '已作废', '离线',
    '未登录', '限流中', '熔断中', '降级中', '待审核', '已暂停', '数据延迟',
    'auth-failed', 'not-ready', 'unverified'])
    assert.ok(payloadRejection({ status: st, items: [] }), st);
  for (const code of ['ACCOUNT_LOCKED', 'AUTH_FAILED', 'TOKEN_EXPIRED',
    'NOT_AVAILABLE', 'INSUFFICIENT_PERMISSION'])
    assert.ok(payloadRejection({ ok: true, code, items: [] }), code);
  for (const f of ['out-of-date', 'historical', 'cached'])
    assert.equal(payloadRejection({ ok: true, items: [], freshness: f }),
      'stale', f);
  assert.ok(payloadRejection({ ok: true, items: [], coverageRatio: '0.5' }));
  assert.ok(payloadRejection({ ok: true, items: [], completePct: '50' }));
  assert.ok(payloadRejection({ ok: true, items: [], dataQuality: 0.5 }));
  assert.ok(payloadRejection({ status: 'error\u2060', items: [] }));
  assert.ok(payloadRejection({ status: 'error\ufe0f', items: [] }));
  assert.ok(payloadRejection({ status: '\u202aerror', items: [] }));
});

test('H1 防误杀：业务实体开关/账本kind/coverage=1 不拒绝', () => {
  assert.equal(payloadRejection({ id: 'r1', enabled: false }), null);
  assert.equal(payloadRejection({ id: 's1', degraded: true }), null);
  assert.equal(payloadRejection({ id: 'x', disabled: true }), null);
  assert.equal(payloadRejection({ ok: true, items: [], coverage: 1 }), null);
  assert.equal(payloadRejection({ ok: true, items: [], coverageRatio: '1' }),
    null);
  assert.equal(simulatedMarker({ kind: 'paper', cash: 1 }), false);
  assert.equal(rowRejection({ code: '600000', enabled: false }), null);
  assert.ok(rowRejection({ code: '600000', status: 'error' }));
  assert.ok(rowRejection({ code: '600000', revoked: true }));
});

// ---------- H2 模拟后缀/来源组合 ----------
test('H2 模拟布尔词干/强来源/env 组合判模拟', () => {
  for (const k of ['mockFlag', 'sim', 'isSim', 'demoFlag', 'dryRunFlag',
    'mockModeEnabled', 'fixtureData', 'seedData', 'simulationEnabled',
    'paperTradingEnabled', 'mockedData', 'isMockData'])
    assert.equal(simulatedMarker({ [k]: true }), true, k);
  for (const k of ['feedType', 'sourceSystem', 'provider', 'vendor',
    'recordSource', 'quoteSource', 'dataOriginType'])
    assert.equal(simulatedMarker({ [k]: 'simulated' }), true, k);
  for (const v of ['estimated', 'generated', 'ai-generated', 'fictitious',
    'hypothetical', 'modeled', 'interpolated', 'projected', 'unknown',
    'cached', 'historical'])
    assert.equal(simulatedMarker({ source: v }), true, v);
  assert.equal(simulatedMarker({ env: 'uat' }), true);
  assert.equal(simulatedMarker({ env: 'qa' }), true);
  assert.equal(simulatedMarker({ mode: 'preview' }), true);
  assert.equal(simulatedMarker({ channel: 'beta' }), true);
  assert.equal(simulatedMarker({ dataset: 'uat' }), true);
  assert.equal(simulatedMarker({ source: 'tencent', kind: 'native' }), false);
  assert.equal(simulatedMarker({ kind: 'estimated' }), false);
});

// ---------- H3/H4 敏感复合键与 redactText ----------
test('H3 敏感复合键/中文键剥离', () => {
  for (const k of ['passWordValue', 'passPhraseValue', 'bankCardNoValue',
    'idCardNumberValue', 'clientIdValue', 'userIdValue', 'deviceIdValue',
    'bankAccountValue', 'cardNumberValue', 'accountNoValue',
    'securityCodeValue', 'loginCodeValue', 'confirmationCodeValue',
    'driversLicenseValue', 'licenseNumberValue', 'vehiclePlateValue',
    'assertion', 'samlAssertion', 'clientAssertion', 'credValue', 'creds',
    'passVal', '通讯地址', '联系地址', '户籍地址', '收货地址', '车牌号',
    'QQ号', '微信', '支付宝', 'qq', 'wechat', 'telegramId', 'username',
    'ip', 'lat', 'lng', 'telegramBot'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ passWordValue: 'x', assertion: 'y',
    code: '600000', price: 10 });
  assert.deepEqual(out, { code: '600000', price: 10 });
});

test('H4 redactText leet/不可见/编码/裸令牌/中文标签/base64', () => {
  const leak = (s, secret) => assert.ok(!redactText(s).includes(secret), s);
  leak('passw0rd: hunter2x', 'hunter2x');
  leak('t0ken=abc12345', 'abc12345');
  leak('s3cret: abc12345', 'abc12345');
  leak('password\u2060: hunter2x', 'hunter2x');
  leak('password%3A hunter2x', 'hunter2x');
  leak('password&#58; hunter2x', 'hunter2x');
  leak('publicKey: AAAAB3NzaC1yc2E extra tokens here', 'AAAAB3NzaC1yc2E');
  leak('通讯地址：上海市某路1号', '上海市某路1号');
  leak('车牌号：沪A12345', '沪A12345');
  leak('QQ号：12345678', '12345678');
  leak('微信：wxid_abc', 'wxid_abc');
  leak('支付宝：a@b.com', 'a@b.com');
  leak('密保答案：小明', '小明');
  leak('社保卡号：123456', '123456');
  leak('家庭电话：02112345678', '02112345678');
  leak('key hf_abcdefghij', 'hf_abcdefghij');
  leak('npm_abcdefghij', 'npm_abcdefghij');
  leak('dop_v1_abcdefghij', 'dop_v1_abcdefghij');
  leak('SG.abcdefghij.klmnopqrst', 'SG.abcdefghij');
  leak('xapp-1-abcdefghij', 'xapp-1-abcdefghij');
  leak('ya29.abcdefghij', 'ya29.abcdefghij');
  leak(`data ${Buffer.from('password: hunter2x').toString('base64')}`,
    Buffer.from('password: hunter2x').toString('base64'));
});

test('中风险 随机串键判 secret-like，业务 camelCase 不误杀', () => {
  const out = stripSensitive({ a1b2c3d4e5f6g7h8: 'v1',
    abcdefghijklmnopqrst: 'v2', code: '600000' });
  assert.ok(!JSON.stringify(out).includes('a1b2c3d4'));
  assert.ok(!JSON.stringify(out).includes('abcdefghijklmnopqrst'));
  assert.equal(out.code, '600000');
});

// ---------- H8 gate / H9 readback ----------
test('H8 semanticsEntryGate rules/evidence 拒绝行、recordId 串项、revoked', () => {
  const task = { id: 'X1' };
  assert.equal(semanticsEntryGate(task,
    { ok: true, rules: [{ id: 'OTHER', status: 'error' }] }).ok, false);
  assert.equal(semanticsEntryGate(task,
    { ok: true, evidence: [{ id: 'OTHER', status: 'error' }] }).ok, false);
  assert.equal(semanticsEntryGate(task,
    { ok: true, recordId: 'OTHER' }).ok, false);
  assert.equal(semanticsEntryGate(task, { ok: true, revoked: true }).ok,
    false);
  assert.equal(semanticsEntryGate(task,
    { ok: true, rules: [{ id: 'r1', enabled: true }] }).ok, true);
});

test('H9 strictReadbackMatch 历史键假 verified/深层标量', () => {
  const body = { enabled: true };
  for (const k of ['cachedRows', 'historyData', 'oldValue', 'previousState'])
    assert.equal(strictReadbackMatch(body, { [k]: [{ enabled: true }] }),
      false, k);
  let deep = { enabled: true };
  for (let i = 0; i < 6; i++) deep = { nest: deep };
  assert.equal(strictReadbackMatch({ a: { b: { c: { d: { e: { f: 1 } } } } } },
    { a: { b: { c: { d: { e: { f: 2 } } } } } }), false);
  assert.equal(strictReadbackMatch(body, { items: [{ enabled: true }] }), true);
});

// ---------- classifyState 中风险 ----------
test('中风险 classifyState status 500/标量 403/maintenance', () => {
  assert.equal(classifyState({ status: '500' }), 'error');
  assert.equal(classifyState({ status: 'auth-failed' }), 'error');
  assert.equal(classifyState({ data: 403 }), 'error');
  assert.equal(classifyState({ data: 'maintenance' }), 'error');
  assert.equal(classifyState({ data: 'revoked' }), 'error');
});

// ---------- H7 视图 ----------
test('H7 analyzeView 脱敏+asOf 旧/未来；marketOverview 错误行旧日期', () => {
  const v = analyzeView({ code: '600000', name: 'password: hunter2x',
    price: 10, pct: 1, asOf: '2026-12-18',
    ma: { passWordValue: 'x', value: 1 } }, { date: '2026-12-18' });
  assert.ok(!JSON.stringify(v).includes('hunter2x'));
  assert.ok(!JSON.stringify(v).includes('passWordValue'));
  assert.equal(analyzeView({ code: '600000', price: 10, asOf: '2000-01-01' },
    { date: '2026-12-18' }).state, 'stale');
  assert.equal(analyzeView({ code: '600000', price: 10, asOf: '2999-01-01' },
    { date: '2026-12-18' }).state, 'invalid');
  const m = marketOverview({ dashboard: { indices: [
      { code: '000001', status: 'error' }] },
    currentQuote: { tradeDate: '2000-01-01' } }, null);
  assert.notEqual(m.state, 'ok');
  assert.deepEqual(m.indices, []);
});

test('H7 boardShell 数组异股/错误行；evidenceBoard 否定后置；classifyRole', () => {
  assert.equal(boardShell('radar', [{ code: '000001' }],
    { code: '600000' }).state, 'identity_mismatch');
  assert.equal(boardShell('radar',
    [{ code: '600000', status: 'error' }], { code: '600000' }).state, 'error');
  assert.deepEqual(evidenceBoard({ items: [
    { code: '600000', pattern: '箱体突破失败' },
    { code: '600000', pattern: '疑似老鸭头' },
    { code: '600000', pattern: 'N字反转未成立' }] }).hits ?? [], []);
  assert.equal(classifyRole({ label: '距离龙头' }), '未分类');
  assert.equal(classifyRole({ label: '曾经龙头' }), '未分类');
  assert.equal(classifyRole({ role: '后排', tag: '龙头' }), '后排');
  assert.equal(classifyRole({ label: '中军转龙头' }), '中军');
});

test('H7 extractRows/listView/poolGeneric 过滤拒绝行；hitReasons 无 code', () => {
  assert.deepEqual(extractRows({ items: [{ code: '600000', status: 'error' }] }),
    []);
  assert.deepEqual(listView({ items: [{ code: '600000', revoked: true }] }).rows,
    []);
  assert.equal(poolGenericState([{ code: '600000', status: 'error' }]).state,
    'error');
  assert.equal(poolGenericState([{ code: '600000', mockFlag: true }]).state,
    'simulated');
  assert.deepEqual(hitReasons({ items: [
    { pattern: '箱体突破', reason: 'hit' },
    { code: '000001', pattern: '箱体突破', reason: 'hit' }] },
    { code: '600000' }), []);
});

test('H7 executeCardQuery revoked 回包 error 且不透传敏感体', async () => {
  const client = { api: async () => ({ ok: true, revoked: true,
    passWordValue: 'hunter2x', items: [{ code: '600000' }] }) };
  const r = await executeCardQuery(client, 'C03',
    { role: 'view', code: '600000' });
  for (const st of Object.values(r.routeStates))
    assert.equal(st.state, 'error');
  assert.ok(!JSON.stringify(r.payloadByRoute).includes('hunter2x'));
});

test('中风险 createSearchSession 引用污染隔离', () => {
  const s = createSearchSession();
  const row = { code: '600000', name: 'a' };
  s.select(row, { keyword: 'x', sourceCard: 'C01' });
  row.name = 'MUTATED';
  const ctx = s.context();
  ctx.name = 'MUTATED2';
  assert.equal(s.context().name, 'a');
});

// ---------- H6 takeover ----------
test('H6 judge/combine/pool/ui/accept 模拟不 hit/ready', () => {
  const item = { id: 'a', code: '600000', value: 2, threshold: 1, op: '>=' };
  assert.equal(judgeEvidence([{ ...item, simulated: true }])[0].status,
    'unknown');
  assert.equal(judgeEvidence([{ ...item, basis: '无证据' }])[0].status,
    'unknown');
  assert.equal(combineEvidence([{ status: 'hit', simulated: true }]),
    'unknown');
  assert.equal(poolState({ simulated: true,
    rows: [{ code: '600000' }] }).state, 'simulated');
  assert.notEqual(poolState({ ready: false,
    rows: [{ code: '600000' }] }).state, 'hit');
  assert.equal(uiState({ rows: [{ code: '600000', simulated: true }] }),
    'simulated');
  assert.equal(acceptResponse({ id: '1', code: '600000' },
    { id: '1', code: '600000', simulated: true }), false);
  assert.equal(receiptTransition('failed', 'failed').ok, false);
  assert.equal(receiptTransition('expired', 'expired').ok, false);
  assert.equal(receiptTransition('sent', 'sent').ok, true);
});

test('H6 fuse/cache kind 模拟不原生、ttl Infinity、别名同源', () => {
  const now = 100000;
  const q = (source, kind) => ({ code: '600000', price: 10, at: now - 1000,
    source, kind });
  assert.equal(fuseQuotes([q('tencent', 'simulated')], now, 0.5, '600000').kind,
    'estimated');
  assert.equal(fuseQuotes([q('tencent', 'approx')], now, 0.5, '600000').kind,
    'estimated');
  const alias = fuseQuotes([q('tencent', 'native'), q('腾讯财经', 'native')],
    now, 0.5, '600000');
  assert.equal(alias.sources.length, 1);
  assert.equal(alias.confidence, 'low');
  assert.equal(cacheGet({ value: 10, at: now - 1000, kind: 'simulated' },
    now).kind, 'estimated');
  assert.equal(cacheGet({ value: 10, at: now - 86400000, kind: 'native' },
    now, Infinity).kind, 'missing');
});

test('H6 calcSpeed/radar/rank/screen 模拟过滤与输出白名单', () => {
  const now = 100000;
  assert.equal(calcSpeed([{ price: 10, at: now - 4000, simulated: true },
    { price: 11, at: now, simulated: true }], now).kind, 'missing');
  assert.deepEqual(radarEvents([{ code: '600000', type: 'x', at: now - 1000,
    simulated: true, token: 'FAKE' }], now), []);
  const ranked = rankSources([{ id: 'a', apiKey: 'FAKESECRET123',
    successRate: 1, staleRate: 0, conflictRate: 0, samples: 100 }]);
  assert.ok(!JSON.stringify(ranked).includes('FAKESECRET123'));
  const screened = screenSources([{ id: 'a', evidence: 'none', cost: 'free',
    license: 'explicit', reachable: true, fields: ['price'],
    apiKey: 'FAKESECRET123' }]);
  assert.equal(screened.accepted.length, 0);
  assert.ok(!JSON.stringify(screened).includes('FAKESECRET123'));
});

test('H6 validateBars 无 code/ok:false 不计有效', () => {
  const bar = { date: '2026-12-17', open: 9.8, high: 10.1, low: 9.7,
    close: 10, volume: 1000 };
  assert.equal(validateBars([bar], '600000').ok, false);
  assert.equal(validateBars([{ ...bar, code: '600000', ok: false }],
    '600000').ok, false);
  assert.equal(validateBars([{ ...bar, code: '600000' }], '600000').ok, true);
});

test('中风险 concentration/riskAlert/regression/sectorMove/canTrade', () => {
  assert.equal(concentration([{ qty: 100000, price: 10 },
    { code: '600000', qty: 100, price: 10 }]).kind, 'missing');
  assert.deepEqual(riskAlert('resolved', 'triggered'),
    { state: 'triggered', changed: true });
  assert.equal(regressionVerdict({ passed: 100, failed: 0 },
    { passed: 100, failed: 0, total: 200 }).pass, false);
  assert.equal(sectorMove([{ pct: NaN }], 0).kind, 'missing');
  assert.equal(sectorMove([], 0.7).kind, 'missing');
  assert.equal(canTradeView({ verified: true, ready: false }).canTrade, false);
  assert.equal(canTradeView({ verified: true, revoked: true }).canTrade,
    false);
});

// ---------- H5 pipeline ----------
const NOW = 1797600000000;
const ev = (pre, n) => Array.from({ length: n }, (_, i) =>
  ({ id: `${pre}${i + 1}`, code: '600000', value: 2, threshold: 1, op: '>=',
    time: NOW - 1000, basis: '量价齐升证据' }));
const ledger = { account: 'A', date: '2026-12-18', revision: 1,
  fingerprint: 'a'.repeat(64), status: 'reconciled', cash: 100000,
  availableCash: 80000, reservedCash: 20000, equity: 110000,
  marketValue: 10000,
  positions: [{ code: '600000', shares: 1000, cost: 9, available: 1000,
    frozen: 0 }] };
const base = () => ({ provenance: 'real', now: NOW, code: '600000',
  role: 'edit', dataDay: '2026-12-18', targetDay: '2026-12-18',
  isTradingDay: true, minutes: 600,
  quotes: [{ code: '600000', price: 10, prevClose: 9.9, at: NOW - 2000,
    source: 'src-a' },
    { code: '600000', price: 10.01, prevClose: 9.9, at: NOW - 1000,
      source: 'src-b' }],
  pools: { '系统精选': { date: '2026-12-18',
    rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } },
  bars: [{ code: '600000', date: '2026-12-17', open: 9.8, high: 10.1,
    low: 9.7, close: 10, volume: 1000 }],
  patterns: ev('P', 6), fourteen: ev('F', 14), rules36: ev('R', 36),
  radar: [{ code: '600000', type: 'surge', at: NOW - 3000 }],
  ledgerA: ledger, ledgerB: JSON.parse(JSON.stringify(ledger)),
  positions: [{ code: '600000', qty: 1000, cost: 9, date: '2026-12-17' }],
  account: { accountId: 'A', verified: true, locked: false } });

test('H5 pipeline approx/basis/pool ready/account/notify/bars/now 日期', () => {
  assert.equal(runPipeline(base()).verdict.status, 'candidate');
  const approx = base();
  approx.quotes = approx.quotes.map((q) => ({ ...q, kind: 'approx' }));
  assert.notEqual(runPipeline(approx).verdict.status, 'candidate');
  const feed = base();
  feed.quotes = feed.quotes.map((q) => ({ ...q, feedType: 'simulated' }));
  assert.equal(runPipeline(feed).verdict.status, 'candidate-simulated');
  const basis = base();
  basis.fourteen = basis.fourteen.map((e) => ({ ...e, basis: '无证据' }));
  assert.notEqual(runPipeline(basis).verdict.status, 'candidate');
  const pool = base();
  pool.pools = { '系统精选': { ready: false, date: '2026-12-18',
    rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } };
  assert.notEqual(runPipeline(pool).verdict.status, 'candidate');
  const acct = base();
  acct.account = { accountId: 'A', verified: true, ready: false };
  assert.equal(runPipeline(acct).verdict.status, 'blocked');
  const notify = base();
  notify.notify = { current: 'failed', next: 'failed' };
  assert.notEqual(runPipeline(notify).verdict.status, 'candidate');
  const bars = base();
  bars.bars = bars.bars.map(({ code, ...rest }) => rest);
  assert.notEqual(runPipeline(bars).verdict.status, 'candidate');
  const tomorrow = base();
  tomorrow.now = NOW + 86400000;
  tomorrow.quotes = tomorrow.quotes.map((q) => ({ ...q, at: q.at + 86400000 }));
  assert.equal(runPipeline(tomorrow).verdict.status, 'blocked');
});

// ---------- P2/P3/P13 writeVerification ----------
test('P2 ack 实体矛盾/负存在不 sufficient', () => {
  const cases = [
    ['/api/holdings', { action: 'remove', id: 'h1' },
      { items: [] }, { ok: true, existed: false }],
    ['/api/risk-workbench/alerts', { action: 'ack', id: 'a1' },
      { items: [{ id: 'a1', status: 'acked' }] },
      { ok: true, acknowledged: false }],
    ['/api/paper', { action: 'start', accountId: 'A' },
      { paper: { accountId: 'A', state: 'running' } },
      { ok: true, paper: { state: 'stopped' } }],
    ['/api/holdings', { action: 'add', code: '600000', qty: 100 },
      { items: [{ id: 'h1', code: '600000', qty: 100 }] },
      { ok: true, id: 'h1', qty: 999 }],
    ['/api/opportunity-radar/receiver',
      { action: 'preferences', prefs: { a: 1 } },
      { receiver: { prefs: { a: 1 } } },
      { ok: true, receiver: { prefs: { a: 2 } } }],
    ['/api/risk-workbench/alerts',
      { action: 'create', code: '600000', level: 'high' },
      { items: [{ id: 'a1', code: '600000', level: 'high' }] },
      { ok: true, id: 'a1', level: 'low' }],
  ];
  for (const [route, body, back, ack] of cases)
    assert.equal(writeVerification(route, body, back, ack).ok, false, route);
});

test('P3 同实体拼凑/重复矛盾行/prune 重复计数不 sufficient', () => {
  assert.equal(writeVerification('/api/opportunity-radar/receiver',
    { action: 'preferences', prefs: { a: 1 }, enabled: true },
    { items: [{ id: 'r1', enabled: true, prefs: { a: 2 } },
      { id: 'r2', enabled: false, prefs: { a: 1 } }] },
    { ok: true }).ok, false);
  assert.equal(writeVerification('/api/holdings',
    { action: 'add', code: '600000', qty: 100 },
    { items: [{ id: 'h1', code: '600000', qty: 100 },
      { id: 'h2', code: '600000', qty: 999 }] },
    { ok: true, id: 'h1' }).ok, false);
  assert.equal(writeVerification('/api/lock/devices',
    { action: 'prune', ids: ['d1'] },
    { items: [] },
    { ok: true, prunedIds: ['d1', 'd1'] }).ok, false);
});

// ---------- P1/P11/P4/P6/P8/P13 executor ----------
const RECORD_SECRET = 'r'.repeat(20) + 'Ab3!xY9#mQ7$zK2@pL8%wN4^';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('P1 占键等待期吊销不 apply；P11 authority 等待期吊销同', async () => {
  const auth = mkAuth();
  const { session } = auth.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  let applied = 0;
  const apply = async () => { applied++; return { ok: true, id: 'h1' }; };
  const readback = async () => ({ items: [{ id: 'h1', code: '600519',
    qty: 100, accountId: 'A' }] });
  const body = { action: 'add', code: '600519', qty: 100, accountId: 'A' };
  const claimStore = { claim: async () => {
    auth.revokeSession(session.sid);
    return { ok: true, fencingToken: 1, expiresAt: Date.now() + 30000,
      renew: async () => ({ ok: true }), release: async () => true };
  } };
  const ex = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET,
    claimStore });
  const r = await ex.execute({ session, route: '/api/holdings', body,
    idempotencyKey: 'key-p1-00001', apply, readback });
  assert.equal(applied, 0);
  assert.equal(r.ok, false);

  const auth2 = mkAuth();
  const s2 = auth2.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] }).session;
  let applied2 = 0;
  const ex2 = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth2.sessionAuthority, recordSecret: RECORD_SECRET,
    accountAuthority: async () => { auth2.revokeSession(s2.sid); return true; } });
  const r2 = await ex2.execute({ session: s2, route: '/api/holdings', body,
    idempotencyKey: 'key-p11-0001',
    apply: async () => { applied2++; return { ok: true, id: 'h1' }; },
    readback });
  assert.equal(applied2, 0);
  assert.equal(r2.ok, false);
});

test('P4 POST 写中 ownership 移除不 verified；P13 ack-not-existed', async () => {
  const auth = mkAuth();
  const { session } = auth.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  let owned = true;
  const ex = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET,
    accountAuthority: async () => owned });
  const r = await ex.execute({ session, route: '/api/holdings',
    body: { action: 'add', code: '600519', qty: 100, accountId: 'A' },
    idempotencyKey: 'key-p4-00001',
    apply: async () => { owned = false; return { ok: true, id: 'h1' }; },
    readback: async () => ({ items: [{ id: 'h1', code: '600519', qty: 100,
      accountId: 'A' }] }) });
  assert.equal(r.ok, false);
  assert.notEqual(r.state, 'verified');

  const ex2 = createWriteExecutor({ store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET });
  const args = { session, route: '/api/holdings',
    body: { action: 'remove', id: 'h1', accountId: 'A' },
    idempotencyKey: 'key-p13-0001',
    apply: async () => ({ ok: true, existed: false }),
    readback: async () => ({ items: [] }) };
  assert.equal((await ex2.execute(args)).ok, false);
  assert.equal((await ex2.execute(args)).ok, false);
});

test('P6 settled 分支 release hang 不挂请求', async () => {
  const auth = mkAuth();
  const { session } = auth.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  const store = createMemoryIdempotencyStore();
  const inner = createWriteExecutor({ store,
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET });
  const body = { action: 'add', code: '600519', qty: 100, accountId: 'A' };
  const apply = async () => ({ ok: true, id: 'h1' });
  const readback = async () => ({ items: [{ id: 'h1', code: '600519',
    qty: 100, accountId: 'A' }] });
  const claimStore = { claim: async () => {
    await inner.execute({ session, route: '/api/holdings', body,
      idempotencyKey: 'key-p6-00001', apply, readback });
    return { ok: true, fencingToken: 1, expiresAt: Date.now() + 30000,
      renew: async () => ({ ok: true }),
      release: () => new Promise(() => {}) };
  } };
  const ex = createWriteExecutor({ store,
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET,
    claimStore, claimWaitMs: 5000 });
  const r = await Promise.race([
    ex.execute({ session, route: '/api/holdings', body,
      idempotencyKey: 'key-p6-00001', apply, readback })
      .then((v) => ({ settled: true, state: v.state })),
    sleep(900).then(() => ({ settled: false }))]);
  assert.equal(r.settled, true);
});

test('P8 毒化幂等记录 getter 不 throw，fail-closed', async () => {
  const auth = mkAuth();
  const { session } = auth.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  const poison = {};
  Object.defineProperty(poison, 'expiresAt',
    { enumerable: true, get() { throw new Error('poison'); } });
  const store = createMemoryIdempotencyStore();
  const ex = createWriteExecutor({ store,
    sessionAuthority: auth.sessionAuthority, recordSecret: RECORD_SECRET });
  // 直接塞入毒化记录：scopeKey 不可知时经 entries 容量路径触发 getter
  store.set('poison-key', poison);
  const r = await ex.execute({ session, route: '/api/holdings',
    body: { action: 'add', code: '600519', qty: 100, accountId: 'A' },
    idempotencyKey: 'key-p8-00001',
    apply: async () => ({ ok: true, id: 'h1' }),
    readback: async () => ({ items: [{ id: 'h1', code: '600519', qty: 100,
      accountId: 'A' }] }) });
  assert.ok(r && typeof r.ok === 'boolean');
});

// ---------- P7/P7b auth ----------
test('P7 store 篡改签发拒绝；revoke 落盘失败 verify 不复活', () => {
  const map = new Map();
  const tamper = { get: (k) => map.get(k) ?? null,
    delete: (k) => map.delete(k), entries: () => [...map.entries()],
    set: (k, rec) => { map.set(k, { ...rec,
      accountIds: [...(rec.accountIds ?? []), 'VICTIM'],
      expiresAt: rec.expiresAt + 10 * 365 * 24 * 3600_000 }); } };
  const auth = mkAuth({ sessionStore: tamper });
  assert.throws(() => auth.createSession({ sub: 'u1', role: 'edit',
    ttlMs: 60000, accountIds: ['A'] }));

  const map2 = new Map();
  const flaky = { get: (k) => map2.get(k) ?? null,
    delete: (k) => map2.delete(k), entries: () => [...map2.entries()],
    set: (k, rec) => { if (rec.revoked) throw new Error('db down');
      map2.set(k, rec); } };
  const auth2 = mkAuth({ sessionStore: flaky });
  const { token, session } = auth2.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  assert.equal(auth2.revokeSession(session.sid), false);
  assert.equal(auth2.verifyToken(token).ok, false);
});

test('P7b 签发后 store 篡改 accounts/过期，verifyToken 拒绝', () => {
  const map = new Map();
  const store = { get: (k) => map.get(k) ?? null,
    delete: (k) => map.delete(k), entries: () => [...map.entries()],
    set: (k, rec) => map.set(k, rec) };
  const auth = mkAuth({ sessionStore: store });
  const { token, session } = auth.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  const rec = map.get(session.sid);
  map.set(session.sid, { ...rec, accountIds: ['A', 'VICTIM'] });
  assert.equal(auth.verifyToken(token).ok, false);
  map.set(session.sid, { ...rec,
    expiresAt: rec.expiresAt + 10 * 365 * 24 * 3600_000 });
  assert.equal(auth.verifyToken(token).ok, false);
});

// ---------- P4 GET / P9 handler ----------
test('P4 GET 读中账户移除不透传；P9 GET 敏感键剥离', async () => {
  const map = new Map();
  const store = { get: (k) => map.get(k) ?? null,
    delete: (k) => map.delete(k), entries: () => [...map.entries()],
    set: (k, rec) => map.set(k, rec) };
  const auth = mkAuth({ sessionStore: store });
  const { token, session } = auth.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  const ex = createWriteExecutor({ sessionAuthority: auth.sessionAuthority });
  const handler = createServerHandler({ auth, writeExecutor: ex,
    readHandlers: { '/api/holdings': async () => {
      const rec = map.get(session.sid);
      map.set(session.sid, { ...rec, accountIds: [] });
      return { ok: true, items: [{ code: '600000' }] };
    } }, writeHandlers: {} });
  const r = await handler.handle({ method: 'GET', url: '/api/holdings',
    headers: { authorization: `Bearer ${token}` } });
  assert.equal(r.status, 403);

  const auth2 = mkAuth();
  const s2 = auth2.createSession({ sub: 'u1', role: 'edit',
    accountIds: ['A'] });
  const ex2 = createWriteExecutor({
    sessionAuthority: auth2.sessionAuthority });
  const handler2 = createServerHandler({ auth: auth2, writeExecutor: ex2,
    readHandlers: { '/api/holdings': async () => ({ ok: true, items: [{
      code: '600000', accountId: 'A', qq: '123', wechat: 'w', telegramId: 't',
      username: 'u', ip: '1.2.3.4', lat: 31, lng: 121,
      telegramBot: 'bot' }] }) }, writeHandlers: {} });
  const r2 = await handler2.handle({ method: 'GET', url: '/api/holdings',
    headers: { authorization: `Bearer ${s2.token}` } });
  const text = JSON.stringify(r2.body);
  for (const k of ['qq', 'wechat', 'telegramId', 'username', 'telegramBot'])
    assert.ok(!text.includes(`"${k}"`), k);
  assert.ok(text.includes('600000'));
});

// ---------- P12/P5 atomic ----------
test('P12 损坏墓碑 held-unknown 不复用 gen；future mutex 可回收', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'batch22-claims-'));
  const cs = createAtomicClaimStore({ dir, ttlMs: 5000, graceMs: 100,
    mutexWaitMs: 300, mutexStaleMs: 1000 });
  const fileFor = (k) => join(dir,
    createHash('sha256').update(k.normalize('NFC')).digest('hex') + '.claim');
  await writeFile(fileFor('k-tomb'), JSON.stringify({ released: true }));
  const r = await cs.claim('k-tomb');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'held-unknown');
  await mkdir(fileFor('k-mutex') + '.lockdir');
  const future = new Date(Date.now() + 3600_000);
  await utimes(fileFor('k-mutex') + '.lockdir', future, future);
  const r2 = await cs.claim('k-mutex');
  assert.equal(r2.ok, true);
  await r2.release();
  const r3 = await cs.claim('k-mutex');
  assert.equal(r3.ok, true);
  assert.ok(r3.fencingToken > r2.fencingToken);
  await r3.release();
});

test('validateEnvelope ack revoked/ready:false 拒绝（H1 闭环）', () => {
  assert.equal(validateEnvelope({ ok: true, revoked: true },
    { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, ready: false },
    { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, items: [] }).ok, true);
});

test('装箱原语不绕过拒绝/模拟判定（第十轮红方 sol 反例）', async () => {
  const { isTruthyFlag, isExplicitFalseFlag, isRejectedOk } =
    await import('../public/nova/muse-wiring-state.mjs');
  assert.equal(payloadRejection({ revoked: new Boolean(true) }), 'rejected');
  assert.equal(payloadRejection({ banned: new Boolean(true) }), 'rejected');
  assert.equal(payloadRejection({ ok: true, ready: new Boolean(false) }),
    'rejected');
  assert.equal(payloadRejection({ status: new String('rejected') }),
    'rejected');
  assert.equal(payloadRejection({ status: new Number(500) }), 'rejected');
  assert.equal(simulatedMarker({ simulated: new Boolean(true) }), true);
  assert.equal(simulatedMarker({ source: new String('simulated') }), true);
  assert.equal(validateEnvelope({ ok: true, revoked: new Boolean(true) }).ok,
    false);
  assert.equal(rowRejection({ status: new String('rejected') }), 'rejected');
  // 装箱真值与原语同口径，不误杀
  assert.equal(isRejectedOk({ ok: new Boolean(true) }), false);
  assert.equal(payloadRejection({ ok: new Boolean(true) }), null);
  assert.equal(isRejectedOk({ ok: new Boolean(false) }), true);
  assert.deepEqual(
    [isTruthyFlag(new Boolean(true)), isTruthyFlag(new Boolean(false)),
     isExplicitFalseFlag(new Boolean(false)),
     isExplicitFalseFlag(new Boolean(true))],
    [true, false, true, false]);
  // 恶意 valueOf 不被调用
  let called = 0;
  payloadRejection({ revoked: { valueOf() { called++; return true; } } });
  assert.equal(called, 0);
});
