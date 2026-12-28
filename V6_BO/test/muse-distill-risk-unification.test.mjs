import test from 'node:test';
import assert from 'node:assert/strict';
import { preTradeCheck, PRE_TRADE_CHECK_LEGACY }
  from '../public/nova/muse-distill-core.mjs';
import { preTradeRiskCheck }
  from '../public/nova/muse-distill15-backtest-risk.mjs';

// 重叠裁决1：15号版为唯一事前风控门，core 独有三项并入可选 ctx，
// core.preTradeCheck 标 legacy 禁正式入口（不删有效代码）。
const buy = { code: '600000', side: 'buy', qty: 100, price: 10, at: 1 };
const sell = { code: '600000', side: 'sell', qty: 500, price: 10, at: 1 };
const acct = { cash: 100000, sellableQty: 500 };
test('新鲜门并入15版：绑本股+宿主时钟，新鲜放行，stale/未来拒绝，缺失未判定', () => {
  const now = Date.now();
  const liveBuy = { ...buy, at: now };
  const fresh = { code: 'sh600000', price: 10, source: 'tencent',
    asOfMs: now - 1000 };
  assert.equal(preTradeRiskCheck(liveBuy, acct, {},
    { snapshot: fresh, nowMs: now }).ok, true);
  assert.equal(preTradeRiskCheck(liveBuy, acct, {},
    { snapshot: { ...fresh, asOfMs: now - 60_000 },
      nowMs: now }).reason, 'quote-not-fresh:stale');
  assert.equal(preTradeRiskCheck(liveBuy, acct, {},
    { snapshot: { ...fresh, asOfMs: now + 60_000 },
      nowMs: now }).reason, 'quote-not-fresh:future');
  assert.equal(preTradeRiskCheck(liveBuy, acct, {},
    { snapshot: {}, nowMs: now }).verdict, 'undetermined');
  assert.equal(preTradeRiskCheck(liveBuy, acct, {},
    { snapshot: null, nowMs: now }).verdict, 'undetermined');
  // 不传 ctx 维持历史回放口径，不强制新鲜门
  assert.equal(preTradeRiskCheck(buy, acct).ok, true);
});

test('停牌/涨跌停锁定并入15版：畸形标记未判定不放行', () => {
  assert.equal(preTradeRiskCheck(buy, acct, {}, { suspended: true }).reason, 'suspended');
  assert.equal(preTradeRiskCheck(sell, acct, {}, { limitLocked: true }).reason, 'limit-locked');
  assert.equal(preTradeRiskCheck(buy, acct, {}, { limitUp: true }).reason, 'limit-up-locked');
  assert.equal(preTradeRiskCheck(sell, acct, {}, { limitDown: true }).reason, 'limit-down-locked');
  assert.equal(preTradeRiskCheck(buy, acct, {}, { suspended: 'yes' }).verdict, 'undetermined');
  assert.equal(preTradeRiskCheck(buy, acct, {}, null).verdict, 'undetermined');
});

test('冻结扣减并入15版：现金/可卖按有效量，冲突与超额未判定', () => {
  // 现金100000冻结99500，有效500 < 100股*10=1000
  assert.equal(preTradeRiskCheck(buy, acct, {}, { buyFrozen: 99500 }).reason,
    'insufficient-cash');
  assert.equal(preTradeRiskCheck(buy, { ...acct, buyFrozen: 99500 }).reason,
    'insufficient-cash');
  // 可卖500冻结500，有效0
  assert.equal(preTradeRiskCheck(sell, acct, {}, { sellFrozen: 500 }).reason,
    't1-sellable-exceeded');
  // 碎股清仓按有效可卖：可卖650冻结100，有效550，卖550合法、卖50不合法
  const odd = { ...sell, qty: 550 };
  assert.equal(preTradeRiskCheck(odd, { sellableQty: 650 }, {},
    { sellFrozen: 100 }).ok, true);
  assert.equal(preTradeRiskCheck({ ...sell, qty: 50 }, { sellableQty: 650 }, {},
    { sellFrozen: 100 }).reason, 'sell-odd-lot-must-clear-all');
  // ctx 与 account 双声明冲突/负冻结/冻结超账户：未判定不任选、不填零
  assert.equal(preTradeRiskCheck(buy, { ...acct, buyFrozen: 1 }, {},
    { buyFrozen: 2 }).verdict, 'undetermined');
  assert.equal(preTradeRiskCheck(buy, acct, {}, { buyFrozen: -1 }).verdict,
    'undetermined');
  assert.equal(preTradeRiskCheck(sell, acct, {}, { sellFrozen: 501 }).verdict,
    'undetermined');
  assert.equal(preTradeRiskCheck(sell, acct, {}, { sellFrozen: 1.5 }).verdict,
    'undetermined');
});

test('core.preTradeCheck标legacy禁正式入口，未知side不再假放行', () => {
  assert.equal(PRE_TRADE_CHECK_LEGACY.legacy, true);
  assert.equal(PRE_TRADE_CHECK_LEGACY.formalEntryAllowed, false);
  assert.match(PRE_TRADE_CHECK_LEGACY.replacement, /preTradeRiskCheck/);
  const hold = preTradeCheck({ side: 'hold' }, {});
  assert.equal(hold.allowed, false); // 原反例：零检查 allowed:true
  assert.equal(hold.legacy, true);
  assert.equal(hold.formalEntryAllowed, false);
  assert.equal(hold.countsAsReal, false);
  // 有效检查逻辑保留：既有口径不变
  assert.equal(preTradeCheck({ side: 'buy', qty: 100, price: 10 },
    { cash: 100000 }).allowed, true);
  assert.equal(preTradeCheck({ side: 'sell', qty: 200 },
    { dayStartSellable: 100 }).allowed, false);
  assert.equal(preTradeCheck({ side: 'buy', qty: 100, price: 10 },
    { cash: 100000, suspended: true }).allowed, false);
});
