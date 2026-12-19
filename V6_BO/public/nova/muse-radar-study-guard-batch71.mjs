// batch71 line05 独立守卫：雷达研究类 16.a/16.b/20.a/21.a/21.b/22.b/23.a/25.a。
// 现行 muse-semantics-mod060302.mjs 只复算声称值，样本来源/时点/物理域/
// 最小样本/去重多为自报自证（见 docs/validation/batch71-line05-20261219.md
// 反例：重复样本、未来样本、1/1=100%、涨跌幅 9999% 均 partial 放行）。
// 本文件不改共享语义：先做独立预审，通过才委托原 check，且结果仍 partial，
// 不冒充研究重跑/后端真值/正式签收。来源字符串仍属自报，未接后端证据前
// sourceBinding 恒标 self-reported-unverified（除非调用方给 expectedSource
// 且逐行一致，也只证明与期望字符串一致，不证明来源真实）。
import { payloadRejection } from './muse-wiring-state.mjs';
import { MOD060302_SPECS } from './muse-semantics-mod060302.mjs';

export const RADAR_STUDY_IDS = ['16.a', '16.b', '20.a', '21.a', '21.b', '22.b', '23.a', '25.a'];
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const posInt = v => Number.isSafeInteger(v) && v > 0;
const EPOCH_MIN = Date.UTC(2000, 0, 1);
const DAY_MS = 86400000;
// 单日/单段涨跌幅物理域：跌幅不可能超过 -100%，涨幅给宽松上限 100%
// （覆盖北交所 30%/新股等情形，不冒充涨跌停规则本身）。
const pctOk = v => fin(v) && v > -100 && v <= 100;
const FAKE_SOURCE = /(^|[^a-z])(simulated|simulation|demo|mock|placeholder|fake|sample-data|test-data)([^a-z]|$)|模拟|演示|占位|假数据/i;
const cleanStr = v => (typeof v === 'string' && v.trim().length >= 2 ? v.trim() : null);

// Wilson score 区间（比例置信下限），防 1/1=100% 压过 99/100。
export function wilsonInterval(numerator, denominator, z = 1.96) {
  if (!posInt(denominator) || !Number.isSafeInteger(numerator) ||
      numerator < 0 || numerator > denominator || !fin(z) || z <= 0) return null;
  const n = denominator, phat = numerator / n, z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (phat + z2 / (2 * n)) / denom;
  const half = z * Math.sqrt((phat * (1 - phat) + z2 / (4 * n)) / n) / denom;
  return { ratePct: phat * 100, lowerPct: Math.max(0, center - half) * 100,
    upperPct: Math.min(1, center + half) * 100, numerator, denominator };
}

function auditInner(id, p, opts) {
  const issues = [], computed = {};
  const bad = (code, detail) => issues.push({ code, detail });
  const minSample = posInt(opts.minSample) ? opts.minSample : 30;
  const minSegments = posInt(opts.minSegments) ? opts.minSegments : 5;
  computed.thresholdsUsed = { minSample, minSegments };
  if (!RADAR_STUDY_IDS.includes(id)) { bad('unknown-id', `非雷达研究类编号：${id}`); return { issues, computed }; }
  if (!isObj(p)) { bad('payload-not-object', 'payload 须为对象'); return { issues, computed }; }

  // ---- 公共：来源绑定 + 时点绑定 ----
  const source = cleanStr(p.source);
  if (!source) bad('source-not-string', 'source 须为非空字符串（对象/数字/空白不算来源）');
  else if (FAKE_SOURCE.test(source)) bad('source-simulated', `source 含模拟/占位标记：${source}`);
  const allowed = Array.isArray(opts.allowedSources) ? opts.allowedSources.map(cleanStr).filter(Boolean) : null;
  if (source && opts.expectedSource !== undefined && source !== cleanStr(opts.expectedSource))
    bad('source-mismatch', `source 与期望来源不一致：${source}`);
  if (source && allowed && !allowed.includes(source))
    bad('source-not-allowed', `source 不在允许来源内：${source}`);
  computed.sourceBinding = 'self-reported-unverified';
  const rowSource = (row, where) => {
    if (row?.source === undefined) return;
    const s = cleanStr(row.source);
    if (!s || FAKE_SOURCE.test(s)) bad('row-source-invalid', `${where} source 无效`);
    else if (source && s !== source && !(allowed && allowed.includes(s)))
      bad('row-source-mismatch', `${where} source 与顶层来源不一致：${s}`);
  };
  const epochOk = v => Number.isSafeInteger(v) && v >= EPOCH_MIN;
  if (!epochOk(p.firstKnownAt) || !epochOk(p.decisionAt))
    bad('epoch-invalid', 'firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点）');
  else {
    if (p.firstKnownAt > p.decisionAt) bad('future-function', '首次可知晚于决策时点');
    if (fin(opts.now) && p.decisionAt > opts.now + 5 * 60000)
      bad('decision-in-future', 'decisionAt 晚于当前时刻（容差 5 分钟）');
  }
  const decisionAt = epochOk(p.decisionAt) ? p.decisionAt : null;
  // 决策日（Asia/Shanghai 近似 UTC+8）：样本日不得晚于决策日。
  const decisionDay = decisionAt ? new Date(decisionAt + 8 * 3600000).toISOString().slice(0, 10) : null;
  const dayBound = (day, where) => {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2000-01-01')
      bad('sample-day-invalid', `${where} day 无效：${day}`);
    else if (decisionDay && day > decisionDay)
      bad('sample-after-decision', `${where} 样本日 ${day} 晚于决策日 ${decisionDay}（未来样本）`);
  };
  const atBound = (at, where) => {
    if (!epochOk(at)) bad('sample-at-invalid', `${where} 时点须为 epoch ms 整数`);
    else if (decisionAt && at > decisionAt) bad('sample-after-decision', `${where} 时点晚于决策时点（未来样本）`);
  };
  const dupCheck = (keys, what) => {
    const seen = new Set(), dups = [];
    for (const k of keys) { if (seen.has(k)) dups.push(k); seen.add(k); }
    if (dups.length) bad('duplicate-sample', `${what} 去重键重复 ${dups.length} 条：${dups.slice(0, 3).join('、')}`);
    return seen.size;
  };
  const rateGate = (rows, label) => {
    // rows: [{key,numerator,denominator,claimedBestKey}]
    for (const r of rows) {
      if (r.denominator < minSample)
        bad('insufficient-sample', `${label} ${r.key} 分母 ${r.denominator} < 最小样本 ${minSample}，率不具置信`);
      r.wilson = wilsonInterval(r.numerator, r.denominator);
    }
    const byLower = [...rows].filter(r => r.wilson)
      .sort((a, b) => b.wilson.lowerPct - a.wilson.lowerPct)[0];
    computed[`${label}Wilson`] = rows.map(r => ({ key: r.key, ...r.wilson }));
    return byLower?.key;
  };

  if (id === '16.a') {
    if (!fin(p.auctionThresholdPct) || p.auctionThresholdPct < -30 || p.auctionThresholdPct > 30)
      bad('physical-domain', 'auctionThresholdPct 须在 [-30,30]（竞价涨幅物理域）');
    if (!fin(p.weakDropPct) || p.weakDropPct <= 0 || p.weakDropPct > 60)
      bad('physical-domain', 'weakDropPct 须在 (0,60]');
    if (!posInt(p.windowMinutes) || p.windowMinutes > 240)
      bad('physical-domain', 'windowMinutes 须为 1–240 整数（单交易日）');
    const cases = Array.isArray(p.cases) ? p.cases : [];
    cases.forEach((c, i) => {
      if (!code6(c?.code)) bad('sample-code-invalid', `cases[${i}] code 须 6 位字符串`);
      dayBound(c?.day, `cases[${i}]`);
      if (!pctOk(c?.auctionPct) || !pctOk(c?.troughPct))
        bad('physical-domain', `cases[${i}] auctionPct/troughPct 超出 (-100,100]`);
      rowSource(c, `cases[${i}]`);
    });
    computed.dedupedCases = dupCheck(cases.map(c => `${c?.code}|${c?.day}`), '16.a code+day');
    const strong = cases.filter(c => fin(c?.auctionPct) && fin(p.auctionThresholdPct) &&
      c.auctionPct >= p.auctionThresholdPct);
    const weak = strong.filter(c => fin(c?.troughPct) && c.auctionPct - c.troughPct >= p.weakDropPct);
    if (strong.length < minSample)
      bad('insufficient-sample', `强竞价样本 ${strong.length} < 最小样本 ${minSample}，转弱率不具置信`);
    computed.weakRateWilson = wilsonInterval(weak.length, strong.length);
  }

  if (id === '16.b') {
    const buckets = Array.isArray(p.buckets) ? p.buckets : [];
    buckets.forEach((b, i) => {
      if (!posInt(b?.windowMinutes) || b.windowMinutes > 240)
        bad('physical-domain', `buckets[${i}] windowMinutes 须 1–240 整数`);
      if (Array.isArray(b?.sampleIds)) {
        dupCheck(b.sampleIds.map(String), `16.b 窗口 ${b.windowMinutes} sampleIds`);
        if (posInt(b.denominator) && b.sampleIds.length !== b.denominator)
          bad('sample-count-mismatch', `窗口 ${b.windowMinutes} sampleIds 数与分母不一致`);
      }
    });
    if (Array.isArray(p.failureFeatures)) {
      const feats = p.failureFeatures.map(cleanStr);
      if (feats.some(f => !f)) bad('failure-feature-invalid', 'failureFeatures 须为非空字符串');
      dupCheck(feats.map(f => (f || '').toLowerCase()), '16.b failureFeatures');
    }
    const best = rateGate(buckets.filter(b => posInt(b?.denominator))
      .map(b => ({ key: b.windowMinutes, numerator: b.numerator, denominator: b.denominator })), 'bucket');
    if (best !== undefined && p.claimedBestWindowMinutes !== best)
      bad('best-not-confidence-robust',
        `声称最优窗口 ${p.claimedBestWindowMinutes} 按 Wilson 下限应为 ${best}（小样本高率不算最优）`);
  }

  if (id === '20.a') {
    const rots = Array.isArray(p.rotations) ? p.rotations : [];
    if (rots.length < minSegments)
      bad('insufficient-sample', `轮动段 ${rots.length} < 最小段数 ${minSegments}，平均持续不具置信`);
    rots.forEach((r, i) => {
      if (!cleanStr(r?.sector)) bad('sector-invalid', `rotations[${i}] sector 须非空字符串`);
      atBound(r?.enteredAt, `rotations[${i}].enteredAt`);
      atBound(r?.exitedAt, `rotations[${i}].exitedAt`);
      if (epochOk(r?.enteredAt) && epochOk(r?.exitedAt) && r.exitedAt - r.enteredAt > 7 * DAY_MS)
        bad('physical-domain', `rotations[${i}] 持续超 7 天，不属快速轮动段`);
      if (!fin(r?.fundFlow) || Math.abs(r.fundFlow) > 1e15)
        bad('physical-domain', `rotations[${i}] fundFlow 量级异常（须标单位口径）`);
      rowSource(r, `rotations[${i}]`);
    });
    computed.dedupedRotations = dupCheck(
      rots.map(r => `${cleanStr(r?.sector)}|${r?.enteredAt}|${r?.exitedAt}`), '20.a sector+enteredAt+exitedAt');
    if (!fin(p.strategyLagMinutes) || p.strategyLagMinutes < 0 || p.strategyLagMinutes > 240)
      bad('physical-domain', 'strategyLagMinutes 须在 [0,240]');
  }

  if (id === '21.a') {
    const keys = ['large', 'small', 'growth', 'value'];
    for (const k of keys) if (!pctOk(p.groups?.[k]))
      bad('physical-domain', `groups.${k} 超出 (-100,100]`);
    if (!fin(p.divergenceThresholdPct) || p.divergenceThresholdPct <= 0 || p.divergenceThresholdPct > 200)
      bad('physical-domain', 'divergenceThresholdPct 须在 (0,200]');
    atBound(p.asOf, '21.a asOf（四组涨幅时点，必填）');
    for (const k of keys) {
      const n = p.groupCounts?.[k];
      if (!posInt(n)) bad('sample-count-missing', `groupCounts.${k} 必填（每组样本数）`);
      else if (n < minSample) bad('insufficient-sample', `groupCounts.${k}=${n} < 最小样本 ${minSample}`);
    }
  }

  if (id === '21.b') {
    const strats = Array.isArray(p.strategies) ? p.strategies : [];
    strats.forEach((s, i) => { if (!cleanStr(s?.id)) bad('strategy-id-invalid', `strategies[${i}] id 须非空字符串`); });
    dupCheck(strats.map(s => `${cleanStr(s?.id)}|${s?.regime}`), '21.b id+regime');
    const best = rateGate(strats.filter(s => posInt(s?.denominator))
      .map(s => ({ key: s.id, numerator: s.numerator, denominator: s.denominator })), 'strategy');
    if (best !== undefined && p.claimedBestStrategyId !== best)
      bad('best-not-confidence-robust',
        `声称最优策略 ${p.claimedBestStrategyId} 按 Wilson 下限应为 ${best}（跨环境比较且小样本高率不算最优）`);
  }

  if (id === '22.b') {
    if (!fin(p.dropThresholdPct) || p.dropThresholdPct <= 0 || p.dropThresholdPct > 100)
      bad('physical-domain', 'dropThresholdPct 须在 (0,100]');
    const segs = Array.isArray(p.segments) ? p.segments : [];
    const minSegs = posInt(opts.minSegments22) ? opts.minSegments22 : Math.max(minSegments, 10);
    if (segs.length < minSegs)
      bad('insufficient-sample', `分类段 ${segs.length} < 最小段数 ${minSegs}`);
    segs.forEach((s, i) => {
      if (!pctOk(s?.pct)) bad('physical-domain', `segments[${i}] pct 超出 (-100,100]`);
      if (!fin(s?.volumeRatio) || s.volumeRatio < 0 || s.volumeRatio > 100)
        bad('physical-domain', `segments[${i}] volumeRatio 须在 [0,100]`);
      if (!Number.isSafeInteger(s?.priorDownDays) || s.priorDownDays < 0 || s.priorDownDays > 250)
        bad('physical-domain', `segments[${i}] priorDownDays 须 0–250 整数`);
      if (!code6(s?.code) || s?.day === undefined)
        bad('sample-identity-missing', `segments[${i}] 须带 code+day 样本身份（无身份无法去重/绑时点）`);
      else dayBound(s.day, `segments[${i}]`);
      rowSource(s, `segments[${i}]`);
    });
    computed.dedupedSegments = dupCheck(segs.map(s => `${s?.code}|${s?.day}`), '22.b code+day');
    if (segs.length && segs.every(s => s?.claimedLabel === 'unclassified'))
      bad('no-classified-sample', '全部段 unclassified，不构成四分类研究结论');
  }

  if (id === '23.a') {
    const events = Array.isArray(p.events) ? p.events : [];
    const minEvents = posInt(opts.minEvents) ? opts.minEvents : 3;
    if (events.length < minEvents)
      bad('insufficient-sample', `事件 ${events.length} < 最小事件数 ${minEvents}`);
    events.forEach((e, i) => {
      if (!(typeof e?.id === 'string' || typeof e?.id === 'number') || !String(e.id).trim())
        bad('event-id-invalid', `events[${i}] id 须标量`);
      if (!cleanStr(e?.title)) bad('event-title-missing', `events[${i}] 须带 title（内容去重键）`);
      atBound(e?.firstKnownAt, `events[${i}].firstKnownAt`);
      if (e?.occurredAt !== undefined) {
        atBound(e.occurredAt, `events[${i}].occurredAt`);
        if (epochOk(e.occurredAt) && epochOk(e?.firstKnownAt) && e.occurredAt > e.firstKnownAt)
          bad('event-time-inverted', `events[${i}] occurredAt 晚于 firstKnownAt`);
      }
      rowSource(e, `events[${i}]`);
      if (e?.source === undefined) bad('row-source-missing', `events[${i}] 须逐事件标 source`);
    });
    computed.dedupedEvents = dupCheck(events.map(e =>
      `${e?.kind}|${cleanStr(e?.source)}|${e?.firstKnownAt}|${(cleanStr(e?.title) || '').toLowerCase()}`),
      '23.a kind+source+firstKnownAt+title');
    if (isObj(p.claimedCounts)) {
      const extra = Object.keys(p.claimedCounts).filter(k => !['policy', 'announcement', 'external'].includes(k));
      if (extra.length) bad('claimed-counts-extra', `claimedCounts 含未知类别：${extra.join('、')}`);
    }
  }

  if (id === '25.a') {
    const f = p.features || {}, t = p.thresholds || {};
    if (!pctOk(f.indexPct20d)) bad('physical-domain', 'indexPct20d 超出 (-100,100]');
    if (!fin(f.volatilityPct) || f.volatilityPct < 0 || f.volatilityPct > 500)
      bad('physical-domain', 'volatilityPct 须在 [0,500]');
    if (!fin(f.liquidityChangePct) || f.liquidityChangePct < -100 || f.liquidityChangePct > 1000)
      bad('physical-domain', 'liquidityChangePct 须在 [-100,1000]（流动性不可能跌超 100%）');
    for (const k of ['bullPct', 'bearPct', 'accelPct', 'liquidityDropPct'])
      if (!fin(t[k]) || t[k] <= 0 || t[k] > 100)
        bad('threshold-domain', `thresholds.${k} 须在 (0,100]（负阈值会让状态恒成立）`);
    if (fin(t.accelPct) && fin(t.bullPct) && t.accelPct < t.bullPct)
      bad('threshold-inverted', 'accelPct < bullPct：加速阈值低于牛市阈值，分类顺序失效');
    atBound(p.asOf, '25.a asOf（特征时点，必填）');
    if (!posInt(p.observationDays)) bad('sample-count-missing', 'observationDays 必填（20 日特征的实际观测天数）');
    else if (p.observationDays < 20)
      bad('insufficient-sample', `observationDays=${p.observationDays} < 20，indexPct20d 名实不符`);
    if (!posInt(p.breadthSampleCount)) bad('sample-count-missing', 'breadthSampleCount 必填（宽度分母）');
    else if (p.breadthSampleCount < minSample)
      bad('insufficient-sample', `breadthSampleCount=${p.breadthSampleCount} < 最小样本 ${minSample}`);
  }
  return { issues, computed };
}

export function auditRadarStudy(id, p, opts = {}) {
  try {
    let rej; try { rej = payloadRejection(p); } catch { rej = null; } // getter 异常交下方隔离
    if (rej) return { id, ok: false, state: 'rejected', issues: [{ code: 'payload-rejected', detail: `判定真源拒绝：${rej}` }], computed: {}, acceptance: 'not-formally-accepted' };
    const { issues, computed } = auditInner(id, p, isObj(opts) ? opts : {});
    const onlyInsufficient = issues.length > 0 &&
      issues.every(i => i.code === 'insufficient-sample');
    return { id, ok: issues.length === 0,
      state: issues.length === 0 ? 'pass' : onlyInsufficient ? 'insufficient-sample' : 'rejected',
      issues, computed, acceptance: 'not-formally-accepted' };
  } catch (e) {
    return { id, ok: false, state: 'rejected',
      issues: [{ code: 'getter-threw', detail: `入参访问异常隔离：${e?.message || e}` }],
      computed: {}, acceptance: 'not-formally-accepted' };
  }
}

// 预审通过才委托原语义；预审不过直接 rejected/insufficient，不给 partial。
export function checkRadarStudyGuarded(id, p, opts = {}) {
  const audit = auditRadarStudy(id, p, opts);
  if (!audit.ok) return { ok: false, state: audit.state, level: 'partial', id,
    reason: `独立守卫拦截：${audit.issues.map(i => i.detail).join('；')}`,
    computed: { guard: audit.computed, issues: audit.issues }, checks: [],
    acceptance: 'not-formally-accepted' };
  let r;
  try { r = MOD060302_SPECS[id].check({ id }, p); }
  catch (e) { return { ok: false, state: 'rejected', level: 'partial', id,
    reason: `原语义访问异常隔离：${e?.message || e}`, computed: { guard: audit.computed },
    checks: [], acceptance: 'not-formally-accepted' }; }
  return { ...r, computed: { ...(isObj(r.computed) ? r.computed : {}), guard: audit.computed },
    checks: [...(r.checks || []), { name: 'batch71-study-guard', ok: true }] };
}
