'use strict';
/**
 * DTL 80.d/80.e evidence fill (quality remediation).
 *
 * The declared-leaf registry marks research36 and score-dependent playbook
 * leaves not-wired because they are not in the native daily runner;
 * bars-only playbooks are engine-wired via evaluatePlaybooks. They do have original
 * engines and consumers (research36 evaluateResearch36, playbook
 * evaluatePlaybooks via strategy-service/dashboard-view); this module runs
 * those original engines over the caller-supplied history, joins each
 * leaf verdict to a pre-declared environment definition and a matured
 * H5 label, and returns per-leaf evaluations plus observed matrix cells.
 * Missing inputs stay insufficient/unknown; nothing is zero-filled and
 * no leaf is renamed or given a formal strategy id.
 */
const { declaredLeaves } = require('./strategy-registry-coverage');
const { barVisibleAt } = require('./native-strategy-daily-runner');
const { researchInstant } = require('./observed-market-timing');
const { assertUnadjustedExecutionPriceBasis } = require('./historical-execution-price-basis');
const { createHash } = require('node:crypto');
const { evaluateResearch36, proofProblem, datedFeatures } = require('../strategy/research36');
const { evaluatePlaybooks } = require('../strategy/research-playbook-engine');

const ENV_DEFINITION = Object.freeze({
  version: 'dtl80d-env-v1', declaredBeforeRun: true,
  definition: 'formation-date equal-weight cumulative sign of supplied-history daily returns over prior 20 sessions (close known at formation); up/down, insufficient history unknown',
  horizonSessions: 5,
  label: 'unadjusted close change formation->H5, immature excluded and counted',
  outcomePolicy: 'h5-action-window-v1',
});
const MAX_CELLS = 3000;

// Same evidenceByDate[date][code] shape and original 15:00 decision
// boundary as backtestResearch36. Never fan out the latest stock scores.
const scores = ['lowVolatilityScore','roeQualityScore','sealQualityScore','auctionQualityScore',
  'sectorHeatScore','promotionScore','resealScore','leaderStrengthScore','moneyPersistenceScore','fundFlowScore'];
const barsOnlyPlaybooks = new Set(declaredLeaves().filter(leaf => leaf.supportStatus === 'engine-wired').map(leaf => leaf.sourceId));
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function validateIndex(history, evidence) {
  if (!object(evidence)) throw Error('逐日研究证据必须按日期和证券索引');
  const dates = new Set(history.stocks[0].bars.map(b => b.date));
  const symbols = new Set(history.stocks.map(s => String(s.symbol || s.code)));
  for (const [date, rows] of Object.entries(evidence)) {
    if (!dates.has(date) || !object(rows)) throw Error('研究证据日期不在本次历史范围');
    for (const [code, features] of Object.entries(rows)) {
      if (!symbols.has(code) || !object(features)) throw Error('研究证据证券或字段映射无效');
    }
  }
}
function datedScores(features, code, date, asOf) {
  const out = {};
  for (const field of scores) {
    const p = features[field];
    if (!object(p) ||
        proofProblem(p, {field, unit:'score', type:'number', maxAgeMs:86400000}, code, asOf) ||
        p.observedAt < Date.parse(date+'T00:00:00+08:00') || p.value < 0 || p.value > 100) continue;
    out[field] = p.value;
  }
  return out;
}
function environmentByDate(history, visibility) {
  const dates = history.stocks[0].bars.map(b => b.date);
  const eq = dates.map((_, i) => {
    if (!i) return null;
    const rs = history.stocks.map((s,j) => {
      if (!visibility[j][i-1] || !visibility[j][i]) return null;
      const a = s.bars[i - 1]?.close, b = s.bars[i]?.close;
      return Number.isFinite(a) && Number.isFinite(b) && a > 0 ? b / a - 1 : null;
    }).filter(x => x !== null);
    return rs.length === history.stocks.length ? rs.reduce((x, y) => x + y, 0) / rs.length : null;
  });
  return dates.map((date, i) => {
    const win = eq.slice(Math.max(0, i - 19), i + 1).filter(x => x !== null);
    if (i < 20 || win.length < 20) return { date, environment: 'unknown' };
    const cum = win.reduce((p, r) => p * (1 + r), 1) - 1;
    return { date, environment: cum > 0 ? 'up' : cum < 0 ? 'down' : 'flat', cumPct: cum * 100 };
  });
}

function leafVerdictsAt(stock, i, nativeDetail, nativeSubs, dayEndBars, closeBars, features) {
  const out = new Map();
  const r = nativeDetail?.results || {};
  out.set('native:fourteen', r.fourteen?.verdict || 'unknown');
  out.set('native:bazi', r.bazi?.verdict || 'unknown');
  out.set('native:python', r.python?.verdict || 'unknown');
  for (const sub of nativeSubs || []) out.set('gpt:' + sub.name, sub.verdict);
  if (!dayEndBars.length && !closeBars.length) return out;
  const date = stock.bars[i].date;
  const code = String(stock.symbol || stock.code);
  const asOf = Date.parse(date + 'T15:00:00+08:00');
  features = datedFeatures(features,date);
  try {
    const res = evaluateResearch36({ stock: { code, bars:closeBars, features }, asOf });
    for (const e of res.evaluations) out.set('research36:' + e.id,
      e.status === 'research_candidate' ? 'pass' : e.status === 'not_matched' ? 'fail' : 'unknown');
  } catch { /* identity/clock contract unmet: all research36 stay unknown */ }
  try {
    const input = {code, market:stock.market, ...datedScores(features,code,date,asOf)};
    const atClose = evaluatePlaybooks({...input,bars:closeBars}).playbooks;
    const afterClose = dayEndBars === closeBars ? [] :
      evaluatePlaybooks({code,market:stock.market,bars:dayEndBars}).playbooks.filter(p => barsOnlyPlaybooks.has(p.id));
    for (const p of [...atClose,...afterClose]) out.set('playbook:' + p.id,
      p.status === 'candidate' ? 'pass' : p.status === 'not_matched' ? 'fail' : 'unknown');
  } catch { /* playbooks stay unknown */ }
  return out;
}

const ENGINE_BY_TIER = {
  'native-leaf': 'native-strategy-daily-runner (fourteen/bazi/gpt/python original evaluators)',
  research36: 'strategy/research36.js evaluateResearch36 (consumer: strategy-service includeResearch36, research36-observation)',
  playbook: 'strategy/research-playbook-engine.js evaluatePlaybooks (consumer: strategy-service, dashboard-view)',
};

// Keep a strategy's historical verdict even if the subsequent unadjusted
// price path is unusable. Never convert an absent action receipt to "none".
function h5Observation(bars, i, visible, actionDates, hasBasis) {
  const end = i + ENV_DEFINITION.horizonSessions;
  const future = bars[end];
  if (!future) return { reason: 'immature' };
  const cutoff = Date.parse(future.date + 'T23:59:59.999+08:00');
  let missingAction = false;
  for (let j=i; j<=end; j++) {
    const bar = bars[j];
    if (!visible[j]) return { reason: 'unavailablePrice' };
    if (actionDates.has(bar.date) || object(bar.corporateAction) || bar.exRights === true)
      return { reason: 'corporateAction' };
    const knownAt = researchInstant(bar.corporateActionKnownAt);
    if (knownAt === null || knownAt > cutoff || typeof bar.corporateAction !== 'boolean')
      missingAction = true;
    else if (bar.corporateAction) return { reason: 'corporateAction' };
  }
  if (missingAction) return { reason: 'unknownAction' };
  if (!hasBasis) return { reason: 'unknownBasis' };
  const change = (future.close / bars[i].close - 1) * 100;
  return Number.isFinite(change) ? { change } : { reason: 'unavailablePrice' };
}

function buildFinalEvaluationEvidence(history, native, evidenceByDate = {}) {
  validateIndex(history, evidenceByDate);
  const synthetic = ['fixture','simulated'].includes(history.source);
  const visible = history.stocks.map(stock => stock.bars.map(bar =>
    barVisibleAt(bar, String(stock.symbol || stock.code), bar.date, synthetic)));
  const hasBasis = assertUnadjustedExecutionPriceBasis(history).basis === 'declared-unadjusted-unverified';
  const settlements = new Map();
  for (const row of history.settlements || []) {
    if (!settlements.has(row.symbol)) settlements.set(row.symbol, new Set());
    settlements.get(row.symbol).add(row.effectiveDate);
  }
  const leaves = declaredLeaves();
  const envs = environmentByDate(history,visible);
  const dates = envs.map(({date}) => date);
  const closes = dates.map(date => Date.parse(date+'T15:00:00+08:00'));
  const environmentDays = {up:0,down:0,flat:0,unknown:0};
  for (const {environment} of envs) environmentDays[environment]++;
  const totalCells = history.stocks.reduce((n, s) => n + s.bars.length, 0);
  const stride = totalCells > MAX_CELLS ? Math.ceil(totalCells / MAX_CELLS) : 1;
  const sampledByEnvironment = {up:0,down:0,flat:0,unknown:0};
  const cell = () => ({ evaluated: 0, pass: 0, immaturePass: 0, unavailablePass: 0,
    unavailableReasons: {unavailablePrice: 0, corporateAction: 0, unknownAction: 0, unknownBasis: 0},
    h5: [], worstChange: null });
  const agg = new Map(leaves.map(l => [l.declaredKey, {
    declaredKey: l.declaredKey, sourceId: l.sourceId, tier: l.tier,
    registrySupportStatus: l.supportStatus, engine: ENGINE_BY_TIER[l.tier] || null,
    evaluated: 0, pass: 0, fail: 0, unknown: 0,
    evaluatedPerDate: dates.map(() => 0),
    cells: { up: cell(), down: cell() },
  }]));
  let detailIdx = 0, evaluatedCells = 0;
  for (const [index,stock] of history.stocks.entries()) {
    const code = String(stock.symbol || stock.code);
    const actionDates = settlements.get(code) || new Set();
    let dayEndStart=0;
    for (let i = 0; i < stock.bars.length; i++, detailIdx++) {
      const date = stock.bars[i].date;
      if (!visible[index][i]) dayEndStart=i+1;
      if (detailIdx % stride) continue;
      evaluatedCells++;
      const detail = native.details[detailIdx], sub = native.subStrategyDetails[detailIdx];
      if (detail?.symbol!==code || detail.date!==date || sub?.symbol!==code || sub.date!==date)
        throw Error('逐日策略评价与证券或交易日不匹配');
      const dayEndBars = stock.bars.slice(dayEndStart,i+1);
      // Walk back to the latest gap at this decision's close. A bar already
      // admitted by an earlier day end remains visible unless it can expire.
      let closeStart=i;
      while (closeStart>=0) {
        const bar = stock.bars[closeStart];
        const alreadyVisible = closeStart<i && visible[index][closeStart] && bar.expiresAt==null;
        if (!alreadyVisible && !barVisibleAt(bar,code,date,synthetic,closes[i])) break;
        closeStart--;
      }
      closeStart++;
      const closeBars = closeStart === dayEndStart ? dayEndBars : stock.bars.slice(closeStart,i+1);
      const verdicts = leafVerdictsAt(stock, i, detail, sub.subStrategies,
        dayEndBars, closeBars, evidenceByDate[date]?.[code] || {});
      const env = envs[i]?.environment;
      sampledByEnvironment[env]++;
      const outcome = h5Observation(stock.bars, i, visible[index], actionDates, hasBasis);
      for (const leaf of leaves) {
        const a = agg.get(leaf.declaredKey), v = verdicts.get(leaf.declaredKey) || 'unknown';
        if (v === 'pass' || v === 'fail') {
          a.evaluated++;
          a[v]++;
          a.evaluatedPerDate[i]++;
        } else a.unknown++;
        const cell = a.cells[env];
        if (cell && (v === 'pass' || v === 'fail')) {
          cell.evaluated++;
          if (v !== 'pass') continue;
          cell.pass++;
          if (outcome.reason === 'immature') cell.immaturePass++;
          else if (outcome.reason) {
            cell.unavailablePass++;
            cell.unavailableReasons[outcome.reason]++;
          } else {
            cell.h5.push(outcome.change);
            if (!cell.worstChange || outcome.change < cell.worstChange.changePct)
              cell.worstChange = { symbol: code, signalDate: date,
                through: stock.bars[i + ENV_DEFINITION.horizonSessions].date, changePct: outcome.change };
          }
        }
      }
    }
  }
  const mean = xs => xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null;
  const aggregates = [...agg.values()];
  const leafEvaluations = aggregates.map(a => ({
    declaredKey: a.declaredKey, sourceId: a.sourceId, tier: a.tier,
    registrySupportStatus: a.registrySupportStatus, engine: a.engine,
    wiringBasis: a.registrySupportStatus==='wired'?'native-daily-runner'
      :a.registrySupportStatus==='engine-wired'?'original-engine-outside-native-runner (evaluatePlaybooks, bars-only inputs)'
      :'original-engine-outside-native-runner; registry not-wired means absent from native runner, not unimplemented',
    status: a.evaluated ? 'evaluated-on-supplied-history' : 'unknown-insufficient-input',
    evaluated: a.evaluated, pass: a.pass, fail: a.fail, unknown: a.unknown,
    evaluatedDates: dates.filter((_,i) => a.evaluatedPerDate[i] > 0),
    missingEvaluationDates: dates.filter((_,i) => a.evaluatedPerDate[i] < history.stocks.length),
  }));
  const matrixRows = aggregates.map(a => ({
    declaredKey: a.declaredKey,
    cells: Object.fromEntries(['up', 'down'].map(env => {
      const c = a.cells[env];
      const expected = environmentDays[env]*history.stocks.length;
      const sampled = sampledByEnvironment[env];
      return [env, { status: c.evaluated ? 'observed' : 'unknown-not-supplied',
        expected, sampled, skipped: expected-sampled, unknown: sampled-c.evaluated,
        evaluated: c.evaluated, pass: c.pass, fail: c.evaluated-c.pass,
        immaturePass: c.immaturePass, unavailablePass: c.unavailablePass,
        unavailableReasons: c.unavailableReasons,
        passMeanH5Pct: mean(c.h5), passH5n: c.h5.length,
        negativeH5n: c.h5.filter(x => x < 0).length, worstChange: c.worstChange }];
    })),
  }));
  const observedCells = matrixRows.reduce((n, r) => n + ['up', 'down'].filter(e => r.cells[e].status === 'observed').length, 0);
  return {
    environmentDefinition: ENV_DEFINITION,
    scope: { source: history.source, asOf: history.asOf, stocks: history.stocks.length,
      barsPerStock: history.stocks[0].bars.length, evaluatedCells, stride, totalCells,
      skippedCells: totalCells-evaluatedCells, environmentDays,
      suppliedSessionDates: dates,
      commonFullyEvaluatedDates: dates.filter((_,i) =>
        aggregates.every(a => a.evaluatedPerDate[i] === history.stocks.length)),
      dateCoverageBasis: 'evaluatedDates requires one evaluated security; missingEvaluationDates includes any unevaluated or unsampled security; supplied dates are not a trading calendar certification',
      evidenceByDateFingerprint:createHash('sha256').update(JSON.stringify(evidenceByDate)).digest('hex'),
      evidenceByDateSourceAuthenticated:false,
      playbookCoverage:'dated-scores-only; no latest stock score backfill',
      sessionPolicy:'native verdicts, bars-only playbooks and environment use same-session day end; research36 and dated-score playbook inputs use 15:00 Asia/Shanghai; unknown breaks the corresponding window',
      outcomeBasis:'unadjusted close change, not executable return',
      outcomeEligibility:'requires declared unadjusted basis, visible bars and dated no-action declarations through H5; no implied notification or execution',
      windowStart: history.stocks[0].bars[0]?.date || null, windowEnd: history.stocks[0].bars.at(-1)?.date || null },
    leafEvaluations,
    evaluatedLeafCount: leafEvaluations.filter(x => x.evaluated > 0).length,
    unknownLeafCount: leafEvaluations.filter(x => !x.evaluated).length,
    observedMatrix: { environments: ['up', 'down'], leafCount: leaves.length,
      cellCount: leaves.length * 2, observedCells, unknownCells: leaves.length * 2 - observedCells, rows: matrixRows },
    proofLimit: '只签所供历史窗内逐叶真实引擎评价与环境格观测（预声明20日等权方向、H5未复权价变、重叠窗非独立样本）；不签全市场/全部策略分母（completeness pending-owner-ruling）、统计优势、27/28/31/51或可成交收益。research36技术特征需带时点来源的K线，所供K线不满足时诚实unknown。',
  };
}
module.exports = { buildFinalEvaluationEvidence, ENV_DEFINITION };
