# 绯曜个人日线工作台 · 原股票池接线核对

本次按 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 北京时间 16:43 的范围核对，沿用原池名和原标识。以完整回退版 `f70ee23781e88556096b0f6855b3511302681466` 的 [POOL_DEFS 及其读出逻辑](https://github.com/solviq87-cpu/v6-stock-system/blob/f70ee23781e88556096b0f6855b3511302681466/V6_BO/public/nova/muse-wiring-shell.mjs#L275-L298) 为目录。下表行号对应 [原版 V6_BO/server.js](https://github.com/solviq87-cpu/v6-stock-system/blob/f70ee23781e88556096b0f6855b3511302681466/V6_BO/server.js)。列出原始数据流，方便保留原门槛并区分聚合展示、信号生产和复盘统计。此处未向供应商发起采集。

## 现有接线

个人版的 `/api/selection/daily` 读取经校验的个人日线或 WB122 历史档。复用 `scanUniverseWithRationale`、原策略包、形态、风险及相邻交易日复盘。它只覆盖当前档案。不因命中名称相似，就给旧池记一次运行。以下“未开”均表示精简版未运行该原池的正式生产和通知，不计为零命中。原接口和状态名用于核对来源，不能作为当前可请求接口清单。

| 原名称与标识 | 原生产者和关键输入 | 原消费者 | 个人版状态及缺项 |
|---|---|---|---|
| 系统精选 ranked | rebuildPool 6027，原始行情、日线、换手和资金 | dashboard.rows，缺时读 pool，另存候选观察 | 未开。缺同批报价、资金、全域排名和候选发布凭证 |
| 量化发现 quant | quantPicksScan 16363，名册、原始行情批次、日线、涨停主线 | /api/quant-picks，六条件快照 | 未开。历史形态不代替六条件。缺真实同批排名与行业数据 |
| 竞价引力 auction | auctionResonanceScan 16738，竞价快照、板块和日线 | /api/auction-resonance、竞价复盘 | 未开。缺完整竞价时段及原回执 |
| 盘中动量 intraday | intradayStrongScan 17366，分板块的行情、涨速、资金、名册 | /api/intraday-strong | 未开。历史动量评分不等于盘中动量信号 |
| 一进二 relay-first | scanYiEr 23118，确认首板、封单、成交额、日线、情绪 | yierList、次日核对 | 未开。缺经核实板位和封单 |
| 二进三 relay-second | scanLianbanRelay 23341，二板和三板共用一次扫描 | lianbanList 中 isSecondBoard 为真的投影 | 未开。缺连续板位、梯队及板块证据，不另起重复扫描 |
| 连板接力 relay-next | 同一 scanLianbanRelay，连续性与 ST 过滤、情绪、日线 | lianbanList 全表、接力复盘 | 未开。与上一行共源，保留原单股依据 |
| 异动轨迹 movement | scanAbnormalMove 17122，行情批次、日线修订、时段内逐笔 | abMove 和异动提醒 | 未开。缺有效异动时序 |
| 十四条件 conditions | runFourteenScan 14330，原四池并集，结合竞价、龙虎榜、板块及封板资料 | myrules.items / all | 未开。缺字段的条件不能标为不符合 |
| 重点跟踪 focused | 旧 dashboard.rows 的 focused 视图 | 旧池列表，当前工作台使用本人自选 | 本人名单读写与日线对照已接 `fast-stock-watch`，未恢复盘中确认及推送 |
| 全部命中 matches | v6MatchesSnapshotStore.page 31798，原量化快照分页，另有按策略或收盘范围读取 | /api/v6/matches | 未开。个人列表只汇总本次历史扫描的原理由与风险，不宣称全池覆盖 |
| 趋势轨道 trend | rebuildPool → trendPool 6976，trendPoolCheck、资金或原始量价依据、流通市值及趋势体检 | 趋势观察归档及次日计划候选 | 未开。缺可核资金、流通市值及原报价 |
| 形态前沿 ztpre | scanZtPre 3419，至少 40 根日线及涨停前形态模型 | ztPre、日期观察 | 未开。缺已核定模型与完整日线凭证 |
| 全市场扫描 scan | scanTrendUniverse 3927，至少 25 根日线、learnall、预测基准与提升值 | trendScan、日期观察 | 未开。24 只历史股不能证明市场覆盖，缺有效模型 |
| 稳态上行 steady | scanSteadyUp 4046，结算日线、原涨幅、量价和趋势体检 | steadyUp，原 pushSteadyUp 4165 取复核后前 6 只 | 规则提取至 personal-steady.js，历史与导入返回未判定。缺供应商涨幅、可核流通市值及模型，不发通知 |
| 小阳线 smallyang | rebuildPool → smallYangBoard 6970，原趋势数据、波动、流通市值及银行过滤 | smallyang.items | 未开。条件与稳态上行不同，不合并算法 |
| 蓄势池 pre | scanPreBreakout 23823，板块成分、同期报价、突破和量能 | pre.items | 未开。缺同批成分与量价确认 |
| 补涨链 buzhang | computeBuZhang 24185，板块涨停梯队、可核龙头、成分和报价 | buzhangItems()、次日计划候选 | 未开。缺同日板块角色，不以成交额缺失或并列推断唯一龙头 |
| 涨停图谱 limits | refreshLimitReviewEvidence 22200、refreshSectorsZT 22259，全量涨停复核 | ztReviewPool、收盘复盘 | 未开。缺完整封板记录。与次日计划的 ztPool 用途不同 |
| 洗盘观察 wash | washTrendScan 18652，同批行情、日线、行业及修复形态 | /api/wash-trend、修复研究 | 未开。缺正式原始依据，研究信号不得升格 |
| 封板前哨 preseal | presealAggregate 18084，用首次封板时钟与更早的原竞价和哨兵日志对照 | /api/preseal | 未开。缺原始事件日志，不能靠事后日线还原发现时间 |
| 短线信号 shortline | readShortlineOverview 及 30966 的收盘档案核对，情绪、指数、连续封板池 | /api/shortline | 未开。缺同口径指数和封板池，不恢复独立研究平台 |

## 原次日计划与连续收涨的边界

- 原 `nextPlanUniverse`（14048）依次按代码去重涨停、补涨、大单和趋势。垃圾股及 `capTooSmall`（17965）使用各自的原判断，后者读取流通市值。原始资金要能对回同一报价及交易日，冲突不能拼接。修复研究专用的追加记录不能混入主推或接力。
- `computeNextPlan`（14113）复核日线、证券、板块强度及资金窗口，保留参与计划、风险和失效位。主推的 `minScore=55`、`maxPicks=6` 只约束该通道。高风险接力仅取原涨停来源，`minScore=45`、`maxPicks=4`、`allowLimitUp=true`。原 `nextplan.js` 对涨停收盘保留纪律扣分，主推排除当日涨停。原算法未改。未接通这四类来源前，个人版未生成新次日计划。
- 原 `nextPlanNewsOptions`（14691）与 `prepareRecommendationDelivery`（289）保留新闻及参与条件复核。生成日和适用日分开，类别为 `dated-stock-observation`，`canRecommend=false`。原连续收涨提醒另按主实例、交易日、模型就绪、15:50 后、当天去重和原私密审核执行。离线规则结果不能启动这两条推送。
- 原 `analysis.js` 的 `trendHygiene` 按流通市值 50 亿元判断，缺失时 personal-steady 返回未判定。原 `src/core/close-market-scan.js` 部分路径使用流通市值 40 亿元，仍仅限观察。总市值 50–300 亿为偏好。隔离测试仅改变不参与判定的总市值标签 29、200、500 亿，未改变规则结果。真实总市值 29 亿的同口径证券，流通市值不可能达到 50 亿，不能据此声称在该条规则下真实合格。

## 可复核差异

Node 22 下在 V6_BO 运行 `node tests/personal-steady.test.js`。用同一 WB122 档案比对 `9664a741`。2026-12-24 的 8 条观察变为 9 条，仅新增中芯国际 688981。12-25 仍为 12 条。中芯国际两日未复权前收变化为 +1.7025% 和 +1.7621%，前五日均量口径的量比分别为 0.9387 和 1.0857。补齐原输入后，动量强度 30 分与收盘强度 20 分达原动量单项门槛，综合历史评分两日均由 0 变为 16.45。缺少可核人民币成交额，未通过正式审核。12-28 缺行情，数量仍为 null。没有修改旧断言、权重、原历史记录或真实发送权限。
