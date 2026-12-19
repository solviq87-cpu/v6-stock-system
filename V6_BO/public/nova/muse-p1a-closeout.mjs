// P1-A 收口批（2026-12-19）：116 条按剩余工作量分类 + 补齐 10 条
// 「路由/规格已知、只缺字段提取视图」的接线。只新增本独占模块，
// 不改共享文件、不取数、不接正式入口；真实回包逐卡仍归主工程集成验收。
// 口径：缺失=null 不填零；不由比例/行数推导计数；敏感值不输出原值；
// 冲突如实标 conflict，不取其一冒充 ready。
import { payloadRejection } from './muse-wiring-state.mjs';
// ack 碰撞窄判定：FN100 conditions[].ok=false 只剔精确叶字段后余部
// 全扫（行内额外拒绝/ok-met 不一致不洗白），替代整删 conditions。
import { sanitizeAckCollision } from './muse-ack-collision.mjs';
import { redactText } from './muse-wiring-sensitive.mjs';
// 中央集成2：复杂22提取唯一真源在 muse-p1a43-extract（本文件只
// 统一派发，不复制实现）；m09x 子集8条同源。编号清单亦由该文件
// 定义并在此 re-export，避免循环导入。
import { P1A_MEDIUM21_IDS, P1A43_IDS, P1A43_COMPLEX22_IDS,
  P1A43_EXTRACTORS } from './muse-p1a43-extract.mjs';
export { P1A_MEDIUM21_IDS, P1A43_IDS, P1A43_COMPLEX22_IDS };
// 中央集成路1（2026-12-19）：181 中 P1-A17 的两孤儿模块接回
// dispatchP1a 唯一派发真源（hub dispatchIntegrated / 候选
// dispatchLive / p1aCoreChain 均经此），不再零消费方：
// 账本7（C03/EV09/EV10/C04/R14/R15/R18）经 opts.p1aLedger7
// 注入实例回读（不持单例，同 hub p1b82 口径）；内部闭环10
// （C22/C31/C37/C39/REVIEW09/11/13/R20/REVIEW12/C26）每派发
// 附 closure 判定，步序冲突降级不 ready。隔离/离线证据
// countsAsReal 恒 false，不计签收。
// 注意：本文件不得静态导入 muse-p1a-ledger7——其经 backend-
// producers→contract→gaps 回导入本文件成环（ledger7 为入口时
// TDZ 实测）。账本只用注入实例方法（鸭子类型），编号清单在此
// 定义并由集成测试与 ledger7 导出逐条对账防漂移。
import { INTERNAL_CLOSURE_IDS, closeItem }
  from './muse-p1a-internal-closure.mjs';
export const P1A_LEDGER7_IDS = Object.freeze(
  ['C03', 'EV09', 'EV10', 'C04', 'R14', 'R15', 'R18']);
export { INTERNAL_CLOSURE_IDS };
export const P1A17_IDS = Object.freeze(
  [...P1A_LEDGER7_IDS, ...INTERNAL_CLOSURE_IDS]);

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

// 本条真实状态字段（failed 计数/布尔、status/agentState 枚举）会被通用
// 信封门误判为失败信封；值在期望域内时剔除后过门、由本条提取严校验，
// 域外值不豁免（与 semantics gate 的编号+字段豁免同口径）。
function guardExempt(out, payload, exempt) {
  if (!isObj(payload)) { out.missing.push('payload'); return false; }
  const probe = { ...payload };
  for (const [k, ok] of Object.entries(exempt))
    if (ok(probe[k])) delete probe[k];
  if (payloadRejection(probe)) {
    out.state = 'error'; out.missing.push('payloadRejected'); return false;
  }
  return true;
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
    // batch84:显式离线形态(false/'false'/0/'offline')一律排除,不计在线
    if (Object.is(r.online, false) || r.online === 0 || r.online === 'false'
      || r.online === 'offline') { out.offlineExcluded++; continue; }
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
  if (Object.is(out.bound, false) && out.phoneMasked)
    out.conflicts.push('bound=false但有phoneMasked');
  // batch84:bound 与 findState 矛盾不 ready
  if (Object.is(out.bound, false) && out.findState === 'bound')
    out.conflicts.push('bound=false但findState=bound');
  if (out.bound === true && !out.phoneMasked && !out.conflicts.length)
    out.missing.push('phoneMasked');
  // batch84:有掩码但 bound 缺失不得 ready(绑定状态未证)
  if (out.phoneMasked && out.bound === null) out.missing.push('bound');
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
  // batch84:evidenceCount 缺失时确定等级不外露(无证据量不冒充定级)
  if (out.evidenceCount === null && out.riskLevel && out.riskLevel !== 'unknown') {
    out.conflicts.push('evidenceCount缺失但riskLevel非unknown,等级不外露');
    out.riskLevel = null;
  }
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
  // batch84:authenticated 不由 role 存在推导,须显式布尔(防自报 role 冒充已认证)
  out.authenticated = typeof p.authenticated === 'boolean' ? p.authenticated : null;
  const exp = timeMs(p.expiresAt ?? p.expireAt);
  const now = timeMs(p.nowAt ?? p.now) ?? timeMs(opts.nowAt);
  out.expiresAt = exp ? new Date(exp).toISOString() : null;
  out.nowAt = now ? new Date(now).toISOString() : null;
  if (exp && now) out.expired = exp <= now;
  if (out.expired === true && out.authenticated === true)
    out.conflicts.push('会话已过期仍称已认证');
  if (Object.is(out.authenticated, false) && out.role && out.role !== 'none')
    out.conflicts.push('authenticated=false但role非空');
  // batch84:authenticated=true 但 role=none 矛盾不 ready
  if (out.authenticated === true && out.role === 'none')
    out.conflicts.push('authenticated=true但role=none');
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
  // batch84:非布尔真值('true'/1)声称同步同样冲突
  if (input.cloudSyncClaimed === true || input.cloudSyncClaimed === 'true'
    || input.cloudSyncClaimed === 1)
    out.conflicts.push('本机偏好不得声称云端同步');
  return finish(out, ['theme', 'density']);
}

export const P1A_CLOSEOUT_IDS = Object.freeze(
  ['FN072', 'FN048', 'FN049', 'FN053', 'FN091', 'C33', 'FN067',
   'REVIEW01', 'EV14', 'C36']);


// ---- P1-A 中等 21 条提取补齐（2026-12-19 晚）：规格/路由已知组 ----
// 口径同上：只提取显式字段，缺失 null 不填零、不反推、不冒充正式口径；
// 行业≠题材、快照≠档案、旧记忆≠当日证据等边界以 caliber 字段明示。
const code6 = v => (typeof v === 'string' && /^\d{6}$/.test(v) ? v : null);
const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = v => (typeof v === 'boolean' ? v : null);
function routeCheck(out, p, route) {
  const r = str(p.route);
  if (r && r !== route) out.conflicts.push(`route=${r}与本条${route}不一致`);
  return r;
}
function codeCheck(out, p, opts) {
  out.code = code6(p.code);
  if (p.code !== undefined && p.code !== null && !out.code)
    out.conflicts.push('code非六位字符串（前导零不得丢失）');
  if (opts.code && out.code && opts.code !== out.code)
    out.conflicts.push('code与目标股不一致：串股');
}

// EV08 无行池三态：没运行/未判/有效零命中不得混同，行数须与状态一致。
export function extractEV08(payload) {
  const out = { ...base('EV08', null), poolId: null, rowCount: null,
    poolState: null, claimedZeroHit: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.poolId = str(p.poolId);
  out.rowCount = nonNegInt(p.rowCount ?? p.count);
  const st = str(p.poolState)?.toLowerCase() ?? null;
  out.poolState = ['not-run', 'unjudged', 'zero-hit', 'has-rows'].includes(st)
    ? st : null;
  if (st && !out.poolState) out.conflicts.push(`poolState枚举外:${st}`);
  out.claimedZeroHit = bool(p.claimedZeroHit);
  if (out.poolState === 'zero-hit' && out.rowCount !== null && out.rowCount !== 0)
    out.conflicts.push('zero-hit但rowCount非零');
  if (out.poolState === 'has-rows' && out.rowCount === 0)
    out.conflicts.push('has-rows但rowCount=0');
  if (['not-run', 'unjudged'].includes(out.poolState) && out.rowCount > 0)
    out.conflicts.push(`${out.poolState}却有行数`);
  if (out.claimedZeroHit === true && out.poolState !== 'zero-hit')
    out.conflicts.push('非zero-hit冒充有效零命中');
  return finish(out, ['poolId', 'rowCount', 'poolState']);
}

// FN085 个股研究记忆：记忆日/来源明示，旧记忆不冒充当日证据。
export function extractFN085(payload, opts = {}) {
  const out = { ...base('FN085', '/api/research/stock-memory'), code: null,
    memoryDay: null, source: null, isTargetDay: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route); codeCheck(out, p, opts);
  out.memoryDay = day10(p.memoryDay ?? p.day);
  out.source = str(p.source);
  if (opts.day && out.memoryDay) out.isTargetDay = out.memoryDay === opts.day;
  if (p.claimedToday === true && Object.is(out.isTargetDay, false))
    out.conflicts.push('旧记忆冒充当日证据');
  return finish(out, ['code', 'memoryDay', 'source']);
}

// FN015 K线策略标记：标记逐条日期须与指定日对齐，不对齐行排除并标冲突。
export function extractFN015(payload, opts = {}) {
  const out = { ...base('FN015', '/api/kline-marks'), code: null, day: null,
    marks: null, misalignedExcluded: 0 };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route); codeCheck(out, p, opts);
  out.day = day10(p.day);
  if (opts.day && out.day && opts.day !== out.day)
    out.conflicts.push('day与目标日不一致');
  if (Array.isArray(p.marks)) {
    out.marks = [];
    for (const m of p.marks) {
      if (!isObj(m) || day10(m.day) !== out.day) { out.misalignedExcluded++; continue; }
      out.marks.push({ day: out.day, kind: str(m.kind ?? m.type),
        text: str(m.text ?? m.label) ? redactText(str(m.text ?? m.label)) : null });
    }
    if (out.misalignedExcluded)
      out.conflicts.push(`标记${out.misalignedExcluded}条日期不对齐已排除`);
  }
  return finish(out, ['code', 'day', 'marks']);
}

// FN079 读取同股历史：行逐条 code 复核，串股行排除并标冲突。
export function extractFN079(payload, opts = {}) {
  const out = { ...base('FN079', '/api/research/stock-observations'),
    code: null, rows: null, crossStockExcluded: 0, rawCount: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route); codeCheck(out, p, opts);
  const rows = Array.isArray(p.rows) ? p.rows
    : Array.isArray(p.items) ? p.items : null;
  if (rows) {
    out.rawCount = rows.length; out.rows = [];
    for (const r of rows) {
      if (!isObj(r)) continue;
      const rc = code6(r.code);
      if (rc && out.code && rc !== out.code) { out.crossStockExcluded++; continue; }
      out.rows.push({ code: rc, day: day10(r.day ?? r.tradeDate),
        source: str(r.source) });
    }
    if (out.crossStockExcluded)
      out.conflicts.push(`历史行${out.crossStockExcluded}条串股已排除`);
    if (out.rows.some(r => !r.code)) out.missing.push('rows[].code');
  }
  return finish(out, ['code', 'rows']);
}

// FN080 采集队列状态：四计数非负整数，总数只作标注 derived 的合计。
export function extractFN080(payload) {
  const out = { ...base('FN080', '/api/research/stock-observation-status'),
    queued: null, running: null, failed: null, done: null,
    total: null, totalDerived: false };
  if (!guardExempt(out, payload,
    { failed: v => Number.isSafeInteger(v) && v >= 0 })) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route);
  for (const k of ['queued', 'running', 'failed', 'done']) {
    out[k] = nonNegInt(p[k]);
    if (p[k] !== undefined && p[k] !== null && out[k] === null)
      out.conflicts.push(`${k}非非负整数`);
  }
  const ks = ['queued', 'running', 'failed', 'done'];
  if (ks.every(k => out[k] !== null)) {
    out.total = ks.reduce((a, k) => a + out[k], 0); out.totalDerived = true;
    const claimed = nonNegInt(p.total);
    if (claimed !== null && claimed !== out.total)
      out.conflicts.push(`total=${claimed}与四计数合计${out.total}不一致`);
  }
  return finish(out, ks);
}

// FN084 新闻证据：发布时间<=知晓时间防未来函数，撤回不得生成确定判断。
export function extractFN084(payload, opts = {}) {
  const out = { ...base('FN084', '/api/research/news-evidence'), code: null,
    publishedAt: null, knownAt: null, source: null, withdrawn: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route); codeCheck(out, p, opts);
  const pub = timeMs(p.publishedAt), known = timeMs(p.knownAt);
  out.publishedAt = pub ? new Date(pub).toISOString() : null;
  out.knownAt = known ? new Date(known).toISOString() : null;
  out.source = str(p.source);
  out.withdrawn = bool(p.withdrawn);
  if (pub && known && pub > known)
    out.conflicts.push('publishedAt晚于knownAt：未来函数');
  if (out.withdrawn === true && str(p.conclusion))
    out.conflicts.push('已撤回新闻仍生成确定判断');
  return finish(out, ['code', 'publishedAt', 'knownAt', 'source']);
}

// C02 市场脉冲：同批次指数+涨跌家数+样本+更新时间，缺数未判定不填零。
export function extractC02(payload, opts = {}) {
  const out = { ...base('C02', null), batchId: null, indices: null,
    upCount: null, downCount: null, sampleTotal: null, updatedAt: null,
    flatCount: null, flatDerived: false };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.batchId = str(p.batchId);
  if (Array.isArray(p.indices)) {
    out.indices = p.indices.filter(isObj).map(x => ({
      code: str(x.code), name: str(x.name), value: fin(x.value),
      day: day10(x.day) }));
    const days = [...new Set(out.indices.map(x => x.day).filter(Boolean))];
    if (days.length > 1) out.conflicts.push('指数行跨日：非同批次');
    if (opts.day && days.length && days[0] !== opts.day)
      out.conflicts.push('指数日与目标日不一致');
    if (out.indices.some(x => x.value === null || !x.day))
      out.missing.push('indices[].value/day');
    if (!out.indices.length) out.indices = null;
  }
  out.upCount = nonNegInt(p.upCount);
  out.downCount = nonNegInt(p.downCount);
  out.sampleTotal = nonNegInt(p.sampleTotal);
  const upd = timeMs(p.updatedAt);
  out.updatedAt = upd ? new Date(upd).toISOString() : null;
  if (out.upCount !== null && out.downCount !== null && out.sampleTotal !== null) {
    if (out.upCount + out.downCount > out.sampleTotal)
      out.conflicts.push('upCount+downCount>sampleTotal');
    else { out.flatCount = out.sampleTotal - out.upCount - out.downCount;
      out.flatDerived = true; }
  }
  return finish(out, ['batchId', 'indices', 'upCount', 'downCount',
    'sampleTotal', 'updatedAt']);
}

// C17 板块主线与指数：板块日=指数日且在成分生效范围内。
export function extractC17(payload, opts = {}) {
  const out = { ...base('C17', null), sectorDay: null,
    constituentFrom: null, constituentTo: null, indexDay: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.sectorDay = day10(p.sectorDay);
  out.constituentFrom = day10(p.constituentFrom);
  out.constituentTo = day10(p.constituentTo);
  out.indexDay = day10(p.indexDay);
  if (out.sectorDay && out.indexDay && out.sectorDay !== out.indexDay)
    out.conflicts.push('sectorDay与indexDay不一致');
  if (out.constituentFrom && out.sectorDay
      && out.constituentFrom > out.sectorDay)
    out.conflicts.push('sectorDay早于成分生效起日');
  if (out.constituentTo && out.sectorDay && out.sectorDay > out.constituentTo)
    out.conflicts.push('sectorDay晚于成分生效止日');
  if (opts.day && out.sectorDay && opts.day !== out.sectorDay)
    out.conflicts.push('sectorDay与目标日不一致');
  return finish(out, ['sectorDay', 'constituentFrom', 'constituentTo',
    'indexDay']);
}

// FN081 板块档案：须 archiveDay+source 可追溯，当前快照不冒充档案。
export function extractFN081(payload, opts = {}) {
  const out = { ...base('FN081', '/api/research/public-sectors'),
    sectorId: null, archiveDay: null, source: null, caliber: 'archive' };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route);
  out.sectorId = str(p.sectorId ?? p.id);
  out.archiveDay = day10(p.archiveDay);
  out.source = str(p.source);
  if (!out.archiveDay && (p.snapshot === true || p.currentSnapshot === true))
    out.conflicts.push('当前快照无archiveDay不得冒充板块档案');
  if (opts.day && out.archiveDay && out.archiveDay > opts.day)
    out.conflicts.push('archiveDay晚于目标日');
  return finish(out, ['sectorId', 'archiveDay', 'source']);
}

// REVIEW06 题材主线：按 strength 降序复核；行业口径须明示不冒充题材。
export function extractREVIEW06(payload, opts = {}) {
  const out = { ...base('REVIEW06', null), day: null, themes: null,
    caliber: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.day = day10(p.day);
  out.caliber = str(p.caliber ?? p.scope);
  if (opts.day && out.day && opts.day !== out.day)
    out.conflicts.push('day与目标日不一致');
  if (Array.isArray(p.themes)) {
    out.themes = p.themes.filter(isObj).map(x => ({
      name: str(x.name ?? x.theme), strength: fin(x.strength) }));
    if (out.themes.some(x => !x.name || x.strength === null))
      out.missing.push('themes[].name/strength');
    if (out.themes.some((x, i, a) => i > 0 && x.strength !== null
        && a[i - 1].strength !== null && a[i - 1].strength < x.strength))
      out.conflicts.push('themes未按strength降序');
    if (out.caliber === 'industry' && p.claimedTheme === true)
      out.conflicts.push('行业口径冒充题材主线');
    if (!out.caliber) out.missing.push('caliber');
  }
  return finish(out, ['day', 'themes']);
}

// REVIEW07 龙头榜：按 score 降序复核，代码六位、跨板块重复标冲突。
export function extractREVIEW07(payload, opts = {}) {
  const out = { ...base('REVIEW07', null), day: null, leaders: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.day = day10(p.day);
  if (opts.day && out.day && opts.day !== out.day)
    out.conflicts.push('day与目标日不一致');
  if (Array.isArray(p.leaders)) {
    out.leaders = p.leaders.filter(isObj).map(x => ({
      code: code6(x.code), name: str(x.name), score: fin(x.score),
      sector: str(x.sector) }));
    if (out.leaders.some(x => !x.code || x.score === null))
      out.missing.push('leaders[].code/score');
    if (out.leaders.some((x, i, a) => i > 0 && x.score !== null
        && a[i - 1].score !== null && a[i - 1].score < x.score))
      out.conflicts.push('leaders未按score降序');
    const codes = out.leaders.map(x => x.code).filter(Boolean);
    if (new Set(codes).size !== codes.length)
      out.conflicts.push('龙头榜代码重复未去重');
  }
  return finish(out, ['day', 'leaders']);
}

// C24 研究档案：先 mode 再读，原件/来源/不可用原因三者口径分列。
export function extractC24(payload) {
  const out = { ...base('C24', '/api/research/workspace'), mode: null,
    original: null, source: null, unavailableReason: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.mode = str(p.mode);
  out.original = bool(p.original) ?? str(p.original);
  out.source = str(p.source);
  out.unavailableReason = str(p.unavailableReason);
  if (!out.mode && (out.original !== null || out.source))
    out.conflicts.push('未指定mode先读档案');
  if (out.unavailableReason && out.original === true)
    out.conflicts.push('原件可用却标不可用原因');
  return finish(out, ['mode', 'source']);
}

// C30 自适应实验：进度/失败/完成时点，关页面不等于终止后台任务。
export function extractC30(payload) {
  const out = { ...base('C30', '/api/research/adaptive-latest'),
    taskId: null, progressPct: null, failed: null, finishedAt: null,
    pageClosed: null, claimedTerminated: null };
  if (!guardExempt(out, payload, {
    failed: v => typeof v === 'boolean',
    claimedTerminated: v => typeof v === 'boolean' })) return out;
  const p = unwrap(payload);
  out.taskId = str(p.taskId ?? p.runId);
  out.progressPct = fin(p.progressPct);
  if (out.progressPct !== null
      && (out.progressPct < 0 || out.progressPct > 100))
    out.conflicts.push('progressPct超出0-100');
  out.failed = bool(p.failed);
  const finMs = timeMs(p.finishedAt);
  out.finishedAt = finMs ? new Date(finMs).toISOString() : null;
  out.pageClosed = bool(p.pageClosed);
  out.claimedTerminated = bool(p.claimedTerminated);
  if (out.pageClosed === true && out.claimedTerminated === true
      && !out.finishedAt)
    out.conflicts.push('关闭页面冒充终止后台任务');
  if (out.progressPct === 100 && Object.is(out.failed, false) && !out.finishedAt)
    out.missing.push('finishedAt');
  return finish(out, ['taskId', 'progressPct', 'failed', 'pageClosed',
    'claimedTerminated']);
}

// C32 模型运行与容量：资源不足须拒绝原因+上次成功，实验≠生产就绪。
export function extractC32(payload) {
  const out = { ...base('C32', '/api/research/capabilities'),
    capacityOk: null, rejectReason: null, lastSuccessAt: null,
    experimentReady: null, productionReady: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.capacityOk = bool(p.capacityOk);
  out.rejectReason = str(p.rejectReason) ? redactText(str(p.rejectReason)) : null;
  const ls = timeMs(p.lastSuccessAt);
  out.lastSuccessAt = ls ? new Date(ls).toISOString() : null;
  out.experimentReady = bool(p.experimentReady);
  out.productionReady = bool(p.productionReady);
  if (Object.is(out.capacityOk, false) && !out.rejectReason)
    out.missing.push('rejectReason');
  if (out.productionReady === true && out.capacityOk !== true)
    out.conflicts.push('容量未确认冒充生产就绪');
  return finish(out, ['capacityOk', 'experimentReady', 'productionReady']);
}

// EV06 复盘逐值回查：图表值与原始值逐位相等，长度/值不符标冲突。
export function extractEV06(payload, opts = {}) {
  const out = { ...base('EV06', null), conclusionDay: null,
    chartValues: null, rawValues: null, compared: null, mismatches: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.conclusionDay = day10(p.conclusionDay ?? p.day);
  if (opts.day && out.conclusionDay && opts.day !== out.conclusionDay)
    out.conflicts.push('conclusionDay与目标日不一致');
  const cv = Array.isArray(p.chartValues) ? p.chartValues : null;
  const rv = Array.isArray(p.rawValues) ? p.rawValues : null;
  if (cv && rv) {
    if (cv.some(v => fin(v) === null) || rv.some(v => fin(v) === null))
      out.conflicts.push('逐值数组含非数值');
    out.chartValues = cv.map(fin); out.rawValues = rv.map(fin);
    out.compared = Math.min(cv.length, rv.length);
    out.mismatches = out.chartValues.filter((v, i) => v !== out.rawValues[i]).length
      + Math.abs(cv.length - rv.length);
    if (out.mismatches > 0)
      out.conflicts.push(`图表与原始逐值不一致${out.mismatches}处`);
    if (!cv.length) out.missing.push('chartValues');
  }
  return finish(out, ['conclusionDay', 'chartValues', 'rawValues']);
}

// FN076 研究档案分页：page/pageSize/total 边界 + 本页行数复核。
export function extractFN076(payload) {
  const out = { ...base('FN076', '/api/research/workspace'), page: null,
    pageSize: null, total: null, items: null, hasMore: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route);
  out.page = nonNegInt(p.page); out.pageSize = nonNegInt(p.pageSize);
  out.total = nonNegInt(p.total);
  if (out.page !== null && out.page < 1) out.conflicts.push('page须>=1');
  if (out.pageSize !== null && out.pageSize < 1)
    out.conflicts.push('pageSize须>0');
  if (Array.isArray(p.items)) {
    out.items = p.items.filter(isObj).map(x => ({
      id: str(x.id), day: day10(x.day), source: str(x.source) }));
    if (out.pageSize !== null && out.items.length > out.pageSize)
      out.conflicts.push('本页行数超过pageSize');
    if (out.total !== null && out.page !== null && out.pageSize !== null) {
      const expect = Math.max(0, Math.min(out.pageSize,
        out.total - (out.page - 1) * out.pageSize));
      if (out.items.length !== expect)
        out.conflicts.push(`本页行数${out.items.length}与分页复算${expect}不一致`);
      out.hasMore = out.page * out.pageSize < out.total;
    }
  }
  return finish(out, ['page', 'pageSize', 'total', 'items']);
}

// FN092 研究代理状态：running 须心跳新鲜（120s 语义门），过期标冲突。
export function extractFN092(payload, opts = {}) {
  const out = { ...base('FN092', '/api/research/agent-status'),
    agentState: null, heartbeatAt: null, nowAt: null, heartbeatAgeMs: null };
  if (!guardExempt(out, payload, {
    agentState: v => ['running', 'idle', 'stopped', 'error', 'unknown']
      .includes(String(v).toLowerCase()),
    status: v => ['running', 'idle', 'stopped', 'error', 'unknown']
      .includes(String(v).toLowerCase()) })) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route);
  const st = str(p.agentState ?? p.status)?.toLowerCase() ?? null;
  out.agentState = ['running', 'idle', 'stopped', 'error', 'unknown']
    .includes(st) ? st : null;
  if (st && !out.agentState) out.conflicts.push(`agentState枚举外:${st}`);
  const hb = timeMs(p.heartbeatAt), now = timeMs(p.nowAt) ?? timeMs(opts.nowAt);
  out.heartbeatAt = hb ? new Date(hb).toISOString() : null;
  out.nowAt = now ? new Date(now).toISOString() : null;
  if (hb && now) {
    if (hb > now) out.conflicts.push('heartbeatAt晚于nowAt');
    else {
      out.heartbeatAgeMs = now - hb;
      if (out.agentState === 'running' && out.heartbeatAgeMs > 120000)
        out.conflicts.push('称running但心跳过期>120s');
    }
  }
  return finish(out, ['agentState', 'heartbeatAt', 'nowAt']);
}

// FN094 最近自适应研究：status 枚举，done 须 finishedAt、none 不冒充完成。
export function extractFN094(payload) {
  const out = { ...base('FN094', '/api/research/adaptive-latest'),
    runId: null, finishedAt: null, status: null };
  if (!guardExempt(out, payload, {
    status: v => ['done', 'running', 'failed', 'none']
      .includes(String(v).toLowerCase()) })) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route);
  out.runId = str(p.runId ?? p.taskId);
  const st = str(p.status)?.toLowerCase() ?? null;
  out.status = ['done', 'running', 'failed', 'none'].includes(st) ? st : null;
  if (st && !out.status) out.conflicts.push(`status枚举外:${st}`);
  const finMs = timeMs(p.finishedAt);
  out.finishedAt = finMs ? new Date(finMs).toISOString() : null;
  if (out.status === 'done' && !out.finishedAt) out.missing.push('finishedAt');
  if (out.status === 'none' && out.finishedAt)
    out.conflicts.push('status=none却有finishedAt');
  if (out.status === 'running' && out.finishedAt)
    out.conflicts.push('status=running却有finishedAt');
  return finish(out, out.status === 'none' ? ['status']
    : ['runId', 'status']);
}

// FN100 研究运行条件：runtimeReady 须与 conditions 逐项一致，不一致标冲突。
export function extractFN100(payload) {
  const out = { ...base('FN100', '/api/research/learning-runtime'),
    runtimeReady: null, conditions: null, unmet: null };
  // conditions[].ok=false 是业务未满足，非信封拒绝：走 ack 碰撞
  // 窄判定（只剔 ok:false 叶、余部含行内拒绝全扫），不再整删
  // conditions 洗白行内 error/ok-met 不一致。conditions 缺失/非数组
  // 时照常过信封门后报 missing，不冒充 error。
  if (!isObj(payload)) { out.missing.push('payload'); return out; }
  if (Array.isArray(payload.conditions)) {
    const clean = sanitizeAckCollision('FN100', 'payload', payload);
    if (!clean.payload) {
      out.state = 'error';
      out.missing.push(`payloadRejected:${clean.invalid.join(',')}`);
      return out;
    }
  } else if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route);
  out.runtimeReady = bool(p.runtimeReady);
  if (Array.isArray(p.conditions)) {
    out.conditions = p.conditions.filter(isObj).map(x => ({
      name: str(x.name ?? x.key), met: bool(x.met ?? x.ok) }));
    if (out.conditions.some(x => !x.name || x.met === null))
      out.missing.push('conditions[].name/met');
    const unmetRows = out.conditions.filter(x => Object.is(x.met, false));
    out.unmet = unmetRows.map(x => x.name).filter(Boolean);
    if (out.runtimeReady === true && unmetRows.length)
      out.conflicts.push('runtimeReady但条件未满足:'
        + (out.unmet.join(',') || `${unmetRows.length}项未命名`));
    if (!out.conditions.length) out.missing.push('conditions');
  }
  return finish(out, ['runtimeReady', 'conditions']);
}

// FN102 研究容量：used<=capacity 带单位，剩余量标注 derived。
export function extractFN102(payload) {
  const out = { ...base('FN102', '/api/research/capabilities'),
    capacity: null, used: null, unit: null, remaining: null,
    remainingDerived: false };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  routeCheck(out, p, out.route);
  out.capacity = fin(p.capacity); out.used = fin(p.used);
  out.unit = str(p.unit);
  if (out.capacity !== null && out.capacity < 0)
    out.conflicts.push('capacity为负');
  if (out.used !== null && out.used < 0) out.conflicts.push('used为负');
  if (out.capacity !== null && out.used !== null) {
    if (out.used > out.capacity) out.conflicts.push('used>capacity');
    else { out.remaining = out.capacity - out.used;
      out.remainingDerived = true; }
  }
  return finish(out, ['capacity', 'used', 'unit']);
}

// REVIEW10 持续性复盘：cohort 分母显式，claimedRate 逐值复算不冒充。
export function extractREVIEW10(payload, opts = {}) {
  const out = { ...base('REVIEW10', null), day: null, cohortSize: null,
    stillValid: null, claimedRate: null, recalculatedRate: null };
  if (!guard(out, payload)) return out;
  const p = unwrap(payload);
  out.day = day10(p.day);
  if (opts.day && out.day && opts.day !== out.day)
    out.conflicts.push('day与目标日不一致');
  out.cohortSize = nonNegInt(p.cohortSize);
  out.stillValid = nonNegInt(p.stillValid);
  out.claimedRate = fin(p.claimedRate);
  if (out.cohortSize === 0) out.conflicts.push('cohortSize=0分母无效');
  if (out.cohortSize > 0 && out.stillValid !== null) {
    if (out.stillValid > out.cohortSize)
      out.conflicts.push('stillValid>cohortSize');
    else {
      out.recalculatedRate = out.stillValid / out.cohortSize * 100;
      if (out.claimedRate !== null
          && Math.abs(out.claimedRate - out.recalculatedRate) > 0.11)
        out.conflicts.push('claimedRate与复算不符');
    }
  }
  return finish(out, ['day', 'cohortSize', 'stillValid', 'claimedRate']);
}

// 提取器全集 53 = 收口10 + 中等21 + 复杂22（p1a43 真源）。
export const P1A_EXTRACTOR_IDS = Object.freeze(
  [...P1A_CLOSEOUT_IDS, ...P1A_MEDIUM21_IDS,
    ...P1A43_COMPLEX22_IDS]);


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
    ...P1A_CLOSEOUT_IDS, 'FN047', ...P1A_MEDIUM21_IDS,
  ]),
  medium: Object.freeze([]), // 21 条已补提取转 simple（见上）
  // complex22 提取已接线（p1a43），分档保留 complex 表示数据源/
  // 真机/写链等外部阻断仍在，不因提取 ready 升级 simple。
  complex: P1A43_COMPLEX22_IDS,
});

export function p1aClassificationSummary() {
  const counts = Object.fromEntries(
    Object.entries(P1A_CLASSIFICATION).map(([k, v]) => [k, v.length]));
  const all = Object.values(P1A_CLASSIFICATION).flat();
  return { ...counts, total: all.length, unique: new Set(all).size };
}

// 集成接线（2026-12-19，中央集成2）：116 条统一派发入口
// dispatchP1a，供集成 hub / 候选页 / 核心链消费，唯一真源。
// 提取器 53 条（收口10+中等21+复杂22）走真实提取函数；其余 63 条
// simple 已有视图/核心链代码、此处只报「等真实回包」不冒充 ready；
// complex 22 条提取已接但数据源/真机/写链外部阻断保留
// （externalRemaining 逐条），如实分列不升级、不计签收。
const P1A_EXTRACTORS = Object.freeze({
  FN072: extractFN072, FN048: extractFN048, FN049: extractFN049,
  FN053: extractFN053, FN091: extractFN091, C33: extractC33,
  FN067: extractFN067, REVIEW01: extractREVIEW01, EV14: extractEV14,
  C36: extractC36,
  EV08: extractEV08, FN085: extractFN085, FN015: extractFN015,
  FN079: extractFN079, FN080: extractFN080, FN084: extractFN084,
  C02: extractC02, C17: extractC17, FN081: extractFN081,
  REVIEW06: extractREVIEW06, REVIEW07: extractREVIEW07,
  C24: extractC24, C30: extractC30, C32: extractC32, EV06: extractEV06,
  FN076: extractFN076, FN092: extractFN092, FN094: extractFN094,
  FN100: extractFN100, FN102: extractFN102, REVIEW10: extractREVIEW10,
  ...P1A43_EXTRACTORS,
});

export function p1aTierFor(id) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  for (const [tier, ids] of Object.entries(P1A_CLASSIFICATION))
    if (ids.includes(key)) return tier;
  return null;
}

// 声明路由注册表：由提取器自报 route 派生（单一真源，不另抄
// 清单防漂移）；C03 为七池路由数组，route=null 表示无登记路由、
// 宿主无从按路由取数（只能直供载荷/账本/闭环证据），如实登记。
export const P1A_SOURCE_ROUTES = Object.freeze(Object.fromEntries(
  Object.entries(P1A_EXTRACTORS).map(([id, fn]) => {
    const route = fn({}, {}).route ?? null;
    return [id, typeof route === 'string' && route.includes(' ')
      ? Object.freeze(route.split(' ')) : route];
  })));
export function p1aSourceRouteFor(id) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  if (!p1aTierFor(key)) return undefined; // 未知编号与无路由区分
  return P1A_SOURCE_ROUTES[key] ?? null;
}

// ctx 口径归一（wave20-02 G2）：入口/live-entry 给 now/tradeDay，
// 提取器读 nowAt/day；在此统一映射，调用方不再双口径。day 与
// tradeDay（或 nowAt 与 now）同时给出且不一致 = ctx 自相矛盾，
// 标 conflict 不取其一冒充可信锚点。
function normalizeP1aOpts(opts) {
  const o = isObj(opts) ? opts : {};
  const conflicts = [];
  const days = [...new Set([day10(o.day), day10(o.tradeDay)]
    .filter(Boolean))];
  if (days.length > 1)
    conflicts.push(`opts.day与tradeDay不一致:${days.join('/')}`);
  const nows = [...new Set([timeMs(o.nowAt), timeMs(o.now)]
    .filter(Boolean))];
  if (nows.length > 1) conflicts.push('opts.nowAt与now不一致');
  return { conflicts, opts: { ...o,
    ...(days.length ? { day: days[0] } : {}),
    ...(nows.length ? { nowAt: nows[0] } : {}) } };
}

// 路由表解包（wave20-02 G1/G3）：注入/已取回包是 {路由:回包} 表，
// 按本条声明路由取回包再提取；取不到如实 missing 并列明缺哪条
// 路由，绝不拿别的路由回包冒充（串路由）。单体载荷原样兼容；
// C03 本就吃七池路由表，整表直喂。无声明路由条目遇路由表 =
// 无从解包，missing 明示，不把整表当单体喂提取器假判。
function unwrapRouteTable(key, payload) {
  const sourceRoute = p1aSourceRouteFor(key);
  const routeKeys = isObj(payload)
    ? Object.keys(payload).filter(k => k.startsWith('/api/')) : [];
  if (!routeKeys.length)
    return { payload: isObj(payload) ? payload : {},
      sourceRoute, payloadSource: isObj(payload)
        && Object.keys(payload).length ? 'direct' : 'none',
      hasDirect: isObj(payload) && Object.keys(payload).length > 0,
      missing: [] };
  if (Array.isArray(sourceRoute)) {
    // C03 七池表：任一池路由在表、或 /api/state 带收盘档案卡
    // (poolBoard 同真源) 才算直供；只有无关路由的表不堵账本回读。
    const hasDirect = sourceRoute.some(r => r in payload)
      || isObj(payload['/api/state']?.closeSession?.cards);
    return { payload: hasDirect ? payload : {}, sourceRoute,
      payloadSource: 'route-table', hasDirect,
      missing: hasDirect ? [] : [`route:${sourceRoute.join('|')}`] };
  }
  if (typeof sourceRoute === 'string') {
    if (isObj(payload[sourceRoute]))
      return { payload: payload[sourceRoute], sourceRoute,
        payloadSource: 'route-table', hasDirect: true, missing: [] };
    return { payload: {}, sourceRoute, payloadSource: 'route-table',
      hasDirect: false, missing: [`route:${sourceRoute}`] };
  }
  return { payload: {}, sourceRoute: null,
    payloadSource: 'route-table', hasDirect: false,
    missing: ['sourceRoute:未登记路由,路由表无从解包'] };
}

// 账本7回读：键只认 opts/载荷明示身份（day/code/poolId/runId/
// strategyId），缺键/无落账如实 undetermined，不猜键不填零。
function readLedger7(key, ledger, payload, opts) {
  const day = opts.day ?? day10(payload.day ?? payload.auctionDay);
  const calls = {
    C03: () => ledger.readC03(day),
    EV09: () => ledger.readEV09(opts.poolId ?? payload.poolId, day),
    EV10: () => ledger.readEV10(day),
    C04: () => ledger.readC04(opts.code ?? payload.code,
      day10(payload.auctionDay) ?? day),
    R14: () => ledger.readR14(opts.runId ?? payload.runId),
    R15: () => ledger.readR15(opts.strategyId ?? payload.strategyId,
      opts),
    R18: () => ledger.readR18(day),
  };
  try { return calls[key](); } catch {
    return { id: key, state: 'undetermined', payload: null,
      missing: ['p1aLedger7回读异常'], conflicts: [],
      isolated: true, countsAsReal: false, formallyAcceptedNew: 0 };
  }
}
const ledgerEvidence = (read) => read ? {
  state: read.state, missing: read.missing ?? [],
  conflicts: read.conflicts ?? [], revision: read.revision ?? null,
  isolated: true, countsAsReal: false, formallyAcceptedNew: 0,
} : { state: 'not-supplied', isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0,
  missing: ['p1aLedger7实例未注入(opts.p1aLedger7)'] };

export function dispatchP1a(id, payload = {}, opts = {}) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  const tier = p1aTierFor(key);
  if (!tier) return null;
  const acceptance = 'not-formally-accepted';
  const extract = P1A_EXTRACTORS[key];
  if (!extract) {
    const state = tier === 'simple' ? 'awaiting-real-payload'
      : tier === 'medium' ? 'extraction-unimplemented'
      : 'blocked-backend-or-external';
    const remaining = tier === 'simple'
      ? '正式入口挂载取数+真实回包逐卡核对'
      : tier === 'medium' ? '补字段提取/对齐后接真实回包'
      : '后端契约/数据源/长样本/真机/写链（前端补不了）';
    return { id: key, wired: true, tier, extractor: false, state,
      route: 'p1a-dispatch', sourceRoute: null,
      payloadSource: isObj(payload) && Object.keys(payload).length
        ? 'direct' : 'none',
      missing: ['realPayload'], conflicts: [], acceptance, remaining };
  }
  const norm = normalizeP1aOpts(opts);
  const nopts = norm.opts;
  const un = unwrapRouteTable(key, payload);
  let direct = un.payload;
  let payloadSource = un.payloadSource;
  const extraMissing = [...un.missing];
  const extraConflicts = [...norm.conflicts];
  let ledger = null;
  let ledgerRead = null;
  if (P1A_LEDGER7_IDS.includes(key)) {
    const inst = isObj(nopts.p1aLedger7) ? nopts.p1aLedger7 : null;
    if (inst) {
      ledgerRead = readLedger7(key, inst, direct, nopts);
      ledger = ledgerEvidence(ledgerRead);
      const hasDirect = un.hasDirect;
      if (!hasDirect && ledgerRead.state === 'produced'
          && isObj(ledgerRead.payload)) {
        // 无直供载荷时隔离账本回读供提取；ready 只表提取完整，
        // countsAsReal=false 随结果明示，不冒充真实回包。
        direct = ledgerRead.payload;
        payloadSource = 'p1a-ledger7-isolated';
        extraMissing.length = 0;
      } else if (!hasDirect) {
        extraMissing.push(...(ledgerRead.missing ?? []));
      } else if (ledgerRead.state === 'produced'
          && isObj(ledgerRead.payload)
          && payloadSource !== 'route-table') {
        // 直供与账本双证据：提取结果不一致标冲突，不取其一。
        // 路由表形态（如 C03 七池表）与账本 pools 形状不同，
        // 不做逐字段硬比，避免形状差误判冲突。
        const strip = (r) => JSON.stringify(Object.fromEntries(
          Object.entries(r).filter(([k]) => !['route', 'state',
            'missing', 'conflicts', 'externalRemaining'].includes(k))));
        const a = extract(direct, nopts);
        const b = extract(ledgerRead.payload, nopts);
        if (a.state === 'ready' && b.state === 'ready'
            && strip(a) !== strip(b))
          extraConflicts.push('直供载荷与账本7回读提取不一致');
      }
    } else ledger = ledgerEvidence(null);
  }
  const r = extract(direct, nopts);
  const missing = [...new Set([...(r.missing ?? []), ...extraMissing])];
  const conflicts = [...new Set([...(r.conflicts ?? []),
    ...extraConflicts])];
  let state = r.state;
  if (state === 'ready' && conflicts.length) state = 'conflict';
  else if (state === 'ready' && missing.length) state = 'missing';
  let remaining = r.externalRemaining ?? '正式入口真实回包逐卡核对';
  let closure = null;
  if (INTERNAL_CLOSURE_IDS.includes(key)) {
    const steps = nopts.steps ?? nopts.stepsById?.[key]
      ?? (Array.isArray(direct.steps) ? direct.steps : undefined);
    closure = closeItem(key, { payload: direct, steps, opts: nopts });
    if (closure.closure === 'conflict') {
      // 步序/跨项矛盾证据不得被提取 ready 掩盖（取严降级）。
      for (const c of closure.conflicts)
        if (!conflicts.includes(c)) conflicts.push(c);
      if (state === 'ready') state = 'conflict';
    } else if (closure.closure === 'open') {
      remaining += `；内部闭环open,生命周期步未齐:`
        + closure.missingSteps.join('/');
    } else if (closure.closure === 'closed') {
      remaining += '；内部闭环closed(离线证据链,非签收)';
    }
  }
  if (payloadSource === 'p1a-ledger7-isolated')
    remaining += '；载荷源=隔离账本7回读(countsAsReal=false)';
  return { ...r, state, missing, conflicts, wired: true, tier,
    extractor: true, acceptance, route: 'p1a-dispatch',
    sourceRoute: un.sourceRoute, payloadSource,
    ...(ledger ? { ledger } : {}),
    ...(closure ? { closure } : {}),
    ...(P1A43_IDS.includes(key)
      ? { p1a43: P1A43_COMPLEX22_IDS.includes(key)
          ? 'complex22-new' : 'medium21-prior' } : {}),
    remaining };
}

// 剩余条数（机器可核）：接线 116 ≠ 签收；真实回包 116 全未验。
export function p1aRemaining() {
  const s = p1aClassificationSummary();
  return { total: s.total, wired: s.total,
    extractorWired: P1A_EXTRACTOR_IDS.length,
    codeCompleteAwaitingIntegration: s.simple,
    extractionRemaining: s.medium, blockedBackendOrExternal: s.complex,
    complexExtractionWired: P1A43_COMPLEX22_IDS.length,
    sourceOrExternalBlocked: P1A43_COMPLEX22_IDS.length,
    realPayloadUnverified: s.total, formallyAcceptedNew: 0 };
}

// P1-A43 43 条子集派发：与 dispatchP1a 同一真源（中等21+复杂22
// 均已在 P1A_EXTRACTORS），非 43 编号返回 null 不抢其它派发。
export function dispatchP1a43(id, payload = {}, opts = {}) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  if (!P1A43_IDS.includes(key)) return null;
  return dispatchP1a(key, payload, opts);
}

// 剩余分开统计：提取层 43/43（21 旧 + 22 新），提取未补 0；
// 复杂22 的数据源/真机/写链阻断与 43 条真实回包未验不消失。
export function p1a43Remaining() {
  return { total: P1A43_IDS.length,
    extractionWired: P1A43_IDS.length,
    priorMedium21: P1A_MEDIUM21_IDS.length,
    newComplex22: P1A43_COMPLEX22_IDS.length,
    extractionRemaining: 0,
    sourceOrExternalBlocked: P1A43_COMPLEX22_IDS.length,
    realPayloadUnverified: P1A43_IDS.length,
    formallyAcceptedNew: 0 };
}

// 候选页批量消费：payloadById 只派发实际给到的编号，
// 未给载荷的编号列 undecided（未判定），不批量假判。
export function p1a43Candidate(payloadById = {}, opts = {}) {
  const items = [];
  const undecided = [];
  for (const id of P1A43_IDS) {
    if (isObj(payloadById) && id in payloadById)
      items.push(dispatchP1a43(id, payloadById[id], opts));
    else undecided.push(id);
  }
  const byState = {};
  for (const it of items) byState[it.state] = (byState[it.state] ?? 0) + 1;
  const rem = p1a43Remaining();
  return { items, undecided, byState, remaining: rem,
    line: `P1-A43 提取接线 ${rem.extractionWired}/${rem.total}`
      + `（中等21复用+复杂22新增），本次实派 ${items.length}`
      + `、未给载荷未判定 ${undecided.length}`
      + `，数据源/外部阻断 ${rem.sourceOrExternalBlocked}`
      + `，正式签收新增 0。` };
}

// 核心链消费：C03 直接吃核心链已取的 payloadByRoute（poolBoard
// 同真源），其余吃 payloadById；缺载荷 undecided，冲突/缺失
// 如实进 wiredLines 供核心链展示，不升级信号裁决。
export function p1a43CoreChain(input = {}, opts = {}) {
  const { payloadByRoute = null, payloadById = {}, role, day, code }
    = isObj(input) ? input : {};
  const merged = { ...(isObj(payloadById) ? payloadById : {}) };
  if (isObj(payloadByRoute) && !('C03' in merged))
    merged.C03 = payloadByRoute;
  const r = p1a43Candidate(merged,
    { ...opts, role: role ?? opts.role, day: day ?? opts.day,
      code: code ?? opts.code });
  const wiredLines = r.items.map(it =>
    `p1a43:${it.id}=${it.state}`
    + (it.missing?.length ? `(缺${it.missing.slice(0, 3).join('/')})` : '')
    + (it.conflicts?.length ? `(冲突${it.conflicts.length})` : ''));
  return { ...r, wiredLines };
}

// 核心链消费点：REVIEW01 用核心链已取的 /api/state 真实载荷提取，
// 缺失/串日如实 conflict/missing，不填零；附剩余条数供候选页展示。
// 中央集成路1：同入口实派 181 中 P1-A17（账本7+闭环10），载荷
// 依次取 opts.payloadById[id] / opts.payloadByRoute 路由表 /
// opts.p1aLedger7 隔离账本回读，步序取 opts.stepsById；候选页
// 现有调用 p1aCoreChain(state,{day}) 不改即在 line 显示 17 条
// 实派状态（无载荷如实 missing/unjudged，不批量假判）。
export function p1aCoreChain(statePayload, opts = {}) {
  const o = isObj(opts) ? opts : {};
  const review01 = dispatchP1a('REVIEW01',
    isObj(o.payloadByRoute) && '/api/state' in o.payloadByRoute
      ? o.payloadByRoute
      : isObj(statePayload) ? statePayload : {}, o);
  const rem = p1aRemaining();
  const items = P1A17_IDS.map((id) => dispatchP1a(id,
    isObj(o.payloadById) && id in o.payloadById
      ? o.payloadById[id]
      : isObj(o.payloadByRoute) ? o.payloadByRoute : {}, o));
  const count = (list, pred) => list.filter(pred).length;
  const internal17 = {
    total: items.length, items,
    byState: Object.fromEntries(['ready', 'missing', 'conflict',
      'error', 'blocked'].map(s =>
      [s, count(items, i => i.state === s)])),
    closure: Object.fromEntries(['closed', 'open', 'conflict',
      'unjudged'].map(s => [s, count(items,
      i => i.closure?.closure === s)])),
    ledger: Object.fromEntries(['produced', 'undetermined',
      'not-supplied'].map(s => [s, count(items,
      i => i.ledger?.state === s)])),
    wiredLines: items.map(i => `p1a17:${i.id}=${i.state}`
      + (i.closure ? `/closure:${i.closure.closure}` : '')
      + (i.ledger ? `/ledger:${i.ledger.state}` : '')
      + (i.missing?.length
        ? `(缺${i.missing.slice(0, 3).join('/')})` : '')),
    realPayloadVerified: 0, formallyAcceptedNew: 0,
  };
  const b = internal17.byState;
  return { review01, internal17, remaining: rem,
    line: `P1-A 116 接线：REVIEW01=${review01.state}`
      + `；P1-A17(181内)实派17 ready ${b.ready}/missing ${b.missing}`
      + `/conflict ${b.conflict}，闭环closed `
      + `${internal17.closure.closed}/open ${internal17.closure.open}`
      + `/unjudged ${internal17.closure.unjudged}，账本produced `
      + `${internal17.ledger.produced}/undetermined `
      + `${internal17.ledger.undetermined}/未注入 `
      + `${internal17.ledger['not-supplied']}`
      + `；代码完整等集成 ${rem.codeCompleteAwaitingIntegration}`
      + `（含本批提取 ${rem.extractorWired}），剩余提取未补 `
      + `${rem.extractionRemaining}、复杂22提取已接 `
      + `${rem.complexExtractionWired} 但后端/外部阻断 `
      + `${rem.blockedBackendOrExternal}，真实回包未验 `
      + `${rem.realPayloadUnverified}，正式签收新增 0。` };
}
