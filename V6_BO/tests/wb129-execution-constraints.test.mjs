'use strict';
/**
 * WB129 阶段④ / 附录B A1·A2 真实成交约束核证。
 * 断言只针对既有原模块的真实计算结果与真实负例；不以常量 true、自报 passed、
 * 函数调用次数或证据哈希冒充通过。所有行情来自真实落盘未复权日线档案，
 * 价格/数量/事件为离线控制参数并明确声明非真实成交。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const req = rel => require(path.join(ROOT, rel));
const archive = req('docs/validation/fayo-wb122-real-market-input-20261225.json');
const M = req('V6_BO/src/core/wb129-execution-constraints.cjs');
const { replayPaperAccount } = req('V6_BO/src/core/paper-replay.js');
const { ledgerBacktest } = req('V6_BO/src/strategy/position-ledger-backtest.js');
// 复用 WB128 已继承成果：原 businessLoop 真实运行的落盘结果（267 笔模拟成交、
// 五期限后效、132 平仓仅账本结果），不重跑、不重造、不新增分母。
const WB128 = req('docs/validation/fayo-wb128-real-verification-20261226.json');

const CODE = archive.stocks[0].symbol;                 // 600000，真实档案证券身份
const I_PRIOR = 299, I_BAR = 300;                     // 2026-08-14 / 2026-08-17
const prior = archive.stocks[0].bars[I_PRIOR], bar = archive.stocks[0].bars[I_BAR];
const stock = { symbol: CODE, code: CODE, market: 'main', isST: false, suspended: false, tradable: true };
const feePolicy = { version: 'wb129-original-8bps-5bps', feeBps: 8, minFee: 0, sellTaxBps: 5 };
const openDates = new Set(archive.tradeDates);

function calendarWindow(from, to) {
  const sessions = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    sessions.push({ date, open: openDates.has(date) });
  }
  return { schemaVersion: 1, exchange: 'SSE', source: 'wb129-real-trade-date-window', from, to, sessions };
}
const closeFriday = archive.stocks[0].bars[archive.tradeDates.indexOf('2026-08-21')].close;   // 9.05
const closeMonday = archive.stocks[0].bars[archive.tradeDates.indexOf('2026-08-24')].close;  // 9.22
const ledgerInput = {
  calendarData: calendarWindow('2026-08-21', '2026-08-24'),
  days: { buyDay: '2026-08-21', friday: '2026-08-21', weekend: '2026-08-22',
    assertDates: ['2026-08-21', '2026-08-24'] },
  feePolicy, code: CODE,
  closes: { afterSubmit: closeFriday, afterBuyFill: closeFriday, tPlusOneReleased: closeMonday,
    sellOrderFrozen: closeMonday, partialFill: closeMonday, afterCancel: closeMonday,
    afterResubmit: closeMonday, final: closeMonday }
};
const A1 = M.verifyTplusOneLedger(ledgerInput);
const stage = name => A1.stages.find(s => s.stage === name);

const corporateInput = {
  bar: { date: '2026-06-10', corporateAction: { type: 'cash-and-shares', source: 'provider-statement-1',
    netCashPerShare: 0.5, shareMultiplier: 1.5, referenceClose: 10,
    publishedAt: '2026-06-10T08:30:00+08:00', cashDate: '2026-06-10', sharesAvailableDate: '2026-06-10' } },
  rights: { id: 'div-1', kind: 'cash-dividend', amountPerShare: 0.5,
    announceDate: '2026-06-01', recordDate: '2026-06-05', exDate: '2026-06-10', payDate: '2026-06-12' },
  account: { cash: 99995.8, positions: { [CODE]: { quantity: 200, sellable: 200,
    lots: [{ quantity: 200, cost: 2001.6, price: 10, buyDate: '2026-01-05', sellableDate: '2026-01-06' }] } } },
  settlement: { kind: 'cash-dividend', eventId: 'ev-1', actionId: 'act-1', sourceRecordId: 'src-1',
    symbol: CODE, source: 'imported', provider: 'cninfo', effectiveDate: '2026-06-12',
    publishedAt: '2026-06-10T08:30:00+08:00', cashDelta: 100, basisDelta: 0, shareDelta: 0,
    expectedQuantity: 200, expectedCostBasis: 2001.6 },
  now: Date.parse('2026-06-12T09:30:00+08:00'), heldOnRecordDate: 200, shares: 200
};
const CORP = M.verifyCorporateActionTiming(corporateInput);

const fp = 'a'.repeat(64);
const boundariesInput = {
  code: CODE, stock, prior, bar, requested: 1000, lotSize: 100, feePolicy,
  volumeUnitDeclaredPrior: { ...prior, volumeUnit: 'shares' },
  closes: { priorClose: prior.close, barOpen: bar.open },
  boardCases: [
    { label: '创业板注册制20%', code: '300001', asOf: '2026-11-02' },
    { label: '北交所30%', code: '830001', asOf: '2026-11-02' },
    { label: '科创板20%', code: '688001', asOf: '2026-11-02' },
    { label: '主板ST旧口径5%', code: '600000', st: true, asOf: '2026-01-05' },
    { label: '主板2026口径10%', code: '600000', st: true, asOf: '2026-11-02' },
    { label: '创业板注册制前10%', code: '300001', asOf: '2020-01-02' },
    { label: '北交所上市前不可推定', code: '830001', asOf: '2021-01-02' }
  ],
  preflight: {
    plan: { mode: 'paper-order-intent-plan', canTrade: false, executed: false, datasetFingerprint: fp,
      intents: [{ system: 'fourteen', symbol: CODE, executionDate: bar.date, quantity: 100,
        side: 'buy', status: 'proposal-only', referencePrice: bar.open }] },
    snapshot: { datasetFingerprint: fp, asOf: bar.date, symbols: [{ symbol: CODE, price: bar.open,
      open: bar.open, complete: true, upperLimit: 10.01, lowerLimit: 8.19 }] },
    account: { cash: 100000 }
  }
};
const A2 = M.verifyExecutionBoundaries(boundariesInput);

const risksStocks = archive.stocks.slice(0, 4).map(s => ({ symbol: s.symbol, market: 'main',
  bars: s.bars.slice(0, 60).map(b => ({ ...b })) }));
const backtestOptions = { stocks: risksStocks, start: 27, end: 50, topN: 1, holdDays: 2,
  selectCandidates: () => [CODE], slippageBps: 10 };
const thresholds = { maxDrawdownPausePct: 5, maxDailyLossPausePct: 3 };
const RISK = M.verifyRiskThresholds({ priorClose: { priorEquity: 90000, priorPeak: 100000, previousEquity: 98000 },
  thresholds, backtest: backtestOptions });

// 离线回放控制夹具（明确标注为研究对照，不作真实行情或真实成交证据）。
const replayHistory = { source: 'fixture', asOf: '2026-04-30',
  stocks: [{ code: '000001', name: '研究对照样本', market: 'main',
    bars: Array.from({ length: 65 }, (_, i) => { const p = 10 + i * 0.08;
      return { date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
        open: p, high: p + 0.25, low: p - 0.2, close: p + 0.1, volume: 100000 }; }) }] };
const REPLAY = replayPaperAccount(replayHistory, { ...thresholds, slippageBps: 10 });
const BACKTEST = ledgerBacktest(backtestOptions);
const SIM = M.verifySimulatedNotReal({ candidate: WB128.business.candidate,
  nextDayReview: WB128.business.nextDayReview, replayReport: REPLAY,
  backtest: BACKTEST, stocks: risksStocks, archiveBarIndex: 28, slippageBps: 10 });

test('A1 原账本：同日买 100 后试卖被拒，下一合法交易日 T+1 解除，休市日不被认证为交易日', () => {
  assert.equal(A1.calendar.nextFromBuyDay, '2026-08-24');
  assert.equal(A1.calendar.nextAfterFriday, '2026-08-24');
  assert.equal(A1.calendar.weekendOpen, false);
  assert.equal(A1.calendar.assertDates.sessions, 2);
  assert.equal(A1.days.settlementDayFromCalendar, '2026-08-24');
  assert.equal(A1.closedDayAdvance.day, '2026-08-22');
  assert.equal(A1.closedDayAdvance.calendarCertifiesOpen, false);
  assert.match(A1.sameDaySellRejection, /可卖持仓不足或不满足T\+1/);
  assert.equal(stage('afterBuyFill').positions[0].shares, 200);
  assert.equal(stage('afterBuyFill').positions[0].sellableShares, 0);
  assert.equal(stage('afterBuyFill').positions[0].unavailableTplusOne, 200);
  assert.equal(stage('tPlusOneReleased').positions[0].sellableShares, 200);
  assert.equal(stage('tPlusOneReleased').positions[0].unavailableTplusOne, 0);
});

test('A1 原账本：卖单冻结、部分成交、撤单、重新申报，总持仓=可用+冻结+不可用且账务守恒', () => {
  assert.equal(stage('sellOrderFrozen').positions[0].sellableShares, 0);
  assert.equal(stage('sellOrderFrozen').positions[0].frozenSell, 200);
  assert.equal(stage('partialFill').positions[0].shares, 100);
  assert.equal(stage('partialFill').positions[0].frozenSell, 100);
  assert.equal(stage('partialFill').cash, 98997.1);
  assert.equal(stage('partialFill').realizedPnl, -2.1);
  assert.equal(stage('afterCancel').positions[0].sellableShares, 100);
  assert.equal(stage('afterCancel').positions[0].frozenSell, 0);
  assert.equal(stage('afterResubmit').positions[0].frozenSell, 100);
  assert.equal(stage('final').positions.length, 0);
  assert.equal(stage('final').cash, 99995.8);
  assert.equal(stage('final').realizedPnl, -4.2);
  assert.equal(stage('final').fillCount, 3);
  for (const s of A1.stages) {
    assert.equal(s.auditOk, true, s.stage);
    for (const p of s.positions) {
      assert.equal(p.sellableShares + p.frozenSell + p.unavailableTplusOne, p.shares, s.stage);
      assert.ok(p.sellableShares >= 0 && p.frozenSell >= 0 && p.unavailableTplusOne >= 0, s.stage);
    }
  }
  assert.ok(A1.final.events.includes('ORDER_CANCELLED'));
  assert.equal(A1.final.events.filter(e => e === 'ORDER_SETTLED').length, 2);
  assert.equal(A1.final.audit.ok, true);
  assert.deepEqual(A1.final.audit.errors, []);
});

test('A1 费用/现金/市值独立复算与重复回放不重复记账（含真实负例）', () => {
  assert.equal(A1.fees.length, 3);
  for (const f of A1.fees) assert.equal(f.recomputedFee, f.ledgerFee, f.tradeId);
  assert.deepEqual(A1.fees.map(f => f.recomputedFee), [1.6, 1.3, 1.3]);
  assert.equal(A1.feeSumFromFills, 4.2);
  assert.equal(A1.cashReconciliation.ok, true);
  assert.equal(A1.cashReconciliation.tradeCount, 3);
  assert.equal(A1.cashReconciliation.cash.rebuilt, 99995.8);
  assert.equal(A1.cashReconciliation.cash.diff, 0);
  assert.equal(A1.cashReconciliation.realized.rebuilt, -4.2);
  assert.equal(A1.cashReconciliation.realized.diff, 0);
  assert.equal(A1.duplicateTradeReconciliation.ok, false);
  assert.match(A1.duplicateTradeReconciliation.errors.join(';'), /重复成交流水ID/);
  assert.equal(A1.duplicateReplay.identical, true);
  assert.equal(A1.duplicateReplay.first.cash, A1.duplicateReplay.second.cash);
  assert.equal(A1.duplicateReplay.first.fills, 3);
  assert.equal(A1.duplicateReplay.second.fills, 3);
  assert.equal(stage('afterBuyFill').close, closeFriday);
  assert.equal(stage('afterBuyFill').marketValue, 1810);
  assert.equal(stage('afterBuyFill').equityFromRealClose, 99808.4);
  assert.equal(stage('partialFill').close, closeMonday);
  assert.equal(stage('partialFill').marketValue, 922);
  assert.equal(stage('partialFill').equityFromRealClose, 99919.1);
  assert.equal(A1.lotAndCash.maxAffordableShares, 100);
  assert.match(A1.lotAndCash.oddLotRejection, /整手规则/);
  assert.match(A1.lotAndCash.insufficientCashRejection, /可用资金不足/);
});

test('A1 订单状态机幂等与账本对账真实负例', () => {
  const R = M.verifyReplayIdempotency({ order: { orderId: 'S1', symbol: CODE, side: 'sell', quantity: 200 },
    events: [{ eventId: 'e1', sequence: 1, type: 'fill', quantity: 100, price: 10 },
      { eventId: 'e2', sequence: 2, type: 'fill', quantity: 100, price: 10 }],
    ...A1.reconciliationInput });
  assert.equal(R.clean.status, 'filled');
  assert.equal(R.clean.filledQuantity, 200);
  assert.equal(R.clean.fills, 2);
  assert.equal(R.clean.averageFillPrice, 10);
  assert.equal(R.clean.paperOnly, true);
  assert.equal(R.clean.brokerConnected, false);
  assert.equal(R.clean.accountMutated, false);
  assert.equal(R.duplicatedEvents.filledQuantity, 200);
  assert.equal(R.duplicatedEvents.fills, 2);
  assert.equal(R.duplicatedEvents.sameFingerprint, true);
  assert.match(R.conflictingEventRejection, /相同 eventId 对应不同事件内容/);
  assert.equal(R.reconciliation.ok, true);
  assert.equal(R.reconciliation.cash.diff, 0);
  assert.equal(R.duplicatedTradeReconciliation.ok, false);
});

test('A1 公司行动按 PIT 处理、现金分红应收/实收时间分开、除权零碎股与复权价真实负例', () => {
  assert.equal(CORP.action.type, 'cash-and-shares');
  assert.deepEqual(CORP.entitlement, { shares: 300, cash: 100 });
  assert.equal(CORP.rights.beforeExDate.rightsRecognized, false);
  assert.equal(CORP.rights.beforeExDate.priceAdjusted, false);
  assert.equal(CORP.rights.atExDate.priceAdjusted, true);
  assert.equal(CORP.rights.atExDate.cashCredited, false);
  assert.equal(CORP.rights.atExDate.pendingRight, true);
  assert.equal(CORP.rights.atPayDate.settled, true);
  assert.equal(CORP.rights.atPayDate.cashCredited, true);
  assert.equal(CORP.rights.atPayDate.pendingRight, false);
  assert.equal(CORP.rights.withoutRecordHolding.entitled, false);
  assert.equal(CORP.rights.withoutRecordHolding.cashCredited, false);
  assert.equal(CORP.settlement.cashDelta, 100);
  assert.equal(CORP.settlement.realizedPnl, 100);
  assert.equal(CORP.settlement.creditedCash, 100);
  assert.equal(CORP.settlement.verifiedExternal, false);
  assert.equal(CORP.settlement.sellableAfter, 200);
  assert.match(CORP.negatives.latePublication, /盘前公布/);
  assert.match(CORP.negatives.fractionalShares, /零碎股/);
  assert.match(CORP.negatives.futureSettlementPublication, /缺少有效来源/);
  assert.match(CORP.negatives.adjustedExecutionBasis, /未复权/);
  assert.equal(CORP.unadjustedBasis.basis, 'declared-unadjusted-unverified');
  assert.equal(CORP.unadjustedBasis.canTrade, false);
});

test('A2 涨跌停方向、封板解除、缺价/全部 NaN 与特殊证券不推定可交易', () => {
  assert.equal(A2.limits.limitUpCents, 1001);
  assert.equal(A2.limits.limitDownCents, 819);
  assert.equal(A2.limits.regime, 'main-board-2026-10pct-including-risk-warning');
  assert.equal(A2.limits.evidenceStatus, 'baseline-table-pending-2026-audit');
  assert.equal(A2.limits.upTouched, true);
  assert.equal(A2.limits.downTouched, true);
  assert.equal(A2.limits.missingClose.status, 'unknown');
  assert.equal(A2.limits.missingClose.reason, 'invalid-preclose');
  assert.equal(A2.lockedLimit.normalBuy.blocked, false);
  assert.equal(A2.lockedLimit.normalBuy.boundary, 10.01);
  assert.equal(A2.lockedLimit.normalSell.boundary, 8.19);
  assert.equal(A2.lockedLimit.atUpperBuy.blocked, true);
  assert.match(A2.lockedLimit.atUpperBuy.reason, /开盘触及涨跌停/);
  assert.equal(A2.lockedLimit.atUpperSell.blocked, false);
  assert.equal(A2.lockedLimit.atLowerSell.blocked, true);
  assert.equal(A2.lockedLimit.atLowerBuy.blocked, false);
  assert.equal(A2.lockedLimit.intradayUnlockBuy.blocked, true);
  assert.equal(A2.lockedLimit.allNaNBuy.blocked, true);
  assert.equal(A2.lockedLimit.allNaNBuy.reason, '开盘价无效');
  assert.equal(A2.lockedLimit.invalidDirection.blocked, true);
  assert.equal(A2.lockedLimit.invalidDirection.reason, '委托方向无效');
  assert.equal(A2.lockedLimit.noPriceLimitSecurity.blocked, true);
  assert.match(A2.lockedLimit.noPriceLimitSecurity.reason, /无涨跌幅限制/);
  assert.equal(A2.dataQuality.realBarsUsable, true);
  assert.equal(A2.dataQuality.nanBarsUsable, false);
  assert.ok(A2.dataQuality.nanBarErrors.some(e => /OHLCV无效/.test(e)));
});

test('A2 20/30cm/特殊证券按当日规则、零量、除权整手、保守滑点与流动性真实负例', () => {
  const rates = A2.boards.map(b => b.result.rateBp ?? b.result.reason);
  assert.deepEqual(rates, [2000, 3000, 2000, 500, 1000, 1000, 'bse-not-listed-before-2021-11-15']);
  assert.equal(A2.capacity.undeclaredVolumeUnit.shares, 0);
  assert.equal(A2.capacity.undeclaredVolumeUnit.reason, '前日成交量或股数单位未知');
  assert.equal(A2.capacity.declaredVolumeUnit.shares, 1000);
  assert.equal(A2.capacity.tightParticipation.shares, 400);
  assert.equal(A2.capacity.tightParticipation.reason, '前日流动性参与率限制');
  assert.equal(A2.capacity.zeroPriorVolume.shares, 0);
  assert.equal(A2.capacity.missingTurnoverEvidence.shares, 0);
  assert.equal(A2.capacity.missingTurnoverEvidence.reason, '前日成交额不足或未知');
  assert.match(A2.capacity.invalidConfigRejection, /成交参与率无效/);
  assert.equal(A2.preflightResults.valid.status, 'preflight-pass');
  assert.equal(A2.preflightResults.valid.estimatedGross, 909);
  assert.match(A2.preflightResults.valid.tPlusOne, /买入当日不可卖出/);
  assert.equal(A2.preflightResults.wrongDirection.reason, '委托方向或状态无效');
  assert.equal(A2.preflightResults.suspended.reason, '停牌');
  assert.equal(A2.preflightResults.atUpperLimit.reason, '涨停不可买入');
  assert.match(A2.preflightResults.oddLot.reason, /整手规则/);
  assert.ok(A2.maxAffordableShares >= 100 && A2.maxAffordableShares % 100 === 0);
  // 原回测模块：真实日线上零成交量与缺股数单位均不生成成交。
  const zeroVolumeStocks = risksStocks.map(s => ({ ...s, bars: s.bars.map(b => ({ ...b })) }));
  zeroVolumeStocks[0].bars[30].volume = 0;
  const zero = ledgerBacktest({ ...backtestOptions, stocks: zeroVolumeStocks });
  assert.ok(zero.orders.some(o => o.status === 'blocked' && o.reason === '停牌/无成交'));
  const capped = ledgerBacktest({ ...backtestOptions, maxParticipationPct: 0.001 });
  assert.equal(capped.orders.filter(o => o.status === 'filled').length, 0);
  assert.ok(capped.orders.some(o => o.reason === '前日成交量或股数单位未知'));
  const slipped = ledgerBacktest({ ...backtestOptions, slippageBps: 100 });
  assert.notEqual(slipped.orders.find(o => o.status === 'filled').price,
    BACKTEST.orders.find(o => o.status === 'filled').price);
});

test('原风险配置阈值非 null 的真实负例：保护生效而非函数被调用', () => {
  assert.equal(RISK.nullGate.paused, false);
  assert.deepEqual(RISK.nullGate.reasons, []);
  assert.equal(RISK.nullGate.drawdownPct, 10);
  assert.ok(Math.abs(RISK.nullGate.dailyLossPct - 8.16326530612245) < 1e-9);
  assert.equal(RISK.drawdownGate.paused, true);
  assert.deepEqual(RISK.drawdownGate.reasons, ['前日收盘回撤超限']);
  assert.equal(RISK.dailyLossGate.paused, true);
  assert.deepEqual(RISK.dailyLossGate.reasons, ['前日收盘单日亏损超限']);
  assert.equal(RISK.bothGate.paused, true);
  assert.equal(RISK.bothGate.reasons.length, 2);
  assert.equal(RISK.invalidLimitRejections.length, 5);
  for (const r of RISK.invalidLimitRejections) assert.match(r.rejection, /风控参数无效/);
  assert.equal(RISK.backtest.withoutLimits.pausedOrders, 0);
  assert.equal(RISK.backtest.withoutLimits.riskPauseDays, 0);
  assert.equal(RISK.backtest.withoutLimits.filledOrders, 15);
  assert.equal(RISK.backtest.withLimits.pausedOrders, 6);
  assert.equal(RISK.backtest.withLimits.riskPauseDays, 6);
  assert.equal(RISK.backtest.withLimits.filledOrders, 12);
  assert.equal(RISK.backtest.filledOrderDifference, 3);
  assert.ok(RISK.backtest.withLimits.pauseReasons.every(r => /超限/.test(r)));
  assert.notEqual(RISK.backtest.withLimits.finalEquity, RISK.backtest.withoutLimits.finalEquity);
  assert.equal(RISK.backtest.withLimits.canTrade, false);
  assert.equal(RISK.backtest.withoutLimits.researchOnly, true);
  assert.equal(RISK.backtest.withLimits.performance.observations, 24);
  assert.equal(RISK.backtest.withoutLimits.performance.observations, 24);
  // WB128 446–449 的真实落盘结果：阈值设 null 时原风险门 paused:false，只证明函数被调用。
  assert.equal(WB128.verification.riskVerification.riskGate.paused, false);
  assert.deepEqual(WB128.verification.riskVerification.riskGate.reasons, []);
  assert.ok(WB128.verification.riskVerification.riskGate.drawdownPct > 0);
});

test('模拟盈亏不能当真实成交、最优 K 线成交不能冒确定历史', () => {
  assert.equal(SIM.candidate.totalFills, 267);
  assert.equal(SIM.candidate.executionMode, 'paper-simulated');
  assert.equal(SIM.candidate.fillsAreRealTrades, false);
  assert.equal(SIM.candidate.closedTrades, 132);
  assert.equal(SIM.candidate.fillsAllMarkedSimulated, true);
  assert.equal(SIM.candidate.feeSumFromFills, SIM.candidate.feeTotal);
  assert.equal(SIM.candidate.auditOk, true);
  assert.equal(SIM.candidate.unfilledNotCounted, true);
  assert.ok(SIM.candidate.constraintChecks > 0);
  assert.match(SIM.candidate.simulatedFillDeclaration, /明确非真实成交/);
  assert.match(SIM.candidate.nextDayBasis, /132 笔平仓仅账本结果/);
  assert.equal(SIM.performance.observations, 109);
  assert.equal(SIM.performance.closedTrades, 132);
  assert.equal(SIM.replay.canTrade, false);
  assert.equal(SIM.replay.verifiedLive, false);
  assert.ok(SIM.replay.warnings.some(w => /不代表真实可成交/.test(w)));
  assert.equal(SIM.replay.provenanceAudit.ok, true);
  assert.equal(SIM.replay.accountReconciliation.ok, true);
  assert.equal(SIM.replay.config.maxDrawdownPausePct, 5);
  assert.equal(SIM.replay.config.maxDailyLossPausePct, 3);
  assert.equal(SIM.backtest.canTrade, false);
  assert.equal(SIM.backtest.researchOnly, true);
  assert.equal(SIM.backtest.executionModel, 'position-ledger');
  assert.equal(SIM.backtest.verifiedExternal, false);
  assert.ok(SIM.backtest.assumptions.some(a => /次交易日开盘执行/.test(a)));
  assert.equal(SIM.backtest.firstFilledOrder.price, SIM.backtest.openWithConservativeSlippage);
  assert.equal(SIM.backtest.firstFilledBar.date, '2025-06-19');
  assert.ok(SIM.backtest.firstFilledBar.low < SIM.backtest.firstFilledOrder.price);
  assert.ok(SIM.backtest.firstFilledOrder.price > SIM.backtest.firstFilledBar.open);
  // 复用 WB128 已继承成果：逐笔费用复算、五期限后效与 132 平仓仅账本结果。
  assert.equal(WB128.verification.costVerification.fillCount, 267);
  assert.equal(WB128.verification.costVerification.feeReconciled, true);
  assert.equal(WB128.business.nextDayReview.observed, 132);
  assert.equal(WB128.business.nextDayReview.simulatedFillsReviewed, 135);
  assert.equal(WB128.business.nextDayReview.arithmeticMismatches, 0);
  assert.equal(WB128.business.nextSessionReview.mode, 'original-review-engine-per-fill-multi-horizon');
  assert.deepEqual(WB128.business.nextSessionReview.horizons, [1, 3, 5, 10, 20]);
  assert.deepEqual(WB128.business.nextSessionReview.horizonStats.map(s => s.observed), [132, 128, 126, 120, 108]);
  assert.equal(WB128.business.nextSessionReview.closedTradesNotUsedAsReview, 132);
});

test('聚合入口可被既有真实调用链 require 且返回原模块真实结果', () => {
  const report = M.buildExecutionConstraintReport({ ledger: ledgerInput,
    replay: { order: { orderId: 'S1', symbol: CODE, side: 'sell', quantity: 200 },
      events: [{ eventId: 'e1', sequence: 1, type: 'fill', quantity: 100, price: 10 },
        { eventId: 'e2', sequence: 2, type: 'fill', quantity: 100, price: 10 }], ...A1.reconciliationInput },
    corporate: corporateInput, boundaries: boundariesInput,
    risk: { priorClose: { priorEquity: 90000, priorPeak: 100000, previousEquity: 98000 },
      thresholds, backtest: backtestOptions },
    simulated: { candidate: WB128.business.candidate, nextDayReview: WB128.business.nextDayReview,
      replayReport: REPLAY, backtest: BACKTEST, stocks: risksStocks, slippageBps: 10 } });
  assert.equal(report.mode, 'wb129-original-module-execution-constraint-verification');
  assert.equal(report.realModules.length, 18);
  assert.equal(report.a1Ledger.final.audit.ok, true);
  assert.equal(report.a1Ledger.stages.at(-1).cash, 99995.8);
  assert.equal(report.a2Boundaries.limits.limitUpCents, 1001);
  assert.equal(report.riskProtection.bothGate.reasons.length, 2);
  assert.equal(report.riskProtection.backtest.filledOrderDifference, 3);
  assert.equal(report.simulatedNotReal.candidate.totalFills, 267);
  assert.match(report.a1Corporate.negatives.fractionalShares, /零碎股/);
});
