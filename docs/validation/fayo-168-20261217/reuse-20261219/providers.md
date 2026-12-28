# 多源行情、历史补读与逐路核验

本节 D 指 [daily_stock_analysis 固定树](https://github.com/ZhuLinsen/daily_stock_analysis/tree/bc82188b023a8f7080d2b6a9392ddd8aba913bd5) 下的 `data_provider/`。T 指 [shy3130 固定树](https://github.com/shy3130/tick-stock-panel/tree/1b4514013aa0769b1cd07800998a5a170b8e90e3) 下的 `backend/app/`。F 指 [#1148 基线](https://github.com/solviq87-cpu/v6-stock-system/tree/ac685781c4f1c67c087f2943fe204d590b40b07f) 下的 `V6_BO/`。以下各行沿用这些版本与末节测试口径。D、T 根目录分别声明 MIT，行情数据权利、网关服务、SDK 与衍生子目录另核。D 的 `src/services/screening/` 另有 Apache-2.0。此次只独立实现恢复探测机制，未复制上游代码、密钥、策略或数据，未增加 F 的运行依赖。

## 两处已改动，均未正式签收

|原条件|对照与基线缺口|实际接入与反证|结果及边界|
|---|---|---|---|
|MD09、MD10、MD18|D `base.py:939–990` 按市场、来源和日线能力隔离健康度，`realtime_types.py:CircuitBreaker.is_available/record_inconclusive/record_success/record_failure` 限制半开名额。T `data_providers/rate_limits.py:_reserve_slot` 有进程内节奏，不能识别 HTTP 200 坏数据。F `src/core/market-request-governor.js:settleCircuit` 已有传输层探测，旧 `em.js:_fetchKlineCore` 的日线冷却一到却会把所有并发请求排入源队列。|F `em.js:_fetchKlineCore/_emKlineOk/_emKlineBad/backoffStats` 复用下一笔真实需求做一次东财日线探测，同股仍由 dedup 合并，其他股只共享准入结果。3 次失败、5 分钟、原限频及备用顺序不变。已过期的请求代次不再改写恢复状态。错包重新冷却，交易日缺口或无身份旧图只释放名额，其他等待者走原备用，下次需求再探。403/429 仍归原治理器，拒绝不会被认作恢复。|旧代码新增 5 个反例均失败，另一次审查发现无代码图也会关闭熔断，新增第 6 例先红后修。8 股另加 1 重复，HTTP 200 空日线故障下，冷却后东财启动 8→1，全部提供器启动 16→9，备用完整供数 8→8。模拟钟末次启动 7→7 秒。只测到故障流量减少，未测得盘中加速。探测未决期间同组请求需等待，超时沿用原网络和队列预算。|
|MD01、MD02、MD17、MD27|D `base.py:_filter_fetchers_by_capability/_try_fetcher_quote` 区分有实现、可调用和真实返回。T `data_providers/capability_set.py` 描述能力。F `config/data-source-registry-2026.json` 声明 iFinD 为授权网关，旧静态清单漏掉 `server.js`、`src/core/quote-cross-check.js:createQuoteCrossCheck`、`src/core/ifind-stock-quote.js:createBudgetedIfindQuote`、`src/core/ifind-free-budget.js`、`scripts/multi-source-quote.js`。|F `src/core/data-source-readiness-audit.js:WIRING/integrationStage` 保留网关声明和 `src/core/parallel-market.js`、`scripts/parallel-market.js`，把 iFinD 另有的受预算约束单股诊断纳入已审代码。Choice 仍仅网关。iFinD 的 tradeDate、tradeTime、latest、preClose 只用于隔离研究。|旧版与原 source-review.csv 对不上 1 条，新版 0 条。2 条网关声明未改。静态分组中具名适配 25→26，仅网关 2→1。两项测试先失败后通过。实际调用、免费额度、持续可用与授权仍未知，未改变触发行为，未计性能收益。|

## 与原 126 路逐条对照

[providers.csv](providers.csv) 按原 [source-review.csv](../source-review.csv) 行号回指。以 F 实际执行 `auditRegisteredSourceReadiness()` 的返回连接原登记，两向核 ID、市场、类型、上游组、访问登记、适配阶段、静态入口和引用文件。126 个唯一 ID 一致，75 处路径引用均存在，业务实际使用需要另取调用回执。DSA 同组匹配 34 项仅说明同名或供应方重合，不把 SDK、网关与独立数据源等同。其余 92 项不强行关联。此处保留原回执摘要，未重新请求任何外部行情。

- 静态核对得 96 项仍在候选登记阶段、26 项已审具名适配、3 项手工导入、1 项仅通用网关。118 条可归入 73 个具名组，另有 8 条上游不明确。18 组有多条路线，涉及 63 条。旧目录 14 项已在 126 内。实际代码的 `em.js:fetchKlineThs` 也是日线兜底，登记里的 iFinD 网关权限不能转借给同花顺网站日线。
- 访问登记为仅登记 50、待许可审查 45、需凭据 27、需客户端 2、受控研究 2。受控研究仅 BaoStock 与东财历史，原证据分别有网络接收失败和 503。审计没有任何路线能同时证明**已授权、可稳定实收、字段满足即时信号**。100 行无匹配历史回执，另 26 行包括失败、文档、专项数据和真实行情，不能称作 26 个可用源。
- 原腾讯样本有原时间、价格、昨收与成交量。东财有传输拒绝，新浪曾返回 403。iTick 与 iFinD 受凭据、套餐、额度约束。TickFlow 的历史登记表明匿名档无即时报价，注册免费档曾标 10 次/分、5 股/次，仍缺授权与时钟语义。即使按该标称值，10 分钟最多 500 个股次，不能承担五千余股一轮。AshareAPI 标称五分钟刷新、仅交易日。未用 D 的批量默认值替代供应商限额。
- 直接材料比行情包装器更适合专项核对。原 `close-capital-20261218.json` 核对深交所 A 股股本及北交所流通股，保留冲突。原证据还包括巨潮公告目录与附件、交易所名册和席位、统计局 PMI、欧洲央行人民币参考汇率。它们各有统计日期与首知时点，不能补 15 秒即时价。申万行业登记缺匹配回执，D 行业排行的有限样本不会填成 13 行业完整供数。

## 调用链与取舍

D `src/core/pipeline.py:4715,4725,652,771` 调用 `base.py:DataFetcherManager` 的批量预热、日线和即时接口。`_init_default_fetchers` 先装 6 个默认适配器，8 个按配置选装，稳定按 priority 排序。即时源还要经过市场、标的类型、单独优先序与能力检查。指数走 `_get_cn_index_daily_data/_get_cn_index_realtime_quote`，显式身份避免股票和指数重码。下列文件均相对 D，省略的日线方法为 `_fetch_raw_data/_normalize_data`，即时方法为 `get_realtime_quote`。对应原条件和 F 接入点在表后给出。除上述两处已改动外均保留原路径，未上线、未测实盘性能。

|适配源码及具体方法|供数、失败与证据边界|F 处置|
|---|---|---|
|`efinance_fetcher.py:EfinanceFetcher`|`_fetch_stock_data/_fetch_etf_data` 分开，报价使用带锁缓存，整表预热复用。|与东财同组。只保留原可选研究，缓存命中不能重签时点。|
|`akshare_fetcher.py:AkshareFetcher`|`_fetch_stock_data` 内部还依次试 EM、新浪、腾讯。腾讯分支解析第 30 号时间字段并附时区，指数与 ETF 单独取数。|按实际末端归因，避免多算独立来源。不引入身份轮换。|
|`pytdx_fetcher.py:PytdxFetcher`|连接失败重试后冷却，原始日线标不复权，涨幅缺口另记属性。|服务器访问权、覆盖与官方时间待核，不用默认节点或填零涨幅。|
|`baostock_fetcher.py:BaostockFetcher._baostock_session`|会话互斥、超时清理，`adjustflag=2` 前复权。|保留受控历史对照，非即时。|
|`yfinance_fetcher.py:YfinanceFetcher`|境外历史及即时分流，实时报价有可能无供应商时钟。|仅境外背景对照，不能替 A 股确认。|
|`tencent_fetcher.py:TencentFetcher._fetch_market_stats_batch/_extract_kline_rows`（后者模块函数）|日线与市场统计，`_lots_to_shares` 识别 688、689 的股单位。日线兼容 day 与 qfqday。|F 已做科创板单位纠正，保留股数原值与估算额隔离，普通股票不把 day 当作前复权。|
|`tushare_fetcher.py:TushareFetcher`|接口级权限异常与网络熔断分离，`get_denied_tushare_api_reason` 识别拒绝范围。|复用区分拒绝和故障的规则，不代填凭据或额度。|
|`tickflow_fetcher.py:TickFlowFetcher.prefetch_daily_klines/prefetch_realtime_quotes`|按标的去重分批，`_format_provider_timestamp` 处理时间，`_cn_lots_to_shares` 将手换股。|同 T `data_providers/tickflow_provider.py:TickFlowProvider.get_daily/get_realtime` 仅合同对照，未授权不接入。|
|`tickplus_fetcher.py:TickPlusFetcher.prefetch_realtime_quotes`|批量自选及量单位转换，时间字段可能来自 tradeDate。|日期不能升格为原始秒级报价，未核额度。|
|`miaoxiang_fetcher.py:MiaoxiangFetcher.get_chip_distribution/get_capital_flow`|按表头识别筹码与资金，`is_available_for_request` 限能力。|订单规模与筹码仅研究，禁止补成真实机构流。|
|`longbridge_fetcher.py:LongbridgeFetcher`|静态股本缓存与行情结合，换手率依分母推导。|股本时点与价格时点须分开，不新增网关。|
|`futu_fetcher.py:FutuFetcher`|本地 OpenD 路径，`_provider_timestamp` 用市场时区。|客户端和订阅未核，不接入。|
|`finnhub_fetcher.py:FinnhubFetcher`、`alphavantage_fetcher.py:AlphaVantageFetcher`|境外行情与日线按凭据选择，另见 D 历史 `c129793` 对 Finnhub 日志脱敏的修复。|不新增费用，不把接口返回当授权证据。|
|`cross_asset_fetcher.py:CrossAssetFetcher._fetch_commodities`、`tw_institutional_fetcher.py:TwInstitutionalFetcher._fetch_twse/_fetch_tpex`|独立扩展。D `17f4631` 引入按商品合约处理的背景材料，台湾机构资料区分交易所和柜买中心。|不同市场、时段和资产类型分开，不入 A 股候选。|

1. **MD03–10、MD13、MD14、MD36**。D `prefetch_realtime_quotes` 仅开关有效、优先序前两位存在可预热源且至少 5 个代码时触发。TickPlus、TickFlow 走自选批量，其他用首股触发缓存。返回数不保证逐股字段实际齐全。T `services/quote_demand.py:QuoteDemand.symbols` 汇总需求，`rate_limits.py:sleep_between_batches` 首批可能并发突发。F 保留 `em.js:fetchAllStocks/fetchBatchSnapshot/collectTencentBlocks`、`src/core/market-request-governor.js` 的逐来源预算、稀疏补读和发布时再核，原扫描和重点刷新并存。
2. **MD05、MD07、MD11、MD12、MD26、MD29–31**。D `realtime_types.py:UnifiedRealtimeQuote.has_basic_data` 只核正价格。`base.py:_enrich_realtime_quote` 无源时间则时效未知，有时间则用秒龄、负数截至零，默认 TTL 600 秒。`_merge_quote_fields` 对量比、换手、PE、PB、总市值、流通市值和振幅填空，函数自身不核同一原时点。T `services/quote_freshness.py:QuoteFreshness.describe` 盘中延迟下限 90 秒。F 保留 `src/core/quote-observation-view.js:quoteUseEligibility/baseQuoteEligibility/supplementQuoteFields` 的逐条原始与接收时钟、来源、冲突和用途核验，拒绝将两套展示阈值用于即时确认。
3. **MD18–24、MD33**。D `BaseFetcher.get_daily_data/_clean_data/_calculate_indicators` 标准化后去缺收盘和成交量的行，日期排序，用 min_periods=1 求短窗均线，量比分母向后移一日。T `services/daily_health.py:record_scan/complete` 记录待修段。F `em.js:providerCoverage/guardDayRow/fetchKlineTx` 与 `src/core/kline-source-continuity.js` 继续检查日历断档、盘中未定稿柱、单位和复权，拒绝少样本当足窗。
4. **MD25–28、MD34、MD35**。D `market_sentiment.py:fetch_limit_pool` 核响应日、重复证券与板数，历史闭板池有异日回显的特例，不能单独放行。`board_rankings.py:filter_concept_rankings` 去宽泛主题。`fundamental_adapter.py:AkshareFundamentalAdapter`、`futu_fundamental_adapter.py:FutuFundamentalAdapter`、`yfinance_fundamental_adapter.py:YfinanceFundamentalAdapter` 均有 `get_fundamental_bundle`。D `base.py:_run_with_timeout/_run_with_retry/_should_cache_fundamental_context` 控预算与缓存。F 保留 `em.js:fetchZTPool/fetchZTPoolThs` 与 `src/core/limit-up-supplement.js` 同日逐证据门禁。收盘池、涨幅和行业排行均不能替原生异动事件。

## 可复核的离线运行

- F，Linux Node 22.24.0，从 `V6_BO` 使用 Bash 运行 `node --test tests/{em*,market-request*,kline*,data-source*,fayo-d-source-catalog*,fayo-d-daily*,batch-quote-publication,fayo-b34-physical-transport,*ifind*,*quote-cross-check*,*parallel-market*,*multi-source*}.test.js`，478/478。含本地真实回环传输，恢复探测用模拟时钟及可控响应，未联外部提供器。
- D 固定树独立副本，Python 3.12.14、pytest 9.2.0，禁用外部 socket 连接。初次缺 newspaper，另 439 项有 11 项因缺 BaoStock、yfinance、pytdx、AKShare 失败。隔离补齐测试依赖后运行 `pytest -q tests/test_{realtime_types,tushare_permission_circuit_breaker,*_fetcher,tickflow_manager_routing,pipeline_prefetch_dry_run,fetcher_source_optimization,hk_realtime_routing,index_realtime_routing,provider_cache,provider_trace,akshare_realtime_logging}.py`，460/460，2 条依赖弃用警告。无上游生产授权、交易时段延迟、全市场覆盖、设备实收或正式销账结论。
