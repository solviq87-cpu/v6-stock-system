# 行情源挖掘第3轮-海外A股源路 20261219

公开文档核实，未注册/未付费/未绕限制/未抓取受限页面。承接前轮已查 Yahoo/Stooq/TwelveData/AlphaVantage/Finnhub/Polygon/EODHD/Tiingo 延时额度不足，本轮补未覆盖 13 家。

## 结论先行

**无一家可作绯曜 FAYO 免费批量 A 股实时/延时报价源，不新增主备链路。**

- 需求基线：全市场约 5,582 只 10 分钟一轮、重点股 5–10 秒、决策 15 秒新鲜报价。海外免费层要么无数据 API（TradingView/Investing/MarketWatch/FT），要么企业终端授权（Bloomberg/Reuters-LSEG），要么免费额度差 2–4 个数量级且仅日终 EOD（FMP 250 次/日、Marketstack 100 次/月、SimFin 美股为主），要么只有指数/成分参考而无个股报价（HKEX 互联互通名单、SGX A50 期货、MSCI/FTSE 指数）。
- 唯一增量价值是**参考校验层**，不是报价层：① HKEX 沪深股通合资格/仅卖名单+北向额度余额（公开网页，1 分钟刷新）可作北向资格与额度状态校验；② SGX FTSE China A50 期货延时价可作离岸情绪/夜盘方向参考（单指数，非成分股报价）；③ MSCI/FTSE factsheet 前十大权重与成分名单可作指数纳入校验。三者均不得冒充个股实时报价、不得进信号触发。
- 授权红线一致：网页可见 ≠ 可程序化采集。TradingView/Investing/MarketWatch 条款均限展示/个人使用并禁止自动抽取；Bloomberg 桌面 API、LSEG Workspace 数据均绑命名用户、服务器/再分发须另购企业授权。非官方同名 API（如 tradingviewapi.com 一类第三方站）非 TradingView 官方产品，不采用、不注册。
- 维持前轮主备定版不变：全市场腾讯批量+新浪校验、重点腾讯五档分时+富途/MyQuant 待验、东财异动/主力补充。海外源仅在盘后做日线交叉校验的候选仍是前轮已评的 EOD 类，本轮 13 家无一优于其额度。

## 矩阵（增量）

| 源 | A股覆盖 | 实时/延时 | 免费额度 | 批量能力 | 授权 | 判定 |
|---|---|---|---|---|---|---|
| TradingView | SSE/SZSE 图表展示有 | 股票延时（widget）；实时须按交易所付费订阅 | 无数据 API；MCP 付费计划 10–500 次/日，免费版无 | 无官方批量接口；CSV 导出付费计划 | 条款限展示、禁自动交易/抓取；widget 免费带品牌 | ❌ 无 API，展示源 |
| Investing.com | A股页面展示有 | 延时/指示性价，非交易所认证 | 无公开 API；免费 widget | 无 | 官方明示因数据商合同不提供公开 API；条款禁自动抽取/存储/再分发 | ❌ 无 API |
| MarketWatch | 以美股/ADR 为主，A股个股覆盖弱 | 网页报价 | 无开发者 API | 无 | Dow Jones 企业新闻授权另售；robots 明示自动采集须书面许可 | ❌ 无 API |
| Financial Times markets | 全球股票延时页 | 至少延时 15 分钟/EOD | 注册免费看页；订阅为编辑内容 | 无 API | 订阅个人阅读，非数据授权 | ❌ 无 API |
| Bloomberg | 全球含 A股（终端内） | 实时（按交易所授权） | 无免费层 | BLPAPI 桌面绑终端；SAPI/B-PIPE/Data License 企业批量 | 终端约 US$24k–32k/年/席（第三方估计，官方不公开价）；服务器/展示须企业协议 | ❌ 企业价，零免费 |
| Reuters / LSEG | 全球含 A股，190+ 交易所 | 实时/延时按 entitlement 计费 | 无免费层（学术版除外） | RDP/Workspace API，企业授权后 | Workspace 报价制，全席位约 US$22k/年（第三方估计）；数据权益按资产/地域/实时拆分计费 | ❌ 企业价，零免费 |
| Nasdaq Data Link / Quandl | 无 A股实时产品；免费集已大幅收缩 | 以 EOD/历史/另类数据为主，无实时报价流 | 免费 key 50,000 次/日，但免费数据集约仅 1 个在架（2026-09 核查）；WIKI 股价集 2018-03 停更 | API 批量技术上可，内容上无 A股 | Premium 按数据集单独授权报价 | ❌ 有额度无 A股内容 |
| FMP | 全球在最高档；免费层以美股为主 | 免费 EOD；实时主要美股 | Basic 250 次/日、500MB/30日、多数接口仅约 87 个指定代码、5 年历史 | 250 次/日连一轮全市场（5,582 只）零头都不够；全球覆盖须 Ultimate US$99/月（年付）–139/月 | 个人使用；展示/再分发须另签 Data Display 协议 | ❌ 额度+覆盖双不足 |
| Marketstack | 70+ 交易所 EOD；上交所/深交所是否在列公开页未逐一确认 | 免费 EOD；盘中仅美股 IEX；非美全 EOD | 100 次/月、1 年历史、非商用 | 100 次/月为演示级；付费 10k 次/月起 US$9.99/月 | 免费非商用；商用自付费档起 | ❌ 额度差 3 个数量级 |
| SimFin | 约 5,000 美股；中国数据集仅约 5 家（在美上市中概） | 日收盘价+基本面，无盘中 | 免费 2 次/秒、基本面约 5–7 年、bulk 延时约 12 个月 | 批量 CSV 有，但无 A股 | 免费/Basic 非商用个人研究，禁再分发 | ❌ 无 A股覆盖 |
| HKEX 港交所 | 沪深股通合资格 A股约 1,356（沪）+1,531（深，2024-03 口径）+ETF，非全市场；不含 B股/风险警示，创业板/科创板仅机构专业投资者 | OMD-CC 北向 1 档行情仅限已登记 CCEP/ASP 直连；公众网页为额度余额 1 分钟刷新 | 合资格/仅卖名单、额度余额网页公开；OMD-CC 两套连接对 CCEP 免费、ASP 一套免费+一次性费，均须签协议 | 名单可整表取；报价批量不对公众开放 | 港股行情牌照费高（延时再分发 HK$15,000/季起、实时再分发 HK$51,000/季起，证券市场费表）；非显示用途另计 | ⚠️ 仅名单/额度校验 |
| SGX 新交所 | FTSE China A50 期货（50 只大盘 A股指数），非个股 | Data Source API 延时至少 10 分钟 Level 1、每分钟更新；实时直连另授权 | 无公开免费额度，须邮件 data@sgx.com 申请 token/授权 | 单指数合约，无成分批量 | 授权订阅制；实时 feed 按展示/非显示/再分发计费 | ⚠️ 仅离岸情绪参考 |
| MSCI / FTSE Russell | MSCI 中国/新兴市场含 A股（纳入因子约 20%）、FTSE 含 A股（约 25%），均为子集 | 指数点位/成分经授权 API（MSCI Index API 含实时指数/成分）；公众 factsheet 为月度 | factsheet/前十大权重/部分成分名单网页公开；API 无免费层 | 成分权重批量须授权；公开名单无价格 | 指数数据须 LSEG/MSCI 许可，禁再分发/建衍生指数 | ⚠️ 仅成分/权重校验 |

## 逐家要点

### 无数据 API 的展示站（4 家）
- TradingView：官方帮助中心明示“We don't have an API that gives access to data as of now”，REST API 仅供券商接入；免费 widget 股票数据延时、带品牌；图表库须自备数据源。付费计划（Essential US$12.95/月年付起）买的是图表功能与 MCP 调用次数，不是批量数据授权。
- Investing.com：官方支持页明示因数据提供商合同不提供公开 API，仅免费 webmaster widget，特殊需求邮件 tools@investing.com 报价；条款禁止以任何目的自动抽取。
- MarketWatch：无官方开发者 API，Dow Jones 仅向企业客户授权新闻 feed；robots 明示自动采集须 Dow Jones 书面许可。
- FT markets：延时至少 15 分钟的读者向行情页，无 API；FT 订阅是新闻编辑订阅，不含数据再利用权。
- 共同点：抓取这四家 = 违反条款+反爬对抗+延时不可控，三重不合格，不做。

### 企业终端（2 家）
- Bloomberg BLPAPI 分桌面（绑终端登录、单用户桌面用途）、SAPI、B-PIPE、Data License 四层；官方不公开价格，第三方估计终端约 US$2,000–2,700/月。即使有终端，桌面 API 数据也不得上服务器供系统/他人使用。
- Reuters 现为 LSEG Data & Analytics，Eikon 已于 2025-06-30 退役、由 Workspace 接替；报价制、无公开价目，权益按资产类别/地域/实时与否拆分。Reuters 新闻 feed 与行情权益分开授权。
- 两家覆盖与质量无疑义，纯粹是零新增费用红线下不可达；不询价、不试用注册。

### 有 API 但额度/覆盖不足（4 家）
- Nasdaq Data Link：限额本身宽松（免费 key 300 次/10 秒、50,000 次/日），但免费内容已空心化，A股报价不在免费集，Premium 按数据集报价。属于“管道在、A股水不在”。
- FMP：免费 250 次/日 EOD 且代码受限；Starter 美股、Premium 加英加、Ultimate 才全球。按一股一次算，全市场一轮需 5,582 次 ≈ 免费层 22 天额度；且免费无实时。
- Marketstack：免费 100 次/月 EOD 非商用；盘中仅美股 IEX 单一交易所，非美一律 EOD。即使付费入门档 10,000 次/月也不够全市场日频多轮，且 A股在列与否未在公开页逐所确认。
- SimFin：基本面强、行情弱；中国覆盖约 5 家在美上市企业，与 A股全市场无关；免费 bulk 延时约 12 个月。

### 交易所/指数参考层（3 家）
- HKEX：价值在互联互通制度数据——合资格名单、仅卖名单、北向每日额度（沪/深各人民币 520 亿元净买入）余额网页 1 分钟刷新、OMD-CC 5 秒（仅 CCEP/ASP）。公众不可得北向个股批量报价；名单覆盖约 2,887 只合资格 A股（2024 口径，现数待核），且剔除 ST/风险警示，与全市场 5,582 只口径不同，禁当全市场名册。
- SGX A50：离岸人民币计价外唯一主流 A股指数期货夜盘信号，延时 API 须授权申请；只能作大盘情绪/隔夜方向标注，不能拆成分股、不能替代沪深300/上证指数实时值。
- MSCI/FTSE：成分与权重是授权数据；公开 factsheet 仅前十大+汇总。适合季度调仓时核对“某股是否被纳入/权重变化”，不适合盘中。

## 对 FAYO 的增量建议（不改主链）
1. 北向校验（可选，零费用）：盘后/盘前拉 HKEX 合资格名单与额度余额作状态标注，字段标注来源与时点；名单抓取方式须遵守 HKEX 网站条款，优先人工/低频整表，不做高频轮询。未验前不接正式入口。
2. 离岸情绪（可选）：SGX A50 延时价若走公开延时页人工核对，仅作复盘标注；不申请 Data Source API 授权（涉及签约），不抓取。
3. 指数纳入校验（可选）：MSCI/FTSE factsheet 季度人工核对，落库标注 as-of 日期。
4. 明确不做：四家展示站抓取、Bloomberg/LSEG 询价试用、FMP/Marketstack/SimFin/Nasdaq 注册领 key（额度与覆盖已证伪，注册无增量）、非官方同名 API。

## 未验清单
- HKEX 合资格名单现行只数与整表下载格式、网站条款对自动获取的限制原文（本轮仅核公开说明页，未下载名单）。
- SGX Data Source API 延时授权是否收费、个人/非商用是否可申请（公开页仅给联系邮箱，未询价）。
- Marketstack 交易所清单中 XSHG/XSHE 是否在列、A股 EOD 完整度（公开页未逐所列明，未注册验证）。
- FMP Ultimate 全球档中 A股实时/延时口径与代码覆盖（付费档，未注册验证；免费层结论不受影响）。
- Nasdaq Data Link Premium 中是否有 A股数据集及其报价（须注册后可见，未注册）。
- MSCI/FTSE 公开成分名单的更新频率与使用条款细则（仅核 factsheet 说明）。
- 本轮全部为周末公开文档核实，无盘中实测；延时数值均为官方/公开页口径。

## 来源（公开页，2026-12-19 核查）
- TradingView 帮助中心口径与计划：https://stocktradertoolbox.com/tutorials/tradingview-api/ ；https://bestaistocktools.com/tools/tradingview/api
- Investing.com 官方支持：https://pro.investing-support.com/hc/en-us/articles/4408847632017-Do-You-Offer-API-Access-at-Investing-com
- MarketWatch 无 API/robots：https://tradingtoolshub.com/review/marketwatch/ ；https://tim.konigle.com/free-tools/robots-txt-example/marketwatch-com
- FT markets 延时无 API：https://www.findmymoat.com/vs/ft-markets-markets-data-financial-times-vs-investing-com
- Bloomberg BLPAPI 分层：https://itexus.com/bloomberg-api/ ；https://www.tiingo.com/blog/best-stock-price-api/
- LSEG/Reuters 报价制：https://investables.ai/blog/how-much-does-lseg-workspace-cost ；https://multiples.vc/compare/api
- Nasdaq Data Link：https://stockmarketstack.com/tools/nasdaq-data-link
- FMP 定价/额度：https://stockmarketstack.com/tools/financial-modeling-prep ；https://edgrapi.com/blog/financial-modeling-prep-api-pricing
- Marketstack 定价：https://marketstack.com/pricing ；https://stockmarketstack.com/tools/marketstack
- SimFin 覆盖：https://stockmarketstack.com/tools/simfin
- HKEX 互联互通与行情费：https://www.hkex.com.hk/Services/Rules-and-Forms-and-Fees/Fees/Securities-(Stock-Connect)/Market-Data?sc_lang=en ；https://www.HKEX.com.hk/-/media/HKEX-Market/Mutual-Market/Stock-Connect/Getting-Started/Information-Booklet-and-FAQ/StockConnectFeb2024.pdf ；https://www.hkex.com.hk/-/media/HKEX-Market/Services/Rules-and-Forms-and-Fees/Rules/Market-Data-Fees/SEHK_Market-Data-Fees-for-Retail-Participation.pdf
- SGX Data Source API：https://api2.sgx.com/sites/default/files/2022-07/Data%20Source%20API%20Factsheet_July%202022_0.pdf ；https://api2.sgx.com/sites/default/files/2024-11/SGX%20Data%20Source%20REST%20API%20-%20Specifications%20-%20V3-0%20%28Clean%29.pdf
- MSCI Index API / FTSE Russell：https://www.msci.com/documents/1296102/20140551/MSCI-IndexAPI-cfs-en-2020.pdf/4cf18f50-3798-6052-cf1b-53e19649ffb3 ；http://lseg.com/content/dam/ftse-russell/en_us/documents/policy-documents/ftse-russell-statement-on-qualified-indices-under-section-871m.pdf

未推送、未合并、未改代码。第三方估计价（Bloomberg/LSEG 席位）已标注非官方。
