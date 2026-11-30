# 第 33 项：历史推送收盘描述统计的实际消费者接线

## 交付与基线

仅在独立工作区 `/workspace/scratch/0b55d9319a70/outcome-consumer-worktree` 实现，detached 于 `28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2`，随后应用 root 当时 9 个已跟踪 runtime/tests 修改及 9 个新增源码/测试文件。实施前与 root 的 frozen-source.json **3573/3573 个非文档文件逐字节匹配**，指纹 `8e4a506d0a1b3c2002cab0ea6de400cf1e941b194a69a902ec5c5097999a86d8`。

本补丁只有两个文件：

- `V6_BO/server.js`：只改 `buildOutcomesReport` 与紧邻说明；原 `pushOutcomesReport`、私密发送、定时与 sentToday 均不改。
- 新增 `V6_BO/tests/assistant-outcomes-report-consumer.test.js`：真实原函数、真实临时文件和隔离原发送边界。

[增量补丁](outcomes-consumer.patch) 以 root 当前冻结代码为基线，已经在 root 执行只读 `git apply --check` 通过，**尚未应用到 root**。实施后再次检查 root 3573 个文件全部保持冻结指纹；工作区已有文件变化只有 server.js，另有上述一个新测试。

## 实际修复

旧入口读取 `stock-dashboard-artifacts/daily-brief/_all_outcomes_report_<ds>.json`，只检查 summary.total，直接渲染 winRate、topDiffs 和“易涨票”规律。它不读取已有严格审核器输出。

新入口与原 CLI 使用相同的 `V6_PUSH_OUTCOME_ROOT || __dirname`，只读 `learn_pushed_outcomes_review.json`。调用已有 `validateStoredReview`，要求当日目标、原 updatedAt、完整有效样本与收盘后证据时点。过期日期、未来生成、重复样本、错误身份、收盘前回执、伪造训练资格、错误 schema、无当日样本均不生成消息。

文件读取沿用原 CLI 的常规文件、非符号链接、32 MiB 上限和 writer lock 约束，额外核对文件描述符前后及文件名当前 inode/时间/长度。缺失、锁定或损坏直接返回 null，不移动、覆写、归零或隔离原文件。

派生 summary、titleStats 和 targetDayCoverage 不作为可信输入。使用已有 `summarizeOutcomes` 从已验证的 canonical samples 重新计算当日及最近 30 个有观测日期的描述统计；不从 runId 研究反馈计算消息阅读率。完整推送总体与未观测数量保留“未知”。

输出区分：

- 当日收盘相对昨收的上涨／下跌／平盘，**不是推送后收益或净收益**。
- 涨停标签已知与未知，未知不填 0；按原消息标题分组明确可能重叠。
- 原盘中网关受理记录，**设备接收与阅读未确认**。
- 收盘来源未独立核验，样本不用于训练、策略晋级或交易许可。

原 `notification-delivery-view` 的受理语义经已有 `pushed-outcome-review` 生成合同保留；本消费者没有把 gateway acceptance 升级为设备送达，也没有重算或修改原投递日志。

## 修前与修后证据

| 阶段 | 精确结果 | 日志 |
|---|---:|---|
| 首次夹具 | 11 项：1 过、10 败 | [before-first.tap](before-first.tap) |
| 强化默认目录断言后的正式修前 | **0/11** | [before.tap](before.tap) |
| 最小实现后专项 | **11/11** | [after-first.tap](after-first.tap) |
| 新入口与原 outcome/receipt/CLI 关联 | **54/54**，失败/取消/跳过均 0 | [related-final.tap](related-final.tap) |

首次夹具中的默认路径用例只验证返回字符串和原文件未变，旧路径也能通过；在修改运行代码前补上“正文包含真实当日样本数”的断言，保留首次日志并重新取得正式修前 0/11。修后没有删减原断言。

专项命令（工作目录为独立工作区的 V6_BO）：

```bash
node --test --test-reporter=tap tests/assistant-outcomes-report-consumer.test.js
```

最终关联命令：

```bash
node --test --test-reporter=tap tests/assistant-outcomes-report-consumer.test.js tests/pushed-outcome-review.test.js tests/fayo-a-pushed-outcome-integrity.test.js tests/notification-delivery-view.test.js tests/fayo-a-notification-receipt-integrity.test.js tests/reference-review-followup.test.js
```

`node --check server.js`、`git diff --check` 与 root 对增量补丁的 `git apply --check` 均通过。基线逐文件记录见 [ROOT_BASELINE_MATCH.json](ROOT_BASELINE_MATCH.json)，精确文件／日志／补丁摘要见 [validation.json](validation.json)。

## 范围和兼容

这是原第 33 项的真实消费者修复，不等于已取得成熟收益样本、统一消息身份、消息阅读回执或全部历史统计完整性。第一份规则、H01、四个 producer、审批与 TTL 没有变化。

旧格式文件继续保留，但不再作为发送来源；只有旧文件的节点会停止这条日报，等待原严格 CLI 产生有效当日报告。没有新账本、写入器、采集器或定时器。无效或缺失报告不发送、不设置已发标记；原下一轮调度仍可重试读取。

回退只回代码，保全严格结果、旧文件、通知流水及研究记录。退回旧消费者会重新暴露未校验派生统计，操作方应保留停发或采用兼容修复，不能删除新结果来伪造旧路径兼容。此前 archive/index 完整绑定与私有卷回退约束继续有效。

未运行全量或浏览器；未访问凭据、连接真实网关、读取生产私有数据或实际外发。未提交 git。由 root 审查合入后统一复验。

