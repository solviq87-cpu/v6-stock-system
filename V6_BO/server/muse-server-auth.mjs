// 隔离服务端身份模块（候选，未接生产配置；主工程集成时注入真实会话存储与密钥）。
//
// 设计口径（红方自攻标准）：
// 1. token 只携带 sub/sid/iat/exp，**不携带角色**。角色每次请求从服务端会话记录取，
//    前端自报 role / x-role 头 / body.role 一律不参与授权判定。
// 2. 签名固定 HMAC-SHA256（node:crypto），无 alg 字段、无算法协商，杜绝 alg 混淆；
//    版本前缀 v1 钉死，未知版本拒绝。签名比较用 timingSafeEqual。
// 3. 无默认密钥：secret 缺失或过短直接抛错（fail closed），绝不内置兜底密钥。
// 4. 过期双闸：token exp 与服务端会话 expiresAt 任一过期即拒绝；会话可吊销、
//    可降级角色，下一请求立即生效（token 本身不缓存角色）。
// 5. 权限判定复用前端同一真源 permissionFor（白名单默认拒绝），不另抄一份口径。
// 6. 本模块不写日志、不落存储敏感值；错误只回机器码，不回显 token/密钥/载荷。

import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { normalizeRole, permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { createSessionTrustAuthority } from '../public/nova/muse-wiring-envelope.mjs';
import { isTruthyFlag } from '../public/nova/muse-wiring-state.mjs';

export const TOKEN_VERSION = 'v1';
const MAX_TOKEN_LENGTH = 2048;
const MIN_SECRET_BYTES = 32;
const DEFAULT_MAX_TTL_MS = 12 * 60 * 60 * 1000; // token 最长存活 12 小时
const DEFAULT_CLOCK_SKEW_MS = 60 * 1000;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;

const b64urlEncode = (buf) => Buffer.from(buf).toString('base64url');
const b64urlDecodeStrict = (s) => {
  if (typeof s !== 'string' || !B64URL_RE.test(s)) return null;
  const buf = Buffer.from(s, 'base64url');
  // 往返校验：拒绝非规范编码（如填充/别名字符造成的同义编码）
  if (buf.toString('base64url') !== s) return null;
  return buf;
};

const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const validId = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 128 && !/[\s\x00-\x1f\x7f]/.test(v);

/** 内存会话存储（隔离/测试用）。生产由主工程注入持久化实现，接口相同：
 *  get(sid)->record|null, set(sid,record), delete(sid), entries()->[sid,record][]（可选，prune 用）。
 *  record: { sid, sub, role, createdAt, expiresAt, revoked }，时间均为毫秒 epoch。 */
export function createMemorySessionStore() {
  const map = new Map();
  return {
    get: (sid) => map.get(sid) ?? null,
    set: (sid, record) => { map.set(sid, record); },
    delete: (sid) => { map.delete(sid); },
    entries: () => [...map.entries()],
    size: () => map.size,
  };
}

export function createServerAuth({
  secret,
  sessionStore = createMemorySessionStore(),
  now = () => Date.now(),
  maxTtlMs = DEFAULT_MAX_TTL_MS,
  clockSkewMs = DEFAULT_CLOCK_SKEW_MS,
  maxIssuedSessionsPerSid = 256,
  maxIssuedSids = 10000,
} = {}) {
  if (!Number.isSafeInteger(maxIssuedSessionsPerSid) || maxIssuedSessionsPerSid < 1)
    throw new Error('server-auth: maxIssuedSessionsPerSid 必须为正整数');
  if (!Number.isSafeInteger(maxIssuedSids) || maxIssuedSids < 1)
    throw new Error('server-auth: maxIssuedSids 必须为正整数');
  const secretBuf = typeof secret === 'string' ? Buffer.from(secret, 'utf8')
    : Buffer.isBuffer(secret) ? Buffer.from(secret) : null;
  if (!secretBuf || secretBuf.length < MIN_SECRET_BYTES || secretBuf.every((b) => b === 0) ||
      new Set(secretBuf).size < 16 || /^(..+)\1+$/.test(secretBuf.toString('latin1'))) { // 低熵/周期密钥拒绝
    throw new Error(`server-auth: secret 必须由集成方注入且不少于 ${MIN_SECRET_BYTES} 字节（无默认密钥，fail closed）`);
  }
  if (!sessionStore || typeof sessionStore.get !== 'function' ||
      typeof sessionStore.set !== 'function' || typeof sessionStore.delete !== 'function') {
    throw new Error('server-auth: sessionStore 必须实现 get/set/delete');
  }
  if (!Number.isFinite(maxTtlMs) || maxTtlMs <= 0) throw new Error('server-auth: maxTtlMs 必须为正数');
  if (!Number.isFinite(clockSkewMs) || clockSkewMs < 0 || clockSkewMs > 10 * 60 * 1000)
    throw new Error('server-auth: clockSkewMs 必须为 0..600000 有限数');

  const sign = (payloadB64) =>
    createHmac('sha256', secretBuf).update(`${TOKEN_VERSION}.${payloadB64}`).digest();
  // batch22 P7：吊销内存墓碑（store 落盘失败时本进程 verify/authorize
  // 仍拒绝；跨进程靠 store 记录，集成义务）。账户清单哈希绑入 token
  // 签名载荷，store 篡改加账户/延过期与 token 不符即拒绝。
  const revokedSids = new Map();
  const accountsHash = (accounts) => createHash('sha256')
    .update(JSON.stringify(accounts == null ? null : [...accounts].sort()))
    .digest('hex');

  /** 登录成功后由服务端调用：建会话（角色只存服务端）并签发 token。
   *  role 只接受 edit/view，其余抛错——未知角色不建会话。 */
  function createSession({ sub, role, ttlMs, accountIds } = {}) {
    if (!validId(sub)) throw new Error('server-auth: sub 必须为 1..128 字符无空白字符串');
    const r = normalizeRole(role);
    if (r === 'unknown') throw new Error('server-auth: role 只接受 edit/view');
    const ttl = ttlMs ?? maxTtlMs;
    if (!Number.isFinite(ttl) || ttl <= 0 || ttl > maxTtlMs) {
      throw new Error(`server-auth: ttlMs 必须在 (0, ${maxTtlMs}] 内`);
    }
    // 账户归属（第五轮）：登录时由服务端核定该主体可操作账户清单，
    // 存服务端记录并随会话快照登记；token 不携带，前端改不了。
    let accounts = null;
    if (accountIds != null) {
      if (!Array.isArray(accountIds) || accountIds.length > 1000 ||
          accountIds.some((a) => !validId(a)))
        throw new Error('server-auth: accountIds 必须是合法 id 数组');
      accounts = [...new Set(accountIds)];
    }
    const t = now();
    const sid = randomBytes(24).toString('base64url');
    const record = { sid, sub, role: r, createdAt: t, expiresAt: t + ttl, revoked: false,
      accountIds: accounts };
    try { sessionStore.set(sid, record); }
    catch { throw new Error('server-auth: session store 写入失败，拒绝签发'); }
    // 写后验读：store 静默 no-op/篡改账户/延过期时不得签发
    let back; try { back = sessionStore.get(sid); } catch { back = null; }
    let backOk = false;
    try {
      backOk = !!back && back.sid === sid && back.sub === sub &&
        back.role === r && back.expiresAt === t + ttl &&
        !isTruthyFlag(back.revoked) &&
        accountsHash(back.accountIds ?? null) === accountsHash(accounts);
    } catch { backOk = false; }
    if (!backOk)
      throw new Error('server-auth: session store 写入未落盘或被篡改，拒绝签发');
    const payload = { sub, sid, iat: t, exp: t + ttl, acct: accountsHash(accounts) };
    const payloadB64 = b64urlEncode(JSON.stringify(payload));
    const token = `${TOKEN_VERSION}.${payloadB64}.${b64urlEncode(sign(payloadB64))}`;
    return { token, session: publicSession(record) };
  }

  const sessionAuthority = createSessionTrustAuthority();
  // 已签发会话表有界/弱引用（第六轮）：sid -> WeakRef<session>[]，会话对象
  // 本身不被强引用保留（verifyToken 高频调用不泄漏）；每 sid 与 sid 总数
  // 均有上限，超限淘汰最旧登记（被淘汰会话 authorize fail-closed，
  // verifyToken 可重新签发）。吊销时遍历存活 WeakRef 注销权威快照。
  const issuedSessions = new Map();
  const liveRefs = (sid) => {
    const refs = issuedSessions.get(sid);
    if (!refs) return [];
    const live = refs.filter((r) => r.deref());
    if (live.length) issuedSessions.set(sid, live);
    else issuedSessions.delete(sid);
    return live;
  };
  const revokeIssued = (sid) => {
    for (const ref of issuedSessions.get(sid) ?? []) {
      const sess = ref.deref();
      if (sess) sessionAuthority.revoke(sess);
    }
    issuedSessions.delete(sid);
  };
  const isIssued = (session) =>
    liveRefs(session.sid).some((r) => r.deref() === session);
  // 毒化记录/会话 getter 抛错一律 fail-closed 不 throw（batch21 中风险）
  const safeGet = (obj, key) => { try { return obj?.[key]; } catch { return undefined; } };
  const recordSane = (record, sid, sub) => {
    if (!record || typeof record !== 'object') return false;
    try {
      return !isTruthyFlag(record.revoked) && record.sub === sub &&
        record.sid === sid && normalizeRole(record.role) !== 'unknown' &&
        Number.isFinite(record.expiresAt) && now() < record.expiresAt &&
        (record.accountIds == null || Array.isArray(record.accountIds));
    } catch { return false; }
  };
  function publicSession(record) {
    // revoked 真值单一真源：1/'true'/'yes' 等非布尔真值一律按已吊销判定，
    // 透传归一化布尔，auth 内部与 executor/gate 口径一致。
    const revoked = isTruthyFlag(record.revoked);
    const session = {
      sid: record.sid, sub: record.sub, role: normalizeRole(record.role),
      createdAt: record.createdAt, expiresAt: record.expiresAt, revoked,
      accountIds: Array.isArray(record.accountIds) ? [...record.accountIds] : null,
    };
    if (revoked) return session; // 已吊销不登记权威，gate 必然拒绝
    sessionAuthority.register(session);
    let refs = liveRefs(record.sid);
    refs.push(new WeakRef(session));
    if (refs.length > maxIssuedSessionsPerSid) {
      // batch21 B-H1：被淘汰会话必须同步吊销权威快照，否则淘汰后
      // revokeIssued/setSessionRole 覆盖不到它，executor 仍 verified。
      const evicted = refs.slice(0, refs.length - maxIssuedSessionsPerSid);
      for (const ref of evicted) {
        const old = ref.deref();
        if (old && old !== session) sessionAuthority.revoke(old);
      }
      refs = refs.slice(refs.length - maxIssuedSessionsPerSid);
    }
    issuedSessions.delete(record.sid); // 刷新 FIFO 顺序
    issuedSessions.set(record.sid, refs);
    while (issuedSessions.size > maxIssuedSids) {
      const oldest = issuedSessions.keys().next().value;
      if (oldest === record.sid) break;
      revokeIssued(oldest);
    }
    return session;
  }

  /** 验 token 并回服务端会话。返回 { ok:true, session } 或 { ok:false, reason }。
   *  reason 仅机器码：invalid-token（格式/签名/未知会话/已吊销/主体不一致统一口径，
   *  不给攻击者区分预言机）| token-expired（客户端据此走重新登录）。 */
  function verifyToken(token) {
    const invalid = { ok: false, reason: 'invalid-token' };
    if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) return invalid;
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return invalid;
    const [, payloadB64, sigB64] = parts;
    const sig = b64urlDecodeStrict(sigB64);
    const payloadBuf = b64urlDecodeStrict(payloadB64);
    if (!sig || !payloadBuf) return invalid;
    const expected = sign(payloadB64);
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return invalid;
    let payload;
    try { payload = JSON.parse(payloadBuf.toString('utf8')); } catch { return invalid; }
    if (!isPlainObject(payload)) return invalid;
    const { sub, sid, iat, exp, acct } = payload;
    if (!validId(sub) || !validId(sid)) return invalid;
    if (!Number.isFinite(iat) || !Number.isFinite(exp) || exp <= iat) return invalid;
    if (exp - iat > maxTtlMs) return invalid; // 签发口径之外的超长 token 一律拒绝
    const t = now();
    if (iat > t + clockSkewMs) return invalid; // 签发时间在未来（超出时钟容差）
    if (t >= exp) return { ok: false, reason: 'token-expired' };
    // 角色真源：服务端会话。payload 里即便混入 role 字段也永不读取。
    // store 抛错映射 session-store-unavailable（503），不穿透、不伪装 401/400。
    let record;
    try { record = sessionStore.get(sid); }
    catch { return { ok: false, reason: 'session-store-unavailable', status: 503 }; }
    let recordRevoked, recordSub, recordSid, recordExp, recordRole, recordAccounts;
    try {
      recordRevoked = record?.revoked; recordSub = record?.sub;
      recordSid = record?.sid; recordExp = record?.expiresAt;
      recordRole = record?.role; recordAccounts = record?.accountIds;
    } catch { return invalid; }
    if (revokedSids.has(sid)) return invalid;
    if (!record || isTruthyFlag(recordRevoked)) return invalid;
    if (recordSub !== sub || recordSid !== sid) return invalid;
    if (!Number.isFinite(recordExp) || t >= recordExp) {
      return { ok: false, reason: 'token-expired' };
    }
    if (recordExp > exp + clockSkewMs) return invalid;
    if (normalizeRole(recordRole) === 'unknown') return invalid;
    if (recordAccounts != null && !Array.isArray(recordAccounts)) return invalid;
    if (typeof acct === 'string') {
      let recordHash;
      try { recordHash = accountsHash(recordAccounts ?? null); }
      catch { return invalid; }
      const a = Buffer.from(acct, 'utf8'), b = Buffer.from(recordHash, 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) return invalid;
    }
    try {
      return { ok: true, session: publicSession(
        { ...record, expiresAt: Math.min(recordExp, exp) }) };
    } catch { return invalid; }
  }

  /** 从请求头取 Bearer token 并验证。只认 Authorization: Bearer <token>，
   *  x-role / x-user 等自报头一律忽略。 */
  function authenticate(headers = {}) {
    const raw = headers.authorization ?? headers.Authorization;
    if (typeof raw !== 'string') return { ok: false, reason: 'missing-token' };
    const m = /^Bearer ([A-Za-z0-9._-]+)$/.exec(raw.trim());
    if (!m) return { ok: false, reason: 'invalid-token' };
    return verifyToken(m[1]);
  }

  /** 授权：角色只取服务端会话，claimedRole 参数仅为显式声明「不采信」而保留签名位置，
   *  传入任何值都不影响判定（红方用例覆盖）。 */
  function authorize(session, method, route, _claimedRoleIgnored) {
    // 会话必须为本实例签发且仍有效：伪造 {role:'edit'} 无 sid/记录一律拒绝，
    // 角色以服务端记录为准，不信传入对象的 role 字段。
    const denyAuth = { allow: false, allowed: false, reason: 'unauthenticated' };
    let sid, sub, sessRole, sessExp, sessRevoked, sessAccounts;
    try {
      sid = session?.sid; sub = session?.sub; sessRole = session?.role;
      sessExp = session?.expiresAt; sessRevoked = session?.revoked;
      sessAccounts = session?.accountIds;
    } catch { return denyAuth; }
    if (!session || typeof sid !== 'string' || revokedSids.has(sid) ||
        !isIssued(session)) {
      return denyAuth;
    }
    // batch21 B-H1：authorize 与 executor gate 口径一致——会话快照已
    // 吊销/过期/角色篡改/账户篡改时 authorize 不得 allow（过期记录同）。
    if (isTruthyFlag(sessRevoked) || !Number.isFinite(sessExp) ||
        now() >= sessExp) return denyAuth;
    let record = null;
    try { record = sessionStore.get(sid); }
    catch { return { allow: false, allowed: false, reason: 'session-store-unavailable' }; }
    if (!recordSane(record, sid, sub)) return denyAuth;
    let recordRole, recordAccounts;
    try { recordRole = record.role; recordAccounts = record.accountIds; }
    catch { return denyAuth; }
    if (normalizeRole(sessRole) !== normalizeRole(recordRole)) return denyAuth;
    const normAccounts = (a) => a == null ? null
      : Array.isArray(a) ? [...new Set(a)].sort() : 'invalid';
    if (JSON.stringify(normAccounts(sessAccounts)) !==
        JSON.stringify(normAccounts(recordAccounts))) return denyAuth;
    // 权威快照复核（淘汰/吊销/降级后 gate 拒绝，authorize 同步拒绝）
    const g = sessionAuthority.gate({ session, now: now() });
    if (!g.ok) return denyAuth;
    return permissionFor(recordRole, method, route);
  }

  function authenticateAndAuthorize({ headers, method, route, claimedRole } = {}) {
    const auth = authenticate(headers);
    if (!auth.ok) {
      const status = auth.reason === 'session-store-unavailable' ? 503 : 401;
      return { ok: false, status, reason: auth.reason, session: null };
    }
    const perm = authorize(auth.session, method, route, claimedRole);
    if (!perm.allow) {
      const status = perm.reason === 'session-store-unavailable' ? 503 : 403;
      return { ok: false, status, reason: perm.reason, session: auth.session };
    }
    return { ok: true, status: 200, reason: null, session: auth.session };
  }

  function revokeSession(sid) {
    // 无论记录是否存在/毒化，先吊销全部已签发快照（batch21 B-H1）
    // batch22 P7：先落内存墓碑，store 写失败 verify 也不复活
    if (typeof sid === 'string' && sid) revokedSids.set(sid, now());
    revokeIssued(sid);
    let record;
    try { record = sessionStore.get(sid); } catch { return false; }
    if (!record) return false;
    try { sessionStore.set(sid, { ...record, revoked: true }); }
    catch { return false; }
    let back; try { back = sessionStore.get(sid); } catch { return false; }
    try { return !!back && isTruthyFlag(back.revoked); } catch { return false; }
  }

  /** 服务端调整角色（如降级 edit->view）：下一请求立即按新角色判定。 */
  function setSessionRole(sid, role) {
    const r = normalizeRole(role);
    if (r === 'unknown') throw new Error('server-auth: role 只接受 edit/view');
    let record;
    try { record = sessionStore.get(sid); } catch { return false; }
    try { if (!record || isTruthyFlag(record.revoked)) return false; }
    catch { return false; }
    try { sessionStore.set(sid, { ...record, role: r }); }
    catch {
      // 降级落盘失败：墓碑吊销整会话 fail-closed，不以旧角色继续放行
      if (typeof sid === 'string' && sid) revokedSids.set(sid, now());
      revokeIssued(sid);
      return false;
    }
    // 角色变更同步失效全部已签发快照（含曾被淘汰者已在淘汰时吊销）
    revokeIssued(sid);
    let back; try { back = sessionStore.get(sid); } catch { return false; }
    try { return !!back && normalizeRole(back.role) === r; } catch { return false; }
  }

  function pruneExpired() {
    if (typeof sessionStore.entries !== 'function') return 0;
    const t = now();
    let removed = 0;
    let entries;
    try { entries = sessionStore.entries(); } catch { return 0; }
    for (const [sid, record] of entries) {
      let exp; try { exp = record?.expiresAt; } catch { exp = undefined; }
      if (!record || !Number.isFinite(exp) || t >= exp) {
        try { sessionStore.delete(sid); } catch { continue; }
        removed++;
        revokeIssued(sid);
      }
    }
    for (const [sid, at] of revokedSids)
      if (t - at > maxTtlMs + clockSkewMs) revokedSids.delete(sid);
    // 顺带清理已回收的 WeakRef 登记，issuedSessions 不随调用次数增长
    for (const sid of [...issuedSessions.keys()]) liveRefs(sid);
    return removed;
  }

  return {
    createSession, verifyToken, authenticate, authorize,
    authenticateAndAuthorize, revokeSession, setSessionRole, pruneExpired,
    sessionAuthority,
  };
}
