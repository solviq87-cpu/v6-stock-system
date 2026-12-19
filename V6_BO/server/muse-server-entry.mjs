// 116攻坚 C4：预认证 FN068–FN075 承接接 server 统一入口
// （候选，未接生产；隔离账号验证，不碰真实账户）。
//
// 断点：createServerHandler 先验身份，登录类路由无 token 恒
// 401，预认证承接（muse-server-p2b-entry）无 HTTP 消费者；
// FN072/FN048 承接处理器（muse-server-auth-routes）亦无人挂载。
// 本模块组装统一入口，只复用既有模块，不另抄口径：
//   FN068/069/070/071/073/074/075（POST 预认证 7 路由）
//     -> p2bEntry.dispatch(id)（id 由本注册表按 method+path
//        唯一映射供给，绝不取 body/query/header 自报 id）
//     -> 登录类成功签服务端会话回 token。
//   FN072 GET /api/lock/pending-status、FN048 GET /api/devices
//     -> auth-route 处理器挂 readHandlers，经 handler 身份+
//        edit 白名单门（view/无 token 拒绝）。
//   其余 /api/* -> createServerHandler 原样（身份→权限→
//        处理器/写入闭环），不改变既有判定。
// 同实例绑定：p2bEntry 在本模块内以同一 auth 构造，预认证
// 签发的会话与 handler 认同一 session 真源；不接受外部预建
// p2bEntry（无法核其 auth 是否同实例，伪造 dispatch 拒绝）。
// clientKey 只认宿主供给（input.clientKey 或 clientKeyResolver
// 按宿主连接信息派生，如来源 IP），body 自报 clientKey 永不
// 参与限速分桶；缺失时如实 400，不用共享桶冒充（共享桶会让
// 一人触发限速锁死全员，且掩盖宿主未接连接信息）。
// 未注入 preauth 时预认证路由恒 501 preauth-not-configured，
// 不回退 handler 的 401 掩盖未配置；loadPending/
// loadOnlineDevices 未注入时 FN072/FN048 如实 500/501 不造数。
// acceptance 恒 not-formally-accepted，隔离通过不销账：真实
// 验证码/口令真源、持久化 store、正式入口集成归主工程。

import { createServerHandler } from './muse-server-handler.mjs';
import { createP2bServerEntry } from './muse-server-p2b-entry.mjs';
import { PREAUTH_SPECS, isPreauthGateInstance }
  from './muse-server-preauth.mjs';
import { createAuthRouteHandlers, authRoutesReport }
  from './muse-server-auth-routes.mjs';
import { isServerAuthInstance } from './muse-server-auth.mjs';

const ACCEPTANCE = 'not-formally-accepted';
// FN068–FN075 全集（FN072 为登录后只读，非预认证）。
export const C4_IDS = Object.freeze(
  ['FN068', 'FN069', 'FN070', 'FN071', 'FN072', 'FN073',
   'FN074', 'FN075']);
const PREAUTH_ROUTE = new Map(PREAUTH_SPECS.map(s =>
  [`${s.method} ${s.route}`, s.id]));
const fail = (status, error, extra = {}) =>
  ({ status, body: { ok: false, error, ...extra } });

export function createServerEntry(rawOpts = {}) {
  const opts = rawOpts && typeof rawOpts === 'object' &&
    !Array.isArray(rawOpts) ? rawOpts : {};
  const { auth, writeExecutor, readHandlers = {},
    writeHandlers = {}, logger = null,
    preauth = null, whitelist, stepUpLedger,
    contractHandlers = {}, accountResolver = null,
    stepUpProofVerifier = null,
    loadPending, loadOnlineDevices,
    clientKeyResolver = null } = opts;
  if (!isServerAuthInstance(auth))
    throw new Error('server-entry: 必须注入 createServerAuth 实例（伪造 authenticate 拒绝）');
  if (preauth != null && !isPreauthGateInstance(preauth))
    throw new Error('server-entry: preauth 须为 createPreauthGate 实例（或 null，伪造 attempt 拒绝）');
  if (clientKeyResolver != null &&
      typeof clientKeyResolver !== 'function')
    throw new Error('server-entry: clientKeyResolver 须为函数');
  for (const [name, table] of [['readHandlers', readHandlers],
      ['writeHandlers', writeHandlers],
      ['contractHandlers', contractHandlers]])
    if (!table || typeof table !== 'object' || Array.isArray(table))
      throw new Error(`server-entry: ${name} 须为普通对象`);
  // FN072/FN048 处理器不得被 readHandlers 同名覆盖静默替换：
  // 宿主自带同路由即构造期明确冲突，不猜优先级。
  const authRoutes = createAuthRouteHandlers(
    { loadPending, loadOnlineDevices });
  for (const route of Object.keys(authRoutes))
    if (Object.hasOwn(readHandlers, route))
      throw new Error(`server-entry: readHandlers 不得覆盖 ${route}（FN072/FN048 承接真源）`);

  const p2bEntry = createP2bServerEntry({
    auth, whitelist, stepUpLedger, preauth,
    handlers: contractHandlers, accountResolver,
    stepUpProofVerifier,
  });
  const handler = createServerHandler({
    auth, writeExecutor, writeHandlers, logger,
    readHandlers: { ...readHandlers, ...authRoutes },
  });

  async function handle(input = {}) {
    const req = input && typeof input === 'object' ? input : {};
    const { method, url } = req;
    // 预认证路由只认原始 method+path 精确映射；畸形 url/编码
    // 攻击面不进预认证，落 handler 原有拒绝口径。
    if (typeof method === 'string' && typeof url === 'string' &&
        url.length <= 8192 && !/[\x00-\x20\x7f]/.test(url)) {
      const path = url.split(/[?#]/)[0];
      const id = PREAUTH_ROUTE.get(`${method} ${path}`);
      if (id) {
        let clientKey = req.clientKey;
        if (clientKey == null && clientKeyResolver) {
          try { clientKey = clientKeyResolver(req); }
          catch { clientKey = null; }
        }
        if (typeof clientKey !== 'string' || !clientKey ||
            clientKey.length > 256)
          return fail(400, 'client-key-required', { id,
            note: 'clientKey 须宿主按连接信息供给（body 自报不认）' });
        if (!preauth)
          return fail(501, 'preauth-not-configured', { id });
        return p2bEntry.dispatch(id, {
          route: path, method, headers: req.headers ?? {},
          body: req.body, clientKey,
        });
      }
    }
    return handler.handle(req);
  }

  function describe() {
    return {
      ids: [...C4_IDS],
      preauthRoutes: PREAUTH_SPECS.map(s =>
        ({ id: s.id, method: s.method, route: s.route })),
      preauthConfigured: preauth != null,
      fn072: { route: '/api/lock/pending-status',
        loadPendingConfigured: typeof loadPending === 'function' },
      fn048: { route: '/api/devices',
        loadOnlineDevicesConfigured:
          typeof loadOnlineDevices === 'function' },
      authRoutes: authRoutesReport(),
      p2b: p2bEntry.describe(),
      acceptance: ACCEPTANCE, signoffDelta: 0,
      note: '统一入口承接已接；真实口令/验证码真源、持久化 ' +
        'store、本人登录回包与正式集成仍归主工程，隔离不销账',
    };
  }

  return Object.freeze({ handle, describe, p2bEntry });
}
