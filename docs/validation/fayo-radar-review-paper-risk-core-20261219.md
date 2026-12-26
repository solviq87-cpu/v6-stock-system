# 雷达/复盘/模拟/风控接核心链集成门（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、
不签收、零新增费用。本线只新增独占文件
`muse-radar-review-paper-risk-core.mjs` + 测试 + 本凭据，未改热共享
文件（core-chain/candidate/pipeline 均未碰），待统一代理串行攒批
集成与推送。代码由用户 API `gpt-5.6-sol` 产出（三次调用合计
24,613 tokens：首调 10,008 空返回照计、产出 13,603、夹具修正
1,002），本地复核与原反例复跑。

## 核查结论（最新代码，集成前真缺口）

核心链 `deriveCoreInputs` 此前已接 state 雷达事件、pick-review、
paper 双账、holdings cfg，但四处可复现缺口：

- 雷达：`at=2099` 未来事件与 2020 年旧事件均被 wired 为
  「本股事件」；receiver（接收开关）/capital-policy（资金政策）
  回包从不被核心链咨询，接收关闭、研究限定仍照常接雷达。
- 复盘/学习：`reviewView` 调用未注入时钟，来源不可复核时
  （回包缺失）已派生的 reviewEvidence/learning 仍可进链。
- 模拟盘：pool 双账 ready 时 pre 账户 conflict 被静默掩盖，
  wired 只报对账一致，无冲突登记。
- 风控：holdings 为 mock 来源且持仓 qty=-100（view error）时，
  declaredAccount 已隔离，但 cfg 的 maxPosPct/stopPct 仍被 wired
  为 riskLimits；FN091 `riskCenterView` 无任何生产调用方。

## 本线集成门

新增纯函数 `linkFourDomainCore({code, role, today, now, derived,
receiverPayload, capitalPayload, pickReviewPayload, learnPayload,
paperPayload, ledgerPayload, holdingsPayload, riskCenterPayload})`，
位于 `deriveCoreInputs` 与 `runCoreChain` 之间，返回
`{status, patch, wired, skipped, domains}`：

- 雷达：未来事件、同 id 异义事件隔离；receiver 关闭/异常隔离
  雷达，未查询只降 partial 不冒充 ready；capital 研究/模拟/
  拒绝时 `canTrade` 恒否且不升级申报账户，未查询如实登记。
- 复盘：以注入时钟复核 `reviewView`，信号日/freezeHash 与已
  派生证据不一致或回包缺失即隔离 reviewEvidence/Returns/
  Samples；学习模拟来源/异常/无回包隔离 learning。
- 模拟：双账逐账户复核，ready 账户保留但 conflict/partial
  账户登记 `paper-<state>-masked:<key>` 降 partial，不再静默
  掩盖；回包缺失时已派生 account/positions/双账/峰值全隔离。
- 风控：holdings 模拟/异常/跨账户时 riskLimits 与
  declaredAccount 一并隔离（修复 cfg 洗白）；riskCenter 接入
  为证据（ready 才显等级，异常恒 unknown 不报 low，
  acceptance 恒 not-formally-accepted），等级不改阈值不改裁决。
- 角色：receiver/capital/review/learning/holdings/riskCenter
  为编辑路由，role 非 edit 时回包不采信、已派生证据隔离。
- 总状态 complete 仅指四域证据齐全可判，不等于正式签收；
  不造阈值、不升级交易许可、不透传 focus 等无关字段。

## 统一集成点（主工程/统一代理）

candidate 页核心链点击时编辑角色新增三路只读 GET：
`/api/opportunity-radar/receiver`、`/api/research/deep/capital-policy`、
`/api/research/risk-center`；`derived` 后调用本门，patch 覆盖
runCoreChain 的 radar/reviewEvidence/reviewReturns/learning/
account/positions/ledgerA/ledgerB/paperEquity/peakEquity/
declaredAccount/riskLimits，wired/skipped 追加展示；
radarReceiver/capitalPolicy/riskCenter/paperAccounts 先作证据
展示，pipeline acceptance 消费口径归主工程确认。

## 分开统计

- 专项：新增 6/6 通过（含四原反例复跑：未来雷达、receiver
  关闭、模拟学习、ready+conflict 模拟、mock 持仓风控洗白、
  风险中心无证据不报 low）；关联套件（新专项+batch82+
  core-chain）70/70，fail/cancelled 0。全量回归归统一攒批。
- 1229 分布 full 37 / partial 715 / missing 477 不变；
  正式签收 453/1229，新增 0；干净轮次仍 0。
- 剩余：candidate 正式入口三路取数与 patch 合并（热文件归
  统一集成）、pipeline 对 riskCenter/capital 证据的裁决口径、
  真实回包逐卡、盘中雷达新鲜度、飞书实发、模拟委托逐笔、
  真机双端、全量回归与签收归主工程/外部，未冒充。
