import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSseMargin, parseSzseMargin, buildMarginPayload,
  enrichRouteTableD, adjudicateCardAssembly }
  from '../public/nova/muse-real-cards-d.mjs';

// 真实捕获样本（2026-12-19 实取）：上交所 2026-12-18 两融汇总。
const SSE = { result: [{ opDate: '20261218', rzye: 1152846083868,
  rqylje: 18025044138, rzrqjyzl: 1170871128006 }] };
// 深交所 2026-12-17（亿元）；12-18 实测 data=[] 未出。
const SZSE17 = [{ data: [{ jrrzye: '10,405.51', jrrjye: '107.42',
  jrrzrjye: '10,512.93' }] }];

test('两融解析：沪市对账收、异日/对账不平不收，深市空不借旧日', () => {
  const sse = parseSseMargin(SSE);
  assert.equal(sse.rzBalance, 1152846083868);
  assert.equal(sse.rqBalance + sse.rzBalance, sse.totalBalance);
  assert.equal(parseSseMargin({ result: [{ ...SSE.result[0],
    opDate: '20261217' }] }), null);
  assert.equal(parseSseMargin({ result: [{ ...SSE.result[0],
    rzrqjyzl: 1 }] }), null);
  assert.equal(parseSzseMargin([{ data: [] }]), null);
  const szse = parseSzseMargin(SZSE17, '2026-12-17');
  assert.equal(szse.rzBalance, 10405.51e8);
});

test('margin 组装：单市 partial 明示，异日不拼合计', () => {
  const only = buildMarginPayload({ sse: parseSseMargin(SSE) });
  assert.equal(only.partial, true);
  assert.equal(only.sourceQuoteAt, null);
  assert.match(only.note, /单市/);
  assert.equal(only.totalBalance, 1170871128006);
  const mixed = buildMarginPayload({ sse: parseSseMargin(SSE),
    szse: parseSzseMargin(SZSE17, '2026-12-17') });
  assert.equal(mixed, null);
  assert.equal(buildMarginPayload({}), null);
});

test('enrich D：margin/kline分页/池元数据/search名册，拒绝信封剔除', () => {
  const table = {
    '/api/state': { dashboard: { indices: [] } },
    '/api/kline': { rows: [{ date: '2026-09-21' },
      { date: '2026-12-18' }] },
    '/api/wash-trend': { items: [{ code: '600000' }] },
    '/api/shortline': { candidates: [{ code: '600000' }] },
    '/api/v6/matches': { items: [{ code: '600000' }] },
    '/api/search': { items: [{ code: '600000' }] },
    '/api/diag': { ok: false, error: 'locked' },
  };
  const out = enrichRouteTableD(table, {
    margin: buildMarginPayload({ sse: parseSseMargin(SSE) }),
    scanRows: [{ code: '600000', name: '浦发银行', price: 10.41,
      changePct: -0.95 }],
    klineHasMore: true });
  assert.equal(out['/api/state'].external.items.margin.partial, true);
  assert.equal(out['/api/kline'].hasMore, true);
  assert.equal(out['/api/kline'].nextEnd, '20260921');
  assert.equal(out['/api/wash-trend'].boardFallback, false);
  assert.equal(out['/api/wash-trend'].marketFrozen, true);
  assert.equal(out['/api/shortline'].marketFrozen, true);
  assert.equal(out['/api/shortline'].snapshotRetained, true);
  assert.match(out['/api/v6/matches'].snapshotId, /^adapter-[0-9a-f]{16}$/);
  assert.equal(out['/api/search'].items[0].pct, -0.95);
  assert.match(out['/api/search'].scope, /不含科创板/);
  assert.equal(out['/api/diag'], undefined);
  // 入参不被改
  assert.equal(table['/api/state'].external, undefined);
  // hasMore 未探明（null）不供分页字段
  const out2 = enrichRouteTableD(table, { klineHasMore: null });
  assert.equal(out2['/api/kline'].hasMore, undefined);
});

test('10闭环：marketFrozen 契约字段不误杀，真锁定仍拒绝', async () => {
  const { payloadRejection, rowRejection } = await import(
    '../public/nova/muse-wiring-state.mjs');
  // C03 七池契约字段 marketFrozen（行情冻结）为真不整包拒绝，
  // 含归一变体与嵌套包装；status 业务值同口径。
  assert.equal(payloadRejection({ items: [{ code: '600000' }],
    marketFrozen: true }), null);
  assert.equal(payloadRejection({ market_frozen: true }), null);
  assert.equal(payloadRejection({ data: { marketFrozen: true,
    items: [{ code: '600000' }] } }), null);
  assert.equal(payloadRejection({ status: 'market-frozen',
    items: [{ code: '600000' }] }), null);
  assert.equal(rowRejection({ code: '600000',
    marketFrozen: true }), null);
  // 真锁定/冻结不放宽：同包另有真拒绝仍拒绝。
  assert.equal(payloadRejection({ marketFrozen: true,
    locked: true }), 'locked');
  assert.equal(payloadRejection({ accountFrozen: true }), 'locked');
  assert.equal(payloadRejection({ frozen: true }), 'locked');
  assert.equal(payloadRejection({ status: 'frozen' }), 'locked');
  assert.equal(rowRejection({ frozen: true }), 'rejected');
});

test('10闭环逐卡裁决：离线全有值不冒充真正完整，外部单列', () => {
  const mk = (cardId, valued, total, extra = {}) => ({ cardId,
    name: cardId, fullyValued: total > 0 && valued === total,
    responseVerified: false,
    indicators: { valued, total,
      missingFields: valued < total ? ['/api/x f'] : [],
      undecidedFields: [] }, ...extra });
  const out = adjudicateCardAssembly({ perCard: [
    mk('C05', 5, 5), mk('C06', 22, 25), mk('C08', 0, 12),
    mk('C10', 0, 0),
    mk('C99', 1, 1, { responseVerified: true })] });
  assert.equal(out.trulyComplete, 1);
  assert.equal(out.completeOffline, 1);
  assert.equal(out.assembling, 1);
  assert.equal(out.externalLogin, 1);
  assert.equal(out.blockedNoContract, 1);
  assert.deepEqual(out.perCard[0].external,
    ['login-backend-response']);
  assert.deepEqual(out.perCard[1].lastStep, ['/api/x f']);
  assert.deepEqual(out.perCard[4].external, []);
});
