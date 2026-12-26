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
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';
import { ingestP1b82Samples, p1b82Contract }
  from './muse-p1b82-isolation.mjs';
import { verifySampleManifest } from './muse-p1b-manifest.mjs';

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
  // 量价 regime 分类：与 semantics-mod060302 同口径复算标签一致性
  // （缩量反弹量比<1、放量类量比≥1；aboveTrend/priorDownDays 原始
  // 字段不在本行契约内，真反转/趋势修复只验量价面，不冒充全口径）。
  // 旧版 trend-repair 恒 true（量比 0、收益 -99 也算 classified）
  // 为假正常，2026-12-19 wave10 收紧并留回归。
  '22.b': { needs: ['reversalVolumeRatio'], derive: (r, t) => {
    if (!fin(r.volumeRatio) || r.volumeRatio < 0 || !inPct(r.returnPct))
      return null;
    switch (r.regimeLabel) {
      case 'true-reversal':
        return r.volumeRatio >= t.reversalVolumeRatio && r.returnPct > 0;
      case 'risk-release':
        return r.returnPct < 0 && r.volumeRatio >= 1;
      case 'weak-rebound':
        return r.returnPct > 0 && r.volumeRatio < 1;
      case 'trend-repair':
        return r.returnPct > 0 && r.volumeRatio >= 1;
      default: return null; } } },
  // 市场 regime 分类：breadth 与标签不矛盾。bull/bear 用可信广度
  // 门槛；range 须广度落在 bear–bull 之间；weak-repair 广度<50、
  // strong-accel 广度≥70、ebb 广度≥50（semantics 同口径广度面，
  // indexPct20d 若在行内另验符号）；liquidity-contraction 广度
  // 不足以复算，须行内 liquidityChangePct<0，缺字段整批拒绝
  // （旧版其余标签恒 true 为假正常，wave10 收紧）。other 为残差
  // 类，classified 定义性成立，单列不升级。
  '25.a': { needs: ['bullBreadthPct', 'bearBreadthPct'], derive: (r, t) => {
    if (!fin(r.breadthPct) || r.breadthPct < 0 || r.breadthPct > 100)
      return null;
    const idx = r.indexPct20d;
    if (idx !== undefined && !inPct(idx)) return null;
    switch (r.regimeLabel) {
      case 'bull': return r.breadthPct >= t.bullBreadthPct;
      case 'bear': return r.breadthPct <= t.bearBreadthPct;
      case 'range':
        return r.breadthPct > t.bearBreadthPct
          && r.breadthPct < t.bullBreadthPct;
      case 'weak-repair':
        return r.breadthPct < 50 && (idx === undefined || idx > 0);
      case 'strong-accel':
        return r.breadthPct >= 70 && (idx === undefined || idx > 0);
      case 'ebb':
        return r.breadthPct >= 50 && (idx === undefined || idx < 0);
      case 'liquidity-contraction':
        return fin(r.liquidityChangePct)
          ? r.liquidityChangePct < 0 : null;
      case 'other': return true;
      default: return null; } } },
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
    // 严格日期：2026-02-30 等非法日历日不得被 Date.parse 滚动
    // 成 03-02 冒充真实交易日，往返不一致整批拒绝。
    const strict = s => {
      if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s))
        return NaN;
      const ms = Date.parse(`${s}T00:00:00Z`);
      return fin(ms) && new Date(ms).toISOString().slice(0, 10) === s
        ? ms : NaN; };
    const prev = strict(r.prevTradeDate);
    const cur = strict(r.tradeDate);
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

// 可信阈值域：幅度类门槛为负会让命中平凡成立（假正常），域外
// 按未注入处理（insufficient，不派生）。下限类（存活/衰减/验证/
// 适配）可为负，不在此限。
const THRESHOLD_DOMAIN = {
  degradationDropPct: v => v >= 0, auctionStrongPct: v => v >= 0,
  openFadePct: v => v >= 0, weakWithinMin: v => v >= 0,
  minSwitches: v => Number.isInteger(v) && v >= 0,
  minMigrationPct: v => v >= 0, divergencePct: v => v >= 0,
  reversalVolumeRatio: v => v > 0,
  bullBreadthPct: v => v >= 0 && v <= 100,
  bearBreadthPct: v => v >= 0 && v <= 100,
  breakoutPct: v => v >= 0, fadePct: v => v >= 0,
  minFillRatePct: v => v >= 0 && v <= 100,
  minSampleRows: v => Number.isInteger(v) && v >= 0,
  maxCalendarGapDays: v => v >= 1,
  minDaysRecommended: v => v >= 0,
  minLimitDownDays: v => Number.isInteger(v) && v >= 0,
  maxTurnoverPct: v => v >= 0 };

// ---- 合法样本源核实（wave10，C2a 后半整组口径）----
// 核实成立须同时：①载荷非拒绝信封/非模拟标记；②datasetId/source
// 由调用方可信注入钉住且与载荷一致（自报身份不算核实，旧版
// expected 可缺省即放行）；③manifest 在场且三指纹/分母/分层复算
// verified，manifest 身份与钉住身份一致（串数据集/串来源/串窗口
// 拒绝）。manifest verified 只证行集与清单自洽，不证签发方真伪
// （归导出方/主工程），故结论只到 candidate，永不转完整。
// 任一不成立 → state unverified/rejected，整组登记外部（E4 候选，
// 待中央重算 326），不以给定行比率冒充全集研究结论。
export function assessResearch38bSampleSource(payload = {}, trusted = {}) {
  const out = { ...BASE, state: 'unverified', reasons: [],
    manifestState: null, manifestDenominator: null,
    identityPinned: false,
    externalDisposition: 'register-external-E4-pending-central-recalc',
    note: '样本源未核实：整组登记外部候选，不计转完整' };
  if (!isObj(payload) || payloadRejection(payload)
    || simulatedMarker(payload)) {
    out.state = 'rejected';
    out.reasons.push('payload-rejected-or-simulated'); return out; }
  const pinDataset = str(trusted.expectedDatasetId);
  const pinSource = str(trusted.expectedSource);
  if (!pinDataset) out.reasons.push('expectedDatasetId-not-trusted-injected');
  else if (payload.datasetId !== pinDataset)
    out.reasons.push('dataset-identity-mismatch');
  if (!pinSource) out.reasons.push('expectedSource-not-trusted-injected');
  else if (payload.source !== pinSource)
    out.reasons.push('source-identity-mismatch');
  out.identityPinned = Boolean(pinDataset && pinSource
    && payload.datasetId === pinDataset
    && payload.source === pinSource);
  if (payload.manifest === undefined || payload.manifest === null) {
    out.manifestState = 'missing';
    out.reasons.push('manifest-missing-denominator-unverified');
    return out; }
  const v = verifySampleManifest({ rows: payload.rows,
    manifest: payload.manifest,
    expected: { datasetId: pinDataset ?? payload.datasetId,
      source: pinSource ?? payload.source,
      window: trusted.expectedWindow ?? payload.window } });
  out.manifestState = v.state;
  if (v.state !== 'verified') {
    out.reasons.push(`manifest-not-verified:${v.state}:${v.reason ?? ''}`);
    if (v.state === 'rejected' || v.state === 'mismatch')
      out.state = 'rejected';
    return out; }
  out.manifestDenominator = v.denominator;
  if (out.reasons.length) return out; // 清单自洽但身份未钉住仍未核实
  out.state = 'verified';
  out.externalDisposition = 'none-candidate-only';
  out.note = 'manifest 三指纹/分母复算一致且身份可信钉住；'
    + '签发方真伪/正式入口/签收仍外部，只到候选';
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
  const missingKeys = rule.needs.filter(k => !fin(t[k])
    || (THRESHOLD_DOMAIN[k] && !THRESHOLD_DOMAIN[k](t[k])));
  if (fin(t.bullBreadthPct) && fin(t.bearBreadthPct)
    && t.bullBreadthPct <= t.bearBreadthPct
    && rule.needs.includes('bullBreadthPct'))
    missingKeys.push('bullBreadthPct<=bearBreadthPct');
  if (id === 'MD17' && !Array.isArray(trusted.allowedLicenses))
    missingKeys.push('allowedLicenses');
  // 样本源核实随结果单列：未核实不冒充全集结论；manifest 在场
  // 却复算不符=行集被改/串样本，整批拒绝（不因未要求核实放行）。
  const sourceCheck = assessResearch38bSampleSource(payload, trusted);
  out.sourceVerification = sourceCheck.state;
  out.sourceReasons = sourceCheck.reasons;
  out.manifestState = sourceCheck.manifestState;
  if (isObj(payload) && payload.manifest != null
    && sourceCheck.manifestState !== 'verified') {
    out.errors.push(...sourceCheck.reasons
      .filter(r => r.startsWith('manifest-not-verified')));
    return out; }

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
  if (sourceCheck.manifestDenominator != null
    && sourceCheck.manifestDenominator !== pipe.denominator) {
    out.state = 'rejected';
    out.errors.push('manifest-denominator-vs-pipeline-mismatch');
    return out; }
  if (pipe.state === 'insufficient-samples') {
    out.state = 'insufficient-samples';
    out.errors.push(...pipe.errors); return out; }
  if (trusted.requireVerifiedSource === true
    && sourceCheck.state !== 'verified') {
    // 要求核实源而未核实：派生计数单列，比率停显，整组外部登记。
    out.state = 'insufficient-samples';
    out.errors.push(`sample-source-not-verified:${sourceCheck.reasons.join('/')}`);
    return out; }
  out.state = 'computed';
  out.ratePct = derived / pipe.denominator * 100;
  out.conclusionScope = sourceCheck.state === 'verified'
    ? `${pipe.conclusionScope}+manifest-verified-identity-pinned`
    : pipe.conclusionScope;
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
  // 样本源核实同研究行口径：manifest 在场不符整批拒绝；
  // requireVerifiedSource 时未核实不给覆盖结论（整组外部登记）。
  const sourceCheck = assessResearch38bSampleSource(payload, trusted);
  out.sourceVerification = sourceCheck.state;
  out.sourceReasons = sourceCheck.reasons;
  out.manifestState = sourceCheck.manifestState;
  if (isObj(payload) && payload.manifest != null
    && sourceCheck.manifestState !== 'verified') {
    out.errors.push(...sourceCheck.reasons
      .filter(r => r.startsWith('manifest-not-verified')));
    return out; }
  const rows = isObj(payload) ? payload.rows : null;
  if (!Array.isArray(rows) || !rows.length) {
    out.errors.push('rows-empty'); return out; }
  if (rows.length > MAX_RADAR_ROWS) {
    out.errors.push('rows-too-many-must-shard'); return out; }
  const seen = new Map(); const seenSampleIds = new Map();
  let duplicates = 0;
  const tierCounts = Object.fromEntries(TIERS.map(x => [x, 0]));
  const typeCounts = {}; const codes = new Set(); const kept = [];
  rows.forEach((r, i) => {
    const bad = c => out.errors.push(`row[${i}]:${c}`);
    if (!isObj(r)) return bad('not-object');
    if (!str(r.sampleId)) return bad('sampleId-missing');
    if (!code6(r.code)) return bad('code-invalid');
    // tradeDate 须真实日历日（2026-02-30 不滚动冒充，MD18 同口径）
    const tradeMs = str(r.tradeDate)
      && /^\d{4}-\d{2}-\d{2}$/.test(r.tradeDate)
      ? Date.parse(`${r.tradeDate}T00:00:00Z`) : NaN;
    if (!fin(tradeMs)
      || new Date(tradeMs).toISOString().slice(0, 10) !== r.tradeDate)
      return bad('tradeDate-invalid');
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
    // 指纹含全部时点：同事件不同决策/结果时点是冲突重复，
    // 不得静默去重缩小样本或吞掉不同结果。
    const fp = JSON.stringify([r.featureAt, r.eventAt, r.decisionAt,
      r.outcomeAt, r.tier, r.source]);
    // 同 sampleId 指向不同事件=串样本，整批拒绝（不回显 sampleId）
    if (seenSampleIds.has(r.sampleId)
      && seenSampleIds.get(r.sampleId) !== key)
      return bad('sample-id-event-conflict');
    seenSampleIds.set(r.sampleId, key);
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
  if (trusted.requireVerifiedSource === true
    && sourceCheck.state !== 'verified') {
    out.state = 'insufficient-samples';
    out.errors.push(
      `sample-source-not-verified:${sourceCheck.reasons.join('/')}`);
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

// ---- 统一派发入口（供中央 hub/live-entry 单链调用）----
// 此前本层只有测试调用、无生产调用者。dispatchResearch38b 按编号
// 路由：19 条全走逐行复算；雷达 7 条另须事件样本审计（payload.
// radarRows）双过才 computed，缺雷达行如实 insufficient 不冒充。
// 仍 isolated/countsAsReal=false，真实全集样本与中央裁决另计。
export function dispatchResearch38b(id, payload = {}, trusted = {}) {
  const recalc = recalcResearch38b(id, payload, trusted);
  if (recalc.state === 'out-of-scope' || recalc.state === 'rejected')
    return { ...recalc, radar: null };
  if (!P1B_RADAR_SAMPLE_IDS.includes(id))
    return { ...recalc, radar: null };
  const radarRows = isObj(payload) ? payload.radarRows : null;
  if (!Array.isArray(radarRows) || !radarRows.length)
    return { ...recalc, state: 'insufficient-samples', ratePct: null,
      radar: null,
      errors: [...recalc.errors, 'radar-rows-not-supplied'] };
  const radar = auditRadarSamples({ rows: radarRows,
    datasetId: payload.datasetId, source: payload.source,
    window: payload.window, manifest: payload.radarManifest }, trusted);
  if (radar.state !== 'computed')
    return { ...recalc, state: radar.state === 'rejected'
        ? 'rejected' : 'insufficient-samples',
      ratePct: null, radar,
      errors: [...recalc.errors, ...radar.errors] };
  return { ...recalc, radar };
}

// ---- C2a 后半整组 ingest + 外部登记（wave10 交付口径）----
// ingestResearch38bGroup({payloads, radarPayload}, trusted)：
// payloads 为编号→样本载荷（缺编号如实 missing 不跳过，未知编号
// 单列）；radarPayload 为雷达事件样本载荷（7 条子集共用审计）。
// 处置规则（敏感降档，台账 §5）：任一编号样本源核实失败/载荷
// 缺失/雷达源未核实 → 整组 register-external（E4 候选，19 条
// 全列、雷达 7 条为其子集不重复计数），待中央重算 326；给定行
// 复算 computed 只作候选证据单列，永不抵扣外部登记。全源核实
// 且全 computed 也只到 candidate-pending-central（正式入口/
// 真实回包/主工程签收未齐），transferComplete 恒 0。
export function ingestResearch38bGroup(input = {}, trusted = {}) {
  const payloads = isObj(input.payloads) ? input.payloads : {};
  const perId = {}; const sourceFailures = []; const missingIds = [];
  let candidateComputed = 0;
  for (const id of P1B_RESEARCH38B_IDS) {
    const payload = payloads[id];
    if (!isObj(payload)) {
      missingIds.push(id);
      perId[id] = { id, state: 'missing-payload',
        sourceVerification: 'unverified' };
      continue; }
    const r = dispatchResearch38b(id, payload, trusted);
    perId[id] = { id, state: r.state,
      denominator: r.denominator, numerator: r.numerator,
      ratePct: r.ratePct, mismatchCount: r.mismatchCount,
      sourceVerification: r.sourceVerification,
      sourceReasons: r.sourceReasons,
      radarState: r.radar?.state ?? null, errors: r.errors };
    if (r.state === 'computed') candidateComputed++;
    if (r.sourceVerification !== 'verified')
      sourceFailures.push(id);
  }
  const unknownIds = Object.keys(payloads)
    .filter(id => !P1B_RESEARCH38B_IDS.includes(id));
  let radar = null;
  if (isObj(input.radarPayload)) {
    const a = auditRadarSamples(input.radarPayload, trusted);
    radar = { state: a.state, eventCount: a.eventCount,
      distinctCodes: a.distinctCodes, coveragePct: a.coveragePct,
      sourceVerification: a.sourceVerification,
      sourceReasons: a.sourceReasons, errors: a.errors };
    if (a.sourceVerification !== 'verified')
      sourceFailures.push('radar-samples');
  } else sourceFailures.push('radar-samples-missing');
  const external = missingIds.length > 0 || sourceFailures.length > 0;
  const allComputed = candidateComputed === P1B_RESEARCH38B_IDS.length
    && radar?.state === 'computed';
  return { ...BASE,
    group: 'C2a-research38b-radar',
    ids: [...P1B_RESEARCH38B_IDS],
    radarIds: [...P1B_RADAR_SAMPLE_IDS],
    disposition: external ? 'register-external'
      : allComputed ? 'candidate-pending-central'
      : 'candidate-incomplete',
    externalClass: external ? 'E4-external-data-pending-central-recalc'
      : null,
    externalIds: external ? [...P1B_RESEARCH38B_IDS] : [],
    missingIds, sourceFailureIds: [...new Set(sourceFailures)],
    unknownIds, perId, radar,
    candidateComputed, candidateTotal: P1B_RESEARCH38B_IDS.length,
    transferComplete: 0,
    note: external
      ? '合法样本源核实失败/载荷缺失：整组登记外部候选，'
        + '给定行复算不抵扣，待中央重算 326 与主工程裁决'
      : '全源核实仅到候选：正式入口/真实回包/签收仍外部' };
}
