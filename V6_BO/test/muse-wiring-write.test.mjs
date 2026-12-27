import test from "node:test";
import assert from "node:assert/strict";
import { WRITE_ROUTES, planWrite, executeWrite, writeCardActions } from "../public/nova/muse-wiring-write.mjs";
import { createSessionTrustAuthority } from "../public/nova/muse-wiring-envelope.mjs";

test("敏感路由不入白名单", () => {
  for (const r of ["/api/test-push", "/api/config", "/api/lock/change", "/api/settings/feishu", "/api/source", "/api/release/publish", "/api/auth/code"])
    assert.equal(WRITE_ROUTES.includes(r), false, r);
  assert.equal(planWrite({ route: "/api/test-push", role: "edit", body: {} }).ok, false);
});

test("角色与必填校验", () => {
  assert.equal(planWrite({ route: "/api/holdings", role: "view", body: { action: "add" } }).ok, false);
  assert.equal(planWrite({ route: "/api/holdings", role: "edit", body: {} }).ok, false);
  assert.equal(planWrite({ route: "/api/holdings", role: "edit", body: { action: "add" } }).ok, false); // 架构轮：per-action 必填 code
  assert.equal(planWrite({ route: "/api/holdings", role: "edit", body: { action: "add", code: "600000", qty: 100 } }).ok, true); // 第三轮：add 必填数量
  assert.equal(planWrite({ route: "/api/backtest", role: "edit", body: { x: 1 } }).ok, false);
  assert.equal(planWrite({ route: "/api/backtest", role: "edit", body: {} }).ok, true);
  assert.equal(planWrite({ route: "/api/fast-stock-moves/watch", role: "edit", body: { code: "123", enabled: true } }).ok, false);
  assert.equal(planWrite({ route: "/api/fast-stock-moves/watch", role: "edit", body: { code: "600000", enabled: "yes" } }).ok, false);
  assert.equal(planWrite({ route: "/api/opportunity-radar/receiver", role: "view", body: { action: "read" } }).ok, false); // view 仅白名单读
  assert.equal(planWrite({ route: "/api/opportunity-radar/receiver", role: "edit", body: { action: "read" } }).ok, true);
  assert.equal(planWrite({ route: "/api/opportunity-radar/receiver", role: "edit", body: { action: "hack" } }).ok, false);
});

test("预览禁写与未确认不调用", async () => {
  let calls = 0;
  const client = { api: async () => { calls++; return { ok: true }; } }; // 真实契约无post
  const a = await executeWrite({ client, route: "/api/holdings", role: "edit", body: { action: "add" }, confirmed: true, writeEnabled: false });
  assert.equal(a.state, "disabled"); assert.equal(calls, 0);
  const b = await executeWrite({ client, route: "/api/holdings", role: "edit", body: { action: "add" }, confirmed: false, writeEnabled: true });
  assert.equal(b.state, "needs-confirm"); assert.equal(calls, 0);
});

test("开启且确认后实调，失败如实", async () => {
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub: "u1", role: "edit", sid: "s1", expiresAt: Date.now() + 1e6 });
  const ok = await executeWrite({ client: { api: async (r, opts) => opts.method === "POST" ? { ok: true, r, method: opts.method, body: opts.body } : { ok: true, paper: { accountId: "paper-a", state: "running" } } }, route: "/api/paper", role: "edit", body: { action: "start", accountId: "paper-a" }, confirmed: true, writeEnabled: true, session, sessionAuthority: authority });
  assert.equal(ok.state, "done"); assert.equal(ok.result.method, "POST"); assert.equal(ok.result.body.action, "start"); assert.ok(ok.result.body.idempotencyKey);
  const err = await executeWrite({ client: { api: async () => { throw new Error("403 权限不足"); } }, route: "/api/paper", role: "edit", body: { action: "toggle", accountId: "paper-a" }, confirmed: true, writeEnabled: true, allowUntrusted: true });
  assert.equal(err.state, "error-unknown"); // batch70 POST 传输异常未知终态 assert.match(err.reason, /403/);
});

test("写卡动作清单", () => {
  assert.deepEqual(writeCardActions("C15").map(a=>a.route),["/api/lock/revoke","/api/lock/devices"]);
  assert.ok(writeCardActions("C15").every(a=>a.requiresConfirm&&!a.autoCall));
  assert.deepEqual(writeCardActions("C25"), []);
  assert.deepEqual(writeCardActions("C08").map(a=>a.route), ["/api/holdings"]);
  assert.ok(writeCardActions("C08").every(a => a.requiresConfirm && !a.autoCall));
  assert.deepEqual(writeCardActions("C01"), []);
});

// 红队 P3-A H2/M2/M3 永久回归（内存 mock，零真实 POST）。
const mkSess = (sub) => {
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub, role: "edit", sid: "s-" + sub, expiresAt: Date.now() + 1e6 });
  return { session, sessionAuthority: authority };
};
const WBASE = { role: "edit", confirmed: true, writeEnabled: true };

test("P3A-H2 未知后换键/改载荷强制拦截 apply仍1，同键原载荷恢复", async () => {
  // 旧审批必须在发出请求前拒绝。仍有效的关注开关承接同一实体的未知结果、换键及重放验证。
  let calls=0;
  for(const route of ["/api/lock/pending-approve","/api/lock/pending-list"]){
    const denied=await executeWrite({client:{api:async()=>{calls++;}},route,
      body:{req:"r1",allow:true},...WBASE,...mkSess("retired")});
    assert.equal(denied.ok,false);
    assert.equal(denied.state,"invalid");
  }
  assert.equal(calls,0);
  for (const mode of ["new-key", "changed-body"]) {
    let apply = 0, posts = 0, first = true, enabled = false;
    const seen = new Set();
    const client = { api: async (r, o) => {
      if (o.method !== "POST") return { ok:true, items:[{code:"600000",enabled}] };
      posts++;
      if (!seen.has(o.body.idempotencyKey)) { seen.add(o.body.idempotencyKey); apply++; enabled=o.body.enabled; }
      if (first) { first = false; throw new Error("ECONNRESET"); } // 落库后断链
      return { ok: true, items: enabled ? [{code:o.body.code}] : [], idempotencyKey:o.body.idempotencyKey };
    } };
    const s = mkSess("h2-" + mode);
    const route = "/api/fast-stock-moves/watch";
    const a = await executeWrite({ client, route, body: { code: "600000", enabled: true }, ...WBASE, ...s });
    assert.equal(a.state, "error-unknown", mode);
    assert.equal(apply, 1, mode);
    const retryBody = mode === "new-key"
      ? { code: "600000", enabled: true, idempotencyKey: "brand-new-key-1" }
      : { code: "600000", enabled: false };
    const blocked = await executeWrite({ client, route, body: retryBody, ...WBASE, ...s });
    assert.equal(blocked.ok, false, mode);
    assert.equal(blocked.state, "error-unknown", mode);
    assert.equal(blocked.blockedByPendingUnknown, true, mode);
    assert.equal(blocked.idempotencyKey, a.idempotencyKey, mode + " 返回原键");
    assert.equal(posts, 1, mode + " 拦截零POST");
    assert.equal(apply, 1, mode + " apply仍1");
    // 对照：原键原载荷（省略键沿用原键）放行查终态，done 后解除登记
    const done = await executeWrite({ client, route, body: { code: "600000", enabled: true }, ...WBASE, ...s });
    assert.equal(done.state, "done", mode);
    assert.equal(done.idempotencyKey, a.idempotencyKey, mode);
    assert.equal(apply, 1, mode + " 同键重放不重复apply");
    const after = await executeWrite({ client, route, body: { code: "600000", enabled: false, idempotencyKey: "after-done-key-1" }, ...WBASE, ...s });
    assert.equal(after.state, "done", mode + " 已知终态后解除拦截");
    assert.equal(apply, 2); assert.equal(enabled, false);
  }
});

test("P3A-H2 服务端error-unknown/pending后换键同样拦截", async () => {
  for (const st of ["error-unknown", "pending"]) {
    let posts = 0;
    const client = { api: async (r, o) => {
      if (o.method !== "POST") return { ok: true, items: [{ code: "600000", enabled: true }] };
      posts++;
      return posts === 1 ? { ok: true, state: st }
        : { ok: true, code: "600000", enabled: true, idempotencyKey: o.body.idempotencyKey };
    } };
    const s = mkSess("h2srv-" + st);
    const route = "/api/fast-stock-moves/watch";
    const body = { code: "600000", enabled: true };
    const a = await executeWrite({ client, route, body, ...WBASE, ...s });
    assert.equal(a.state, "error-unknown", st);
    const blocked = await executeWrite({ client, route, body: { ...body, idempotencyKey: "another-key-123" }, ...WBASE, ...s });
    assert.equal(blocked.blockedByPendingUnknown, true, st);
    assert.equal(posts, 1, st + " 拦截零POST");
    const done = await executeWrite({ client, route, body, ...WBASE, ...s });
    assert.equal(done.state, "done", st + " 同键恢复");
    assert.equal(done.idempotencyKey, a.idempotencyKey, st);
  }
});

test("P3A-M2 ack绑key/目标且ok布尔，裸ok不done", async () => {
  const route = "/api/fast-stock-moves/watch";
  const cases = [
    [{ ok: true }, "invalid-ack"],
    [{ ok: "true", code: "600000", enabled: true }, "invalid-ack"],
    [{ ok: 1, code: "600000", enabled: true }, "invalid-ack"],
    [{ ok: true, state: "" }, "invalid-ack"],
    [{ ok: true, code: "600000", enabled: true, idempotencyKey: "other-key-123" }, "invalid-ack"], // 串ack
    [{ ok: true, code: "600000", enabled: true }, "done"], // 目标回显
  ];
  for (const [i, [ack, want]] of cases.entries()) {
    const client = { api: async (r, o) => o.method === "POST" ? ack
      : { ok: true, items: [{ code: "600000", enabled: true }] } };
    const r = await executeWrite({ client, route, body: { code: "600000", enabled: true }, ...WBASE, ...mkSess("m2-" + i) });
    assert.equal(r.state, want, JSON.stringify(ack));
    assert.equal(r.ok, want === "done", JSON.stringify(ack));
  }
  // 幂等键回显绑定（无目标字段也成立）
  const keyEcho = { api: async (r, o) => o.method === "POST"
    ? { ok: true, idempotencyKey: o.body.idempotencyKey }
    : { ok: true, items: [{ code: "600000", enabled: true }] } };
  const kr = await executeWrite({ client: keyEcho, route, body: { code: "600000", enabled: true }, ...WBASE, ...mkSess("m2-key") });
  assert.equal(kr.state, "done");
  // 回读数组包装 + 裸ack 仍不done
  const arrBack = { api: async (r, o) => o.method === "POST" ? { ok: true }
    : [{ code: "600000", enabled: true }] };
  const ar = await executeWrite({ client: arrBack, route, body: { code: "600000", enabled: true }, ...WBASE, ...mkSess("m2-arr") });
  assert.notEqual(ar.state, "done");
  assert.equal(ar.ok, false);
});

test("P3A-M3 pending归error-unknown带同键提示，自造readback词不透传", async () => {
  const route = "/api/fast-stock-moves/watch";
  const body = { code: "600000", enabled: true };
  for (const st of ["pending", "queued", "processing"]) {
    const client = { api: async (r, o) => o.method === "POST" ? { ok: true, state: st }
      : { ok: true, items: [{ code: "600000", enabled: true }] } };
    const r = await executeWrite({ client, route, body, ...WBASE, ...mkSess("m3-" + st) });
    assert.equal(r.state, "error-unknown", st);
    assert.equal(r.ok, false, st);
    assert.match(r.note, /同键/, st);
    assert.match(r.note, /禁止换键/, st);
    assert.ok(r.idempotencyKey, st);
  }
  const xyz = await executeWrite({ client: { api: async () => ({ ok: false, state: "readback-xyz" }) },
    route, body, ...WBASE, ...mkSess("m3-xyz") });
  assert.equal(xyz.state, "error-unknown");
  assert.match(xyz.note, /禁止换键/);
  // 已知 readback 枚举仍透传
  const known = await executeWrite({ client: { api: async () => ({ ok: false, state: "readback-failed" }) },
    route, body, ...WBASE, ...mkSess("m3-known") });
  assert.equal(known.state, "readback-failed");
});

// 红队 P3-A 高：未知结果换键强制残余绕过（原反例复跑）。
// 此前 readback-failed/mismatch 未登记 pending-unknown，同载荷
// 换新键可重复落库；holdings id 与 code+account 别名目标可绕
// 同目标拦截。
test("P3A-H2b 回读失败/不一致后同载荷换键拦截，同键恢复", async () => {
  const route = "/api/fast-stock-moves/watch";
  const body = { code: "600000", enabled: true };
  // readback-failed（回读断链，结果未知）
  {
    let posts = 0, gets = 0;
    const client = { api: async (r, o) => {
      if (o.method === "POST") { posts++;
        return { ok: true, code: "600000", enabled: true,
          idempotencyKey: o.body.idempotencyKey }; }
      gets++;
      if (gets === 1) throw new Error("ECONNRESET");
      return { ok: true, items: [{ code: "600000", enabled: true }] };
    } };
    const s = mkSess("h2b-readback");
    const a = await executeWrite({ client, route, body, ...WBASE, ...s });
    assert.equal(a.state, "readback-failed");
    const blocked = await executeWrite({ client, route,
      body: { ...body, idempotencyKey: "brand-new-key-9" }, ...WBASE, ...s });
    assert.equal(blocked.blockedByPendingUnknown, true);
    assert.equal(blocked.idempotencyKey, a.idempotencyKey);
    assert.equal(posts, 1, "拦截零POST");
    const done = await executeWrite({ client, route, body, ...WBASE, ...s });
    assert.equal(done.state, "done", "同键原载荷恢复");
    assert.equal(done.idempotencyKey, a.idempotencyKey);
  }
  // readback 不一致（ack 已确认未核对）：同载荷换键拦截
  {
    let posts = 0, backOk = false;
    const client = { api: async (r, o) => {
      if (o.method === "POST") { posts++;
        return { ok: true, code: "600000", enabled: true,
          idempotencyKey: o.body.idempotencyKey }; }
      return { ok: true, items: [{ code: "600000", enabled: backOk }] };
    } };
    const s = mkSess("h2b-mismatch");
    const a = await executeWrite({ client, route, body, ...WBASE, ...s });
    assert.notEqual(a.state, "done");
    assert.equal(a.ok, false);
    const blocked = await executeWrite({ client, route,
      body: { ...body, idempotencyKey: "brand-new-key-8" }, ...WBASE, ...s });
    assert.equal(blocked.blockedByPendingUnknown, true,
      "未核对同载荷换键须拦截");
    assert.equal(posts, 1, "拦截零POST");
    backOk = true;
    const done = await executeWrite({ client, route, body, ...WBASE, ...s });
    assert.equal(done.state, "done", "同键重试回读核对恢复");
    assert.equal(done.idempotencyKey, a.idempotencyKey);
  }
});

test("P3A-H2b holdings 别名目标未知后换键/改账户拦截", async () => {
  let posts = 0, first = true;
  const client = { api: async (r, o) => {
    if (o.method !== "POST")
      return { ok: true, items: [{ id: "h1", code: "600000",
        qty: 100, accountId: "a1" }] };
    posts++;
    if (first) { first = false; throw new Error("ECONNRESET"); }
    return { ok: true, id: "h1", code: o.body.code,
      accountId: o.body.accountId, idempotencyKey: o.body.idempotencyKey };
  } };
  const s = mkSess("h2b-holdings");
  const route = "/api/holdings";
  const body = { action: "add", code: "600000", qty: 100, accountId: "a1" };
  const a = await executeWrite({ client, route, body, ...WBASE, ...s });
  assert.equal(a.state, "error-unknown");
  // 别名：remove by id（无 code/account）不得绕同目标拦截
  const alias = await executeWrite({ client, route,
    body: { action: "remove", id: "h1" }, ...WBASE, ...s });
  assert.equal(alias.blockedByPendingUnknown, true, "id 别名须拦截");
  // 改账户同 code 换键同样拦截
  const other = await executeWrite({ client, route,
    body: { ...body, accountId: "a2", idempotencyKey: "brand-new-key-7" },
    ...WBASE, ...s });
  assert.equal(other.blockedByPendingUnknown, true);
  assert.equal(posts, 1, "拦截零POST，apply仍1");
  const done = await executeWrite({ client, route, body, ...WBASE, ...s });
  assert.equal(done.state, "done", "原键原载荷恢复");
  assert.equal(done.idempotencyKey, a.idempotencyKey);
});
