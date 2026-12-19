// P1-A 收口批（2026-12-19）：116 条按剩余工作量分类 + 补齐 10 条
// 「路由/规格已知、只缺字段提取视图」的接线。只新增本独占模块，
// 不改共享文件、不取数、不接正式入口；真实回包逐卡仍归主工程集成验收。
// 口径：缺失=null 不填零；不由比例/行数推导计数；敏感值不输出原值；
// 冲突如实标 conflict，不取其一冒充 ready。
import { payloadRejection } from './muse-wiring-state.mjs';
import { redactText } from './muse-wiring-sensitive.mjs';

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const nonNegInt = v => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const day10 = v => {
  const t = str(v);
  if (!t || !/^\d{4}-\d{2}-\d{2}/.test(t)) return null;
  const d = t.slice(0, 10);
  const dt = new Date(`${d}T00:00:00Z`);
  return Number.isFinite(dt.getTime()) && dt.toISOString().slice(0, 10) === d ? d : null;
};
const timeMs = v => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  const t = str(v);
  if (!t) return null;
  const ms = Date.parse(t);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
};
function base(id, route) {
  return { id, route, state: 'missing', missing: [], conflicts: [] };
}
function guard(out, payload) {
  if (!isObj(payload)) { out.missing.push('payload'); return false; }
  if (payloadRejection(payload)) {
    out.state = 'error'; out.missing.push('payloadRejected'); return false;
  }
  return true;
}
function finish(out, required) {
  for (const k of required) if (out[k] === null || out[k] === undefined) out.missing.push(k);
  out.missing = [...new Set(out.missing)];
  out.state = out.conflicts.length ? 'conflict'
    : out.missing.length ? 'missing' : 'ready';
  return out;
}
const unwrap = p => (isObj(p?.result) ? { ...p.result } : p);

// FN072 GET /api/lock/pending-status：待批准数 + 最老等待时长。
export function extractFN072(payload, opts = {}) {
  const out = { ...base('FN072', '/api/lock/pending-status'),
    pendingCount: null, oldestPendingAt: null, nowAt: null, oldestAgeMs: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.pendingCount = nonNegInt(p.pendingCount ?? p.pending ?? p.count);
  const oldest = timeMs(p.oldestPendingAt ?? p.oldestAt);
  const now = timeMs(p.nowAt ?? p.now) ?? timeMs(opts.nowAt);
  out.oldestPendingAt = oldest ? new Date(oldest).toISOString() : null;
  out.nowAt = now ? new Date(now).toISOString() : null;
  if (out.pendingCount === 0 && oldest) out.conflicts.push('pendingCount=0但有oldestPendingAt');
  if (out.pendingCount > 0 && !oldest) out.missing.push('oldestPendingAt');
  if (oldest && now) {
    if (oldest > now) out.conflicts.push('oldestPendingAt晚于nowAt');
    else out.oldestAgeMs = now - oldest;
  }
  if (out.pendingCount === 0) { out.oldestPendingAt = null; out.oldestAgeMs = null; }
  return finish(out, out.pendingCount === 0
    ? ['pendingCount', 'nowAt'] : ['pendingCount', 'oldestPendingAt', 'nowAt']);
}

// FN048 GET /api/devices：在线设备（与 FN047 受信设备分开，不互相冒充）。
export function extractFN048(payload) {
  const out = { ...base('FN048', '/api/devices'),
    count: null, devices: null, rawCount: null, dedupRemoved: null, offlineExcluded: 0 };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  const rows = Array.isArray(p.devices) ? p.devices
    : Array.isArray(p.items) ? p.items : null;
  out.count = nonNegInt(p.count);
  if (!rows) return finish(out, ['count', 'devices']);
  out.rawCount = rows.length;
  const seen = new Set(); const devices = [];
  for (const r of rows) {
    if (!isObj(r)) continue;
    if (r.online === false) { out.offlineExcluded++; continue; }
    const id = str(r.id ?? r.deviceId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    devices.push({ id, role: str(r.role), lastSeenAt: str(r.lastSeenAt ?? r.ts) });
  }
  out.devices = devices;
  out.dedupRemoved = out.rawCount - out.offlineExcluded - devices.length;
  if (out.count !== null && out.count !== devices.length)
    out.conflicts.push(`count=${out.count}与在线去重行数${devices.length}不一致`);
  if (out.offlineExcluded) out.conflicts.push('在线列表混入offline行已排除');
  return finish(out, ['count', 'devices']);
}

// FN049 GET /api/lock/phone：只认掩码，原始号码永不输出。
export function extractFN049(payload) {
  const out = { ...base('FN049', '/api/lock/phone'),
    phoneMasked: null, bound: null, findState: null, ownershipVerified: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  const masked = str(p.phoneMasked ?? p.masked);
  // 掩码须含 * 且不含连续 7 位以上数字（防把原号当掩码透传）。
  if (masked && masked.includes('*') && !/\d{7,}/.test(masked)) out.phoneMasked = masked;
  else if (masked) out.conflicts.push('phoneMasked非掩码形态已拒绝输出');
  out.bound = typeof p.bound === 'boolean' ? p.bound : null;
  out.findState = str(p.findState ?? p.state);
  out.ownershipVerified = typeof p.ownershipVerified === 'boolean'
    ? p.ownershipVerified : null;
  if (out.bound === false && out.phoneMasked)
    out.conflicts.push('bound=false但有phoneMasked');
  if (out.bound === true && !out.phoneMasked && !out.conflicts.length)
    out.missing.push('phoneMasked');
  return finish(out, ['findState']);
}

// FN053 GET /api/release/requests：发布请求列表（治理链，只读提取）。
export function extractFN053(payload) {
  const out = { ...base('FN053', '/api/release/requests'),
    count: null, items: null, rawCount: null, dedupRemoved: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  const rows = Array.isArray(p.items) ? p.items
    : Array.isArray(p.requests) ? p.requests : null;
  out.count = nonNegInt(p.count);
  if (!rows) return finish(out, ['count', 'items']);
  out.rawCount = rows.length;
  const seen = new Set(); const items = [];
  for (const r of rows) {
    if (!isObj(r)) continue;
    const id = str(r.id ?? r.requestId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({ id, status: str(r.status ?? r.state),
      createdAt: str(r.createdAt ?? r.ts), commit: str(r.commit ?? r.sha) });
  }
  out.items = items;
  out.dedupRemoved = out.rawCount - items.length;
  if (out.count !== null && out.count !== items.length)
    out.conflicts.push(`count=${out.count}与去重行数${items.length}不一致`);
  return finish(out, ['count', 'items']);
}

// FN091 GET /api/research/risk-center：无证据不得给确定风险等级。
export function extractFN091(payload, opts = {}) {
  const out = { ...base('FN091', '/api/research/risk-center'),
    day: null, riskLevel: null, evidenceCount: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.day = day10(p.day ?? p.tradeDate ?? p.snapshotDay);
  const level = str(p.riskLevel)?.toLowerCase() ?? null;
  out.riskLevel = ['low', 'medium', 'high', 'unknown'].includes(level) ? level : null;
  if (level && !out.riskLevel) out.conflicts.push(`riskLevel枚举外:${level}`);
  out.evidenceCount = nonNegInt(p.evidenceCount);
  if (out.evidenceCount === 0 && out.riskLevel && out.riskLevel !== 'unknown')
    out.conflicts.push('evidenceCount=0但riskLevel非unknown');
  if (opts.day && out.day && opts.day !== out.day)
    out.conflicts.push('day与目标日不一致');
  return finish(out, ['day', 'riskLevel', 'evidenceCount']);
}

// C33 系统就绪与版本：三版本独立，未知不得标已更新。
export function extractC33(input = {}) {
  const out = { ...base('C33', null), pageVersion: null, serviceVersion: null,
    deployCommit: null, claimedUpdated: null, updatedClaimAllowed: false };
  if (!isObj(input)) { out.missing.push('payload'); return out; }
  out.pageVersion = str(input.pageVersion ?? input.appVer);
  out.serviceVersion = str(input.serviceVersion ?? input.serverVersion);
  out.deployCommit = str(input.deployCommit ?? input.commit);
  out.claimedUpdated = typeof input.claimedUpdated === 'boolean'
    ? input.claimedUpdated : null;
  out.updatedClaimAllowed = Boolean(out.pageVersion && out.serviceVersion
    && out.deployCommit && out.pageVersion === out.serviceVersion);
  if (out.claimedUpdated === true && !out.updatedClaimAllowed)
    out.conflicts.push('claimedUpdated但三版本未齐或页/服版本不一致');
  return finish(out, ['pageVersion', 'serviceVersion', 'deployCommit', 'claimedUpdated']);
}

// FN067 GET /api/lock/status：身份状态 + 过期判定（role 门控真源补齐）。
export function extractFN067(payload, opts = {}) {
  const out = { ...base('FN067', '/api/lock/status'), authenticated: null,
    role: null, expiresAt: null, nowAt: null, expired: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.role = str(p.role);
  out.authenticated = typeof p.authenticated === 'boolean' ? p.authenticated
    : out.role ? true : null;
  const exp = timeMs(p.expiresAt ?? p.expireAt);
  const now = timeMs(p.nowAt ?? p.now) ?? timeMs(opts.nowAt);
  out.expiresAt = exp ? new Date(exp).toISOString() : null;
  out.nowAt = now ? new Date(now).toISOString() : null;
  if (exp && now) out.expired = exp <= now;
  if (out.expired === true && out.authenticated === true)
    out.conflicts.push('会话已过期仍称已认证');
  if (out.authenticated === false && out.role && out.role !== 'none')
    out.conflicts.push('authenticated=false但role非空');
  return finish(out, ['authenticated', 'role', 'expiresAt', 'nowAt']);
}

// REVIEW01 每日市场复盘：只提取显式涨跌家数，upRatio 不反推家数。
export function extractREVIEW01(payload, opts = {}) {
  const out = { ...base('REVIEW01', '/api/state'), day: null,
    upCount: null, downCount: null, sampleTotal: null, flatCount: null,
    flatDerived: false };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  const mood = isObj(p.dashboard?.mood) ? p.dashboard.mood
    : isObj(p.mood) ? p.mood : p;
  out.day = day10(mood.day ?? p.day ?? p.snapshotDay ?? p.tradeDate);
  out.upCount = nonNegInt(mood.upCount);
  out.downCount = nonNegInt(mood.downCount);
  out.sampleTotal = nonNegInt(mood.sampleTotal ?? mood.total);
  if (opts.day && out.day && opts.day !== out.day)
    out.conflicts.push('day与目标日不一致');
  if (out.upCount !== null && out.downCount !== null && out.sampleTotal !== null) {
    if (out.upCount + out.downCount > out.sampleTotal)
      out.conflicts.push('upCount+downCount>sampleTotal');
    else {
      out.flatCount = out.sampleTotal - out.upCount - out.downCount;
      out.flatDerived = true;
    }
  }
  return finish(out, ['day', 'upCount', 'downCount', 'sampleTotal']);
}

// EV14 缺项呈现模型：五要素齐才 ready，错误文本脱敏后呈现。
export function extractEV14(input = {}) {
  const out = { ...base('EV14', null), missingItems: null, errorText: null,
    cause: null, impact: null, recheckCondition: null };
  if (!isObj(input)) { out.missing.push('payload'); return out; }
  const items = Array.isArray(input.missingItems)
    ? input.missingItems.map(str).filter(Boolean) : null;
  out.missingItems = items?.length ? [...new Set(items)] : null;
  const err = str(input.errorText ?? (typeof input.error === 'string' ? input.error : null));
  out.errorText = err ? redactText(err) : null;
  out.cause = str(input.cause) ? redactText(str(input.cause)) : null;
  out.impact = str(input.impact);
  out.recheckCondition = str(input.recheckCondition);
  return finish(out,
    ['missingItems', 'errorText', 'cause', 'impact', 'recheckCondition']);
}

// C36 外观与本机偏好：只本机，永不声称云端同步。
export function extractC36(input = {}) {
  const out = { ...base('C36', null), theme: null, density: null,
    cloudSyncClaimed: false, scope: 'local-only' };
  if (!isObj(input)) { out.missing.push('payload'); return out; }
  const theme = str(input.theme)?.toLowerCase() ?? null;
  const density = str(input.density)?.toLowerCase() ?? null;
  out.theme = ['light', 'dark', 'system'].includes(theme) ? theme : null;
  out.density = ['compact', 'comfortable', 'spacious'].includes(density) ? density : null;
  if (theme && !out.theme) out.conflicts.push(`theme枚举外:${theme}`);
  if (density && !out.density) out.conflicts.push(`density枚举外:${density}`);
  if (input.cloudSyncClaimed === true)
    out.conflicts.push('本机偏好不得声称云端同步');
  return finish(out, ['theme', 'density']);
}

export const P1A_CLOSEOUT_IDS = Object.freeze(
  ['FN072', 'FN048', 'FN049', 'FN053', 'FN091', 'C33', 'FN067',
   'REVIEW01', 'EV14', 'C36']);

// 116 条剩余工作量分类（2026-12-19，含本批补齐后）：
// simple=代码完整（视图/提取/核心链已有），只剩正式入口挂载/取数与真实回包核对；
// medium=路由/规格已知、缺提取或字段对齐，可独立补代码；
// complex=缺后端契约/数据源/长样本/真机/写链，前端补不了。
export const P1A_CLASSIFICATION = Object.freeze({
  simple: Object.freeze([
    'POOL01', 'POOL02', 'POOL03', 'POOL04', 'POOL05', 'POOL06', 'POOL07',
    'POOL08', 'POOL09', 'POOL10', 'POOL11', 'POOL12', 'POOL13', 'POOL14',
    'POOL15', 'POOL16', 'POOL17', 'POOL18', 'POOL19', 'POOL20', 'POOL21',
    'POOL22', 'FN003', 'FN004', 'FN005', 'FN006', 'FN007', 'FN008', 'FN009',
    'C01', 'C12', 'FN011', 'C20', 'C29', 'EV02', 'EV03', 'FN018',
    'C05', 'C06', 'C40', 'EV07', 'EV13',
    'EV11', 'FN010', 'C38', 'FN016', 'FN017', 'R04', 'R05',
    'REVIEW02', 'REVIEW03', 'REVIEW04', 'REVIEW05', 'REVIEW08',
    'C08', 'C10', 'FN021', 'C11', 'FN050',
    'C21', 'C23', 'FN098',
    ...P1A_CLOSEOUT_IDS, 'FN047',
  ]),
  medium: Object.freeze([
    'EV08', 'FN085', 'FN015', 'FN079', 'FN080', 'FN084',
    'C02', 'C17', 'FN081', 'REVIEW06', 'REVIEW07',
    'C24', 'C30', 'C32', 'EV06', 'FN076', 'FN092', 'FN094', 'FN100',
    'FN102', 'REVIEW10',
  ]),
  complex: Object.freeze([
    'C03', 'EV09', 'EV10', 'EV12', 'C26',
    'C04', 'C18', 'C19', 'R14', 'R15', 'R17', 'R18', 'R20', 'R22',
    'C22', 'C31', 'C37', 'C39', 'REVIEW09', 'REVIEW11', 'REVIEW12',
    'REVIEW13',
  ]),
});

export function p1aClassificationSummary() {
  const counts = Object.fromEntries(
    Object.entries(P1A_CLASSIFICATION).map(([k, v]) => [k, v.length]));
  const all = Object.values(P1A_CLASSIFICATION).flat();
  return { ...counts, total: all.length, unique: new Set(all).size };
}

// 集成接线（2026-12-19）：116 条统一派发入口，供集成 hub / 候选页 /
// 核心链消费。本批 10 条走真实提取函数；其余 63 条 simple 已有视图/
// 核心链代码、此处只报「等真实回包」不冒充 ready；medium 21 条提取
// 未补、complex 22 条卡后端契约/数据源/外部，如实分列不升级。
const P1A_EXTRACTORS = Object.freeze({
  FN072: extractFN072, FN048: extractFN048, FN049: extractFN049,
  FN053: extractFN053, FN091: extractFN091, C33: extractC33,
  FN067: extractFN067, REVIEW01: extractREVIEW01, EV14: extractEV14,
  C36: extractC36,
});

export function p1aTierFor(id) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  for (const [tier, ids] of Object.entries(P1A_CLASSIFICATION))
    if (ids.includes(key)) return tier;
  return null;
}

export function dispatchP1a(id, payload = {}, opts = {}) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  const tier = p1aTierFor(key);
  if (!tier) return null;
  const acceptance = 'not-formally-accepted';
  const extract = P1A_EXTRACTORS[key];
  if (extract) {
    const r = extract(isObj(payload) ? payload : {}, opts);
    return { ...r, wired: true, tier, extractor: true, acceptance,
      remaining: '正式入口真实回包逐卡核对' };
  }
  const state = tier === 'simple' ? 'awaiting-real-payload'
    : tier === 'medium' ? 'extraction-unimplemented'
    : 'blocked-backend-or-external';
  const remaining = tier === 'simple' ? '正式入口挂载取数+真实回包逐卡核对'
    : tier === 'medium' ? '补字段提取/对齐后接真实回包'
    : '后端契约/数据源/长样本/真机/写链（前端补不了）';
  return { id: key, wired: true, tier, extractor: false, state,
    missing: ['realPayload'], conflicts: [], acceptance, remaining };
}

// 剩余条数（机器可核）：接线 116 ≠ 签收；真实回包 116 全未验。
export function p1aRemaining() {
  const s = p1aClassificationSummary();
  return { total: s.total, wired: s.total,
    extractorWired: P1A_CLOSEOUT_IDS.length,
    codeCompleteAwaitingIntegration: s.simple,
    extractionRemaining: s.medium, blockedBackendOrExternal: s.complex,
    realPayloadUnverified: s.total, formallyAcceptedNew: 0 };
}

// 核心链消费点：REVIEW01 用核心链已取的 /api/state 真实载荷提取，
// 缺失/串日如实 conflict/missing，不填零；附剩余条数供候选页展示。
export function p1aCoreChain(statePayload, opts = {}) {
  const review01 = dispatchP1a('REVIEW01',
    isObj(statePayload) ? statePayload : {}, opts);
  const rem = p1aRemaining();
  return { review01, remaining: rem,
    line: `P1-A 116 接线：REVIEW01=${review01.state}`
      + `；代码完整等集成 ${rem.codeCompleteAwaitingIntegration}`
      + `（含本批提取 ${rem.extractorWired}），剩余提取未补 `
      + `${rem.extractionRemaining}、后端/外部阻断 `
      + `${rem.blockedBackendOrExternal}，真实回包未验 `
      + `${rem.realPayloadUnverified}，正式签收新增 0。` };
}
