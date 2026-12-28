# wave20 第5路 · P2-B 权限模块 hub/入口接线缺口（只读核查，2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`（#1149），只读核查
> P2-B 权限模块在 hub 与入口的接线；RT095 不放开。本路只写本文件，
> 未改共享代码、未推送、未合并、未部署、不签收、不申请交付。
> 口径：`模块已成 ≠ hub 可达 ≠ 入口可用 ≠ 后端权限真值 ≠ 签收`。

## 1. 结论

P2-B134 的**判定链已接通到候选页**，但**入口载荷契约与后端承接面未接通**：
默认路径（注入/已取回包）喂给 P2-B 的是路由表，与其逐条入参形状不匹配，
恒 `missing`；能判到 `partial` 的只有手动粘贴的逐条载荷，且其中
`authenticated/sessionRole` 靠自报、缺失也放行到 partial。更严的
`muse-p2b-route`（79 条路由契约）与后端两模块（51 真值/step-up、
预认证 7 窄入口）均已成但**零生产消费者**，只被各自测试引用。
正式入口（muse-live）不在本源内，候选页是唯一挂载点。

## 2. 已接通（实测证据）

链路：`muse-candidate.html` → `createLiveEntryMount().dispatchLive`
（`muse-live-entry.mjs`）→ `muse-dispatch-truth`（owner 唯一真源）
→ hub `dispatchIntegrated`（`muse-integration-hub.mjs:264-270`，
P2-B 分支优先于其它分支、不落回 dispatch423）→
`dispatchP2b69` 加固层（身份变体/可信时钟/口令键扫描/nonce 单次账本，
hub 用缺省单例、不另建第二账本）→ `p2bGuard`/`p2bContract`
（`muse-p2b-permission-guard.mjs`）。

- 计数（hub 实测 `P2B_WIRING`）：total 134 = 守卫 65 + 契约 51，
  medium 61 / complex 8，`blockedRemaining` 18（T 字母 3 + 预认证 7 +
  复杂 8），acceptance 恒 `not-formally-accepted`。
- 134/134 在 dispatch-truth 中 owner 均为 `integrated/p2b`（本路逐条
  复跑），影子 dispatch423 不双跑、不并列假通过。
- 候选页注入面已挂：`window.__FAYO_LIVE_ENTRY__`，role 只认页面
  服务端会话（`/api/state` 的 sessionRole），手动载荷自报 role 被覆盖；
  `checkCtx()` 提供可信 `now`，与 p2b69 可信时钟口径对齐。
- RT095 三路恒拒（本路实测）：hub 直调 view/edit/unknown 均
  `rejected / p2b69-blocked / pending:rt095-ruling`；候选页
  dispatchLive（view 会话、手填 edit）同拒；`permissionFor('view',
  'GET','/api/shortline')` 仍 `allow:false/edit-only-route`，
  edit 才放行——V/E 冲突未擅自放开，待主工程裁决。直调
  dispatch423 对 RT095 亦为 rejected（过度拦截如实登记），
  不构成绕过。

## 3. 缺口（按阻断程度）

### G1 入口默认载荷形状不匹配：P2-B 在默认路径恒 missing

live-entry 的注入/已取回包是 `/api/` 路由表，dispatchLive 对纯路由表
不注入 role、整表透传；P2-B 逐条契约要的是
`{route,method,role,sessionRole,authenticated,…}`。实测：注入
`{'/api/state':{sessionRole:'view'}}` 后查 RT052 →
`missing「必需入参缺失：route、role」`。即候选页「载荷留空用真实
回包」对 P2-B134 全线不可用，只能手动粘贴逐条 JSON（且标注非真实
回包）。缺一层「编号 → 逐条权限入参」的入口适配（route/method 取
契约表、role/sessionRole/authenticated 取宿主会话），中央接线时补，
不得靠用户手填身份字段。

### G2 身份字段自报/缺失放行：authenticated 与 sessionRole 未绑宿主会话

入口只覆盖 `role`，不注入也不校验 `sessionRole/authenticated`；
守卫层对二者缺省放行。实测（RT052 合法路由/method）：
view 会话 + 手填 `authenticated:true,sessionRole:'view'` → partial；
edit 会话 + 完全不给 sessionRole → partial；不给 authenticated →
partial。partial 上限（ok 恒 false、后端未验）使这不构成提权，
但「身份来源一致」在入口层实际只核了 role 一项，证据强度低于
文案表述。修法与 G1 同层：宿主会话统一注入三字段并覆盖载荷自报，
或收紧守卫为必填（见 G3，二选一、勿双判定）。

### G3 muse-p2b-route（79 条严契约）未接 hub

该模块在守卫之上收紧：五字段全必填不推定、键白名单、route 规范形、
method/编号不归一、computed 自报结论深扫。静态核查：除自身测试外
零引用，hub 仍直走 p2b69→守卫/契约，G2 的宽松面正是它已堵而未接
的部分。覆盖面 79 = 简单路由 45 + 契约路由 34（含 T 字母 3，委托层
fail-closed；RT095 不在表内）。中央集成须定唯一派发真源：路由类
79 条改经 p2b-route、其余 55 条（动作/SYS/FD/C 类）留 p2b69，
并核对 nonce/confirm 字段在两层的口径不冲突；接后 G2 对路由类
自动收口，非路由类仍需 G1/G2 的会话注入。

### G4 后端承接面两模块零消费者，handler 仍只认 permissionFor

- `V6_BO/server/muse-server-permission.mjs`（P2-B51 真值上限/
  白名单定版接口/step-up 账本）：除测试与 `server/README.md` 外
  无引用；`createServerHandler` 入参只有 auth/writeExecutor/
  readHandlers/writeHandlers，权限步仍是
  `permissionFor(会话角色,method,route)` 前端白名单口径。
  后果：51 条中未入前端白名单的 edit 路由（partial 标
  `whitelisted:false/pendingBackend:true`）在服务端 handler 仍 403，
  后端真值未生效；step-up 票据无签发/消费入口。
- `V6_BO/server/muse-server-preauth.mjs`（预认证 7 窄入口）：
  同样零消费者，handler 无预认证路由注册点，FN068–075 在前端
  恒阻断、后端无承接，登录前流程整体不可达（fail-closed，
  非假通过）。
- 两模块均自述「候选，未接生产」，缺主工程注入：真实会话真源、
  定版白名单（63 条骨架逐条填 roles）、持久化 store+recordSecret、
  预认证 handler（口令/验证码真源与通道）。属主工程集成项，
  前端不可自主补。

### G5 正式入口未挂载；实际请求路径不经 P2-B 判定

本源无 muse-live.html，live-entry 只挂候选页；候选页真实请求
（apiGet）与预览页只走 `permissionFor`，P2-B134 判定仅在
「423 校验」工具区出现，不参与任何真实请求的放行/拦截。
即 P2-B 现为离线契约证据层，不是运行时权限门；正式入口迁移时
须明确其定位（证据展示 vs 请求前置校验），避免误读为已生效。

### G6 阻断 18 无变化（登记，非新缺口）

T 字母 3（RT094/027/028）待字母定义、预认证 7 待 G4 承接、
复杂 8（RT095 + A 类 RT030/031/034/036/037/038/039）待裁决/
承接面，全部 fail-closed 结构化拦截，未发现放宽迹象。

## 4. 建议中央接线顺序（供攒批，不在本路实施）

1. 入口适配层（G1+G2）：dispatchLive 对 P2-B 编号组装逐条入参，
   身份三字段只认宿主会话、覆盖自报；路由表载荷不再整表喂 P2-B。
2. 路由类 79 条切 p2b-route（G3），与 p2b69 定唯一真源后全量回归
   + 原反例复跑（自报 authenticated、缺 sessionRole、路由表默认
   路径三组新反例须转拒绝/missing 如实）。
3. 后端两模块交主工程注入（G4），handler 权限步切后端真值前，
   51 条 partial 不得转完整。
4. 正式入口定位定版（G5）后随入口迁移挂载，RT095 裁决前维持恒拒。

## 5. 三计数（分开，不混）

- 专项测试（本路复跑 7 文件）：hub-p2b / permission-guard /
  p2b69 / p2b-route / live-entry / server-permission /
  server-preauth 共 **60/60 通过**；全量回归未跑（归中央攒批）。
- 接线层：P2-B134 hub 可达 134（守卫 65 + 契约 51 + 阻断 18），
  入口默认路径可用 0（G1），手动逐条路径 partial 上限；
  p2b-route 79 与后端两模块接线 0。
- 1229 分布与正式签收：未变，签收仍 **453/1229，本路新增 0**；
  真实回包逐卡、后端权限真值、写闭环、step-up 绑定、真机、
  正式入口全部未验。零新增费用，API 消耗 0。
