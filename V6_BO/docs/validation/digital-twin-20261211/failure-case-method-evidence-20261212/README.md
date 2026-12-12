# 原43.a/f：失败案例与后续窗口的方法证据

本目录是只读候选证据，不修改原80/452验收表，不表示真实市场失败研究已完成。固定7517源码与原主CI job150745469436的两条实际通过记录：L33原五窗口loss索引、后补原件后按旧截点重演。原测试调用冻结写者、分析事件journal、复盘与案例索引，不是手造索引JSON。具体路径、SHA和原行号见[evidence.json](evidence.json)、[ci-excerpt.json](ci-excerpt.json)。

43.a的有限可签范围是原案例库方法：4个3/5/10/20期负close窗口被索引，保留freezeHash、reviewHash、archiveHash、observationHash与原知时；不是认证误选或实际交易亏损。43.f的有限可签范围是原分析journal保存后续bars与窗口变化，补全不改旧事件前缀，旧cutoff仍重演旧缺失。原T+1 down=0不被改成4笔亏损；原输入、选股分母与权重均未改。

43.b–e继续保留。原冻结件已经保存入选时的market、strategies、plan、opposition、evidence等上下文，索引按原freezeHash关联；无需另建导出器或case/run join。但本L33只是green、空metrics/策略上下文与部分计划值，不能证明完整失败时的环境、条件、质量、风险均已填充或与失败时点对齐。缺真实数据的字段不可补造。

全部输入是原合成历史方法fixture，临时journal由原test清理。本目录继承原CI执行与源码断言，不声称真实市场raw长期保留。本轮0新业务/实验/测试/checker/采集，不改正式模块、策略、权限、生产或旧失败。
