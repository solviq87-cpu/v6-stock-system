// 116攻坚服务端承接材料（候选，未挂生产）：
// FN072 GET /api/lock/pending-status、FN048 GET /api/devices
// 只读处理器 + /api/state 的 authenticated/sessionRole/accountId
// 服务端字段派生。主工程挂载方式：
//   createServerHandler({ auth, readHandlers: {
//     ...createModule11ReadHandlers({...}),
//     ...createAuthRouteHandlers({ loadPending, loadOnlineDevices }),
//   }})
// 并在 /api/state 组装处合并 stateAuthFields(session)。
// 前端白名单已按建议登记两路由 edit-only（待主工程定版确认）；
// 服务端仍须以真实会话校验角色，本模块不信前端自报。
// loadPending/loadOnlineDevices 为主工程真源（按 session.sub
// 查本人记录）；未注入或形状不符抛错由 handler 映射 500/501，
// 绝不造假数据。输出字段白名单化，敏感字段不透传。

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const nonNegInt = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
const timeMs = v => {
  if (Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string') { const t = Date.parse(v); if (t > 0) return t; }
  return null;
};

/** /api/state 身份字段：只认服务端会话快照。
 *  authenticated 严格布尔：有 edit/view 会话=true，无会话=false；
 *  accountId 只出服务端会话 sub（供 R10），无则 null 不编造。 */
export function stateAuthFields(session) {
  const role = ['edit', 'view'].includes(session?.role)
    ? session.role : null;
  return {
    authenticated: role !== null,
    sessionRole: role,
    accountId: role && typeof session.sub === 'string' && session.sub
      ? session.sub : null,
  };
}

export function createAuthRouteHandlers(opts = {}) {
  const { loadPending, loadOnlineDevices, now = () => Date.now() } =
    opts ?? {};
  return Object.freeze({
    // FN072：{pendingCount, oldestPendingAt, nowAt}
    '/api/lock/pending-status': async ({ session }) => {
      if (session?.role !== 'edit')
        throw new Error('auth-routes: pending-status 须 edit 会话');
      if (typeof loadPending !== 'function')
        throw new Error('auth-routes: loadPending 未注入');
      const raw = await loadPending(session);
      if (!isObj(raw)) throw new Error('auth-routes: pending 真源非对象');
      const pendingCount = nonNegInt(
        raw.pendingCount ?? raw.pending ?? raw.count);
      if (pendingCount === null)
        throw new Error('auth-routes: pendingCount 须非负整数');
      const oldest = timeMs(raw.oldestPendingAt ?? raw.oldestAt);
      if (pendingCount > 0 && !oldest)
        throw new Error('auth-routes: pending>0 须 oldestPendingAt');
      if (pendingCount === 0 && oldest)
        throw new Error('auth-routes: pending=0 与 oldestPendingAt 矛盾');
      return { ok: true, pendingCount,
        oldestPendingAt: oldest ? new Date(oldest).toISOString() : null,
        nowAt: new Date(now()).toISOString() };
    },
    // FN048：{count, devices:[{id,role,lastSeenAt,online:true}]}
    // 只出在线行；离线行由真源过滤，此处再核 online 显式 false
    // 恒排除并使 count 与行数对账，不冒充在线。
    '/api/devices': async ({ session }) => {
      if (session?.role !== 'edit')
        throw new Error('auth-routes: devices 须 edit 会话');
      if (typeof loadOnlineDevices !== 'function')
        throw new Error('auth-routes: loadOnlineDevices 未注入');
      const raw = await loadOnlineDevices(session);
      const rows = Array.isArray(raw) ? raw
        : isObj(raw) && Array.isArray(raw.devices ?? raw.items)
          ? (raw.devices ?? raw.items) : null;
      if (!rows) throw new Error('auth-routes: 在线设备真源须数组');
      const seen = new Set(); const devices = [];
      for (const [i, r] of rows.entries()) {
        if (!isObj(r) || typeof r.id !== 'string' || !r.id)
          throw new Error(`auth-routes: devices[${i}].id 须非空字符串`);
        if (seen.has(r.id))
          throw new Error('auth-routes: 设备 id 重复');
        seen.add(r.id);
        if (Object.is(r.online, false) || r.online === 'offline')
          continue;
        const last = timeMs(r.lastSeenAt ?? r.ts);
        devices.push({ id: r.id,
          role: ['edit', 'view'].includes(r.role) ? r.role : null,
          lastSeenAt: last ? new Date(last).toISOString() : null,
          online: true });
      }
      return { ok: true, count: devices.length, devices };
    },
  });
}

export function authRoutesReport() {
  return { ids: ['FN072', 'FN048'],
    routes: ['/api/lock/pending-status', '/api/devices'],
    whitelistSuggestion: 'edit-only（与 /api/lock/devices 同级，待主工程定版）',
    stateFields: ['authenticated', 'sessionRole', 'accountId'],
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    note: '承接材料已备：主工程注入 loadPending/loadOnlineDevices ' +
      '并挂 readHandlers、/api/state 合并 stateAuthFields 后，' +
      '本人 edit 登录回包一到即可逐号裁决；隔离结果不销账' };
}
