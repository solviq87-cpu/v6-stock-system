# 第十二批：F32/F33八项原持有路径、成交与容量消费者核对

接续#625精确候选bd7383abca9eede266809bb9256896c00344c2ff（树bc1fe79ff6a672e6b5a783978429ad7324c0336e）。已核实际dev fc9fe93d1f0cc012ffdc51f9bd39ab23a994ec56与该候选同树；候选7原门禁、9003/9003及Windows3通过，实际dev自身四项门禁正在独立执行，不能挪用旧绿灯。本批不重新开发原MFE/MAE、路径标签、账本、回测和执行模型，运行代码/原测试/依赖/界面不变。

|原ID|实际原计算与消费|判断和边界|
|---|---|---|
|F32.1 收益路径|holding-period-comparison.summarizeSettledExcursions核对原结算份额/买卖委托→complete-workbench→原lab/backtest多期限表、路径折叠及完整证据导出|新增局部映射。已有日K MFE/MAE，卖出日只用开盘，原净收益另列；公司行为、缺价、受限路径排除，极值先后仍unknown。不是最佳退出/可实现极值预测|
|F32.2 多期限匹配|原runHoldingPeriodStudy固定1/3/5/10/20，默认报告只复用一次→原完整工作台/holding-period-view及逐期完整导出|深化局部。数据/配置/协议指纹在计算前绑定；未平仓估值和成熟结算分开，固定参数不挑冠军。持有期会改变后续入场，不能冒充相同入场集合下的最优期限或独立留出|
|F32.3 路径标签|原settledExcursions.pathLabel/固定PATH_REFERENCE→原多期限固定路径说明及原行导出|新增局部映射。±3%只为参考；开盘早于当日极值，同根双触及ambiguous，受限/缺价censored，卖出后极值排除；入场日触及不越T+1。formalPathLabelsCertified/canTrain=false，不认证细路径三障碍顺序|
|F32.4 制度约束退出|原paper-application-service、research-v2-position-ledger-backtest/权威账户→原订单/账本/双端资产与原多期限完整委托|深化局部。T+1、停牌、限价、部分退出及剩余持仓/委托保留；止损不是保证成交。真实制度区间、实机及极端退出路径仍待|
|F33.1 理想与执行|原执行清单/持久日报及holding-period-comparison.summarizeSettledCosts→原HTTP/双端执行记录和多期限净成本核对|深化局部。前收盘信号价、纸面开盘买卖、分摊费用/滑点及实际原回执分开；任何结算行无法对账不发布有利合计；未成交/未平仓不补收益。真实券商成交独立|
|F33.2 损耗分解|原shortline-paper-import/syncManualLedger结算与microstructure-cost-review→deep-research-evidence模块71→原深度HTTP/worker/双端证据和导出|深化局部。唯一原模拟成交对应同源同窗tick+book，单列样本VWAP偏差/费用；缺窗、重复或冲突未知。有限样本不是连续逐笔/因果冲击或实际滑点，priceImpactCertified/realizedSlippageCertified=false|
|F33.3 成交分级|paper-fill-evidence/paper-application-service及原账本signalExecution→原账户/计划观察/执行清单与holding-period-view联合分母|深化局部。原报价15秒及可知时点、零/部分/受阻/未知和仍持有保留；全候选、已进入和完整退出分母独立。原扫描器覆盖不是全市场或真实成交概率|
|F33.4 容量|execution-risk.executionCapacity→原research-v2-position-ledger-backtest买卖及部分/受阻委托→原完整报告/多期限说明和导出；原成本敏感性诊断复用|新增局部映射。配置参与率时按前日股数单位、整手及真实成交额口径模型限额；逐bar显式未知不借证券默认值复活。null沿原不设上限的模型，不意味着已实测容量；真实深度/队列/冲击和规模优势仍待|

原关联8文件56/56通过，零失败/跳过/取消；源码/测试和原输出均有指纹。没有新算法、新采集/API、模型、账户、交易权限、生产配置或新UI设计。原手续费、15秒报价、T+1、独立风险、人工审批和唯一发布机制不改。

经理原84局部/144待验/0完整，3项补局部映射后为87局部/141待验/0完整，5项原局部深化；原J—O价值/用途/现场及源225/3逐格保持，228ID和50模块/三批衍生汇总重核。并非新增3套模型或已证明3项净收益价值。F32.3正式可学习标签与F33.4真实容量仍条件待验。

本批是源码、原消费者和隔离软件测试证据，不是实时影子、用户设备、合法数据许可或成熟收益签收。真实原36场景、5/20/60日、真机/大陆/许可、原UI300完整档案及管理权限403仍单列。本头检查点/静态/精确台账及原完整回归/正式门禁应重新执行，不移用旧绿色。

回退不覆盖任何新账户、订单、账本或研究卷。没有手动部署或真实交易。
