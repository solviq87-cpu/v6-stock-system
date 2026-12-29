# FAYO | 真实行情接入与实测决策表（2026-12-29）
候选基线：bc27f41915c0f505ea23e495727110668c99cb18；正式台账仍以 Issue #168 为准。本轮只核官方文档与历史证据，未请求新的行情、未启新源、未付费。代码公开不等于行情可持续免费或授权。本表是实测与补丁的配套清单，不是已经接通宣告。

## 首选/有权限才试
|来源|能力/字段及时间|免费规模/许可|本轮决定|
|---|---|---|---|
|同花顺官方 Financial-API|GET /api/a-share/prices/snapshot，thscodes 或 limit/offset，X-api-key；thscode、last_price、price_change_ratio_pct、volume(股)、turnover(CNY)、OHLC/昨收。历史单股日K，批接口日/周/月。快照 timestamp 是整批最新上游时点，竞价 timestamp 是组包时间；无逐股源时，不证明15秒。不提供分钟K。|账户实际授权和剩余额度待核；5584股按100/批×24轮需1344请求/日（不含重试）；不能假定免费够用。|复用 hithink-candidate.js 及既有预算守卫。历史两股票真实 HTTP200/code0，仅证明此前访问。当前执行云 HITHINK_FINANCE_API_KEY 存在性=no。仅获授权、有效安全凭据且预算确认后小样本。可作标明时间口径的基础观察候选/历史日K，不当实时信号。|
|富途 OpenD|官方 get_market_snapshot，400代码/批，逐股 update_time（北京时间），last_price/prev_close_price/volume/turnover；subscribe(QUOTE, RT_DATA, K_1M/K_5M/K_15M/K_30M/K_60M)+get_cur_kline。time_key为K线窗口，不得当源端生成时间。|官方境内认证客户A股LV1免费、国际客户不支持；登录IP区分，禁止代理绕过。快照60次/30秒；基础100订阅与100/7日历史K额度按股票×类型计。5584股理论14批/轮，北交所、实际覆盖及终端权限未证。|只核已有合规OpenD登录和权限，如满足优先验证2股，未授权不调用、不注册付费。|
|券商 MiniQMT/xtdata|subscribe_whole_quote、get_full_tick，逐股time/lastPrice/volume/amount；get_market_data_ex，分钟分时取决于本地历史、订阅及版本；新版 snapshotindex 可含涨速。|券商客户端权限决定；未证用户已有免费授权。|复用合法现有券商终端，仅行情模块。核版本、原生涨速定义与单位后再用，不触交易模块。|
|通达信官方 TdxQuant|本地 tqcenter，官方6秒回调示例（≤100股），有定时全市场1分钟示例。|需登录且支持TQ客户端；原始逐股源时仍待证。普通Level2分钟线非交易时下载对齐，专业L2才有盘中；服务端 TdxAiData 付费。|如已有合法终端授权再试；不额外购L2或订阅。|

官方原件：
- 同花顺 [接口](https://github.com/Hithink-Tech-Org/Financial-API/blob/main/docs/api/a-share/prices.md) [总说明](https://github.com/Hithink-Tech-Org/Financial-API/blob/main/README.md)
- 富途 [权限](https://openapi.futunn.com/futu-api-doc/intro/authority.html) [快照](https://openapi.futunn.com/futu-api-doc/quote/get-market-snapshot.html) [分钟K](https://openapi.futunn.com/futu-api-doc/quote/get-kl.html) [订阅](https://openapi.futunn.com/futu-api-doc/quote/sub.html)
- MiniQMT [行情API](https://dict.thinktrader.net/nativeApi/xtdata.html) [下载/版本](https://dict.thinktrader.net/nativeApi/download_xtquant.html)
- 通达信 [TQ文档](https://help.tdx.com.cn/quant/) [订阅示例](https://help.tdx.com.cn/quant/docs/markdown/gzh0122inweixinwenz/gzh20260302wzlz.html) [分钟权限](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1ctuhthaq5qmg/mindoc-1h10g60jt68sc.html)

## 已知路径与候选限制
- 腾讯/东方财富/新浪既有适配器均 permission-pending。腾讯旧 qt、mkline/分时，新浪旧 hq 与 CN_MarketData scale=5/15/30/60，东财 clist f124/f22 等字段须分别核明授权及原始时钟。历史HTTP200不是今日授权和可用性；东财历史502不可反复尝试，禁止绕过限制。[东财条款](https://about.eastmoney.com/home/protocol) [Choice协议](https://choice.eastmoney.com/html/userprotocol/userprotocol.html) [新浪公开页面说明](https://finance.sina.com.cn/roll/2021-05-12/doc-ikmxzfmm2033220.shtml)。
- BaoStock: 原目录 enabled-private-research；真实盘后历史 5/15/30/60 分钟及日K，指数不提供分钟，字段日期/时间/OHLC/量/额。12月29日既有登录错误10002007，未发行情；不作为盘中解法。[官方文档](https://www.baostock.com/mainContent?file=stockKData.md)。Tushare 分时需单独权限/试用、盘后更新，[文档](https://tushare.pro/document/2?doc_id=234)。AKShare MIT代码但数据学术用途限制，不是新独立数据授权，[声明](https://github.com/akfamily/akshare/blob/main/docs/special.md)。Pytdx已归档，不代表通达信行情授权，[通达信协议](https://www.tdx.com.cn/about/yhxy/index.html?tabindex=1)。
- 新 KLineAPI：100次/日、10次/分、50股/批，最多5000股/日，不足5584；quote.time只有时分秒、外层timestamp组包；免费历史5/15/30/60，实时K收费；分时/竞价文档与价格表许可矛盾，从严待核。[接口](https://klineapi.com/docs) [价格](https://klineapi.com/pricing)。
- TickFlow 免费Key 10次/min、5股/次，无池查询，分钟和WS收费；匿名免费仅盘后日线。[价格](https://tickflow.org/pricing/)。
- ashareapi 匿名5分钟缓存，自动化2次/min、5股/批、2000条/日（文档口径冲突从严），时间仅日期，分时/分钟收费。[报价](https://ashareapi.com/docs/endpoints/quote/) [K线](https://ashareapi.com/docs/endpoints/kline/)。
- AllTick旧交接Free最多5股、10秒/REST、1000次日、单WS且时钟单位待核，不能覆盖22只；EasyTick DNS失败、TickDB试用/收费，DataBull100次/日但未证来源和权利。AlphaFeed宣传约3秒，少量免费体验，全市场Starter+付费，准确额度与源时未证。[官网](https://alphafeed.org/) [价格](https://alphafeed.org/pricing/)；掘金量化仍未证外接与私密展示权，[数据说明](https://emt.18.cn/api/quant-help/data/book.pdf)。
- 交易所公开名册适合证券身份，实时网关需要会员/许可，名册不替代实时报价。[上交所规则](https://www.sse.com.cn/lawandrules/sselawsrules2025/trade/universal/c/c_20260424_10816492.shtml) [深交所技术服务](https://www.szse.cn/www/marketServices/technicalservice/notice/t20221025_596800.html)。

## 12月30日单一采集验证
1. 原私有工作目录、唯一采集者和同日锁，核另一账号实际状态；不能跨账号证明互斥则只读已有证据、不补位。不调用未授权、重复、付费、失效来源，不把任何密钥或原始私人凭据提交仓库。
2. 真实已授权来源先2股（600519.SH和000001.SZ）一次小样本，记录响应、业务码、代码/市场/日、字段与单位、原始来源时间和接收时间、脱敏摘要和实际额度。仅预算允许再做最少轮次，记录真实收到间隔和源时变化，重复相同源时不是更新。
3. 全市场基础每10分钟分批；重点股调度目标5秒、正常≤10秒；即时信号逐股原始源龄≤15秒。HTTP200、接收时间、批次timestamp或定时器不证明逐股源龄。完整全市场覆盖/额度需单独证据，2股不能外推。
4. 分时与5/15/30/60分钟只接已闭合、同股同交易时段的真实原始bar；午休不能拼合，缺档不造。连续报价自算涨速只在真实同股源端时钟且同交易时段的样本上、明确窗口与计算口径，沿用现有研究模块，不冒充原生、不改变正式策略。
5. 同一脱敏证据供主工程与B线复用。真实行情未证即保留不就绪，基础、历史、独立研究、实时信号分离；不因外部不可用而阻挡已独立验证的功能，不降低原门禁。
