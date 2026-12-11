# 原01：生产源码与隔离实验能力对应

13项原业务能力、16个原条件已逐项列清；此附件复用既有CAP关系和实际证据，没有新建研究系统。**完成的是能力映射材料，当前生产运行与全链历史回放尚未验收。** 原80验收投影未改，由原总表负责人据此签认。

唯一总表：[共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)；[本次原01认领](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7617679968)。固定源码 `4b70a75e49c3e822c9eebff253c9af66fa0e1e19`；CAP沿原 `2c9fdbb07a84915b387294cca44d5bb848c5f73e`，其词法引用与runtime unknown不升级为运行证明。所有列出的生产接点均为源码观察，本次没有访问生产。

|原条件/能力|生产源码接点|实际隔离入口|已有实际证据|当前对应状态|
|---|---|---|---|---|
|01.b 行情|[server.js:26904](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L26904) `buildDecisionResearch({`<br>[live-market-research.js:3](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/live-market-research.js#L3) `fetchEastmoneySnapshot`|[live-market-research.js:18](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/live-market-research.js#L18) `researchLiveMarket`<br>[unified-strategy-project.js:5](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/unified-strategy-project.js#L5) `validateDataset`|dtl-data、dtl-native-gap|源码可注入；局部日线实际消费，全历史采集到业务链未验|
|01.c 市场分析|[server.js:26973](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L26973) `V6ClassifyObservedMarket(snap`|[observed-market-regime.js:30](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/observed-market-regime.js#L30) `module.exports`|ci-market、dtl-index|原分类函数有旧CI；全市场历史供数未接验|
|01.d 板块|[server.js:13577](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L13577) `createDecisionSectorContext({`<br>[research-workspace.js:146](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/research-workspace.js#L146) `buildMarketSectorStockLinkage`|[market-sector-stock-linkage.js:99](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/market-sector-stock-linkage.js#L99) `buildMarketSectorStockLinkage`<br>[decision-sector-context.js:16](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/decision-sector-context.js#L16) `projectSectors`|ci-sector|已有研究工作台源码接点/旧合成CI；真实跨时期板块链未验|
|01.e 资金|[decision-center.js:168](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/decision-center.js#L168) `usableFundingEvidence(fund,`<br>[decision-center.js:211](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/decision-center.js#L211) `enrichDecisionEvidence(row,{`|[decision-evidence.js:333](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/decision-evidence.js#L333) `module.exports`<br>[native-strategy-daily-runner.js:107](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/native-strategy-daily-runner.js#L107) `fundHistoryVisible`|ci-funds、dtl-archive、dtl-native-gap|原模块/消费者已定位；当前真实资金历史未核全|
|01.f 技术形态|[server.js:26606](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L26606) `V6ResearchScan({stocks`<br>[universe-scanner.js:35](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/universe-scanner.js#L35) `detectPatterns(stock)`|[a-share-patterns.js:8](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/a-share-patterns.js#L8) `function detectPatterns`<br>[research-pattern-candidates.js:81](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/research-pattern-candidates.js#L81) `module.exports`|dtl-scan、dtl-pattern|原扫描源码调用已定位；研究定义与正式规则严格分开|
|01.g 策略|[server.js:12533](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L12533) `MYRULES.scan(list,`<br>[strategy-service.js:30](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/strategy-service.js#L30) `legacy=evaluateMultiStrategy({`|[unified-strategy-project.js:13](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/unified-strategy-project.js#L13) `runUnifiedStrategyProject`<br>[native-strategy-experiment.js:251](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/native-strategy-experiment.js#L251) `module.exports`|ci-unified、ci-pause、ci-resume、ci-cli、dtl-archive、dtl-native-gap|旧准确CI证实受控统一项目；各正式策略历史全覆盖未验|
|01.h 评分|[strategy-service.js:30](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/strategy-service.js#L30) `legacy=evaluateMultiStrategy({`|[multi-strategy-engine.js:53](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/multi-strategy-engine.js#L53) `module.exports`<br>[unified-strategy-project.js:10](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/unified-strategy-project.js#L10) `describeStrategyComparison`|ci-unified、ci-params、dtl-archive|原研究评估可复用；评分可信度历史验收未完成|
|01.i 风险|[strategy-service.js:22](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/strategy-service.js#L22) `prepareCandidateRisk(normalizeStock(`|[risk-filter.js:59](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/risk-filter.js#L59) `module.exports`<br>[execution-risk.js:22](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/execution-risk.js#L22) `module.exports`|ci-unified、dtl-data、dtl-scan|原风险调用已定位；仅局部容量研究有实际历史算术|
|01.j 机会池|[server.js:26606](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L26606) `V6ResearchScan({stocks`<br>[universe-scanner.js:60](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/universe-scanner.js#L60) `const lifecycle=updateLifecycle({`|[universe-scanner.js:11](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/universe-scanner.js#L11) `scanUniverse`<br>[signal-pool-lifecycle.js:171](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/signal-pool-lifecycle.js#L171) `module.exports`|dtl-scan、ci-journal|原研究生命周期已测；正式机会池历史整链未验|
|01.k 通知|[server.js:11605](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L11605) `_fsQueue = FSQ.createQueue(`<br>[server.js:11622](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L11622) `_fsPrivateQueue = FSQ.createQueue(`|[feishuq.js:45](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/feishuq.js#L45) `function createQueue`|dtl-notice|原队列层已合成实测；正式准入/全链去重未验|
|01.l 跟踪|[server.js:13758](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L13758) `createDecisionEvidenceRuntime({`<br>[decision-evidence-runtime.js:7](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/server/decision-evidence-runtime.js#L7) `selectActivePlans`|[six-linkage-research-runner.js:40](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/six-linkage-research-runner.js#L40) `createSixLinkageRunner`<br>[signal-outcome-journal.js:305](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/strategy/signal-outcome-journal.js#L305) `module.exports`|ci-tracking、ci-journal|原跟踪源码与隔离journal已测；生产跟踪持续运行未核|
|01.m 复盘|[server.js:16584](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L16584) `createDailyPickRuntime({`<br>[research-workspace-job.js:93](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/server/research-workspace-job.js#L93) `p.action==='daily-pick-read'`|[pick-producer-freeze.js:250](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/pick-producer-freeze.js#L250) `module.exports`<br>[daily-pick-review.js:382](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/daily-pick-review.js#L382) `module.exports`<br>[pick-review-horizons.js:27](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/pick-review-horizons.js#L27) `module.exports`|ci-review、ci-tracking、dtl-pattern、dtl-archive|原五期限受控CI可复用；实际成熟全样本未验|
|01.n 学习|[server.js:26449](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/server.js#L26449) `runLearningRuntimeJob({probeModel}`<br>[research-workspace.js:186](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/research-workspace.js#L186) `knowledgeIndex:require('./research-knowledge-index')`|[factor-daily-research-cycle.js:129](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/factor-daily-research-cycle.js#L129) `runDailyCycle`<br>[research-knowledge-index.js:164](https://github.com/solviq87-cpu/v6-stock-system/blob/4b70a75e49c3e822c9eebff253c9af66fa0e1e19/V6_BO/src/core/research-knowledge-index.js#L164) `module.exports`|ci-learning、ci-params、dtl-archive|原学习周期受控CI可复用；长期实证学习收益未验|

## 01.b 行情

**真实可复用：** 复用原来源、质量和时点校验；已有日线容量实验直接消费封存600000原档。

**有限模拟/重建与未证边界：** 归档日线不是全市场历史采集；不触发默认网络供数；native时点接收缺口见独立审计。

**所需历史资料：** 当时证券名册；逐票历史OHLCV/单位/复权版本/首次可知与修订时间；原行情包正文及完整范围。

既有CAP对应：DATA（原owner C）、PIPELINE（原owner C）；复用原关系表4行，不重新索引。

## 01.c 市场分析

**真实可复用：** 复用原有据广度分类及缺证未判定；旧准确CI检验独立日期约束。

**有限模拟/重建与未证边界：** 119对归档指数/单股只作回顾描述，不代多数股票、全市场分类或当时可知状态。

**所需历史资料：** 同期全市场广度/指数/成交量；原始快照首次可知时点；历史成分与范围。

既有CAP对应：MARKET（原owner C/Q）、PIPELINE（原owner C）；复用原关系表4行，不重新索引。

## 01.d 板块

**真实可复用：** 复用原冻结事件和同窗联动/缺项输出；旧CI证实后续修订不改已选事件。

**有限模拟/重建与未证边界：** 成员与强度可受控构造，不能把板块强弱当资金迁移或真实完整历史。

**所需历史资料：** 分日板块成员/权重版本；同期板块指数与个股原快照；首次可知事件。

既有CAP对应：SECTOR（原owner C）、ROTATION（原owner C/Q）；复用原关系表4行，不重新索引。

## 01.e 资金

**真实可复用：** 原资金证据与历史过滤直接复用；旧准确CI证明未来资金不改变该构造的八字结果。

**有限模拟/重建与未证边界：** 合成控制不是实际资金回放；价格与指数不能补造资金；native质量/修订缺口未修。

**所需历史资料：** 逐股真实资金来源/单位/覆盖；首次可知/收件/修订时间；资金历史原包。

既有CAP对应：FUNDS（原owner C）；复用原关系表2行，不重新索引。

## 01.f 技术形态

**真实可复用：** 原scanUniverse/原形态算法可在显式时间和输入下复用，4个100股时间隔离及旧基准实际执行；另有真实日线研究。

**有限模拟/重建与未证边界：** 真实三种研究定义不是正式六大形态或41条正式规则；public展示由publication映射，oracle绑定private运行输入。

**所需历史资料：** 各定义要求的足够前缀OHLCV/复权单位；正式形态身份与合法条件；可成交性/成本资料。

既有CAP对应：PATTERN（原owner C/Q）、POOL（原owner C）；复用原关系表6行，不重新索引。

## 01.g 策略

**真实可复用：** 沿原统一project与native实验注册/版本/输入/配置/seed；D06旧CI真实运行执行前暂停、显式恢复与不可变参数。

**有限模拟/重建与未证边界：** 源程序存在不代全部策略历史验证；native坏bar接收5反例已移交C，未改策略/阈值。

**所需历史资料：** 各策略原版本/参数/准入条件；时点合格完整证券历史；独立成熟评价和样本外区间。

既有CAP对应：EXPERIMENT（原owner Q/C）、PIPELINE（原owner C）；复用原关系表4行，不重新索引。

## 01.h 评分

**真实可复用：** 复用原评分、描述比较及风险门禁，不更改正式权重；旧CI验证项目结果与冻结参数。

**有限模拟/重建与未证边界：** 134封存条件解释不等评分层统计优势；四family仍unknown，不把同源因子当独立证据。

**所需历史资料：** 同口径评分与原证据；各层成熟样本/独立基准；版本与时点一致的数据。

既有CAP对应：POOL（原owner C）、PIPELINE（原owner C）、RESONANCE（原owner C/Q）；复用原关系表7行，不重新索引。

## 01.i 风险

**真实可复用：** 复用原风险过滤与executionCapacity；119前日对×9容量条件真实计算及独立Fraction复核。

**有限模拟/重建与未证边界：** 容量上界非实际成交或收益；合成eligible0不能证明正式风险过滤价值/策略生存。

**所需历史资料：** 真实价量/涨跌停/停牌/证券规则；实际可成交时间与费用；策略分层风险暴露及成熟损失。

既有CAP对应：RISK（原owner C）、POOL（原owner C）；复用原关系表5行，不重新索引。

## 01.j 机会池

**真实可复用：** 原scanner/lifecycle及冻结journal可复用，扫描基准和旧journal去重CI已运行。

**有限模拟/重建与未证边界：** 研究池不是正式机会池自动接线；合成零eligible不等合法真实零入选或全市场漏扫证明。

**所需历史资料：** 时点证券全名册/全覆盖扫描回执；原正式条件与排除原因；重复信号身份与状态历史。

既有CAP对应：POOL（原owner C）；复用原关系表3行，不重新索引。

## 01.k 通知

**真实可复用：** 直接使用原createQueue的5情景洪峰已实际运行；原参数不改，sink内存、内核禁网。

**有限模拟/重建与未证边界：** 不发送真实飞书；该层自身不去重，上游正式准入未走；普通活动重试延迟风险通知，active阻塞未解除。

**所需历史资料：** 历史通知准入/优先级/去重与有效期身份；原信号首次可知及队列时点；隔离上游全链数据。

既有CAP对应：NOTICE（原owner C）；复用原关系表3行，不重新索引。

## 01.l 跟踪

**真实可复用：** 旧CI实测冻结信号去重、初始结果保留/后续修订隔离/并发拒绝；原runner可直接复用。

**有限模拟/重建与未证边界：** 构造跟踪不是实际持仓/交易；未运行持续后台；不把后来行情回填原决策。

**所需历史资料：** 实际冻结信号及计划版本；后续原始价/首次可知/修订身份；成熟窗口与重复身份。

既有CAP对应：TRACE（原owner C/A）、WATCH（原owner C/D）、RUNNER（原owner Q/C）；复用原关系表6行，不重新索引。

## 01.m 复盘

**真实可复用：** 旧准确CI检验全部原生产者各期限使用兼容冻结历史、保留负结果及身份；不重跑。

**有限模拟/重建与未证边界：** 真实研究label不代正式复盘；四类样本not-evaluable/null，旧协议和五期限身份分开。

**所需历史资料：** 原生产者冻结信号；T+1/3/5/10/20完整成熟后续价格；独立基准/费用/身份。

既有CAP对应：REVIEW（原owner C）、RUNNER（原owner Q/C）；复用原关系表4行，不重新索引。

## 01.n 学习

**真实可复用：** 旧CI实测封存同日数据→不可变cohort→H5未成熟→成熟→稳定报告；沿原注册参数和知识库。

**有限模拟/重建与未证边界：** 未运行AI/训练或候选晋级；失败归档保留不等已有学习统计优势；持续主机供数属OPS。

**所需历史资料：** 成功/失败/漏选/正确拒绝完整成熟证据；市场环境与版本/因子身份；样本外验证和长期保存资源。

既有CAP对应：LEARN（原owner Q/C）、EXPERIMENT（原owner Q/C）；复用原关系表5行，不重新索引。

## 已运行证据如何复用

以下12条原通过行均来自准确e10的既有主CI（[原作业](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/48746821447/job/149852928363)），本附件没有重跑测试。已绑定原测试源码及列出的相关实现的Git blob/SHA；它们证明原受控断言，不认证全部传递依赖、当前生产运行或真实历史收益。原主通过行共15319条顶层，完整15331含12嵌套的身份沿原回执，本子集不重新签全量。

|引用|原始通过行|测试源码与当前固定源码一致|相关实现字节相同|
|---|---|---|---|
|ci-market|`ok 8993 - classifies sourced observed breadth with independently dated scores`|是|observed-market-regime.js：是|
|ci-sector|`ok 8453 - selected event remains frozen despite later revisions and future data`|是|market-sector-stock-linkage.js：是|
|ci-funds|`ok 10097 - future dated fund history cannot change the native eight-word result`|是|native-strategy-daily-runner.js：是|
|ci-unified|`ok 14673 - one project produces native evidence, research ranking, ledger and risk gate`|是|unified-strategy-project.js：是、native-strategy-daily-runner.js：是|
|ci-journal|`ok 13952 - signal journal freezes actual observed signal and never records duplicate same-date events`|是|signal-outcome-journal.js：是、six-linkage-research-runner.js：是|
|ci-tracking|`ok 13959 - original runner retains initial outcome, quarantines revision, is idempotent and refuses concurrent writer`|是|signal-outcome-journal.js：是、six-linkage-research-runner.js：是|
|ci-review|`ok 10361 - every original producer horizon consumes compatible frozen history, retaining negative outcomes and original identity`|是|pick-producer-freeze.js：是、pick-review-horizons.js：是|
|ci-learning|`ok 3160 - operator apply: closed same-day data -> immutable cohort -> H5 pending -> H5 matured -> stable report`|是|factor-daily-research-cycle.js：是|
|ci-pause|`ok 8727 - D06 pause freezes the original registration before any replay, and ordinary retries cannot resume it`|是|native-strategy-experiment.js：是|
|ci-resume|`ok 8728 - D06 explicit resume executes the original frozen trial once and agrees with an uninterrupted independent replay`|是|native-strategy-experiment.js：是|
|ci-params|`ok 8729 - D06 resume cannot change frozen inputs, costs, random seed or research time`|是|native-strategy-experiment.js：是|
|ci-cli|`ok 8734 - D06 existing CLI pauses, reads and resumes one frozen experiment without a new runner or account`|是|native-strategy-experiment.js：是、unified-strategy-project.js：是|

D06旧CI可直接复用于原02/07/08的注册、输入/参数冻结、执行前暂停及显式恢复。其边界：仅执行前暂停/显式恢复原冻结注册的一次有界同步实验；不等于盘中暂停/任意中断续算/长期后台可用。

|既有研究引用|实际证据类型|结果及来源/独立核验回执|
|---|---|---|
|dtl-data|真实归档日线容量算术；非成交/PnL|[capacity-result.json](capacity-result.json)、[capacity-study.cjs](capacity-study.cjs)、[capacity-run-receipt.json](capacity-run-receipt.json)、[capacity-independent.json](capacity-independent.json)|
|dtl-index|真实归档指数派生上下文/单股回顾；非全市/当时可知|[index-divergence-result.json](index-divergence-result.json)、[index-divergence-run-receipt.json](index-divergence-run-receipt.json)、[index-divergence-independent.json](index-divergence-independent.json)|
|dtl-pattern|真实日线的研究定义；public由publication映射，oracle另绑定private|[pattern-window-baseline-public.json](pattern-window-baseline-public.json)、[pattern-window.cjs](pattern-window.cjs)、[pattern-window-baseline-plan.json](pattern-window-baseline-plan.json)、[pattern-window-baseline-run-receipt.json](pattern-window-baseline-run-receipt.json)、[pattern-window-baseline-independent.json](pattern-window-baseline-independent.json)、[pattern-window-baseline-publication.json](pattern-window-baseline-publication.json)|
|dtl-scan|4×100合成扫描/环境时钟隔离；非真实历史|[ambient-clock-baseline-result.json](ambient-clock-baseline-result.json)、[ambient-clock-baseline-plan.json](ambient-clock-baseline-plan.json)、[ambient-clock-baseline-run-receipt.json](ambient-clock-baseline-run-receipt.json)、[ambient-clock-baseline-verification.json](ambient-clock-baseline-verification.json)|
|dtl-notice|原队列5情景/合成虚拟clock内存sink；非真实飞书|[notification-flood-baseline.json](notification-flood-baseline.json)、[notification-flood-run-receipt.json](notification-flood-run-receipt.json)、[notification-flood-independent.json](notification-flood-independent.json)、[notification-flood-publication.json](notification-flood-publication.json)|
|dtl-archive|既有封存结果解释投影；无新市场计算|[archived-decisions-result.json](archived-decisions-result.json)、[archived-decisions.py](archived-decisions.py)、[archived-decisions-run-receipt.json](archived-decisions-run-receipt.json)|
|dtl-native-gap|合成时点审计5反例/C原owner；未修复|[native-clock-audit-handoff.json](native-clock-audit-handoff.json)、[native-clock-audit.cjs](native-clock-audit.cjs)、[native-clock-audit-baseline-plan.json](native-clock-audit-baseline-plan.json)、[native-clock-audit-baseline-result.json](native-clock-audit-baseline-result.json)、[native-clock-audit-baseline-run-receipt.json](native-clock-audit-baseline-run-receipt.json)、[native-clock-audit-coordination.json](native-clock-audit-coordination.json)|

形态oracle原验证绑定private运行中间结果，public文件由publication逐字段映射校验；本附件绑定公开派生、publication和原独立回执的原字节，不把它们混作同一个body哈希。原native时点缺口仍在：原C研究owner接续，DTL仅保留反例，不修改策略、参数或生产。

## 原16条件的对应

|原条件|原文|本附件对应|
|---|---|---|
|01.a|建立生产与隔离实验能力对应关系|01.b、01.c、01.d、01.e、01.f、01.g、01.h、01.i、01.j、01.k、01.l、01.m、01.n；映射字段齐，不自动签生产接线|
|01.b|映射行情能力|01.b；映射字段齐，不自动签生产接线|
|01.c|映射市场分析能力|01.c；映射字段齐，不自动签生产接线|
|01.d|映射板块能力|01.d；映射字段齐，不自动签生产接线|
|01.e|映射资金能力|01.e；映射字段齐，不自动签生产接线|
|01.f|映射技术形态能力|01.f；映射字段齐，不自动签生产接线|
|01.g|映射策略能力|01.g；映射字段齐，不自动签生产接线|
|01.h|映射评分能力|01.h；映射字段齐，不自动签生产接线|
|01.i|映射风险能力|01.i；映射字段齐，不自动签生产接线|
|01.j|映射机会池能力|01.j；映射字段齐，不自动签生产接线|
|01.k|映射通知能力|01.k；映射字段齐，不自动签生产接线|
|01.l|映射跟踪能力|01.l；映射字段齐，不自动签生产接线|
|01.m|映射复盘能力|01.m；映射字段齐，不自动签生产接线|
|01.n|映射学习能力|01.n；映射字段齐，不自动签生产接线|
|01.o|明确真实可复用能力|01.b、01.c、01.d、01.e、01.f、01.g、01.h、01.i、01.j、01.k、01.l、01.m、01.n；映射字段齐，不自动签生产接线|
|01.p|明确仅有限模拟的能力|01.b、01.c、01.d、01.e、01.f、01.g、01.h、01.i、01.j、01.k、01.l、01.m、01.n；映射字段齐，不自动签生产接线|

## 责任与核验

原owner沿CAP保留。DTL只做映射及隔离复用；C负责正式接线/发布，A负责真实生产安全/连续性/事故，QS负责统计研究与解释合同，D负责正式界面，OPS负责长期资源/供数。本附件不接管这些业务。

原01的16条件已逐项完成映射材料，交原总表负责人结合附件签认；本附件不自动改80项验收。业务接线/全链回放/当前生产状态另验。

此批新增市场扫描、业务CLI、测试、网络供数请求、生产操作、真实消息、真实交易与新增费用均为0。只读标准库检查不导入JS、不重跑市场或故障。

```bash
python V6_BO/docs/validation/digital-twin-20261211/capability-twin-map.py --check
# 原下载日志仍在本环境时可额外核12条与原15319行文件一致：
python V6_BO/docs/validation/digital-twin-20261211/capability-twin-map.py --check --passed-lines /workspace/scratch/e10-main-passed-lines.txt
```

检查固定Git源码/原artifact SHA与blob、13项/16条件原文、旧CI精确测试名/行、原CAP关系和中文渲染一致性。`--write`只重建本中文文件；不会执行CAP inventory、业务CLI或测试。校验程序自身SHA保存于JSON。

边界：
- 生产入口列是固定Git源码的实际调用/构造接点，未访问生产，不能据此签当前线上运行。
- CAP关系的runtime/actual_value unknown沿原保留；词法引用不是接线成功。此附件没有重新生成inventory或relations。
- 研究scanner/生命周期与legacy正式MYRULES/S.pool身份不同，不能混称已走正式全链。
- 各类旧准确CI、合成、有限历史重建、真实归档算术、public映射/private oracle严格分开，不形成混合样本或正式战绩。
- native时点反例仍由原C研究owner接续；D/QS/A/OPS原责任不变。
- 仅本地Git保存/静态校验，不宣称已远端持久化、生产部署或永久免费运行。
