import test from 'node:test';
import assert from 'node:assert/strict';
import { preTradeRiskCheck, nextBarFill } from '../public/nova/muse-distill15-backtest-risk.mjs';

test('事前风控：现金/T+1/整手/流量上限', () => {
  const acct = { cash: 100000, sellableQty: 500 };
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'buy', qty: 1000, price: 10, at: 1 }, acct).ok, true);
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'buy', qty: 150, price: 10, at: 1 }, acct).reason, 'buy-lot-100');
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 600, price: 10, at: 1 }, acct).reason, 't1-sellable-exceeded');
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'buy', qty: 100, price: 10, at: 1 }, acct, { maxOrdersPerMinute: 5, ordersLastMinute: 5 }).reason, 'order-flow-cap');
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'buy', qty: 100, price: 10, at: 1 }, {}).verdict, 'undetermined');
});

test('次根撮合：防未来/未完成K/涨跌停不成交', () => {
  const bars = [
    { startAt: 100, open: 10, completed: true },
    { startAt: 200, open: 11, completed: true },
  ];
  const r = nextBarFill({ side: 'buy', qty: 100, confirmedAt: 150 }, bars, { slippageBps: 10 });
  assert.equal(r.ok, true); assert.equal(r.fillAt, 200); assert.ok(Math.abs(r.fillPrice - 11.011) < 1e-9);
  assert.equal(nextBarFill({ side: 'buy', qty: 100, confirmedAt: 150 }, [{ startAt: 200, open: 11, completed: false }]).verdict, 'undetermined');
  assert.equal(nextBarFill({ side: 'buy', qty: 100, confirmedAt: 150 }, [{ startAt: 200, open: 11, completed: true, limitUp: true }]).reason, 'limit-up-no-fill');
  assert.equal(nextBarFill({ side: 'sell', qty: 100, confirmedAt: 150 }, [{ startAt: 200, open: 11, completed: true, suspended: true }]).ok, false);
});

test('红队中3组：碎股卖出/未排序K取次根/滑点200%负价', () => {
  // 碎股卖出：可卖600卖50拒绝；清仓碎股合法；650卖550拒绝、卖650/500合法
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 50, price: 10, at: 1 }, { sellableQty: 600 }).reason, 'sell-odd-lot-must-clear-all');
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 50, price: 10, at: 1 }, { sellableQty: 50 }).ok, true);
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 550, price: 10, at: 1 }, { sellableQty: 650 }).reason, 'sell-odd-lot-must-clear-all');
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 650, price: 10, at: 1 }, { sellableQty: 650 }).ok, true);
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 500, price: 10, at: 1 }, { sellableQty: 650 }).ok, true);
  // 小数股数买卖均未判定不放行；可卖量未知时碎股也不放行
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 50.5, price: 10, at: 1 }, { sellableQty: 600 }).verdict, 'undetermined');
  assert.equal(preTradeRiskCheck({ code: '600000', side: 'sell', qty: 50, price: 10, at: 1 }, {}).verdict, 'undetermined');
  // 未排序K：取确认后最早一根（200），不取数组首个（300）
  const unsorted = [
    { startAt: 300, open: 12, completed: true },
    { startAt: 100, open: 9, completed: true },
    { startAt: 200, open: 11, completed: true },
  ];
  const r = nextBarFill({ side: 'buy', qty: 100, confirmedAt: 150 }, unsorted);
  assert.equal(r.ok, true); assert.equal(r.fillAt, 200); assert.equal(r.fillPrice, 11);
  // 最早一根未完成时不跳到更晚已完成K冒充次根
  assert.equal(nextBarFill({ side: 'buy', qty: 100, confirmedAt: 150 },
    [{ startAt: 300, open: 12, completed: true }, { startAt: 200, open: 11, completed: false }]).verdict, 'undetermined');
  // 同刻冲突K未判定，不任选造价
  assert.equal(nextBarFill({ side: 'buy', qty: 100, confirmedAt: 150 },
    [{ startAt: 200, open: 11, completed: true }, { startAt: 200, open: 12, completed: true }]).reason, 'next-bar-conflict');
  // 滑点200%（20000bps）买卖均拒绝，绝不产负价/三倍价；负滑点/NaN 不静默归零
  const bar = [{ startAt: 200, open: 11, completed: true }];
  assert.equal(nextBarFill({ side: 'sell', qty: 100, confirmedAt: 150 }, bar, { slippageBps: 20000 }).reason, 'slippage-out-of-range');
  assert.equal(nextBarFill({ side: 'buy', qty: 100, confirmedAt: 150 }, bar, { slippageBps: 20000 }).reason, 'slippage-out-of-range');
  assert.equal(nextBarFill({ side: 'sell', qty: 100, confirmedAt: 150 }, bar, { slippageBps: 10000 }).reason, 'slippage-out-of-range');
  assert.equal(nextBarFill({ side: 'sell', qty: 100, confirmedAt: 150 }, bar, { slippageBps: -5 }).reason, 'slippage-out-of-range');
  assert.equal(nextBarFill({ side: 'sell', qty: 100, confirmedAt: 150 }, bar, { slippageBps: NaN }).reason, 'slippage-out-of-range');
  const okSlip = nextBarFill({ side: 'sell', qty: 100, confirmedAt: 150 }, bar, { slippageBps: 10 });
  assert.equal(okSlip.ok, true); assert.ok(okSlip.fillPrice > 0 && okSlip.fillPrice < 11);
});
