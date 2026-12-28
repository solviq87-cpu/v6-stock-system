// 蓝方整改第十一轮 batch23a 永久回归（红 A H1-H6 + M1-M6）。
// 架构口径：三真源收敛——EnvelopeDecision（信封拒绝分层，包装键=信封
// 佐证、单实体不误杀）/ ProvenanceDecision（模拟值域/来源/容器）/
// SafeProjection（业务行吊销/拒绝过滤、脱敏）；视图与 takeover 只消费
// 真源判定，不自写 truthiness。pipeline basis 无依据 unknown 阻断
// candidate（夹具契约：合法证据项须带 basis，ev() 夹具已补）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, simulatedMarker, rowRejection, hasRevokedRow }
  from '../public/nova/muse-wiring-state.mjs';
import { isSensitiveKey, redactText, stripSensitive }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { validateEnvelope, semanticsEntryGate }
  from '../public/nova/muse-wiring-envelope.mjs';
import { poolGenericState, diagView, fourteenView, strategy36View }
  from '../public/nova/muse-wiring-batch10.mjs';
import { executeCardQuery } from '../public/nova/muse-wiring-cards.mjs';
import { poolBoard, evidenceBoard } from '../public/nova/muse-wiring-shell.mjs';
import { analyzeView, marketOverview, classifyRole }
  from '../public/nova/muse-wiring-boards.mjs';
import { boardShell, aggregateKline, hitReasons }
  from '../public/nova/muse-wiring-stock.mjs';
import { dedupeBatch } from '../public/nova/takeover-01.mjs';
import { combineEvidence, acceptResponse } from '../public/nova/takeover-02.mjs';
import { fuseQuotes, cacheGet, mainFundFlow, screenSources }
  from '../public/nova/takeover-03.mjs';
import { reconcileLedgers, canTradeView } from '../public/nova/takeover-04.mjs';
import { reviewEvidence } from '../public/nova/takeover-05.mjs';
import { healthSnapshot } from '../public/nova/takeover-06.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';

test('H1 poolGenericState 对象分支查模拟/行拒绝，executeCardQuery 清业务体', async () => {
  assert.equal(poolGenericState({ simulated: true,
    rows: [{ code: '600000' }] }).state, 'simulated');
  assert.notEqual(poolGenericState({ rows: [
    { code: '600000', status: 'error' },
    { code: '000001', simulated: true }] }).state, 'ready');
  assert.equal(poolGenericState({ rows: [
    { code: '600000', status: 'error' },
    { code: '000001', status: 'revoked' }] }).state, 'error');
  const mixed = poolGenericState({ rows: [
    { code: '600000' }, { code: '000001', status: 'error' }] });
  assert.equal(mixed.state, 'ready');
  assert.equal(mixed.count, 1);
  assert.equal(poolGenericState({ rows: [{ code: '600000' }] }).count, 1);
  const client = { api: async () => ({ simulated: true,
    rows: [{ code: '600000', secretNote: 'body' }] }) };
  const r = await executeCardQuery(client, 'C03',
    { role: 'view', code: '600000' });
  for (const st of Object.values(r.routeStates))
    assert.equal(st.state, 'simulated');
  assert.ok(Object.values(r.payloadByRoute).every((v) => v === null));
});

test('H2 fuseQuotes/cacheGet 查 simulatedMarker 降级 estimated 不原生', () => {
  const now = 100000;
  const fused = fuseQuotes([
    { code: '600000', price: 10, at: now - 1000, source: 'a', simulated: true },
    { code: '600000', price: 10, at: now - 1000, source: 'b' }], now);
  assert.equal(fused.kind, 'estimated');
  assert.equal(fused.confidence, 'low');
  assert.ok(fused.estimatedSources.includes('a'));
  const real = fuseQuotes([
    { code: '600000', price: 10, at: now - 1000, source: 'a' },
    { code: '600000', price: 10, at: now - 1000, source: 'b' }], now);
  assert.equal(real.kind, 'calculated');
  assert.equal(real.confidence, 'high');
  assert.equal(cacheGet({ value: 10, at: now - 1000, simulated: true },
    now).kind, 'estimated');
  assert.equal(cacheGet({ value: 10, at: now - 1000, kind: 'native' },
    now).kind, 'native');
});

test('H3 semanticsEntryGate 业务数组吊销行拒绝，合法 rules 行不误杀', () => {
  for (const key of ['rules', 'items', 'evidence', 'holdings']) {
    assert.equal(semanticsEntryGate('x',
      { [key]: [{ id: 'r1', enabled: true, revoked: true }] }).ok, false, key);
    assert.equal(semanticsEntryGate('x',
      { [key]: [{ code: '600000', status: 'banned' }] }).ok, false, key);
    assert.equal(semanticsEntryGate('x',
      { [key]: [{ code: '600000', deactivated: true }] }).ok, false, key);
  }
  assert.equal(semanticsEntryGate('x',
    { rules: [{ id: 'r1', enabled: true }] }).ok, true);
  assert.equal(hasRevokedRow({ rules: [{ id: 'r1', enabled: true }] }), false);
  assert.equal(hasRevokedRow({ a: [{ status: 'locked' }] }), false);
});

test('H4 弱/正标志 false 与包装键并存佐证拒绝，单实体不误杀', () => {
  for (const wk of ['data', 'result', 'payload', 'detail', 'content']) {
    assert.notEqual(payloadRejection({ ready: false, [wk]: { rows: [] } }),
      null, wk);
    assert.notEqual(payloadRejection({ degraded: true, [wk]: { rows: [] } }),
      null, wk);
    assert.notEqual(payloadRejection({ enabled: false, [wk]: { rows: [] } }),
      null, wk);
  }
  assert.equal(payloadRejection({ id: 'r1', enabled: false }), null);
  assert.equal(payloadRejection({ id: 's1', degraded: true }), null);
});

test('H5 batch10 diag/fourteen/strategy36 查模拟与吊销', () => {
  const diag = { ok: true, backoff: { a: 1 }, dayGuard: {},
    financial: {}, notificationArchive: {} };
  assert.equal(diagView(diag).state, 'ready');
  assert.equal(diagView({ ...diag, simulated: true }).state, 'simulated');
  assert.deepEqual(diagView({ ...diag, simulated: true }).sections, []);
  assert.equal(diagView({ ...diag, revoked: true }).state, 'error');
  const items = Array.from({ length: 14 }, (_, i) => ({ i: i + 1,
    name: 'c' + i, val: 2, threshold: 1, op: '>=', unknown: false }));
  const fourteen = { fourteenReview: { status: 'available',
    tradeDate: '2026-12-18', items } };
  assert.equal(fourteenView(fourteen).state, 'ready');
  assert.equal(fourteenView({ ...fourteen, simulated: true }).state,
    'simulated');
  assert.equal(fourteenView({ ...fourteen, revoked: true }).state, 'error');
  const s36 = { catalog: { strategies: [{ id: 's1' }] },
    result: { code: '600000', tradeDate: '2026-12-18',
      evaluations: [{ id: 'e1', status: 'research_candidate' }] } };
  assert.equal(strategy36View(s36).state, 'ready');
  assert.equal(strategy36View({ ...s36, simulated: true }).state, 'simulated');
  assert.deepEqual(strategy36View({ ...s36, simulated: true }).evaluations, []);
  assert.equal(strategy36View({ ...s36, revoked: true }).state, 'error');
});

test('H6 poolBoard ranked/focused/limits/shortline 过滤拒绝行', () => {
  const board = poolBoard({
    '/api/state': {
      dashboard: { rows: [
        { code: '600000', revoked: true, focused: true },
        { code: '000001', status: 'error', focused: true },
        { code: '300001', focused: true }] },
      ztReviewPool: [{ code: '600000', status: 'error' }] },
    '/api/shortline': { candidates: [{ code: '600000', revoked: true }] },
  }, 'edit');
  const byId = Object.fromEntries(board.map((p) => [p.id, p]));
  assert.equal(byId.ranked.state, 'ready');
  assert.equal(byId.ranked.count, 1);
  assert.equal(byId.focused.count, 1);
  assert.equal(byId.limits.state, 'error');
  assert.equal(byId.limits.rows, null);
  assert.equal(byId.shortline.state, 'error');
  assert.equal(byId.shortline.count, null);
});

test('M1 模拟值域：enabled/available/live/faked/强来源/Set provenance', () => {
  assert.equal(simulatedMarker({ simulated: 'enabled' }), true);
  assert.equal(simulatedMarker({ mock: 'available' }), true);
  assert.equal(simulatedMarker({ dryRun: 'live' }), true);
  assert.equal(simulatedMarker({ faked: true }), true);
  for (const v of ['extrapolated', 'synthesized', 'forecast', 'predicted',
    'projection', 'seed', 'ai'])
    assert.equal(simulatedMarker({ source: v }), true, v);
  assert.equal(simulatedMarker(
    { provenance: new Set(['simulated']) }), true);
  assert.equal(simulatedMarker(
    { provenance: new Map([['kind', 'simulated']]) }), true);
  assert.equal(simulatedMarker({ simulated: false }), false);
  assert.equal(simulatedMarker({ simulated: 'real' }), false);
  assert.equal(simulatedMarker({ kind: 'paper' }), false);
  assert.equal(simulatedMarker({ source: 'tencent' }), false);
});

test('M2 信封同义词：标志/status/code/ret/freshness', () => {
  for (const k of ['fail', 'err', 'exception', 'revoke', 'ban', 'suspend',
    'freeze', 'lock', 'deny', 'reject'])
    assert.notEqual(payloadRejection({ [k]: true, data: {} }), null, k);
  for (const st of ['bad-request', 'bad-gateway', 'rate-limit',
    'unprocessable-entity', '账户被冻结', '账号已封禁', '系统繁忙',
    '请求过于频繁'])
    assert.notEqual(payloadRejection({ status: st }), null, st);
  assert.notEqual(payloadRejection({ code: 'BAD_REQUEST' }), null);
  assert.notEqual(payloadRejection({ code: 'RATE_LIMIT' }), null);
  assert.notEqual(payloadRejection({ ret: 'RATE_LIMIT' }), null);
  for (const f of ['lag', 'delay', 'not-fresh'])
    assert.equal(payloadRejection({ freshness: f }), 'stale', f);
  assert.equal(payloadRejection({ bank: 'x', banner: 'y' }), null);
  assert.equal(payloadRejection({ status: 'ok', freshness: 'fresh' }), null);
});

test('M3 脱敏键与 redactText 裸令牌/标签/身份证空格全段', () => {
  for (const k of ['licensePlate', 'plateNumber', 'driverLicense', 'gps',
    'geoLocation', 'coordinates', 'taxNumber', 'customerId', 'memberId',
    '联系人电话', '手机', '电话'])
    assert.equal(isSensitiveKey(k), true, k);
  assert.equal(isSensitiveKey('code'), false);
  const out = redactText('shpat_abcdefgh12345678 pypi-abcdefgh12345678 ' +
    'gsk_abcdefgh12345678 r8_abcdefgh12345678 xai-abcdefgh12345678 ' +
    'licensePlate:沪A12345 身份证 1101 0119 9001 0112 34 end');
  for (const leak of ['shpat_', 'pypi-', 'gsk_', 'r8_', 'xai-', '沪A12345',
    '0119', '0112'])
    assert.ok(!out.includes(leak), leak + ' in ' + out);
  assert.deepEqual(stripSensitive({ licensePlate: '沪A12345', code: '600000' }),
    { code: '600000' });
});

test('M4 takeover/semantics 模拟/error/id/证据类型垃圾不放行', () => {
  assert.equal(mainFundFlow([{ code: '600000', amount: 2000000,
    side: 'buy', status: 'error' }], 1000000).kind, 'missing');
  assert.equal(mainFundFlow([{ code: '600000', amount: 2000000,
    side: 'buy', ok: false }], 1000000).kind, 'missing');
  const ledger = { account: 'A', date: '2026-12-18', revision: 1,
    fingerprint: 'a'.repeat(64), status: 'reconciled', cash: 100,
    availableCash: 80, reservedCash: 20, equity: 110, marketValue: 10,
    positions: [{ code: '600000', shares: 100, cost: 9 }], simulated: true };
  assert.equal(reconcileLedgers(ledger,
    JSON.parse(JSON.stringify(ledger))).ok, false);
  assert.equal(canTradeView({ verified: true, simulated: true }).canTrade,
    false);
  assert.notEqual(healthSnapshot(
    [{ name: 'db', status: 'up', simulated: true }]).health, 'healthy');
  const dd = dedupeBatch([{ code: '600000', price: 10, status: 'error' },
    { code: '000001', price: 11 }]);
  assert.deepEqual(dd.kept.map((r) => r.code), ['000001']);
  assert.equal(acceptResponse({ code: '600000' }, { code: '600000' }), false);
  assert.equal(acceptResponse({ id: 'r1', code: '600000' },
    { id: 'r1', code: '600000' }), true);
  assert.equal(screenSources([{ id: 's1', cost: 'free', license: 'explicit',
    reachable: true, fields: ['price'], evidence: 123 }]).accepted.length, 0);
  assert.equal(screenSources([{ id: 's1', cost: 'free', license: 'explicit',
    reachable: true, fields: ['price'],
    evidence: '官方文档授权' }]).accepted.length, 1);
  assert.equal(reviewEvidence({ code: '600000', signalDate: 'garbage',
    window: 'bogus', returnPct: 5, source: 'x' }).complete, false);
  assert.equal(reviewEvidence({ code: '600000', signalDate: '2026-12-11',
    window: 'T+5', returnPct: 5, source: 'x' }).complete, true);
  assert.equal(combineEvidence([{ status: 'bogus' }]), 'unknown');
  assert.equal(combineEvidence([{ status: 'hit' }, { status: 'miss' }]),
    'miss');
  assert.equal(validateEnvelope({ ok: true, ack: 'false' },
    { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true,
    data: { rows: [{ revoked: true }] } }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, ack: 'true',
    data: { rows: [{ code: '600000' }] } }, { kind: 'ack' }).ok, true);
});

test('M5 视图：analyze/marketOverview/boardShell/evidence/role/kline/hit', () => {
  assert.notEqual(analyzeView({ code: '600000', name: 'x' }).state, 'ok');
  assert.notEqual(analyzeView({ code: 'ABC', price: 10 }).state, 'ok');
  assert.equal(analyzeView({ code: '600000', price: 10 }).state, 'ok');
  assert.equal(marketOverview({}, {}).state, 'missing');
  assert.equal(boardShell('radar',
    { state: 'simulated-data', rows: [{ code: '600000' }] }).state,
    'simulated');
  assert.equal(boardShell('radar',
    { state: 'mock-data', rows: [{ code: '600000' }] }).state, 'simulated');
  const eb = evidenceBoard({ '/api/v6/matches': { rows: [
    { code: '600000', pattern: '箱体突破后失败' },
    { code: '000001', pattern: '箱体突破已失效' },
    { code: '300001', pattern: '箱体突破' }] } }, 'edit');
  const box = eb.patterns.find((p) => p.name === '箱体突破');
  assert.deepEqual(box.rows.map((r) => r.code), ['300001']);
  assert.equal(classifyRole({ role: '前龙头' }), '未分类');
  assert.equal(classifyRole({ role: '准龙头' }), '未分类');
  assert.equal(classifyRole({ role: '龙头候选' }), '未分类');
  assert.equal(classifyRole({ role: '龙头' }), '龙头');
  const kl = aggregateKline([{ date: '2026-12-18', open: 10, high: 11,
    low: 9, close: 10, volume: 100, status: 'error' }], 'day');
  assert.deepEqual(kl.rows, []);
  assert.equal(kl.skipped, 1);
  const hit = hitReasons({ pattern: '箱体突破', code: '600000', reason: 'r',
    conditions: [{ code: '000001', status: 'error', name: 'c1' },
      { code: '600000', name: 'c2' }] }, { code: '600000' });
  assert.deepEqual(hit[0].conditions.map((c) => c.name), ['c2']);
});

// M6 pipeline basis 门（基线夹具与 batch22 base 同构，ev 带 basis）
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

test('M6 pipeline basis 全删 unknown 阻断 candidate，合法基线不误杀', () => {
  assert.equal(runPipeline(base()).verdict.status, 'candidate');
  const noBasis = base();
  for (const k of ['patterns', 'fourteen', 'rules36'])
    noBasis[k] = noBasis[k].map(({ basis, ...rest }) => rest);
  const r = runPipeline(noBasis);
  assert.notEqual(r.verdict.status, 'candidate');
  assert.equal(r.stages.evidence.detail.fourteen.counts.unknown, 14);
  assert.equal(r.stages.evidence.detail.rules36.counts.unknown, 36);
  const partial = base();
  partial.fourteen = partial.fourteen.map(
    ({ basis, ...rest }, i) => (i === 0 ? rest : { ...rest, basis }));
  assert.notEqual(runPipeline(partial).verdict.status, 'candidate');
});
