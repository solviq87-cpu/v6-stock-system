# 20路第2路：P1-A 模块 hub/入口接线缺口只读核查（2026-12-19）

范围：本地源 `~/workspace/fayo-frontend-wiring-src`（#1149 独立分支本地副本，
非 git 仓库、无远端状态可核）。只读核查，只写本文件；未改共享文件、
未推送、未合并、未部署、不签收。方法：全量 grep 引用关系 + Node 实测
派发（空载荷/单体载荷/路由表载荷/注入载荷）+ 跑既有 P1-A 测试。

## 结论先行

P1-A 116 条在 hub 层「编号全接线」属实（116/116 经
`dispatchIntegrated` 落 `p1a-dispatch`，无一被前置分支影子吞掉），
但入口层有三处结构性断点，使提取器在候选页/正式入口注入路径上
**实际跑不出 ready**：①路由表载荷不解包；②ctx 口径错位
（tradeDay/now vs day/nowAt）；③候选页从不取提取器所需的 23/24 条
路由。此外 2 个 P1-A 模块零消费方（孤儿），63 条 simple 在 hub
只有标签、无逐条判定。真实回包逐卡 116/116 未验，正式签收新增 0。

## 已接通（实测）

- 名册真源：`muse-p1a-closeout.mjs` 的 `P1A_CLASSIFICATION`
  116 条唯一（simple 94 / medium 0 / complex 22），
  `p1aRemaining()` = wired 116、extractorWired 53、
  codeCompleteAwaitingIntegration 94、extractionRemaining 0、
  blockedBackendOrExternal 22、realPayloadUnverified 116、
  formallyAcceptedNew 0；hub `INTEGRATION_WIRED` 的 p1a* 字段
  与之一致（p1a 116 / p1aExtractor 53 / p1a43 43 等）。
- hub 派发：`muse-integration-hub.mjs:316` 在 P2-B/P1-B56/
  P3-BC/FD158/batch82/recon-health 之后调 `dispatchP1a`；
  实测 116 条空载荷全部 `route='p1a-dispatch'`，63 条
  `awaiting-real-payload` + 53 条提取器 `missing`，无 fake-ready，
  无一条被前置分支抢走（`dispatchTruthFor` 116 条 ownerRoute
  全为 `p1a-dispatch`）。
- 真源/入口：`muse-dispatch-truth.mjs` 把 116 条登记为
  integrated 的 `p1a-dispatch` 分支；116 条全标
  `dualRunRecommended`（影子含 dispatch423 116 条、batch72
  wire07 5 条 C03/EV08/EV09/EV10/EV12），候选页经
  `muse-live-entry.mjs` 的 `dispatchLive` 唯一入口派发并补跑
  影子作补充证据、不重复计数。
- 核心链：候选页核心链按钮调 `p1aCoreChain(freshState ?? statePayload)`
  直喂 `/api/state` 单体载荷，REVIEW01 这条路能真提取
  （实测单体载荷 ready、串日 conflict、缺失 missing 不填零）。
- 提取器构成：53 = 收口 10 + 中等 21（closeout 内）+ 复杂 22
  （`muse-p1a43-extract.mjs` 唯一真源，m09x 8 条同源适配）；
  既有测试 8 文件 59/59 通过（closeout/integration/internal-closure/
  ledger7/m03/m09x/medium21/p1a43-extract）。

## 缺口（按阻断程度）

### G1（阻断）路由表载荷不解包：注入/已取回包路径提取器恒 missing

入口层只有两种载荷形态：手动粘贴单体 JSON，或路由表
（`injectRealPayloads` 注入、候选页 `fetchedPayloadByRoute()` 已取，
键为 `/api/...`）。`dispatchP1a` 把载荷原样喂提取器，提取器按
单路由回包体读字段，**没有任何 id→路由解包**。实测：

- `dispatchP1a('FN072', {pendingCount:2, oldestAt:…, nowAt:…})`
  → `ready`；同一回包包成 `{'/api/lock/pending-status': {…}}`
  → `missing [pendingCount, oldestPendingAt, nowAt]`。
- 经 `createLiveEntryMount().injectRealPayloads({'/api/lock/pending-status': 合法回包})`
  后 `dispatchLive('FN072')` → countingVerdict `missing`。
- REVIEW01 同样：路由表 `{'/api/state': 合法回包}` → `missing`，
  单体 → `ready`（核心链直喂是唯一例外）。

即正式入口按设计注入真实回包后，53 条提取器（C03 除外，它本就
吃 payloadByRoute）仍全报 missing——接线在、判定不通。修复方向
（本路不实施）：在 closeout/hub 层建 id→声明路由注册表，载荷为
路由表时先取本条路由回包再提取；单体载荷保持兼容；取不到路由
如实 missing 并列明缺哪条路由。

### G2（阻断）ctx 口径错位：可信交易日/时点传不到提取器

`muse-live-entry.mjs` 组装 `opts={now, tradeDay, roster}`，
hub 原样透传；P1-A 提取器读的是 `opts.day`（27 处）、
`opts.nowAt`（5 处）、`opts.code`（7 处）、`opts.role`（2 处）
——四者入口路径全不提供。实测后果：

- 手动粘贴无 day 的 REVIEW01 合法载荷，ctx 已给
  tradeDay=2026-12-19，仍 `missing [day]`（可信日没传进去）。
- 载荷自报旧日 `day:'2020-01-01'` + opts 只给 tradeDay
  → `ready`，串日/旧回包冒充当日不被拦（本应由 opts.day 锚定）。

修复方向：hub/live-entry 统一映射 `day: tradeDay, nowAt: now`
（及 code/role 来源定版），或提取器改读 tradeDay/now；二选一
定版并加回归，防双口径漂移。

### G3（阻断）候选页不取提取器路由；声明路由信息被派发结果覆盖

- 53 条提取器声明路由：28 条单路由（24 条 distinct 路由）、
  C03 吃 7 池路由表、24 条声明 `route=null`（C33/EV14/C36/
  EV08/C02/C17/REVIEW06/REVIEW07/EV06/REVIEW10 + 复杂组
  EV09/EV10/EV12/C26/R14/R15/R17/R18/R20/R22/REVIEW09/
  REVIEW11/REVIEW12/REVIEW13，无路由登记、宿主无从取数）。
- 候选页实际取数只有 `/api/state` + 池路由 4（view）/+3（edit）
  + matches；24 条提取器路由中仅 `/api/state` 被取，
  其余 23 条（lock/devices/release/research/backtest/
  decision-center 等）页面从不请求，只能靠宿主注入——而注入
  又被 G1 堵死。
- `dispatchP1a` 返回时用 `route:'p1a-dispatch'` 覆盖提取器
  自报的声明路由，宿主/页面从结果里读不到「该去取哪条路由」，
  也没有导出的 id→route 注册表可查。

### G4（孤儿模块）2 个 P1-A 模块零非测试消费方

- `muse-p1a-internal-closure.mjs`（10 条 C22/C31/C37/C39/
  REVIEW09/REVIEW11/REVIEW13/R20/REVIEW12/C26 的生命周期/
  跨项对账闭环）：仅自身测试引用，hub/候选页/真源均未接，
  其 closed 判定在入口不可达。
- `muse-p1a-ledger7.mjs`（C03/EV09/EV10/C04/R14/R15/R18
  隔离账本生产者）：仅自身测试引用，未接 hub/入口/后端
  producers 消费链。
- 附带：`p1a43Candidate`/`p1a43CoreChain`（43 条批量/核心链
  适配）除定义处与测试外零消费方，候选页核心链只接了
  REVIEW01 单条；`muse-p1a-m09x.mjs` 的 `extractM09x`/
  `summarizeM09x` 仅测试引用（底层提取器已由 closeout 接通，
  属形状适配层闲置，非判定缺口）；`muse-p1a-m03.mjs`
  `auditM03` 仅经 batch72 wire07 可达，在真源里是影子补充
  证据（5 条 dualRun），非计数判定。

### G5（标签接线）63 条 simple 在 hub 无逐条判定

POOL01–22、FN003–009 等 63 条无提取器，hub 只回
`awaiting-real-payload` + remaining 文案，不调用其已有视图/
核心链代码（poolBoard 等在候选页另行渲染，与 hub 判定无
对账）。编号输入能进、状态恒定，真实回包到位后 hub 侧也
不会变 ready——逐卡核对仍须靠页面视图人工/主工程集成，
不能以 hub 状态作证据。

### G6（陈旧注释）backend-gaps 已知缺陷注记已过期

`muse-backend-gaps.mjs` 头注称 FN100 `conditions:[{ok:false}]`
被全量 payloadRejection 误杀；实测现行代码已用
`sanitizeAckCollision` 窄判定，该载荷回 `missing`（缺
name/met、runtimeReady）不再 `error`。注记未更新，易误导
后续线重复修。

### G7（入口形态）本地源无正式入口文件

本地源只有 `muse-candidate.html` 与 `muse-wiring-preview.html`，
无 `muse-live.html` 正式入口；live-entry 明确自述「不接正式
入口」，注入面靠宿主调 `window.__FAYO_LIVE_ENTRY__`。正式
入口挂载、登录真实回包逐卡、真机双端、盘中、飞书实发均
不在本地源可核范围，归主工程/外部。

## 分开统计（不混报）

- 编号接线：116/116（hub 落 p1a-dispatch，实测）。
- 真提取器：53/116（收口 10 + 中等 21 + 复杂 22）；
  仅标签：63/116；孤儿模块覆盖：internal-closure 10 条、
  ledger7 7 条（与 116 重叠编号，判定不可达）。
- 入口可达 ready：手动粘贴单体载荷可达；注入/已取路由表
  路径 0/53（G1）；核心链 REVIEW01 单条可达。
- 真实回包逐卡：0/116 已验；正式签收 453/1229 新增 0；
  1229 分布不变。本路未调用付费 API（0 tokens）。

## 建议修复顺序（交统一代理/主工程，本路不实施）

1. G1+G3 一并：建 id→声明路由注册表（24 条 null 路由先定版
   路由或明确标注无路由），dispatchP1a 路由表解包 + 结果
   保留 `sourceRoute`，加注入路径回归（FN072/REVIEW01
   原反例复跑）。
2. G2：ctx 口径定版映射，加旧日自报不 ready 回归。
3. G4：internal-closure/ledger7 二选一——接 hub 补充证据层
   或明确登记为隔离素材不计接线，禁止以「模块存在」报覆盖。
4. G5：63 条逐条登记判定来源（视图/核心链函数名）或补提取，
   hub 状态与页面视图对账。
5. G6：更新 backend-gaps 头注。
