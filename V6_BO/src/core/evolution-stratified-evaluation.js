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
const statisticsModule = require('./evolution-research-statistics');
const { commonCohorts } = statisticsModule;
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
// Original evolution horizon set (commonCohorts contract). The pick-review
// 1/3/5/10/20 protocol is a different registered protocol and is not mixed in.
const HORIZONS = Object.freeze([1, 5, 20, 60]);
const REGIME_UNIVERSE = Object.freeze(['index-up', 'index-down', 'index-flat']);
const PRODUCER = 'dtl-stratified-evaluation';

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

/** Student-t CDF via regularized incomplete beta (no external dependency). */
function betacf(a,b,x){const MAX=200,EPS=3e-12,FPMIN=1e-300;let qab=a+b,qap=a+1,qam=a-1,c=1,d=1-qab*x/qap;
  if(Math.abs(d)<FPMIN)d=FPMIN; d=1/d; let h=d;
  for(let m=1;m<=MAX;m++){const m2=2*m;
    let aa=m*(b-m)*x/((qam+m2)*(a+m2)); d=1+aa*d; if(Math.abs(d)<FPMIN)d=FPMIN;
    c=1+aa/c; if(Math.abs(c)<FPMIN)c=FPMIN; d=1/d; h*=d*c;
    aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2)); d=1+aa*d; if(Math.abs(d)<FPMIN)d=FPMIN;
    c=1+aa/c; if(Math.abs(c)<FPMIN)c=FPMIN; d=1/d; const del=d*c; h*=del;
    if(Math.abs(del-1)<EPS)break;}
  return h;}
function betainc(a,b,x){if(x<=0)return 0; if(x>=1)return 1;
  const bt=Math.exp(lgamma(a+b)-lgamma(a)-lgamma(b)+a*Math.log(x)+b*Math.log(1-x));
  return x<(a+1)/(a+b+2)?bt*betacf(a,b,x)/a:1-bt*betacf(b,a,1-x)/b;}
function lgamma(x){const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,0.001208650973866179,-0.000005395239384953];
  let y=x,tmp=x+5.5; tmp-=(x+0.5)*Math.log(tmp); let ser=1.000000000190015;
  for(const j of c)ser+=j/++y; return -tmp+Math.log(2.5066282746310005*ser/x);}
const tPValue=(t,df)=>{if(!finite(t)||!finite(df)||df<=0)return null;
  return Math.min(1,Math.max(0,betainc(df/2,0.5,df/(df+t*t))));};
function tCritical(df,alpha=0.05){if(!finite(df)||df<=0)return null;
  // hi must expand: at df=0.5 the true 97.5% quantile is ~164.6, so a
  // fixed hi=100 would silently return a too-narrow critical value.
  let lo=0,hi=1; while(tPValue(hi,df)>alpha&&hi<1e7)hi*=2;
  for(let i=0;i<100;i++){const mid=(lo+hi)/2;
    if(tPValue(mid,df)>alpha)lo=mid; else hi=mid;} return (lo+hi)/2;}
/**
 * Variance of a window-mean series mean with Newey-West HAC correction:
 * daily signals at horizon h have overlapping holding windows, so window
 * means are positively autocorrelated and the iid SE understates uncertainty.
 * Lag = h-1 (overlap length), Bartlett weights. Falls back to iid at h=1.
 */
function meanVarianceHAC(xs,lag=0){
  if(!Array.isArray(xs)||xs.length<2||!xs.every(finite))return null;
  const n=xs.length;
  const m=mean(xs), dev=xs.map(x=>x-m), L=Math.max(0,Math.min(Math.floor(lag)||0,n-1));
  let v=dev.reduce((a,d)=>a+d*d,0)/n;
  for(let l=1;l<=L;l++){let g=0; for(let i=l;i<n;i++)g+=dev[i]*dev[i-l]; g/=n;
    v+=2*(1-l/(L+1))*g;}
  // Small-sample correction n/(n-1) (one estimated mean): at lag 0 this is
  // exactly the Welch/sample variance-of-mean s^2/n; without it the
  // population divisor understates SE by sqrt((n-1)/n), worst at small n.
  const out=Math.max(v,0)/(n-1);
  return finite(out)?out:null;}
/** Welch difference of window-mean series: t critical (not 1.96), HAC SE. */
function differenceWithUncertainty(aValues,bValues,lag=0){
  const ma=mean(aValues),mb=mean(bValues);
  const empty={differencePct:null,standardErrorPct:null,ci95Pct:null,conclusive:false,
    pValue:null,degreesOfFreedom:null,criticalValue:null,uncertaintyBasis:null};
  if(ma===null||mb===null)return empty;
  const diff=mb-ma, va=meanVarianceHAC(aValues,lag), vb=meanVarianceHAC(bValues,lag);
  if(!finite(va)||!finite(vb))return {...empty,differencePct:diff};
  const se=Math.sqrt(va+vb);
  // Welch-Satterthwaite df on the (HAC) variance-of-mean components, capped
  // by the effective sample left after the HAC lag: with lag L the window
  // means carry at most n-1-L independent contrasts, so claiming n-1 df
  // at horizon 60 with few windows would overstate precision.
  const L=Math.max(0,Math.floor(lag)||0);
  const dfCap=L>0?Math.max(1,(aValues.length-1-L)+(bValues.length-1-L))
   :Infinity;
  const dfWelch=(va+vb)**2/((va**2)/(aValues.length-1)+(vb**2)/(bValues.length-1));
  const df=finite(dfWelch)?Math.min(dfWelch,dfCap):null;
  // Degenerate zero variance (constant series) is not p=0 evidence: the
  // sampling distribution is unidentified, so no p-value is claimed.
  const crit=se>0&&df!==null?tCritical(df):null;
  const ci=crit!==null?[diff-crit*se,diff+crit*se]:null;
  return {differencePct:diff,standardErrorPct:se,ci95Pct:ci,
    conclusive:!!ci&&(ci[0]>0||ci[1]<0),
    pValue:se>0&&df!==null?tPValue(diff/se,df):null,
    degreesOfFreedom:df,criticalValue:crit,
    uncertaintyStatus:se>0?'estimable':'degenerate-zero-variance',
    uncertaintyBasis:lag>0?'welch-t-newey-west-hac-overlapping-windows':'welch-t'};
}
function meanWithUncertainty(values,lag=0){const m=mean(values);
  const v=meanVarianceHAC(values,lag);
  if(m===null||!finite(v))return {mean:m,standardErrorPct:null,ci95Pct:null,pValue:null,
    degreesOfFreedom:null,criticalValue:null,conclusive:false};
  const se=Math.sqrt(v);
  const L=Math.max(0,Math.floor(lag)||0);
  const df=Math.max(1,values.length-1-L);
  const crit=se>0?tCritical(df):null;
  const ci=crit!==null?[m-crit*se,m+crit*se]:null;
  return {mean:m,standardErrorPct:se,ci95Pct:ci,
    pValue:se>0?tPValue(m/se,df):null,
    degreesOfFreedom:df,criticalValue:crit,
    uncertaintyStatus:se>0?'estimable':'degenerate-zero-variance',
    conclusive:!!ci&&(ci[0]>0||ci[1]<0)};}
/**
 * Holm step-down adjustment across a family of tests. Entries: {pValue,
 * apply(adjustedP, conclusive)}. Unadjusted conclusive claims across
 * systems x strata x horizons inflate family-wise false positives, so a
 * claim only stands when its Holm-adjusted p < 0.05.
 */
function holmAdjust(entries){
  // A p-value outside [0,1] is not a p-value; it must not enter the family
  // (a negative value would otherwise adjust to a conclusive claim).
  const usable=entries.filter(e=>finite(e.pValue)&&e.pValue>=0&&e.pValue<=1);
  const ordered=usable.slice().sort((a,b)=>a.pValue-b.pValue);
  let running=0;
  ordered.forEach((e,i)=>{running=Math.max(running,Math.min(1,(ordered.length-i)*e.pValue));
    e.adjustedPValue=running;});
  for(const e of entries)e.apply(finite(e.adjustedPValue)?e.adjustedPValue:null,
    finite(e.adjustedPValue)&&e.adjustedPValue<0.05,usable.length);
  return usable.length;
}
const windowValues = (rows, system) => {
  const windows = new Map();
  for (const r of rows) {
    const key = r.entryDate + '/' + r.exitDate;
    if (!windows.has(key)) windows.set(key, []);
    windows.get(key).push(r.verdicts[system] === 'pass' ? r.netReturnPct : 0);
  }
  // HAC autocovariance is order-dependent: the series must be chronological
  // by window, never input/insertion order.
  return [...windows.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0)
    .map(([,v])=>mean(v));
};

function stratum(rows, system, minStratum) {
  const ev = evaluate(rows, system);
  const enough = ev.n >= minStratum;
  return { ...ev, effectiveWindows: ev.windows,
    uncertaintyStatus: ev.windows >= 2 ? 'estimable' : 'unknown-single-window',
    status: enough ? 'descriptive-only' : 'unknown',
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
    if (!index.has(key)) index.set(key, { scores: {}, weathers: new Set(), evidences: new Map() });
    const entry = index.get(key);
    if (finite(r.score) && r.score >= 0 && r.score <= 100) {
      if (entry.scores[r.system] !== undefined && entry.scores[r.system] !== r.score) entry.scores[r.system] = null;
      else entry.scores[r.system] = r.score;
    }
    if (WEATHERS.includes(r.weather)) entry.weathers.add(r.weather);
    else if (r.weather !== undefined && r.weather !== null && r.weather !== 'unknown') entry.weathers.add('invalid');
    if (r.regimeEvidence != null) entry.evidences.set(JSON.stringify(r.regimeEvidence), r.regimeEvidence);
  }
  return index;
}

function conclusionId(parts) { return hash(['dtl-stratified-conclusion-v1', ...parts]); }

/**
 * Regime evidence validation follows the #1078 contract exactly by delegating
 * to evolution-research-statistics.validatedRegimeEvidence when present.
 * Before that lands, frozen evidence cannot be certified here, so it stays
 * unknown (never certified, never a long-term advantage claim); legacy rows
 * without evidence also stay unknown with their historical regime label.
 */
function validateRegimeEvidence(evidence, regime, tradeDate) {
  if (typeof statisticsModule.validatedRegimeEvidence === 'function')
    return statisticsModule.validatedRegimeEvidence(evidence, { regime, tradeDate });
  return { status: 'unknown', regime: regime || 'unknown',
    basis: 'same-day-shanghai-index-change-direction', indexCode: '000001',
    evidenceHash: null, environmentCertified: false, longTermAdvantageClaim: false,
    reason: evidence == null ? 'legacy-event-without-frozen-regime-evidence'
      : 'regime-evidence-validator-pending-1078' };
}
function regimeEvidenceSummary(candidates, regime) {
  let frozen = 0, unknown = 0, conflict = 0;
  for (const c of candidates) {
    if (c.evidenceConflict) { conflict++; continue; }
    const v = validateRegimeEvidence(c.regimeEvidence ?? null, regime, c.signalDate);
    if (v.status === 'identity-conflict') conflict++;
    else if (v.status === 'observed-unverified' || v.evidenceHash) frozen++;
    else unknown++;
  }
  return { status: conflict ? 'identity-conflict' : !frozen ? 'unknown'
      : frozen === candidates.length ? 'frozen' : 'partial',
    basis: 'same-day-shanghai-index-change-direction', indexCode: '000001',
    frozenSamples: frozen, unknownSamples: unknown, conflictSamples: conflict,
    environmentCertified: false, longTermAdvantageClaim: false,
    qualification: conflict ? 'regime 证据身份冲突：结论 fail-closed，不进入排名'
      : !frozen ? '历史无冻结 regime 证据：环境未知，不得冒充已认证市场环境'
      : 'regime 仅为同日上证涨跌方向分组，未认证为市场环境' };
}
/**
 * Environment coverage across comparable groups (same provider/horizon/cost/
 * scope/versions, differing regime), #1078口径: delegate when available.
 */
function environmentCoverageFor(commonGroups, group) {
  if (typeof statisticsModule.environmentCoverage === 'function')
    return statisticsModule.environmentCoverage(commonGroups, group);
  const comparable = commonGroups.filter(g => g.provider === group.provider && g.horizon === group.horizon &&
    g.costFingerprint === group.costFingerprint && g.scopeFingerprint === group.scopeFingerprint &&
    JSON.stringify(g.versions) === JSON.stringify(group.versions));
  const byRegime = new Map();
  for (const g of comparable) {
    const cur = byRegime.get(g.regime) || { regime: g.regime, commonSamples: 0, dates: new Set(), groups: 0 };
    cur.commonSamples += g.rows.length; cur.groups++;
    for (const r of g.rows) cur.dates.add(r.signalDate);
    byRegime.set(g.regime, cur);
  }
  const coveredRegimes = [...byRegime.values()].sort((a, b) => a.regime.localeCompare(b.regime))
    .map(({ dates, ...rest }) => ({ ...rest, commonDates: dates.size }));
  const known = coveredRegimes.filter(x => x.regime !== 'unknown');
  const basisKnown = known.length > 0 && known.every(x => REGIME_UNIVERSE.includes(x.regime));
  const singleEnvironment = known.length === 1;
  return { schemaVersion: 1, basis: basisKnown ? 'same-day-shanghai-index-change-direction' : 'unknown',
    regimeUniverse: basisKnown ? [...REGIME_UNIVERSE] : null, coveredRegimes,
    coveredKnownRegimeCount: known.length,
    uncoveredRegimes: basisKnown ? REGIME_UNIVERSE.filter(r => !byRegime.has(r)) : null,
    unknownRegimeSamples: byRegime.get('unknown')?.commonSamples || 0, singleEnvironment,
    rankingScope: !known.length ? 'unknown-environment' : singleEnvironment ? 'single-environment-only' : 'multi-environment-descriptive',
    applicabilityBeyondCovered: 'unknown', environmentCertified: false, longTermAdvantageClaim: false,
    qualification: !known.length ? '环境未知：不得形成排名或长期优势结论'
      : singleEnvironment ? `排名仅适用于已覆盖的单一环境（${known[0].regime}，同日上证涨跌方向分组）；单一行情不得冒充长期优势，未覆盖环境适用性未知`
      : '排名仅为已覆盖环境内的描述性比较；未覆盖环境适用性未知，不得冒充长期优势' };
}
const signOf = x => !finite(x) ? null : x > 0 ? 'positive' : x < 0 ? 'negative' : 'flat';
/**
 * Cross-horizon consistency of the SAME system/regime/versions across the
 * original horizon set. Sign contradiction does not change any threshold and
 * does not delete a horizon conclusion; it limits every affected conclusion
 * to its own horizon (consumed by rankConclusions / gateCompetitionRanking).
 */
function crossHorizonConsistency(conclusions = []) {
  const byKey = new Map();
  for (const c of Array.isArray(conclusions) ? conclusions : []) {
    if (!c || c.status !== 'active' || !finite(c.meanNetReturnPct) || !HORIZONS.includes(c.horizon)) continue;
    const key = JSON.stringify([c.system ?? null, c.regime ?? 'unknown', c.versions ?? null]);
    if (!byKey.has(key)) byKey.set(key, { system: c.system ?? null, regime: c.regime ?? 'unknown',
      versions: c.versions ?? null, byHorizon: new Map() });
    const entry = byKey.get(key);
    if (!entry.byHorizon.has(c.horizon)) entry.byHorizon.set(c.horizon, []);
    entry.byHorizon.get(c.horizon).push(c);
  }
  return [...byKey.values()].map(entry => {
    const horizons = [...entry.byHorizon.entries()].sort((a, b) => a[0] - b[0]).map(([horizon, cs]) => ({
      horizon, conclusionIds: cs.map(c => c.id),
      meanNetReturnPct: cs.length === 1 ? cs[0].meanNetReturnPct : null,
      sign: cs.length === 1 ? signOf(cs[0].meanNetReturnPct) : 'conflicting-duplicates' }));
    const signs = new Set(horizons.map(h => h.sign));
    const contradictory = signs.has('positive') && signs.has('negative');
    const status = horizons.length < 2 ? 'single-horizon-only'
      : contradictory ? 'cross-horizon-contradictory'
      : signs.has('conflicting-duplicates') ? 'unknown'
      : signs.size === 1 ? `consistent-${[...signs][0]}` : 'consistent-non-contradictory';
    return { system: entry.system, regime: entry.regime, versions: entry.versions, horizons, status,
      conclusionScope: status === 'cross-horizon-contradictory' || status === 'single-horizon-only'
        ? 'single-horizon-only' : 'covered-horizons-descriptive',
      qualification: status === 'cross-horizon-contradictory'
        ? '跨期限方向矛盾：结论仅限各期限分别成立，不得合并为跨期限优势；不改任何正式阈值'
        : status === 'single-horizon-only' ? '仅单一期限有结论：不得外推为跨期限结论'
        : status === 'unknown' ? '同期限重复结论冲突：跨期限一致性未知'
        : '已覆盖期限方向不矛盾（描述性）；未覆盖期限适用性未知' };
  }).sort((a, b) => String(a.system).localeCompare(String(b.system)) || a.regime.localeCompare(b.regime));
}
function annotateConsistency(conclusions, consistency) {
  const byConclusion = new Map();
  for (const entry of consistency) for (const h of entry.horizons)
    for (const id of h.conclusionIds) byConclusion.set(id, entry);
  return conclusions.map(c => {
    const entry = byConclusion.get(c.id);
    if (!entry) return { ...c, crossHorizon: { status: 'unknown', conclusionScope: 'single-horizon-only',
      qualification: '无可比跨期限结论：结论仅限本期限' } };
    return { ...c, crossHorizon: { status: entry.status, conclusionScope: entry.conclusionScope,
      qualification: entry.qualification,
      horizons: entry.horizons.map(h => ({ horizon: h.horizon, meanNetReturnPct: h.meanNetReturnPct, sign: h.sign })) } };
  });
}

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
  const conclusions = [], family = [];
  const groups = common.groups.map(group => {
    const enriched = group.rows.map(r => {
      const e = enrichment.get(JSON.stringify([r.symbol, r.signalDate, group.provider, group.scopeFingerprint, horizon]));
      return { ...r, scores: e?.scores || {}, weather: e && e.weathers.size === 1 && WEATHERS.includes([...e.weathers][0]) ? [...e.weathers][0] : 'unknown',
        regimeEvidence: e && e.evidences.size === 1 ? [...e.evidences.values()][0] : null,
        evidenceConflict: !!e && e.evidences.size > 1 };
    });
    const inputIds = enriched.flatMap(r => (r.evidence || []).filter(Boolean));
    const inputFingerprint = hash([group.id, horizon, enriched.map(r => [r.symbol, r.signalDate, r.netReturnPct, r.benchmarkReturnPct, r.verdicts])]);
    const dates = [...new Set(enriched.map(r => r.signalDate))].sort();
    const regimeEvidence = group.regimeEvidence && typeof group.regimeEvidence === 'object'
      ? group.regimeEvidence : regimeEvidenceSummary(enriched, group.regime);
    const environmentCoverage = group.environmentCoverage && typeof group.environmentCoverage === 'object'
      ? group.environmentCoverage : environmentCoverageFor(common.groups, group);
    const splitDate = dates.length >= 2 ? dates[Math.floor(dates.length / 2)] : null;
    const systems = SYSTEMS.map(system => {
      // 1) Time window: recent vs prior, split by signal date (never outcome).
      const prior = splitDate ? enriched.filter(r => r.signalDate < splitDate) : [];
      const recent = splitDate ? enriched.filter(r => r.signalDate >= splitDate) : [];
      const priorS = stratum(prior, system, minStratum), recentS = stratum(recent, system, minStratum);
      const timeKnown = priorS.status === 'descriptive-only' && recentS.status === 'descriptive-only';
      const timeDiff = timeKnown
        ? differenceWithUncertainty(windowValues(prior, system), windowValues(recent, system), horizon - 1)
        : { differencePct: null, standardErrorPct: null, ci95Pct: null, conclusive: false, pValue: null };
      const timeWindow = { splitDate, prior: priorS, recent: recentS, ...timeDiff,
        status: !timeKnown ? 'unknown' : timeDiff.conclusive
          ? (timeDiff.differencePct < 0 ? 'degraded' : 'improved') : 'inconclusive',
        reason: !timeKnown ? '近期或前期样本不足，退化未知'
          : timeDiff.conclusive ? null : '差异区间包含零，不支持退化或改善结论（保留不支持优化的结果）' };
      if (timeKnown && finite(timeDiff.pValue)) family.push({ pValue: timeDiff.pValue,
        apply: (adj, ok, m) => { timeWindow.adjustedPValue = adj; timeWindow.familySize = m;
          timeWindow.multipleComparisonBasis = 'holm-across-systems-groups-time-and-benchmark-tests';
          if (timeWindow.conclusive && !ok) { timeWindow.conclusive = false;
            timeWindow.status = 'inconclusive';
            timeWindow.reason = '未校正区间不含零，但 Holm 多重比较校正后不支持退化或改善结论（保留不支持优化的结果）'; } } });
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
        monotonicityBasis: 'descriptive-observed-bands-only; no uncertainty claim, missing bands not interpolated',
        observedBandCount: bandMeans.length,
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
      // Same estimator as everywhere: per-window mean excess, equal-window
      // mean, HAC SE over overlapping windows. Per-row excess would weight
      // crowded windows more and understate SE via within-window correlation.
      const excessWindows = new Map();
      for (const r of matched) { const k = r.entryDate + '/' + r.exitDate;
        if (!excessWindows.has(k)) excessWindows.set(k, []);
        excessWindows.get(k).push(r.netReturnPct - r.benchmarkReturnPct); }
      const excessValues = [...excessWindows.entries()]
        .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,v])=>mean(v));
      const coverage = selected.length ? matched.length / selected.length : null;
      const benchKnown = matched.length >= minStratum && excessValues.length >= 2;
      const unc = benchKnown ? meanWithUncertainty(excessValues, horizon - 1)
        : { mean: null, standardErrorPct: null, ci95Pct: null, pValue: null, conclusive: false };
      const benchmark = { selected: selected.length, matched: matched.length, coverage,
        matchedWindows: excessValues.length, effectiveWindows: excessValues.length,
        excessMeanPct: unc.mean, standardErrorPct: unc.standardErrorPct, ci95Pct: unc.ci95Pct,
        pValue: unc.pValue, conclusive: !!unc.conclusive && coverage === 1,
        estimator: 'equal-window-mean-of-window-mean-excess; rejected holds cash, benchmark on matched selected only',
        status: benchKnown ? 'descriptive-only' : 'unknown',
        reason: !benchKnown ? (selected.length && !matched.length
            ? '无同窗 benchmark，超额未知' : 'benchmark 匹配样本或独立窗口不足，超额未知')
          : coverage < 1 ? 'benchmark 部分覆盖：超额仅描述已匹配子集，缺失非随机时存在选择偏差，不作确定性结论' : null };
      if (benchKnown && finite(unc.pValue)) family.push({ pValue: unc.pValue,
        apply: (adj, ok, m) => { benchmark.adjustedPValue = adj; benchmark.familySize = m;
          benchmark.multipleComparisonBasis = 'holm-across-systems-groups-time-and-benchmark-tests';
          if (benchmark.conclusive && !ok) { benchmark.conclusive = false;
            benchmark.reason = '未校正区间不含零，但 Holm 多重比较校正后不支持超额确定性结论'; } } });
      const overall = evaluate(enriched, system);
      const conclusion = {
        id: conclusionId([group.id, system, horizon, inputFingerprint]),
        kind: 'stratified-evaluation', system, horizon, groupId: group.id, regime: group.regime,
        versions: group.versions, inputIds, inputFingerprint,
        meanNetReturnPct: overall.meanNetReturnPct, commonSamples: enriched.length,
        timeWindowStatus: timeWindow.status, scoreStatus: score.status,
        weatherStatus: weather.status, benchmarkStatus: benchmark.status,
        signalDateRange: dates.length ? [dates[0], dates.at(-1)] : null,
        regimeEvidenceStatus: regimeEvidence.status,
        environmentScope: environmentCoverage.rankingScope,
        environmentQualification: environmentCoverage.qualification,
        verificationStatus: 'unverified', status: 'active', producer: PRODUCER,
        // Inputs are only verifiable once every outcome was known; a receipt
        // dated before that cannot have verified this conclusion.
        inputKnownAt: enriched.length ? Math.max(...enriched.map(r => r.outcomeKnownAt || 0)) : null,
        promotionEligible: false,
      };
      conclusion.resultFingerprint = resultFingerprintOf(conclusion);
      conclusions.push(conclusion);
      return { system, overall, timeWindow, score, weather, benchmark, conclusionId: conclusion.id };
    });
    return { id: group.id, regime: group.regime, versions: group.versions, horizon,
      commonSamples: enriched.length, inputFingerprint, regimeEvidence, environmentCoverage, systems };
  });
  const familySize = holmAdjust(family);
  for (const c of conclusions) { const g = groups.find(x => x.id === c.groupId);
    const sysEntry = g?.systems.find(x => x.system === c.system);
    if (sysEntry) c.timeWindowStatus = sysEntry.timeWindow.status; }
  const consistency = crossHorizonConsistency(conclusions);
  const verified = annotateConsistency(applyVerifications(conclusions, verifications, asOf), consistency);
  return report({ status: groups.length ? 'research-only' : 'not-evaluated', asOf, horizon, minStratum,
    groups, conclusions: verified, crossHorizonConsistency: consistency, exclusions: common.exclusions,
    ranking: rankConclusions(verified, { verifications, asOf }), familySize,
    reason: groups.length ? null : '四策略缺少同版本、时点、成本、环境及已成熟可核验的共同样本',
    limitations: ['同一评价函数四维分层均为描述性研究投影，不改正式策略/权重/阈值',
      '样本不足、无 benchmark、分数或环境未知时保持 unknown，不造结论；不支持优化的结果原样保留',
      '未独立验证的结论不进入排名、不晋级；排名不触发生产调权'] });
}

/**
 * Multi-horizon x regime replay matrix: the SAME stratifiedEvaluation (hence
 * the original commonCohorts gate and estimator) run per original horizon,
 * indexed as horizon x regime x system cells. Cross-horizon consistency and
 * environment coverage qualify every conclusion; a single covered regime or
 * a contradictory horizon set limits the conclusion scope instead of being
 * read as a long-term / cross-horizon advantage. No horizon is added or
 * removed from the original set, and no future data is used: each horizon
 * only sees rows already mature and known by asOf (commonCohorts gate).
 */
function multiHorizonRegimeEvaluation(rows, { asOf = Date.now(), horizons = HORIZONS,
  minStratum = DEFAULT_MIN_STRATUM, verifications = [] } = {}) {
  if (!Array.isArray(horizons) || !horizons.length ||
      horizons.some(h => !HORIZONS.includes(h))) throw Error('多期限集合无效（原集合 1/5/20/60）');
  const orderedHorizons = [...new Set(horizons)].sort((a, b) => a - b);
  const byHorizon = {}, matrix = [], allConclusions = [];
  for (const horizon of orderedHorizons) {
    const result = stratifiedEvaluation(rows, { asOf, horizon, minStratum, verifications });
    byHorizon[horizon] = result;
    allConclusions.push(...result.conclusions);
    for (const group of result.groups) for (const sys of group.systems) {
      const conclusion = result.conclusions.find(c => c.id === sys.conclusionId);
      matrix.push({ horizon, regime: group.regime, system: sys.system, groupId: group.id,
        commonSamples: group.commonSamples, meanNetReturnPct: sys.overall.meanNetReturnPct,
        conclusionId: sys.conclusionId, regimeEvidenceStatus: group.regimeEvidence.status,
        environmentScope: group.environmentCoverage.rankingScope,
        singleEnvironment: group.environmentCoverage.singleEnvironment,
        qualification: group.environmentCoverage.qualification,
        verificationStatus: conclusion?.verificationStatus ?? 'unverified' });
    }
  }
  const consistency = crossHorizonConsistency(allConclusions);
  const conclusions = annotateConsistency(allConclusions, consistency);
  const cellQualification = new Map(conclusions.map(c => [c.id, c.crossHorizon]));
  for (const cell of matrix) cell.crossHorizon = cellQualification.get(cell.conclusionId) || null;
  return report({ kind: 'dtl-multi-horizon-regime', status: matrix.length ? 'research-only' : 'not-evaluated',
    asOf, horizons: orderedHorizons, minStratum, matrix, byHorizon, conclusions,
    crossHorizonConsistency: consistency, ranking: rankConclusions(conclusions, { verifications, asOf }),
    multipleComparisonScope: 'holm-within-each-horizon-family; cross-horizon claims remain scope-limited, not pooled',
    reason: matrix.length ? null : '各期限均无同版本、时点、成本、环境及已成熟可核验的共同样本',
    limitations: ['多期限×regime 矩阵为描述性研究投影；单一环境结论不得冒充长期优势，未覆盖环境/期限适用性未知',
      '跨期限方向矛盾只限定结论范围，不改正式策略/权重/阈值，不删除任一期限结论',
      '历史无冻结 regime 证据保持 unknown；证据身份冲突 fail-closed 不进入排名',
      '未独立验证的结论不进入排名、不晋级'] });
}

/**
 * Independent verification receipts. A receipt is only trusted when it binds
 * the exact conclusion id AND its input fingerprint (the id itself hashes
 * group/system/horizon/fingerprint), names a verifier distinct from the
 * producer, carries a method, and is dated sanely: after the conclusion's
 * inputs were known and not after the review asOf. Self-reported receipts
 * that merely name a group/system, a wrong fingerprint/horizon, the producer
 * as its own verifier, or an impossible clock verify nothing. Conflicting
 * duplicate receipts for one conclusion fail closed; identical duplicates
 * are idempotent. Anything else leaves the conclusion unverified.
 */
/** Fingerprint of the RESULT a receipt claims to have verified. Binding only
 * inputs lets a tampered mean ride on a genuine receipt; binding the result
 * makes any post-verification edit detectable at consumption. */
function resultFingerprintOf(c) {
  return hash(['dtl-conclusion-result-v1', c.id ?? null, c.inputFingerprint ?? null,
    c.system ?? null, c.horizon ?? null, c.meanNetReturnPct ?? null,
    c.commonSamples ?? null, c.signalDateRange ?? null]);
}
const validLabel = x => typeof x === 'string' && x.trim() === x && x.length > 0 && x.length <= 256 &&
  !/[\x00-\x1f\x7f]/.test(x);
function receiptIndex(verifications, asOf) {
  const receipts = new Map(), conflicting = new Set();
  for (const v of Array.isArray(verifications) ? verifications : []) {
    if (!v || !validLabel(v.conclusionId) || !fingerprint(v.inputFingerprint) ||
        (v.horizon !== undefined && !HORIZONS.includes(v.horizon)) ||
        (v.resultFingerprint !== undefined && !fingerprint(v.resultFingerprint)) ||
        !validLabel(v.verifier) || !validLabel(v.method) ||
        !Number.isSafeInteger(v.verifiedAt) || v.verifiedAt <= 0 ||
        !Number.isSafeInteger(asOf) || v.verifiedAt > asOf) continue;
    const prior = receipts.get(v.conclusionId);
    const identity = r => JSON.stringify([r.conclusionId, r.inputFingerprint, r.horizon ?? null,
      r.producer ?? null, r.verifier, r.method, r.verifiedAt, r.resultFingerprint ?? null]);
    if (prior && identity(prior) !== identity(v)) conflicting.add(v.conclusionId);
    else receipts.set(v.conclusionId, v);
  }
  for (const id of conflicting) receipts.delete(id);
  return receipts;
}
function receiptVerifies(receipt, conclusion, { requireHorizon = false } = {}) {
  if (!receipt || !conclusion || conclusion.status !== 'active') return false;
  const producer = conclusion.producer || PRODUCER;
  return receipt.conclusionId === conclusion.id &&
    receipt.inputFingerprint === conclusion.inputFingerprint &&
    (requireHorizon ? receipt.horizon === conclusion.horizon
      : receipt.horizon === undefined || receipt.horizon === conclusion.horizon) &&
    receipt.verifier !== producer && receipt.verifier !== PRODUCER &&
    (receipt.producer === undefined || receipt.producer === producer) &&
    (receipt.resultFingerprint === undefined ||
      receipt.resultFingerprint === resultFingerprintOf(conclusion)) &&
    (conclusion.resultFingerprint === undefined ||
      conclusion.resultFingerprint === resultFingerprintOf(conclusion)) &&
    (!Number.isSafeInteger(conclusion.inputKnownAt) || receipt.verifiedAt >= conclusion.inputKnownAt);
}
function applyVerifications(conclusions, verifications = [], asOf = Date.now()) {
  const receipts = receiptIndex(verifications, asOf);
  return conclusions.map(c => {
    const v = receipts.get(c.id);
    const ok = receiptVerifies(v, c);
    return { ...c, verificationStatus: ok ? 'independently-verified' : 'unverified',
      verification: ok ? { conclusionId: c.id, inputFingerprint: c.inputFingerprint, horizon: c.horizon ?? null,
        producer: c.producer || PRODUCER, verifier: v.verifier, method: v.method, verifiedAt: v.verifiedAt,
        resultFingerprint: resultFingerprintOf(c) } : null,
      promotionEligible: false };
  });
}

/**
 * Ranking consumption, fail-closed: only active, independently verified
 * conclusions with a finite metric are ranked. Everything else is listed as
 * excluded with its reason and rank null. Ranking never promotes.
 */
function embeddedVerificationOk(c) {
  const v = c.verification;
  return !!v && c.verificationStatus === 'independently-verified' &&
    v.conclusionId === c.id && v.inputFingerprint === c.inputFingerprint &&
    (v.horizon === undefined || v.horizon === null || v.horizon === c.horizon) &&
    validLabel(v.verifier) && validLabel(v.method) &&
    v.verifier !== (c.producer || PRODUCER) && v.verifier !== PRODUCER &&
    Number.isSafeInteger(v.verifiedAt) && v.verifiedAt > 0 &&
    (!Number.isSafeInteger(c.inputKnownAt) || v.verifiedAt >= c.inputKnownAt) &&
    v.resultFingerprint === resultFingerprintOf(c) &&
    (c.resultFingerprint === undefined || c.resultFingerprint === resultFingerprintOf(c));
}
function rankConclusions(conclusions = [], { verifications = null, asOf = Date.now() } = {}) {
  // Fail-closed against self-report: a bare verificationStatus string never
  // ranks. Either receipts are re-checked here, or the embedded verification
  // must bind id+fingerprint+horizon+result fingerprint consistently.
  const receipts = Array.isArray(verifications) ? receiptIndex(verifications, asOf) : null;
  const seen = new Map(), conflicting = new Set();
  for (const c of Array.isArray(conclusions) ? conclusions : []) {
    if (!c || typeof c.id !== 'string') continue;
    const prior = seen.get(c.id);
    if (prior && JSON.stringify(prior) !== JSON.stringify(c)) conflicting.add(c.id);
    else seen.set(c.id, c);
  }
  const eligible = [], excluded = [];
  for (const c of seen.values()) {
    const verified = receipts ? receiptVerifies(receipts.get(c.id), c) : embeddedVerificationOk(c);
    const reason = conflicting.has(c.id) ? '同 id 结论内容冲突，不进入排名（fail-closed）'
      : c.status !== 'active' ? `结论已${c.status === 'withdrawn' ? '撤回' : '隔离'}`
      : c.regimeEvidenceStatus === 'identity-conflict' ? 'regime 证据身份冲突，不进入排名（fail-closed）'
      : !verified ? '未独立验证（自报状态不算数，须可复核回执绑定结论与结果指纹），不进入排名'
      : !finite(c.meanNetReturnPct) ? '指标未知，不进入排名' : null;
    if (reason) excluded.push({ conclusionId: c.id, system: c.system ?? null, rank: null, reason });
    else eligible.push(c);
  }
  const ordered = eligible.slice().sort((a, b) => b.meanNetReturnPct - a.meanNetReturnPct || String(a.id).localeCompare(String(b.id)));
  const ranked = ordered.map(c => ({ conclusionId: c.id, system: c.system ?? null,
    horizon: c.horizon ?? null, regime: c.regime ?? 'unknown',
    environmentScope: c.environmentScope ?? 'unknown-environment',
    environmentQualification: c.environmentQualification ?? '环境覆盖未知：不得冒充长期优势',
    crossHorizonStatus: c.crossHorizon?.status ?? 'unknown',
    conclusionScope: c.crossHorizon?.conclusionScope ?? 'single-horizon-only',
    crossHorizonQualification: c.crossHorizon?.qualification ?? '无可比跨期限结论：结论仅限本期限',
    meanNetReturnPct: c.meanNetReturnPct,
    rank: 1 + ordered.filter(x => x.meanNetReturnPct > c.meanNetReturnPct).length,
    verificationStatus: 'independently-verified', promotionEligible: false }));
  return { status: ranked.length ? 'descriptive-only' : 'not-evaluated',
    criterion: 'verified-common-window-mean-net-return', ranked, excluded, autoPromotion: false,
    qualification: ranked.some(r => r.crossHorizonStatus === 'cross-horizon-contradictory')
        ? '含跨期限方向矛盾结论：排名仅限各期限/已覆盖环境分别成立，不得合并为跨期限或长期优势'
        : ranked.some(r => r.environmentScope === 'single-environment-only')
        ? '含单一环境结论：排名仅适用于已覆盖环境，不得冒充长期优势' : null,
    reason: ranked.length ? null : '无独立验证通过的结论，排名为空（fail-closed）' };
}

/**
 * Gate the ORIGINAL strategyCompetition ranking. A descriptive rank is
 * restored ONLY by a trusted receipt bound to the exact conclusion
 * (conclusionId + inputFingerprint + horizon) that produced this
 * group/system/horizon cell, verified by someone other than the producer
 * at a sane time. The caller must supply those conclusion records (the
 * stratifiedEvaluation conclusions for the same rows/horizon); without
 * them, or with only a self-reported groupId+system receipt, the rank
 * stays withheld (fail-closed). While withheld, descriptiveRank is also
 * withheld (null, explicitly labelled) so the rank cannot leak through a
 * side field; the underlying descriptive metrics are preserved.
 */
function gateCompetitionRanking(competition, verifications = [], asOf = Date.now(), consistency = [], conclusions = []) {
  if (!competition || !Array.isArray(competition.groups)) return competition;
  const receipts = receiptIndex(verifications, asOf);
  // Index conclusion records by id; conflicting duplicates fail closed.
  const byId = new Map(), conflicting = new Set();
  for (const c of Array.isArray(conclusions) ? conclusions : []) {
    if (!c || !validLabel(c.id)) continue;
    const prior = byId.get(c.id);
    if (prior && JSON.stringify([prior.groupId, prior.system, prior.horizon, prior.inputFingerprint,
        prior.producer || PRODUCER, prior.status]) !==
      JSON.stringify([c.groupId, c.system, c.horizon, c.inputFingerprint, c.producer || PRODUCER, c.status]))
      conflicting.add(c.id);
    else byId.set(c.id, c);
  }
  for (const id of conflicting) byId.delete(id);
  const groups = competition.groups.map(group => ({
    ...group,
    systems: (group.systems || []).map(s => {
      const candidates = [...byId.values()].filter(c => c.groupId === group.id &&
        c.system === s.system && c.horizon === group.horizon);
      const conclusion = candidates.length === 1 ? candidates[0] : null;
      const receipt = conclusion ? receipts.get(conclusion.id) : null;
      const meanMatches = !!conclusion && finite(s.meanNetReturnPct) &&
        finite(conclusion.meanNetReturnPct) &&
        Math.abs(s.meanNetReturnPct - conclusion.meanNetReturnPct) <= 1e-9;
      const verified = receiptVerifies(receipt, conclusion, { requireHorizon: true }) &&
        conclusion.regimeEvidenceStatus !== 'identity-conflict' && meanMatches;
      const hasRank = s.rank !== null && s.rank !== undefined;
      const restored = verified && hasRank;
      const cross = (Array.isArray(consistency) ? consistency : []).find(e => e.system === s.system &&
        e.regime === (group.regime ?? 'unknown') &&
        JSON.stringify(e.versions ?? null) === JSON.stringify(group.versions ?? null));
      return { ...s,
        crossHorizonStatus: cross?.status ?? 'unknown',
        conclusionScope: cross?.conclusionScope ?? 'single-horizon-only',
        rankQualification: [group.environmentCoverage?.qualification,
          cross?.qualification || '无可比跨期限结论：排名仅限本期限'].filter(Boolean).join('；'),
        conclusionId: conclusion?.id ?? null,
        inputFingerprint: conclusion?.inputFingerprint ?? null,
        horizon: group.horizon ?? null,
        producer: conclusion?.producer || PRODUCER,
        verificationStatus: verified ? 'independently-verified' : 'unverified',
        verification: verified ? { conclusionId: conclusion.id, inputFingerprint: conclusion.inputFingerprint,
          horizon: conclusion.horizon, producer: conclusion.producer || PRODUCER,
          verifier: receipt.verifier, method: receipt.method, verifiedAt: receipt.verifiedAt } : null,
        descriptiveRank: restored ? s.rank : null,
        descriptiveRankStatus: restored ? 'verified-descriptive'
          : !hasRank ? 'unknown-insufficient-samples-or-environment' : 'withheld-unverified',
        rank: restored ? s.rank : null,
        rankWithheld: !restored,
        rankWithheldReason: restored ? null
          : !hasRank ? '样本或环境不足，原排名本就未知'
          : candidates.length > 1 ? '同组/体系/期限存在多个结论记录，绑定不唯一，排名 withheld（fail-closed）'
          : !conclusion ? '无对应结论记录可绑定回执（conclusionId+inputFingerprint+horizon），排名 withheld（fail-closed），描述性指标保留'
          : conclusion.regimeEvidenceStatus === 'identity-conflict' ? 'regime 证据身份冲突，排名 withheld（fail-closed）'
          : !meanMatches ? '结论指标与原 competition 指标不一致（结果被改动或已过期），排名 withheld（fail-closed）'
          : '无可信独立验证回执（须绑定 conclusionId+inputFingerprint+horizon、verifier≠producer、verifiedAt 合理），排名 withheld（fail-closed），描述性指标保留',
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
  if (!Array.isArray(affectedInputIds) || affectedInputIds.some(x => typeof x !== 'string' || !x) ||
      !Array.isArray(affectedInputFingerprints) || affectedInputFingerprints.some(x => !fingerprint(x)))
    throw Error('修正受影响输入身份无效');
  if (newInputFingerprint !== null && !fingerprint(newInputFingerprint)) throw Error('修正后输入指纹无效');
  if (correctedAt !== null && (!Number.isSafeInteger(correctedAt) || correctedAt <= 0)) throw Error('修正时间无效');
  const ids = conclusions.map(c => c?.id);
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length)
    throw Error('结论集合存在缺失或重复 id，枚举不可信（fail-closed）');
  const badIds = new Set(affectedInputIds), badPrints = new Set(affectedInputFingerprints);
  const byId = new Map(conclusions.map(c => [c.id, c]));
  const affected = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of conclusions) {
      if (affected.has(c.id) || c.status === 'withdrawn') continue;
      const direct = (c.inputIds || []).some(id => badIds.has(id)) || badPrints.has(c.inputFingerprint);
      // A replacement superseding an affected conclusion inherits its taint
      // even without an explicit dependsOn edge.
      const transitive = (c.dependsOn || []).some(id => affected.has(id)) ||
        (c.supersedes && affected.has(c.supersedes));
      if (direct || transitive) { affected.add(c.id); grew = true; }
    }
  }
  // Topological order: dependencies before dependents (bounded, cycle-safe).
  const alreadyWithdrawnAffected = conclusions.filter(c => c.status === 'withdrawn' &&
    ((c.inputIds || []).some(id => badIds.has(id)) || badPrints.has(c.inputFingerprint)))
    .map(c => c.id);
  const ordered = [], seen = new Set(), cycleIds = new Set();
  const visit = (id, stack) => {
    if (stack.has(id)) { for (const x of stack) cycleIds.add(x); return; }
    if (seen.has(id)) return;
    stack.add(id);
    const deps = [...(byId.get(id)?.dependsOn || []),
      ...(byId.get(id)?.supersedes ? [byId.get(id).supersedes] : [])];
    for (const dep of deps) if (affected.has(dep)) visit(dep, stack);
    stack.delete(id); seen.add(id); ordered.push(byId.get(id));
  };
  for (const id of affected) visit(id, new Set());
  const steps = ordered.map(c => ({
    conclusionId: c.id, system: c.system ?? null, kind,
    horizon: c.horizon ?? null, regime: c.regime ?? 'unknown',
    signalDateRange: c.signalDateRange ?? null,
    action: 'isolate-withdraw-and-rerun',
    idempotencyKey: hash(['dtl-correction-rerun-v1', correctionId, c.id, newInputFingerprint]),
    dependsOn: [...(c.dependsOn || []), ...(c.supersedes ? [c.supersedes] : [])].filter(id => affected.has(id)),
    supersededInputFingerprint: c.inputFingerprint ?? null,
    newInputFingerprint,
  }));
  return report({ status: cycleIds.size ? 'rerun-planned-with-dependency-cycle'
      : steps.length ? 'rerun-planned' : 'no-affected-conclusions',
    dependencyCycleConclusionIds: [...cycleIds].sort(),
    alreadyWithdrawnAffectedIds: alreadyWithdrawnAffected,
    enumerationBasis: 'direct inputIds/inputFingerprint + transitive dependsOn/supersedes closure',
    reason: !affectedInputIds.length && !affectedInputFingerprints.length
      ? '修正未指明受影响输入，未枚举任何结论（不猜测影响范围）' : reason,
    correctionId, kind, correctedAt,
    affectedConclusionIds: ordered.map(c => c.id),
    unaffectedCount: conclusions.length - affected.size,
    steps,
    limitations: ['受影响结论先隔离/撤回再沿原增量机制补跑；未受影响结论不重算',
      '补跑结果仍须独立验证后才可进入排名，不自动晋级'] });
}

/**
 * Ordered consumption of recovered conclusions after correction/rerun.
 * Active conclusions are consumed in deterministic time -> horizon -> regime
 * -> system order (never outcome order), each carrying its environment and
 * cross-horizon qualification. Withdrawn conclusions without an active
 * superseding replacement stay pending (corrected inputs not ready / not yet
 * rerun) and are never consumed as if recovered. Pure and idempotent:
 * re-consuming the same state yields the identical order and qualifications;
 * conflicting duplicate ids fail closed into excluded.
 */
function consumeRecoveredConclusions(conclusions = []) {
  const byId = new Map(), conflicting = new Set();
  for (const c of Array.isArray(conclusions) ? conclusions : []) {
    if (!c || typeof c.id !== 'string') continue;
    const prior = byId.get(c.id);
    if (prior && JSON.stringify(prior) !== JSON.stringify(c)) conflicting.add(c.id);
    else byId.set(c.id, c);
  }
  const usable = [...byId.values()].filter(c => !conflicting.has(c.id));
  const superseded = new Set(usable.filter(c => c.status === 'active' && c.supersedes).map(c => c.supersedes));
  const consistency = crossHorizonConsistency(usable);
  const annotated = annotateConsistency(usable, consistency);
  const orderKey = c => [c.signalDateRange?.[0] || '', c.horizon ?? Number.MAX_SAFE_INTEGER,
    c.regime ?? 'unknown', c.system ?? '', c.id];
  const consumption = annotated.filter(c => c.status === 'active')
    .sort((a, b) => { const ka = orderKey(a), kb = orderKey(b);
      for (let i = 0; i < ka.length; i++) { if (ka[i] < kb[i]) return -1; if (ka[i] > kb[i]) return 1; } return 0; })
    .map((c, i) => ({ order: i + 1, conclusionId: c.id, system: c.system ?? null,
      horizon: c.horizon ?? null, regime: c.regime ?? 'unknown',
      signalDateRange: c.signalDateRange ?? null, supersedes: c.supersedes ?? null,
      verificationStatus: c.verificationStatus ?? 'unverified',
      environmentScope: c.environmentScope ?? 'unknown-environment',
      environmentQualification: c.environmentQualification ?? '环境覆盖未知：不得冒充长期优势',
      crossHorizonStatus: c.crossHorizon.status, conclusionScope: c.crossHorizon.conclusionScope,
      qualification: c.crossHorizon.qualification, promotionEligible: false }));
  const pending = usable.filter(c => c.status === 'withdrawn' && !superseded.has(c.id))
    .map(c => ({ conclusionId: c.id, system: c.system ?? null, horizon: c.horizon ?? null,
      regime: c.regime ?? 'unknown', signalDateRange: c.signalDateRange ?? null,
      status: 'pending', reason: '修正输入未就绪或尚未补跑：原结论保持撤回，不消费为已恢复' }));
  return { status: consumption.length ? 'descriptive-only' : 'not-evaluated',
    orderBasis: 'signal-time-then-horizon-then-regime-then-system; never outcome order',
    consumption, pending,
    excluded: [...conflicting].sort().map(id => ({ conclusionId: id, reason: '同 id 结论内容冲突，fail-closed 不消费' })),
    crossHorizonConsistency: consistency, autoPromotion: false };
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
  const conclusions = state.conclusions.map(c => ({ ...c }));
  const byId = new Map(conclusions.map(c => [c.id, c]));
  // An applied key is only trusted when its replacement actually exists in
  // state; a self-reported key with no superseding conclusion re-executes
  // instead of falsely skipping (lost-state / forged-key protection).
  const applied = new Set(state.appliedKeys.filter(k =>
    conclusions.some(c => c.rerunIdempotencyKey === k && c.status === 'active')));
  const executed = [], skipped = [], pending = [], invalidReplacements = [];
  const pendingSet = new Set(), doneSet = new Set(), seenSteps = new Set();
  for (const step of plan?.steps || []) {
    if (seenSteps.has(step.conclusionId)) { pending.push(step.conclusionId); pendingSet.add(step.conclusionId); continue; }
    seenSteps.add(step.conclusionId);
    if (applied.has(step.idempotencyKey)) { skipped.push(step.conclusionId); doneSet.add(step.conclusionId); continue; }
    const original = byId.get(step.conclusionId);
    if (!original) { pending.push(step.conclusionId); pendingSet.add(step.conclusionId); continue; }
    // Dependency not yet recovered: defer instead of recomputing on stale inputs.
    if ((step.dependsOn || []).some(d => pendingSet.has(d))) {
      original.status = 'withdrawn'; original.withdrawnByCorrection = plan.correctionId;
      original.verificationStatus = 'unverified'; original.promotionEligible = false;
      pending.push(step.conclusionId); pendingSet.add(step.conclusionId); continue;
    }
    original.status = 'withdrawn';
    original.withdrawnByCorrection = plan.correctionId;
    original.verificationStatus = 'unverified';
    original.promotionEligible = false;
    const replacement = recompute({ ...original }, step);
    if (!replacement) { pending.push(step.conclusionId); pendingSet.add(step.conclusionId); continue; }
    const invalid = typeof replacement.id !== 'string' || !replacement.id ||
      byId.has(replacement.id) ||
      !fingerprint(replacement.inputFingerprint) ||
      (step.newInputFingerprint && replacement.inputFingerprint !== step.newInputFingerprint) ||
      replacement.inputFingerprint === step.supersededInputFingerprint ||
      (replacement.system ?? null) !== (original.system ?? null) ||
      (replacement.horizon ?? null) !== (original.horizon ?? null) ||
      (replacement.meanNetReturnPct !== null && replacement.meanNetReturnPct !== undefined &&
        !finite(replacement.meanNetReturnPct));
    if (invalid) { invalidReplacements.push({ conclusionId: step.conclusionId,
        reason: '补跑结果身份/指纹/体系/期限与计划不一致或仍用旧输入指纹，拒绝消费，保持撤回待重跑' });
      pending.push(step.conclusionId); pendingSet.add(step.conclusionId); continue; }
    const next = { ...replacement, status: 'active', verificationStatus: 'unverified',
      verification: null, promotionEligible: false, supersedes: original.id,
      producer: replacement.producer || original.producer || PRODUCER,
      rerunIdempotencyKey: step.idempotencyKey };
    next.resultFingerprint = resultFingerprintOf(next);
    conclusions.push(next); byId.set(next.id, next);
    applied.add(step.idempotencyKey); executed.push(step.conclusionId); doneSet.add(step.conclusionId);
  }
  const consumption = consumeRecoveredConclusions(conclusions);
  const pendingDetails = pending.map(id => {
    const step = (plan?.steps || []).find(x => x.conclusionId === id);
    const original = byId.get(id);
    return { conclusionId: id, system: step?.system ?? original?.system ?? null,
      horizon: step?.horizon ?? original?.horizon ?? null,
      regime: step?.regime ?? original?.regime ?? 'unknown',
      signalDateRange: step?.signalDateRange ?? original?.signalDateRange ?? null,
      status: 'pending', reason: '修正输入未就绪：保持撤回+pending，等待原积累/补跑，不消费为已恢复' };
  });
  // Recovered conclusions enter ranking ONLY after independent verification;
  // the queue states exactly what a receipt must bind.
  const verificationQueue = conclusions
    .filter(c => c.status === 'active' && c.rerunIdempotencyKey &&
      c.verificationStatus !== 'independently-verified')
    .map(c => ({ conclusionId: c.id, inputFingerprint: c.inputFingerprint,
      horizon: c.horizon ?? null, resultFingerprint: c.resultFingerprint ?? resultFingerprintOf(c),
      producer: c.producer || PRODUCER, supersedes: c.supersedes ?? null,
      requiredReceipt: 'conclusionId+inputFingerprint+horizon+resultFingerprint, verifier!=producer, verifiedAt>=inputKnownAt' }));
  return { state: { conclusions, appliedKeys: [...applied] },
    executed, skippedIdempotent: skipped, pending, pendingDetails, invalidReplacements,
    verificationQueue, consumption,
    ranking: rankConclusions(annotateConsistency(conclusions,
      crossHorizonConsistency(conclusions))) };
}

/**
 * Close the loop: verify recovered conclusions with independent receipts,
 * then re-consume in deterministic order and re-rank. Receipts are re-checked
 * (never the stored status string); unverified replacements stay out of
 * ranking and remain in the verification queue.
 */
function verifyRecoveredConclusions(state, verifications = [], asOf = Date.now()) {
  if (!state || !Array.isArray(state.conclusions)) throw Error('补跑状态无效');
  const conclusions = applyVerifications(state.conclusions, verifications, asOf);
  const annotated = annotateConsistency(conclusions, crossHorizonConsistency(conclusions));
  return { state: { ...state, conclusions },
    consumption: consumeRecoveredConclusions(conclusions),
    ranking: rankConclusions(annotated, { verifications, asOf }),
    verificationQueue: conclusions
      .filter(c => c.status === 'active' && c.rerunIdempotencyKey &&
        c.verificationStatus !== 'independently-verified')
      .map(c => ({ conclusionId: c.id, inputFingerprint: c.inputFingerprint,
        horizon: c.horizon ?? null, resultFingerprint: c.resultFingerprint ?? resultFingerprintOf(c),
        producer: c.producer || PRODUCER, supersedes: c.supersedes ?? null })) };
}

/**
 * Correction-rerun consumption for the original evolution report:
 * plan -> apply (recompute only when the caller/original incremental
 * mechanism supplies it; otherwise affected conclusions stay withdrawn
 * + pending, never consumed as recovered) -> verify with independent
 * receipts -> ordered consumption + verification-gated ranking.
 */
function correctionConsumption(conclusions = [], correction = {},
    { recompute = null, verifications = [], asOf = Date.now() } = {}) {
  const plan = planCorrectionRerun(conclusions, correction);
  const applied = applyCorrectionRerun(
    { conclusions, appliedKeys: [] }, plan,
    typeof recompute === 'function' ? recompute : () => null);
  const verified = verifyRecoveredConclusions(applied.state, verifications, asOf);
  return report({ status: plan.steps.length
      ? (applied.pending.length ? 'correction-pending-rerun' : 'correction-rerun-applied')
      : 'no-affected-conclusions',
    plan, executed: applied.executed, pending: applied.pending,
    pendingDetails: applied.pendingDetails,
    invalidReplacements: applied.invalidReplacements,
    verificationQueue: verified.verificationQueue,
    consumption: verified.consumption, ranking: verified.ranking,
    recomputeSupplied: typeof recompute === 'function',
    limitations: ['未提供原增量重算时受影响结论保持撤回+pending，不消费为已恢复',
      '补跑结果未经独立验证回执不进入排名、不自动晋级'] });
}
module.exports = { correctionConsumption, stratifiedEvaluation, multiHorizonRegimeEvaluation,
  // Exposed for independent numerical verification against external
  // reference implementations; research projections only, no promotion.
  statisticalInternals:{differenceWithUncertainty,meanWithUncertainty,
    holmAdjust,meanVarianceHAC,tPValue,tCritical},
  crossHorizonConsistency, consumeRecoveredConclusions,
  applyVerifications, rankConclusions,
  gateCompetitionRanking, planCorrectionRerun, applyCorrectionRerun, verifyRecoveredConclusions,
  resultFingerprintOf,
  evaluate, SCORE_BANDS, WEATHERS, HORIZONS };
