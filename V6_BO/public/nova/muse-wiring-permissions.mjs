// 权限单一真源（cards/runtime/write/preview 共用，禁止各处再抄一份白名单）。
// 口径：默认拒绝。未知角色/未知路由/未知方法一律拒绝；
// view 仅白名单读路由且非编辑路由；edit 仅白名单读路由 + 白名单写路由。
export const normalizeRole = (r) => (r === 'edit' ? 'edit' : r === 'view' ? 'view' : 'unknown');

// 编辑角色才可读的 GET 路由（查看者不发请求）。
const EDIT_ONLY_SET = new Set([
  '/api/config', '/api/holdings', '/api/holdings/ops', '/api/risk-workbench',
  '/api/fast-stock-moves/watch', '/api/investment-assistant', '/api/investment-assistant/history',
  '/api/lock/devices', '/api/lock/pending-list', '/api/research/deep/capital-policy',
  '/api/decision-center/pick-review', '/api/decision-center/account-summary',
  '/api/research/evidence-workbench', '/api/paper', '/api/paper/ledger',
  '/api/paper/execution-score', '/api/paper/execution-report', '/api/learn-status',
  '/api/learnall-status', '/api/learn-fused', '/api/research/workspace',
  '/api/research/shortline', '/api/research/strategy36', '/api/research/adaptive-latest',
  '/api/research/agent-status', '/api/research/learning-runtime', '/api/research/capabilities',
  '/api/research/stock-observation-status', '/api/research/stock-observations',
  '/api/research/stock-memory', '/api/research/public-sectors', '/api/research/automatic-evidence',
  '/api/research/deep', '/api/signals/evidence', '/api/close-review-evidence',
  '/api/wash-trend', '/api/preseal', '/api/shortline', '/api/release/requests', // RT095 期望 V 与主工程联检「查看者不查编辑池」冲突，待主工程裁决，不擅自放开
  '/api/push-log', '/api/lock/phone', '/api/opportunity-radar/receiver',
  '/api/system/readiness', // RT102：期望 E，查看角色不得可达（曾越权泄漏）
  '/api/research/news-evidence', // RT076：期望 E，查看角色不得可达（第二批红蓝发现越权泄漏）
  '/api/research/recon-health-readback', // 中央集成4：研究样本回读裁决，edit-only
  '/api/paper/ledger-recon-readback', // 中央集成4：双账回读金额裁决，edit-only
  '/api/research/risk-center', // wave20：风险中心 FN091，edit-only（此前漏登记致四域不可达）
  '/api/lock/pending-status', '/api/devices', // 116攻坚建议登记：待批准/在线设备敏感，与 lock/devices 同 edit-only，待主工程定版确认
]);

// 全部已确认 GET 只读路由（含编辑路由；查看者再按 EDIT_ONLY_ROUTES 过滤）。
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
  '/api/lock/pending-list', // 写回读路由：edit-only（上表），不在只读表则回读永远 403
  '/api/research/recon-health-readback', '/api/paper/ledger-recon-readback', // 中央集成4 回读裁决（edit-only，上表）
  '/api/research/risk-center', // wave20 FN091（edit-only，上表）
  '/api/lock/pending-status', '/api/devices', // 116攻坚 FN072/FN048（edit-only，上表）
]);

// 写路由（POST，edit 专属）。其中 lock/pending-approve、lock/revoke、lock/devices 为敏感写，须后台真实身份校验，前端守卫不构成权限。
const SENSITIVE_WRITE_SET = new Set(['/api/lock/pending-approve','/api/lock/revoke','/api/lock/devices']);
export const WRITE_ROUTES = Object.freeze([
  '/api/backtest',
  '/api/holdings',
  '/api/fast-stock-moves/watch',
  '/api/opportunity-radar/receiver',
  '/api/risk-workbench/alerts',
  '/api/lock/pending-approve',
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
export const EDIT_ONLY_ROUTES = immutableSetFacade(EDIT_ONLY_SET);
export const READ_ONLY_ROUTES = immutableSetFacade(READ_ONLY_SET);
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
  if (r === 'unknown') return deny('unknown-role');
  if (!path.startsWith('/')) return deny('unknown-route');
  if (LOCAL_ONLY_SET.has(path)) {
    if (m !== 'GET' && m !== 'POST') return deny('unknown-method');
    return r === 'edit' ? grant() : deny('write-requires-edit');
  }
  if (m === 'GET') {
    if (!READ_ONLY_SET.has(path)) return deny('unknown-route');
    if (EDIT_ONLY_SET.has(path) && r !== 'edit') return deny('edit-only-route');
    return grant();
  }
  if (m === 'POST') {
    if (!WRITE_ROUTE_SET_INNER.has(path)) return deny('unknown-route');
    return r === 'edit' ? grant() : deny('write-requires-edit');
  }
  return deny('unknown-method');
}
