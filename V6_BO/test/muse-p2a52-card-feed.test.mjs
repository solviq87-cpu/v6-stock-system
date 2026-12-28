// 中央集成路3 P2-A 逐卡喂数核查：45已接+内部7=复杂52，注入回包
// 能否到逐卡（离线合成回包，非真实回包验收，不计签收）。
// 结论：hub/423 经 liveEntry 读注入；候选页逐卡原只读手动>已取，
// 中央共享接线后 resolveCardPayload 经 liveEntry.resolvePayload
// 读注入并喂 p2a52CardFeedView（见 muse-central-shared-wiring）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveP2A52Feed, feedP2A52Cards, feedP2A52Card,
  P2A52_COMPLEX_IDS, P2A52_FEED_ROUTES }
  from '../public/nova/muse-p2a52-card-candidate.mjs';
import { isolatedSample, P2A7_IDS }
  from '../public/nova/muse-backend-producers.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
// 候选页逐卡实际 ctx：无 totalStocks
const CAND_CTX = { now: NOW, tradeDay: '2026-12-19',
  roster: { '600000': '浦发银行', '000001': '平安银行' } };
const pool = () => ({ items: [{ code: '600000', name: '浦发银行',
    currentCardObservation: { quote: { code: '600000', price: 10,
      priceType: 'latest', at: NOW - 5000, source: 'tencent',
      tradeDay: '2026-12-19' } } }], count: 1, boardFallback: false,
  note: 'x', marketFrozen: false, freezeUnavailable: false,
  snapshotRetained: false, snapshotDay: null });
// 45 口径全路由合成表（同 muse-p2a52-card-candidate.test）
const TABLE45 = {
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
  '/api/shortline': { candidates: [{ code: '600000', name: '浦发银行', score: 88 }],
    generatedAt: NOW, timing: { generatedAt: NOW }, cycle: { round: 1 },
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
      status: 'accepted', code: '600000' }], count: 1, shown: 1, sentToday: 1 },
  '/api/decision-center/pick-review': { result: { day: '2026-12-19',
    status: 'done', asOf: NOW, rows: [{ code: '600000', freezeHash: 'abc',
      price: 10.41, priceType: 'frozen-close',
      windows: [{ days: 1, change: 1.2, state: 'observed' },
        { days: 5, change: null, state: 'pending' }] }] } },
  '/api/lock/status': { role: 'edit', hasPassword: true,
    hasViewPassword: false, hasBoundPhone: true,
    boundPhone: '138****0000', appVer: '1.2.3' },
  '/api/lock/phone': { bound: true, masked: '138****0000',
    ownershipVerified: false },
  '/api/lock/devices': { items: [{ id: 'd1', role: 'edit', ts: NOW,
    idleLeftHours: 1 }], viewIdleHours: 24 },
  '/api/config': { revision: 1, writable: true,
    investmentAssistant: { enabled: true },
    cfgSet: { maxPosPct: 80 }, cfgRange: { maxPosPct: { min: 0, max: 100 } } },
};
// 内部7 隔离契约样本并入同一整表（FD091 取 templates 模式，
// 与 FD092 同包共存；evidence-gaps 模式下 FD092 如实 missing）
const INPUTS7 = {
  FD004: { failures: 2, lastFailureAt: NOW - 1000, now: NOW },
  FD005: { tradingDay: '20261219', calendarDay: '20261219',
    isTradingDay: true, checkedAt: NOW },
  FD017: { detail: { kind: 'plan-notice', id: 'n1', channel: 'feishu',
    receiptState: 'accepted', sentAt: NOW, code: '600000', attempts: 1 } },
  FD091: { mode: 'templates', templates: [{ id: 't1', name: '模板一' }] },
  FD118: { tradeDay: '20261219', phase: 'morning', observedAt: NOW,
    nextPhaseAt: NOW + 3600000, source: 'calendar' },
  FD119: { tradeDay: '20261219', stage: 'expansion', upCount: 3000,
    limitUpCount: 50, limitDownCount: 5, sampleSize: 5000,
    observedAt: NOW, source: 'breadth' },
  FD261: { enabled: true, mode: 'observe', riskProfile: 'balanced',
    watchCodes: ['600000'], notify: true } };
const ROUTE7 = { FD004: '/api/diag', FD005: '/api/diag',
  FD017: '/api/push-log', FD091: '/api/research/evidence-workbench',
  FD118: '/api/shortline', FD119: '/api/shortline', FD261: '/api/config' };
const TABLE52 = structuredClone(TABLE45);
for (const id of P2A7_IDS)
  Object.assign(TABLE52[ROUTE7[id]], isolatedSample(id, INPUTS7[id]).payload);

test('名册：复杂52=45+内部7，喂数路由20条，编号机器派生', () => {
  assert.equal(P2A52_COMPLEX_IDS.length, 52);
  assert.equal(new Set(P2A52_COMPLEX_IDS).size, 52);
  assert.deepEqual([...P2A7_IDS],
    ['FD004', 'FD005', 'FD017', 'FD091', 'FD118', 'FD119', 'FD261']);
  for (const id of P2A7_IDS) assert.ok(P2A52_COMPLEX_IDS.includes(id), id);
  assert.equal(P2A52_COMPLEX_IDS.filter(id => !P2A7_IDS.includes(id)).length, 45);
  assert.equal(P2A52_FEED_ROUTES.length, 20);
});

test('注入整表到逐卡：49/52 fed+consumed，3项退役不计通过', () => {
  const r = feedP2A52Cards({ injected: TABLE52 }, CAND_CTX);
  assert.equal(r.sourceKind, 'injected');
  assert.deepEqual(r.missingRoutes, []);
  assert.equal(r.fedIds.length, 49);
  assert.deepEqual(r.unfedIds.slice().sort(), ['FD050','FD083','FD084']);
  assert.deepEqual(r.byState, { consumed: 49, retired: 3 });
  assert.deepEqual(r.verdicts,
    { 'consumed-offline': 18, 'no-complex-fields': 19, undetermined: 3 });
  assert.equal(r.candidateVerdict, 'consumed-offline');
  assert.equal(r.candidateGateUsable, true);
  assert.equal(r.success, false);
  assert.equal(r.responseVerified, false);
  // 内部7 逐卡落点：C01(FD004/005) C03(FD118/119) C07/C25(FD261)
  // C11(FD017) C24/C40(FD091)
  for (const [card, ids] of [['C01', ['FD004', 'FD005']],
      ['C03', ['FD118', 'FD119']], ['C07', ['FD261']],
      ['C11', ['FD017']], ['C24', ['FD091', 'FD092']],
      ['C25', ['FD261']], ['C40', ['FD091']]]) {
    const c = r.perCard.find(x => x.cardId === card);
    for (const id of ids) assert.ok(c.consumedIds.includes(id), `${card} ${id}`);
  }
  // ctx 无 totalStocks 时自同表 matches 派生，FD119 coverage 不再恒 null
  assert.equal(r.totalStocks, 5582);
  assert.equal(r.totalStocksSource, 'matches-payload');
  const fd119 = r.perCard.find(x => x.cardId === 'C03')
    .rows.find(x => x.id === 'FD119');
  assert.equal(fd119.evidence.coveragePct, 89.57);
});

test('候选页已取子集喂数缺口：view池仅fed12/unfed40，编号如实列', () => {
  // fetchedPayloadByRoute 实际形态：state+view四池+matches
  const fetched = Object.fromEntries(
    ['/api/state', '/api/quant-picks', '/api/auction-resonance',
     '/api/intraday-strong', '/api/v6/matches']
      .map(route => [route, TABLE52[route]]));
  const feed = resolveP2A52Feed({ fetched });
  assert.equal(feed.sourceKind, 'fetched');
  assert.equal(feed.fedIds.length, 12);
  assert.equal(feed.unfedIds.length, 40);
  assert.equal(feed.missingRoutes.length, 15);
  for (const id of P2A7_IDS) assert.ok(feed.unfedIds.includes(id), id);
  const r = feedP2A52Cards({ fetched }, CAND_CTX);
  assert.equal(r.byState.consumed, 12);
  assert.equal(r.byState.missing, 37);
  assert.ok(!Object.values(r.verdicts).includes(undefined));
});

test('来源优先级整表不混表：手动>注入>已取，手动非法不落回', () => {
  const fetched = { '/api/state': TABLE52['/api/state'] };
  assert.equal(resolveP2A52Feed({ manual: {}, injected: TABLE52, fetched })
    .sourceKind, 'injected');
  const manual = resolveP2A52Feed(
    { manual: fetched, injected: TABLE52, fetched: TABLE52 });
  assert.equal(manual.sourceKind, 'manual');
  assert.equal(manual.fedIds.length, 5); // 只认手动整表，不借注入补齐
  assert.match(resolveP2A52Feed({ manual: [], injected: TABLE52 }).error,
    /路由表/);
  assert.equal(resolveP2A52Feed({}).sourceKind, 'empty');
  assert.equal(resolveP2A52Feed({ injected: { '/api/state': null, x: {} } })
    .sourceKind, 'empty');
});

test('liveEntry resolved 注入 stale 封顶逐卡，行证据保留不升级', () => {
  const stale = feedP2A52Card('C03',
    { resolved: { payload: TABLE52, sourceKind: 'injected', stale: true } },
    CAND_CTX);
  assert.equal(stale.sourceKind, 'injected');
  assert.equal(stale.verdict, 'undetermined');
  assert.ok(stale.consumedIds.includes('FD119'));
  assert.equal(stale.candidates.gateUsable, false);
  assert.match(stale.feedBlockers.join(' '), /stale/);
  const fresh = feedP2A52Card('C03',
    { resolved: { payload: TABLE52, sourceKind: 'injected', stale: false } },
    CAND_CTX);
  assert.equal(fresh.verdict, 'consumed-offline');
  assert.equal(feedP2A52Card('C99', { injected: TABLE52 }, CAND_CTX).verdict,
    'unknown-card');
});

test('totalStocks：ctx优先冲突登记，拒绝包matches不派生', () => {
  const conflict = feedP2A52Card('C03', { injected: TABLE52 },
    { ...CAND_CTX, totalStocks: 6000 });
  assert.equal(conflict.totalStocks, 6000);
  assert.equal(conflict.totalStocksSource, 'ctx');
  assert.equal(conflict.totalStocksConflict, true);
  assert.equal(conflict.rows.find(x => x.id === 'FD119')
    .evidence.coveragePct, 83.33);
  const rejected = structuredClone(TABLE52);
  rejected['/api/v6/matches'] = { ok: false, error: 'denied',
    totalStocks: 5582 };
  const r = feedP2A52Cards({ injected: rejected }, CAND_CTX);
  assert.equal(r.totalStocks, null);
  assert.equal(r.totalStocksSource, null);
  assert.ok(r.rejectedRoutes.includes('/api/v6/matches'));
});

test('中央接线后：候选页逐卡读注入经喂数适配（缺口已收口）', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  const resolve = html.slice(html.indexOf('function resolveCardPayload()'),
    html.indexOf("$('btnCard').onclick"));
  assert.match(resolve, /liveEntry\.resolvePayload/);
  assert.match(html, /p2a52CardFeedView\(id, \{ resolved: resolved\.live \}/);
  assert.match(html, /p2a52CardsFeedView\(\{ resolved: resolved\.live \}/);
  assert.match(html, /liveEntry\.dispatchLive\(rawId/);
});
