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
const { createHash } = require('node:crypto');
const { evaluateResearch36, proofProblem, datedFeatures } = require('../strategy/research36');
const { evaluatePlaybooks } = require('../strategy/research-playbook-engine');

const ENV_DEFINITION = Object.freeze({
  version: 'dtl80d-env-v1', declaredBeforeRun: true,
  definition: 'formation-date equal-weight cumulative sign of supplied-history daily returns over prior 20 sessions (close known at formation); up/down, insufficient history unknown',
  horizonSessions: 5,
  label: 'unadjusted close change formation->H5, immature excluded and counted',
});
const MAX_CELLS = 3000;

// Same evidenceByDate[date][code] shape and original 15:00 decision
// boundary as backtestResearch36. Never fan out the latest stock scores.
const scores = ['lowVolatilityScore','roeQualityScore','sealQualityScore','auctionQualityScore',
  'sectorHeatScore','promotionScore','resealScore','leaderStrengthScore','moneyPersistenceScore','fundFlowScore'];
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

function leafVerdictsAt(stock, i, nativeDetail, nativeSubs, bars, features) {
  const out = new Map();
  const r = nativeDetail?.results || {};
  out.set('native:fourteen', r.fourteen?.verdict || 'unknown');
  out.set('native:bazi', r.bazi?.verdict || 'unknown');
  out.set('native:python', r.python?.verdict || 'unknown');
  for (const sub of nativeSubs || []) out.set('gpt:' + sub.name, sub.verdict);
  if (!bars.length) return out;
  const date = stock.bars[i].date;
  const code = String(stock.symbol || stock.code);
  const asOf = Date.parse(date + 'T15:00:00+08:00');
  features = datedFeatures(features,date);
  try {
    // A late final bar must not silently turn yesterday's indicator into today's.
    const current = bars.at(-1);
    const prefix = current.recordedAt <= asOf && current.availableAt <= asOf ? bars : [];
    const res = evaluateResearch36({ stock: { code, bars:prefix, features }, asOf });
    for (const e of res.evaluations) out.set('research36:' + e.id,
      e.status === 'research_candidate' ? 'pass' : e.status === 'not_matched' ? 'fail' : 'unknown');
  } catch { /* identity/clock contract unmet: all research36 stay unknown */ }
  try {
    const pb = evaluatePlaybooks({code, market:stock.market, bars,
      ...datedScores(features,code,date,asOf)});
    for (const p of pb.playbooks) out.set('playbook:' + p.id,
      p.status === 'candidate' ? 'pass' : p.status === 'not_matched' ? 'fail' : 'unknown');
  } catch { /* playbooks stay unknown */ }
  return out;
}

const ENGINE_BY_TIER = {
  'native-leaf': 'native-strategy-daily-runner (fourteen/bazi/gpt/python original evaluators)',
  research36: 'strategy/research36.js evaluateResearch36 (consumer: strategy-service includeResearch36, research36-observation)',
  playbook: 'strategy/research-playbook-engine.js evaluatePlaybooks (consumer: strategy-service, dashboard-view)',
};

function buildFinalEvaluationEvidence(history, native, evidenceByDate = {}) {
  validateIndex(history, evidenceByDate);
  const synthetic = ['fixture','simulated'].includes(history.source);
  const visible = history.stocks.map(stock => stock.bars.map(bar =>
    barVisibleAt(bar, String(stock.symbol || stock.code), bar.date, synthetic)));
  const leaves = declaredLeaves();
  const envs = environmentByDate(history,visible);
  const environmentDays = {up:0,down:0,flat:0,unknown:0};
  for (const {environment} of envs) environmentDays[environment]++;
  const totalCells = history.stocks.reduce((n, s) => n + s.bars.length, 0);
  const stride = totalCells > MAX_CELLS ? Math.ceil(totalCells / MAX_CELLS) : 1;
  const agg = new Map(leaves.map(l => [l.declaredKey, {
    declaredKey: l.declaredKey, sourceId: l.sourceId, tier: l.tier,
    registrySupportStatus: l.supportStatus, engine: ENGINE_BY_TIER[l.tier] || null,
    evaluated: 0, pass: 0, fail: 0, unknown: 0,
    cells: { up: { evaluated: 0, pass: 0, immaturePass: 0, unavailablePass: 0, h5: [] }, down: { evaluated: 0, pass: 0, immaturePass: 0, unavailablePass: 0, h5: [] } },
  }]));
  let detailIdx = 0, evaluatedCells = 0;
  for (const [index,stock] of history.stocks.entries()) {
    const code = String(stock.symbol || stock.code);
    let start=0;
    for (let i = 0; i < stock.bars.length; i++, detailIdx++) {
      if (!visible[index][i]) start=i+1;
      if (i % stride) continue;
      evaluatedCells++;
      const date = stock.bars[i].date;
      const detail = native.details[detailIdx], sub = native.subStrategyDetails[detailIdx];
      if (detail?.symbol!==code || detail.date!==date || sub?.symbol!==code || sub.date!==date)
        throw Error('逐日策略评价与证券或交易日不匹配');
      const verdicts = leafVerdictsAt(stock, i, detail, sub.subStrategies,
        stock.bars.slice(start,i+1), evidenceByDate[date]?.[code] || {});
      const env = envs[i]?.environment;
      const fut = stock.bars[i + ENV_DEFINITION.horizonSessions];
      const known = fut && visible[index].slice(i,i+ENV_DEFINITION.horizonSessions+1).every(Boolean);
      const h5 = known && stock.bars[i].close > 0 ? (fut.close / stock.bars[i].close - 1) * 100 : null;
      for (const leaf of leaves) {
        const a = agg.get(leaf.declaredKey), v = verdicts.get(leaf.declaredKey) || 'unknown';
        if (v === 'pass' || v === 'fail') { a.evaluated++; a[v]++; } else a.unknown++;
        const cell = a.cells[env];
        if (cell && (v === 'pass' || v === 'fail')) {
          cell.evaluated++;
          if (v === 'pass') { cell.pass++; if (!fut) cell.immaturePass++; else if (!Number.isFinite(h5)) cell.unavailablePass++; else cell.h5.push(h5); }
        }
      }
    }
  }
  const mean = xs => xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null;
  const leafEvaluations = [...agg.values()].map(a => ({
    declaredKey: a.declaredKey, sourceId: a.sourceId, tier: a.tier,
    registrySupportStatus: a.registrySupportStatus, engine: a.engine,
    wiringBasis: a.registrySupportStatus==='wired'?'native-daily-runner'
      :a.registrySupportStatus==='engine-wired'?'original-engine-outside-native-runner (evaluatePlaybooks, bars-only inputs)'
      :'original-engine-outside-native-runner; registry not-wired means absent from native runner, not unimplemented',
    status: a.evaluated ? 'evaluated-on-supplied-history' : 'unknown-insufficient-input',
    evaluated: a.evaluated, pass: a.pass, fail: a.fail, unknown: a.unknown,
  }));
  const matrixRows = [...agg.values()].map(a => ({
    declaredKey: a.declaredKey,
    cells: Object.fromEntries(['up', 'down'].map(env => {
      const c = a.cells[env];
      return [env, c.evaluated
        ? { status: 'observed', evaluated: c.evaluated, pass: c.pass, immaturePass: c.immaturePass, unavailablePass: c.unavailablePass,
            passMeanH5Pct: mean(c.h5), passH5n: c.h5.length }
        : { status: 'unknown-not-supplied', evaluated: 0, pass: 0, immaturePass: 0, unavailablePass: 0, passMeanH5Pct: null, passH5n: 0 }];
    })),
  }));
  const observedCells = matrixRows.reduce((n, r) => n + ['up', 'down'].filter(e => r.cells[e].status === 'observed').length, 0);
  return {
    environmentDefinition: ENV_DEFINITION,
    scope: { source: history.source, asOf: history.asOf, stocks: history.stocks.length,
      barsPerStock: history.stocks[0].bars.length, evaluatedCells, stride, totalCells,
      skippedCells: totalCells-evaluatedCells, environmentDays,
      evidenceByDateFingerprint:createHash('sha256').update(JSON.stringify(evidenceByDate)).digest('hex'),
      evidenceByDateSourceAuthenticated:false,
      playbookCoverage:'dated-scores-only; no latest stock score backfill',
      sessionPolicy:'same-session-visible bars only; unknown breaks the window',
      outcomeBasis:'unadjusted close change, not executable return',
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
