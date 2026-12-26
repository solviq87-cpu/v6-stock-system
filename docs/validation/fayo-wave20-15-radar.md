# wave20 第15路 · radar/review/paper/risk 入口只读核查（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，只读核查四域
> （雷达 Radar / 复盘 review / 模拟盘 paper / 风险 risk）入口可达性。
> 本路仅写本文件；未改共享文件、未推送、未合并、未部署、不签收。
> 口径：`模块已成 ≠ 入口可达 ≠ 真实回包验收 ≠ 签收`。本地源无 `.git`，
> 无法在此核对远端 head；结论只对当前本地文件成立。

## 1. 裁决（一句话）

四域闸门只在**候选页**一条入口上真实可达（核心链按钮触发），正式入口
未挂载；且候选页风险域有一条**权限表漏登记**的硬缺陷——
`/api/research/risk-center` 在权限真源中是未知路由，编辑角色也发不出
请求，风险域经候选页永远到不了 `ready`，四域 `complete` 经此入口
不可达。复盘价格生产者 `muse-review-prices` 仍是页面零引用孤儿。

## 2. 入口地图（静态 import + 调用点核查）

| 入口 | 四域可达性 | 证据 |
|---|---|---|
| 候选页 `muse-candidate.html` | ✅ 唯一四域入口：`btnCoreChain` 点击 → 取数 → `deriveCoreInputs` → `linkFourDomainCore` → `runCoreChain`，四域状态随结果可见 | import `:193`；按钮 `:137`；取数 `:942-958`；闸门 `:972-975`；patch 进核心链 `:978-995`；状态展示 `:1003-1007` |
| 预览页 `muse-wiring-preview.html` | ⚠️ 部分、且与候选页双轨：直连 batch10/14/15 视图（receiver/capitalPolicy/review/holdings/paperView），**不经四域闸门**，无 `riskCenterView`、不取 `/api/research/risk-center`；`radarView`/`learningView` 只 import 未调用（各出现 1 次） | import `:48,52,53`；取数清单 `:194`；`linkFourDomainCore` 出现 0 次 |
| 正式入口挂载 `muse-live-entry.mjs` | ❌ 不含四域：只做三派发真源 + 真实回包注入，自述「不接正式入口」；本地源无 `muse-live.html`，该模块仅被候选页 import | 头注释 `:1-5`；import 仅 dispatch-truth/semantics-423/batch72/state `:22-32` |
| 集成 hub `muse-integration-hub.mjs` | ❌ 未 import 四域闸门/batch14/batch15 视图（radar/review/paper/risk 字样仅 p3bc 证据字段） | import 清单 `:2-23` |
| 服务端 `V6_BO/server/*` | ❌ 无四域路由实现（仅 auth/permission/write/recon 等隔离模块）；真实后端路由存在性与回包形态本地不可验 | 目录清单 + 全仓 grep |

触发条件（候选页）：须先输入 6 位代码（`:920`），点击「运行核心链」
才取数；身份 `sessionRole` 只来自 `/api/state` 回包（`:220,497`），
四域 8 路取数中 7 路为 edit-only（`grab` 在非 edit 时直接返回 null
不发请求，`:936-938`），view 角色只能拿到 `/api/state` 的雷达事件，
其余三域如实 missing/partial，不冒充正常——此点合格。
代际/身份守卫 `staleCore` 在取数后与运行后各复查一次（`:924-927,961,1000`），
换股/401 旧结果不覆盖——合格。

## 3. 四域逐域链路

| 域 | 取数路由（候选页） | 派生 | 闸门复核 | 进核心链字段 |
|---|---|---|---|---|
| radar | `/api/state`（opportunityRadar.items）+ `/api/opportunity-radar/receiver` + `/api/research/deep/capital-policy` | `deriveCoreInputs` 本股带时点事件（core-chain `:266-286`）；离线研究事件 `computeRadarOffline` 在 runCoreChain 内由 series/bars 派生（`:1084-1090`） | 未来/冲突事件隔离、接收器关隔离整组、资本政策研究限定不升级交易许可 | `radar`（patch） |
| review | `/api/decision-center/pick-review` + `/api/learn-status` | reviewEvidence/reviewReturns/reviewSamples（core-chain `:318-392`）、learning（`:423` 起） | 来源复核、模拟 learning 隔离 | `reviewEvidence, reviewReturns, learning` |
| paper | `/api/paper` + `/api/paper/ledger` | 双账 paperView 对账、paperEquity/peakEquity 双账净值派生（core-chain `:228-264`） | 账户核验、掩码冲突 partial、无出处隔离 | `ledgerA/B, positions, account, declaredAccount, paperEquity, peakEquity` |
| risk | `/api/holdings`（cfg→riskLimits）+ `/api/research/risk-center` | riskLimits（core-chain `:443-456`） | 模拟持仓不供风控限额、riskCenter 无证据恒 unknown | `riskLimits` |

闸门本体 `muse-radar-review-paper-risk-core.mjs`（827 行，唯一导出
`linkFourDomainCore:720`）：拒绝信封回包整包隔离（`:725-730`），
坏代码四域全 blocked 且 patch 全空（`:743-757`），`complete` 仅当
四域全 ready 且明示不冒充签收（`:808-809`，候选页文案一致）。

## 4. 缺陷与缺口（按严重度）

### D1（高）risk-center 权限漏登记：候选页风险域永不 ready
- 候选页 `grab('/api/research/risk-center')`（`muse-candidate.html:958`）
  → `apiGet` 先过 `permissionFor`（`:418-425`）→ 该路由不在
  `muse-wiring-permissions.mjs` 的 `READ_ONLY_SET`/`EDIT_ONLY_SET`
  任一表中 → `permissionFor('edit','GET','/api/research/risk-center')`
  实测返回 `{allow:false, reason:'unknown-route'}`（view 同样拒绝）。
- `grab` 捕获异常返回 null（`:938`），故 `riskCenterPayload` 经候选页
  **恒为 null**；闸门 risk ready 须 `limitsKept && riskCenterReady`
  （core `:700-702`），风险域上限只能 partial，四域 `complete` 不可达。
- 现有测试掩盖此缺陷：`test/muse-batch84-core-closure-wiring.test.mjs:21-27`
  只断言候选页字符串含 `grab('/api/research/risk-center')`，未验权限表
  放行——字符串接线 ≠ 请求能发出。
- 修法（归中央/主工程，本路不改共享）：先由主工程确认该路由真实存在
  与角色定级（FN091 语义表只有 GET、无角色字母，`muse-semantics-423.mjs:2019-2034`），
  再登记进权限表（大概率 edit-only，与 capital-policy 同级），并补
  「候选页全部 grab 路由 × edit 角色 permissionFor 必放行」的回归断言。

### D2（中）reviewPrices 生产者孤儿，核心链该输入恒空
- `muse-review-prices.mjs`（`buildReviewPrices/toReviewInput`）在
  `public/nova` + `server` 零 import，仅测试引用；候选页不传
  `reviewPrices`（出现 0 次），`runCoreChain` 虽声明该入参
  （core-chain `:608,1143`）恒为 undefined，pipeline 复盘窗口
  （`muse-pipeline.mjs:726`）只能走 reviewReturns 路径。
- 与 wave20 台账「reviewPrices 从未传入」一致，仍未收口；接线须定
  信号日来源（pick-review day）与 bars 来源后再由中央接，不在本路。

### D3（中）patch 五字段算了不用
- 闸门 patch 的 `radarReceiver / capitalPolicy / riskCenter /
  paperAccounts / reviewSamples` 候选页未传 `runCoreChain`
  （`:978-995` 只传子集），`runCoreChain` 入参表也不含这五字段
  （core-chain `:585-626`）；资本政策/风险中心/接收器证据只影响
  域状态字样，不进下游判定与展示明细。属「闸门有、消费无」，
  中央集成时须决定是扩展核心链入参还是明示仅状态用途。

### D4（中）双入口双轨，预览页无闸门
- 预览页四域展示直连视图函数、绕过四域闸门的未来/冲突/模拟隔离，
  且缺 risk-center 一路；同一回包两入口结论可能不一致。正式集成
  前应定唯一入口（候选页闸门路径），预览页降为联调素材或补闸门。

### D5（低）正式入口仍未挂载
- 本地无 `muse-live.html`，`muse-live-entry` 仅候选页引用且自述
  不接正式入口；四域离正式入口还差宿主挂载 + 真实回包注入 +
  真机/盘中验收，归主工程。

## 5. 实测证据（本路复跑，离线）

- 权限实测：8 路中 7 路 edit 放行/view 拒绝（edit-only），
  `/api/research/risk-center` edit/view 均 `unknown-route` 拒绝，
  `/api/state` 双角色放行（node 直调 `permissionFor`）。
- 专项测试 5 文件 21/21 通过、fail/cancelled 0：
  `muse-radar-review-paper-risk-core`、`muse-batch82-radar-review-paper-risk`、
  `muse-radar-offline`、`muse-review-prices`、`muse-paper-equity`。
  注意：全绿不覆盖 D1（无权限表×候选页取数清单交叉断言）。
- import 图核查：`muse-radar-review-paper-risk-core` 仅候选页引用；
  `muse-radar-offline`/`muse-paper-equity` 仅 core-chain 引用（经候选页可达）；
  `muse-review-prices` 页面零引用；batch14/15 经 core-chain+闸门+预览页三路引用。

## 6. 未验 / 剩余

- 真实回包逐域验收：8 路路由真实存在性、回包形态、risk-center
  角色定级与形态，须登录真实环境/主工程确认，本地不可验。
- 盘中雷达实时性、飞书实发、模拟盘 order 逐笔、真机双端：未验。
- 1229 分布与正式签收不变（453/1229，本路新增 0）；D1–D5 修复
  均涉共享文件（permissions/candidate/core-chain），归中央串行集成，
  本路未改、未推送。
