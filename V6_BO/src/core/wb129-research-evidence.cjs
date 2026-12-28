'use strict';
/**
 * WB-129 · 阶段④⑤ 与附录 C 第二/三梯队未闭合真实缺口的研究证据模块。
 *
 * 只做真实计算：调用仓库既有因子公式、冗余/边际贡献、统计、涨跌停、
 * 预注册/试验预算、真实模拟账本与复盘引擎等原模块，消费已落盘的
 * WB122(389 共同日线)、WB121(留出)、WB128(五期限)真实档案。
 *
 * 纯函数、只读、不写盘、不联网；导出 CommonJS 函数供既有真实调用链
 * require 接线。不晋级、不改正式策略权重/阈值、不谎称胜率/收益/正式评分。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CLOSURE = require('./total-taskbook-closure-runtime.cjs');
const VERIFY = require('./taskbook-real-verification-runtime.cjs');
const { barOwnersMatch } = require('../strategy/kline-bar-validation');
const {validPublication} = require('./corporate-actions');
const RED = require('./factor-redundancy.js');
const MARG = require('./factor-marginal-contribution.js');
const STATS = require('./evolution-research-statistics.js');
const LIMIT = require('./a-share-price-limit.js');
const FORWARD = require('./forward-signal-observer.js');
const PREREG = require('./factor-candidate-prereg.js');
const BUDGET = require('./factor-global-trial-budget.js');
const RANK = require('./factor-rank-baselines.js');

const FILES = Object.freeze({
  wb122: 'docs/validation/fayo-wb122-real-market-input-20261225.json',
  wb121Holdout: 'docs/validation/fayo-wb121-holdout-real-input-20261225.json',
  wb121Report: 'docs/validation/fayo-wb121-real-history-holdout-20261225.json',
  wb128: 'docs/validation/fayo-wb128-real-verification-20261226.json',
  factorPack: 'V6_BO/strategies/public-research-factors.json',
  factorImpl: 'V6_BO/src/strategy/public-factor-features.js',
  extendedPack: 'V6_BO/strategies/extended-factor-pack.json',
  research36: 'V6_BO/strategies/research36.json',
});
// 原任务书第九章五期限（WB128 逐笔后效核对的真实口径），从落盘档案复核。
const REVIEW_HORIZONS = Object.freeze([1, 3, 5, 10, 20]);
const TOP_K = 3;

const finite = x => typeof x === 'number' && Number.isFinite(x);
const mean = xs => xs.length ? xs.reduce((s, x) => s + x / xs.length, 0) : null;
const std = xs => {
  if (xs.length < 2) return null;
  const m = mean(xs), v = xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1);
  return finite(v) && v >= 0 ? Math.sqrt(v) : null;
};
const round = (x, n = 6) => finite(x) ? +x.toFixed(n) : null;
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const fileSha = (root, rel) => sha(fs.readFileSync(path.join(root, rel)));
const readJson = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const validDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

// ---------------------------------------------------------------------------
// 一、真实档案与因子公式登记（独立公式、单位、来源、真实可知前缀）
// ---------------------------------------------------------------------------
function loadEvidenceArchives(root) {
  const base = CLOSURE.resolveRoot(root);
  const files = Object.fromEntries(Object.entries(FILES).map(([key, rel]) => {
    const p = path.join(base, rel);
    if (!fs.existsSync(p)) return [key, { file: rel, exists: false, bytes: 0, sha256: null }];
    const bytes = fs.readFileSync(p);
    return [key, { file: rel, exists: true, bytes: bytes.length, sha256: sha(bytes) }];
  }));
  for (const key of ['wb122', 'wb121Holdout', 'wb128', 'factorPack', 'extendedPack', 'research36'])
    if (!files[key].exists) throw Error('WB129 研究证据缺少真实落盘档案: ' + FILES[key]);
  return { root: base, files, wb122: readJson(base, FILES.wb122), wb121Holdout: readJson(base, FILES.wb121Holdout),
    wb121Report: readJson(base, FILES.wb121Report), wb128: readJson(base, FILES.wb128),
    extendedPack: readJson(base, FILES.extendedPack), research36: readJson(base, FILES.research36) };
}

function archivedBars(input) {
  const calendar = new Set(input.tradeDates);
  const symbols = input.stocks.map(stock => stock.symbol);
  if (new Set(symbols).size !== symbols.length) throw Error('研究样本池证券重复');
  if (input.tradeDates.some((v,i) => !validDay(v) || i > 0 && v <= input.tradeDates[i-1]))
    throw Error('研究样本池交易日期无效、重复或倒序');
  return new Map(input.stocks.map(stock => {
    const bars = new Map();
    for (const b of stock.bars) {
      if (!b || !validDay(b.date) || !calendar.has(b.date)) continue;
      const eligible = !bars.has(b.date) && barOwnersMatch(stock, [b]) && VERIFY.replayBarUsable(b, b.date);
      // Preserve the OHLCV history if only the turnover evidence is unusable.
      if (!eligible || b.amount == null) bars.set(b.date, eligible ? b : null);
      else bars.set(b.date, VERIFY.reportedAmount(b, stock, input)
        ? {...b, amountUnit:'CNY', amountBasis:'actual-unadjusted-turnover'} : {...b, amount:null});
    }
    return [stock.symbol, bars];
  }));
}

function factorFormulaRegistry(archives) {
  const defs = VERIFY.factorDefinitions(archives.root);
  const bars = archives.wb122.stocks[0].bars;
  const barFields = new Set(Object.keys(bars[0]));
  const realAmountUnitAvailable = [...archivedBars(archives.wb122).values()].some(rows =>
    [...rows.values()].some(b => finite(b?.amount)));
  return {
    mode: 'original-independent-formula-registry', version: defs.version, count: defs.count,
    definitionSha256: defs.definitionSha256, formulaImplementation: 'V6_BO/src/strategy/public-factor-features.js',
    formulaImplementationSha256: fileSha(archives.root, FILES.factorImpl),
    definitions: defs.defs.map(d => ({ id: d.id, formula: d.formula, unit: d.unit, source: d.source,
      sourceLicense: d.sourceLicense, requiredFields: d.requiredFields, minBars: d.minBars,
      adaptation: d.adaptation, definitionSha256: d.definitionSha256, formulaImplementationSha256: d.formulaImplementationSha256 })),
    priceBasis: 'unadjusted', barFields: [...barFields].sort(),
    realAmountUnitAvailable,
    missingRealAmountFactors: realAmountUnitAvailable ? [] : defs.defs.filter(d => d.requiredFields.includes('amount') || d.id === 'amihud_illiq20_rmb').map(d => d.id),
    inputDeclaration: '真实历史未复权日线，21 根当日可知前缀；knownAt/observedAt 为档案原有时钟，不把所设时间当原始首次可知；缺真实成交额/元单位不得补价×量伪造',
  };
}

// 逐日真实截面：原模块因子面板 + 五期限成熟标签 + 真实涨跌停/板块口径 + 阶段代理。
function buildFrozenPanels(archives, defs) {
  const input = archives.wb122;
  const dates = input.tradeDates, stocks = input.stocks, syms = stocks.map(s => s.symbol);
  // Each day must be usable at its own archived receipt. A later correction
  // cannot make a previously unusable target a mature observation.
  const bySym = archivedBars(input);
  const minBars = Math.max(...defs.definitions.map(d => d.minBars));
  const horizons = REVIEW_HORIZONS;
  const panels = [];
  for (let i = 0; i < dates.length; i++) {
    const day = dates[i];
    const panel = VERIFY.factorPanel(bySym, dates, syms, i, minBars);
    const rows = panel.rows.map(r => {
      const bar = bySym.get(r.symbol).get(day);
      const prev = i > 0 ? bySym.get(r.symbol).get(dates[i - 1]) : null;
      const limit = prev && validDay(day) ? LIMIT.exactLimitPrices({ code: r.symbol, preClose: prev.close, st: false, asOf: day }) : null;
      const openCents = bar ? LIMIT.priceToTickCents(bar.open) : null;
      const labels = {}, targetDates = {};
      for (const h of horizons) {
        const ti = i + h, targetDate = dates[ti] ?? null;
        // A gap or corporate action inside a multi-session window also
        // invalidates the raw label. It never changes today's factor rank.
        const series = bySym.get(r.symbol);
        const complete = targetDate && dates.slice(i + 1, ti + 1).every(d => series.get(d));
        const a = bar?.close, b = complete ? series.get(targetDate).close : null;
        labels[h] = finite(a) && finite(b) && a > 0 && targetDate ? b / a - 1 : null;
        targetDates[h] = labels[h] === null ? null : targetDate;
      }
      return { symbol: r.symbol, values: r.values ?? null, reasons: r.reasons ?? null,
        unavailable: r.unavailable ?? null, inputFirstDay: r.inputFirstDay ?? null,
        inputLastDay: r.inputLastDay ?? null, inputSessions: r.inputSessions ?? null,
        priceBasis: r.priceBasis ?? null, knownAt: bar?.knownAt ?? null, observedAt: bar?.observedAt ?? null,
        board: LIMIT.boardOf(r.symbol), limitStatus: limit?.status ?? null,
        limitUpCents: limit?.limitUpCents ?? null, limitDownCents: limit?.limitDownCents ?? null,
        openCents, noChase: limit?.status === 'ok' && openCents !== null ? !LIMIT.isLimitUp(openCents, limit.limitUpCents) : null,
        labels, targetDates };
    });
    const proxyReturns = syms.map(s => {
      const a = i > 0 ? bySym.get(s).get(dates[i - 1])?.close : null, b = bySym.get(s).get(day)?.close;
      return finite(a) && finite(b) && a > 0 ? b / a - 1 : null;
    });
    // Do not silently shrink a fixed equal-weight universe after a late quote.
    const proxy = proxyReturns.every(finite) ? mean(proxyReturns) : null;
    panels.push({ day, rows, targetDates: Object.fromEntries(horizons.map(h => [h, dates[i + h] ?? null])),
      marketProxyReturn: finite(proxy) ? proxy : null, regime: null, regimeScore: null });
  }
  // 训练折内拟合阶段阈值（等权样本池代理，不是真实指数/全市场阶段）。
  const split = input.splitDay;
  const foldWindow = FORWARD.HORIZONS[1]; // 原 forward-signal-observer 的 5 日研究期限
  const scores = panels.map((p, i) => {
    let s = 0, n = 0;
    for (let k = Math.max(0, i - foldWindow + 1); k <= i; k++) if (panels[k].marketProxyReturn !== null) { s += panels[k].marketProxyReturn; n++; }
    return n === foldWindow ? s : null;
  });
  const trainScores = scores.slice(0, split).filter(finite).sort((a, b) => a - b);
  const q = p => trainScores.length ? trainScores[Math.floor((trainScores.length - 1) * p)] : null;
  const low = q(1 / 3), high = q(2 / 3);
  panels.forEach((p, i) => {
    p.regimeScore = scores[i];
    p.regime = scores[i] === null ? 'unknown' : (low === null || high === null ? 'unknown' : scores[i] < low ? 'down' : scores[i] > high ? 'up' : 'flat');
  });
  return { panels, dates, syms, bySym, split, minBars, horizons,
    regimeBasis: { proxy: `equal-weight-${syms.length}-symbol-close-return`, windowSessions: foldWindow,
      thresholdsFittedOn: 'training-fold-only', low, high,
      declaration: `阶段阈值由训练折真实数据分位拟合；${syms.length} 只样本池代理不是真实指数、不是全市场阶段` } };
}

// 逐日截面 RankIC 与成熟标签：缺 IC 保留 null，样本不足不当中性。
function inferMinimumPairRows() {
  for (let n = 1; n <= 12; n++) {
    const x = Array.from({ length: n }, (_, i) => i + 1), y = Array.from({ length: n }, (_, i) => (i * 7) % 5 + i);
    if (finite(RED.spearman(x, y))) return n;
  }
  throw Error('原因子秩相关模块最小配对数不可确定');
}
function dailyCrossSectionRankIC(frame, factorIds, { minRows = inferMinimumPairRows() } = {}) {
  if (!frame || !Array.isArray(frame.panels) || !Array.isArray(factorIds) || factorIds.length === 0 ||
      !Number.isSafeInteger(minRows) || minRows < inferMinimumPairRows()) throw Error('WB129 逐日截面 RankIC 协议无效');
  const byFactor = {};
  for (const id of factorIds) {
    const byHorizon = {};
    for (const h of frame.horizons) {
      const days = frame.panels.map(p => {
        const pairs = p.rows.filter(r => r.values && finite(r.values[id]) && finite(r.labels[h]) && p.targetDates[h]);
        if (!pairs.length || !p.targetDates[h]) return { day: p.day, targetDate: p.targetDates[h] ?? null,
          status: 'missing-mature-label', ic: null, rows: pairs.length, regime: p.regime };
        if (pairs.length < minRows) return { day: p.day, targetDate: p.targetDates[h],
          status: 'insufficient-cross-section', ic: null, rows: pairs.length, regime: p.regime };
        const ic = RED.spearman(pairs.map(r => r.values[id]), pairs.map(r => r.labels[h]));
        // A cross section is available only once its last member was observed.
        const labelKnownAt = pairs.reduce((last, r) => {
          const at = frame.bySym.get(r.symbol).get(p.targetDates[h]).observedAt;
          return last === null || Date.parse(at) > Date.parse(last) ? at : last;
        }, null);
        return { day: p.day, targetDate: p.targetDates[h], status: finite(ic) ? 'evaluated' : 'undefined-correlation',
          ic: finite(ic) ? ic : null, rows: pairs.length, regime: p.regime,
          labelBasis: '真实收盘价成熟标签（非模拟成交）', labelKnownAt };
      });
      const evaluated = days.filter(d => d.status === 'evaluated');
      const ics = evaluated.map(d => d.ic);
      const sd = std(ics);
      const splitAt = Math.floor(evaluated.length / 2);
      byHorizon[h] = { horizonSessions: h, minRows, evaluatedDays: evaluated.length,
        insufficientDays: days.filter(d => d.status === 'insufficient-cross-section').length,
        missingLabelDays: days.filter(d => d.status === 'missing-mature-label').length,
        undefinedCorrelationDays: days.filter(d => d.status === 'undefined-correlation').length,
        meanIC: round(mean(ics)), icStd: round(sd), icir: sd && sd > 0 ? round(mean(ics) / sd) : null,
        positiveDayPct: evaluated.length ? round(evaluated.filter(d => d.ic > 0).length / evaluated.length * 100, 2) : null,
        earlyMeanIC: round(mean(evaluated.slice(0, splitAt).map(d => d.ic))),
        recentMeanIC: round(mean(evaluated.slice(splitAt).map(d => d.ic))),
        zeroFilled: false, insufficientNeutralized: false, days };
    }
    byFactor[id] = byHorizon;
  }
  const scopes = Object.values(byFactor).flatMap(v => Object.values(v));
  return { mode: 'daily-cross-section-rank-ic-mature-label', engine: 'factor-redundancy.js::spearman',
    factorIds, horizons: frame.horizons, split: frame.split, minRows, byFactor,
    zeroFilled: scopes.some(s => s.zeroFilled !== false),
    insufficientNeutralized: scopes.some(s => s.insufficientNeutralized !== false),
    declaration: '逐日同批截面 RankIC 只以真实成熟标签为分母；缺 IC 不补 0、样本不足不当中性、不使用第三方固定窗口数或演示默认阈值' };
}

// Use the same matured prefix for fitting, registration and each rolling fold.
// VERIFY.replayBarUsable checks the underlying archive. Also bind each IC
// to its declared target and to the fold close when consuming cached panels.
function matureTrainingRows(daily, id, horizon, split) {
  const days = daily.byFactor[id][horizon].days;
  if (!Number.isSafeInteger(horizon) || horizon <= 0 || !Number.isSafeInteger(split) ||
      split < 1 || split > days.length) throw Error('因子训练切分日期或期限无效');
  const cutoff = Date.parse(days[split - 1].day + 'T16:00:00+08:00');
  return days.slice(0, Math.max(0, split - horizon)).filter((d, i) => {
    if (d.status !== 'evaluated' || !finite(d.ic) || Math.abs(d.ic) > 1 ||
        !validDay(d.day) || !validDay(d.targetDate) || d.targetDate !== days[i + horizon].day ||
        d.targetDate <= d.day || !validPublication(d.labelKnownAt)) return false;
    const at = Date.parse(d.labelKnownAt), latest = Date.parse(d.targetDate + 'T15:10:01+08:00');
    return at >= Date.parse(d.targetDate + 'T15:00:00+08:00') && at <= Math.min(latest, cutoff);
  });
}

// 训练折内拟合：方向、权重、指纹；留出不被窥视。
function fitTrainingOnly(daily, factorIds, horizon, split, archiveSha256) {
  const fitDays = {};
  let orientation = {}, weights = {}, meanIC = {};
  // 标签跨度 purge/embargo：训练折最后 horizon 日的成熟标签跨入留出首日，不得参与拟合。
  const purgedFromIndex = Math.max(0, split - horizon);
  const ids = factorIds.filter(id => {
    const days = matureTrainingRows(daily, id, horizon, split);
    fitDays[id] = days.map(d => d.day);
    meanIC[id] = mean(days.map(d => d.ic));
    return meanIC[id] !== null;
  });
  for (const id of ids) orientation[id] = meanIC[id] < 0 ? -1 : 1;
  const scale = mean(ids.map(id => Math.max(1e-6, Math.abs(meanIC[id]))));
  for (const id of ids) weights[id] = scale && scale > 0 ? Math.max(1e-6, Math.abs(meanIC[id])) / scale : 1;
  const fingerprint = sha(JSON.stringify([archiveSha256, ids, horizon, split, orientation, weights, fitDays,
    PREREG.currentResearchCodeFingerprint()]));
  return { mode: 'training-fold-only-fit', horizonSessions: horizon, trainCutoffIndex: split,
    purgedFromIndex, purgedTrainingDays: split - purgedFromIndex, retainedFactorIds: ids, orientation, weights,
    trainingMeanIC: Object.fromEntries(ids.map(id => [id, round(meanIC[id])])),
    fitDays, fitDayCounts: Object.fromEntries(ids.map(id => [id, fitDays[id].length])),
    fingerprint, algorithmFingerprint: PREREG.currentResearchCodeFingerprint(),
    fittedOnlyOnTrainingFold: true, holdoutInspected: false,
    declaration: '方向/权重仅由训练折真实逐日 RankIC 拟合；未使用第三方固定窗口数或演示默认阈值；正式策略权重/阈值不变' };
}

// 分位投影：同分同秩，消除不同公式单位/量纲，不补造缺失值。
function percentileScore(values) {
  const n = values.length;
  if (!n || values.some(v => !finite(v))) return null;
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array(n);
  for (let i = 0; i < n;) {
    let j = i + 1; while (j < n && order[j].v === order[i].v) j++;
    const p = (i + j + 1) / 2 / n;
    for (let k = i; k < j; k++) out[order[k].i] = p;
    i = j;
  }
  return out;
}
function syntheticScores(rows, ids, orientation, weights) {
  const usable = rows.filter(r => r.values && ids.every(id => finite(r.values[id])));
  if (usable.length < ids.length + 1) return null;
  const cols = Object.fromEntries(ids.map(id => [id, percentileScore(usable.map(r => r.values[id]))]));
  if (Object.values(cols).some(c => c === null)) return null;
  // Mean ranks are multiples of 1/(2*n). Sum their integer numerators
  // before dividing in the unit-weight arm, so genuine ties stay tied.
  if (ids.every(id => (weights[id] ?? 1) === 1 && Math.abs(orientation[id] ?? 1) === 1)) {
    const m = 2 * usable.length;
    return { rows: usable, scores: usable.map((_, i) => ids.reduce((s, id) =>
      s + (orientation[id] ?? 1) * Math.round(m * cols[id][i]), 0) / (m * ids.length)) };
  }
  return { rows: usable, scores: usable.map((r, i) => ids.reduce((s, id) => s + (orientation[id] ?? 1) * (weights[id] ?? 1) * cols[id][i], 0) / ids.length) };
}

// 去同义消融：原因子冗余模块（训练折）+ 抑制后合成 RankIC 对照。
function redundancyAblation(frame, daily, fit, ids, horizon) {
  if (fit.trainCutoffIndex !== frame.split || fit.horizonSessions !== horizon)
    throw Error('因子净化与训练截止或期限不符');
  const trainPanels = frame.panels.slice(0, frame.split);
  const projected = [], excludedDays = [];
  for (const p of trainPanels) {
    const usable = p.rows.filter(r => r.values && ids.every(id => finite(r.values[id])));
    if (usable.length < inferMinimumPairRows()) { excludedDays.push({ day: p.day, rows: usable.length }); continue; }
    const cols = Object.fromEntries(ids.map(id => [id, percentileScore(usable.map(r => r.values[id]))]));
    if (Object.values(cols).some(c => c === null)) { excludedDays.push({ day: p.day, rows: usable.length }); continue; }
    projected.push({ day: p.day, rows: usable.map((r, i) => ({ symbol: r.symbol,
      values: Object.fromEntries(ids.map(id => [id, round(cols[id][i] * 100, 6)])) })) });
  }
  // 最低可靠天数由原冗余模块的真实返回值取得，不自行设定第三方窗口数/演示阈值。
  const requiredPairDays = RED.assessFactorRedundancy(projected, ids,
    Object.fromEntries(ids.map(id => [id, { reliable: false, meanIC: null }]))).requiredPairDays;
  const reliability = Object.fromEntries(ids.map(id => [id, {
    reliable: fit.fitDayCounts[id] >= requiredPairDays,
    meanIC: fit.trainingMeanIC[id] ?? null }]));
  const redundancy = RED.assessFactorRedundancy(projected, ids, reliability);
  const suppressed = redundancy.suppressedFactorIds;
  const retained = ids.filter(id => !suppressed.includes(id));
  function series(list, w) {
    const out = [];
    for (const p of frame.panels) {
      const s = syntheticScores(p.rows, list, fit.orientation, w);
      if (!s) { out.push({ day: p.day, ic: null, status: 'incomplete-cross-section' }); continue; }
      const labels = s.rows.map(r => r.labels[horizon]);
      const usable = s.scores.map((v, i) => ({ v, l: labels[i] })).filter(x => finite(x.v) && finite(x.l));
      if (usable.length < inferMinimumPairRows() || !p.targetDates[horizon]) { out.push({ day: p.day, ic: null, status: 'insufficient-or-immature' }); continue; }
      const ic = RED.spearman(usable.map(x => x.v), usable.map(x => x.l));
      out.push({ day: p.day, ic: finite(ic) ? ic : null, status: finite(ic) ? 'evaluated' : 'undefined-correlation' });
    }
    return out;
  }
  const full = series(ids, fit.weights), ablated = series(retained.length ? retained : ids,
    Object.fromEntries((retained.length ? retained : ids).map(id => [id, fit.weights[id]])));
  const paired = full.map((d, i) => ({ day: d.day, fullIC: d.ic, ablatedIC: ablated[i].ic,
    deltaIC: finite(d.ic) && finite(ablated[i].ic) ? round(d.ic - ablated[i].ic) : null,
    bothEvaluated: d.status === 'evaluated' && ablated[i].status === 'evaluated' })).filter(x => x.bothEvaluated);
  return { mode: 'synonym-ablation-training-fold-redundancy', engine: 'factor-redundancy.js::assessFactorRedundancy',
    trainingDays: projected.length, excludedDays, reliability,
    redundancy: { status: redundancy.status, requiredPairDays: redundancy.requiredPairDays,
      rankCorrelationCutoff: redundancy.rankCorrelationCutoff, pairs: redundancy.pairs,
      suppressedFactorIds: suppressed, suppressedFactors: redundancy.suppressedFactors,
      exactValueDuplicatePairs: redundancy.exactValueDuplicatePairs,
      canTrade: redundancy.canTrade, productionWeightsChanged: redundancy.productionWeightsChanged },
    retainedFactorIds: retained.length ? retained : ids,
    pairedDays: paired.length, meanFullIC: round(mean(paired.map(x => x.fullIC))),
    meanAblatedIC: round(mean(paired.map(x => x.ablatedIC))),
    meanDeltaIC: round(mean(paired.map(x => x.deltaIC))),
    betterDayPct: paired.length ? round(paired.filter(x => x.deltaIC > 0).length / paired.length * 100, 2) : null,
    paired, declaration: '同义抑制只在训练折判别并仅作影子研究；消融差值不补 0、不冒充净收益或正式晋级' };
}

// 残差 IC：相似因子截面回归（训练折内拟合），留出去冗余后的独立增量。
function residualICStudy(frame, fit, ids, horizon) {
  const anchor = [...ids].sort((a, b) => Math.abs(fit.trainingMeanIC[b] ?? 0) - Math.abs(fit.trainingMeanIC[a] ?? 0))[0];
  const pairs = [];
  for (const id of ids) {
    if (id === anchor) continue;
    const train = [], test = [];
    for (const [i, p] of frame.panels.entries()) {
      const rows = p.rows.filter(r => r.values && finite(r.values[anchor]) && finite(r.values[id]) && finite(r.labels[horizon]) && p.targetDates[horizon]);
      if (rows.length < inferMinimumPairRows()) continue;
      if (i < frame.split - horizon && p.targetDates[horizon] < frame.dates[frame.split]) train.push({ day: p.day, rows });
      else if (i >= frame.split) test.push({ day: p.day, rows });
      // embargo 区（标签跨入留出首日）既不训练也不测试，不补零、不隐藏。
    }
    const xs = train.flatMap(d => d.rows.map(r => r.values[anchor]));
    const ys = train.flatMap(d => d.rows.map(r => r.values[id]));
    const mx = mean(xs), my = mean(ys);
    const ss = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    const beta = ss > 0 ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / ss : null;
    const alpha = beta === null ? null : my - beta * mx;
    const trainResidualRatio = beta === null ? null : (() => {
      const rs = xs.map((x, i) => ys[i] - (alpha + beta * x));
      const sdY = std(ys), sdR = std(rs);
      return sdY && sdY > 0 ? sdR / sdY : null;
    })();
    const days = [];
    if (beta !== null) for (const d of test) {
      const residual = d.rows.map(r => r.values[id] - (alpha + beta * r.values[anchor]));
      const ic = RED.spearman(residual, d.rows.map(r => r.labels[horizon]));
      days.push({ day: d.day, ic: finite(ic) ? ic : null, status: finite(ic) ? 'evaluated' : 'undefined-correlation', rows: d.rows.length });
    }
    const evaluated = days.filter(d => d.status === 'evaluated');
    pairs.push({ baseFactor: anchor, candidateFactor: id, horizonSessions: horizon,
      beta: round(beta), alpha: round(alpha), trainRows: xs.length, trainDays: train.length,
      residualScaleRatio: round(trainResidualRatio), evaluatedDays: evaluated.length,
      meanResidualIC: round(mean(evaluated.map(d => d.ic))),
      positiveDayPct: evaluated.length ? round(evaluated.filter(d => d.ic > 0).length / evaluated.length * 100, 2) : null,
      numericalNoiseSuspect: trainResidualRatio !== null && trainResidualRatio < 1e-6,
      days, declaration: '截面回归系数仅在训练折拟合；数值噪音极小的共线残差不作预测证据；残差 IC 不等于净收益或独立增益认证' });
  }
  const noiseRatios = pairs.map(p => p.residualScaleRatio).filter(finite).sort((a, b) => a - b);
  const noiseCut = noiseRatios.length ? noiseRatios[0] : null;
  for (const p of pairs) p.belowEmpiricalNoiseFloor = noiseCut !== null && p.residualScaleRatio !== null && p.residualScaleRatio <= noiseCut;
  return { mode: 'cross-section-residual-ic-training-fit', anchorFactor: anchor,
    empiricalNoiseFloor: noiseCut, pairs, completePairs: pairs.length,
    provesIndependentGain: false,
    declaration: '残差 IC 与消融/净成本/过拟合门禁共同判定；单凭高 IC 不宣称盈利，未证实不晋级' };
}

// ---------------------------------------------------------------------------
// 二、预注册冻结样本外、滚动多行情、防未来泄漏正控制
// ---------------------------------------------------------------------------
function freezePreregistration(archives, frame, fit, daily, ids, horizon) {
  const dates = frame.dates, split = frame.split;
  const trainDays = dates.slice(0, split), holdoutDays = dates.slice(split);
  const prefixFingerprints = frame.panels.slice(0, split).map(p => sha(JSON.stringify([p.day,
    p.rows.map(r => [r.symbol, ids.map(id => r.values?.[id] ?? null), r.knownAt])])));
  const packFingerprint = sha(fs.readFileSync(path.join(archives.root, FILES.extendedPack)));
  const budget = BUDGET.assessGlobalTrialBudget([], dates, packFingerprint);
  const trainICDays = matureTrainingRows(daily, ids[0], horizon, split);
  // 真实跨界标签如实登记并 purge，不隐藏、不补零。
  const labelBoundaryViolations = frame.panels.slice(0, split).filter(p => p.targetDates[horizon] && p.targetDates[horizon] >= dates[split]).map(p => p.day);
  const registration = { schemaVersion: 1, mode: 'wb129-frozen-prefix-preregistration-v1',
    registeredAt: Date.parse(dates[split - 1] + 'T16:00:00+08:00'),
    latestFrozenSignalDay: dates[split - 1], holdoutFirstDay: dates[split],
    frozenPrefixDays: prefixFingerprints.length, frozenPrefixFingerprint: sha(JSON.stringify(prefixFingerprints)),
    factorIds: ids, horizonSessions: horizon, orientation: fit.orientation,
    candidateWeights: fit.weights, acceptedWeights: Object.fromEntries(ids.map(id => [id, 1])),
    trainingFingerprint: fit.fingerprint, algorithmFingerprint: PREREG.currentResearchCodeFingerprint(),
    archiveSha256: archives.files.wb122.sha256, wb121HoldoutSha256: archives.files.wb121Holdout.sha256,
    wb128Horizons: archives.wb128.verification?.nextSessionReview?.horizons ?? null,
    sealedBeforeFutureSignals: true, canTrade: false, productionWeightsChanged: false };
  registration.fingerprint = sha(JSON.stringify(registration));
  return { mode: 'preregistered-frozen-holdout', registration,
    trainDays: trainDays.length, holdoutDays: holdoutDays.length,
    trainFirstDay: trainDays[0], trainLastDay: trainDays.at(-1), holdoutLastDay: holdoutDays.at(-1),
    fitUsedOnlyTrainingFold: fit.fittedOnlyOnTrainingFold && fit.fitDays[ids[0]].every(d => d < dates[split - horizon]),
    trainICDays: trainICDays.length, labelBoundaryViolations,
    purgedTrainingDays: labelBoundaryViolations.length, purgeHorizonSessions: horizon,
    holdoutInspectedBeforeRegistration: false,
    budget: { status: budget.status, maxTrials: BUDGET.MAX_TRIALS, windowDays: BUDGET.WINDOW_DAYS,
      allTimeTrialCount: budget.allTimeTrialCount ?? null, trialsRemaining: budget.trialsRemaining ?? null,
      completeTrialHistory: budget.completeTrialHistory ?? null,
      declaration: '原 factor-global-trial-budget 门禁真实调用；不重置预算、不绕过 6 次/90 独立信号日' },
    wb121Holdout: { tradeDates: archives.wb121Holdout.tradeDates.length, splitDay: archives.wb121Holdout.splitDay,
      horizons: archives.wb121Holdout.horizons, stocks: archives.wb121Holdout.stocks.length,
      reportOutOfSampleSessions: archives.wb121Report.dataset?.outOfSampleSessions ?? null },
    declaration: '冻结前缀/交易日/候选与原权重/版本指纹先登记，再使用留出；标签不跨训练末日；留出未窥视' };
}

function rollingFolds(frame, daily, fit, ids, horizon) {
  const holdout = frame.panels.slice(frame.split);
  const foldDays = Math.ceil(holdout.length / REVIEW_HORIZONS.length); // 由真实留出天数与原五期限推导
  const folds = [];
  for (let start = 0; start < holdout.length; start += foldDays) {
    const test = holdout.slice(start, start + foldDays);
    if (!test.length) break;
    const trainPanels = frame.panels.slice(0, frame.split + start);
    const trainIC = ids.map(id => {
      const days = matureTrainingRows(daily, id, horizon, trainPanels.length);
      return mean(days.map(d => d.ic));
    });
    const orientation = Object.fromEntries(ids.map((id, i) => [id, trainIC[i] === null ? 1 : trainIC[i] < 0 ? -1 : 1]));
    const scale = mean(ids.map((_, i) => Math.max(1e-6, Math.abs(trainIC[i] ?? 0))));
    const weights = Object.fromEntries(ids.map((id, i) => [id, scale && scale > 0 ? Math.max(1e-6, Math.abs(trainIC[i] ?? 0)) / scale : 1]));
    const ics = [], regimes = new Map();
    for (const p of test) {
      const s = syntheticScores(p.rows, ids, orientation, weights);
      const labels = s ? s.rows.map(r => r.labels[horizon]) : [];
      const usable = s ? s.scores.map((v, i) => ({ v, l: labels[i] })).filter(x => finite(x.v) && finite(x.l) && p.targetDates[horizon]) : [];
      if (!s || usable.length < inferMinimumPairRows()) { ics.push(null); continue; }
      const ic = RED.spearman(usable.map(x => x.v), usable.map(x => x.l));
      ics.push(finite(ic) ? ic : null);
      regimes.set(p.regime, (regimes.get(p.regime) ?? 0) + 1);
    }
    const evaluated = ics.filter(finite);
    folds.push({ index: folds.length, trainDays: trainPanels.length, trainLastDay: trainPanels.at(-1).day,
      testFirstDay: test[0].day, testLastDay: test.at(-1).day, testDays: test.length,
      evaluatedDays: evaluated.length, insufficientDays: ics.length - evaluated.length,
      meanIC: round(mean(evaluated)), positiveDayPct: evaluated.length ? round(evaluated.filter(x => x > 0).length / evaluated.length * 100, 2) : null,
      regimeDistribution: Object.fromEntries(regimes), orientation, weights,
      fitFingerprint: sha(JSON.stringify([folds.length, orientation, weights, test.map(p => p.day)])) });
  }
  const boundaryViolations = folds.slice(1).filter((f, i) => f.testFirstDay <= folds[i].testLastDay || f.trainLastDay >= f.testFirstDay).map(f => f.index);
  return { mode: 'expanding-window-rolling-multi-regime', foldDays, folds,
    boundaryViolations, overlappingFolds: boundaryViolations.length > 0,
    positiveFolds: folds.filter(f => f.meanIC !== null && f.meanIC > 0).length,
    declaration: '折宽由真实留出天数与原五期限推导；训练只含折前可知日，折间不重叠；等权代理阶段分布逐折披露，不冒全市场行情' };
}

/** 附录C causality.py 50–130 因果思想：全量与截断前缀对比、有限掩码及逐格误差。
 * 有意注入未来算子正控制；正控制未捕捉则不得认为防泄漏（fail-closed）。 */
function prefixCausalityAudit(archives, defs, atIndex) {
  const bars = archives.wb122.stocks[0].bars;
  const i = Number.isSafeInteger(atIndex) ? atIndex : archives.wb122.splitDay;
  const size = Math.max(...defs.definitions.map(d => d.minBars));
  const prefix = bars.slice(i - size + 1, i + 1);
  const future = bars[i + 1];
  if (prefix.length !== size || !future) throw Error('WB129 因果前缀检验需要完整真实可知前缀与一根未来 bar');
  const perturb = { ...future, close: +(future.close * 1.02).toFixed(2), volume: future.volume + 100000 };
  const ids = defs.definitions.map(d => d.id);
  const legal = values => VERIFY.independentFactorValues(values); // 原模块真实独立公式
  // 合法算子：即使拿到全量历史，也只消费 <= asOf 的可知前缀。
  const legalOperator = (visibleBars, end) => legal(visibleBars.slice(end - size + 1, end + 1));
  // 正控制：刻意注入未来算子，把 end+1 的未来 bar 纳入因子窗口。
  const futureOperator = (visibleBars, end) => {
    if (!visibleBars[end + 1]) return { values: Object.fromEntries(ids.map(id => [id, null])),
      reasons: Object.fromEntries(ids.map(id => [id, 'FUTURE_BAR_REQUIRED'])), nonfinite: false, unavailable: 'FUTURE_BAR_REQUIRED' };
    return legal(visibleBars.slice(end - size + 2, end + 2));
  };
  const fullBars = bars, truncatedBars = bars.slice(0, i + 1);
  const legalFull = legalOperator(fullBars, i);
  const legalPrefix = legalOperator(truncatedBars, i); // 物理截断到 asOf 的真实前缀
  const injectedFull = futureOperator(fullBars, i);
  const injectedTruncated = futureOperator(truncatedBars, i);
  const injectedPerturbed = futureOperator(fullBars.map((b, k) => k === i + 1 ? perturb : b), i);
  const compare = (a, b) => {
    const cells = [], violations = [];
    for (const id of ids) {
      const x = a.values[id], y = b.values[id];
      if (finite(x) && finite(y)) cells.push({ id, error: Math.abs(x - y) });
      else if (finite(x) !== finite(y)) violations.push({ id, left: x, right: y, reason: 'finite-mask-mismatch' });
    }
    return { comparedCells: cells.length, cells, maxCellError: cells.length ? Math.max(...cells.map(c => c.error)) : null,
      finiteMaskViolations: violations, finiteMaskViolationCount: violations.length };
  };
  const legalCmp = compare(legalPrefix, legalFull);
  const injectedVsLegal = compare(injectedFull, legalFull);
  const truncationCmp = compare(injectedFull, injectedTruncated);
  const perturbationCmp = compare(injectedFull, injectedPerturbed);
  const effect = cmp => cmp.maxCellError !== null && cmp.maxCellError > 1e-12;
  const futureOperatorDetected = effect(injectedVsLegal) || effect(truncationCmp) || effect(perturbationCmp) ||
    injectedVsLegal.finiteMaskViolationCount > 0;
  const positiveControlCaught = futureOperatorDetected && !effect(legalCmp) && legalCmp.finiteMaskViolationCount === 0;
  return { mode: 'causal-prefix-full-vs-truncated-cellwise-audit', atDay: prefix.at(-1).date, futureDay: future.date,
    windowSessions: size, futurePerturbationMask: ['close', 'volume'],
    legal: { ...legalCmp, futurePerturbationEffect: false, declaration: '合法算子只消费真实可知前缀' },
    injected: { versusLegal: injectedVsLegal, truncation: truncationCmp, perturbation: perturbationCmp,
      truncationEffect: effect(truncationCmp), futurePerturbationEffect: effect(perturbationCmp) },
    futureOperatorDetected, positiveControlCaught,
    leakageControlVerified: positiveControlCaught ? 'causality-audit-capable' : 'not-certified',
    declaration: '刻意注入未来算子作正控制；若正控制未被捕捉，防泄漏结论不得成立（fail-closed）' };
}

// ---------------------------------------------------------------------------
// 三、成本压力/回撤、消融净收益（原模块边际贡献）、稳定性与防过拟合
// ---------------------------------------------------------------------------
function costStressAndDrawdown(business, { multiples = [1, 2, 4] } = {}) {
  const c = business.candidate;
  const feeBps = c.feeBps, sellTaxBps = c.sellTaxBps;
  const fills = c.fillsDetail;
  // This ledger closes one complete buy with one complete sell. Reconcile
  // closed IDs before attributing fees. Still charge open buys to equity.
  const cents = n => Math.round(n * 100);
  const closed = new Set();
  const byId = new Map(fills.map(f => [f.tradeId, f]));
  const pairs = c.closedTradeDetails;
  const reconciled = Array.isArray(pairs) && pairs.length > 0 && pairs.length === c.closedTrades &&
    byId.size === fills.length && pairs.length === fills.filter(f => f.side === 'SELL').length &&
    pairs.every(t => {
      const buy = byId.get(t.buyTradeId), sell = byId.get(t.sellTradeId);
      if (buy?.side !== 'BUY' || sell?.side !== 'SELL' || buy.code !== t.code || sell.code !== t.code ||
          buy.quantity !== t.shares || sell.quantity !== t.shares || closed.has(t.buyTradeId) ||
          closed.has(t.sellTradeId)) return false;
      closed.add(t.buyTradeId);
      closed.add(t.sellTradeId);
      return true;
    });
  const baseCents = fills.reduce((s, f) => s + cents(f.fee), 0);
  const stressed = multiples.map(m => {
    const dailyDelta = new Map();
    let delta = 0, realizedDelta = 0;
    for (const f of fills) {
      const gross = cents(f.amount);
      const change = Math.round(gross * feeBps * m / 10000) +
        (f.side === 'SELL' ? Math.round(gross * sellTaxBps * m / 10000) : 0) - cents(f.fee);
      delta += change;
      if (closed.has(f.tradeId)) realizedDelta += change;
      dailyDelta.set(f.tradingDay, (dailyDelta.get(f.tradingDay) ?? 0) + change);
    }
    let cumulative = 0, peak = -Infinity, maxDrawdown = 0;
    let complete = c.equityCurve.length > 0;
    const curve = c.equityCurve.map(e => {
      cumulative += dailyDelta.get(e.day) ?? 0;
      if (!finite(e.equity)) {
        complete = false;
        return { day: e.day, equity: null };
      }
      const equity = (cents(e.equity) - cumulative) / 100;
      peak = Math.max(peak, equity);
      maxDrawdown = Math.max(maxDrawdown, peak > 0 ? (peak - equity) / peak : 0);
      return { day: e.day, equity };
    });
    return { multiple: m, feeSum: (baseCents + delta) / 100, feeDelta: delta / 100,
      realizedFeeDelta: reconciled ? realizedDelta / 100 : null,
      netPnl: reconciled && finite(c.realizedPnl) ? (cents(c.realizedPnl) - realizedDelta) / 100 : null,
      maxDrawdownPct: complete ? round(maxDrawdown * 100, 4) : null,
      finalEquity: curve.length ? curve.at(-1).equity : null, curve };
  });
  return { mode: 'original-ledger-fee-formula-cost-stress', feeBps, sellTaxBps,
    fills: fills.length, baseFee: baseCents / 100, realizedPnl: c.realizedPnl,
    baselineRealizedPnl: business.baseline.realizedPnl,
    simpleBaselineMaxDrawdownPct: business.baseline.maxDrawdownPct,
    originalMaxDrawdownPct: c.maxDrawdownPct, stressed,
    declaration: '压力倍数由原账本真实费率推导，用 createPaperOrderLedger 的整数分费用公式重算；账户扣全部费用，已实现盈亏仅计配对平仓，估值缺失时回撤未知。模拟成交非实盘、零成交不记为收益、净成本后不宣称盈利' };
}

function ablationNetGain(frame, fit, ids, horizon, business) {
  const step = horizon + 1; // 标签跨度 purge：保证相邻截面 targetDate 不重叠（附录C 第5条）
  const sections = {};
  const mid = frame.split + Math.floor((frame.panels.length - frame.split) / 2);
  const ranges = { training: [frame.minBars, frame.split], validation: [frame.split, mid], holdout: [mid, frame.panels.length - 1] };
  let excludedDays = 0;
  for (const [name, [from, to]] of Object.entries(ranges)) {
    const days = [];
    for (let i = from; i < to; i += step) {
      const p = frame.panels[i];
      const targetDate = p.targetDates[horizon];
      if (!targetDate || (name !== 'holdout' && targetDate >= frame.panels[ranges[{ training: 'validation', validation: 'holdout', holdout: 'holdout' }[name]][0]].day)) continue;
      const rows = p.rows.filter(r => r.values && ids.every(id => finite(r.values[id])) && finite(r.labels[horizon]));
      if (rows.length < inferMinimumPairRows()) { excludedDays++; continue; }
      days.push({ day: p.day, targetDate, regime: p.regime, rows: rows.map(r => ({ symbol: r.symbol,
        signalDate: p.day, targetDate, returnPct: r.labels[horizon] * 100,
        values: Object.fromEntries(ids.map(id => [id, r.values[id]])) })) });
    }
    sections[name] = days;
  }
  const acceptedWeights = Object.fromEntries(ids.map(id => [id, 1]));
  const proposedWeights = Object.fromEntries(ids.map(id => [id, fit.weights[id] ?? 1]));
  // 无法计算时返回不可判定（captureDaily 记为 incomparable），绝不把缺 IC 补 0 或当样本不足中性。
  const score = (days, _ids, weights) => {
    if (days.length !== 1) return { days: 1 };
    const p = frame.panels.find(x => x.day === days[0].day);
    const s = syntheticScores(p.rows, ids, fit.orientation, weights);
    if (!s) return { days: 1 };
    const ic = RED.spearman(s.scores, s.rows.map(r => r.labels[horizon]));
    return finite(ic) ? { days: 1, meanIC: ic } : { days: 1 };
  };
  const marginal = MARG.assessFactorMarginalContribution({ training: sections.training,
    validation: sections.validation, holdout: sections.holdout, ids,
    acceptedWeights, proposedWeights, score });
  // 四变体：原策略 / 简单对照 / 无该因子 / 加该因子（真实模拟/描述性，不宣称盈利）。
  const topKReturn = (weights, list) => {
    const days = [], gross = [], missingSelectedLabelDays = [];
    for (const p of frame.panels.slice(frame.split)) {
      if (!p.targetDates[horizon]) continue;
      const s = syntheticScores(p.rows, list, fit.orientation, weights);
      if (!s || s.scores.length < inferMinimumPairRows() || !s.scores.every(finite)) continue;
      // Freeze the same-day membership before consulting any future outcome.
      const k = Math.min(TOP_K, s.scores.length);
      const selection = RED.frozenTopKSelection(s.scores, k);
      const members = s.rows.map((row, i) => ({ row, weight: selection.weights[i] })).filter(x => x.weight > 0);
      if (members.some(({row}) => !finite(row.labels?.[horizon]))) {
        missingSelectedLabelDays.push(p.day);
        continue;
      }
      const r = members.reduce((n, x) => n + x.row.labels[horizon] * x.weight, 0) / k;
      days.push({ day: p.day, grossReturnPct: round(r * 100, 6) });
      gross.push(r);
    }
    const costRatePerRebalance = (2 * business.candidate.feeBps + business.candidate.sellTaxBps) / 10000;
    return { evaluatedDays: days.length, ...(missingSelectedLabelDays.length ? {missingSelectedLabelDays} : {}),
      cumulativeGrossReturnPct: !gross.length ? null : round(gross.reduce((s, x) => s + x, 0) * 100, 4),
      meanGrossReturnPct: !gross.length ? null : round(mean(gross) * 100), costRatePerRebalance,
      cumulativeNetReturnPct: !gross.length ? null : round((gross.reduce((s, x) => s + x, 0) - gross.length * costRatePerRebalance) * 100, 4),
      days, evaluationStart: frame.panels[frame.split]?.day ?? null,
      declaration: '仅拟合截止后日期。Top-K 边界按同分比例分配，按原账本费率扣费。累计数为逐期收益相加，未复利，研究标签不能证明可成交。' };
  };
  const withoutList = ids.slice(0, Math.max(1, ids.length - 1));
  const variants = {
    originalStrategy: { engine: 'total-taskbook-closure-runtime.cjs::businessLoop(useSignal=true)',
      realizedPnl: business.candidate.realizedPnl, maxDrawdownPct: business.candidate.maxDrawdownPct,
      totalFills: business.candidate.totalFills, executionMode: business.candidate.executionMode },
    simpleBaseline: { engine: 'total-taskbook-closure-runtime.cjs::businessLoop(useSignal=false)',
      realizedPnl: business.baseline.realizedPnl, maxDrawdownPct: business.baseline.maxDrawdownPct,
      totalFills: business.baseline.totalFills, executionMode: business.baseline.executionMode },
    withoutCandidateFactor: topKReturn(Object.fromEntries(withoutList.map(id => [id, fit.weights[id] ?? 1])), withoutList),
    withCandidateFactor: topKReturn(proposedWeights, ids),
  };
  return { mode: 'original-marginal-contribution-and-four-variant-ablation',
    engine: 'factor-marginal-contribution.js::assessFactorMarginalContribution',
    purgeStepSessions: step, excludedDays, phaseDays: Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.length])),
    acceptedWeights, proposedWeights, marginal, variants,
    netGainVsBaseline: round(business.candidate.realizedPnl - business.baseline.realizedPnl, 2),
    provesIndependentGain: false, formalWeightsChanged: false,
    declaration: '消融与四变体对照是描述性研究；未证实独立增量增益、不晋级、不谎称胜率/收益/正式评分' };
}

function stabilityAndRegimes(daily, ids, horizon, frame) {
  const result = { mode: 'ic-stability-regime-and-block-bootstrap', byFactor: {}, bootstrap: {}, regimeCoverage: {} };
  for (const id of ids) {
    const h = daily.byFactor[id][horizon];
    const ics = h.days.filter(d => d.status === 'evaluated').map(d => d.ic);
    const bootstrap = STATS.blockBootstrap(ics.length >= 30 ? ics : [], { blockLength: 5, replications: 500, confidence: .95 });
    const regimes = {};
    for (const regime of ['up', 'flat', 'down', 'unknown']) {
      const days = h.days.filter(d => d.status === 'evaluated' && d.regime === regime);
      const all = h.days.filter(d => d.regime === regime);
      regimes[regime] = { evaluatedDays: days.length, declaredDays: all.length,
        meanIC: round(mean(days.map(d => d.ic))),
        positiveDayPct: days.length ? round(days.filter(d => d.ic > 0).length / days.length * 100, 2) : null,
        coveragePct: all.length ? round(days.length / all.length * 100, 2) : null };
    }
    result.byFactor[id] = { meanIC: h.meanIC, icir: h.icir, evaluatedDays: h.evaluatedDays,
      insufficientDays: h.insufficientDays, missingLabelDays: h.missingLabelDays,
      earlyMeanIC: h.earlyMeanIC, recentMeanIC: h.recentMeanIC, positiveDayPct: h.positiveDayPct,
      regimes, bootstrap };
  }
  result.bootstrap = result.byFactor[ids[0]].bootstrap;
  result.regimeCoverage = Object.fromEntries(['up', 'flat', 'down', 'unknown'].map(r => [r,
    frame.panels.filter(p => p.regime === r).length]));
  result.declaration = 'bootstrap 为原 evolution-research-statistics 的真实返回；阶段由训练折阈值划分的等权代理，不冒真实指数/全市场';
  return result;
}

function overfittingStudyLocal(frame, ablation, business, fit, ids, horizon) {
  const ledger = business.fixedHorizon ?? business;
  const holdDays = ledger.candidate.holdDays;
  const candidateCurve = new Map(ledger.candidate.equityCurve.map(e => [e.day, e.equity]));
  const baselineCurve = new Map(ledger.baseline.equityCurve.map(e => [e.day, e.equity]));
  function dailyNet(series) {
    const result = new Map();
    for (const d of series.days) {
      const valid = !result.has(d.day) && finite(d.grossReturnPct) &&
        finite(series.costRatePerRebalance) && series.costRatePerRebalance >= 0;
      result.set(d.day, valid ? d.grossReturnPct / 100 - series.costRatePerRebalance : null);
    }
    return result;
  }
  const withDay = dailyNet(ablation.variants.withCandidateFactor);
  const withoutDay = dailyNet(ablation.variants.withoutCandidateFactor);
  const dates = frame.dates.slice(frame.split);
  const blocks = 8;
  const maxRows = Math.max(0, Math.floor((dates.length - 1) / holdDays));
  const rows = Math.min(Math.floor(maxRows / blocks) * blocks, blocks * 4);
  const matrix = [], invalidIntervals = [];
  for (let k = 0; k < rows; k++) {
    const from = dates[k * holdDays], to = dates[(k + 1) * holdDays];
    const interval = dates.slice(k * holdDays, (k + 1) * holdDays);
    const c0 = candidateCurve.get(from), c1 = candidateCurve.get(to);
    const b0 = baselineCurve.get(from), b1 = baselineCurve.get(to);
    if (horizon !== 1 || ![c0,c1,b0,b1].every(x => finite(x) && x > 0) ||
        !interval.every(d => finite(withDay.get(d)) && finite(withoutDay.get(d)))) {
      invalidIntervals.push({from,to});
      continue;
    }
    const compound = series => interval.reduce((equity,d) => equity * (1 + series.get(d)),1) - 1;
    matrix.push([c1/c0-1, b1/b0-1, compound(withDay), compound(withoutDay)]);
  }
  const columns = ['original-strategy', 'simple-baseline', 'with-candidate-factor', 'without-candidate-factor'];
  // 4 列即本轮全部已披露变体，完整试验历史声明与列数逐项核对（原模块 DSR/PBO 的前提条件）。
  const completeTrialHistory = !invalidIntervals.length && matrix[0]?.length === columns.length &&
    ablation.marginal.changedFactorCount >= 0;
  const pbo = STATS.probabilityOfBacktestOverfitting({ matrix, blocks, completeTrialHistory, independentObservations: true });
  const returns = matrix.map(r => r[0]);
  const trialSharpes = matrix.length < 2 ? [] : columns.map((_, c) => {
    const xs = matrix.map(r => r[c]), m = mean(xs), v = xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1);
    return v > 0 ? m / Math.sqrt(v) : null;
  }).filter(finite);
  const dsr = trialSharpes.length === columns.length ? STATS.deflatedSharpe({ returns, trialSharpes,
    independentTrials: columns.length, completeTrialHistory, independentObservations: true }) : { status: 'not-evaluated', reason: '退化候选收益方差' };
  const bootstrap = STATS.blockBootstrap(returns);
  return { mode: 'non-overlapping-synchronous-trial-matrix-overfitting', blocks, holdDays,
    rows: matrix.length, excludedIntervals: maxRows - matrix.length, invalidIntervals, columns,
    completeTrialHistory, trialSharpes, dsr, pbo, bootstrap,
    overfittingCertified: false, independenceVerified: false, scenarioOnly: true,
    declaration: '按固定持有期对齐四列，因子列逐日扣费复合。缺任一列不补零。DSR 和 PBO 只在本次四组与独立观测假设下试算，未证明统计独立或覆盖此前全部试验，不可据此晋级。' };
}

// ---------------------------------------------------------------------------
// 四、原文件菜单择优复用、缺数据拒绝准入与统一证据装配
// ---------------------------------------------------------------------------
function researchMenuReuse(root, business, archives) {
  const distillation = CLOSURE.distillationLoop(root, business);
  const architecture = CLOSURE.architectureLoop(root);
  const families = distillation.families.map(f => ({ id: f.id, modules: f.modules,
    filesVerified: f.archives.filter(a => a.exists).length, filesTotal: f.archives.length,
    archives: f.archives }));
  const verified = families.filter(f => f.filesVerified === f.filesTotal);
  // 按原文件择优复用：只复用本阶段④⑤真实需要且原模块文件/指纹可核的家族。
  const selected = verified.filter(f => ['S-A', 'S-D', 'S-F', 'S-P'].includes(f.id)).map(f => f.id);
  const groups = distillation.factorGroups;
  return { mode: 'original-file-menu-selective-reuse',
    familyCount: distillation.familyCount, families,
    moduleFilesVerified: distillation.existingModulesVerified, moduleFilesTotal: distillation.existingModuleFilesTotal,
    verifiedFamilies: verified.map(f => f.id), selectedForReuse: selected,
    factorGroups: groups, candidateCatalogCount: groups.reduce((n, g) => n + g.candidateCount, 0),
    groupCount: groups.length, existingPackFactorCount: distillation.existingPackFactorCount,
    formallyAcceptedNew: distillation.formallyAcceptedNew, newAcceptanceDenominator: false,
    retainedOriginalScope: { sixForms: { nameCatalog: 'V6_BO/public/nova/muse-wiring-batch1.mjs::PATTERNS6',
        patternEvidence: 'V6_BO/src/core/native-technical-pattern-evidence.js',
        declaration: '原六形态判据完整保留；c22 真实回测中均线粘合 signals=0/unknownDays=1440，无真实输入不宣称命中或晋级' },
      fourteenConditions: 'V6_BO/src/core/live-fourteen-evidence.js::closeReview（items.length=14）',
      rules36: archives.research36.strategies.length, pools22: architecture.pools22.count,
      pools22Mismatches: architecture.pools22.mismatchesTotal,
      research36RuleCount: archives.research36.strategies.reduce((n, s) => n + (s.rules?.length ?? 0), 0),
      research36Identity: { researchOnly: archives.research36.researchOnly === true,
        canTrade: archives.research36.canTrade,
        productionEnabledCount: archives.research36.strategies.filter(s => s.productionEnabled === true).length,
        note: '逐规则缺同股同日真实 evaluations/checks 归档回包，保持研究身份、不宣称命中、不另增分母' },
      cards40: architecture.cards40.count },
    declaration: '16 策略家族/64 候选目录按原文件择优复用，研究菜单不构成新增验收分母；其余只保留目录，不全部正式晋级、不擅改正式策略权重' };
}

function admissionGate(archives, defs, frame, factorIds, cost, business) {
  const barFields = new Set(defs.barFields);
  const boardCounts = {};
  for (const sym of frame.syms) { const b = LIMIT.boardOf(sym); boardCounts[b ?? 'unknown'] = (boardCounts[b ?? 'unknown'] ?? 0) + 1; }
  const mainBoard = (boardCounts['sh-main'] ?? 0) + (boardCounts['sz-main'] ?? 0);
  const rejectedFactors = defs.missingRealAmountFactors.map(id => ({ id,
    status: 'rejected', reason: 'ACTUAL_CNY_AMOUNT_REQUIRED',
    unitRequired: defs.definitions.find(d => d.id === id)?.unit ?? null,
    declaration: '档案无真实成交额/元单位/复权金额证据，不补价×量伪造、不把缺 IC 补 0' }));
  // Registry coverage and a usable factor observation are different claims.
  for (const d of defs.definitions) {
    if (!d.requiredFields.includes('amount') || defs.missingRealAmountFactors.includes(d.id)) continue;
    if (!frame.panels.slice(0, frame.split).some(p => p.rows.some(r => finite(r.values?.[d.id]))))
      rejectedFactors.push({ id: d.id, status: 'rejected', reason: 'NO_FINITE_FORMULA_OUTPUT',
        unitRequired: d.unit, declaration: '可核到金额样本，训练段没有该因子的有效数值' });
  }
  const noChase = frame.panels.flatMap(p => p.rows).filter(r => r.noChase === false).length;
  return { mode: 'missing-data-admission-gate', status: 'rejected',
    userMainScreen: { rule: '沪深主板、总市值 50–300 亿元为偏好（区间外保留）',
      totalMarketCapFieldAvailable: barFields.has('totalMarketCapYi') || barFields.has('marketCap'),
      status: 'data-missing-rejected', reason: '档案只有未复权 OHLCV，无真实总市值/流通市值字段与元单位证据',
      mainBoardSymbols: mainBoard, boardCounts,
      declaration: '不拿任意两股票、代码推断或演示阈值冒充 真实总市值偏好分组' },
    trendUpNoChase: { engine: 'a-share-price-limit.js::exactLimitPrices/isLimitUp + 原动量候选',
      limitUpOpenRejections: noChase, declared: '保留原趋势向上判据，触及涨停开盘价不追高' },
    riskFirst: { originalMaxDrawdownPct: business.candidate.maxDrawdownPct,
      baselineMaxDrawdownPct: business.baseline.maxDrawdownPct,
      stressedMaxDrawdownPct: cost.stressed.map(s => s.maxDrawdownPct),
      declaration: '整体风险优先；成本压力与回撤真实重算，只读研究不改正式权重/阈值' },
    rejectedFactors, admittedFactorIds: factorIds.filter(id => !rejectedFactors.some(f => f.id === id)),
    factorCount: defs.count, canTrade: false, canApprove: false, formallyPromoted: 0,
    declaration: '缺数据拒绝准入；六形态/十四条件/36规则/22池完整保留，不新增验收分母、不谎称胜率/收益/正式评分' };
}

function buildResearchEvidence(root) {
  const archives = loadEvidenceArchives(root);
  const defs = factorFormulaRegistry(archives);
  const frame = buildFrozenPanels(archives, defs);
  const allIds = defs.definitions.map(d => d.id);
  const daily = dailyCrossSectionRankIC(frame, allIds);
  const fit = fitTrainingOnly(daily, allIds, REVIEW_HORIZONS[0], frame.split, archives.files.wb122.sha256);
  const availableIds = fit.retainedFactorIds; // Test labels must not choose the feature set.
  const business = CLOSURE.businessLoop(archives.root);
  const menu = researchMenuReuse(archives.root, business, archives);
  const prereg = freezePreregistration(archives, frame, fit, daily, availableIds, REVIEW_HORIZONS[0]);
  const rolling = rollingFolds(frame, daily, fit, availableIds, REVIEW_HORIZONS[0]);
  const redundancy = redundancyAblation(frame, daily, fit, availableIds, REVIEW_HORIZONS[0]);
  const residual = residualICStudy(frame, fit, availableIds, REVIEW_HORIZONS[0]);
  const ablation = ablationNetGain(frame, fit, availableIds, REVIEW_HORIZONS[0], business);
  const cost = costStressAndDrawdown(business);
  const stability = stabilityAndRegimes(daily, availableIds, REVIEW_HORIZONS[0], frame);
  const overfitting = overfittingStudyLocal(frame, ablation, business, fit, availableIds, REVIEW_HORIZONS[0]);
  const causality = prefixCausalityAudit(archives, defs, frame.split);
  const admission = admissionGate(archives, defs, frame, availableIds, cost, business);
  // 独立增益的真实裁定：需要残差 IC 稳定正、消融与净成本后仍为正、多折/多阶段稳定、过拟合门禁与正控制均不降级。
  const residualStable = residual.pairs.length > 0 && residual.pairs.every(p => p.evaluatedDays > 0 && p.meanResidualIC > 0 && !p.numericalNoiseSuspect && !p.belowEmpiricalNoiseFloor);
  const withSeries = ablation.variants.withCandidateFactor, withoutSeries = ablation.variants.withoutCandidateFactor;
  const paired = withSeries.days.length > 0 && withSeries.days.length === withoutSeries.days.length &&
    withSeries.days.every((v,i) => v.day === withoutSeries.days[i].day) &&
    !withSeries.missingSelectedLabelDays && !withoutSeries.missingSelectedLabelDays;
  const ablationPositive = paired && ablation.marginal.status === 'paired-evaluated' && ablation.marginal.supportedFactorIds.length === availableIds.length &&
    ablation.variants.withCandidateFactor.cumulativeNetReturnPct > ablation.variants.withoutCandidateFactor.cumulativeNetReturnPct &&
    ablation.variants.withCandidateFactor.cumulativeNetReturnPct > 0;
  const stableFolds = rolling.folds.length > 0 && rolling.folds.every(f => f.meanIC !== null && f.meanIC > 0) && rolling.boundaryViolations.length === 0;
  const bootstrapPositive = stability.bootstrap.status === 'evaluated' && stability.bootstrap.interval && stability.bootstrap.interval[0] > 0;
  const provenIncrementalGain = Boolean(residualStable && ablationPositive && stableFolds && bootstrapPositive &&
    causality.leakageControlVerified === 'causality-audit-capable' && overfitting.overfittingCertified &&
    overfitting.independenceVerified && overfitting.pbo.status === 'evaluated' &&
    overfitting.pbo.probability !== null && overfitting.pbo.probability < 0.5 && admission.status !== 'rejected');
  return { schemaVersion: 1, mode: 'wb129-stage45-c23-research-evidence',
    title: 'WB-129 阶段④⑤与附录C第二/三梯队真实缺口研究证据',
    method: '真实调用仓库既有策略/研究/因子/回测/评价模块与已落盘 WB122/WB121/WB128 档案；纯函数只读、不写盘、不联网',
    evidencePaths: archives.files, archiveFacts: { wb122: { tradeDates: frame.dates.length, symbols: frame.syms.length,
      bars: frame.dates.length * frame.syms.length, splitDay: frame.split, horizons: archives.wb122.horizons, priceBasis: 'unadjusted' },
      wb121: { tradeDates: archives.wb121Holdout.tradeDates.length, splitDay: archives.wb121Holdout.splitDay,
        horizons: archives.wb121Holdout.horizons, stocks: archives.wb121Holdout.stocks.length },
      wb128: { horizons: archives.wb128.verification?.nextSessionReview?.horizons ?? null,
        simulatedFillsReviewed: archives.wb128.verification?.nextSessionReview?.simulatedFillsReviewed ?? null,
        horizonStats: archives.wb128.verification?.nextSessionReview?.horizonStats ?? null } },
    registry: defs, panel: { days: frame.panels.length, symbols: frame.syms.length,
      minBars: frame.minBars, horizons: frame.horizons, regimeBasis: frame.regimeBasis,
      firstDay: frame.panels[0].day, lastDay: frame.panels.at(-1).day },
    rankIC: daily, training: fit, preregistration: prereg, rolling, redundancy, residual,
    ablation, cost, stability, overfitting, causality, menu, admission,
    business: { ...CLOSURE.paperReviewSummary(business), engine: 'total-taskbook-closure-runtime.cjs::businessLoop',
      archiveWarning: business.legacyWarning,
      fixedHorizon: { candidate: business.fixedHorizon.candidate, baseline: business.fixedHorizon.baseline,
        cost: costStressAndDrawdown(business.fixedHorizon), performanceCertified: false },
      candidate: { totalFills: business.candidate.totalFills, buyFills: business.candidate.buyFills,
        executionMode: business.candidate.executionMode, feeTotal: business.candidate.feeTotal,
        realizedPnl: business.candidate.realizedPnl, maxDrawdownPct: business.candidate.maxDrawdownPct,
        auditOk: business.candidate.auditOk },
      baseline: { totalFills: business.baseline.totalFills, realizedPnl: business.baseline.realizedPnl,
        maxDrawdownPct: business.baseline.maxDrawdownPct },
      independentGain: business.independentGain, descriptiveOnly: true },
    incrementVerdict: { mode: 'residual-ic-ablation-net-gain-independent-increment',
      residualStable, ablationPositive, stableFolds, bootstrapPositive,
      causalityCertified: causality.leakageControlVerified === 'causality-audit-capable',
      overfittingPboStatus: overfitting.pbo.status, admissionStatus: admission.status,
      provenIncrementalGain, formallyPromoted: 0, formallyAcceptedNew: 0,
      productionWeightsChanged: false, canTrade: false, canApprove: false,
      declaration: '残差 IC/消融净收益/稳定性/多市场阶段/防过拟合/正控制共同判定；未证实不晋级，不谎称胜率/收益/正式评分' },
    unresolvedRealConditions: [
      '档案无真实成交额（元）/复权金额/首次可知源时点原件，第五个 amihud 因子与真实额单位缺口仍不可自主闭合',
      '无真实总市值与流通市值 PIT 字段，总市值偏好 50–300 亿元与市值分组稳定性不能自主核证',
      '仅 24 只/389 共同日线，无真实指数、名册 PIT 与全市场阶段，等权代理不得冒全市场/牛熊震荡实证',
      '真实盘中、真机双端、实发通知、正式签收与部署生产需原负责人/所有者授权，不越权、不伪造',
    ],
    boundaries: ['零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值',
      '不削弱门禁、不降低标准、不伪造证据、不擅自正式签收、不另增验收分母、不改 server.js 字节'] };
}

module.exports = { FILES, REVIEW_HORIZONS, loadEvidenceArchives, factorFormulaRegistry, buildFrozenPanels,
  inferMinimumPairRows, dailyCrossSectionRankIC, fitTrainingOnly, percentileScore, syntheticScores,
  redundancyAblation, residualICStudy, freezePreregistration, rollingFolds, prefixCausalityAudit,
  costStressAndDrawdown, ablationNetGain, stabilityAndRegimes, overfittingStudyLocal,
  researchMenuReuse, admissionGate, buildResearchEvidence };
