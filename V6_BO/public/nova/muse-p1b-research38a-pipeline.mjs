// P1-B 研究复算 38 前半（19 条）样本管线逐行复算·防未来
// （2026-12-19，#1149 本地隔离新建，未推送/未合并/未部署/不签收）。
// 前半 = 224 重分研究 38 顺序的前 19 条：09.a 起至 51.d（后半 19 条
// 在 muse-p1b-research38b-radar，传入本层一律 out-of-scope）。
// 与既有层分工：muse-p1b82-isolation 验样本行身份/窗口/时点顺序且
// 命中取行内布尔声称；muse-batch71-line04-recalc 从声称收益/命中
// 布尔复算聚合。本层再往前一步——命中与后效不取声称，逐行从原始
// 输入派生：
//  1) 股票组（09.a/o/r、41.c/d、42.b、44.a、45.a）：名册（上市/
//     退市有效期）+ 日线归档 + 基准日线 + 决策记录。后效由决策日
//     之后首根日线开盘进、持有 horizonDays 根日线收盘出逐行复算，
//     基准同进出日复算；决策日当日涨幅不计入（防同日未来函数）。
//  2) 配对组（09.p、45.b、48.c/e、49.b/e/g）：双臂/双期逐样本配对，
//     同宇宙指纹、同窗口、数据可知时点≤决策<结果时点逐行核，
//     命中由双臂差与可信门槛派生（49.e 财报披露时点、49.g 经验
//     截止、49.b 资金数据时点均须≤决策，串期/未来数据整批拒绝）。
//  3) 公平排名组（51.a–d）：不信自报指纹相等——样本 ID 集/窗口
//     交易日集/基准序列指纹由本层重算后比对，可成交条件逐项比对。
// 防未来/防幸存者：特征时点≤决策时点；决策日及以前最新日线的
// availableAt（可知/修订时点）晚于决策即回填未来函数，整批拒绝；
// 结果日线 availableAt 晚于可信 asOf 即结果尚未可知，判 incomplete
// 不冒充已实现；决策股票须在名册有效期内（退市后/上市前决策拒
// 绝），09.a 覆盖分母含窗口内退市股在市期间格子（不静默剔除）；
// 缺结果日线/停牌进出判 incomplete-denominator，分母停显、绝不
// 静默缩小分母或填零。声称命中/声称收益/声称聚合与派生不符拒绝。
// 阈值与最小样本只认调用方可信注入 trusted，载荷自报
// thresholds/minSamples/horizonDays 剥离不用；缺可信门槛不发明
// 正式口径，判 insufficient-samples 且比率停显。
// 红线：isolated=true、countsAsReal=false、formallyAcceptedNew=0、
// acceptance 恒 not-formally-accepted；不回显 sampleId；估算层级
// 日线参与时结论范围降级标注，估算不冒充原生；真实全集名册/日线
// 归档、真实回包、正式入口、主工程签收仍属外部/验收层。
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';
import { verifySampleManifest } from './muse-p1b-manifest.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const dayOk = v => typeof v === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(v + 'T00:00:00Z'))
  && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const TOL = 0.011, MAX_ROWS = 50000;
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0, acceptance: 'not-formally-accepted',
  conclusionScope: 'given-raw-inputs-only',
  externalRemainder: '真实全集名册/日线归档/真实回包/正式入口集成/主工程签收' });

export const P1B_RESEARCH38A_IDS = Object.freeze([
  '09.a', '09.o', '09.p', '09.r', '41.c', '41.d', '42.b', '44.a',
  '45.a', '45.b', '48.c', '48.e', '49.b', '49.e', '49.g',
  '51.a', '51.b', '51.c', '51.d']);
const STOCK_IDS = new Set(['09.a', '09.o', '09.r', '41.c', '41.d',
  '42.b', '44.a', '45.a']);
const PAIRED_IDS = new Set(['09.p', '45.b', '48.c', '48.e',
  '49.b', '49.e', '49.g']);
const FAIR_IDS = new Set(['51.a', '51.b', '51.c', '51.d']);
// statistical=须可信 minSamples 才许给比率/结论；结构性条目
// （覆盖/异常占比/归因占比/公平）分母本身即结论对象，不设样本门槛。
const STATISTICAL = new Set(['09.o', '09.p', '41.c', '41.d', '42.b',
  '45.a', '45.b', '48.c', '48.e', '49.b', '49.e', '49.g']);
// 各条须可信注入的阈值键（缺一即不可判，不发明正式口径）
const NEED_THRESHOLDS = {
  '41.c': ['riseThresholdPct'], '44.a': ['riseThresholdPct'],
  '45.b': ['minEffectPct'], '48.c': ['minEffectPct'],
  '48.e': ['minEffectPct'], '49.b': ['minEffectPct'],
  '49.e': ['minEffectPct'], '49.g': ['minEffectPct'] };

function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort()
    .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? '"#undefined"';
}
function hash53(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
    ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
    ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0))
    .toString(16).padStart(14, '0');
}
const fpOf = v => `${hash53(canon(v), 1)}-${hash53(canon(v), 2)}`;

export function research38aContract(id) {
  if (!P1B_RESEARCH38A_IDS.includes(id)) return null;
  return { id,
    group: STOCK_IDS.has(id) ? 'stock-pipeline'
      : PAIRED_IDS.has(id) ? 'paired-runs' : 'fair-rank',
    statistical: STATISTICAL.has(id),
    trustedThresholds: [...(NEED_THRESHOLDS[id] ?? [])] };
}

// ---- 股票组：名册/日线/基准索引与逐行后效派生 ----
// 返回 {errors, incomplete, ...}；errors=整批拒绝，incomplete=
// 结果未成熟/缺失（分母停显），两者都不静默缩小分母。
function indexBars(bars, errors) {
  const byCode = new Map(); let duplicates = 0, estimated = 0;
  if (!Array.isArray(bars)) { errors.push('bars-not-array'); return null; }
  if (bars.length > MAX_ROWS) { errors.push('bars-too-many-must-shard');
    return null; }
  const seen = new Map();
  for (const b of bars) {
    if (!isObj(b) || simulatedMarker(b) || !code6(b.code)
      || !dayOk(b.tradeDate)) { errors.push('bar-identity-invalid');
      continue; }
    if (!['native', 'computed', 'estimated'].includes(b.tier)) {
      errors.push(`bar-tier-unknown:${b.code}:${b.tradeDate}`); continue; }
    const suspended = b.suspended === true;
    if (!suspended && (!fin(b.open) || b.open <= 0
      || !fin(b.close) || b.close <= 0)) {
      errors.push(`bar-price-invalid:${b.code}:${b.tradeDate}`); continue; }
    if (b.availableAt !== undefined && !fin(b.availableAt)) {
      errors.push(`bar-availableAt-invalid:${b.code}:${b.tradeDate}`);
      continue; }
    const key = `${b.code}|${b.tradeDate}`, fp = fpOf(b);
    if (seen.has(key)) {
      if (seen.get(key) !== fp)
        errors.push(`bar-conflict:${b.code}:${b.tradeDate}`);
      else duplicates++;
      continue;
    }
    seen.set(key, fp);
    if (b.tier === 'estimated') estimated++;
    if (!byCode.has(b.code)) byCode.set(b.code, []);
    byCode.get(b.code).push(b);
  }
  for (const arr of byCode.values())
    arr.sort((a, b) => a.tradeDate < b.tradeDate ? -1 : 1);
  return { byCode, duplicates, estimated };
}
function indexBenchmark(bars, errors) {
  const byDate = new Map();
  if (bars === undefined || bars === null) return byDate;
  if (!Array.isArray(bars)) { errors.push('benchmarkBars-not-array');
    return byDate; }
  for (const b of bars) {
    if (!isObj(b) || simulatedMarker(b) || !dayOk(b.tradeDate)
      || !fin(b.close) || b.close <= 0
      || (b.open !== undefined && (!fin(b.open) || b.open <= 0))) {
      errors.push('benchmark-bar-invalid'); continue; }
    const prev = byDate.get(b.tradeDate);
    if (prev && fpOf(prev) !== fpOf(b))
      errors.push(`benchmark-bar-conflict:${b.tradeDate}`);
    else byDate.set(b.tradeDate, b);
  }
  return byDate;
}
function indexRoster(roster, errors) {
  const byCode = new Map();
  if (!Array.isArray(roster) || !roster.length) {
    errors.push('roster-empty'); return byCode; }
  for (const r of roster) {
    if (!isObj(r) || simulatedMarker(r) || !code6(r.code)
      || !dayOk(r.listedFrom)
      || (r.listedTo !== null && r.listedTo !== undefined
        && (!dayOk(r.listedTo) || r.listedTo < r.listedFrom))) {
      errors.push('roster-row-invalid'); continue; }
    const prev = byCode.get(r.code);
    if (prev && fpOf(prev) !== fpOf(r))
      errors.push(`roster-conflict:${r.code}`);
    else byCode.set(r.code, r);
  }
  return byCode;
}
const listedOn = (r, day) => r && r.listedFrom <= day
  && (r.listedTo == null || day <= r.listedTo);

// 单条决策后效：进=决策日之后首根日线开盘，出=进后第
// horizonDays 根日线收盘（horizonDays=1 即进当日收盘），扣可信成本。
// 返回 {retPct, benchPct, entryDate, exitDate} 或 {incomplete:原因}
// 或 {error:原因}（未来函数类）。
function deriveOutcome(d, ctx, idx) {
  const bars = idx.byCode.get(d.code) ?? [];
  // 特征侧防回填：决策日及以前最新日线若在决策后才可知/修订，
  // 决策当时不可能用它，整批拒绝（未来函数）。
  const featureBars = bars.filter(b => b.tradeDate <= d.decisionDate);
  const lastFeature = featureBars[featureBars.length - 1];
  if (lastFeature && fin(lastFeature.availableAt)
    && lastFeature.availableAt > d.decisionAt)
    return { error: 'feature-bar-backfilled-after-decision' };
  const entryIdx = bars.findIndex(b => b.tradeDate > d.decisionDate);
  if (entryIdx < 0) return { incomplete: 'no-entry-bar-after-decision' };
  const exitIdx = entryIdx + ctx.horizonDays - 1;
  if (exitIdx >= bars.length)
    return { incomplete: 'outcome-not-matured' };
  const entry = bars[entryIdx], exit = bars[exitIdx];
  if (entry.suspended === true || exit.suspended === true)
    return { incomplete: 'entry-or-exit-suspended' };
  // 结果可知性：结果日线在可信 asOf 之后才可知=尚未实现，不冒充
  for (const b of [entry, exit])
    if (fin(b.availableAt) && fin(ctx.asOf) && b.availableAt > ctx.asOf)
      return { incomplete: 'outcome-not-yet-known-at-asOf' };
  const retPct = (exit.close / entry.open - 1) * 100 - ctx.costPct;
  let benchPct = null;
  if (idx.benchmark.size) {
    const be = idx.benchmark.get(entry.tradeDate);
    const bx = idx.benchmark.get(exit.tradeDate);
    if (!be || !bx) return { incomplete: 'benchmark-bar-missing' };
    benchPct = ((bx.close / (be.open ?? be.close)) - 1) * 100;
  }
  return { retPct, benchPct, entryDate: entry.tradeDate,
    exitDate: exit.tradeDate,
    estimated: entry.tier === 'estimated' || exit.tier === 'estimated' };
}

function prepareDecisions(payload, trusted, errors) {
  const { decisions, window: win } = payload;
  if (!Array.isArray(decisions) || !decisions.length) {
    errors.push('decisions-empty'); return []; }
  if (decisions.length > MAX_ROWS) {
    errors.push('decisions-too-many-must-shard'); return []; }
  const seen = new Map(); const out = []; let duplicates = 0;
  decisions.forEach((d, i) => {
    const bad = c => errors.push(`decision[${i}]:${c}`);
    if (!isObj(d) || simulatedMarker(d)) return bad('not-object');
    if (!str(d.sampleId)) return bad('sampleId-missing');
    if (!code6(d.code)) return bad('code-not-six-digit');
    if (!dayOk(d.decisionDate)) return bad('decisionDate-invalid');
    if (win && (d.decisionDate < win.from || d.decisionDate > win.to))
      return bad('decisionDate-outside-window');
    if (!fin(d.decisionAt) || !fin(d.featureAt))
      return bad('timestamps-missing');
    if (d.featureAt > d.decisionAt) return bad('lookahead-feature');
    if (fin(trusted.asOf) && d.decisionAt > trusted.asOf)
      return bad('decision-in-future-vs-asOf');
    if (!['selected', 'rejected', 'excluded', 'unselected', 'missed']
      .includes(d.action)) return bad('action-unknown');
    const fp = fpOf(d);
    if (seen.has(d.sampleId)) {
      if (seen.get(d.sampleId) !== fp) return bad('duplicate-conflict');
      duplicates++; return;
    }
    seen.set(d.sampleId, fp); out.push(d);
  });
  out.duplicates = duplicates;
  return out;
}

// 股票组各条资格与命中派生（资格外决策是宇宙上下文，不进分母；
// 分母完整性靠 manifest/期望计数核对，不靠自报）。
const STOCK_SPECS = {
  '09.o': { eligible: d => d.action === 'rejected',
    needsBenchmark: true,
    hit: o => o.retPct < o.benchPct },
  '41.c': { eligible: d => d.action === 'unselected',
    hit: (o, t) => o.retPct > t.riseThresholdPct },
  '41.d': { eligible: d => d.action === 'excluded',
    needsBenchmark: true, hit: o => o.retPct < o.benchPct },
  '42.b': { eligible: d => d.action === 'selected',
    needsBenchmark: true, hit: o => o.retPct > o.benchPct },
  '45.a': { eligible: d => d.action === 'rejected'
      && ['risk', 'strategy-gate'].includes(d.gateKind),
    hit: o => o.retPct < 0 },
};

function runStock(id, payload, trusted, out) {
  const errors = out.errors;
  const win = payload.window;
  if (!isObj(win) || !dayOk(win.from) || !dayOk(win.to)
    || win.from > win.to) errors.push('window-invalid');
  const roster = indexRoster(payload.roster, errors);
  const barsIdx = indexBars(payload.bars, errors);
  const benchmark = indexBenchmark(payload.benchmarkBars, errors);
  if (trusted.expectedRosterCount !== undefined
    && roster.size !== trusted.expectedRosterCount)
    out.incomplete.push('roster-count-vs-trusted-expected');
  if (errors.length || !barsIdx) return out;
  out.rosterCount = roster.size;
  out.duplicateBars = barsIdx.duplicates;

  if (id === '09.a') {
    // 阶段覆盖：分母=名册在市期间×交易日历（基准日线日期）格子，
    // 含窗口内退市股；分子=有完整日线或合法停牌标记的格子。
    if (win.from < '2026-12-01') errors.push('stage-before-2026-12');
    const calendar = [...benchmark.keys()]
      .filter(d => d >= win.from && d <= win.to).sort();
    if (!calendar.length) out.incomplete.push('trading-calendar-empty');
    if (errors.length || out.incomplete.length) return out;
    let denom = 0, numer = 0, suspendedCells = 0;
    const barSet = new Map();
    for (const [code, arr] of barsIdx.byCode)
      barSet.set(code, new Map(arr.map(b => [b.tradeDate, b])));
    for (const r of roster.values())
      for (const day of calendar) {
        if (!listedOn(r, day)) continue;
        denom++;
        const b = barSet.get(r.code)?.get(day);
        if (b && b.suspended === true) { numer++; suspendedCells++; }
        else if (b) numer++;
      }
    out.denominator = denom; out.numerator = numer;
    out.metrics = { rosterCount: roster.size,
      tradeDays: calendar.length, suspendedCells,
      missingCells: denom - numer };
    if (barsIdx.estimated > 0)
      out.conclusionScope = 'given-raw-inputs-including-estimated';
    return finish(out, payload, trusted);
  }

  const decisions = prepareDecisions(payload, trusted, errors);
  out.duplicateDecisions = decisions.duplicates ?? 0;
  // manifest 分母核对（可选注入；可信要求时缺失判 incomplete）
  if (payload.manifest !== undefined) {
    const v = verifySampleManifest({ rows: payload.decisions,
      manifest: payload.manifest,
      expected: trusted.expectedManifestIdentity });
    if (v.state !== 'verified')
      errors.push(`manifest-not-verified:${v.state}`);
    else out.manifestDenominator = v.denominator;
  } else if (trusted.requireManifest)
    out.incomplete.push('manifest-required-but-missing');
  if (trusted.expectedDecisionCount !== undefined
    && decisions.length !== trusted.expectedDecisionCount)
    out.incomplete.push('decision-count-vs-trusted-expected');
  // 名册有效期：上市前/退市后决策=幸存者偏差或串股，整批拒绝
  for (const d of decisions)
    if (!listedOn(roster.get(d.code), d.decisionDate))
      errors.push(`decision-outside-roster-validity:${d.code}`);
  if (errors.length) return out;

  const horizonDays = trusted.horizonDays;
  if (!Number.isSafeInteger(horizonDays) || horizonDays < 1
    || horizonDays > 250) {
    out.incomplete.push('horizonDays-not-trusted-injected');
    return out;
  }
  const ctx = { horizonDays, asOf: trusted.asOf,
    costPct: fin(trusted.costPct) ? trusted.costPct : 0 };
  if (trusted.costPct !== undefined
    && (!fin(trusted.costPct) || trusted.costPct < 0
      || trusted.costPct > 10)) {
    errors.push('trusted-costPct-out-of-domain'); return out; }
  const idx = { byCode: barsIdx.byCode, benchmark };
  const thresholds = trusted.thresholds ?? {};

  // 逐行派生后效（资格内）；任一 incomplete 整批分母停显
  const deriveAll = eligibleFn => {
    const rows = [];
    for (const d of decisions.filter(eligibleFn)) {
      const o = deriveOutcome(d, ctx, idx);
      if (o.error) { errors.push(`decision:${o.error}`); continue; }
      if (o.incomplete) { out.incomplete.push(o.incomplete); continue; }
      rows.push({ d, o });
    }
    return rows;
  };
  const checkClaimed = (d, hit, retPct) => {
    if (d.claimedHit !== undefined && d.claimedHit !== hit)
      errors.push('claimed-hit-vs-derived-mismatch');
    if (d.claimedReturnPct !== undefined && fin(retPct)
      && (!fin(d.claimedReturnPct)
        || Math.abs(d.claimedReturnPct - retPct) > TOL))
      errors.push('claimed-return-vs-derived-mismatch');
  };

  if (id === '09.r') {
    // 异常漏选：命中由日线证据派生（决策日无日线/最新日线早于
    // 决策日/停牌），不取 anomalyKind 声称；声称与证据不符拒绝。
    const missed = decisions.filter(d => d.action === 'missed');
    let numer = 0; const kinds = {};
    for (const d of missed) {
      const bars = barsIdx.byCode.get(d.code) ?? [];
      const onDay = bars.find(b => b.tradeDate === d.decisionDate);
      const before = bars.filter(b => b.tradeDate < d.decisionDate);
      const derived = !onDay ? 'missing'
        : onDay.suspended === true ? 'limit-locked'
        : before.length && fin(d.quoteAgeSec)
          && fin(thresholds.staleQuoteSec)
          && d.quoteAgeSec > thresholds.staleQuoteSec ? 'stale' : null;
      if (d.anomalyKind != null && derived === null)
        errors.push('anomaly-claimed-without-bar-evidence');
      if (derived) { numer++; kinds[derived] = (kinds[derived] ?? 0) + 1; }
      checkClaimed(d, derived !== null, null);
    }
    if (errors.length) return out;
    out.denominator = missed.length; out.numerator = numer;
    out.metrics = { missedCount: missed.length, derivedAnomalyKinds: kinds };
    return finish(out, payload, trusted);
  }

  if (id === '44.a') {
    // 漏选上涨归因：分母=未选中且派生后效过可信涨幅门槛者，
    // 分子=有归因 reason 者；无明显上涨漏选则分母为零不填假率。
    const rows = deriveAll(d => d.action === 'unselected'
      || d.action === 'missed');
    if (errors.length || out.incomplete.length) return out;
    const risers = rows.filter(({ o }) =>
      o.retPct > thresholds.riseThresholdPct);
    const tally = {};
    for (const { d } of risers)
      if (str(d.reason)) tally[d.reason] = (tally[d.reason] ?? 0) + 1;
    out.denominator = risers.length;
    out.numerator = risers.filter(({ d }) => str(d.reason)).length;
    out.metrics = { unselectedCount: rows.length,
      riseThresholdPct: thresholds.riseThresholdPct,
      reasons: Object.entries(tally).map(([reason, count]) =>
        ({ reason, count })) };
    if (rows.some(({ o }) => o.estimated))
      out.conclusionScope = 'given-raw-inputs-including-estimated';
    return finish(out, payload, trusted);
  }

  const spec = STOCK_SPECS[id];
  if (spec.needsBenchmark && !benchmark.size) {
    out.incomplete.push('benchmark-bars-missing'); return out; }
  const rows = deriveAll(spec.eligible);
  if (errors.length || out.incomplete.length) return out;
  let numer = 0;
  for (const { d, o } of rows) {
    const hit = spec.hit(o, thresholds);
    if (hit) numer++;
    checkClaimed(d, hit, o.retPct);
  }
  if (errors.length) return out;
  out.denominator = rows.length; out.numerator = numer;
  const rets = rows.map(({ o }) => o.retPct);
  const benches = rows.map(({ o }) => o.benchPct).filter(fin);
  out.metrics = { horizonDays, costPct: ctx.costPct,
    meanReturnPct: mean(rets),
    ...(benches.length === rows.length && rows.length
      ? { meanBenchmarkPct: mean(benches),
          meanExcessPct: mean(rows.map(({ o }) =>
            o.retPct - o.benchPct)) } : {}),
    ...(id === '45.a' ? { avgAvoidedLossPct:
      mean(rets.filter(x => x < 0).map(x => -x)) } : {}),
    ...(id === '41.c' ? { riseThresholdPct:
      thresholds.riseThresholdPct } : {}) };
  if (rows.some(({ o }) => o.estimated))
    out.conclusionScope = 'given-raw-inputs-including-estimated';
  out.universeCounts = decisions.reduce((m, d) =>
    (m[d.action] = (m[d.action] ?? 0) + 1, m), {});
  return finish(out, payload, trusted);
}

// ---- 配对组：双臂/双期逐样本 ----
function runPaired(id, payload, trusted, out) {
  const errors = out.errors;
  const rows = payload.rows;
  if (!Array.isArray(rows) || !rows.length) {
    errors.push('rows-empty'); return out; }
  if (rows.length > MAX_ROWS) {
    errors.push('rows-too-many-must-shard'); return out; }
  const thresholds = trusted.thresholds ?? {};
  const seen = new Map(); const clean = [];
  rows.forEach((r, i) => {
    const bad = c => errors.push(`row[${i}]:${c}`);
    if (!isObj(r) || simulatedMarker(r)) return bad('not-object');
    if (!str(r.sampleId)) return bad('sampleId-missing');
    if (!fin(r.decisionAt) || !fin(r.featureAt) || !fin(r.outcomeAt))
      return bad('timestamps-missing');
    if (r.featureAt > r.decisionAt) return bad('lookahead-feature');
    if (r.outcomeAt <= r.decisionAt) return bad('outcome-not-after-decision');
    if (fin(trusted.asOf) && r.outcomeAt > trusted.asOf)
      return bad('outcome-in-future-vs-asOf');
    const fp = fpOf(r);
    if (seen.has(r.sampleId)) {
      if (seen.get(r.sampleId) !== fp) return bad('duplicate-conflict');
      out.duplicateRows = (out.duplicateRows ?? 0) + 1; return;
    }
    seen.set(r.sampleId, fp); clean.push(r);
  });
  if (errors.length) return out;
  // 同宇宙/同窗口：双臂可比前提，混宇宙整批拒绝
  const universe = new Set(clean.map(r => r.universeFingerprint));
  if (universe.size !== 1 || !str(clean[0].universeFingerprint))
    errors.push('universe-fingerprint-not-single');
  const windows = new Set(clean.map(r =>
    `${r.windowFrom}|${r.windowTo}`));
  if (windows.size !== 1 || !dayOk(clean[0].windowFrom)
    || !dayOk(clean[0].windowTo)
    || clean[0].windowFrom > clean[0].windowTo)
    errors.push('window-not-single-or-invalid');
  if (errors.length) return out;

  const pct = v => fin(v) && v >= -100 && v <= 10000;
  const armCheck = (r, a, b) => {
    if (!pct(r[a]) || !pct(r[b])) {
      errors.push('arm-return-out-of-domain'); return null; }
    return r[a] - r[b];
  };
  const checkClaimedHit = (r, hit) => {
    if (r.claimedHit !== undefined && r.claimedHit !== hit)
      errors.push('claimed-hit-vs-derived-mismatch');
  };

  if (id === '09.p') {
    const strategies = new Set(clean.map(r => r.strategyId));
    if (strategies.size !== 1 || !str(clean[0].strategyId))
      errors.push('strategy-not-single');
    // 基线期须整体早于近期（窗口重叠=用近期数据定基线，未来函数）
    const base = clean.filter(r => r.period === 'baseline');
    const recent = clean.filter(r => r.period === 'recent');
    if (base.length + recent.length !== clean.length)
      errors.push('period-unknown');
    if (!base.length || !recent.length)
      out.incomplete.push('baseline-or-recent-empty');
    if (errors.length || out.incomplete.length) return out;
    if (Math.max(...base.map(r => r.outcomeAt))
      >= Math.min(...recent.map(r => r.decisionAt)))
      errors.push('baseline-outcome-overlaps-recent-decision');
    for (const r of clean) if (!pct(r.outcomePct))
      errors.push('outcomePct-out-of-domain');
    if (errors.length) return out;
    const be = mean(base.map(r => r.outcomePct));
    const re = mean(recent.map(r => r.outcomePct));
    out.denominator = recent.length;
    out.numerator = recent.filter(r => r.outcomePct < be).length;
    out.metrics = { baselineSamples: base.length,
      recentSamples: recent.length, baselineExpectancyPct: be,
      recentExpectancyPct: re, degraded: re < be };
    return finish(out, payload, trusted);
  }

  // 双臂条目：45.b 过滤对照 / 48 消融 / 49 数据增量
  const kindOf = { '49.b': ['capital', 'fund'],
    '49.e': ['fundamental'], '49.g': ['history'] }[id];
  const deltas = []; let numer = 0;
  for (const r of clean) {
    let delta = null, hit = null;
    if (id === '45.b') {
      if (!str(r.filterId)) errors.push('filterId-missing');
      delta = armCheck(r, 'withFilterPct', 'withoutFilterPct');
      hit = delta !== null && delta > thresholds.minEffectPct;
    } else if (id === '48.c' || id === '48.e') {
      if (!str(r.factorId)) errors.push('factorId-missing');
      delta = armCheck(r, 'withPct', 'withoutPct');
      hit = delta !== null && (id === '48.c'
        ? delta > thresholds.minEffectPct
        : Math.abs(delta) <= thresholds.minEffectPct);
    } else { // 49.x 数据增量：数据可知时点防未来逐条核
      if (!kindOf.includes(r.dataKind))
        errors.push('data-kind-mismatch');
      if (!fin(r.dataAvailableAt)) errors.push('dataAvailableAt-missing');
      else if (r.dataAvailableAt > r.decisionAt)
        errors.push('data-known-after-decision-lookahead');
      if (id === '49.e') {
        if (!/^\d{4}Q[1-4]$/.test(r.reportPeriod ?? ''))
          errors.push('reportPeriod-invalid');
        if (trusted.reportPeriod !== undefined
          && r.reportPeriod !== trusted.reportPeriod)
          errors.push('reportPeriod-mismatch-vs-trusted');
      }
      if (id === '49.g') {
        if (!dayOk(r.experienceDate)) errors.push('experienceDate-missing');
        else if (trusted.experienceCutoffDay !== undefined
          && r.experienceDate > trusted.experienceCutoffDay)
          errors.push('experience-after-cutoff');
        if (!dayOk(r.decisionDate)
          || (dayOk(r.experienceDate)
            && r.experienceDate >= r.decisionDate))
          errors.push('experience-not-before-decision');
      }
      delta = armCheck(r, 'withPct', 'withoutPct');
      hit = delta !== null && delta > thresholds.minEffectPct;
    }
    if (delta !== null) { deltas.push(delta); if (hit) numer++; }
    if (hit !== null) checkClaimedHit(r, hit);
  }
  const singleKey = id === '45.b' ? 'filterId'
    : (id === '48.c' || id === '48.e') ? 'factorId' : null;
  if (singleKey && new Set(clean.map(r => r[singleKey])).size !== 1)
    errors.push(`${singleKey}-not-single-mixed-study`);
  if (errors.length) return out;
  out.denominator = clean.length; out.numerator = numer;
  out.metrics = { meanDeltaPct: mean(deltas),
    minEffectPct: thresholds.minEffectPct,
    ...(singleKey ? { [singleKey]: clean[0][singleKey] } : {}),
    ...(kindOf ? { dataKind: kindOf[0] } : {}) };
  return finish(out, payload, trusted);
}

// ---- 公平排名组：指纹重算比对，不信自报相等 ----
function runFair(id, payload, trusted, out) {
  const errors = out.errors;
  const strategies = payload.strategies;
  if (!Array.isArray(strategies) || strategies.length < 2) {
    errors.push('strategies-must-be-at-least-2'); return out; }
  const seen = new Set();
  for (const s of strategies) {
    if (!isObj(s) || simulatedMarker(s) || !str(s.strategyId)
      || !fin(s.score)) { errors.push('strategy-row-invalid'); continue; }
    if (seen.has(s.strategyId)) errors.push('strategy-duplicate');
    seen.add(s.strategyId);
  }
  if (errors.length) return out;
  let keys, metrics;
  if (id === '51.a') {
    keys = strategies.map(s => {
      if (!Array.isArray(s.sampleIds) || !s.sampleIds.length
        || !s.sampleIds.every(x => str(x)))
        { errors.push('sampleIds-missing'); return null; }
      if (new Set(s.sampleIds).size !== s.sampleIds.length)
        errors.push('sampleIds-duplicate-within-strategy');
      return fpOf([...s.sampleIds].sort());
    });
    metrics = { sampleCount: strategies[0].sampleIds?.length ?? null,
      sharedDataFingerprint: keys[0]?.slice(0, 14) ?? null };
  } else if (id === '51.b') {
    const calendar = Array.isArray(payload.calendar)
      ? payload.calendar.filter(dayOk) : null;
    keys = strategies.map(s => {
      if (!isObj(s.window) || !dayOk(s.window.from)
        || !dayOk(s.window.to) || s.window.from > s.window.to)
        { errors.push('window-invalid'); return null; }
      const days = calendar
        ? calendar.filter(d => d >= s.window.from && d <= s.window.to)
        : null;
      return fpOf({ from: s.window.from, to: s.window.to,
        ...(days ? { days: [...days].sort() } : {}) });
    });
    metrics = { window: strategies[0].window ?? null,
      calendarChecked: calendar !== null };
  } else if (id === '51.c') {
    keys = strategies.map(s => {
      if (!str(s.benchmarkId)) { errors.push('benchmarkId-missing');
        return null; }
      let seriesFp = null;
      if (s.benchmarkBars !== undefined) {
        if (!Array.isArray(s.benchmarkBars) || !s.benchmarkBars.length)
          { errors.push('benchmarkBars-invalid'); return null; }
        seriesFp = fpOf([...s.benchmarkBars]
          .sort((a, b) => String(a?.tradeDate) < String(b?.tradeDate)
            ? -1 : 1)
          .map(b => [b?.tradeDate, b?.close]));
      }
      return fpOf({ benchmarkId: s.benchmarkId, seriesFp });
    });
    metrics = { benchmarkId: strategies[0].benchmarkId ?? null,
      seriesChecked: strategies.some(s => s.benchmarkBars !== undefined) };
  } else { // 51.d 可成交条件逐项
    keys = strategies.map(s => {
      if (!str(s.fillRule) || !fin(s.costPct) || s.costPct < 0
        || s.costPct > 10 || !str(s.limitHandling)
        || !str(s.suspensionHandling))
        { errors.push('tradability-terms-incomplete'); return null; }
      return fpOf({ fillRule: s.fillRule, costPct: s.costPct,
        limitHandling: s.limitHandling,
        suspensionHandling: s.suspensionHandling });
    });
    const s0 = strategies[0];
    metrics = { fillRule: s0.fillRule ?? null,
      costPct: s0.costPct ?? null,
      limitHandling: s0.limitHandling ?? null,
      suspensionHandling: s0.suspensionHandling ?? null };
  }
  if (errors.length) return out;
  const groups = new Map();
  for (const k of keys) groups.set(k, (groups.get(k) ?? 0) + 1);
  out.denominator = strategies.length;
  out.numerator = Math.max(...groups.values());
  out.metrics = { strategies: strategies.length,
    distinctConditionGroups: groups.size, ...metrics };
  if (groups.size !== 1) {
    // 条件不一致即排名不公平：如实报分组数，比率停显不冒充公平
    out.state = 'rejected';
    errors.push('fairness-conditions-not-identical');
    out.ratePct = null;
    return out;
  }
  return finish(out, payload, trusted);
}

// ---- 收口：样本门槛/声称聚合比对/状态 ----
function finish(out, payload, trusted) {
  if (out.errors.length) { out.state = 'rejected';
    out.ratePct = null; return out; }
  if (out.incomplete.length) {
    out.state = 'incomplete-denominator';
    out.denominator = null; out.numerator = null; out.ratePct = null;
    return out;
  }
  if (!out.denominator) {
    out.state = 'insufficient-samples'; out.ratePct = null;
    out.errors.push('denominator-zero');
    return out;
  }
  if (STATISTICAL.has(out.id)) {
    const min = trusted.minSamples;
    if (!Number.isSafeInteger(min) || min < 1) {
      out.state = 'insufficient-samples'; out.ratePct = null;
      out.errors.push('minSamples-not-trusted-injected');
      return out;
    }
    out.minSamples = min;
    if (out.denominator < min) {
      out.state = 'insufficient-samples'; out.ratePct = null;
      return out;
    }
  }
  out.ratePct = out.numerator / out.denominator * 100;
  // 声称聚合逐键比对（计数精确、率/指标容差、未知键列明不默认通过）
  const claimed = payload.claimed;
  if (claimed !== undefined && claimed !== null) {
    if (!isObj(claimed)) { out.state = 'rejected';
      out.errors.push('claimed-not-object'); out.ratePct = null;
      return out; }
    const mismatches = [], uncompared = [];
    for (const [k, val] of Object.entries(claimed)) {
      const got = k === 'denominator' ? out.denominator
        : k === 'numerator' ? out.numerator
        : k === 'ratePct' ? out.ratePct : out.metrics?.[k];
      if (got === undefined) { uncompared.push(k); continue; }
      const ok = (k === 'denominator' || k === 'numerator')
        ? val === got
        : typeof got === 'boolean' || typeof val === 'boolean'
          ? val === got
          : fin(val) && fin(got) ? Math.abs(val - got) <= TOL
          : val === got;
      if (!ok) mismatches.push(k);
    }
    out.uncomparedClaimedKeys = uncompared;
    if (mismatches.length) {
      out.state = 'mismatch'; out.mismatches = mismatches;
      out.ratePct = null; return out;
    }
    out.state = 'computed-claimed-verified';
    return out;
  }
  out.state = 'computed';
  return out;
}

// 主入口：runResearch38a(id, payload, trusted)
// trusted={minSamples?,horizonDays?,costPct?,asOf?,thresholds?,
//   expectedDatasetId?,expectedSource?,expectedRosterCount?,
//   expectedDecisionCount?,requireManifest?,
//   expectedManifestIdentity?,reportPeriod?,experienceCutoffDay?}
export function runResearch38a(id, payload = {}, trusted = {}) {
  const out = { id: id ?? null, ...BASE, state: 'rejected',
    denominator: null, numerator: null, ratePct: null,
    metrics: null, errors: [], incomplete: [],
    strippedSelfReported: [] };
  if (!P1B_RESEARCH38A_IDS.includes(id)) {
    out.state = 'out-of-scope';
    out.errors.push('not-in-p1b-research38a-front19');
    return out;
  }
  // 信封判定只套外层：日线行 suspended:true 等业务字段会被
  // payloadRejection 误判 locked（与 manifest 层同口径避开行数据）
  const { roster: _r, bars: _b, benchmarkBars: _bb, decisions: _d,
    rows: _rows, strategies: _s, calendar: _c, manifest: _m,
    claimed: _cl, ...envelope } = isObj(payload) ? payload : {};
  if (!isObj(payload) || simulatedMarker(payload)
    || payloadRejection(envelope)) {
    out.errors.push('payload-rejected-or-simulated'); return out; }
  if (!isObj(trusted)) trusted = {};
  for (const k of ['minSamples', 'thresholds', 'horizonDays', 'costPct'])
    if (k in payload) out.strippedSelfReported.push(k);
  if (trusted.expectedDatasetId !== undefined
    && payload.datasetId !== trusted.expectedDatasetId)
    out.errors.push('dataset-mismatch-vs-trusted');
  if (trusted.expectedSource !== undefined
    && payload.source !== trusted.expectedSource)
    out.errors.push('source-mismatch-vs-trusted');
  if (!str(payload.datasetId) || !str(payload.source))
    out.errors.push('identity-missing');
  // 可信阈值齐备性：缺门槛不发明口径（统计条目同时查 minSamples
  // 在 finish 收口；此处先查阈值，缺失直接 insufficient）
  const need = NEED_THRESHOLDS[id] ?? [];
  const thresholds = isObj(trusted.thresholds) ? trusted.thresholds : {};
  const missingThresholds = need.filter(k => !fin(thresholds[k]));
  if (out.errors.length) return out;
  if (missingThresholds.length) {
    out.state = 'insufficient-samples';
    out.errors.push(...missingThresholds.map(k =>
      `trusted-threshold-missing:${k}`));
    return out;
  }
  const r = STOCK_IDS.has(id) ? runStock(id, payload, trusted, out)
    : PAIRED_IDS.has(id) ? runPaired(id, payload, trusted, out)
    : runFair(id, payload, trusted, out);
  // runStock/runPaired 的 incomplete 在 finish 前已 return 的路径
  // 统一收口为 incomplete-denominator 且分母停显
  if (r.state === 'rejected' && !r.errors.length
    && r.incomplete.length) {
    r.state = 'incomplete-denominator';
    r.denominator = null; r.numerator = null; r.ratePct = null;
  }
  if (r.errors.length && r.state === 'computed') r.state = 'rejected';
  return r;
}

// ---- 样本全集 ingest + 复算执行回读（wave09，2026-12-19）----
// 单条 runResearch38a 只验一条；本层验「前半 19 条样本全集」：
//  1) 齐全性：19 条逐编号登记，缺条目判 missing-sample-source
//     （分母/比率停显，不拿其余条目凑全集），后半/外部编号进
//     extraIds 不执行不冒充覆盖；数组形态重复条目同载荷去重
//     计数、异载荷整集拒绝（同编号两份样本不知哪份是真）。
//  2) 样本真源钉住：载荷自报 datasetId/source 不算真源；须可信
//     注入 expectedDatasetId+expectedSource（common 或 perId）
//     且与载荷一致才算 sourcePinned。未钉住照常复算供候选
//     核对，但全集判 incomplete-full-set 并逐条标
//     sample-truth-source-not-pinned——缺真源如实，不冒充已
//     接真实样本导出。钉住但不一致由单条层整批拒绝。
//  3) 执行回读：每条在同一输入上执行两次，结果指纹（状态/
//     分母/分子/比率/指标/错误/不完整）与输入指纹绑定成
//     receipt；两次不一致或执行改动输入即 readback 不匹配。
//     verifyResearch38aReadback 供落盘回执事后复跑比对，篡改
//     分子/比率/指纹必 mismatch。回读只证确定性与未篡改，
//     不证样本为真、不计真实、不签收。
const receiptOf = (id, inputFp, r) => fpOf({ id, inputFp,
  state: r.state, denominator: r.denominator,
  numerator: r.numerator, ratePct: r.ratePct, metrics: r.metrics,
  errors: r.errors, incomplete: r.incomplete });
const rowCountOf = p => Array.isArray(p?.decisions)
  ? p.decisions.length
  : Array.isArray(p?.rows) ? p.rows.length
  : Array.isArray(p?.strategies) ? p.strategies.length : null;

export function verifyResearch38aReadback(id, payload, trusted,
  receipt) {
  const base = { id: id ?? null, ...BASE, matched: false,
    state: 'mismatch', mismatches: [] };
  if (!P1B_RESEARCH38A_IDS.includes(id)) {
    base.state = 'out-of-scope';
    base.mismatches.push('not-in-p1b-research38a-front19');
    return base;
  }
  if (!isObj(receipt)) { base.mismatches.push('receipt-missing');
    return base; }
  const inputFp = fpOf(payload ?? null);
  const r = runResearch38a(id, payload, trusted);
  const expect = { id, state: r.state, denominator: r.denominator,
    numerator: r.numerator, ratePct: r.ratePct,
    receiptFingerprint: receiptOf(id, inputFp, r) };
  for (const k of Object.keys(expect))
    if (receipt[k] !== expect[k]) base.mismatches.push(k);
  base.matched = base.mismatches.length === 0;
  base.state = base.matched ? 'readback-matched' : 'mismatch';
  base.recomputedState = r.state;
  return base;
}

// bundle={entries:{id:payload}|[{id,payload}]}
// trusted={common:{...},perId:{id:{...}}}（perId 覆盖 common）
export function ingestResearch38aFullSet(bundle = {}, trusted = {}) {
  const out = { ...BASE, state: 'incomplete-full-set',
    expectedCount: P1B_RESEARCH38A_IDS.length, presentCount: 0,
    computedCount: 0, sourcePinnedCount: 0, readbackMatchedCount: 0,
    duplicateEntries: 0, missingIds: [], extraIds: [],
    ingestedRows: 0, results: [], errors: [] };
  const common = isObj(trusted?.common) ? trusted.common : {};
  const perId = isObj(trusted?.perId) ? trusted.perId : {};
  const entries = new Map();
  const raw = bundle?.entries;
  const pairs = Array.isArray(raw)
    ? raw.map(e => [e?.id, e?.payload])
    : isObj(raw) ? Object.entries(raw) : null;
  if (!pairs) { out.errors.push('entries-missing-or-invalid');
    out.missingIds = [...P1B_RESEARCH38A_IDS];
    out.results = P1B_RESEARCH38A_IDS.map(id => ({ id,
      present: false, state: 'missing-sample-source',
      denominator: null, numerator: null, ratePct: null,
      sourcePinned: false, readbackMatched: false,
      errors: ['sample-entry-missing'] }));
    return out; }
  for (const [id, payload] of pairs) {
    if (!P1B_RESEARCH38A_IDS.includes(id)) {
      if (!out.extraIds.includes(id ?? null))
        out.extraIds.push(id ?? null);
      continue; }
    if (entries.has(id)) {
      if (fpOf(entries.get(id)) !== fpOf(payload))
        out.errors.push(`duplicate-entry-conflict:${id}`);
      else out.duplicateEntries++;
      continue; }
    entries.set(id, payload);
  }
  for (const id of P1B_RESEARCH38A_IDS) {
    if (!entries.has(id)) {
      out.missingIds.push(id);
      out.results.push({ id, present: false,
        state: 'missing-sample-source', denominator: null,
        numerator: null, ratePct: null, sourcePinned: false,
        readbackMatched: false, errors: ['sample-entry-missing'] });
      continue; }
    const payload = entries.get(id);
    const t = { ...common, ...(isObj(perId[id]) ? perId[id] : {}) };
    const pinned = str(t.expectedDatasetId) !== null
      && str(t.expectedSource) !== null
      && payload?.datasetId === t.expectedDatasetId
      && payload?.source === t.expectedSource;
    const inputFpBefore = fpOf(payload ?? null);
    const r1 = runResearch38a(id, payload, t);
    const inputFpAfter = fpOf(payload ?? null);
    const r2 = runResearch38a(id, payload, t);
    const receiptFingerprint = receiptOf(id, inputFpBefore, r1);
    const readbackMatched = inputFpBefore === inputFpAfter
      && receiptFingerprint === receiptOf(id, inputFpAfter, r2);
    const rows = rowCountOf(payload);
    out.presentCount++;
    if (rows !== null) out.ingestedRows += rows;
    if (r1.state === 'computed'
      || r1.state === 'computed-claimed-verified')
      out.computedCount++;
    if (pinned) out.sourcePinnedCount++;
    if (readbackMatched) out.readbackMatchedCount++;
    out.results.push({ id, present: true, state: r1.state,
      denominator: r1.denominator, numerator: r1.numerator,
      ratePct: r1.ratePct, metrics: r1.metrics,
      conclusionScope: r1.conclusionScope,
      ingestedRows: rows, sourcePinned: pinned,
      readbackMatched, receiptFingerprint,
      errors: [...r1.errors,
        ...(pinned ? [] : ['sample-truth-source-not-pinned']),
        ...(readbackMatched ? [] : ['readback-mismatch'])],
      incomplete: r1.incomplete });
  }
  if (out.errors.length) out.state = 'rejected';
  else if (!out.missingIds.length && !out.extraIds.length
    && out.computedCount === out.expectedCount
    && out.sourcePinnedCount === out.expectedCount
    && out.readbackMatchedCount === out.expectedCount)
    out.state = 'full-set-computed';
  return out;
}
