# 第八专项：原六联动结果修订回执补强

此前精确版本 06c1d98cadd3b6b14ae29ba9bca4ed18c30594fe 的 GitHub PR #651 六项CI全部成功，后端 verify job 142344184430 的全量TAP为11595通过、0失败、0取消、0跳过、0 TODO。证据：https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46559842120 。该成功只属于前一版本。

本次继续原两批范围，修复原 signal-outcome-journal 和原 six-linkage-research-runner：新信号若提供交易日历则冻结原1/3/5/10日窗口，不替换缺失日；历史无日历信号只保留原行数口径，不认证真实固定交易日。原始时间、证券、冻结基准价和显式失效/冲突门禁拒绝不可用结果；未知和失败逐周期计数。首次本地归档结果及每次不同结果或状态的修订保留在原状态文件，后续更改隔离出当前无冲突观察；原metrics保留为当前输入描述值，首次归档并不补造原始真实前向。独占写锁保护原文件，锁或容量异常时保留原历史。未改变正式权重、交易、通知及部署权限。

新增3项原测试。工具V8编译3文件并在合成样本运行原历史/日历验证与新结果逻辑，替换Node crypto哈希和未使用的指标依赖，结果：{"syntaxFiles":3,"firstObserved":1,"retainedReceipts":5,"revised":1,"stable":0,"missingTarget":"missing-fixed-session-bar","lateReceipt":"invalid-or-unfinished-original-receipt"}。该隔离检查不是完整Node测试或真实A股验证；新提交仍需独立CI。

兼容：旧状态未保存结果回执，禁止由旧metrics重构原首次观察。状态容量上限保持32MiB、回执最多100000条，超过拒绝写入，不静默丢弃。回滚旧代码前保留含新字段的原状态副本，防止旧写入器刷新时丢弃回执；不删除任何失败历史。真实样本、运行和独立策略效果仍需待验证。
