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
  assert.equal(writeCardActions("C15").length, 3);
  assert.ok(writeCardActions("C25").every(a => a.requiresConfirm && !a.autoCall));
  assert.deepEqual(writeCardActions("C01"), []);
});
