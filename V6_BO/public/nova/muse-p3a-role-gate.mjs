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
import { payloadRejection } from './muse-wiring-state.mjs';

const WRAPPER_KEYS = ['result', 'session', 'opts', 'data', 'payload',
  'context', 'ctx', 'meta', 'auth', 'user', 'principal', 'envelope',
  'claim', 'claims', 'actor', 'identity', 'request', 'headers'];
const ID_KEYS = ['id', 'ID', 'caseId', 'itemId', 'taskId', 'fdId',
  'entryId'];
const ROLE_KEYS = ['role', 'Role', 'userRole', 'actorRole',
  'permissionRole', 'x-role'];
const MAX_DEPTH = 8;
const MAX_NODES = 200;

// 沿原型链收集 key 的全部描述符（自有+继承）；访问器任一层出现
// 即标 accessor。永不读 obj[key]，getter 不触发。
function claimDescriptors(obj, key) {
  const out = [];
  let cur = obj;
  while (cur && cur !== Object.prototype) {
    let d;
    try { d = Object.getOwnPropertyDescriptor(cur, key); }
    catch { return { accessor: true, values: [] }; }
    if (d) {
      if (!('value' in d)) return { accessor: true, values: [] };
      out.push(d.value);
    }
    try { cur = Object.getPrototypeOf(cur); }
    catch { return { accessor: true, values: [] }; }
  }
  return { accessor: false, values: out };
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
 * 返回 { ok, role:'edit'|'unknown', reason? }。
 */
export function checkP3aClaims({ payload, opts, id = null,
    requireRole = true, ignoreRole = false } = {}) {
  const reject = (reason) => ({ ok: false, role: 'unknown', reason });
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
  let sawEdit = false;
  let nodes = 0;
  while (queue.length) {
    const [obj, where, depth] = queue.shift();
    if (seen.has(obj)) continue;
    seen.add(obj);
    if (++nodes > MAX_NODES || depth > MAX_DEPTH)
      return reject('声明容器嵌套/节点超上限，无法核验，拒绝');
    for (const k of ID_KEYS) {
      const c = claimDescriptors(obj, k);
      if (c.accessor)
        return reject(`${where}.${k} 为访问器声明，拒绝`);
      for (const v of c.values) {
        if (typeof v !== 'string' || id == null
            || v.trim().toUpperCase() !== id)
          return reject(
            `${where}.${k} 与派发编号不一致或非字符串，串项拒绝`);
      }
    }
    for (const k of ignoreRole ? [] : ROLE_KEYS) {
      const c = claimDescriptors(obj, k);
      if (c.accessor)
        return reject(`${where}.${k} 为访问器声明，拒绝`);
      for (const v of c.values) {
        if (v !== 'edit')
          return reject(
            `${where}.${k} 非 edit（或非字符串），零调用拒绝`);
        sawEdit = true;
      }
    }
    for (const k of WRAPPER_KEYS) {
      const c = claimDescriptors(obj, k);
      if (c.accessor)
        return reject(`声明容器 ${where}.${k} 为访问器，拒绝`);
      for (const v of c.values) {
        if (v == null) continue;
        if (!isContainer(v))
          return reject(
            `声明容器 ${where}.${k} 为数组/函数/标量，拒绝`);
        queue.push([v, `${where}.${k}`, depth + 1]);
      }
    }
  }
  if (requireRole && !sawEdit)
    return reject('缺失 edit 角色声明，fail-closed 零调用拒绝');
  return { ok: true, role: sawEdit ? 'edit' : 'unknown' };
}

// 隔离环直调入口门：opts 须显式 edit（字符串 opts 视为 role），
// 且 opts 内 id 声明须与本条编号一致。id 大小写/空白归一后比对。
export function p3aRoleGate(opts, id) {
  const upper = typeof id === 'string' ? id.trim().toUpperCase() : null;
  return checkP3aClaims({ opts, id: upper, requireRole: true });
}
