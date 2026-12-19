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
  if (p.authenticated === false) return rejected(id, '未认证载荷不得判权限通过');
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
  if (p.staleResponseRestored !== false)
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
    : p.starved !== false ? 'starved 须显式 false，饥饿未消除不通过' : null,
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
  if (payloadRejection(payload))
    return rejected(id, '载荷被判定真源拒绝，权限守卫不放行');
  if (ROUTE_SPECS.has(id)) return routePermissionGuard(id, payload);
  if (id === 'C13') return c13Guard(payload);
  if (SYS_RULES[id]) return sysValueGuard(id, payload);
  if (FD_FIELDS[id]) return fdSensitiveGuard(id, payload);
  return rejected(id, '编号不在 P2-B 简单项守卫范围（中等/复杂待接线或裁决）');
}
export const P2B_GUARD_IDS = Object.freeze([...ROUTE_SPECS.keys(), 'C13',
  ...Object.keys(SYS_RULES), ...Object.keys(FD_FIELDS)]);
