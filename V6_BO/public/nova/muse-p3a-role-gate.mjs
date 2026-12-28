import { retiredOwnerItem } from './muse-wiring-permissions.mjs';
// P3-A 隔离环 role 入口门 + 串项声明守卫（红队高，2026-12-19）。
// 此前 role 门只在 hub 异步入口：直调各隔离环（runP3aIdem /
// runLockWriteLoop / runQueryIsolated 默认 edit 等）无角色即内部
// 自建 edit 会话拿到 done/ok 证据，hub 门可被直调绕过；hub 同步
// 串项守卫只看顶层与 result/session/opts 一层，data/深层嵌套/
// 别名键（ID/caseId/userRole）/原型链继承声明/数组·函数型 opts
// 均可藏串项 id 或非 edit role 静默通过。本模块为唯一声明判定：
// 隔离环入口与 hub 共用同一口径，不再各写一份漂移。
// 口径：id/role 声明只经属性描述符读取（含原型链，永不触发
// getter 防翻转 TOCTOU、永不 String() 强转）；包装键递归展开
// （result/session/opts/data/payload/context/ctx/meta/auth/user/
// principal/envelope/claim/claims/actor/identity/request/headers），
// 包装为数组/函数/访问器/标量即拒绝；声明别名键与正名同判；
// 任一 id 声明与派发编号不符、任一 role 声明非严格 'edit'、
// requireRole 时无任一 edit 声明，一律 fail-closed 零调用。
// role 仍为调用方自报、非服务端会话验证，证据须标 self-asserted，
// 本门只防「无角色/异角色/串项拿到隔离证据」，不冒充授权真源。
// 326 波次17（C5b sensitive15 定性，2026-12-19）：声明键归一化
// 同判（ROLE/rOlE/user_role/' role'/Id 等变体此前可藏异角色/串项
// 静默通过，实测复现后修复）；敏感/身份键只报规范键名、永不回显
// 值；C5b 15 条身份/落库定性单列于本文件末尾，全部待裁决、
// 不转完整、不计签收（见 docs/validation/
// fayo-326-wave17-sensitive-20261219.md）。
import { payloadRejection } from './muse-wiring-state.mjs';

const WRAPPER_KEYS = ['result', 'session', 'opts', 'data', 'payload',
  'context', 'ctx', 'meta', 'auth', 'user', 'principal', 'envelope',
  'claim', 'claims', 'actor', 'identity', 'request', 'headers'];
const ID_KEYS = ['id', 'ID', 'caseId', 'itemId', 'taskId', 'fdId',
  'entryId'];
const ROLE_KEYS = ['role', 'Role', 'userRole', 'actorRole',
  'permissionRole', 'x-role'];
// 敏感键（规范名）：出现即登记键名供证据标注，值永不进结果/日志。
const SENSITIVE_KEYS = ['password', 'passwd', 'pwd', 'currentLock',
  'newLock', 'token', 'accessToken', 'refreshToken', 'idToken',
  'secret', 'clientSecret', 'apiKey', 'authorization', 'cookie',
  'setCookie', 'sessionId', 'authCode', 'otp', 'verificationCode',
  'verifyCode', 'privateKey', 'credential', 'credentials',
  'shareCode'];
// 身份键：自报身份不等于服务端会话验证，登记但不采信。
const IDENTITY_KEYS = ['userId', 'actorId', 'uid', 'accountId',
  'ownerId'];
const MAX_DEPTH = 8;
const MAX_NODES = 200;

// 键名归一：去首尾空白、小写、去 -/_/空白分隔符。Symbol 键以
// description 归一（Symbol('role') 同为隐藏声明）；无 description
// 的 Symbol 不匹配任何类别。
const normalizeKey = (k) => {
  const s = typeof k === 'symbol' ? (k.description ?? '')
    : typeof k === 'string' ? k : '';
  return s.trim().toLowerCase().replace(/[-_\s]+/g, '');
};
const normSet = (keys) => new Set(keys.map(normalizeKey));
const WRAPPER_NORM = normSet(WRAPPER_KEYS);
const ID_NORM = normSet(ID_KEYS);
const ROLE_NORM = normSet(ROLE_KEYS);
const SENSITIVE_NORM = normSet(SENSITIVE_KEYS);
const IDENTITY_NORM = normSet(IDENTITY_KEYS);

// 枚举单个容器节点（含原型链，止于 Object.prototype）上全部
// 声明类键的描述符值，按归一类别分组。永不读 obj[key]，getter
// 不触发；任一声明类键为访问器、或枚举抛错（Proxy 等），标
// accessor 由调用方 fail-closed。非声明键不读值、不触发访问器。
function nodeClaims(obj) {
  const out = { accessorCats: [], ids: [], roles: [], wrappers: [],
    sensitive: [], identity: [] };
  let cur = obj;
  while (cur && cur !== Object.prototype) {
    let keys;
    try { keys = Reflect.ownKeys(cur); }
    catch { out.accessorCats.push('enumerate'); return out; }
    for (const k of keys) {
      const n = normalizeKey(k);
      const cat = ID_NORM.has(n) ? 'ids'
        : ROLE_NORM.has(n) ? 'roles'
        : WRAPPER_NORM.has(n) ? 'wrappers'
        : SENSITIVE_NORM.has(n) ? 'sensitive'
        : IDENTITY_NORM.has(n) ? 'identity' : null;
      if (!cat) continue;
      // Symbol 声明键是隐藏声明：不得满足 id/role/包装判定，
      // 一律按访问器拒绝；敏感/身份 Symbol 键只记规范键名。
      if (typeof k === 'symbol'
          && cat !== 'sensitive' && cat !== 'identity') {
        out.accessorCats.push(cat); return out;
      }
      let d;
      try { d = Object.getOwnPropertyDescriptor(cur, k); }
      catch { out.accessorCats.push(cat); return out; }
      if (!d || !('value' in d)) { out.accessorCats.push(cat); return out; }
      if (cat === 'sensitive' || cat === 'identity')
        out[cat].push(n); // 只记规范键名，值不入结果
      else out[cat].push(d.value);
    }
    try { cur = Object.getPrototypeOf(cur); }
    catch { out.accessorCats.push('enumerate'); return out; }
  }
  return out;
}

// 单个自有属性描述符值（供 hub 读 opts.payloadByRoute 等配置键，
// 防 getter 翻转在守卫与消费之间换值）。访问器/缺失返回 undefined
// 并以 present/accessor 区分。
export function ownClaimValue(obj, key) {
  if (!obj || typeof obj !== 'object') return { present: false };
  let d;
  try { d = Object.getOwnPropertyDescriptor(obj, key); }
  catch { return { present: true, accessor: true }; }
  if (!d) return { present: false };
  if (!('value' in d)) return { present: true, accessor: true };
  return { present: true, value: d.value };
}

const isContainer = (v) => !!v && typeof v === 'object'
  && !Array.isArray(v);

/**
 * 校验 payload/opts 中的全部 id/role 声明。
 * id: 派发编号（大写归一后）；为 null 时任一 id 声明即串项拒绝
 * （汇总入口无单条编号，不得夹带单条声明）。
 * requireRole: true 时须有显式 edit 声明（隔离环/异步入口）；
 * false 时仅拒已知串项/非 edit，缺失标 role:'unknown'（同步贴标）。
 * opts 可为字符串（视为 role 声明）。
 * 返回 { ok, role:'edit'|'unknown', reason?,
 *   sensitiveKeysPresent:[规范键名], identityKeysPresent:[规范键名],
 *   identityVerified:false, identitySource }。敏感/身份键在通用门
 * 只登记不拒绝（兼容既有调用方），值永不回显；C5b 严格门另行
 * 拒绝（sensitive15Gate）。identityVerified 恒 false：自报 role/
 * 身份键不是服务端会话验证。
 */
export function checkP3aClaims(input = {}) {
  // batch94: null 入参此前解构 TypeError 掩盖 fail-closed 拒绝。
  let { payload, opts, id = null,
    requireRole = true, ignoreRole = false } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  const reject = (reason) => ({ ok: false, role: 'unknown', reason });
  if (retiredOwnerItem(id)) return {...reject('原共享条件已撤销，零调用，不计通过'),state:'retired',identityVerified:false};
  if (typeof opts === 'string') opts = { role: opts };
  for (const [v, where] of [[payload, 'payload'], [opts, 'opts']]) {
    if (v == null) continue;
    if (!isContainer(v))
      return reject(`${where} 为数组/函数/标量，串项/角色无法核验，拒绝`);
  }
  // 判定真源：拒绝信封载荷不进声明判定放行（与 dispatch 真源门同口径）
  if (payload != null && payloadRejection(payload))
    return reject('载荷被判定真源拒绝，串项守卫不放行');
  const queue = [];
  if (payload != null) queue.push([payload, 'payload', 0]);
  if (opts != null) queue.push([opts, 'opts', 0]);
  const seen = new Set();
  const sensitiveKeys = new Set();
  const identityKeys = new Set();
  let sawEdit = false;
  let nodes = 0;
  const evidence = () => ({
    sensitiveKeysPresent: [...sensitiveKeys].sort(),
    identityKeysPresent: [...identityKeys].sort(),
    identityVerified: false,
    identitySource: sawEdit ? 'self-asserted-role' : 'unknown',
  });
  const rejectE = (reason) => ({ ...reject(reason), ...evidence() });
  while (queue.length) {
    const [obj, where, depth] = queue.shift();
    if (seen.has(obj)) continue;
    seen.add(obj);
    if (++nodes > MAX_NODES || depth > MAX_DEPTH)
      return rejectE('声明容器嵌套/节点超上限，无法核验，拒绝');
    const c = nodeClaims(obj);
    for (const n of c.sensitive) sensitiveKeys.add(n);
    for (const n of c.identity) identityKeys.add(n);
    if (c.accessorCats.some((cat) => cat !== 'roles' || !ignoreRole))
      return rejectE(`${where} 含访问器声明/不可枚举容器，拒绝`);
    for (const v of c.ids) {
      if (typeof v !== 'string' || id == null
          || v.trim().toUpperCase() !== id)
        return rejectE(
          `${where} 的 id 声明与派发编号不一致或非字符串，串项拒绝`);
    }
    if (!ignoreRole) for (const v of c.roles) {
      if (v !== 'edit')
        return rejectE(
          `${where} 的 role 声明非 edit（或非字符串），零调用拒绝`);
      sawEdit = true;
    }
    for (const v of c.wrappers) {
      if (v == null) continue;
      if (!isContainer(v))
        return rejectE(
          `声明容器 ${where} 内包装键为数组/函数/标量，拒绝`);
      queue.push([v, where, depth + 1]);
    }
  }
  if (requireRole && !sawEdit)
    return rejectE('缺失 edit 角色声明，fail-closed 零调用拒绝');
  return { ok: true, role: sawEdit ? 'edit' : 'unknown',
    ...evidence() };
}

// 隔离环直调入口门：opts 须显式 edit（字符串 opts 视为 role），
// 且 opts 内 id 声明须与本条编号一致。id 大小写/空白归一后比对。
export function p3aRoleGate(opts, id) {
  const upper = typeof id === 'string' ? id.trim().toUpperCase() : null;
  return checkP3aClaims({ opts, id: upper, requireRole: true });
}

// ---- C5b sensitive15 身份/落库定性（326 波次17，待裁决）----
// 编号与 muse-p3a58-sensitive-isolated 的 P3A58_SENSITIVE15_IDS
// 同集（本文件被其 import，不能反向 import 防循环；专项测试逐条
// 对账防漂移）。定性只描述现有隔离实现（actor 作用域内存仓、
// 指纹/摘要、CAS）的身份范围与落库形态，不预设后端语义：
// 身份真源（服务端 session 如何绑定 actor/owner）、后端落库
// （载体/保留/加密/审计）、真实写授权均未裁决，15 条全部
// adjudication:'pending'，不转完整、countsAsReal:false、
// signoffDelta:0。本地隔离执行证据见 p3a58 专项，单列不混。
export const C5B_SENSITIVE15_IDS = Object.freeze([
  'FN078', 'FN082', 'FN083', 'FN077',
  'FD054', 'FD055', 'FD056', 'FD058',
  'FD088', 'FD089',
  'FD264', 'FD265', 'FD266', 'FD267', 'FD268']);
const C5B_COMMON_PENDING = Object.freeze([
  'server-session-identity-source',
  'backend-persistence-contract',
  'real-write-authorization']);
const c5bRow = (group, field, identityScope, persistence,
  secretHandling, extraPending) => Object.freeze({
  group, field, identityScope, persistence, secretHandling,
  adjudication: 'pending',
  pending: Object.freeze([...C5B_COMMON_PENDING, ...extraPending]),
  proof: 'isolated', countsAsReal: false, realPost: false,
  acceptance: 'not-formally-accepted', signoffDelta: 0,
});
const RESEARCH = (field, extra = []) => c5bRow('research-capture',
  field, 'actor-scoped-self-asserted',
  'isolated-memory-actor-bucket;backend-undecided',
  'ack-carries-digest-only;payload-not-echoed',
  ['capture-retention-scope', ...extra]);
const LOCK = (field) => c5bRow('lock-change', field,
  'owner-only-self-asserted-binding',
  'isolated-memory-digest-only;backend-undecided',
  'digest-only-never-echo',
  ['lock-owner-binding-source', 'lock-recovery-policy']);
const AUTHCODE = (field) => c5bRow('auth-code', field,
  'issuer-redeemer-same-actor-self-asserted',
  'isolated-memory-digest-one-time;backend-undecided',
  'digest-only-never-echo',
  ['authcode-issuer-authority', 'authcode-delivery-channel']);
const CONFIG = (field) => c5bRow('config', field,
  'any-actor-unresolved',
  'isolated-memory-revision-cas;backend-undecided',
  'no-credential-field;gate-result-never-echoes-values',
  ['config-writer-identity-scope', 'config-inner-key-contract']);
export const C5B_CLASSIFICATION = Object.freeze({
  FN078: RESEARCH('captured'),
  FN082: RESEARCH('captured'),
  FN083: RESEARCH('captured'),
  FN077: RESEARCH('sealed', ['seal-immutability-retention']),
  FD054: LOCK('ok'), FD055: LOCK('role'),
  FD056: LOCK('unchanged'), FD058: LOCK('purpose'),
  FD088: AUTHCODE('role'), FD089: AUTHCODE('expMin'),
  FD264: CONFIG('revision'), FD265: CONFIG('writable'),
  FD266: CONFIG('investmentAssistant'), FD267: CONFIG('cfgSet'),
  FD268: CONFIG('cfgRange'),
});
export function classifyC5bSensitive(id) {
  const upper = typeof id === 'string' ? id.trim().toUpperCase() : null;
  const row = upper ? C5B_CLASSIFICATION[upper] : null;
  if (!row) return null;
  return { id: upper, ...row, pending: [...row.pending] };
}

// C5b 严格门：在通用 role 门之上，深层扫描 opts 全部嵌套
// （任意键名/数组，描述符读取不触发 getter，有界防环）：
// 任一敏感键、任一自报身份键、任一深层异角色/串项 id，
// fail-closed 拒绝；结果只含规范键名与定性，永不回显值。
// 凭据只能经后端契约通道（待裁决），不得骑在 opts/证据里。
export function sensitive15Gate(id, opts) {
  const cls = classifyC5bSensitive(id);
  if (!cls) return { ok: false, role: 'unknown',
    state: 'not-c5b-sensitive15', calls: 0,
    identityVerified: false, signoffDelta: 0,
    reason: '非 C5b sensitive15 编号，零调用拒绝' };
  const gate = p3aRoleGate(opts, cls.id);
  if (!gate.ok) return { ...gate, id: cls.id, state: 'rejected',
    calls: 0, classification: cls };
  const seen = new Set();
  const queue = [[opts, 0]];
  let nodes = 0;
  const deepReject = (reason, keys = {}) => ({ ok: false,
    role: 'unknown', id: cls.id, state: 'rejected', calls: 0,
    identityVerified: false, identitySource: 'self-asserted-role',
    signoffDelta: 0, classification: cls, reason, ...keys });
  while (queue.length) {
    const [obj, depth] = queue.shift();
    if (!obj || typeof obj !== 'object' || seen.has(obj)) continue;
    seen.add(obj);
    if (++nodes > MAX_NODES || depth > MAX_DEPTH)
      return deepReject('opts 深层嵌套/节点超上限，无法核验，拒绝');
    const c = nodeClaims(obj);
    if (c.accessorCats.length)
      return deepReject('opts 深层含访问器/隐藏声明，拒绝');
    if (c.sensitive.length)
      return deepReject('opts 含敏感键，凭据不得骑载于 opts/证据，拒绝',
        { sensitiveKeysPresent: [...new Set(c.sensitive)].sort() });
    if (c.identity.length)
      return deepReject(
        'opts 含自报身份键，身份真源待服务端 session 裁决，拒绝采信',
        { identityKeysPresent: [...new Set(c.identity)].sort() });
    for (const v of c.ids)
      if (typeof v !== 'string' || v.trim().toUpperCase() !== cls.id)
        return deepReject('opts 深层 id 声明与编号不一致，串项拒绝');
    for (const v of c.roles)
      if (v !== 'edit')
        return deepReject('opts 深层 role 声明非 edit，零调用拒绝');
    // 深层展开：全部自有描述符中的容器/数组值（非声明键亦展开，
    // 防任意键名藏声明；访问器不触发、标量不读）。
    let keys;
    try { keys = Reflect.ownKeys(obj); }
    catch { return deepReject('opts 不可枚举，拒绝'); }
    for (const k of keys) {
      let d;
      try { d = Object.getOwnPropertyDescriptor(obj, k); }
      catch { return deepReject('opts 描述符不可读，拒绝'); }
      if (d && 'value' in d && d.value
          && typeof d.value === 'object')
        queue.push([d.value, depth + 1]);
    }
  }
  return { ok: true, role: 'edit', id: cls.id,
    state: 'isolated-gate-ok', calls: 0,
    sensitiveKeysPresent: [], identityKeysPresent: [],
    identityVerified: false, identitySource: 'self-asserted-role',
    classification: cls, signoffDelta: 0,
    note: '隔离门通过≠身份已验证/已落库/真实写；定性待裁决' };
}
