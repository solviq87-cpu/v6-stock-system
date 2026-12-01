# E1 第五轮：原决策证据及历史工作台接线

父 044212028a28879d7f485e70ac754c3f15888158。原 decision-evidence.js 的 quoted 只核对日期与原时点是否在过去，未复用共享报价冲突投影，也将超过15秒的同日旧价与当前账户预算组合输出当前风险分数；原 amountUnit 优先级会掩盖显式单位冲突。本轮复用 quoteObservationView，拒绝原来源冲突、撤回、测试模式及冲突金额单位；保留带原时点的同日历史成交额描述，当前研究风险分数须满足既有15秒报价门槛及账户、止损证据，不改变公式、权重、生产风控或订单权限。原财报数据判定也保留撤回等负证据。现有 decision-center 直接调用原 enrichDecisionEvidence，不改 #661 的共享决策文件。

在原 research-interaction-workbench.readReplay 同一只读 API 增加 referenceReview。复用原私有新闻 journal 的全链验证、截点当前版本、原封存分析证据引用和条件编号，只允许精确 eventHash / news:eventHash、原来源、证券、已知/接收时点及原当前版本关联；不以标题、邻近时间或同公司猜测依赖。原工作台本已分页 queryAt，完整链核对需验证同截点 headHash，防止跨快照拼接。撤回、替换、证券移除及原截点已无效时标记对应规则需复核，不重写原封存判断。未匹配引用及其他证据类型明确未知；不声称全业务引用覆盖。原双端 API 路径不变，无新增外部调用、持久化或发送。

实际隔离 V8 使用原 a-share-calendar、quote-observation-view、实际 decision-evidence 与新增 review 模块；文件系统/财报等未调用依赖与测试/断言为替身。原决策两个反例测试修前 0/2，修后 2/2；新引用两个反例 2/2，合计 4/4。另新增真实原工作台+append-only journal Node 集成测试，未在此环境执行，待原生 CI。无完整仓库克隆、实际源验证、模型自动重算或正式部署。与 #661/#662/#664 当时目标源码无重叠。
