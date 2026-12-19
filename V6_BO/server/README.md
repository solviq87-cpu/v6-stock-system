# 隔离服务端模块（候选，未接生产）

本目录为 PR #1149 候选成果：真实身份 / 权限 / 写入回读的服务端实现，
**不监听端口、不读生产配置、不含任何密钥**。主工程集成时注入真实依赖后挂到其 HTTP 框架。

## 文件

| 文件 | 职责 |
| --- | --- |
| `muse-server-auth.mjs` | token 签发/验签（HMAC-SHA256，node:crypto）、服务端会话、角色真源、授权判定 |
| `muse-server-write.mjs` | 写入执行器：规格校验（复用 `planWrite`）→ 幂等 → 执行 → 回读核对 |
| `muse-server-handler.mjs` | 框架无关请求处理层：401 身份 → 403 权限 → 501 未注册 → GET 脱敏 / POST 写入闭环 |
| `muse-server-recon.mjs` | 中央集成4 回读裁决注入点：样本31条双读 + 双账回读注册为 edit-only 只读裁决路由 |

权限白名单、敏感剥离、写规格均复用 `public/nova/` 既有单一真源
（`muse-wiring-permissions.mjs` / `muse-wiring-sensitive.mjs` / `muse-wiring-write.mjs`），
服务端不另抄口径。

## 集成方式（主工程）

```js
import { createServerAuth } from './muse-server-auth.mjs';
import { createWriteExecutor } from './muse-server-write.mjs';
import { createServerHandler } from './muse-server-handler.mjs';

const auth = createServerAuth({
  secret: process.env.FAYO_SESSION_SECRET, // 集成方注入，>=32 字节；缺失即抛错，无默认密钥
  sessionStore: persistentSessionStore,    // 实现 get/set/delete（可选 entries）
});
const writeExecutor = createWriteExecutor({
  store: persistentIdempotencyStore,       // 同步 get/set/delete（可选 entries/size）；异步实现 fail-closed
  logger: (line) => log(line),             // 日志已脱敏，只含事件/路由/状态/哈希
  claimStore: createAtomicClaimStore({ dir: claimDir }), // 跨进程部署必填：apply 前原子占键
  recordSecret: process.env.FAYO_RECORD_SECRET, // 跨进程/持久化必填 >=32字节：幂等记录 MAC 固定密钥
  accountAuthority: async ({ sub, route, body }) => true, // 归属核定（或会话 accountIds 清单）
  requireAccountOwnership: true,           // 无核定来源时 accountId 写一律拒绝
});
import { createReconReadHandlers } from './muse-server-recon.mjs';
const handler = createServerHandler({
  auth, writeExecutor,
  readHandlers: {
    '/api/state': async ({ session, query }) => ({ /* 真实数据 */ }),
    // 中央集成4 回读裁决（edit-only；未注入的一侧如实 501）：
    // GET /api/research/recon-health-readback?id=<31条编号>
    // GET /api/paper/ledger-recon-readback
    // 裁决 ok:true→200 / ok:false→422 带详情（漂移停显不回金额）。
    ...createReconReadHandlers({
      loadRows: async (id, query, phase) => { /* 真实样本导出 */ },
      loadLedger: async (side, phase, query) => { /* 真实双账导出 */ },
      // ledgerOpts: { expected, claimed, maxAgeMs, now }, // 阈值不自定
    }),
  },
  writeHandlers: {
    '/api/holdings': {
      apply: async (body, { session }) => { /* 真实落库 */ },
      readback: async ({ session }) => { /* 写后回读 */ },
      // verify 可选：自定义回读核对；缺省 strictReadbackMatch
    },
  },
});
// 登录成功后：const { token } = auth.createSession({ sub, role, accountIds }); // role/归属只存服务端
// 每请求：const { status, body } = await handler.handle({ method, url, headers, body });
```

## 安全口径

- token 只含 `sub/sid/iat/exp`，**不含角色**；角色每次从服务端会话取，
  前端自报 `role` / `x-role` / query.role 永不参与判定。会话可吊销、可降级，下一请求生效。
- 签名固定 HMAC-SHA256、无 alg 协商、版本前缀钉死 `v1`、`timingSafeEqual` 比较；
  过期双闸（token exp + 会话 expiresAt）；超长 TTL / 未来 iat / 畸形 token 一律拒绝。
- 权限白名单默认拒绝：未知角色/路由/方法拒绝；view 仅白名单读，写与编辑读仅 edit。
- 写入幂等键必填，按 (sub, route, key) 作用域；同键同载荷重放不重执行，
  同键异载荷 409；apply 抛错/超时记「结果未知」终态，重放不重写，禁止换键重写。
  迟到落库 settle 后记录更新 lateSettlement（completed-unverified/failed）。
- 跨账户归属：会话 accountIds 清单或 accountAuthority 核定，核对在重放判定
  之前（归属撤销后重放不回 verified）；prefs 嵌套字段白名单见 planWrite
  PREFS_SPEC，新增偏好字段须登记类型。
- 跨进程：注入 claimStore 后 apply 前原子占键、续租、fencingToken 传入
  apply ctx；被占等待终态回放，超时 409 in-progress；未注入仅单进程口径。
  幂等记录恒带 HMAC MAC：未注入 recordSecret 时用按 store 共享的进程内
  临时密钥（伪造/预置记录必拒，recordMac=hmac-sha256-ephemeral）；
  注入 claimStore 时构造期强制固定 recordSecret，跨进程/重启才能互验重放。
- 前端信任：浏览器内 session authority 可自建，gate 只证明登记未篡改，
  trusted 恒 false；服务端 token 验签+会话记录才是授权真源。
- 回读核对不过不报成功（含无回读、回读失败、业务拒绝）。
  注意：`/api/backtest` 空正文无标量可核对，集成时必须提供自定义 `verify`，
  否则如实返回 readback-mismatch（不假成功）。
- 敏感字段不落日志/存储：结果与回读经 `stripSensitive` 后才返回/入幂等记录；
  日志只记事件/路由/状态/主体与幂等键的哈希。
- 框架层仍须限制请求体大小与速率（本模块对已解析 body 做 256KB 上限校验，
  但解析本身发生在框架层）；TLS、Cookie 属性、CSRF 策略由主工程按其部署形态决定。
  本模块只认 `Authorization: Bearer`，不认 Cookie，避免与现有登录形态假设冲突；
  主工程若用 Cookie 会话，应在服务端把已验证身份映射为 `createSession`，不要把角色交给前端。

## 未覆盖（须主工程/后续批次）

- 持久化会话/幂等存储（当前内存实现仅隔离与测试；进程重启后幂等记录丢失，
  TTL 24h 与容量淘汰后重放可能重执行，生产必须换持久化存储）。
- 真实登录流程（口令/设备审批/飞书通道）、密钥轮换、限流、审计落盘。
- 各业务路由的真实 apply/readback 实现与真实行情联调验收。
