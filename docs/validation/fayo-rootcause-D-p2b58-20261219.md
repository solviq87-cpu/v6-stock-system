# 任务D P2-B58 权限契约后端承接/session 真源（2026-12-19，本地未推送）

范围：P2-B B2 51 条权限契约 + C4 7 条预认证 = 58 条。复用
`V6_BO/server/` 既有 preauth/permission/auth 模块，补服务端
身份校验承接面接入口；隔离账号验证，不碰真实账户、不推送、
不合并、不部署、零新增费用、API 消耗 0（本地实施）。

## 根因

- `muse-server-permission.mjs`（51 真值/定版白名单/step-up
  账本）与 `muse-server-preauth.mjs`（7 预认证窄入口）此前
  零消费者：全仓 grep 除模块自身外无 import。handler 权限步
  只认前端 `permissionFor`，预认证成功只回 subject/role 无人
  `createSession`，51 契约无人 `authorize`，step-up 无签票
  入口——session 真源与契约之间没有承接面，58 条只能停在
  partial/结构核查（`backendAcceptanceReport` 只能列缺口）。
- 路由碰撞是接入口的隐藏雷：51 中 9 组 (method,route) 被
  step-up 条与非 step-up 条共用（POST /api/config=FN062+
  RT009、POST /api/lock/change=FN059+FN060、GET/POST
  /api/source=FN051/FN064+RT097 等）。按路由猜 id 派发会借
  非 step-up 编号绕过 step-up；另 9 条无路由
  （C14/C34/C35/SYS11/25/26/27/REPORT09/STATE07）根本
  无 HTTP 路由可派发。

## 本批改动（只改 p2b/server 相关 + 测试 + 本凭据）

- 新增 `V6_BO/server/muse-server-p2b-entry.mjs`
  `createP2bServerEntry` 统一承接入口：
  - 同实例绑定：未注入 backendPermission 时用同一 `auth`
    构造，预认证签发会话与 51 authorize 认同一 session
    真源；注入现成实例时 `authBinding:'injected-unverified'`
    如实标注，且 dispatch 先本 auth authenticate 再与
    authorize 回包 sub/sid/role 对账，假门面自报 allow /
    异实例会话不进 handler。
  - 预认证 7：`dispatch(id,{clientKey,body})` 走
    `preauth.attempt`（限速/票据/严格 body 域不变）；登录类
    FN068–071 成功经 `accountResolver` 核定账户清单（串
    主体/串角色/未知键/畸形 503 不签会话；无 resolver 账户
    空清单 owns-none）后 `auth.createSession` 回 token+
    session；FN073 回 202 票据、FN074/FN075 成功不签会话。
    gate 回包形状对账（sessionIssued 须 false、id/status
    合法），夹带 token 不透传、签的是真会话。
  - 契约 51：身份只认 Bearer+服务端会话（x-role/body.id/
    role 自报不参与）→ handler 存在性先核（未注册 501 在
    authorize 前，不烧 step-up 票）→ body 快照（stepUpTicket
    只认头/可信参数，body 夹带拒绝；GET 带 body 拒绝）→
    `backendPermission.authorize`（定版白名单/step-up 单次
    消费）→ 业务 handler（ctx 只给会话副本）→ 中途复核
    （吊销/降级/换账户结果不透传，POST 标 state unknown）
    → 业务拒绝 422 不透传、结果脱敏+大小上限。
  - step-up 签票：`issueStepUp` 须注入
    `stepUpProofVerifier` 验 proof（OTP 真源归主工程）通过
    才签；未注入 501、错 proof 403、错路由先拒不烧 proof。
  - session 真源入口：`sessionInfo` 只回服务端会话
    role/账户，`logout` 吊销本人会话后同 token 立即 401
    （revokedScope 如实区分 store/process-tombstone）。
  - 派发口径：`dispatch(id,req)` 的 id 必须宿主路由注册表
    可信供给，禁止取客户端自报；`handleHttp` 只派发
    (method,path) 唯一映射，9 组碰撞恒 501
    `ambiguous-route-mapping`（不 authorize、不烧票，附
    ids 清单），无路由 9 条只走 dispatch；路径遍历/编码
    分隔/绝对 URL/重复头冲突/重复 query 键 fail-closed。
  - RT095/T/A/未知恒拒绝不调 handler；handlers 表含 51 外
    编号构造期抛错；`describe/acceptanceReport` 合并既有
    承接报告与入口缺口（业务 handler 缺失/proof 未注入/
    auth 绑定未验），signoffDelta 恒 0。
- 新增 `V6_BO/test/muse-server-p2b-entry.test.mjs`（13 项）：
  58 全覆盖逐条 dispatch（51 含 step-up 签票消费、7 含
  forgot 验码重置链）、登录签会话闭环、碰撞 501 不烧票、
  proof 三态、未注册不烧票、降级/吊销/登出/中途吊销、
  resolver 串项、RT095/T/A、假门面对账、HTTP 防线、拒绝
  不透传/脱敏/未定版 501、缺口如实。
- `V6_BO/server/README.md` 补入口文件表/集成示例/安全口径/
  未覆盖项。未改 permission/preauth/auth/handler 既有逻辑，
  未扩前端白名单，未放开 RT095。

## 证据

相关专项 104/104 通过（新增入口 13 + server-permission +
server-preauth + server-auth + p2b-entry-backend + p2b guard
+ p2b-route + p2b69 + batch70-permission +
integration-hub-p2b），fail/cancelled 0。基线（改前同组
核心 4 份）48/48。未跑全量（并行线同树作业，全量归统一
代理串行攒批），未推送、未合并、未部署。

## 未验/不冒充

51 条真实业务 handler、碰撞路由宿主 id 注册语义、定版
whitelist 真实 roles、step-up proof/OTP 真实通道、预认证
真实 handler（口令/验证码/短信/setup/trust 真源）、真实
accountResolver 账户核定、持久化 session/step-up/preauth
store 与跨进程、正式入口挂载、生产登录/权限生效、真机
双端，全部未验。acceptance 恒 not-formally-accepted，
不计完成/签收变化（正式签收仍 453/1229，新增 0）。
