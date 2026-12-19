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
const SERVER_AUTH_BRAND = new WeakSet();

/** 身份真源品牌校验：只认本模块 createServerAuth 产物，
 * 鸭子类型伪造 authenticate 自报 edit 会话不算服务端真源。 */
export function isServerAuthInstance(value) {
  return !!value && typeof value === 'object' &&
    SERVER_AUTH_BRAND.has(value);
}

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

export function createServerAuth(rawOpts = {}) {
  const {
  secret,
  sessionStore = createMemorySessionStore(),
  now = () => Date.now(),
  maxTtlMs = DEFAULT_MAX_TTL_MS,
  clockSkewMs = DEFAULT_CLOCK_SKEW_MS,
  maxIssuedSessionsPerSid = 256,
  maxIssuedSids = 10000,
  } = rawOpts ?? {};
  // batch93：配置域上限——maxTtlMs 此前可配 1e15 使会话
  // 近乎永不过期（实测 31688 年），12 小时为硬上限不可放大；
  // now 非函数此前构造期放行、签发期才以 store 篡改误报。
  if (typeof now !== 'function')
    throw new Error('server-auth: now 必须为函数');
  if (!Number.isSafeInteger(maxIssuedSessionsPerSid) ||
      maxIssuedSessionsPerSid < 1 || maxIssuedSessionsPerSid > 100000)
    throw new Error('server-auth: maxIssuedSessionsPerSid 必须为 1..100000 整数');
  if (!Number.isSafeInteger(maxIssuedSids) ||
      maxIssuedSids < 1 || maxIssuedSids > 1000000)
    throw new Error('server-auth: maxIssuedSids 必须为 1..1000000 整数');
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
  if (!Number.isFinite(maxTtlMs) || maxTtlMs <= 0 ||
      maxTtlMs > DEFAULT_MAX_TTL_MS)
    throw new Error(`server-auth: maxTtlMs 必须在 (0, ${DEFAULT_MAX_TTL_MS}] 内（12 小时硬上限）`);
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
  // batch23b M1：会话 store 记录 MAC（secret 派生，域分离），
  // create/setRole/revoke 写入时更新；verify/authorize 单次快照
  // 读取全部字段后验 MAC，防 role view->edit 篡改、revoked 翻
  // false 重启复活、flipping getter 二读扩张。无 MAC 旧记录
  // fail-closed 拒绝（升级后旧会话须重新登录，残余登记）。
  const recordMac = (snap) => createHmac('sha256', secretBuf)
    .update('session-record-v1\n' + JSON.stringify({
      sid: snap.sid, sub: snap.sub, role: snap.role,
      createdAt: snap.createdAt, expiresAt: snap.expiresAt,
      revoked: snap.revoked === true,
      accountIds: snap.accountIds == null ? null : [...snap.accountIds],
    })).digest('hex');
  const withMac = (snap) => ({ ...snap, revoked: snap.revoked === true,
    accountIds: snap.accountIds == null ? null : [...snap.accountIds],
    mac: recordMac(snap) });
  // 单次快照：每字段只读一次（getter 翻转不扩张），形状/MAC 不符 null
  const snapshotRecord = (record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record))
      return null;
    let snap;
    try {
      const accountIds = record.accountIds;
      snap = {
        sid: record.sid, sub: record.sub, role: record.role,
        createdAt: record.createdAt, expiresAt: record.expiresAt,
        revoked: isTruthyFlag(record.revoked),
        // batch25b：先查长度再展开，稀疏大数组不先展开致 DoS
        accountIds: accountIds == null ? null
          : Array.isArray(accountIds)
            ? (accountIds.length > 1000 ? 'invalid' : [...accountIds])
            : 'invalid',
        mac: record.mac,
      };
    } catch { return null; }
    if (!validId(snap.sid) || !validId(snap.sub)) return null;
    if (normalizeRole(snap.role) === 'unknown') return null;
    if (!Number.isFinite(snap.createdAt) || !Number.isFinite(snap.expiresAt))
      return null;
    if (snap.accountIds === 'invalid' ||
        (snap.accountIds != null &&
         (snap.accountIds.length > 1000 ||
          snap.accountIds.some((a) => !validId(a))))) return null;
    if (typeof snap.mac !== 'string' || !/^[0-9a-f]{64}$/.test(snap.mac))
      return null;
    const expected = Buffer.from(recordMac(snap), 'utf8');
    const given = Buffer.from(snap.mac, 'utf8');
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return null;
    return snap;
  };

  /** 登录成功后由服务端调用：建会话（角色只存服务端）并签发 token。
   *  role 只接受 edit/view，其余抛错——未知角色不建会话。 */
  function createSession(rawArgs = {}) {
    const { sub, role, ttlMs, accountIds } = rawArgs ?? {};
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
    const record = withMac({ sid, sub, role: r, createdAt: t,
      expiresAt: t + ttl, revoked: false, accountIds: accounts });
    try { sessionStore.set(sid, record); }
    catch { throw new Error('server-auth: session store 写入失败，拒绝签发'); }
    // 写后验读：store 静默 no-op/篡改账户/延过期时不得签发
    let back; try { back = sessionStore.get(sid); } catch { back = null; }
    const backSnap = snapshotRecord(back);
    const backOk = !!backSnap && backSnap.sid === sid &&
      backSnap.sub === sub && backSnap.role === r &&
      backSnap.expiresAt === t + ttl && !backSnap.revoked &&
      accountsHash(backSnap.accountIds) === accountsHash(accounts);
    if (!backOk)
      throw new Error('server-auth: session store 写入未落盘或被篡改，拒绝签发');
    const payload = { sub, sid, iat: t, exp: t + ttl, acct: accountsHash(accounts) };
    const payloadB64 = b64urlEncode(JSON.stringify(payload));
    const token = `${TOKEN_VERSION}.${payloadB64}.${b64urlEncode(sign(payloadB64))}`;
    return { token, session: publicSession(record) };
  }

  const sessionAuthority = createSessionTrustAuthority();
  // 已签发会话表弱引用：sid -> Set<WeakRef<session>>，会话对象本身不被
  // 强引用保留；吊销时遍历存活 WeakRef 注销权威快照。
  // batch26b：isIssued 改 WeakMap O(1) 查询——旧实现每次 verify/authorize
  // 全量 filter 该 sid 全部 WeakRef，高频请求二次方耗时（实测 20k 次
  // verify 43s、每 1000 次 authenticateAndAuthorize 耗时线性增长），
  // 持合法 token 即可拖垮进程。死引用只在集合超阈值时摊销压缩。
  const issuedSessions = new Map();
  const issuedBySession = new WeakMap(); // session -> sid（签发时钉死）
  let lastSidSweep = 0;
  // entry: { refs:Set<WeakRef>, compactedAt:number }——压缩按倍增
  // 摊销：集合涨到上次压缩后规模 2 倍才再全扫，避免超阈值后每
  // 请求 O(n)（死引用未被 GC 时集合只涨不缩）。
  const compactRefs = (sid, { revokeExpired = false, keep = null } = {}) => {
    const entry = issuedSessions.get(sid);
    if (!entry) return 0;
    const { refs } = entry;
    const t = now();
    for (const ref of [...refs]) {
      const sess = ref.deref();
      if (!sess) { refs.delete(ref); continue; }
      if (revokeExpired && sess !== keep) {
        let exp; try { exp = sess.expiresAt; } catch { exp = NaN; }
        if (!Number.isFinite(exp) || t >= exp) {
          sessionAuthority.revoke(sess);
          refs.delete(ref);
        }
      }
    }
    entry.compactedAt = refs.size;
    if (refs.size === 0) issuedSessions.delete(sid);
    return refs.size;
  };
  const revokeIssued = (sid) => {
    for (const ref of issuedSessions.get(sid)?.refs ?? []) {
      const sess = ref.deref();
      if (sess) sessionAuthority.revoke(sess);
    }
    issuedSessions.delete(sid);
  };
  const isIssued = (session, sid) =>
    issuedBySession.get(session) === sid;
  // 毒化记录/会话 getter 抛错一律 fail-closed 不 throw（batch21 中风险）
  const safeGet = (obj, key) => { try { return obj?.[key]; } catch { return undefined; } };
  const recordSane = (record, sid, sub) => {
    const snap = snapshotRecord(record);
    return !!snap && !snap.revoked && snap.sub === sub &&
      snap.sid === sid && now() < snap.expiresAt;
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
    issuedBySession.set(session, record.sid);
    let entry = issuedSessions.get(record.sid);
    if (!entry) {
      entry = { refs: new Set(), compactedAt: 0 };
      issuedSessions.set(record.sid, entry);
    }
    entry.refs.add(new WeakRef(session));
    // batch23b M5：淘汰不误杀存活/在途会话——只回收已过期快照，
    // 存活会话超上限保留登记（软上限）。batch26b：压缩倍增摊销，
    // 不再每请求 O(n)。
    if (entry.refs.size > Math.max(1024, maxIssuedSessionsPerSid * 8,
        entry.compactedAt * 2))
      compactRefs(record.sid, { revokeExpired: true, keep: session });
    if (issuedSessions.size > maxIssuedSids &&
        (lastSidSweep === 0 || issuedSessions.size - lastSidSweep >= 1024)) {
      // 只回收无存活登记的 sid；全存活时软超限不误杀（摊销扫描）
      lastSidSweep = issuedSessions.size;
      for (const sid of [...issuedSessions.keys()]) {
        if (issuedSessions.size <= maxIssuedSids) break;
        if (sid !== record.sid) compactRefs(sid);
      }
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
    if (revokedSids.has(sid)) return invalid;
    // batch23b M1：单次快照+MAC 验真后全部判定只用快照
    const snap = snapshotRecord(record);
    if (!snap || snap.revoked) return invalid;
    if (snap.sub !== sub || snap.sid !== sid) return invalid;
    if (t >= snap.expiresAt) return { ok: false, reason: 'token-expired' };
    if (snap.expiresAt > exp + clockSkewMs) return invalid;
    // batch25b：acct 必带且为 64 位十六进制，缺失不跳过账户绑定
    if (typeof acct !== 'string' || !/^[0-9a-f]{64}$/.test(acct)) return invalid;
    {
      const recordHash = accountsHash(snap.accountIds);
      const a = Buffer.from(acct, 'utf8'), b = Buffer.from(recordHash, 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) return invalid;
    }
    try {
      return { ok: true, session: publicSession(
        { ...snap, expiresAt: Math.min(snap.expiresAt, exp) }) };
    } catch { return invalid; }
  }

  /** 从请求头取 Bearer token 并验证。只认 Authorization: Bearer <token>，
   *  x-role / x-user 等自报头一律忽略。 */
  function authenticate(headers = {}) {
    let raw;
    try {
      // batch27b：Authorization 头名大小写不敏感全扫描——旧口径只认
      // authorization/Authorization 两种拼写，AUTHORIZATION 等变体
      // 被本层忽略而代理/适配层认账时身份口径分叉；任一拼写重复且
      // 值冲突一律拒绝（batch26b 口径扩展到全部大小写变体）。
      const vals = [];
      // batch28b：单遍枚举限条数、只读 authorization 值——旧口径
      // Object.entries 物化全表，无关头 getter 全触发，超大头放大。
      if (headers && typeof headers === 'object') {
        let count = 0;
        for (const k in headers) {
          if (!Object.prototype.hasOwnProperty.call(headers, k)) continue;
          if (++count > 512) return { ok: false, reason: 'invalid-token' };
          if (k.toLowerCase() !== 'authorization') continue;
          const v = headers[k];
          if (v != null) vals.push(v);
        }
      }
      if (vals.some((v) => v !== vals[0]))
        return { ok: false, reason: 'invalid-token' };
      raw = vals[0];
    } catch { return { ok: false, reason: 'invalid-token' }; } // batch25b 毒化 getter fail-closed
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
        !isIssued(session, sid)) {
      return denyAuth;
    }
    // batch21 B-H1：authorize 与 executor gate 口径一致——会话快照已
    // 吊销/过期/角色篡改/账户篡改时 authorize 不得 allow（过期记录同）。
    if (isTruthyFlag(sessRevoked) || !Number.isFinite(sessExp) ||
        now() >= sessExp) return denyAuth;
    let record = null;
    try { record = sessionStore.get(sid); }
    catch { return { allow: false, allowed: false, reason: 'session-store-unavailable' }; }
    const snap = snapshotRecord(record);
    if (!snap || snap.revoked || snap.sub !== sub || snap.sid !== sid ||
        now() >= snap.expiresAt) return denyAuth;
    const recordRole = snap.role, recordAccounts = snap.accountIds;
    if (normalizeRole(sessRole) !== normalizeRole(recordRole)) return denyAuth;
    const normAccounts = (a) => a == null ? null
      : Array.isArray(a) && a.length <= 1000 ? [...new Set(a)].sort() : 'invalid';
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
    if (validId(sid)) revokedSids.set(sid, now()); // batch24b：墓碑只记合法 sid，任意长串不撑内存（签发/验签同口径 validId）
    revokeIssued(sid);
    let record;
    try { record = sessionStore.get(sid); } catch { return false; }
    const snap = snapshotRecord(record);
    if (!snap) return false; // 无 MAC/篡改记录：墓碑已落，fail-closed
    if (snap.sid !== sid) return false;
    try { sessionStore.set(sid, withMac({ ...snap, revoked: true })); }
    catch { return false; }
    let back; try { back = sessionStore.get(sid); } catch { return false; }
    const backSnap = snapshotRecord(back);
    return !!backSnap && backSnap.revoked && backSnap.sid === sid;
  }

  /** 服务端调整角色（如降级 edit->view）：下一请求立即按新角色判定。 */
  function setSessionRole(sid, role) {
    const r = normalizeRole(role);
    if (r === 'unknown') throw new Error('server-auth: role 只接受 edit/view');
    const tombstone = () => {
      if (validId(sid)) revokedSids.set(sid, now()); // batch24b：墓碑只记合法 sid，任意长串不撑内存（签发/验签同口径 validId）
      revokeIssued(sid);
    };
    if (typeof sid === 'string' && revokedSids.has(sid)) return false;
    let record;
    try { record = sessionStore.get(sid); } catch { tombstone(); return false; }
    const snap = snapshotRecord(record);
    if (!snap || snap.revoked || snap.sid !== sid) {
      // 无 MAC/篡改记录不升级不续用，墓碑 fail-closed
      if (snap?.revoked) return false;
      tombstone();
      return false;
    }
    try { sessionStore.set(sid, withMac({ ...snap, role: r })); }
    catch {
      // 降级落盘失败：墓碑吊销整会话 fail-closed，不以旧角色继续放行
      tombstone();
      return false;
    }
    // 角色变更同步失效全部已签发快照
    revokeIssued(sid);
    let back; try { back = sessionStore.get(sid); } catch { back = null; }
    const backSnap = snapshotRecord(back);
    if (!backSnap || backSnap.role !== r || backSnap.sid !== sid) {
      // batch23b M2：静默 no-op/写坏验读失败同样墓碑，不以旧角色放行
      tombstone();
      return false;
    }
    return true;
  }

  function pruneExpired() {
    if (typeof sessionStore.entries !== 'function') return 0;
    const t = now();
    let removed = 0;
    let entries;
    try { entries = sessionStore.entries(); } catch { return 0; }
    if (!entries || typeof entries[Symbol.iterator] !== 'function') return 0;
    try {
    for (const [sid, record] of entries) {
      let exp; try { exp = record?.expiresAt; } catch { exp = undefined; }
      if (!record || !Number.isFinite(exp) || t >= exp) {
        try { sessionStore.delete(sid); } catch { continue; }
        removed++;
        revokeIssued(sid);
      }
    }
    } catch { /* batch25b：迭代器中途抛错降级返回已清理数，不抛穿 */ }
    for (const [sid, at] of revokedSids)
      if (t - at > maxTtlMs + clockSkewMs) revokedSids.delete(sid);
    // 顺带清理已回收的 WeakRef 登记，issuedSessions 不随调用次数增长
    for (const sid of [...issuedSessions.keys()]) compactRefs(sid);
    return removed;
  }

  const instance = Object.freeze({
    createSession, verifyToken, authenticate, authorize,
    authenticateAndAuthorize, revokeSession, setSessionRole, pruneExpired,
    sessionAuthority,
  });
  SERVER_AUTH_BRAND.add(instance);
  return instance;
}
