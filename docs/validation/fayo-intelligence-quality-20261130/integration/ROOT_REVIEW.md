# Root 改动独立交叉检查

检查日期：2026-11-30。检查者：candidate_quality。产品代码修复由 root 执行；本次检查仅在 evidence/cross-review 写独立验证脚本和记录。先前自身文件的两项交叉缺陷另见 candidate/HANDOFF.md，本报告不将自测代替独立检查。

## 检查范围

- `V6_BO/src/core/research-daily-conclusion.js`
- `V6_BO/src/core/research-workspace.js`
- `V6_BO/src/core/live-candidate-bridge.js`
- `V6_BO/public/nova/research-records.js`
- 上述功能的原测试，及筛选上下文、冻结协议、原存储与分页的必要相邻合同。

## 已发现并复验闭合的问题

| 优先级 | 实际问题 | 修前证据 | 修后复验 |
|---|---|---|---|
| P1 | 只有 observedAt、无原可知/接收时间，仍进入优先名单 | daily-priority-before.tap/json | 缺少可知证据降为观察 |
| P1 | 前交易日引用仍满足当日市场/板块条件 | 同上 | 日期/时点需同日 |
| P1 | 引用状态 superseded 或缺失仍作为正面证据 | 同上 | 使用允许状态集合，未知/撤回保持受限 |
| P1 | 已归档独立 counterEvidence 被日常摘要忽略 | 同上 | 进入候选反证与风险摘要，退出优先 |
| P1 | validUntil 已过，因 expiresAt 更晚而继续优先 | 同上 | 采用全部有效声明中较早的有效期 |
| P2 | horizon=0/负数/布尔/空对象可冒充适用期限 | 同上 | 仅明确有效期限可通过 |
| P2 | 期限变化没有进入相较上一版变化 | 同上 | 期限、失效和证据状态纳入原变化比较 |
| P2 | 两进程同一原 capture 在锁外生成不同 protocol.registeredAt，第二次误报内容冲突 | protocol-race-before.tap/json | 同原内容复用首次协议与事件，保持原锁和内容冲突检查 |
| P2 | candidate.code 与 candidate.symbol 冲突时仍交叉展示错误证券身份 | bridge-identity-before.tap/json | 拒绝该候选并保留 invalid-security disposition |

上述最后一项是原相邻边界，并非本次审计计数改动新引入。未发现 P0。没有把修前失败删除或改成预期通过。

### 优先资格复验控制

`daily-priority-review-initial.cjs` 和 `daily-priority-before.tap` 保留最初 1 过 / 8 失败的反例。root 又收紧显式 fixture/synthetic 来源，原正控制使用 `provided-review-fixture` 会被正确拒绝。

为避免所有负例只是因为来源名称而通过，最终独立脚本 `daily-priority-review.cjs` 的控制来源改为 `tencent`，**整组仍明确为合成测试**；正控制要求 priority=1，每个时点、状态、反证、期限负例仅改变目标字段。同时增加显式 fixture 来源独立负例。`daily-priority-after.tap` 为 10/10，逐例完整输入和归档上下文见 before/after JSON。

### 并发协议复验

`protocol-race-review.cjs` 启动两个真实子进程，相同 capture requestId、相同源码指纹、相同去掉 protocol 后的输入 hash。屏障只安排两者先完成锁外准备，再按顺序进入原写入锁，排除锁占用本身造成失败。首修前第二进程得到“同请求ID内容冲突”，修后复用首事件和原协议；before/after.tap 及 JSON 均保留。

## 分页、范围与容量

`workspace-budget-review.cjs` 使用原上限 2000 行实际生成并封存一条 screen，读取首页和第 2000 行：

- 2000 个原行及 2000 个 daily disposition 均保留，分类计数相加仍为 2000。
- 新增上下文预算 786432 字节；177 条完整详情、1823 条容量省略，signal 身份遗漏 0，省略明确记录。
- 封存事件约 1.46 MB，小于原 2 MiB 上限；日常结论约 264 KB。
- 优先最多 3、观察最多 5；两个分页的完整日常摘要相同。
- 第 2001 行被原输入上限拒绝。

这些是本机合成容量验证，不认证生产延迟或目标硬件性能。结果文件保留实际字节数与耗时。

## 原页面与相关回归

原页面新增内容使用已有 `textContent`、`facts` 与详情组件，没有新增 HTML 注入入口或业务写入。候选原时点、策略版本、期限、原信号、等待、反面证据和失效条件均由 API 同一摘要消费；完整摘要不受显示分页影响。此次没有单独启动浏览器，实际双端/HTTP 检查由 root 单列。

相关 10 个原测试文件 99/99 通过，见 `root-related-after.tap`。只将此作为集成回归，未用于推断选股价值。

## 原推送入口最小接入建议（只读建议，未实施或发送）

核读 PR641 工作区 `/workspace/scratch/d1231d228727/fayo-integrated` 的原 `src/server/assistant-research-producer.js`、`server.js` 的 `researchNotificationOptions`、`pushLearnReport`、`pushAll`、`feishuSendPrivate`；另核读推送规则恢复专项 HANDOFF。工作区均只读。

原 `createResearchProducerGuard` 的用途集合仅为 learning-daily、missed-seals-review、pushed-close-outcomes。它只收紧原生产者的订阅、private/primary、同日、配置及 source fingerprint，**不会给予 A/B/C 目录准入、机会等级或发送旁路**。`pushLearnReport` 复用原日期去重、原私密队列和 beforeSend 重验。

建议最小接线如下：

1. 在已有研究 worker 内，使用本次 `buildDailyConclusion` 与 `renderDailyConclusion` 从原封存事件准备一个有界研究段，不重新扫描、训练、拉行情或创建另一份队列。
2. 给该段保留稳定原源描述：day、sourceScreenId、sourceRunId、sourceAsOf、原 strategy/rationaleVersion、originalSignalIds、实际内容指纹、最早有效期。它是来源描述，不是发送许可。不要把每次变化的 Date.now/查看 asOf 放进指纹，否则稳定内容也会被 source-changed 拒绝。
3. 新研究段先由原 A/B/C 规则及订阅审查。原规则没有准入结果时继续 report-only；不得借用“学习日报”标题或既有 force=true 假定新候选被批准。
4. 只有已经通过原准入的段才附加到原学习日报内容，继续用原 `researchNotificationOptions('learning-daily', ...)`，并令 `readSource` 同步重读/核验同一原源描述。该 guard 明确拒绝 Promise，因此不能在 beforeSend 中启动异步 workspace job、重算全部 scorecards 或拉取资料；应提前准备原有界证据，出队仅复核身份、变化和有效期。
5. 不添加或伪造 assistantAdmission、priority、manual、强制发送标记，不增加新 purpose，不改原通道。原 beforeSend 会在排队期间再次检查订阅撤回、来源改变、换日、主副角色与私密通道，阻断后不能因配置恢复复活旧通知。
6. 原 `pushAll` 已有 signalRefs 和 onReceipt 入口，可保留有效的原信号 hash 与实际回执。screenHash/runHash 是研究事件 ID，不能冒充 messageId。完整更正/撤销需由原通知专项绑定真实 messageId/sourceMessageId 及版本；只有这部分接好才可声称完成消息更正关联。不能重置日报 sentDate 来强制补发。

原私密队列回执的 ok/网关接收不等于真机已读。当前本专项日常摘要的 `delivery.messageId=null`、report-only 限制应保留，直到原通知方完成实际准入和身份回执接线。没有真实发送、渠道设置修改或发布动作。

## 剩余边界

本次独立审查发现的问题已在对应复验中闭合；不等于穷尽所有输入。自然交易日效果、外部来源认证、目标硬件、真实飞书设备回执、最终提交全量及合并后检查继续由 root 按各自证据单列。
