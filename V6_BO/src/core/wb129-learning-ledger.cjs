'use strict';
// WB-129 · 阶段⑥ / 正文第 54 项「学习日报（C23、FN099、FN093）」真实逐日留账。
// 不新建第二套学习系统：只编排既有原模块的真实计算，复用 WB-128 已继承的
// 109 天逐日健康诊断与 109 个版本 ID，按原内容项逐日核对真值。
// 只读、纯函数（除读档外无副作用）、不写盘、不联网、不依赖外部大模型；
// 正式权重/规则/门槛不变、不实盘、不实发、不伪造证据、不改 server.js。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { freezeHealthBaseline, evaluateFactorHealth } = require('./factor-health.js');
const { assessGlobalTrialBudget, MAX_TRIALS, WINDOW_DAYS } = require('./factor-global-trial-budget.js');
const { freezeCohort, evaluateForward, HORIZONS } = require('./forward-signal-observer.js');
const { reviewOriginalPriceWindow } = require('./daily-pick-review.js');
const { assessShadowDecay, assessFactorReliability } = require('./factor-learning-reliability.js');
const { strategyCompetition } = require('./evolution-research-statistics.js');
const { spearman } = require('./factor-redundancy.js');
const { discoverCaptureGaps, createManifest, verifyCanonicalManifestLineage } = require('./factor-maturity-manifest.js');
const { captureRecoveryPlan } = require('./factor-daily-research-cycle.js');
const { verifySeedRegistrationMetadata, SEED_MODE } = require('./factor-candidate-prereg.js');
const { validateShadowReview, validateArchivedShadowReview, readShadowRollbackReceipt } = require('./shadow-rollback-executor.js');
const { consistentReceipt } = require('./wb122-receipt');
const { marketEvidenceAdverse } = require('./market-evidence-quality');
const { barValid } = require('./learning-outcome-integrity.js');
// WB128 运行时由另一代理独占修改（自主学习闭环 380–402），此处只读 require：
// 若该文件正处于不可解析的中间态，回退到与 WB128 同构的逐日前缀投影（真实 bar 计算），
// 并在回包里如实声明实际来源，绝不自报已调用原模块。
let VERIFY = null, factorPanelSource = 'V6_BO/src/core/taskbook-real-verification-runtime.cjs';
try { VERIFY = require('./taskbook-real-verification-runtime.cjs'); }
catch { factorPanelSource = 'V6_BO/src/core/wb129-learning-ledger.cjs::diagnosticPanelFallback'; }
const pack = require('../../strategies/extended-factor-pack.json');

const VALIDATION = 'docs/validation';
const REAL_INPUT = 'fayo-wb122-real-market-input-20261225.json';
const WB128_EVIDENCE = 'fayo-wb128-real-verification-20261226.json';
const C22_EVIDENCE = 'fayo-c22-six-strategy-backtest-20261220.json';
const MARKER = 'fayo-wb124-phoenix-backend-interface-20261225.json';
const PROVIDER = 'sina-cn-marketdata';
const REVIEW_HORIZONS = Object.freeze([1, 3, 5, 10, 20]);
const MODULE = Object.freeze({
  health: 'V6_BO/src/core/factor-health.js',
  budget: 'V6_BO/src/core/factor-global-trial-budget.js',
  forward: 'V6_BO/src/core/forward-signal-observer.js',
  review: 'V6_BO/src/core/daily-pick-review.js',
  reliability: 'V6_BO/src/core/factor-learning-reliability.js',
  competition: 'V6_BO/src/core/evolution-research-statistics.js',
  maturity: 'V6_BO/src/core/factor-maturity-manifest.js',
  cycle: 'V6_BO/src/core/factor-daily-research-cycle.js',
  prereg: 'V6_BO/src/core/factor-candidate-prereg.js',
  rollback: 'V6_BO/src/core/shadow-rollback-executor.js',
  outcome: 'V6_BO/src/core/learning-outcome-integrity.js',
  factorPanel: 'V6_BO/src/core/taskbook-real-verification-runtime.cjs',
});

const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite = x => typeof x === 'number' && Number.isFinite(x);
const round = (n, d = 6) => finite(n) ? Number(n.toFixed(d)) : null;
const cutoff = d => Date.parse(d + 'T16:00:00+08:00');
const closeOf = d => Date.parse(d + 'T15:10:00+08:00');
const iso = ms => new Date(ms).toISOString();
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

function resolveRoot(root) {
  const base = path.resolve(root || process.env.V6_FAYO_ARCHIVE_ROOT || path.join(__dirname, '../../..'));
  for (const c of [base, path.resolve(base, '..'), path.resolve(base, '../..'), path.join(base, 'V6_BO')])
    if (fs.existsSync(path.join(c, VALIDATION, MARKER))) return c;
  throw Error('WB129 学习日报留账需要真实档案根目录');
}
function readJson(root, rel) { return JSON.parse(fs.readFileSync(path.join(root, VALIDATION, rel), 'utf8')); }
const evidencePath = (file, pointer) => VALIDATION + '/' + file + (pointer ? '#' + pointer : '');

// This is a replay of a specific, versioned archive, never a general feed.
// Bind selected rows at load time. Later smaller queries must not be able to
// relabel a stock or copy a different outcome into an otherwise valid window.
const C22_ARCHIVE = '54f4b5855b943736210bee7290a1b8df740d23c6805444f4018f3aa478562493';
function bindC22(archive) {
  if (hash(archive) !== C22_ARCHIVE) return null;
  const meta = a => JSON.stringify([a.status, a.partial, a.caliber, a.fees, a.countsAsReal,
    a.fetchedAt, a.universe, a.sourceLabel]);
  const row = s => JSON.stringify([s.code, s.strategy, s.signalDay, s.entryDay, s.entryOpen,
    s.netReturnPctByHorizon?.['5'], s.caliber, s.isEvent]);
  const header = meta(archive);
  const rows = new Set(archive.signals.map(row));
  const windows = new Set(archive.perCode.map(p => JSON.stringify(p)));
  return Object.freeze({
    matches: a => !!a && meta(a) === header,
    hasSource: p => windows.has(JSON.stringify(p)),
    hasSignal: s => rows.has(row(s)),
  });
}

// WB-128 已继承的 109 份日报 / 109 个版本 ID 与真实历史输入。
function loadContext(r) {
  const wb128 = readJson(r, WB128_EVIDENCE);
  const input = readJson(r, REAL_INPUT);
  const c22 = readJson(r, C22_EVIDENCE);
  const inherited = wb128.learning.dailyLearning;
  const reports = inherited.dailyReport;
  const days = reports.map(x => x.day);
  const dates = input.tradeDates;
  const syms = input.stocks.map(s => s.symbol);
  if (marketEvidenceAdverse(input, {historical:true}) ||
      input.stocks.some(s => marketEvidenceAdverse(s, {historical:true}) ||
        Object.hasOwn(s,'code') && s.code !== s.symbol))
    throw Error('学习历史批次或证券存在失效或冲突证据');
  if (!Number.isSafeInteger(input.splitDay) || input.splitDay < 0 ||
      dates.length !== input.splitDay + days.length || days.some((d,i) => d !== dates[input.splitDay+i]))
    throw Error('学习历史留出窗口与原日报日期不一致');
  if (input.provider !== PROVIDER || input.priceAdjustment?.mode !== 'unadjusted' ||
      input.priceAdjustment?.provider !== PROVIDER || !syms.length || new Set(syms).size !== syms.length ||
      input.stocks.some(s => !/^\d{6}$/.test(s.symbol) || s.provider !== PROVIDER ||
        s.source !== input.source || s.priceBasis !== 'unadjusted')) throw Error('学习历史输入证券身份或价格口径冲突');
  if (dates.some((d, i) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(cutoff(d)) ||
        iso(cutoff(d)).slice(0, 10) !== d || i > 0 && d <= dates[i - 1]) ||
      days.some((d, i) => !dates.includes(d) || i > 0 && d <= days[i - 1]))
    throw Error('学习历史输入日期无效、重复或倒序');
  // Duplicate rows are ambiguous even when the last one appears usable.
  const bySym = new Map(input.stocks.map(s => {
    const bars = new Map();
    for (const b of s.bars) {
      if (!b?.date) continue;
      const conflict = b.symbol != null && b.symbol !== s.symbol || b.code != null && b.code !== s.symbol ||
        b.provider != null && b.provider !== PROVIDER || b.source != null && b.source !== s.source;
      bars.set(b.date, conflict || bars.has(b.date) ? null : b);
    }
    return [s.symbol, bars];
  }));
  const bindings = inherited.fieldBindings;
  const formulaIds = Object.values(bindings).map(b => b.formulaId);
  const healthIds = Object.values(bindings).map(b => b.factorId);
  return {
    root: r, wb128, input, c22, c22Evidence: bindC22(c22), inherited, reports, days, dates, syms, bySym, bindings, formulaIds, healthIds,
    feed: { ...inherited.feed }, policy: { ...inherited.policy },
    packHash: hash(pack), // 与 factor-shadow-evolution.js 的 PACK_HASH 同构
    packWeights: Object.fromEntries(pack.factors.filter(f => formulaIds.includes(f.id)).map(f => [f.id, f.weight])),
    lastRealDay: dates.at(-1), lastDataAt: lastObservation(bySym, dates.at(-1)),
  };
}

// 逐日真实重算原健康诊断（不重复引用同一份健康结果）；与继承档案逐日核对。
const project = (formulaId, v) => {
  if (!finite(v)) return null;
  if (['qlib_cord20', 'qlib_vsumd20', 'qlib_sumd20'].includes(formulaId)) return 50 + 50 * Math.max(-1, Math.min(1, v));
  if (formulaId === 'qlib_wvma20') return 100 * v / (1 + v);
  return null;
};
// 与 WB128 independentFactorValues 同构的只读前缀投影（仅作 require 中间态回退）。
function diagnosticPanelFallback(bySym, dates, syms, endIndex) {
  const day = dates[endIndex], rows = [];
  for (const sym of syms) {
    const prefix = [];
    for (let k = endIndex - 20; k <= endIndex; k++) {
      const b = bySym.get(sym).get(dates[k]);
      if (!b) { prefix.length = 0; break; }
      prefix.push(b);
    }
    if (prefix.length !== 21) { rows.push({ symbol: sym, values: null, unavailable: 'INSUFFICIENT_REAL_BAR_PREFIX' }); continue; }
    const returns = [], changes = [], logChanges = [], weighted = [];
    for (let i = 1; i < prefix.length; i++) {
      const b = prefix[i], prior = prefix[i - 1], r = b.close / prior.close - 1;
      returns.push(r); changes.push(b.volume - prior.volume);
      logChanges.push(Math.log1p(b.volume / prior.volume)); weighted.push(Math.abs(r) * b.volume);
    }
    const rMean = mean(returns), vMean = mean(logChanges);
    const cR = returns.map(x => x - rMean), cV = logChanges.map(x => x - vMean);
    const rSS = cR.reduce((s, x) => s + x * x, 0), vSS = cV.reduce((s, x) => s + x * x, 0);
    const cov = cR.reduce((s, x, i) => s + x * cV[i], 0), total = changes.reduce((s, x) => s + Math.abs(x), 0);
    const wMean = mean(weighted), wSD = Math.sqrt(weighted.reduce((s, x) => s + (x - wMean) ** 2, 0) / 19);
    rows.push({ symbol: sym, inputFirstDay: prefix[0].date, inputLastDay: day, inputSessions: 21, priceBasis: 'unadjusted',
      values: { qlib_cord20: rSS > 0 && vSS > 0 ? Math.max(-1, Math.min(1, cov / Math.sqrt(rSS) / Math.sqrt(vSS))) : null,
        qlib_vsumd20: total > 0 ? changes.reduce((s, x) => s + x, 0) / total : null,
        qlib_wvma20: wMean > 0 ? wSD / wMean : null } });
  }
  return { day, rows };
}
const factorPanel = (bySym, dates, syms, idx) => VERIFY ? VERIFY.factorPanel(bySym, dates, syms, idx)
  : diagnosticPanelFallback(bySym, dates, syms, idx);
// WB122 archives carry their own close and observation clocks. Never timestamp
// the evidence by subtracting an arbitrary interval from the replay clock.
// Re-read mutable flags and asOf on each request; cache only timestamp parsing.
const parsedClocks = new WeakMap();
function sourceClock(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  const d = value.slice(0, 10);
  return Number.isFinite(cutoff(d)) && iso(cutoff(d)).startsWith(d) ? Date.parse(value) : NaN;
}
function availableAt(bar, day, asOf) {
  if (!bar || bar.date !== day || bar.closed !== true || bar.priceBasis !== 'unadjusted' ||
      (Object.hasOwn(bar, 'corporateAction') && bar.corporateAction !== false) || bar.halt ||
      !Number.isSafeInteger(bar.volume) || !barValid(bar)) return null;
  let t = parsedClocks.get(bar);
  if (!t || t.day !== day || t.knownAt !== bar.knownAt || t.observedAt !== bar.observedAt) {
    t = { day, knownAt: bar.knownAt, observedAt: bar.observedAt, close: Date.parse(day + 'T15:00:00+08:00'),
      known: sourceClock(bar.knownAt), observed: sourceClock(bar.observedAt) };
    parsedClocks.set(bar, t);
  }
  return t.known >= t.close && t.known <= t.observed && t.observed <= asOf &&
    consistentReceipt(bar, t.close, t.known, t.observed) ? t.observed : null;
}
function lastObservation(bySym, day) {
  const at = cutoff(day);
  const valid = [...bySym.values()].map(m => availableAt(m.get(day), day, at)).filter(finite);
  return valid.length ? iso(Math.max(...valid)) : null;
}
function prefixAvailableAt(ctx, symbol, i, asOf) {
  const bars = ctx.bySym.get(symbol);
  if (i < 20 || !bars) return null;
  let latest = 0;
  for (let j = i - 20; j <= i; j++) {
    const d = ctx.dates[j], observed = availableAt(bars.get(d), d, asOf);
    if (observed === null) return null;
    latest = Math.max(latest, observed);
  }
  return latest;
}
function diagnosticRows(ctx, day, idx, nowMs) {
  const panel = factorPanel(ctx.bySym, ctx.dates, ctx.syms, idx);
  const entries = Object.entries(ctx.bindings);
  const rows = panel.rows.map(r => {
    const row = { symbol: r.symbol, factorEvidence: {} };
    const timestamp = prefixAvailableAt(ctx, r.symbol, idx, nowMs);
    for (const [field, b] of entries) {
      const raw = timestamp === null ? null : r.values?.[b.formulaId] ?? null;
      row[field] = project(b.formulaId, raw);
      row.factorEvidence[field] = { source: PROVIDER, timestamp,
        derivedFromRealBars: timestamp !== null, formulaId: b.formulaId, projection: b.projection,
        rawFormulaValue: raw, inputFirstDay: r.inputFirstDay, inputLastDay: r.inputLastDay,
        inputSessions: r.inputSessions, inputArchive: REAL_INPUT, priceBasis: 'unadjusted', simulated: false };
    }
    return row;
  });
  return { panel, rows, futureLeak: panel.rows.some(x => x.inputLastDay && x.inputLastDay > day) };
}
function healthSeries(ctx) {
  const { feed, policy, healthIds, days, dates } = ctx;
  let baseline = null;
  const out = [];
  for (const day of days) {
    const idx = dates.indexOf(day), nowMs = closeOf(day) + 60000, frozenAt = nowMs - 1000;
    const { rows, futureLeak } = diagnosticRows(ctx, day, idx, nowMs);
    if (!baseline) baseline = freezeHealthBaseline({ schemaVersion: 1, feed, factorIds: healthIds, policy,
      baseline: { schemaVersion: 1, feed, asOf: frozenAt,
        rows: diagnosticRows(ctx, day, idx, frozenAt).rows } }, { now: frozenAt });
    const health = evaluateFactorHealth(baseline, { schemaVersion: 1, feed, asOf: nowMs, rows }, { now: nowMs });
    const slim = health.factors.map(f => ({ factorId: f.factorId, status: f.status, reasons: f.reasons,
      validCount: f.validCount, validFraction: round(f.validFraction, 4), meanShift: round(f.meanShift, 4),
      meanScore: round(f.meanScore, 4) }));
    const inheritedSlim = ctx.reports[days.indexOf(day)].health.map(f => ({ factorId: f.factorId,
      status: f.status, reasons: f.reasons, validFraction: round(f.validFraction, 4), meanShift: round(f.meanShift, 4) }));
    const verified = slim.length === inheritedSlim.length && slim.every((f, i) => {
      const b = inheritedSlim[i];
      return f.factorId === b.factorId && f.status === b.status &&
        JSON.stringify(f.reasons) === JSON.stringify(b.reasons) &&
        Math.abs(f.validFraction - b.validFraction) < 1e-8 &&
        (f.meanShift === null ? b.meanShift === null || b.meanShift === 0 : Math.abs(f.meanShift - b.meanShift) < 1e-6);
    });
    out.push({ day, nowMs, frozenAt, futureLeak, rows, health, slim, inheritedSlim, verified,
      validSamples: slim.reduce((n, f) => n + f.validCount, 0),
      reasons: slim.flatMap(f => f.reasons.map(r => f.factorId + ':' + r)),
      digest: hash(slim.map(f => ({ factorId: f.factorId, status: f.status, reasons: f.reasons,
        validFraction: f.validFraction, meanShift: f.meanShift }))) });
  }
  return out;
}

// 真实当日可知前缀因子值 + 真实次日收益 → 每日同批截面 RankIC（原 spearman）。
function icSeries(ctx) {
  const out = [];
  for (let i = ctx.input.splitDay; i < ctx.dates.length - 1; i++) {
    const day = ctx.dates[i], next = ctx.dates[i + 1];
    const panel = factorPanel(ctx.bySym, ctx.dates, ctx.syms, i);
    const fwd = new Map();
    for (const sym of ctx.syms) {
      const bars = ctx.bySym.get(sym), target = bars.get(next);
      if (prefixAvailableAt(ctx, sym, i, closeOf(day) + 60000) === null ||
          availableAt(target, next, closeOf(next) + 60000) === null) continue;
      const value = target.close / bars.get(day).close - 1;
      if (finite(value)) fwd.set(sym, value);
    }
    const ic = {}, pairsByFactor = {};
    for (const id of ctx.formulaIds) {
      const pairs = panel.rows.map(r => [r.values?.[id], fwd.get(r.symbol)]).filter(([v, f]) => finite(v) && finite(f));
      pairsByFactor[id] = pairs.length;
      ic[id] = pairs.length >= 8 ? spearman(pairs.map(p => p[0]), pairs.map(p => p[1])) : null;
    }
    out.push({ day, next, pairs: fwd.size, pairsByFactor, ic });
  }
  return out;
}

// 冻结真实信号队列：只用真实未复权收盘与真实交易日历，不用未来数据。
function frozenSignalQueue(ctx) {
  const days = ctx.days.filter((_, i) => i % 6 === 0).slice(0, 20);
  const signals = [];
  for (const day of days) for (const sym of ctx.syms) {
    const b = ctx.bySym.get(sym).get(day);
    if (availableAt(b, day, cutoff(day)) === null) continue;
    signals.push({ signalId: 'WB129-' + day + '-' + sym, symbol: sym, system: 'research',
      cohort: 'wb129-real-input-queue', provenance: REAL_INPUT, signalDate: day,
      signalAt: cutoff(day), baselineClose: b.close });
  }
  return { days, signals };
}
// Evaluate each source session against its own cutoff. A later, valid close
// cannot resolve an intervening corporate action or a missing archive row.
function marketSnapshot(ctx, day, observedAt, gaps) {
  const dates = ctx.dates.filter(d => d <= day);
  return { schemaVersion: 1, feed: ctx.feed, asOf: day, observedAt, calendar: ctx.dates,
    stocks: ctx.syms.map(symbol => {
      const original = ctx.bySym.get(symbol), bars = [], corporateActions = [], missing = [];
      for (const date of dates) {
        const bar = original.get(date), at = cutoff(date);
        if (availableAt(bar, date, at) !== null) {
          bars.push({ date, close: bar.close, volume: bar.volume, suspended: false });
          continue;
        }
        missing.push(date);
        // Keep the declaration even though the affected bar is ineligible.
        // Do not infer an event from a gap or from a later disclosure.
        const action = bar?.corporateAction;
        if (action !== true && (!action || typeof action !== 'object' || Array.isArray(action))) continue;
        const known = sourceClock(bar.knownAt), seen = sourceClock(bar.observedAt);
        if (known <= seen && seen <= at &&
            (action.publishedAt === undefined || sourceClock(action.publishedAt) <= seen)) corporateActions.push(date);
      }
      if (missing.length) gaps.set(symbol, missing);
      return { symbol, bars, corporateActions };
    }) };
}
function windowHasGap(gaps, symbol, start, end) {
  return gaps.get(symbol)?.some(d => d > start && d <= end) === true;
}
function forwardForDay(ctx, queue, day, gaps = new Map()) {
  const now = cutoff(day) + 2000, observedAt = cutoff(day) + 1000;
  const signals = queue.signals.filter(s => s.signalDate <= day);
  if (!signals.length) return null;
  const cohort = freezeCohort({ schemaVersion: 1, feed: ctx.feed, signals }, { now, recordProtocol: true });
  const view = evaluateForward(cohort, marketSnapshot(ctx, day, observedAt, gaps), { now });
  // The original observer checks target price and corporate actions. WB122
  // additionally requires a continuous, documented window for training.
  if (!gaps.size) return view;
  for (const rec of view.records) for (const w of rec.windows) {
    if (w.status !== 'observed' || !windowHasGap(gaps, rec.symbol, rec.signalDate, w.targetDate)) continue;
    w.status = 'unavailable-archive-window';
    w.priceReturnPct = null;
  }
  for (const group of view.groups) {
    const members = view.records.filter(r => r.system === group.system && r.cohort === group.cohort);
    for (const [i, window] of group.windows.entries()) {
      const observed = members.map(r => r.windows[i]).filter(w => w.status === 'observed');
      window.observedCount = observed.length;
      window.unobservedCount = members.length - observed.length;
      window.meanPriceReturnPct = mean(observed.map(w => w.priceReturnPct));
    }
  }
  return view;
}

// 原复盘引擎对真实输入档的真实回执核对（不构造 corporateAction:false 的假源档）。
function reviewEngineCheck(ctx, queue, day, horizon) {
  const idx = ctx.dates.indexOf(day);
  const signal = queue.signals.find(s => ctx.dates.indexOf(s.signalDate) + horizon === idx);
  if (!signal) return { engine: MODULE.review, status: 'no-real-frozen-signal-window', target: day };
  const si = ctx.dates.indexOf(signal.signalDate);
  const sessions = ctx.dates.slice(si + 1, si + 1 + horizon);
  if (sessions.length !== horizon || sessions.at(-1) !== day) return null;
  const sym = signal.symbol, target = day;
  if (sessions.some(d => availableAt(ctx.bySym.get(sym).get(d), d, cutoff(d)) === null))
    return { engine: MODULE.review, target, status: 'invalid-bar', changePct: null, rawChangePct: null,
      reason: '目标窗口缺少同证券同日截止前可知的已收盘原始行情' };
  const bars = sessions.map(d => {
    const b = ctx.bySym.get(sym).get(d);
    return { date: d, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume,
      observedAt: Date.parse(b.observedAt), sourceTimestamp: Date.parse(b.knownAt) };
  });
  const pick = { code: sym, source: PROVIDER, priceBasis: 'unadjusted', price: signal.baselineClose };
  const ev = { kind: 'analysis', recordedAt: cutoff(target) + 2000, hash: hash(['wb129-original-archive', target]),
    data: { provider: PROVIDER, symbol: sym, priceBasis: 'unadjusted',
      observationHash: hash(bars), asOf: cutoff(target) + 1000, bars } };
  try {
    const w = reviewOriginalPriceWindow(pick, sessions, horizon, [ev], cutoff(target) + 3000, false);
    return { engine: MODULE.review, target, status: w.status, changePct: w.changePct ?? null,
      rawChangePct: w.rawChangePct ?? null, corporateActionEvidence: w.corporateActionEvidence ?? null };
  } catch (e) { return { engine: MODULE.review, target, status: 'engine-error', reason: e.message }; }
}

// 持久原试验记录 / 预注册 / 影子审批与真实回滚回执：只读扫描，找不到就如实列原因。
function boundedJsonFiles(dir, budget, optional) {
  // The receipt budget applies to candidates, not unrelated validation files.
  // Never compute "unused" trials from a silently truncated scan.
  const out = [];
  let entries = 0;
  function walk(d,depth) {
    if (depth>32) throw Error('学习档案目录层级超限，试验预算未判定');
    const stat=fs.lstatSync(d);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('学习档案目录未核实，试验预算未判定');
    const stream=fs.opendirSync(d);
    try {
      let e;
      while ((e=stream.readSync())) {
        if (++entries>50000) throw Error('学习档案目录过大，试验预算未判定');
        const file=path.join(d,e.name);
        if (e.isSymbolicLink()) throw Error('学习档案含链接，试验预算未判定');
        if (e.isDirectory()) walk(file,depth+1);
        else if (/\.json$/i.test(e.name) && /trial|shadow|evolution|prereg|holdout|rollback/i.test(e.name)) {
          if (!e.isFile() || out.length>=budget) throw Error('学习档案未完整扫描，试验预算未判定');
          out.push(file);
        }
      }
    } finally { stream.closeSync(); }
  }
  if (optional) {
    try { fs.lstatSync(dir); } catch (error) { if (error.code==='ENOENT') return []; throw error; }
  }
  walk(dir,0);
  return out.sort();
}
function persistentRecords(ctx) {
  const roots = [path.join(ctx.root, VALIDATION), path.join(ctx.root, 'V6_BO', 'docs', 'validation')];
  const files = roots.flatMap((d,i) => boundedJsonFiles(d, 2500, i===1));
  const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
  let remaining=64*1024*1024;
  const trialArchives = [], preregistrations = [], rollbackReceipts = [], promotionReviews = [];
  for (const file of files) {
    let d;
    try {
      const item=readBoundedJsonEvidence(file,{maxBytes:Math.min(8*1024*1024,remaining)});
      remaining-=item.raw.length; d=item.data;
    } catch { throw Error('学习档案读取不完整，试验预算未判定'); }
    const rel = path.relative(ctx.root, file).replace(/\\/g, '/');
    if (d?.mode === 'v6-factor-shadow-evolution-v1') trialArchives.push({ file: rel, report: d });
    if (d?.mode === 'v6-shadow-candidate-prereg-v1' || d?.mode === SEED_MODE) {
      // A directory hit alone is not a verified seed. Non-seed registrations
      // require their original feature context and are inventory only here.
      let verified = false;
      if (d.mode === SEED_MODE) {
        try { verifySeedRegistrationMetadata(d); verified = true; } catch { /* not verified */ }
      }
      preregistrations.push({ file: rel, record: d, verified });
    }
    if (/^shadow-rollback-.*\.json$/.test(path.basename(file))) {
      try { rollbackReceipts.push({ file: rel, record: readShadowRollbackReceipt(file) }); }
      catch { /* A corrupt or unrelated receipt cannot establish a rollback. */ }
    }
    if (d?.mode === 'v6-factor-shadow-evolution-v1' && d.factorPromotionReview) {
      const {fingerprint, ...payload} = d, review = d.factorPromotionReview;
      if (d.schemaVersion !== 1 || d.shadowOnly !== true || d.canTrade !== false ||
          d.productionWeightsChanged !== false || hash(payload) !== fingerprint ||
          d.packFingerprint !== ctx.packHash || review.packFingerprint !== d.packFingerprint ||
          review.candidateFingerprint !== d.trialAudit?.candidateFingerprint) continue;
      try {
        validateArchivedShadowReview(d);
        if (!(cutoff(d.lastObservationDay) <= review.inputsObservedAt) ||
            d.rollbackReviewSuggested !== review.rollbackReviewSuggested) continue;
        promotionReviews.push({ file: rel, review, day: d.lastObservationDay });
      } catch { /* an unverified fragment does not prove a shadow review */ }
    }
  }
  preregistrations.sort((a,b) => (b.record.recordedAt || 0) - (a.record.recordedAt || 0));
  promotionReviews.sort((a,b) => String(b.day).localeCompare(String(a.day)));
  let preregRefusal, reviewRefusal;
  try { verifySeedRegistrationMetadata({}); } catch (e) { preregRefusal = e.message; }
  try { validateShadowReview({}); } catch (e) { reviewRefusal = e.message; }
  // An executor receipt alone does not identify a daily research trial.
  const verifiedReviews = new Set(promotionReviews.map(r => r.file));
  const linked = rollbackReceipts.filter(({ record }) => trialArchives.some(({ file, report }) => {
    if (!verifiedReviews.has(file) || report.factorPromotionReview.reviewedAt > record.observedAt) return false;
    if (report.rollbackReviewSuggested !== true || report.packFingerprint !== record.packFingerprint ||
        report.trialAudit?.candidateFingerprint !== record.candidateFingerprint ||
        hash(Object.fromEntries(Object.entries(report).filter(([key]) => key !== 'fingerprint'))) !== report.fingerprint ||
        !(cutoff(report.lastObservationDay) <= record.observedAt)) return false;
    try { return validateShadowReview(report.factorPromotionReview) === record.reviewFingerprint &&
      report.factorPromotionReview.candidateFingerprint === record.candidateFingerprint &&
      report.factorPromotionReview.packFingerprint === record.packFingerprint; }
    catch { return false; }
  }));
  const inventory = { filesScanned: files.length, trialArchives, preregistrations, rollbackReceipts: linked,
    promotionReviews, preregRefusal, reviewRefusal };
  return ctx.lastRealDay ? archivePrefix(inventory, ctx.lastRealDay) : inventory;
}

function archivePrefix(inventory, day) {
  const at = cutoff(day);
  const preregistrations = inventory.preregistrations.filter(({record:r}) =>
    Number.isSafeInteger(r.registeredAt) && r.registeredAt > 0 && r.registeredAt <= at &&
    (r.mode !== SEED_MODE || (Number.isSafeInteger(r.recordedAt) && r.recordedAt >= r.registeredAt && r.recordedAt <= at)));
  return { ...inventory, preregistrations,
    trialArchives: inventory.trialArchives.filter(({report}) => !(cutoff(report.lastObservationDay) > at)),
    promotionReviews: inventory.promotionReviews.filter(x => cutoff(x.day) <= at && x.review.reviewedAt <= at),
    rollbackReceipts: inventory.rollbackReceipts.filter(x => x.record.observedAt <= at) };

}

// 自动补采/恢复：真实调用原缺口发现与恢复决策（只读，不补造缺口记录）。
function captureRecovery(ctx) {
  const dir = path.join(ctx.root, 'V6_BO', 'docs', 'validation', 'factor-learning-captures');
  const gaps = discoverCaptureGaps(dir);
  return { captureDir: path.relative(ctx.root, dir).replace(/\\/g, '/'), ...captureThrough(gaps, ctx.lastRealDay) };
}
function captureThrough(all, day) {
  const gaps = { partialDays: all.partialDays.filter(d => d <= day),
    attemptDays: all.attemptDays.filter(x => x.day <= day), recordedGapDays: all.recordedGapDays.filter(d => d <= day) };
  const coverage = { status: 'unknown', expectedDays: null, capturedDays: null, missingCaptureDays: null,
    partialCaptureDays: gaps.partialDays, attemptDays: gaps.attemptDays, recordedGapDays: gaps.recordedGapDays };
  const plan = captureRecoveryPlan(coverage, { asOf: day, status: 'skip-no-captured-signal-days' }, 'observe');
  return { gaps, plan,
    engine: MODULE.maturity + ' / ' + MODULE.cycle };
}

// C22 六策略真实结构事实（费用口径仍待正式裁定，只作描述性竞争，不作认证）。
function competitionThrough(ctx, day) {
  const idx = ctx.dates.indexOf(day);
  const sources = new Map(), byStrategy = new Map(), bySecurityDay = new Map();
  // The frozen labels use exactly the 60 SSE/SZSE sessions of this window.
  // A Saturday injected into the separate WB122 index must not advance maturity.
  const first = ctx.dates.indexOf('2026-09-18'), last = ctx.dates.lastIndexOf('2026-12-18');
  const verified = ctx.c22Evidence?.matches(ctx.c22) === true && first >= 0 && last - first === 59 &&
    hash(ctx.dates.slice(first, last + 1)) === 'aaca1976cbfdb73195e20610a1814196d6a22dce3958760fdeac8b38a12bd65d';
  const archive = verified ? ctx.c22 : {};
  for (const p of Array.isArray(archive.perCode) ? archive.perCode : []) {
    if (typeof p?.code !== 'string') continue;
    sources.set(p.code, sources.has(p.code) || !ctx.c22Evidence.hasSource(p) ? null : p);
  }
  for (const s of Array.isArray(archive.signals) ? archive.signals : []) {
    if (typeof s?.code !== 'string' || typeof s.strategy !== 'string') continue;
    const start = ctx.dates.indexOf(s.entryDay), net = s.netReturnPctByHorizon?.['5'];
    if (start < 1 || start + 4 > idx || !finite(net)) continue;
    const target = ctx.dates[start + 4], source = sources.get(s.code);
    if (source?.status !== 'done' || !(target <= source.windowEnd) ||
        !(s.signalDay >= source.windowStart && s.signalDay === ctx.dates[start - 1]) ||
        !finite(s.entryOpen) || s.entryOpen <= 0 || !Object.hasOwn(archive.summary || {}, s.strategy)) continue;
    // Only mature rows enter duplicate/conflict diagnostics. Different strategies
    // may share a label, but its entry price and outcome must agree.
    const key = JSON.stringify([s.code, s.signalDay]);
    const group = bySecurityDay.get(key) || { start, price: s.entryOpen, net, strategies: new Map(), rows: 0 };
    if (!ctx.c22Evidence.hasSignal(s) || group.price !== s.entryOpen || group.net !== net) group.conflict = true;
    group.rows++;
    if (group.strategies.has(s.strategy) && group.strategies.get(s.strategy) !== s.isEvent)
      group.conflict = true;
    group.strategies.set(s.strategy, s.isEvent);
    bySecurityDay.set(key, group);
  }
  let excludedConflictRows = 0, excludedDuplicateRows = 0, samples = 0;
  const targets = new Set();
  const signalKinds = {eventRows: 0, continuationRows: 0, unknownRows: 0};
  const overlap = { securityDays: 0, multiStrategySecurityDays: 0, extraStrategyRows: 0,
    targetDays: 0, overlappingAdjacentWindows: 0 };
  for (const group of bySecurityDay.values()) {
    if (group.conflict) { excludedConflictRows += group.rows; continue; }
    excludedDuplicateRows += group.rows - group.strategies.size;
    overlap.securityDays++;
    if (group.strategies.size > 1) overlap.multiStrategySecurityDays++;
    overlap.extraStrategyRows += group.strategies.size - 1;
    targets.add(group.start + 4);
    for (const [strategy, isEvent] of group.strategies) {
      signalKinds[isEvent === true ? 'eventRows' : isEvent === false ? 'continuationRows' : 'unknownRows']++;
      if (!byStrategy.has(strategy)) byStrategy.set(strategy, []);
      byStrategy.get(strategy).push(group.net);
      samples++;
    }
  }
  const days = [...targets].sort((a, b) => a - b);
  overlap.targetDays = days.length;
  overlap.overlappingAdjacentWindows = days.filter((d, i) => i > 0 && d - days[i - 1] < 5).length;
  // Preserve the descriptive sort for legacy callers. Five-session labels
  // cannot supply daily account equity, even if no two windows overlap.
  const ranking = [...byStrategy.entries()].map(([strategy, rows]) => ({ strategy,
    samples: rows.length, meanNetReturnPct: round(mean(rows), 4) }))
    .sort((a, b) => (b.meanNetReturnPct ?? -Infinity) - (a.meanNetReturnPct ?? -Infinity))
    .map((x, i) => ({ ...x, rank: i + 1 }));
  return { status: samples ? 'descriptive-only' : 'insufficient-real-evidence', samples,
    excludedFuture: null, excludedConflictRows, excludedDuplicateRows, overlap, signalKinds,
    // The last maturity date does not establish that a historical alert ever existed.
    historicalReplayOnly: true, countsAsReal: false, archiveVerified: verified,
    archiveFetchedAt: archive.fetchedAt ?? null, sourceLabel: archive.sourceLabel ?? null,
    rosterAsOfDay: archive.universe?.asOfDay ?? null, survivorshipBias: archive.universe?.survivorshipBias ?? null,
    portfolioStatus: 'not-evaluable', netReturnPct: null, maxDrawdownPct: null, observations: null,
    ranking, rankingBasis: 'unpaired-five-session-label-means', rankingAllowed: false,
    caliber: archive.caliber ?? null, fees: archive.fees ?? null, lastEvidenceDay: days.length ? ctx.dates[days.at(-1)] : null,
    engine: 'wb129-learning-ledger.cjs::competitionThrough / ' + evidencePath(C22_EVIDENCE),
    reason: !verified ? 'C22 归档版本、开市日期或来源口径不符，不能复核。' : samples
      ? 'C22 是事后历史回放，名册存在幸存者偏差。连续信号不独立，不能证明当日已提示。仅按各组五日标签均值排序，费用为假设值。样本未配对且持有期可能重叠，缺少共同基准、成交账本和逐日净值，无法评估公平排名、组合净收益或回撤。'
      : '截至本日无有效且已成熟的 C22 五日标签，不能评估组合绩效或排名。' };
}

// 真实衰减/可靠性诊断：只消费已成熟的次日收益，不把未成熟日补 0。
function decayForDay(ctx, ic, day) {
  const available = ic.filter(x => x.next <= day).slice(-10);
  const weights = Object.fromEntries(ctx.formulaIds.map(id => [id, 1]));
  const scorer = (rows, ids, w) => {
    const d = rows[0]?.day, entry = ic.find(x => x.day === d);
    if (!entry || d >= day) return { days: 0, meanIC: null };
    const pairs = ids.map(id => [w[id], entry.ic[id]]).filter(([v, x]) => finite(v) && finite(x));
    if (!pairs.length) return { days: 0, meanIC: null };
    const total = pairs.reduce((s, [v]) => s + v, 0);
    return { days: 1, meanIC: pairs.reduce((s, [v, x]) => s + v * x, 0) / total };
  };
  let decay;
  try { decay = assessShadowDecay(available.map(x => ({ day: x.day })), ctx.formulaIds, weights, weights, scorer); }
  catch (e) { decay = { status: 'engine-error', reason: e.message }; }
  return { ...decay, engine: MODULE.reliability,
    note: '无持久影子模型权重，基准权重与接受权重相同；仅作输入/IC 衰减诊断，不据此宣称影子模型无衰减或触发回滚' };
}

function unavailability(ctx, capture, persistence, fourSystem) {
  const last = ctx.lastDataAt, recapture = capture.plan.action ?? null;
  const gapReason = '真实捕获目录不存在，discoverCaptureGaps 返回空证据；不得为凑齐训练日构造当日冻结回执';
  return [
    { item: '持久原试验记录（v6-factor-shadow-evolution-v1 档案）', status: 'unavailable',
      reason: persistence.trialArchives.length ? null : '只读扫描真实档案目录未发现任何原影子演化试验档案；assessGlobalTrialBudget 返回 empty-input',
      lastValidAt: last, autoRecapture: recapture, nextCondition: '原自动盘后队列产出不可变 receipt/cohort/features 与已封存试验报告后，按原 6 次/90 独立信号日预算逐份复核' },
    { item: '真实预注册候选', status: 'unavailable', reason: persistence.preregistrations.some(x => x.verified) ? '仅核验种子元数据，尚未验证原冻结前缀及独立保留集' : persistence.preregRefusal,
      lastValidAt: last, autoRecapture: recapture, nextCondition: '需 36+ 个真实冻结特征前缀与事前封存指纹，经 verifyPreregisteredCandidate 通过后才可查看独立保留日' },
    { item: '影子审批回执 / 批准拒绝', status: 'unavailable', reason: persistence.promotionReviews.length ? '影子研究回执不能证明正式批准或拒绝' : persistence.reviewRefusal,
      lastValidAt: last, autoRecapture: recapture, nextCondition: '原 factorPromotionReview 回执经 validateShadowReview 六项冻结字段核对，并由原负责人人工批准；未授权不晋级' },
    { item: '隔离环境真实回滚演练', status: 'unavailable',
      reason: persistence.rollbackReceipts.length ? null : '未发现 shadow-rollback-*.json 原回执；版本链指针存在不等于已核数据和预算不丢',
      lastValidAt: last, autoRecapture: recapture, nextCondition: '需影子环境注册表修订 CAS + 不可覆盖回执，核回滚前后版本链、109 份日报与预算 usedTrials 不丢；正式权重不动' },
    { item: 'T+1/3/5/10/20 原复盘引擎独立源档', status: 'unavailable',
      reason: '真实输入档只有 knownAt/observedAt 首次可知时点，无原日线证据接收时钟与公司行动声明；reviewOriginalPriceWindow 拒绝回填',
      lastValidAt: last, autoRecapture: gapReason, nextCondition: '取得当日独立源档接收回执、复权/公司行动证据与真实成交约束后，逐期限调用原复盘引擎，不用 corporateAction:false 伪造源档' },
    { item: '四体系同版本/成本/环境共同样本竞争', status: fourSystem.status,
      reason: fourSystem.reason, lastValidAt: last, autoRecapture: recapture,
      nextCondition: '需四体系同版本、时点、成本、环境与已成熟可核验共同样本，经 strategyCompetition 达到 30 样本/10 共同日门才形成描述性排名' },
  ].filter(item => item.reason !== null);
}

// Keep original file bindings while passing native, unwrapped archives to the
// global budget. Never charge an old inspection again on a monitoring day.
function trialWindow(archives, dates, packHash) {
  const day = dates.at(-1);
  const visible = archives.filter(({ report }) => {
    const d = report.lastObservationDay;
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
        !Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d)
      throw Error('全局研究档案最后观察日期无效');
    return d <= day;
  });
  const budget = assessGlobalTrialBudget(visible.map(a => a.report), dates, packHash);
  const consumed = visible.some(({ report }) => report.lastObservationDay === day &&
    report.fingerprint === budget.lastTrialFingerprint && report.shadowOnly === true &&
    report.schemaVersion === 1 && report.trialAudit?.status === 'consumed') ? 1 : 0;
  return { budget, consumed, files: visible.map(a => a.file) };
}

function buildDailyReport(ctx, n, prepared) {
  const day = ctx.days[n], inherited = ctx.reports[n], h = prepared.health[n], idx = ctx.dates.indexOf(day);
  const forward = prepared.forward[n];
  const { queue } = prepared;
  const signalsKnown = queue.signals.filter(s => s.signalDate <= day);
  // 研究 1/5/20/60：原 forward-signal-observer 的真实成熟状态逐日核对。
  const research = {}, newToday = {}, cumulative = {};
  let newLegal = 0, cumulativeLegal = 0, excludedDuplicate = 0, excludedUnavailable = 0;
  const seenTarget = new Set(), training = [];
  for (const horizon of HORIZONS) {
    const rows = forward ? forward.records.map(r => r.windows.find(w => w.tradingDays === horizon)).filter(Boolean) : [];
    const observed = rows.filter(w => w.status === 'observed'), pending = rows.filter(w => w.status === 'pending');
    const unavailable = rows.filter(w => !['observed', 'pending'].includes(w.status));
    const fresh = observed.filter(w => w.targetDate === day);
    excludedUnavailable += unavailable.length;
    research[horizon] = { tradingDays: horizon, engine: MODULE.forward, statuses: rows.length,
      observed: observed.length, pending: pending.length, unavailable: unavailable.length,
      unavailableKinds: unavailable.reduce((m, w) => (m[w.status] = (m[w.status] || 0) + 1, m), {}),
      newToday: fresh.length, meanPriceReturnPct: round(mean(observed.map(w => w.priceReturnPct).filter(finite)), 6),
      targetDay: rows.find(w => w.tradingDays === horizon)?.targetDate ?? null };
    newToday[horizon] = fresh.length;
    cumulative[horizon] = observed.length;
    for (const w of observed) {
      if (w.targetDate > day || !finite(w.priceReturnPct)) { excludedUnavailable++; continue; }
      const rec = forward.records.find(r => r.windows.some(x => x === w));
      const key = [rec?.symbol, w.targetDate, horizon].join('|');
      if (seenTarget.has(key)) { excludedDuplicate++; continue; }
      seenTarget.add(key);
      const legal = w.status === 'observed' && rec.signalAt < cutoff(w.targetDate);
      if (legal) { cumulativeLegal++; if (w.targetDate === day) newLegal++;
        training.push({ signalId: rec.signalId, symbol: rec.symbol, signalDate: rec.signalDate,
          targetDate: w.targetDate, horizon, priceReturnPct: round(w.priceReturnPct, 6),
          cohortFingerprint: forward.cohortFingerprint, marketFingerprint: forward.marketFingerprint }); }
      else excludedUnavailable++;
    }
  }
  // T+1/3/5/10/20：按各原期限真实交易日逐日成熟标签，合法性与独立性逐项核对。
  const review = {};
  let reviewMatured = 0, reviewLegal = 0;
  for (const horizon of REVIEW_HORIZONS) {
    const rows = [];
    for (const s of signalsKnown) {
      const ti = ctx.dates.indexOf(s.signalDate) + horizon;
      if (ti >= ctx.dates.length) continue;
      const target = ctx.dates[ti];
      if (ctx.dates.indexOf(target) > idx) continue;
      const b = ctx.bySym.get(s.symbol).get(target);
      const valid = !windowHasGap(prepared.gaps[n], s.symbol, s.signalDate, target) &&
        availableAt(b, target, cutoff(target)) !== null;
      const priceReturnPct = valid && finite(s.baselineClose) && s.baselineClose > 0 ? (b.close / s.baselineClose - 1) * 100 : null;
      rows.push({ signalId: s.signalId, symbol: s.symbol, signalDate: s.signalDate, target,
        grossPriceChangePct: round(priceReturnPct, 6), barValid: valid,
        legal: false, independent: false,
        exclusionReason: valid ? '原独立日线源档接收时钟/公司行动证据缺失，reviewOriginalPriceWindow 未给出 observed 回执'
          : '复盘窗口缺少截止前可核实的同证券收盘原件，或存在未解决的公司行动' });
    }
    const maturedToday = rows.filter(r => r.target === day);
    reviewMatured += rows.length;
    review[horizon] = { tradingDays: horizon, engine: MODULE.review,
      originalEngineReceipt: prepared.reviewChecks[n][horizon],
      maturedLabels: rows.length, maturedToday: maturedToday.length, legalIndependent: 0,
      excluded: rows.length, exclusionReason: rows[0]?.exclusionReason ?? null,
      sample: rows.slice(0, 3) };
  }
  // 预算：真实持久试验档案（无档案即 empty-input，绝不计 shadowTrialDays）。
  const { budget, consumed, files } = trialWindow(prepared.persistence.trialArchives, ctx.dates.slice(0, idx + 1), ctx.packHash);
  const archive = archivePrefix(prepared.persistence, day);
  const registration = archive.preregistrations.find(x => x.verified);
  const rollbacks = archive.rollbackReceipts;
  // 当日学习内容：真实健康诊断 + 真实成熟标签 + 真实 IC 诊断；规律新增/掉出取原健康原因集合之差。
  const prevReasons = n ? prepared.health[n - 1].reasons : [];
  const rulesAdded = h.reasons.filter(r => !prevReasons.includes(r));
  const rulesDropped = prevReasons.filter(r => !h.reasons.includes(r));
  const competition = competitionThrough(ctx, day);
  const decay = decayForDay(ctx, prepared.ic, day);
  const currentIC = prepared.ic.find(row => row.next === day);
  const capture = captureThrough(prepared.capture.gaps, day);
  // This report diagnoses the inputs. It does not originate proposals.
  // Archived trial consumption remains separate from proposals made here.
  const shadowTrial = { engine: MODULE.budget, proposals: 0, promoted: 0, consumedTrialThisDay: consumed,
      realTrialArchives: files, holdoutAlreadyInspected: budget.holdoutAlreadyInspected };
  return {
    day, completedAt: iso(h.nowMs), completedAtBasis: 'historical-diagnostic-clock',
    actualLearningCompletedAt: null, actualLearningSamples: null,
    reportAsOf: iso(cutoff(day) + 3000), reportBasis: 'historical-replay-only',
    asOfKnownData: day, noFutureData: h.futureLeak === false && (forward ? forward.asOf === day : true),
    archive: { entity: 'learning-daily-report', day, versionId: inherited.version.versionId,
      previousVersionId: inherited.version.previousVersionId, rollbackPointer: inherited.version.rollbackPointer,
      evidencePath: evidencePath(WB128_EVIDENCE, '/learning/dailyLearning/dailyReport/' + n),
      inheritedReport: evidencePath(WB128_EVIDENCE, '/learning/dailyReport/' + n) },
    dailyLearningContent: { engine: MODULE.health, healthVerifiedAgainstInherited: h.verified,
      health: h.slim, distinctHealthDigest: h.digest, validSamples: h.validSamples,
      validSamplesUnit: 'factor-symbol-pairs', inputRows: h.rows.length, diagnosticProjectionOnly: true,
      maturedLabelTopics: Object.keys(newToday).filter(k => newToday[k] > 0).map(k => 'research-H' + k),
      icDiagnostics: currentIC?.ic ?? null,
      icWindow: currentIC ? { featureDay: currentIC.day, targetDay: currentIC.next,
        pairsByFactor: currentIC.pairsByFactor, diagnosticOnly: true } : null },
    newValidSamples: { today: newLegal, cumulativeThroughDay: prepared.cumulativeLegal[n],
      legalIndependentOnly: true, historicalReplayOnly: true, excludedDuplicate, excludedUnavailableOrFuture: excludedUnavailable,
      engine: MODULE.forward },
    exclusions: { duplicateTargetWindow: excludedDuplicate, unavailableOrFuture: excludedUnavailable,
      reviewLabelsWithoutIndependentReceipt: reviewMatured, reviewLegalIndependent: reviewLegal,
      budgetEmptyInput: budget.archiveEvidence === 'empty-input' ? 1 : 0 },
    rules: { added: rulesAdded, dropped: rulesDropped, basis: 'evaluateFactorHealth 逐日真实原因集合差集（研究诊断标签，不是正式规则变更）' },
    maturityLabels: { research, review, reviewHorizons: REVIEW_HORIZONS, researchHorizons: HORIZONS,
      newToday, cumulative, trainingEligibleRecords: training.length, trainingEligibleSample: training.slice(0, 5),
      onlyMaturedLegalIndependentEnterTraining: true,
      trainingEngine: MODULE.forward, noFutureDataPollution: training.every(t => t.targetDate <= day) },
    competition,
    factorDecay: decay,
    purification: { mode: 'shadow-only', retiredFormalFactors: 0, watchReasons: h.reasons,
      inputWarningCount: h.reasons.length,
      affectedInputs: h.slim.filter(f => f.reasons.length).map(f => f.factorId),
      shadowCandidatesMarked: shadowTrial.proposals, formalWeightsChanged: false,
      engine: MODULE.reliability + ' / ' + MODULE.health,
      note: '仅记录输入预警。候选数取本日报实际提议数。缺样本不补零，不删除正式因子。' },
    trialBudget: { engine: MODULE.budget, status: budget.status, usedTrials: budget.usedTrials,
      remainingTrials: budget.remainingTrials, maxTrials: MAX_TRIALS, windowDays: WINDOW_DAYS,
      windowStartDay: budget.windowStartDay, asOfDay: budget.asOfDay, allTimeTrialCount: budget.allTimeTrialCount,
      archiveEvidence: budget.archiveEvidence, independenceCertified: budget.independenceCertified,
      persistentArchives: files.length, emptyTrialRecordsNotCountedAsShadowTrialDays: budget.archiveEvidence === 'empty-input' },
    shadowTrial,
    approval: { approvedPromotions: 0, rejectedProposals: 0,
      rejectionReason: archive.promotionReviews.length ? '原影子回执仅供研究，正式晋级仍需负责人审批' : archive.reviewRefusal,
      requiresOriginalHumanApproval: true,
      preregistrationStatus: registration ? 'persisted' : 'unavailable',
      preregistrationRecordedAt: registration?.record.recordedAt ?? null,
      preregistrationMetadataOnly: true,
      preregistrationRefusal: registration ? null : archive.preregRefusal },
    version: { versionId: inherited.version.versionId, previousVersionId: inherited.version.previousVersionId,
      rollbackPointer: inherited.version.rollbackPointer, chainLinkIntact: prepared.chainLinks[n],
      realRollbackVerified: rollbacks.length > 0,
      rollbackReceipts: rollbacks.map(x => x.file),
      productionWeightsChanged: false },
    recovered: { autoRecaptureAction: capture.plan.action, captureGaps: capture.gaps,
      lastValidAt: lastObservation(ctx.bySym, day),
      lastValidAtBasis: 'latest-archived-bar-observation-for-day',
      nextCondition: '原自动盘后队列产出不可变捕获回执与真实源档，并按原预算/审批/回滚门逐项复核' },
  };
}

function buildLearningDailyLedger(root) {
  const r = resolveRoot(root), ctx = loadContext(r);
  const health = healthSeries(ctx), ic = icSeries(ctx), queue = frozenSignalQueue(ctx);
  const capture = captureRecovery(ctx), persistence = persistentRecords(ctx);
  const fourSystem = strategyCompetition([], { asOf: cutoff(ctx.lastRealDay) + 2000, horizon: 5 });
  const forward = [], reviewChecks = [], cumulativeLegal = [], gaps = [];
  for (const day of ctx.days) {
    const missing = new Map();
    forward.push(forwardForDay(ctx, queue, day, missing));
    gaps.push(missing);
    const checks = {};
    for (const horizon of REVIEW_HORIZONS) checks[horizon] = reviewEngineCheck(ctx, queue, day, horizon);
    reviewChecks.push(checks);
  }
  // 全局唯一键：同一 (证券, 目标交易日, 期限) 只计一次，不能把每日累计相加重复计数。
  const seenLegal = new Set();
  for (const f of forward) {
    if (!f) { cumulativeLegal.push(seenLegal.size); continue; }
    for (const rec of f.records) for (const w of rec.windows) {
      if (w.status !== 'observed' || !finite(w.priceReturnPct) || w.targetDate > f.asOf) continue;
      seenLegal.add([rec.symbol, w.targetDate, w.tradingDays, rec.signalDate].join('|'));
    }
    cumulativeLegal.push(seenLegal.size);
  }
  const chainLinks = ctx.reports.map((x, i) => {
    const expected = i === 0 ? 'inherited-head-' + 'fayo-wb126-lineage-acceptance-1229.json' : ctx.reports[i - 1].version.versionId;
    return x.version.previousVersionId === expected && x.version.rollbackPointer === expected;
  });
  const prepared = { health, ic, queue, forward, gaps, reviewChecks, cumulativeLegal, chainLinks,
    capture, persistence };
  const dailyReports = ctx.days.map((_, n) => buildDailyReport(ctx, n, prepared));
  const versionIds = ctx.reports.map(x => x.version.versionId);
  const shadowTrialDays = dailyReports.reduce((n, x) => n + x.shadowTrial.consumedTrialThisDay, 0);
  const reliability = Object.fromEntries(ctx.formulaIds.map(id => {
    const daily = ic.filter(x => finite(x.ic[id]) && x.next <= ctx.lastRealDay).map(x => ({ day: x.day, ic: x.ic[id] }));
    try { return [id, assessFactorReliability(daily)]; } catch (e) { return [id, { status: 'engine-error', reason: e.message }]; }
  }));
  const manifestLineage = (() => { try { verifyCanonicalManifestLineage(createManifest([]), { now: cutoff(ctx.lastRealDay) + 2000 }); return 'unexpected'; }
    catch (e) { return e.message; } })();
  return {
    schemaVersion: 1, mode: 'wb129-original-learning-daily-ledger',
    title: '阶段⑥ / C23·FN099·FN093 学习日报逐日真实留账',
    days: dailyReports.length, firstDay: ctx.days[0], lastDay: ctx.days.at(-1),
    realInput: { file: evidencePath(REAL_INPUT), tradeDates: ctx.dates.length, symbols: ctx.syms.length,
      splitDay: ctx.input.splitDay, provider: PROVIDER, priceBasis: 'unadjusted', lastDataAt: ctx.lastDataAt },
    inherited: { evidence: evidencePath(WB128_EVIDENCE, '/learning/dailyLearning'),
      dailyReports: ctx.reports.length, distinctHealthResultsInherited: ctx.inherited.distinctHealthResults,
      versionIds: versionIds.length, distinctVersionIds: new Set(versionIds).size,
      versionChainHead: ctx.inherited.versionChainHead, versionChainIntact: chainLinks.every(Boolean) },
    reusedModules: MODULE, factorPanelSource, pureFunctions: true, readOnly: true, externalLlmDependency: false,
    queue: { signalDays: queue.days, frozenSignals: queue.signals.length,
      engine: MODULE.forward, declaration: '真实未复权收盘与真实交易日历冻结，信号日 <= 报告日，逐日队列不回填未来信号' },
    dailyReports,
    summary: {
      healthVerifiedDays: health.filter(x => x.verified).length,
      distinctRecomputedHealthResults: new Set(health.map(x => x.digest)).size,
      futureLeakDays: health.filter(x => x.futureLeak).length,
      noFutureData: dailyReports.every(x => x.noFutureData),
      versionChainLinksIntact: chainLinks.filter(Boolean).length,
      cumulativeLegalIndependentTrainingRecords: cumulativeLegal.at(-1),
      newLegalIndependentSamplesLastDay: dailyReports.at(-1).newValidSamples.today,
      researchHorizons: HORIZONS, reviewHorizons: REVIEW_HORIZONS,
      researchMaturedLastDay: Object.fromEntries(HORIZONS.map(h => [h, dailyReports.at(-1).maturityLabels.research[h].observed])),
      researchPendingLastDay: Object.fromEntries(HORIZONS.map(h => [h, dailyReports.at(-1).maturityLabels.research[h].pending])),
      reviewMaturedLabelsLastDay: REVIEW_HORIZONS.reduce((n, h) => n + dailyReports.at(-1).maturityLabels.review[h].maturedLabels, 0),
      reviewLegalIndependentLabels: 0,
      shadowTrialDays, emptyTrialRecordsNotCounted: shadowTrialDays === 0 && persistence.trialArchives.length === 0,
      trialBudgetUsedTrials: dailyReports.at(-1).trialBudget.usedTrials,
      trialBudgetRemaining: dailyReports.at(-1).trialBudget.remainingTrials,
      trialBudgetArchiveEvidence: dailyReports.at(-1).trialBudget.archiveEvidence,
      approvedPromotions: dailyReports.reduce((n, x) => n + x.approval.approvedPromotions, 0),
      retiredFormalFactors: dailyReports.reduce((n, x) => n + x.purification.retiredFormalFactors, 0),
      productionWeightsChanged: health.some(x => x.health.weightsChanged === true),
      competitionLastDay: dailyReports.at(-1).competition,
      fourSystemCompetition: { status: fourSystem.status, reason: fourSystem.reason,
        rankingConclusion: fourSystem.rankingConclusion ?? null, engine: MODULE.competition },
      factorReliability: reliability,
      decayAlerts: dailyReports.filter(x => x.factorDecay.alert === true).length,
      decayLastDay: dailyReports.at(-1).factorDecay.status,
      manifestLineageRefusal: manifestLineage,
      autoRecaptureAction: capture.plan.action,
      persistentArchives: { filesScanned: persistence.filesScanned,
        trialArchives: persistence.trialArchives.map(a => a.file),
        preregistrations: persistence.preregistrations.map(a => a.file),
        promotionReviews: persistence.promotionReviews.map(a => a.file),
        rollbackReceipts: persistence.rollbackReceipts.map(a => a.file) },
    },
    unavailable: unavailability(ctx, capture, persistence, fourSystem),
    boundaries: { zeroNewCost: true, devMerged: false, productionDeployed: false, liveTrading: false,
      notificationsSent: false, formalWeightsChanged: false, formalThresholdsChanged: false,
      gatesWeakened: false, evidenceFabricated: false, serverJsModified: false,
      secondLearningSystem: false, externalLlmDependency: false },
    declaration: '109 份日报逐项复用 WB128 的 109 个版本 ID 与逐日健康诊断，并由 factor-health / forward-signal-observer / factor-global-trial-budget / daily-pick-review / factor-learning-reliability / evolution-research-statistics / factor-maturity-manifest / factor-daily-research-cycle / factor-candidate-prereg / shadow-rollback-executor 真实计算逐日核对；空试验档案不计 shadowTrialDays；无可恢复原件逐项明示原因、最后有效时点、自动补采动作与下一条件，不造数、不改正式权重、不削弱门禁',
  };
}

function queryLearningDailyHistory(ledger, query = {}) {
  if (!ledger || !Array.isArray(ledger.dailyReports)) throw Error('需要 buildLearningDailyLedger 的真实回包');
  const { day = null, from = null, to = null, limit = null } = query;
  let rows = ledger.dailyReports;
  if (day !== null) rows = rows.filter(x => x.day === day);
  if (from !== null) rows = rows.filter(x => x.day >= from);
  if (to !== null) rows = rows.filter(x => x.day <= to);
  const total = rows.length;
  if (Number.isSafeInteger(limit) && limit > 0) rows = rows.slice(0, limit);
  return { status: total ? 'real-archived-daily-reports' : 'no-matching-archive', total, returned: rows.length,
    rows: rows.map(x => ({ day: x.day, completedAt: x.completedAt, versionId: x.archive.versionId,
      previousVersionId: x.archive.previousVersionId, evidencePath: x.archive.evidencePath,
      completedAtBasis: x.completedAtBasis, actualLearningCompletedAt: x.actualLearningCompletedAt,
      actualLearningSamples: x.actualLearningSamples, reportAsOf: x.reportAsOf, reportBasis: x.reportBasis,
      icDiagnostics: x.dailyLearningContent.icDiagnostics, icWindow: x.dailyLearningContent.icWindow,
      newValidSamples: x.newValidSamples, learningContentVerified: x.dailyLearningContent.healthVerifiedAgainstInherited,
      rules: x.rules, maturityLabels: { newToday: x.maturityLabels.newToday,
        trainingEligibleRecords: x.maturityLabels.trainingEligibleRecords },
      competition: x.competition, factorDecay: x.factorDecay.status,
      purification: x.purification, trialBudget: x.trialBudget, approval: x.approval,
      version: x.version, recovered: x.recovered })),
    engine: 'V6_BO/src/core/wb129-learning-ledger.cjs::queryLearningDailyHistory' };
}

module.exports = { resolveRoot, buildLearningDailyLedger, queryLearningDailyHistory,
  healthSeries, icSeries, loadContext, frozenSignalQueue, forwardForDay, competitionThrough,
  decayForDay, captureRecovery, persistentRecords, trialWindow, reviewEngineCheck, REVIEW_HORIZONS, MODULE };
