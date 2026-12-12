# 原66.a/c/d：行情解析、历史回放与知识积累的有限竞争

本组只执行一次，不重复旧70、5000扫描、真实行情或消融研究。实际状态：**passed-limited-three-actual-workloads**，退出`0`；wait4退出前实测3.562156秒（不含退出后hash核对），未把barrier当工作量。

## 三个原入口及架构映射

- 行情：原`public-market.parse`＋`parallel-market.validateSnapshot/analyze`处理32次localhost人工Tencent格式wire，真实证券格式、时间与手转股校验。没有执行`createPublicMarket.sync`或修改其redirect门禁，没有供应商直连/实时生产接通；内层provider只为原接口身份，整个包明确synthetic。行情解析位于orchestrator进程，与两worker同单CPU，原begin/end及该进程CPU/RSS分别记录。
- 历史回测：原`replayPaperAccount`一次6只人工股票×96自然日bar，原默认startDay31/费用/风险/scanUniverse完整保留。合成名册只是原声明未认证的成员区间，不冒完整证券主数据/交易所日历/T+1市场认证。真实signals/equity/orders与provenance原样保留，即使订单0也不强改策略条件。注入原research槽，非正式回测caller接线认证。
- 学习/积累：原未修改`research-workspace-fixtures.fixture`生成12个不同证券的人工输入，经原`buildWorkspaceDecision`实算、原`S.appendEvent`保存、`saveKnowledge`登记、`readKnowledgeForDecision`实际按来源/时点/口径消费。使用原CAS和仅该新私有root的beforeCommit，不改Date、不删负面flags、不造成熟forecast/训练；任何原gate拒绝保partial。注入原learning-runtime槽，不把读取或准入0说成学习。

## 实际控制结果

|原控制|实际结果|
|---|---|
|quoteActualProcessing|True|
|backtestActualAlgorithm|True|
|learningActualAccumulationAndConsumption|True|
|originalBudgetEnforced|True|
|actualThreeWorkloadsOverlap|True|
|leasesReleased|True|
|serviceRssGuardNotTriggered|True|

## 实际输出与资源观察

- backtest：`{"role": "backtest", "startNs": "116257348497367", "inputSha256": "0b00ac5cdf896754fb5739fa2477f045668ecf2fe78c8ac93b59963ddb06604e", "algorithmStarted": true, "mode": "offline-paper-replay", "signals": 65, "equityRows": 65, "orders": 0, "filled": 0, "provenanceAudit": {"ok": true, "errors": [], "signals": 65, "orders": 0, "linkedOrders": 0, "datasetFingerprint": "0b00ac5cdf896754fb5739fa2477f045668ecf2fe78c8ac93b59963ddb06604e", "canTrade": false}, "accountReconciliationOk": true, "canTrade": false, "reportSha256": "4921db7ad9cc9a0bf5f480c082e975224d527ae260f22d40af6edc615c615426", "paperMetricsAreSynthetic": true, "success": true, "endNs": "116257846817049", "threadCpuTicks": {"user": 14, "system": 3}}`。
- learning：`{"role": "learning", "startNs": "116257344085136", "inputSha256": "4f710d922be6bd5b9623c6b0e3d61256c0f0b6c1b6de68128ba6a3cb1015ef4a", "algorithmStarted": true, "analysisAttempts": 12, "knowledgeAttempts": 12, "processed": [{"sourceId": "6ca636262421dc8d84cde844f65a067932747f6d304b3874e78ca61678228c1a", "recordId": "390907cffbbf702946e08f8a382d273489536150255eb243245f81065de62c52", "sourceRecordedAt": 1797087941019, "knowledgeRecordedAt": 1797087941116, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "43d9c27c4f8959baf591d6d571299a21178603823ce5ba10356deea0062dabcf", "recordId": "ed981e383857cbddb81d7f9c1cc60e024cf580966306ca92a0e7b25c71f22a87", "sourceRecordedAt": 1797087941226, "knowledgeRecordedAt": 1797087941274, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "45eec8fde2805c29db6016d6401f637bca6c8e7532bd95657deab85a83b3268a", "recordId": "d1f2db1cde2e82f29a86bd28f4ac9eb30fe8fdf9bf38fa5ec3dd1330986ecdbd", "sourceRecordedAt": 1797087941419, "knowledgeRecordedAt": 1797087941455, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "e62e2319965c8813a56717bc1c5c8d500bb1af70741312a347c6c61464b30b05", "recordId": "ca48e34334f6527c0552eabbb5dd500477129d7bf461d0e8d0d110551e67e1c2", "sourceRecordedAt": 1797087941536, "knowledgeRecordedAt": 1797087941557, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "a2454da12a8108ed5c786cdcb931ec914e3a83cde3bfe4e86db1308fe5b64bc4", "recordId": "7853e7fd143ee21752837cff4b1cdba722327de323f69d10d13b2ac6ac13fb8e", "sourceRecordedAt": 1797087941654, "knowledgeRecordedAt": 1797087941677, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "52c655dbaf0ba4018a05ddf91f608fb6ac8b693c838d44b0309aa649d0a356d4", "recordId": "4ce64428a34435199ffc7c68f099db6c71756781573aa162c29e0f27284455bb", "sourceRecordedAt": 1797087941803, "knowledgeRecordedAt": 1797087941855, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "6697658fd4369cd8a6901ab5db11347f1e723f533f017b2997dac385a165b17f", "recordId": "0690a9d0a9883d750898cbe48936237be5597d08fac50dc351bd2959235219ec", "sourceRecordedAt": 1797087941963, "knowledgeRecordedAt": 1797087941987, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "747bb9e65edddf57935f6edeb572b1e9104a2d00144548957a30966c7ae878d5", "recordId": "62399dc235c408e1a0db8b09f2c6a8a1bb14bd3c53d0526336a047cf402b8450", "sourceRecordedAt": 1797087942104, "knowledgeRecordedAt": 1797087942132, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "51ca0b53c62b3c70cdcd660e3973999499cec1397ed511d14fdd89ac8f20113e", "recordId": "48392aa4af6a49a69aa64f8349310669e8caa14fdf55fbddce3a5ceb48ee8246", "sourceRecordedAt": 1797087942259, "knowledgeRecordedAt": 1797087942288, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "9e4a0d3d5212fb20f383df09bdae26d672a0cfc560e03de6865a8f66c03f97ea", "recordId": "dd48c94936f759c0ea5a7bfba850f22f9a7084a2d3a9748698914fe6b3c9c4d1", "sourceRecordedAt": 1797087942432, "knowledgeRecordedAt": 1797087942467, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "410776f726103a756302ce3234f1230236443a37b6a4d776593a372f1a67c299", "recordId": "53aa62227e2a9b58679ac33f6ea028db9f41a440f5405efe261a4926ff80750d", "sourceRecordedAt": 1797087942623, "knowledgeRecordedAt": 1797087942657, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}, {"sourceId": "8f5d9b6708e707d59bbe127b6d64568c1b154eeb4c49bb1b3150682cda7676a4", "recordId": "ddc80ae0c6cdb156b0fa7d8c152ef5b5e3e980d3fe80c455d3b49fc01dd4b8b2", "sourceRecordedAt": 1797087942854, "knowledgeRecordedAt": 1797087942896, "available": 1, "opposition": [4], "canTrain": false, "canTrade": false}], "analysisSaved": 12, "knowledgeSaved": 12, "availableContexts": 12, "events": 24, "trained": 0, "autoPromotions": 0, "success": true, "endNs": "116259505491773", "threadCpuTicks": {"user": 122, "system": 31}}`。

行情已处理32次/尝试32次，原始wire逐份私有保存，原analyze单路证据不足状态不升级为来源一致或买入建议；失败：`null`。

重叠：`{"backtestAndLearning": true, "quoteAndBacktest": true, "quoteAndLearning": true, "actualQuotesWithinBothWorkerAlgorithms": 16, "observedBothWorkersActiveDuringQuote": true}`。真实quote整次处理完全位于两个原算法区间内才计共同观察；不能由仅同时存在进程或worker标签代替。启动barrier只调起点，CPU及算法结果均取release后。

第三个public-factor准入探测在两worker就绪/占槽时进行，作用是确认原两槽预算边界，不冒第三类算法也不当CPU负载。每次quote后另读原预算及算法开始/结束状态，记录真实执行期两槽竞争和最终释放。原预算/默认规则/权限均未改。

服务与orchestrator的RSS采样分开，服务512MiB采样停止阈值不是硬限额/生产峰值。线程CPU ticks与process CPU分别保留，orchestrator CPU包含transport/IPC/采样，不等纯parser成本；没有空载对照，不量化CPU净延迟因果或所有生产SLA。

## 安全、真实性与保存

只允许明确人工数据和硬编码localhost传输。fresh user+netns仅lo up/无外网路由并做真实ENETUNREACH负控，原server保seccomp出站禁令。当前f55数据/源、真实账户、Feishu、供应商、正式权重/权限/策略一字不动，外API0、训练0、真实市场/学习效果样本0、新费用0。原helper/core/test未改，只在新0700副本preload加角色映射。

完整stdout/stderr、输入、真实paper报告、知识journal与原错误/stack私有保存；公开仅计数、状态、时间和hash。原source fixture的provider字段不代表真实供应商认证；人工自然日不代正式交易日历。原准入/算法失败/零值/未知与未执行分开，不为通过补字段、调负载或自动重试。私有档案仅本地，远端/跨机/长期保存另验。

只读接续：`python3 V6_BO/docs/validation/digital-twin-20261211/three-workloads.py --check baseline`；仅核hash/保存trace，禁止默认再跑业务。原`--run baseline`不可覆盖既有run-id。
