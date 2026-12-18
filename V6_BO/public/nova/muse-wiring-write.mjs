export const WRITE_ROUTES = Object.freeze([
  "/api/backtest",
  "/api/holdings",
  "/api/fast-stock-moves/watch",
  "/api/opportunity-radar/receiver",
  "/api/risk-workbench/alerts",
  "/api/lock/pending-approve",
  "/api/lock/revoke",
  "/api/lock/devices",
  "/api/paper"
]);

const SPECS = {
  "/api/backtest": { access: "E", empty: true },
  "/api/holdings": { access: "E", required: ["action"] },
  "/api/fast-stock-moves/watch": {
    access: "E",
    required: ["code", "enabled"],
    code: true,
    booleans: ["enabled"]
  },
  "/api/opportunity-radar/receiver": {
    access: "V",
    required: ["action"],
    actions: ["read", "preferences"]
  },
  "/api/risk-workbench/alerts": {
    access: "E",
    required: ["action"]
  },
  "/api/lock/pending-approve": {
    access: "E",
    required: ["req", "allow"],
    booleans: ["allow"]
  },
  "/api/lock/revoke": {
    access: "E",
    required: ["id"]
  },
  "/api/lock/devices": {
    access: "E",
    required: ["action"],
    actions: ["prune"]
  },
  "/api/paper": {
    access: "E",
    required: ["action"]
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

  const roleAllowed =
    spec.access === "E"
      ? role === "edit"
      : role === "edit" || role === "view";

  if (!roleAllowed) {
    return {
      ...result,
      reason:
        spec.access === "E"
          ? "该写操作需要edit角色"
          : "该写操作需要edit或view角色"
    };
  }

  if (
    typeof normalizedBody !== "object" ||
    Array.isArray(normalizedBody)
  ) {
    return { ...result, reason: "正文必须是对象" };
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

  return { ...result, ok: true };
}

export async function executeWrite({
  client,
  route,
  role,
  body,
  confirmed,
  writeEnabled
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

  const plan = planWrite({ route, role, body });

  if (!plan.ok) {
    return {
      ok: false,
      state: "invalid",
      reason: plan.reason,
      route: plan.route,
      method: plan.method,
      body: plan.body
    };
  }

  try {
    // 真实 client 契约仅 {api(path,{method,body}),invalidate}，无 post/request（第一轮自查 F2）
    if (typeof client?.api !== "function") throw new TypeError("client.api必须为函数");
    const result = await client.api(plan.route, { method: "POST", body: plan.body });

    return { ok: true, state: "done", result };
  } catch (err) {
    return {
      ok: false,
      state: "error",
      reason: String((err && err.message) || err)
    };
  }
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