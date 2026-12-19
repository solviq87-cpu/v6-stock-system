// P2-B 权限契约 134 条复核（2026-12-19，独立新模块，未接共享派发）
// 背景：batch70 后逐条探针仍有四组假通过（原反例见同名测试）：
//  (1) 423 路由权限 31 条 dispatch423 不核入参 method/身份来源，
//      DELETE、method 数组、authenticated=false、sessionRole 与 role
//      不一致、自报 executed 均 partial；
//  (2) mod0912 路由类 14 条 route() 无 route 串项校验、method 数组
//      被 String() 强转，错路由+对 method 仍 partial；
//  (3) C13 仅凭 role（甚至垃圾 action）即 executed/ok=true；
//  (4) SYS 存在性判定 11 条 + SYS28/36/44 值域过宽，垃圾值 executed；
//      FD 敏感字段 5 条 view 角色亦 partial。
// 本模块只新增独占文件，供中央集成时并入判定真源；在此之前不计
// 完成、不计签收。口径：自报证据最高 partial、ok 恒 false、
// acceptance 恒 not-formally-accepted，后端权限未验不冒充 executed。
import { SPECS_423 } from './muse-semantics-423.mjs';
import { permissionFor, normalizeRole } from './muse-wiring-permissions.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';
import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const nonEmpty = v => typeof v === 'string' && v.trim().length > 0;
const out = (id, state, reason, computed = null) => ({
  ok: false, state, level: 'partial', id, reason,
  computed: stripSensitive(computed), acceptance: 'not-formally-accepted',
});
const missing = (id, f) => out(id, 'missing', `必需入参缺失：${f.join('、')}`, { missingFields: f });
const rejected = (id, reason, computed = null) => out(id, 'rejected', reason, computed);
const partial = (id, reason, computed) => out(id, 'partial', reason, computed);

// ---- 分类（下一步可独立推进难度，非正式签收层级）----
// 简单=离线判定假通过可堵死（本模块已补，待中央接线）；
// 中等=须共享接线/契约词表/白名单逐条裁决，离线可做但超独占文件；
// 复杂=须主工程裁决或真实后端/预认证承接面，离线不可闭合。
const SIMPLE = ('RT052 RT101 RT022 RT076 RT084 RT085 RT086 RT096 RT047 RT104 RT015 RT002 RT004 RT008 RT010 RT013 RT050 RT067 RT090 RT100 RT048 RT012 RT020 RT021 RT024 RT026 RT057 RT059 RT060 RT063 RT066 ' +
  'RT025 RT051 RT058 RT061 RT062 RT064 RT068 RT069 RT070 RT074 RT075 RT080 RT083 RT089 ' +
  'C13 FD057 FD066 FD071 FD072 FD087 ' +
  'SYS07 SYS10 SYS12 SYS16 SYS17 SYS19 SYS20 SYS22 SYS28 SYS30 SYS34 SYS35 SYS36 SYS44').split(' ');
const MEDIUM = ('RT073 RT016 RT003 RT019 RT049 RT105 RT088 RT072 RT077 RT081 RT082 RT017 RT018 RT078 RT079 RT091 RT092 RT094 RT103 ' +
  'C14 C34 C35 FN051 FN052 FN054 FN056 FN057 FN058 FN059 FN060 FN061 FN062 FN064 FN068 FN069 FN070 FN071 FN073 FN074 FN075 ' +
  'RT005 RT009 RT027 RT028 RT029 RT032 RT033 RT035 RT053 RT054 RT055 RT056 RT097 RT098 RT102 ' +
  'SYS11 SYS25 SYS26 SYS27 REPORT09 STATE07').split(' ');
const COMPLEX = 'RT095 RT030 RT031 RT034 RT036 RT037 RT038 RT039'.split(' ');
export const P2B_CLASSIFICATION = Object.freeze(Object.fromEntries([
  ...SIMPLE.map(id => [id, 'simple']), ...MEDIUM.map(id => [id, 'medium']),
  ...COMPLEX.map(id => [id, 'complex']),
]));
export const P2B_COUNTS = Object.freeze({
  simple: SIMPLE.length, medium: MEDIUM.length, complex: COMPLEX.length,
  total: SIMPLE.length + MEDIUM.length + COMPLEX.length,
});

// ---- (1)(2) 路由权限守卫：423 的 31 条 + mod0912 的 14 条 ----
const MOD0912_ROUTES = {
  RT025: ['/api/learn-status', ['GET', 'POST']],
  RT051: ['/api/reference-strategy-research', ['POST']],
  RT058: ['/api/research/adaptive-market', ['POST']],
  RT061: ['/api/research/cache-ledger', ['POST']],
  RT062: ['/api/research/cache-scan', ['POST']],
  RT064: ['/api/research/complete-run', ['POST']],
  RT068: ['/api/research/disk-ledger', ['POST']],
  RT069: ['/api/research/disk-save', ['POST']],
  RT070: ['/api/research/disk-scan', ['POST']],
  RT074: ['/api/research/import-workbook', ['POST']],
  RT075: ['/api/research/learning-runtime', ['GET', 'POST']],
  RT080: ['/api/research/public-factors', ['POST']],
  RT083: ['/api/research/shortline', ['GET', 'POST']],
  RT089: ['/api/research/workspace', ['GET', 'POST']],
};
const ROUTE_SPECS = new Map();
for (const s of SPECS_423)
  if (s.kind === 'route-permission' && s.id !== 'RT095')
    ROUTE_SPECS.set(s.id, { route: s.route, methods: [s.method], letter: s.letter });
for (const [id, [route, methods]] of Object.entries(MOD0912_ROUTES))
  ROUTE_SPECS.set(id, { route, methods, letter: 'E' });

export function routePermissionGuard(id, payload) {
  if (payloadRejection(payload))
    return rejected(id, '载荷被判定真源拒绝，权限守卫不放行');
  const spec = ROUTE_SPECS.get(id);
  if (!spec) return rejected(id, '编号不在 P2-B 路由权限守卫表内（RT095 冲突待主工程裁决，不在此放开）');
  const p = isObj(payload) ? payload : {};
  if (p.route === undefined || p.role === undefined) return missing(id, ['route', 'role'].filter(k => p[k] === undefined));
  if (typeof p.route !== 'string' || p.route !== spec.route)
    return rejected(id, `路由串项：本条 ${spec.route}，入参 ${String(p.route)}`);
  if (p.method !== undefined) {
    if (typeof p.method !== 'string' || !p.method.trim())
      return rejected(id, 'method 须为非空字符串，数组/数值不强转');
    if (!spec.methods.includes(p.method.trim().toUpperCase()))
      return rejected(id, `方法串项：${p.method} 不在该条 ${spec.methods.join('/')}`);
  }
  if (Object.is(p.authenticated, false)) return rejected(id, '未认证载荷不得判权限通过');
  if (p.sessionRole !== undefined && normalizeRole(p.sessionRole) !== normalizeRole(p.role))
    return rejected(id, 'sessionRole 与 role 不一致，身份来源串项');
  if (p.executed === true || p.state === 'executed')
    return rejected(id, '自报 executed 不作权限通过证据，后端未验');
  const role = normalizeRole(p.role);
  if (role === 'unknown') return rejected(id, '未知角色默认拒绝');
  const method = (typeof p.method === 'string' && p.method.trim())
    ? p.method.trim().toUpperCase() : spec.methods[0];
  const perm = permissionFor(role, method, spec.route);
  if (!perm.allow) {
    // edit 且期望 E、仅因未入前端白名单被拦：矩阵一致但未接线，
    // 如实 partial（与现行 routeCheck 口径一致），不误判越权拒绝；
    // view/未知或期望 V/M 却被拦才是真拒绝。
    if (role === 'edit' && spec.letter === 'E' && perm.reason === 'unknown-route')
      return partial(id, '后端期望权限已核，但该路由未入前端白名单（预览禁写/未接线），后端权限未验',
        { route: spec.route, method, role, letter: spec.letter, whitelisted: false });
    return rejected(id, `角色 ${role} 无权 ${method} ${spec.route}（期望 ${spec.letter}，${perm.reason || '默认拒绝'}）`);
  }
  return partial(id, '路由/method/身份来源与前端守卫矩阵一致；后端权限未验，不冒充 executed',
    { route: spec.route, method, role, letter: spec.letter });
}

// ---- (3) C13：退出/失效清受保护状态，证据齐全才 partial ----
export function c13Guard(payload) {
  if (payloadRejection(payload))
    return rejected('C13', '载荷被判定真源拒绝，权限守卫不放行');
  const p = isObj(payload) ? payload : {};
  if (p.role === undefined) return missing('C13', ['role']);
  if (normalizeRole(p.role) === 'unknown') return rejected('C13', '未知角色默认拒绝');
  if (!['logout', 'expire', 'session-expired'].includes(p.action))
    return rejected('C13', `action 须为 logout/expire/session-expired，入参 ${String(p.action ?? '未标')}`);
  if (p.clearedProtectedState !== true)
    return rejected('C13', '退出/失效后未证已清除受保护状态');
  if (!Object.is(p.staleResponseRestored, false))
    return rejected('C13', '须显式 staleResponseRestored=false，旧请求不得恢复旧身份数据');
  return partial('C13', '清状态证据结构校验通过；真实会话失效未实操，不冒充 executed',
    { action: p.action, role: normalizeRole(p.role) });
}

// ---- (4a) SYS 值域守卫：存在性判定补值域，最高 partial ----
const isoTime = v => nonEmpty(v) && !Number.isNaN(Date.parse(v));
const SYS_RULES = {
  SYS07: p => !nonEmpty(p.recordId) ? 'recordId 须非空字符串'
    : !(Number.isSafeInteger(p.version) && p.version >= 1) ? 'version 须正整数'
    : !isoTime(p.firstKnownAt) ? 'firstKnownAt 须合法时点' : null,
  SYS10: p => !nonEmpty(p.checkpointId) || !nonEmpty(p.resumedFrom) ? 'checkpointId/resumedFrom 须非空字符串'
    : p.checkpointId === p.resumedFrom ? '断点与续跑点相同，未证续跑'
    : !(typeof p.stateHash === 'string' && p.stateHash.length >= 8) ? 'stateHash 须 ≥8 字符' : null,
  SYS12: p => !(Number.isSafeInteger(p.backlog) && p.backlog >= 0) ? 'backlog 须非负整数'
    : !(fin(p.scanLatencyMs) && p.scanLatencyMs >= 0) ? 'scanLatencyMs 须非负数值'
    : !Object.is(p.starved, false) ? 'starved 须显式 false，饥饿未消除不通过' : null,
  SYS16: p => !nonEmpty(p.schemaVersion) ? 'schemaVersion 须非空字符串'
    : !(Number.isSafeInteger(p.slowQueries) && p.slowQueries >= 0) ? 'slowQueries 须非负整数' : null,
  SYS17: p => !(Number.isSafeInteger(p.archiveCount) && p.archiveCount >= 0) ? 'archiveCount 须非负整数'
    : !(Number.isSafeInteger(p.capacityLimit) && p.capacityLimit > 0) ? 'capacityLimit 须正整数'
    : p.archiveCount > p.capacityLimit ? '归档数超容量上限'
    : p.deduped !== true ? 'deduped 须显式 true' : null,
  SYS19: p => p.restoredAccount !== true || p.restoredDevices !== true
    ? 'restoredAccount/restoredDevices 须显式 true，未恢复不通过' : null,
  SYS20: p => p.restoredRecords !== true || p.restoredStrategies !== true
    ? 'restoredRecords/restoredStrategies 须显式 true，未恢复不通过' : null,
  SYS22: p => p.writeConsistent !== true ? 'writeConsistent 须显式 true'
    : !isoTime(p.recoveredAt) ? 'recoveredAt 须合法时点' : null,
  SYS28: p => [p.realAccountIsolated, p.paperIsolated, p.notifyIsolated].some(v => v !== true)
    ? '三类隔离须显式布尔 true，truthy 非布尔不通过' : null,
  SYS30: p => !(fin(p.cpuPct) && p.cpuPct >= 0 && p.cpuPct <= 100) ? 'cpuPct 须 0–100'
    : !(fin(p.memMb) && p.memMb > 0) ? 'memMb 须正数值'
    : !(fin(p.diskMb) && p.diskMb >= 0) ? 'diskMb 须非负数值'
    : !(fin(p.uptimeMs) && p.uptimeMs >= 0) ? 'uptimeMs 须非负数值' : null,
  SYS34: p => !nonEmpty(p.version) ? 'version 须非空字符串'
    : p.rollbackAvailable !== true ? 'rollbackAvailable 须显式 true' : null,
  SYS35: p => !nonEmpty(p.bindingId) ? 'bindingId 须非空字符串'
    : p.templateReadback !== true ? 'templateReadback 须显式 true，未回读不通过' : null,
  SYS36: p => !(fin(p.homeBudgetMs) && p.homeBudgetMs > 0 && p.homeBudgetMs <= 5000)
    ? 'homeBudgetMs 须 (0,5000]' : null,
  SYS44: p => p.secretsSeparated !== true ? '凭据与持仓未分存'
    : !(fin(p.oldPackageMb) && p.oldPackageMb > 0) ? 'oldPackageMb 须正数值'
    : !(Number.isSafeInteger(p.pathsChecked) && p.pathsChecked > 0) ? 'pathsChecked 须正整数' : null,
};
export function sysValueGuard(id, payload) {
  if (payloadRejection(payload))
    return rejected(id, '载荷被判定真源拒绝，权限守卫不放行');
  const rule = SYS_RULES[id];
  if (!rule) return rejected(id, '编号不在 SYS 值域守卫表内');
  const p = isObj(payload) ? payload : {};
  const err = rule(p);
  if (err) return rejected(id, err);
  return partial(id, '证据值域校验通过；恢复/长稳/隔离实操未验，不冒充 executed', { fieldsChecked: true });
}

// ---- (4b) FD 敏感字段：edit 才可判，view/未知拒绝，原值不回显 ----
const FD_FIELDS = { FD057: 'token', FD066: 'ticket', FD071: 'otpToken', FD072: 'resetToken', FD087: 'code' };
export function fdSensitiveGuard(id, payload) {
  if (payloadRejection(payload))
    return rejected(id, '载荷被判定真源拒绝，权限守卫不放行');
  const field = FD_FIELDS[id];
  if (!field) return rejected(id, '编号不在 FD 敏感字段守卫表内');
  const p = isObj(payload) ? payload : {};
  if (normalizeRole(p.role) !== 'edit')
    return rejected(id, `敏感字段 ${field} 仅 edit 会话可判，view/未知拒绝`);
  const v = p[field];
  if (typeof v !== 'string' || !v) return missing(id, [field]);
  if (id === 'FD087' && !/^\d{6}$/.test(v)) return rejected(id, '授权码须六位数字');
  if (id !== 'FD087' && v.length < 8) return rejected(id, `敏感字段 ${field} 长度不足`);
  return partial(id, '敏感字段存在且格式合法（原值不回显）；后端签发真伪未验', { field, present: true });
}

export function p2bGuard(id, payload) {
  if (typeof id === 'string') id = id.trim().toUpperCase(); // batch84 编号归一
  if (payloadRejection(payload))
    return rejected(id, '载荷被判定真源拒绝，权限守卫不放行');
  if (ROUTE_SPECS.has(id)) return routePermissionGuard(id, payload);
  if (id === 'C13') return c13Guard(payload);
  if (Object.hasOwn(SYS_RULES, id)) return sysValueGuard(id, payload);
  if (Object.hasOwn(FD_FIELDS, id)) return fdSensitiveGuard(id, payload);
  return rejected(id, '编号不在 P2-B 简单项守卫范围（中等/复杂待接线或裁决）');
}
export const P2B_GUARD_IDS = Object.freeze([...ROUTE_SPECS.keys(), 'C13',
  ...Object.keys(SYS_RULES), ...Object.keys(FD_FIELDS)]);

// ---- 中等 61 契约接线（清 390 之 P2-B69 可自主项，2026-12-19）----
// 口径：不扩前端白名单（permissionFor 不变）、不放开 RT095、不把 T
// 字母等同 edit、不开预认证窄入口。可离线判定的 51 条补逐条契约：
// 路由/方法/角色/会话来源/参数域全核，合法最高 partial（后端权限/
// 真实回包未验，ok 恒 false）；T 类 3 + 预认证 7 + 复杂 8 = 18 条
// 结构化 fail-closed 拦截并标明待裁决/待承接原因，不冒充通过。
const CONTRACT_ROUTES = {
  RT073: ['/api/research/history-refresh', [['POST', 'E']]],
  RT016: ['/api/fast-stock-moves/watch', [['GET', 'E'], ['POST', 'E']]],
  RT003: ['/api/auction-resonance', [['GET', 'M'], ['POST', 'E']]],
  RT019: ['/api/intraday-strong', [['GET', 'M'], ['POST', 'E']]],
  RT049: ['/api/quant-picks', [['GET', 'M'], ['POST', 'E']]],
  RT105: ['/api/wash-trend', [['GET', 'E'], ['POST', 'E']]],
  RT088: ['/api/research/strategy36/observe', [['POST', 'E']]],
  RT072: ['/api/research/evidence-workbench', [['GET', 'E'], ['POST', 'E']]],
  RT081: ['/api/research/public-sectors', [['GET', 'E'], ['POST', 'E']]],
  RT082: ['/api/research/sector-capture-relations', [['POST', 'E']]],
  RT017: ['/api/holdings', [['GET', 'E'], ['POST', 'E']]],
  RT018: ['/api/holdings/ops', [['GET', 'E']]],
  RT078: ['/api/research/order-account', [['POST', 'E']]],
  RT079: ['/api/research/paper-account', [['GET', 'E'], ['POST', 'E']]],
  RT091: ['/api/risk-workbench', [['GET', 'E']]],
  RT092: ['/api/risk-workbench/alerts', [['POST', 'E']]],
  RT094: ['/api/settings/feishu', [['GET', 'T'], ['POST', 'T']]],
  RT005: ['/api/auth/code', [['POST', 'E']]],
  RT009: ['/api/config', [['GET', 'E'], ['POST', 'E']]],
  RT027: ['/api/lock/bind-phone', [['POST', 'T']]],
  RT028: ['/api/lock/change', [['POST', 'T']]],
  RT029: ['/api/lock/devices', [['GET', 'E'], ['POST', 'E']]],
  RT032: ['/api/lock/pending-approve', [['POST', 'E']]],
  RT033: ['/api/lock/pending-list', [['POST', 'E']]],
  RT035: ['/api/lock/revoke', [['POST', 'E']]],
  RT053: ['/api/release/command', [['GET', 'E']]],
  RT054: ['/api/release/publish', [['POST', 'E']]],
  RT055: ['/api/release/requests', [['GET', 'E']]],
  RT056: ['/api/release/update', [['POST', 'E']]],
  RT097: ['/api/source', [['GET', 'E'], ['POST', 'E']]],
  RT098: ['/api/source-all', [['GET', 'E']]],
  RT102: ['/api/system/readiness', [['GET', 'E']]],
};
const T_LETTER_IDS = Object.freeze(['RT094', 'RT027', 'RT028']);
const PREAUTH_IDS = Object.freeze(
  ['FN068', 'FN069', 'FN070', 'FN071', 'FN073', 'FN074', 'FN075']);
export const P2B_BLOCKED_IDS = Object.freeze(
  [...T_LETTER_IDS, ...PREAUTH_IDS, ...COMPLEX]);
// 预认证 7 条机器可读真源（供 server 窄入口承接面引用，防路由
// 口径漂移；前端契约仍 fail-closed 拦截，不因导出而放行）。
export const P2B_PREAUTH_IDS = PREAUTH_IDS;
export const P2B_CONTRACT_IDS = Object.freeze(MEDIUM.filter(
  id => !T_LETTER_IDS.includes(id) && !PREAUTH_IDS.includes(id)));
export const P2B_CONTRACT_COUNTS = Object.freeze({
  guard: SIMPLE.length, contract: P2B_CONTRACT_IDS.length,
  blocked: P2B_BLOCKED_IDS.length,
  blockedBreakdown: Object.freeze({
    tLetter: T_LETTER_IDS.length, preauth: PREAUTH_IDS.length,
    complex: COMPLEX.length,
  }),
  total: SIMPLE.length + MEDIUM.length + COMPLEX.length,
});

// 身份来源契约：自报 executed/未认证/会话角色矛盾一律拒绝。
function identityErr(p) {
  if (p.executed === true || p.state === 'executed')
    return '自报 executed 不作权限通过证据，后端未验';
  if (Object.is(p.authenticated, false)) return '未认证载荷不得判权限通过';
  if (p.sessionRole !== undefined && p.role !== undefined &&
      normalizeRole(p.sessionRole) !== normalizeRole(p.role))
    return 'sessionRole 与 role 不一致，身份来源串项';
  if (p.confirmNonce !== undefined && !nonEmpty(p.confirmNonce))
    return 'confirmNonce 须非空字符串（防重放标识）';
  if (p.confirmExpiresAt !== undefined) {
    const exp = fin(p.confirmExpiresAt) ? p.confirmExpiresAt
      : (isoTime(p.confirmExpiresAt) ? Date.parse(p.confirmExpiresAt) : NaN);
    if (!fin(exp)) return 'confirmExpiresAt 须合法时点';
    const now = fin(p.now) ? p.now : Date.now();
    if (exp <= now) return 'confirm 已过期，拒绝（防重放/过期确认）';
  }
  return null;
}
function gateErr(id, payload) {
  // 合法拒绝证据窄豁免（同 batch70 口径）：STATE07 denied/injectedState、
  // SYS26/FN056 decision='denied' 是本条业务字段，先抽出由本条按值域
  // 校验，其余字段仍全量过判定真源，不放宽其他信封/串项检查。
  let gp = payload;
  const exempt = { STATE07: ['denied', 'injectedState'],
    SYS26: ['decision'], FN056: ['decision'] }[id];
  if (exempt && isObj(payload)) {
    gp = { ...payload };
    for (const k of exempt) delete gp[k];
  }
  return payloadRejection(gp) ? '载荷被判定真源拒绝，权限契约不放行' : null;
}

function contractRoute(id, p) {
  const [route, pairs] = CONTRACT_ROUTES[id];
  if (id === 'RT094')
    for (const k of ['webhookUrl', 'webhook', 'secret', 'token', 'appSecret'])
      if (p[k] !== undefined)
        return rejected(id, `敏感字段 ${k} 不得明文入参/回显，只收脱敏绑定状态`);
  if (p.route === undefined || p.role === undefined)
    return missing(id, ['route', 'role'].filter(k => p[k] === undefined));
  if (typeof p.route !== 'string' || p.route !== route)
    return rejected(id, `路由串项：本条 ${route}，入参 ${String(p.route)}`);
  if (p.method !== undefined &&
      (typeof p.method !== 'string' || !p.method.trim()))
    return rejected(id, 'method 须为非空字符串，数组/数值不强转');
  const method = p.method === undefined ? pairs[0][0]
    : p.method.trim().toUpperCase();
  const pair = pairs.find(([m]) => m === method);
  if (!pair)
    return rejected(id, `方法串项：${method} 不在该条 ${pairs.map(([m]) => m).join('/')}`);
  const letter = pair[1];
  const role = normalizeRole(p.role);
  if (role === 'unknown') return rejected(id, '未知角色默认拒绝');
  if (letter === 'T')
    return rejected(id, '期望字母 T 定义待主工程裁决（不擅自等同 edit），fail-closed 不放行',
      { route, method, role, letter, pending: 'letter-definition' });
  const expectAllow = letter === 'M' ? true : role === 'edit';
  if (!expectAllow)
    return rejected(id, `角色 ${role} 无权 ${method} ${route}（期望 ${letter}）`);
  const perm = permissionFor(role, method, route);
  return partial(id, perm.allow
    ? '路由/方法/身份来源与前端守卫矩阵一致；后端权限未验，不冒充 executed'
    : '期望权限与角色一致，但该路由未入前端白名单（未接线/预览禁写），后端权限未验；不批量加白名单',
    { route, method, role, letter, whitelisted: perm.allow,
      pendingBackend: !perm.allow,
      ...(id === 'RT055' ? { rt095ConflictPending: true } : {}) });
}

// RT077/RT103 专用业务参数域（同 mod050810 口径，method 非字符串拒绝）。
function contractSpecialRoute(id, p) {
  const route = id === 'RT077' ? '/api/research/observe-stock' : '/api/test-push';
  if (p.route !== undefined && p.route !== route)
    return rejected(id, `路由串项：本条 ${route}，入参 ${String(p.route)}`);
  if (p.method !== undefined &&
      (typeof p.method !== 'string' || p.method.trim().toUpperCase() !== 'POST'))
    return rejected(id, `方法串项：本条仅 POST，入参 ${String(p.method)}`);
  if (normalizeRole(p.role) !== 'edit')
    return rejected(id, `须 edit 角色（期望 E），实际 ${String(p.role ?? '未标')}`);
  if (id === 'RT077') {
    if (p.action !== undefined && !['observe', 'observe-stock'].includes(p.action))
      return rejected(id, `动作串项：本条 observe-stock，入参 ${String(p.action)}`);
    const miss = ['code', 'source', 'observedAt'].filter(k => p[k] === undefined);
    if (miss.length) return missing(id, miss);
    if (!/^\d{6}$/.test(String(p.code)) || typeof p.code !== 'string')
      return rejected(id, 'code 须六位数字字符串');
    if (!nonEmpty(p.source)) return rejected(id, 'source 须标明观察来源');
    if (!fin(p.observedAt)) return rejected(id, 'observedAt 须为 epoch ms');
    if (fin(p.now) && p.observedAt > p.now) return rejected(id, 'observedAt 晚于 now：未来观察');
    if (p.sampleId !== undefined && p.detailSampleId !== undefined &&
        p.sampleId !== p.detailSampleId)
      return rejected(id, '观察 sampleId 与详情样本不一致（串样本）');
    return partial(id, '观察入参域与权限契约校验通过；未真实写入/回读，后端权限未验',
      { route, method: 'POST', role: 'edit', letter: 'E',
        whitelisted: permissionFor('edit', 'POST', route).allow });
  }
  if (p.purpose !== undefined && p.purpose !== 'test-push')
    return rejected(id, '用途串项：本条 test-push，正式推送不得借测试通道');
  const miss = ['channelId', 'channelKind', 'confirm', 'idempotencyKey']
    .filter(k => p[k] === undefined);
  if (miss.length) return missing(id, miss);
  if (!nonEmpty(p.channelId)) return rejected(id, 'channelId 须非空字符串');
  if (!['private', 'public'].includes(p.channelKind))
    return rejected(id, 'channelKind 须 private/public');
  if (p.confirm !== true) return rejected(id, '测试推送可能实发，须 confirm=true');
  if (!nonEmpty(p.idempotencyKey)) return rejected(id, 'idempotencyKey 须非空（防重复实发）');
  if (p.claimSent === true) {
    if (!isObj(p.receipt) || !nonEmpty(p.receipt.messageId))
      return rejected(id, '声称已实发但无 messageId 回执');
    if (p.receipt.channelId !== p.channelId)
      return rejected(id, '回执通道与目标通道不一致（串通道）');
    if (!['sent', 'delivered', 'read'].includes(p.receipt.status))
      return rejected(id, '回执状态不支持已实发声称');
  }
  return partial(id, '测试推送门禁与权限契约校验通过；未真实执行/回执真伪未验，不冒充实发',
    { route, method: 'POST', role: 'edit', letter: 'E',
      whitelisted: permissionFor('edit', 'POST', route).allow,
      receiptStatus: isObj(p.receipt) ? (p.receipt.status ?? null) : null });
}

// 受控源码路径（同语义层口径）：解码后白名单前缀，拒穿越/编码/反斜杠。
function controlledSourcePath(v) {
  if (typeof v !== 'string' || !v || v.includes('\\')) return null;
  let d = v;
  for (let i = 0; i < 3; i++) {
    let next;
    try { next = decodeURIComponent(d); } catch { return null; }
    if (next === d) break;
    d = next;
  }
  if (d.includes('\\') || d.includes('//') || /[\u0000-\u001f\u007f]/.test(d)) return null;
  if (d.split('/').some(seg => seg === '..' || seg === '.')) return null;
  if (!['/V6_BO/', '/docs/'].some(pre => d.startsWith(pre) && d.length > pre.length))
    return null;
  return d;
}
const hash64 = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);
const ACTION_SPECS = {
  FN051: ['source', 'GET', '/api/source'],
  FN052: ['sourceAll', 'GET', '/api/source-all'],
  FN054: ['devicePrune', 'POST', '/api/lock/devices'],
  FN056: ['pendingApprove', 'POST', '/api/lock/pending-approve'],
  FN057: ['revoke', 'POST', '/api/lock/revoke'],
  FN058: ['authCode', 'POST', '/api/auth/code'],
  FN059: ['password', 'POST', '/api/lock/change'],
  FN060: ['viewPassword', 'POST', '/api/lock/change'],
  FN061: ['bindPhone', 'POST', '/api/lock/bind-phone'],
  FN062: ['config', 'POST', '/api/config'],
  FN064: ['sourceSave', 'POST', '/api/source'],
  FN068: ['unlock', 'POST', '/api/lock/unlock'],
  FN069: ['trust', 'POST', '/api/lock/trust'],
  FN070: ['setup', 'POST', '/api/lock/setup'],
  FN071: ['redeem', 'POST', '/api/auth/redeem'],
  FN073: ['forgot', 'POST', '/api/lock/forgot'],
  FN074: ['verifyCode', 'POST', '/api/lock/verify-code'],
  FN075: ['resetPassword', 'POST', '/api/lock/reset-pwd'],
};
const ACTION_DOMAIN = {
  FN051: p => controlledSourcePath(p.path) ? null
    : 'source 须解码后白名单前缀内受控路径（/V6_BO/、/docs/），拒穿越/编码/反斜杠',
  FN052: p => p.confirm === true &&
    (p.path === undefined || controlledSourcePath(p.path)) ? null
    : '完整源码须 confirm=true 且 path（如给出）在白名单前缀内',
  FN054: p => p.confirm === true ? null : '清理设备须 confirm=true',
  FN056: p => nonEmpty(p.req) && ['allowed', 'denied'].includes(p.decision) &&
    p.confirm === true ? null : '审批须 req+decision(allowed/denied)+confirm',
  FN057: p => typeof p.deviceId === 'string' && p.deviceId.length >= 8 &&
    p.confirm === true ? null : '撤销须完整 deviceId（禁短前缀）+confirm',
  FN058: p => ['edit', 'view'].includes(p.targetRole) ? null
    : '授权码须 targetRole edit/view',
  FN059: p => p.purpose === 'change-password' && nonEmpty(p.ticket) ? null
    : '改密须 purpose=change-password+ticket（不收明文口令）',
  FN060: p => p.purpose === 'change-password' && p.targetRole === 'view' &&
    nonEmpty(p.ticket) ? null : '观看密码须 purpose+targetRole=view+ticket',
  FN061: p => typeof p.masked === 'string' && p.masked.includes('*') ? null
    : '绑手机只收脱敏 masked',
  FN062: p => Number.isSafeInteger(p.revision) && p.revision >= 0 && isObj(p.cfg) &&
    Object.keys(p.cfg).length > 0 &&
    Object.entries(p.cfg).every(([k, v]) =>
      !k.endsWith('Pct') || (fin(v) && v >= 0 && v <= 100)) ? null
    : '保存配置须 revision(非负整数)+cfg 非空对象且 *Pct 在 0–100',
  FN064: p => controlledSourcePath(p.path) && hash64(p.hash) ? null
    : 'sourceSave 须白名单前缀内受控 path+sha256 hash',
  FN068: p => p.purpose === 'unlock' ? null : '登录须 purpose=unlock（不收明文口令入参）',
  FN069: p => typeof p.deviceId === 'string' && p.deviceId.length >= 8 ? null
    : '信任设备须完整 deviceId',
  FN070: p => p.confirm === true ? null : '首次配置须 confirm=true',
  FN071: p => p.purpose === 'redeem' ? null : '授权码登录须 purpose=redeem',
  FN073: p => p.purpose === 'forgot' && typeof p.masked === 'string' &&
    p.masked.includes('*') ? null : '找回须 purpose=forgot+脱敏 masked',
  FN074: p => ['forgot', 'bind-phone', 'change-password'].includes(p.purpose) &&
    nonEmpty(p.ticket) ? null : '验码须 purpose 与 ticket 绑定（防串用）',
  FN075: p => p.purpose === 'reset-password' && nonEmpty(p.ticket) ? null
    : '重置须 purpose=reset-password+ticket',
};
function contractAction(id, p) {
  const [action, method, route] = ACTION_SPECS[id];
  for (const k of ['password', 'newPassword', 'currentPassword', 'plainPassword'])
    if (p[k] !== undefined)
      return rejected(id, '明文口令不得入参/回显，只收 purpose+ticket 绑定');
  if (p.action !== undefined && p.action !== action)
    return rejected(id, `动作串项：本条为 ${action}，入参 ${String(p.action)}`);
  if (p.route !== undefined && p.route !== route)
    return rejected(id, `路由串项：本条 ${route}，入参 ${String(p.route)}`);
  if (p.method !== undefined &&
      (typeof p.method !== 'string' || p.method.trim().toUpperCase() !== method))
    return rejected(id, `方法串项：本条 ${method}，入参 ${String(p.method)}`);
  const domainErr = ACTION_DOMAIN[id](p);
  if (PREAUTH_IDS.includes(id)) {
    // 预认证流程：参数域先核（错域如实拒绝），域对也不放行——
    // 窄入口（限速/一次性票据/用途绑定/后端鉴权）待主工程承接，
    // 不借 edit 门控冒充登录前可达，更不擅自开匿名入口。
    if (domainErr) return rejected(id, domainErr);
    return rejected(id, '预认证窄入口待主工程承接（限速/一次性票据/用途绑定/后端鉴权），fail-closed 不放行',
      { action, method, route, pending: 'preauth-entry' });
  }
  if (normalizeRole(p.role) !== 'edit')
    return rejected(id, `${method === 'GET' ? '受控源码读' : '写动作'}须 edit 角色，实际 ${String(p.role ?? '未标')}`);
  if (domainErr) return rejected(id, domainErr);
  const whitelisted = permissionFor('edit', method, route).allow;
  return partial(id, whitelisted
    ? '动作参数域与权限契约校验通过；未真实执行/未回读，服务端真实身份校验未验'
    : '动作参数域与权限契约校验通过；路由未入前端白名单，后端承接未验，不擅自放开敏感路由',
    { action, method, route, whitelisted, pendingBackend: !whitelisted,
      pendingStepUp: true });
}
function contractCustom(id, p) {
  if (id === 'C14') {
    if (normalizeRole(p.role) !== 'edit') return rejected(id, '口令安全流程须 edit 角色');
    for (const k of ['password', 'newPassword', 'currentPassword'])
      if (p[k] !== undefined) return rejected(id, '明文口令不得入参/回显');
    if (!Array.isArray(p.steps)) return missing(id, ['steps[]']);
    const steps = ['verify-current', 'otp', 'change'];
    if (JSON.stringify(p.steps) !== JSON.stringify(steps))
      return rejected(id, '改密 steps 须完整顺序 verify-current→otp→change，空/缺/乱序不通过');
    if (p.purpose !== undefined && p.purpose !== 'change-password')
      return rejected(id, '验证码用途串用');
    if (p.ticket !== undefined && !nonEmpty(p.ticket))
      return rejected(id, 'ticket 须非空字符串（绑定校验）');
    if (p.trustedDevice !== undefined && p.trustedDevice !== true)
      return rejected(id, '受信编辑设备未证（trustedDevice 须 true）');
    return partial(id, '改密完整步骤顺序与角色校验通过；真实改密未执行/未回读，step-up/ticket 后端绑定未验',
      { stepsDone: 3, pendingStepUp: true });
  }
  if (id === 'C34') {
    if (normalizeRole(p.role) !== 'edit') return rejected(id, '受控源码仅 edit');
    const path = controlledSourcePath(p.path);
    if (!path)
      return rejected(id, '源码路径须解码后白名单前缀内（/V6_BO/、/docs/），拒 /etc/passwd、编码穿越、..、反斜杠');
    if (p.savedAsExample === true)
      return rejected(id, '不得抓取受控源码作页面示例/附件');
    return partial(id, '受控源码路径与角色校验通过；真实读取未执行', { path });
  }
  // C35
  if (normalizeRole(p.role) !== 'edit') return rejected(id, '发布收件箱须 edit 角色');
  if (p.enqueued === true || p.commandTriggered === true)
    return rejected(id, '本阶段只对照流程，禁止入发布队列/触发命令');
  if (!Array.isArray(p.requests)) return missing(id, ['requests[]']);
  if (!p.requests.length || !p.requests.every(r => isObj(r) && nonEmpty(r.command)))
    return rejected(id, 'requests 须非空且每项为含 command 非空字符串的对象');
  return partial(id, '发布请求结构与角色校验通过；未入队/未触发命令',
    { requests: p.requests.length, deployer: 'WorkBuddy-only' });
}
function contractSysReport(id, p) {
  if (id === 'SYS11') {
    const miss = ['backgroundRunning', 'lastScanAt'].filter(k => p[k] === undefined);
    if (miss.length) return missing(id, miss);
    if (p.backgroundRunning !== true)
      return rejected(id, 'backgroundRunning=false：关两端后后台未运行，不通过');
    const at = fin(p.lastScanAt) ? p.lastScanAt
      : (isoTime(p.lastScanAt) ? Date.parse(p.lastScanAt) : NaN);
    if (!fin(at) || at <= 0) return rejected(id, 'lastScanAt 须合法时点（epoch ms/ISO）');
    if (fin(p.now) && at > p.now) return rejected(id, 'lastScanAt 晚于 now：未来心跳');
    return partial(id, '后台运行心跳证据结构校验通过；关两端实操未验，不冒充 executed',
      { backgroundRunning: true });
  }
  if (id === 'SYS25') {
    const miss = ['editSession', 'viewSession'].filter(k => p[k] === undefined);
    if (miss.length) return missing(id, miss);
    const okSess = v => typeof v === 'string' && v.trim() &&
      v.trim().toLowerCase() !== 'expired';
    if (!okSess(p.editSession) || !okSess(p.viewSession))
      return rejected(id, 'edit/view 会话须为非空且非 expired');
    if (p.editSession === p.viewSession)
      return rejected(id, 'edit/view 同一会话，角色隔离未证');
    if (p.editSessionRole !== undefined && normalizeRole(p.editSessionRole) !== 'edit')
      return rejected(id, 'editSession 绑定角色非 edit，主体绑定串项');
    if (p.viewSessionRole !== undefined && normalizeRole(p.viewSessionRole) !== 'view')
      return rejected(id, 'viewSession 绑定角色非 view，主体绑定串项');
    if (p.expiredSessionAccepted === true)
      return rejected(id, '失效会话被接受，隔离不成立');
    return partial(id, 'edit/view 会话隔离证据结构校验通过；真实会话/失效实操未验',
      { isolated: true });
  }
  if (id === 'SYS26') {
    const miss = ['deviceA', 'deviceB', 'decision'].filter(k => p[k] === undefined);
    if (miss.length) return missing(id, miss);
    if (!nonEmpty(p.deviceA) || !nonEmpty(p.deviceB))
      return rejected(id, 'deviceA/deviceB 须非空字符串');
    if (p.deviceA === p.deviceB) return rejected(id, '同出口设备未隔离');
    if (!['allowed', 'denied'].includes(p.decision))
      return rejected(id, '审批缺决策应拒绝（decision 须 allowed/denied）');
    return partial(id, '同出口设备隔离与审批决策证据校验通过；真实审批未实操',
      { isolated: true, decision: p.decision });
  }
  if (id === 'SYS27') {
    const miss = ['deviceId', 'actorRole'].filter(k => p[k] === undefined);
    if (miss.length) return missing(id, miss);
    if (typeof p.deviceId !== 'string' || p.deviceId.length < 8)
      return rejected(id, '禁止短前缀跨设备撤销（deviceId 须完整字符串）');
    if (normalizeRole(p.actorRole) !== 'edit')
      return rejected(id, '异常身份不得签码/撤销');
    return partial(id, '完整设备标识与 edit 身份校验通过；真实撤销/签码未实操',
      { deviceId: '•••', actorRole: 'edit' });
  }
  if (id === 'REPORT09') {
    if (!Array.isArray(p.checks) || !p.checks.length)
      return missing(id, ['checks[{area,passed,evidenceRef,at}]']);
    const areas = ['security', 'permission', 'risk', 'recovery'];
    const got = p.checks.map(c => c?.area);
    if (p.checks.length !== 4 || new Set(got).size !== 4 ||
        areas.some(a => !got.includes(a)))
      return rejected(id, '四域核查须 security/permission/risk/recovery 各恰一条');
    for (const c of p.checks) {
      if (!isObj(c) || typeof c.passed !== 'boolean')
        return rejected(id, 'checks 每项须 area 四域之一+passed 布尔');
      if (!nonEmpty(c.evidenceRef))
        return rejected(id, `${c.area} 域缺 evidenceRef 证据来源绑定，自报 passed 不通过`);
      const at = fin(c.at) ? c.at : (isoTime(c.at) ? Date.parse(c.at) : NaN);
      if (!fin(at) || at <= 0)
        return rejected(id, `${c.area} 域证据时点 at 须合法时点`);
      if (fin(p.now) && at > p.now)
        return rejected(id, `${c.area} 域证据时点晚于 now：未来证据`);
    }
    const passedCount = p.checks.filter(c => c.passed).length;
    if (fin(p.claimedPassed) && p.claimedPassed !== passedCount)
      return rejected(id, `声称通过 ${p.claimedPassed}≠复核 ${passedCount}`, { passedCount });
    const failedAreas = p.checks.filter(c => !c.passed).map(c => c.area);
    if (failedAreas.length)
      return partial(id, `存在未通过域：${failedAreas.join('、')}（证据已绑定，不报全过）`,
        { passedCount, total: 4, failedAreas });
    return partial(id, '四域证据来源与时点绑定校验通过；证据真伪/实操未验，不冒充 executed',
      { passedCount, total: 4, areas });
  }
  // STATE07
  const miss = ['injectedState', 'role', 'route', 'method', 'denied',
    'leakedFields', 'trace'].filter(k => p[k] === undefined);
  if (miss.length) return missing(id, miss);
  if (p.injectedState !== 'permission-denied')
    return rejected(id, `状态串项：本条 permission-denied，入参 ${String(p.injectedState)}`);
  if (typeof p.route !== 'string' || typeof p.method !== 'string')
    return rejected(id, 'route/method 须字符串（非字符串不强转）');
  if (normalizeRole(p.role) === 'unknown' && p.role !== 'unknown')
    return rejected(id, 'role 须 edit/view/unknown 明确标识');
  const perm = permissionFor(p.role, p.method, p.route);
  if (perm.allow)
    return rejected(id, `该角色实际可达 ${p.method} ${p.route}，不属权限受限态（注入无效）`);
  if (p.denied !== true) return rejected(id, '权限受限须明确拒绝（denied=true）');
  if (!Array.isArray(p.leakedFields) || p.leakedFields.length)
    return rejected(id, '拒绝响应泄漏受保护字段');
  if (!Array.isArray(p.trace) || p.trace.length < 2)
    return rejected(id, 'trace 须为 ≥2 阶段数组（空/单阶段不覆盖全链，fail-closed）');
  const stages = p.trace.map(x => x?.stage);
  if (stages.some(st => typeof st !== 'string' || !st.trim()))
    return rejected(id, 'trace 每阶段须带非空 stage 标识');
  if (new Set(stages).size !== stages.length)
    return rejected(id, 'trace 阶段重复，未覆盖全阶段');
  if (p.trace[0]?.state !== 'permission-denied')
    return rejected(id, 'trace 首阶段状态须为 permission-denied');
  const bad = p.trace.filter(x => !['permission-denied', 'isolated'].includes(x?.state));
  if (bad.length) return rejected(id, '异常未向全阶段传播/隔离');
  return partial(id, '权限受限拒绝证据结构校验通过（真实故障注入未验，不冒充 executed）',
    { role: normalizeRole(p.role), route: p.route, denied: true, leaked: 0,
      stages: p.trace.length });
}

export function p2bContract(id, payload) {
  if (typeof id === 'string') id = id.trim().toUpperCase();
  const gErr = gateErr(id, payload);
  if (gErr) return rejected(id, gErr);
  const p = isObj(payload) ? payload : {};
  // 预认证条目本就未登录：authenticated=false 不另判身份矛盾，
  // 其拦截理由是窄入口未承接（见 contractAction）。
  const iErr = PREAUTH_IDS.includes(id) && Object.is(p.authenticated, false)
    ? identityErr({ ...p, authenticated: undefined }) : identityErr(p);
  if (iErr) return rejected(id, iErr);
  if (Object.hasOwn(CONTRACT_ROUTES, id)) return contractRoute(id, p);
  if (id === 'RT077' || id === 'RT103') return contractSpecialRoute(id, p);
  if (Object.hasOwn(ACTION_SPECS, id)) return contractAction(id, p);
  if (['C14', 'C34', 'C35'].includes(id)) return contractCustom(id, p);
  if (['SYS11', 'SYS25', 'SYS26', 'SYS27', 'REPORT09', 'STATE07'].includes(id))
    return contractSysReport(id, p);
  if (COMPLEX.includes(id))
    return rejected(id, id === 'RT095'
      ? 'RT095 期望 V 与 EDIT_ONLY 冲突待主工程裁决，不擅自放开，fail-closed'
      : 'A 类匿名/受信路由待主工程裁决字母定义与预认证承接面，fail-closed 不放行',
      { pending: id === 'RT095' ? 'rt095-ruling' : 'preauth-entry' });
  return rejected(id, '编号不在 P2-B 中等/复杂契约范围');
}

// ---- P2-B51 后端权限真值契约（供 server 定版白名单校验，2026-12-19）----
// 51 条逐条期望的机器可读真源：路由/方法/字母、角色上限（maxRoles，
// 后端白名单只能收窄不能扩权）、step-up 是否必需及用途绑定。
// 阻断 18（T 字母 3 + 预认证 7 + 复杂 8，含 RT095）不在表内，
// 后端定版表出现这些编号即整表无效，fail-closed 不放行。
// 非路由条目（自定义 3 + SYS/报告/状态 6）pairs 为空，裁决访问
// 上限 edit-only（收窄口径，待主工程裁决前不放 view）。
const truthPair = (route, method, letter) => Object.freeze({
  route, method, letter,
  maxRoles: Object.freeze(letter === 'M' ? ['view', 'edit'] : ['edit']),
});
export const P2B51_TRUTH_SPECS = Object.freeze(P2B_CONTRACT_IDS.map(id => {
  if (Object.hasOwn(CONTRACT_ROUTES, id)) {
    const [route, pairs] = CONTRACT_ROUTES[id];
    return Object.freeze({ id, kind: 'route',
      pairs: Object.freeze(pairs.map(([m, l]) => truthPair(route, m, l))),
      stepUpRequired: false, stepUpPurpose: null });
  }
  if (id === 'RT077' || id === 'RT103')
    return Object.freeze({ id, kind: 'special-route',
      pairs: Object.freeze([truthPair(
        id === 'RT077' ? '/api/research/observe-stock' : '/api/test-push',
        'POST', 'E')]),
      stepUpRequired: false, stepUpPurpose: null });
  if (Object.hasOwn(ACTION_SPECS, id)) {
    const [action, method, route] = ACTION_SPECS[id];
    return Object.freeze({ id, kind: 'action', action,
      pairs: Object.freeze([truthPair(route, method, 'E')]),
      stepUpRequired: true, stepUpPurpose: action });
  }
  if (id === 'C14')
    return Object.freeze({ id, kind: 'custom', pairs: Object.freeze([]),
      maxRoles: Object.freeze(['edit']),
      stepUpRequired: true, stepUpPurpose: 'change-password' });
  return Object.freeze({ id,
    kind: ['C34', 'C35'].includes(id) ? 'custom' : 'evidence',
    pairs: Object.freeze([]), maxRoles: Object.freeze(['edit']),
    stepUpRequired: false, stepUpPurpose: null });
}));
export const P2B51_TRUTH_SPEC_BY_ID = Object.freeze(
  Object.fromEntries(P2B51_TRUTH_SPECS.map(s => [s.id, s])));
export const P2B_PREAUTH_ACTIONS = Object.freeze(Object.fromEntries(
  PREAUTH_IDS.map(id => {
    const [action, method, route] = ACTION_SPECS[id];
    return [id, Object.freeze({ action, method, route })];
  })));
