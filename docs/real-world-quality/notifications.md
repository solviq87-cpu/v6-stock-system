# 候选机会与投递事实核验

本组沿用 `decision-research-pipeline → candidateOpportunityReview`、`paper-decision-plan → observedPlanPath` 及 `investment-assistant-runtime → 原政策审核 → 原队列 → 原回执索引`。基线为 `2f07d70dcbd153dbacdbeb6911e6ec217c3dc586`。2026-12-01 在隔离 Cloud 工作区重放，测试通知全部由进程内的本地替身接收。评估时钟由夹具指定。这里测量的是合成输入的可重复状态转移，实际设备送达数与生产撤回成功率均无可核验分母。

## 缺口及结果

|业务位置|基线可复现的输入及问题|候选行为|
|---|---|---|
|`src/core/research-opportunity-review.js · candidateOpportunityReview`|错误请求日与错误交集日相互吻合；重用旧交集，代码别名矛盾、来源为模拟、字段回执来自未来或已过期。报价仍可能显示新鲜|核对证券、原始交易日、报价/回执/决策顺序与明确的到期时间。已知的来源合成标记、模型生成或撤回使相应机会证据保持未知。已有 15 秒时限与原分数保留|
|同文件 `observedPlanPath`|冻结路径先出现止损失效条件，随后越过入场区间上沿又返回。后续样本再次成为原情景的支持证据|保留三个样本及其时点，失效之后的价格仍可复盘。情景对应的支持证据只取首次止损失效之前的样本。观察路径不证明成交或连续路径完整|
|`src/server/investment-assistant-runtime.js · beforeSend`|排队时通过，派发前核验发现订阅关闭，随后恢复订阅。同一旧闭包再次返回允许；原政策复读跨过截止时点时也可能仍返回允许|旧预留捕获的首次拒绝持续生效，预留续用也不能复活。复读后再次检查权限代次和冻结期限。撤销和过期进入原回执状态，恢复订阅不补发旧消息|
|同文件 `receiptStage/history`|只有 ok 标记、接受状态混有明确未发送/网关拒绝、回执显式引用另一消息，或本地派发已被拒绝再收到接受；重启后两条同序号记录事实来源不同|没有肯定网关证据、显式事件/消息标识不匹配或相互矛盾时记 unknown。重启校验原索引字段和转换，同一序号内容冲突拒绝采信。原闭包内明确的网关接受只记录 gateway-accepted，receiverConfirmed 永远为 false。合法迟到的网关回执仍可记录|
|`src/server/assistant-dispatch-index.js · normalizeRecord`|单条“最新记录”绕过上一状态校验，允许在期限之后标记开始发送，或接受从未可能到达的状态序号|排队/发送须在有效期内，各状态序号须符合原 queued → sending → 终态协议。矛盾记录不能进入历史配额与授权投影|

文件位置均相对于 `V6_BO/`。本组未更改生成候选的排序、交易日历、实盘授权、模拟 T+1/涨跌停/流动性门禁、正式通知配置及传输实现。事实依据不足继续呈现未知。单次后续审批不能把同一冻结消息的过去拒绝变成允许。

## 独立验证

同一份 8 项专项先在基线运行，0 通过、8 失败；候选 8 通过、0 失败。8 项覆盖多个输入变体，不能据此估算生产错报率。成功对照中，已在有效窗口发起的合成消息，收到有效的延迟网关回执后保持“网关受理”；重启、多次读取以及过期或撤回的消息均无额外派发。源日/证券匹配、稳定时间及未失效的证据仍能生成原研究观察。[基线失败 TAP](validation/notifications-before.tap.gz) · [候选专项 TAP](validation/notifications-after.tap.gz)

当前候选的关联组合 849 项，849 通过、0 失败、0 跳过。组合包括实际原策略研究入口、模拟计划观察、原助理审核、新闻撤回、投递历史和明确拒绝回执的冷却重试。真实用户手机、外部机器人和生产账户均未接入这些测试。例行审核是否按正确原文修订或纠正在相关 producer 用例中验证。机器未向用户或券商发送任何正式指令。[组合 TAP](validation/notifications-combined.tap.gz)

```bash
node --test --test-reporter=tap V6_BO/tests/real-world-notification-facts.test.js
node --test --test-reporter=tap V6_BO/tests/real-world-notification-facts.test.js V6_BO/tests/{assistant*,investment-assistant*,repair-pattern-delivery,research-opportunity-review,fayo-opportunity-density-and-path,paper-plan-notice*,news-producer*,recommendation-evidence-review,decision-research-pipeline,live-candidate-bridge,paper-plan-observer*}.test.js
```

基线与候选专项原始未压缩 TAP 的 SHA-256 分别为 `b8e4e43dbcf72746ec2803a99df42497c47b842045ee42006708ae19a7022589` 和 `dc7b5595f0ee5892a33ba26debf9a80a02a785c734a14060af76763029afc5fe`。可用 `gzip -dc FILE | sha256sum` 校对本次记录。再次运行的耗时不同，日志哈希也会变化。

## 总管接入与恢复

原后台继续通过已有投资助理审核、原队列和现有回执控件消费状态，未创建新权限或传输通道。旧归档的合法序号、状态、延迟确认和只剩最后一条记录的读法保留。出现非法序号、过期排队或互相矛盾的流水时，需核对原始日志，不能根据这份流水发起补推。回退时一并还原上述三份源码并运行原审核和去重回归，保留全部旧归档，不清空配额、来源或消息状态。总管负责全量回归、双端实机及最终集成。
