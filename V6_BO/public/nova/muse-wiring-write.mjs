import { WRITE_ROUTES, permissionFor } from './muse-wiring-permissions.mjs';
import { isSensitiveKey, redactText, stripSensitive } from './muse-wiring-sensitive.mjs';
import { businessRejection, strictReadbackMatch } from './muse-wiring-runtime.mjs';
import { validateEnvelope, writePostcondition, executorSessionGate,
  idempotencyScope, retainIdempotencyKey, settleIdempotencyKey,
  isValidIdempotencyKey, classifyServerWriteState,
  UNKNOWN_WRITE_NOTE } from './muse-wiring-envelope.mjs';
import { isStrictDateString } from './muse-wiring-state.mjs';
export { WRITE_ROUTES };

const SPECS = {
  "/api/backtest": { access: "E", empty: true },
  "/api/holdings": { access: "E", required: ["action"], actions: ["add", "update", "remove"], allowed: ["action","code","qty","quantity","shares","price","cost","accountId","id","name","date"] },
  "/api/fast-stock-moves/watch": {
    access: "E",
    required: ["code", "enabled"], allowed: ["code","enabled"],
    code: true,
    booleans: ["enabled"]
  },
  "/api/opportunity-radar/receiver": {
    access: "E",
    required: ["action"],
    actions: ["read", "preferences"], allowed: ["action","prefs","preferences","revision","enabled"]
  },
  "/api/risk-workbench/alerts": {
    access: "E",
    required: ["action"],
    actions: ["ack", "acknowledge", "dismiss", "resolve", "create", "update"], allowed: ["action","id","code","level","note"]
  },
  "/api/lock/pending-approve": {
    access: "E",
    required: ["req", "allow"], allowed: ["req","allow"], strings: ["req"],
    booleans: ["allow"]
  },
  "/api/lock/revoke": { access: "E", required: ["id"], allowed: ["id"], strings: ["id"] },
  "/api/lock/devices": {
    access: "E",
    required: ["action"],
    actions: ["prune"], allowed: ["action"]
  },
  "/api/paper": {
    access: "E",
    required: ["action"],
    actions: ["toggle", "start", "stop", "pause", "resume"], allowed: ["action","accountId"]
  }
};

const has = (object, key) =>
  Object.prototype.hasOwnProperty.call(object, key);

const missing = (object, key) =>
  !has(object, key) ||
  object[key] === undefined ||
  object[key] === null ||
  object[key] === "";

// batch28b：展开计数大小预扫描（sol 片段落地）——共享引用 DAG
// {a:prev,b:prev} 旧 WeakSet 去重计数只算一份，随后 stripSensitive/
// JSON.stringify 按展开量爆炸（实测深度 12 已 1–5s，深度 21 分钟级）。
// 本扫描按访问次数重复计对象节点/键名/字符串字符，环靠节点上限
// 截断，栈大小受节点上限约束；数组长度/宽对象键数先行判超限，
// 毒化 getter 抛错按超限 fail-closed。叶子标量不计节点（与既有
// 节点口径一致），但数组长度上限约束标量集合规模。
export function expandedTooLarge(root,
  { maxNodes = 5000, maxChars = 1024 * 1024, maxDepth = 64 } = {}) {
  const stack = [[root, 0]];
  let nodes = 0, chars = 0;
  try {
    while (stack.length) {
      const [value, depth] = stack.pop();
      if (depth > maxDepth) return true;
      if (typeof value === 'string') {
        chars += value.length;
        if (chars > maxChars) return true;
        continue;
      }
      if (!value || typeof value !== 'object') continue;
      if (++nodes > maxNodes) return true;
      if (Array.isArray(value) && value.length > maxNodes) return true;
      const keys = Object.keys(value);
      if (keys.length > maxNodes) return true;
      for (let i = keys.length - 1; i >= 0; i--) {
        const key = keys[i];
        chars += key.length;
        if (chars > maxChars) return true;
        const child = value[key];
        if (nodes + stack.length + 1 > maxNodes &&
            child && typeof child === 'object') return true;
        stack.push([child, depth + 1]);
      }
    }
  } catch { return true; }
  return false;
}

// batch28b：正文单遍快照（sol 片段落地）——展开计数与 JSON 语义
// 深克隆同一遍完成，每个 getter 只读一次（预扫描+克隆两遍曾让
// 翻转 getter 在校验与 apply 读到两份值，batch24b 回归）。
// 共享引用重复计数、环/BigInt/非有限数拒绝，超限与不可序列化
// 分开报告；undefined/函数/Symbol 对象中省略、数组中转 null，
// toJSON 按 JSON.stringify 语义调用一次，__proto__ 键安全定义。
export function snapshotExpanded(value, opts = {}) {
  // batch94: opts=null 读 .maxNodes TypeError;上限天文值使
  // 展开预算形同虚设。非对象降默认,上限钳 maxNodes 十万/
  // maxChars 4MiB/maxDepth 128,非法值回退默认。
  let { maxNodes = 20000, maxChars = 256 * 1024, maxDepth = 64 } =
    opts && typeof opts === 'object' && !Array.isArray(opts) ? opts : {};
  const clampOpt = (v, dflt, ceil) =>
    Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), ceil) : dflt;
  maxNodes = clampOpt(maxNodes, 20000, 100000);
  maxChars = clampOpt(maxChars, 256 * 1024, 4 * 1024 * 1024);
  maxDepth = clampOpt(maxDepth, 64, 128);
  const FAIL = Symbol('fail'), TOO_LARGE = Symbol('too-large'),
    OMIT = Symbol('omit');
  let nodes = 0, chars = 0;
  const active = new WeakSet();
  const takeNode = (depth) => {
    if (depth > maxDepth || ++nodes > maxNodes) throw TOO_LARGE;
  };
  const clone = (input, depth, key, arrayElement = false) => {
    if (typeof input === 'bigint') throw FAIL;
    let x = input;
    let cachedToJSON, hasCachedToJSON = false;
    if (x !== null && (typeof x === 'object' || typeof x === 'function')) {
      cachedToJSON = x.toJSON;
      hasCachedToJSON = true;
      if (typeof cachedToJSON === 'function') {
        x = cachedToJSON.call(x, key);
        hasCachedToJSON = false;
        if (typeof x === 'bigint') throw FAIL;
      }
    }
    if (x === null) { takeNode(depth); return null; }
    switch (typeof x) {
      case 'string':
        takeNode(depth);
        chars += x.length;
        if (chars > maxChars) throw TOO_LARGE;
        return x;
      case 'boolean': takeNode(depth); return x;
      case 'number':
        takeNode(depth);
        if (!Number.isFinite(x)) throw FAIL;
        return Object.is(x, -0) ? 0 : x;
      case 'bigint': throw FAIL;
      case 'undefined': case 'function': case 'symbol':
        if (arrayElement) { takeNode(depth); return null; }
        return OMIT;
    }
    if (x instanceof Number || x instanceof String ||
        x instanceof Boolean) {
      const v = x.valueOf();
      if (typeof v === 'number' && !Number.isFinite(v)) throw FAIL;
      takeNode(depth);
      if (typeof v === 'string') {
        chars += v.length;
        if (chars > maxChars) throw TOO_LARGE;
      }
      return v;
    }
    if (x instanceof BigInt) throw FAIL;
    takeNode(depth);
    if (active.has(x)) throw FAIL;
    active.add(x);
    try {
      if (Array.isArray(x)) {
        if (x.length > maxNodes) throw TOO_LARGE;
        const out = new Array(x.length);
        for (let i = 0; i < x.length; i++)
          out[i] = clone(x[String(i)], depth + 1, String(i), true);
        return out;
      }
      const keys = Object.keys(x);
      if (keys.length > maxNodes) throw TOO_LARGE;
      const out = {};
      for (const property of keys) {
        chars += property.length;
        if (chars > maxChars) throw TOO_LARGE;
        const propertyValue = hasCachedToJSON && property === 'toJSON'
          ? cachedToJSON : x[property];
        const cloned = clone(propertyValue, depth + 1, property, false);
        if (cloned !== OMIT)
          Object.defineProperty(out, property, { value: cloned,
            enumerable: true, writable: true, configurable: true });
      }
      return out;
    } finally { active.delete(x); }
  };
  try {
    const result = clone(value, 0, '', false);
    return result === OMIT ? { ok: false, tooLarge: false }
      : { ok: true, value: result };
  } catch (e) {
    return { ok: false, tooLarge: e === TOO_LARGE };
  }
}

export function planWrite(input = {}) {
  const { route: routeIn, role, body } =
    input && typeof input === 'object' ? input : {}; // batch79: null 不抛错
  let route = routeIn;
  // batch26b：route 单次字符串快照，String 对象/toString 翻转不让
  // 规格判定与后续 route=== 守卫（receiver-read/paper 归属）分叉。
  // batch28b：数组/toString 对象不强转放行（permissionFor 严格口径
  // 不被上层 String() 绕过）；String 对象保留 batch26b 快照口径。
  route = typeof route === 'string' ? route
    : route instanceof String ? String(route) : '';
  const method = "POST";
  // batch27b：正文浅快照单次读取——getter 翻转曾让 action 在规格/
  // per-action/字段白名单各读到不同值（实测读 13 次），plan.body
  // 返回的仍是活 getter 对象，下游 apply 再读又是一份。嵌套 prefs
  // 在下方校验时同样快照回填。
  let normalizedBody = body == null ? {} : body;
  if (normalizedBody && typeof normalizedBody === 'object' &&
      !Array.isArray(normalizedBody) &&
      (Object.getPrototypeOf(normalizedBody) === Object.prototype ||
       Object.getPrototypeOf(normalizedBody) === null) &&
      Object.keys(normalizedBody).length <= 64) {
    try { normalizedBody = { ...normalizedBody }; }
    catch { return { ok: false, reason: '正文不可读（毒化 getter）', route, method, body: {} }; }
  }
  const result = {
    ok: false,
    reason: "",
    route,
    method,
    body: normalizedBody
  };
  const spec = SPECS[route];

  if (!spec) {
    return { ...result, reason: "路由不在写操作白名单中" };
  }

  const perm = permissionFor(role, "POST", route);
  const roleAllowed = perm.allow;

  if (!roleAllowed) {
    return {
      ...result,
      reason:
        "该写操作需要edit角色（view 仅白名单读路由）"
    };
  }

  if (
    typeof normalizedBody !== "object" ||
    Array.isArray(normalizedBody) ||
    Object.getPrototypeOf(normalizedBody) !== Object.prototype &&
    Object.getPrototypeOf(normalizedBody) !== null
  ) {
    return { ...result, reason: "正文必须是普通对象" };
  }

  // batch27b：键数上限——20 万键正文旧口径 reason 拼出 1.49MB 字符串
  // （日志/响应放大）；规格允许字段最多十余个，64 键足够宽容。
  if (Object.keys(normalizedBody).length > 64) {
    return { ...result, reason: "正文字段过多" };
  }
  if (spec.empty && Object.keys(normalizedBody).length !== 0) {
    return { ...result, reason: "该路由要求空正文" };
  }

  for (const key of spec.required || []) {
    if (missing(normalizedBody, key)) {
      return { ...result, reason: `缺少必填字段：${key}` };
    }
  }

  if (spec.code && !/^\d{6}$/.test(String(normalizedBody.code))) {
    return { ...result, reason: "code必须是六位数字" };
  }

  for (const key of spec.booleans || []) {
    if (typeof normalizedBody[key] !== "boolean") {
      return { ...result, reason: `${key}必须是布尔值` };
    }
  }

  if (
    spec.actions &&
    !spec.actions.includes(normalizedBody.action)
  ) {
    return {
      ...result,
      reason: `action仅支持：${spec.actions.join("、")}`
    };
  }

  // per-action 必填（架构收敛：必填到动作层，不只到 action 字段）
  const b = normalizedBody;
  if (route === '/api/holdings') {
    if ((b.action === 'add' || b.action === 'update') && missing(b, 'code'))
      return { ...result, reason: 'holdings add/update 缺少 code' };
    if (b.action === 'remove' && missing(b, 'code') && missing(b, 'id'))
      return { ...result, reason: 'holdings remove 缺少 code/id' };
  }
  if (route === '/api/paper' && b.action === 'toggle' && missing(b, 'accountId'))
    return { ...result, reason: 'paper toggle 缺少 accountId' };
  // per-action 必填收紧（第三轮）：空创建/无变更/零数量不进执行
  if (route === '/api/holdings') {
    const qty = b.qty ?? b.quantity ?? b.shares;
    if (b.action === 'add' && qty == null)
      return { ...result, reason: 'holdings add 缺少数量' };
    if ((b.action === 'add' || b.action === 'update') && qty != null && qty === 0)
      return { ...result, reason: 'holdings 数量须大于0' };
    if (b.action === 'update' &&
        ['qty', 'quantity', 'shares', 'price', 'cost', 'name', 'date'].every((k) => missing(b, k)))
      return { ...result, reason: 'holdings update 无变更字段' };
  }
  if (route === '/api/risk-workbench/alerts') {
    if (['ack', 'acknowledge', 'dismiss', 'resolve', 'update'].includes(b.action) && missing(b, 'id'))
      return { ...result, reason: `alerts ${b.action} 缺少 id` };
    if (b.action === 'create' && (missing(b, 'code') || missing(b, 'level')))
      return { ...result, reason: 'alerts create 缺少 code/level' };
    if (b.action === 'update' && ['code', 'level', 'note'].every((k) => missing(b, k)))
      return { ...result, reason: 'alerts update 无变更字段' };
  }
  if (route === '/api/opportunity-radar/receiver' && b.action === 'preferences') {
    const prefs = b.prefs ?? b.preferences;
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs) ||
        Object.keys(prefs).length === 0)
      return { ...result, reason: 'receiver preferences 缺少非空 prefs' };
  }
  // 第五轮红方：per-action 字段白名单（read/ack/remove 夹带变更字段不进执行，
  // 防 apply 按多余字段顺手改状态）；prefs 嵌套白名单+类型域（任意键/身份键/
  // 原型键不进落库）；别名矛盾（qty≠quantity、price≠cost、prefs≠preferences）拒绝，
  // 不让 apply 与回读各取一个口径。
  const ACTION_FIELDS = {
    '/api/opportunity-radar/receiver': {
      read: ['action'],
      preferences: ['action', 'prefs', 'preferences', 'revision', 'enabled'],
    },
    '/api/risk-workbench/alerts': {
      ack: ['action', 'id', 'note'], acknowledge: ['action', 'id', 'note'],
      dismiss: ['action', 'id', 'note'], resolve: ['action', 'id', 'note'],
      create: ['action', 'code', 'level', 'note'],
      update: ['action', 'id', 'code', 'level', 'note'],
    },
    '/api/holdings': {
      // holdings add 禁自铸 id（与 alerts create 一致）：id 由服务端生成并经
      // ack 绑定回读，客户端预置 id 可冒充/覆盖他人持仓行。
      add: ['action', 'code', 'qty', 'quantity', 'shares', 'price', 'cost', 'accountId', 'name', 'date'],
      update: ['action', 'code', 'qty', 'quantity', 'shares', 'price', 'cost', 'accountId', 'id', 'name', 'date'],
      remove: ['action', 'code', 'id', 'accountId'],
    },
  };
  const actionFields = ACTION_FIELDS[route]?.[b.action];
  if (actionFields) {
    const extra = Object.keys(b).filter((k) => !actionFields.includes(k));
    if (extra.length)
      return { ...result, reason: `${route} ${b.action} 不允许字段：${extra.slice(0, 10).join('、')}${extra.length > 10 ? `…等${extra.length}个` : ''}` };
  }
  if (b.enabled != null && typeof b.enabled !== 'boolean')
    return { ...result, reason: 'enabled必须是布尔值' };
  const aliasGroups = [['qty', 'quantity', 'shares'], ['price', 'cost']];
  for (const group of aliasGroups) {
    const present = group.filter((k) => b[k] != null);
    if (present.length > 1 && present.some((k) => b[k] !== b[present[0]]))
      return { ...result, reason: `别名字段矛盾：${present.join('/')}` };
  }
  if (b.prefs != null && b.preferences != null &&
      JSON.stringify(b.prefs) !== JSON.stringify(b.preferences))
    return { ...result, reason: 'prefs与preferences矛盾，只传一份' };
  // prefs 白名单单一真源：新增偏好字段须在此登记类型，主工程集成时扩展本表，
  // 不得放行任意键（身份/通知目标/权限类键一律不在表内）。
  const PREFS_SPEC = {
    feishu: (v) => typeof v === 'boolean',
    enabled: (v) => typeof v === 'boolean',
    minimumPriority: (v) => Number.isSafeInteger(v) && v >= 0 && v <= 100,
    focus: (v) => typeof v === 'string' && v.length >= 1 && v.length <= 100 &&
      v.trim() === v,
  };
  for (const prefsKey of ['prefs', 'preferences']) {
    let prefs = b[prefsKey];
    if (prefs == null) continue;
    if (typeof prefs !== 'object' || Array.isArray(prefs) ||
        (Object.getPrototypeOf(prefs) !== Object.prototype &&
         Object.getPrototypeOf(prefs) !== null))
      return { ...result, reason: `${prefsKey}必须是普通对象` };
    // batch27b：prefs 浅快照回填，嵌套 getter 翻转不让校验与落库分叉
    try { prefs = { ...prefs }; b[prefsKey] = prefs; }
    catch { return { ...result, reason: `${prefsKey}不可读（毒化 getter）` }; }
    if (Object.keys(prefs).length > 64)
      return { ...result, reason: `${prefsKey}字段过多` };
    for (const [k, v] of Object.entries(prefs)) {
      if (!Object.prototype.hasOwnProperty.call(PREFS_SPEC, k))
        return { ...result, reason: `prefs字段不在白名单：${k}` };
      if (!PREFS_SPEC[k](v))
        return { ...result, reason: `prefs.${k}类型/取值非法` };
    }
    if (b.enabled != null && prefs.enabled != null && b.enabled !== prefs.enabled)
      return { ...result, reason: 'enabled与prefs.enabled矛盾' };
  }
  // batch27b：快照后复核别名一致，getter 翻转不绕过矛盾检查
  if (b.prefs != null && b.preferences != null &&
      JSON.stringify(b.prefs) !== JSON.stringify(b.preferences))
    return { ...result, reason: 'prefs与preferences矛盾，只传一份' };
  if (b.code != null && typeof b.code !== 'string')
    return { ...result, reason: 'code必须是字符串六位数字' };
  for (const k of ['name','accountId','id','level','note']) {
    if (b[k] != null && (typeof b[k] !== 'string' || b[k].length > 500))
      return { ...result, reason: `${k}必须是长度≤500的字符串` };
  }
  // 空/空白身份字段不进执行（accountId:'' 曾被当无账户放行，apply 口径不明）；
  // 身份字段首尾空白拒绝，防与回读绑定口径不一致。
  for (const k of ['accountId', 'id', 'name', 'level']) {
    if (typeof b[k] === 'string' && (b[k].trim() === '' || b[k].trim() !== b[k]))
      return { ...result, reason: `${k}不得为空或带首尾空白` };
  }
  // 身份类字段内部空白/控制字符一律拒绝（'a b' 与归属清单/回读绑定口径分叉）
  for (const k of ['accountId', 'id', 'req']) {
    if (typeof b[k] === 'string' && /[\s\x00-\x1f\x7f]/.test(b[k]))
      return { ...result, reason: `${k}不得含空白或控制字符` };
  }
  if (b.req != null && (typeof b.req !== 'string' || b.req.length > 500))
    return { ...result, reason: 'req必须是长度≤500的字符串' };
  if (b.date != null && (typeof b.date !== 'string' || !isStrictDateString(b.date) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(b.date)))
    return { ...result, reason: 'date必须是合法日历日YYYY-MM-DD' };
  if (spec.allowed) { const extra=Object.keys(normalizedBody).filter(k=>!spec.allowed.includes(k)); if(extra.length)return{...result,reason:`多余字段不允许：${extra.slice(0,10).join('、')}${extra.length>10?`…等${extra.length}个`:''}`}; }
  for (const key of spec.strings||[]) if (typeof normalizedBody[key]!=='string'||!normalizedBody[key]) return {...result,reason:`${key}必须是非空字符串`};
  if (normalizedBody.revision!=null&&(!Number.isSafeInteger(normalizedBody.revision)||normalizedBody.revision<0)) return {...result,reason:'revision必须是非负整数'};
  const bad = validateWriteBody(normalizedBody);
  if (bad) return { ...result, reason: bad };

  return { ...result, ok: true };
}

const AMOUNT_KEYS = new Set(['amount', 'cash', 'capital', 'availableCash', 'reservedCash',
  'initialCash', 'money', 'price', 'cost']);
const QTY_KEYS = new Set(['qty', 'quantity', 'shares', 'volume', 'count']);
function validateWriteBody(body, depth = 0) {
  if (depth > 4) return '正文嵌套过深';
  for (const [key, value] of Object.entries(body)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key))
      return `正文不得携带原型污染字段：${key}`;
    if (isSensitiveKey(key)) return `正文不得携带敏感字段：${key}`;
    if (depth > 0 && ['role','accountid','account','subject','sub','owner','ownerid',
        'userid','uid','tenant','tenantid','targetuser','notifytarget','isadmin',
        'admin','permissions','scope'].includes(key.toLowerCase()))
      return `嵌套正文不得夹带身份字段：${key}`;
    if (typeof value === 'string' && value.length > 2000) return `${key}文本过长`;
    if (typeof value === 'string' && redactText(value) !== value)
      return `${key}不得携带敏感文本`;
    if ((key === 'code' || key === 'symbol') && value != null &&
        (typeof value !== 'string' || !/^\d{6}$/.test(value))) return `${key}必须是字符串六位数字`;
    if ([...AMOUNT_KEYS].some(k => k.toLowerCase() === key.toLowerCase()) && value != null &&
        (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e9 ||
         ((key.toLowerCase() === 'price' || key.toLowerCase() === 'cost') && value === 0))) {
      return `${key}必须是有限非负金额（价格须大于0）`;
    }
    if (QTY_KEYS.has(key) && value != null &&
        (!Number.isSafeInteger(value) || value < 0 || value > 10000000)) {
      return `${key}必须是非负整数`;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const nested = validateWriteBody(value, depth + 1);
      if (nested) return nested;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === 'object') {
          const nested = validateWriteBody(item, depth + 1);
          if (nested) return nested;
        }
      }
    }
  }
  return null;
}

// verified 后置条件收敛（第六轮，单一真源：前端 executeWrite 与服务端
// executor 共用本 overlay，envelope.writePostcondition 为基础层）：
// 1. 缺席类（holdings remove / alerts ack 类 / lock revoke / pending-approve）
//    ack 仅 ok + 回读空不证明目标曾存在并被处理——须 ack 绑定目标 id/req，
//    或存在性证明（existed/found/removed/acknowledged/decided===true，
//    或 affected/affectedCount/removedCount/changed===1）。alerts 回读中
//    目标行存在且状态已处理则属存在+状态证明，不走缺席口径。
// 2. echo 路由真实后置条件：prune 须 ack 绑定被清理 id 清单且回读中缺席
//    （remainingCount 若给出须与回读行数一致），echo action 字段不证明；
//    paper toggle 须 ack 绑定结果状态且与本账户回读状态一致，任意已知
//    状态+echo 不证明本次翻转；receiver read 不是写，永不 verified；
//    backtest 须 ack 运行标识绑定回读结果，旧指标不证明本次运行。
// 3. receiver preferences 顶层 enabled 与 prefs.enabled 一并核对：回读中
//    任一 enabled 与写入矛盾或全部缺失均不 verified。
const isPlainObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
// batch25b：安全相等(BigInt/循环不抛)，回读核对异常一律判不通过
const safeEq = (a, b) => {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};
// 第八轮：overlay 行证明只认权威集合/实体（与 envelope.authoritative
// 同口径：顶层数组、集合键、data/result 包装、paper/account/entity/
// item/receiver 实体）。history/audit/ops 等历史行、任意深层嵌套行
// 不证明本次写入（alerts history acked 行曾绕过 ack 绑定、paper
// history 状态曾冒充本账户当前状态）。
const COLLECT_COLLECTION_KEYS = new Set(['items','rows','list','results',
  'holdings','positions','devices','pending','alerts','watchlist']);
const COLLECT_ENTITY_KEYS = new Set(['paper','account','entity','item','receiver']);
const normCollectKey = (k) => String(k).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
function collectRows(back) {
  const rows = [];
  const collectFrom = (node, depth) => {
    if (Array.isArray(node)) {
      for (const item of node) if (isPlainObj(item)) rows.push(item);
      return;
    }
    if (!isPlainObj(node) || depth > 2) return;
    let found = false;
    for (const k of Object.keys(node)) {
      const nk = normCollectKey(k);
      if (COLLECT_COLLECTION_KEYS.has(nk) && Array.isArray(node[k])) {
        found = true;
        for (const item of node[k]) if (isPlainObj(item)) rows.push(item);
      }
    }
    for (const k of Object.keys(node)) {
      const nk = normCollectKey(k);
      if (nk === 'data' || nk === 'result') collectFrom(node[k], depth + 1);
      else if (COLLECT_ENTITY_KEYS.has(nk) && isPlainObj(node[k])) rows.push(node[k]);
    }
    if (!found) rows.push(node);
  };
  collectFrom(back, 0);
  return rows;
}
const ackNodes = (ack) => [ack, ack?.data, ack?.result].filter(isPlainObj);
function ackBoundId(ack, fields, target) {
  if (target == null) return false;
  return ackNodes(ack).some((n) =>
    fields.some((f) => n[f] != null && String(n[f]) === String(target)));
}
function ackExistenceProof(ack) {
  return ackNodes(ack).some((n) =>
    n.existed === true || n.found === true || n.removed === true ||
    n.acknowledged === true || n.acked === true || n.decided === true ||
    n.affected === 1 || n.affectedCount === 1 ||
    n.removedCount === 1 || n.changed === 1);
}
const STATE_GROUP = (s) => {
  const v = String(s ?? '').toLowerCase();
  if (['running', 'started', 'on', 'resumed'].includes(v)) return 'running';
  if (['stopped', 'off'].includes(v)) return 'stopped';
  if (v === 'paused') return 'paused';
  return null;
};
export function writeVerification(route, body = {}, back, ack) {
  route = typeof route === 'string' ? route
    : route instanceof String ? String(route) : '';
  const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });
  // batch25b：body 非普通对象/回读毒化 getter 只判不通过不抛穿
  if (!isPlainObj(body)) return fail('写入正文非普通对象，不 verified');
  try { return writeVerificationInner(route, body, back, ack, fail); }
  catch { return fail('回读核对异常（毒化回读/ack），不 verified'); }
}
function writeVerificationInner(route, body, back, ack, fail) {
  // batch27b：回读/ack 对象数迭代预扫描上限——5 万行回读旧口径
  // envelope+collectRows 多轮扫描 5.3s（executor 全链 46s）。
  // 超限 fail-closed 不 verified，不拼凑超大集合证明。
  for (const root of [back, ack]) {
    if (!root || typeof root !== 'object') continue;
    let objects = 0;
    const seen = new WeakSet();
    const stack = [root];
    while (stack.length) {
      const v = stack.pop();
      if (!v || typeof v !== 'object' || seen.has(v)) continue;
      seen.add(v);
      if (++objects > 10000)
        return fail('回读/ack 集合过大，超核对上限，不 verified');
      for (const val of Object.values(v)) stack.push(val);
    }
  }
  if (route === '/api/opportunity-radar/receiver' && body?.action === 'read')
    return fail('receiver read 是只读动作，不是写 verified', { notAWrite: true });
  // batch21 A-H2：ack 节点矛盾 fail-closed——任一节点异 id/异账户/异状态
  // 即拒，存在性证明不覆盖异 id 节点。ack 正向须 ok（M1）。
  {
    if (ack != null) {
      const ackEnv = validateEnvelope(ack, { kind: 'ack' });
      if (!ackEnv.ok)
        return fail(`ack 无正向 ok 证据/信封不通过：${ackEnv.reason}`,
          { bindingRequired: true });
    }
    // batch22 P2：ack 实体节点深层收集（result.entity/data.result.entity
    // 等任意 data/result/entity 链），矛盾不因嵌套层级绕过。
    const nodes = [];
    {
      const seenNodes = new Set();
      const collectAckNodes = (node, depth) => {
        if (!isPlainObj(node) || depth > 4 || seenNodes.has(node)) return;
        seenNodes.add(node); nodes.push(node);
        for (const k of ['data','result','entity','item','paper','account','receiver'])
          collectAckNodes(node[k], depth + 1);
      };
      collectAckNodes(ack, 0);
    }
    const ID_FIELDS = ['id','holdingId','alertId','deviceId','req','requestId',
      'runId','jobId','accountId','code'];
    for (const f of ID_FIELDS) {
      const vals = [...new Set(nodes.filter((n) => n[f] != null)
        .map((n) => String(n[f])))];
      if (vals.length > 1)
        return fail(`ack 节点 ${f} 矛盾（${vals.join(' ≠ ')}），不 verified`);
    }
    const targetByField = {
      id: body?.id, holdingId: body?.id, alertId: body?.id,
      deviceId: route === '/api/lock/revoke' ? body?.id : null,
      req: body?.req, requestId: body?.req,
      accountId: body?.accountId, code: body?.code,
    };
    for (const [f, target] of Object.entries(targetByField)) {
      if (target == null) continue;
      // holdings/alerts create 的 ack id 是新建 id，body 无 id 时不核；
      // body 有 id 时任一 ack 节点异 id 即拒（存在性证明不覆盖）。
      if (nodes.some((n) => n[f] != null && String(n[f]) !== String(target)))
        return fail(`ack 节点 ${f} 与写入目标矛盾，不 verified`);
    }
    // 状态按字段组比较：信封 status=done 与业务 state=running 不矛盾，
    // 同组异状态（state running vs stopped）即拒。
    // batch70：服务端 outcome 顶层 state=verified 与 result 实体
    // state=running 是信封终态+业务状态，不判矛盾（done/completed/
    // success/applied 等信封终态词同口径排除出业务状态比较）。
    const ENVELOPE_TERMINAL = new Set(['verified', 'done', 'completed',
      'complete', 'success', 'succeeded', 'ok', 'applied', 'finished']);
    for (const group of [['state','nextState','resultingState'], ['status']]) {
      const states = [...new Set(nodes.flatMap((n) =>
        group.map((f) => n[f]).filter((v) => typeof v === 'string' && v &&
            !ENVELOPE_TERMINAL.has(v.trim().toLowerCase()))
          .map((v) => STATE_GROUP(v) ?? v.toLowerCase())))];
      if (states.length > 1)
        return fail(`ack 节点状态矛盾（${states.join(' ≠ ')}），不 verified`);
    }
    for (const alias of [['id','holdingId'], ['id','alertId'], ['id','deviceId'],
        ...(route === '/api/lock/pending-approve' ? [['req','id','requestId']] : [])]) {
      const vals = [...new Set(nodes.flatMap((n) =>
        alias.map((f) => n[f]).filter((v) => v != null).map(String)))];
      if (vals.length > 1)
        return fail(`ack 节点 ${alias.join('/')} 矛盾，不 verified`);
    }
    for (const bf of ['allow','enabled']) {
      const vals = [...new Set(nodes.filter((n) => typeof n[bf] === 'boolean')
        .map((n) => n[bf]))];
      if (vals.length > 1)
        return fail(`ack 节点 ${bf} 矛盾，不 verified`);
      if (typeof body?.[bf] === 'boolean' && vals.length &&
          vals[0] !== body[bf] && !(route === '/api/paper'))
        return fail(`ack ${bf} 与写入矛盾，不 verified`);
    }
    // batch22 P2 ack 负存在/实体矛盾：ack 自述未移除/未处理/未生效
    // 或实体字段与写入矛盾，readback 再对也不 verified。
    for (const n of nodes) {
      for (const f of ['existed','found','removed','acknowledged','acked',
          'decided','applied','changed','created','updated','deleted','pruned']) {
        if (n[f] === false)
          return fail(`ack 自述 ${f}=false，未生效不 verified`);
      }
      if (route !== '/api/backtest') {
        for (const f of ['affected','affectedCount','removedCount','changedCount']) {
          if (n[f] === 0)
            return fail(`ack 自述 ${f}=0，未生效不 verified`);
        }
      }
      const numField = (obj, fields) => {
        for (const f of fields) if (obj?.[f] != null) return obj[f];
        return null;
      };
      const bodyQty = numField(body, ['qty','quantity','shares']);
      const ackQty = numField(n, ['qty','quantity','shares']);
      if (bodyQty != null && ackQty != null && Number(ackQty) !== Number(bodyQty))
        return fail('ack 实体数量与写入矛盾，不 verified');
      const bodyPrice = numField(body, ['price','cost']);
      const ackPrice = numField(n, ['price','cost']);
      if (bodyPrice != null && ackPrice != null &&
          Number(ackPrice) !== Number(bodyPrice))
        return fail('ack 实体价格与写入矛盾，不 verified');
      for (const f of ['level','note','name','date']) {
        if (body?.[f] != null && n[f] != null && String(n[f]) !== String(body[f]))
          return fail(`ack 实体 ${f} 与写入矛盾，不 verified`);
      }
      const bodyPrefs = body?.prefs ?? body?.preferences;
      const ackPrefs = n.prefs ?? n.preferences;
      if (isPlainObj(bodyPrefs) && isPlainObj(ackPrefs)) {
        for (const [k, v] of Object.entries(bodyPrefs)) {
          if (k in ackPrefs && !safeEq(ackPrefs[k], v))
            return fail('ack 实体 prefs 与写入矛盾，不 verified');
        }
      }
      if (route === '/api/paper') {
        const want = { start: 'running', resume: 'running',
          stop: 'stopped', pause: 'paused' }[body?.action];
        const ackState = STATE_GROUP(n.state ?? n.nextState ?? n.resultingState);
        if (want && ackState && ackState !== want)
          return fail('ack 模拟盘状态与写入动作矛盾，不 verified');
      }
    }
  }
  const base = writePostcondition(route, body, back, { ack });
  if (!base.ok) return base;
  const rows = collectRows(back);
  const absenceProof = (fields, target, label) =>
    (ackBoundId(ack, fields, target) || ackExistenceProof(ack))
      ? { ok: true, checked: label, sufficient: true }
      : fail(`${label}：ack 未绑定目标 id/存在性证明，缺席不证明曾存在并已处理`,
          { bindingRequired: true });
  if (route === '/api/holdings' && body.action === 'remove')
    return absenceProof(['id', 'holdingId'], body.id ?? body.code, '持仓已移除');
  if (route === '/api/lock/revoke')
    return absenceProof(['id', 'deviceId'], body.id, '设备已撤销');
  if (route === '/api/lock/pending-approve') {
    const allowNode = ackNodes(ack).find((n) => typeof n.allow === 'boolean');
    if (allowNode && allowNode.allow !== body.allow)
      return fail('pending-approve ack allow 与写入矛盾');
    return absenceProof(['req', 'id', 'requestId'], body.req, '待审批已处理');
  }
  if (route === '/api/risk-workbench/alerts' &&
      ['ack', 'acknowledge', 'dismiss', 'resolve'].includes(body.action)) {
    const done = ['acked', 'acknowledged', 'dismissed', 'resolved', 'closed'];
    const present = rows.some((n) =>
      String(n.id ?? n.alertId ?? '') === String(body.id) &&
      done.includes(String(n.state ?? n.status ?? '').toLowerCase()));
    if (present) return { ok: true, checked: '提醒状态已处理', sufficient: true };
    return absenceProof(['id', 'alertId'], body.id, '提醒已处理');
  }
  if (route === '/api/lock/devices' && body.action === 'prune') {
    const node = ackNodes(ack).find((n) =>
      Array.isArray(n.prunedIds) || Array.isArray(n.pruned) ||
      Array.isArray(n.removedIds) || Array.isArray(n.removed));
    if (!node)
      return fail('prune：ack 未绑定被清理 id 清单（prunedIds），echo/集合存在不证明已清理',
        { bindingRequired: true });
    const pruned = node.prunedIds ?? node.pruned ?? node.removedIds ?? node.removed;
    if (pruned.some((x) => typeof x !== 'string' && typeof x !== 'number'))
      return fail('prune：ack prunedIds 含非法 id');
    if (new Set(pruned.map(String)).size !== pruned.length)
      return fail('prune：ack prunedIds 重复计数，不 verified');
    const rowIds = rows.map((n) => n.id ?? n.deviceId).filter((x) => x != null)
      .map(String);
    if (pruned.some((x) => rowIds.includes(String(x))))
      return fail('prune：回读集合仍含 ack 声称已清理的设备');
    const remaining = node.remainingCount ?? node.remaining;
    // 中风险：prunedIds 为空时须 remainingCount 绑定回读行数，
    // 空清单+任意集合不证明清理已执行（无可清理时以剩余数证明核对过）
    if (pruned.length === 0 && remaining == null)
      return fail('prune：ack prunedIds 为空且无 remainingCount 绑定，不证明已清理',
        { bindingRequired: true });
    if (remaining != null &&
        (!Number.isSafeInteger(remaining) || remaining !== rowIds.length))
      return fail('prune：ack remainingCount 与回读设备数不一致');
    const count = node.prunedCount ?? node.removedCount;
    if (count != null && count !== pruned.length)
      return fail('prune：ack prunedCount 与 prunedIds 长度矛盾');
    // M1 prune 存在性：prunedIds 清单本身不证明曾存在，须计数/剩余/
    // 存在性证明之一绑定。
    if (pruned.length > 0 && count == null && remaining == null &&
        !ackExistenceProof(ack))
      return fail('prune：ack 无 prunedCount/remainingCount/存在性证明，清单不证明已清理',
        { bindingRequired: true });
    return { ok: true, checked: '设备已清理且回读缺席', sufficient: true };
  }
  if (route === '/api/paper' && body.action === 'toggle') {
    // batch70：服务端 outcome {state:'verified',result,readback} 的
    // 结果状态可在 result 或服务端 readback 节点绑定。
    const ackNode = [...ackNodes(ack),
      ...(isPlainObj(ack?.readback) ? [ack.readback] : []),
      ...(isPlainObj(ack?.readback?.paper) ? [ack.readback.paper] : [])]
      .find((n) =>
        STATE_GROUP(n.state ?? n.status ?? n.nextState ?? n.resultingState));
    if (!ackNode)
      return fail('paper toggle：ack 未绑定结果状态（state/nextState），echo+任意状态不证明翻转',
        { bindingRequired: true });
    if (ackNode.accountId != null && String(ackNode.accountId) !== String(body.accountId))
      return fail('paper toggle：ack accountId 与写入账户矛盾');
    const want = STATE_GROUP(ackNode.state ?? ackNode.status ??
      ackNode.nextState ?? ackNode.resultingState);
    const mine = rows.filter((n) => body.accountId == null ||
      String(n.accountId ?? '') === String(body.accountId));
    if (!mine.some((n) => STATE_GROUP(n.state ?? n.status) === want))
      return fail('paper toggle：本账户回读状态与 ack 结果状态不一致');
    if (mine.some((n) => STATE_GROUP(n.state ?? n.status) &&
        STATE_GROUP(n.state ?? n.status) !== want))
      return fail('paper toggle：回读状态矛盾');
    return { ok: true, checked: 'toggle 结果状态已绑定', sufficient: true };
  }
  if (route === '/api/backtest') {
    // M1：须 runId/jobId 专用运行标识，通用 id 不绑定本次运行
    const bind = ackNodes(ack).map((n) => n.runId ?? n.jobId)
      .find((x) => x != null);
    if (bind == null)
      return fail('backtest：ack 未绑定运行标识（runId/jobId），旧指标不证明本次运行',
        { bindingRequired: true });
    if (!rows.some((n) => String(n.runId ?? n.jobId ?? '') === String(bind)))
      return fail('backtest：回读结果 runId/jobId 与 ack 不绑定');
    return { ok: true, checked: '回测结果绑定本次运行', sufficient: true };
  }
  if (route === '/api/opportunity-radar/receiver' && body.action === 'preferences') {
    const prefs = body.prefs ?? body.preferences ?? {};
    const wantEnabled = body.enabled ?? prefs.enabled;
    // batch22 P3：prefs 与 enabled 须同实体满足，任一权威实体矛盾
    // （receiver 实体 prefs 异值、重复实体 enabled 异值）不拼凑。
    const candidates = [...new Set([back, back?.receiver, back?.data,
      back?.result, back?.data?.receiver, back?.result?.receiver, ...rows]
      .filter(isPlainObj))];
    const prefsOf = (n) => n.prefs ?? n.preferences;
    const prefsMatch = (n) => {
      const rp = prefsOf(n);
      return isPlainObj(rp) && Object.entries(prefs)
        .every(([k, v]) => safeEq(rp[k], v));
    };
    const prefsContradict = (n) => {
      const rp = prefsOf(n);
      return isPlainObj(rp) && Object.entries(prefs)
        .some(([k, v]) => k in rp && !safeEq(rp[k], v));
    };
    const entities = candidates.filter((n) =>
      prefsOf(n) != null || typeof n.enabled === 'boolean' ||
      n === back?.receiver);
    if (entities.some(prefsContradict))
      return fail('receiver：回读实体 prefs 与写入矛盾，不 verified');
    if (wantEnabled != null) {
      const enabledOf = (n) => typeof n.enabled === 'boolean' ? n.enabled
        : (isPlainObj(prefsOf(n)) && typeof prefsOf(n).enabled === 'boolean'
            ? prefsOf(n).enabled : null);
      if (entities.some((n) => enabledOf(n) != null &&
          enabledOf(n) !== wantEnabled))
        return fail('receiver：回读 enabled 与写入矛盾');
      if (!entities.some((n) => prefsMatch(n) && enabledOf(n) === wantEnabled))
        return fail('receiver：prefs 与 enabled 无同实体证明，不 verified');
    } else if (!entities.some(prefsMatch)) {
      return fail('receiver：回读 prefs 与写入不一致');
    }
    return { ok: true, checked: '接收偏好与 enabled 已核对', sufficient: true };
  }
  return base;
}

// 写后回读路由（GET 只读核对）；调用方可传 readRoute/verify 覆盖，默认严格核对。
export const WRITE_READBACK_ROUTES = Object.freeze({
  '/api/backtest': '/api/backtest/result',
  '/api/holdings': '/api/holdings',
  '/api/fast-stock-moves/watch': '/api/fast-stock-moves/watch',
  '/api/opportunity-radar/receiver': '/api/opportunity-radar/receiver',
  '/api/risk-workbench/alerts': '/api/risk-workbench',
  '/api/lock/pending-approve': '/api/lock/pending-list',
  '/api/lock/revoke': '/api/lock/devices',
  '/api/lock/devices': '/api/lock/devices',
  '/api/paper': '/api/paper',
});

const inFlight=new Set();
// batch23b M4 超时判定单一口径（executeWrite/writeReadback 共用语义）
export function isWriteTimeoutError(err) {
  try {
    const code = String(err?.code ?? '').toUpperCase();
    if (code === 'TIMEOUT' || code === 'ETIMEDOUT') return true;
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return true;
    return /(^|[-_\s])timeout$/i.test(String(err?.message || err).trim());
  } catch { return false; }
}

// 红队 P3-A H2 + 未知结果换键强制整改：未知终态强制拦截（不再
// 只靠 note 提示禁止换键）。POST 已发出且终态未知（error-unknown /
// in-progress / pending 类 / invalid-ack / 会话中途吊销 / 回读断链
// readback-failed）登记 pending-unknown（mode:'unknown'）；
// ack 已确认但回读未核对（readback-mismatch / postcondition-failed /
// done-unverified / 服务端 readback-*）登记 mode:'unverified'。
// 槽位含 actor（与服务端幂等 actor 作用域一致，不同主体互不
// 误杀；同 actor 内 holdings/alerts/receiver 另加单例槽，id 与
// code+account、action 别名等目标别名不绕过）。unknown 登记解除
// 前同目标只允许「原幂等键 + 原载荷」，同 actor 换键/改载荷在
// POST 前拒绝零调用；unverified 只拦同载荷换新键（重复落库），
// 改载荷的纠正写不误杀。任一未决登记不匹配即拦截，不因另一条
// 匹配登记放行。done / rejected / conflict 为已知终态解除登记。
// 登记与保留键同为 30 分钟时效。
const pendingUnknown = new Map(); // slot -> Map(key -> entry)
const PENDING_UNKNOWN_TTL_MS = 30 * 60 * 1000;
function writeTargetSlots(actor, route, body) {
  const b = body || {};
  const slot = (target) => `${actor}|${route}|${target}`;
  switch (route) {
    case '/api/fast-stock-moves/watch': return [slot(`code:${b.code}`)];
    case '/api/lock/pending-approve': return [slot(`req:${b.req}`)];
    case '/api/lock/revoke': return [slot(`id:${b.id}`)];
    case '/api/lock/devices': return [slot(`action:${b.action}`)];
    case '/api/holdings': {
      // id 与 code+account 是同一持仓的别名目标，前端无映射表，
      // 加单例槽防别名绕过（unknown 期间全部持仓写停手核对）
      const slots = [slot('singleton')];
      if (b.id != null) slots.push(slot(`id:${b.id}`));
      if (b.code != null) slots.push(slot(`code:${b.code}|${b.accountId ?? ''}`));
      return slots;
    }
    case '/api/risk-workbench/alerts': {
      const slots = [slot('singleton')];
      if (b.id != null) slots.push(slot(`id:${b.id}`));
      if (b.code != null) slots.push(slot(`code:${b.code}`));
      return slots;
    }
    case '/api/opportunity-radar/receiver':
      return [slot('singleton'), slot(`action:${b.action}`)];
    case '/api/paper': return [slot(`account:${b.accountId}`)];
    default: return [slot('singleton')];
  }
}
function prunePendingUnknown(now) {
  for (const [slotKey, entries] of pendingUnknown) {
    for (const [key, entry] of entries)
      if (now - entry.at > PENDING_UNKNOWN_TTL_MS) entries.delete(key);
    if (!entries.size) pendingUnknown.delete(slotKey);
  }
}
// 返回 { matched }（原键原载荷，允许同键重试）或 { blockedBy }
// （同目标已有未知终态且本次换键/改载荷，POST 前拒绝）。
function checkPendingUnknown(actor, route, body, scope, callerKey) {
  prunePendingUnknown(Date.now());
  const entries = [...new Set(writeTargetSlots(actor, route, body)
    .flatMap((slotKey) => [...(pendingUnknown.get(slotKey)?.values()
      ?? [])]))];
  const isMatch = (e) => e.scope === scope &&
    (callerKey == null || callerKey === e.key);
  const matched = entries.find(isMatch) || null;
  // 任一未决登记构成拦截即拦：unknown 拦一切不匹配重试（含换
  // actor/改载荷/换键），unverified 拦同载荷换新键；不因另一条
  // 登记恰好匹配而放行绕过其余未决项。
  const blockedBy = entries.find((e) => !isMatch(e) &&
    (e.mode !== 'unverified' || e.scope === scope));
  if (blockedBy) return { blockedBy, matched };
  return matched ? { matched } : {};
}
function registerPendingUnknown(actor, route, body, scope, key,
    mode = 'unknown') {
  prunePendingUnknown(Date.now());
  const slots = writeTargetSlots(actor, route, body);
  const entry = { key, scope, mode, at: Date.now(), slots };
  for (const slotKey of slots) {
    if (!pendingUnknown.has(slotKey)) pendingUnknown.set(slotKey, new Map());
    pendingUnknown.get(slotKey).set(key, entry);
  }
  return entry;
}
function clearPendingUnknown(entry) {
  if (!entry) return;
  for (const slotKey of entry.slots) {
    const byKey = pendingUnknown.get(slotKey);
    if (byKey?.get(entry.key) === entry) byKey.delete(entry.key);
    if (byKey && !byKey.size) pendingUnknown.delete(slotKey);
  }
}

// 红队 P3-A M3：pending 类是「可能已受理」，归 error-unknown 并
// 带同键提示、登记 pending-unknown，不压 rejected 诱导改参/换键。
// readback-* 只透传已知枚举，自造终态词 fail-closed error-unknown。
const PENDING_ACK_STATES = new Set(['pending', 'queued', 'queue',
  'waiting', 'wait', 'processing', 'accepted', 'accepted-pending',
  'submitted', '处理中', '等待中', '排队中', '待处理', '已受理',
  '受理中', '待确认', '进行中']);
const KNOWN_READBACK_STATES = new Set(['readback-failed',
  'readback-mismatch', 'readback-missing']);
const normAckState = (v) => typeof v === 'string'
  ? v.trim().toLowerCase().replace(/[_\s]+/g, '-') : '';

// 红队 P3-A M2：ack 绑定——裸 {ok:true} 不证明是本次写的确认。
// 须 ok 布尔真值（'true'/1 不算），且回显本次幂等键或目标标识
// （code/req/id/accountId/runId/prunedIds/prefs，新建类 ack 的
// 新 id 经回读再绑定实体）；ack 携带异键即串 ack 拒绝。
function ackBinding(route, body, ack, key) {
  const nodes = [];
  const seen = new Set();
  const collect = (node, depth) => {
    if (!isPlainObj(node) || depth > 4 || seen.has(node)) return;
    seen.add(node); nodes.push(node);
    for (const k of ['data', 'result', 'entity', 'item', 'paper',
        'account', 'receiver', 'body']) collect(node[k], depth + 1);
  };
  collect(ack, 0);
  const okVals = nodes.filter((n) => 'ok' in n).map((n) => n.ok);
  if (okVals.some((v) => typeof v !== 'boolean'))
    return { ok: false, reason: 'ack ok 须布尔值，字符串/数字真值不作写确认' };
  if (!okVals.some((v) => v === true))
    return { ok: false, reason: 'ack 无 ok:true 布尔确认，不报成功' };
  const all = [...new Set([...nodes, ...collectRows(ack)])];
  const keyVals = all.flatMap((n) => [n.idempotencyKey, n.idempotency_key])
    .filter((v) => v != null);
  if (keyVals.some((v) => String(v) !== String(key)))
    return { ok: false, reason: 'ack 回显幂等键与本次不一致（串 ack），不报成功' };
  if (keyVals.length) return { ok: true, boundBy: 'idempotencyKey' };
  const eq = (node, fields, target) => target != null &&
    fields.some((f) => node[f] != null && String(node[f]) === String(target));
  const b = body || {};
  let bound = false;
  switch (route) {
    case '/api/fast-stock-moves/watch':
      bound = all.some((n) => eq(n, ['code'], b.code) &&
        (n.enabled == null || n.enabled === b.enabled));
      break;
    case '/api/lock/pending-approve':
      bound = all.some((n) => eq(n, ['req', 'id', 'requestId'], b.req) &&
        (typeof n.allow !== 'boolean' || n.allow === b.allow));
      break;
    case '/api/lock/revoke':
      bound = all.some((n) => eq(n, ['id', 'deviceId'], b.id));
      break;
    case '/api/lock/devices':
      bound = all.some((n) => ['prunedIds', 'pruned', 'removedIds', 'removed']
        .some((f) => Array.isArray(n[f])));
      break;
    case '/api/holdings':
      bound = all.some((n) =>
        (b.id != null && eq(n, ['id', 'holdingId'], b.id)) ||
        (eq(n, ['code'], b.code) &&
          (n.accountId == null || b.accountId == null ||
            String(n.accountId) === String(b.accountId))) ||
        (b.action === 'add' && b.id == null &&
          (typeof n.id === 'string' && n.id !== '' ||
            typeof n.holdingId === 'string' && n.holdingId !== '')));
      break;
    case '/api/risk-workbench/alerts':
      bound = all.some((n) =>
        (b.id != null && eq(n, ['id', 'alertId'], b.id)) ||
        (b.id == null && eq(n, ['code'], b.code)) ||
        (b.action === 'create' && b.id == null &&
          (typeof n.id === 'string' && n.id !== '' ||
            typeof n.alertId === 'string' && n.alertId !== '')));
      break;
    case '/api/opportunity-radar/receiver': {
      const prefs = b.prefs ?? b.preferences ?? {};
      bound = all.some((n) => {
        const rp = n.prefs ?? n.preferences;
        return isPlainObj(rp) && Object.entries(prefs).length > 0 &&
          Object.entries(prefs).every(([k, v]) => k in rp && safeEq(rp[k], v));
      });
      break;
    }
    case '/api/paper':
      bound = all.some((n) => eq(n, ['accountId'], b.accountId));
      break;
    case '/api/backtest':
      bound = all.some((n) =>
        (typeof n.runId === 'string' && n.runId !== '') ||
        (typeof n.jobId === 'string' && n.jobId !== ''));
      break;
    default:
      bound = false;
  }
  return bound ? { ok: true, boundBy: 'target' }
    : { ok: false, reason: 'ack 未回显幂等键或目标标识，裸 ok 不证明本次写，不报成功' };
}
export async function executeWrite(input = {}) {
  // batch94: null 入参解构 TypeError 掩盖 disabled 判定;
  // timeoutMs 天文值钳 120 秒,不永久 pending。
  let { client, route, role, body, confirmed, writeEnabled,
    readRoute, verify, session, sessionAuthority,
    allowUntrusted = false, requireReadback = true,
    timeoutMs = 30000 } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) timeoutMs = 30000;
  timeoutMs = Math.min(timeoutMs, 120000);
  if (writeEnabled !== true) {
    return {
      ok: false,
      state: "disabled",
      reason: "联调预览禁写，待主工程集成开启"
    };
  }

  if (confirmed !== true) {
    return { ok: false, state: "needs-confirm" };
  }

  // batch28b：正文单遍快照（展开计数+克隆，getter 只读一次）
  let frozenBody;
  if (body == null) frozenBody = body;
  else {
    const snap = snapshotExpanded(body,
      { maxNodes: 20000, maxChars: 256 * 1024, maxDepth: 64 });
    if (!snap.ok)
      return { ok: false, state: 'invalid',
        reason: snap.tooLarge ? '正文展开量超上限' : '正文不可序列化' };
    frozenBody = snap.value;
  }
  // batch70：显式幂等键格式预检（与服务端同一正则）——非法键 POST 前
  // 拒绝，不静默换自动键、不发必然 400 的请求。
  const callerIdemRaw = frozenBody?.idempotencyKey;
  if (callerIdemRaw != null && callerIdemRaw !== '' &&
      !isValidIdempotencyKey(callerIdemRaw))
    return { ok: false, state: 'invalid',
      reason: '显式幂等键格式非法（须 8–128 字符字母/数字/点/下划线/连字符），POST 前拒绝' };
  const callerIdem = isValidIdempotencyKey(callerIdemRaw) ? callerIdemRaw : null;
  if (frozenBody && typeof frozenBody === 'object') delete frozenBody.idempotencyKey;
  const gate = executorSessionGate({ role, session, authority: sessionAuthority, allowUntrusted });
  if (!gate.ok) return { ok: false, state: 'unauthorized', reason: gate.reason };
  role = gate.role;
  // batch24b：POST 后/settle 前复核会话，写期间吊销/降级不报 done
  const regate = () => session == null ? true :
    executorSessionGate({ role, session, authority: sessionAuthority }).ok;
  const revokedMidWrite = (idempotencyKey, result, back) => ({
    ok: false, state: 'error-unknown', reason: 'session-revoked-mid-write',
    idempotencyKey, result: stripSensitive(result),
    readback: back === undefined ? undefined : stripSensitive(back),
    note: 'apply 已执行但会话中途吊销/降级，结果未知；保留幂等键同键重试，禁止换键重写' });
  const plan = planWrite({ route, role, body: frozenBody });

  if (!plan.ok) {
    return {
      ok: false,
      state: "invalid",
      reason: plan.reason,
      route: plan.route,
      method: plan.method,
      body: stripSensitive(plan.body)
    };
  }
  // receiver read 不是写：不发 POST、不报 done；paper 动作 accountId 必填
  // （服务端 executor 另有 accountAuthority 核定路径，前端无此权威）。
  if (plan.route === '/api/opportunity-radar/receiver' && plan.body.action === 'read')
    return { ok: false, state: 'read-not-write', reason: 'receiver read 是只读动作，不走写闭环' };
  if (plan.route === '/api/paper' && plan.body.accountId == null)
    return { ok: false, state: 'invalid', reason: 'paper 动作缺少 accountId，归属无从核定' };

  // batch21 A-H3：核对目标深克隆冻结，POST 中途改写嵌套字段不偷换基准
  const deepFreeze=(v)=>{if(v&&typeof v==='object'){for(const x of Object.values(v))deepFreeze(x);Object.freeze(v);}return v;};
  const verifyBody=deepFreeze(JSON.parse(JSON.stringify(plan.body)));
  // batch26b：回读路由在 POST 前预检——旧口径先落库才发现回读路由
  // 无权限/不存在，写已生效却无法核对。readRoute 同样字符串快照。
  let backRoute = null;
  if (requireReadback === true) {
    backRoute = readRoute != null && readRoute !== ''
      ? (typeof readRoute === 'string' ? readRoute : null)
      : WRITE_READBACK_ROUTES[plan.route];
    if (!backRoute || !permissionFor(role, 'GET', backRoute).allow)
      return { ok: false, state: 'readback-failed',
        reason: '回读路由无权限或不存在，POST 前拒绝，不产生无核对写' };
  }
  const canon=(v)=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
  const flightKey=(gate.sub||role)+'|'+plan.route+'|'+JSON.stringify(canon(verifyBody));
  if(inFlight.has(flightKey))return{ok:false,state:'duplicate-in-flight',reason:'相同写操作在途，拒绝重复提交'};
  inFlight.add(flightKey);
  let idempotencyKey = null;
  let posted = false;
  let pendingCtx = null;
  try {
    const actor = gate.sub || role;
    const idemScope = idempotencyScope(actor, plan.route, verifyBody);
    // 红队 P3-A H2：同目标已有未知终态时，换键/改载荷 POST 前
    // 强制拦截（零调用、不覆盖原保留键）；原键原载荷（含省略键
    // 沿用原键）才放行同键查终态。
    const pending = checkPendingUnknown(actor, plan.route, verifyBody,
      idemScope, callerIdem);
    if (pending.blockedBy) {
      return { ok: false, state: 'error-unknown',
        pendingUnknown: true, blockedByPendingUnknown: true,
        idempotencyKey: pending.blockedBy.key,
        reason: '同目标上一写终态未知（pending-unknown），换键/改载荷重试已拦截，未发请求',
        note: '结果未知（可能已落库）；只能用原幂等键+原载荷同键重试查终态，禁止换键或改载荷重写' };
    }
    if (typeof client?.api !== "function") throw new TypeError("client.api必须为函数");
    idempotencyKey = retainIdempotencyKey(idemScope,
      callerIdem ?? pending.matched?.key ?? null);
    pendingCtx = { actor, route: plan.route, body: verifyBody,
      scope: idemScope, key: idempotencyKey };
    let pendingEntry = pending.matched || null;
    const markPendingUnknown = (mode = 'unknown') => {
      pendingEntry = registerPendingUnknown(actor, plan.route, verifyBody,
        idemScope, idempotencyKey, mode);
    };
    const settlePendingUnknown = () => {
      clearPendingUnknown(pendingEntry); pendingEntry = null;
    };
    // 前端超时（第五轮）：POST 迟到落库不可取消，超时按结果未知处理、
    // 保留幂等键，重试同键由服务端幂等去重，禁止换键重写。
    const callApi = async (route2, opts, label) => {
      const ctrl = new AbortController();
      let timer = null;
      try {
        return await Promise.race([
          Promise.resolve().then(() => client.api(route2, { ...opts, signal: ctrl.signal })),
          new Promise((_, rej) => {
            timer = setTimeout(() => { ctrl.abort(); rej(new Error(label + '-timeout')); }, timeoutMs);
          }),
        ]);
      } finally { if (timer) clearTimeout(timer); }
    };
    let result;
    posted = true;
    try {
      // batch70：confirm:true 随 POST 下传，client 若是 runtime 请求层，
      // 其 POST 写守卫（confirm+合法幂等键）可核对，不被自家守卫误拦。
      result = await callApi(plan.route, { method: "POST", role, confirm: true,
        body: { ...JSON.parse(JSON.stringify(verifyBody)), idempotencyKey },
        headers: { 'x-idempotency-key': idempotencyKey } }, 'write');
    } catch (err) {
      // batch70 L10-01：POST 已发出后一切传输异常（超时/断链
      // ECONNRESET/stale-generation/abort 等）默认 error-unknown——
      // 无法证明未落库时不报普通 error 诱导换键重写；同键重试查终态。
      markPendingUnknown();
      return { ok: false, state: 'error-unknown',
        reason: redactText((err && err.message) || err), idempotencyKey,
        note: UNKNOWN_WRITE_NOTE };
    }

    // batch26b：POST 后全部返回带 idempotencyKey，调用方同键重试查
    // 终态，不因拿不到键而换键重写（与 writeReadback 同口径）。
    // 正向 ack：无确认对象（undefined/标量）不得报成功；POST 已发出，
    // 落库可能性未排除，附禁止换键提示（batch70）。
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      markPendingUnknown();
      return { ok: false, state: "invalid-ack", idempotencyKey,
        reason: '写无正向确认，不报成功', note: UNKNOWN_WRITE_NOTE };
    }
    // batch28b：ack 展开量预扫描先于信封/脱敏，DAG ack 不挂死前端
    if (expandedTooLarge(result,
        { maxNodes: 5000, maxChars: 1024 * 1024, maxDepth: 64 })) {
      markPendingUnknown();
      return { ok: false, state: 'invalid-ack', idempotencyKey,
        reason: '写确认展开量超上限，不报成功', note: UNKNOWN_WRITE_NOTE };
    }
    // 红队 P3-A M3：pending 类归 error-unknown 带同键提示并登记
    // pending-unknown，不压 rejected；自造 readback-* 终态词不
    // 透传，fail-closed error-unknown（已知枚举仍走下方透传）。
    const ackState = [normAckState(result.state),
      normAckState(result.status)].find((s) =>
        PENDING_ACK_STATES.has(s) ||
        PENDING_ACK_STATES.has(s.replace(/-/g, ''))) ||
      normAckState(result.state);
    if (PENDING_ACK_STATES.has(ackState) ||
        PENDING_ACK_STATES.has(ackState.replace(/-/g, ''))) {
      markPendingUnknown();
      return { ok: false, state: 'error-unknown', idempotencyKey,
        result: stripSensitive(result),
        reason: `服务端写仍在处理/待确认（${ackState}），可能已受理，按结果未知处理`,
        note: '结果未知（可能已受理/落库）；保留幂等键，同键重试查终态，禁止换键或改载荷重写' };
    }
    if (ackState.startsWith('readback-') &&
        !KNOWN_READBACK_STATES.has(ackState)) {
      markPendingUnknown();
      return { ok: false, state: 'error-unknown', idempotencyKey,
        result: stripSensitive(result),
        reason: `服务端写终态 ${ackState} 不在已知 readback 枚举，fail-closed 按结果未知处理`,
        note: UNKNOWN_WRITE_NOTE };
    }
    // batch70 L10-04：服务端终态透传——error-unknown/in-progress/
    // conflict/已知 readback-* 不压 rejected，未知 state fail-closed
    // error-unknown；均保留幂等键同键查终态，禁止换键。未知类
    // 登记 pending-unknown 强制拦截换键/改载荷（H2）；conflict
    // 是已知终态，解除登记；readback-failed/mismatch/missing 是
    // ack 已确认的已知态，不登记。
    const serverState = classifyServerWriteState(result);
    if (serverState) {
      if (serverState.state === 'conflict') settlePendingUnknown();
      else markPendingUnknown(KNOWN_READBACK_STATES.has(serverState.state)
        ? 'unverified' : 'unknown');
      return { ok: false, state: serverState.state, idempotencyKey,
        result: stripSensitive(result),
        reason: serverState.unknownState
          ? `服务端写终态 ${serverState.unknownState} 未知，fail-closed 按结果未知处理`
          : redactText(result?.reason ?? result?.error?.message ??
              result?.error ?? `服务端写终态 ${serverState.state}`),
        note: serverState.state === 'in-progress'
          ? '服务端写在途；保留幂等键同键等待/轮询查终态，禁止换键或新建提交'
          : serverState.state === 'conflict'
            ? '同幂等键载荷冲突；停手核对载荷，禁止换键绕过去重重提'
            : UNKNOWN_WRITE_NOTE };
    }
    const ackEnv = validateEnvelope(result, { kind: 'ack' });
    if (!ackEnv.ok) {
      // rejected 是已知终态解除登记；invalid-ack 结果未知登记拦截
      if (ackEnv.state === 'rejected') settlePendingUnknown();
      else markPendingUnknown();
      return { ok: false, state: ackEnv.state === 'rejected' ? 'rejected' : 'invalid-ack',
        idempotencyKey, result: stripSensitive(result), reason: ackEnv.reason,
        ...(ackEnv.state === 'rejected' ? {} : { note: UNKNOWN_WRITE_NOTE }) };
    }
    // 业务拒绝（ok:false/allowed:false/error）不得报成功；已知
    // 终态，解除 pending-unknown 登记。
    if (businessRejection(result)) {
      settlePendingUnknown();
      return { ok: false, state: "rejected", idempotencyKey, result: stripSensitive(result),
        reason: redactText(result?.error?.message ?? result?.error ?? result?.reason ?? '业务拒绝') };
    }
    if (!regate()) { markPendingUnknown(); return revokedMidWrite(idempotencyKey, result); }
    // 红队 P3-A M2：ack 绑定是 done 门（见回读核对后）；无回读
    // 路径同样须绑定，裸 ok 不报 done-unverified 冒充已确认。
    const binding = ackBinding(plan.route, verifyBody, result, idempotencyKey);
    if (requireReadback !== true) {
      if (!binding.ok) {
        markPendingUnknown();
        return { ok: false, state: 'invalid-ack', idempotencyKey,
          result: stripSensitive(result), reason: binding.reason,
          note: UNKNOWN_WRITE_NOTE };
      }
      markPendingUnknown('unverified');
      return { ok: false, state: "done-unverified", trusted: false, idempotencyKey, result: stripSensitive(result),
        note: '未回读核对，不作成功签收；同载荷禁止换键重写' };
    }
    let back;
    try {
      back = await callApi(backRoute, { method: "GET", role }, 'readback');
    } catch (err) {
      markPendingUnknown();
      return { ok: false, state: "readback-failed", result: stripSensitive(result),
        reason: redactText((err && err.message) || err), idempotencyKey,
        note: 'apply 已执行但回读失败/超时，结果未知；保留幂等键，同键重试查终态，禁止换键重写' };
    }
    if (expandedTooLarge(back,
        { maxNodes: 5000, maxChars: 1024 * 1024, maxDepth: 64 })) {
      markPendingUnknown();
      return { ok: false, state: "readback-failed", idempotencyKey,
        result: stripSensitive(result),
        reason: '回读展开量超上限，未核对不报成功' };
    }
    if (businessRejection(back) ||
        !validateEnvelope(Array.isArray(back) ? { items: back } : back).ok) {
      markPendingUnknown();
      return { ok: false, state: "readback-failed", idempotencyKey, result: stripSensitive(result),
        readback: stripSensitive(back), reason: '回读信封不通过/业务拒绝' };
    }
    let verified;
    const post = writeVerification(plan.route, verifyBody, back, result);
    const strictOk = strictReadbackMatch(verifyBody, back);
    try {
      verified = post.ok && (typeof verify === 'function'
        ? verify(JSON.parse(JSON.stringify(back ?? null)),
            JSON.parse(JSON.stringify(result ?? null))) === true
        : (strictOk || post.sufficient === true));
    } catch { verified = false; }
    if (!post.ok) {
      markPendingUnknown('unverified');
      return { ok: false, state: 'postcondition-failed', idempotencyKey, result: stripSensitive(result),
        readback: stripSensitive(back), reason: post.reason };
    }
    if (!verified) {
      markPendingUnknown('unverified');
      return { ok: false, state: "readback-mismatch", idempotencyKey, result: stripSensitive(result),
        readback: stripSensitive(back), reason: '回读与写入不一致，不报成功' };
    }
    // 红队 P3-A M2：回读匹配不替代 ack 身份——ack 须 ok 布尔
    // 真值且回显幂等键/目标标识，裸 ok/串 ack 即便回读匹配也
    // 不报 done；结果未知登记 pending-unknown，只能原键原载荷
    // 重试查终态。
    if (!binding.ok) {
      markPendingUnknown();
      return { ok: false, state: 'invalid-ack', idempotencyKey,
        result: stripSensitive(result), readback: stripSensitive(back),
        reason: binding.reason, note: UNKNOWN_WRITE_NOTE };
    }
    // 前端信任口径（第五轮）：浏览器内自建 authority 与集成方权威代码层
    // 不可区分，gate 通过只证明本地登记一致，永不标 trusted；无会话
    // allowUntrusted 路径即便回读一致也不报 done（身份未验证，服务端
    // 才是授权真源），降级 done-unverified 且不释放幂等键。
    if (!gate.registered) {
      markPendingUnknown('unverified');
      return { ok: false, state: "done-unverified", trusted: false, idempotencyKey,
        result: stripSensitive(result), readback: stripSensitive(back),
        note: '身份未经服务端会话验证（allowUntrusted），回读一致也不作成功签收' };
    }
    if (!regate()) { markPendingUnknown(); return revokedMidWrite(idempotencyKey, result, back); }
    settlePendingUnknown();
    settleIdempotencyKey(idemScope, true);
    return { ok: true, state: "done", trusted: false, authorityRegistered: true,
      idempotencyKey, result: stripSensitive(result), readback: stripSensitive(back),
      note: '前端登记核对通过不等于服务端授权，服务端仍须验 token/会话' };
  } catch (err) {
    // batch25b：POST 已发后的意外异常结果未知，保留幂等键禁止换键重写；
    // 登记 pending-unknown 强制拦截换键/改载荷（H2）。
    if (posted && pendingCtx)
      registerPendingUnknown(pendingCtx.actor, pendingCtx.route,
        pendingCtx.body, pendingCtx.scope, pendingCtx.key);
    return {
      ok: false,
      state: posted ? "error-unknown" : "error",
      reason: redactText((err && err.message) || err),
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(posted ? { note: '写请求已发出后异常，结果未知；保留幂等键，同键重试查终态，禁止换键重写' } : {})
    };
  } finally { inFlight.delete(flightKey); }
}

const CARD_ACTIONS = Object.freeze({
  C15: [
    { route: "/api/lock/pending-approve", label: "审批待处理请求" },
    { route: "/api/lock/revoke", label: "撤销锁定" },
    { route: "/api/lock/devices", label: "清理设备" }
  ],
  C25: [
    { route: "/api/holdings", label: "持仓操作" }
  ],
  C28: [
    { route: "/api/paper", label: "模拟盘操作" }
  ],
  C38: [
    { route: "/api/opportunity-radar/receiver", label: "雷达接收设置" }
  ],
  C35: [
    { route: "/api/risk-workbench/alerts", label: "风险提醒操作" }
  ]
});

export function writeCardActions(cardId) {
  return (CARD_ACTIONS[cardId] || []).map(({ route, label }) => ({
    route,
    label,
    requiresConfirm: true,
    autoCall: false
  }));
}