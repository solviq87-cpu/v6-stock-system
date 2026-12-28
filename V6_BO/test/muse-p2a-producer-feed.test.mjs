// P2-A 52 producer 统一供数入口（离线合成归档/行情字段，非真实回包）
import test from 'node:test';
import assert from 'node:assert/strict';
import { produceP2A52Payloads, feedP2A52FromProducers,
  P2A52_GROUPS, P2A_B4_IDS, P2A_C3_IDS }
  from '../public/nova/muse-p2a-producer-feed.mjs';
import { P2A_COMPLEX52_IDS } from '../public/nova/muse-p2a-complex52.mjs';

const NOW = Date.UTC(2026, 11, 19, 2, 0, 0); // 上海 2026-12-19 10:00
const DAY = '2026-12-19';
const CTX = { now: NOW, tradeDay: DAY,
  roster: { '600000': '浦发银行', '000001': '平安银行' } };
const cand = () => [{ code: '600000', name: '浦发银行', score: 88,
  price: 10, changePct: 1.2, source: 'pool-scan' }];
const SOURCES = {
  provenance: 'synthetic-test', tradeDay: DAY, now: NOW,
  roster: CTX.roster,
  quote: {
    observedAt: NOW - 5000,
    indices: [{ key: 'sh000001', name: '上证指数', price: 3400,
      prevClose: 3380, date: DAY }],
    observations: { '600000': { price: 10, priceType: 'latest',
      at: NOW - 5000, source: 'tencent', tradeDay: DAY,
      volume: 10000, volumeUnit: 'hands', amount: 10000000,
      amountUnit: 'CNY' } },
    kline: { amountMethod: 'reported', hasMore: false, nextEnd: null,
      rows: [{ code: '600000', date: DAY, open: 9.9, high: 10.2,
        low: 9.8, close: 10, volume: 10000, volumeUnit: 'hands',
        amount: 10000000, amountUnit: 'CNY' }] },
    breadth: { stage: 'expansion', upCount: 3000, limitUpCount: 50,
      limitDownCount: 10, sampleSize: 5582, observedAt: NOW - 5000,
      source: 'tencent' },
  },
  archive: {
    dashboardRows: cand(),
    radarItems: [{ type: 'surge', at: NOW - 1000, severity: 2,
      code: '600000', name: '浦发银行' }],
    closeSession: { tradeDate: DAY, cards: { C01: {}, C03: {} } },
    watchItems: [{ code: '600000', name: '浦发银行',
        condition: { op: '>=', threshold: 10.5 } },
      { code: '000001', name: '平安银行' }],
    watchLimit: 20,
    shortlineCandidates: cand(),
    shortline: { generatedAt: NOW - 5000, marketFrozen: false,
      snapshotRetained: false, snapshotDay: null },
    matches: { snapshotId: 's1', totalScanned: 5582,
      totalStocks: 5582, totalSignals: 1, hasMore: false,
      nextCursor: null, completeForScope: true, liveCertified: false,
      items: [{ code: '600000', name: '浦发银行', score: 88,
        hit: [{ id: 'h1', text: 'x' }] }] },
    pools: { quantPicks: { items: cand() },
      auctionResonance: { items: cand() },
      intradayStrong: { items: cand() },
      washTrend: { items: cand() } },
    holdings: { items: [{ code: '600000', name: '浦发银行',
        qty: 1000, costPrice: 9 }],
      cfg: { maxPosPct: 80, stopPct: 5, reducePct: 10, takePct: 20 } },
    pushLog: { log: [{ id: 'l1', ts: NOW - 1000, channel: 'feishu',
        status: 'accepted', code: '600000', attempts: 1 }],
      detail: { kind: 'plan-notice', noticeId: 'n1',
        channel: 'feishu', receiptState: 'accepted',
        sentAt: NOW - 1000, code: '600000', attempts: 1 } },
    pickReview: { day: DAY, status: 'done', asOf: NOW,
      rows: [{ code: '600000', name: '浦发银行', freezeHash: 'abc',
        price: 10, priceType: 'frozen-close',
        windows: [{ days: 1, price: 10.12, state: 'observed' },
          { days: 5, change: null, state: 'pending' }] }] },
    evidence: { mode: 'templates',
      templates: [{ id: 't1', name: '模板一' }] },
    capitalPolicy: { mode: 'observe', researchOnly: true,
      canNotify: false, canTrade: false },
    receiver: { status: 'available', revision: 1, focus: ['600000'],
      preferences: { minimumPriority: 2 } },
  },
  backend: {
    diag: { at: NOW, financial: { error: null },
      backoff: { failures: 0 },
      dayGuard: { tradingDay: '20261219', calendarDay: '20261219',
        isTradingDay: true, checkedAt: NOW } },
    timing: { tradeDay: '20261219', phase: 'morning',
      observedAt: NOW - 5000, nextPhaseAt: NOW + 3600000,
      source: 'market-clock' },
    lockStatus: { role: 'edit', hasPassword: true,
      hasViewPassword: false, hasBoundPhone: true,
      boundPhoneMasked: '138****0000', appVer: '1.2.3' },
    lockPhone: { bound: true, masked: '138****0000' },
    devices: [{ id: 'd1', role: 'edit', ts: NOW - 60000 }],
    viewIdleHours: 24,
    config: { revision: 3, cfgSet: { maxPosPct: 80 },
      cfgRange: { maxPosPct: { min: 0, max: 100 } },
      investmentAssistant: { enabled: true, mode: 'observe',
        riskProfile: 'balanced', watchCodes: ['600000'],
        notify: true } },
    role: 'edit',
  },
};
const clone = o => JSON.parse(JSON.stringify(o));

test('分组互斥合计52：B4 45 + C3 7 = complex52 全集', () => {
  assert.equal(P2A_B4_IDS.length, 45);
  assert.equal(P2A_C3_IDS.length, 7);
  assert.deepEqual([...P2A_B4_IDS, ...P2A_C3_IDS].sort(),
    [...P2A_COMPLEX52_IDS].sort());
  assert.equal(P2A52_GROUPS.reduce((a, g) => a + g.ids.length, 0), 52);
});

test('全供数：49 supplied，3 retired，深消费 48 consumed+1 ok-null', () => {
  const r = feedP2A52FromProducers(clone(SOURCES), CTX);
  assert.equal(r.total, 52);
  assert.deepEqual(r.missingInputs, {});
  assert.equal(r.suppliedIds.length, 49);
  assert.equal(r.b4.supplied, 42);
  assert.equal(r.c3.supplied, 7);
  assert.equal(r.b4.consumed + r.b4.okNull, 42);
  assert.equal(r.c3.consumed + r.c3.okNull, 7);
  // FD004 failures=0 -> backoff null 合契约，其余 consumed
  assert.equal(r.rows.find(x => x.id === 'FD004').deepState, 'ok-null');
  assert.equal(r.rows.filter(x => x.deepState === 'consumed').length, 48);
  for (const g of r.groups)
    assert.equal(g.convertibleCandidate, !g.rows.some(row=>row.deepState==='retired'),
      `${g.group} 阻断 ${JSON.stringify(g.rows.filter(x => x.blockers.length)
        .map(x => [x.id, x.deepState, x.blockers]))}`);
  assert.equal(r.b4.convertible, 42);
  assert.equal(r.c3.convertible, 7);
  // fdget158 形状判定双读：复杂类 needs-backend/ok-null，不 invalid
  assert.ok(r.rows.every(x =>
    ['needs-backend', 'ok-null', 'retired'].includes(x.shapeState)
    // FD161 condition 可省略：部分行无 condition 时 fdget158
    // 形状记 missing，契约合法，深消费 consumed 为准
    || (x.id === 'FD161' && x.shapeState === 'missing')));
  // producer 派生证据：持仓市值 Σqty×行情价、窗口收益复算、count 派生
  assert.equal(r.payloadByRoute['/api/holdings'].summary.market, 10000);
  const win = r.payloadByRoute['/api/decision-center/pick-review']
    .result.rows[0].windows[0];
  assert.ok(Math.abs(win.change - 1.2) < 1e-9);
  assert.equal(r.payloadByRoute['/api/quant-picks'].count, 1);
  assert.equal(r.payloadByRoute['/api/push-log'].sentToday, 1);
  // 不自证真实/不签收/脱敏不回显
  assert.equal(r.success, false);
  assert.equal(r.countsAsReal, false);
  assert.equal(r.responseVerified, false);
  assert.equal(r.provenance, 'synthetic-test');
  assert.ok(!JSON.stringify(r.rows).includes('138****0000'));
});

test('空供数：49 missingInputs + 3 retired，不填零不冒充，逐组不可转', () => {
  const r = feedP2A52FromProducers({}, CTX);
  assert.equal(r.suppliedIds.length, 0);
  assert.equal(Object.keys(r.missingInputs).length, 49);
  assert.equal(r.b4.convertible, 0);
  assert.equal(r.c3.convertible, 0);
  assert.ok(r.groups.every(g => !g.convertibleCandidate
    && g.blockerIds.length === g.total));
  assert.ok(r.rows.every(x => x.blockers.length > 0));
});

test('缺行情报价：池 quote 三条缺供数阻断，候选整行仍可消费但组不可转', () => {
  const s = clone(SOURCES);
  delete s.quote.observations;
  // 持仓行价改由归档自带，隔离 quote 缺失影响面
  s.archive.holdings.items[0].price = 10;
  const r = feedP2A52FromProducers(s, CTX);
  for (const id of ['FD182', 'FD200', 'FD229']) {
    const row = r.rows.find(x => x.id === id);
    assert.equal(row.supplied, false, id);
    assert.equal(row.convertibleCandidate, false, id);
    assert.ok(row.blockers.some(b => b.includes('observations')), id);
  }
  const wire = r.groups.find(g => g.group.startsWith('B4-wire08'));
  assert.equal(wire.convertibleCandidate, false);
  assert.deepEqual(wire.blockerIds.sort(),
    ['FD182', 'FD200', 'FD229']);
});

test('旧行情/串股/未来时点不洗白：stale/invalid 阻断对应组', () => {
  const old = clone(SOURCES);
  old.quote.observations['600000'].tradeDay = '2026-12-18';
  old.quote.observations['600000'].at = NOW - 86400000;
  const r1 = feedP2A52FromProducers(old, CTX);
  assert.equal(r1.rows.find(x => x.id === 'FD182').convertibleCandidate,
    false);
  assert.ok(['stale', 'invalid'].includes(
    r1.rows.find(x => x.id === 'FD182').deepState));

  const cross = clone(SOURCES);
  cross.archive.pools.quantPicks.items[0].name = '平安银行'; // 串名
  const r2 = feedP2A52FromProducers(cross, CTX);
  assert.equal(r2.rows.find(x => x.id === 'FD178').deepState, 'invalid');
  assert.equal(r2.groups.find(g => g.group === 'B4-候选整行')
    .convertibleCandidate, false);

  const future = clone(SOURCES);
  future.backend.timing.observedAt = NOW + 3600000;
  future.backend.timing.nextPhaseAt = NOW + 7200000;
  const r3 = feedP2A52FromProducers(future, CTX);
  assert.equal(r3.rows.find(x => x.id === 'FD118').convertibleCandidate,
    false);
});

test('C3 缺 detail/偏好不冒充：FD017/FD261 缺供数，其余 C3 可转', () => {
  const s = clone(SOURCES);
  delete s.archive.pushLog.detail;
  delete s.backend.config.investmentAssistant;
  const r = feedP2A52FromProducers(s, CTX);
  assert.deepEqual(r.c3.blockerIds.sort(), ['FD017', 'FD261']);
  assert.equal(r.c3.convertible, 5);
  assert.ok(!('result' in r.payloadByRoute['/api/push-log']));
  assert.ok(!('investmentAssistant' in r.payloadByRoute['/api/config']));
});

test('明文口令不进供数包；produce 入口与 feed 同源', () => {
  const s = clone(SOURCES);
  s.backend.lockStatus.password = 'should-not-pass';
  const p = produceP2A52Payloads(s, CTX);
  assert.ok(!JSON.stringify(p.payloadByRoute)
    .includes('should-not-pass'));
  assert.ok(p.missingInputs.FD048?.length > 0
    || p.suppliedIds.length < 52);
  const r = feedP2A52FromProducers(clone(SOURCES), CTX);
  assert.deepEqual(Object.keys(r.payloadByRoute).sort(),
    Object.keys(produceP2A52Payloads(clone(SOURCES), CTX)
      .payloadByRoute).sort());
});

test('判定真源：sources 信封拒绝/锁定整批不供数', () => {
  for (const bad of [{ ok: false }, { locked: 'locked' },
      { status: 500 }]) {
    const r = produceP2A52Payloads({ ...bad, quote: {}, archive: {},
      backend: {} }, {});
    assert.deepEqual(r.suppliedIds, []);
    assert.deepEqual(r.payloadByRoute, {});
    assert.equal(Object.keys(r.missingInputs).length, 52);
  }
});

test('C06 重放保留实际日线信封、证券身份及质量字段，拒绝和冲突不得转为证据', async () => {
  const { chartSeries } = await import('../src/core/stock-measurements.js');
  const { klineObservation } = await import('../src/core/quote-observation-view.js');
  const { paginateKlineRows } = await import('../src/core/kline-read-pagination.js');
  const code = '600000', date = '2026-12-18', now = Date.parse(date + 'T16:00:00+08:00');
  const session = d => ![0, 6].includes(new Date(d).getUTCDay());
  const history = { code, adjust: 'qfq', frequency: '1d', receivedAt: now - 100, src: 'em',
    volumeUnit: 'lots', sharesPerLot: 100, amountUnit: 'CNY', amountMethod: 'reported',
    rows: [{ date, open: 10, high: 11, low: 9.5, close: 10, volume: 800, turnover: 1, amount: 800000 }] };
  const { rows, ...metrics } = chartSeries(history, { period: 'day', code, session, now });
  const k = clone({ ok: true, code, ...paginateKlineRows(rows, { n: null, end: '' }),
    ...metrics, currentQuote: null, dataQuality: klineObservation(history, history.rows,
      { now, expectedCode: code, session }) });
  const replay = kline => feedP2A52FromProducers({ quote: { kline } },
    { now, tradeDay: date, requestCode: code });
  const fields = r => r.rows.filter(f => ['FD024', 'FD025'].includes(f.id));
  const valid = replay(k);
  assert.deepEqual(fields(valid).map(f => f.deepState), ['consumed', 'consumed']);
  assert.ok(fields(valid).every(f => f.convertibleCandidate && !f.responseVerified));
  const out = valid.payloadByRoute['/api/kline'];
  assert.equal(out.code, code);
  assert.equal(out.dataQuality.mode, 'historical-bars');
  assert.equal(out.dataQuality.verifiedLive, false);
  assert.equal(out.rows[0].volumeShares, 80000);
  assert.equal(out.rows[0].amountYuan, 800000);
  for (const patch of [{ ok: false }, { simulated: true }, { nested: { mock: true } },
    { dataQuality: { ...k.dataQuality, denied: true } }, { amountMethod: 'close-times-volume-estimate' }]) {
    const r = replay({ ...k, ...patch });
    assert.ok(fields(r).every(f => !f.supplied && !f.convertibleCandidate));
    assert.equal(r.payloadByRoute['/api/kline'], undefined);
  }
  for (const patch of [{ code: '000001' }, { period: 'month' }, { receivedAt: now + 1 },
    { sourceConflict: true }, { revoked: true }, { dataQuality: { ...k.dataQuality, withdrawn: true } },
    { dataQuality: { ...k.dataQuality, dailyBarFinalityUsable: false } },
    { rows: [{ ...k.rows[0], volume: -1, amount: -1 }] }])
    assert.ok(fields(replay({ ...k, ...patch })).every(f => !f.convertibleCandidate), JSON.stringify(patch));
});

test('C03 归档的拒绝、模拟与嵌套模拟标记在白名单投影前阻断', () => {
  const m = SOURCES.archive.matches;
  for (const patch of [{ ok: false }, { simulated: true },
    { items: [{ ...m.items[0], details: { mock: true } }] }]) {
    const r = feedP2A52FromProducers({ archive: { matches: { ...m, ...patch } } }, CTX);
    const item = r.rows.find(f => f.id === 'FD173');
    assert.equal(item.supplied, false);
    assert.equal(item.convertibleCandidate, false);
    assert.equal(r.payloadByRoute['/api/v6/matches'], undefined);
  }
});
