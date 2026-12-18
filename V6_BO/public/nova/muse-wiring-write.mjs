import { WRITE_ROUTES, permissionFor } from './muse-wiring-permissions.mjs';
import { isSensitiveKey, redactText, stripSensitive } from './muse-wiring-sensitive.mjs';
import { businessRejection, strictReadbackMatch } from './muse-wiring-runtime.mjs';
import { validateEnvelope, writePostcondition, executorSessionGate,
  idempotencyScope, retainIdempotencyKey, settleIdempotencyKey } from './muse-wiring-envelope.mjs';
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

export function planWrite({ route, role, body } = {}) {
  const method = "POST";
  const normalizedBody = body == null ? {} : body;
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
  if (b.code != null && typeof b.code !== 'string')
    return { ...result, reason: 'code必须是字符串六位数字' };
  for (const k of ['name','accountId','id','level','note']) {
    if (b[k] != null && (typeof b[k] !== 'string' || b[k].length > 500))
      return { ...result, reason: `${k}必须是长度≤500的字符串` };
  }
  if (b.date != null && (typeof b.date !== 'string' || !isStrictDateString(b.date) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(b.date)))
    return { ...result, reason: 'date必须是合法日历日YYYY-MM-DD' };
  if (spec.allowed) { const extra=Object.keys(normalizedBody).filter(k=>!spec.allowed.includes(k)); if(extra.length)return{...result,reason:`多余字段不允许：${extra.join('、')}`}; }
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
    if (isSensitiveKey(key)) return `正文不得携带敏感字段：${key}`;
    if (depth > 0 && ['role','accountid','subject','sub'].includes(key.toLowerCase()))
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
export async function executeWrite({
  client,
  route,
  role,
  body,
  confirmed,
  writeEnabled,
  readRoute,
  verify,
  session,
  sessionAuthority,
  allowUntrusted = false,
  requireReadback = true
} = {}) {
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

  let frozenBody;
  try {
    const raw = JSON.stringify(body ?? null, (k, v) => {
      if (typeof v === 'bigint' || (typeof v === 'number' && !Number.isFinite(v)))
        throw new TypeError('正文含非有限数值/BigInt');
      return v;
    });
    frozenBody = body == null ? body : JSON.parse(raw);
  } catch (err) {
    return { ok: false, state: 'invalid', reason: redactText(err?.message || err) };
  }
  const callerIdem = typeof frozenBody?.idempotencyKey === 'string' && frozenBody.idempotencyKey
    ? frozenBody.idempotencyKey : null;
  if (frozenBody && typeof frozenBody === 'object') delete frozenBody.idempotencyKey;
  const gate = executorSessionGate({ role, session, authority: sessionAuthority, allowUntrusted });
  if (!gate.ok) return { ok: false, state: 'unauthorized', reason: gate.reason };
  role = gate.role;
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

  const canon=(v)=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
  const flightKey=(gate.sub||role)+'|'+plan.route+'|'+JSON.stringify(canon(plan.body));
  if(inFlight.has(flightKey))return{ok:false,state:'duplicate-in-flight',reason:'相同写操作在途，拒绝重复提交'};
  inFlight.add(flightKey);
  try {
    if (typeof client?.api !== "function") throw new TypeError("client.api必须为函数");
    const idemScope = idempotencyScope(gate.sub || role, plan.route, plan.body);
    const idempotencyKey = retainIdempotencyKey(idemScope, callerIdem);
    const result = await client.api(plan.route, { method: "POST", role,
      body: { ...plan.body, idempotencyKey },
      headers: { 'x-idempotency-key': idempotencyKey } });

    // 正向 ack：无确认对象（undefined/标量）不得报成功
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      return { ok: false, state: "rejected", reason: '写无正向确认，不报成功' };
    }
    const ackEnv = validateEnvelope(result, { kind: 'ack' });
    if (!ackEnv.ok) {
      return { ok: false, state: ackEnv.state === 'rejected' ? 'rejected' : 'invalid-ack',
        result: stripSensitive(result), reason: ackEnv.reason };
    }
    // 业务拒绝（ok:false/allowed:false/error）不得报成功
    if (businessRejection(result)) {
      return { ok: false, state: "rejected", result: stripSensitive(result),
        reason: redactText(result?.error?.message ?? result?.error ?? result?.reason ?? '业务拒绝') };
    }
    if (requireReadback !== true) {
      return { ok: false, state: "done-unverified", trusted: gate.trusted === true, result: stripSensitive(result),
        note: '未回读核对，不作成功签收' };
    }
    const backRoute = readRoute || WRITE_READBACK_ROUTES[plan.route];
    if (backRoute && !permissionFor(role, 'GET', backRoute).allow) {
      return { ok: false, state: "readback-failed", result: stripSensitive(result),
        reason: '回读路由无权限，不报成功' };
    }
    if (!backRoute) {
      return { ok: false, state: "readback-failed", result: stripSensitive(result),
        reason: '无回读路由，无法核对，不报成功' };
    }
    let back;
    try {
      back = await client.api(backRoute, { method: "GET", role });
    } catch (err) {
      return { ok: false, state: "readback-failed", result: stripSensitive(result),
        reason: redactText((err && err.message) || err) };
    }
    if (businessRejection(back) ||
        !validateEnvelope(Array.isArray(back) ? { items: back } : back).ok) {
      return { ok: false, state: "readback-failed", result: stripSensitive(result),
        readback: stripSensitive(back), reason: '回读信封不通过/业务拒绝' };
    }
    let verified;
    const post = writePostcondition(plan.route, plan.body, back, { ack: result });
    try {
      verified = post.ok && (typeof verify === 'function'
        ? verify(back, result) === true
        : (strictReadbackMatch(plan.body, back) || post.sufficient === true));
    } catch { verified = false; }
    if (!post.ok) {
      return { ok: false, state: 'postcondition-failed', result: stripSensitive(result),
        readback: stripSensitive(back), reason: post.reason };
    }
    if (!verified) {
      return { ok: false, state: "readback-mismatch", result: stripSensitive(result),
        readback: stripSensitive(back), reason: '回读与写入不一致，不报成功' };
    }
    settleIdempotencyKey(idemScope, true);
    return { ok: true, state: "done", trusted: gate.trusted, result: stripSensitive(result), readback: stripSensitive(back) };
  } catch (err) {
    return {
      ok: false,
      state: "error",
      reason: redactText((err && err.message) || err)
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