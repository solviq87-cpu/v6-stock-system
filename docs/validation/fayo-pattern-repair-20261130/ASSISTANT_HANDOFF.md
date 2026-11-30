# 修复研究交给原统一提醒的接口与阻塞

## 当前结论

`assistant-repair-pattern-producer.js` 明确返回 `NOTIFICATION_STATUS = assistant-policy-integration-pending`。研究扫描、原始信号归档、候选状态变化和参与计划审核继续运行；新修复提醒保留结构化事件，当前不外发。

缺口不是订阅模块的文件是否存在。已有偏好函数仅判断模式与范围，原助理还需审核优先级、用户额度、免打扰、原始证据、规则版本及通知有效期。不能把原 `pushAll` 的通用额度当成助理用户设置，也不能自行补一个批准评分、P0/P1 等级或通知期限。

## 已核对的原接口

本次只读检查另一执行组正在恢复的原模块，没有复制、修改其工作树或读取生产偏好。源文件 SHA 和实际导出见 `ASSISTANT_POLICY_INTERFACE.json`。

| 原接口 | 实际能力 | 这次不能直接采用的原因 |
| --- | --- | --- |
| `createInvestmentAssistantRuntime(deps)` | 返回 `tick()`、`preview()`、`status()`；依赖偏好、交易日历、权限、报告构造、统一审核、原日志和原发送函数 | 仅处理盘前、竞价、午间、收盘、晚间五类定时报告，暂无单股研究事件的 `submit` / `enqueue` 接口。不能把个股修复伪装成其中一个报告 |
| `createAssistantPolicyBridge({loadRules, config, deliveryReview, buildRuleInput, resolveEvidence, timingPolicies})` | 返回 `review(event, {text, now, eventId, report, sendOptions})`、`status()` | 审核依赖另一组的规则与真实证据映射；不是调用方声明允许就能发送。实际规则可用性也记录在接口盘点中 |
| `createAssistantSendAuthority({review, now})` | `issue(text, options)` 发出进程内一次性凭据，`claim(token, text)` 复检并消费 | 要求原审核已批准的 `assistantPolicy`、`sourcePolicy`、报告期限和派发前复检；它本身不补批准证据 |
| `assistantSubscription(preferences, context)` | 范围、类别、模式筛选 | 范围通过不等于 `assistantPrioritySubscription` 或统一规则审核通过 |

## 本组可交付的结构化事件

`buildRepairAssistantHandoff(event)` 返回不可变交接对象，也附在 `createRepairPatternNotice(...).assistantHandoff`。它包含原 `eventId`、稳定派生的 64 位助理事件绑定、标的、原状态变化类型、原信号及版本、原始数据与可得时点、来源、支持与反面证据、结构价位、失效条件和被替代信号。

`event.originalSignalValidUntil` 仍是原研究信号的有效期。失效通知本身需要另一套经批准的通知时效，因此 `notificationExpiresAt`、`approvedRuleIds`、`approvedPriority` 均为 `null`，由原统一审核补足；没有用当前读取时间改写源事件。

`beforeReview()` 只复核原信号是否仍成立、订阅范围、私密主实例权限和原 `noticeAuthorityVersion`。撤权后快速恢复主实例也不能复活原预检对象。`beforeSend()` 在预检通过后仍返回 `assistant-policy-integration-pending`，不存在“模块加载成功就可以发私信”的分支。

## 总管合并后的单一接点

统一提醒组需要给这类结构化研究事件提供经过原规则审核的提交入口，补全真实用户与账户范围、规则及证据引用、原通知期限策略、最低优先级、免打扰和额度上下文。该入口必须在入队前和每次派发时重新审核；最终仍通过原 `pushAll`、私密发送队列与回执路径。此处不新增渠道、定时器、批准权或持仓写入。

原信号到期、转弱或被替代时，交接中的变化类型与新旧信号引用保留；纠正消息不能因为正向研究订阅的类别转换而被漏掉。`ai-research` 模式的确认与纠正范围已用另一组实际偏好模块核对。

## 工程证据与实际效果分别记录

`ASSISTANT_COMPATIBILITY.json` 保存实际偏好模块和本 producer 的 SHA、41 个模式/阶段/开关案例。它证明范围合同兼容，所有结果均标 `scopeOnly: true`、`canNotify: false`，不证明完整统一审核已接通。

`delivery-and-capacity-tests.tap` 包含原 `pushAll` + `feishuSendPrivate` + 原 `feishuq` 的隔离入口测试：已批准预检的测试替身入队后失效，运输调用为零；明确拒绝后按五分钟冷却保留新尝试；模拟网关受理写入原持久预留，重启不重发；原额度拦截的 `true` 返回值经 `onReceipt` 仍明确记录为未发送。运输端是隔离替身，实际网络发送次数为零。

新 `repair-pattern-delivery.js` 仅用原私有研究存储、进程锁、CAS 与 `normalizeRiskReceipt` 记录预留和回执。排队、未知或已受理结果跨日、重启均不自动重试；只有确定未发送/拒绝且冷却满五分钟才可再次交原 producer 审核，最多三次。矛盾回执保持未确认，同时保留曾收到受理回执这一事实；不声称接收端已收到。

当前验收边界：工程合同与隔离测试通过；真实统一提醒发送因上述接口缺口保持待接；真实接收端回执、前向样本和策略收益效果均未验收。
