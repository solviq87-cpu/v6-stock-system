# 原39.a：信号失效退出的既有入口与接线缺口

这是原39.a“研究信号失效退出”的隔离研究能力盘点，不是生产故障判定，不新增专项。本次仅保存源码/原CI身份和接续提案；不运行测试、实验、消费者或撮合，不改正式策略、账户、门禁、通知或active源，零新增费用。该缺口只挂39.a，不阻本批39.c或其他独立条件。

业务源码固定于 `528b896e2dd475894f5a664794b5e42e581c54cb`。本次逐份读取8个指定文件，当前字节均与该版本一致；Git blob、字节数和SHA见[JSON](signal-invalidation-exit-gap-20261212.json)。历史CI另固定于e10，不能把528b静态一致或旧e10通过冒充新运行回执。

|原入口|真实存在的退出/状态分支|缺失的接线及范围|
|---|---|---|
|`src/core/participation-plan-replay.js` 的 `replayParticipationPlan`|已持仓的pendingExit在下一有效开盘尝试退出；按T+1、跌停、停牌/成交量、冻结feePolicy和滑点处理；触发与成交分开|pendingExit仅风险线、第一目标、持有期三个来源。参数没有外部失效观察/退出回调；入场后不再重新评价confirmations，故不能把原signal withdrawn/invalid直接接成退出。|
|`src/core/participation-plan.js` 的 `evaluateParticipationPlan`；`participation-monitor.js`|前者能把撤回/替代/失效信号归invalid，并明确风险线触及不代表卖出；后者对已持仓信号的withdrawn/invalid/superseded形成警示|这些是参与资格或风险警示，未连接到回放pendingExit或实际卖出；superseded警示也不能无条件等同退出。|
|`src/core/strategy-portfolio-lab.js` 的 `replayStrategyPortfolios`|下一交易日持有退出，或依据前收止损；原执行/费用/流动性路径保留|pass进入候选，fail/unknown并不形成失效退出。固定one-session-hold不能改名为信号失效。|
|`src/core/paper-replay.js` 的 `replayPaperAccount`|前收止损或股票不在picks时再平衡退出；持仓价/名册不可知时停止，避免假退出|不在picks还可能是排序、名额或资格变化，不等同原信号失效；无外部失效输入。|
|`src/strategy/position-ledger-backtest.js`及research-v2版本|持有期及v2可选止损置sellPending；原阻单与重试保留|selectCandidates仅控制买入，v2的entryEligibility也仅为开仓证据，没有已持仓外部失效退出分支。|
|`src/core/paper-order-lifecycle.js` 的 `createPaperOrderLedger`|内存账本接受显式SELL，核T+1、冻结份额、费用及守恒|只消费调用者给定订单，没有信号失效判定或完整市场可成交性模型，不能单独验收39.a。|

原e10 CI证据仅继承，测试文件为`V6_BO/tests/participation-plan-replay.test.js`：

- **9659**：风险触发记录与成交分开；同日T+1阻断，随后开盘模型才退出，跳空价格不假定等于止损价。
- **9661**：跌停、停牌阻止模型退出，后续目标不能覆盖先前风险。
- **9662**：结构/固定方案使用相同观察、费用和保守成交假设，不宣布优胜。

原公开passed-lines解压SHA为`912448cf68e2f03721083524a0aa89f815178d67b94b4683f506989bd8bd4d13`。这些旧控制可以复用退出基础设施，但未测试“原信号失效导致退出”，不签39.a已完成；也不把旧断言中的纸面净值解释为真实收益。

最小接续提案交原C研究owner：在原`replayParticipationPlan`增加一份冻结的失效观察输入，而非新造撮合或任意可执行callback。可提议包含`code`、`signalId`、`strategyVersion`、`invalidAt`、`knownAt`和来源身份（sourceId/sourceVersion/evidenceHash等）；如原计划需strategyId/signalVersion一并匹配，应沿用其原身份。**这些字段只是提案，尚未实现、未审批，也未形成正式条件或接口承诺。**

提案仅让已确认、同标的同信号版本且在研究决策时已知的显式失效观察进入原pendingExit，随后完全复用原T+1、费用、滑点、流动性和下一有效开盘路径。失效发生时间与首次可知时间必须分开；晚到不得回填过去、未来观察不得提前消费。缺失、未知、未成熟、未运行应分别保留，不视为fail或自动退出；撤回、替代、过期等状态是否满足退出研究条件须原owner明确，不能自行合并。不得调stop/horizon假装信号失效。

后续仅在原owner确认范围后，DTL可设计一次最小隔离对照，区分触发/排队/阻断/模型成交；本材料没有运行该对照。风险或退出结果始终是研究推演，无真实下单权，不接真实通知或账户；不冒千股跌停或全部证券类型规则验收。其他原条款证据照常继续。
