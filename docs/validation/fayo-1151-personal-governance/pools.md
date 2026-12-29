# 绯曜个人工作台 · 22 个股票池接线核对

按 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 最新纠偏保留全部选股池、竞价与接力。对照 [原版 POOL_DEFS](https://github.com/solviq87-cpu/v6-stock-system/blob/f70ee23781e88556096b0f6855b3511302681466/V6_BO/public/nova/muse-wiring-shell.mjs#L275-L298)、[原版 server.js](https://github.com/solviq87-cpu/v6-stock-system/blob/f70ee23781e88556096b0f6855b3511302681466/V6_BO/server.js) 与 [上一版接线清单](https://github.com/solviq87-cpu/v6-stock-system/blob/ada0c7532a31377ee269e6aff0d3b3956ac1d458/docs/validation/fayo-1151-personal-governance/pools.md)。表内行号均指原版。当前开发版已接入 22 个读出位置，尚无获准的实时采集、全市场正式命中或私密飞书实发验收。

## 从私有原件到工作台

- 取得本地独占锁的[原调度入口](../../../V6_BO/src/server/personal-daily-route.js)驱动 [personal-pools.js](../../../V6_BO/src/server/personal-pools.js)，启动及输入变化时校验批次。[scan.js](../../../V6_BO/src/selection/scan.js) 在后台读取原件，[engine.js](../../../V6_BO/src/selection/engine.js) 调用各生产者，[publication.js](../../../V6_BO/src/selection/publication.js) 统一核对证券、日期、时钟及信号身份。工作台通过本人会话只读访问 `GET /api/selection/pools`，首页直达竞价共振、三个接力视图和次日计划，策略管理按组列出 22 池。
- [快照读取](../../../V6_BO/src/selection/inputs.js)校验同日 `stocks_snapshot.json`、交易所名册、行业、板块、竞价和哨兵日志。[涨停原件](../../../V6_BO/src/selection/limit-input.js)与[日资金原件](../../../V6_BO/src/selection/fund-input.js)须对应私有回执链和原始回包字节。名册只能证明身份，文件修改时间不能替代源端或接收时钟。日线读取 `.kline_cache`，模型读取原 `learnall.json` 和 `ztpre.json`。当前没有自动取得这些外部原件的授权。
- 只有 `complete` 才发布本池展示范围的数量和真正的零。部分结果、缺数据、过期及留档均为 `count=null`。[留档读取](../../../V6_BO/src/selection/retained.js)核验私有权限、原始日期和记录，支持 `data/closing-card-snapshots.json`、`strategy_cards.json`、`ztPool_snapshot.json`。留档标为 `retained`，沿用原交易日，仅供查阅，不能参与重算、学习或发送。

## 逐池核对

以下“可读”均以原件通过校验为前提。“隔离”指离线规则或文件格式验证，不证明实际市场中选出了股票。

| 原名称与标识 | 原生产者及当前路径 | 可复核的范围和缺口 |
|---|---|---|
| 系统精选 ranked | rebuildPool 6027 → ranked-score.js | 同批报价、前复权日线、换手、资金及八字审核。缺名册或覆盖时标缺口。旧 dashboard.rows 可回看 |
| 量化发现 quant | quantPicksScan 16363 → ranked-quant.js | 原六条件前 20，行业主线需同日排名和涨停证据。已隔离核对第五条件 |
| 竞价引力 auction | auctionResonanceScan 16738 → auction.js | 可读当日竞价原件，区分指示价与 9:25 撮合。旧摘要缺逐笔和完整开盘范围，不能补作撤单确认 |
| 盘中动量 intraday | intradayStrongScan 17366 → auction-intraday.js | 连续交易时段核对量价、涨速、资金和流通盘。隔离验证换批和过期，缺获准实时行情 |
| 一进二 relay-first | scanYiEr 23118 → relay-producers.js | 收盘首板、首次封板、封单、换手、可比日线、主线角色和市场情绪。原排序门 55，最多 8 只 |
| 二进三 relay-second | scanLianbanRelay 23341 → relay.js | 取连板接力原榜中二板行，沿用同一 signalId 和榜内次序，不另排六只 |
| 连板接力 relay-next | scanLianbanRelay 23341 → relay-producers.js | 二板和三板同排，原排序门 55，最多 6 只。连续性、风险、封单和主线缺项须披露。三项接力均支持原卡回看 |
| 异动轨迹 movement | scanAbnormalMove 17122 → auction-intraday.js | 核对三交易日涨幅。用四根收盘价，或以同期盘中报价作终点，拒绝错股、跨日及未来值 |
| 十四条件 conditions | runFourteenScan 14330 → conditions.js | 四池并集、至少 60 根日线、板块、竞价、龙虎榜。原件不齐保留未判定，缺完整四池、分时及席位数据 |
| 重点跟踪 focused | 原 dashboard.rows.focused → engine.js | 同一精选榜按 focused 筛出。个人自选另由 fast-stock-watch 持久化，手动跟踪不产生选股信号 |
| 全部命中 matches | v6MatchesSnapshotStore.page 31798 → ranked-quant.js | 同次六条件扫描的全部去重命中，保留前 20 以外的结果。缺完整覆盖时不发布总数 |
| 趋势轨道 trend | trendPool 6976 → ranked-trend.js | 与精选共用输入，复用 trendPoolCheck、资金或量价、趋势体检和流通市值。可读核实过的日资金窗口 |
| 形态前沿 ztpre | scanZtPre 3419 → daily-models.js | 至少 40 根结算日线和同期形态库。隔离比对 ZP.predict，缺模型或全域证据不报完整 |
| 全市场扫描 scan | scanTrendUniverse 3927 → daily-models.js | 至少 25 根结算日线、流通市值、learnall 基准和提升值。尚缺全市场日线覆盖凭证 |
| 稳态上行 steady | scanSteadyUp 4046 → personal-steady.js | 原连续收涨、涨幅、均线、量能及趋势体检。缺正式日线覆盖和模型就绪证明，未放行通知 |
| 小阳线 smallyang | smallYangBoard 6970 → ranked-trend.js | 同批趋势输入，独立保留连阳、振幅、流通盘及银行过滤。隔离验证与稳态上行分开 |
| 蓄势池 pre | scanPreBreakout 23823 → boards.js | 需同期成分、板块热度、日线和突破量能。stockBoards.json 反查仅为旧缓存，不能确认当次成分 |
| 补涨链 buzhang | computeBuZhang 24185 → boards.js | 需当日板块梯队、唯一龙头、成分和原始报价。隔离验证扩散分，缺有效成分回执不能报零 |
| 涨停图谱 limits | refreshLimitReviewEvidence 22200、refreshSectorsZT 22259 → limit-input.js、relay.js | 可按东财回包复核交易日、总数、唯一成员和接收时刻。供应商范围不等于全市场，旧图谱只供复核 |
| 洗盘观察 wash | washTrendScan 18652 → wash.js | 量价、修复形态、新闻审核及实时资金流水共同核对。日资金档不能填充实时 flowByCode，当前只有隔离深度判断 |
| 封板前哨 preseal | presealAggregate 18084 → preseal.js | 可读竞价和哨兵原日志，仅把严格早于首次封板的有效事件计入提前发现。只覆盖留存事件 |
| 短线信号 shortline | readShortlineOverview 15655、30966 → shortline.js | 原函数可核前后两日同范围封板池及上证指数 21 个交易日。原盘中同花顺与指数配对只驻内存，且缺同批精选回执。当前只能回看已核短线卡 |

## 风控与验证边界

- [次日计划](../../../V6_BO/src/selection/plans.js)沿用 nextPlanUniverse 14048 和 computeNextPlan 14113，按涨停、补涨、大单、趋势去重。主推 55 分起最多 6 只，高风险接力只取涨停来源，45 分起最多 4 只。涨停池日期事实须与独立收盘报价一一匹配。四池或资金不全会列明缺项。生成日与适用日分开，日期观察不获得即时推荐权。
- 总市值 50–300 亿元仅为偏好。29、200、500 亿元的隔离检查只改变总市值标签。trendHygiene 的 50 亿元流通市值条件、capTooSmall 17965 及原部分收盘筛选的 40 亿元流通市值条件分别保留。
- 22 池均无直接发送权。仅完整稳态上行原件可进入[隔离通知复核](../../../V6_BO/src/server/personal-delivery.js)，还需原模型、15:50 后时段、本人绑定、主实例、资讯及风险、额度、去重等校验。原 pushSteadyUp 4165 最多取前六。当前未向飞书实发，未验证手机送达。
- 在 V6_BO 用 Node 22 运行 `node --test tests/personal-{pools,inputs,limit-input,ranked,auction,relay,extra-factors,plans,retained,coverage,news}.test.js tests/personal-pools-ui.test.mjs` 可核对目录、隔离输入、原排序和工作台投影。WB122 与个人文件仍经 `/api/selection/daily` 单独回看。[原交接记录](https://github.com/solviq87-cpu/v6-stock-system/blob/9664a7410882b9b144330324c15062ec12ba8853/docs/validation/fayo-1151-personal-handoff-20261229/REMAINING.txt)中 12 月 24 日 8 条观察在补齐价格与量比后为 9 条，新增 688981，12 月 25 日仍为 12 条，28 日缺数据。差异由 `tests/personal-steady.test.js` 单独复核，均不计入正式命中。
