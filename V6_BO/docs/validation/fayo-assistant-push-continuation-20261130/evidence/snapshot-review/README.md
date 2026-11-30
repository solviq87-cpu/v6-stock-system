# 原来源独立复核

## 发现与修复边界

初次只读复核确认两项：

1. 原 `dabankeReview.peek` 先返回缓存。因此旧 server 接线无法发现已缓存收盘文件的同 revision 替换、删除。缓存对象本身仍对应旧正文，问题限定持久收盘记录的复核；不要求改变原缓存展示或把盘中缓存判为无效。`actual-market-reader.json` 是修前对此行为的真实 reader 复现。
2. `reviewAssistantSourceEvidence` 使用存在性匹配 required refs；两条不同风险同来源、同来源时间、同接收时间时，删除一份 receipt 仍能通过。`same-reference-receipt-omission.json` 保存修前结果，包括第二原风险变化后“完整凭据拒绝，删一份却通过”的反例。

责任 agent 已保留原 `peek` 行为，增加原 reader 的只读 `originalRecord` 并接入 snapshot 与最终审核。收盘读取同一原归档、盘中沿用原 runtime 记录；required refs 与 receipts 改为逐份匹配消费。

## 独立修后验证

`independent-source-review.test.cjs` 位于仓库外，执行实际 server 的 `investmentAssistantSnapshot` 和 `reviewInvestmentAssistantEvent`、实际 center、真实 `createDabankeReview`、真实账户及风险 lifecycle。所有档案与账户位于可清理的隔离目录。

为触达来源复核层，脚本仅在隔离函数依赖中注入明确标注的测试 policy allow；它不加载批准记录、不更改生产规则、不调用发送器，也不代表正式发送许可。

修后 **6 / 6 通过，0 跳过**：

- 未改变的原收盘事实可复核，原文件字节保持不变，没有 provider 请求。
- 原 `peek` 缓存仍保留旧对象时，同 revision 磁盘内容替换拒绝旧最终正文；新 snapshot 使用新原记录，原时点不续期。
- 删除、损坏收盘归档拒绝旧正文；新 snapshot 保持资料缺失，不从旧缓存修补，不重建文件。
- 真实 lifecycle 两条不同风险的 source refs 完全相同，必须保留两份 receipt；receipt 顺序不影响有效性。
- 仅第二条风险改变时，完整旧凭据和缺第二份凭据都拒绝；期间没有估值、研究或发送副作用。

完整 TAP：`independent-after.tap`。`independent-after.json` 保存命令、退出码、脚本 SHA-256、日志 SHA-256 以及五个相关产品文件运行前后的哈希；`sourceUnchangedDuringRun` 为 `true`。

本独立复核未修改产品或仓库测试；两项发现已收口。正式审核批准、用途有效期、H01 排队续审等既有阻断不由这些通过记录解除。
