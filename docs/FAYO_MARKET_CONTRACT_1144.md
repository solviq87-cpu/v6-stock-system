# 绯曜 FAYO 行情与技术分析接口交接给 Muse

适用基线为 dev 上的 [#1144](https://github.com/solviq87-cpu/v6-stock-system/pull/1144)（89e8ed0）。末节的分批回执属于后续增量，旧服务可能没有。本文用于设计交接，未切换正式入口。生产版本须由运行身份实测确认。

## 一次读取，一份行情

所有接口复用当前登录身份和原权限。以下为 GET 读取。普通刷新不调用强制扫描、归档、采集、训练、交易或通知。按股票六位字符串代码保留前导零，用交易日、原始时点、价格口径、周期、来源校验身份。账户或角色切换后清理对应读缓存。行情只在同一业务请求中共享，不为各卡片另拉源站。

|入口与参数|读取位置|使用边界|
|---|---|---|
|/api/state|dashboard.rows[].currentQuote|候选行自身仍是入选证据。当前报价可空，勿把行顶层价格拼入当前报价。|
|/api/analyze?code=600000|currentQuote 和同源顶层测量字段|有报价但没有日线时看 historyStatus、historyReason。仅有日线时，priceSource=daily-bar，priceAsOf 为分析日，quoteAt、量比、技术位可以为空。|
|/api/kline?code=600000&period=day&n=120|rows[]、period、levels、levelReason、volumeMAUnit、priceBasis|day、month、year。n 上限 240。向前翻页传 end=YYYYMMDD，不含游标日。仅无游标日线可附 currentQuote，分钟线为另一套既有返回。|
|/api/kline-marks?code=600000&date=20261217|focusBar、focus、levels、levelReason、priceBasis、asOf|选定日期只读截至该日窗口。无 date 才可附 currentQuote。尊重 canSeePaper。选定日没有数据时不可悄悄改选最近一天。|
|/api/quant-picks?board=all&max=50|items[]、scanCoverage、completeForScope；符合条件的行有 currentCardObservation.quote|board 可取 all、main、gem，max 上限 50。选股原行冻结。当前观察另带 publishedAt、snapshotVersion。保留快照或受限响应可无当前观察。|
|/api/v6/matches?limit=50|items[]、totalScanned、totalStocks、scanCoverage、hasMore、nextCursor|量化六条件的原扫描快照。limit 为 1 至 100，后页传原 nextCursor 作为 cursor。快照变化时重读首页。与六形态分开统计。|

先查 HTTP、权限、业务 ok/error/status，再查股票、日期、来源、字段和可用性。空数组不能证明扫描完成。缺权限、未计算、缺数据、过期、读失败均保留原原因。接口没有证据的地方标明缺哪一项。只在存在有效分母、完成范围且返回明确零值时显示该范围零命中。

## 原始时点与缺失

- quoteAt 为原始报价 epoch 毫秒，receivedAt 为接收毫秒。tradeDate 是北京时间交易日 YYYY-MM-DD。quoteSource 指行情源。publishedAt、asOf、文件修改时间和浏览器收到响应的时间都不能替代 quoteAt。
- 只有价格有效、同交易日、来源可核、没有冲突或撤回、quoteAt ≤ receivedAt ≤ 当前时间，且距离 quoteAt 不超过 15,000 毫秒的报价才可能进入即时窗口。遵循服务返回的 quoteStatus、missingReason、quoteMissingReason 和权限否决。recent-unverified 仅表示近期公开报价，不代表多源认证，也不赋予交易或通知权限。
- 正常休市展示带明确日期和来源的有效收盘或复盘记录。盘中旧记录仅标原观察时点。冻结选股价、证据时间、通知价格、历史快照与当前行情分栏，不互相写回。
- 切股、切周期或切历史日期时淘汰旧请求。相同代码的旧 quoteAt 整组拒收。同时间数值冲突时标出冲突并回读权威快照。更新时同步替换价格、量额、换手、量比、技术位和时点。新快照中的 null 不沿用上一份字段。搜索与从池进入均读同一个详情接口。

## 字段与单位

|字段|口径|
|---|---|
|price、preClose、open、high、low、change|人民币元。pct、turnover、distancePct 为百分数数值，直接后缀 %。floatCap、mktcap 按人民币元。|
|volume、volumeUnit|保留来源数值与单位。股/share/shares 为 1 股，手/lots 为 100 股，万股为 10,000 股，万手为 1,000,000 股，亿股为 100,000,000 股。不得按数值大小猜单位。|
|volumeShares、volumeLots|优先用标准股数。手数为股数除以 100。万手显示为股数除以一百万。volumeUnitConflict 或单位未知时不自行换算。实报零保留，缺失为 null。|
|amount、amountUnit、amountMethod、amountYuan|真实成交额取 amountYuan。只承认 CNY 且 reported 的有效值。估算金额不能替代实报金额。|
|volumeStats.avgVolume5 / avgVolume10 / avgVolume20|股。以报价日前连续、有效、已完成的 5 / 10 / 20 个交易日为窗口。historyThrough、historyReceivedAt、historySource 说明依据。|
|volumeStats.tradingMinutes|原时点上午 09:30 至 11:30 和下午 13:00 至 15:00 已交易分钟之和，含秒折算。午休停在 120，全天最多 240。|
|volumeStats.observedRatio|原时点累计股数 ÷（前五完整日平均股数 × 已交易分钟 ÷ 240）。只描述原时点。|
|volumeStats.liveVolumeRatio|仅当前有效的盘中量比。实时组件使用本字段。过期、未开盘、停牌、历史不足、分母无效时不得补 0 或 1。|
|volumeStats.dayVolumeMultiple、averageVolume5To20|前者为全天累计股数 ÷ 前五日均量，后者为前五日均量 ÷ 前二十日均量。|
|volumeStats.amountMultiple、turnoverMultiple|当期金额或换手率分别除以前五日相应均值，未按盘中分钟折算。原选股 turnoverRatio 保持其原规则含义。|
|volumeStats.status、reason、volumeChange、priceChange|intraday、close、stale、unavailable。按后端给出的放量/缩量/持平和上涨/下跌/平盘说明。volRatio、volumeRatio 为兼容字段，可含收盘倍数。不得用策略内部同名因子替代实时量比。|

## K 线与支撑压力

每根柱读 date、volumeShares、amountYuan、volumeMA5、volumeMA10、volumeMA20、periodComplete、sessionCount、volumeReason。均量线单位为股，窗口包括当前柱，与报价的前五个完整日均量不同。月、年先按真实交易日聚合再分页。缺一日成交量、缺日或周期起点截断时保留缺口。当前周期未完成须标注。十字线读所选柱，不套用今天的报价。

技术位复用 analysis.js 的 computeLevels 技术证据分支。现价为未复权，历史为前复权 qfq，最近完整日收盘与昨收差的绝对值须小于 0.005 元。至少需要 25 个有效的已完成周期。依据包括有效摆动高低点、重复测试平台、区间边界及均线，有可用量证据时附 volumeVsPrior5。历史缺少当时可验证的价格快照时保留 levelReason，不用事后复权序列补证。

- levels.s1、s2、r1、r2 是两档支撑和两档压力。supports[] 与 resistances[] 逐档给出 price、distancePct、status、reasons[]，reference 与 throughDay 指出参考价和证据截止日。
- 距离为（价位 ÷ 现价 − 1）× 100，保留正负号。突破或跌破优先判定，其次看距离绝对值是否不超过 0.5%。按原 status 显示。缺档可单独为空，读取 levelReason 或 levels.reason。
- 默认只突出最近一级。其余按需展开。切换周期后只采用同周期返回值。levels.stop、t1、t2 是风险和目标信息，不能作为技术位或据此倒算压力。

## 等待 UI 正式交接的遗留项

|现象|交接后回归动作|
|---|---|
|旧 regStock 乱序覆盖与 currentQuote 只换价格|同股新响应先到、旧响应后到，检查整组行情不回退。快速切股后验证选中代码与时点。|
|旧聚合将缺失成交量当零|用实报零、单位冲突、缺一交易日、截断月份分别检查量柱和均量线。|
|旧卡片将 stop / t1 当作技术位|仅有止损目标且无技术位时不画线。核实四档各自状态、距离与形成依据。|
|搜索和入池字段不一致|相同股票和时点比较两种入口的 currentQuote，并确认历史证据未被覆盖。|

## 分批采集回执与异动观察

后续版本在原 /api/state 可选返回 marketAcquisition。只在当前发布版本和日期匹配时使用。核对 snapshotVersion、startedAt、publishedAt、firstReceivedAt、lastReceivedAt 与 batches。listings 非空才有同日名册 expected、covered、missing。覆盖代码不表示每个价格均有效。

- distinct = assessedInBatches + notAssessed。assessedInBatches = excluded + insufficient + completed。前置排除是业务判断。patterns[] 分别给版本、checked、hits、excluded、insufficient。matchedStocks 按代码去重，matchedChecks 按形态次数计。未完成时不得把局部零次解释为全市场零命中。
- withinWindowAtPublication、staleAtPublication、unknownAtPublication 为发布时重查，和盘中每批原时点的判断分开。另看 duplicateCodes 和 errors。分批统计仅作回执，fullMarketCertified、canNotify、canTrade 恒为 false。
- movement 是分批三日异动观察，保留 candidates、evaluated、hits、missingByReason。GET /api/abnormal-move?max=100 另取当前仍有效的结果。scanCoverage.intradayEndpoints 区分原末日错位和盘中缓存过期，endpointExcluded 解释未采用原因。
- 若 historyEvidence.endBasis 为 intraday-quote，读 endPrice、endQuoteAt、endSource、expiresAt 和 historyThrough。endClose 为空，禁止画成日收盘。仅连续竞价内有效，到期重读。daily-bar 路径按原日线证据展示。不能把分批累计命中与当前池相加。

收盘核对只用于排除冲突，不延长实时有效期。scanCoverage.missingByReason 中 closingBasisConflict 表示前收或除权口径不符，closingPriceConflict 表示同日收盘价不一致，closingVolumeConflict 表示日线接收不早于收盘报价且累计成交量少了至少一手。三项均包含在 missingHistory 和 failedWithinMissing 内，不重复累加。无可比的收盘报价不能据此宣称多源一致。异动 GET 仅编辑者可直接读取，locked 不能解释成空池。

第 08 池读 /api/state 的 abMove.items，移动速览读 /api/mobile-digest 的 abMove.top（前五）。同版本已完成的扫描可在 validThrough 内复用。status=stale 时 count 为空，previousObservation 是原观察记录。不要将历史条目或手机截取的前五条当作当前全量。

第 19 池中 src=derive 表示按原快照补出的封板事实。limitUpCount、streak 为空时读 streakMissingReason，不能按首板归类。missingHistory、shortHistory 分别表示缺日线和窗口不足，wrongSession、sessionGap 表示前序交易日不匹配或中间有缺口。previousCloseMismatch 是昨收口径冲突。另有 unverifiedQuote、historyBasis、unverifiedHistory、missingDailyInput、readFailed。可确认时 streakEvidence 给出前序日线源 source、接收时点 receivedAt、末日 through、中断日 breakDay 和当日快照 quoteAt、quoteSource。第 05、06、07 池按原生产者的独立入选结果读取，不能把板位确认当成策略命中。

封单额 sealAmount 使用元，封单额与成交额之比 sealRatio 使用比例，封单额与流通市值之比 sealStrength 使用百分数。breakCount 是开板次数。缺失值为空，只有明确 0 次才支持未开板结论。板块为“未知”时不得当作同题材、板块联动或主线。

## 原卡片请求约束

- C20 的 /api/reference-strategy-research 需要带明确历史输入的 POST。C26 的 /api/research/decision-pipeline 和 /api/research/sector-capture-relations 也只接收 POST。正式接入时从被动 GET 列表移除这三个错误调用。计算或采集只在原授权的明确操作后发起，保留待计算或缺档状态。
- C24、C26、C28、C40 需要当前股票上下文。交接后入口先传股票和所需交易日，再读取研究或风险证据，切股取消旧结果。C27 与 C28 的账户读取分别为 action=read 和 risk-evidence-status，不能替换为委托或导入动作。
- C17 需要同日有时点的板块记录，C34 的 /api/source 需要明确的允许文件参数与编辑权限，C39 需要可核验的历史存储。均不能在缺少依据时将“未取得”展示成“没有记录”。

对应实现位于 V6_BO/server.js、analysis.js、src/core/stock-measurements.js、quote-observation-view.js、dashboard-view.js、v6-matches-snapshot.js 和 market-batch-evidence.js。接口门禁、原策略参数、生产授权保持原样。
