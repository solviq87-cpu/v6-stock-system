# 数据资产消费、八闭环及逐股追溯：本线检查与主线接续

复用原资料而不重建采集/总台账：`docs/function-integration/source-ledger.cjs`/`sources.tsv` 已有来源、字段、授权、实请求、有效行、消费者与持续验证七层；`V6_BO/config/data-source-registry-2026.json`、`data-source-catalog.json`、原readiness和治理映射继续权威。原122条是该历史登记的分母，不把它当今天全部可合法获取来源、当日名册或全部可用数据。旧provider实际请求证据不在本轮重复执行。

本线追加 [frontend-consumers.tsv](frontend-consumers.tsv) 为nova源码中157条静态API字面量引用索引，已列源文件和imports。动态路由、共用客户端、间接调用、条件未触发均无法从字面量计数认定；“未找到字面量”不能宣称接口无人使用。“存在引用”也不能证明实际消费。完整运行统计/私有资产/实时数据覆盖由主执行线核验，本线不伪造消费率或闲置率。

## 资产—字段—生产者—展示消费者矩阵

|资产 / 已有关键字段|已有生产/存储证据|已有UI消费者 / 用途|必要/可选与现存边界|本线动作 / 业务责任|
|---|---|---|---|---|
|逐股报价：code、quoteAt、receivedAt、quoteSource、price、volume/amount|原market-data-center及decisionQuoteGate|market.js / decision-view / stock-daily-facts，报价、计划与图表|原15秒报价门禁不放宽；历史研究与实时用途分开|不重新采集；统一选择域不得改原报价；主线验证传播|
|统一状态：snapshotSchemaVersion、sessionRole、marketClock.day、dashboard|原/api/state权威投影|client.assertAuthoritySnapshot / app域订阅 / home-layout|只读身份不能得到私密systemReadiness/修订|新布局和context无身份权力，不承接私密数据缓存|
|市场宽度：source、scope、day、quoteAt、knownAt、observed、total|原marketDistribution与恢复coverage|market-evidence / decision天气|原覆盖分母及天气门禁不变；缺失非中性|保留事实/结论分层；主线验证沪深北真实范围|
|板块/资金：sectorsDay、sectorsAt、供应商sourceTimestamp、retrievedAt、净额/单位|原板块快照及资金供应商估计|decision-sector-context / capital-policy / market.js|日期相同不等于统计范围相同，取得时点不代替源端|新卡保留独立口径；主线继续资金422/覆盖恢复|
|正式候选：poolDay、code、reason、score、resonanceStrategies、sharedQuoteGroups|原core/decision-model及decision-center运行|原decision-model reader→decision-view→详情/计划预填|共振名单可共用报价，不按数量当独立概率|新卡renderer不计算或授予策略许可|
|逐股排除/对照：reviewControls、role、reason、quoteAt、source|原buildDecisionBoard的control/retain|原研究对照及决策证据|control最多5条，ranked近选仅3条；报价gate失败只汇总且continue，不能还原任意股|发现证据边界，登记主线补原追溯，不修改筛选算法|
|财务：financialReview.code/day/asOf、evidenceHash、metrics、missing|原财务排雷/决策权威包|decisionFinancialReadout / research|未披露/不可比/缺失不能当无风险|保持前置缺口；模型研究需独立批准|
|新闻公告：已知时间/原始来源、正反证据、覆盖缺口|原news-evidence与风险依赖|研究/事件/风险组件|技术类必要依赖与可选依赖按原策略声明；不擅自统一强依赖|引用主线已修复成果，不在UI改门禁|
|形态/趋势/竞价：原池、冻结日、实际命中理由|原六形态/竞价/盘中生产者|native-pattern-readout / opportunity-map / home-pick-readout|不同生产阶段不得互相补时间或升为正式推荐|保留卡片用途标签，主线核逐策略漏斗|
|执行：paper-execution-checklist-v1、day、generatedAt、items.state/reason|原冻结计划、条件意图、成交与日报|execution-evidence / 原决策执行面|私密编辑身份；当前清单120秒缓存与报价15秒是两类时效|复用原reader，不从价格推断成交或未成交|
|通知：通道状态、投递审计、受理/拒绝/未知|原唯一中央发送器/推送日志、主线#985|push-log-readout / operations|受理不是设备实际送达；超时未知不能重放|布局操作绝不调用发送；主线继续完整性/去重/期限|
|复盘/因子：原日/信号ID/期限/成本/成熟标签/模型版本|原daily-pick-review、研究档案、批准排名模型|close-review / research-review / daily-pick-review|五期限成熟与样本外不能靠CI证明；研究不自动晋级|按原字段呈现，主线验证真实交易日闭环|
|观察池：原候选身份、day、跟踪事件/退出依据|原opportunity-watch/participation生命周期|机会观察、stock-timeline|退出观察不等于策略看空，未见记录不等于未运行|全域context只改阅读，主线核退出/持续推荐治理|
|健康：systemReadiness.asOf、components/dependencies/gaps、trace/resources|原system-readiness投影及进程trace|readiness-diagnostics / operations|scope=this-process-observed-stages不是跨主机完整追踪|不新增健康timer或恢复按钮，缺证据保持未验|
|布局：version、card.id/w/h、方向profile|本轮workbench-layout/editor的本机localStorage|隔离三方向预览 / 组件工厂|只存展示元数据；无行情/证券/身份/URL；非跨设备同步|本线代码+定向检查完成；正式接入待方向/原配置合同|

## 八闭环对账（责任及证据不冒领）

|闭环|沿用代码/记录|本线可核实|仍需业务/生产证据|
|---|---|---|---|
|数据|原source-ledger/中心/快照|字段与消费者索引、原quote门禁位置|当日真实名册、合法数据、一次采集、恢复补算与覆盖率|
|分析|原decision/天气/新闻/财报/资金|支持、反对、未知的原reader和用途边界|来源冲突裁决、同源去权、适用市场实效|
|选股|原后台scanner/decision-center|有examined/validQuotes/unassessed/blockedCounts；并非逐策略全部名册|每策略应扫/实扫/淘汰/异常漏扫/合格零、耗时|
|通知|原中央sender、#985|已有唯一生产线与本线UI无发送|正式信号完整性、期限内派发、真实设备送达、失败恢复|
|跟踪|原冻结身份/观察时间线|部分UI可读路径|任意股退出理由、重复推荐治理、失效通知与真实追踪|
|复盘|原五期限/归档/研究批准|已有读出与条款，不额外造任务|成熟交易日、成本、样本外及批准后的正式使用|
|交互|原chooseDecision及新context/editor|新八卡统一证券/范围/筛选revision，原联动继续保留；12场景和交互通过|正式所有卡片数据仍需原接口逐一适配，不能把空态同步当业务打通|
|运维|原readiness/health/trace/唯一发布者|读取范围及未知态合同|全日运行、报警、备份/恢复/回滚/重启、长期稳定现场证据|

## 新增追溯与时效要求的实际检查

1. `client.js:24` 的createSnapshotPoller默认5秒，仅读取既有认证云快照，不调用行情商、不刷新quoteAt。`client.js:439` 的createRevisionHintGate默认15秒是重复修订提示节流。`src/core/decision-model.mjs:47` 的decisionQuoteGate按原quoteAt检查15秒、同日、接收顺序。这三者不能合并称为“15秒刷新有效”。
2. `src/core/decision-model.mjs:344` buildDecisionBoard有examined/validQuotes/unassessed/qualifiedCount/blockedCounts；`control`最多保存5条，gate失败路径在计汇总后continue，`ranked.slice(3,6)`只留3个近选对照。**该接口不能证明任意代码的完整漏选原因**。不把reviewControls缺一只股解释为它通过、未扫描或无风险。本线不删这些原容量/风险限制。
3. `execution-evidence.mjs:17` 已有逐股冻结/等待/风险/已执行/复盘证据，并有私密角色和缓存校验；它是执行状态，不是全市场筛选证明，也不是“为何未推送”的充分证据。
4. `readiness-diagnostics.mjs:59` 有进程trace的active/dropped/evicted、diagnosticIssues与timingBreakdown状态；本线未获得全市场每策略时长分布和任意signalId的端到端账本，不凭本地轮询耗时补造。

## 交给原主执行线的兼容增量建议（不另认领业务实现）

|原总账子项|原位置 / 接续方|最小兼容方案及验收条件|
|---|---|---|
|D12/D16/D17|原scanner/decision统计，主执行线|在原扫描回执内补可选分阶段count与开始/结束/原源时点；旧字段不删。以scanId、策略版本、当日名册代次核对漏斗守恒；分桶正当排除与异常漏扫，测p50/p95但缺样本则不算|
|L04/D17|原逐股档案/信号/通知回执，主执行线|同证券+交易日+scanId+strategyId+signalId记录原阶段和reasonCode/evidenceRef；原筛选/参数/门禁不变。可查询未入池证券，但不可按“当前条件”回算历史理由；控制记录有界分页而非无限扩大原包|
|D18/D19|#985及原中央发送/恢复，主执行线|串联原生产、队列、审核、配额/冷却、派发、受理及实际送达；未推、未知、拒绝明确区别，原报价期限不宽限；缺设备回执保持未确认|
|D10/D16|原行情/快照/策略回执，主执行线|分别记录quoteAt→receivedAt→snapshotAt→computedAt→enqueuedAt→acceptedAt，使用可核对相同事件和时钟偏差说明；不能跨来源直接相减或借客户端刷新时间|
|D11/D18|原依赖声明/失败trace/积压队列，主执行线|必要/可选依赖分开；仅原合格恢复事件触发适用补算，防重入/跨日/过期信号重放；积压按原配额/优先级清理并留原因，不新增采集器/机器人|
|D06/D15/D21|原复盘/研究/批准，主执行线|原五期限、环境分层、成本、失败样本及同源证据去重；历史经验不自动修改正式权重；自然周期与批准回执另验|

前端接续契约：复用已认证ctx.api和onState/onDecisionCenter，不另建fetch循环；将原字段适配到readout。按证券身份/时间范围/筛选revision核对晚响应；各卡片保留自己的来源、单位、时点与缺口。全域追溯字段未返回时显示“未提供该阶段记录”，不填“未命中/已送达”。正式跨端布局保存须原配置CAS合同确认后接入，当前只本机。

本次没有请求生产快照或重跑主线已有现场诊断，避免重复消耗及跨线覆盖；全部运行级缺口交回原责任线。统一部署仍由唯一发布主体完成，本线不以Cloud预览代替正式发布。
