// 中央集成3：muse-p2a52-card-candidate + muse-p2a-quote 接共享
// hub派发与候选页逐卡（离线合成回包，非真实回包验收，不签收）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dispatchIntegrated, p2a52CardView, formatP2a52CardView,
  P2A52_WIRING, INTEGRATION_WIRED }
  from '../public/nova/muse-integration-hub.mjs';

const NOW = Date.UTC(2026, 11, 19, 10, 0, 0);
const OPT = { now: NOW, tradeDay: '2026-12-19',
  roster: { '600000': '浦发银行', '000001': '平安银行' } };
const pool = (price = 10) => ({ items: [{ code: '600000', name: '浦发银行',
    currentCardObservation: { quote: { code: '600000', price,
      priceType: 'latest', at: NOW - 5000, source: 'tencent',
      tradeDay: '2026-12-19' } } }],
  count: 1, boardFallback: false, note: 'x', marketFrozen: false,
  freezeUnavailable: false, snapshotRetained: false, snapshotDay: null });
// 与 muse-p2a52-card-candidate.test 同口径合成全路由回包
const PAYLOADS = {
  '/api/diag': { ok: true, at: NOW, financial: { error: null },
    backoff: null, dayGuard: { tradingDay: '2026-12-19' } },
  '/api/state': { snapshotSchemaVersion: 1, sessionRole: 'view',
    marketClock: { day: '2026-12-19', trading: true }, snapshotDay: '20261219',
    dashboard: { observedAt: NOW,
      indices: [{ key: 'sh000001', name: '上证指数', price: 3400,
        prevClose: 3380, date: '2026-12-19' }],
      mood: { upRatio: 55 }, rows: [{ code: '600000', name: '浦发银行', price: 10 }] },
    opportunityRadar: { items: [{ type: 'surge', at: NOW - 1000,
      severity: 2, code: '600000' }] },
    closeSession: { tradeDate: '2026-12-19', cards: { C01: {}, C03: {} } },
    configRevisionHint: 3 },
  '/api/fast-stock-moves/watch': { limit: 20, items: [
    { code: '600000', name: '浦发银行', condition: { price: 10.5 } },
    { code: '000001', name: '平安银行' }] },
  '/api/shortline': { candidates: [{ code: '600000', name: '浦发银行', score: 88 }], generatedAt: NOW,
    timing: { generatedAt: NOW }, cycle: { round: 1 },
    marketFrozen: false, snapshotRetained: false, snapshotDay: null },
  '/api/v6/matches': { snapshotId: 's1', totalScanned: 5582,
    totalStocks: 5582, totalSignals: 1, hasMore: false, nextCursor: null,
    items: [{ code: '600000', hit: [{ id: 'h1', text: 'x' }] }],
    completeForScope: true, liveCertified: false },
  '/api/quant-picks': pool(), '/api/auction-resonance': pool(),
  '/api/intraday-strong': pool(), '/api/wash-trend': pool(),
  '/api/kline': { rows: [{ code: '600000', date: '2026-12-19', volume: 10000,
      volumeUnit: 'hands', amount: 10000000, amountUnit: 'CNY' }],
    hasMore: false, nextEnd: null,
    dataQuality: { learningEligible: true, amountMethod: 'reported' } },
  '/api/research/evidence-workbench': { ok: true,
    result: { mode: 'templates', templates: [{ id: 't1', name: '模板一' }] } },
  '/api/research/deep/capital-policy': { result: { mode: 'x',
    researchOnly: true, canNotify: false, canTrade: false } },
  '/api/opportunity-radar/receiver': { result: { receiver: {
    status: 'available', revision: 1, focus: ['600000'],
    preferences: { minimumPriority: 2 } } } },
  '/api/holdings': { items: [{ code: '600000', qty: 1000, price: 10 }],
    summary: { capital: 100000, positionPct: 10, market: 10000, profit: 100 },
    cfg: { maxPosPct: 80, stopPct: 5, reducePct: 10, takePct: 20 },
    brokerVerified: false, canTrade: false },
  '/api/push-log': { log: [{ id: 'l1', ts: NOW, channel: 'feishu',
      status: 'accepted', code: '600000' }],
    count: 1, shown: 1, sentToday: 1 },
  '/api/decision-center/pick-review': { result: { day: '2026-12-19',
    status: 'done', asOf: NOW, rows: [{ code: '600000', freezeHash: 'abc',
      price: 10.41, priceType: 'frozen-close',
      windows: [{ days: 1, change: 1.2, state: 'observed' },
        { days: 5, change: null, state: 'pending' }] }] } },
  '/api/lock/status': { role: 'view', hasPassword: true,
    hasViewPassword: false, hasBoundPhone: true,
    boundPhone: '138****0000', appVer: '1.2.3' },
  '/api/lock/phone': { bound: true, masked: '138****0000',
    ownershipVerified: false },
  '/api/lock/devices': { items: [{ id: 'd1', role: 'view', ts: NOW,
    idleLeftHours: 1 }], viewIdleHours: 24 },
  '/api/config': { revision: 1, writable: true,
    investmentAssistant: { enabled: true },
    cfgSet: { maxPosPct: 80 }, cfgRange: { maxPosPct: { min: 0, max: 100 } } },
};

test('接线计数：复杂52/候选10/quote3，签收新增0', () => {
  assert.deepEqual({ ...P2A52_WIRING }, { complex52: 52,
    candidateFields: 10, quoteFields: 3,
    acceptance: 'not-formally-accepted', signoffDelta: 0 });
  assert.equal(INTEGRATION_WIRED.p2aComplex52, 52);
  assert.equal(INTEGRATION_WIRED.p2aCandidateFields, 10);
  assert.equal(INTEGRATION_WIRED.p2aQuote, 3);
});

test('hub派发quote3条：单池consumed但全域未判定，三池齐全才consumed-offline', () => {
  const single = dispatchIntegrated('FD182', pool(), OPT);
  assert.equal(single.route, 'p2a-quote');
  assert.equal(single.state, 'consumed');
  assert.equal(single.verdict, 'undetermined'); // 其余两池缺失不升级
  assert.deepEqual(single.undeterminedIds, ['FD200', 'FD229']);
  assert.equal(single.quote.usable, 1);
  assert.deepEqual(single.quote.usableCodes, ['600000']);
  assert.ok(single.cards.length > 0);
  assert.equal(single.success, false);
  assert.equal(single.responseVerified, false);
  const full = dispatchIntegrated('fd200', {
    '/api/quant-picks': pool(), '/api/auction-resonance': pool(),
    '/api/intraday-strong': pool() }, OPT);
  assert.equal(full.id, 'FD200');
  assert.equal(full.state, 'consumed');
  assert.equal(full.verdict, 'consumed-offline');
  assert.equal(full.gate.usable, true);
  // 三池同代码价差分歧：verdict invalid，不取平均不放行
  const div = dispatchIntegrated('FD229', {
    '/api/quant-picks': pool(), '/api/auction-resonance': pool(),
    '/api/intraday-strong': pool(10.5) }, OPT);
  assert.equal(div.verdict, 'invalid');
  assert.deepEqual(div.divergentCodes, ['600000']);
  assert.equal(div.gate.usable, false);
  // 空载荷如实missing；拒绝包先被判定真源拦
  assert.equal(dispatchIntegrated('FD182', {}, OPT).state, 'missing');
  assert.equal(dispatchIntegrated('FD182',
    { ok: false, error: 'denied' }, OPT).state, 'rejected');
});

test('hub派发复杂52非quote：候选字段带全域判定，needs-backend不冒充', () => {
  const cand = dispatchIntegrated('FD178', pool(), OPT);
  assert.equal(cand.route, 'p2a52-card-candidate');
  assert.equal(cand.state, 'consumed');
  assert.equal(cand.candidateField, true);
  assert.equal(cand.candidateVerdict, 'undetermined'); // 其余候选字段缺失
  assert.ok(cand.codes.includes('600000'));
  assert.ok(cand.cards.length > 0);
  const nb = dispatchIntegrated('FD004', { backoff: { until: NOW } }, OPT);
  assert.equal(nb.route, 'p2a52-card-candidate');
  assert.equal(nb.state, 'needs-backend');
  assert.equal(nb.candidateField, false);
  assert.equal(nb.success, false);
  // 非复杂字段不走p2a52叠加，仍fdget158原判定（防双轨）
  const simple = dispatchIntegrated('FD001', { ok: true }, OPT);
  assert.notEqual(simple.route, 'p2a52-card-candidate');
  assert.equal(simple.state, 'ok');
});

test('逐卡合并视图：quote卡三路可见，空回包未判定，未知卡不拼凑', () => {
  const views = Array.from({ length: 40 }, (_, i) =>
    p2a52CardView('C' + String(i + 1).padStart(2, '0'), PAYLOADS, OPT));
  const quoteCard = views.find(v => v.quote.fieldIds.includes('FD182'));
  assert.ok(quoteCard, 'FD182须落到至少一张卡');
  assert.equal(quoteCard.quote.verdict, 'consumed-offline');
  assert.ok(quoteCard.quote.usableQuoteCount >= 1);
  assert.equal(quoteCard.candidates.scope, 'global');
  assert.equal(quoteCard.candidates.verdict, 'consumed-offline');
  assert.ok(quoteCard.candidates.candidateCount >= 1);
  const text = formatP2a52CardView(quoteCard);
  assert.match(text, /P2-A52复杂字段/);
  assert.match(text, /FD182=consumed/);
  assert.match(text, /候选证据\(全域10字段\) consumed-offline/);
  assert.match(text, /success=false\/responseVerified=false/);
  // 全部40卡展示文本不回显敏感值
  assert.ok(!views.map(formatP2a52CardView).join('\n')
    .includes('138****0000'));
  const empty = p2a52CardView(quoteCard.cardId, {}, OPT);
  assert.equal(empty.verdict, 'undetermined');
  assert.ok(empty.complex.undeterminedIds.length > 0);
  assert.equal(empty.quote.verdict, 'undetermined');
  assert.equal(empty.candidates.verdict, 'undetermined');
  assert.match(formatP2a52CardView(empty), /未判定/);
  const unknown = p2a52CardView('C99', PAYLOADS, OPT);
  assert.equal(unknown.verdict, 'unknown-card');
  assert.equal(unknown.candidates, null);
  assert.match(formatP2a52CardView(unknown), /未知卡/);
});

test('候选页逐卡与423区实际调用（非仅import）', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  // 唯一真源定版：423 区经 liveEntry 派发，hub 直调 import 已移除
  assert.match(html,
    /import \{ p1aCoreChain, p2a52CardFeedView, p2a52CardsFeedView, formatP2a52CardView,/);
  assert.match(html, /liveEntry\.dispatchLive\(rawId/);
  assert.match(html, /p2a52CardFeedView\(id, \{ resolved: resolved\.live \},\s*\{ now: ctxCard\.now, tradeDay: ctxCard\.tradeDay, roster: ctxCard\.roster, requestCode: ctxCard\.requestCode \}\)/);
  // 定义1处 + 无证据分支 + 常规分支各拼接1处
  assert.equal((html.match(/p2a52Text/g) || []).length, 3);
  assert.match(html, /integrated\.route\?\.startsWith\('p2a'\)/);
});

test('红队高1-3 hub原反例复跑：空表/旧快照/999999 不 consumed 不开 gate', () => {
  const zeroTable = {
    '/api/state': { dashboard: { observedAt: NOW, rows: [] },
      opportunityRadar: { items: [] } },
    '/api/shortline': { candidates: [], generatedAt: NOW },
    '/api/v6/matches': { items: [], totalSignals: 0 },
    '/api/quant-picks': { items: [], count: 0 },
    '/api/auction-resonance': { items: [], count: 0 },
    '/api/intraday-strong': { items: [], count: 0 },
    '/api/wash-trend': { items: [], count: 0 },
    '/api/fast-stock-moves/watch': { items: [] },
    '/api/opportunity-radar/receiver':
      { result: { receiver: { focus: [] } } },
  };
  const empty = dispatchIntegrated('FD178', zeroTable, OPT);
  assert.equal(empty.state, 'ok-empty');
  assert.notEqual(empty.candidateVerdict, 'consumed-offline');
  assert.equal(empty.candidateCount, 0);
  const view = p2a52CardView('C01', zeroTable, OPT);
  assert.equal(view.candidates.gateUsable, false);
  assert.equal(view.candidates.candidateCount, 0);
  const snap = dispatchIntegrated('FD182',
    { ...pool(), snapshotRetained: true, snapshotDay: '20261218' }, OPT);
  assert.equal(snap.state, 'stale');
  assert.equal(snap.gate.usable, false);
  const unknown = dispatchIntegrated('FD178',
    { items: [{ code: '999999' }], count: 1 }, OPT);
  assert.notEqual(unknown.state, 'consumed');
  assert.notEqual(unknown.candidateVerdict, 'consumed-offline');
});

test('红队高1-3 hub简单/中等原反例：ctx透传后零行谎报/旧日期/999999不ok', () => {
  assert.equal(dispatchIntegrated('FD179', { items: [], count: 5 }, OPT).state, 'invalid');
  assert.equal(dispatchIntegrated('FD134', { marketClock: { day: '2020-01-02' } }, OPT).state, 'stale');
  assert.equal(dispatchIntegrated('FD159', { items: [{ code: '999999' }] }, OPT).state, 'undetermined');
  assert.equal(dispatchIntegrated('FD159',
    { items: [{ code: '600000', name: '平安银行' }] }, OPT).state, 'invalid');
  // 全量表入参取本路由回包，不串用他路由
  assert.equal(dispatchIntegrated('FD179',
    { '/api/quant-picks': { items: [], count: 5 } }, OPT).state, 'invalid');
});
