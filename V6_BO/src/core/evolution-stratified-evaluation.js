'use strict';
/**
 * DTL stratified evaluation, correction rerun and verification-gated ranking.
 *
 * Research projections only: this module never writes an account, parameter
 * pack, trial ledger or production weight, and never auto-promotes.
 *
 * It deliberately does NOT modify evolution-research-statistics.js. It reuses
 * that module's original commonCohorts gate (identical mature denominator,
 * first-receipt identity, cost/scope fingerprints, unknown never becomes a
 * rejection) and mirrors its estimator exactly: equal-candidate exposure
 * (pass = full paper exposure, fail = cash) averaged per entry/exit window,
 * then equal-window mean. The same evaluate() function is applied to every
 * stratum, so strata are comparable and no stratum invents its own metric.
 *
 * Honesty rules:
 * - A stratum below the minimum sample, an unknown weather, a missing score
 *   or a missing benchmark yields status 'unknown'/'not-evaluated', never a
 *   fabricated conclusion. Unsupported/negative findings are retained as-is.
 * - Every conclusion carries verificationStatus. Only an independent
 *   verification receipt bound to the conclusion id AND its input fingerprint
 *   can mark it 'independently-verified'. Ranking fails closed otherwise.
 * - A data/calculation/label correction enumerates every conclusion whose
 *   input hash chain touches the corrected inputs (transitively), isolates
 *   and withdraws them, and produces an idempotent rerun plan along the
 *   original incremental mechanism (recompute only affected conclusions).
 */
const crypto = require('node:crypto');
const { commonCohorts } = require('./evolution-research-statistics');
const { SYSTEMS } = require('./independent-strategy-attribution');

const finite = x => typeof x === 'number' && Number.isFinite(x);
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fingerprint = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const variance = xs => xs.length > 1 ? xs.reduce((s, x) => s + (x - mean(xs)) ** 2, 0) / (xs.length - 1) : null;
const flags = { researchOnly: true, canTrade: false, canNotify: false, productionWeightsChanged: false, autoPromotion: false };
const report = fields => ({ schemaVersion: 1, ...fields, ...flags });

// Predeclared, fixed score bands. They describe the frozen candidate score;
// they are not selection thresholds and must not be tuned on outcomes.
const SCORE_BANDS = [
  { id: 'score-0-60', min: 0, max: 60 },
  { id: 'score-60-75', min: 60, max: 75 },
  { id: 'score-75-90', min: 75, max: 90 },
  { id: 'score-90-100', min: 90, max: 100.000001 },
];
const WEATHERS = ['green', 'yellow', 'red'];
const DEFAULT_MIN_STRATUM = 10;

/** The single evaluation function shared by every stratum. */
function evaluate(rows, system) {
  const windows = new Map();
  for (const r of rows) {
    const key = r.entryDate + '/' + r.exitDate;
    if (!windows.has(key)) windows.set(key, []);
    windows.get(key).push(r.verdicts[system] === 'pass' ? r.netReturnPct : 0);
  }
  const windowMeans = [...windows.values()].map(mean);
  const selected = rows.filter(r => r.verdicts[system] === 'pass');
  return {
    n: rows.length, selected: selected.length, rejected: rows.length - selected.length,
    windows: windowMeans.length,
    meanNetReturnPct: mean(windowMeans),
    estimator: 'equal-candidate-exposure-then-equal-window-mean; rejected holds cash',
  };
}

/** Welch standard error + normal-approx interval for a difference of means. */
function differenceWithUncertainty(aValues, bValues) {
  // Returns b - a with uncertainty; nulls when either side cannot support it.
  const ma = mean(aValues), mb = mean(bValues);
  if (ma === null || mb === null) return { differencePct: null, standardErrorPct: null, ci95Pct: null, conclusive: false };
  const va = variance(aValues), vb = variance(bValues);
  if (!finite(va) || !finite(vb)) return { differencePct: mb - ma, standardErrorPct: null, ci95Pct: null, conclusive: false };
  const se = Math.sqrt(va / aValues.length + vb / bValues.length);
  const diff = mb - ma;
  const ci = finite(se) ? [diff - 1.96 * se, diff + 1.96 * se] : null;
  return { differencePct: diff, standardErrorPct: finite(se) ? se : null, ci95Pct: ci,
    conclusive: !!ci && (ci[0] > 0 || ci[1] < 0) };
}
const windowValues = (rows, system) => {
  const windows = new Map();
  for (const r of rows) {
    const key = r.entryDate + '/' + r.exitDate;
    if (!windows.has(key)) windows.set(key, []);
    windows.get(key).push(r.verdicts[system] === 'pass' ? r.netReturnPct : 0);
  }
  return [...windows.values()].map(mean);
};

function stratum(rows, system, minStratum) {
  const ev = evaluate(rows, system);
  const enough = ev.n >= minStratum;
  return { ...ev, status: enough ? 'descriptive-only' : 'unknown',
    reason: enough ? null : `样本不足（${ev.n} < ${minStratum}），不作分层结论`,
    meanNetReturnPct: enough ? ev.meanNetReturnPct : null };
}

/**
 * Enrichment lookup from the original rows: score is per system, weather is
 * per candidate. Conflicting or missing enrichment stays unknown; it is never
 * back-filled from outcomes.
 */
function enrichmentIndex(rows) {
  const index = new Map();
  for (const r of rows) {
    if (!r || !SYSTEMS.includes(r.system)) continue;
    const key = JSON.stringify([r.symbol, r.signalDate, r.provider, r.scopeFingerprint, r.horizon]);
    if (!index.has(key)) index.set(key, { scores: {}, weathers: new Set() });
    const entry = index.get(key);
    if (finite(r.score) && r.score >= 0 && r.score <= 100) {
      if (entry.scores[r.system] !== undefined && entry.scores[r.system] !== r.score) entry.scores[r.system] = null;
      else entry.scores[r.system] = r.score;
    }
    if (WEATHERS.includes(r.weather)) entry.weathers.add(r.weather);
    else if (r.weather !== undefined && r.weather !== null && r.weather !== 'unknown') entry.weathers.add('invalid');
  }
  return index;
}

function conclusionId(parts) { return hash(['dtl-stratified-conclusion-v1', ...parts]); }

/**
 * Four-dimensional stratification of the SAME evaluation function:
 * time window (recent vs prior degradation), score band, weather,
 * benchmark excess with uncertainty. Multi-horizon is inherited from the
 * original mechanism: call once per horizon in {1,5,20,60}.
 */
function stratifiedEvaluation(rows, { asOf = Date.now(), horizon = 5, minStratum = DEFAULT_MIN_STRATUM, verifications = [] } = {}) {
  if (!Number.isSafeInteger(minStratum) || minStratum < 2 || minStratum > 10000) throw Error('分层最小样本无效');
  const common = commonCohorts(rows, { asOf, horizon });
  const enrichment = enrichmentIndex(Array.isArray(rows) ? rows : []);
  const conclusions = [];
  const groups = common.groups.map(group => {
    const enriched = group.rows.map(r => {
      const e = enrichment.get(JSON.stringify([r.symbol, r.signalDate, group.provider, group.scopeFingerprint, horizon]));
      return { ...r, scores: e?.scores || {}, weather: e && e.weathers.size === 1 && WEATHERS.includes([...e.weathers][0]) ? [...e.weathers][0] : 'unknown' };
    });
    const inputIds = enriched.flatMap(r => (r.evidence || []).filter(Boolean));
    const inputFingerprint = hash([group.id, horizon, enriched.map(r => [r.symbol, r.signalDate, r.netReturnPct, r.benchmarkReturnPct, r.verdicts])]);
    const dates = [...new Set(enriched.map(r => r.signalDate))].sort();
    const splitDate = dates.length >= 2 ? dates[Math.floor(dates.length / 2)] : null;
    const systems = SYSTEMS.map(system => {
      // 1) Time window: recent vs prior, split by signal date (never outcome).
      const prior = splitDate ? enriched.filter(r => r.signalDate < splitDate) : [];
      const recent = splitDate ? enriched.filter(r => r.signalDate >= splitDate) : [];
      const priorS = stratum(prior, system, minStratum), recentS = stratum(recent, system, minStratum);
      const timeKnown = priorS.status === 'descriptive-only' && recentS.status === 'descriptive-only';
      const timeDiff = timeKnown
        ? differenceWithUncertainty(windowValues(prior, system), windowValues(recent, system))
        : { differencePct: null, standardErrorPct: null, ci95Pct: null, conclusive: false };
      const timeWindow = { splitDate, prior: priorS, recent: recentS, ...timeDiff,
        status: !timeKnown ? 'unknown' : timeDiff.conclusive
          ? (timeDiff.differencePct < 0 ? 'degraded' : 'improved') : 'inconclusive',
        reason: !timeKnown ? '近期或前期样本不足，退化未知'
          : timeDiff.conclusive ? null : '差异区间包含零，不支持退化或改善结论（保留不支持优化的结果）' };
      // 2) Score bands (per-system frozen score; missing/conflicting = unknown).
      const scoreOf = r => finite(r.scores[system]) ? r.scores[system] : null;
      const scoreBands = SCORE_BANDS.map(band => ({
        band: band.id,
        ...stratum(enriched.filter(r => { const s = scoreOf(r); return s !== null && s >= band.min && s < band.max; }), system, minStratum),
      }));
      const scoreUnknown = enriched.filter(r => scoreOf(r) === null).length;
      const bandMeans = scoreBands.filter(b => b.status === 'descriptive-only').map(b => b.meanNetReturnPct);
      const score = { bands: scoreBands, unknownScoreCount: scoreUnknown,
        status: bandMeans.length >= 2 ? 'descriptive-only' : 'unknown',
        monotonicIncreasing: bandMeans.length >= 2 ? bandMeans.every((v, i) => i === 0 || v >= bandMeans[i - 1]) : null,
        reason: bandMeans.length >= 2 ? null : '有足够样本的分数段少于两个，分数分层未知（缺失分数不填补）' };
      // 3) Weather strata; unknown weather is its own explicit bucket.
      const weatherStrata = [...WEATHERS, 'unknown'].map(w => ({
        weather: w, ...stratum(enriched.filter(r => r.weather === w), system, minStratum),
      }));
      const knownWeather = weatherStrata.filter(w => w.weather !== 'unknown' && w.status === 'descriptive-only');
      const weather = { strata: weatherStrata,
        unknownWeatherCount: enriched.filter(r => r.weather === 'unknown').length,
        status: knownWeather.length ? 'descriptive-only' : 'unknown',
        reason: knownWeather.length ? null : '环境未知或各环境样本不足，不作环境结论' };
      // 4) Benchmark excess (selected exposure only, same window basis) +
      //    uncertainty. Missing benchmark is unknown, never zero.
      const selected = enriched.filter(r => r.verdicts[system] === 'pass');
      const matched = selected.filter(r => finite(r.benchmarkReturnPct));
      const excessValues = matched.map(r => r.netReturnPct - r.benchmarkReturnPct);
      const benchKnown = matched.length >= minStratum;
      const excessMean = benchKnown ? mean(excessValues) : null;
      const excessVar = benchKnown ? variance(excessValues) : null;
      const excessSe = finite(excessVar) ? Math.sqrt(excessVar / excessValues.length) : null;
      const benchmark = { selected: selected.length, matched: matched.length,
        coverage: selected.length ? matched.length / selected.length : null,
        excessMeanPct: excessMean, standardErrorPct: excessSe,
        ci95Pct: finite(excessSe) && excessMean !== null ? [excessMean - 1.96 * excessSe, excessMean + 1.96 * excessSe] : null,
        status: benchKnown ? 'descriptive-only' : 'unknown',
        reason: benchKnown ? null : (selected.length && !matched.length
          ? '无同窗 benchmark，超额未知' : 'benchmark 匹配样本不足，超额未知') };
      const overall = evaluate(enriched, system);
      const conclusion = {
        id: conclusionId([group.id, system, horizon, inputFingerprint]),
        kind: 'stratified-evaluation', system, horizon, groupId: group.id, regime: group.regime,
        versions: group.versions, inputIds, inputFingerprint,
        meanNetReturnPct: overall.meanNetReturnPct, commonSamples: enriched.length,
        timeWindowStatus: timeWindow.status, scoreStatus: score.status,
        weatherStatus: weather.status, benchmarkStatus: benchmark.status,
        verificationStatus: 'unverified', status: 'active',
        promotionEligible: false,
      };
      conclusions.push(conclusion);
      return { system, overall, timeWindow, score, weather, benchmark, conclusionId: conclusion.id };
    });
    return { id: group.id, regime: group.regime, versions: group.versions, horizon,
      commonSamples: enriched.length, inputFingerprint, systems };
  });
  const verified = applyVerifications(conclusions, verifications, asOf);
  return report({ status: groups.length ? 'research-only' : 'not-evaluated', asOf, horizon, minStratum,
    groups, conclusions: verified, exclusions: common.exclusions,
    ranking: rankConclusions(verified),
    reason: groups.length ? null : '四策略缺少同版本、时点、成本、环境及已成熟可核验的共同样本',
    limitations: ['同一评价函数四维分层均为描述性研究投影，不改正式策略/权重/阈值',
      '样本不足、无 benchmark、分数或环境未知时保持 unknown，不造结论；不支持优化的结果原样保留',
      '未独立验证的结论不进入排名、不晋级；排名不触发生产调权'] });
}

/**
 * Independent verification receipts. A receipt must bind the exact conclusion
 * id and input fingerprint, name a verifier distinct from the producer, and
 * be known by asOf. Anything else leaves the conclusion unverified.
 */
function applyVerifications(conclusions, verifications = [], asOf = Date.now()) {
  const receipts = new Map();
  for (const v of Array.isArray(verifications) ? verifications : []) {
    if (!v || typeof v.conclusionId !== 'string' || !fingerprint(v.inputFingerprint) ||
        typeof v.verifier !== 'string' || !v.verifier.trim() ||
        typeof v.method !== 'string' || !v.method.trim() ||
        !Number.isSafeInteger(v.verifiedAt) || v.verifiedAt > asOf) continue;
    receipts.set(v.conclusionId, v);
  }
  return conclusions.map(c => {
    const v = receipts.get(c.id);
    const ok = v && v.inputFingerprint === c.inputFingerprint &&
      v.verifier !== (c.producer || 'dtl-stratified-evaluation') && c.status === 'active';
    return { ...c, verificationStatus: ok ? 'independently-verified' : 'unverified',
      verification: ok ? { verifier: v.verifier, method: v.method, verifiedAt: v.verifiedAt } : null,
      promotionEligible: false };
  });
}

/**
 * Ranking consumption, fail-closed: only active, independently verified
 * conclusions with a finite metric are ranked. Everything else is listed as
 * excluded with its reason and rank null. Ranking never promotes.
 */
function rankConclusions(conclusions = []) {
  const eligible = [], excluded = [];
  for (const c of Array.isArray(conclusions) ? conclusions : []) {
    const reason = c.status !== 'active' ? `结论已${c.status === 'withdrawn' ? '撤回' : '隔离'}`
      : c.verificationStatus !== 'independently-verified' ? '未独立验证，不进入排名'
      : !finite(c.meanNetReturnPct) ? '指标未知，不进入排名' : null;
    if (reason) excluded.push({ conclusionId: c.id, system: c.system ?? null, rank: null, reason });
    else eligible.push(c);
  }
  const ordered = eligible.slice().sort((a, b) => b.meanNetReturnPct - a.meanNetReturnPct || String(a.id).localeCompare(String(b.id)));
  const ranked = ordered.map(c => ({ conclusionId: c.id, system: c.system ?? null,
    meanNetReturnPct: c.meanNetReturnPct,
    rank: 1 + ordered.filter(x => x.meanNetReturnPct > c.meanNetReturnPct).length,
    verificationStatus: c.verificationStatus, promotionEligible: false }));
  return { status: ranked.length ? 'descriptive-only' : 'not-evaluated',
    criterion: 'verified-common-window-mean-net-return', ranked, excluded, autoPromotion: false,
    reason: ranked.length ? null : '无独立验证通过的结论，排名为空（fail-closed）' };
}

/**
 * Gate the ORIGINAL strategyCompetition ranking: descriptive ranks computed
 * from unverified conclusions are withheld (rank -> null) unless a matching
 * independent verification receipt exists for that group/system/horizon.
 * The underlying descriptive metrics are preserved; only rank is gated.
 */
function gateCompetitionRanking(competition, verifications = [], asOf = Date.now()) {
  if (!competition || !Array.isArray(competition.groups)) return competition;
  const receipts = new Map();
  for (const v of Array.isArray(verifications) ? verifications : []) {
    if (v && typeof v.groupId === 'string' && SYSTEMS.includes(v.system) &&
        typeof v.verifier === 'string' && v.verifier.trim() &&
        typeof v.method === 'string' && v.method.trim() &&
        Number.isSafeInteger(v.verifiedAt) && v.verifiedAt <= asOf)
      receipts.set(v.groupId + '|' + v.system, v);
  }
  const groups = competition.groups.map(group => ({
    ...group,
    systems: (group.systems || []).map(s => {
      const v = receipts.get(group.id + '|' + s.system);
      const verified = !!v && s.rank !== null && s.rank !== undefined;
      return { ...s,
        verificationStatus: v ? 'independently-verified' : 'unverified',
        descriptiveRank: s.rank ?? null,
        rank: verified ? s.rank : null,
        rankWithheldReason: verified ? null
          : s.rank === null || s.rank === undefined ? '样本或环境不足，原排名本就未知'
          : '未独立验证，排名 withheld（fail-closed），描述性指标保留',
        promotionEligible: false };
    }),
  }));
  return { ...competition, groups, rankingGate: 'independent-verification-required', autoPromotion: false };
}

/**
 * Correction propagation. A correction (data / calculation / label) names the
 * corrected input ids and/or input fingerprints. Every conclusion whose hash
 * chain touches them — directly via inputIds/inputFingerprint, or transitively
 * via dependsOn — is enumerated, isolated and withdrawn. Unaffected
 * conclusions are untouched. The rerun plan is ordered so dependencies
 * recompute first, and each step carries an idempotency key.
 */
function planCorrectionRerun(conclusions = [], correction = {}) {
  const { correctionId, kind, affectedInputIds = [], affectedInputFingerprints = [],
    newInputFingerprint = null, correctedAt = null, reason = null } = correction;
  if (typeof correctionId !== 'string' || !correctionId.trim()) throw Error('修正身份无效');
  if (!['data', 'calculation', 'label'].includes(kind)) throw Error('修正类型无效');
  if (!Array.isArray(conclusions) || conclusions.length > 100000) throw Error('结论集合无效');
  const badIds = new Set(affectedInputIds), badPrints = new Set(affectedInputFingerprints);
  const byId = new Map(conclusions.map(c => [c.id, c]));
  const affected = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of conclusions) {
      if (affected.has(c.id) || c.status === 'withdrawn') continue;
      const direct = (c.inputIds || []).some(id => badIds.has(id)) || badPrints.has(c.inputFingerprint);
      const transitive = (c.dependsOn || []).some(id => affected.has(id));
      if (direct || transitive) { affected.add(c.id); grew = true; }
    }
  }
  // Topological order: dependencies before dependents (bounded, cycle-safe).
  const ordered = [], seen = new Set();
  const visit = (id, stack) => {
    if (seen.has(id) || stack.has(id)) return;
    stack.add(id);
    for (const dep of byId.get(id)?.dependsOn || []) if (affected.has(dep)) visit(dep, stack);
    stack.delete(id); seen.add(id); ordered.push(byId.get(id));
  };
  for (const id of affected) visit(id, new Set());
  const steps = ordered.map(c => ({
    conclusionId: c.id, system: c.system ?? null, kind,
    action: 'isolate-withdraw-and-rerun',
    idempotencyKey: hash(['dtl-correction-rerun-v1', correctionId, c.id, newInputFingerprint]),
    supersededInputFingerprint: c.inputFingerprint ?? null,
    newInputFingerprint,
  }));
  return report({ status: steps.length ? 'rerun-planned' : 'no-affected-conclusions',
    correctionId, kind, correctedAt, reason,
    affectedConclusionIds: ordered.map(c => c.id),
    unaffectedCount: conclusions.length - affected.size,
    steps,
    limitations: ['受影响结论先隔离/撤回再沿原增量机制补跑；未受影响结论不重算',
      '补跑结果仍须独立验证后才可进入排名，不自动晋级'] });
}

/**
 * Apply a rerun plan idempotently. recompute(conclusion, step) must return the
 * replacement conclusion (new input fingerprint) or null when the corrected
 * inputs are not yet available — then the old conclusion stays withdrawn and
 * the step remains pending for the original incremental accumulation.
 * Re-applying the same plan is a no-op: applied idempotency keys are kept in
 * state and withdrawn originals are retained for audit, never deleted.
 */
function applyCorrectionRerun(state, plan, recompute) {
  if (!state || !Array.isArray(state.conclusions) || !Array.isArray(state.appliedKeys)) throw Error('补跑状态无效');
  if (typeof recompute !== 'function') throw Error('补跑重算函数无效');
  const applied = new Set(state.appliedKeys);
  const conclusions = state.conclusions.map(c => ({ ...c }));
  const byId = new Map(conclusions.map(c => [c.id, c]));
  const executed = [], skipped = [], pending = [];
  for (const step of plan?.steps || []) {
    if (applied.has(step.idempotencyKey)) { skipped.push(step.conclusionId); continue; }
    const original = byId.get(step.conclusionId);
    if (!original) { pending.push(step.conclusionId); continue; }
    original.status = 'withdrawn';
    original.withdrawnByCorrection = plan.correctionId;
    original.verificationStatus = 'unverified';
    original.promotionEligible = false;
    const replacement = recompute({ ...original }, step);
    if (!replacement) { pending.push(step.conclusionId); continue; }
    const next = { ...replacement, id: byId.has(replacement.id) ? replacement.id + '-' + step.idempotencyKey.slice(0, 12) : replacement.id, status: 'active', verificationStatus: 'unverified',
      promotionEligible: false, supersedes: original.id,
      rerunIdempotencyKey: step.idempotencyKey };
    conclusions.push(next); byId.set(next.id, next);
    applied.add(step.idempotencyKey); executed.push(step.conclusionId);
  }
  return { state: { conclusions, appliedKeys: [...applied] },
    executed, skippedIdempotent: skipped, pending,
    ranking: rankConclusions(conclusions) };
}

module.exports = { stratifiedEvaluation, applyVerifications, rankConclusions,
  gateCompetitionRanking, planCorrectionRerun, applyCorrectionRerun,
  evaluate, SCORE_BANDS, WEATHERS };
