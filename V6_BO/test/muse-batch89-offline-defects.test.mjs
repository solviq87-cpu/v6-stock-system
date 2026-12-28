// batch89: 16 组离线缺陷原反例永久回归(takeover01-06/backend-contract)。
// 每组修复前报 ok/hit/calculated/allow 或抛错,修复后整组拒绝/降级;
// 正常形状仍须通过,防过度拦截。未合并、未部署、不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankSources, dedupeBatch, pageGaps, sessionPhase,
  crossDayGuard } from '../public/nova/takeover-01.mjs';
import { dedupeMoves, moveFreshness, poolState }
  from '../public/nova/takeover-02.mjs';
import { normalizeSourceId, calcSpeed, orderBook }
  from '../public/nova/takeover-03.mjs';
import { sellableQty, tradeCost } from '../public/nova/takeover-04.mjs';
import { hitRate, payoff, strategyHealth, timeSplit }
  from '../public/nova/takeover-05.mjs';
import { sessionExpired, validateInput }
  from '../public/nova/takeover-06.mjs';
import { contractForId, validateContractList, renderContractMarkdown }
  from '../public/nova/muse-backend-contract.mjs';

test('G01 rankSources: 缺id/重复id/小数样本不打分', () => {
  const good = { id: 'a', successRate: 1, staleRate: 0,
    conflictRate: 0, samples: 100 };
  assert.equal(rankSources([good])[0].score, 1);
  const r = rankSources([{ ...good, samples: 30.5 }, good,
    { successRate: 1, staleRate: 0, conflictRate: 0, samples: 100 }]);
  assert.deepEqual(r.map(x => x.score), [null, null, null]);
});

test('G02 dedupeBatch: 1/字符串1/异对象不强转去重', () => {
  assert.equal(dedupeBatch([{ code: '600000', price: 1 },
    { code: '600000', price: 1 }]).kept.length, 1);
  assert.equal(dedupeBatch([{ code: '600000', price: 1 },
    { code: '600000', price: '1' }]).isolated.length, 1);
  assert.equal(dedupeBatch([{ code: '600000', price: { v: 1 } },
    { code: '600000', price: { v: 2 } }]).kept.length, 0);
});

test('G03 pageGaps: 小数页/小数总页/天文总页不complete', () => {
  assert.deepEqual(pageGaps([1, 3, 3], 3).missingPages, [2]);
  assert.equal(pageGaps([1.9, 2.1], 2.5).missingPages, null);
  assert.equal(pageGaps([1], 1e9).missingPages, null);
  assert.equal(pageGaps([0, 1], 2).missingPages, null);
});

test('G04 sessionPhase/crossDayGuard: 域外分钟/非法日期不猜', () => {
  assert.equal(sessionPhase({ isTradingDay: true, minutes: 600 }),
    'morning');
  assert.equal(sessionPhase({ isTradingDay: true, minutes: 9999 }),
    'unknown');
  assert.equal(sessionPhase({ isTradingDay: true, minutes: -5 }),
    'unknown');
  assert.equal(crossDayGuard({ dataDay: '2026-12-19',
    targetDay: '2026-12-19', isTradingDay: true }).allow, true);
  assert.equal(crossDayGuard({ dataDay: '2026-02-30',
    targetDay: '2026-02-30', isTradingDay: true }).allow, false);
  assert.equal(crossDayGuard(null).allow, false);
});

test('G05 dedupeMoves/moveFreshness: now非法/未来/滚动日期', () => {
  const now = Date.parse('2026-12-19T10:00:00+08:00');
  assert.equal(dedupeMoves([{ code: '600000', type: 'x',
    at: now - 1000 }], now).length, 1);
  assert.deepEqual(dedupeMoves([{ code: '600000', type: 'x',
    at: now + 1e9 }], NaN), []);
  assert.deepEqual(dedupeMoves([{ code: '600000', type: 'x', at: 0 }],
    now), []);
  assert.equal(moveFreshness('2026-02-30T10:00:00+08:00',
    '2026-03-02T10:00:30+08:00', 60000), 'unknown');
});

test('G06 poolState: 同code重复行count与codes一致', () => {
  const r = poolState({ rows: [{ code: '600000' }, { code: '600000' },
    { code: '000001' }] });
  assert.equal(r.state, 'hit');
  assert.equal(r.count, 2);
  assert.deepEqual(r.codes, ['600000', '000001']);
});

test('G07 normalizeSourceId: constructor不取原型链/非字符串不造id', () => {
  assert.equal(normalizeSourceId('腾讯行情'), 'tencent');
  assert.equal(normalizeSourceId('constructor'), 'constructor');
  assert.equal(typeof normalizeSourceId('constructor'), 'string');
  assert.equal(normalizeSourceId(Symbol('x')), '');
  assert.equal(normalizeSourceId(123), '');
});

test('G08 calcSpeed(t03): 跳变>50%/同刻冲突不产涨速', () => {
  const s = [{ code: '600000', price: 10, at: 100000 },
    { code: '600000', price: 10.3, at: 130000 }];
  assert.equal(calcSpeed(s, 60000, 130000).kind, 'calculated');
  assert.equal(calcSpeed([{ code: '600000', price: 10, at: 100000 },
    { code: '600000', price: 20, at: 130000 }], 60000, 130000).kind,
  'missing');
  assert.equal(calcSpeed([{ code: '600000', price: 10, at: 100000 },
    { code: '600000', price: 11, at: 100000 },
    { code: '600000', price: 10, at: 130000 }], 60000, 130000).kind,
  'missing');
});

test('G09 orderBook: 价差超带宽/小数档量不calculated', () => {
  const now = Date.now();
  assert.equal(orderBook({ code: '600000', at: now,
    bids: [{ price: 10, vol: 100 }],
    asks: [{ price: 10.01, vol: 50 }] }, now).kind, 'calculated');
  assert.equal(orderBook({ code: '600000', at: now,
    bids: [{ price: 10, vol: 100 }],
    asks: [{ price: 20, vol: 50 }] }, now).kind, 'missing');
  assert.equal(orderBook({ code: '600000', at: now,
    bids: [{ price: 10, vol: 1.5 }],
    asks: [{ price: 10.01, vol: 50 }] }, now).kind, 'missing');
});

test('G10 sellableQty: null不抛/别名冲突不静默取一', () => {
  assert.equal(sellableQty({ qty: 100, date: '2026-12-18' },
    '2026-12-19'), 100);
  assert.equal(sellableQty(null, '2026-12-19'), null);
  assert.equal(sellableQty({ qty: 100, quantity: 50,
    date: '2026-12-18' }, '2026-12-19'), null);
  assert.equal(sellableQty({ qty: 100, date: '2026-12-18',
    buyDate: '2026-12-19' }, '2026-12-19'), null);
});

test('G11 tradeCost: 费率超域/null费率不照算不抛', () => {
  assert.equal(tradeCost(10000, 'sell').kind, 'calculated');
  assert.equal(tradeCost(10000, 'buy', { commission: 5 }).kind,
    'missing');
  assert.equal(tradeCost(10000, 'buy', null).kind, 'missing');
});

test('G12 hitRate/payoff/strategyHealth: 域外收益/无效多数', () => {
  assert.equal(hitRate([1, -1, 2], 0.5).total, 3);
  const h = hitRate([-200, 5], 0);
  assert.equal(h.total, 1);
  assert.equal(h.invalid, 1);
  assert.equal(payoff([-200, 10]).total, 1);
  assert.equal(strategyHealth([...Array(30).fill(1),
    ...Array(1000).fill('x')]).health, 'unknown');
  assert.equal(strategyHealth(Array(30).fill(1)).health, 'healthy');
});

test('G13 timeSplit: ratios非三段/非法purge不猜', () => {
  const s = Array.from({ length: 300 }, (_, i) => ({ time: i }));
  assert.ok(timeSplit(s).test.length > 0);
  assert.equal(timeSplit(s, [0.4, 0.4], 0).kind, 'missing');
  assert.equal(timeSplit(s, [0.6, 0.2, 0.2], -5).kind, 'missing');
  assert.equal(timeSplit(s, [0.6, 0.2, 0.2], 1.5).kind, 'missing');
});

test('G14 sessionExpired: null/未来活跃/负空闲不active不抛', () => {
  assert.equal(sessionExpired({ issuedAt: 0, absoluteExpiry: 1e12,
    idleTimeoutMs: 100000, lastActiveAt: 9000 }, 10000).expired, false);
  assert.equal(sessionExpired(null, 1000).expired, true);
  assert.equal(sessionExpired({ issuedAt: 0, absoluteExpiry: 1e12,
    idleTimeoutMs: 1000, lastActiveAt: 999999999 }, 10000).expired,
  true);
  assert.equal(sessionExpired({ issuedAt: 0, absoluteExpiry: 1e12,
    idleTimeoutMs: -5, lastActiveAt: 9000 }, 10000).expired, true);
});

test('G15 validateInput: 数字代码/天文金额不ok', () => {
  assert.equal(validateInput({ code: '600000', date: '2026-12-19',
    amount: 100 }).ok, true);
  assert.equal(validateInput({ code: 600000 }).ok, false);
  assert.equal(validateInput({ code: '600000', amount: 1e308 }).ok,
    false);
});

test('G16 backend-contract: 畸形list不抛不报ok不渲染', () => {
  assert.equal(validateContractList().ok, true);
  assert.equal(validateContractList(null).ok, false);
  assert.equal(validateContractList({ contracts: [{}],
    awaitingEvidence: [] }).ok, false);
  assert.equal(contractForId('X', {}), null);
  assert.equal(renderContractMarkdown(null), '');
  assert.ok(renderContractMarkdown().length > 0);
});
