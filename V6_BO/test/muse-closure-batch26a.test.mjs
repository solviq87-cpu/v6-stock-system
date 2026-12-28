// 第十四轮红A（batch26a）：数组模拟门/pipeline模拟扫描/拒绝状态词/
// 模拟来源 estimate·generator/CLI与助记词脱敏/云密钥键/uiState权限与行形态/
// 证据对象形否定依据/原型污染信封。反例先探针实测确认，再修复。
import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, simulatedMarker, rowRejection }
  from '../public/nova/muse-wiring-state.mjs';
import { validateEnvelope, semanticsEntryGate }
  from '../public/nova/muse-wiring-envelope.mjs';
import { isSensitiveKey, redactText, stripSensitive }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { uiState, judgeEvidence } from '../public/nova/takeover-02.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';

test('26a-H1 数组载荷模拟门与对象形同口径', () => {
  assert.equal(semanticsEntryGate('X1', [{ simulated: true, value: 1 }]).ok, false);
  assert.equal(semanticsEntryGate('X1', [[{ mock: true }]]).ok, false);
  assert.equal(semanticsEntryGate('X1', [{ source: 'cache', value: 1 }]).ok, false);
  assert.equal(semanticsEntryGate('X1', [{ value: 1 }]).ok, true);
  assert.equal(semanticsEntryGate('X1', []).empty, true);
});

test('26a-H2 pipeline 模拟扫描覆盖 response/market/pool/sourcesMeta/notify/review', () => {
  const NOW = 1797600000000;
  const ev = (p, n, hit) => Array.from({ length: n }, (_, i) => ({
    id: `${p}${i + 1}`, code: '600000', value: hit(i) ? 2 : 0, threshold: 1,
    op: '>=', time: NOW - 1000, basis: '量价齐升证据' }));
  const ledger = { account: 'ACC1', date: '2026-12-18', revision: 1,
    fingerprint: 'a'.repeat(64), status: 'reconciled', cash: 100000,
    availableCash: 80000, reservedCash: 20000, equity: 110000,
    marketValue: 10000,
    positions: [{ code: '600000', shares: 1000, cost: 9, available: 1000, frozen: 0 }] };
  const input = (over = {}) => ({ provenance: 'real', now: NOW, code: '600000',
    role: 'edit', dataDay: '2026-12-18', targetDay: '2026-12-18',
    isTradingDay: true, minutes: 600,
    request: { id: 'r1', code: '600000' }, response: { id: 'r1', code: '600000' },
    quotes: [{ code: '600000', price: 10, at: NOW - 2000, source: 'tencent' },
      { code: '600000', price: 10.01, at: NOW - 1000, source: 'sina' }],
    series: [{ code: '600000', price: 9.9, at: NOW - 59000 },
      { code: '600000', price: 10, at: NOW - 1000 }],
    trades: [{ code: '600000', amount: 2000000, side: 'buy' }],
    largeThreshold: 1000000,
    book: { code: '600000', at: NOW - 1000, bids: [{ price: 9.99, vol: 100 }],
      asks: [{ price: 10.01, vol: 80 }] },
    pools: { '系统精选': { date: '2026-12-18',
      rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } },
    bars: [{ code: '600000', date: '2026-12-17', open: 9.8, high: 10.1,
      low: 9.7, close: 10, volume: 100000 }],
    patterns: ev('P', 6, (i) => i < 2), fourteen: ev('F', 14, () => true),
    rules36: ev('R', 36, () => true),
    radar: [{ code: '600000', type: 'surge', at: NOW - 3000 }],
    ledgerA: ledger, ledgerB: JSON.parse(JSON.stringify(ledger)),
    positions: [{ code: '600000', qty: 1000, cost: 9, date: '2026-12-17' }],
    account: { accountId: 'ACC1', verified: true },
    order: { code: '600000', side: 'buy', amount: 10000, qty: 1000 },
    limitUp: 10.89, limitDown: 8.91, volume: 100000, peakEquity: 115000,
    notify: { current: 'pending', next: 'sent' },
    reviewPrices: [10, 10.2, 10.5, 11, 11.5, 12], signalIndex: 0,
    reviewReturns: [1, 2, 3],
    reviewEvidence: { code: '600000', signalDate: '2026-12-11', window: 'T+5',
      returnPct: 15, source: 'exchange' },
    reviewFeatures: [{ name: 'close', time: NOW - 86400000 }], ...over });
  assert.equal(runPipeline(input()).verdict.status, 'candidate');
  for (const over of [
    { request: undefined, response: { id: 'r1', code: '600000', simulated: true } },
    { market: { simulated: true } },
    { pool: { simulated: true } },
    { sourcesMeta: [{ id: 'tencent', cost: 'free', license: 'explicit',
        reachable: true, fields: ['price'], evidence: 'doc', simulated: true },
      { id: 'sina', cost: 'free', license: 'explicit', reachable: true,
        fields: ['price'], evidence: 'doc' }] },
    { notify: { current: 'pending', next: 'sent', simulated: true } },
    { reviewEvidence: { simulated: true, code: '600000',
        signalDate: '2026-12-11', window: 'T+5', returnPct: 15, source: 'mock' } },
    { quotes: [{ code: '600000', price: 10, at: NOW - 1000,
        source: 'vendor-estimate' }] },
  ]) {
    const r = runPipeline(input(over));
    assert.equal(r.simulated, true, JSON.stringify(Object.keys(over)));
    assert.notEqual(r.verdict.status, 'candidate');
  }
  // 账户/订单黑名单、池隔离不 candidate
  assert.notEqual(runPipeline(input({
    account: { accountId: 'ACC1', verified: true, blacklisted: true } }))
    .verdict.status, 'candidate');
  assert.equal(runPipeline(input({
    order: { code: '600000', side: 'buy', amount: 10000, qty: 1000,
      blacklisted: true } })).verdict.status, 'blocked');
  assert.notEqual(runPipeline(input({
    pools: { '系统精选': { date: '2026-12-18', quarantined: true,
      rows: [{ code: '600000', date: '2026-12-18' }] } } }))
    .verdict.status, 'candidate');
});

test('26a-H3 拒绝状态词 quarantined/blacklisted/terminated/circuit-open/overloaded/warming', () => {
  for (const s of ['quarantined', 'blacklisted', 'terminated', 'circuit-open',
    'overloaded', 'warming'])
    assert.notEqual(payloadRejection({ status: s, rows: [] }), null, s);
  for (const p of [{ quarantined: true, rows: [] },
    { blacklisted: true, rows: [] }, { isBlacklisted: true, rows: [] },
    { terminated: true, rows: [] }, { circuitOpen: true, rows: [] },
    { overloaded: true, rows: [] },
    { accountId: 'a1', verified: true, blacklisted: true }])
    assert.notEqual(payloadRejection(p), null, JSON.stringify(p));
  assert.equal(rowRejection({ status: 'circuit-open' }), 'rejected');
  assert.equal(rowRejection({ blacklisted: true }), 'rejected');
  // 防误杀：业务行弱状态/单实体开关/明确否定
  assert.equal(payloadRejection({ rows: [{ status: 'pending' }] }), null);
  assert.equal(payloadRejection({ enabled: false }), null);
  assert.equal(payloadRejection({ blacklisted: false, rows: [] }), null);
  assert.equal(payloadRejection({ notBlacklisted: true, rows: [] }), null);
});

test('26a-H4 模拟来源 estimate/generator 与生成布尔键', () => {
  for (const p of [{ source: 'estimate' }, { source: 'vendor-estimate' },
    { source: 'generator' }, { generatorMode: true }, { generatedData: true },
    { isGenerated: true }])
    assert.equal(simulatedMarker(p), true, JSON.stringify(p));
  assert.equal(simulatedMarker({ kind: 'paper' }), false);
  assert.equal(simulatedMarker({ source: 'tencent' }), false);
  assert.equal(simulatedMarker({ isGenerated: false }), false);
  assert.equal(simulatedMarker({ generatedAt: '2026-12-18' }), false);
});

test('26a-H5 助记词与 CLI 凭据脱敏', () => {
  for (const [s, leak] of [
    ['seed words: abandon ability able about', 'abandon'],
    ['mnemonic phrase: abandon ability able', 'abandon'],
    ['sshpass -p hunter2secret host', 'hunter2secret'],
    ['mysql -phunter2secret db', 'hunter2secret'],
    ['mysql -u root -p hunter2secret', 'hunter2secret'],
    ['curl -u admin:hunter2secret https://x.example', 'hunter2secret'],
    ['docker login -p hunter2secret', 'hunter2secret'],
    ['aws configure set aws_secret_access_key abc123secretvalue', 'abc123secretvalue'],
    ['htpasswd -b file user hunter2secret', 'hunter2secret'],
  ]) assert.ok(!redactText(s).includes(leak), s);
});

test('26a-H6 云服务角色/服务账号密钥键脱敏', () => {
  for (const k of ['serviceRoleKey', 'supabaseKey', 'gcpServiceAccount',
    'anonKey', 'publishableKey'])
    assert.equal(isSensitiveKey(k), true, k);
  assert.deepEqual(stripSensitive({ serviceRoleKey: 'SECRET', code: '600000' }),
    { code: '600000' });
  assert.equal(isSensitiveKey('sortKey'), false);
  assert.equal(isSensitiveKey('cacheKey'), false);
});

test('26a-M1 uiState 权限否定值域与非普通对象行', () => {
  assert.equal(uiState({ permission: 'false', rows: [{ code: '600000' }] }),
    'noPermission');
  assert.equal(uiState({ permission: 0, rows: [{ code: '600000' }] }),
    'noPermission');
  assert.equal(uiState({ rows: [new Map([['code', '600000']])] }), 'error');
  assert.equal(uiState({ rows: [new Date()] }), 'error');
  assert.equal(uiState({ rows: [{ code: '600000' }] }), 'ready');
  assert.equal(uiState({ permission: true, rows: [{ code: '600000' }] }), 'ready');
});

test('26a-M2 judgeEvidence 对象形否定依据 unknown', () => {
  assert.equal(judgeEvidence([{ id: 'a', value: 2, threshold: 1, op: '>=',
    basis: { note: '无证据' } }])[0].status, 'unknown');
  assert.equal(judgeEvidence([{ id: 'a', value: 2, threshold: 1, op: '>=',
    evidence: [{ note: '待确认' }] }])[0].status, 'unknown');
  assert.equal(judgeEvidence([{ id: 'a', value: 2, threshold: 1, op: '>=',
    basis: { note: '量价齐升' } }])[0].status, 'hit');
});

test('26a-M3 原型污染键信封 invalid', () => {
  assert.equal(validateEnvelope(
    JSON.parse('{"ok":true,"__proto__":{"validated":true}}')).ok, false);
  assert.equal(validateEnvelope(
    JSON.parse('{"ok":true,"constructor":{"prototype":{"validated":true}}}'))
    .ok, false);
  assert.equal(validateEnvelope({ ok: true, rows: [] }).ok, true);
});
