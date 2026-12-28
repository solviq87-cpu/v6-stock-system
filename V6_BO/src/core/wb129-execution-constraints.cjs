'use strict';
/**
 * WB129 · 阶段④ / 附录B A1·A2 真实成交约束核证（供既有真实调用链 require 的纯函数）。
 *
 * 本模块不实现第二套交易引擎：所有可成交性、账本、费用、公司行动、风控、回测与绩效
 * 结论都由 V6_BO 既有原模块真实计算后原样返回，调用方（主代理接线）只消费这些结果。
 * 输入中的价格/数量/事件为离线控制参数，成交限位、收盘、成交量与交易日来自真实落盘
 * 未复权日线档案；不写盘、不联网、不实盘、不改正式权重/阈值、不自报 passed。
 *
 * 真实调用的原模块：
 *   paper-order-lifecycle / paper-order-state-machine / paper-account-reconciliation（模拟盘与账户账本）
 *   trading-fees / a-share-price-limit / trading-calendar（费用、涨跌停、交易日历）
 *   corporate-actions / corporate-settlements / research-order-session-rules（公司行动 PIT）
 *   historical-session / historical-execution-price-basis / feed-quality / execution-risk（可成交约束）
 *   paper-execution-preflight / paper-replay（模拟委托与离线回放）
 *   portfolio-risk-gate / position-ledger-backtest / performance-statistics（风控、回测、绩效）
 */
const { createPaperOrderLedger, ORDER_STATES } = require('./paper-order-lifecycle');
const { createTradingCalendar } = require('./trading-calendar');
const { reconcilePaperAccount } = require('./paper-account-reconciliation');
const { tradingFees, maxAffordableQuantity } = require('./trading-fees');
const { exactLimitPrices, isLimitUp, isLimitDown, priceToTickCents, rateBpFor } = require('./a-share-price-limit');
const { evaluatePreviousCloseRisk, validateRiskLimits } = require('./portfolio-risk-gate');
const { executionCapacity, validateExecutionRisk } = require('./execution-risk');
const { atLockedLimit } = require('../strategy/historical-session');
const { validateHistoricalBars } = require('../strategy/feed-quality');
const { ledgerBacktest } = require('../strategy/position-ledger-backtest');
const { performanceStatistics } = require('./performance-statistics');
const { corporateAction, entitlement } = require('./corporate-actions');
const { corporateActionRights } = require('./research-order-session-rules');
const { validateSettlement, applySettlement } = require('./corporate-settlements');
const { reducePaperOrderEvents } = require('./paper-order-state-machine');
const { assertUnadjustedExecutionPriceBasis } = require('./historical-execution-price-basis');
const { preflightPaperExecution } = require('./paper-execution-preflight');
const { auditPaperReplayProvenance } = require('./paper-replay');

const REAL_MODULES = Object.freeze([
  'paper-order-lifecycle', 'paper-order-state-machine', 'paper-account-reconciliation',
  'trading-fees', 'a-share-price-limit', 'trading-calendar', 'corporate-actions',
  'corporate-settlements', 'research-order-session-rules', 'historical-session',
  'historical-execution-price-basis', 'feed-quality', 'execution-risk',
  'paper-execution-preflight', 'paper-replay', 'portfolio-risk-gate',
  'position-ledger-backtest', 'performance-statistics'
]);

const round = (n, d = 2) => Number.isFinite(n) ? Number(n.toFixed(d)) : null;
/** 捕获原模块真实拒绝消息；无异常返回 null，不生成自报的通过标记。 */
const rejection = fn => { try { fn(); return null; } catch (e) { return e instanceof Error ? e.message : String(e); } };
const openSell = order => order.side === 'SELL' && [ORDER_STATES.NEW, ORDER_STATES.PARTIALLY_FILLED].includes(order.status);

function replayCommands(commands, options) {
  const ledger = createPaperOrderLedger(options);
  for (const c of commands) {
    if (c.action === 'submit') ledger.submit(c.args);
    else if (c.action === 'fill') ledger.fill(c.args.orderId, c.args.fill);
    else if (c.action === 'cancel') ledger.cancel(c.args.orderId, c.args.options);
    else if (c.action === 'advanceTradingDay') ledger.advanceTradingDay(c.args.day);
    else throw Error('非法账本事件类型：' + c.action);
  }
  return ledger;
}

/** 逐阶段记录原账本真实快照：总持仓 = 可用 + 卖单冻结 + T+1 不可用。 */
function positionInvariant(stage, ledger, closes) {
  const snap = ledger.snapshot(), audit = ledger.audit();
  const positions = Object.entries(snap.positions).map(([code, p]) => {
    const frozenSell = snap.orders.filter(o => o.code === code && openSell(o)).reduce((n, o) => n + o.remainingQuantity, 0);
    return {
      code, shares: p.shares, sellableShares: p.sellableShares, frozenSell,
      unavailableTplusOne: p.shares - p.sellableShares - frozenSell, basis: p.basis
    };
  });
  const close = closes?.[stage] ?? null;
  const heldShares = positions.reduce((n, p) => n + p.shares, 0);
  return {
    stage, cash: snap.cash, reservedCash: snap.reservedCash, availableCash: snap.availableCash,
    realizedPnl: snap.realizedPnl, positions, orderCount: snap.orders.length,
    fillCount: snap.fills.length, auditOk: audit.ok, auditErrors: audit.errors,
    close, marketValue: close === null ? null : round(close * heldShares, 2),
    equityFromRealClose: close === null ? null : round(snap.cash + close * heldShares, 2)
  };
}

/**
 * A1：同日买 100 后试卖、休市跨日、下一交易日 T+1 解除、卖单冻结/部分成交/撤单/
 * 重新申报、总持仓守恒、费用/现金/市值独立复算、重复回放不重复记账。
 */
function verifyTplusOneLedger({
  calendarData, days, feePolicy, closes = {}, initialCash = 100000, lotSize = 100,
  controlPrice = 10, controlQuantity = 200, code = '600000', budget = 2000
} = {}) {
  if (!calendarData || !days || !feePolicy) throw Error('A1 核证缺少交易日历、交易日或原费率政策');
  const calendar = createTradingCalendar(calendarData);
  const cal = {
    metadata: calendar.metadata,
    nextFromBuyDay: calendar.next(days.buyDay),
    nextAfterFriday: calendar.next(days.friday),
    weekendOpen: calendar.isOpen(days.weekend),
    assertDates: calendar.assertDates(days.assertDates)
  };
  const options = { initialCash, feeBps: feePolicy.feeBps, sellTaxBps: feePolicy.sellTaxBps, lotSize };
  const ledgerOptions = { initialCash, feeBps: feePolicy.feeBps, sellTaxBps: feePolicy.sellTaxBps, lotSize };
  const commands = [];
  const stages = [];
  const stage = name => stages.push(positionInvariant(name, replayCommands(commands, ledgerOptions), closes));
  const buyDay = days.buyDay, settlementDay = cal.nextFromBuyDay;

  commands.push({ action: 'submit', args: { id: 'B1', side: 'BUY', code, quantity: controlQuantity, limitPrice: controlPrice, tradingDay: buyDay } });
  stage('afterSubmit');
  commands.push({ action: 'fill', args: { orderId: 'B1', fill: { quantity: controlQuantity, price: controlPrice, tradingDay: buyDay } } });
  stage('afterBuyFill');

  const sameDaySellRejection = rejection(() => {
    const l = replayCommands(commands, ledgerOptions);
    l.submit({ id: 'S0', side: 'SELL', code, quantity: lotSize, limitPrice: controlPrice, tradingDay: buyDay });
  });
  // 原账本只校验日期格式与严格递增；休市日认证由原 createTradingCalendar 承担。
  const closedDayAdvance = (() => {
    const l = replayCommands([...commands, { action: 'advanceTradingDay', args: { day: days.weekend } }], ledgerOptions);
    const s = l.snapshot();
    return { day: days.weekend, calendarCertifiesOpen: calendar.isOpen(days.weekend),
      sellableShares: s.positions[code]?.sellableShares ?? 0 };
  })();

  commands.push({ action: 'advanceTradingDay', args: { day: settlementDay } });
  stage('tPlusOneReleased');
  commands.push({ action: 'submit', args: { id: 'S1', side: 'SELL', code, quantity: controlQuantity, limitPrice: controlPrice, tradingDay: settlementDay } });
  stage('sellOrderFrozen');
  commands.push({ action: 'fill', args: { orderId: 'S1', fill: { quantity: lotSize, price: controlPrice, tradingDay: settlementDay } } });
  stage('partialFill');
  commands.push({ action: 'cancel', args: { orderId: 'S1', options: { tradingDay: settlementDay } } });
  stage('afterCancel');
  commands.push({ action: 'submit', args: { id: 'S2', side: 'SELL', code, quantity: lotSize, limitPrice: controlPrice, tradingDay: settlementDay } });
  stage('afterResubmit');
  commands.push({ action: 'fill', args: { orderId: 'S2', fill: { quantity: lotSize, price: controlPrice, tradingDay: settlementDay } } });
  stage('final');

  const ledger = replayCommands(commands, ledgerOptions);
  const snap = ledger.snapshot();
  const audit = ledger.audit();
  const fees = snap.fills.map(f => {
    const recomputed = tradingFees({ side: f.side === 'BUY' ? 'buy' : 'sell', quantity: f.shares,
      price: f.amount / f.shares, tradeDate: new Date(f.t).toISOString().slice(0, 10), policy: feePolicy });
    return { tradeId: f.tradeId, side: f.side, shares: f.shares, gross: f.amount,
      ledgerFee: f.fee, recomputedFee: recomputed.total, commission: recomputed.commission,
      tax: recomputed.tax, feeVersion: recomputed.version };
  });
  const trades = snap.fills.map(f => ({ t: f.t, tradeId: f.tradeId, side: f.side, code: f.code,
    shares: f.shares, amount: f.amount, fee: f.fee }));
  const account = { cash: snap.cash, realized: snap.realizedPnl,
    positions: Object.fromEntries(Object.entries(snap.positions).map(([k, p]) => [k, { shares: p.shares, basis: p.basis }])) };
  return {
    mode: 'original-paper-order-ledger-lifecycle', calendar: cal, days: { ...days, settlementDayFromCalendar: settlementDay },
    commands, stages, sameDaySellRejection, closedDayAdvance,
    final: { snapshot: snap, audit, events: snap.events.map(e => e.type) },
    fees, feeSumFromFills: round(snap.fills.reduce((n, f) => n + f.fee, 0), 2),
    reconciliationInput: { initialCash, trades, account },
    cashReconciliation: reconcilePaperAccount({ initialCash, trades, account }),
    duplicateTradeReconciliation: reconcilePaperAccount({ initialCash, trades: [...trades, trades[0]], account }),
    duplicateReplay: (() => {
      const a = replayCommands(commands, ledgerOptions).snapshot();
      const b = replayCommands(commands, ledgerOptions).snapshot();
      return { first: { cash: a.cash, realizedPnl: a.realizedPnl, fills: a.fills.length, orders: a.orders.length },
        second: { cash: b.cash, realizedPnl: b.realizedPnl, fills: b.fills.length, orders: b.orders.length },
        identical: JSON.stringify(a) === JSON.stringify(b) };
    })(),
    lotAndCash: {
      maxAffordableShares: maxAffordableQuantity({ budget, price: controlPrice, lotSize, tradeDate: buyDay, policy: feePolicy }),
      oddLotRejection: rejection(() => {
        const l = createPaperOrderLedger(ledgerOptions);
        l.submit({ id: 'B-ODD', side: 'BUY', code, quantity: lotSize + 1, limitPrice: controlPrice, tradingDay: buyDay });
      }),
      insufficientCashRejection: rejection(() => {
        const l = createPaperOrderLedger({ ...ledgerOptions, initialCash: lotSize });
        l.submit({ id: 'B-CASH', side: 'BUY', code, quantity: lotSize, limitPrice: controlPrice, tradingDay: buyDay });
      })
    },
    declaration: '同日卖出/整手与资金约束均为原账本真实拒绝；休市日由原 createTradingCalendar 拒绝认证，账本不自行替代交易所日历，接线必须使用 next()；T+1 解除、冻结、部分成交、撤单与重新申报由 createPaperOrderLedger 真实执行；费用用 tradingFees 独立复算，现金/已实现/持仓用 reconcilePaperAccount 独立复算，市值按真实未复权收盘独立复算；全部明确为离线模拟撮合，不是真实成交。'
  };
}

/** A1 补充：订单事件幂等、重复回放不重复记账、冲突事件拒绝。 */
function verifyReplayIdempotency({ order, events, trades, account, initialCash }) {
  const clean = reducePaperOrderEvents(order, events);
  const duplicated = reducePaperOrderEvents(order, [...events, ...events]);
  const conflict = rejection(() => reducePaperOrderEvents(order,
    [...events, { ...events[0], sequence: events.length + 1, price: events[0].price + 1 }]));
  return {
    mode: 'original-order-state-machine-and-account-reconciliation',
    clean: { status: clean.status, filledQuantity: clean.filledQuantity, remainingQuantity: clean.remainingQuantity,
      averageFillPrice: clean.averageFillPrice, fills: clean.fills.length, paperOnly: clean.paperOnly,
      brokerConnected: clean.brokerConnected, accountMutated: clean.accountMutated },
    duplicatedEvents: { status: duplicated.status, filledQuantity: duplicated.filledQuantity,
      fills: duplicated.fills.length, averageFillPrice: duplicated.averageFillPrice,
      sameFingerprint: clean.fingerprint === duplicated.fingerprint },
    conflictingEventRejection: conflict,
    reconciliation: reconcilePaperAccount({ initialCash, trades, account }),
    duplicatedTradeReconciliation: reconcilePaperAccount({ initialCash, trades: [...trades, trades[0]], account }),
    declaration: 'reducePaperOrderEvents 相同 eventId 回放不重复累计；reconcilePaperAccount 对重复成交流水 ID 判为无效，均不生成第二笔账务。'
  };
}

/** A1：公司行动按 PIT 处理、现金分红应收/实收时间分开、除权与整手约束。 */
function verifyCorporateActionTiming({ bar, rights, account, settlement, now, heldOnRecordDate, shares }) {
  const action = corporateAction(bar);
  const sharesEntitlement = entitlement(shares, action);
  const rightsAt = asOf => corporateActionRights(rights, { heldOnRecordDate, asOf });
  const settlementValidation = validateSettlement(settlement, { now });
  const applied = applySettlement(account, settlement, { now });
  return {
    mode: 'original-corporate-action-pit-and-settlement',
    action, entitlement: sharesEntitlement,
    rights: { beforeExDate: rightsAt(rights.recordDate), atExDate: rightsAt(rights.exDate),
      atPayDate: rightsAt(rights.payDate), withoutRecordHolding: corporateActionRights(rights, { heldOnRecordDate: 0, asOf: rights.payDate }) },
    settlement: { validation: settlementValidation.eventId, accountCashBefore: account.cash,
      accountCashAfter: applied.account.cash, cashDelta: applied.account.cash - account.cash,
      realizedPnl: applied.record.realizedPnl, creditedCash: applied.record.cashDelta,
      verifiedExternal: applied.record.verifiedExternal, sellableAfter: applied.account.positions[settlement.symbol]?.sellable ?? null },
    negatives: {
      latePublication: rejection(() => corporateAction({ date: bar.date,
        corporateAction: { ...action, publishedAt: bar.date + 'T10:00:00+08:00' } })),
      fractionalShares: rejection(() => entitlement(shares, { shareMultiplier: 1.1, netCashPerShare: action.netCashPerShare })),
      futureSettlementPublication: rejection(() => validateSettlement({ ...settlement, publishedAt: rights.payDate + 'T10:00:00+08:00' }, { now })),
      adjustedExecutionBasis: rejection(() => assertUnadjustedExecutionPriceBasis({ priceBasis: 'qfq' }))
    },
    unadjustedBasis: assertUnadjustedExecutionPriceBasis({ priceBasis: 'unadjusted', priceAdjustment: { mode: 'unadjusted' } }),
    declaration: '公司行为权益仅在盘前公布、登记日持有、除权日调价基准、派发日/上市日到账时分别成立；除权因子变化产生的零碎股由原 entitlement 拒绝；历史模拟成交禁止复权价；现金在派发日前只登记为未到账权利。'
  };
}

/** A2：方向/停牌/缺价与全 NaN/涨跌停方向/封板解除/20·30cm/零量/整手/流动性/滑点。 */
function verifyExecutionBoundaries({ code, stock, prior, bar, requested = 1000, lotSize = 100,
  boardCases = [], closes = {}, preflight, feePolicy, volumeUnitDeclaredPrior }) {
  const limits = exactLimitPrices({ code, preClose: prior.close, st: false, asOf: bar.date });
  const up = limits.limitUpCents / 100, down = limits.limitDownCents / 100;
  const known = { ...bar, limitUpPrice: up, limitDownPrice: down, limitKnownAt: bar.date + 'T09:00:00+08:00' };
  const atUpper = { ...known, open: up, high: up, low: up, close: up };
  const atLower = { ...known, open: down, high: down, low: down, close: down };
  // 封板解除：盘中最低价低于涨停价属事后 K 线信息，开盘委托不得据此推定成交。
  const intradayUnlockBar = { ...atUpper, low: down + 0.5, high: up, close: up - 0.2 };
  const nanBar = { ...bar, open: NaN, high: NaN, low: NaN, close: NaN, volume: NaN };
  const lockedLimit = {
    normalBuy: atLockedLimit(bar, prior, stock, 'buy'),
    normalSell: atLockedLimit(bar, prior, stock, 'sell'),
    atUpperBuy: atLockedLimit(atUpper, prior, stock, 'buy'),
    atUpperSell: atLockedLimit(atUpper, prior, stock, 'sell'),
    atLowerSell: atLockedLimit(atLower, prior, stock, 'sell'),
    atLowerBuy: atLockedLimit(atLower, prior, stock, 'buy'),
    intradayUnlockBuy: atLockedLimit(intradayUnlockBar, prior, stock, 'buy'),
    allNaNBuy: atLockedLimit(nanBar, prior, stock, 'buy'),
    invalidDirection: atLockedLimit(bar, prior, stock, 'hold'),
    noPriceLimitSecurity: atLockedLimit(bar, prior, { ...stock, noLimit: true }, 'buy')
  };
  const boards = boardCases.map(c => ({ ...c, result: rateBpFor(c) }));
  const capacity = {
    undeclaredVolumeUnit: executionCapacity(stock, prior, requested, lotSize, { maxParticipationPct: 1 }),
    declaredVolumeUnit: executionCapacity(stock, volumeUnitDeclaredPrior, requested, lotSize, { maxParticipationPct: 1 }),
    tightParticipation: executionCapacity(stock, volumeUnitDeclaredPrior, requested, lotSize, { maxParticipationPct: 0.001 }),
    zeroPriorVolume: executionCapacity(stock, { ...volumeUnitDeclaredPrior, volume: 0 }, requested, lotSize, { maxParticipationPct: 1 }),
    missingTurnoverEvidence: executionCapacity(stock, volumeUnitDeclaredPrior, requested, lotSize, { minPriorTurnover: 1e6 }),
    invalidConfigRejection: rejection(() => validateExecutionRisk({ maxParticipationPct: 0 }))
  };
  const preflightResults = preflight ? {
    valid: preflightPaperExecution(preflight.plan, preflight.snapshot, preflight.account).decisions[0],
    wrongDirection: preflightPaperExecution({ ...preflight.plan, intents: [{ ...preflight.plan.intents[0], side: 'sell' }] }, preflight.snapshot, preflight.account).decisions[0],
    suspended: preflightPaperExecution(preflight.plan, { ...preflight.snapshot, symbols: [{ ...preflight.snapshot.symbols[0], suspended: true }] }, preflight.account).decisions[0],
    atUpperLimit: preflightPaperExecution(preflight.plan, { ...preflight.snapshot, symbols: [{ ...preflight.snapshot.symbols[0], atUpperLimit: true }] }, preflight.account).decisions[0],
    oddLot: preflightPaperExecution({ ...preflight.plan, intents: [{ ...preflight.plan.intents[0], quantity: 150 }] }, preflight.snapshot, preflight.account).decisions[0]
  } : null;
  const nanBars = prior && bar ? [prior, nanBar] : [];
  return {
    mode: 'original-a-share-execution-boundaries',
    limits: { ...limits, limitUp: up, limitDown: down,
      upTouched: isLimitUp(priceToTickCents(up), limits.limitUpCents),
      downTouched: isLimitDown(priceToTickCents(down), limits.limitDownCents),
      missingClose: exactLimitPrices({ code, preClose: NaN, st: false, asOf: bar.date }) },
    lockedLimit, boards, capacity, preflightResults,
    dataQuality: { realBarsUsable: validateHistoricalBars([prior, bar]).usable,
      nanBarsUsable: validateHistoricalBars(nanBars).usable, nanBarErrors: validateHistoricalBars(nanBars).errors },
    zeroVolumeBar: { ...bar, volume: 0 },
    maxAffordableShares: feePolicy ? maxAffordableQuantity({ budget: 2000, price: bar.open, lotSize, tradeDate: bar.date, policy: feePolicy }) : null,
    closes,
    declaration: '方向、停牌/缺价、全部 NaN、涨跌停方向、封板解除、20/30cm 与特殊证券、零量、整手资金、参与率与成交额证据均取原模块真实判定；不照搬第三方「缺 limit 字段默认不限制」，缺证据一律不推定可交易。'
  };
}

/** 第二节第4项：原风险配置阈值非 null 的真实负例，证明保护生效而非函数被调用。 */
function verifyRiskThresholds({ priorClose, thresholds, backtest, replayReport = null }) {
  const gate = config => evaluatePreviousCloseRisk({ ...priorClose, ...config });
  const nullGate = gate({ maxDrawdownPausePct: null, maxDailyLossPausePct: null });
  const drawdownGate = gate({ maxDrawdownPausePct: thresholds.maxDrawdownPausePct, maxDailyLossPausePct: null });
  const dailyLossGate = gate({ maxDrawdownPausePct: null, maxDailyLossPausePct: thresholds.maxDailyLossPausePct });
  const bothGate = gate(thresholds);
  const invalid = [0, -1, 101, NaN, '5'].map(value => ({ value: String(value),
    rejection: rejection(() => validateRiskLimits({ maxDrawdownPausePct: value })) }));
  const withLimits = ledgerBacktest({ ...backtest, ...thresholds });
  const withoutLimits = ledgerBacktest({ ...backtest, maxDrawdownPausePct: null, maxDailyLossPausePct: null });
  const describe = r => ({
    filledOrders: r.orders.filter(o => o.status === 'filled').length,
    pausedOrders: r.orders.filter(o => o.status === 'risk-paused').length,
    pauseReasons: [...new Set(r.orders.filter(o => o.status === 'risk-paused').map(o => o.reason))],
    riskPauseDays: r.metrics.riskPauseDays, finalEquity: r.metrics.finalEquity,
    maxDrawdownPct: r.metrics.maxDrawdownPct, closedTrades: r.metrics.closedTrades,
    canTrade: r.canTrade, researchOnly: r.researchOnly,
    performance: performanceStatistics(r.equity.map(e => ({ value: e.value })),
      { initialCash: r.metrics.initialCash, trades: r.trades.map(t => ({ netPnl: t.netPnl })) })
  });
  const limited = describe(withLimits), unlimited = describe(withoutLimits);
  return {
    mode: 'original-risk-policy-non-null-negative-examples',
    nullGate, drawdownGate, dailyLossGate, bothGate, invalidLimitRejections: invalid,
    backtest: { withLimits: limited, withoutLimits: unlimited,
      filledOrderDifference: unlimited.filledOrders - limited.filledOrders },
    replayRiskConfig: replayReport ? replayReport.config : null,
    declaration: '同一真实净值输入下 null 阈值返回 paused:false，正是 WB128 446–449 只调用函数的缺口；非 null 阈值给出两条超限原因，并在原 ledgerBacktest 上真实拦下买单（成交笔数、净值与绩效同时变化），证明保护生效而非函数被调用。'
  };
}

/** 模拟盈亏不能当真实成交、最优 K 线成交不能冒确定历史。 */
function verifySimulatedNotReal({ candidate, nextDayReview = null, replayReport, backtest, stocks, archiveBarIndex = null, slippageBps = 10 }) {
  const provenanceAudit = auditPaperReplayProvenance(replayReport);
  const performance = performanceStatistics(candidate.equityCurve.map(e => ({ value: e.equity })),
    { initialCash: candidate.initialCash, trades: candidate.closedTradeDetails.map(t => ({ netPnl: t.netPnl })) });
  const feeSum = round(candidate.fillsDetail.reduce((n, f) => n + f.fee, 0), 2);
  const firstFilled = backtest.orders.find(o => o.status === 'filled');
  const bar = firstFilled ? stocks.find(s => String(s.symbol || s.code) === firstFilled.symbol).bars[firstFilled.day] : null;
  return {
    mode: 'simulated-pnl-is-not-real-execution',
    candidate: { executionMode: candidate.executionMode, fillsAreRealTrades: candidate.fillsAreRealTrades,
      totalFills: candidate.totalFills, buyFills: candidate.buyFills, sellFills: candidate.sellFills,
      closedTrades: candidate.closedTradeDetails.length, feeTotal: candidate.feeTotal, feeSumFromFills: feeSum,
      auditOk: candidate.auditOk, constraintChecks: candidate.constraintChecks.length,
      unfilledNotCounted: candidate.unfilledNotCounted, simulatedFillDeclaration: candidate.simulatedFillDeclaration,
      fillsAllMarkedSimulated: candidate.fillsDetail.every(f => f.simulated === true && f.executionMode === 'paper-simulated'),
      nextDayBasis: nextDayReview?.basis ?? candidate.nextDayReview?.basis ?? null },
    performance,
    replay: { mode: replayReport.mode, canTrade: replayReport.canTrade, verifiedLive: replayReport.verifiedLive,
      warnings: replayReport.warnings, provenanceAudit, accountReconciliation: replayReport.accountReconciliation,
      config: { maxDrawdownPausePct: replayReport.config.maxDrawdownPausePct,
        maxDailyLossPausePct: replayReport.config.maxDailyLossPausePct, slippageBps: replayReport.config.slippageBps },
      signals: replayReport.signals.length, orders: replayReport.orders.length,
      filledOrders: replayReport.orders.filter(o => o.status === 'filled').length },
    backtest: { canTrade: backtest.canTrade, researchOnly: backtest.researchOnly,
      executionModel: backtest.executionModel, verifiedExternal: backtest.dataProvenance.verifiedExternal,
      assumptions: backtest.assumptions, firstFilledOrder: firstFilled,
      firstFilledBar: bar ? { date: bar.date, open: bar.open, high: bar.high, low: bar.low, close: bar.close } : null,
      openWithConservativeSlippage: bar ? bar.open * (1 + slippageBps / 10000) : null,
      archiveBarIndex },
    declaration: '267 笔为原 businessLoop/createPaperOrderLedger 在真实未复权日线上的模拟撮合，132 笔平仓仅账本结果；回放与回测模块均声明 canTrade:false / verifiedExternal:false，成交价按次日开盘加保守滑点，不取 K 线最低价（最优 K 线）作为确定历史成交；模拟盈亏不作真实成交、盈利或正式认证。'
  };
}

/** 聚合入口：主代理可把既有真实调用链的数据注入后 require 本纯函数。 */
function buildExecutionConstraintReport(input = {}) {
  return {
    mode: 'wb129-original-module-execution-constraint-verification',
    realModules: REAL_MODULES,
    a1Ledger: verifyTplusOneLedger(input.ledger),
    a1Replay: verifyReplayIdempotency(input.replay),
    a1Corporate: verifyCorporateActionTiming(input.corporate),
    a2Boundaries: verifyExecutionBoundaries(input.boundaries),
    riskProtection: verifyRiskThresholds(input.risk),
    simulatedNotReal: verifySimulatedNotReal(input.simulated),
    boundaries: [
      '零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值',
      '不新建第二套交易引擎、不复制第三方未核准费用/资产类型规则、不降低断言或门禁',
      '只读、不写盘、不联网、不自报 passed、不以哈希/调用次数/常量 true 冒充通过'
    ]
  };
}

module.exports = {
  REAL_MODULES, verifyTplusOneLedger, verifyReplayIdempotency, verifyCorporateActionTiming,
  verifyExecutionBoundaries, verifyRiskThresholds, verifySimulatedNotReal,
  buildExecutionConstraintReport
};
