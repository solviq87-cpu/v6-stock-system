# 独立历史与就绪状态复核

本目录保留原 daily index 可读但持久 archive 尚未建立时的真实函数反例。修前 historyStatus 为 available、coverage 为 unavailable，且就绪原因缺少 DELIVERY_HISTORY_UNAVAILABLE；见 history-readiness-before.json。root 已修正 archive 失败传播及同一次 archive 读取构造 coverage；修后见 history-readiness-after.json。

新增正式回归文件 V6_BO/tests/assistant-history-readiness.test.js，仅抽取实际 readAssistantDispatchLog、storedAssistantDeliveryHistory 和 investmentAssistantView，使用真实 normalize/configError/readiness，隔离原存储、时钟和预览边界，不启动无关后台任务。

三项回归分别覆盖：持久 capture 缺失不能显示可用；preview 等待期间 archive checkpoint 前进不混用新旧 coverage；preview 等待期间配置 revision 改变拒绝并给出 CONFIG_CONFLICT / 409。与历史查询、就绪状态组合本轮 16/16，零跳过，命令与输出见 formal-regression.json / formal-regression.tap。

另外复核新查询的编辑权限前后检查、参数上限、查询与 archive digest 绑定的游标、元数据字段白名单、UI 筛选改变作废旧请求、409 后保留原列表且不自动重试，以及未配置/已配置关闭对旧摘要的区别。本次没有确认其他具体缺陷；这不是整个系统的安全认证。

产品范围仍是原五类定时报告已记录区间，更早完整性未知；P22 便笺不进入此 archive。没有改 root 产品文件、提交、真实外发或部署。
