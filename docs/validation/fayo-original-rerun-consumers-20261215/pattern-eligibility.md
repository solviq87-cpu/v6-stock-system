# 逐日资格与原冻结计划的连接

原 32.h 已有形态按环境的价变研究。32.j 需要原决定和执行资料。本次为 32.j 与 80.p 提供一条只读纸面回放路径，不增加市场样本或验收数。六形态的定义、阈值、四个原生策略及其交易逻辑均未改。

## 入口与边界

[入口](../../../V6_BO/src/core/dtl-original-pattern-eligibility-rerun.js) 调用原 [replayParticipationPlan](../../../V6_BO/src/core/participation-plan-replay.js)。一次接一份真实留存的原参与计划。输入不申报完整市场分母。必须在原计划冻结时就有与证券、日期和版本对应的形态证据。事后补一个信号标识、改策略名或用价变标签生成计划均不符合口径。当前资料未提供可用于这一接口的真实冻结计划。

外层由统一调度核私件路径、字节和回执。内层 `payload.inputs` 包含下列五件，每件为 `{text,sha256}`，哈希针对原 UTF-8 文本。检查发生在解析及规范化之前。原件来源不同的字段不能靠相同证券代码替换。

|原件|与原决定的对应方式|
|---|---|
|plan|原 `fayo-participation-plan/v1` 创建时冻结快照，原规则版本、termsHash、时间、信号、区间、风险、目标、期限和成本原样交回放函数。|
|signal|与 plan.signal 深度一致。原 evidence 中已含形态的行保留 code、source、tradeDate、dataAt、availableAt、recordedAt 和 pattern。pattern 是原雷达的 id、version、kind、status、reason。只接原六项中已匹配的明细，允许同日多项，不将一份计划多算。|
|rules|原 source、code、planId、planVersion、termsHash、signalId、signalVersion、knownAt、recordedAt 与 assumptions。明确原确认后下一开盘模型、同 K 线处理、T+1、数量及最大参与率。回放日历使用原计划时可见的沪深交易日历。|
|fees|与计划及参数快照内的 costAssumptions 一致，检查原费率版本、可知时间、生效日和滑点。成本按原函数计算。|
|market|source、datasetId、code、environmentBasis、knownAt、recordedAt、bars 和 confirmations。日线从计划后第一个交易日开盘起连续覆盖至回执末日。每行绑定来源、数据集、证券、日期、开收盘时间、可用及落档时间、未复权 OHLC、股数、终态、停牌、可交易、ST 和开盘涨跌停阻断标志。确认用原 observedAt、quote、confirmation，保留原信号版本和实际条件值。|

回执的 receiptHash 取原 plan 字节摘要。source、datasetId、environmentBasis、knownAt 和 recordedAt 对齐 market。环境依据须与冻结计划的市场依据相同，未另写依据的计划只按其原 regime 对齐。coverageStart 是形态形成日，coverageEnd 是最后一个执行日。denominator、observedCount 和返回 count 均按本次一份绑定计划计数，不能解释为成交笔数。缺原件、缺政策、未通过身份或时序核验时返回 null，由调度保留待核缺口。

输出保留原未成交、歧义、假设未平仓和假设已平仓状态。仅原函数认可完成的纸面路径有净额。原函数的流动性依据为已完成日线的量，开盘时并不知道全天成交量。actualExecutionClaim、canTrade、canNotify 和 acceptanceClaimed 均为 false。该回放不会触发真实委托、写入账户、通知或训练，也不能证明真实进出或实际净收益。

## 验证记录

基线 `b1094f4b` 的裸回执含环境字段但无原件时可显示 ready，实际缺 consume 与 withdraw。专用调度对照实测 consume 为 undefined。独立 helper 仅负责内层校验，统一注册与原私件校验单独接入。

[人工接线测试](../../../V6_BO/tests/dtl-original-pattern-eligibility-rerun.test.js) 用测试夹具比较原函数输出，四种回放状态和费用均逐字段一致。反例覆盖缺件、错版本、晚到、不同证券、未回传状态、股手单位冲突、错日以及已替换字节。首轮测试构造误认为晚到证据仍有有效计划，随后又误取空风险对象，已改为断言原入口拒绝该计划。另一次反例发现缺失确认条件会被当成未成交，增加条件完整性检查后通过。原始否定条件仍留作实际拒绝。两项 helper 控通过，组合树上的三项调度和注册专项通过。调度核验了原计划回放、摘要封存、撤回及缺件或换件时的状态不推进。
