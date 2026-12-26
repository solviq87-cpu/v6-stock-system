// P2-B 子集：路由权限契约（2026-12-19，独立新模块，未接共享派发）
// 在既有 muse-p2b-permission-guard 之上收紧为显式契约，堵其宽松面：
//  (1) method 缺省曾按该条首个方法推定、authenticated/sessionRole
//      缺省曾放行——本契约五字段全必填，缺失即 missing，不推定；
//  (2) method 小写/带空格曾归一、编号小写曾归一——本契约只认规范形；
//  (3) 载荷曾可夹带 executed/ok/token 等额外键——本契约键白名单，
//      白名单外一律 rejected，敏感值不回显；
//  (4) route 带 query/fragment/百分号编码/双斜杠/尾斜杠/反斜杠曾靠
//      精确匹配间接拦截——本契约先做规范形校验再委托逐条判定。
// 口径 fail-closed：未知编号/未知角色/非规范形/访问器载荷/委托结果
// 异常一律 rejected；合法最高 partial、ok 恒 false、acceptance 恒
// not-formally-accepted，后端权限未验不冒充 executed，不计签收。
// (5) 布尔判定全仓 Object.is 一致性：本契约不写 ok 与布尔字面量
//      的自写等价弱判定、不用真值判定；authenticated 与委托 ok 均以
//      Object.is(值, true/false) 严格核，0/''/'true'/1/{} 等弱值不放行；
//      委托 computed 深层夹带自报 ok/executed/allow 等结论同样拒绝，
//      不透传（顶层 ok 核对堵不住 computed 嵌套自报）。
// RT095（期望 V 与 EDIT_ONLY 冲突）不在本契约内，待主工程裁决。
import { SPECS_423 } from './muse-semantics-423.mjs';
import { routePermissionGuard, p2bContract } from './muse-p2b-permission-guard.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';
import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源

// 简单项路由：423 路由权限（除 RT095）+ mod0912 路由类 14 条。
const MOD0912_IDS = 'RT025 RT051 RT058 RT061 RT062 RT064 RT068 RT069 RT070 RT074 RT075 RT080 RT083 RT089'.split(' ');
const SIMPLE_ROUTE_IDS = [
  ...SPECS_423.filter(s => s.kind === 'route-permission' && s.id !== 'RT095').map(s => s.id),
  ...MOD0912_IDS,
];
// 中等项路由：契约路由表 32 条（含 T 字母 3 条，委托层 fail-closed
// 拦截待裁决）+ 专用业务路由 RT077/RT103。
const CONTRACT_ROUTE_IDS = ('RT073 RT016 RT003 RT019 RT049 RT105 RT088 RT072 RT081 RT082 RT017 RT018 ' +
  'RT078 RT079 RT091 RT092 RT094 RT005 RT009 RT027 RT028 RT029 RT032 RT033 RT035 ' +
  'RT053 RT054 RT055 RT056 RT097 RT098 RT102 RT077 RT103').split(' ');

export const P2B_ROUTE_IDS = Object.freeze([...SIMPLE_ROUTE_IDS, ...CONTRACT_ROUTE_IDS]);
export const P2B_ROUTE_COUNTS = Object.freeze({
  simple: SIMPLE_ROUTE_IDS.length,
  contract: CONTRACT_ROUTE_IDS.length,
  total: P2B_ROUTE_IDS.length,
});
const SIMPLE_SET = new Set(SIMPLE_ROUTE_IDS);
const ROUTE_SET = new Set(P2B_ROUTE_IDS);
export const isP2bRouteId = id => typeof id === 'string' && ROUTE_SET.has(id);

export const P2B_ROUTE_REQUIRED_FIELDS = Object.freeze(
  ['route', 'method', 'role', 'sessionRole', 'authenticated']);
// 键白名单：基础五字段 + 防重放确认字段；专用业务路由另加其业务字段。
const BASE_KEYS = [...P2B_ROUTE_REQUIRED_FIELDS, 'confirmNonce', 'confirmExpiresAt', 'now'];
const EXTRA_KEYS = {
  RT077: ['action', 'code', 'source', 'observedAt', 'sampleId', 'detailSampleId'],
  RT103: ['purpose', 'channelId', 'channelKind', 'confirm', 'idempotencyKey', 'claimSent', 'receipt'],
};
export const P2B_ROUTE_ALLOWED_KEYS = Object.freeze([...BASE_KEYS]);

const out = (id, state, reason, computed = null) => ({
  ok: false, state, level: 'partial', id, reason,
  computed: stripSensitive(computed), acceptance: 'not-formally-accepted',
  contract: 'p2b-route-v1',
});
const rejected = (id, reason, computed = null) => out(id, 'rejected', reason, computed);

// 委托 computed 自报结论深扫：ok/executed/allow/allowed/success/
// countsAsReal/realPost/responseVerified 出现且非 Object.is(值,false)
// （含 1/'true'/{} 等弱真值），或嵌套 state=executed，一律视为自报
// 结论透传，fail-closed。循环引用用 seen 截断，深度有界。
const SELF_REPORT_KEYS = new Set(['ok', 'executed', 'allow', 'allowed',
  'success', 'countsAsReal', 'realPost', 'responseVerified']);
export function computedSelfReportKey(computed) {
  const seen = new Set();
  const stack = [[computed, 0]];
  while (stack.length) {
    const [v, depth] = stack.pop();
    if (!v || typeof v !== 'object' || depth > 8 || seen.has(v)) continue;
    seen.add(v);
    for (const [k, x] of Object.entries(v)) {
      if (SELF_REPORT_KEYS.has(k) && !Object.is(x, false)) return k;
      if (k === 'state' && x === 'executed') return k;
      if (x && typeof x === 'object') stack.push([x, depth + 1]);
    }
  }
  return null;
}

// 载荷须为普通对象且无访问器/符号键：先查描述符再读值，getter 不触发。
function plainPayloadErr(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return '载荷须为普通对象';
  const proto = Object.getPrototypeOf(p);
  if (proto !== Object.prototype && proto !== null) return '载荷须为普通对象（Map/Set/类实例不接受）';
  if (Object.getOwnPropertySymbols(p).length) return '载荷含符号键，拒绝';
  for (const k of Object.keys(p)) {
    const d = Object.getOwnPropertyDescriptor(p, k);
    if (!d || d.get || d.set) return '载荷含访问器属性，拒绝（不触发 getter）';
  }
  return null;
}

function canonicalRouteErr(route) {
  if (typeof route !== 'string' || !route) return 'route 须非空字符串';
  if (route !== route.trim() || /[\s\u0000-\u001f\u007f]/.test(route))
    return 'route 含空白/控制字符，非规范形';
  if (!route.startsWith('/api/')) return 'route 须以 /api/ 开头';
  if (/[?#%\\]/.test(route)) return 'route 含 query/fragment/百分号编码/反斜杠，非规范形';
  if (route.includes('//')) return 'route 含双斜杠，非规范形';
  if (route.length > 1 && route.endsWith('/')) return 'route 带尾斜杠，非规范形';
  if (route.split('/').some(seg => seg === '.' || seg === '..'))
    return 'route 含 . / .. 段，非规范形';
  return null;
}

export function p2bRouteContract(id, payload) {
  try {
    if (typeof id !== 'string' || !/^[A-Z]+\d+$/.test(id) || !ROUTE_SET.has(id))
      return rejected(typeof id === 'string' ? id : null,
        '编号不在 P2-B 路由权限契约表内（RT095 冲突待主工程裁决，非路由条目不走本契约）');
    const shapeErr = plainPayloadErr(payload);
    if (shapeErr) return rejected(id, shapeErr);
    const allowed = new Set([...BASE_KEYS, ...(EXTRA_KEYS[id] ?? [])]);
    const extra = Object.keys(payload).filter(k => !allowed.has(k));
    if (extra.length)
      return rejected(id, `载荷含白名单外键（${extra.join('、')}），自报结论/敏感字段不入契约`,
        { extraKeys: extra });
    const missingFields = P2B_ROUTE_REQUIRED_FIELDS.filter(k => payload[k] === undefined);
    if (missingFields.length)
      return out(id, 'missing', `必需入参缺失：${missingFields.join('、')}（不推定 method/身份）`,
        { missingFields });
    if (!Object.is(payload.authenticated, true))
      return rejected(id, 'authenticated 须显式布尔 true，未认证/字符串/数值不放行');
    if (!['edit', 'view'].includes(payload.role) || payload.sessionRole !== payload.role)
      return rejected(id, 'role 须规范形 edit/view 且 sessionRole 与之一致，身份来源串项拒绝');
    const routeErr = canonicalRouteErr(payload.route);
    if (routeErr) return rejected(id, routeErr);
    if (typeof payload.method !== 'string' || !/^[A-Z]+$/.test(payload.method))
      return rejected(id, 'method 须规范形大写字符串，小写/带空格/数组/数值不归一不强转');
    if (payloadRejection(payload))
      return rejected(id, '载荷被判定真源拒绝，路由契约不放行');
    const r = SIMPLE_SET.has(id)
      ? routePermissionGuard(id, payload) : p2bContract(id, payload);
    // 委托结果再核：异常形状/自报 ok/executed 一律 fail-closed，不透传。
    if (!r || typeof r !== 'object' || !Object.is(r.ok, false) ||
        !['partial', 'rejected', 'missing'].includes(r.state))
      return rejected(id, '委托判定结果异常，fail-closed 不放行');
    const c = r.computed && typeof r.computed === 'object' ? r.computed : null;
    if (c && ((c.route !== undefined && c.route !== payload.route) ||
              (c.method !== undefined && c.method !== payload.method) ||
              (c.role !== undefined && c.role !== payload.role)))
      return rejected(id, '委托判定与入参 route/method/role 不一致，串项拒绝');
    const selfReport = computedSelfReportKey(c);
    if (selfReport)
      return rejected(id, `委托 computed 夹带自报结论（${selfReport}），fail-closed 不透传`);
    return out(id, r.state, typeof r.reason === 'string' ? r.reason : '路由权限契约判定', c);
  } catch {
    return rejected(typeof id === 'string' ? id : null, '契约判定异常，fail-closed 不放行');
  }
}
