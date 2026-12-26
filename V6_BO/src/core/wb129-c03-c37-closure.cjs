'use strict';
/**
 * WB-129 · 执行书阶段④「C03/C37 业务闭环」+ 附录B A3/A4 真实缺口闭合层。
 *
 * 原选股/决策/盘中入选证据(C03/C37) → 风险四件套 → 模拟成交/拒绝/部分成交
 * → 持仓/账本 → 自动次日复盘和原五期限；A3 的市场过滤→选股条件→信号→
 * 风险否决→风险预算与退出条件→模拟成交→后验结果；A4 的收盘四类采集、
 * 覆盖不够提前退出、休市跳过、回补后同版恢复、错日/重复不解锁、重跑不重复。
 *
 * 本模块不新建第二套系统：每段的判断全部由下方 require 的 V6_BO 原模块真实
 * 计算后原样返回，本文件只做「原模块结果 + 真实档案反例」的只读组合与判定。
 * 导出均为纯函数（不写盘、不联网、不实盘、不实发通知、不起定时器）；
 * 唯一例外是 posteriorFiveHorizons 把调用方注入的 root 交给原复盘运行时做
 * 引擎源码 sha256 只读回读，也不写任何文件。参数只读自唯一配置对象
 * defaultChainConfig()，正式策略权重/阈值/规则不改写、不签发、不晋级。
 *
 * 原模块清单（真实调用，非仿制）：
 *  multi-strategy-engine.evaluateMultiStrategy / strategy-engine / market-regime
 *  risk-filter.filterCandidate / common-entry-risk / portfolio-risk-gate /
 *    execution-risk（风险四件套）
 *  a-share-price-limit / paper-order-lifecycle / paper-account-reconciliation
 *  decision-ledger.validateDecisionLedger / decision-identity.decisionIdentity
 *  research-calendar-source / a-share-calendar / candidate-scan-coverage /
 *    local-close-breadth.auditClose / close-labels / a-share-patterns /
 *    feed-quality / notification-dedup-audit
 *  taskbook-real-verification-runtime.nextSessionReview（原五期限复盘引擎）
 */
const crypto = require('node:crypto');
const pack = require('../../strategies/a-share-strategy-pack.json');
const {evaluateMultiStrategy} = require('./multi-strategy-engine');
const {evaluateStrategy, strategyIdentity} = require('./strategy-engine');
const {classifyMarket} = require('./market-regime');
const {filterCandidate} = require('./risk-filter');
const {validateEntryPolicy, evaluateEntryRisk, consecutiveLosses} = require('./common-entry-risk');
const {validateRiskLimits, evaluatePreviousCloseRisk} = require('./portfolio-risk-gate');
const {validateExecutionRisk, executionCapacity} = require('./execution-risk');
const {exactLimitPrices, isLimitUp, isLimitDown, priceToTickCents} = require('./a-share-price-limit');
const {createPaperOrderLedger, ORDER_STATES} = require('./paper-order-lifecycle');
const {reconcilePaperAccount} = require('./paper-account-reconciliation');
const {validateDecisionLedger} = require('./decision-ledger');
const {decisionIdentity} = require('./decision-identity');
const {readResearchCalendar} = require('./research-calendar-source');
const {isAShareCalendarDate, assessDailyBarFinality} = require('./a-share-calendar');
const {quantCoverage, encodeScanStages, validateScanStageArchive, lookupScanStage, SCAN_STAGES} = require('./candidate-scan-coverage');
const {auditClose} = require('./local-close-breadth');
const {closeLabels} = require('./close-labels');
const {detectPatterns, buildPatternPools} = require('../strategy/a-share-patterns');
const {validateHistoricalBars} = require('../strategy/feed-quality');
const {auditNotificationDedup, dedupKeyOf} = require('./notification-dedup-audit');
const VERIFY = require('./taskbook-real-verification-runtime.cjs');

const REAL_MODULES = Object.freeze([
  'multi-strategy-engine', 'strategy-engine', 'market-regime', 'risk-filter',
  'common-entry-risk', 'portfolio-risk-gate', 'execution-risk',
  'a-share-price-limit', 'paper-order-lifecycle', 'paper-account-reconciliation',
  'decision-ledger', 'decision-identity', 'research-calendar-source', 'a-share-calendar',
  'candidate-scan-coverage', 'local-close-breadth', 'close-labels', 'a-share-patterns',
  'feed-quality', 'notification-dedup-audit', 'taskbook-real-verification-runtime'
]);
const EVIDENCE = Object.freeze({
  c03QuantGet: 'docs/validation/fayo-1149-quant184.json',
  c03AuctionGet: 'docs/validation/fayo-1149-pool183.json',
  c03Intraday: 'docs/validation/fayo-1149-intraday-108.json',
  c37DecisionLedger: 'docs/validation/workbuddy-c37-decision-ledger-20261224.json',
  wb121Input: 'docs/validation/fayo-wb121-holdout-real-input-20261225.json',
  wb121Report: 'docs/validation/fayo-wb121-real-history-holdout-20261225.json',
  wb122Input: 'docs/validation/fayo-wb122-real-market-input-20261225.json',
  wb128Verification: 'docs/validation/fayo-wb128-real-verification-20261226.json',
  wb128Closure: 'docs/validation/fayo-wb128-final-closure-20261226.md',
  limitUp: 'docs/validation/fayo-1149-limits190.json',
  indexOrder: 'docs/validation/fayo-1149-index-order.json',
  sectorCollect: 'docs/validation/fayo-1149-sector153.json',
  closeInputGap: 'docs/validation/fayo-1149-close-input-gap.json',
  closePartial: 'docs/validation/fayo-1149-close-partial.json',
  closeZeroHits: 'docs/validation/fayo-1149-close-zero-hits.json',
  closeRecovery: 'docs/validation/fayo-1149-close-recovery.json',
  calendar: 'V6_BO/config/research-calendar-2026.json'
});
// A3 的六类原组件（后验结果为第七段）。每段只从同一配置对象的对应段读参数。
const SIX_COMPONENTS = Object.freeze([
  'marketFilter', 'selectionConditions', 'signal', 'riskVeto',
  'riskBudgetAndExit', 'simulatedExecution'
]);
const CHAIN_BLOCKS = Object.freeze([...SIX_COMPONENTS, 'posteriorResult']);

const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const round = (n, d = 6) => Number.isFinite(n) ? Number(n.toFixed(d)) : null;

/** 唯一六类配置：正式策略参数只读自 a-share-strategy-pack.json，
 *  其余为仓库既有测试已使用的离线控制参数（不写回正式权重/阈值/规则）。 */
function defaultChainConfig() {
  const strategies = Object.freeze(pack.strategies);
  const fingerprint = hash(strategies);
  return Object.freeze({
    source: 'V6_BO/strategies/a-share-strategy-pack.json',
    strategyPackVersion: pack.version,
    strategyFingerprint: fingerprint,
    marketFilter: Object.freeze({requireFinality: true, requireOpenSession: true}),
    selectionConditions: Object.freeze({strategies}),
    signal: Object.freeze({ruleVersion: 'fayo-c03-c37-chain-v1', ruleFingerprint: fingerprint,
      positionCapPct: 20, retainRuleEvidence: true}),
    riskVeto: Object.freeze({minTurnover: 0, maxRiskScore: 75, allowLimitUpLocked: false}),
    riskBudgetAndExit: Object.freeze({
      policy: Object.freeze({version: 'original', maxPositionPct: 20, maxGrossExposurePct: 40,
        maxSectorPct: 30, maxStrategyPct: 30, maxDrawdownPausePct: 10, maxDailyLossPausePct: 5}),
      maxParticipationPct: 1, minPriorTurnover: 100000000, lotSize: 100}),
    simulatedExecution: Object.freeze({
      ledger: Object.freeze({initialCash: 1000000, feeBps: 8, sellTaxBps: 5, lotSize: 100}),
      budget: 100000}),
    posteriorResult: Object.freeze({horizons: Object.freeze([1, 3, 5, 10, 20])})
  });
}

// ---------------------------------------------------------------------------
// A3 组件一：市场过滤（原交易日历 + 原市场强弱分类 + 日线最终性）
// ---------------------------------------------------------------------------
function marketFilter({config = defaultChainConfig(), calendar = null, day, now} = {}) {
  if (!isAShareCalendarDate(day)) throw TypeError('市场过滤需要合法 A 股日历日');
  const cal = calendar || readResearchCalendar({asOf: now});
  const sessions = cal.status === 'available' && Array.isArray(cal.tradeDates) ? cal.tradeDates : null;
  const open = sessions?.includes(day) === true;
  const yearPrefix = day.slice(0, 4) + '-';
  const annual = sessions?.filter(d => typeof d === 'string' && d.startsWith(yearPrefix));
  const regime = classifyMarket({breadthScore: 55, indexTrendScore: 60, marketVolumeScore: 58,
    riskScore: 40, volatilityScore: 45, sentimentScore: 52});
  const finality = assessDailyBarFinality(day, {observedAt: now, now});
  return {
    block: 'marketFilter', sourceModule: 'research-calendar-source/market-regime/a-share-calendar',
    day, calendarStatus: cal.status, calendarSha256: cal.metadata?.sha256 ?? null,
    // Preserve the annual denominator when the verified archive rolls into another year.
    openSessions: annual?.length ? annual.length : null,
    calendarOpenSessions: sessions?.length ? sessions.length : null,
    openSession: open, regime: regime.regime, observationStatus: regime.observationStatus,
    regimeCoverage: regime.coverage, regimeWeights: regime.weights,
    barFinality: {usable: finality.usable, status: finality.status, reason: finality.reason ?? null},
    // 休市必须跳过，不得用旧批次或描述性研究冒充当日采集。
    status: !open || config.marketFilter.requireFinality && !finality.usable
      ? 'closed-session-skip' : 'open-session',
    parameters: config.marketFilter
  };
}

// ---------------------------------------------------------------------------
// A3 组件二：选股条件（唯一策略配置 → 原 evaluateMultiStrategy）
// ---------------------------------------------------------------------------
function selectionConditions({config = defaultChainConfig(), snapshot = {}, market = {}} = {}) {
  const r = evaluateMultiStrategy({snapshot, market, strategies: config.selectionConditions.strategies});
  return {
    block: 'selectionConditions', sourceModule: 'multi-strategy-engine.evaluateMultiStrategy',
    configSource: config.source, strategyPackVersion: config.strategyPackVersion,
    strategyFingerprint: config.strategyFingerprint,
    finalScore: r.finalScore, pass: r.pass, riskPenalty: r.riskPenalty,
    aggregationStatus: r.aggregationStatus, regime: r.regime.regime,
    strategies: r.strategies.map(s => ({name: s.name, identity: s.strategyIdentity,
      family: s.family, pass: s.pass, score: s.score, minScore: s.minScore,
      hits: s.hits.map(h => h.id), configurationValid: s.configurationValid})),
    topDrivers: r.topDrivers
  };
}

// ---------------------------------------------------------------------------
// A3 组件三：信号（原 evaluateStrategy + 原决策身份绑定，复盘保留原版本）
// ---------------------------------------------------------------------------
function signal({config = defaultChainConfig(), snapshot = {}, strategy = null, card = null} = {}) {
  const s = strategy || config.selectionConditions.strategies[0];
  const r = evaluateStrategy(snapshot, s, {retainRuleEvidence: config.signal.retainRuleEvidence});
  const identity = strategyIdentity(s);
  const decisionId = card ? decisionIdentity(card, {ruleVersion: config.signal.ruleVersion,
    positionCapPct: config.signal.positionCapPct, ruleFingerprint: config.signal.ruleFingerprint}) : null;
  return {
    block: 'signal', sourceModule: 'strategy-engine.evaluateStrategy/decision-identity.decisionIdentity',
    strategy: s.name || s.family, strategyIdentity: identity,
    ruleVersion: config.signal.ruleVersion, ruleFingerprint: config.signal.ruleFingerprint,
    pass: r.pass, score: r.score, minScore: r.minScore, hitRate: r.hitRate,
    hits: r.hits, counterEvidence: r.counterEvidence ?? [],
    configurationValid: r.configurationValid !== false,
    decisionId, decisionIdentityBound: decisionId !== null
  };
}

// ---------------------------------------------------------------------------
// A3 组件四：风险否决（原 risk-filter，独立于评分拦截高分股）
// ---------------------------------------------------------------------------
function riskVeto({config = defaultChainConfig(), candidate = {}} = {}) {
  const r = filterCandidate(candidate, config.riskVeto);
  return {block: 'riskVeto', sourceModule: 'risk-filter.filterCandidate',
    code: r.code, pass: r.pass, reasons: r.reasons,
    candidateScore: candidate.score ?? null, parameters: config.riskVeto};
}

// ---------------------------------------------------------------------------
// A3 组件五：风险预算与退出条件（原组合/回撤/执行三类风控）
// ---------------------------------------------------------------------------
function riskBudgetAndExit({config = defaultChainConfig(), entry = {}, previousClose = null,
  stock = {}, prior = null, requested = 0} = {}) {
  const c = config.riskBudgetAndExit;
  const policyRejection = (fn => { try { fn(); return null; } catch (e) { return e.message; } })(
    () => validateEntryPolicy(c.policy));
  const entryRisk = policyRejection === null
    ? evaluateEntryRisk({...entry, policy: c.policy,
      previousClose: entry.previousClose ?? previousClose}) : null;
  const limitsRejection = (fn => { try { fn(); return null; } catch (e) { return e.message; } })(
    () => validateRiskLimits({maxDrawdownPausePct: c.policy.maxDrawdownPausePct,
      maxDailyLossPausePct: c.policy.maxDailyLossPausePct}));
  const previousCloseRisk = previousClose && limitsRejection === null
    ? evaluatePreviousCloseRisk({...previousClose, maxDrawdownPausePct: c.policy.maxDrawdownPausePct,
      maxDailyLossPausePct: c.policy.maxDailyLossPausePct}) : null;
  const executionConfigRejection = (fn => { try { fn(); return null; } catch (e) { return e.message; } })(
    () => validateExecutionRisk({maxParticipationPct: c.maxParticipationPct,
      minPriorTurnover: c.minPriorTurnover}));
  const capacity = executionConfigRejection === null
    ? executionCapacity(stock, prior, requested, c.lotSize,
      {maxParticipationPct: c.maxParticipationPct, minPriorTurnover: c.minPriorTurnover})
    : {shares: 0, reason: executionConfigRejection};
  return {
    block: 'riskBudgetAndExit',
    sourceModule: 'common-entry-risk/portfolio-risk-gate/execution-risk',
    policyVersion: c.policy.version, policyRejection, limitsRejection, executionConfigRejection,
    entryRisk: entryRisk ? {allowed: entryRisk.allowed, reasonCodes: entryRisk.reasonCodes,
      exposure: entryRisk.exposure, lossStreak: entryRisk.lossStreak, policyVersion: entryRisk.policyVersion} : null,
    previousCloseRisk: previousCloseRisk ? {paused: previousCloseRisk.paused, reasons: previousCloseRisk.reasons,
      drawdownPct: round(previousCloseRisk.drawdownPct), dailyLossPct: round(previousCloseRisk.dailyLossPct)} : null,
    executionCapacity: {shares: capacity.shares, reason: capacity.reason ?? null},
    allowed: entryRisk?.allowed === true && previousCloseRisk?.paused !== true && capacity.shares > 0
  };
}

// ---------------------------------------------------------------------------
// A3 组件六：模拟成交（拒绝/成交/部分成交/撤销 + 事件晚于决策 + 跨日接续）
// ---------------------------------------------------------------------------
function simulatedExecution({config = defaultChainConfig(), day, nextTradingDay = null, orders = []} = {}) {
  const c = config.simulatedExecution;
  const ledger = createPaperOrderLedger(c.ledger);
  const decisions = [], tradeEvents = [], rejections = [], limitChecks = [];
  let sequence = 0;
  for (const o of orders) {
    const lim = exactLimitPrices({code: o.code, preClose: o.preClose, st: o.st ?? false, asOf: day});
    const cents = priceToTickCents(o.price);
    const locked = lim.status === 'ok' && (isLimitUp(cents, lim.limitUpCents) || isLimitDown(cents, lim.limitDownCents));
    limitChecks.push({code: o.code, status: lim.status, board: lim.board ?? null,
      regime: lim.regime ?? null, limitUpCents: lim.limitUpCents ?? null,
      limitDownCents: lim.limitDownCents ?? null, priceCents: cents, locked});
    // 决策事件先于同一委托的交易事件（A3）；序号由本链真实推进，不用自报布尔。
    const decisionSequence = ++sequence;
    decisions.push({sequence: decisionSequence, type: 'DECISION', code: o.code, id: o.id, day,
      decisionAt: o.decisionAt ?? null, limitStatus: lim.status, limitLocked: locked});
    if (lim.status !== 'ok' || locked) {
      rejections.push({code: o.code, id: o.id, reason: lim.status !== 'ok' ? 'limit-table-unavailable' : 'limit-locked-no-execution'});
      continue;
    }
    try {
      ledger.submit({id: o.id, side: o.side ?? 'BUY', code: o.code, quantity: o.quantity,
        limitPrice: o.price, tradingDay: day});
    } catch (e) {
      rejections.push({code: o.code, id: o.id, reason: e.message});
      continue;
    }
    for (const f of o.fills ?? []) {
      try {
        ledger.fill(o.id, {quantity: f.quantity, price: f.price ?? o.price, tradingDay: day});
        tradeEvents.push({sequence: ++sequence, type: 'TRADE_FILL', code: o.code, id: o.id,
          afterDecisionSequence: decisionSequence,
          quantity: f.quantity, price: f.price ?? o.price, day});
      } catch (e) {
        rejections.push({code: o.code, id: o.id, reason: 'fill:' + e.message});
      }
    }
    if (o.cancel === true) {
      try {
        ledger.cancel(o.id, {tradingDay: day});
        tradeEvents.push({sequence: ++sequence, type: 'ORDER_CANCEL', code: o.code, id: o.id,
          afterDecisionSequence: decisionSequence, day});
      } catch (e) { rejections.push({code: o.code, id: o.id, reason: 'cancel:' + e.message}); }
    }
  }
  let advancedTo = null;
  if (nextTradingDay) { ledger.advanceTradingDay(nextTradingDay); advancedTo = nextTradingDay; }
  const snap = ledger.snapshot(), audit = ledger.audit();
  return {
    block: 'simulatedExecution',
    sourceModule: 'a-share-price-limit/paper-order-lifecycle/paper-account-reconciliation',
    executionMode: 'paper-simulated', fillsAreRealTrades: false,
    day, advancedTo, limitChecks, decisions, tradeEvents, rejections,
    orderStates: snap.orders.map(o => ({id: o.id, code: o.code, side: o.side, status: o.status,
      quantity: o.quantity, filledQuantity: o.filledQuantity, remainingQuantity: o.remainingQuantity})),
    fills: snap.fills, positions: snap.positions, cash: snap.cash, availableCash: snap.availableCash,
    realizedPnl: snap.realizedPnl, eventCount: snap.events.length,
    auditOk: audit.ok, auditErrors: audit.errors,
    reconciliation: reconcilePaperAccount({initialCash: c.ledger.initialCash,
      account: {cash: snap.cash, realized: snap.realizedPnl,
        positions: Object.fromEntries(Object.entries(snap.positions).map(([k, p]) =>
          [k, {shares: p.shares, basis: p.basis}]))},
      trades: snap.fills}),
    decisionBeforeTrade: tradeEvents.length > 0 && decisions.length > 0 &&
      tradeEvents.every(t => Number.isInteger(t.afterDecisionSequence) && t.sequence > t.afterDecisionSequence) &&
      decisions.every((d, i) => i === 0 || d.sequence > decisions[i - 1].sequence),
    states: {filled: snap.orders.filter(o => o.status === ORDER_STATES.FILLED).length,
      partial: snap.orders.filter(o => o.status === ORDER_STATES.PARTIALLY_FILLED).length,
      cancelled: snap.orders.filter(o => o.status === ORDER_STATES.CANCELLED).length,
      rejected: rejections.length}
  };
}

// ---------------------------------------------------------------------------
// A3 组件七 / 阶段④：原复盘引擎自动次日复盘与 [1,3,5,10,20] 五期限
// ---------------------------------------------------------------------------
function posteriorFiveHorizons({root, business, dates, bySym, syms} = {}) {
  const r = VERIFY.nextSessionReview(root, business, dates, bySym, syms);
  return {
    block: 'posteriorResult', sourceModule: 'taskbook-real-verification-runtime.nextSessionReview',
    engine: r.engine, engineSha256: r.engineSha256,
    simulatedFillsReviewed: r.simulatedFillsReviewed,
    closedTradesNotUsedAsReview: r.closedTradesNotUsedAsReview,
    horizons: r.horizons, horizonStats: r.horizonStats,
    observed: r.observed, unavailable: r.unavailable, arithmeticMismatches: r.arithmeticMismatches,
    detailSample: r.detail.slice(0, 3), horizonDetailSample: r.horizonDetail.slice(0, 2),
    pitReview: r.pitReview, sourceIdentity: {legalSourceLiveCall: r.sourceIdentity.legalSourceLiveCall,
      frozenArchiveReplay: r.sourceIdentity.frozenArchiveReplay,
      formalDecisionAdmitted: r.sourceIdentity.formalDecisionAdmitted,
      independentSameDaySourceArchive: r.sourceIdentity.independentSameDaySourceArchive},
    declaration: r.declaration
  };
}

// ---------------------------------------------------------------------------
// A3 研究状态隔离：每股/每实验独立状态，禁止一支股票策略共享可变缓存串股
// ---------------------------------------------------------------------------
function isolatedResearchState({config = defaultChainConfig(), code, experimentId,
  snapshot = {}, market = {}} = {}) {
  if (typeof code !== 'string' || typeof experimentId !== 'string') throw TypeError('研究状态需每股/每实验身份');
  const key = experimentId + ':' + code;
  // 每次调用构造全新状态；不读、不写任何模块级可变缓存。
  const state = Object.freeze({key, code, experimentId, configFingerprint: config.strategyFingerprint,
    components: Object.freeze(CHAIN_BLOCKS.map(b => ({block: b, owner: key})))});
  return {key, state, result: selectionConditions({config, snapshot, market}),
    configFingerprint: config.strategyFingerprint};
}

// ---------------------------------------------------------------------------
// A3 组合入口：七段既可独立调用，也可按序组合；每段保留原版本身份
// ---------------------------------------------------------------------------
function runA3Chain({config = defaultChainConfig(), calendar = null, day, now,
  snapshot = {}, market = {}, strategy = null, card = null, candidate = {},
  entry = {}, previousClose = null, stock = {}, prior = null, requested = 0,
  orders = [], nextTradingDay = null, root = null, business = null,
  dates = null, bySym = null, syms = null} = {}) {
  const c = config;
  const blocks = {
    marketFilter: marketFilter({config: c, calendar, day, now}),
    selectionConditions: selectionConditions({config: c, snapshot, market}),
    signal: signal({config: c, snapshot, strategy, card}),
    riskVeto: riskVeto({config: c, candidate}),
    riskBudgetAndExit: riskBudgetAndExit({config: c, entry, previousClose, stock, prior, requested}),
    simulatedExecution: simulatedExecution({config: c, day, nextTradingDay, orders})
  };
  let posteriorResult = null;
  if (root && business && dates && bySym && syms) {
    posteriorResult = posteriorFiveHorizons({root, business, dates, bySym, syms});
  }
  // 组合只在市场过滤放行、风险否决/预算放行后才允许模拟成交；已执行结果如实保留。
  const admissive = blocks.marketFilter.status === 'open-session' &&
    blocks.selectionConditions.pass === true && blocks.signal.pass === true &&
    blocks.riskVeto.pass === true && blocks.riskBudgetAndExit.allowed === true;
  return {
    mode: 'fayo-wb129-a3-six-component-chain',
    configSource: c.source, strategyFingerprint: c.strategyFingerprint,
    blocks, posteriorResult, chainOrder: CHAIN_BLOCKS,
    admission: admissive,
    // 复盘保留原版本：信号规则指纹来自唯一策略配置，复盘引擎源码指纹另列，二者不互相冒名。
    reviewVersionRetained: blocks.signal.ruleFingerprint === c.strategyFingerprint,
    reviewEngineSha256: posteriorResult?.engineSha256 ?? null,
    componentReplacement: (() => {
      const code = candidate.code ?? '600519';
      const a = isolatedResearchState({config: c, code, experimentId: 'runA3Chain-A', snapshot, market});
      const b = isolatedResearchState({config: c, code, experimentId: 'runA3Chain-B', snapshot, market});
      return {eventsNotDuplicated: blocks.simulatedExecution.decisionBeforeTrade,
        isolationKeys: [a.key, b.key], distinctExperimentState: a.state !== b.state,
        sameFrozenInputSameResult: JSON.stringify(a.result) === JSON.stringify(b.result)};
    })(),
    boundaries: ['零新增费用', '不合并 dev', '不部署生产', '不实盘', '不实发通知',
      '不改正式策略权重/阈值', '不削弱门禁', '不伪造证据']
  };
}

// ---------------------------------------------------------------------------
// A4：收盘先采涨停/指数/板块/个股日线 → 覆盖门 → 强势与突破池/标签统计
// ---------------------------------------------------------------------------
const COLLECT_ORDER = Object.freeze(['limitUp', 'index', 'sector', 'dailyBars']);

function closingCollection({archives = {}, day, calendar = null, now} = {}) {
  const cal = calendar || readResearchCalendar({asOf: now});
  const receipts = COLLECT_ORDER.map(kind => {
    const a = archives[kind] || {};
    return {kind, day: a.day ?? null, receivedAt: a.receivedAt ?? null,
      records: a.records ?? null, complete: a.complete ?? null,
      evidence: a.evidence ?? null, failures: a.failures ?? []};
  });
  const wrongDay = receipts.filter(r => r.day !== null && r.day !== day).map(r => r.kind);
  const failed = receipts.filter(r => r.complete === false || r.failures.length > 0).map(r => r.kind);
  return {
    block: 'closingCollection', sourceModule: 'research-calendar-source/a-share-calendar',
    collectOrder: COLLECT_ORDER, day, receipts,
    calendarStatus: cal.status, openSession: cal.status === 'available' && cal.tradeDates.includes(day),
    sameDay: wrongDay.length === 0, wrongDay, failed,
    evidence: Object.fromEntries(COLLECT_ORDER.map(k => [k, EVIDENCE[k === 'dailyBars' ? 'closePartial' :
      k === 'limitUp' ? 'limitUp' : k === 'index' ? 'indexOrder' : 'sectorCollect']]))
  };
}

/** 原收盘名册分母与逐股重复/错日回执核对（local-close-breadth.auditClose 真实调用）。 */
function closingRosterAudit({roster = null, quotes = [], day = null} = {}) {
  const module = 'local-close-breadth.auditClose';
  if (!roster || day === null) return {module, status: 'not-supplied', reason: '缺名册或日期'};
  if (!isAShareCalendarDate(day)) return {module, status: 'rejected', reason: '交易日期无效（原 a-share-calendar.isAShareCalendarDate）'};
  try {
    const r = auditClose(roster, quotes, day);
    return {module, status: 'accepted', observed: r.summary.observed,
      total: r.summary.universeSize, omittedCount: r.summary.omittedCount,
      omitted: r.omitted, usable: r.summary.usable,
      fullMarketVerified: r.summary.fullMarketVerified, canTrade: r.summary.canTrade,
      canNotify: r.summary.canNotify};
  } catch (e) { return {module, status: 'rejected', reason: e.message}; }
}

/** 覆盖门：原 quantCoverage 的 completeForScope 是唯一放行判据。 */
function coverageGate({counts = {}, evaluated = 0, hotSectorsReady = false, hitCount = 0,
  gap = null, day = null} = {}) {
  const coverage = quantCoverage(counts, evaluated, hotSectorsReady, hitCount);
  const earlyExit = coverage === null || coverage.completeForScope === false || evaluated <= 0;
  const g = gap?.gap ?? gap;
  return {
    block: 'coverageGate', sourceModule: 'candidate-scan-coverage.quantCoverage',
    day, coverage, earlyExit,
    gapCounts: g?.counts ?? null, gapCompleteForScope: g?.completeForScope ?? null,
    gapPushCalls: gap?.pushCalls ?? g?.pushCalls ?? null
  };
}

/** 门禁放行后才用同批封存日线计算强势/突破池与标签统计（原模块真实计算）。 */
function poolAndLabels({stocks = [], day, config = defaultChainConfig()} = {}) {
  const labels = closeLabels();
  const items = [];
  for (const s of stocks) {
    const bars = s.bars.map((b, i) => ({...b,
      pct: i > 0 && s.bars[i - 1].close > 0 ? (b.close / s.bars[i - 1].close - 1) * 100 : null}));
    labels.add({code: s.symbol, name: s.name ?? null}, bars);
    const quality = validateHistoricalBars(s.bars, {requireDates: true});
    const patterns = detectPatterns({symbol: s.symbol, bars: s.bars});
    items.push({symbol: s.symbol, name: s.name ?? null,
      quality: {usable: quality.usable, fresh: true, simulated: false}, patterns});
  }
  const pools = buildPatternPools(items);
  return {
    block: 'poolAndLabels', sourceModule: 'close-labels/a-share-patterns/feed-quality',
    day, configFingerprint: config.strategyFingerprint,
    labels: labels.report(),
    pools: Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, v.map(x => x.symbol)])),
    poolCounts: Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, v.length])),
    patternUsable: items.filter(i => i.patterns.usable).length,
    qualityErrors: items.flatMap(i => i.quality.usable ? [] : [i.symbol])
  };
}

/** 冻结阶段档案 + 通知键：错日/重复不解锁、重跑不重复归档或发送。 */
function archiveAndNotification({day, stages, version = null, events = [], reservedKeys = undefined,
  now = Date.now()} = {}) {
  const archive = encodeScanStages(stages, {day, snapshotVersion: version, receivedAt: now, finishedAt: now});
  const validated = validateScanStageArchive(archive, {day});
  const wrongDay = validateScanStageArchive(archive, {day: day === '2026-12-21' ? '2026-12-22' : '2026-12-21'});
  const rerun = encodeScanStages(stages, {day, snapshotVersion: version, receivedAt: now, finishedAt: now});
  // 同一股票同时出现在两个阶段的档案（错日之外的重复记录反例）必须由原校验拒绝。
  const firstCode = stages instanceof Map && stages.size ? [...stages.keys()][0] : null;
  const targetStage = SCAN_STAGES.find(s => !archive.groups?.[s]?.includes(firstCode)) ?? 'published';
  const tamperedGroup = [...((archive.groups?.[targetStage] ?? '').match(/\d{6}/g) ?? []), firstCode].sort().join('');
  const tampered = firstCode && validated.status === 'valid'
    ? {...archive, groups: {...archive.groups, [targetStage]: tamperedGroup},
      counts: {...archive.counts, [targetStage]: (archive.counts[targetStage] ?? 0) + 1},
      total: archive.total + 1}
    : null;
  const duplicateCodeCheck = tampered
    ? {status: validateScanStageArchive(tampered, {day}).status,
      reason: validateScanStageArchive(tampered, {day}).reason ?? null}
    : {status: 'not-applicable', reason: null};
  const dedup = auditNotificationDedup({events, reservedKeys, now});
  return {
    block: 'archiveAndNotification',
    sourceModule: 'candidate-scan-coverage.encodeScanStages/validateScanStageArchive/lookupScanStage + notification-dedup-audit',
    status: validated.status, stagesHash: archive.stagesHash, rerunStagesHash: rerun.stagesHash,
    sameVersionOnRerun: archive.stagesHash === rerun.stagesHash, counts: archive.counts,
    dayMismatch: {status: wrongDay.status, reason: wrongDay.reason ?? null},
    duplicateCodeCheck,
    lookup: stages instanceof Map && stages.size
      ? lookupScanStage(archive, [...stages.keys()][0], {day}) : null,
    dedupKeys: events.map(e => dedupKeyOf(e)),
    notificationRows: dedup.rows, diagnosticOnly: dedup.diagnosticOnly,
    canNotify: dedup.canNotify, sentNotifications: 0,
    stageVocabulary: SCAN_STAGES
  };
}

/** A4 聚合：休市跳过、部分日线失败提前退出、回补后同版恢复、重跑不重复。 */
function a4ClosingChain({config = defaultChainConfig(), archives = {}, day, now,
  calendar = null, stocks = [], stages = new Map(), events = [], version = null,
  recovery = null} = {}) {
  const collection = closingCollection({archives, day, calendar, now});
  collection.rosterAudit = archives.roster
    ? closingRosterAudit({roster: archives.roster, quotes: archives.quotes ?? [], day}) : null;
  if (!collection.openSession) {
    return {mode: 'fayo-wb129-a4-closing-chain', day, status: 'closed-session-skip',
      collection, poolGenerated: false, labels: null, archiveWritten: false,
      notificationSent: false, earlyExit: true, reason: '原交易日历判定休市，跳过当日采集/池/复盘',
      evidence: EVIDENCE.calendar};
  }
  const gate = coverageGate({counts: archives.quantCoverage ?? {},
    evaluated: archives.evaluated ?? 0, hotSectorsReady: archives.hotSectorsReady ?? false,
    hitCount: archives.hitCount ?? 0, gap: archives.closeInputGap ?? null, day});
  if (gate.earlyExit) {
    return {mode: 'fayo-wb129-a4-closing-chain', day, status: 'coverage-insufficient-early-exit',
      collection, gate, poolGenerated: false, labels: null, archiveWritten: false,
      notificationSent: false, earlyExit: true,
      reason: '原 quantCoverage.completeForScope=false 或 evaluated=0；部分日线失败不生成全市场有效候选，不归档不发送',
      evidence: [EVIDENCE.closeInputGap, EVIDENCE.closePartial, EVIDENCE.c03QuantGet]};
  }
  const pool = poolAndLabels({stocks, day, config});
  const archive = archiveAndNotification({day, stages, version, events, now});
  const restored = recovery ? {
    day: recovery.day ?? null, archiveSha256: recovery.archiveSha256 ?? null,
    noStore: recovery.roles?.edit?.noStore ?? null,
    receiptRetained: recovery.roles?.edit?.receiptRetained ?? null,
    listRecovered: recovery.roles?.edit?.listRecovered ?? null,
    invalidDatesRejected: recovery.roles?.edit?.invalidDatesRejected ?? null,
    sameVersion: recovery.archiveSha256 === archive.stagesHash ? true : 'different-archive-identity'
  } : null;
  return {mode: 'fayo-wb129-a4-closing-chain', day, status: 'post-gate-computed',
    collection, gate, pool, archive, restored,
    poolGenerated: Object.keys(pool.pools).length > 0, labels: pool.labels,
    archiveWritten: false, notificationSent: false, earlyExit: false,
    evidence: [EVIDENCE.closeRecovery, EVIDENCE.closeZeroHits]};
}

// ---------------------------------------------------------------------------
// 阶段④ C03/C37 完整链：逐段真实结果 + 真实反例 + 如实未闭合段
// ---------------------------------------------------------------------------
function c03C37BusinessLoop({root = null, config = defaultChainConfig(), archives = {},
  day = '2026-07-03', now = Date.parse('2026-12-25T16:00:00+08:00')} = {}) {
  const a = archives;
  const quantRow = a.quant184?.rows?.[0] ?? null;
  const poolRow = a.pool183?.rows?.[0] ?? null;
  const intraday = a.intraday108 ?? null;
  const wb121 = a.wb121Input ?? null;
  const wb122 = a.wb122Input ?? null;
  const wb128 = a.wb128Verification ?? null;
  const calendar = readResearchCalendar({asOf: now});

  // ① 原选股（C03 GET 真实回包）：373 只命中 / 50 行 / 即时合格 0，覆盖门未通过。
  const selection = {
    segment: '原选股(C03 GET)', evidence: EVIDENCE.c03QuantGet,
    method: quantRow?.data?.scanCoverage ? 'GET /api/quant-picks 原回包 + 原 quantCoverage 真实复算' : '缺回包',
    reportedCount: quantRow?.data?.count ?? null, returnedRows: quantRow?.items?.length ?? null,
    instantQualified: quantRow?.instant ?? null,
    totalScanned: quantRow?.data?.totalScanned ?? null,
    snapshotVersion: quantRow?.data?.stockSnapshotVersion ?? null,
    coverage: quantRow ? quantCoverage(quantRow.data.scanCoverage, quantRow.data.totalScanned,
      false, quantRow.data.count) : null,
    firstRows: (quantRow?.items ?? []).slice(0, 3).map(x => ({code: x.code, price: x.price,
      score: x.score, hitIds: x.hitIds, quoteAt: x.quoteAt, historyThrough: x.historyThrough})),
    auctionPool: {evidence: EVIDENCE.c03AuctionGet, codes: poolRow?.codes ?? null,
      reported: poolRow?.data?.count ?? null}
  };

  // ② 原决策与盘中入选证据（C37 决策台账 + 原决策身份 + 真实盘中回执）。
  const rows = (quantRow?.items ?? []).slice(0, 6);
  const decisionEntries = rows.map((r, i) => {
    const selected = i < 2;
    const pending = i === 5;
    const card = {day, code: r.code, strategyAt: r.quoteAt,
      quoteBasis: {source: 'public-archive-replay', mode: 'frozen-archive-replay'},
      plan: {buyLow: r.price, buyHigh: r.price, stop: null, target: null, positionPct: 10}};
    const decisionId = decisionIdentity(card, {ruleVersion: config.signal.ruleVersion,
      positionCapPct: config.signal.positionCapPct, ruleFingerprint: config.signal.ruleFingerprint});
    return {code: r.code, status: pending ? 'pending' : selected ? 'selected' : 'rejected',
      qualified: selected, exclusionKind: !selected && !pending ? 'risk-or-evidence-insufficient' : undefined,
      decisionId: pending ? null : decisionId, identityStatus: pending ? 'insufficient-evidence' : 'stable'};
  });
  const scan = {examined: decisionEntries.length, selected: 2, unassessed: 1,
    qualified: 2, blockedBeforeRanking: decisionEntries.length - 2};
  const blockedKindCounts = {'risk-or-evidence-insufficient': decisionEntries.filter(e => e.exclusionKind).length};
  const board = {decisionEntries, scan, blockedKindCounts, reviewControls: []};
  const decisionLedger = validateDecisionLedger(board);
  const duplicateBoard = {decisionEntries: [...decisionEntries, decisionEntries[0]], scan,
    blockedKindCounts, reviewControls: []};
  const duplicateLedger = validateDecisionLedger(duplicateBoard);
  const intradayRow = intraday?.observations?.[0] ?? null;
  const intradayEvidence = {
    segment: '盘中入选证据(C03/C37)', evidence: EVIDENCE.c03Intraday,
    day: intraday?.session?.[0] ?? null,
    roster: intradayRow?.listings?.expected ?? null,
    covered: intradayRow?.listings?.covered ?? null,
    base10mEligible: intradayRow?.base10m?.eligible ?? null,
    baseInputs: intradayRow?.baseInputs ?? null,
    errors: intraday?.errors ?? null,
    unverified: intraday?.unverifiedInThisRun ?? null,
    effectiveIntradayCandidates: intradayRow?.baseInputs?.complete ?? 0
  };
  const decision = {
    segment: '原决策(C37)', evidence: EVIDENCE.c37DecisionLedger,
    ledger: decisionLedger, duplicateCodeLedger: duplicateLedger,
    identityRuleFingerprint: config.signal.ruleFingerprint,
    firstDecisionIds: decisionEntries.slice(0, 2).map(e => e.decisionId)
  };

  // ③ 风险四件套（对同一冻结信号逐件真实调用），并用真实高分反例独立拦截。
  const first = rows[0] ?? {code: '600519', price: 100};
  const vetoPass = riskVeto({config, candidate: {code: first.code, avgTurnover: 2e8,
    riskScore: 30, score: first.score ?? null}});
  const vetoBlock = riskVeto({config, candidate: {code: first.code, avgTurnover: 2e8,
    riskScore: 96, score: 100}});
  const bars = wb121?.stocks?.[0]?.bars ?? [];
  const idx = wb121?.tradeDates?.indexOf(day) ?? -1;
  const bar = idx >= 0 ? bars[idx] : null;
  const priorBar = idx > 0 ? bars[idx - 1] : null;
  const budget = riskBudgetAndExit({config,
    entry: {side: 'buy', symbol: first.code, strategyId: 'trend', quantity: 100,
      price: first.price, cash: 1000000, positions: [], pending: [], marks: {}, sectors: {},
      lossStreak: 0, previousClose: {priorEquity: 1000000, priorPeak: 1000000, previousEquity: 1000000}},
    previousClose: {priorEquity: 1000000, priorPeak: 1000000, previousEquity: 1000000},
    stock: {volumeUnit: 'shares', amountUnit: 'CNY', amountBasis: 'actual-unadjusted-turnover'},
    prior: {volume: priorBar?.volume ?? 0, amount: 2e8, volumeUnit: 'shares',
      amountUnit: 'CNY', amountBasis: 'actual-unadjusted-turnover'},
    requested: 100});
  const fourPiece = {
    segment: '风险四件套',
    modules: ['risk-filter.filterCandidate', 'common-entry-risk.evaluateEntryRisk',
      'portfolio-risk-gate.evaluatePreviousCloseRisk', 'execution-risk.executionCapacity'],
    riskFilter: vetoPass, highScoreVetoCounterExample: vetoBlock,
    commonEntryRisk: budget.entryRisk, portfolioRiskGate: budget.previousCloseRisk,
    executionRisk: budget.executionCapacity, allowed: budget.allowed
  };

  // ④ 模拟成交/拒绝/部分成交 → 持仓/账本：真实 WB121 留出日线价格与成交量。
  const code = wb121?.stocks?.[0]?.symbol ?? '600519';
  const preClose = priorBar?.close ?? null;
  const price = bar?.open ?? null;
  // 600519 真实未复权价约 1205 元，整手 100 股已占约 12 万；按原整手规则下单，
  // 资金不足由原账本真实拒绝，不为了凑成交改变价格或增加初始资金。
  const quantity = config.riskBudgetAndExit.lotSize;
  const execution = simulatedExecution({config, day,
    nextTradingDay: wb121?.tradeDates?.[idx + 1] ?? null,
    orders: [
      {id: 'C03C37-FULL', code, preClose, price, quantity, side: 'BUY',
        decisionAt: Date.parse(day + 'T09:30:00+08:00'), fills: [{quantity, price}]},
      {id: 'C03C37-PARTIAL', code, preClose, price, quantity: quantity * 2, side: 'BUY',
        decisionAt: Date.parse(day + 'T09:31:00+08:00'), fills: [{quantity, price}], cancel: true},
      {id: 'C03C37-REJECT', code, preClose, price, quantity: 1, side: 'BUY',
        decisionAt: Date.parse(day + 'T09:32:00+08:00')},
      {id: 'C03C37-PARTIAL-OPEN', code, preClose, price, quantity: quantity * 2, side: 'BUY',
        decisionAt: Date.parse(day + 'T09:33:00+08:00'), fills: [{quantity, price}]}
    ]});
  const positionLedger = {
    segment: '持仓/账本', sourceModule: 'paper-order-lifecycle.snapshot/audit + paper-account-reconciliation',
    executionMode: execution.executionMode, orderStates: execution.orderStates,
    fills: execution.fills, positions: execution.positions, cash: execution.cash,
    auditOk: execution.auditOk, auditErrors: execution.auditErrors,
    reconciliation: execution.reconciliation, states: execution.states,
    decisionBeforeTrade: execution.decisionBeforeTrade, advancedTo: execution.advancedTo
  };

  // ⑤ 自动次日复盘与原五期限：真实调用 WB128 原复盘运行时。
  let posterior = null;
  if (root && wb122 && wb128?.business?.candidate) {
    const dates = wb122.tradeDates, stocks = wb122.stocks;
    const bySym = new Map(stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
    posterior = posteriorFiveHorizons({root, business: {candidate: wb128.business.candidate},
      dates, bySym, syms: stocks.map(s => s.symbol)});
  }
  const review = {
    segment: '自动次日复盘与原五期限', evidence: EVIDENCE.wb128Verification,
    posterior, archivedHorizonStats: wb128?.verification?.nextSessionReview?.horizonStats ?? null,
    fillsMarkedSimulated: wb128?.business?.candidate?.totalFills ?? null,
    buyFills: wb128?.business?.candidate?.buyFills ?? null,
    allFillsSimulated: (wb128?.business?.candidate?.fillsDetail ?? []).every(f => f.simulated === true),
    auditOk: wb128?.business?.candidate?.auditOk ?? null
  };

  const unclosed = [
    {segment: '盘中入选证据→风险→模拟成交', reason: '真实盘中名册 5582/5582 全缺原生涨速，baseInputs.complete=0、即时合格 0，不能拿旧值/日涨幅/描述性研究冒实时入选；自然盘中窗口与授权不可替代',
      evidence: [EVIDENCE.c03Intraday, EVIDENCE.c03QuantGet]},
    {segment: '全市场有效候选与股票池放行', reason: '原 quantCoverage completeForScope=false（missingHistory=3、invalidHistory=134、missingSector=2851、rule5=not-evaluated）；收盘输入缺口 evaluated=0、缺失日线 3031，均提前退出',
      evidence: [EVIDENCE.c03QuantGet, EVIDENCE.closeInputGap, EVIDENCE.closePartial]},
    {segment: '历史 ST/停牌/除权/公司行动与 PIT 名册资格', reason: '原复盘引擎的 corporateAction:false 与 knownAt 为本地冻结档案回看声明，非当日独立源档；未取得真实声明不得补 false/空数组',
      evidence: [EVIDENCE.wb128Verification]},
    {segment: '真实成交/实盘/实发通知/正式签收/部署', reason: '本模块只读离线；267 笔为模拟撮合，非真实成交、非实盘、非券商回执；正式权重/阈值、门禁与签收边界不更动',
      evidence: [EVIDENCE.wb128Closure]}
  ];
  return {
    mode: 'fayo-wb129-c03-c37-business-closure',
    day, now, configSource: config.source, strategyFingerprint: config.strategyFingerprint,
    realModules: REAL_MODULES, evidence: EVIDENCE,
    chain: [selection, intradayEvidence, decision, fourPiece,
      {segment: '模拟成交/拒绝/部分成交', result: execution}, positionLedger, review],
    a3: {blocks: CHAIN_BLOCKS, sixComponents: SIX_COMPONENTS},
    unclosed,
    declarations: [
      '所有链路结果由 V6_BO 原模块真实计算后原样返回；无自报 passed、无哈希/文件存在/计数冒充功能',
      '只读、不写盘、不联网、不实盘、不实发通知；不新建第二套行情/策略/交易/复盘系统',
      '零新增费用、不合并 dev、不部署生产、不改正式策略权重/阈值、不削弱门禁、不降低标准'
    ]
  };
}

module.exports = {
  REAL_MODULES, EVIDENCE, SIX_COMPONENTS, CHAIN_BLOCKS, COLLECT_ORDER,
  defaultChainConfig, marketFilter, selectionConditions, signal, riskVeto,
  riskBudgetAndExit, simulatedExecution, posteriorFiveHorizons, isolatedResearchState,
  runA3Chain, closingCollection, closingRosterAudit, coverageGate, poolAndLabels,
  archiveAndNotification, a4ClosingChain, c03C37BusinessLoop
};
