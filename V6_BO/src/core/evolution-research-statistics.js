'use strict';
/** Research projections only. This module never writes an account, parameter pack or trial ledger. */
const crypto = require('node:crypto');
const { scorecards, decisionReceiptUsable, decisionSignalUsable, decisionInputUsable } = require('./research-workspace-analytics');
const { SYSTEMS } = require('./independent-strategy-attribution');
const { assessGlobalTrialBudget } = require('./factor-global-trial-budget');
const { validateDataset, validateBacktestConfig } = require('./historical-validation');
const { ledgerBacktest } = require('../strategy/research-v2-position-ledger-backtest');
const { universeObservation } = require('./historical-universe');
const { assertUnadjustedExecutionPriceBasis } = require('./historical-execution-price-basis');
const { isTestSample, isLearningTestSample, sampleMatches } = require('./sample-quality.js');
const { isDeepStrictEqual } = require('node:util');
const { digest: evidenceDigest } = require('./research-workspace-store');
const finite = x => typeof x === 'number' && Number.isFinite(x);
// Missing indexed observations must not disappear from sums, sample counts or
// CSCV block boundaries. Prototype values do not constitute supplied evidence.
function denseArray(xs, accepts) {
  if (!Array.isArray(xs)) return false;
  for (let i = 0; i < xs.length; i++) if (!Object.hasOwn(xs, i) || !accepts(xs[i])) return false;
  return true;
}
const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
const stamp = x => Number.isSafeInteger(x) && x >= 0 && x <= 8640000000000000 - 86400000;
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fingerprint = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const mean = xs => { if (!xs.length) return null; const sum = xs.reduce((a, b) => a + b, 0); return finite(sum) ? sum / xs.length : xs.reduce((a, b) => a + b / xs.length, 0); };
const variance = xs => { const m = mean(xs); return xs.length > 1 ? xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1) : null; };
const flags = { researchOnly: true, canTrade: false, canNotify: false, productionWeightsChanged: false, autoPromotion: false };
const report = fields => ({ schemaVersion: 1, ...fields, ...flags });
const unavailable = (reason, extra = {}) => report({ status: 'not-evaluated', reason, ...extra });
// Observation-purpose isolation is separate from the ORIGINAL production paper
// settlement source "V6 模拟成交". Never discard legitimate paper receipts merely
// because their display label contains the Chinese word for simulation.
function testObservation(row) {
  return !!row && (isLearningTestSample(row) || row.simulated === true || row.synthetic === true || row.mock === true || row.sampleSet === 'demo' ||
    ['source', 'sampleSource', 'provider', 'provenance'].some(k => /synthetic|fixture|mock|demo|simulated|教学|测试|(?:^|[-_:/ .])test(?:$|[-_:/ .])/i.test(String(row[k] || ''))) ||
    /^合成验证股票/.test(row.name || ''));
}
// A non-levered long, unadjusted open-to-open paper estimate with nonnegative
// modeled fees cannot lose more than 100% or improve on its gross return.
// No upper-return threshold is invented: source prices still require external review.
const validPaperReturn = x => finite(x) && x >= -100;
const validPaperOutcome = row => row.status === 'paper-estimate' &&
  validPaperReturn(row.netReturnPct) && validPaperReturn(row.priceReturnPct) &&
  row.netReturnPct <= row.priceReturnPct + 1e-8;
const validIdentityLabel = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max &&
  v.trim() === v && !/[\x00-\x1f\x7f]/.test(v);
const costs = ({ feeBps = 8, slippageBps = 10, sellTaxBps = 5 } = {}) => {
  if (![feeBps, slippageBps, sellTaxBps].every(x => finite(x) && x >= 0 && x <= 1000)) throw Error('费用/滑点必须为 0 至 1000 基点的有限数值');
  return { feeBps, slippageBps, sellTaxBps };
};
// Structured exclusion-kind consumer vocabulary: single source of truth is
// the #1069 review-case contract (integration candidate converged the former
// mirror table into this import). New producer kinds must extend that table
// before consumption. Free-text reasons are NEVER guessed into a kind: rows
// without a structured code stay unknown, exactly as in the case contract.
// normalizeExclusion below is only a shape adapter ({kind,status}) over the
// same vocabulary; it must not grow its own kind list.
const { EXCLUSION_KINDS, verifyCaseClassification, CASE_TYPES, MISSED_REASONS } = require('./review-case-contract');
function normalizeExclusion(row) {
  const direct = row?.exclusionKind, nested = row?.exclusion?.kind;
  const structured = [direct, nested].filter(v => v !== undefined && v !== null && v !== '');
  if (structured.length) {
    if (structured.length > 1 && structured[0] !== structured[1])
      return { kind: null, status: 'conflict' };
    const kind = structured[0];
    return typeof kind === 'string' && EXCLUSION_KINDS.includes(kind)
      ? { kind, status: 'known' } : { kind: null, status: 'unknown-kind' };
  }
  const legacy = v => typeof v === 'string' && v.trim() ? true : false;
  if (legacy(row?.excludedBy) || legacy(row?.exclusionReason)) return { kind: null, status: 'legacy-field' };
  return { kind: null, status: 'missing' };
}
// Counterfactual strata by exclusion reason. Every stratum is retained,
// including ones whose rejected outcomes do NOT support relaxing the gate
// (avoided losses) and ones that do not support keeping it (missed gains);
// nothing is cherry-picked and no stratum licenses an optimization claim.
function exclusionStrata(group, system) {
  const n = group.rows.length, rejected = group.rows.filter(r => r.verdicts[system] !== 'pass');
  const buckets = new Map(EXCLUSION_KINDS.map(k => [k, []]));
  const unknown = [], unknownByStatus = {}, passWithExclusionKind = { count: 0 };
  for (const r of group.rows) {
    const ex = r.exclusions?.[system] || { kind: null, status: 'missing' };
    if (r.verdicts[system] === 'pass') { if (ex.status === 'known') passWithExclusionKind.count++; continue; }
    if (ex.status === 'known' && buckets.has(ex.kind)) buckets.get(ex.kind).push(r);
    else { unknown.push(r); unknownByStatus[ex.status] = (unknownByStatus[ex.status] || 0) + 1; }
  }
  const sum = (rows, fn) => rows.reduce((a, x) => a + fn(x), 0);
  const stratum = (kind, rows, extra = {}) => {
    const pos = rows.filter(r => r.netReturnPct > 0), neg = rows.filter(r => r.netReturnPct < 0);
    const meanNet = rows.length ? mean(rows.map(r => r.netReturnPct)) : null;
    return { exclusionKind: kind, samples: rows.length, denominator: n,
      shareOfCommonPct: n ? 100 * rows.length / n : null,
      shareOfRejectedPct: rejected.length ? 100 * rows.length / rejected.length : null,
      rejectedPositive: pos.length, rejectedNegative: neg.length,
      rejectedFlat: rows.length - pos.length - neg.length, meanNetReturnPct: meanNet,
      missedGainPerCommonCandidatePct: n ? sum(pos, r => r.netReturnPct) / n : null,
      avoidedLossPerCommonCandidatePct: n ? sum(neg, r => -r.netReturnPct) / n : null,
      direction: !rows.length ? 'no-samples' : meanNet > 0 ? 'missed-gain-descriptive'
        : meanNet < 0 ? 'avoided-loss-descriptive' : 'flat-descriptive',
      // Descriptive only: a stratum never supports relaxing or tightening a
      // gate by itself, whatever its sign. Unsupported results stay visible.
      optimizationClaim: false, autoPromotion: false,
      belowRankingSampleReference: rows.length < 30, ...extra };
  };
  const strata = EXCLUSION_KINDS.map(k => stratum(k, buckets.get(k)));
  strata.push(stratum('unknown', unknown, { unknownByStatus }));
  const nonEmpty = strata.filter(x => x.samples > 0);
  return { status: rejected.length ? 'descriptive-only' : 'no-rejected-samples',
    denominator: n, rejectedCount: rejected.length,
    knownKindSamples: rejected.length - unknown.length, unknownSamples: unknown.length,
    unknownByStatus, passWithExclusionKind: passWithExclusionKind.count,
    strata, attribution: 'descriptive-counterfactual-not-causal', rejectedExposure: 'cash', canTrade: false,
    overfittingDisclosure: { strataCompared: nonEmpty.length, vocabularySize: EXCLUSION_KINDS.length,
      multipleComparisons: nonEmpty.length,
      smallestStratumSamples: nonEmpty.length ? Math.min(...nonEmpty.map(x => x.samples)) : null,
      rankingSampleReference: 30,
      note: '分层为描述性反事实：每层样本/分母如实披露，多层比较未做多重比较校正，小样本层不得读作排除原因的因果效应或优化依据；不支持优化的层（避免损失）与不支持保留门禁的层（错过收益）同样保留。无结构化排除码保持 unknown，不猜自由文本。' } };
}
function distribution(values) {
  const xs = values.slice().sort((a, b) => a - b), wins = xs.filter(x => x > 0), losses = xs.filter(x => x < 0);
  const tailCount = xs.length ? Math.max(1, Math.ceil(xs.length * .05)) : 0;
  return { n: xs.length, mean: mean(xs), winRatePct: xs.length ? 100 * wins.length / xs.length : null,
    averageWin: mean(wins), averageLoss: mean(losses), payoff: wins.length && losses.length ? mean(wins) / -mean(losses) : null,
    lossCount: losses.length, flatCount: xs.filter(x => x === 0).length, minimum: xs[0] ?? null, maximum: xs.at(-1) ?? null,
    tailMean5Pct: mean(xs.slice(0, tailCount)), tailCount, units: 'percentage-points-per-observation' };
}

// The regime label is only the same-day Shanghai index direction frozen by
// research-workspace-decision. It is not a certified market environment, so
// every conclusion below carries which directions were actually covered; a
// single covered direction must never be read as a long-term advantage.
// Legacy events without frozen evidence keep their historical label with
// evidence status unknown; present-but-conflicting evidence fails closed.
const REGIME_BASIS = 'same-day-shanghai-index-change-direction';
const REGIME_UNIVERSE = ['index-up', 'index-down', 'index-flat'];
function validatedRegimeEvidence(evidence, { regime, tradeDate, signalAt, asOf } = {}) {
  const unknown = { status: 'unknown', regime: regime || 'unknown', basis: REGIME_BASIS, indexCode: '000001',
    evidenceHash: null, source: null, knownAt: null, tradeDate: tradeDate || null,
    reason: 'legacy-event-without-frozen-regime-evidence', environmentCertified: false, longTermAdvantageClaim: false };
  if (evidence == null) return unknown;
  try {
    if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) throw Error('regime evidence');
    // Idempotent legacy-unknown: workspaceStatisticalRows historically rewrote
    // a missing (null) evidence into exactly this unknown projection, and a
    // second validation in commonCohorts then misread it as tampered frozen
    // evidence and excluded every historical cohort. Accept ONLY that exact
    // shape (no hash/source/clock claimed, regime/date still matching); any
    // deviation is present-but-conflicting evidence and fails closed below.
    // This grants nothing beyond the legacy null itself: status stays
    // unknown and no environment is certified.
    if (isDeepStrictEqual(evidence, unknown)) return { ...unknown };
    const { evidenceHash, ...body } = evidence;
    const direction = finite(evidence.shanghaiChangePct)
      ? evidence.shanghaiChangePct > 0 ? 'index-up' : evidence.shanghaiChangePct < 0 ? 'index-down' : 'index-flat' : null;
    // The decision freezes its observation at signalAt. A later review
    // cannot make a re-sealed observation available to that decision.
    // A same-day direction must have been observed on that Shanghai day.
    // A frozen unknown keeps source/knownAt null (historical unknown stays
    // unknown, never excluded for lacking a source it never claimed), but
    // any clock it does claim must still be sane and not future-dated.
    const clockOk = stamp(evidence.frozenAt) &&
      (signalAt === undefined || (stamp(signalAt) && evidence.frozenAt === signalAt)) &&
      (asOf === undefined || (stamp(asOf) && evidence.frozenAt <= asOf)) &&
      (evidence.knownAt === null || (stamp(evidence.knownAt) && evidence.knownAt <= evidence.frozenAt &&
        (asOf === undefined || evidence.knownAt <= asOf)));
    const sourceOk = regime === 'unknown'
      ? evidence.source === null || validIdentityLabel(evidence.source, 120)
      : validIdentityLabel(evidence.source, 120) && stamp(evidence.knownAt) &&
        new Date(evidence.knownAt + 28800000).toISOString().slice(0, 10) === tradeDate;
    const ok = evidence.schemaVersion === 1 && evidence.basis === REGIME_BASIS && evidence.indexCode === '000001' &&
      fingerprint(evidenceHash) && evidenceDigest(body) === evidenceHash &&
      evidence.regime === regime && evidence.tradeDate === tradeDate &&
      evidence.environmentCertified === false && evidence.longTermAdvantageClaim === false &&
      clockOk && sourceOk &&
      (regime === 'unknown'
        ? evidence.status === 'unknown' && evidence.shanghaiChangePct === null
        : evidence.status === 'observed-unverified' && direction === regime && evidence.marketTradeDate === tradeDate &&
          decisionReceiptUsable(evidence, evidence.indexCode, evidence.frozenAt, tradeDate));
    if (!ok) throw Error('regime evidence');
    return { ...evidence };
  } catch {
    return { ...unknown, status: 'identity-conflict', regime: 'unknown',
      reason: 'frozen-regime-evidence-identity-hash-or-date-conflict' };
  }
}
function regimeEvidenceSummary(rows) {
  const hashes = [...new Set(rows.map(r => r.regimeEvidenceHash).filter(Boolean))].sort();
  const knownAts = rows.map(r => r.regimeEvidenceKnownAt).filter(stamp);
  const frozenSamples = rows.filter(r => r.regimeEvidenceHash).length;
  return { status: !frozenSamples ? 'unknown' : frozenSamples === rows.length ? 'frozen' : 'partial',
    basis: REGIME_BASIS, indexCode: '000001', evidenceHashCount: hashes.length,
    evidenceSetHash: hashes.length ? hash(hashes) : null,
    sources: [...new Set(rows.map(r => r.regimeEvidenceSource).filter(x => typeof x === 'string' && x))].sort(),
    knownAtRange: knownAts.length ? [Math.min(...knownAts), Math.max(...knownAts)] : null,
    frozenSamples, unknownSamples: rows.length - frozenSamples,
    environmentCertified: false, longTermAdvantageClaim: false };
}
// Coverage is computed only across comparable groups (same provider, horizon,
// cost, scope and versions, differing regime), so a ranking conclusion always
// states the environments it actually rests on.
function environmentCoverage(groups, group) {
  const comparable = groups.filter(g => g.provider === group.provider && g.horizon === group.horizon &&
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
  return { schemaVersion: 1, basis: basisKnown ? REGIME_BASIS : 'unknown',
    regimeUniverse: basisKnown ? [...REGIME_UNIVERSE] : null,
    coveredRegimes, coveredKnownRegimeCount: known.length,
    uncoveredRegimes: basisKnown ? REGIME_UNIVERSE.filter(r => !byRegime.has(r)) : null,
    unknownRegimeSamples: byRegime.get('unknown')?.commonSamples || 0,
    singleEnvironment,
    rankingScope: !known.length ? 'unknown-environment' : singleEnvironment ? 'single-environment-only' : 'multi-environment-descriptive',
    applicabilityBeyondCovered: 'unknown', environmentCertified: false, longTermAdvantageClaim: false,
    qualification: !known.length ? '环境未知：不得形成排名或长期优势结论'
      : singleEnvironment ? `排名仅适用于已覆盖的单一环境（${known[0].regime}，同日上证涨跌方向分组）；单一行情不得冒充长期优势，未覆盖环境适用性未知`
      : '排名仅为已覆盖环境内的描述性比较；未覆盖环境适用性未知，不得冒充长期优势' };
}

/** Public row contract: original verdict, explicit source/version/time/cost and a gated outcome.
 * The same candidate's executable paper outcome is available even for a rejected signal.
 * A rejected signal contributes cash (zero exposure), while unknown never becomes a rejection. */
function commonCohorts(rows, { asOf = Date.now(), horizon = 5 } = {}) {
  if (!Array.isArray(rows) || rows.length > 100000 || !stamp(asOf) || ![1, 5, 20, 60].includes(horizon)) throw Error('共同样本参数无效');
  const candidates = new Map(), malformedMembers = new Set(), exclusions = {};
  const rowExclusions = {}, candidateExclusions = {}; let unidentifiableRows = 0;
  // Denominator honesty: every identifiable candidate seen after the
  // system/horizon gate must be accounted for, even when all its rows are
  // row-excluded before grouping (test/demo, not-yet-known, malformed).
  // Otherwise a candidate could vanish from the denominator entirely and
  // `reconciled` would still read true.
  const seenIdentifiableKeys = new Set(); let candidateMemberRows = 0;
  let duplicateIdenticalRows = 0;
  const skip = reason => { exclusions[reason] = (exclusions[reason] || 0) + 1; };
  const skipRow = reason => { skip(reason); rowExclusions[reason] = (rowExclusions[reason] || 0) + 1; };
  const skipCandidate = reason => { skip(reason); candidateExclusions[reason] = (candidateExclusions[reason] || 0) + 1; };
  // Resolve an identifiable candidate before validating its mutable contract.
  // A known malformed version of the same candidate is not harmless absence.
  const candidateKey = r => typeof r.symbol === 'string' && /^\d{6}$/.test(r.symbol) && date(r.signalDate) &&
    ['eastmoney', 'tencent', 'native-replay'].includes(r.provider) && fingerprint(r.scopeFingerprint) ?
    JSON.stringify([r.symbol, r.signalDate, r.provider, r.scopeFingerprint, r.horizon]) : null;
  for (const r of rows) {
    if (!r || !SYSTEMS.includes(r.system) || r.horizon !== horizon) { skipRow('other-system-or-horizon'); continue; }
    const seenKey = candidateKey(r);
    if (seenKey !== null) seenIdentifiableKeys.add(seenKey); else unidentifiableRows++;
    // Direct row inputs must obey the SAME purpose isolation as workspace
    // projections. Legitimate modeled paper outcomes are not teaching data.
    if (testObservation(r) || r.quality === '演示样本') { skipRow('test-or-demo-observation'); continue; }
    // A genuinely later first receipt cannot contaminate an earlier review.
    // Broken clocks, however, do not prove that a record was not yet visible.
    if (stamp(r.recordedAt) && r.recordedAt > asOf) { skipRow('not-yet-known'); continue; }
    const key = candidateKey(r);
    // recordedAt belongs to the archive and can be later than signalAt.
    // All other declared signal receipts must already have been available.
    const { recordedAt: archivedAt, ...signalReceipt } = r;
    if (typeof r.symbol !== 'string' || !/^\d{6}$/.test(r.symbol) || !date(r.signalDate) || !date(r.entryDate) || !date(r.exitDate) || r.entryDate <= r.signalDate || r.exitDate <= r.entryDate ||
        !['eastmoney', 'tencent', 'native-replay'].includes(r.provider) || r.priceBasis !== 'unadjusted' || !validIdentityLabel(r.version, 256) ||
        !validIdentityLabel(r.regime, 80) || !fingerprint(r.costFingerprint) || !fingerprint(r.scopeFingerprint) ||
        !stamp(r.signalAt) || !stamp(archivedAt) || !stamp(r.outcomeKnownAt) || r.signalAt > archivedAt ||
        !decisionReceiptUsable(signalReceipt, r.symbol, r.signalAt, r.signalDate) ||
        new Date(r.signalAt + 28800000).toISOString().slice(0, 10) !== r.signalDate || r.signalAt < Date.parse(r.signalDate + 'T15:00:00+08:00') ||
        r.recordedAt >= Date.parse(r.entryDate + 'T09:30:00+08:00') || r.outcomeKnownAt < Date.parse(r.exitDate + 'T15:10:00+08:00')) {
      if (key !== null) malformedMembers.add(key);
      skipRow('invalid-time-source-or-contract'); continue;
    }
    if (Math.max(r.signalAt, r.recordedAt, r.outcomeKnownAt) > asOf) { skipRow('not-yet-known'); continue; }
    if (!candidates.has(key)) candidates.set(key, []);
    candidates.get(key).push(r); candidateMemberRows++;
  }
  const groups = new Map();
  for (const identity of malformedMembers) if (!candidates.has(identity)) candidates.set(identity, []);
  for (const [identity, candidate] of candidates) {
    if (malformedMembers.has(identity)) { skipCandidate('invalid-member-of-common-candidate'); continue; }
    const bySystem = new Map(); let ambiguous = false;
    for (const r of candidate) {
      const prior = bySystem.get(r.system);
      if (prior && !isDeepStrictEqual(prior, r)) ambiguous = true;
      else { if (prior) duplicateIdenticalRows++; bySystem.set(r.system, r); }
    }
    if (ambiguous) { skipCandidate('ambiguous-version-or-duplicate'); continue; }
    if (!SYSTEMS.every(s => bySystem.has(s))) { skipCandidate('missing-system'); continue; }
    const ordered = SYSTEMS.map(s => bySystem.get(s)), r = ordered[0];
    // Integration (#1072 x #1078): candidate-level denominator accounting
    // (skipCandidate) applies to every exclusion here, including the
    // regime-evidence identity gate; otherwise reconciled would break.
    if (ordered.some(x => !['pass', 'fail'].includes(x.verdict))) { skipCandidate('unknown-verdict'); continue; }
    // Identity conflict (#1081): a passing verdict cannot simultaneously
    // carry a structured/legacy exclusion identity; whole candidate is
    // excluded fail-closed and disclosed, never resolved by picking a side.
    if (ordered.some(x => x.verdict === 'pass' && normalizeExclusion(x).status !== 'missing')) {
      skipCandidate('verdict-exclusion-identity-conflict'); continue;
    }
    if (ordered.some(x => x.status !== 'paper-estimate' || !finite(x.netReturnPct) || !finite(x.priceReturnPct))) { skipCandidate('unverified-execution-or-outcome'); continue; }
    if (ordered.some(x => !validPaperOutcome(x))) { skipCandidate('impossible-paper-outcome'); continue; }
    const regimeEvidences = ordered.map(x => validatedRegimeEvidence(x.regimeEvidence, {
      regime: x.regime, tradeDate: x.signalDate, signalAt: x.signalAt, asOf }));
    if (regimeEvidences.some(x => x.status === 'identity-conflict')) { skipCandidate('regime-evidence-identity-conflict'); continue; }
    const signature = (x, i) => JSON.stringify([x.signalAt, x.entryDate, x.exitDate, x.regime, x.costFingerprint, x.scopeFingerprint, x.priceBasis, regimeEvidences[i].evidenceHash]);
    if (ordered.some((x, i) => signature(x, i) !== signature(r, 0) || Math.abs(x.netReturnPct - r.netReturnPct) > 1e-8 || Math.abs(x.priceReturnPct - r.priceReturnPct) > 1e-8)) { skipCandidate('different-window-cost-or-environment'); continue; }
    const versions = Object.fromEntries(ordered.map(x => [x.system, x.version]));
    const key = hash([r.provider, r.regime, r.horizon, r.costFingerprint, r.scopeFingerprint, versions]);
    if (!groups.has(key)) groups.set(key, { id: key, provider: r.provider, regime: r.regime, horizon, versions,
      costFingerprint: r.costFingerprint, scopeFingerprint: r.scopeFingerprint, rows: [] });
    groups.get(key).rows.push({ symbol: r.symbol, signalDate: r.signalDate, entryDate: r.entryDate, exitDate: r.exitDate,
      outcomeKnownAt: Math.max(...ordered.map(x => x.outcomeKnownAt)), netReturnPct: r.netReturnPct, priceReturnPct: r.priceReturnPct,
      benchmarkReturnPct: ordered.every(x => validPaperReturn(x.benchmarkReturnPct) && Math.abs(x.benchmarkReturnPct - r.benchmarkReturnPct) < 1e-8) ? r.benchmarkReturnPct : null,
      verdicts: Object.fromEntries(ordered.map(x => [x.system, x.verdict])),
      exclusions: Object.fromEntries(ordered.map(x => [x.system, normalizeExclusion(x)])),
      evidence: ordered.map(x => x.runId || x.evidenceId || null),
      regimeEvidenceHash: regimeEvidences[0].evidenceHash, regimeEvidenceSource: regimeEvidences[0].source ?? null,
      regimeEvidenceKnownAt: regimeEvidences[0].knownAt ?? null });
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) => a.signalDate.localeCompare(b.signalDate) || a.symbol.localeCompare(b.symbol));
    group.regimeEvidence = regimeEvidenceSummary(group.rows);
  }
  const commonCandidates = [...groups.values()].reduce((n, g) => n + g.rows.length, 0);
  const rowExclusionTotal = Object.values(rowExclusions).reduce((a, b) => a + b, 0);
  const candidateExclusionTotal = Object.values(candidateExclusions).reduce((a, b) => a + b, 0);
  // Identifiable candidates whose every row was excluded before grouping:
  // disclosed, never silently dropped from the denominator.
  const candidatesExcludedBeforeGrouping =
    [...seenIdentifiableKeys].filter(k => !candidates.has(k)).length;
  const denominator = { inputRows: rows.length, identifiableCandidates: candidates.size,
    identifiableCandidatesSeen: seenIdentifiableKeys.size,
    candidatesExcludedBeforeGrouping,
    unidentifiableRows, commonCandidates,
    excludedCandidates: candidates.size - commonCandidates,
    rowExclusionTotal, candidateMemberRows, duplicateIdenticalRows,
    // Both identities must hold: candidate-level and row-level. The old
    // check verified only the candidate side, so row accounting gaps
    // (collapsed duplicates, pre-grouping exclusions) stayed invisible.
    reconciled: candidates.size - commonCandidates === candidateExclusionTotal &&
      rows.length === rowExclusionTotal + candidateMemberRows &&
      seenIdentifiableKeys.size === candidates.size + candidatesExcludedBeforeGrouping };
  return { groups: [...groups.values()], exclusions, rowExclusions, candidateExclusions,
    denominator, candidateCount: candidates.size, inputRows: rows.length, asOf, horizon };
}

function workspaceStatisticalRows(events, { asOf = Date.now(), ...feeOptions } = {}) {
  if (!Array.isArray(events) || events.length > 50000 || !stamp(asOf)) throw Error('统计事件输入无效');
  const fee = costs(feeOptions), valid = [], exclusions = { testEvents: 0, testBars: 0, testSystems: 0, testBenchmarks: 0 };
  for (const e of events) {
    if (e?.kind !== 'analysis' || !stamp(e.recordedAt) || !stamp(e.data?.asOf) || e.recordedAt > asOf || e.data.asOf > e.recordedAt || !Array.isArray(e.data.systems) || !Array.isArray(e.data.bars)) continue;
    if (testObservation(e) || testObservation(e.data)) { exclusions.testEvents++; continue; }
    const d = e.data, bars = d.bars.filter(b => { if (testObservation(b)) { exclusions.testBars++; return false; } return true; });
    const systems = d.systems.filter(s => { if (testObservation(s) || testObservation(d.nativeInputs?.[s.id])) { exclusions.testSystems++; return false; } return true; });
    let benchmarkSeries = d.benchmarkSeries;
    if (testObservation(benchmarkSeries)) { exclusions.testBenchmarks++; benchmarkSeries = null; }
    else if (benchmarkSeries?.bars) benchmarkSeries = { ...benchmarkSeries, bars: benchmarkSeries.bars.filter(b => {
      if (testObservation(b)) { exclusions.testBenchmarks++; return false; } return true;
    }) };
    valid.push({ ...e, data: { ...d, bars, systems, benchmarkSeries } });
  }
  // Identity conflicts must not resolve by first/last-wins: two distinct
  // events claiming one hash, or two distinct system rows claiming one
  // system id inside an event, make verdict/exclusion identity ambiguous.
  // Such rows project as unknown (excluded downstream), never guessed.
  const originals = new Map();
  for (const e of valid) {
    const prior = originals.get(e.hash);
    // A prior conflict is terminal, including after another identical copy.
    if (!originals.has(e.hash)) originals.set(e.hash, e);
    else if (prior && (!isDeepStrictEqual(prior.data, e.data) || prior.recordedAt !== e.recordedAt))
      originals.set(e.hash, null);
  }
  // Use the existing scorecard's next-open, status, corporate-action and price-limit gates.
  // This projection asks what the candidate exposure would return; it does not alter the signal.
  // Keep the original member in the temporary projection. Counterfactual
  // pass must not erase disagreement between two original verdicts.
  const projected = valid.map(e => ({ ...e, data: { ...e.data, systems: e.data.systems.map(s =>
    ({ ...s, originalSystem: s, verdict: 'pass' })) } }));
  const card = scorecards(projected, { asOf, ...fee });
  const scopeFingerprint = hash(['workspace-first-receipt', ...[...new Set(valid.map(e => e.data.symbol))].sort()]);
  const result = card.observations.map(o => {
    const event = originals.get(o.runId), d = event?.data;
    const matches = d?.systems.filter(s => s.id === o.system) || [];
    const identityConflict = !event || matches.length === 0 ||
      matches.some(s => !isDeepStrictEqual(s, matches[0]));
    const system = identityConflict ? undefined : matches[0];
    const validated = validatedRegimeEvidence(d?.regimeEvidence, {
      regime: d?.regime || 'unknown', tradeDate: d?.tradeDate, signalAt: d?.asOf, asOf });
    // Preserve the ORIGINAL evidence (null for legacy events) on the row:
    // rewriting null into the unknown projection made commonCohorts'
    // re-validation misread historical rows as identity-conflict and
    // exclude the whole legacy cohort. Present-but-tampered evidence is
    // likewise preserved verbatim so re-validation still fails closed.
    return { ...o, verdict: system?.verdict ?? 'unknown', identityConflict,
      version: system?.version, provider: d?.provider, priceBasis: d?.priceBasis,
      // Structured exclusion identity only, if the frozen system row ever
      // carries it; current producers emit none, so this stays missing and
      // the counterfactual strata report unknown rather than guessing text.
      exclusionKind: system?.exclusionKind, exclusion: system?.exclusion,
      excludedBy: system?.excludedBy, exclusionReason: system?.exclusionReason,
      regime: validated.status === 'identity-conflict' ? 'unknown' : d?.regime || 'unknown',
      regimeEvidence: d?.regimeEvidence ?? null, regimeEvidenceStatus: validated.status,
      signalAt: d?.asOf, recordedAt: event?.recordedAt,
      outcomeKnownAt: Math.max(o.entryOutcomeRecordedAt || 0, o.exitOutcomeRecordedAt || 0), costFingerprint: hash(fee), scopeFingerprint };
  });
  Object.defineProperty(result, 'sourceExclusions', { value: exclusions, enumerable: false });
  return result;
}
function researchSignalDays(events, { asOf = Date.now() } = {}) {
  if (!Array.isArray(events) || events.length > 50000 || !stamp(asOf)) throw Error('研究信号日输入无效');
  const days = new Set();
  for (const e of events) {
    const d = e?.data;
    if (e?.kind !== 'analysis' || testObservation(e) || testObservation(d) || !stamp(e.recordedAt) || e.recordedAt > asOf ||
        !stamp(d?.asOf) || d.asOf > e.recordedAt || !date(d.tradeDate) || d.schemaVersion !== 1 || d.researchOnly !== true || d.canTrade !== false ||
        d.priceBasis !== 'unadjusted' || !['tencent', 'eastmoney'].includes(d.provider) || !/^[a-f0-9]{64}$/.test(d.observationHash || '') ||
        new Date(d.asOf + 28800000).toISOString().slice(0, 10) !== d.tradeDate || !Array.isArray(d.bars)) continue;
    const closed = Date.parse(d.tradeDate + 'T15:10:00+08:00'), dayEnd = Date.parse(d.tradeDate + 'T23:59:59.999+08:00');
    // A later/holiday recalculation is not another research session. A late
    // first receipt cannot backfill the global trial budget's historical clock.
    if (e.recordedAt > dayEnd || d.asOf < closed || !decisionSignalUsable(d, { requireDaily: true })) continue;
    if (d.bars.some(b => b?.date === d.tradeDate && !testObservation(b) && stamp(b.knownAt) && b.knownAt >= closed && b.knownAt <= d.asOf &&
        ['open', 'high', 'low', 'close'].every(k => finite(b[k]) && b[k] > 0) && b.high >= Math.max(b.open, b.close, b.low) &&
        b.low <= Math.min(b.open, b.close, b.high) && finite(b.volume) && b.volume >= 0)) days.add(d.tradeDate);
  }
  return [...days].sort();
}
function seriesFor(group, exposureFor) {
  const dates = new Map();
  for (const r of group.rows) {
    const key = [r.entryDate, r.exitDate].join('/');
    if (!dates.has(key)) dates.set(key, { entryDate: r.entryDate, exitDate: r.exitDate, returns: [], gross: [], exposures: [] });
    const exposure = Number(exposureFor(r));
    if (!finite(exposure) || exposure < 0 || exposure > 1) throw Error('研究组合暴露必须在 0 至 1 之间');
    const window = dates.get(key);
    window.returns.push(exposure * r.netReturnPct); window.gross.push(exposure * r.priceReturnPct); window.exposures.push(exposure);
  }
  return [...dates.values()].map(x => ({ entryDate: x.entryDate, exitDate: x.exitDate, value: mean(x.returns), grossValue: mean(x.gross),
    costDragPct: mean(x.gross) - mean(x.returns), exposurePct: 100 * mean(x.exposures) }))
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate) || a.exitDate.localeCompare(b.exitDate));
}
function nonOverlapping(series) {
  const out = []; let end = '';
  for (const r of series) if (r.entryDate > end) { out.push(r); end = r.exitDate; }
  return out;
}
/** Do not compound overlapping forward labels as though they were an account.
 * Choose windows only by dates, then report this explicitly separate paper path.
 * Non-overlap removes simultaneous capital reuse; it does not establish IID data. */
function pathStatistics(series) {
  const periods = nonOverlapping(series), values = periods.map(x => x.value);
  if (!values.length || values.some(x => !finite(x) || x < -100)) return unavailable('没有完整且有限的共同非重叠收益路径', {
    totalReturnPct: null, maxDrawdownPct: null, periodVolatilityPct: null });
  let equity = 1, peak = 1, maxDrawdownPct = 0;
  for (const value of values) {
    equity *= 1 + value / 100;
    if (!finite(equity)) return unavailable('研究路径复合值超出有限数值范围', { totalReturnPct: null, maxDrawdownPct: null, periodVolatilityPct: null });
    peak = Math.max(peak, equity); maxDrawdownPct = Math.max(maxDrawdownPct, (peak - equity) / peak * 100);
  }
  const half = Math.floor(values.length / 2), enough = values.length >= 4, v = variance(values);
  const firstHalfMeanPct = enough ? mean(values.slice(0, half)) : null, secondHalfMeanPct = enough ? mean(values.slice(half)) : null;
  return report({ status: 'descriptive-only', totalReturnPct: 100 * (equity - 1), maxDrawdownPct,
    periodVolatilityPct: finite(v) ? Math.sqrt(v) : null, nonOverlappingPeriods: periods.length,
    excludedOverlappingPeriods: series.length - periods.length, window: { entryDate: periods[0].entryDate, exitDate: periods.at(-1).exitDate },
    meanNetReturnPct: mean(values), meanCostDragPct: mean(periods.map(x => x.costDragPct)),
    positivePeriodFraction: values.filter(x => x > 0).length / values.length,
    stability: { status: enough ? 'descriptive-only' : 'not-evaluated', firstHalfMeanPct, secondHalfMeanPct,
      halfMeanDifferencePct: enough ? secondHalfMeanPct - firstHalfMeanPct : null,
      reason: enough ? null : '至少需要四个非重叠区间才能比较前后两段' },
    estimator: 'date-selected-nonoverlapping-compounded-paper-exposure', pathSelection: 'earliest-entry-then-exit; no outcome selection',
    accountEquity: false, independentObservations: false,
    limitations: ['仅使用按日期选择的非重叠共同区间，未纳入区间内逐日估值，回撤可能低估盘中及日内风险',
      '这是纸面暴露路径而非权威账户净值；不把非重叠等同于统计独立，也不年化不规则区间收益'] });
}
function opportunityReviewFor(group,system){
  const select=r=>r.verdicts[system]==='pass',baseline=seriesFor(group,()=>1),reviewed=seriesFor(group,select);
  const selected=group.rows.filter(select),rejected=group.rows.filter(r=>!select(r));
  const selectedLoss=selected.filter(r=>r.netReturnPct<0),missedGain=rejected.filter(r=>r.netReturnPct>0);
  const avoided=rejected.filter(r=>r.netReturnPct<0),n=group.rows.length;
  const tail=rows=>{const count=Math.ceil(rows.length*.05);return {samples:rows.length,tailCount:count,meanWorstNetReturnPct:count>=10?mean(rows.map(r=>r.netReturnPct).sort((a,b)=>a-b).slice(0,count)):null};};
  const sum=(rows,fn)=>rows.reduce((a,x)=>a+fn(x),0);
  return report({status:n?'paper-counterfactual-only':'not-evaluated',system,commonMatureModeledCandidates:n,
    directAllCandidate:{meanNetReturnPct:mean(baseline.map(x=>x.value)),meanCostDragPct:mean(baseline.map(x=>x.costDragPct)),tail:tail(group.rows)},
    reviewedCandidate:{meanNetReturnPct:mean(reviewed.map(x=>x.value)),meanCostDragPct:mean(reviewed.map(x=>x.costDragPct)),tail:tail(selected)},
    selectedCount:selected.length,rejectedCount:rejected.length,
    netMeanDifferencePct:n?mean(reviewed.map(x=>x.value))-mean(baseline.map(x=>x.value)):null,
    errorCostSensitivity:{thresholdNetReturnPct:0,selectedNegativeCount:selectedLoss.length,rejectedPositiveCount:missedGain.length,
      selectedLossPerCommonCandidatePct:n?sum(selectedLoss,r=>-r.netReturnPct)/n:null,
      missedGainPerCommonCandidatePct:n?sum(missedGain,r=>r.netReturnPct)/n:null,
      avoidedLossPerCommonCandidatePct:n?sum(avoided,r=>-r.netReturnPct)/n:null,unfillableCostPct:null,actualDecisionErrors:null,
      protocol:'fixed-zero-net-outcome-diagnostic; not a preregistered error budget'},
    exclusionStrata:exclusionStrata(group,system),
    actualSettlementVerified:false,actualPushCoverage:null,independentCostCertified:false,
    note:'同版本、同窗、同成本且原共同成熟纸面标签；拒绝按现金对照，不冒充实际推送/拒单/成交。不可成交与未知样本独立排除，不能估算其代价。'});
}
function strategyCompetition(rows, options = {}) {
  const common = commonCohorts(rows, options);
  const groups = common.groups.map(group => {
    const dates = new Set(group.rows.map(r => r.signalDate)), symbols = new Set(group.rows.map(r => r.symbol));
    const coverage = environmentCoverage(common.groups, group);
    // Ranking gate numbers are unchanged; coverage only qualifies the conclusion.
    const enough = group.rows.length >= 30 && dates.size >= 10 && group.regime !== 'unknown';
    const systems = SYSTEMS.map(system => {
      const selected = group.rows.filter(r => r.verdicts[system] === 'pass'), rejected = group.rows.filter(r => r.verdicts[system] === 'fail');
      const series = seriesFor(group, r => r.verdicts[system] === 'pass');
      const selectedOutcome = distribution(selected.map(r => r.netReturnPct)), rejectedOutcome = distribution(rejected.map(r => r.netReturnPct));
      // Preserve both sides of the original native verdict. A missed positive
      // counterfactual and an avoided negative counterfactual are not executions.
      const outcomeReview = { selectedPositive: selectedOutcome.n - selectedOutcome.lossCount - selectedOutcome.flatCount,
        selectedNegative: selectedOutcome.lossCount, selectedFlat: selectedOutcome.flatCount,
        rejectedPositive: rejectedOutcome.n - rejectedOutcome.lossCount - rejectedOutcome.flatCount,
        rejectedNegative: rejectedOutcome.lossCount, rejectedFlat: rejectedOutcome.flatCount,
        denominator: group.rows.length, attribution: 'descriptive-counterfactual-not-causal',
        rejectedExposure: 'cash', canTrade: false,
        exclusionStrataCounts: Object.fromEntries(exclusionStrata(group, system).strata.map(x => [x.exclusionKind, x.samples])) };
      const path = pathStatistics(series), exposurePct = 100 * selected.length / group.rows.length;
      // Original 27.b presentation contract: applicability, invalidation, risk
      // exposure and statistical uncertainty. Anything without evidence stays
      // unknown; covered-environment description never certifies the rest.
      const applicability = { status: group.regime === 'unknown' ? 'unknown'
          : coverage.singleEnvironment ? 'single-environment-observed' : 'covered-environments-observed',
        applicableRegimes: group.regime === 'unknown' ? [] : [group.regime],
        uncoveredRegimes: coverage.uncoveredRegimes, beyondCovered: 'unknown',
        qualification: coverage.qualification, certified: false };
      const invalidation = { status: 'unknown', certified: false,
        conditions: ['regime证据身份/hash/日期冲突或被撤回时该组结论失效',
          '策略版本、成本或样本口径变化时须重新分组评价',
          '进入未覆盖环境时原排名不适用，适用性未知'],
        reason: '无经QS/C裁定的策略失效条件证据；以上为证据失效触发器，不是策略失效认证' };
      const riskExposure = { status: group.rows.length ? 'descriptive-only' : 'unknown', exposurePct,
        passed: selected.length, rejected: rejected.length,
        selectedTailMean5Pct: selectedOutcome.tailMean5Pct, selectedMinimum: selectedOutcome.minimum,
        pathMaxDrawdownPct: path.maxDrawdownPct ?? null,
        commonSamples: group.rows.length, commonDates: dates.size, certified: false,
        note: '纸面暴露描述，不是真实账户风险暴露' };
      const statisticalUncertainty = { status: enough ? 'descriptive-only' : 'insufficient-common-samples',
        commonSamples: group.rows.length, commonDates: dates.size,
        nonOverlappingPeriods: nonOverlapping(series).length, independentObservations: false,
        rankingScope: coverage.rankingScope, singleEnvironment: coverage.singleEnvironment,
        longTermAdvantageClaim: false };
      return { system, version: group.versions[system], commonSamples: group.rows.length, passed: selected.length, rejected: rejected.length,
        exposurePct, commonDateCount: series.length,
        meanNetReturnPct: mean(series.map(x => x.value)), selectedOutcome, rejectedOutcome, outcomeReview,
        series, nonOverlappingPeriods: nonOverlapping(series).length, pathStatistics: path,
        opportunityReview:opportunityReviewFor(group,system),
        applicability, invalidation, riskExposure, statisticalUncertainty,
        meanCostDragPct: mean(series.map(x => x.costDragPct)) };
    });
    const ordered = systems.slice().sort((a, b) => b.meanNetReturnPct - a.meanNetReturnPct || a.system.localeCompare(b.system));
    for (const system of systems) system.rank = enough ? 1 + ordered.filter(x => x.meanNetReturnPct > system.meanNetReturnPct).length : null;
    return { ...group, rows: undefined, commonSamples: group.rows.length, commonDates: dates.size, distinctSymbols: symbols.size,
      status: group.regime === 'unknown' ? 'unknown-environment' : enough ? 'descriptive-only' : 'insufficient-common-samples', systems,
      environmentCoverage: coverage,
      rankingConclusion: { status: enough ? 'ranked-descriptive-only' : 'not-ranked', scope: coverage.rankingScope,
        qualification: coverage.qualification, singleEnvironment: coverage.singleEnvironment,
        coveredRegimes: coverage.coveredRegimes, uncoveredRegimes: coverage.uncoveredRegimes,
        longTermAdvantageClaim: false,
        gate: { commonSamples: group.rows.length, requiredCommonSamples: 30, commonDates: dates.size,
          requiredCommonDates: 10, regimeKnown: group.regime !== 'unknown' } },
      rankingCriterion: 'common-window-mean-net-return',
      estimator: 'equal-candidate exposure then equal-window mean; rejected signal holds cash; shared mature denominator' };
  });
  return report({ status: groups.length ? 'research-only' : 'not-evaluated', groups, exclusions: common.exclusions, rowExclusions: common.rowExclusions, candidateExclusions: common.candidateExclusions, denominator: common.denominator,
    commonSamples: common.groups.reduce((n, g) => n + g.rows.length, 0), source: 'first-server-receipt-workspace-evidence', asOf: common.asOf,
    environmentCoverageSummary: { status: groups.length ? 'descriptive-only' : 'unknown',
      singleEnvironmentGroups: groups.filter(g => g.environmentCoverage.singleEnvironment).length,
      multiEnvironmentGroups: groups.filter(g => g.environmentCoverage.rankingScope === 'multi-environment-descriptive').length,
      unknownEnvironmentGroups: groups.filter(g => g.environmentCoverage.rankingScope === 'unknown-environment').length,
      longTermAdvantageClaim: false,
      qualification: '每组排名结论须带其environmentCoverage限定；单一环境组不得冒充长期优势' },
    reason: groups.length ? null : '四策略缺少同版本、时点、成本、环境及已成熟可核验的共同样本',
    limitations: ['所有数值是共同候选的纸面暴露估计，不是账户净值', '未知不按失败或零收益填入；不同版本与环境分别比较', '重叠持有区间不构成独立收益观测，排名不触发生产调权',
      'regime只是同日上证涨跌方向分组，不是市场环境认证；单一环境排名不得冒充长期优势'] });
}

function correlation(a, b) {
  if (a.length !== b.length || a.length < 2 || !a.every(finite) || !b.every(finite) ||
      a.every(x => x === a[0]) || b.every(x => x === b[0])) return null;
  // Positive scaling preserves correlation and avoids squaring extreme but
  // finite returns into Infinity. Undefined relationships stay unknown.
  const scale = values => values.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const sa = scale(a), sb = scale(b);
  const x = a.map(v => v / sa), y = b.map(v => v / sb);
  const ma = mean(x), mb = mean(y), va = x.reduce((n, v) => n + (v - ma) ** 2, 0), vb = y.reduce((n, v) => n + (v - mb) ** 2, 0);
  if (!(va > 0 && vb > 0)) return null;
  const value = x.reduce((n, v, i) => n + (v - ma) * (y[i] - mb), 0) / Math.sqrt(va * vb);
  return finite(value) ? Math.max(-1, Math.min(1, value)) : null;
}
function fusionStudy(rows, options = {}) {
  const common = commonCohorts(rows, options);
  const groups = common.groups.map(g => {
    const masks = Object.fromEntries(SYSTEMS.map(s => [s, g.rows.map(r => Number(r.verdicts[s] === 'pass'))]));
    const pairs = [];
    for (let i = 0; i < SYSTEMS.length; i++) for (let j = i + 1; j < SYSTEMS.length; j++) {
      const a = SYSTEMS[i], b = SYSTEMS[j], joint = g.rows.filter(r => r.verdicts[a] === 'pass' && r.verdicts[b] === 'pass');
      const either = g.rows.filter(r => r.verdicts[a] === 'pass' || r.verdicts[b] === 'pass');
      pairs.push({ a, b, signalCorrelation: correlation(masks[a], masks[b]), returnCorrelation: correlation(
        masks[a].map((x, k) => x * g.rows[k].netReturnPct), masks[b].map((x, k) => x * g.rows[k].netReturnPct)),
        intersection: joint.length, union: either.length, jaccard: either.length ? joint.length / either.length : null,
        exclusiveA: g.rows.filter(r => r.verdicts[a] === 'pass' && r.verdicts[b] === 'fail').length,
        exclusiveB: g.rows.filter(r => r.verdicts[b] === 'pass' && r.verdicts[a] === 'fail').length,
        exclusiveAOutcome: distribution(g.rows.filter(r => r.verdicts[a] === 'pass' && r.verdicts[b] === 'fail').map(r => r.netReturnPct)),
        exclusiveBOutcome: distribution(g.rows.filter(r => r.verdicts[b] === 'pass' && r.verdicts[a] === 'fail').map(r => r.netReturnPct)) });
    }
    const votes = r => SYSTEMS.filter(s => r.verdicts[s] === 'pass').length;
    const models = [1, 2, 3, 4].map(minVotes => ({ id: `votes-${minVotes}`, members: SYSTEMS, minVotes,
      predicate: r => votes(r) >= minVotes }));
    for (const omitted of SYSTEMS) {
      const members = SYSTEMS.filter(s => s !== omitted);
      models.push({ id: `without-${omitted}`, members, minVotes: 2, predicate: r => members.filter(s => r.verdicts[s] === 'pass').length >= 2 });
    }
    const variants = models.map(({ predicate, ...m }) => {
      const series = seriesFor(g, predicate), selected = g.rows.filter(predicate);
      return { ...m, commonSamples: g.rows.length, passed: selected.length, meanNetReturnPct: mean(series.map(x => x.value)),
        outcome: distribution(selected.map(r => r.netReturnPct)), meanCostDragPct: mean(series.map(x => x.costDragPct)),
        pathStatistics: pathStatistics(series), series };
    });
    const baseline = variants.find(x => x.id === 'votes-3');
    for (const v of variants) if (v.id.startsWith('without-')) v.deltaFromMajorityPct = v.meanNetReturnPct - baseline.meanNetReturnPct;
    const allocation = (id, exposureFor) => {
      const series = seriesFor(g, exposureFor);
      return { id, commonSamples: g.rows.length, meanNetReturnPct: mean(series.map(x => x.value)),
        meanCostDragPct: mean(series.map(x => x.costDragPct)), meanExposurePct: mean(series.map(x => x.exposurePct)),
        pathStatistics: pathStatistics(series), series };
    };
    const singleStrategies = SYSTEMS.map(system => ({ system, ...allocation(system, r => r.verdicts[system] === 'pass') }));
    const equalWeight = { ...allocation('equal-strategy-weight', r => votes(r) / SYSTEMS.length),
      strategyWeights: Object.fromEntries(SYSTEMS.map(s => [s, 1 / SYSTEMS.length])),
      estimator: 'equal capital per original strategy; same candidate denominator and cash for each rejected signal',
      costTreatment: 'linear allocation of original paper exposure net costs; does not model new orders or minimum-fee netting' };
    return { id: g.id, regime: g.regime, versions: g.versions, commonSamples: g.rows.length,
      regimeEvidence: g.regimeEvidence, environmentCoverage: environmentCoverage(common.groups, g),
      pairs, variants, singleStrategies, equalWeight,
      predefinedFusionConfigurations: variants.length + 1,
      voteHistogram: [0, 1, 2, 3, 4].map(count => ({ votes: count, n: g.rows.filter(r => votes(r) === count).length })) };
  });
  return report({ status: groups.length ? 'descriptive-only' : 'not-evaluated', groups, exclusions: common.exclusions, rowExclusions: common.rowExclusions, candidateExclusions: common.candidateExclusions, denominator: common.denominator,
    reason: groups.length ? null : '缺少四策略共同成熟样本', promotion: 'never',
    limitations: ['融合及消融使用相同候选与现金分母；不选择最优变体', '常数信号或收益的相关系数未知；重叠样本不用于显著性声明',
      '八种门槛/消融变体及一种等权融合均须计入后续试验披露，不变更生产四策略',
      '等权融合沿用单位暴露成本按权重分配，不冒充真实组合撮合或最小手续费优化'] });
}

// Bailey & López de Prado (2014), equations (2), (3): unannualized Sharpe.
// https://www.davidhbailey.com/dhbpapers/deflated-sharpe.pdf
function normalCDF(x) {
  const z = Math.abs(x), t = 1 / (1 + .2316419 * z);
  const p = 1 - Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (.319381530 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? p : 1 - p;
}
function inverseNormal(p) {
  if (!(p > 0 && p < 1)) throw Error('正态分位数参数无效');
  let lo = -9, hi = 9;
  for (let i = 0; i < 70; i++) { const mid = (lo + hi) / 2; if (normalCDF(mid) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
function sharpe(xs) { const v = variance(xs), m = mean(xs); return finite(v) && v > 0 && finite(m) ? m / Math.sqrt(v) : null; }
// Only literal true affirms these research premises; truthy JSON is not evidence.
function deflatedSharpe({ returns, trialSharpes, independentTrials, completeTrialHistory = false, independentObservations = false } = {}) {
  if (!Array.isArray(returns) || returns.length > 10000 || !denseArray(returns, finite) ||
      !Array.isArray(trialSharpes) || trialSharpes.length > 10000 || !denseArray(trialSharpes, finite) ||
      !Number.isSafeInteger(independentTrials) || independentTrials < 1 || independentTrials > 10000) throw Error('DSR 数值参数无效');
  if (completeTrialHistory !== true || independentObservations !== true || trialSharpes.length < independentTrials || returns.length < 30)
    return unavailable('需要完整试验收益、明确有效独立试验数及至少 30 个非重叠独立观测');
  const sr = sharpe(returns), m = mean(returns), m2 = mean(returns.map(x => (x - m) ** 2));
  if (sr === null || !(m2 > 0)) return unavailable('收益方差为零，Sharpe 与 DSR 未定义');
  const skew = mean(returns.map(x => (x - m) ** 3)) / m2 ** 1.5;
  const kurtosis = mean(returns.map(x => (x - m) ** 4)) / m2 ** 2;
  const trialVariance = variance(trialSharpes), gamma = .5772156649015329;
  if (independentTrials > 1 && !(finite(trialVariance) && trialVariance > 0)) return unavailable('多次试验 Sharpe 方差缺失或退化');
  const expectedMaximumSharpe = independentTrials === 1 ? 0 : Math.sqrt(trialVariance) *
    ((1 - gamma) * inverseNormal(1 - 1 / independentTrials) + gamma * inverseNormal(1 - 1 / (independentTrials * Math.E)));
  const denominator = 1 - skew * sr + (kurtosis - 1) / 4 * sr * sr;
  if (!(denominator > 0) || !finite(denominator)) return unavailable('非正态矩修正分母无效');
  const z = (sr - expectedMaximumSharpe) * Math.sqrt(returns.length - 1) / Math.sqrt(denominator);
  if (!finite(z)) return unavailable('DSR 数值范围超出有限浮点精度');
  return report({ status: 'evaluated', probability: normalCDF(z), z, observedSharpe: sr, expectedMaximumSharpe,
    observations: returns.length, independentTrials, disclosedTrials: trialSharpes.length, trialSharpeVariance: trialVariance,
    skewness: skew, kurtosis, momentEstimator: 'population-central-moments; sample-standard-deviation Sharpe',
    units: 'Sharpe per observation; returns may be decimals or percentage points consistently',
    reference: 'https://www.davidhbailey.com/dhbpapers/deflated-sharpe.pdf',
    limitations: ['有效独立试验数是显式研究假设，不由保留下来的赢家推断', '期望最大值使用论文极值近似；小试验数近似误差更大', '此概率不是实盘成功概率或交易许可'] });
}
function combinations(n, k, from = 0, prefix = [], out = []) {
  if (!k) out.push(prefix); else for (let i = from; i <= n - k; i++) combinations(n, k - 1, i + 1, [...prefix, i], out);
  return out;
}
/** Bailey et al.: CSCV, all half-block train/test splits, OOS rank/(N+1), logit <= 0.
 * Exact ties use mid-ranks and average all tied IS winners, avoiding column-order bias. */
function probabilityOfBacktestOverfitting({ matrix, blocks = 8, completeTrialHistory = false, independentObservations = false } = {}) {
  if (!Array.isArray(matrix) || matrix.length > 10000 || !Number.isInteger(blocks) || blocks < 4 || blocks > 10 || blocks % 2 ||
      !denseArray(matrix, r => Array.isArray(r) && r.length >= 1 && r.length <= 100 && denseArray(r, finite)) ||
      matrix.some(r => r.length !== matrix[0].length)) throw Error('PBO 共同收益矩阵无效');
  if (completeTrialHistory !== true || independentObservations !== true || matrix.length < blocks * 4 || matrix.length % blocks || matrix[0]?.length < 2)
    return unavailable('需要完整候选、非重叠同步收益及可等分为偶数区块的至少每块 4 个观测');
  const size = matrix.length / blocks, n = matrix[0].length, splits = combinations(blocks, blocks / 2), results = [];
  for (const split of splits) {
    const selected = new Set(split), inside = [], outside = [];
    matrix.forEach((r, i) => (selected.has(Math.floor(i / size)) ? inside : outside).push(r));
    const ins = Array.from({ length: n }, (_, j) => sharpe(inside.map(r => r[j])));
    const outs = Array.from({ length: n }, (_, j) => sharpe(outside.map(r => r[j])));
    if (ins.some(x => x === null) || outs.some(x => x === null)) return unavailable('至少一个分割中的候选收益方差为零', { totalSplits: splits.length, validSplits: results.length });
    const best = Math.max(...ins), winners = ins.flatMap((x, i) => Math.abs(x - best) <= 1e-12 ? [i] : []);
    const ranks = winners.map(i => {
      const less = outs.filter(x => x < outs[i] - 1e-12).length, equal = outs.filter(x => Math.abs(x - outs[i]) <= 1e-12).length;
      const rank = less + (equal + 1) / 2, w = rank / (n + 1);
      return { candidate: i, relativeRank: w, logit: Math.log(w / (1 - w)) };
    });
    results.push({ trainingBlocks: split, winners: ranks, failureFraction: mean(ranks.map(x => Number(x.logit <= 0))) });
  }
  return report({ status: 'evaluated', probability: mean(results.map(x => x.failureFraction)), blocks, observations: matrix.length,
    candidates: n, totalSplits: splits.length, splits: results, method: 'CSCV-all-combinations-Sharpe-midrank',
    reference: 'https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf',
    limitations: ['条件概率针对所披露的搜索空间；缺少被淘汰试验会低估选择风险', '输入必须是不重叠同期收益，不接受重叠标签冒充独立日收益'] });
}
function blockBootstrap(values, { seed = 20261126, blockLength = 5, replications = 500, confidence = .95 } = {}) {
  if (!Array.isArray(values) || values.length > 10000 || !denseArray(values, finite) || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff ||
      !Number.isInteger(blockLength) || blockLength < 1 || !Number.isInteger(replications) || replications < 100 || replications > 5000 || !finite(confidence) || confidence <= .5 || confidence >= 1)
    throw Error('区块 bootstrap 参数无效');
  if (values.length < 30 || blockLength * 2 > values.length) return unavailable('至少需要 30 个同期观测及两个完整区块');
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; };
  const estimates = [];
  for (let b = 0; b < replications; b++) {
    const sampled = [];
    while (sampled.length < values.length) {
      const start = Math.floor(random() * values.length);
      for (let j = 0; j < blockLength && sampled.length < values.length; j++) sampled.push(values[(start + j) % values.length]);
    }
    estimates.push(mean(sampled));
  }
  estimates.sort((a, b) => a - b);
  const q = p => { const at = (estimates.length - 1) * p, lo = Math.floor(at), weight = at - lo; return estimates[lo] * (1 - weight) + estimates[Math.ceil(at)] * weight; };
  return report({ status: 'evaluated', estimate: mean(values), interval: [q((1 - confidence) / 2), q((1 + confidence) / 2)],
    confidence, seed, blockLength, replications, observations: values.length, method: 'circular-moving-block-percentile',
    limitations: ['保留区块内依赖；区块长度为预先指定假设，置信区间不校正搜索选择', '结构变化、共同冲击与极少数尾部事件可能未被充分覆盖'] });
}

function tradeExpectation(rows = [], { asOf = Date.now() } = {}) {
  if (!Array.isArray(rows) || rows.length > 100000 || !stamp(asOf)) throw Error('成交分布输入无效');
  const accepted = [], seen = new Set(), excluded = {};
  const skip = reason => { excluded[reason] = (excluded[reason] || 0) + 1; };
  const identities = new Map(), conflicted = new Set();
  const isolated = row => !row || testObservation(row) || row.quality === '演示样本' || !sampleMatches(row, 'standard') || row.replicable === false || row.repeatable === false;
  const visible = row => {
    const recorded = Date.parse(row?.createdAt), known = row?.manualDecision?.reconciledAt ?? row?.paperSettlement?.exitTimestamp;
    return Number.isFinite(recorded) && recorded <= asOf && stamp(known) && known <= asOf;
  };
  const identity = row => row?.manualDecision ? 'manual/' + row.manualDecision.reconciliationId : row?.paperSettlement ?
    [row.paperSettlement.accountId, row.paperSettlement.exitEventId].join('/') : null;
  for (const row of rows) {
    // A later correction or teaching copy cannot erase a settlement from an
    // earlier point-in-time population. Visible conflicting receipts still
    // quarantine the whole identity, including malformed reconciliation claims.
    if (isolated(row) || !visible(row)) continue;
    const key = identity(row); if (!key) continue;
    const value = row.sourceFingerprint;
    if (identities.has(key) && identities.get(key) !== value) conflicted.add(key); else identities.set(key, value);
  }
  for (const row of rows) {
    if (isolated(row)) { skip('isolated-sample'); continue; }
    if (conflicted.has(identity(row))) { skip('conflicting-settlement'); continue; }
    if (row.manualDecision) {
      const p = row.manualDecision, hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
      if (row.source !== 'V6 本人人工执行账本' || p.brokerVerified !== false || !stamp(p.reconciledAt) || p.reconciledAt > asOf ||
          !hex(p.reconciliationId) || !hex(p.statementHash) || row.sourceFingerprint !== require('./research-workspace-store').digest(p) || !Array.isArray(p.fills) || !p.fills.length ||
          !Number.isFinite(Date.parse(row.createdAt)) || Date.parse(row.createdAt) < p.reconciledAt || Date.parse(row.createdAt) > asOf ||
          p.fills.some(f => !stamp(f.executedAt) || !stamp(f.recordedAt) || f.executedAt > f.recordedAt || f.recordedAt > p.reconciledAt || !hex(f.id) ||
            ![f.quantity, f.priceUnits, f.amountCents, f.feeCents].every(Number.isSafeInteger) || f.quantity <= 0 || f.priceUnits <= 0 || f.amountCents <= 0 || f.feeCents < 0 ||
            !['buy', 'sell'].includes(f.side) || Number((BigInt(f.quantity) * BigInt(f.priceUnits) + 50n) / 100n) !== f.amountCents) ||
          new Set(p.fills.map(f => f.id)).size !== p.fills.length) { skip('invalid-manual-reconciliation'); continue; }
      const buys = p.fills.filter(f => f.side === 'buy'), sells = p.fills.filter(f => f.side === 'sell'), sum = (xs, k) => xs.reduce((n, x) => n + x[k], 0);
      let balance = 0, last = 0, sequence = true;
      for (const f of p.fills) { balance += f.side === 'buy' ? f.quantity : -f.quantity; if (balance < 0 || f.executedAt < last) sequence = false; last = f.executedAt; }
      const basis = sum(buys, 'amountCents') + sum(buys, 'feeCents'), net = sum(sells, 'amountCents') - sum(sells, 'feeCents') - basis;
      if (!buys.length || !sells.length || balance !== 0 || !sequence || sum(buys, 'quantity') !== sum(sells, 'quantity') ||
          sum(buys, 'amountCents') !== p.buyAmountCents || sum(sells, 'amountCents') !== p.sellAmountCents || sum(buys, 'feeCents') !== p.buyFeeCents || sum(sells, 'feeCents') !== p.sellFeeCents ||
          net !== p.netPnlCents || !(basis > 0) || !Number.isSafeInteger(basis) || !Number.isSafeInteger(net) || !/^\d{6}$/.test(row.code || '') ||
          row.shares !== sum(buys, 'quantity') || !finite(row.costBasis) || Math.abs(row.costBasis * 100 - basis) > .01 ||
          !finite(row.pnlAmount) || Math.abs(row.pnlAmount * 100 - net) > .01 || !finite(row.pnl) || Math.abs(row.pnl - 100 * net / basis) > .011) { skip('invalid-manual-reconciliation'); continue; }
      const key = 'manual/' + p.reconciliationId;
      if (seen.has(key)) { skip('duplicate-settlement'); continue; }
      seen.add(key); accepted.push({ key, source: 'reconciled-manual-import', net: 100 * net / basis, realizedCents: net, costBasisCents: basis, exitTimestamp: sells.at(-1).executedAt, symbol: row.code });
      continue;
    }
    const p = row.paperSettlement;
    if (!p || row.source !== 'V6 模拟成交' || row.sourceFingerprint !== hash(p)) { skip('no-verified-settlement-projection'); continue; }
    if (!stamp(p.exitTimestamp) || p.exitTimestamp > asOf || !Number.isFinite(Date.parse(row.createdAt)) || Date.parse(row.createdAt) < p.exitTimestamp || Date.parse(row.createdAt) > asOf) { skip('not-yet-known'); continue; }
    const key = [p.accountId, p.exitEventId].join('/');
    if (seen.has(key)) { skip('duplicate-settlement'); continue; }
    const ints = [p.exitQuantity, p.exitGrossCents, p.exitFeeCents, p.costBasisCents, p.realizedCents];
    if (!['pool', 'pre'].includes(p.accountId) || !p.exitEventId || !p.exitOrderId || !/^\d{6}$/.test(p.symbol || '') || !date(p.tradeDate) || p.tradeDate !== new Date(p.exitTimestamp + 28800000).toISOString().slice(0, 10) || !ints.every(Number.isSafeInteger) ||
        p.exitQuantity <= 0 || p.exitGrossCents <= 0 || p.exitFeeCents < 0 || p.costBasisCents <= 0 || !finite(p.exitPrice) || p.exitPrice <= 0 ||
        Math.abs(p.exitGrossCents - Math.round(p.exitQuantity * p.exitPrice * 100)) > 1 ||
        p.realizedCents !== p.exitGrossCents - p.exitFeeCents - p.costBasisCents || !Array.isArray(p.entryFills) || !p.entryFills.length ||
        p.entryFills.some(f => !f.eventId || !f.orderId || ![f.quantity, f.grossCents, f.costCents].every(Number.isSafeInteger) || f.quantity <= 0 || f.grossCents <= 0 || f.costCents < f.grossCents ||
          !finite(f.price) || f.price <= 0 || !stamp(f.time) || f.time >= p.exitTimestamp ||
          new Date(f.time + 28800000).toISOString().slice(0, 10) >= p.tradeDate || Math.abs(f.grossCents - Math.round(f.price * f.quantity * 100)) > 1) ||
        new Set(p.entryFills.map(f => f.eventId)).size !== p.entryFills.length ||
        p.entryFills.reduce((n, f) => n + f.quantity, 0) !== p.exitQuantity || p.entryFills.reduce((n, f) => n + f.costCents, 0) !== p.costBasisCents) { skip('invalid-settlement-reconciliation'); continue; }
    const net = 100 * p.realizedCents / p.costBasisCents;
    if (row.code !== p.symbol || row.shares !== p.exitQuantity || !finite(row.pnl) || Math.abs(row.pnl - net) > .011 ||
        !finite(row.pnlAmount) || Math.abs(row.pnlAmount * 100 - p.realizedCents) > .01 || !finite(row.costBasis) || Math.abs(row.costBasis * 100 - p.costBasisCents) > .01) { skip('inconsistent-projection'); continue; }
    seen.add(key); accepted.push({ key, source: 'verified-simulation-settlements', net, realizedCents: p.realizedCents, costBasisCents: p.costBasisCents, exitTimestamp: p.exitTimestamp, symbol: p.symbol });
  }
  const sources = [...new Set(accepted.map(r => r.source))];
  const summarize = entries => ({ ...distribution(entries.map(r => r.net)), realizedAmount: entries.reduce((n, r) => n + r.realizedCents, 0) / 100,
    costBasisAmount: entries.reduce((n, r) => n + r.costBasisCents, 0) / 100,
    weightedNetReturnPct: entries.length ? 100 * entries.reduce((n, r) => n + r.realizedCents, 0) / entries.reduce((n, r) => n + r.costBasisCents, 0) : null });
  // Manual declarations and authoritative simulation receipts retain separate populations.
  const homogeneous = sources.length <= 1 ? accepted : [];
  const aggregate = summarize(homogeneous);
  if (sources.length > 1) Object.assign(aggregate, { lossCount: null, flatCount: null, tailCount: null, realizedAmount: null, costBasisAmount: null });
  return report({ status: accepted.length ? 'descriptive-only' : 'not-evaluated', source: sources.length === 1 ? sources[0] : 'separate-settlement-sources',
    reason: accepted.length ? null : '尚无可核对费用、成本基数及结算回执的模拟成交', ...distribution(accepted.map(r => r.net)),
    ...aggregate, aggregationStatus: sources.length > 1 ? 'separate-sources' : 'homogeneous',
    n: accepted.length, totalVerifiedSettlements: accepted.length, groups: sources.map(source => ({ source, ...summarize(accepted.filter(r => r.source === source)) })),
    distinctSymbols: new Set(accepted.map(r => r.symbol)).size, excluded,
    brokerVerified: false, limitations: ['模拟结算、本人申报对账与信号纸面标签分源，不能合并为券商认证实盘业绩', '按结算事件去重；未平仓收益不填零', '聚合成交存在同股、同期及仓位依赖，不把逐笔数量当作独立样本'] });
}

/** Server-owned private paths only. No default guesses: the existing worker's
 * operator config owns cycle.modelDir/captureDir (the example path is not evidence).
 * Existing private JSON reader and GLOBAL archive gate are reused verbatim. */
function readEvolutionTrialInputs({ modelDir, captureDir, configFile, signalDays, asOf = Date.now() } = {}) {
  if (!stamp(asOf)) throw Error('试验档案读取时点无效');
  const fs = require('node:fs'), path = require('node:path'), { readJson } = require('./forward-tracking-store');
  const { safeNew } = require('../../scripts/factor-shadow-evolution');
  if (configFile) {
    const config = require('./factor-research-agent').validateConfig(readJson(configFile));
    modelDir = config.cycle.modelDir; captureDir = config.cycle.captureDir;
  }
  const packFingerprint = hash(require('../../strategies/extended-factor-pack.json'));
  if (!modelDir) return { ...unavailable('现有 factor agent 配置未提供 cycle.modelDir；示例目录不作为真实档案来源'), trialReports: [], signalDays: [], packFingerprint };
  safeNew(path.join(modelDir, '.evolution-read-guard'));
  if (captureDir) signalDays = require('./factor-maturity-manifest').discoverCaptures(captureDir, { now: asOf }).map(x => x.date);
  if (!Array.isArray(signalDays)) signalDays = [];
  const day = new Date(asOf + 28800000).toISOString().slice(0, 10);
  if (signalDays.some(d => !date(d) || d > day)) throw Error('试验研究日包含未来或无效日期');
  const names = fs.existsSync(modelDir) ? fs.readdirSync(modelDir).filter(n => /^shadow-\d{4}-\d{2}-\d{2}-[a-f0-9]{12}\.json$/.test(n)) : [];
  if (names.length > 500) throw Error('试验档案超过 500 项');
  let bytes = 0;
  const trialReports = names.sort().map(name => {
    const file = safeNew(path.join(modelDir, name)); bytes += fs.statSync(file).size;
    if (bytes > 64 * 1024 * 1024) throw Error('在线试验档案总大小超过 64 MiB');
    const value = readJson(file), { fingerprint, ...payload } = value;
    if (hash(payload) !== fingerprint || name !== `shadow-${value.trainingEnd}-${fingerprint.slice(0, 12)}.json` || value.mode !== 'v6-factor-shadow-evolution-v1' ||
        value.canTrade !== false || value.productionWeightsChanged !== false) throw Error('原试验档案完整性或模式无效');
    return value;
  });
  let budget;
  try {
    budget = require('../../scripts/factor-shadow-worker').globalTrialBudget(modelDir, signalDays);
    if (hash(budget) !== hash(assessGlobalTrialBudget(trialReports, signalDays, packFingerprint))) throw Error('读取过程中试验档案发生变化');
  } catch (e) { budget = unavailable(e.message); }
  return report({ status: budget.status === 'not-evaluated' ? 'not-evaluated' : 'observed', trialReports, signalDays, packFingerprint, budget,
    source: 'existing-factor-shadow-worker-immutable-archives', archiveCount: trialReports.length,
    limitations: ['原 shadow 档案保留成功、失败和监控，不另建或重置试验账本', '旧档案没有首次落盘时间，保守审查所有现存试验；不可宣称历史时点已知',
      '现有档案的 IC 汇总不是共同净收益矩阵；缺全部 trial 收益时 DSR/PBO 不可评估'] });
}

function boundedHistory(history) {
  const ds = validateDataset(history); assertUnadjustedExecutionPriceBasis(history); validateBacktestConfig(history, ds.barsPerStock);
  if (ds.stocks > 20 || ds.barsPerStock > 600 || ds.stocks * ds.barsPerStock > 6000) throw Error('交互诊断最多 20 只、600 根且总计 6000 根历史');
  return ds;
}
function ledgerOptions(history) {
  const stocks = history.stocks.map(s => ({ ...s, bars: s.bars.map(b => {
    const open = Date.parse(b.date + 'T09:30:00+08:00');
    // Translate verified source fields into the EXISTING ledger's limit names.
    // Do not replace supplied ledger fields or infer IPO/no-limit execution.
    if (b.upperLimit === undefined && b.lowerLimit === undefined && stamp(b.limitKnownAt) && b.limitKnownAt <= open && b.noPriceLimit === false &&
        finite(b.limitUpPrice) && finite(b.limitReferencePrice) && finite(b.limitPct))
      return { ...b, upperLimit: b.limitUpPrice, lowerLimit: Math.round(b.limitReferencePrice * (1 - b.limitPct / 100) * 100) / 100 };
    return b;
  }) }));
  return { stocks, source: history.source, start: history.start ?? 27, end: history.end ?? history.stocks[0].bars.length - 1,
    initialCash: history.initialCash ?? 100000, topN: history.topN ?? 3, holdDays: history.holdDays ?? 1, ...costs(history),
    maxPositionPct: history.maxPositionPct ?? 100, stopLossPct: history.stopLossPct ?? null, feeSchedules: history.feeSchedules ?? null,
    riskPolicy: history.riskPolicy ?? null, universeHistory: history.universeHistory ?? null, settlements: history.settlements ?? null,
    maxDrawdownPausePct: history.maxDrawdownPausePct ?? null, maxDailyLossPausePct: history.maxDailyLossPausePct ?? null,
    maxParticipationPct: history.maxParticipationPct ?? null, minPriorTurnover: history.minPriorTurnover ?? null };
}
function executionEvidence(history) {
  if (['fixture', 'simulated'].includes(history.source)) return { status: 'synthetic-model-assumptions', verified: false };
  const start = history.start ?? 27, end = history.end ?? history.stocks[0].bars.length - 1;
  let missing = 0;
  for (const stock of history.stocks) for (const b of stock.bars.slice(start + 1, end + 1)) {
    const openAt = Date.parse(b.date + 'T09:30:00+08:00');
    const up = finite(b.limitReferencePrice) ? Math.round(b.limitReferencePrice * (1 + b.limitPct / 100) * 100) / 100 : null;
    if (!stamp(b.statusKnownAt) || b.statusKnownAt > openAt || ![b.suspended, b.tradable, b.isST].every(x => typeof x === 'boolean') ||
        !stamp(b.corporateActionKnownAt) || b.corporateActionKnownAt > openAt || !(b.corporateAction === false || b.corporateAction?.type === 'cash-and-shares') ||
        !stamp(b.limitKnownAt) || b.limitKnownAt > openAt || b.noPriceLimit !== false || !finite(b.limitReferencePrice) || b.limitReferencePrice <= 0 ||
        !finite(b.limitPct) || b.limitPct <= 0 || b.limitPct > 30 || !finite(b.limitUpPrice) || Math.abs(b.limitUpPrice - up) > .011) missing++;
  }
  return missing ? { status: 'not-evaluated', missingSessionMetadata: missing, reason: '开盘前状态、除权或涨跌停来源不足；不能把默认规则或未知公司行为当成可成交' } :
    { status: 'point-in-time-inputs-present', verified: false };
}
function ledgerSummary(id, result) {
  return { id, status: 'research-only', metrics: result.metrics, statistics: result.statistics, equity: result.equity,
    closedTrades: result.trades.length, openPositions: result.openPositions, filled: result.orders.filter(o => o.status === 'filled').length,
    blocked: result.orders.filter(o => o.status === 'blocked').length, orders: result.orders, warnings: result.warnings, assumptions: result.assumptions };
}
function benchmarkComparison(history, { frozenUniverse = history?.frozenUniverse, buyHold = history?.buyHold, indexProxy = history?.indexProxy } = {}) {
  if (!history) return unavailable('需要封存行情及同窗执行输入');
  boundedHistory(history);
  const options = ledgerOptions(history), dates = history.stocks[0].bars.map(b => b.date), signalDate = dates[options.start];
  const evidence = executionEvidence(history);
  const firstClose = Date.parse(signalDate + 'T15:00:00+08:00'), symbols = history.stocks.map(s => String(s.symbol || s.code));
  const membership = frozenUniverse && Array.isArray(frozenUniverse.symbols) && frozenUniverse.symbols.length &&
    new Set(frozenUniverse.symbols).size === frozenUniverse.symbols.length && frozenUniverse.symbols.every(s => symbols.includes(s)) &&
    stamp(frozenUniverse.knownAt) && frozenUniverse.knownAt <= firstClose && typeof frozenUniverse.source === 'string' && frozenUniverse.source.length > 0;
  const hold = (id, ids) => ({ ...ledgerSummary(id, ledgerBacktest({ ...options, holdDays: Math.max(1, options.end - options.start - 1),
    topN: ids.length, maxPositionPct: Math.min(options.maxPositionPct, 100 / ids.length), selectCandidates: (_, day) => day === options.start ? ids : [] })),
    targetUniverse: ids, targetWeightPct: 100 / ids.length, positionCapPct: Math.min(options.maxPositionPct, 100 / ids.length) });
  const entries = [ledgerSummary('cash', ledgerBacktest({ ...options, selectCandidates: () => [] }))];
  entries.push(membership && evidence.status !== 'not-evaluated' ? hold('frozen-equal-weight', frozenUniverse.symbols) : { id: 'frozen-equal-weight', ...unavailable(evidence.reason || '缺少窗口开始前冻结的股票池、来源及首次可知时间') });
  const declared = x => x && symbols.includes(x.symbol) && stamp(x.knownAt) && x.knownAt <= firstClose && typeof x.source === 'string' && x.source.length;
  entries.push(declared(buyHold) && evidence.status !== 'not-evaluated' ? hold('buy-and-hold', [buyHold.symbol]) : { id: 'buy-and-hold', ...unavailable(evidence.reason || '缺少事先声明的买入持有标的及时间') });
  const proxyStock = history.stocks.find(s => String(s.symbol || s.code) === indexProxy?.symbol);
  const proxyRules = indexProxy?.executionRules;
  const verifiedProxy = declared(indexProxy) && indexProxy.tradable === true && indexProxy.assetType === 'etf' &&
    proxyRules?.tPlus1 === true && proxyRules.lotSize === 100 && finite(proxyRules.limitPct) && proxyRules.limitPct === proxyStock?.limitPct &&
    proxyRules.feeFingerprint === hash(options.feeSchedules || costs(history)) && typeof proxyRules.source === 'string' && proxyRules.source.length > 0;
  entries.push(verifiedProxy && evidence.status !== 'not-evaluated' ? hold('index-proxy', [indexProxy.symbol]) :
    { id: 'index-proxy', ...unavailable('原始指数不能当可成交资产；需同池可交易指数 ETF、费用与规则证据') });
  // Run the original scanner on exactly the benchmark ledger window. A separate
  // sensitivity experiment must not silently stand in for this strategy result.
  const nativeStrategy = evidence.status !== 'not-evaluated' ? { ...ledgerSummary('native-strategy', ledgerBacktest(options)),
    selection: 'existing-research-v2-universe-scanner', holdDays: options.holdDays } : { id: 'native-strategy', ...unavailable(evidence.reason) };
  const comparisons = entries.map(entry => {
    const comparable = nativeStrategy.status === 'research-only' && entry.status === 'research-only';
    return { benchmark: entry.id, status: comparable ? 'descriptive-only' : 'not-evaluated',
      netReturnDifferencePct: comparable ? nativeStrategy.metrics.returnPct - entry.metrics.returnPct : null,
      drawdownDifferencePct: comparable ? nativeStrategy.metrics.maxDrawdownPct - entry.metrics.maxDrawdownPct : null,
      reason: comparable ? null : entry.reason || nativeStrategy.reason || '缺少同窗可比较结果' };
  });
  return report({ status: 'research-only', entries, nativeStrategy, comparisons, window: { signalDate, entryDate: dates[options.start + 1], endDate: dates[options.end] },
    costModel: { ...costs(history), feeSource: history.feeSchedules ? 'dated-fee-schedule' : 'proportional-per-side',
      feeSchedules: history.feeSchedules || null, feeFingerprint: hash(history.feeSchedules || costs(history)) }, scope: symbols, frozenUniverse: membership ? frozenUniverse : null, executionEvidence: evidence,
    engine: 'existing-research-v2-position-ledger-backtest', dataFingerprint: hash(history),
    limitations: ['次日开盘、整手、T+1、涨跌停、流动性、公司行为及账户风控均复用原研究账本',
      '等权为初始目标权重，整手与不可成交会留下现金；不按事后表现换股', '窗口末卖出受阻仍持仓估值，不伪造成交或扣成已结算收益',
      '差值为原扫描策略减基准；回撤差值为负表示样本内回撤更小，不认证样本外增益',
      'ETF 费用和限制必须由该工具原始输入提供；股票默认制度不构成 ETF 规则认证'] });
}

function sensitivityStudy(history, { scenarios } = {}) {
  if (!history) return unavailable('需要封存行情才可运行参数扰动');
  boundedHistory(history);
  const evidence = executionEvidence(history);
  if (evidence.status === 'not-evaluated') return unavailable(evidence.reason, { executionEvidence: evidence, variants: [], inspectedConfigurations: 0 });
  const base = ledgerOptions(history), pack = require('../../strategies/a-share-strategy-pack.json');
  const baselineFamily = pack.strategies[0]?.family || pack.strategies[0]?.name;
  const definitions = scenarios || [
    { id: 'baseline' }, { id: 'fees-2x', feeMultiplier: 2 }, { id: 'slippage-2x', slippageMultiplier: 2 },
    { id: 'delay-1', delay: 1 }, { id: 'delay-2', delay: 2 }, { id: 'holding-plus-1', holdDays: base.holdDays + 1 },
    { id: 'holding-plus-2', holdDays: base.holdDays + 2 }, { id: 'entry-50', minScore: 50 }, { id: 'entry-60', minScore: 60 },
    { id: 'exit-stop-5', stopLossPct: 5 }, { id: 'exit-stop-8', stopLossPct: 8 },
    { id: 'liquidity-1pct', maxParticipationPct: 1 }, { id: 'liquidity-5pct', maxParticipationPct: 5 },
    { id: 'weights-minus-20pct', family: baselineFamily, weightMultiplier: .8 }, { id: 'weights-plus-20pct', family: baselineFamily, weightMultiplier: 1.2 }
  ];
  if (!Array.isArray(definitions) || !definitions.length || definitions.length > 30 || new Set(definitions.map(s => s.id)).size !== definitions.length) throw Error('扰动列表为空、重复或超过 30 项');
  const allowed = new Set(['id', 'feeMultiplier', 'slippageMultiplier', 'delay', 'holdDays', 'minScore', 'stopLossPct', 'maxParticipationPct', 'minPriorTurnover', 'family', 'weightMultiplier']);
  for (const s of definitions) {
    if (!s || typeof s.id !== 'string' || !s.id || Object.keys(s).some(k => !allowed.has(k)) ||
      ['feeMultiplier', 'slippageMultiplier', 'weightMultiplier'].some(k => s[k] !== undefined && (!finite(s[k]) || s[k] < .1 || s[k] > 5)) ||
      s.delay !== undefined && (!Number.isInteger(s.delay) || s.delay < 0 || s.delay > 5) ||
      s.holdDays !== undefined && (!Number.isInteger(s.holdDays) || s.holdDays < 1 || s.holdDays > 60) ||
      ['minScore', 'stopLossPct', 'maxParticipationPct'].some(k => s[k] !== undefined && (!finite(s[k]) || s[k] <= 0 || s[k] > 100)) ||
      s.minPriorTurnover !== undefined && (!finite(s.minPriorTurnover) || s.minPriorTurnover < 0 || s.minPriorTurnover > 1e18) ||
      s.weightMultiplier !== undefined && !pack.strategies.some(p => (p.family || p.name) === s.family)) throw Error('扰动数值或模型家族无效');
  }
  const { historicalStock } = require('../strategy/historical-session');
  const { evaluateCandidate } = require('../strategy/research-v2-strategy-service');
  const { validateFeed } = require('../strategy/feed-quality');
  const variants = definitions.map(s => {
    const delay = s.delay || 0, strategies = pack.strategies.map(p => ({ ...p,
      strategyWeight: (p.strategyWeight ?? 1) * ((p.family || p.name) === s.family ? s.weightMultiplier ?? 1 : 1) }));
    const options = { ...base, feeBps: base.feeBps * (s.feeMultiplier || 1), sellTaxBps: base.sellTaxBps * (s.feeMultiplier || 1),
      slippageBps: base.slippageBps * (s.slippageMultiplier || 1), holdDays: s.holdDays ?? base.holdDays,
      feeSchedules: base.feeSchedules?.map(f => ({ ...f, feeBps: f.feeBps * (s.feeMultiplier || 1),
        minFee: f.minFee * (s.feeMultiplier || 1), sellTaxBps: f.sellTaxBps * (s.feeMultiplier || 1), transferBps: (f.transferBps || 0) * (s.feeMultiplier || 1) })) ?? null,
      stopLossPct: s.stopLossPct ?? base.stopLossPct, maxParticipationPct: s.maxParticipationPct ?? base.maxParticipationPct,
      minPriorTurnover: s.minPriorTurnover ?? base.minPriorTurnover,
      selectCandidates: (_, day) => {
        const observed = day - delay; if (observed < 27) return [];
        const now = Date.UTC(2020, 0, 1) + day * 86400000;
        return history.stocks.filter(stock => universeObservation(base.universeHistory, String(stock.symbol || stock.code), stock.bars[observed].date).eligible)
          .map(stock => historicalStock(stock, observed, history.source, now)).filter(stock => validateFeed(stock, { now, maxAgeMs: 86400000 }).usable)
          .map(stock => ({ symbol: stock.symbol, result: evaluateCandidate({ stock, strategies }) }))
          .filter(x => x.result.pass && x.result.finalScore >= (s.minScore ?? 0))
          .sort((a, b) => b.result.finalScore - a.result.finalScore || a.symbol.localeCompare(b.symbol)).map(x => x.symbol);
      } };
    const result = ledgerBacktest(options);
    return { ...ledgerSummary(s.id, result), perturbation: s, modelFingerprint: hash(strategies) };
  });
  const eligible = variants.filter(v => v.filled > 0), numbers = eligible.map(v => v.metrics.returnPct);
  const observationDay=base.end,observationTime=Date.UTC(2020,0,1)+observationDay*86400000;
  const frozenStocks=history.stocks.filter(s=>universeObservation(base.universeHistory,String(s.symbol||s.code),s.bars[observationDay].date).eligible)
   .map(s=>historicalStock(s,observationDay,history.source,observationTime)).filter(s=>validateFeed(s,{now:observationTime,maxAgeMs:86400000}).usable);
  const rankSensitivity=require('./fayo-final-model-review').rankPerturbations({stocks:frozenStocks,strategies:pack.strategies,evaluate:(stock,strategies)=>evaluateCandidate({stock,strategies})});
  return report({ status: eligible.length ? 'research-only' : 'not-evaluated', variants,
    reason: eligible.length ? null : '全部扰动均无通过原门禁的模拟成交，不能宣称稳健',
    robustness: { evaluatedVariants: variants.length, variantsWithFills: eligible.length, minimumReturnPct: numbers.length ? Math.min(...numbers) : null,
      maximumReturnPct: numbers.length ? Math.max(...numbers) : null, medianReturnPct: numbers.length ? numbers.slice().sort((a, b) => a - b)[Math.floor(numbers.length / 2)] : null,
      nonNegativeFraction: numbers.length ? numbers.filter(x => x >= 0).length / numbers.length : null,
      worstDrawdownPct: eligible.length ? Math.max(...eligible.map(v => v.metrics.maxDrawdownPct)) : null },
    inspectedConfigurations: variants.length, rankSensitivity, additionalRankDiagnosticConfigurations:rankSensitivity.evaluatedConfigurations, selection: 'all-predeclared-variants-no-winner-selection',
    engine: 'existing-ledger-and-native-evaluateCandidate', limitations: ['范围描述不等于稳健性证明，不选最优参数或修改生产权重',
      '敏感度检查本身暴露结果，必须作为候选试验计入研究披露', '延迟改变决策观察日，成交仍走次日开盘和既有全部门禁'] });
}

function overfittingStudy({ trialReports = [], signalDays = [], packFingerprint, trialReturns, independentTrials, completeTrialHistory = false, asOf = Date.now() } = {}) {
  if (!stamp(asOf)) throw Error('过拟合研究截止时间无效');
  let budget;
  try { budget = assessGlobalTrialBudget(trialReports, signalDays, packFingerprint); }
  catch (e) { budget = unavailable(e.message); }
  const missing = unavailable('需要全部历史尝试的同期非重叠收益矩阵、有效独立试验数及已消费试验披露');
  if (!trialReturns) return report({ status: 'not-evaluated', budget, dsr: missing, pbo: missing, bootstrap: missing });
  const { matrix, dates, intervals, outcomeKnownAt, trialFingerprints, selectedColumn = 0, blocks = 8 } = trialReturns;
  const cutoff = new Date(asOf + 28800000).toISOString().slice(0, 10);
  if (!Array.isArray(matrix) || !matrix.length || matrix.length>10000 || !Array.isArray(matrix[0]) || !matrix[0].length || matrix[0].length>100 ||
      matrix.some(r=>!Array.isArray(r)||r.length!==matrix[0].length||Array.from({length:r.length},(_,i)=>r[i]).some(x=>!finite(x))) ||
      !Number.isSafeInteger(independentTrials)||independentTrials<1||independentTrials>matrix[0].length||
      !Number.isInteger(blocks)||blocks<4||blocks>10||blocks%2||
      !Array.isArray(dates) || matrix.length !== dates.length || !Array.isArray(intervals) || intervals.length !== matrix.length ||
      !Array.isArray(outcomeKnownAt) || outcomeKnownAt.length !== matrix.length || outcomeKnownAt.some((t, i) => !stamp(t) || t > asOf || t < Date.parse(dates[i] + 'T15:10:00+08:00')) ||
      dates.some((d, i) => !date(d) || d > cutoff || i > 0 && d <= dates[i - 1]) || intervals.some((r, i) => !date(r?.entryDate) || !date(r?.exitDate) || r.entryDate >= r.exitDate || r.exitDate !== dates[i] || i > 0 && r.entryDate <= intervals[i - 1].exitDate) ||
      !Number.isInteger(selectedColumn) || selectedColumn < 0 || !matrix.length || selectedColumn >= matrix[0]?.length) return report({ status: 'not-evaluated', budget, dsr: missing, pbo: missing, bootstrap: missing });
  const inspected = trialReports.filter(r => ['shadow-updated', 'shadow-retained', 'paused-market-shock'].includes(r.status)).map(r => r.fingerprint);
  if (!Array.isArray(trialFingerprints) || trialFingerprints.length !== matrix[0].length || trialFingerprints.length !== inspected.length ||
      new Set(trialFingerprints).size !== trialFingerprints.length || trialFingerprints.some(f => !/^[a-f0-9]{64}$/.test(f || '') || !inspected.includes(f)))
    return report({ status: 'not-evaluated', budget, dsr: missing, pbo: missing, bootstrap: missing, reason: '共同收益列必须逐个对应所有已消费试验，不能遗漏失败候选或混入未披露变体' });
  const pbo = probabilityOfBacktestOverfitting({ matrix, blocks, completeTrialHistory, independentObservations: true });
  const sharpes = matrix[0].map((_, c) => sharpe(matrix.map(r => r[c])));
  if (sharpes.some(x => x === null) || !Number.isInteger(independentTrials) || budget.status === 'not-evaluated' || completeTrialHistory !== true || matrix[0].length < (budget.allTimeTrialCount || 0))
    return report({ status: 'not-evaluated', budget, dsr: missing, pbo: unavailable('全局试验记录或完整候选披露无法核对'), bootstrap: missing });
  const values = matrix.map(r => r[selectedColumn]);
  return report({ status: 'research-only', budget, dsr: deflatedSharpe({ returns: values, trialSharpes: sharpes, independentTrials, completeTrialHistory, independentObservations: true }),
    pbo, bootstrap: blockBootstrap(values) });
}

function buildEvolutionStatistics({ archive = {}, events = [], history = null, asOf = Date.now(), trialReports = [], packFingerprint = null, trialInputs = null, options = {} } = {}) {
  if (!stamp(asOf)) throw Error('统计截至时点无效');
  const settings = { asOf, horizon: options.horizon ?? 5, ...costs(options) };
  const rows = options.rows || workspaceStatisticalRows(events, settings), common = commonCohorts(rows, settings);
  const paper = common.groups.map(g => ({ id: g.id, regime: g.regime, versions: g.versions,
    regimeEvidence: g.regimeEvidence, environmentCoverage: environmentCoverage(common.groups, g),
    ...distribution(g.rows.map(r => r.netReturnPct)) }));
  const signalDays = researchSignalDays(events, { asOf });
  return report({ status: 'research-only', asOf,
    indicatorDictionary: require('../strategy/historical-indicator-dictionary').historicalIndicatorDictionary(),
    competition: strategyCompetition(rows, settings), fusion: fusionStudy(rows, settings),
    expectation: { ...flags, settlements: tradeExpectation(archive.scope === 'demo' ? [] : archive.rows || archive.trades || [], { asOf }),
      paperSignals: report({ status: paper.length ? 'descriptive-only' : 'not-evaluated', source: 'mature-common-candidate-labels', groups: paper,
        meaning: '候选纸面净成本收益，包含被拒绝机会；不与结算收益相加' }) },
    benchmarks: options.diagnostics?.benchmarks || unavailable('运行诊断以复用原账本比较同窗现金、指数代理、冻结等权和买入持有'),
    robustness: options.diagnostics?.robustness || unavailable('运行诊断以执行有界参数、权重、时延、成本及流动性扰动'),
    overfitting: overfittingStudy({ trialReports: trialInputs?.trialReports || trialReports, signalDays: trialInputs?.signalDays || signalDays,
      packFingerprint: trialInputs?.packFingerprint || packFingerprint, ...options.overfitting, asOf }),
    diagnostics: options.diagnostics || unavailable('尚未运行或持久化因果及指标路径诊断'),
    inputSummary: { source: 'workspace-first-server-receipt', events: events.length, rows: rows.length, commonCandidates: common.groups.reduce((n, g) => n + g.rows.length, 0),
      sourceExclusions: rows.sourceExclusions || null, historyAvailable: !!history, costModel: costs(options) } });
}
function diagnosticInputsFromEvents(events, history, { asOf = Date.now() } = {}) {
  if (!Array.isArray(events) || events.length > 50000 || !stamp(asOf)) throw Error('原生诊断档案输入无效');
  const snapshots = {}, pythonEvidence = {}, seen = new Set(), exclusions = { testEvents: 0, testNativeEvidence: 0 };
  if (!history?.stocks) return { snapshots, pythonEvidence, source: 'first-server-receipt-native-inputs', nativeEvidenceCount: 0, exclusions };
  const allowed = new Set(history.stocks.flatMap(s => s.bars.map(b => String(s.symbol || s.code) + '/' + b.date)));
  const runs = events.filter(e => e?.kind === 'analysis' && stamp(e.recordedAt) && e.recordedAt <= asOf && stamp(e.data?.asOf) && e.data.asOf <= e.recordedAt)
    .sort((a, b) => a.recordedAt - b.recordedAt || a.sequence - b.sequence);
  for (const e of runs) {
    if (testObservation(e) || testObservation(e.data)) { exclusions.testEvents++; continue; }
    const d = e.data, key = d.symbol + '/' + d.tradeDate;
    if (!allowed.has(key) || seen.has(key) || (history.provider && d.provider !== history.provider) || d.priceBasis !== 'unadjusted') continue;
    seen.add(key);
    // Keep the slot reserved when the first ordinary receipt is withdrawn
    // or late. A later correction is not evidence known at the decision.
    if (!decisionSignalUsable(d) || Array.isArray(d.bars) && d.bars.some(b => b?.date === d.tradeDate && testObservation(b))) continue;
    const input = d.nativeInputs || {}, context = { symbol: d.symbol, observedThrough: d.tradeDate, knownAt: e.recordedAt };
    const valid = x => {
      if (testObservation(x)) { exclusions.testNativeEvidence++; return false; }
      return x && x.symbol === d.symbol && x.date === d.tradeDate && stamp(x.knownAt) && x.knownAt <= Math.min(asOf, e.recordedAt, d.asOf) &&
        decisionInputUsable(x, d);
    };
    if (valid(input.fourteen)) {
      // Preserve the original frozen child, not a reconstructed streak or
      // a new receipt assigned to older evidence. The runner rechecks it.
      const candidate = {...context, fourteenEvidence: input.fourteen};
      if (require('./native-fourteen-evidence').projectFourteenEvidence(candidate, {
        symbol:d.symbol,date:d.tradeDate,cutoff:Math.min(asOf,Date.parse(d.tradeDate+'T23:59:59.999+08:00'))
      })) context.fourteenEvidence=structuredClone(input.fourteen);
      for (const field of ['sector', 'auction', 'profitRatio']) if (input.fourteen[field] !== undefined) context[field] = structuredClone(input.fourteen[field]);
      for (const field of ['name', 'floatCap']) if (input.fourteen.stock?.[field] !== undefined) context[field] = input.fourteen.stock[field];
    }
    if (valid(input.gpt)) { context.gptSnapshot = structuredClone(input.gpt.scores); context.gptSnapshotObservedThrough = d.tradeDate; context.market = structuredClone(input.gpt.market || {}); }
    if (Object.keys(context).length > 3) snapshots[key] = context;
    if (valid(input.python)) pythonEvidence[key] = { ...structuredClone(input.python), knownAt: e.recordedAt };
  }
  return { snapshots, pythonEvidence, source: 'first-server-receipt-native-inputs', nativeEvidenceCount: Object.keys(snapshots).length + Object.keys(pythonEvidence).length, exclusions };
}
async function runEvolutionDiagnostics({ history, ohlcSeries = [], archive = {}, trustedPython = null, snapshots = {}, pythonEvidence = {}, announcements = [], labels = [], cutoff, asOf = Date.now(), options = {}, stage4Inputs = null, validationInputs = null } = {}) {
  if (!stamp(asOf)) throw Error('诊断截至时点无效');
  const deadlineAt = Date.now() + 45000;
  const { modelCausalDiagnostics } = require('./evolution-model-causality');
  if(history)boundedHistory(history);
  if(!Array.isArray(ohlcSeries)||ohlcSeries.length>4||ohlcSeries.some(s=>!Array.isArray(s?.bars)||s.bars.length>601))throw Error('描述性OHLC研究超出原交互预算');
  const stage4Indicators=require('./research-stage4-indicator-evidence').buildStage4IndicatorEvidence({ohlcSeries,asOf});
  // S2-A01 retains its own original identity; these two MA candidates are
  // descriptive offline comparisons, never S4-A01 or approved signal inputs.
  // Compute every input observation, but persist the summary/current/hash only.
  // Original bars already live in the archive; do not spend its 2MiB event
  // budget on up to 6000 duplicated expanded points. No denominator is clipped.
  const stage2MovingAverages=(ohlcSeries.length?ohlcSeries:history?.stocks||[]).map(s=>
    require('./research-moving-average-comparison').movingAverageComparison(s.bars,{asOf,
      period:options.stage2MovingAverages?.period??20,symbol:String(s.symbol||s.code),
      priceBasis:s.priceBasis||history?.priceBasis,source:s.source||history?.source,sampleSet:s.sampleSet,includePoints:false}));
  // Keep the original close-based comparison unchanged. The remaining eight
  // candidates share an HL2 input with the four inherited baselines, including
  // FRAMA's actual high/low ranges. Persist a bounded summary, never all points.
  const stage2AdaptiveAverages=(ohlcSeries.length?ohlcSeries:history?.stocks||[]).map(s=>
    require('./research-adaptive-moving-averages').adaptiveMovingAverageComparison(s.bars,{
      ...(options.stage2AdaptiveAverages||{}),asOf,symbol:String(s.symbol||s.code),
      priceBasis:s.priceBasis||history?.priceBasis,source:s.source||history?.source,sampleSet:s.sampleSet,includePoints:false}));
  const stage2CausalCycles=(ohlcSeries.length?ohlcSeries:history?.stocks||[]).map(s=>
    require('./research-causal-cycle').causalMesaComparison(s.bars,{
      ...(options.stage2CausalCycles||{}),asOf,symbol:String(s.symbol||s.code),
      priceBasis:s.priceBasis||history?.priceBasis,source:s.source||history?.source,sampleSet:s.sampleSet,includePoints:false}));
  const stage4CrossAsset=stage4Inputs?.inputCount>2000?unavailable('跨资产档案超过2000事件交互预算；未截断分母或影响原核心诊断'):
    require('./research-stage4-crossasset').buildCrossAssetResearch({events:stage4Inputs?.events||[],code:stage4Inputs?.code,archive,history,asOf});
  let stage4Validation;
  const validationEvents=validationInputs?.events||[];
  // Reuse the original 6000-bar interactive envelope. This optional review
  // never clips a candidate denominator or changes the core diagnostic.
  const validationBarInputs=validationEvents.reduce((n,e)=>n+(Array.isArray(e.data?.bars)?e.data.bars.length:0),0);
  if(validationEvents.length>2000||validationBarInputs>6000)stage4Validation=unavailable('共同样本校验超过原6000根交互预算；未截断候选分母');
  else try{
    const cohorts=commonCohorts(workspaceStatisticalRows(validationEvents,{asOf}),{asOf,horizon:5});
    stage4Validation=await require('./research-stage4-validation-review').buildStage4ValidationReview({archive,events:validationEvents,cohorts,
      validationArchive:validationInputs?.validationArchive||{},asOf,code:validationInputs?.code,deadlineAt});
  }catch{stage4Validation=unavailable('原研究校验资料暂不可核验；其余原诊断继续保留');}
  const volatilityResearch = (ohlcSeries.length?ohlcSeries:history?.stocks||[]).map(s=>{
    const result=require('./ohlc-volatility-research').ohlcVolatilityResearch(s.bars,{asOf,symbol:s.symbol||s.code,priceBasis:s.priceBasis||history?.priceBasis,source:s.source||history?.source,sampleSet:s.sampleSet});
    return {symbol:String(s.symbol||s.code),...result,...(s.inputIssue&&result.status==='not-evaluated'?{reason:s.inputIssue}:{})};
  });
  if (!history) return unavailable('缺少封存行情；数值档案诊断与Python运行状态分别列示', {
    volatilityResearch,stage2MovingAverages,stage2AdaptiveAverages,stage2CausalCycles,stage4Indicators,stage4CrossAsset,stage4Validation,
    modelCausality: await modelCausalDiagnostics({ archive, asOf, trustedPython, deadlineAt }) });
  if (history.asOf > new Date(asOf + 28800000).toISOString().slice(0, 10)) return unavailable('历史行情晚于诊断查询时点');
  const { nativeCausalDiagnostics, indicatorPathDiagnostics } = require('./research-causal-diagnostics');
  const causal = nativeCausalDiagnostics({ history, snapshots, pythonEvidence, announcements, labels, cutoff: cutoff || history.stocks[0].bars.at(-2)?.date });
  await new Promise(resolve => setImmediate(resolve));
  const indicators = history.stocks.map(s => ({ symbol: String(s.symbol || s.code), ...indicatorPathDiagnostics(s.bars, options.indicators) }));
  const benchmarks = benchmarkComparison(history, options.benchmarks);
  await new Promise(resolve => setImmediate(resolve));
  const robustness = sensitivityStudy(history, options.sensitivity);
  const modelCausality = await modelCausalDiagnostics({ archive, history, trustedPython, asOf,
    cutoff: cutoff || history.stocks[0].bars.at(-2)?.date, deadlineAt });
  return report({ status: causal.status === 'fail' || modelCausality.status === 'fail' || indicators.some(x => x.status === 'fail') ? 'fail' : 'research-only', asOf,
    dataFingerprint: hash(history), causal, modelCausality,
    allModelsCausalityVerified: causal.status === 'pass' && modelCausality.status === 'pass',
    indicators, volatilityResearch, stage2MovingAverages, stage2AdaptiveAverages, stage2CausalCycles, stage4Indicators, stage4CrossAsset, stage4Validation, benchmarks, robustness, inspectedConfigurations: robustness.inspectedConfigurations || 0 });
}
module.exports = { buildEvolutionStatistics, runEvolutionDiagnostics, workspaceStatisticalRows, commonCohorts, strategyCompetition,
  validatedRegimeEvidence, environmentCoverage, EXCLUSION_KINDS, normalizeExclusion, exclusionStrata,
  fusionStudy, deflatedSharpe, probabilityOfBacktestOverfitting, blockBootstrap, tradeExpectation, benchmarkComparison, sensitivityStudy, overfittingStudy, readEvolutionTrialInputs, diagnosticInputsFromEvents, researchSignalDays };

// DTL 41/42/44/45 consumer, wired into readPickReviewResearch: downstream
// statistics over the ORIGINAL review-case contract. Every case is
// re-verified (self-reported type/reason is never trusted), duplicate
// identities invalidate the whole group, unknown/ordinary-non-hit stay in
// the denominator, and an unverified design-defect claim is downgraded to
// unknown reason (never counted, never learned from) without poisoning the
// independently derived missed type. QS supplies any minimum sample.
function projectCaseFeatureEvidence({classification=null,thresholds=null,minSamples=null,asOf=null,evidenceIndex=null}={}){
 const cases=Array.isArray(classification?.cases)?classification.cases:[];
 const base=report({kind:'dtl-case-feature-evidence',
  originalConditions:['41.a','41.b','41.c','41.d','42.a','42.b','44.a','44.d','44.e','44.f','44.g','45.a','45.b'],
  denominator:cases.length,statisticalAdvantageVerified:false,filterValueVerified:false,causalClaim:false,
  thresholdsSource:thresholds!=null?'caller-declared':'embedded-unverified'});
 if(cases.length>100000)return {...base,status:'invalid',reason:'case-count-over-budget'};
 // Identity excludes horizon: the same freeze/code/role at two horizons is
 // one case observed twice, never two independent samples.
 const keys=new Map(),dup=new Set();
 for(const c of cases){const k=JSON.stringify([c?.freezeHash,c?.code,c?.role]);
  if(keys.has(k))dup.add(k);else keys.set(k,c);}
 let unverified=0,duplicateExcluded=0,unverifiedMissedReasonExcluded=0;
 const verified=[],unverifiedByType={};
 for(const c of cases){
  const k=JSON.stringify([c?.freezeHash,c?.code,c?.role]);
  if(dup.has(k)){duplicateExcluded++;continue;}
  const v=c&&CASE_TYPES.includes(c.type)
   ?verifyCaseClassification(c,thresholds??undefined,{asOf,evidenceIndex}):{reason:'case-type-invalid'};
  if(v.reason){
   // Only the reason layer is unverified (e.g. design-defect string):
   // keep the derived missed case, downgrade its reason to unknown.
   if(v.derivedType==='missed'&&c.type==='missed'
      &&['design-defect-evidence-unverified','design-defect-evidence-archive-index-missing',
        'design-defect-evidence-archive-unresolved','design-defect-evidence-content-mismatch',
        'design-defect-evidence-case-binding-mismatch','design-defect-evidence-superseded-or-withdrawn',
        'design-defect-evidence-decided-before-maturity','design-defect-evidence-asof-required',
        'missed-reason-evidence-mismatch'].includes(v.reason)){
    unverifiedMissedReasonExcluded++;
    verified.push({...c,missedReason:'unknown',
     missedReasonEvidenceStatus:'unverified-excluded',unverifiedMissedReason:c.missedReason});
    continue;}
   unverified++;unverifiedByType[c?.type||'invalid']=(unverifiedByType[c?.type||'invalid']||0)+1;continue;}
  verified.push(c);}
 const byType=Object.fromEntries(CASE_TYPES.map(t=>[t,verified.filter(c=>c.type===t)]));
 const numSummary=(rows,field)=>{const xs=rows.map(r=>r[field]).filter(finite);
  return {known:xs.length,missing:rows.length-xs.length,denominator:rows.length,mean:mean(xs)};};
 const catSummary=(rows,field)=>{const counts={};let missing=0,overflow=0;
  for(const r of rows){const v=r[field];
   if(typeof v==='string'&&v&&v.length<=256){if(counts[v]!=null||Object.keys(counts).length<100)counts[v]=(counts[v]||0)+1;else overflow++;}
   else missing++;}
  return {counts,missing,overflow,denominator:rows.length};};
 const classes=Object.fromEntries(CASE_TYPES.map(t=>{const rows=byType[t];return [t,{
  samples:rows.length,shareOfVerifiedPct:verified.length?100*rows.length/verified.length:null,
  changePct:numSummary(rows,'changePct'),excessPct:numSummary(rows,'excessPct'),
  grossOnly:rows.filter(r=>r.grossOnly).length,
  features:{score:numSummary(rows,'score'),opposition:numSummary(rows,'opposition'),
   sector:catSummary(rows,'sector'),ruleFingerprint:catSummary(rows,'ruleFingerprint')}}];}));
 const missedReasons=Object.fromEntries(MISSED_REASONS.map(r=>[r,{
  samples:byType.missed.filter(c=>c.missedReason===r).length,denominator:byType.missed.length}]));
 const blocked=verified.filter(c=>c.role==='blocked');
 // Blocked rows whose exclusion identity is unknown-kind/conflict/missing
 // stay type unknown and never enter learning, but 45.a observation must
 // not silently drop them from the strata denominator: when identity and
 // mature outcome are otherwise sane and thresholds were declared, they
 // form their own status stratum (correctRejection/missed stay 0 because
 // the type was refused, never guessed into a known kind).
 const thresholdsSane=(t)=>t&&finite(t.successPct)&&finite(t.missedPct)
  &&t.successPct>=-100&&t.successPct<=100&&t.missedPct>t.successPct&&t.missedPct<=1000;
 const strataOnlyBlocked=cases.filter(c=>c&&c.role==='blocked'&&c.type==='unknown'
  &&['unknown-kind','conflict','missing'].includes(c.exclusionKindStatus)
  &&/^\d{6}$/.test(c.code||'')&&fingerprint(c.freezeHash)
  &&finite(c.changePct)&&c.changePct>=-100&&c.changePct<=1000
  &&(c.excessPct==null||(finite(c.excessPct)&&finite(c.benchmarkPct)
    &&Math.abs(c.excessPct-(c.changePct-c.benchmarkPct))<=1e-9))
  &&thresholdsSane(thresholds??c.thresholds)
  &&!dup.has(JSON.stringify([c.freezeHash,c.code,c.role])));
 const exclusionStrataByKind={};
 for(const c of [...blocked,...strataOnlyBlocked]){const k=c.exclusionKindStatus==='known'?c.exclusionKind:c.exclusionKindStatus||'unknown';
  const s=exclusionStrataByKind[k]||(exclusionStrataByKind[k]={samples:0,correctRejection:0,missed:0,excessPctKnown:0,excessSum:0});
  s.samples++;if(c.type==='correct-rejection')s.correctRejection++;if(c.type==='missed')s.missed++;
  if(finite(c.excessPct)){s.excessPctKnown++;s.excessSum+=c.excessPct;}}
 for(const s of Object.values(exclusionStrataByKind)){
  s.meanExcessPct=s.excessPctKnown?s.excessSum/s.excessPctKnown:null;delete s.excessSum;
  s.filterValueVerdict='unknown';}
 const qsMin=Number.isSafeInteger(minSamples)&&minSamples>0?minSamples:null;
 const benchmarkReady=qsMin!=null&&classes.success.excessPct.known>=qsMin&&classes.failure.excessPct.known>=qsMin;
 const nextAction=!verified.length?'declare-qs-case-thresholds-and-accumulate-mature-cases'
  :unverifiedMissedReasonExcluded?'obtain-qs-c-design-defect-evidence-or-keep-reason-unknown'
  :!benchmarkReady?'await-qs-min-samples-and-benchmark-excess':'review-descriptive-case-features-with-qs';
 return {...base,status:verified.length?'descriptive-only':'unknown',
  verifiedCases:verified.length,unverifiedExcluded:unverified,duplicateExcluded,
  unverifiedMissedReasonExcluded,unverifiedByType,
  reconciled:verified.length+unverified+duplicateExcluded===cases.length,
  classes,missedReasons,blockedDenominator:blocked.length+strataOnlyBlocked.length,
  verifiedBlockedDenominator:blocked.length,strataOnlyBlocked:strataOnlyBlocked.length,
  exclusionStrataByKind,
  // 42.a "共同"至少需要两个成功样本才谈得上共同；空/单样本明示不足，
  // QS minSamples 未声明或未达时也只作描述，不冒充共同特征成立。
  successSampleStatus:classes.success.samples===0?'unknown-no-success-samples'
   :classes.success.samples===1?'insufficient-single-success-sample'
   :qsMin==null||classes.success.samples<qsMin
    ?'descriptive-only-qs-min-samples-undeclared-or-unmet':'descriptive-only',
  nextAction,
  benchmarkComparison:{status:benchmarkReady?'descriptive-only':'unknown',
   reason:benchmarkReady?null:'qs-min-samples-or-benchmark-excess-missing',
   successMeanExcessPct:classes.success.excessPct.mean,failureMeanExcessPct:classes.failure.excessPct.mean,
   statisticalAdvantageVerified:false},
  limitations:['同日多股非独立样本，案例数不等于独立样本数',
   '共同特征为描述性占比/均值，未做多重比较校正，不证明统计优势',
   '未核验设计缺陷只计unknown原因，不进入学习；漏选原因与排除分层不证明过滤条件因果价值，待QS/C裁定']};
}

// DTL 09.p/53.e consumer, wired into readPickReviewResearch strategy
// evaluation: distinguish within-regime decline from regime-mix shift
// (shift-share) only for strictly ordered, non-overlapping periods of the
// same strategy/version/cost/horizon/regime definition with mature labels
// and disjoint sample identities. Any overlap, inversion, mixed basis,
// immature or invalid row makes the whole comparison unknown: no
// degradation conclusion is emitted from a partially valid sample.
function projectStrategyDegradationEvidence({baseline=null,current=null,qs=null,asOf=null}={}){
 const base=report({kind:'dtl-strategy-degradation-evidence',originalConditions:['09.p','53.e'],
  degradationVerified:false,autoPromotion:false});
 const text=(x,n=160)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
 const prep=p=>{
  if(!p||!text(p.periodId)||!date(p.startDate)||!date(p.endDate)||p.startDate>p.endDate
     ||!text(p.strategyId)||!text(p.version)||!fingerprint(p.costFingerprint)
     ||!Number.isSafeInteger(p.horizonDays)||p.horizonDays<1||p.horizonDays>250
     ||!fingerprint(p.regimeDefinitionFingerprint)||!text(p.priceBasis,80)
     ||!Array.isArray(p.rows)||p.rows.length>100000)return null;
  const seen=new Set(),byRegime=new Map();let invalid=0;
  for(const r of p.rows){
   const k=JSON.stringify([r?.symbol,r?.signalDate]);
   const mature=r&&date(r.targetDate)&&r.targetDate>r.signalDate
    &&Number.isSafeInteger(r.outcomeKnownAt)
    &&r.outcomeKnownAt>=Date.parse(r.targetDate+'T15:10:00+08:00')
    &&(asOf==null||r.outcomeKnownAt<=asOf);
   if(!r||typeof r.symbol!=='string'||!/^\d{6}$/.test(r.symbol)||!date(r.signalDate)
      ||r.signalDate<p.startDate||r.signalDate>p.endDate||!text(r.regime,80)
      ||!finite(r.netReturnPct)||r.netReturnPct<-100||r.netReturnPct>1000
      ||!mature||seen.has(k)
      ||(r.freezeHash!=null&&!fingerprint(r.freezeHash))
      ||(r.decisionId!=null&&!text(r.decisionId,180))){invalid++;continue;}
   seen.add(k);const g=byRegime.get(r.regime)||[];g.push(r.netReturnPct);byRegime.set(r.regime,g);}
  return {...p,invalid,seen,samples:[...byRegime.values()].reduce((n,x)=>n+x.length,0),byRegime};};
 const a=prep(baseline),b=prep(current);
 const unknown=(reason,extra={})=>({...base,status:'unknown',reason,verdict:'unknown',
  baselineSamples:a?.samples??null,currentSamples:b?.samples??null,
  baselineInvalidRows:a?.invalid??null,currentInvalidRows:b?.invalid??null,
  nextAction:'provide-ordered-non-overlapping-same-basis-mature-periods',...extra});
 if(!a||!b)return unknown('period-identity-or-basis-missing');
 if(a.periodId===b.periodId||a.endDate>=b.startDate)
  return unknown('periods-not-strictly-ordered-or-overlapping');
 if(a.strategyId!==b.strategyId||a.version!==b.version
    ||a.costFingerprint!==b.costFingerprint||a.horizonDays!==b.horizonDays
    ||a.regimeDefinitionFingerprint!==b.regimeDefinitionFingerprint
    ||a.priceBasis!==b.priceBasis)
  return unknown('strategy-version-cost-horizon-regime-basis-mismatch');
 if(a.invalid||b.invalid||!a.samples||!b.samples)
  return unknown('invalid-or-immature-rows-present');
 const overlap=[...a.seen].filter(k=>b.seen.has(k));
 const decisionIds=p=>new Set(p.rows.map(r=>r.decisionId).filter(Boolean));
 const da=decisionIds(a),db=decisionIds(b);
 if(overlap.length||[...da].some(x=>db.has(x)))
  return unknown('sample-identity-overlap-across-periods',{overlappingSamples:overlap.length});
 const regimes=[...new Set([...a.byRegime.keys(),...b.byRegime.keys()])].sort();
 const meanOf=(p,r)=>p.byRegime.has(r)?mean(p.byRegime.get(r)):null;
 const overall=p=>mean([...p.byRegime.values()].flat());
 let within=0,mix=0,unmatched=0;
 for(const r of regimes){
  const wa=(a.byRegime.get(r)?.length||0)/a.samples,wb=(b.byRegime.get(r)?.length||0)/b.samples;
  const ma=meanOf(a,r),mb=meanOf(b,r);
  if(ma==null||mb==null){unmatched+=Math.abs(wb-wa);continue;}
  within+=wa*(mb-ma);mix+=(wb-wa)*mb;}
 const qsOk=Number.isSafeInteger(qs?.minSamples)&&qs.minSamples>0
  &&finite(qs?.declineThresholdPct)&&qs.declineThresholdPct>=0;
 const verdict=!qsOk||unmatched>0||a.samples<qs.minSamples||b.samples<qs.minSamples?'unknown':
  within<=-Math.abs(qs.declineThresholdPct)?'within-regime-decline-descriptive':'no-qs-decline-observed';
 return {...base,status:'descriptive-only',strategyId:a.strategyId,version:a.version,
  horizonDays:a.horizonDays,
  baseline:{periodId:a.periodId,startDate:a.startDate,endDate:a.endDate,samples:a.samples,invalidRows:a.invalid,meanNetReturnPct:overall(a)},
  current:{periodId:b.periodId,startDate:b.startDate,endDate:b.endDate,samples:b.samples,invalidRows:b.invalid,meanNetReturnPct:overall(b)},
  totalChangePct:overall(b)-overall(a),withinRegimeEffectPct:within,regimeMixEffectPct:mix,
  unmatchedRegimeWeight:unmatched,decompositionResidualPct:(overall(b)-overall(a))-within-mix,
  regimes:regimes.map(r=>({regime:r,baselineSamples:a.byRegime.get(r)?.length||0,
   currentSamples:b.byRegime.get(r)?.length||0,baselineMeanPct:meanOf(a,r),currentMeanPct:meanOf(b,r)})),
  verdict,degradationVerified:false,
  nextAction:verdict==='unknown'?'await-qs-thresholds-matched-regimes-and-min-samples':'review-degradation-with-qs-no-auto-action',
  limitations:['分解为描述性shift-share，不证明策略真实退化或因果',
   '环境标签口径与衰减阈值/最小样本待QS裁定；未匹配环境权重>0时verdict保持unknown']};
}
module.exports.projectCaseFeatureEvidence=projectCaseFeatureEvidence;
module.exports.projectStrategyDegradationEvidence=projectStrategyDegradationEvidence;

// DTL 09.j/l/m/n/o/r preparation consumer: recent-period strategy/case
// evidence over the ORIGINAL review-case contract. Cases are re-verified,
// duplicates excluded as a group, period membership uses the mature target
// date only, and denominator completeness stays unknown unless the caller
// declares the frozen-signal denominator. QS supplies any minimum sample;
// anomaly-caused missed (09.r) is only a candidate subset (missed-scan /
// missing-data / late-signal reasons) — market-anomaly causation is never
// claimed without a QS definition.
function projectRecentStrategyCaseEvidence({classification=null,period=null,declaredDenominator=null,thresholds=null,qs=null,asOf=null,evidenceIndex=null}={}){
 const cases=Array.isArray(classification?.cases)?classification.cases:[];
 const base=report({kind:'dtl-recent-strategy-case-evidence',
  originalConditions:['09.j','09.l','09.m','09.n','09.o','09.r'],
  statisticalAdvantageVerified:false,causalClaim:false,acceptanceRegistered:false});
 if(cases.length>100000)return {...base,status:'invalid',reason:'case-count-over-budget'};
 const periodOk=date(period?.from)&&date(period?.to)&&period.from<=period.to;
 const keys=new Map(),dup=new Set();
 for(const c of cases){const k=JSON.stringify([c?.freezeHash,c?.code,c?.role,c?.horizonDays??null]);
  if(keys.has(k))dup.add(k);else keys.set(k,c);}
 let unverified=0,duplicateExcluded=0,outOfPeriod=0,periodUnknown=0;const verified=[];
 for(const c of cases){
  const k=JSON.stringify([c?.freezeHash,c?.code,c?.role,c?.horizonDays??null]);
  if(dup.has(k)){duplicateExcluded++;continue;}
  if(!c||!CASE_TYPES.includes(c.type)||verifyCaseClassification(c,thresholds??undefined,{asOf,evidenceIndex}).reason){unverified++;continue;}
  if(!periodOk||!date(c.target)){periodUnknown++;continue;}
  if(c.target<period.from||c.target>period.to){outOfPeriod++;continue;}
  verified.push(c);}
 const declared=Number.isSafeInteger(declaredDenominator?.frozenSignals)&&declaredDenominator.frozenSignals>=0
  ?declaredDenominator.frozenSignals:null;
 const accounted=verified.length+unverified+duplicateExcluded+outOfPeriod+periodUnknown;
 const completeness=declared==null?'unknown':accounted>declared?'denominator-conflict':
  accounted===declared?'declared-denominator-reconciled':'declared-denominator-not-fully-supplied';
 const qsMin=Number.isSafeInteger(qs?.minSamples)&&qs.minSamples>0?qs.minSamples:null;
 const section=(condition,rows,denominator)=>({
  originalCondition:condition,samples:rows.length,denominator,
  sharePct:denominator?100*rows.length/denominator:null,
  meanChangePct:mean(rows.map(r=>r.changePct).filter(finite)),
  meanExcessPct:mean(rows.map(r=>r.excessPct).filter(finite)),
  excessKnown:rows.filter(r=>finite(r.excessPct)).length,
  grossOnly:rows.filter(r=>r.grossOnly).length,
  verdict:qsMin!=null&&rows.length>=qsMin&&completeness==='declared-denominator-reconciled'
   ?'descriptive-only':'unknown'});
 const by=t=>verified.filter(c=>c.type===t);
 const selected=verified.filter(c=>c.role==='selected');
 const missed=by('missed');
 const anomalyReasons=['missed-scan','missing-data','late-signal'];
 const anomalyCandidates=missed.filter(c=>anomalyReasons.includes(c.missedReason));
 return {...base,status:verified.length?'descriptive-only':'unknown',
  period:periodOk?{from:period.from,to:period.to,basis:'mature-target-date'}:null,
  denominator:{suppliedCases:cases.length,verifiedInPeriod:verified.length,
   unverifiedExcluded:unverified,duplicateExcluded,outOfPeriod,periodUnknown,
   declaredFrozenSignals:declared,completeness,reconciled:accounted===cases.length},
  strategyPerformance:{...section('09.j',selected,verified.length),
   success:by('success').length,failure:by('failure').length},
  identifiedOpportunities:section('09.l',by('success'),verified.length),
  missedOpportunities:{...section('09.m',missed,verified.length),
   missedReasons:Object.fromEntries(MISSED_REASONS.map(r=>[r,missed.filter(c=>c.missedReason===r).length]))},
  failureSignals:section('09.n',by('failure'),verified.length),
  correctRejections:section('09.o',by('correct-rejection'),verified.length),
  anomalyMissedCandidates:{...section('09.r',anomalyCandidates,missed.length),
   candidateReasons:anomalyReasons,verdict:'unknown',
   reason:'qs-market-anomaly-definition-and-frozen-denominator-required'},
  ordinaryNonHit:by('ordinary-non-hit').length,unknownCases:by('unknown').length,
  limitations:['同日多股非独立样本；冻结全分母未声明时完整性为unknown，不冒充全市场策略表现',
   '09.r仅为漏扫/缺数/迟到信号候选子集，行情异常因果待QS定义与C冻结原件',
   '描述性均值未做多重比较校正，不证明统计优势；阈值与最小样本外供QS']};
}

// DTL 80.i preparation assembly: form the four-type sample study from the
// original case-feature consumer, disclosing missing types and denominator
// gaps. Forming the study does not establish that real four-type samples
// exist or are independently verified.
function projectFourTypeSampleStudy({classification=null,thresholds=null,minSamples=null,asOf=null,evidenceIndex=null}={}){
 const evidence=projectCaseFeatureEvidence({classification,thresholds,minSamples,asOf,evidenceIndex});
 const four=['success','failure','missed','correct-rejection'];
 const types=Object.fromEntries(four.map(t=>[t,{
  samples:evidence.classes?.[t]?.samples??0,
  shareOfVerifiedPct:evidence.classes?.[t]?.shareOfVerifiedPct??null,
  meanExcessPct:evidence.classes?.[t]?.excessPct?.mean??null}]));
 const missingTypes=four.filter(t=>!types[t].samples);
 return report({kind:'dtl-four-type-sample-study',originalConditions:['80.i'],
  status:evidence.status,formed:true,realSamplesEstablished:false,
  acceptanceRegistered:false,statisticalAdvantageVerified:false,
  denominator:evidence.denominator,verifiedCases:evidence.verifiedCases,
  unverifiedExcluded:evidence.unverifiedExcluded,duplicateExcluded:evidence.duplicateExcluded,
  reconciled:evidence.reconciled,types,missingTypes,
  ordinaryNonHit:evidence.classes?.['ordinary-non-hit']?.samples??0,
  unknownCases:evidence.classes?.unknown?.samples??0,
  missedReasons:evidence.missedReasons??null,
  benchmarkComparison:evidence.benchmarkComparison??null,
  studyFingerprint:hash({types,denominator:evidence.denominator,
   verifiedCases:evidence.verifiedCases,missingTypes}),
  limitations:['形成研究汇编不等于四类真实样本已成立；缺失类型与未知分母如实保留',
   ...(evidence.limitations||[])]});
}
module.exports.projectRecentStrategyCaseEvidence=projectRecentStrategyCaseEvidence;
module.exports.projectFourTypeSampleStudy=projectFourTypeSampleStudy;
