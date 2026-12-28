# 行情时效、监控和本地计算的三方核查

对照固定在 FAYO [#1148 ac685781c4f1c67c087f2943fe204d590b40b07f](https://github.com/solviq87-cpu/v6-stock-system/tree/ac685781c4f1c67c087f2943fe204d590b40b07f/V6_BO)（下称 F，路径从 `V6_BO/` 起）、[DSA bc82188b023a8f7080d2b6a9392ddd8aba913bd5](https://github.com/ZhuLinsen/daily_stock_analysis/tree/bc82188b023a8f7080d2b6a9392ddd8aba913bd5)（D）和 [shy3130/tick-stock-panel 1b4514013aa0769b1cd07800998a5a170b8e90e3](https://github.com/shy3130/tick-stock-panel/tree/1b4514013aa0769b1cd07800998a5a170b8e90e3)（T，v0.5.3，默认相对 `backend/app/`）。任务号沿用 #168 的 `items.csv`。

本次按更正地址核对 T 的固定树。T 的 `screenshots/异动监控.png` 显示 v0.3.18、数据截至 2026-10-26、实时行情关闭。该演示中的「全部 500」可由当前接口的截断参数解释，不能证明真实盘中覆盖。

T 的 README 许可段、LICENSE 和 CONTRIBUTING 第 14 节将工作台界定为 MIT，若实质复制须保留版权和许可。T 的 `market_time.py` 实际转接 `tivelo_market_cn.legacy`，对应 `packages/tivelo-market-cn/{NOTICE,LICENSE,LICENSE-MIT,pyproject.toml}` 的 0.1.0a1 声明 PolyForm Noncommercial 1.0.0 AND MIT，既有 MIT 权利和新增实现分开处理。Tivelo、Pro、付费行情和凭证挂载均未引入。D 下列应用源码以根 MIT 为起点，第三方依赖及数据权利另审。本节未复制任一上游实现、未增加运行依赖、未调用行情商或模型服务。除下文标明实测处，每行均为源码对照，未证明性能变化，未新增正式验收。

## 已接入的原始报价校验

T 的 `services/quote_freshness.py:QuoteFreshness.describe` 区分准备日线、历史、暂停、无时钟、延迟和有效，按证券读源时间。D 的 `src/services/analysis_context_builder.py:_quote_timestamp/_has_explicit_quote_stale_marker` 识别明确过期声明，分析上下文缺供应商时钟时可退到抓取时间。两者均不直接作为 F 的信号资格。F 保留原始时钟、接收时钟和用途授权，采用逐行复核和负向声明优先的原则。

- **T 的反例**。普通导入因缺 `tivelo_market_cn` 失败。只从工作台 MIT 文件解析并在内存独立执行 `QuoteFreshness` 类，显式传入 Python 标准库 `ZoneInfo("Asia/Shanghai")`、`now=2026-11-06 10:00:10`、`trading=True`、默认间隔 6 秒和 `close=100`。将 `quote_ts` 设为当前毫秒减去下表年龄。无需引擎或网络，仅检验展示函数。对应上游 `backend/tests/test_quote_freshness.py` 有跨日、迟滞、未来和重启用例，但不能代替 15 秒验收。

| 原价年龄 ms | −61,000 | −30,000 | 15,000 | 15,001 | 90,000 | 90,001 |
|---|---|---|---|---|---|---|
| T 展示 | unknown | live | live | live | live | delayed |
| F 即时用途，其他条件均合规 | 拒绝 | 拒绝 | 允许 | 拒绝 | 拒绝 | 拒绝 |

- **MD05、MD11、MD12、MD26、MD29、MD30 的部分修复**。F 的 `src/core/quote-observation-view.js` 在 `explicitQuoteConflict`、`negativeQuoteDeclaration`、`quoteSourceIsOffline` 和延时检查中识别重复回放、明确缓存标签、原始冲突、过期、不可用和缺失原因。共享原始口径检查供 `quoteObservationView`、`quoteUseEligibility`、`quoteSnapshotFields`、`baseQuoteEligibility` 使用。调用方沿用 `src/core/watch-condition-alert.js:watchConditionAlert`、`src/core/market-batch-evidence.js:createMarketBatchEvidence` 和原行情消费者。留存真实收到的原价不延长寿命。十分钟基础窗口只豁免原即时超时，不豁免明确回放或冲突。无成交的只读补录仍保留已知原日、零量和涨跌待核状态。C29 归档复核仅对已经由 `closePublicationWindow` 验明的过期瞬时标记，在独立历史投影中剥离同一对标记，不改变原记录或允许训练。
- **回归证据**。先在 F 基线上加 `tests/quote-contract-integrity.test.js` 两个测试，原 13 个通过，新增两条分别因原始和基础入口接受 replay 失败。最终矩阵以同一基准行逐个加入 23 种异常声明，按 `{...row(), ...quoteSnapshotFields(original)}` 构造再次投影。基线原行 23 条可通知、23 条可交易、21 条通过基础资格，投影后各 23 条。修复后三项原行和投影均为 0，正例 15,000 ms 可进原关注提醒、15,001 ms 拒绝，原基础专用样本 600,000 ms 保留。以上仅是函数准入的隔离反例，不能推断曾产生订单或实际误推。定向联跑先后捕获 `product-market-scope.test.js` 的只读补录零量及深市收盘复核回归，分别修正研究只读声明及 `src/strategy/research36-observation.js:evaluateCloseInputs` 的原时点处理，未修改原断言。
- **性能界限**。Node 22.24.0 同进程加载基线和候选模块，交替 40 轮，每轮各对 5,582 条合成行调用一次即时和一次基础资格。去前 9 轮，剩余 31 轮 `process.cpuUsage` 用户加系统时间中位数 58.690 → 54.274 ms。两版即时通过 1,501、基础通过 5,582。另一次较短的 15 轮墙钟中位数 85.28 → 91.26 ms，受共享负载影响，未认定有端到端提速。取消同一行重复的来源检查，保留全部负向声明和权限检查。复现用北京时间 2026-12-04 10:45:00，行号 i 从 0 到 5581，代码 600000+i，原价年龄 i×10 ms，接收时点为当前，来源 tencent，模式 public-live-unverified，报价 10、涨幅 0、两用途及 baseAnalysisAllowed 为 true。超过 15 秒写入 quoteFreshness 和 quoteMissingReason 为 stale，其余写 recent-unverified 和 null。这是计算负载样本，不代表行情或真实市场覆盖。

## 可复核的架构取舍

| 任务 | T 的实现、测试或演示定位 | D 对照、F 原代码和处理决定 |
|---|---|---|
| MD01–03、MD10、MD17 | `data_providers/capabilities.py:build_capability_matrix/capability_gate` 将声明、路由和套餐分开，`rate_limits.py:resolve_limit/_reserve_slot` 以批量、RPM 和单调时钟排队，`services/quote_service.py:_fetch_full_market_quotes` 的 TickFlow 默认路径需付费客户端。见 `test_capability_matrix.py`。 | D `data_provider/base.py:_filter_fetchers_by_capability/_daily_health_key` 还分市场记录来源健康。F 已有 `src/core/market-request-governor.js:createMarketRequestGovernor` 和 `data-source-readiness-audit.js`。沿用 F 的按供应方冷却和独立证据，能力声明不增加可用源，不能按相同 RPM 合并不同许可。 |
| MD07、MD11、MD13、MD14、MD36 | `services/quote_demand.py:QuoteDemand` 合并自选与 90 秒详情订阅租期，限每次 64 码、512 窗口。`QuoteService._fetch_quotes` 串行后台和手动刷新，按定版边界、来源配置和需求短时合并。自定义源只补缺码，配置变更丢弃旧轮。见 `test_quote_demand.py`。 | D 的 `_get_fetcher_call_lock` 控制取数器并发。F 现有 `server.js:refreshAllStocks/tick`、`src/core/monitor-capacity.js:monitorPlan` 有全扫、持仓、空余轮转。保留 F 优先级，订阅不是全市场分母，跨源补缺不直接升级信号。订阅 90 秒和抓取合并均不能用作个股确认宽限。 |
| MD05、MD16、MD29–30、MD33 | T `_process_full_market_records` 用最大时间戳和容差做整批定版的前置判断，未达边界不落日线和监控。`_build_daily` 标准化 quote_ts 并过滤明确跨北京时间日的旧值，但允许空时钟。见 `test_quote_chain.py`。 | D 上述分析时间回退仅适合上下文。F 维持 `src/server/exchange-roster.js:quoteCounts` 的逐行统计，采用上文修复。批内最大时间不能证明每只已收盘，仍缺自然盘中同轮回执。 |
| MD11、MD14、MD18、SYS17、SYS38 | `services/minute_shared_pull.py:pull` 的键含目录、源版本、资产、原价基准、起止、分区文件元数据及证券。`shared_work.py:SharedWork.run_many` 锁内认领未占键，锁外执行，共享 Future，成功受条目、字节、期限限制，失败短时抑制。写前再核来源和基准。见 `test_minute_shared_pull.py`。 | D `base.py:_get_fundamental_cache_key/_prune_fundamental_cache` 将场景和缓存寿命绑定。F `src/core/candidate-scan-flight.js:runCandidateScan` 合并刷新，`em.js:_fetchKlineCore` 已处理单股覆盖。T 的跨批重叠键适合历史补缺，F 不增并行拉取器，不对即时确认复用完成结果。 |
| MD18–21、MD24、MD27、SYS05 | T `indicators/pipeline.py:_resolve_needed/compute_indicators` 分列依赖、按证券滚动，前五日量均值先移一日。`_adaptive_sym_batch/_compute_storage_batches` 按行量收缩证券批，完整历史计算后只保留窄表。实时走 `compute_enriched_today`。见 `test_indicator_needed.py`。 | D `src/services/analysis_context_builder.py:_build_technical_block` 组织技术输出。F `src/strategy/historical-indicators.js:formulaNodes` 已在同次评估按输入修订复用公式，超过 2,048 根旁路。保留 F 的股手、复权、前收和证据门槛，单纯增加同名指标无收益。MACD 实测见本批独立基准。 |
| MD11、MD14、MD18、SYS17、SYS22、SYS36 | T 数据文件为 Parquet。`repository/duckdb_mixin.py:execute_all/refresh_view/latest_minute_date` 独立游标限并发、串行 DDL，最近五分区先用 Polars 惰性投影查证券，再回退视图。`writer_mixin.py:_optimistic_upsert_partition` 锁外合并、锁内复查文件指纹，冲突重读，耗尽后锁内处理。见 `test_history_slice_cache.py`。 | D `src/storage.py:save_daily_data/get_daily_history_snapshot` 持久化日线。F `src/strategy/persistent-research-cache.js:store/read` 已有有界读取、原始基准与摘要。保留现有存储，未验证 DuckDB 对 F 小文件路径、写放大及恢复流程的净收益。元数据指纹不能代替 F 原件摘要。 |
| MD23、SYS05、SYS07、EV06 | `services/financial_versions.py:select_reports` 逐证券限制报告期及公告日，按报告期取截止日可见的最新版本，冲突抛 `ReportConflictError`。历史查询无公告列则清空。当前摘要可走旧表。见 `test_financial_versions.py`。 | D `src/storage.py:save_fundamental_snapshot` 保存快照。F `src/core/public-stock-financials.js:periodOperatingReview` 与 `src/strategy/research36.js` 保留原公告和实际可知时点。上游按日截止无法证明当日盘中可知，禁止用当前摘要倒填历史。 |
| C38、MD26、MD34–36 | `frontend/src/custom/abnormal/Page.tsx` 请求 500 行，经 `api/abnormal.py:abnormal_intraday` 到 `services/abnormal_moves.py:build_intraday`，最新衍生表用 `any_horizontal` 取命中，空值转假，先统计再按信号优先级和绝对涨跌排序截断。`build_overview/rule_for` 另算板块阈值和基准偏离。见 `test_abnormal_intraday.py`。 | D `src/services/alert_worker.py:AlertWorker.run_once` 逐规则评估。F `src/core/abnormal-move-evidence.js:intradayMoveEvidence` 及 `fast-stock-moves.js:createFastStockMoves` 沿用本地计算，不把空值转未命中，界面截断不能用于分母。两套开源逻辑均不能补齐交易所原始盘口及板块逐事件授权。 |
| MD11、MD30、SYS13–14、FN050 | `strategy/monitor.py:MonitorRuleEngine.evaluate` 跳过空规则并按后端聚合策略计算。`services/quote_service.py:QuoteSubscriber` 每连接有独立事件和有界队列。`frontend/src/lib/useQuoteStream.ts:useQuoteStream` 将行情失效和策略提醒分离，隐藏窗口延迟重取。 | D `AlertWorker._semantic_key/_record_trigger` 区分规则及触发记录。F `server.js:captureProductionSignal/sseSend/sseSendEdit`、`src/core/intraday-discoveries.js:signalStreamPayload`、`public/nova/client.js:createStateRefreshQueue` 保留权限及冻结事件。隔离 tick 用例验证已归档大单快速流入在原价 15 秒仍可输出、再过 1 ms 不输出，归档不被撤销。未验证实发、跨进程或实机实收。 |
| SYS05、SYS13、SYS31、SYS38 | `services/screener_work.py:hard_identity/source_version/assert_current` 将策略修订、定义指纹、覆盖参数、资产和截止日数据代次分开。重作业由 `services/heavy_job_limiter.py` 管理，`workload.py:WorkloadStats` 仅允许已知组及事件计数。 | D `src/services/scheduled_analysis_claim.py:claim_scheduled_analysis` 以原计划 UTC 时点和工作摘要构成 SQLite 主键，适合同库跨进程。F 既有 `src/core/candidate-scan-flight.js` 仅在进程内生效，`src/core/production-signal-journal.js:appendEvidence` 单独保留事件。不能将进程内合并等同于跨机唯一执行，未增加第二套调度。 |
| FN101、SYS05、SYS15、SYS28、SYS34 | `services/ai_codex_tools.py:run_message_once` 枚举许可工具名，结构化返回参数串和正文。`services/stock_analyzer.py:level_window/analyze_stock_stream` 读行情与财务。`services/api_gateway.py:required_scope/evaluate` 分权，`docs/release-v0.5.3.md` 明确本机 MCP 令牌变更。`docker-compose.yml` 单服务托管并映射数据和本机登录目录。 | D `AnalysisContextBuilder.build/_build_data_quality` 分证据块和缺失限制。F `src/core/investment-assistant-center.js:buildAssistantCenter` 与 `research-task-contract.js:createResearchTaskSchema` 沿用本地规则，拒绝将生成内容当证据。遵守外部开发边界，不移植 CLI、模型 API、凭据目录挂载、MCP 网关或部署入口。 |

## 测试边界

F 在 Node 22.24.0 运行以下组合，修正两处回归后 730 项通过、0 失败、0 跳过。另行通过 `node --check src/core/quote-observation-view.js` 和两处修改的 `git diff --check`。

```sh
cd V6_BO
node --test --test-concurrency=3 tests/*quote*.test.js tests/market-batch-evidence.test.js tests/product-market-scope.test.js tests/monitor-capacity.test.js tests/market-consumer-contract.test.js tests/paper-field-provenance.test.js tests/*live-candidate-bridge*.test.js tests/fast-stock-moves.test.js tests/*market-breadth*.test.js tests/*research-risk-gate*.test.js tests/*manual-holding-risk-watch*.test.js tests/*live-fourteen*.test.js tests/intelligence-batch19-final-governance-boundaries.test.js tests/recommendation-evidence-review.test.js tests/fayo-141-observation-boundaries.test.js
```

T 测试文件名默认在 `backend/tests/`。实际从 `backend` 执行 `python -B -m pytest -p no:cacheprovider tests/test_shared_work.py tests/test_workload.py tests/test_heavy_job_limiter.py -q`，Python 3.12 下 22 项通过，出现 AnyIO 弃用和未识别 asyncio_mode 两条警告。包括 50 个同键冷请求一次执行，重叠批次 [a,b]、[b,c] 实际请求 [a,b]、[c]，失败释放和缓存清除时旧结果不回填。该结果只适用于 T 测试夹具，其余表内测试定位用于说明覆盖意图，未在本节执行。未启动 T 完整服务、未引入非商用引擎、未将测试吞吐量折算为行情覆盖。
