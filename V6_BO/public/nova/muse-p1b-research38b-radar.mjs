// P1-B 研究复算 38 后半（19 条）+ 雷达样本审计（2026-12-19，#1149
// 本地隔离新建，未推送/未合并/未部署/不签收）。
// 后半 = 224 重分研究 38 顺序的后 19 条：53.e 起至 12.a（前半 19 条
// 不在本层，传入一律 out-of-scope，防两线重复冒充覆盖）。
// 与 muse-p1b82-isolation 的分工：那层做样本管线（身份/窗口/去重/
// 防未来函数/分层/最小样本）且命中取行内布尔声称；本层在其校验
// 之上逐行独立复算命中——由原始数值字段 + 调用方可信注入阈值派生，
// 与声称布尔不一致即整批 rejected（声称不算证据）。阈值只认
// trusted.thresholds，载荷自报 thresholds/minSamples 剥离不用；
// 缺可信阈值不发明正式口径，判 insufficient-samples 且比率停显。
// 雷达样本：16.a/16.b/20.a/21.a/21.b/22.b/25.a 的事件行另过
// auditRadarSamples（事件身份去重、事件时点≤决策<结果、severity
// 只认 research、实时声称拒绝、覆盖率只对可信 universeSize 算）。
// 红线：isolated=true、countsAsReal=false、formallyAcceptedNew=0、
// acceptance 恒 not-formally-accepted；不回显 sampleId；真实全集
// 样本/真实回包/正式入口/主工程签收仍属外部/验收层。
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
import { ingestP1b82Samples, p1b82Contract }
  from './muse-p1b82-isolation.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0, acceptance: 'not-formally-accepted',
  externalRemainder: '真实全集样本/真实回包/正式入口集成/主工程签收' });

export const P1B_RESEARCH38B_IDS = Object.freeze([
  '53.e', '16.a', '16.b', '20.a', '21.a', '21.b', '22.b', '25.a',
  '17.a', '27.a', '28.a', '31.a', '31.b', '32.j', 'STR05', 'MD17',
  'MD18', '14.b', '12.a']);
export const P1B_RADAR_SAMPLE_IDS = Object.freeze([
  '16.a', '16.b', '20.a', '21.a', '21.b', '22.b', '25.a']);

// 逐条派生规则：needs=可信阈值键（缺一即不可复算）；derive(r,t)
// 返回 true/false，原始字段域外返回 null（整批拒绝，不填零不猜）。
const inPct = (v, lo = -100, hi = 10000) => fin(v) && v >= lo && v <= hi;
const RULES = {
  // 真退化：须已控 regime 且近期较基线跌幅达可信门槛；未控恒 false
  // （与 p1b82 行检一致：未控却声称 true 已在管线层被拒）。
  '53.e': { needs: ['degradationDropPct'], derive: (r, t) =>
    inPct(r.baselinePct) && inPct(r.recentPct)
      && typeof r.regimeControlled === 'boolean'
      ? r.regimeControlled
        && r.baselinePct - r.recentPct >= t.degradationDropPct : null },
  // 竞价强开盘弱：竞价涨幅达门槛、开盘回落达门槛、转弱在时限内。
  '16.a': { needs: ['auctionStrongPct', 'openFadePct', 'weakWithinMin'],
    derive: (r, t) => inPct(r.auctionPct) && inPct(r.openPct)
      && fin(r.minutesToWeak) && r.minutesToWeak >= 0
      ? r.auctionPct >= t.auctionStrongPct
        && r.auctionPct - r.openPct >= t.openFadePct
        && r.minutesToWeak <= t.weakWithinMin : null },
  // 失效特征落在有效窗内：须带观测年龄 observedAgeMin 原始字段，
  // 只有 validWindowMin 自报窗宽不可复算（缺字段整批拒绝）。
  '16.b': { needs: [], derive: r =>
    fin(r.validWindowMin) && r.validWindowMin > 0
      && fin(r.observedAgeMin) && r.observedAgeMin >= 0
      && str(r.failureFeature)
      ? r.observedAgeMin <= r.validWindowMin : null },
  // 板块轮动：切换次数与资金迁移幅度双达门槛。
  '20.a': { needs: ['minSwitches', 'minMigrationPct'], derive: (r, t) =>
    Number.isInteger(r.switchCount) && r.switchCount >= 0
      && inPct(r.fundMigrationPct)
      ? r.switchCount >= t.minSwitches
        && Math.abs(r.fundMigrationPct) >= t.minMigrationPct : null },
  // 分段背离：分段收益与基准差绝对值达门槛；带 excessPct 声称须对齐。
  '21.a': { needs: ['divergencePct'], derive: (r, t) => {
    if (!inPct(r.segmentReturnPct) || !inPct(r.benchmarkPct)) return null;
    const ex = r.segmentReturnPct - r.benchmarkPct;
    if (r.excessPct !== undefined
      && (!fin(r.excessPct) || Math.abs(r.excessPct - ex) > 0.011))
      return null;
    return Math.abs(ex) >= t.divergencePct; } },
  // 分段适配：该分段结果达可信下限（不以正收益冒充适配结论）。
  '21.b': { needs: ['adaptedMinPct'], derive: (r, t) =>
    inPct(r.outcomePct) && str(r.segment)
      ? r.outcomePct >= t.adaptedMinPct : null },
  // 量价 regime 分类：标签合法（管线层已查）且量比/收益符号与标签
  // 不自相矛盾——真反转须量比达门槛且收益为正，风险释放须收益为负，
  // 弱反弹须收益为正；趋势修复只验域（口径归主工程，不发明）。
  '22.b': { needs: ['reversalVolumeRatio'], derive: (r, t) => {
    if (!fin(r.volumeRatio) || r.volumeRatio < 0 || !inPct(r.returnPct))
      return null;
    switch (r.regimeLabel) {
      case 'true-reversal':
        return r.volumeRatio >= t.reversalVolumeRatio && r.returnPct > 0;
      case 'risk-release': return r.returnPct < 0;
      case 'weak-rebound': return r.returnPct > 0;
      case 'trend-repair': return true;
      default: return null; } } },
  // 市场 regime 分类：breadth 与极端标签不矛盾（bull 须广度达门槛、
  // bear 须广度不高于门槛），其余标签只验广度域 [0,100]。
  '25.a': { needs: ['bullBreadthPct', 'bearBreadthPct'], derive: (r, t) => {
    if (!fin(r.breadthPct) || r.breadthPct < 0 || r.breadthPct > 100)
      return null;
    if (r.regimeLabel === 'bull') return r.breadthPct >= t.bullBreadthPct;
    if (r.regimeLabel === 'bear') return r.breadthPct <= t.bearBreadthPct;
    return true; } },
  // 盘中冲高回落：高点达门槛且收盘自高点回落达门槛。
  '17.a': { needs: ['breakoutPct', 'fadePct'], derive: (r, t) =>
    inPct(r.intradayHighPct) && inPct(r.closePct)
      && fin(r.volumeRatio) && r.volumeRatio >= 0 && inPct(r.fundFlowPct)
      ? r.intradayHighPct >= t.breakoutPct
        && r.intradayHighPct - r.closePct >= t.fadePct : null },
  // regime 内正收益：结果为正（regime 身份管线层必填）。
  '27.a': { needs: [], derive: r =>
    inPct(r.outcomePct) && str(r.regime) ? r.outcomePct > 0 : null },
  // 极端 regime 存活：结果不低于可信存活下限。
  '28.a': { needs: ['survivalFloorPct'], derive: (r, t) =>
    inPct(r.outcomePct) && str(r.extremeRegime)
      ? r.outcomePct >= t.survivalFloorPct : null },
  // 正式/研究策略验证：种类身份与编号对齐（管线层已查）且结果
  // 达可信验证下限；两条共用下限键、身份不可串。
  '31.a': { needs: ['validationMinPct'], derive: (r, t) =>
    r.strategyKind === 'formal' && inPct(r.outcomePct)
      ? r.outcomePct >= t.validationMinPct : null },
  '31.b': { needs: ['validationMinPct'], derive: (r, t) =>
    r.strategyKind === 'research' && inPct(r.outcomePct)
      ? r.outcomePct >= t.validationMinPct : null },
  // 形态可交易验证：可交易且成交率/结果双达门槛（只 tradable
  // 布尔不算验证通过）。
  '32.j': { needs: ['minFillRatePct', 'validationMinPct'],
    derive: (r, t) => typeof r.tradable === 'boolean'
      && fin(r.fillRatePct) && r.fillRatePct >= 0 && r.fillRatePct <= 100
      && inPct(r.outcomePct)
      ? r.tradable && r.fillRatePct >= t.minFillRatePct
        && r.outcomePct >= t.validationMinPct : null },
  // 共振增益：共振收益严格高于单策略且共振数≥2（增量如实可算）。
  STR05: { needs: [], derive: r =>
    Number.isInteger(r.resonanceCount) && inPct(r.singlePct)
      && inPct(r.resonancePct)
      ? r.resonanceCount >= 2 && r.resonancePct > r.singlePct : null },
  // 数据源合规候选：官方文档已查、许可在可信白名单、样本行数达
  // 门槛；白名单只认 trusted.allowedLicenses（自报许可不算合规）。
  MD17: { needs: ['minSampleRows'], derive: (r, t, trusted) =>
    typeof r.officialDocChecked === 'boolean' && str(r.license)
      && Number.isInteger(r.sampleRows) && r.sampleRows >= 0
      && Array.isArray(trusted.allowedLicenses)
      ? r.officialDocChecked
        && trusted.allowedLicenses.includes(r.license)
        && r.sampleRows >= t.minSampleRows : null },
  // 日线连续：有日线且与上一交易日间隔不超可信日历上限
  // （长假间隔由调用方口径注入，本层不发明交易日历）。
  MD18: { needs: ['maxCalendarGapDays'], derive: (r, t) => {
    const prev = Date.parse(`${r.prevTradeDate}T00:00:00Z`);
    const cur = Date.parse(`${r.tradeDate}T00:00:00Z`);
    if (!fin(prev) || !fin(cur) || typeof r.hasDailyBar !== 'boolean')
      return null;
    const gap = (cur - prev) / 86400000;
    return r.hasDailyBar && gap > 0 && gap <= t.maxCalendarGapDays; } },
  // 推荐衰减：推荐天数达门槛且结果不高于可信衰减上限。
  '14.b': { needs: ['minDaysRecommended', 'decayOutcomePct'],
    derive: (r, t) => Number.isInteger(r.recommendCount)
      && r.recommendCount >= 0 && fin(r.daysRecommended)
      && r.daysRecommended >= 0 && inPct(r.outcomePct)
      ? r.daysRecommended >= t.minDaysRecommended
        && r.outcomePct <= t.decayOutcomePct : null },
  // 流动性枯竭：连续跌停达门槛、换手不高于上限且不可退出。
  '12.a': { needs: ['minLimitDownDays', 'maxTurnoverPct'],
    derive: (r, t) => Number.isInteger(r.limitDownDays)
      && r.limitDownDays >= 0 && fin(r.turnoverPct) && r.turnoverPct >= 0
      && typeof r.exitable === 'boolean'
      ? r.limitDownDays >= t.minLimitDownDays
        && r.turnoverPct <= t.maxTurnoverPct && r.exitable === false
      : null },
};
export const P1B_RESEARCH38B_SPECS = Object.freeze(Object.fromEntries(
  P1B_RESEARCH38B_IDS.map(id => [id, Object.freeze({
    hitField: p1b82Contract(id).hitField,
    required: Object.freeze([...p1b82Contract(id).required]),
    thresholdKeys: Object.freeze([...RULES[id].needs]),
    radar: P1B_RADAR_SAMPLE_IDS.includes(id) })])));

// 与管线层同口径取纳入行：排除行（须理由，管线层查）与同
// sampleId 同内容重复行不进分母；冲突重复由管线层整批拒绝。
function includedRows(rows) {
  const seen = new Set(); const out = [];
  for (const r of rows) {
    if (!isObj(r) || r.excluded === true) continue;
    if (seen.has(r.sampleId)) continue;
    seen.add(r.sampleId); out.push(r);
  }
  return out;
}

// recalcResearch38b(id, payload, trusted)：payload 同管线层
// {rows,datasetId,source,window}；trusted 另含 thresholds{} 与
// MD17 的 allowedLicenses。返回派生 numerator/ratePct（达标才给
// 比率）、mismatchCount（声称≠派生行数，不回显 sampleId）。
export function recalcResearch38b(id, payload = {}, trusted = {}) {
  const out = { id, ...BASE, state: 'rejected', denominator: null,
    numerator: null, claimedNumerator: null, mismatchCount: null,
    ratePct: null, errors: [], strippedSelfReported: [] };
  if (!P1B_RESEARCH38B_IDS.includes(id)) {
    out.state = 'out-of-scope';
    out.errors.push('not-in-p1b-research38b'); return out; }
  if (isObj(payload)) for (const k of ['thresholds', 'minSamples'])
    if (k in payload) out.strippedSelfReported.push(k);
  const rule = RULES[id];
  const t = isObj(trusted.thresholds) ? trusted.thresholds : {};
  const missingKeys = rule.needs.filter(k => !fin(t[k]));
  if (id === 'MD17' && !Array.isArray(trusted.allowedLicenses))
    missingKeys.push('allowedLicenses');

  if (payloadRejection(payload)) {
    out.errors.push('envelope-rejected-by-truth-source'); return out; }
  const pipe = ingestP1b82Samples(id, payload, trusted);
  out.strippedSelfReported = [...new Set(
    [...out.strippedSelfReported, ...pipe.strippedSelfReported])];
  if (pipe.state === 'rejected' || pipe.state === 'out-of-scope') {
    out.errors.push(...pipe.errors); return out; }
  // 管线已过（computed 或 insufficient-samples）：逐行派生复算。
  const rows = includedRows(payload.rows);
  const hitField = P1B_RESEARCH38B_SPECS[id].hitField;
  let derived = 0, claimed = 0, mismatches = 0;
  rows.forEach((r, i) => {
    if (r[hitField]) claimed++;
    if (missingKeys.length) return;
    const d = rule.derive(r, t, trusted);
    if (d === null) { out.errors.push(`row[${i}]:recalc-domain-invalid`);
      return; }
    if (d) derived++;
    if (d !== r[hitField]) mismatches++;
  });
  out.denominator = pipe.denominator;
  out.claimedNumerator = claimed;
  out.excludedCount = pipe.excludedCount;
  out.duplicateCount = pipe.duplicateCount;
  out.tierCounts = pipe.tierCounts;
  out.contentFingerprint = pipe.contentFingerprint;
  if (out.errors.length) return out;
  if (missingKeys.length) {
    // 无可信阈值不派生、不给比率；声称分子如实单列不冒充复算。
    out.state = 'insufficient-samples';
    out.errors.push(`thresholds-not-trusted-injected:${missingKeys.join('/')}`);
    return out; }
  out.numerator = derived; out.mismatchCount = mismatches;
  if (mismatches > 0) {
    out.errors.push('claimed-hit-differs-from-recalc'); return out; }
  if (pipe.state === 'insufficient-samples') {
    out.state = 'insufficient-samples';
    out.errors.push(...pipe.errors); return out; }
  out.state = 'computed';
  out.ratePct = derived / pipe.denominator * 100;
  out.conclusionScope = pipe.conclusionScope;
  out.meanOutcomePct = pipe.meanOutcomePct;
  // 增量型条目附派生增量均值（给定行口径，不升级研究结论）。
  const delta = { STR05: r => r.resonancePct - r.singlePct,
    '21.a': r => r.segmentReturnPct - r.benchmarkPct,
    '53.e': r => r.recentPct - r.baselinePct }[id];
  if (delta) out.meanDeltaPct = rows.reduce((s, r) => s + delta(r), 0)
    / rows.length;
  return out;
}

// ---- 雷达样本审计 ----
// 事件行：{sampleId,code,tradeDate,eventType,eventAt,featureAt,
// decisionAt,outcomeAt,tier,severity,source[,realtimeClaim]}
// trusted：{expectedSource?,minSamples?,universeSize?}（可信注入；
// 载荷自报 universeSize/minSamples 剥离不用）。
const RADAR_EVENT_TYPES = Object.freeze(['speed', 'volume-burst',
  'breakout', 'auction-fade', 'rotation', 'divergence', 'regime',
  'intraday-fade']);
const TIERS = ['native', 'computed', 'estimated', 'missing'];
const MAX_RADAR_ROWS = 50000;
export function auditRadarSamples(payload = {}, trusted = {}) {
  const out = { ...BASE, state: 'rejected', eventCount: null,
    distinctCodes: null, coveragePct: null, errors: [],
    strippedSelfReported: [] };
  if (isObj(payload)) for (const k of ['minSamples', 'universeSize'])
    if (k in payload) out.strippedSelfReported.push(k);
  const rows = isObj(payload) ? payload.rows : null;
  if (!Array.isArray(rows) || !rows.length) {
    out.errors.push('rows-empty'); return out; }
  if (rows.length > MAX_RADAR_ROWS) {
    out.errors.push('rows-too-many-must-shard'); return out; }
  const seen = new Map(); let duplicates = 0;
  const tierCounts = Object.fromEntries(TIERS.map(x => [x, 0]));
  const typeCounts = {}; const codes = new Set(); const kept = [];
  rows.forEach((r, i) => {
    const bad = c => out.errors.push(`row[${i}]:${c}`);
    if (!isObj(r)) return bad('not-object');
    if (!str(r.sampleId)) return bad('sampleId-missing');
    if (!code6(r.code)) return bad('code-invalid');
    if (!str(r.tradeDate)) return bad('tradeDate-missing');
    if (!RADAR_EVENT_TYPES.includes(r.eventType))
      return bad('event-type-unknown');
    if (!TIERS.includes(r.tier) || r.tier === 'missing')
      return bad('tier-invalid');
    // 雷达样本只作研究证据：severity 非 research 或声称实时即拒绝，
    // 分钟/日级事件不冒充 15 秒实时信号。
    if (r.severity !== 'research') return bad('severity-not-research');
    if (r.realtimeClaim === true) return bad('realtime-claim-rejected');
    if (!str(r.source)) return bad('source-missing');
    if (trusted.expectedSource != null
      && r.source !== trusted.expectedSource)
      return bad('source-mismatch');
    const ts = [r.featureAt, r.eventAt, r.decisionAt, r.outcomeAt];
    if (!ts.every(fin)) return bad('timestamps-missing');
    // 特征 ≤ 事件 ≤ 决策 < 结果：事件晚于决策即未来函数。
    if (r.featureAt > r.eventAt || r.eventAt > r.decisionAt
      || r.outcomeAt <= r.decisionAt) return bad('lookahead');
    const key = `${r.code}|${r.tradeDate}|${r.eventType}`;
    const fp = JSON.stringify([r.eventAt, r.tier, r.source]);
    if (seen.has(key)) {
      if (seen.get(key) !== fp) return bad('duplicate-event-conflict');
      duplicates++; return; }
    seen.set(key, fp); kept.push(r);
    tierCounts[r.tier]++; codes.add(r.code);
    typeCounts[r.eventType] = (typeCounts[r.eventType] ?? 0) + 1;
  });
  if (out.errors.length) return out; // 无效行不静默缩小样本
  out.eventCount = kept.length; out.distinctCodes = codes.size;
  out.duplicateCount = duplicates; out.tierCounts = tierCounts;
  out.typeCounts = typeCounts;
  const min = trusted.minSamples;
  if (!fin(min) || min < 1) {
    out.state = 'insufficient-samples';
    out.errors.push('minSamples-not-trusted-injected'); return out; }
  if (kept.length < min) { out.state = 'insufficient-samples';
    return out; }
  out.state = 'computed';
  // 覆盖率只对可信 universeSize 算；无可信全集不编覆盖率。
  if (fin(trusted.universeSize) && trusted.universeSize >= codes.size
    && trusted.universeSize > 0)
    out.coveragePct = codes.size / trusted.universeSize * 100;
  else out.coverageNote = 'universe-size-not-trusted-injected';
  out.conclusionScope = tierCounts.estimated > 0
    ? 'given-rows-including-estimated' : 'given-rows-only';
  return out;
}
