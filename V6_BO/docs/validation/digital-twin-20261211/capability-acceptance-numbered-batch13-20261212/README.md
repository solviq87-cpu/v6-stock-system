# 原编号第13批验收

本批7条，累计274/452；整项22/80。原文、旧审核和全部失败不改；只继承已有直接证据，本批无任何业务/测试/checker执行。新probe原执行类型为3正＋3预期业务断言负控制，JSON比较兼容后另一次普通3正；本批只继承，不重跑。b97整job9失败保留，只有3个局部前端通过用于65.d。

|条件|实际证据及范围|
|---|---|
|65.d 研究前端故障传播|准确b97原CI48971858167/job150624469691的6022/6026/15437实际原listener/reader/render/save consumer故障隔离：监听同步异步错误不逃逸/阻其他监听，渲染失败不污染成功transport读取或已确认保存。五源字节与当前一致；只签前端传播研究，非全部DOM/生产认证；整job9失败及原guard负控失败全保留，不称整体绿。|
|66.b 研究策略扫描之间资源竞争|继承原70唯一同场组，原scanUniverse实际计算600明确合成极端股，cpuTicks129；扫描区间内两项真实workspace任务pending、第三WORKSPACE_BUSY且后续释放，限定EIO与风险HTTP重叠。签该策略扫描参与资源竞争的研究，不把600独立股票冒600并行扫描、两scan实例同跑或全部正式策略贯通；eligible0不冒合法零。原scanner由私有preload装入既有public-factor192MiB槽，非正式扫描caller或双scanner并行；服务338次RSS样本max247604KiB，不量化无竞争基线净延迟/SLA。|
|66.e 研究通知之间资源竞争|继承原70原feishuq真实队列三条通知排队，afterEnqueue queued2/running，首localhost400失败、后两localhost200，回调3、排队按约1.25秒间隔推进并最终queued0；扫描/存储/任务竞争窗内有实际发送与恢复。签限定通知排队/资源竞争研究，不冒外部真实交付、生产SLA或风险消息优先级62.f已解决。原默认1200/200/2/25000未改，前两次attempt在实际scan区间；队列在orchestrator而非server worker pool，服务RSS不冒通知独立CPU/RSS。|
|72.a 黄金样本覆盖正常行情|原scanner实际100股明确合成正常小波动OHLC/pct自洽输入，100usable/fresh、每日幅度<0.2%，完整业务golden已冻结并普通入口逐字段JSON投影3正通过。签该正常场景黄金样本覆盖，不冒真实正常期全集或eligible0合法零。完整golden首次由固定事前标量合同的正控制捕获，非独立预计算oracle。|
|74.a 识别扫描范围缩小|同一冻结100输入，隔离内存noncandidate扫描版本实际漏1股，原scanUniverse输出100变99，原测试以SCAN_RANGE_REDUCED业务AssertionError/退出1拒绝。磁盘源码与原输入未改；只签该扫描缩小识别，不外推全部未来缺陷。|
|74.b 识别策略失效|同一原myrules.scan合成正例100股、每股真实11hits/14known/0unknown；仅内存noncandidate判定比较故障用15，原磁盘DEFAULTS.minHits6未改，实际pass100变0，被STRATEGY_PASS_COHORT_LOST断言/退出1拒绝。非正式策略失败发现或候选采用，不冒真实收益。|
|74.c 识别通知遗漏|原createQueue同100条唯一合成消息，隔离内存noncandidate send入口漏最后一条，实际sendOnce与回调由100变99，被NOTIFICATION_OMITTED断言/退出1拒绝；默认队列与磁盘字节未改。只签该通知遗漏识别，内存sink不冒真实外部交付或所有通知故障。|

证据路径、逐文件SHA256和parent审核hash见[audit.json](audit.json)。未成熟、缺历史名册、未执行与失败继续分开保留，正式系统API零运行依赖、费用/隔离门禁不变。dev状态须另核准确PR门禁与正常合并。

65/74当前metadata同步自身结案；旧task/engineering/experiment/data/knownLimits/nextExecutable/依赖字段完整保存到`priorMetadataAtNumberedCloseout20261212`，不删除历史缺口/失败，也不将额外全系统同轮要求继续冒成原独立条件未完。
