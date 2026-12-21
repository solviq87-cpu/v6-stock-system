# #168 公开异动提名与重点批次逐股复核

基线为 [FAYO 3c949197cfbdcb76255617f95a01ee3d6e798ddb](https://github.com/solviq87-cpu/v6-stock-system/tree/3c949197cfbdcb76255617f95a01ee3d6e798ddb/V6_BO)。以下源码路径均相对 V6_BO。处置归原 P0-01，部分覆盖 MD30，涉及 MD13、MD16、MD36、SYS06、SYS08 与 C38、C11 的衔接。按用户要求仅使用本仓库已有读取、治理及原始凭据契约。未引入第三方代码、许可证、包、密钥、供应商、定时器、额外请求或通知路径。未实测供应商授权与自然盘中回执，未部署，正式销账 0。

## 现有可用接口

|位置|可复用能力|适用边界|
|---|---|---|
|server.js 的 POST /api/quote-cross-check、checkStockQuote、sampleDecisionCrossChecks，src/core/quote-cross-check.js 的 createQuoteCrossCheck|编辑身份在等待前后各查一次。单个沪深六位代码。手动与 L02 冲突请求使用 freshOnly，拒绝借用已有在途或旧回执。公共读取指定 no-store 并经过 marketRequests。|全进程一个席位，每 30 秒至多启动一轮。覆盖 60、68、00、30 开头代码。可选 iFinD 研究预算不变。不能给 5 至 10 秒监控逐股兜底。|
|src/core/quote-anomaly-intake.js 的 observe、take、settle 与 src/core/multi-source-price-consensus.js 的 fuseMultiSourcePrices|L02 从已发布的原始冲突生成最多 32 个意向，意向最多 90 秒，有例行候选时交替占原抽样席位。结算检查比较开始时间、旧事件身份及运行授权。|冲突诊断只供研究与排除，canTrade 和 canNotify 均为 false。90 秒是意向有效期。原报价仍须逐笔满足 15 秒。市场涨速和来源冲突分属两类事件。|
|server.js 的 tick、publishFastStockMoves，src/core/monitor-capacity.js 的 monitorPlan，em.js 的 fetchBatchSnapshot|全市场按 600000 毫秒节奏发现。重点层 5000 毫秒计划周期、最多 220 席、单轮互斥。现有重点批次可装一个或多个代码，按单个代码对应源时间和收到时间进行核验。持仓、候选、板块、自选、个人预留与公开跟踪保持原优先级。|全市场、重点请求、人工核对共用原供应商治理。相同请求可能由 dedup 共用在途读取。em.js 的 fetchBatchSnapshotEM、requestQuoteBytes 保留形成该回复的原始接收时刻，未向消费端逐条证明物理发起时间。|
|server.js 的 reviewRecommendation、enqueueIntraday、flushIntraday、freezeRecommendationRows、prepareRecommendationDelivery|逐条按原信号报价重核，合并等待不延长 15 秒。较新或同时点有效异价可以使当前价格文案降级。保留原渠道配置与配额门禁。|S.lastPx.wireQuote 只能提供异价否决依据。最终发送检查的同步调用无法凭空取得一次新网络回执。严禁把新价填到旧信号、更新旧时间、用研究参考价作为新证据。|

## 已复现和修补

在 tests/monitor-capacity.test.js 的真实 tick 前缀使用内存供应商，未访问外部网络。T 为首次发布时点，原报价 T−2 秒，后续批次于 T 开始。基线在 T+3 秒收到原生 f22 时，即便报价源时点为 T−5 秒、与原提名相同，甚至回执早于本次读取，仍会把该代码标为 speedRecovered 并交给 ingestPx。全字段公开提名在等待期间换版或被撤回后也可进入策略价格输入。该探针截至策略入口，未证明实际发出过消息。

1. src/core/monitor-capacity.js 的 monitorPlan 从原 publicQueue 的实际获席者和缺 f22 的探测者保存提名凭据。剔除有独立跟踪理由的代码，持仓、候选、行业龙头与自选本已先行分配。提名凭据只存在本轮内存，不进入覆盖回执。原报价身份、筛选字段和补充涨速证据均需一致。
2. reviewDiscoveryNominations 在等待后对照原发布数组、发布时刻、版本和原始单股凭据。撤回、替换、重复、超期或交易段变化使提名失效。原有不可变快照缓存只复用其稳定身份，重新检查原始时效。可变输入按获席角色重查原条件。缺 f22 路径保留原名册、主实例、时段与授权限制。
3. server.js 的 tick 只处理本批唯一的同代码回复。须满足原始源时点严格推进、收到时刻不早于本轮开始、原 15 秒门禁、未复权及无未解决冲突。相同价格且时钟推进可通过。recoveredSpeedCodes 保留完整条件并检查补充 f22 自己的收到时刻。未确认的提名退出策略、价格表和资金连续窗口，保留真实请求分母。有效观察没有触发权限，已撤回提名不发布本轮有效异动数据。
4. 旧的私密自选、公共独立跟踪、持仓与板块入口、300 秒连续观察、风险和发送门禁未授予任何新增权限。无外部副作用的回退范围为上述两个源码文件的本轮差量及 tests/monitor-capacity.test.js 的相应回归。保留并行修改。

## 回归和代价

Node 22.24.0 执行 18 个文件，296/296 通过，失败、取消与跳过均为 0。新增的两条真实 tick 前缀回归含 39 个受控场景，覆盖同价新时点、同秒重放、倒退、接收早于本轮、补充 f22 早到、15 秒与 15001 毫秒、冲突后较新报价恢复、缺失、重复、换版、撤回、原资格更变及独立席位。每个情景仅调用一次原重点批次，未将私有身份写入覆盖回执。复跑命令如下。

```bash
cd V6_BO
node --test --test-concurrency=3 tests/{monitor-capacity,paper-original-quote-time,product-market-scope,runtime-trace-integration,quote-anomaly-intake,quote-cross-check,batch-quote-publication,fast-stock-moves,funds-monitor-continuity,recommendation-delivery,recommendation-production-gate,fast-stock-watch-identity,production-signal-evidence,governance-signal-evidence,radar-rule-execution.integration,fayo-141-observation-boundaries,fayo-141-independent-consumer-boundaries,quote-contract-integrity}.test.js
```

同进程交替调用基线与补丁的 monitorPlan、回包提名复核、recoveredSpeedCodes，沿用同一套工作树依赖。5500 条冻结模拟行，100 个普通候选、50 个完整提名、60 个补涨速提名，双方均取 210 席、恢复 60 个，预热各 5 次再计各 20 次。末次样本进程 CPU 中位 16.93 → 28.41 毫秒，墙钟中位 19.46 → 36.55 毫秒，墙钟 P95 为 40.42 → 53.31 毫秒。增加了逐股复核成本。共享执行环境有抖动，未计网络、完整策略和实盘延迟。

## 尚未证实

现有正例要求保留 T−2 秒提名、T−1 秒下一源时点、T 收到的合法报价，因此本补丁只证明源时点相对提名推进、收到时点满足本轮约束。若需证明物理请求确在发现后发起，应在原 em.js 数据读取去重生产者内部、供应商治理放行后取得真实发起时刻，沿原报价返回并在本门禁拒绝更早启动的回复。不能用 tick 调用时间、推送前缓存读取时间代填。当前没有自然盘中第三方事件名单、分源实际授权、逐股新物理读取全链、跨发出时刻的完整回放及终端回执。MD30、MD36、C38、C11 等仍按原台账待验。
