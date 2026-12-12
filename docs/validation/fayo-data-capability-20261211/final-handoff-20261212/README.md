# DAT 数据线最终交接

本线程按用户最终归档指令停止开发。唯一任务台账为 Issue #168。盘点基线为 dev 3cd4230c5de4cc2f796fb5853ba6854dd8c43c2c。此目录仅保存交接与历史补充证据，不新增专项、业务功能、运行依赖、采集任务或费用。正式合并和发布统一交主 Codex。

## 源码和分支保存状态

|成果|已合入的 PR|有效头与合并位置|状态|
|---|---|---|---|
|继承的30方向与126路由研究|#999|cbb13806，已是最新dev祖先|已合并，保留来源、能力矩阵和失败探针|
|历史身份、原件回放、资金覆盖合同及有界补采|#1036|6bb9be38 → 04f847be|已合并|
|迟到原件补洞、时点版本、断点恢复、资金归档、暂存限额|#1043|d2bf9f0a → 5d183adc|已合并|
|日线缓存缺日与未收盘核对|#1044|ab4fe15b，完整包含于#1043|已合并并关闭|
|三所官方身份观察、退市档案、BSE研究日历和席位原件|#1046|b9dc320f → 83a75c22|已合并|

全部功能头及原数据能力分支、冒烟分支都已通过 Git 祖先核对。保留的远端分支见 preserved-remote-heads.txt，不删除任何分支。盘点开始时工作区干净，没有本线程未提交的功能代码，也没有本线程未合并的功能 PR。其他线程的#1052/#1056等在途工作不由本线关闭、改写或合并。

本归档分支只增加当前目录，交主 Codex选择吸收；它不是待接入的功能实现。正式dev中的功能交付不依赖本归档分支。

## 交付、算法与接线状态

以下均在 V6_BO 下，最新实现及他线后续修复以当前dev为准，不能用早期实验副本覆盖。

|范围|源码与入口|算法及边界|当前接线|
|---|---|---|---|
|来源血缘与合法使用条件|src/core/data-source-lineage.js、data-source-readiness-audit.js；scripts/audit-data-source-lineage.js、audit-data-source-readiness.js；config/data-source-registry-2026.json|同源包装归族，单位、许可、时效、费用、可达分别留证，不自动开启新源|审计/研究合同已存在。实际生产授权与覆盖须C/验收线核实|
|逐日证券与市场覆盖|src/core/dated-market-coverage.js；src/core/history-session-inventory.js；复用historical-universe、research-calendar-source|仅按当日原件和盘前可见身份计算。缺报价不认定退市；停牌不造K线；最大日期不覆盖中间缺洞；复权须版本|研究/隔离入口可用。dated-market-coverage及完整历史身份审计没有发现正式业务调用|
|原始日线与修订血缘|src/core/history-receipt-projection.js、history-receipt-comparison.js；scripts/replay-archived-history.js|原响应字节重放，追加保存，asOf和seriesHead固定历史前缀，旧件只补新日期，重叠日保留较新观察；事件按实际取得后开盘匹配|DTL的daily-archive-study.cjs已调用verifyHistoryReceipt，archive-monitor.cjs已复用consumeHistory。原比较、eventWindow及财务/分钟关联没有发现全业务正式接线|
|有界补采与恢复|src/strategy/history-backfill-budget.js、history-receipt-backfill.js；scripts/history-receipt-backfill.js|每轮一股、计划最多60、同输入最多3次预留、冷启动/批次/证券冷却、锁、断点续算；repairs仅补已确认缺日；坏输入逐股隔离，链损坏停止|DTL archive-monitor.cjs已实际调用runHistoryTick/readHistoryStatus，并沿原自动归档研究流程消费。核心业务统一维护调度和长期主机保障仍交C/OPS|
|资金质量、三日口径与消费者范围|src/core/fund-batch-coverage.js、fund-history-cache.js、fund-batch-archive.js；scripts/audit-archived-funds.js|N/E/P/A/R/V/T、实际零、缺失、过期、冲突分开；三日必须真实连续交易会话。供应商订单大小估算不冒充机构真实净流入|已接入C candidate-fund-evidence → server候选分支。419416b9新增的src/server/fund-batch-capture.js已在server候选池/大单备用补采路径取非枚举coverage，再交research-workspace-job的受控worker调用archiveFundBatch。8项排队/2MiB上限及权限撤销由原worker控制|
|写入容量保护|src/core/data-archive-append.js，复用research-workspace-store|数据分区在原锁下核暂存数量/单条/总量，保留中断原件，不自动清除历史|历史回执、投影、资金归档均复用。不是新的存储平台|
|日K缓存独立审计|src/strategy/history-cache-coverage.js；scripts/audit-kline-cache.js|按真实交易日和历史名册核missing/unsettled/review/unknown，估算成交额单列，不用mtime洗新鲜度|独立CLI可用，未发现inspectCachedSessions/auditCachePlan在正式server调用。C已在原klineBackfill预留检查及写回前复用dailyKlineResearchEvidenceValid，不能将其视作完整逐日身份缺口审计已经接线|
|官方真实证券与披露数据|src/core/official-security-observations.js；scripts/import-official-security-observations.py、inspect-official-research-inputs.js|重新解析原件并校哈希/请求/单位。名称、生命周期、原取得时间分开。复用原日历、normalizeSeat和groupLhbSeats；匿名机构重名净额保留未知|原消费者离线运行已验证，DTL已在#168明确继承本包。尚未发现正式核心行情/策略自动读取该官方包的调用，仍交C接线|

没有给任何研究输入新增交易、通知、学习晋级权限，也未修改正式策略权重。本线没有新增OpenAI API调用、SDK、密钥、相关运行配置。最新dev已继承EXTERNAL_DEVELOPMENT_BOUNDARY.md和原API零运行依赖审计，后续任何恢复均保留此边界。

## 数据与原始证据

上一级目录中的 [ARCHIVE_OPERATIONS.md](../ARCHIVE_OPERATIONS.md)、[CACHE_COVERAGE.md](../CACHE_COVERAGE.md)、[real-intake-20261212/README.md](../real-intake-20261212/README.md) 为具体操作合同；[receipts-20261212](../receipts-20261212/) 与 [real-intake-20261212/sources](../real-intake-20261212/sources/) 保存原始证据。

- 新浪/腾讯各120根原日线、共同119日重放，取得时差导致原多源门禁拒绝；不改变原门禁。
- 官方名册包含BSE359、SZSE当前A2906、SZSE退市213（A190/B23）；上海名称补充2373（A2317/B41/优先14/存托1）。5582为三所A代码观察数，不能变成全历史或同日行情分母。
- BSE2026研究日历242日来自原官方休市表。原表未印年份，明确按取得2026年度校验全部星期和复市日绑定，保留sourcePrintedYear=null，不冒充历史当时已知或已获得明确年度公告。
- 四份真实披露40条买卖前五席位，12个原始零值，三股因匿名机构重名保留未知；四股披露不替代原422资金估算缺口。
- 上市/退市字段只是已获得的生命周期候选。BSE原fxssrq早至2020，不据此让当前920代码成为历史BSE成员。所有晚到资料不能倒灌旧信号。
- 30条专项及37条DTL依赖组合与84次Decimal独验均有原回执，重叠计数不累加。

全部临时文件另有3,749项逐文件SHA256私有清单。完整原始私有备份为 /workspace/shared/downloads/fayo-data-final-20261212/all-scratch-private.tar.gz，18904639字节，SHA256为dc881579907a347fcd0257ba2421b37c468e13b34504bc5b5288f88807fe8fe2。它保留精确HTTP头、旧代码副本、图像和失败实验，权限0600，目录0700，未公开任何原始敏感头。

supplementary-evidence.tar.gz 为216项补充证据，已逐成员读回校验。公开HTTP头只保留日期/类型/重定向等非敏感字段，原始头完整保存在受控私有备份。baseline/combo中已存在于Git对象的精确代码副本和生成缓存不重复放入公开包；独有反例源文件、日志、未收口的中间失败、真实公开响应和两套浏览器图片已保留。不能直接部署或运行归档内的旧实验脚本，正式调用只使用dev里的受检入口。

完整工作文件均未删除。除生成缓存和可由已保存Git对象恢复的代码副本，独有有效证据已有归档分支远端副本。私有备份是补充保真副本，不是功能或唯一有效证据的唯一存放点。Cloud工作区长期保留期限仍无保证，不依赖它作永久运行主机。

## 已通过的工程门禁

|受检成果|准确头与原生全量|主CI / browser / coverage / smoke|
|---|---|---|
|#1036|6bb9be38，15562/15562|48934688545 / 48934688510 / 48934688530 / 48934684854|
|#1043组合|d2bf9f0a，15599/15599|48952106339 / 48952106326 / 48952106325 / 48952098223|
|#1044独立|ab4fe15b，15582/15582|48951022952 / 48951023201 / 48951023026 / 48951001491|
|#1046含DTL组合|b9dc320f，15683/15683|48959377362 / 48959377411 / 48959377354 / 48959371837|

以上准确头的必要作业已成功，原生全量失败/取消/跳过均0。其历史证明不代最新dev或生产验收，本次交接不重跑这些测试、数据探针或研究计算。微软apt403、研究页原超时、预算/权限/JSONP/金额/旧成员反例等全部保留。

## 主Codex及三条原执行线接续

**原数字孪生线程**继承全部真实原件、source hash、首次取得时间、BSE研究日历、verifyHistoryReceipt、runHistoryTick/readHistoryStatus/consumeHistory及受控格式；沿已有archive-monitor、RUNBOOK和权限入口继续。本线不给其研究累计计数重新签字，也不重复其5股2500根采集、标签或市场计算。其后续PR与运行根由原owner交接。

**完成全系统体检与闭环修复线程**接管剩余正式接线、成果融合、实际配置/调度、源许可与限流、数据恢复补算、全根备份/外卷/保新恢复及唯一生产发布。新源默认不得凭研究包开启生产。资金归档须在序列化前保留原coverage，实际收到后校日期与消费者范围，不把missing当零。完整历史名册/旧代码/ST/停复牌/公司行为仍需原件。原422缺口未证实恢复，历史资金503、BaoStock公共登录网络错误及上交所列表业务失败保留，只有有据恢复条件或新合法路径才重新验证。

**绯曜 FAYO 全系统最终验收与风险审查线程**独立核查真实交易日三市身份与时效、N/E/P/A/R/V/T及真实零、原件/规范/业务输出/研究链、历史截点、事件修订、分钟与复权/公司行为、受控容量/中断恢复、实际消费者接入与生产回执。核实来源非商业条件与商业用途权限，确认长期主机/资源/持久卷及OpenAI断供不影响运行。原30/126与总验收分母保持，不把合并/CI/隔离实跑或本线程归档视为全部验收。

## 上线、验收与归档结论

- 功能代码和主要原件已完成、已合并。本线功能未提交代码0、未合并功能PR0。
- 已接入指dev中真实调用关系，详见上表；没有调用关系的仍明确列为接线候选。
- 本线未操作生产。未取得相应真实上线及独立总验收回执，按尚未确认上线/尚未验收交接；最新现网身份由C通过原受控渠道核实。
- 真实阻塞仍包括422现场资金恢复、完整历史证券身份和状态、明确年度BSE公告、更长周期/分钟/复权原件及使用权限、长期主机/持久卷与全域恢复证明。
- 归档后无事项必须由本线程继续执行。调用合同、源码、证据和责任已交接，接收方可独立继续；归档不代表原任务全部验收通过，不虚增完成率。
