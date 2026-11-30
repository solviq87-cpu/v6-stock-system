# 本专项接口与共享文件归属

## 责任边界

本专项只修改研究解释、筛选研究投影、原研究档案消费者、评估口径及既有研究页的一段内容。云端采集可靠性、持久化底层、保存恢复、正式推送队列、账户权限和发布配置沿原负责人。本轮使用原持久化模块，不新建另一套数据库、消息队列或模拟账户。

`server.js` 只改两个已有研究路由：`/api/research/live-market` 和 `/api/research/decision-pipeline`，共两处候选输入冻结和响应范围说明。它是与另一专项最可能相遇的共享文件；总管应逐 hunk 合并，保留原 `requireEditor` 和 `createResearchReadReply`。`HANDOFF.md`、`DEPLOYMENT.md` 仅新增本专项段落，不替换其他专项记录。

## 来源、时点和缺失语义

| 字段/约定 | 本轮消费方式 |
|---|---|
| `provider` / `source` | 真实原来源名称；不凭名称认定已认证或独立来源 |
| `tradeDate` | 原资料所属交易日，`YYYY-MM-DD`；不以刷新日期重写 |
| `asOf` / `sourceAsOf` | 原判断/资料截点；epoch 毫秒，不以查看时间补齐 |
| `observedAt` / `sourceTimestamp` | 原观察/供应商时间；缺失继续为 null，不能用采集完成冒充供应商发布时间 |
| `knownAt` / `firstKnownAt` / `availableAt` / `receivedAt` / `retrievedAt` / `recordedAt` | 继续保留原不同含义；核验先后和不晚于信号，不把别名自动当相同保证 |
| `status` / `quality` / `missingReason(s)` | 负面质量声明继续向下传递；unknown、partial 与真实零值分开 |
| `retracted` / `withdrawn` / `revoked` / `conflict` / `sourceConflict` / `superseded` / `stale` / `simulated` 等 | 原负面声明不能在投影中丢失后恢复资格 |
| `strategyVersion` / `strategyConfigHash` | 来自实际加载策略包；hash 为该包 `JSON.stringify` 的 SHA256，不能充当人工批准或代码整体 hash |
| `signalId` / 原 archive `hash` / `messageId` | 三者分别代表原信号、原研究事件与真实推送消息；不得互相补造替代 |

现有模块仍保留各自合法 schema。本轮是适配原字段并检查因果性，并未宣布全仓库已完成统一数据迁移。接口方若新增时间字段，须明确单位、含义及首次可知时间，不能只改名。

## 候选与封存研究上下文

`strategy-service.js` 读取实际策略包后，将 `pack.version` 和实际配置 hash 交给 `universe-scanner.js`；`scan-with-rationale.js`、`candidate-rationale.js` 把它们带入解释；`evolution-workflow.js` 在原 `screen` 事件中通过 `attachScreenResearchContexts` 保存。

`row.researchContext` 包含原 signal、strategy/rationale 版本、配置 hash、sourceAsOf、horizon/holdingPeriod、expiresAt/validUntil、selection、market、sector、price、conditions、counterEvidence、risks、evidenceReferences 和截断说明。状态：`recorded`、`partial`、`unknown`、`omitted-capacity`。**recorded 仅表示成功保存这一投影，不能解读成数据或策略已认证。**

原生产者没有提供的 signal、期限或有效期保持 null。独立研究函数不能替代生产者签发这些字段。相同股票聚合保留原策略来源，显示上限不改变总输入分母。优先候选要求完整原时点和条件；容量省略或反证未解决时保持观察/待核对。

边界：单个 context ≤6 KiB；整次新增 context ≤768 KiB 且在原事件余量内；原 2000 行与 2 MiB 总限制不变。`researchContextCoverage` 报告 recorded/partial/unknown/omitted/identityOmitted，不能把被省略详情默认为满足。

## 实时研究输入范围

`freezeCandidateInputScope(candidates, {limit: 50, capturedAt})` 返回 `{candidates, coverage}`，在第一个行情 await 前调用。原前 50 条深克隆、顺序与分数保持。coverage 报告原输入、选择/截取数、每条去向和审计预算。最多记录 5000 条去向，再大的原输入报告明确未展示范围。bridge 自己最多处理 1000 条，并保持其原显示上限；两层范围分别呈现，不相互混用。

两个原 API 新增 `candidateInputScope` 字段；没有新 API、权限或后台刷新任务。返回前沿用原撤权复核，不能在拒绝后泄漏新增 coverage。

## 评估与结果

`buildEvaluationProtocol(decision, {recordedAt, costs?})` 返回不可变协议或 null。它写入原 analysis 的 `evaluationProtocol`，并由原 append/锁机制持久化。新记录显式 null 与旧档案“没有该字段”不同，不能把新记录的协议构造失败伪装成旧版数据。

协议包含 `scope`、原版本、原基准、`calendarHash`、`specificationHash`、`fingerprint`、`registeredAt`、`signalAt`、`freezeDeadline` 和 `preregistered`。保存同一 requestId 的并发请求只在原核心内容及源码指纹完全相同时复用首个事件与首个协议；真实内容冲突仍拒绝。

模式分开：

- `preregistered-primary`：原有效协议且在下一可参与开盘前登记。
- `legacy-descriptive`：旧档案的描述性复盘，不能追认成事前验证。
- `sensitivity`：读取时显式改变成本的压力分析，不能覆盖原主结果。

原 `observations` 保持兼容；新增 `attempts` 是全尝试分母，含失败、未知、缺数据、待成熟和无法参与。页面查询的行分页与总体 groups 分开说明，避免用当前页代替总体。原 excess 列继续保留；新增 `matchedCostExcessReturnPct` 明示同成本基准，旧值不静默改义。

结果引用原 run/signal、协议 hash、体系版本和目标期限，不绑定另建卡片。四体系仍是同一股票上的四个判断，不能当四份独立股票样本。`trainingEligible=false`、`autoPromotion=false`，原独立风控与研究批准不变。

## 日常输出与原推送依赖

`buildDailyConclusion` 从原可见 screen/analysis 纯计算；`renderDailyConclusion` 生成供原报告入口使用的有界文本。`workspaceView` 和原导出包含同一个 `dailyConclusion`，既有研究页面直接消费。没有扫描、采集、训练或推送副作用。

输出包含 market/directions/priority/watch/risks/changes、完整 coverage/dispositions、原事件身份和限制。默认优先≤3、观察≤5；上限不是配额。只读查看当前日期时，旧证据不能转成今天的市场事实。

日常结论仍为 `delivery.status='report-only'`、`messageId=null`、`canNotify=false`、`canTrade=false`。本专项续接补齐自身内容适配职责：`workspaceView` 在已经读取的原事件上实际调用 `buildDailyResearchAttachment`，`exportResearch` 保留同一 `dailyResearchNotice`。没有新增扫描、I/O、调度或 API。附件最多128 KiB、正文最多16 KiB；缺档案、历史查询、旧日、未来、到期、原事件hash/inputHash或原候选投影不一致时给出拒绝原因，原研究报告仍可读。

`dailyResearchNotice` 的 `status='prepared'` 仅表示内容准备完成。它包含原screen/run时钟与身份、候选原条件/反证、股票及内容类别、正文digest与语义fingerprint；查看时刻不加入身份。`delivery.status='awaiting-original-admission'`、真实消息ID为null、`authorizesDelivery=false`。`composeDailyResearchReview(report, attachment, {now})` 保留原复盘正文及完整source，增加来源和组合正文绑定；旧日、已带消息ID/批准、重复附加等明确拒绝。**只有 `ok===true` 才能使用组合正文；拒绝响应中的原report仅供只读诊断，不能当发送fallback。**

本专项已在固定 `3eb96d9a` 的原 `buildReviewMessage({withSource:true})`、`createReviewProducerNotice` 和原policy bridge上组合验证，不再仅借学习日报guard证明格式兼容。原 `8a54454b` 目录和助理共17个实际加载依赖文件均匹配精确提交。缺 `buildRuleInput`、`resolveEvidence`、`timingPolicies` 时原桥明确返回 `RULE_EVENT_EVIDENCE_ADAPTER_MISSING`；正文变化不能借原审核回执。见 [实际原消费者组合](continuation/daily-notice-interop/README.md)。

总管最终合并共享 `server.js` 时，需要让原复盘capture/缓存读取这份当前附件，在构建和发送前重检时消费同一来源语义；不能在推送关键路径同步执行完整workspace评分，也不能无原准入直接向旧 `pushAll` 追加正文。权威事实/审核resolver、用途及订阅、原队列和真实消息回执仍沿原推送专项。当前基线尚无这套最终共同生产入口，08保持部分完成。不能借标题、force、高分或假的fixture审核绕过A/B/C；测试审批仅在隔离进程中存在。

初轮依赖版本和脏文件 SHA256 见 [推送组合报告](push-interop/README.md)。续接已从规则 `8a54454b`、助理 `3eb96d9a` 的精确提交只读重建加载依赖，13 个文件全部匹配提交，原 20 项组合再次通过，见 [固定依赖复验](continuation/push-interop/README.md)。原工作区未提交修改未被覆盖。更正/撤销必须引用真实 `sourceMessageId`；研究 hash 不替代它。不得把网关接收认定为设备已读。

## 合并与回退

总管合并时保留另一专项的新可靠性字段/持久化调用，逐处确认上述 source clocks 和负面 flags 没有被其适配器抹去。待依赖冻结后重跑 push-interop 及双方现有全量/浏览器门禁；合并提交自身另验。

回退先保全新增研究事件、原 hash 链、原评估协议和失败样本，再回退本分支代码；不删除档案、重置推送日期或重写旧协议。旧消费者可忽略新增字段，但不能把旧版回读当已理解新字段。生产发布仍归原唯一发布者和总管，本专项不修改发布配置。
