# 原40.a容量消费者独立工程审查

本目录只固化静态代码和既有原件阅读，未新增业务/模型/禁网预检/测试或验收签认。文档基线为 `d072cf09b3a93e0c865c9ddae7691164b3a2ae4e`，目标实现为 `e0ac419a30d4c1839c4272c3b51f486309c9e662`；文档基线不冒目标代码已运行或已合并。未改canonical及冻结受检树。

结论：已定位阻断在所述隔离适用域内修复，未见新的实质阻断，支持后续正常组合及原完整门禁。**真实合格容量正向分支未运行，原40.a仍未验收**。不是部署许可、生产接线或真实规模效应结论。

| 冻结版本 | 实际证据 | 独审结论 |
|---|---|---|
|48cee0a2|新消费者12/12，5条needs-data，容量0|实际原采集三文件消费、缺数保存、文件新增/恢复与跨进程复用成立；发现耐久复用、保存预算及cohort源/时钟对应三类缺口。|
|69959f30|新hook6/6，原history tick6次，journal1条needs-data，native/capacity0|hook自身无新增阻断；默认不开不添字段/不建journal，暂停跳过，容量失败隔离，原sourceGuard保留；不能覆盖consumer缺口。|
|0ec585fe|新边界12/12，容量0|原append精确重放确认耐久、保存余量和cohort对应修复；真实fsync EIO控制与纯预算/人工事件单位控制分开；另发现输出重复metadata漏计。|
|e0ac419a|唯一pure metadata2/2，容量0|追加原output复制metadata完整字节，最后预算漏计修复；不能把估算控制冒真实模型或满盘压力实验。|

原耐久复用现在按原kind/data/requestId/recordedAt重入原appendEvent/confirmCommit，文件与目录fsync再次确认；原时间/hash不改。三条保存余量及字节上界在登记前、原writer锁内和每次容量调用前检查，超限背压，尊重2000事件、单2MiB、总128MiB，不删档/扩限。专用capacity-workspace配合原outerlock，不承诺绕过该锁的任意其他writer事务预留。

cohort.frozenAt不晚于now且同signalDay，等于episode.originalCohortFrozenAt；cohort.feed等于episode.priceFeed，receipt.createdAt等于capturedAt。保留原verifyEpisode/receipt/size/日历/量额/PIT门禁，不补时钟、不把人工市值送进合格分组。四个自洽重封SHA的人工矛盾输入被拒绝，未重采或运行容量。

最后反例为长turnoverBasis，而非dataVersion：dataVersion原API有128字符门槛；unadjusted分支额外turnoverBasis可原样复制。1126400字节turnoverBasis在v2估计result1147710允许，v3另计复制metadata1126569字节后result2274279超过单2MiB而拒。这里只实跑旧新reservation函数；原API路径来自静态源码阅读，不能声称实跑过成功容量API。

原monitor接线仅显式opt-in，静态固定require和清单白名单，固定隔离journal；沿原唯一cycle/timer形状，无新常驻服务或采集器。默认四体系报告不变；feature episode身份不冒archive dataset。hook实际只在等待投影分支：完整干净Git CLI门禁、已成功投影后的native ops/四体系分支、listen/timer/长期主机/f55/生产启用均未据这6条验证。源码门禁仍保留，后续最新组合需原门禁，不能借旧绿灯。

四组原receipt与result SHA及各自runtime HEAD见review.json。新工具在各组原计划冻结字节下执行，提交记录发生在原执行后；不把最终commit倒写为runtime HEAD。v1/v2精确gzip与69959/0ec旧consumer逐字同，旧12/hook6/边界12结果、计划及回执保留，未在v3重跑。原528d标签组未运行、旧119/1071与行情/消融未重跑。

全部新控制为人工负面或预算机制、真实样本0。合格同源同日PIT市值与前日量额仍缺；originalModelConsumesSize=false，规模分组在模型外，观察性非因果。capitalLevels不是市值，估计数量/费用/现金缓冲不是成交或收益；不签40.a。manifest仅脱敏名称/bytes/SHA、公有相对源路径，无私有目录、批准正文或凭据。
