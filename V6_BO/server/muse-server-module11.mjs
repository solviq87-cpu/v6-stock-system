// 模块11（稳定安全）在326内的40项：服务端只读供数承接（2026-12-19，#1149候选）。
// 根因：FD048-053/077-084/259-263 共19项判定层已接可达，但正式服务端
// 无 /api/lock/status|phone|devices、/api/config 只读处理器注册，真实回包
// 恒缺失（空载荷 rejected）。本模块补齐该供数层：角色只认服务端会话，
// 手机号只出掩码，ownershipVerified 恒 false（绑定≠所有权核验），
// 设备 idleLeftHours 由 ts+viewIdleHours 服务端计算，配置 revision/writable/
// investmentAssistant/cfgSet/cfgRange 只认注入的服务端配置真源。
// 其余21项（pending-list6/lock写4/change4/auth-code2/config写5 中
// FN055+FD059-065+FD085/086+FD054-056/058+FD088/089+FD264-268）
// 路由不在前端写白名单或须 step-up，本模块不擅自扩权，仍走
// p3a69 本地后端隔离执行 + 主工程真实身份/通道注入后转完整。
// 不监听端口、不含密钥、不读生产配置；loadSecurity/loadConfig 未注入
// 或回包形状不符时抛错由 handler 映射 500/501 语义，绝不造假数据。

export const MODULE11_326_IDS = Object.freeze([
  'FD048','FD049','FD050','FD051','FD052','FD053',
  'FD077','FD078','FD079','FD080','FD081','FD082','FD083','FD084',
  'FD259','FD260','FD261','FD262','FD263',
  'FN055','FD059','FD060','FD061','FD062','FD063',
  'FD064','FD065','FD085','FD086',
  'FD054','FD055','FD056','FD058','FD088','FD089',
  'FD264','FD265','FD266','FD267','FD268',
]);
export const MODULE11_READ_IDS = Object.freeze(MODULE11_326_IDS.slice(0, 19));
export const MODULE11_WRITE_PENDING_IDS = Object.freeze(MODULE11_326_IDS.slice(19));

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const bool = v => typeof v === 'boolean';

// 手机号掩码：只接受已掩码串原样透传，或原始号码服务端掩码后输出；
// 任何情况下不输出完整号码。无法识别的形状返回 undefined（调用方拒绝）。
export function maskPhone(value) {
  if (value == null) return null;
  if (typeof value !== 'string') return undefined;
  const s = value.trim();
  if (/^\d{3}\*{4}\d{4}$/.test(s)) return s;
  const digits = s.replace(/[\s-]/g, '').replace(/^\+?86/, '');
  if (/^1\d{10}$/.test(digits))
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
  return undefined;
}

function requireSecurity(raw) {
  if (!isObj(raw)) throw new Error('module11: loadSecurity 未注入或回包非对象');
  for (const k of ['hasPassword', 'hasViewPassword'])
    if (!bool(raw[k])) throw new Error(`module11: security.${k} 须为布尔真值`);
  const phone = isObj(raw.phone) ? raw.phone : {};
  if (!bool(phone.bound)) throw new Error('module11: security.phone.bound 须为布尔真值');
  const masked = maskPhone(phone.masked ?? phone.number ?? null);
  if (masked === undefined) throw new Error('module11: 绑定手机号形状无法掩码，拒绝透传');
  if (phone.bound && !masked) throw new Error('module11: bound=true 但无掩码号码，不一致');
  if (!phone.bound && masked) throw new Error('module11: bound=false 但有号码，不一致');
  const devices = raw.devices ?? [];
  if (!Array.isArray(devices)) throw new Error('module11: security.devices 须为数组');
  const seen = new Set();
  const items = devices.map((d, i) => {
    if (!isObj(d) || typeof d.id !== 'string' || !d.id)
      throw new Error(`module11: devices[${i}].id 须为非空字符串`);
    if (seen.has(d.id)) throw new Error('module11: 设备 id 重复');
    seen.add(d.id);
    if (!['edit', 'view'].includes(d.role))
      throw new Error(`module11: devices[${i}].role 须为 edit/view`);
    if (!Number.isFinite(d.ts) || d.ts <= 0)
      throw new Error(`module11: devices[${i}].ts 须为 epoch ms`);
    return { id: d.id, role: d.role, ts: d.ts };
  });
  return { hasPassword: raw.hasPassword, hasViewPassword: raw.hasViewPassword,
    bound: phone.bound, masked, items };
}

function requireConfig(raw) {
  if (!isObj(raw)) throw new Error('module11: loadConfig 未注入或回包非对象');
  if (!Number.isSafeInteger(raw.revision) || raw.revision < 0)
    throw new Error('module11: config.revision 须为非负整数');
  if (!bool(raw.writable)) throw new Error('module11: config.writable 须为布尔真值');
  for (const k of ['investmentAssistant', 'cfgSet', 'cfgRange'])
    if (!isObj(raw[k])) throw new Error(`module11: config.${k} 须为对象真源`);
  if (!bool(raw.investmentAssistant.enabled))
    throw new Error('module11: config.investmentAssistant.enabled 须为布尔');
  // cfgSet 值须落在 cfgRange 同键 {min,max} 内（两边同为数值形状时复核，
  // 与 FD262/263 消费端同口径）；越界拒绝整包，不静默修正。
  for (const [k, v] of Object.entries(raw.cfgSet)) {
    const r = raw.cfgRange[k];
    if (Number.isFinite(v) && isObj(r) &&
        Number.isFinite(r.min) && Number.isFinite(r.max) &&
        (v < r.min || v > r.max))
      throw new Error(`module11: cfgSet.${k} 越出 cfgRange 范围`);
  }
  return raw;
}

/**
 * 生成可直接并入 createServerHandler({readHandlers}) 的模块11只读处理器。
 * opts: { loadSecurity(session), loadConfig(session), appVer, viewIdleHours, now }
 * loadSecurity/loadConfig 为主工程服务端真源（按 session.sub 查本人记录），
 * 未注入时对应路由抛错（handler 映射 500），不返回假数据。
 */
export function createModule11ReadHandlers(opts = {}) {
  const { loadSecurity, loadConfig, appVer, viewIdleHours = 24,
    now = () => Date.now() } = opts ?? {};
  if (typeof appVer !== 'string' || !appVer)
    throw new Error('module11: appVer 须由集成方注入非空字符串');
  if (!Number.isFinite(viewIdleHours) || viewIdleHours <= 0)
    throw new Error('module11: viewIdleHours 须为正数小时');
  const security = async (session) => {
    if (typeof loadSecurity !== 'function')
      throw new Error('module11: loadSecurity 未注入');
    return requireSecurity(await loadSecurity(session));
  };
  return Object.freeze({
    '/api/lock/status': async ({ session }) => {
      const s = await security(session);
      return { ok: true, role: session.role, hasPassword: s.hasPassword,
        hasViewPassword: s.hasViewPassword, hasBoundPhone: s.bound,
        boundPhone: s.masked, appVer };
    },
    '/api/lock/phone': async ({ session }) => {
      const s = await security(session);
      return { ok: true, bound: s.bound, masked: s.masked,
        ownershipVerified: false };
    },
    '/api/lock/devices': async ({ session }) => {
      const s = await security(session);
      const t = now();
      return { ok: true, viewIdleHours, items: s.items.map(d => ({
        ...d,
        idleLeftHours: d.role === 'view'
          ? Math.max(0, viewIdleHours - (t - d.ts) / 3600000)
          : null,
      })) };
    },
    '/api/config': async ({ session }) => {
      if (typeof loadConfig !== 'function')
        throw new Error('module11: loadConfig 未注入');
      const c = requireConfig(await loadConfig(session));
      return { ok: true, revision: c.revision, writable: c.writable,
        investmentAssistant: c.investmentAssistant,
        cfgSet: c.cfgSet, cfgRange: c.cfgRange };
    },
  });
}

export function module11Report() {
  return { total326: MODULE11_326_IDS.length,
    readSupplied: MODULE11_READ_IDS.length,
    writePending: MODULE11_WRITE_PENDING_IDS.length,
    routes: ['/api/lock/status', '/api/lock/phone',
      '/api/lock/devices', '/api/config'],
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    note: '只读19项服务端供数已承接，待主工程注入真实 loadSecurity/' +
      'loadConfig 并挂正式入口后以登录回包转完整；写21项不扩白名单' };
}
