# P08：原研究通知消费已保存的助理设置

## 补丁范围和基线

独立工作区 `outcome-consumer-worktree` 完成；root 源码未由本代理修改。增量 [research-producer.patch](research-producer.patch) 相对于 root 已接收的 outcomes 补丁 `2629ac20949e6fb2714c4e52274f3ed60a9f1212412e318c6f382d97165a74f2`，不重复携带 ef7 到 outcomes 的差异。该基线 server SHA-256 为 `3ae08e02cbd146dedcda665cd1d765c0c5e1d52588ac4c8016a04d91a630e174`。

当前补丁 SHA-256：`77fd61ec52375993d17c75e5cbc447457276101de6f0165b243d3cf02b5bc40c`；已在 root 当前并行集成工作树只读 `git apply --check` 通过。

四个文件：

- `V6_BO/server.js`：三个原研究通知调用点、原学习日报 timer 和启动补发；只加通知偏好与资料复查。
- 新增 `V6_BO/src/server/assistant-research-producer.js`：三种明确原用途的共用窄 guard。
- 新增 `V6_BO/tests/assistant-research-producer.test.js`：24 项实际原函数/原 timer/真实临时档案检查。
- `V6_BO/tests/assistant-outcomes-report-consumer.test.js`：仅为原 harness 接入实际新增依赖与旧用户配置，原 23 条断言保留。

没有继续修改 strict writer、首份规则、P03/P04/P05/P11/P13/P17 或其他 producer，没有新 timer、采集器、账本或批准 TTL。

## 原断点与现在的行为

`pushLearnReport` 原本直接送 `buildLearnReport`，21:55 timer 还另行直接送 builder，启动补发调用前者；`learnMissedSeals` 在原统计落盘后直接发送；`pushOutcomesReport` 已接通严格生成与私密队列，但也未消费助理订阅。

三个调用点现在显式声明 `learning-daily`、`missed-seals-review`、`pushed-close-outcomes` 原用途，并复用原 `assistantSubscription` 的 `center:research / kind:summary / contentCategories:[research]` 语义。分类来自原函数和原统计资料，不看消息标题，也不生成新一级机会或 first-specialty 许可。

已保存设置的用户：总开关、研究类别、订阅模式在入队及每次出队前复核；非交易日再消费 `nonTradingResearch`。`custom` 与原研究订阅模式保留，只有持仓/自选/行业/重要机会/风险/盘面等范围不能由这些全局研究汇总证明时，整条拒绝，不改正文或扩大范围。首次未保存 assistant 配置的旧用户保留原订阅；已绑定保存配置的排队消息遇删除配置时不能回退成旧用户放行。一次明确撤回或失效被观察到后，旧 guard 不会因随后恢复设置而复活。

原主实例和私密通道在入队/出队复核；原队列、静默、额度、脱敏和 transport 结果处理继续由原路径负责。guard 内的 `authorization` 只表达该原私密通知路径的既有资格，不是来源验证、catalog 审核或规则批准。

**关闭通知不关闭统计。** 漏网统计仍先走原 `atomicWrite`；严格 outcomes 档案仍按前一补丁生成，然后才检查通知设置。只读两个 builder 保持可用，不因关闭通知失去页面统计。该改动不重做原学习算法、样本口径或收益认证。

## 原资料与原调度保持

学习日报出队重新读取原统计正文；正文没有每秒变化的生成时钟，只有原报告日及原统计值。推送结果日报出队再走原 strict reader，损坏、锁定、日期变化或正文原事实变化会拒绝。漏网日报绑定落盘的当日原 observation，并只读重读该记录；损坏不会从队列回调调用 `readJsonSafe` 的改名留档动作。

这些绑定只防止已排队消息在原资料变化后继续发出，不把统计文件或正文摘要称为独立来源认证。原学习汇总的完整性、漏网原市场资料的业务可用性和长期效果仍需原数据链验收；本补丁不据此宣称成熟收益、阅读回执或统一消息身份。

学习 timer 仍在原交易日 21:55–22:05 窗口、每 30 秒、原 busy 锁和日锁下运行，只统一调用 `pushLearnReport`。启动补发仍用原交易日 15:30–24:00 窗口与原启动延时；偏好或原队列阻止入队时记 `remedySkip`，不伪报补发完成。同步拒绝保留下一次原调用机会。原 accepted/unknown 和一天闭锁不在本补丁中释放；没有新增异步重发语义。

## 验证

| 阶段 | 精确结果 | 原始日志 |
|---|---:|---|
| 已冻结 outcomes 为基线，新增实际入口反例 | 1/24，23 败 | [before.tap](before.tap) |
| 首版实现 | 21/24，3 败 | [after-first.tap](after-first.tap) |
| 当前专项 | 24/24 | [after-final.tap](after-final.tap) |
| 新 24 与原 outcomes/CLI/receipt 关联 | **90/90**，失败/取消/跳过均 0 | [related-first.tap](related-first.tap) |

首次实现的 3 项失败定位到私密通道依赖被捕获为旧函数；改为每次读取当前私密通道函数后通过。没有删减断言、放宽超时或忽略失败。原同步 queue refusal 在基线已经通过，不写成 0/24。

测试直接提取实际 server 函数、原 timer 与启动补发，使用真实临时文件及原严格 writer、原 `atomicWrite`。边界停在隔离 `pushAll` 队列参数和 `beforeSend` 回调，未连接真实网关；不把这些模拟数据称为生产数据或实际手机接收。

```bash
node --test --test-reporter=tap tests/assistant-research-producer.test.js tests/assistant-outcomes-report-consumer.test.js tests/pushed-outcome-review.test.js tests/fayo-a-pushed-outcome-integrity.test.js tests/notification-delivery-view.test.js tests/fayo-a-notification-receipt-integrity.test.js tests/reference-review-followup.test.js
```

工作目录为独立工作区 `V6_BO`。`node --check server.js`、新 helper 语法、`git diff --check` 均通过。具体源/补丁/日志摘要见 [validation.json](validation.json)。24 是本次新专项，90 已包含先前 66，不能相加计总数。

## 原 36 项映射与回退

这是原 **18 个性化设置、17 非交易日推送、15 定时推送** 的三个实际研究通知消费者接线，并保留 **19 私密隔离、32 唯一主实例、33 原推送统计** 的已有边界。不是原 01/02 catalog 与优先级、真实 gateway/手机验收或全部 36 项的完成声明。

回退仅回代码，不删统计档案或原私有数据。退回本补丁前将恢复这些研究通知忽略已保存偏好的行为；在用户已关闭通知时，操作方应保留兼容 guard 或停用该通知，不能删配置伪装旧用户。此前严格 outcome 和跨日 archive/index 的回退约束继续有效。

未运行全量/浏览器、未访问凭据或生产私有数据、未真实外发/提交/部署。Root 统一集成、回归和验收。
