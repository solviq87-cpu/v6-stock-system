# E1 四体系原封存证据关联、缺口检索与可观测补证价值

父 38d41b3b98a0c84923963c1f29350ec3519ea7b9。复用原私有 research-workspace-store、原 news journal、现有 evidence-workbench editor-only HTTP 与原 worker。新 mode=evidence-gaps&symbol=六位证券&runId=原分析hash&asOf=UTC毫秒（runId/asOf可省略），严格原身份/授权/历史截点；GET 不写档案、不派发、不联网。原 replay 额外提供有界 evidenceReviewSummary，旧字段保留。没有新数据库、HTTP路径或模型。

逐规则核对原条件ID/规则版本/原节点哈希/证券、时点、状态、引用、数值关系；分 support/opposition/coverage-only/missing。引用绑定区分已封存源/观测/证据包/新闻引用，不能把引用存在误作真实原字节核验。原新闻撤回/修订只影响精确相关条件；对原截点已无效的引用保留缺口。当前有效性对未接实时重算的域保持未知，原判断不改写。

对同股、同provider、同priceBasis、同日/规则版本的原已封存分析统计缺口补齐、再缺失、覆盖日、缺失日和有界优先级；最多100个历史分析、20000条件、100个优先项，披露遗漏。不把跨日结果、模型版本变化、样本数量当成因果收益或训练批准；学习和自动重算尚未接通。

实际 Node 22.16.0 + 已核对原 store blob 7d89215f + 真实私有文件系统：新增核心4/4；源码 f64c00c756108d01727d5f022569e82fa6f28677，测试 09e4779c64380d0edbf8492b0eb311ef308a69c7。另新增原工作台 HTTP handler、真实存储、原 run 调用联动测试1项（worker调用以本地接口替身），本环境未运行该完整依赖用例，待CI。未改UI、模型权重、账户、交易、正式通知。#660/#661/#662/#664 当时无本次目标源码交叉。
