# 第九专项 · 原生确定性回放兼容与外部时间门禁

基线 e580b35ee7c856be934e4f7b601a2b1d16264435。原 [全量CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46588141162) 共11663项、11616通过、47失败；多数直接栈为 replayStrategyEvidence 拒绝原 native runner 默认的 1970-01-01T00:00:00Z 占位值，其余有研究归档/工作台级联失败，未逐项证明均由此引起。

保留原固定占位值以支持可重复回放，只在原生重建专用入口承认其“生成时间未知”的语义，并明确标记 generationTimeStatus=unknown-deterministic-replay。禁止带任何原始时间回执；公共导入入口即使伪造来源字符串仍拒绝该占位值。显式时间的严格门禁、原观察截止日、纸面估计、四策略、T+1、权限及 canTrade=false 保留；不使用当前时钟伪造历史回执。

本次使用完整原 replay、native runner、独立归因及原 researchInstant 源码的隔离V8验证，外围数据集、SHA、交易限制、原生评估器使用替身；15/15定向检查通过（含父版复现）。新增两个原生 node:test 回归用例，完整真实依赖及全量CI须以新提交结果为准。无部署、无合并、未修改旧档案；原报告新增状态字段，既有不可变档案原字节应保留，历史重放兼容性仍需全量验收。未标记原60项整体完成。
