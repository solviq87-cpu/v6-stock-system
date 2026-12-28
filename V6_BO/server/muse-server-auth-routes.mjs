// FN048 在线所有者设备。原 FN072 的共享申请流程已退役，保留审计编号。
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const timeMs = v => {
  if (Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string') { const t = Date.parse(v); if (t > 0) return t; }
  return null;
};

/** /api/state 身份字段：只认服务端会话快照。
 *  authenticated 严格布尔：有效所有者会话为 true；
 *  accountId 只出服务端会话 sub（供 R10），无则 null 不编造。 */
export function stateAuthFields(session) {
  const role = session?.role === 'edit' && typeof session.sub === 'string' && session.sub
    ? 'edit' : null;
  return {
    authenticated: role !== null,
    sessionRole: role,
    accountId: role ? session.sub : null,
  };
}

export function createAuthRouteHandlers(opts = {}) {
  const { loadOnlineDevices } = opts ?? {};
  return Object.freeze({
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
        if (r.role !== 'edit' || Object.is(r.online, false) || r.online === 'offline')
          continue;
        const last = timeMs(r.lastSeenAt ?? r.ts);
        devices.push({ id: r.id,
          role: 'edit',
          lastSeenAt: last ? new Date(last).toISOString() : null,
          online: true });
      }
      return { ok: true, count: devices.length, devices };
    },
  });
}

export function authRoutesReport() {
  return { ids: ['FN072', 'FN048'],
    routes: ['/api/devices'], retired: ['FN072'],
    whitelistSuggestion: 'edit-only（与 /api/lock/devices 同级，待主工程定版）',
    stateFields: ['authenticated', 'sessionRole', 'accountId'],
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    note: '承接材料已备：主工程注入 loadOnlineDevices ' +
      '并挂 readHandlers、/api/state 合并 stateAuthFields 后，' +
      '本人 edit 登录回包一到即可逐号裁决；隔离结果不销账' };
}
