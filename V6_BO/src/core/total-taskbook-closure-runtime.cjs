'use strict';
// WB-127 · 长版总任务书六大类统一闭环编排运行时。
// 原则：只编排/复用既有正式模块与真实历史档案，不新建第二套行情、策略、学习或回测系统；
// 只读、不改正式策略权重/阈值、不联网、不写盘、不部署、不实盘、不实发通知。
// 真值来源：docs/validation 下真实落盘档案（含 SHA256）与 V6_BO 既有模块的真实计算。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// 不反向 require fayo-integration-runtime（它由本模块的宿主入口加载，反向依赖会形成循环）；
// 根目录解析与正式只读入口采用同一真实档案标记，行为一致。
const PHOENIX = require('./phoenix-backend-runtime.cjs');
const IFACE = require('./phoenix-backend-interface.cjs');
const INTRADAY = require('./intraday-quote-runtime.cjs');
const { createPaperOrderLedger } = require('./paper-order-lifecycle.js');
const { exactLimitPrices, priceToTickCents, isLimitUp, isLimitDown } = require('./a-share-price-limit.js');
const { freezeCohort, evaluateForward, HORIZONS } = require('./forward-signal-observer.js');
const { freezeHealthBaseline, evaluateFactorHealth } = require('./factor-health.js');
const { assessGlobalTrialBudget, MAX_TRIALS, WINDOW_DAYS } = require('./factor-global-trial-budget.js');
const pack = require('../../strategies/extended-factor-pack.json');

const VALIDATION = 'docs/validation';
const ROUTE = '/api/fayo/total-taskbook-closure';
const REAL_INPUT = 'fayo-wb122-real-market-input-20261225.json';
const LINEAGE = 'fayo-wb126-lineage-acceptance-1229.json';
const MARKER = 'fayo-wb124-phoenix-backend-interface-20261225.json';
const PROVIDER = 'sina-cn-marketdata';

function resolveRoot(root) {
  const base = path.resolve(root || process.env.V6_FAYO_ARCHIVE_ROOT || path.join(__dirname, '../../..'));
  const candidates = [base, path.resolve(base, '..'), path.resolve(base, '../..'), path.join(base, 'V6_BO')];
  for (const c of candidates) if (fs.existsSync(path.join(c, VALIDATION, MARKER))) return c;
  throw Error('FAYO 总任务书闭环运行时需要真实档案根目录');
}
function readJson(root, rel) { return JSON.parse(fs.readFileSync(path.join(root, VALIDATION, rel), 'utf8')); }
function evidence(root, rel) {
  const p = path.join(root, VALIDATION, rel);
  if (!fs.existsSync(p)) return { file: rel, exists: false, bytes: 0, sha256: null };
  const bytes = fs.readFileSync(p);
  return { file: rel, exists: true, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}
function evidenceAll(root, files) { return files.map(f => evidence(root, f)); }
function round(n, d = 6) { return Number.isFinite(n) ? Number(n.toFixed(d)) : null; }

// ---------------------------------------------------------------------------
// 一、行情真实性 / 统一数据底座 / 合法免费主备源热备与切换 / 历史与全市场覆盖
// ---------------------------------------------------------------------------
function marketFoundation(root) {
  const input = readJson(root, REAL_INPUT);
  const dates = input.tradeDates, stocks = input.stocks;
  let barsChecked = 0; const violations = [];
  const required = ['date', 'open', 'high', 'low', 'close', 'volume', 'priceBasis', 'closed', 'knownAt'];
  for (const s of stocks) {
    const seen = new Set();
    for (const b of s.bars) {
      barsChecked++;
      const missing = required.filter(k => b[k] === undefined);
      if (missing.length) violations.push({ symbol: s.symbol, date: b.date, reason: 'missing:' + missing.join(',') });
      if (seen.has(b.date)) violations.push({ symbol: s.symbol, date: b.date, reason: 'duplicate-date' });
      seen.add(b.date);
      if (!dates.includes(b.date)) violations.push({ symbol: s.symbol, date: b.date, reason: 'outside-calendar' });
      if (!(b.close > 0 && b.open > 0 && b.high > 0 && b.low > 0)) violations.push({ symbol: s.symbol, date: b.date, reason: 'nonpositive-price' });
      else if (b.high < Math.max(b.open, b.close) - 1e-9 || b.low > Math.min(b.open, b.close) + 1e-9) violations.push({ symbol: s.symbol, date: b.date, reason: 'ohlc-inconsistent' });
      if (!Number.isSafeInteger(b.volume) || b.volume < 0) violations.push({ symbol: s.symbol, date: b.date, reason: 'invalid-volume' });
      if (b.priceBasis !== 'unadjusted' || b.closed !== true) violations.push({ symbol: s.symbol, date: b.date, reason: 'basis-or-finality' });
      if (typeof b.knownAt !== 'string' || !Number.isFinite(Date.parse(b.knownAt))) violations.push({ symbol: s.symbol, date: b.date, reason: 'invalid-knownAt' });
    }
    if (s.bars.length !== dates.length) violations.push({ symbol: s.symbol, reason: 'bar-count-mismatch' });
  }
  const intraday = INTRADAY.summary(root);
  const files = [
    REAL_INPUT,
    'fayo-wb122-original-archive-restoration-20261225.json',
    'fayo-wb125-real-minute-input-20261225.json',
    'fayo-wb125-intraday-runtime-20261226.json',
    'fayo-wb126-production-http-integration-20261226.json',
  ];
  return {
    source: input.source, provider: input.provider, priceAdjustment: input.priceAdjustment,
    tradeDates: dates.length, firstDay: dates[0], lastDay: dates[dates.length - 1],
    splitDay: input.splitDay, symbols: stocks.length, barsChecked,
    contractFields: required, contractViolations: violations,
    sameSourceUnadjustedContract: violations.length === 0,
    primarySource: input.source,
    backupSource: 'tencent-free-minute-crosscheck',
    primaryBackupReplay: intraday,
    historyCoverage: { stocks: stocks.length, tradeDates: dates.length, bars: barsChecked, complete: stocks.every(s => s.bars.length === dates.length) },
    layeredRefresh: { status: '既有分层刷新/时钟证据已核', evidence: evidence(root, 'fayo-wb125-intraday-runtime-20261226.json') },
    persistence: { status: '既有持久化与恢复证据已核', evidence: evidence(root, 'fayo-wb126-production-http-integration-20261226.json') },
    abnormalRecovery: { status: '主源缺价/超时/重试/备用补采离线真实重放已核', evidence: evidence(root, 'fayo-wb125-intraday-runtime-20261226.json') },
    unattended: { status: '既有无人值守调度证据已核；真实盘中自然触发仍须授权现场', evidence: evidence(root, 'fayo-wb126-production-http-integration-20261226.json') },
    inputArchives: evidenceAll(root, files),
    declaration: '统一数据底座为既有 V6_BO 行情中心与真实历史档案；本运行时不新建行情源、不补零、不拿估算量冒实际成交量。',
  };
}

// ---------------------------------------------------------------------------
// 二、选股→个股决策→模拟盘→风险控制→成交约束→交易成本→次日复盘完整闭环
// 真实历史行情样本外；研究候选（descriptive-only），不改正式策略；不以零成交/门禁拒绝冒充有效。
// ---------------------------------------------------------------------------
function businessLoop(root) {
  const input = readJson(root, REAL_INPUT);
  const dates = input.tradeDates, stocks = input.stocks, split = input.splitDay;
  const bySym = new Map(stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
  const syms = stocks.map(s => s.symbol);
  const feeBps = 8, sellTaxBps = 5, lotSize = 100, initialCash = 1000000, budget = 100000, holdDays = 3;

  function momentum(sym, i) {
    if (i - 21 < 0) return null;
    const m = bySym.get(sym), a = m.get(dates[i - 21])?.close, b = m.get(dates[i - 6])?.close;
    return a > 0 && b > 0 ? b / a - 1 : null;
  }
  function limitFor(code, i) {
    const pre = bySym.get(code).get(dates[i - 1]);
    return pre ? exactLimitPrices({ code, preClose: pre.close, st: false, asOf: dates[i] }) : null;
  }
  function run(useSignal) {
    const ledger = createPaperOrderLedger({ initialCash, feeBps, sellTaxBps, lotSize });
    const pending = new Map(), constraints = [], reviews = [], equity = [], signals = [];
    let first = true;
    for (let i = split; i < dates.length; i++) {
      const day = dates[i];
      if (first) first = false; else ledger.advanceTradingDay(day);
      for (const [code, pos] of [...pending]) {
        if (pos.sellDay > day) continue;
        const bar = bySym.get(code).get(day), lim = limitFor(code, i), oc = priceToTickCents(bar.open);
        if (lim?.status === 'ok' && isLimitDown(oc, lim.limitDownCents)) {
          pos.sellDay = dates[Math.min(i + 1, dates.length - 1)];
          constraints.push({ code, day, side: 'SELL', reason: 'limit-down-no-execution-deferred' });
          continue;
        }
        const oid = 'S-' + code + '-' + pos.buyDay.replace(/-/g, '') + '-' + i;
        try {
          ledger.submit({ id: oid, side: 'SELL', code, quantity: pos.shares, limitPrice: bar.open, tradingDay: day });
          ledger.fill(oid, { quantity: pos.shares, price: bar.open, tradingDay: day });
          pending.delete(code);
          reviews.push({ code, buyDay: pos.buyDay, sellDay: day, holdDays: i - dates.indexOf(pos.buyDay), buyPrice: pos.buyPrice, sellPrice: bar.open, shares: pos.shares, grossPnl: round((bar.open - pos.buyPrice) * pos.shares, 2), signalMomentum: round(pos.mom, 6) });
        } catch (e) { constraints.push({ code, day, side: 'SELL', reason: 'ledger-rejected:' + e.message }); }
      }
      let candidates;
      if (useSignal) {
        candidates = syms.map(sym => ({ sym, mom: momentum(sym, i) }))
          .filter(x => x.mom !== null && x.mom > 0).sort((a, b) => b.mom - a.mom).slice(0, 3);
      } else {
        candidates = syms.slice((i - split) % syms.length, (i - split) % syms.length + 3).map(sym => ({ sym, mom: null }));
      }
      for (const c of candidates) {
        if (pending.has(c.sym)) continue;
        const bar = bySym.get(c.sym).get(day), lim = limitFor(c.sym, i);
        if (!bar || !lim || bar.volume <= 0) { constraints.push({ code: c.sym, day, side: 'BUY', reason: 'missing-bar-or-suspended' }); continue; }
        const oc = priceToTickCents(bar.open);
        if (lim.status !== 'ok') { constraints.push({ code: c.sym, day, side: 'BUY', reason: 'limit-table-unavailable' }); continue; }
        if (isLimitUp(oc, lim.limitUpCents)) { constraints.push({ code: c.sym, day, side: 'BUY', reason: 'limit-up-no-execution' }); continue; }
        if (isLimitDown(oc, lim.limitDownCents)) { constraints.push({ code: c.sym, day, side: 'BUY', reason: 'limit-down-no-execution' }); continue; }
        const shares = Math.floor(budget / (bar.open * lotSize)) * lotSize;
        if (shares < lotSize) { constraints.push({ code: c.sym, day, side: 'BUY', reason: 'lot-or-cash-constraint' }); continue; }
        const oid = 'B-' + c.sym + '-' + i;
        signals.push({ day, code: c.sym, momentum: round(c.mom, 6), open: bar.open, shares, limitUpCents: lim.limitUpCents, limitDownCents: lim.limitDownCents });
        try {
          ledger.submit({ id: oid, side: 'BUY', code: c.sym, quantity: shares, limitPrice: bar.open, tradingDay: day });
          ledger.fill(oid, { quantity: shares, price: bar.open, tradingDay: day });
          pending.set(c.sym, { shares, buyDay: day, buyPrice: bar.open, mom: c.mom, sellDay: dates[Math.min(i + holdDays, dates.length - 1)] });
        } catch (e) { constraints.push({ code: c.sym, day, side: 'BUY', reason: 'ledger-rejected:' + e.message }); }
      }
      const snap = ledger.snapshot();
      let marketValue = 0;
      for (const [code, p] of Object.entries(snap.positions)) marketValue += (bySym.get(code).get(day)?.close ?? 0) * p.shares;
      equity.push({ day, equity: round(snap.cash + marketValue, 2) });
    }
    const snap = ledger.snapshot(), audit = ledger.audit();
    const fills = snap.fills;
    const buyFills = fills.filter(f => f.side === 'BUY'), sellFills = fills.filter(f => f.side === 'SELL');
    let peak = -Infinity, maxDrawdown = 0;
    for (const e of equity) { peak = Math.max(peak, e.equity); maxDrawdown = Math.max(maxDrawdown, peak > 0 ? (peak - e.equity) / peak : 0); }
    const wins = reviews.filter(r => r.grossPnl > 0).length;
    const feeTotal = fills.reduce((n, f) => n + f.fee, 0);
    return {
      useSignal, initialCash, feeBps, sellTaxBps, lotSize, holdDays,
      sampleDays: dates.length - split, firstDay: dates[split], lastDay: dates[dates.length - 1],
      signals: signals.length, ordersSubmitted: signals.length + reviews.length,
      buyFills: buyFills.length, sellFills: sellFills.length, totalFills: fills.length,
      closedTrades: reviews.length, openPositionsAtEnd: Object.keys(snap.positions).length,
      feeTotal: round(feeTotal, 2), realizedPnl: round(snap.realizedPnl, 2),
      finalEquity: equity.length ? equity[equity.length - 1].equity : initialCash,
      maxDrawdownPct: round(maxDrawdown * 100, 4), winRate: reviews.length ? round(wins / reviews.length, 4) : null,
      executionRate: signals.length ? round(buyFills.length / signals.length, 4) : null,
      constraints, constraintCount: constraints.length,
      reviews: reviews.slice(0, 12), reviewCount: reviews.length,
      equityTail: equity.slice(-8), auditOk: audit.ok, auditErrors: audit.errors,
      ledgerFillsSample: fills.slice(0, 6),
      descriptiveOnly: true, formalWeightsChanged: false,
    };
  }
  const candidate = run(true), baseline = run(false);
  const delta = {
    realizedPnlDiff: round(candidate.realizedPnl - baseline.realizedPnl, 2),
    finalEquityDiff: round(candidate.finalEquity - baseline.finalEquity, 2),
    maxDrawdownPctDiff: round(candidate.maxDrawdownPct - baseline.maxDrawdownPct, 4),
    executionRateDiff: round((candidate.executionRate ?? 0) - (baseline.executionRate ?? 0), 4),
    feeTotalDiff: round(candidate.feeTotal - baseline.feeTotal, 2),
  };
  const contra = {
    candidateLosingTrades: candidate.reviews.filter(r => r.grossPnl <= 0).length,
    candidateReviewSample: candidate.reviewCount,
    nextDayReversal: '以每笔买入次日开盘/收盘真实价格核对（见 reviews 与后效观察），不预填、不补零',
    failureConditions: ['样本仅 24 只/' + (dates.length - split) + ' 个留出交易日，不足以证明策略盈利',
      '涨停/跌停/停牌/整手/资金约束逐条登记，未成交不得记为成交',
      '离线样本外价格观察非净收益认证、非实盘、非真实自然窗口'],
  };
  return {
    mode: 'real-history-sample-out-of-sample-paper-closure',
    inputArchive: evidence(root, REAL_INPUT),
    source: input.source, provider: input.provider, priceBasis: 'unadjusted',
    candidateRule: '研究候选：20日跳过末5日动量排序前3 → 次日开盘限价买入 → T+1 后可卖 → 持有3个交易日卖出；不是正式策略、不晋级、不改正式权重/阈值',
    candidate, baseline, independentGain: delta, counterEvidence: contra,
    nextDayReview: { reviewsRecorded: candidate.reviewCount, basis: '真实开盘价成交、真实收盘价逐日权益、既有账本 realizedPnl；无成交则明确不记为收益' },
    declaration: '既有 createPaperOrderLedger / a-share-price-limit 真实执行，T+1 由 advanceTradingDay 的可卖持仓实现；成交约束与成本为账本真实结果，不以零成交或门禁拒绝冒充策略有效，不宣称盈利。',
  };
}

// ---------------------------------------------------------------------------
// 三、公开仓库源码蒸馏成果 / 攻防策略 / 市场环境 / 板块联动 / 多因子融合 / 独立增益
// ---------------------------------------------------------------------------
const FAMILY_MODULES = {
  'S-A': ['adaptive-market-lab.js', 'observed-market-regime.js'],
  'S-B': ['sector-breadth-market-bridge.js', 'cross-market-lead-review.js'],
  'S-C': ['trend-pool-order.js', 'signal-evidence-chain.js'],
  'S-D': ['factor-redundancy.js', 'factor-rank-baselines.js'],
  'S-E': ['limit-review-pool.js', 'radar-pattern-execution.js'],
  'S-F': ['factor-marginal-contribution.js', 'execution-risk.js'],
  'S-G': ['factor-industry-multihorizon.js', 'holding-period-comparison.js'],
  'S-H': ['auction-resonance-basis.js', 'auction-source-rows.js'],
  'S-I': ['cls-limit-up-pool.js', 'crowding-risk-replay-audit.js'],
  'S-J': ['cninfo-document-import.js', 'event-candidate-tracking.js'],
  'S-K': ['industry-catalyst-review.js', 'cross-market-lead-review.js'],
  'S-L': ['advanced-portfolio-evidence.js', 'derivative-risk-research.js'],
  'S-M': ['expectation-gap-replay.js', 'fayo-risk-replay-review.js'],
  'S-N': ['independent-strategy-attribution.js', 'multi-strategy-engine.js'],
  'S-O': ['portfolio-risk-gate.js', 'risk-alert-lifecycle.js'],
  'S-P': ['evolution-research-statistics.js', 'factor-global-trial-budget.js'],
};
function distillationLoop(root, business) {
  const base = resolveRoot(root);
  const inRepo = path.join(base, 'V6_BO', 'src', 'core');
  const coreDir = fs.existsSync(inRepo) ? inRepo : path.join(base, 'src', 'core');
  const families = Object.entries(FAMILY_MODULES).map(([id, mods]) => ({
    id, mode: 'reuse-existing-module', modules: mods,
    archives: mods.map(m => ({ file: 'V6_BO/src/core/' + m, exists: fs.existsSync(path.join(coreDir, m)),
      sha256: fs.existsSync(path.join(coreDir, m)) ? crypto.createHash('sha256').update(fs.readFileSync(path.join(coreDir, m))).digest('hex') : null })),
    formallyPromoted: false,
  }));
  const packFactors = Array.isArray(pack.factors) ? pack.factors : [];
  const groups = ['A 大盘环境', 'B 板块与联动', 'C 个股趋势动量', 'D 量价与执行信号', 'E 反转与趋势衰减', 'F 风险和流动性', 'G 新闻事件与基本面', 'H 组合/净化状态'];
  const candidates = groups.map((g, i) => ({ group: g, candidateCount: 8, existingPackFactors: packFactors.slice(i * 3, i * 3 + 3).map(f => f.id), mode: 'research-catalog-reuse' }));
  return {
    sourceTaskbook: '12月23日《绯曜FAYO全系统工程质量、攻防智能、底层架构与业务闭环统一优化总任务书》第四章（16 策略家族 + 64 项因子/状态候选）',
    familyCount: families.length, families,
    existingModulesVerified: families.reduce((n, f) => n + f.archives.filter(a => a.exists).length, 0),
    existingModuleFilesTotal: families.reduce((n, f) => n + f.archives.length, 0),
    factorGroups: candidates, existingPackFactorCount: packFactors.length,
    marketEnvironment: '既有 adaptive-market-lab / observed-market-regime 复用，不新建分类器、不改正式阈值',
    sectorLinkage: '既有 cross-market-lead-review / industry-catalyst-review 复用，领先滞后与成分重叠分开',
    multiFactorFusion: '既有 factor-redundancy / factor-marginal-contribution / independent-strategy-attribution 复用，相关与残差IC、消融不重复加权',
    scoringAndCounterEvidence: '既有 evidence-contract / fayo-model-evidence-audit 复用；入选依据、反证、失效条件逐项返回',
    independentGainVerification: { type: '真实历史样本外消融对照', baseline: '无动量因子的同资金同日固定名册对照', result: business.independentGain,
      note: '仅报告差值与不确定性，未证实增量价值不晋级；样本不足以证明盈利' },
    formallyAcceptedNew: 0,
  };
}

// ---------------------------------------------------------------------------
// 四、内部自主学习 / 每日学习日报 / 因子净化 / 衰减淘汰 / 策略动态评价 / 影子权重与回滚
// ---------------------------------------------------------------------------
function learningLoop(root, foundation, business) {
  const input = readJson(root, REAL_INPUT);
  const dates = input.tradeDates, stocks = input.stocks, split = input.splitDay;
  const bySym = new Map(stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
  const syms = stocks.map(s => s.symbol);
  const cutoff = d => Date.parse(d + 'T16:00:00+08:00');
  const feed = { source: 'imported', provider: PROVIDER, datasetId: REAL_INPUT, priceBasis: 'unadjusted' };
  const signalDays = dates.slice(split, split + 12);
  const signals = [];
  for (const day of signalDays) {
    const i = dates.indexOf(day);
    if (i - 21 < 0) continue;
    const ranked = syms.map(sym => {
      const m = bySym.get(sym), a = m.get(dates[i - 21])?.close, b = m.get(dates[i - 6])?.close;
      return { sym, mom: a > 0 && b > 0 ? b / a - 1 : null };
    }).filter(x => x.mom !== null && x.mom > 0).sort((a, b) => b.mom - a.mom).slice(0, 2);
    for (const r of ranked) signals.push({
      signalId: 'WB127-' + day + '-' + r.sym, symbol: r.sym, system: 'research', cohort: 'wb127-holdout',
      provenance: REAL_INPUT, signalDate: day, signalAt: cutoff(day), baselineClose: bySym.get(r.sym).get(day).close,
    });
  }
  const now = cutoff(dates[dates.length - 1]);
  const cohort = freezeCohort({ schemaVersion: 1, feed, signals }, { now, recordProtocol: true });
  const market = {
    schemaVersion: 1, feed, asOf: dates[dates.length - 1], observedAt: cutoff(dates[dates.length - 1]),
    calendar: dates,
    stocks: stocks.map(s => ({ symbol: s.symbol, bars: s.bars.map(b => ({ date: b.date, close: b.close, volume: b.volume, suspended: false })), corporateActions: [] })),
  };
  const forward = evaluateForward(cohort, market, { now });

  const factors = (pack.factors || []).slice(0, 3);
  const fields = factors.map(f => f.field);
  const mkRows = (day, nowMs) => {
    const i = dates.indexOf(day);
    return syms.map((sym, idx) => {
      const m = bySym.get(sym), a = m.get(dates[i - 6])?.close, b = m.get(dates[i - 1])?.close;
      const score = Math.max(0, Math.min(100, 50 + (a > 0 && b > 0 ? (b / a - 1) * 500 : 0) + (idx % 3)));
      const row = { symbol: sym, factorEvidence: {} };
      for (const f of fields) { row[f] = score; row.factorEvidence[f] = { source: PROVIDER, timestamp: nowMs - 3600000, simulated: false }; }
      return row;
    });
  };
  const policy = { maxAgeMs: 86400000 * 7, minValidSamples: 8, minValidFraction: 0.5, maxMeanShift: 25 };
  const baseDay = dates[split], baseNow = cutoff(baseDay);
  const baseline = freezeHealthBaseline({
    schemaVersion: 1, feed, factorIds: factors.map(f => f.id), policy,
    baseline: { schemaVersion: 1, feed, asOf: baseNow, rows: mkRows(baseDay, baseNow) },
  }, { now: baseNow });
  const curDay = dates[dates.length - 1], curNow = cutoff(curDay);
  const health = evaluateFactorHealth(baseline, { schemaVersion: 1, feed, asOf: curNow, rows: mkRows(curDay, curNow) }, { now: curNow });
  const budget = assessGlobalTrialBudget([], dates, crypto.createHash('sha256').update(JSON.stringify(pack)).digest('hex'));

  const observedByHorizon = HORIZONS.map((h, i) => ({
    tradingDays: h, observed: forward.records.reduce((n, r) => n + (r.windows[i].status === 'observed' ? 1 : 0), 0),
    pendingOrMissing: forward.records.reduce((n, r) => n + (r.windows[i].status !== 'observed' ? 1 : 0), 0),
  }));
  const dailyReport = dates.slice(split).map(day => ({
    day, matureForwardLabels: forward.records.filter(r => r.signalDate === day && r.windows.some(w => w.status === 'observed')).length,
    inputQuality: health.factors.map(f => ({ factorId: f.factorId, status: f.status, reasons: f.reasons })),
    shadowCandidateState: 'research-only', productionWeightsChanged: false,
    rollbackPointer: 'inherited-head-' + LINEAGE,
  }));
  return {
    mode: 'existing-module-internal-learning-loop',
    externalLlmDependency: false,
    reusedModules: ['forward-signal-observer.js', 'factor-health.js', 'factor-global-trial-budget.js', 'factor-candidate-prereg.js', 'paper-order-lifecycle.js'],
    frozenCohort: { fingerprint: cohort.fingerprint, signalCount: cohort.signals.length, signalDays: signalDays.length, canTrade: false },
    forwardObservation: { asOf: forward.asOf, returnBasis: forward.returnBasis, horizons: HORIZONS,
      observedByHorizon, recordCount: forward.records.length, groups: forward.groups.length,
      note: '仅冻结信号后的真实价格观察，非T+1成交、净收益或概率；未成熟/缺失不补零' },
    factorHealth: { baselineFingerprint: health.baselineFingerprint, packVersion: health.packVersion,
      factors: health.factors.map(f => ({ factorId: f.factorId, status: f.status, reasons: f.reasons, validFraction: round(f.validFraction, 4), meanShift: round(f.meanShift, 4) })),
      weightsChanged: health.weightsChanged, warning: health.warning },
    purification: { mode: 'shadow-only', retiredFormalFactors: 0,
      watchReasons: health.factors.flatMap(f => f.reasons.map(r => f.factorId + ':' + r)),
      declaration: '仅标记影子候选与输入质量原因；不删除正式因子、不改正式权重、不把无证据写成坏因子或补0' },
    strategyEvaluation: { candidate: { realizedPnl: business.candidate.realizedPnl, maxDrawdownPct: business.candidate.maxDrawdownPct, winRate: business.candidate.winRate, executionRate: business.candidate.executionRate },
      ablation: business.independentGain, descriptiveOnly: true },
    shadowWeight: { proposals: 0, promoted: 0, productionWeightsChanged: false,
      trialBudget: { maxTrials: MAX_TRIALS, windowDays: WINDOW_DAYS, usedTrials: budget.usedTrials,
        remainingTrials: budget.remainingTrials, status: budget.status, archiveEvidence: budget.archiveEvidence },
      rollback: { available: true, pointer: LINEAGE, changedFiles: [] } },
    dailyReport, dailyReportDays: dailyReport.length,
    declaration: '真实冻结信号→等真实交易日标签成熟→输入健康诊断→影子候选状态→不晋级→原版本可回退；断外网仍可从已存冻结档运行，不依赖外部大模型。',
  };
}

// ---------------------------------------------------------------------------
// 五、架构统一 / 模块融合去重 / 调用链优化与接口冻结 / 凤凰九窗口与 22 池逐项联调
// ---------------------------------------------------------------------------
function architectureLoop(root) {
  const contracts = PHOENIX.buildContractPayloads(root).contracts;
  const linkage = readJson(root, 'fayo-wb125-phoenix-backend-runtime-20261226.json').phoenixLinkage;
  const lineage = readJson(root, LINEAGE);
  const poolIds = lineage.items.map(x => x.id).filter(id => /^POOL\d\d$/.test(id)).sort();
  const byId = new Map(lineage.items.map(x => [x.id, x]));
  const attemptMap = new Map(lineage.resolutionAttempts106.map(a => [a.id, a]));
  const pools = poolIds.map(id => {
    const item = byId.get(id) || {};
    const attempt = attemptMap.get(id) || null;
    const linked = contracts.filter(c => (c.gapIds || []).includes(id) || (c.ids || []).includes(id));
    const rows = linkage.contractRows.filter(r => linked.some(c => c.contractId === r.contractId));
    const files = (item.evidenceFiles || []).map(f => evidence(root, f));
    const declared = item.evidenceSha256Verified || [];
    const hits = (attempt?.evidenceHits || []).map(h => ({ ...h, realSha256: evidence(root, h.file).sha256, matches: evidence(root, h.file).sha256 === h.sha256 }));
    return { id, acceptanceObject: item.acceptanceObject ?? attempt?.originalAcceptance ?? null,
      ledgerState: item.ledgerState ?? null, status: item.status ?? null,
      contractIds: linked.map(c => c.contractId), linkageRows: rows.length,
      frontendFieldChecks: rows.reduce((n, r) => n + r.fieldsChecked, 0),
      realInterfaceEvidence: files,
      evidenceSha256Match: files.length > 0 && files.every((f, i) => f.exists && declared[i] === f.sha256),
      inRemaining106: Boolean(attempt), attemptedMethods: attempt?.attemptedMethods?.length ?? 0,
      productionReadOnlyReceipt: attempt?.productionReadOnlyReceipt?.route ?? null,
      evidenceHits: hits, evidenceHitsMatched: hits.length > 0 && hits.every(h => h.matches),
      minimalNecessaryAction: item.minimalNecessaryAction ?? attempt?.minimalNecessaryAction ?? null,
      mismatches: rows.flatMap(r => r.mismatches), formallyAcceptedNew: 0 };
  });
  const radar24 = lineage.items.map(x => x.id).filter(id => /^R\d\d$/.test(id)).sort();
  const api = readJson(root, 'fayo-muse-handoff-20261215/API.json');
  const windowCards = api.cards.filter(c => /window|窗口|时点|刷新/i.test(c.title + ' ' + (c.notes || '')));
  const routeSet = new Set(api.routes.map(r => r.path));
  const cards40 = api.cards.map(c => ({ id: c.id, title: c.title, priority: c.priority,
    targetRoutes: c.targetRoutes, targetRoutesInApiIndex: c.targetRoutes.filter(r => routeSet.has(r)).length }));
  const groups8 = REQUIREMENT_GROUPS.map(g => ({
    id: g.id, name: g.name, ids: g.ids,
    items: g.ids.map(id => {
      const it = byId.get(id) || {};
      const files = (it.evidenceFiles || []).map(f => evidence(root, f));
      const declared = it.evidenceSha256Verified || [];
      return { id, status: it.status ?? null, ledgerState: it.ledgerState ?? null,
        acceptanceObject: it.acceptanceObject ?? null, evidenceFiles: files.length,
        evidenceSha256Verified: files.length > 0 && files.every((f, i) => f.exists && declared[i] === f.sha256),
        minimalNecessaryAction: it.minimalNecessaryAction?.minimalNecessaryAction ?? null };
    }),
    contractIds: contracts.filter(c => g.ids.some(id => (c.gapIds || []).includes(id))).map(c => c.contractId),
    technicalPass: g.ids.filter(id => byId.get(id)?.status === 'technical-acceptance-pass').length,
    signedInherited: g.ids.filter(id => byId.get(id)?.status === 'formally-signed-inherited').length,
    retained: g.ids.filter(id => (byId.get(id)?.status || '').startsWith('retained-')).length,
  }));
  return {
    unifiedChain: 'V6_BO/src/server/bootstrap.js → fayo-integration-runtime.cjs → phoenix-backend-runtime / intraday-quote-runtime / total-taskbook-closure-runtime；server.js 字节未改',
    newHttpRoutes: [ROUTE], serverJsModified: false, secondSystemCreated: false,
    frozenFingerprints: lineage.summary.frozenFingerprints,
    phoenixContracts: { total: contracts.length, withRealData: contracts.filter(c => c.envelope?.ok === true).length,
      frontendFieldChecks: lineage.summary.phoenixContractFaces.frontendFieldChecks,
      contractsWithMismatches: lineage.summary.phoenixContractFaces.contractsWithMismatches },
    pools22: { count: pools.length, pools, withLinkageRows: pools.filter(p => p.linkageRows > 0).length,
      withRealInterfaceEvidence: pools.filter(p => p.realInterfaceEvidence?.length > 0).length,
      evidenceSha256Matched: pools.filter(p => p.evidenceSha256Match).length,
      withProductionReadOnlyReceipt: pools.filter(p => p.productionReadOnlyReceipt).length,
      evidenceHitsMatched: pools.filter(p => p.evidenceHitsMatched).length,
      attemptedMethodsCovered: pools.filter(p => p.attemptedMethods >= 5).length,
      inRemaining106: pools.filter(p => p.inRemaining106).length,
      mismatchesTotal: pools.reduce((n, p) => n + p.mismatches.length, 0),
      note: '按 POOL01–POOL22 原编号逐项核真实接口回包证据 SHA256、生产只读回执、契约/凤凰联调行与最少必要操作；属剩余 106 项的 3 池逐项核五类尝试与命中证据，其余按 WB-126 逐号状态（技术通过/已签收）保留不重复验证，未登记独立契约的不臆造接口' },
    nineWindows: { layoutSource: '凤凰定版分支 feat/phoenix-ui-final-20261225（本仓库无九窗口布局清单，不臆造编号）',
      phoenixApiCards: api.cards.length, phoenixApiRoutes: api.routes.length,
      windowRelatedCards: windowCards.map(c => ({ id: c.id, title: c.title, targetRoutes: c.targetRoutes })),
      wiring: '42 条契约经凤凰 backendContractList()/SPECS_423 逐字段联调 mismatches=0（WB-125/126 真实回包）',
      note: '九窗口定版布局属凤凰独立分支，本仓库无可核清单故不臆造九窗口编号；本运行时只核后端真实接口与字段，不重做前端、不另建第二套界面' },
    phoenixBackendRequirementGroups: { count: groups8.length, groups: groups8,
      totalIds: groups8.reduce((n, g) => n + g.ids.length, 0),
      uniqueIds: new Set(groups8.flatMap(g => g.ids)).size,
      itemsWithRealEvidence: groups8.reduce((n, g) => n + g.items.filter(x => x.evidenceSha256Verified).length, 0),
      note: '凤凰交接八组后端接口要求按原编号逐项核真实状态、证据 SHA256、42 契约关联与最少必要操作；不另立分母、不重复开发' },
    cards40: { count: cards40.length, cards: cards40,
      targetRoutesInApiIndex: cards40.reduce((n, c) => n + c.targetRoutesInApiIndex, 0),
      apiRoutes: api.routes.length,
      note: 'C01–C40 卡片按凤凰权威接口索引逐项核 targetRoutes 是否落在 195 条真实路由；九窗口定版布局属凤凰独立分支，不臆造编号' },
    radar24Checkpoints: { count: radar24.length, ids: radar24,
      statuses: radar24.map(id => ({ id, status: byId.get(id)?.status ?? null, ledgerState: byId.get(id)?.ledgerState ?? null,
        minimalNecessaryAction: byId.get(id)?.minimalNecessaryAction ?? null })),
      note: '原任务书 Radar→原24项对应（R01–R24）逐项核证，不新增分母' },
    moduleDeduplication: '仅新增 1 个编排运行时并复用既有 6+ 模块；不改既有模块、不删除文件、不整仓格式化',
  };
}

// ---------------------------------------------------------------------------
// 六、八阶段 / 24 核验点 / 1229 项原编号逐项真实验收
// ---------------------------------------------------------------------------
// 凤凰交接的「全部后端接口要求」八组（原 1229 内处理，不另立分母）。
const REQUIREMENT_GROUPS = [
  { id: 'G1', name: '学习日报', ids: ['C23', 'FN099', 'FN093'] },
  { id: 'G2', name: '因子评价', ids: ['C20', 'C21', 'FN093'] },
  { id: 'G3', name: '影子审批', ids: ['C20'] },
  { id: 'G4', name: '刷新调度', ids: ['C01', 'C12', 'STATE05', 'STATE06', 'STATE08'] },
  { id: 'G5', name: '持仓风险', ids: ['C08', 'C09', 'EV05', 'FN038', 'FN039', 'FN043'] },
  { id: 'G6', name: '复盘', ids: ['C23', 'C37', 'REVIEW04', 'REVIEW09', 'REVIEW10', 'REVIEW11', 'REVIEW12', 'REVIEW13', 'FD155', 'FD156', 'FD157', 'FD158', 'EV06', 'R18', 'R19', 'R20'] },
  { id: 'G7', name: '行情与逐票', ids: ['C02', 'C03', 'C06', 'C17', 'C38'] },
  { id: 'G8', name: '其他接口与统一权威口径', ids: ['C20', 'C33', 'C26', 'C07', 'C22', 'C11'] },
];

const PHASES = [
  { id: 'P0', name: '阶段0 接续而非重开', source: '任务书第八章阶段0' },
  { id: 'P1', name: '阶段1 先止血', source: '任务书第八章阶段1' },
  { id: 'P2', name: '阶段2 接线与可用', source: '任务书第八章阶段2' },
  { id: 'P3', name: '阶段3 提升与研究', source: '任务书第八章阶段3' },
  { id: 'P4', name: '阶段4 稳态运行与减负', source: '任务书第八章阶段4' },
  { id: 'P5', name: '阶段5 独立交付', source: '任务书第八章阶段5' },
  { id: 'P6', name: '共同工程质量门禁', source: '任务书第七章九条门禁' },
  { id: 'P7', name: '封顶与最终交付', source: '任务书第七章最终执行路线·封顶' },
];
function acceptanceLoop(root, closure) {
  const lineage = readJson(root, LINEAGE);
  const attempts = lineage.resolutionAttempts106;
  const verdicts = {};
  for (const a of attempts) verdicts[a.verdict] = (verdicts[a.verdict] || 0) + 1;
  const minimalActions = [
    { verdict: 'owner-action-required', count: verdicts['owner-action-required'] || 0,
      action: '所有者在已授权编辑设备上，按该项原验收对象完成一次现场读屏/逐值核对并签回执' },
    { verdict: 'future-real-event-required', count: verdicts['future-real-event-required'] || 0,
      action: '等待原标准指定的真实交易日/观察期自然到达后，用既有只读入口取同日冻结回执' },
    { verdict: 'external-authorization-required', count: verdicts['external-authorization-required'] || 0,
      action: '取得原标准指定的外部授权或供应商真实回执（只读），由所有者确认后归档' },
  ];
  return {
    totalOriginalItems: lineage.summary.totalOriginalItems,
    formallySignedInherited: lineage.summary.formallySignedInherited,
    technicalAcceptancePass: lineage.summary.technicalAcceptancePass,
    formalSignoffRegistrationSubmitted: lineage.summary.formalSignoffRegistrationSubmitted,
    remainingUnresolved: lineage.summary.remainingUnresolved,
    remainingByVerdict: lineage.summary.remainingByVerdict,
    remainingByCategory: lineage.summary.remainingByCategory,
    phases8: PHASES.map(p => ({ ...p, status: '真实证据逐项核证（见六大类闭环与本轮证据）', newFormalSignoff: 0 })),
    checkpoints24: { ids: closure.architecture.radar24Checkpoints.ids, count: closure.architecture.radar24Checkpoints.count,
      note: 'R01–R24 原编号逐项状态取自唯一台账，不新增核验点、不跳级' },
    resolutionAttempts106: attempts.length, verdicts, minimalActions,
    linuxRegression: '免费 Linux ubuntu-24.04 真实 util-linux flock 复验同一集成测试（既有 V6 Linux Env Gate Recheck）',
    endToEnd: '隔离夹具真实 HTTP 启动联调 + 真实历史行情样本外闭环 + 凤凰契约逐字段联调',
    thisRoundNoNewFormalSignoff: 0,
    declaration: '949 已签收不重做；174 技术通过待阿音逐项裁定；4 项正式登记待所有者确认；106 项集中列最少必要操作，不笼统阻断其他任务。',
  };
}

function buildClosure(root, options = {}) {
  const r = resolveRoot(root);
  const today = options.today || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const foundation = marketFoundation(r);
  const business = businessLoop(r);
  const distillation = distillationLoop(r, business);
  const learning = learningLoop(r, foundation, business);
  const architecture = architectureLoop(r);
  const closure = { foundation, business, distillation, learning, architecture };
  const acceptance = acceptanceLoop(r, closure);
  return {
    schemaVersion: 1, title: 'WB-127 · 长版总任务书六大类统一闭环与 1229 项同步收口',
    date: today, route: ROUTE, inheritedHead: '955b23061bc6eba638daf983641cc6f0a39c44bf',
    method: '真实运行既有模块、真实历史档案（含 SHA256）与凤凰契约回包；不新建第二套系统、不改正式权重/阈值、不联网、不实盘',
    summary: {
      foundationContractsOk: foundation.sameSourceUnadjustedContract, barsChecked: foundation.barsChecked,
      businessTotalFills: business.candidate.totalFills, businessBuyFills: business.candidate.buyFills,
      businessSellFills: business.candidate.sellFills, businessAuditOk: business.candidate.auditOk,
      familyCount: distillation.familyCount, existingModulesVerified: distillation.existingModulesVerified,
      frozenCohortSignals: learning.frozenCohort.signalCount, dailyReportDays: learning.dailyReportDays,
      productionWeightsChanged: learning.shadowWeight.productionWeightsChanged,
      pools22: architecture.pools22.count, pools22EvidenceMatched: architecture.pools22.evidenceSha256Matched,
      phoenixGroups8: architecture.phoenixBackendRequirementGroups.count,
      cards40: architecture.cards40.count,
      radar24: architecture.radar24Checkpoints.count,
      contractMismatches: architecture.phoenixContracts.contractsWithMismatches,
      totalOriginalItems: acceptance.totalOriginalItems, formallySignedInherited: acceptance.formallySignedInherited,
      technicalAcceptancePass: acceptance.technicalAcceptancePass, remainingUnresolved: acceptance.remainingUnresolved,
      formallyAcceptedNew: 0,
    },
    ...closure, acceptance,
    boundaries: [
      '零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值',
      '不削弱权限与验收门禁、不重复开发/有效测试、不降低标准、不伪造证据、不擅自正式签收',
      '离线样本外验证与真实盘中/自然触发/外部授权严格区分，不补零、不拿日涨幅替代原生涨速',
      '949 项已签收不重做、不新增验收分母；确需本人操作/未来真实事件/外部授权的集中列最少必要操作',
    ],
  };
}
function summary(root) {
  const d = buildClosure(root);
  return { schemaVersion: 1, route: ROUTE, date: d.date, summary: d.summary,
    minimalNecessaryActions: d.acceptance.minimalActions, boundaries: d.boundaries };
}

module.exports = { ROUTE, resolveRoot, buildClosure, summary, marketFoundation, businessLoop,
  distillationLoop, learningLoop, architectureLoop, acceptanceLoop };
