# 开源实现与绯曜原生业务核对

本次增量挂在[原两批 32 项及九专项来源](../README.md)，业务入口沿用[双端功能表](../FUNCTION_MAP.md)。基线为 dev 的 fdf171efb22c56973580b4d3804eade50cd4ebc3，含 #650 至 #658。#658 在本轮工作中合入，冻结名单与逐股回验继续使用其原实现。下列结果仅覆盖列出的路径。

## 参考源码

[全部文件清单](upstream-tree.jsonl.gz)逐文件保存仓库、提交、路径、Git 对象、文件模式及阅读状态。解压后每行一个 JSON 对象。五棵 Git 树共 8492 项，27 项阅读过所列实现、测试片段或许可，其余 8465 项仅编目。所有源码均已取得。模块逐行审阅与上游套件全量执行尚未完成。没有引入上游运行依赖。

| 上游提交、文件数、许可 | 具体实现与约束 | 绯曜对应入口及处置 |
|---|---|---|
| microsoft/qlib 54355232463878d2eebb91fe0ee5fa7fa1f5976c，643，MIT | qlib/data/dataset/processor.py 的 MinMaxNorm.fit 在日期切片拟合极值，常列保留。tests/data_mid_layer_tests/test_processor.py 用同窗参考值对照。qlib/workflow/recorder.py 按 run ID 保存参数与文件，读取对象另有信任边界。切片起止及标签成熟时间仍取决于调用方。 | A09/B08，核对训练与样本外数据选择，修复自然刷新时样本外边界漂移。保留收盘观察、人工纠错与正式权重的隔离。 |
| ricequant/rqalpha 0bf04946e8250b457e30c3c81d338a6b925da0bb，313，米筐自定义许可 | rqalpha/mod/rqalpha_mod_sys_accounts/position_model.py 的 StockPosition.closable 扣除未成交平仓委托和当日不可卖数量，apply_trade 按实际成交更新。test_position_models.py 的 test_stock_sellable 核对当日买入。商业用途须按许可取得授权。 | A07/A10/B06，绯曜沿用交易批次、预留和公司行为日期，自有函数统一计算成交后快照与可消费批次数量。未迁入上游代码。 |
| QuantConnect/Lean c1c7ef32ed2cbcf65c7b81ad73d7f70bce97a3fb，6550，Apache-2.0 | Common/Data/Consolidators/PeriodCountConsolidatorBase.cs 的 Scan 以交易所本地时钟与工作 bar 终点决定发出，Tests/Common/Data/PeriodCountConsolidatorTests.cs 比对 EndTime；EquityFillModel.cs 按订单及价格时点约束撮合。 | A04/A11，保留本地交易日、原始回执与执行时效。研究收盘结果和执行可行性继续单列。境外交易时段及撮合模型未迁入。 |
| vnpy/vnpy c6e231caf32b7fc97e6459817fff66458cf7e7c4，210，MIT | vnpy/event/engine.py 按事件类型再向通用处理器分发；vnpy/trader/engine.py 注册 tick、成交、账户及持仓缓存处理器；tests/test_event.py 检验重复注册只调用一次。内存队列本身无法提供重启重放。 | A08/B10，保留原生归档和发布者；同一研究账户的失败读取与授权撤回执行不同的状态转换，后者清空私有结果。 |
| freqtrade/freqtrade e0ccc1c9e514cd6fa7720ccc632f1160ae872e3c，776，GPL-3.0 | freqtrade/optimize/analysis/{lookahead,recursive}.py 在相同终点比较截断与完整结果，tests/optimize/test_recursive_analysis.py 有偏与无偏策略对照。plugins/protections/max_drawdown_protection.py 对平仓样本数设门槛，可按权益损益计算。平仓样本不足以估计不能退出的持仓风险。 | A06/A09/B08，沿用原 ema、冷启动及序列化重启诊断；补充 CSV 数值文本同值对照。未复制策略、保护阈值或源码。 |

**补充时点与运行链路。** Qlib 的 LocalPITProvider.period_feature 以查询日对记录日期作右界搜索；日粒度不能分辨同日盘中和盘后披露。DataHandlerLP 分别构建共享、推理与学习数据，SignalRecord 分开记录预测和标签。绯曜 model-experiment.js 对信号日期及标签跨界日期执行清除，并对后发修订再查首次可知时间；fit-market-models.py 只对训练矩阵拟合标准化和回归，对测试矩阵只预测。此入口仍需独立测试窗和前向证据才能认证策略价值。

LEAN 的 Synchronizer 在预热终点补发时间脉冲并抑制无新增数据的重复时间片。vn.py 的 BarGenerator.update_tick 按分钟/小时变化推送上一根，成交量取累计量差并截断负值；跨日、乱序与来源重置仍需交易所时钟及来源合同。Freqtrade StoplossGuard 按已平仓亏损退出、回看期限和方向计数，到阈值后发布带解除时刻的锁。强制涨跌停导致无法成交的持仓不能只看已平仓统计。vn.py 原 tests/test_event.py 的注册去重用例通过本机 Python 直接调用执行，其他上游段落为源码对照。

## 复现、验收与评价

| 分级与入口 | 基线反例 | 修改及验收 | 价值 |
|---|---|---|---|
| P1，kline-factor-engine.js 的 analyzeFactors，经研究页、JSON 导出消费 | 在相同信号后标记冲击日，原样本外集合剔除该收益；缺后续行情的信号也从入组分母消失 | 入组看信号时条件。成熟分子包含后续冲击，未成熟保留分母。合成 11 元信号、8 元收盘仍贡献约 −27.27%；对照训练集相同。双端展示成熟数、入组数和冲击数；新导出带 holdoutPolicy。 | 正向优化，避免回验选择偏差 |
| P1，同一研究页的 /api/research/shortline 归档 | 4 个日期增加到 6 个时，冻结样本外起点从 10/15 移至 10/16；刷新失败时旧值仍在，读取权限被拒时也可能留在视图 | 同一打开页面、账户、标的继续沿用原分界。读取 503 保留原日并标注，401/403 清除私有图表及导出状态。重新打开页形成新研究会话。 | 正向优化，分界和可见权限可复核 |
| P1，kline-synced-history.js 的 sectorAt，经特征和板块摘要消费 | 个股标银行，同日另一板块芯片有 8 个助攻，原实现向银行归入 8 个 | 板块身份匹配才用该收盘档案。缺证保留未知，同板块 8 个仍保留。 | 正向优化，避免跨板块误归因 |
| P1，paper-application-service → paper-account-ledger.transact → 持久快照 | 前日买 400 股、预留 100 股，次日加仓后可卖显示 0。部分卖出后原汇总又会计入预留。 | 同一批次计算用于成交与该次成交后持仓快照。300 可卖、卖 200 后余 100、重读一致，再卖 200 被拒。已有快照保留原时间与指纹。 | 正向优化，批次与账本显示一致 |
| P1，evolution-research-statistics → indicatorPathDiagnostics | 同一 80 根收盘价，数字通过，CSV 数值文本触发“指标重启检查点无效” | OHLCV 验证成功后规范化收盘价，批量、增量、重启、冷启动诊断与数字输入逐项相同。预热基准 26/60/120/250 根，绝对容差 0.001 加相对容差 0.0001；最短通过长度仅适用于被测价格序列。 | 正向优化，恢复支持输入的诊断 |
| P2，已授权归档经 syncedDataset → syncedSeries → labelHistory → 双端 | 每个信号日分别重建可见窗口后，再逐日计算整个窗口，最终仅保留目标行 | 保留市场、分钟、板块、期限、修订和去重输入，只计算窗口中的目标日。见下方性能比较。 | 正向优化，减少同步占用时间 |

**A07 / B06 模拟容量复核（P1）。** RQAlpha 的 bar_matcher.py 在 BarMatcher 的当根成交量限制里扣除已用量。沿绯曜已有 paper:simulate-intents 入口复核，成交量 2000 股、参与率 10%，三套策略各申报 100 股，基线竟能全部成交。独立修复按证券、日期合计本次和原流水的已成交数量，只在成交后扣减。三笔现仅前两笔可成交，重启续算同日新意图继续受限，下一日独立计量。这只证明模拟容量约束有效。该离线模型使用整日成交量作容量假设，无法认证开盘时的真实盘口深度。

**同机性能口径。** Node v24.22.3，单股、200 个合成工作日、一次预热、五次计时，计入完整 syncedSeries，排除导入与网络。基线 3367/3369/3378/3306/3033 毫秒，新版 360/360/342/406/341 毫秒，中位数降低约 89.3%。两版完整 JSON 的 SHA-256 均为 4c2867b67d10c48a3bd9c9433b03af2f9694268623e6a2658e7686278304c1cf。可在两个检出分别执行 `node replay.mjs <检出根目录>`。数据含单一合成标的，手机实机 CPU、内存峰值和全市场吞吐需另测。

**效果统计。** 以上评价限于工程业务结果。选股准确率、漏选率、误报率、机会发现速度及扣费后收益均为证据不足。此次没有注册新的正式策略，待长期评价的策略不因本次修复改变权重。无明显增益、负向优化或存在取舍的判断也须留有同口径对照。

**复核入口。** 在仓库根执行 `npm run check`、`npm test`；专项用例位于 V6_BO/tests 的 kline-native-causal-link、kline-synced-history、kline-learning-view-smoke、paper-account-ledger、evolution-statistics。双端实跑使用 `V6_UI_QA_DIR=<输出目录> node V6_BO/scripts/fayo-kline-learning-browser-check.js`。浏览器数据为隔离 Node 后端和明确的合成行情，真实账户仅由原部署负责人验收。最终版本、实际执行结果与工程包见交付回执。

**恢复与余项。** 此增量没有数据库迁移。原部署软件先保全当前版本、数据卷和账本指纹，再使用原升级/回退流程。回退代码后以旧研究口径标记新旧导出，不重写旧流水或用旧卷覆盖后续交易。含未完成事务的恢复、唯一主实例、飞书实收和正式手机访问仍按[原规程](../../fayo-final-optimization-integration-20261201/UPGRADE_AND_ROLLBACK.md)现场验收。全系统逐模块阅读、全部 30 项功能问题、所有页面/按钮读写、供应链逐依赖许可及五层全链路仍需逐项证据。一次浏览器路由遍历不能关闭这些项目。
