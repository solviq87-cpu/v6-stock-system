# 日常附件与原复盘消费者组合

实际执行 **9/9通过，0失败/取消/跳过**。`verify.cjs`从本专项现有workspace GET的原核心消费者产生附件，调用原export，再与固定助理提交的原复盘builder、producer和policy bridge组合。不会启动服务器调度器或发送器。

| 固定依赖 | 提交 | 核验文件 |
|---|---|---:|
| 个人助理原复盘及准入桥 | `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab` | 7 |
| A/B/C规则目录及原隔离夹具 | `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb` | 10 |

所有17个依赖文件均逐字节匹配精确提交。完整server源文件用于提取其原 `buildReviewMessage(options)`，不改这份函数；空的辅助池只隔离无关格式化，原复盘正文、原source及真实生产器复核均运行。测试源股票、报告状态和用户设置均为隔离夹具，不是生产准入记录。

验证覆盖：实际GET/export与稳定内容身份；保留原混合正文；原producer对结构化附件的消费；研究/股票类别关闭及market-only订阅拒绝；设置移除与权限撤回；原policy缺权威证据适配拒绝；新正文不能借原审核；更正缺真实原消息关联拒绝；原判断更新使已排队正文失效。

原policy真实返回 `RULE_EVENT_EVIDENCE_ADAPTER_MISSING`，不能把producer前置检查通过解释为目录批准。所有路径的真实发送调用为0、网络调用为0、依赖工作区写入为0，未创建生产消息ID或审核记录。

## 复现

```bash
FAYO_RULES_ROOT=/path/to/rules-at-8a54454b \
FAYO_ASSISTANT_ROOT=/path/to/assistant-at-3eb96d9a \
node --test --test-reporter=tap \
  docs/validation/fayo-intelligence-quality-20261130/continuation/daily-notice-interop/verify.cjs
```

`verification.tap`保留完整执行；`results.json`保存逐案结果、原builder摘要和所有实际加载源码hash。本专项当时HEAD为2fd且三个新源码未提交，最终应以总SOURCE_MANIFEST对应字节及当前PR精确提交绑定；不得把2fd当本附件实现提交。

## 合并接点

总管将本专项与原推送专项组合后，以当前workspace/capture的冻结附件作为原结构化复盘的输入：先调用 `composeDailyResearchReview`，仅在 `ok===true` 时把组合report交原 `createReviewProducerNotice`，发送前重新读取原正文及当前附件以重检语义指纹。组合正文需走原完整目录准入、订阅、队列和原消息关联；缺少这些时仍拒绝。

不要向旧 `pushAll` 无条件追加摘要，不要借用 `learning-daily` 标题，不要把全workspace评分搬进同步发送关键路径，不要把拒绝响应的原report当fallback发送。本交付包含实际内容入口及固定原消费者组合证据；最终共享生产调用仍待总管合并复验。
