// 悟道/歪枣厂商涨速适配 + 自算涨速窗口标注（行情源任务16，2026-12-19）。
// 依据：docs/validation/fayo-market-source-wave5-20261219.md
//   悟道 QuickTiny：speed_5m 涨速，免费 50 次/日但 09:15-10:30 暂停；
//   歪枣网：股池 zs 三分钟涨速，注册 Token 免费，覆盖未证实全市场。
// 隔离适配，未接正式入口；本模块不联网、不注册、不接收/不保存 Token/Key
// （只接受 hasOwnerToken 布尔），不下单。两家均待本人 Token 后盘中实收验证。
//
// 口径铁律：
// 1) 厂商涨速 kind='vendor-calculated'，窗口只是名义窗口（5m/3m），
//    锚点定义（滚动/整分钟对齐/起止价取法）未标定，windowCalibrated
//    恒 false；不得改名冒充自算涨速，不得进 15 秒决策主链。
// 2) 自算涨速 kind='calculated' 必须带实际窗口 actualWindowMs 与
//    「自算」标注；缺标注者拒绝与厂商值对比，不补写标注冒充合格。
// 3) 单位未证不猜：speed_5m/zs 是百分数（3=3%）还是小数（0.03=3%）
//    未经实测，须回包明示 unit 或调用方以 unitVerified 声明已对账，
//    否则 undetermined、valuePct=null，不默认按百分数解释。
// 4) 对比只在同代码、同名义窗口、时点对齐时成立；只报差值（百分点），
//    不取平均、不互相覆盖，自算恒为 primary、厂商只作 crosscheck。
//    单次/少量对比吻合不等于窗口已标定，标定结论须另行人工审查。
// 5) 缺失为 null/missing 不填零（真零保留）；过期/未来/串股/模拟/
//    错误载荷如实标状态；歪枣股池行数再多也不自证全市场覆盖。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);

export const VENDOR_SPEED_SOURCES = Object.freeze({
  wudao: Object.freeze({
    id: 'wudao', label: '悟道QuickTiny', field: 'speed_5m',
    windowName: '5m', nominalWindowMs: 300000,
    kind: 'vendor-calculated', windowCalibrated: false,
    unit: 'unproven', independence: 'unproven', upstream: null,
    readiness: 'pending-owner-intraday',
    freeQuotaPerDay: 50, ratePerMinute: 30,
    freeMorningPauseBeijing: Object.freeze([9 * 60 + 15, 10 * 60 + 30]),
    poolOnly: false, coverageProven: false,
    role: 'crosscheck-only-after-1030',
    note: '免费档09:15-10:30暂停且50次/日,早盘与全市场轮询均不可承担;'
      + 'speed_5m名义5分钟,锚点/单位/时点口径待10:30后实收对账',
  }),
  waizao: Object.freeze({
    id: 'waizao', label: '歪枣网', field: 'zs',
    windowName: '3m', nominalWindowMs: 180000,
    kind: 'vendor-calculated', windowCalibrated: false,
    unit: 'unproven', independence: 'unproven', upstream: null,
    readiness: 'pending-owner-intraday',
    freeQuotaPerDay: null, ratePerMinute: null,
    freeMorningPauseBeijing: null,
    poolOnly: true, coverageProven: false,
    role: 'crosscheck-only-pool',
    note: '股池zs名义三分钟涨速,注册Token免费;覆盖未证实全市场,'
      + '额度/限频/锚点/单位/时点口径待本人Token后实收对账',
  }),
});

export const VENDOR_SPEED_DEFAULTS = Object.freeze({
  maxAgeMs: 120000,        // 厂商涨速交叉校验新鲜度上限（非决策新鲜度）
  clockSkewMs: 2000,
  alignToleranceMs: 60000, // 厂商时点与自算 toAt 对齐容忍
  actualWindowToleranceMs: 30000, // 自算实际窗口偏离名义窗口容忍
  agreeTolerancePctPoints: 0.2,   // 对比吻合判定（百分点，非策略阈值）
  calibrationMinSamples: 30,      // 标定证据最低可比样本（仍须人工审查）
});

const beijingMinutesOf = at => {
  const d = new Date(at + 8 * 3600000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

// 可用性判定（不联网）：悟道免费档暂停窗/日额度、歪枣本人 Token。
// opts: {at(epoch ms) | beijingMinutes, hasOwnerToken, quotaUsedToday,
//        paidTier}。传入 token/apiKey 字符串一律忽略并警告，绝不回显。
export function assessVendorSpeedAvailability(sourceId, opts = {}) {
  const src = VENDOR_SPEED_SOURCES[sourceId];
  if (!src) return {status: 'invalid', available: false,
    source: sourceId ?? null, reasons: ['unknown-source'], warnings: []};
  const warnings = [];
  if (opts.token != null || opts.apiKey != null)
    warnings.push('token-string-not-accepted-pass-hasOwnerToken-boolean');
  const reasons = [];
  if (opts.hasOwnerToken !== true) reasons.push('owner-token-not-provided');
  if (sourceId === 'wudao' && opts.paidTier !== true) {
    const mins = fin(opts.beijingMinutes) ? opts.beijingMinutes
      : fin(opts.at) ? beijingMinutesOf(opts.at) : null;
    if (mins === null) reasons.push('beijing-time-unknown-pause-unchecked');
    else {
      const [a, b] = src.freeMorningPauseBeijing;
      if (mins >= a && mins < b) reasons.push('wudao-free-morning-pause-0915-1030');
    }
    if (fin(opts.quotaUsedToday) && opts.quotaUsedToday >= src.freeQuotaPerDay)
      reasons.push('wudao-free-daily-quota-exhausted');
    else if (!fin(opts.quotaUsedToday))
      warnings.push('wudao-quota-usage-unknown-50-per-day-cap');
  }
  if (sourceId === 'waizao')
    warnings.push('waizao-pool-coverage-unproven-not-full-market');
  warnings.push('vendor-window-uncalibrated-crosscheck-only-not-decision');
  return {status: reasons.length ? 'unavailable' : 'available-pending-verification',
    available: reasons.length === 0, source: sourceId, role: src.role,
    readiness: src.readiness, reasons, warnings};
}

const codeOf = row => {
  const raw = row.code ?? row.symbol ?? row.dm ?? null;
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const code = String(raw).trim().replace(/^(SH|SZ|BJ)/i, '');
  return /^\d{6}$/.test(code) ? code : null;
};
// 时点：epoch 毫秒（>1e11）/秒（1e9-1e11）/ISO 字符串；无时点不猜 now。
const atOf = row => {
  const raw = row.at ?? row.timestamp ?? row.ts ?? row.time ?? null;
  if (fin(raw)) return raw > 1e11 ? raw : raw > 1e9 ? raw * 1000 : null;
  if (typeof raw === 'string' && raw.trim()) {
    // 无时区字符串的解析随时区环境漂移，一律拒绝，不猜北京时间。
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(raw.trim())) return null;
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  }
  return null;
};
// 单位：回包明示或调用方声明已对账才认；'%'/'percent'=百分数，
// 'fraction'/'decimal'=小数（转百分数并标注换算）。
const unitOf = (row, opts) => {
  const declared = typeof row.unit === 'string' ? row.unit.trim().toLowerCase()
    : typeof opts.unitVerified === 'string'
      ? opts.unitVerified.trim().toLowerCase() : null;
  if (declared === '%' || declared === 'percent' || declared === 'pct')
    return 'percent';
  if (declared === 'fraction' || declared === 'decimal') return 'fraction';
  return null;
};

const windowLabelOf = src =>
  `厂商${src.nominalWindowMs / 60000}分钟涨速（${src.label} ${src.field}，`
  + '名义窗口，锚点口径未标定，非自算）';

// 单行归一。opts: {now, expectedCode, unitVerified:'percent'|'fraction',
// maxAgeMs, clockSkewMs}。usableForDecision 恒 false（未标定+待实收）。
export function normalizeVendorSpeedRow(sourceId, row, opts = {}) {
  const src = VENDOR_SPEED_SOURCES[sourceId];
  const base = {source: sourceId ?? null, code: null, field: src?.field ?? null,
    kind: 'vendor-calculated', rawValue: null, valuePct: null, unit: null,
    windowName: src?.windowName ?? null,
    nominalWindowMs: src?.nominalWindowMs ?? null, windowCalibrated: false,
    windowLabel: src ? windowLabelOf(src) : null,
    at: null, ageMs: null, usableForCrosscheck: false,
    usableForDecision: false, role: src?.role ?? null,
    readiness: src?.readiness ?? null, warnings: []};
  const out = (status, reason, extra = {}) =>
    ({...base, status, reason, ...extra});
  if (!src) return out('invalid', 'unknown-source');
  if (!row || typeof row !== 'object' || Array.isArray(row))
    return out('invalid', 'row-not-object');
  if (payloadRejection(row) || simulatedMarker(row))
    return out('invalid', 'payload-rejected-or-simulated');
  const code = codeOf(row);
  if (!code) return out('invalid', 'code-missing-or-invalid');
  if (opts.expectedCode != null && code !== opts.expectedCode)
    return out('invalid', 'cross-stock', {code});
  // 行内自报窗口与名义窗口冲突（如拿1分钟值冒充5分钟）直接拒绝，不改名。
  const claimedMs = fin(row.windowMs) ? row.windowMs
    : fin(row.windowMinutes) ? row.windowMinutes * 60000 : null;
  if (claimedMs !== null && claimedMs !== src.nominalWindowMs)
    return out('invalid', 'window-mismatch-not-relabelled',
      {code, claimedWindowMs: claimedMs});
  const at = atOf(row);
  const raw = row[src.field];
  const rawMissing = raw == null || raw === '' || raw === '-' || raw === '--';
  if (rawMissing)
    return out('missing', 'vendor-speed-missing-not-zero', {code, at});
  const rawValue = fin(raw) ? raw
    : typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))
      ? Number(raw) : NaN;
  if (!Number.isFinite(rawValue))
    return out('invalid', 'vendor-speed-not-numeric', {code, at});
  if (at === null)
    return out('undetermined', 'vendor-timestamp-missing',
      {code, rawValue});
  const now = fin(opts.now) ? opts.now : Date.now();
  const ageMs = now - at;
  const skew = fin(opts.clockSkewMs) ? opts.clockSkewMs
    : VENDOR_SPEED_DEFAULTS.clockSkewMs;
  if (ageMs < -skew)
    return out('invalid', 'vendor-timestamp-future', {code, rawValue, at, ageMs});
  const unit = unitOf(row, opts);
  if (!unit)
    return out('undetermined', 'unit-unproven-percent-or-fraction',
      {code, rawValue, at, ageMs});
  const valuePct = unit === 'fraction' ? rawValue * 100 : rawValue;
  const warnings = unit === 'fraction'
    ? ['unit-fraction-converted-to-percent'] : [];
  if (Math.abs(valuePct) > 35)
    warnings.push('vendor-speed-magnitude-implausible-verify-unit');
  // 名义窗口起点落在开盘前/午休：窗口跨时段，锚点口径更须对账。
  const startMins = beijingMinutesOf(at - src.nominalWindowMs);
  const endMins = beijingMinutesOf(at);
  if ((endMins >= 13 * 60 && startMins < 13 * 60)
      || (endMins >= 9 * 60 + 30 && endMins < 13 * 60
        && startMins < 9 * 60 + 30))
    warnings.push('nominal-window-crosses-session-boundary');
  const maxAgeMs = fin(opts.maxAgeMs) ? opts.maxAgeMs
    : VENDOR_SPEED_DEFAULTS.maxAgeMs;
  if (ageMs > maxAgeMs)
    return out('stale', 'vendor-speed-stale', {code, rawValue, valuePct,
      unit, at, ageMs, warnings});
  return out('ok', null, {code, rawValue, valuePct, unit, at, ageMs,
    usableForCrosscheck: true, warnings});
}

// 批量归一：同代码重复且值冲突整行标 invalid（不取平均/不取最新掩盖），
// 完全相同重复去重计数。覆盖率只报观测值，不自证全市场。
export function normalizeVendorSpeedRows(sourceId, rows, opts = {}) {
  if (!VENDOR_SPEED_SOURCES[sourceId])
    return {status: 'invalid', reason: 'unknown-source',
      source: sourceId ?? null, rows: [],
      counts: {input: Array.isArray(rows) ? rows.length : 0, ok: 0,
        duplicatesDropped: 0}};
  if (!Array.isArray(rows))
    return {status: 'invalid', reason: 'rows-not-array', source: sourceId ?? null,
      rows: [], counts: {input: 0, ok: 0, duplicatesDropped: 0}};
  const normalized = rows.map(r => normalizeVendorSpeedRow(sourceId, r, opts));
  const byCode = new Map();
  let duplicatesDropped = 0;
  const kept = [];
  for (const r of normalized) {
    if (r.status !== 'ok' || !r.code) { kept.push(r); continue; }
    const prev = byCode.get(r.code);
    if (!prev) { byCode.set(r.code, r); kept.push(r); continue; }
    if (prev.at === r.at && prev.valuePct === r.valuePct) {
      duplicatesDropped++; continue;
    }
    const conflict = {...r, status: 'invalid', usableForCrosscheck: false,
      reason: 'duplicate-code-conflict'};
    kept[kept.indexOf(prev)] = {...prev, status: 'invalid',
      usableForCrosscheck: false, reason: 'duplicate-code-conflict'};
    byCode.set(r.code, conflict);
    kept.push(conflict);
  }
  const ok = kept.filter(r => r.status === 'ok').length;
  const expected = fin(opts.expectedUniverseCount)
    && opts.expectedUniverseCount > 0 ? opts.expectedUniverseCount : null;
  return {status: ok ? 'ok' : 'missing', source: sourceId,
    field: VENDOR_SPEED_SOURCES[sourceId]?.field ?? null,
    kind: 'vendor-calculated', windowCalibrated: false,
    rows: kept,
    counts: {input: rows.length, ok, duplicatesDropped,
      invalid: kept.filter(r => r.status === 'invalid').length,
      missing: kept.filter(r => r.status === 'missing').length,
      stale: kept.filter(r => r.status === 'stale').length,
      undetermined: kept.filter(r => r.status === 'undetermined').length},
    coverage: {observedCodes: new Set(
        kept.filter(r => r.code).map(r => r.code)).size,
      expectedUniverseCount: expected,
      observedRatio: expected ? ok / expected : null,
      fullMarketProven: false,
      note: '股池/样本行数不自证全市场覆盖,须以预期名册对账且盘中实收'}};
}

// 自算涨速窗口标注校验：接受 calcSpeedWindows 的 windows[name] 形态。
// kind 非 calculated、缺实际窗口、标注无「自算」任一不合格即拒绝，
// 不替调用方补标注。opts: {code, windowName}。
export function annotateSelfCalcSpeed(window, opts = {}) {
  const base = {kind: 'calculated', code: opts.code ?? window?.code ?? null,
    windowName: opts.windowName ?? null, valuePct: null,
    requestedWindowMs: fin(window?.requestedWindowMs)
      ? window.requestedWindowMs : null,
    actualWindowMs: fin(window?.actualWindowMs) ? window.actualWindowMs : null,
    fromAt: fin(window?.fromAt) ? window.fromAt : null,
    toAt: fin(window?.toAt) ? window.toAt : null,
    label: typeof window?.label === 'string' ? window.label : null,
    usableAsPrimary: false};
  const out = (status, reason, extra = {}) =>
    ({...base, status, reason, ...extra});
  if (!window || typeof window !== 'object' || Array.isArray(window))
    return out('invalid', 'self-calc-window-not-object');
  if (payloadRejection(window) || simulatedMarker(window))
    return out('invalid', 'payload-rejected-or-simulated');
  if (window.kind !== 'calculated')
    return out('invalid', 'self-calc-kind-not-calculated');
  // 已标注形态（valuePct/windowLabel）同样复验，不信任 usableAsPrimary 自报。
  const value = fin(window.value) ? window.value
    : fin(window.valuePct) ? window.valuePct : null;
  if (value === null)
    return out('missing', window.reason ?? 'self-calc-value-missing');
  if (!base.label && typeof window.windowLabel === 'string')
    base.label = window.windowLabel;
  if (!fin(window.actualWindowMs) || window.actualWindowMs <= 0)
    return out('invalid', 'self-calc-actual-window-missing');
  if (!base.label || !base.label.includes('自算'))
    return out('invalid', 'self-calc-window-label-missing');
  if (base.toAt === null)
    return out('invalid', 'self-calc-from-to-missing');
  if (base.fromAt !== null) {
    if (base.toAt <= base.fromAt)
      return out('invalid', 'self-calc-from-to-missing');
    if (Math.abs((base.toAt - base.fromAt) - base.actualWindowMs) > 1000)
      return out('invalid', 'self-calc-actual-window-inconsistent');
  }
  return out('ok', null, {valuePct: value, usableAsPrimary: true,
    windowLabel: `${base.label}；实际窗口${base.actualWindowMs / 1000}秒`});
}

// 厂商 vs 自算对比：同代码、同名义窗口（悟道5m↔自算5m、歪枣3m↔自算3m）、
// 时点对齐、自算实际窗口接近名义窗口，才可比。只报差值，不合并；
// preferred 恒自算；吻合也不翻 windowCalibrated。
export function compareVendorVsSelfCalc(vendor, selfCalc, opts = {}) {
  const reasons = [];
  const vendorSrc = VENDOR_SPEED_SOURCES[vendor?.source];
  if (!vendor || vendor.status !== 'ok' || vendor.usableForCrosscheck !== true
      || vendor.kind !== 'vendor-calculated' || !fin(vendor.valuePct)
      || !fin(vendor.at) || !vendorSrc
      || vendor.nominalWindowMs !== vendorSrc.nominalWindowMs
      || vendor.field !== vendorSrc.field)
    reasons.push(`vendor-not-usable:${vendor?.reason ?? vendor?.status ?? 'missing'}`);
  const self = annotateSelfCalcSpeed(selfCalc, opts);
  if (self.status !== 'ok')
    reasons.push(`self-calc-not-usable:${self.reason ?? self.status}`);
  const vendorCode = vendor?.code ?? null;
  const selfCode = self.code ?? opts.code ?? null;
  if (vendorCode && selfCode && vendorCode !== selfCode)
    reasons.push('cross-stock');
  if (!vendorCode || !selfCode) reasons.push('code-missing-for-comparison');
  const nominalMs = vendor?.nominalWindowMs ?? null;
  const selfNominalMs = self.requestedWindowMs ?? self.actualWindowMs;
  if (fin(nominalMs) && fin(selfNominalMs) && nominalMs !== selfNominalMs)
    reasons.push('nominal-window-mismatch');
  const actualTol = fin(opts.actualWindowToleranceMs)
    ? opts.actualWindowToleranceMs
    : VENDOR_SPEED_DEFAULTS.actualWindowToleranceMs;
  if (fin(nominalMs) && fin(self.actualWindowMs)
      && Math.abs(self.actualWindowMs - nominalMs) > actualTol)
    reasons.push('self-calc-actual-window-off-nominal');
  const alignTol = fin(opts.alignToleranceMs) ? opts.alignToleranceMs
    : VENDOR_SPEED_DEFAULTS.alignToleranceMs;
  const alignMs = fin(vendor?.at) && fin(self.toAt)
    ? Math.abs(vendor.at - self.toAt) : null;
  if (alignMs === null) reasons.push('timestamp-missing-for-alignment');
  else if (alignMs > alignTol) reasons.push('timestamp-misaligned');
  const comparable = reasons.length === 0;
  const diffPctPoints = comparable ? vendor.valuePct - self.valuePct : null;
  const agreeTol = fin(opts.agreeTolerancePctPoints)
    ? opts.agreeTolerancePctPoints
    : VENDOR_SPEED_DEFAULTS.agreeTolerancePctPoints;
  return {status: comparable ? 'comparable' : 'incomparable',
    comparable, reasons, code: vendorCode ?? selfCode,
    source: vendor?.source ?? null, field: vendor?.field ?? null,
    nominalWindowMs: nominalMs, windowCalibrated: false,
    vendor: vendor ? {kind: vendor.kind, valuePct: vendor.valuePct ?? null,
      at: vendor.at ?? null, windowLabel: vendor.windowLabel ?? null} : null,
    selfCalc: {kind: 'calculated', valuePct: self.valuePct ?? null,
      actualWindowMs: self.actualWindowMs ?? null, toAt: self.toAt ?? null,
      windowLabel: self.windowLabel ?? self.label ?? null},
    diffPctPoints,
    absDiffPctPoints: comparable ? Math.abs(diffPctPoints) : null,
    agreeTolerancePctPoints: agreeTol,
    agreement: comparable ? Math.abs(diffPctPoints) <= agreeTol : null,
    alignMs, preferred: 'self-calc', vendorRole: 'crosscheck-only',
    note: '差值为百分点;不取平均不覆盖;吻合不等于窗口已标定'};
}

// 标定证据汇总：只统计可比样本的差值分布，永远不自证标定完成。
// 样本不足/代码单一/时点集中均如实警告，结论恒 pending-owner-review。
export function summarizeCalibrationEvidence(comparisons, opts = {}) {
  const list = Array.isArray(comparisons) ? comparisons : [];
  const usable = list.filter(c => c?.comparable === true
    && fin(c.absDiffPctPoints));
  const minSamples = fin(opts.calibrationMinSamples)
    ? opts.calibrationMinSamples
    : VENDOR_SPEED_DEFAULTS.calibrationMinSamples;
  const diffs = usable.map(c => c.absDiffPctPoints).sort((a, b) => a - b);
  const median = diffs.length
    ? (diffs.length % 2 ? diffs[Math.floor(diffs.length / 2)]
      : (diffs[diffs.length / 2 - 1] + diffs[diffs.length / 2]) / 2)
    : null;
  const codes = new Set(usable.map(c => c.code).filter(Boolean));
  const warnings = [];
  if (usable.length < minSamples)
    warnings.push(`comparable-samples-${usable.length}-below-${minSamples}`);
  if (usable.length && codes.size < 2)
    warnings.push('single-code-evidence-not-generalizable');
  if (list.length > usable.length)
    warnings.push('incomparable-samples-excluded-not-counted-as-agreement');
  return {status: usable.length >= minSamples && codes.size >= 2
      ? 'evidence-ready-for-owner-review' : 'insufficient-evidence',
    windowCalibrated: false, calibrationDecision: 'pending-owner-review',
    totalSamples: list.length, comparableSamples: usable.length,
    distinctCodes: codes.size, minSamples,
    medianAbsDiffPctPoints: median,
    maxAbsDiffPctPoints: diffs.length ? diffs[diffs.length - 1] : null,
    agreementRate: usable.length
      ? usable.filter(c => c.agreement === true).length / usable.length
      : null,
    warnings,
    note: '本汇总只供人工标定审查,适配器不自行宣布窗口已标定'};
}
