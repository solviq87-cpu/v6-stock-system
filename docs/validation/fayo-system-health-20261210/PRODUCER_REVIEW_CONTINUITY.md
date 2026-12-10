# REV-01：独立发布的五期限复盘接续

问题：七类原发布（精选、趋势、涨停前形态、全市场趋势、连续收涨、一进二、连板）已经冻结原始行并登记五期任务，但原 reviewProducerPublications 仅把到期任务标为 awaiting-original-evidence，changePct/netReturn 固定为空，既不消费已有研究行情，也不进入原缺失历史补采槽。主决策中心有结果不代表这些独立发布已经复盘。

最小修复：

- 复用 reviewOriginalPriceWindow，读取原 workspace 的同证券、同来源、原价、可知时间合格的历史观察。沿原完整窗口、交易日历、来源修订冲突、停牌/零量及公司行动保护，不新增收益公式或研究引擎。
- 缺少原始价格、来源或价格口径时保留具体 missingOriginal；不猜测旧记录的复权或供应商。不合格、迟到、日历未知的原登记不被强转成功。
- 到期 missing-bar 汇入原 worker needed，按证券/来源去重并约束 through 日期；现有单槽采集、六小时成功冷却、失败退避、主实例和提交许可继续生效，不增加定时器、采集器、并发或付费源。
- 五期结果保留原 task.id、首次冻结hash、时价及原版本。负表现、撤回/后续不再入选仍保留原样本；新派生回执追加，不覆盖原冻结或早先复盘。
- changePct 是相对原始入选价的原价观察，不是次日日涨跌幅或净交易收益。netReturn=null、performanceCertified=false，不将研究晋级正式，也不改变任何正式权重。

派生回执增量合同：原 facts[].tasks[].id/status 保留；outcomeFormat=producer-original-price-windows-v1，task.observation=[原窗口状态, 相对入选价变化百分数, [开高低收]或null, 证据索引]；outcomeReceipts[index]=[来源, 原接收时间, archiveHash, observationHash, calendarEvidenceHash]。仅因重复表示而提取共享字段，不移除证券、任务或独立来源。旧回执无需迁移，原事件和hash不改。

实际验证：原兼容历史样本在旧代码为 awaiting-original-evidence，合格源齐备仍无法产生五期结果；修后相邻原测试与新增复盘、worker接线、容量用例47/47。包含五期真实算法读取合成历史的负5%观察、未成熟/未来数据不可见、来源修订转冲突、旧冻结与旧派生hash保留、缺失历史仅一次进入原采集槽。原870股/4350成熟窗口全部保存并读回，在原2MiB单事件预算内，无扩容或缩股票范围。

测试使用隔离合成输入，不是生产成熟结果或正式战绩。初轮夹具用到尚未可知的日历/未来时点及不可clone函数而失败，均留作本地测试记录；改为明确标识的合成日历及可序列化路径后再取得真实旧代码反例。没有修改生产日历或给历史数据补造时点。

边界：原价格口径未声明、BSE日历未获支持、日历本身未知、停牌、冲突或缺源仍不能生成可比收益；未来自然期限继续等待。尚未证明全部正式信号、每日飞书、独立策略公平评价或长期生产闭环。完整精确HEAD门禁、组合合并、原生产发布和自然成熟仍须另验。

发布/回退：pick-producer-freeze、daily-pick-review与原workspace worker缺失需求投影同批核验；无原档案格式迁移、通知权限或正式参数变更。回退保留全部原冻结与新增合法派生回执，不删除未知/失败样本。零新增费用，无部署、重启、实发或交易。唯一认领为#168 REV-01/LEARN-AUTO-01，分支fix/fayo-producer-review-continuity-20261210。
