// P2-B58（B2 51 权限契约 + C4 7 预认证）服务端承接入口
// （候选，未接生产；隔离账号验证，不碰真实账户）。
//
// 根因：muse-server-permission / muse-server-preauth 两模块此前
// 零消费者——handler 权限步只认前端 permissionFor，预认证成功
// 无人 createSession，51 契约无人 authorize，session 真源与
// 契约之间没有承接面。本模块就是这层承接，只复用既有模块：
//   预认证 7 -> preauth.attempt -> 登录类成功经 accountResolver
//     核定隔离账户清单 -> auth.createSession（角色/账户只存
//     服务端会话，token 不带角色）-> 回 token。
//   契约 51 -> auth.authenticate（Bearer 验签+服务端会话）->
//     backendPermission.authorize（定版白名单+step-up 消费）->
//     业务 handler -> 写后/读后会话复核（中途吊销/降级/换
//     账户不透传结果）。
//   step-up 签票 -> 注入 stepUpProofVerifier 验 proof（OTP/
//     确认真源归主工程）通过才 backendPermission.issueStepUp；
//     未注入 verifier 恒 501，不凭已登录会话直接签票。
//
// 路由碰撞防绕过：51 中 9 组 (method,route) 被 step-up 条与
// 非 step-up 条共用（如 POST /api/config = FN062(step-up) +
// RT009）。按路由猜 id 会让请求借 RT009 绕过 FN062 的
// step-up，故：
//   - dispatch(id, req) 的 id 必须由宿主路由注册表可信供给，
//     绝不取 body/query/header 的自报 id；
//   - handleHttp 只派发 (method,path) 唯一映射的条目，碰撞
//     路由恒 501 ambiguous-route-mapping（不 authorize、
//     不消费 step-up 票），宿主须按业务语义注册到具体 id 后
//     走 dispatch；无路由 9 条（C14/C34/C35/SYS/REPORT/
//     STATE）同样只走 dispatch。
// 身份不信前端自报：x-role/body.id/role/query 自报不参与派发
// 与授权，主体/角色/账户只认服务端会话快照；gate/permission/
// auth 回包单次快照+严格形状对账（访问器翻转、夹带 token、
// ok 与 status/purpose 不一致、签发后 token 回读对不上会话
// 一律 fail-closed 不交 token）。
// RT095/T/A/未知编号恒拒绝，不调任何 handler。结果 acceptance
// 恒 not-formally-accepted：隔离承接通过不等于生产签收；
// 定版 roles、真实 handler/OTP/短信、持久化 store、正式入口
// 集成仍归主工程验收。

import {
  BACKEND_PERMISSION_IDS, BACKEND_PERMISSION_SPECS,
  createBackendPermission, backendAcceptanceReport,
  isBackendPermissionInstance,
} from './muse-server-permission.mjs';
import { PREAUTH_SPECS, PREAUTH_SPEC_BY_ID, isPreauthGateInstance }
  from './muse-server-preauth.mjs';
import { isServerAuthInstance } from './muse-server-auth.mjs';
import { P2B_BLOCKED_IDS }
  from '../public/nova/muse-p2b-permission-guard.mjs';
import { stripSensitive }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { snapshotExpanded, expandedTooLarge }
  from '../public/nova/muse-wiring-write.mjs';

const ACCEPTANCE = 'not-formally-accepted';
const LOGIN_IDS = Object.freeze(['FN068', 'FN069', 'FN070', 'FN071']);
const SPEC51_BY_ID = Object.freeze(Object.fromEntries(
  BACKEND_PERMISSION_SPECS.map(s => [s.id, s])));
export const P2B58_IDS = Object.freeze(
  [...BACKEND_PERMISSION_IDS, ...PREAUTH_SPECS.map(s => s.id)]);
export const P2B58_COUNTS = Object.freeze({
  contract51: BACKEND_PERMISSION_IDS.length,
  preauth7: PREAUTH_SPECS.length,
  total: P2B58_IDS.length, acceptance: ACCEPTANCE,
});

// (method,route) -> [{group,id}] 全索引；碰撞组即 dispatch-only。
const ROUTE_INDEX = new Map();
const addRoute = (group, id, route, method) => {
  const key = `${method} ${route}`;
  ROUTE_INDEX.set(key, [...(ROUTE_INDEX.get(key) ?? []), { group, id }]);
};
for (const s of BACKEND_PERMISSION_SPECS)
  for (const p of s.pairs) addRoute('contract51', s.id, p.route, p.method);
for (const s of PREAUTH_SPECS) addRoute('preauth7', s.id, s.route, s.method);
export const P2B_AMBIGUOUS_ROUTES = Object.freeze(
  [...ROUTE_INDEX.entries()].filter(([, v]) => v.length > 1)
    .map(([key, v]) => Object.freeze({
      route: key.slice(key.indexOf(' ') + 1),
      method: key.slice(0, key.indexOf(' ')),
      ids: Object.freeze(v.map(x => x.id)),
    })));
export const P2B_NON_ROUTE_IDS = Object.freeze(
  BACKEND_PERMISSION_SPECS.filter(s => !s.pairs.length).map(s => s.id));

const validId = v => typeof v === 'string' && v.length >= 1 &&
  v.length <= 128 && !/[\s\x00-\x1f\x7f]/.test(v);
const TICKET_RE = /^[A-Za-z0-9_-]{43}$/;
const isPlain = v => v != null && typeof v === 'object' &&
  !Array.isArray(v);

// 单次快照：只取自有可枚举数据属性，访问器条目拒绝。
function snapshotPlain(obj) {
  if (!isPlain(obj)) return null;
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(obj); }
  catch { return null; }
  const copy = {};
  for (const [k, d] of Object.entries(descriptors)) {
    if (!d.enumerable) continue;
    if (!('value' in d)) return null;
    copy[k] = d.value;
  }
  return copy;
}

export function createP2bServerEntry(rawOpts = {}) {
  // batch92:null opts 此前解构抛 TypeError，统一走下方 auth
  // 必注入的明确 fail-closed 错误，不掩盖缺 session 真源。
  const opts92 = rawOpts && typeof rawOpts === 'object'
    && !Array.isArray(rawOpts) ? rawOpts : {};
  const { auth, whitelist, stepUpLedger,
    preauth = null, handlers = {}, accountResolver = null,
    stepUpProofVerifier = null } = opts92;
  let { backendPermission } = opts92;
  // 07后台权限：三真源只认对应构造器品牌。原反例：view 会话 +
  // 鸭子类型 fakePerm 自报 allow（sub/sid/role 对齐）即可绕过
  // 定版白名单/角色/step-up 执行 handler；fakeAuth 同样被接受。
  if (!isServerAuthInstance(auth))
    throw new Error('p2b-entry: 必须注入 createServerAuth 实例（session 真源，伪造 authenticate 拒绝）');
  // 同实例绑定：未注入 backendPermission 时用同一 auth 构造，
  // 预认证签发的会话与 51 authorize 认同一 session 真源；
  // 注入现成实例则无法核其 auth 是否同实例，describe 如实标注，
  // 且 dispatch 前先用本 auth authenticate 再与 authorize 回包
  // sub/sid/role 对账，异实例签的会话在此恒对不上。
  let authBinding = 'constructed-same-instance';
  if (backendPermission != null) {
    if (whitelist !== undefined || stepUpLedger !== undefined)
      throw new Error('p2b-entry: backendPermission 与 whitelist/stepUpLedger 不得同时注入');
    if (!isBackendPermissionInstance(backendPermission))
      throw new Error('p2b-entry: backendPermission 须为 createBackendPermission 实例（伪造 authorize 拒绝）');
    authBinding = 'injected-unverified';
  } else {
    backendPermission = createBackendPermission(
      { auth, whitelist, stepUpLedger });
  }
  if (preauth != null && !isPreauthGateInstance(preauth))
    throw new Error('p2b-entry: preauth 须为 createPreauthGate 实例（或 null，伪造 attempt 拒绝）');
  const handlerSnap = snapshotPlain(handlers);
  if (!handlerSnap)
    throw new Error('p2b-entry: handlers 须为普通对象（访问器条目拒绝）');
  for (const [id, fn] of Object.entries(handlerSnap)) {
    if (!Object.hasOwn(SPEC51_BY_ID, id))
      throw new Error(`p2b-entry: handlers 含 51 外编号 ${id}（预认证/RT095/T/A 不得借业务面扩开）`);
    if (typeof fn !== 'function')
      throw new Error(`p2b-entry: handler ${id} 须为函数`);
  }
  if (accountResolver != null && typeof accountResolver !== 'function')
    throw new Error('p2b-entry: accountResolver 须为函数');
  if (stepUpProofVerifier != null &&
      typeof stepUpProofVerifier !== 'function')
    throw new Error('p2b-entry: stepUpProofVerifier 须为函数');

  const fail = (status, error, extra = {}) => ({
    status, body: { ok: false, error, reason: error, ...extra,
      acceptance: ACCEPTANCE },
  });
  const sessionCopy = s => ({
    sid: s.sid, sub: s.sub, role: s.role,
    createdAt: s.createdAt, expiresAt: s.expiresAt,
    accountIds: Array.isArray(s.accountIds) ? [...s.accountIds] : null,
  });

  // 头单遍扫描：只取 authorization / x-step-up-ticket，大小写
  // 重复冲突拒绝；x-role 等自报头永不读取、不参与判定。
  function pickHeaders(headers) {
    const picked = {};
    try {
      if (headers && typeof headers === 'object' &&
          !Array.isArray(headers)) {
        let count = 0;
        for (const k in headers) {
          if (!Object.prototype.hasOwnProperty.call(headers, k))
            continue;
          if (++count > 512) return null;
          const name = k.toLowerCase();
          if (name !== 'authorization' &&
              name !== 'x-step-up-ticket') continue;
          const v = headers[k];
          if (v == null) continue;
          if (name in picked && picked[name] !== v) return null;
          picked[name] = v;
        }
      }
    } catch { return null; }
    return picked;
  }
  const authHeadersOf = picked => 'authorization' in picked
    ? { authorization: picked.authorization } : {};

  function authenticate(picked) {
    let r;
    try { r = auth.authenticate(authHeadersOf(picked)); }
    catch { return { ok: false, status: 503,
      reason: 'session-store-unavailable' }; }
    if (!r?.ok) return { ok: false,
      status: r?.reason === 'session-store-unavailable' ? 503 : 401,
      reason: r?.reason === 'session-store-unavailable'
        ? 'session-store-unavailable' : 'unauthenticated' };
    // session 单次快照：访问器/getter 翻转整包拒绝，后续判定
    // 只用快照字段，不再回读原对象（wave04 原反例：主体在
    // 校验与签发/回包之间翻转）。
    const s = snapshotPlain(r.session);
    if (!s || !validId(s.sub) || !validId(s.sid) ||
        s.role !== 'edit' ||
        (s.accountIds != null &&
         (!Array.isArray(s.accountIds) || s.accountIds.length > 1000 ||
          s.accountIds.some(a => !validId(a)))))
      return { ok: false, status: 503, reason: 'session-unavailable' };
    return { ok: true, session: { sid: s.sid, sub: s.sub,
      role: s.role, createdAt: s.createdAt, expiresAt: s.expiresAt,
      accountIds: s.accountIds == null ? null : [...s.accountIds] } };
  }

  // ---- 预认证 7 承接：attempt -> 登录类签服务端会话 ----
  async function dispatchPreauth(id, { route, method, body, clientKey }) {
    const spec = PREAUTH_SPEC_BY_ID[id];
    if (!preauth) return fail(501, 'preauth-not-configured', { id });
    let r;
    try {
      r = await preauth.attempt({
        id, route: route ?? spec.route, method: method ?? spec.method,
        clientKey, body,
      });
    } catch { return fail(503, 'preauth-unavailable', { id }); }
    // 回包单次快照+严格形状对账（wave04 原反例）：访问器条目、
    // 未知键（夹带 token/session）、ok 与 allow/status 不一致、
    // purpose 与请求/spec 不符，一律不签会话。只用快照字段。
    const rs = snapshotPlain(r);
    const PREAUTH_RESULT_KEYS = ['ok', 'allow', 'status', 'reason',
      'id', 'purpose', 'subject', 'role', 'ticket', 'expiresAt',
      'expiresInMs', 'nextTicket', 'nextTicketExpiresAt',
      'sessionIssued', 'acceptance', 'pending', 'retryAfterMs'];
    const bodySnap = snapshotPlain(body);
    const wantPurpose = bodySnap && typeof bodySnap.purpose === 'string'
      ? bodySnap.purpose : null;
    if (!rs || typeof rs.ok !== 'boolean' || rs.allow !== rs.ok ||
        rs.id !== id || !Number.isSafeInteger(rs.status) ||
        rs.status < 100 || rs.status > 599 ||
        rs.sessionIssued !== false ||
        Object.keys(rs).some(k => !PREAUTH_RESULT_KEYS.includes(k)) ||
        (rs.ok && rs.status !== (id === 'FN073' ? 202 : 200)) ||
        (rs.ok && (!spec.purposes.includes(rs.purpose) ||
          (wantPurpose !== null && rs.purpose !== wantPurpose))) ||
        (rs.ok && id !== 'FN073' && rs.ticket !== undefined) ||
        (rs.ok && !(id === 'FN074' && rs.purpose === 'forgot') &&
          rs.nextTicket !== undefined))
      return fail(503, 'preauth-invalid-result', { id });
    r = rs;
    if (!r.ok) {
      const status = r.status >= 400 ? r.status : 503;
      return fail(status,
        typeof r.reason === 'string' ? r.reason : 'preauth-denied',
        { id, ...(r.pending ? { pending: r.pending } : {}),
          ...(Number.isFinite(r.retryAfterMs)
            ? { retryAfterMs: r.retryAfterMs } : {}) });
    }
    if (r.subject !== undefined && !auth.isOwnerSubject(r.subject))
      return fail(403, 'owner-required', { id });
    if (id === 'FN073') {
      if (r.status !== 202 || !TICKET_RE.test(r.ticket ?? ''))
        return fail(503, 'preauth-invalid-result', { id });
      return { status: 202, body: { ok: true, id, purpose: 'forgot',
        ticket: r.ticket, expiresAt: r.expiresAt,
        sessionIssued: false, acceptance: ACCEPTANCE } };
    }
    if (!LOGIN_IDS.includes(id)) {
      // FN074/FN075 成功不签会话（验码/重置非登录）。
      if (r.subject !== undefined && !validId(r.subject))
        return fail(503, 'preauth-invalid-result', { id });
      const bodyOut = { ok: true, id, purpose: r.purpose,
        sessionIssued: false, acceptance: ACCEPTANCE };
      if (validId(r.subject)) bodyOut.subject = r.subject;
      if (TICKET_RE.test(r.nextTicket ?? '')) {
        bodyOut.nextTicket = r.nextTicket;
        bodyOut.nextTicketExpiresAt = r.nextTicketExpiresAt;
      } else if (id === 'FN074' && r.purpose === 'forgot')
        return fail(503, 'preauth-invalid-result', { id });
      return { status: 200, body: bodyOut };
    }
    // 登录类：subject/role 只认 gate 校验回包，账户清单只认
    // accountResolver（隔离账号核定）；无 resolver 账户为空
    // 清单（owns-none fail-closed），不默认放行任何账户。
    if (!validId(r.subject) || r.role !== 'edit')
      return fail(503, 'preauth-invalid-result', { id });
    let accountIds = [];
    if (accountResolver) {
      let resolved;
      try {
        resolved = await accountResolver(Object.freeze({
          id, subject: r.subject, role: r.role }));
      } catch { return fail(503, 'account-resolver-unavailable', { id }); }
      const snap = Array.isArray(resolved)
        ? { accountIds: [...resolved] } : snapshotPlain(resolved);
      if (snap && Array.isArray(snap.accountIds))
        snap.accountIds = [...snap.accountIds];
      if (!snap || Object.keys(snap).some(k =>
            !['accountIds', 'subject', 'role'].includes(k)) ||
          (snap.subject !== undefined && snap.subject !== r.subject) ||
          (snap.role !== undefined && snap.role !== r.role) ||
          !Array.isArray(snap.accountIds) ||
          snap.accountIds.length > 1000 ||
          snap.accountIds.some(a => !validId(a)))
        return fail(503, 'account-resolver-invalid-result', { id });
      accountIds = [...new Set(snap.accountIds)];
    }
    let issuedRaw;
    try {
      issuedRaw = auth.createSession(
        { sub: r.subject, role: r.role, accountIds });
    } catch { return fail(503, 'session-issue-unavailable', { id }); }
    // 签发回包快照+session 真源回读对账：issued.session 自报
    // 与 gate 主体/角色/账户不一致、或新 token 回读不到同一
    // 会话，一律吊销后 503，绝不把对不上的 token 交出去。
    const issued = snapshotPlain(issuedRaw);
    const issuedSession = issued ? snapshotPlain(issued.session) : null;
    const sameAccounts = a => Array.isArray(a) &&
      a.length === accountIds.length &&
      [...a].sort().join('\n') === [...accountIds].sort().join('\n');
    if (!issued || typeof issued.token !== 'string' || !issued.token ||
        !issuedSession || !validId(issuedSession.sid) ||
        issuedSession.sub !== r.subject ||
        issuedSession.role !== r.role ||
        !sameAccounts(issuedSession.accountIds)) {
      if (issuedSession && validId(issuedSession.sid)) {
        try { auth.revokeSession(issuedSession.sid); } catch { /* 已拒绝 */ }
      }
      return fail(503, 'session-issue-unavailable', { id });
    }
    const back = authenticate(
      { authorization: `Bearer ${issued.token}` });
    if (!back.ok || back.session.sid !== issuedSession.sid ||
        back.session.sub !== r.subject ||
        back.session.role !== r.role ||
        !sameAccounts(back.session.accountIds)) {
      try { auth.revokeSession(issuedSession.sid); } catch { /* 已拒绝 */ }
      return fail(503, 'session-issue-unavailable', { id });
    }
    return { status: 200, body: { ok: true, id, subject: r.subject,
      role: r.role, token: issued.token,
      session: sessionCopy(back.session), sessionIssued: true,
      acceptance: ACCEPTANCE } };
  }

  // ---- 契约 51 承接：会话真源 -> 白名单/step-up -> handler ----
  async function dispatchContract(id, req) {
    const spec = SPEC51_BY_ID[id];
    const route = req.route ??
      (spec.pairs.length === 1 ? spec.pairs[0].route : null);
    const method = req.method ??
      (spec.pairs.length === 1 ? spec.pairs[0].method : null);
    if (spec.pairs.length &&
        !spec.pairs.some(p => p.route === route && p.method === method))
      return fail(403, 'route-method-mismatch', { id, route, method });
    if (!spec.pairs.length && (route !== null || method !== null))
      return fail(403, 'route-method-mismatch', { id, route, method });
    const picked = pickHeaders(req.headers);
    if (!picked) return fail(400, 'bad-headers', { id });
    const stepUpTicket = req.stepUpTicket ?? picked['x-step-up-ticket'];
    if (req.stepUpTicket !== undefined &&
        picked['x-step-up-ticket'] !== undefined &&
        req.stepUpTicket !== picked['x-step-up-ticket'])
      return fail(400, 'step-up-ticket-mismatch', { id });
    // 身份先核（不消费票）：无会话/吊销/过期在此拒绝。
    const who = authenticate(picked);
    if (!who.ok) return fail(who.status, who.reason, { id });
    // handler 存在性在 authorize 前核：未注册不烧 step-up 票。
    const handler = handlerSnap[id];
    if (typeof handler !== 'function')
      return fail(501, 'handler-not-registered', { id, route, method });
    // body 快照（getter 只读一次、展开上限）；stepUpTicket 只认
    // 头/可信参数，body 夹带拒绝防口径分叉。body.id/role 等
    // 自报字段不参与派发与授权（原样透传 handler 自行处理，
    // STATE07 证据 role 属业务域不在此剥离）。
    let body = req.body;
    if (method === 'GET' && body != null &&
        !(isPlain(body) && Object.keys(body).length === 0))
      return fail(400, 'body-not-allowed', { id });
    if (body == null) body = {};
    if (!isPlain(body)) return fail(400, 'body-must-be-object', { id });
    const snapBody = snapshotExpanded(body,
      { maxNodes: 20000, maxChars: 256 * 1024, maxDepth: 64 });
    if (!snapBody.ok)
      return fail(snapBody.tooLarge ? 413 : 400,
        snapBody.tooLarge ? 'body-too-large' : 'bad-body', { id });
    body = snapBody.value;
    if (Object.hasOwn(body, 'stepUpTicket'))
      return fail(400, 'step-up-ticket-in-body', { id });

    let verdict;
    try {
      verdict = backendPermission.authorize({
        headers: authHeadersOf(picked), id, route, method,
        ...(stepUpTicket !== undefined ? { stepUpTicket } : {}),
      });
    } catch { return fail(503, 'permission-unavailable', { id }); }
    // verdict 单次快照（含 stepUp 子对象）：getter 翻转拒绝。
    verdict = snapshotPlain(verdict);
    if (verdict && verdict.stepUp !== undefined) {
      const su = snapshotPlain(verdict.stepUp);
      if (!su) return fail(503, 'permission-invalid-result', { id });
      verdict = { ...verdict, stepUp: su };
    }
    if (!verdict || typeof verdict.allow !== 'boolean' ||
        !Number.isSafeInteger(verdict.status))
      return fail(503, 'permission-invalid-result', { id });
    if (!verdict.allow)
      return fail(verdict.status >= 400 ? verdict.status : 403,
        typeof verdict.reason === 'string'
          ? verdict.reason : 'forbidden',
        { id, route, method,
          ...(verdict.pending ? { pending: verdict.pending } : {}) });
    // 放行对账：authorize 的主体/会话/角色须与本 auth 会话一致，
    // 异实例/假门面自报 allow 不进 handler。
    if (verdict.status !== 200 || verdict.id !== id ||
        verdict.route !== route || verdict.method !== method ||
        verdict.sub !== who.session.sub ||
        verdict.sid !== who.session.sid ||
        verdict.role !== who.session.role)
      return fail(503, 'permission-invalid-result', { id });

    let result;
    try {
      result = await handler(Object.freeze({
        id, route, method, body,
        query: isPlain(req.query)
          ? (snapshotExpanded(req.query,
              { maxNodes: 1000, maxChars: 8192, maxDepth: 8 }).value
             ?? {})
          : {},
        session: sessionCopy(who.session),
        stepUp: Object.freeze({
          required: verdict.stepUp?.required === true,
          consumed: verdict.stepUp?.consumed === true }),
      }));
    } catch {
      return fail(500, 'handler-error', { id,
        ...(method !== 'GET' && method !== null
          ? { state: 'unknown',
              note: 'handler 异常，落库状态未知，禁止换键重写' }
          : {}) });
    }
    // 中途复核：handler 期间吊销/降级/换账户，结果不透传。
    const recheck = authenticate(picked);
    const acctSet = a => a == null ? null
      : [...a].sort().join('\n');
    if (!recheck.ok || recheck.session.sid !== who.session.sid ||
        recheck.session.sub !== who.session.sub ||
        recheck.session.role !== who.session.role ||
        acctSet(recheck.session.accountIds) !==
          acctSet(who.session.accountIds))
      return fail(recheck.status === 503 ? 503 : 403,
        recheck.status === 503 ? 'session-store-unavailable'
          : 'session-revoked-mid-request',
        { id, ...(method !== 'GET' && method !== null
            ? { state: 'unknown',
                note: '执行期间会话失效，结果未知，禁止换键重写' }
            : {}) });
    if (!isPlain(result))
      return fail(502, 'invalid-result', { id });
    const resultOk = result.ok; // 单次捕获，getter 翻转不改结论
    if (resultOk === false)
      return fail(422, 'business-rejected', { id }); // 拒绝体不透传
    if (expandedTooLarge(result, { maxNodes: 10000,
        maxChars: 8 * 1024 * 1024, maxDepth: 64 }))
      return fail(502, 'result-too-large', { id });
    let clean;
    try {
      clean = JSON.parse(JSON.stringify(stripSensitive(result),
        (k, v) => typeof v === 'bigint' ? String(v) : v));
    } catch { return fail(502, 'invalid-result', { id }); }
    if ('ok' in clean) clean.ok = resultOk;
    return { status: 200, body: { ok: true, id, route, method,
      result: clean, acceptance: ACCEPTANCE } };
  }

  /** 可信派发：id 由宿主路由注册表供给，禁止取自客户端自报。 */
  async function dispatch(id, req = {}) {
    if (typeof id !== 'string' || !id)
      return fail(400, 'invalid-id');
    if (id === 'RT095')
      return fail(403, 'rt095-pending-ruling',
        { id, pending: 'rt095-ruling' });
    if (Object.hasOwn(PREAUTH_SPEC_BY_ID, id))
      return dispatchPreauth(id, req ?? {});
    if (Object.hasOwn(SPEC51_BY_ID, id))
      return dispatchContract(id, req ?? {});
    if (P2B_BLOCKED_IDS.includes(id))
      return fail(403, 'blocked-id', { id, pending: 'external-ruling' });
    return fail(404, 'unknown-id', { id });
  }

  /** HTTP 形态适配：只派发唯一映射路由，碰撞路由 fail-closed。 */
  async function handleHttp({ method, url, headers = {}, body,
    clientKey } = {}) {
    if (typeof method !== 'string' || !['GET', 'POST'].includes(method))
      return fail(405, 'method-not-allowed');
    if (typeof url !== 'string' || url.length > 8192 ||
        /[\x00-\x20\x7f]/.test(url) ||
        /^[a-z][a-z0-9+.-]*:\/\//i.test(url) || url.startsWith('//'))
      return fail(404, 'unknown-route');
    const rawPath = url.split(/[?#]/)[0];
    if (/(^|\/)\.\.?(\/|$)/.test(rawPath) || /%2[ef]/i.test(rawPath) ||
        rawPath.includes('\\'))
      return fail(404, 'unknown-route');
    let path, query;
    try {
      const u = new URL(url, 'http://internal.invalid');
      path = u.pathname;
      const entries = [...u.searchParams.entries()];
      if (new Set(entries.map(([k]) => k)).size !== entries.length)
        return fail(400, 'duplicate-query-key');
      query = Object.fromEntries(entries);
    } catch { return fail(400, 'bad-url'); }
    if (!path.startsWith('/api/') || path.includes('//') ||
        path.split('/').some(s => s === '.' || s === '..'))
      return fail(404, 'unknown-route');
    const hits = ROUTE_INDEX.get(`${method} ${path}`) ?? [];
    if (!hits.length) {
      const otherMethods = [...ROUTE_INDEX.keys()]
        .filter(k => k.endsWith(` ${path}`))
        .map(k => k.slice(0, k.indexOf(' ')));
      return otherMethods.length
        ? fail(405, 'method-not-allowed', { route: path, otherMethods })
        : fail(404, 'unknown-route', { route: path });
    }
    if (hits.length > 1)
      return fail(501, 'ambiguous-route-mapping',
        { route: path, method, ids: hits.map(h => h.id),
          note: '同路由多编号（含 step-up 条），宿主须按业务语义注册 id 后走 dispatch，不按路由猜 id' });
    return dispatch(hits[0].id,
      { route: path, method, headers, body, clientKey, query });
  }

  /** step-up 签票承接：proof 校验通过才签，未注入 verifier 501。 */
  async function issueStepUp(id, { headers, route, method, proof,
    ttlMs } = {}) {
    if (typeof id !== 'string' || !Object.hasOwn(SPEC51_BY_ID, id))
      return fail(id === 'RT095' ? 403 : 404,
        id === 'RT095' ? 'rt095-pending-ruling' : 'unknown-id', { id });
    const spec = SPEC51_BY_ID[id];
    const r = route ?? (spec.pairs.length === 1
      ? spec.pairs[0].route : null);
    const m = method ?? (spec.pairs.length === 1
      ? spec.pairs[0].method : null);
    // 路由先验：错路由不调 verifier，不烧 OTP/proof。
    if (spec.pairs.length &&
        !spec.pairs.some(p => p.route === r && p.method === m))
      return fail(403, 'route-method-mismatch', { id, route: r, method: m });
    if (!spec.pairs.length && (r !== null || m !== null))
      return fail(403, 'route-method-mismatch', { id, route: r, method: m });
    const picked = pickHeaders(headers);
    if (!picked) return fail(400, 'bad-headers', { id });
    const who = authenticate(picked);
    if (!who.ok) return fail(who.status, who.reason, { id });
    if (!stepUpProofVerifier)
      return fail(501, 'step-up-proof-not-configured', { id });
    let proven;
    try {
      proven = await stepUpProofVerifier(Object.freeze({
        id, route: r, method: m, proof,
        purpose: spec.stepUpPurpose ?? `confirm:${id}`,
        session: sessionCopy(who.session) }));
    } catch { return fail(503, 'step-up-proof-unavailable', { id }); }
    if (proven !== true)
      return fail(403, 'step-up-proof-rejected', { id });
    let issued;
    try {
      issued = backendPermission.issueStepUp({
        headers: authHeadersOf(picked), id, route: r, method: m, ttlMs });
    } catch { return fail(503, 'permission-unavailable', { id }); }
    issued = snapshotPlain(issued);
    if (!issued || issued.ok !== true ||
        issued.id !== id || !TICKET_RE.test(issued.ticket ?? ''))
      return fail(
        Number.isSafeInteger(issued?.status) && issued.status >= 400
          ? issued.status : 503,
        typeof issued?.reason === 'string'
          ? issued.reason : 'step-up-issue-unavailable', { id });
    return { status: 200, body: { ok: true, id, ticket: issued.ticket,
      expiresAt: issued.expiresAt, purpose: issued.purpose,
      acceptance: ACCEPTANCE } };
  }

  /** session 真源自查：角色/账户只回服务端会话，不回 token 自报。 */
  function sessionInfo(headers) {
    const picked = pickHeaders(headers);
    if (!picked) return fail(400, 'bad-headers');
    const who = authenticate(picked);
    if (!who.ok) return fail(who.status, who.reason);
    return { status: 200, body: { ok: true,
      session: sessionCopy(who.session), acceptance: ACCEPTANCE } };
  }

  /** 吊销本人会话（登出）：吊销后同 token 立即 401。 */
  function logout(headers) {
    const picked = pickHeaders(headers);
    if (!picked) return fail(400, 'bad-headers');
    const who = authenticate(picked);
    if (!who.ok) return fail(who.status, who.reason);
    let stored = false;
    try { stored = auth.revokeSession(who.session.sid) === true; }
    catch { stored = false; }
    const after = authenticate(picked);
    if (after.ok) return fail(503, 'revoke-unconfirmed');
    return { status: 200, body: { ok: true, revoked: true,
      revokedScope: stored ? 'store' : 'process-tombstone',
      acceptance: ACCEPTANCE } };
  }

  function describe() {
    const handlersConfigured = Object.keys(handlerSnap).sort();
    return {
      counts: P2B58_COUNTS, authBinding,
      preauthConfigured: preauth != null,
      accountResolverConfigured: accountResolver != null,
      stepUpProofConfigured: stepUpProofVerifier != null,
      handlersConfigured,
      handlersMissing: BACKEND_PERMISSION_IDS
        .filter(id => !handlersConfigured.includes(id)),
      ambiguousRoutes: P2B_AMBIGUOUS_ROUTES,
      nonRouteIds: P2B_NON_ROUTE_IDS,
      rt095: 'blocked-pending-ruling',
      acceptance: ACCEPTANCE,
    };
  }

  /** 承接核查：既有 backendAcceptanceReport + 入口层缺口。 */
  function acceptanceReport() {
    const base = backendAcceptanceReport(
      { permission: backendPermission, preauth });
    const d = describe();
    const gaps = [...base.gaps];
    if (d.handlersMissing.length)
      gaps.push('business-handlers-missing:' +
        d.handlersMissing.join(','));
    if (!d.stepUpProofConfigured)
      gaps.push('stepup-proof-verifier-not-configured');
    if (authBinding !== 'constructed-same-instance')
      gaps.push('auth-binding-injected-unverified');
    return { ...base, gaps, structureReady: gaps.length === 0,
      entry: d, signoffDelta: 0, acceptance: ACCEPTANCE };
  }

  return Object.freeze({ dispatch, handleHttp, issueStepUp,
    sessionInfo, logout, describe, acceptanceReport });
}
