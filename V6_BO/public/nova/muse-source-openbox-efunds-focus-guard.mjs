// 开合 OpenBox / 易方达指数直通车 — 重点股备用适配授权守卫（任务18，隔离模块）。
// 未接正式入口、未注册、未推送；本模块不联网、不执行官方 skill、
// 不读取/不保存/不回显任何 Key。调用方只传授权证据的布尔结论与有效期，
// 传入密钥材料（apiKey/token/cookie 等）一律硬拒。
//
// 定位（沿用 muse-source-mcp / muse-source-efunds-indexhub / field-router 口径）：
// - 两源均 readiness='pending-owner'：须本人注册/申请 Key、核对服务条款
//   允许系统内使用、盘中实测报价时点后，才可能放行重点股备用；
//   缺任一证据 => pending-owner，不冒充已接通。
// - 只做重点股（≤50 只）报价备用：最新价/涨跌幅/行情时间。
//   主力/涨速/异动/五档一律不由这两源填充（开合主力估算为会员工具且
//   口径为估算；易方达官方未公开这些字段），请求即硬拒，不填零不推算。
// - 开合：免费 1000 积分/天、报价 200 只/次、120 次/分；上游未披露，
//   未经实测核对 source 字段前 independence='unproven'，只算未证上游
//   交叉校验，不计独立备份。会员工具硬拒（零新增费用）。
// - 易方达：500 次/日免费；官方条款要求经官方 scripts/api_client.py，
//   自编 HTTP 直连硬拒；个股单批上限未公开，50 为保守假设未验。
// - 额度守卫：预计日调用（保守向上取整）+ 当日已用 > 免费额度即硬拒，
//   并给出满足额度的最小刷新间隔；未知额度不当无限额。

import { payloadRejection } from './muse-wiring-state.mjs';

export const FOCUS_BACKUP_PROVIDERS = Object.freeze({
  'openbox-mcp': Object.freeze({
    label: '开合OpenBox MCP',
    adapter: 'muse-source-mcp.mjs',
    readiness: 'pending-owner',
    role: 'focus-backup-candidate',
    dailyQuota: 1000, // 免费积分/天；报价按 1 积分/次测算（未实测，见 warnings）
    quotaUnit: 'points-assumed-1-per-call',
    batchMax: 200,
    focusMaxSymbols: 50,
    ratePerMinute: 120,
    independenceDefault: 'unproven', // 上游未披露，实测前不计独立备份
    allowedTool: 'openbox_stock_quote',
    memberTools: Object.freeze(['openbox_stock_institution',
      'openbox_stock_limit_observer', 'openbox_stock_capital_board',
      'openbox_stock_screen', 'openbox_stock_sector_observer']),
    allowedTransport: 'mcp-https',
    allowedFields: Object.freeze(['quote']),
    forbiddenFields: Object.freeze(['mainForce', 'riseSpeed',
      'stockAnomaly', 'boardAnomaly', 'orderBook5']),
  }),
  'efunds-indexhub': Object.freeze({
    label: '易方达指数直通车',
    adapter: 'muse-source-efunds-indexhub.mjs',
    readiness: 'pending-owner',
    role: 'focus-backup-candidate',
    dailyQuota: 500, // 官方公开：每日 500 次免费调用
    quotaUnit: 'calls',
    batchMax: 50, // 保守假设未验：官方 catalog 未公开个股单批上限
    batchMaxVerified: false,
    focusMaxSymbols: 50,
    ratePerMinute: null, // 未公开，不当无限额
    independenceDefault: 'independent',
    allowedEndpoint: 'quote/stock/list',
    allowedTransport: 'official-api-client', // 禁止自编 HTTP 直连
    allowedFields: Object.freeze(['quote']),
    forbiddenFields: Object.freeze(['mainForce', 'riseSpeed',
      'stockAnomaly', 'boardAnomaly', 'orderBook5']),
  }),
});

const SECRET_KEYS = new Set(['apikey', 'token', 'accesstoken', 'secret',
  'password', 'cookie', 'authorization', 'bearer', 'privatekey',
  'credential', 'credentials', 'sharecode']);
const CODE_RE = /^(\d{6})(?:\.(SH|SZ|BJ))?$/i;

// 深扫密钥材料：只报键名类别，不回显值。keyConfigured 等布尔结论不在此列。
function findSecretMaterial(value, depth = 0, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || depth > 6) return null;
  if (seen.has(value)) return null;
  seen.add(value);
  for (const [k, v] of Object.entries(value)) {
    const norm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (SECRET_KEYS.has(norm) && v != null && v !== '' && v !== false)
      return norm;
    if (typeof v === 'string' && /\bBearer\s+\S{8,}/.test(v)) return 'bearer-value';
    const nested = findSecretMaterial(v, depth + 1, seen);
    if (nested) return nested;
  }
  return null;
}

function parseTs(v) {
  if (typeof v === 'number' && Number.isFinite(v))
    return v < 1e11 ? v * 1000 : v; // 秒级时间戳归一到毫秒
  if (typeof v === 'string' && v.trim()) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

// 额度测算：callsPerRound=ceil(只数/单批)，rounds 保守向上取整。
export function planFocusBackupUsage(providerId, {
  symbolCount = 0, intervalSec = 60, tradingSec = 14400, usedToday = 0,
} = {}) {
  const p = FOCUS_BACKUP_PROVIDERS[providerId];
  if (!p) return { status: 'undetermined', usable: false, note: 'unknown-provider' };
  if (!Number.isInteger(symbolCount) || symbolCount <= 0 ||
      !(intervalSec > 0) || !(tradingSec > 0) || tradingSec > 86400 ||
      !Number.isInteger(usedToday) || usedToday < 0)
    return { status: 'invalid', usable: false, providerId, note: 'bad-plan-input' };
  const callsPerRound = Math.ceil(symbolCount / p.batchMax);
  const rounds = Math.ceil(tradingSec / intervalSec);
  const projectedDailyCalls = callsPerRound * rounds;
  const remainingQuota = p.dailyQuota - usedToday;
  return {
    status: 'ok', providerId, symbolCount, intervalSec, tradingSec,
    batchMax: p.batchMax, callsPerRound, rounds, projectedDailyCalls,
    usedToday, dailyQuota: p.dailyQuota, quotaUnit: p.quotaUnit,
    remainingQuota,
    withinQuota: projectedDailyCalls <= remainingQuota,
    minIntervalSec: remainingQuota > 0
      ? Math.ceil((callsPerRound * tradingSec) / remainingQuota) : null,
  };
}

// 授权守卫。request: {purpose, fields, symbols, intervalSec, tradingSec,
//   usedToday, tier, transport, tool, endpoint, keyInUrl}
// evidence（只认严格 true，字符串/1 不算）: {ownerRegistered, keyConfigured,
//   freeTierOnly, termsAllowSystemUse, termsAllowDisplay, termsAllowCache,
//   intradayVerified, quoteTimeVerified, officialSkillInstalled(易方达),
//   upstreamVerified, upstreamIndependent(开合), verifiedAt, expiresAt}
export function guardFocusBackupAuthorization(providerId, request = {},
  evidence = {}, { now = Date.now() } = {}) {
  const p = FOCUS_BACKUP_PROVIDERS[providerId];
  const base = { providerId: providerId ?? null, usable: false,
    retained: true, countsAsIndependentBackup: false,
    independence: p?.independenceDefault ?? null, role: null,
    reasons: [], warnings: [], constraints: null, plan: null };
  if (!p) return { ...base, status: 'undetermined', retained: false,
    reasons: ['unknown-provider'] };
  if (!request || typeof request !== 'object' || Array.isArray(request) ||
      !evidence || typeof evidence !== 'object' || Array.isArray(evidence))
    return { ...base, status: 'invalid', reasons: ['request-or-evidence-not-object'] };

  const hard = [], missing = [], warnings = [];
  if (findSecretMaterial(request) || findSecretMaterial(evidence))
    hard.push('secret-material-not-accepted-pass-boolean-evidence-only');
  if (request.keyInUrl === true) hard.push('key-in-url-refused');

  // 用途与字段：只许重点股备用/交叉校验的报价字段。
  if (request.purpose != null &&
      !['focus-backup', 'crosscheck'].includes(request.purpose))
    hard.push('purpose-out-of-scope-focus-backup-only');
  const fields = request.fields ?? ['quote'];
  if (!Array.isArray(fields) || fields.length === 0) hard.push('fields-invalid');
  else for (const f of fields) {
    if (p.forbiddenFields.includes(f))
      hard.push(`field-not-provided-or-locked:${f}`);
    else if (!p.allowedFields.includes(f)) hard.push(`field-out-of-scope:${f}`);
  }
  if (request.tier != null && request.tier !== 'free')
    hard.push('paid-tier-refused-zero-added-cost');

  // 通道与工具/端点。
  if (providerId === 'openbox-mcp') {
    if (request.transport != null && request.transport !== p.allowedTransport)
      hard.push('transport-not-allowed-mcp-https-only');
    const tool = request.tool ?? p.allowedTool;
    if (p.memberTools.includes(tool)) hard.push('member-tool-not-free');
    else if (tool !== p.allowedTool) hard.push('tool-out-of-scope-quote-only');
    warnings.push('quota-points-per-call-assumed-1-unverified');
  } else {
    if (request.transport != null && request.transport !== p.allowedTransport)
      hard.push('direct-http-refused-official-api-client-only');
    const endpoint = request.endpoint ?? p.allowedEndpoint;
    if (endpoint !== p.allowedEndpoint)
      hard.push('endpoint-out-of-scope-stock-list-only');
    if (evidence.officialSkillInstalled !== true)
      missing.push('official-skill-not-installed-or-unconfirmed');
    warnings.push('stock-batch-50-assumed-unverified');
  }

  // 重点股名单：格式校验、去重、超重点上限只保留不淘汰（可转全市场/分片场景）。
  let symbols = null;
  if (!Array.isArray(request.symbols) || request.symbols.length === 0) {
    hard.push('symbols-required-nonempty-array');
  } else {
    const seen = new Set(); let invalid = 0;
    for (const s of request.symbols) {
      const m = typeof s === 'string' && s.trim().match(CODE_RE);
      if (!m) { invalid++; continue; }
      seen.add(m[1]);
    }
    if (invalid) hard.push(`symbols-invalid-format:${invalid}`);
    symbols = [...seen];
    if (symbols.length < request.symbols.length - invalid)
      warnings.push('duplicate-symbols-deduped');
    if (symbols.length > p.focusMaxSymbols)
      return { ...base, status: 'retained-not-for-focus', warnings,
        reasons: [`focus-capacity-exceeded-retained:max-${p.focusMaxSymbols}`],
        symbolCount: symbols.length };
  }

  // 授权证据：缺失 => pending-owner（待本人办理/验证），不冒充已接通。
  const required = ['ownerRegistered', 'keyConfigured', 'freeTierOnly',
    'termsAllowSystemUse', 'intradayVerified', 'quoteTimeVerified'];
  for (const k of required)
    if (evidence[k] !== true) missing.push(`evidence-missing:${k}`);
  const verifiedAt = parseTs(evidence.verifiedAt);
  const expiresAt = parseTs(evidence.expiresAt);
  if (verifiedAt == null) missing.push('evidence-missing:verifiedAt');
  else if (verifiedAt > now) hard.push('evidence-verified-at-in-future');
  if (expiresAt == null) missing.push('evidence-missing:expiresAt');
  else if (expiresAt <= now) missing.push('evidence-expired-reverify-required');
  if (evidence.termsAllowDisplay !== true)
    warnings.push('display-not-authorized-internal-crosscheck-only');
  if (evidence.termsAllowCache !== true)
    warnings.push('cache-not-authorized-do-not-persist-quotes');

  // 独立性：开合实测上游前不计独立备份；实测同源同样不计。
  let independence = p.independenceDefault;
  if (providerId === 'openbox-mcp') {
    if (evidence.upstreamVerified === true &&
        evidence.upstreamIndependent === true)
      independence = 'independent-verified';
    else if (evidence.upstreamVerified === true) {
      independence = 'same-upstream-verified';
      warnings.push('upstream-same-as-main-channel-backup-only');
    } else warnings.push('upstream-unproven-not-independent-backup');
  }
  const countsAsIndependentBackup =
    independence === 'independent' || independence === 'independent-verified';

  // 额度：预计 + 已用超免费额度硬拒，并给最小间隔。
  const plan = symbols ? planFocusBackupUsage(providerId, {
    symbolCount: symbols.length,
    intervalSec: request.intervalSec ?? 60,
    tradingSec: request.tradingSec ?? 14400,
    usedToday: request.usedToday ?? 0,
  }) : null;
  if (plan?.status === 'invalid') hard.push('plan-input-invalid');
  else if (plan && !plan.withinQuota) hard.push('free-quota-exceeded');
  if (plan?.withinQuota && plan.projectedDailyCalls > p.dailyQuota * 0.8)
    warnings.push('quota-headroom-under-20pct');

  const constraints = {
    focusMaxSymbols: p.focusMaxSymbols, batchMax: p.batchMax,
    dailyQuota: p.dailyQuota, quotaUnit: p.quotaUnit,
    minIntervalSec: plan?.minIntervalSec ?? null,
    allowedFields: [...p.allowedFields],
    displayAllowed: evidence.termsAllowDisplay === true,
    cacheAllowed: evidence.termsAllowCache === true,
    transport: p.allowedTransport,
    ...(providerId === 'openbox-mcp'
      ? { tool: p.allowedTool } : { endpoint: p.allowedEndpoint }),
  };
  const role = countsAsIndependentBackup
    ? 'independent-focus-backup' : 'unproven-upstream-crosscheck';
  const out = { ...base, independence, countsAsIndependentBackup, role,
    warnings, constraints, plan, symbolCount: symbols?.length ?? null,
    symbols };
  if (hard.length) return { ...out, status: 'denied', reasons: hard,
    missingEvidence: missing };
  if (missing.length) return { ...out, status: 'pending-owner',
    reasons: missing, missingEvidence: missing };
  return { ...out, status: 'allowed', usable: true, reasons: [] };
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pick = (o, names) => {
  for (const n of names) if (o && o[n] != null) return o[n];
  return null;
};

// 报价行归一（防御式多名兼容，字段名以实测回包为准）：
// 无行情时间/过期/未来时刻/价格缺失一律 undetermined，不填零、不冒充实时；
// 主力/涨速/异动字段出现说明口径误标，直接 invalid。
export function normalizeFocusBackupQuote(providerId, row, {
  now = Date.now(), maxAgeMs = 180 * 1000, expectedCode = null,
  upstreamVerified = false, upstreamIndependent = false,
} = {}) {
  const p = FOCUS_BACKUP_PROVIDERS[providerId];
  const und = (note) => ({ status: 'undetermined', usable: false,
    providerId: providerId ?? null, note, row: null });
  if (!p) return und('unknown-provider');
  if (!row || typeof row !== 'object' || Array.isArray(row))
    return und('row-not-object');
  if (payloadRejection(row)) return und('payload-rejected');
  if (pick(row, ['mainForceNet', 'mainForce', 'speed', 'riseSpeed',
      'anomaly']) != null)
    return { status: 'invalid', usable: false, providerId,
      note: 'mainforce-speed-anomaly-not-provided-by-this-source', row: null };
  const rawCode = pick(row, ['stockCode', 'code', 'securityCode', 'symbol']);
  const m = typeof rawCode === 'string' && rawCode.trim().match(CODE_RE);
  if (!m) return und('code-invalid');
  const code = m[1];
  if (expectedCode != null && code !== String(expectedCode))
    return { status: 'invalid', usable: false, providerId,
      note: 'code-mismatch-not-this-stock', row: null };
  const quoteTs = parseTs(pick(row,
    ['quoteTime', 'quoteTs', 'timeStamp', 'timestamp', 'time']));
  if (quoteTs == null) return und('quote-ts-missing-not-realtime');
  if (quoteTs - now > 60 * 1000) return und('quote-ts-in-future');
  if (now - quoteTs > maxAgeMs) return und('quote-stale');
  const price = num(pick(row, ['lastPrice', 'price', 'latestPrice', 'last']));
  if (price == null || price <= 0) return und('price-missing-not-zero-filled');
  const changeRate = num(pick(row, ['changeRate', 'changePct', 'pctChange']));
  const volume = num(row.volume), amount = num(row.amount);
  const independence = providerId === 'openbox-mcp'
    ? (upstreamVerified && upstreamIndependent ? 'independent-verified'
      : upstreamVerified ? 'same-upstream-verified' : 'unproven')
    : p.independenceDefault;
  return {
    status: 'ok', usable: true, providerId, code, price,
    changeRate, // 单位（比例/百分数）未实测，原样保留不换算
    changeRateUnit: changeRate == null ? null : 'unverified-as-reported',
    volume, amount, quoteTs,
    kind: providerId === 'openbox-mcp' ? 'vendor-calculated' : 'native-as-reported',
    independence,
    countsAsIndependentBackup: independence === 'independent' ||
      independence === 'independent-verified',
    mainForceNet: null, speed: null, anomaly: null,
    missing: ['mainForceNet', 'speed', 'anomaly',
      ...(changeRate == null ? ['changeRate'] : []),
      ...(volume == null ? ['volume'] : []),
      ...(amount == null ? ['amount'] : [])],
    note: 'focus-backup-quote-only',
  };
}
