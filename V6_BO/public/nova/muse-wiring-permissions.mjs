// 权限单一真源（cards/runtime/write/preview 共用，禁止各处再抄一份白名单）。
// 口径：默认拒绝。未知角色/未知路由/未知方法一律拒绝；
// edit 为已认证所有者。READ_ONLY_ROUTES 表示 GET 请求，不再定义观看身份。
export const normalizeRole = r => r === 'edit' ? 'edit' : 'unknown';

// P1-B receives explicit host permissions, never permissions in a payload.
// E is the sole account grant. M additionally restricts a market contract.
// V is retained in the historical contract tables only, never as a grant.
export function isolatedOwnerPermissions(ctx) {
  try {
    if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) return [];
    const fields = Object.getOwnPropertyDescriptors(ctx);
    const accountId = fields.accountId?.value;
    if (typeof accountId !== 'string' || !accountId.trim()) return [];
    for (const key of ['role', 'sessionRole'])
      if (key in ctx && fields[key]?.value !== 'edit') return [];
    const raw = fields.permissions?.value;
    if (!Array.isArray(raw) || raw.length > 3) return [];
    const permissions = new Set();
    for (let i = 0; i < raw.length; i++) {
      const perm = Object.getOwnPropertyDescriptor(raw, i)?.value;
      if (!['V', 'E', 'M'].includes(perm)) return [];
      if (perm !== 'V') permissions.add(perm);
    }
    return permissions.has('E') ? [...permissions] : [];
  } catch { return []; }
}

// Only for the in-memory archive verifier. This grants no server privileges,
// performs no request and cannot authenticate a browser or an API caller.
export function archiveSessionRole(session) {
  try {
    if (!session || typeof session !== 'object' || Array.isArray(session)) return 'unknown';
    const fields = Object.getOwnPropertyDescriptors(session);
    if (fields.role?.value !== 'edit' || fields.authenticated?.value !== true ||
        ('sessionRole' in session && fields.sessionRole?.value !== 'edit')) return 'unknown';
    return 'edit';
  } catch { return 'unknown'; }
}

// Retain the original item numbers for comparison with #168. A historical
// payload must never reactivate a retired action or count as a current pass.
export const RETIRED_OWNER_FIELDS = Object.freeze(['FD050','FD083','FD084']);
export const RETIRED_OWNER_ITEMS = Object.freeze([
  'FN055','FN056','FN060','FN072',...RETIRED_OWNER_FIELDS,
  'FD059','FD060','FD061','FD062','FD063','FD064','FD065','RT032','RT033',
]);
export function retiredOwnerItem(id) {
  return typeof id==='string' && RETIRED_OWNER_ITEMS.includes(id.trim().toUpperCase());
}
export function retiredOwnerRoute(route) {
  return route==='/api/lock/pending-list' || route==='/api/lock/pending-approve' ||
    route==='/api/lock/pending-status' || route==='/api/feishu/probe';
}
export function retiredOwnerField(route, field) {
  return route==='/api/lock/status' && field==='hasViewPassword' ||
    route==='/api/lock/devices' && (field==='items[].idleLeftHours' || field==='viewIdleHours') ||
    retiredOwnerRoute(route);
}

const READ_ONLY_SET = new Set([
  '/api/state', '/api/mobile-digest', '/api/diag', '/api/quant-picks', '/api/auction-resonance',
  '/api/intraday-strong', '/api/wash-trend', '/api/preseal', '/api/shortline', '/api/v6/matches',
  '/api/search', '/api/analyze', '/api/kline', '/api/kline-marks', '/api/stock-news-risk',
  '/api/auction-log', '/api/auction-review', '/api/review-detail', '/api/config', '/api/holdings',
  '/api/holdings/ops', '/api/risk-workbench', '/api/push-log', '/api/lock/status', '/api/lock/devices',
  '/api/lock/phone', '/api/research/deep/capital-policy',
  '/api/decision-center', '/api/decision-center/pick-review', '/api/decision-center/account-summary',
  '/api/decision-sector-context', '/api/reference-indexes', '/api/research/news-evidence',
  '/api/strategy/dashboard', '/api/reference-strategy-stats', '/api/learn-status', '/api/learnall-status',
  '/api/learn-fused', '/api/research/workspace', '/api/research/shortline', '/api/research/evidence-workbench',
  '/api/opportunity-radar', '/api/opportunity-radar/receiver', '/api/fast-stock-moves',
  '/api/fast-stock-moves/watch', '/api/investment-assistant', '/api/investment-assistant/history',
  '/api/paper', '/api/paper/ledger', '/api/paper/execution-score', '/api/paper/execution-report',
  '/api/research/strategy36', '/api/research/adaptive-latest', '/api/research/agent-status',
  '/api/research/learning-runtime', '/api/research/capabilities', '/api/research/stock-observation-status',
  '/api/research/stock-observations', '/api/research/stock-memory', '/api/research/public-sectors',
  '/api/research/automatic-evidence', '/api/research/deep', '/api/signals/evidence',
  '/api/close-review-evidence', '/api/system/readiness', '/api/release/requests', '/api/backtest/result',
  '/api/research/recon-health-readback', '/api/paper/ledger-recon-readback', // 中央集成4 回读裁决（edit-only，上表）
  '/api/research/risk-center', // wave20 FN091（edit-only，上表）
  '/api/devices',
]);

// 设备写操作须由所有者确认，真实权限由服务端独立校验。
const SENSITIVE_WRITE_SET = new Set(['/api/lock/revoke','/api/lock/devices']);
export const WRITE_ROUTES = Object.freeze([
  '/api/backtest',
  '/api/holdings',
  '/api/fast-stock-moves/watch',
  '/api/opportunity-radar/receiver',
  '/api/risk-workbench/alerts',
  '/api/lock/revoke',
  '/api/lock/devices',
  '/api/paper',
]);
const WRITE_ROUTE_SET_INNER = new Set(WRITE_ROUTES);

// 预览隔离写回读的本地路由：不发往服务器，仅 edit。
const LOCAL_ONLY_SET = new Set(['/local/pref']);

// 不可变门面（第三轮）：不导出真实 Set，Set.prototype.delete.call(facade) 因
// 接收者无 Set 内部槽直接抛错，无法绕过；内部判定用私有 Set。
function immutableSetFacade(inner) {
  const facade = {
    has: (v) => inner.has(v),
    get size() { return inner.size; },
    keys: () => inner.keys(),
    values: () => inner.values(),
    entries: () => inner.entries(),
    forEach: (fn, thisArg) => { for (const v of inner) fn.call(thisArg, v, v, facade); },
    [Symbol.iterator]: () => inner[Symbol.iterator](),
    add() { throw new Error('permission set is immutable'); },
    delete() { throw new Error('permission set is immutable'); },
    clear() { throw new Error('permission set is immutable'); },
  };
  return Object.freeze(facade);
}
export const READ_ONLY_ROUTES = immutableSetFacade(READ_ONLY_SET);
export const EDIT_ONLY_ROUTES = READ_ONLY_ROUTES;
export const SENSITIVE_WRITE_ROUTES = immutableSetFacade(SENSITIVE_WRITE_SET);
export const WRITE_ROUTE_SET = immutableSetFacade(WRITE_ROUTE_SET_INNER);
export const LOCAL_ONLY_ROUTES = immutableSetFacade(LOCAL_ONLY_SET);
const deny = (reason) => ({ allow: false, allowed: false, reason });
const grant = () => ({ allow: true, allowed: true, reason: null });

export function permissionFor(role, method, route) {
  const r = normalizeRole(role);
  // batch27b：method/route 只认原始字符串——数组/装箱/toString 对象经
  // String() 强转曾直接放行（authorize 直传 route 数组即越权读），
  // 调用方须先做字符串快照再判定，与 role 精确字符串口径一致。
  if (typeof method !== 'string') return deny('unknown-method');
  if (typeof route !== 'string') return deny('unknown-route');
  const m = method.trim().toUpperCase();
  const path = route.split('?')[0].split('#')[0];
  if (r !== 'edit') return deny('unknown-role');
  if (LOCAL_ONLY_SET.has(path)) return m === 'GET' || m === 'POST' ? grant() : deny('unknown-method');
  if (m === 'GET') return READ_ONLY_SET.has(path) ? grant() : deny('unknown-route');
  if (m === 'POST') return WRITE_ROUTE_SET_INNER.has(path) ? grant() : deny('unknown-route');
  return deny('unknown-method');
}
