# 隔离服务端模块（候选，未接生产）

本目录为 PR #1149 候选成果：真实身份 / 权限 / 写入回读的服务端实现，
**不监听端口、不读生产配置、不含任何密钥**。主工程集成时注入真实依赖后挂到其 HTTP 框架。

## 文件

| 文件 | 职责 |
| --- | --- |
| `muse-server-auth.mjs` | token 签发/验签（HMAC-SHA256，node:crypto）、服务端会话、角色真源、授权判定 |
| `muse-server-write.mjs` | 写入执行器：规格校验（复用 `planWrite`）→ 幂等 → 执行 → 回读核对 |
| `muse-server-handler.mjs` | 框架无关请求处理层：401 身份 → 403 权限 → 501 未注册 → GET 脱敏 / POST 写入闭环 |
| `muse-server-recon.mjs` | 中央集成4 回读裁决注入点：样本31条双读 + 双账回读注册为 edit-only 只读裁决路由；严格 manifest 分母指纹 + 阈值配置契约注入 |
| `muse-server-permission.mjs` | P2-B51 后端权限真值契约/白名单定版接口/step-up 账本隔离实现（fail-closed，不放 RT095） |
| `muse-server-preauth.mjs` | P2-B 内部 7 预认证窄入口承接面：限速/一次性用途绑定票据/注入 handler（fail-closed，不扩匿名面） |
| `muse-server-p2b-entry.mjs` | P2-B58 统一承接入口：预认证 7 登录签服务端会话 + 契约 51 authorize/step-up/业务 handler + session 自查/登出（碰撞路由不猜 id） |
| `muse-server-entry.mjs` | 116攻坚 C4 统一 server 入口：FN068–071/073–075 预认证路由接 p2b 承接（登录签会话）、FN072/FN048 挂 readHandlers edit 门、其余走 handler；同 auth 实例构造，clientKey 只认宿主供给 |

权限白名单、敏感剥离、写规格均复用 `public/nova/` 既有单一真源
（`muse-wiring-permissions.mjs` / `muse-wiring-sensitive.mjs` / `muse-wiring-write.mjs`），
服务端不另抄口径。

## 集成方式（主工程）

```js
import { createServerAuth } from './muse-server-auth.mjs';
import { createWriteExecutor } from './muse-server-write.mjs';
import { createServerHandler } from './muse-server-handler.mjs';

const auth = createServerAuth({
  ownerSubject: verifiedOwner.principalId, // 主工程核验后的唯一所有者，令牌和首个请求都不能建立该绑定
  secret: process.env.FAYO_SESSION_SECRET, // 集成方注入，>=32 字节；缺失即抛错，无默认密钥
  sessionStore: persistentSessionStore,    // 实现 get/set/delete（可选 entries）
});
const writeExecutor = createWriteExecutor({
  store: persistentIdempotencyStore,       // 同步 get/set/delete（可选 entries/size）；异步实现 fail-closed
  logger: (line) => log(line),             // 日志已脱敏，只含事件/路由/状态/哈希
  claimStore: createAtomicClaimStore({ dir: claimDir }), // 跨进程部署必填：apply 前原子占键
  recordSecret: process.env.FAYO_RECORD_SECRET, // 跨进程/持久化必填 >=32字节：幂等记录 MAC 固定密钥
  accountAuthority: verifyOwnerAccount, // 归属核定（或会话 accountIds 清单）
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
      // loadRows 返回 { rows, claimed?, ctx?, manifest? }；导出侧用
      // 同模块导出的 buildSampleExport(rows, meta, {claimed?,ctx?})
      // 组装（严格分母契约三指纹/排除/分层，同 ID 换内容拒绝；
      // 行集不干净拒绝组装；expected/now/thresholdOpts 等判定侧
      // 注入混进导出载荷即自证，拒绝组装），返回其 .export。
      loadRows: async (id, query, phase) => { /* 真实样本导出 */ },
      loadLedger: async (side, phase, query) => { /* 真实双账导出 */ },
      // ledgerOpts: { expected, claimed, maxAgeMs, now }, // 阈值不自定
      // manifestOpts: { requireStrictManifest: true,
      //   expected: { datasetId }, maxAgeMs, now: () => Date.now() },
      //   // 身份/可信时钟只认此处注入，导出自报不参与判定
      // thresholdOpts: { requireThresholdConfig: true,
      //   configVersion: '<主工程配置版本>',
      //   values: { minSamples, panicThresholdPct, tradeDate, ... },
      //   byId: { '40.a': { maxParticipationPct } } },
      //   // 阈值只认此处注入并覆盖导出 ctx 自报（minSamples 改 1
      //   // 自证被覆盖）；每编号必填见导出的 THRESHOLD_REQUIREMENTS，
      //   // 缺失/错拼/越域 fail-closed（结构错构造期抛错、缺必填
      //   // 请求期 422）；正式数值由主工程定，本层不自定，
      //   // formalValuesConfirmed 恒 false 不冒充已确认。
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
import { createBackendPermission, createStepUpLedger, whitelistTemplate }
  from './muse-server-permission.mjs';
// P2-B51 后端权限门面：白名单定版表由主工程逐条填 roles 后注入
// （whitelistTemplate() 为 63 条全拒绝骨架；只能收窄不能扩权，
// RT095/阻断 18 入表整表无效；未注入恒 501 拒绝）。
const backendPermission = createBackendPermission({
  auth,
  whitelist: { entries: finalizedEntries, version: '2026-12-19-v1' },
  stepUpLedger: createStepUpLedger({
    store: persistentStepUpStore, // 同步 get/set/delete+size/entries+原子 compareAndSet
    recordSecret: process.env.FAYO_STEPUP_SECRET, // 注入 store 必填 >=32 字节
  }), // 缺省内存账本仅单进程隔离；显式 null 则 step-up 条目 501
});
// 请求判定（id 由主工程按路由显式映射，同一路由多编号不猜）：
// backendPermission.authorize({ headers, id: 'RT009',
//   route: '/api/config', method: 'POST' }) // -> {allow,status,reason,...}
// step-up：OTP/确认校验通过后 issueStepUp 签单次票据，
// authorize 带 stepUpTicket 消费（绑定 sub/sid/用途/编号/路由）。
import { createPreauthGate } from './muse-server-preauth.mjs';
// P2-B 内部 7 预认证窄入口（FN068/069/070/071/073/074/075）：
// handlers 为主工程后端鉴权真源（口令/授权码/验证码校验、setup
// 未配置核、trust 待批准记录核、forgot 通道派发），未注入的条目
// 501 恒拒绝；RT095/T/A/51 编号入 handlers 表构造期抛错。
const preauth = createPreauthGate({
  handlers: {
    FN068: async ({ credential }) => verifyUnlock(credential),
    // ...其余 6 条同理；回包只许 {ok,subject?,role?}，
    // 登录类成功须 唯一所有者 subject+role(edit)，token/session 不得回传
  },
  store: persistentPreauthStore, // 同步 get/set/delete+size/entries+原子 compareAndSet
  recordSecret: process.env.FAYO_PREAUTH_SECRET, // 注入 store 必填 >=32 字节
}); // 缺省内存账本仅单进程隔离（重启旧票恒拒、限速清零）
// attempt 的 clientKey 由框架层可信供给（出口 IP/设备指纹），
// 不得取 body/自报头；成功只回 subject/role 不签会话：
// const r = await preauth.attempt({ id: 'FN068', route: '/api/lock/unlock',
//   method: 'POST', clientKey, body: { purpose: 'unlock', credential } });
// if (r.ok) auth.createSession({ sub: r.subject, role: r.role });
// FN073 forgot 回 202+一次性票据（无账号 decoy 同形防枚举），
// FN074 验码成功（purpose=forgot）自动签 FN075 reset 票据；
// bind-phone/change-password 验码票据由已认证流程派发后
// preauth.issueTicket({ id: 'FN074', purpose, subject, clientKey }) 签发。
import { createP2bServerEntry } from './muse-server-p2b-entry.mjs';
// P2-B58 统一承接入口（任务D）：同一 auth 实例构造 backendPermission，
// 预认证登录成功自动 createSession，51 走 authorize->业务 handler。
const p2bEntry = createP2bServerEntry({
  auth,
  whitelist: { entries: finalizedEntries, version: '2026-12-19-v1' },
  // stepUpLedger 同上注入持久化账本；缺省内存隔离
  preauth,
  handlers: { RT073: async ({ session, body }) => ({ /* 真实业务 */ }) },
  accountResolver: async ({ subject, role }) => ({ accountIds: [] }),
  // 隔离/真实账户清单由主工程核定；无 resolver 时账户为空清单
  stepUpProofVerifier: async ({ id, session, proof }) => verifyOtp(proof),
  // 未注入 verifier 时 issueStepUp 恒 501，不凭登录态直接签票
});
// 宿主路由注册表按业务语义定 id 后可信派发（禁止取客户端自报 id）：
// await p2bEntry.dispatch('FN062', { headers, body, stepUpTicket });
// 唯一映射路由可走 HTTP 形态；9 组碰撞路由（如 POST /api/config
// = FN062+RT009）handleHttp 恒 501 ambiguous-route-mapping，
// 不按路由猜 id（猜 RT009 会绕 FN062 的 step-up）、不烧票：
// await p2bEntry.handleHttp({ method, url, headers, body, clientKey });
// clientKey 由框架层可信供给（出口 IP/设备指纹），不取 body/自报头。
// 登录成功回 { token, session }；sessionInfo(headers)/logout(headers)
// 只认服务端会话。acceptanceReport() 列承接缺口，签收增量恒 0。
// 登录成功后：const { token } = auth.createSession({ sub, role, accountIds }); // role/归属只存服务端
// 每请求：const { status, body } = await handler.handle({ method, url, headers, body });
```

## 安全口径

- token 只含 `sub/sid/iat/exp`，**不含角色**；角色每次从服务端会话取，
  前端自报 `role` / `x-role` / query.role 永不参与判定。会话可吊销、可降级，下一请求生效。
- 签名固定 HMAC-SHA256、无 alg 协商、版本前缀钉死 `v1`、`timingSafeEqual` 比较；
  过期双闸（token exp + 会话 expiresAt）；超长 TTL / 未来 iat / 畸形 token 一律拒绝。
- 权限白名单默认拒绝：未知角色/路由/方法拒绝；仅主工程注入的所有者可使用 edit 会话。角色切换和访客审批已取消。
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
- P2-B51 后端真值：51 条角色上限/step-up 必需以
  `P2B51_TRUTH_SPECS` 为上限，定版白名单只能收窄（roles 子集、
  `roles:[]` 定版拒绝、stepUp 只升级）；不完整表默认拒绝构造，
  部分表 `finalized:false` 如实标注。RT095 与阻断 18 不入表、
  不放行，待主工程裁决。step-up 票据只存哈希+绑定+MAC，单次
  原子消费（持久化 store 须 compareAndSet），重放/过期/跨
  主体/跨会话/跨用途恒拒绝且绑定不符不烧票；签票是可信服务端
  调用，OTP 校验由主工程在签票前完成，本模块不冒充已验。
- P2-B 预认证窄入口：只开 FN068/069/070/071/073/074/075 精确
  (route,method,purpose) 组合，body 严格键白名单（自报 role/
  未知键全拒），credential 只透传注入 handler、不落账/不回显/
  不进审计；per-client+全局双限速（固定窗，边界至多 2 倍突发）
  超限 429 不调 handler。FN074/FN075 票据一次性、用途/主体/
  client 绑定、尝试上限烧票、先 claim 后 handler（并发同票只
  一进、handler 抛错不复活）；forgot 无账号 decoy 票据同形防
  枚举（时序侧信道未消除）。与 step-up 账本键/MAC 域分离，
  两类票据互不可用。handler 是鉴权真源：口令/验证码恒定时间
  比较、setup 未配置核、trust 待批准核、真实短信派发均归主
  工程，本层不冒充已验；成功不签会话。
- P2-B58 承接入口：dispatch 的 id 必须宿主可信供给，body/query/
  header 自报 id/role 永不参与派发与授权；碰撞路由 handleHttp
  恒 501 不 authorize 不烧 step-up 票；handler 未注册在
  authorize 前 501（不烧票）；authorize 回包 sub/sid/role 与
  本 auth 会话对账，假门面自报 allow 不进 handler；handler
  期间吊销/降级/换账户结果不透传（POST 标 state unknown）；
  业务拒绝体不透传、结果脱敏。预认证登录账户清单只认
  accountResolver，串主体/畸形回包 503 不签会话。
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
- P2-B51 定版白名单的真实 roles 填充与版本发布（主工程定版，
  本模块只给全拒绝骨架与校验/执行）、RT095 与 T 字母/A 类
  裁决、step-up 的 OTP 通道与持久化账本部署、生产权限生效验收。
- 预认证 7 条真实 handler 接入（口令/授权码/验证码真源、短信
  通道、setup/trust 状态核）、共享限速/票据账本部署、真实
  登录/找回闭环验收；隔离实现不等于生产登录已通。
- P2-B58 入口的正式挂载：51 条真实业务 handler、碰撞路由的
  宿主 id 注册语义、step-up proof 真源（OTP 通道）、真实
  accountResolver 账户核定、持久化 session/step-up/preauth
  store；隔离入口通过不等于生产权限生效/签收。

### #1149 原服务双读

原服务 server.js 直接复用两项裁决器。两条 GET 均要求 Authorization 请求头中的编辑会话，响应不缓存。匿名请求沿用原入口的锁屏响应，观看身份返回 403，证据不足或冲突返回 422。

- `/api/paper/ledger-recon-readback?account=pool` 支持 pool（默认）和 pre，分别将同一个模拟账户的页面快照与原始订单账本作两轮比对。持仓估值缺少当日原始报价证据时金额停显。结果只证明模拟账户内部一致。
- `/api/research/recon-health-readback?id=STR05` 接受既有 31 个研究编号。服务端环境变量 `V6_RECON_HEALTH_DIR` 指向不公开的绝对目录。每个规范编号对应 `<ID>.json`，内容为 `buildSampleExport(rows,meta,extra).export`，meta 包含 datasetId（规范编号）、source、exportRevision、asOf（毫秒时点）。本入口只复算没有排除行的原始样本集，严禁通过删行制造完整分母。时点不得晚于导出。独立文件 `thresholds.json` 使用 `{configVersion,byId}`，按 `THRESHOLD_REQUIREMENTS` 提供每编号经确认的配置。导出或配置缺失时不回退自报阈值。浏览器不可提交样本、配置或文件路径。
- 临时账户与合成样本回归命令为 `node --test tests/recon-readback-http.test.js`。测试不代表已取得实际研究全集或通过正式验收。
