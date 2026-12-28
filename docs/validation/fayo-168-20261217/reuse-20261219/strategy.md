# 策略、因子、回测与反例

本节只对这三个固定树负责。T 为指定项目 [shy3130/tick-stock-panel](https://github.com/shy3130/tick-stock-panel/tree/1b4514013aa0769b1cd07800998a5a170b8e90e3) 的 `backend/app/`，D 为 [ZhuLinsen/daily_stock_analysis](https://github.com/ZhuLinsen/daily_stock_analysis/tree/bc82188b023a8f7080d2b6a9392ddd8aba913bd5) 的 `src/`，F 为 FAYO #1148 [ac68578](https://github.com/solviq87-cpu/v6-stock-system/tree/ac685781c4f1c67c087f2943fe204d590b40b07f) 的 `V6_BO/src/`。F 编号均指 #168 原 items.csv。T 和 D 路径的许可边界及运行结果统一适用于下列各行。

T 工作台 MIT，`backend/uv.lock` 固定外置 tivelo-backtest 0.1.0a8，`backtest/matrix.py` 导入该包，不能只截取策略文件当成独立 MIT 引擎。T 的 6facdcc67688134d2e42c2c144d665a7fb6d429b 拆分引擎，b1c4e55e1fc41ddd8058fc37ec26b0a86277e424 增补分钟动态复权和证据。Tivelo 自有实现涉及 PolyForm Noncommercial 1.0.0，原有 MIT 权利按组件 NOTICE 单核，Pro 为另行受限的闭源个人扩展。本节只读工作台接口、文档、依赖边界及测试，不引入或翻译受限实现。D 根 MIT，`services/screening/LICENSE` 为 Apache-2.0，选股模板如 volume_breakout 明示派生自 AlphaSift 9f522747caafd3c0b1ddb7e14d5cf44c8580b6cf。未拷贝上游源码、策略、参数文件，未取得额外行情授权，未新增运行依赖。

## 已接入的证据校验

T `backtest/evidence.py` 的 EvidenceRecorder.check_matrix、check_panel、finish 区分计算输入、信号与成交时点。测试 `backend/tests/backtest/test_evidence.py` 通过截断、扰动未来数据并复算基线判断前视或非确定性。D `services/stock_daily_window_resolver.py` 的 resolve_stock_daily_window 要求同一个证券候选在期初预期交易日有数据，不任意拼接前后窗口。F 已有研究回放日期索引和技术指标前缀检查，薄弱点在直接导入证据。以这两处的时点与身份一致性为对照，在 F 原 proofProblem 内独立修复。未修改阈值、排序或交易权限。

- F `../server.js` 的 POST /api/research/strategy36 直接调用 `strategy/research36.js` 的 evaluateResearch36，绕过回测专用 datedFeatures 的标签校验。原实测即使将量比标记成 RSI、带未来交易日或声明只收到部分数据，也能使 price_volume 显示研究候选。新代码在每项规则检查时核实声明的字段和完整性、日期合法性、交易日与原观察时点的北京时间归属、信号日和入档时间先后。拒绝时只将问题字段的值及判定置空，已知正证保留，整条为证据不足。未提供可选标签仍走原校验。显式完整性标记须用布尔值。
- F `../tests/research36-http.test.js` 新例使用原路由源码和真实引擎，模拟编辑者及 HTTP 输入。五组正例含闰日北京时间 00:01、翌日复核及原历史证据，25 组异常覆盖错标签、未定稿、无效日期、延迟、回放及时点冲突。复用 F core/quote-observation-view.js 的 negativeQuoteDeclaration 和 declaredDelayedQuote 拒绝明确的缺失、延迟、缓存或回放报价。显式 quoteAt 与 sourceTimestamp 须一致，knownAt 不得晚于 availableAt。普通历史状态和独立非报价文件的较早来源时间仍可使用，不将实时的 15 秒窗口套给收盘研究。修改前新例确实在首个错标签失败。Node 22.24.0 在 V6_BO 运行 `node --test tests/research36*.test.js tests/public-stock-financials.test.js tests/stock-research-closed-loop.test.js tests/dtl-final-evaluation-*.test.js tests/product-market-scope.test.js`，128 通过，零失败、零跳过。STR01、STR08、EV03、EV14 部分覆盖。组合回归曾在原深市收盘核对中错误拒绝已验证的即时超时副本。F `strategy/research36-observation.js` 的 evaluateCloseInputs 仅在 closePublicationWindow 验证原批且即时状态过期时，从检查副本一并去除精确匹配的瞬时过期原因。原记录不变，直接导入过期证据继续拒绝。原 15,001 至 600,000 毫秒收盘回顾边界恢复通过，交易、通知、训练权限仍关闭。观察截止日不得晚于原始观察日，声明日期整日落在规则有效期以外也不能通过。该测试使用构造样本，无实盘、真实 UI 或绩效结论，无正式销账。按字段执行固定数量校验，不宣称提速。

## 筛选链和重复策略

T `strategy/strategy_seeds.py` 的 seed_missing_builtins 仅在检测到旧数据时一次性补缺，空白安装跳过并写标记。见 `backend/tests/test_strategy_seeds.py`。下表每行精确对应 T `strategy/seeds/<文件基名>.py` 中 compute_signals 的默认条件，均由 Python AST 检查存在，并核对公式。F 短名对应 `../strategies/research36.json` 经 `strategy/research36.js` 的 evaluateResearch36 识别。形态项对应 `strategy/a-share-patterns.js` 的 detectPatterns，梯队对应 `strategy/research-v2-limit-ladder-engine.js` 的 classifyLimitLadder。D 短名对应 `services/screening/strategies/<名>.yaml`。同类只列关联，不增加独立投票。各行共用 STR01、STR05、EV03、EV04，梯队另涉 EV12。均未接入、未实测收益、未验收。

|T 文件基名|关键条件|F 原规则与决策|D 近邻|
|---|---|---|---|
|active_limit_gene|60日多次涨停，限制当前涨幅|梯队历史可复用，活跃度不算封板信号|capital_heat|
|boll_breakout|突破上轨且放量|bollinger 看带宽变化，保留原定义|volume_breakout|
|breakout_new_high_60d|突破前一日截止的60日高点，涨幅和量比确认|new_high 用此前最高价，须核高价和收盘价差异|volume_breakout|
|broken_board_recovery|当日锁板、量比和涨幅|未在条件中要求此前断板，不代替 engulfing|无对应|
|bullish_alignment|四线多头及20日正动量|ma_trend 同族，60日只作差异|momentum_quality|
|consecutive_limit_ups|连续涨停次数|梯队先核连续日和可证板数|无对应|
|high_turnover_surge|换手及涨幅|turnover 另看收盘位置，不降条件|capital_heat|
|limit_up_momentum|涨幅及连续涨停|同梯队，不能替代 one_to_two 竞价确认|capital_heat|
|long_lower_shadow_reversal|下影、5日跌幅及放量|形态 hammer_rebound 与 oversold 分开取证|oversold_reversal|
|low_volatility_leader|20日动量、年化波动与均线|缺股息和派息率，不能代替 dividend_lowvol|low_volatility_quality|
|ma_convergence_breakout|均线收敛后突破、涨幅及量能|platform 的备选观察，未证增益|volume_breakout|
|ma_golden_cross|5上穿20、量比、60日线|形态 ma5_ma20_volume 已有，量比窗口不同|momentum_quality|
|macd_below_zero_revival|新低时负区 DIF 回升|macd 的分歧子型，不加票|oversold_reversal|
|macd_golden|交叉并放量|macd 同源，保留原均线约束|momentum_quality|
|n_day_low_reversal|收盘触及60日低点、阳线、量比|oversold 不等同最低价新低|oversold_reversal|
|near_limit_up|涨幅和距涨停门槛|近板不可作为 first_board 已封板|capital_heat|
|oversold_bounce|RSI 低、阳线放量|并入 oversold 对照|oversold_reversal|
|oversold_reversal|RSI 低、涨幅、5日线上|并入同一超跌族|oversold_reversal|
|platform_consolidation_breakout|窄区间突破前高并放量|platform 同族，不叠加|volume_breakout|
|pullback_ma20_bounce|贴近20日线、多头且回升|pullback 用10日线，保留窗口差异|shrink_pullback|
|pullback_to_support|20日线附近缩量、60日线上|形态 support_stabilization 同类|shrink_pullback|
|rsi_midline_pullback|强势历史、RSI 中轴与60日线|pullback 同族，未证独立性|shrink_pullback|
|strong_open|高开后还检查当日收盘|auction 不能使用当日收盘反推开盘|无对应|
|trend_breakout|60日线上、阶段高点、放量|new_high 注意窗口是否含当日|volume_breakout|
|volume_price_surge|突破20日线、量能、收阳|price_volume 同族|volume_breakout|

D 剩余配置 balanced_alpha、blue_chip_income、dual_low、quality_value 对应 F multifactor、dividend_lowvol、value_growth、roe 的候选排序研究。us_liquid_momentum 和 us_momentum_quality 市场规则不同，不用于 A 股。D 根目录 `strategies/*.yaml` 另有 20 份分析技能，不能重复计为可执行量化策略。T `strategy/research/factor_rank_research.py` 标注 research_only，阈值和前 K 名用于截面研究，`strategy/builtin/factor_rank_research.py` 是兼容转发。

## 研究到执行的差异

|原任务|T 源码行为|D、F 现有入口及具体取舍|
|---|---|---|
|STR01、EV04、EV08|services/screener.py 的 ScreenerService.run 检查完整性，取得增强表，先限股票池，再以禁外部访问的内存 DuckDB 过滤、排序及限量。strategy/engine.py 的 StrategyEngine.run_all 另有矩阵和组合路径|D services/screening/pipeline.py 的 screen 有硬过滤、缺列检查及筛选分步统计。F strategy/universe-scanner.js 沿用已有扫描，保留失败、未运行与真零。T 空条件、空表返回空结果的行为不可直接移入。|
|STR05、STR07、R16、R17|strategy/composite.py 的 merge_results 与 merge_signal_matrices 区分并集、最少命中数及加权名次。单个候选按中值，集合遍历后仅按分排序的同分顺序需另核。services/strategy_pool.py 的 set_pool 有修订号保护，管理策略 ID，并非股票历史名册|D services/screening/scorer.py 的 compute_screen_scores 根据样本量控制分位混合，_rank_score 可将缺失填 50。F evaluateResearch36 只取同族一次，缺失不给分。保留原规则，缺数不能用中性分替代，同族命中不可宣称独立。|
|STR04、STR07、STR09、STR10|factors/registry.py 的 factor_calculation_order、factor_warmup_bars 管依赖与预热，factors/materialize_cache.py 的 cache_key 绑定版本、公式、行数和依赖列摘要。backtest/factor.py 的 FactorBacktestService._evaluate_panel 分析截面 Rank IC、衰减、分层及组收益|D services/screening/factor_mapping.py 与 scorer.py 用于选股分值。F strategy/persistent-research-cache.js、historical-indicators.js、model-experiment.js 已有数据和实验边界。不能以当天行业、当前名册或后到股本补旧窗口。未新增因子缓存或把相关性当收益。|
|STR02、STR03、STR06、STR08|backtest/strategy.py 的 StrategyBacktestConfig 默认次开，还允许同开、同收等配置。StrategyBacktestService 把费率、印花税、滑点、止损及成交延迟交给外置撮合。backtest/evidence.py 的 audit_trade_timing 检查时序。backend/tests/backtest 下 test_cost_model、test_limit_down_close_exit、test_minute_fill 为行为证据，未独立实跑受限引擎|D core/backtest_engine.py 的 BacktestEngine.evaluate_single 按分析方向和后续价格评价，compute_summary 将中性从胜负分母剔除。F strategy/position-ledger-backtest.js 的 ledgerBacktest 按已平仓交易净损益，可能含部分卖出多笔，不能当独立信号胜率。保留原费用、T+1 和风险限制，禁止将收盘特征搬到当日开盘。|
|STR10、STR11|backtest/optimizer.py 的 StrategyOptimizer.optimize 做参数搜索，walkforward.py 的 WalkForwardService.run 按折样本内选参再测样本外，记录失败或交易不足的跳过折。robust_optimizer.py 的 RobustOptimizeService.robust_optimize 按跨段分选择参数，不能把用于选参的折再宣称独立留出。其 _score 将真实零当负无穷，静态核对表达式并独立复算，0 会排在 −1 后|D services/backtest_service.py 的 run_backtest 是已存分析的后验。F strategy/research36.js 的 validateExperimentWindows、experimentResearch36 校验窗口和隔离，strategy/cost-stress.js 做费用压力。保留独立留出和人工审批，拒绝移植上游排名。|
|STR07、STR13、R20|backtest/worker.py 的 run_worker_task 使用 spawn 和内存、超时控制，backtest/candidates.py 的 CandidateStore.create_or_get_by_provenance 按出处去重。backtest/guardian_runtime.py 的 _check_one、_pearson_on_common_dates 做复验和同日相关性。guardian.py 的本地降级分支将残缺段限制为观察，默认安装还需辨别 shared_research 分派|D core/backtest_engine.py 对不足窗口单列。F core/strategy-health-monitor.js 的 strategyHealth、holdoutIntegrity 已有健康和留出检查。维持原独立运行边界，监测退化不可自动替换正式策略。|
|STR02、STR12、STR13、R18、R24|strategy/monitor.py 的 StrategyMonitorService.on_quote_update 与 strategy/paper_auto.py 的 on_rule_events 提供监控和模拟路径，frontend/src/pages/backtest/components/BacktestEvidencePanel.tsx 展示证据。未证实每条实时信号都与独立通过的历史研究强绑定|D services/backtest_service.py 以分析记录解析期初和后续窗口。F strategy/signal-outcome-journal.js 的 freezeSignals、evaluateForwardOutcomes 跟踪 1/3/5/10，另有 core/pick-review-horizons.js 和 core/strategy-health-monitor.js 的 frozenPickStrategyEvaluation 覆盖 20。沿原分工取证，不再增加定时器。未验证真实全周期成熟样本。|

在运行核对中，T 的 strategy、backtest、factors 子树分别 53、35、7 份 Python 源码进行 AST 解析，针对上述路径读实现和测试，未跑上游整套系统。D 根执行 `python -B -m unittest discover -s tests -p test_backtest_engine.py` 29 通过，含无效目标、同日双触发及无穷输入等，未接数据库或外网。表中未落地项仅作去重、拒绝或差异记录，无性能或用户验收结论。
