# 绯曜 A 股官方数据接口核验

上海时间 2026-12-29 盘后。对照版本 `bc27f41915c0f505ea23e495727110668c99cb18`。本页只记录直接读到的公开文档、产品限制及本地代码比对。未登录、开通、请求任何报价、使用交易客户端或扣费。HTTP 状态指访问文档。从官方说明可确认接口设计和部分免费资格，当前没有用户账号实际获权、当日余额、盘中时延或跨设备展示许可的新增证据。

## 优先评估的两个入口

### 1. 已获授权的富途 OpenD 用户可核验沪深 LV1

[权限与额度](https://openapi.futunn.com/futu-api-doc/intro/authority.html)、[订阅](https://openapi.futunn.com/futu-api-doc/quote/sub.html)、[行情常见问题](https://openapi.futunn.com/futu-api-doc/qa/quote.html) 和以下接口文档均返回 HTTP 200，版本 v10.14。[PyPI 的 futu-api](https://pypi.org/pypi/futu-api/json) 返回 10.14.7408，Apache License 2.0 适用于 SDK。仅评估既有的合规 OpenD 环境，无新开户、切换出口或改用交易接口的建议。

- 官方将境内认证客户的 A 股 LV1 列为免费，国际客户暂不支持，表下注明按 OpenD 登录 IP 区分区域，服务范围可变。先核现有账号的 API 权限、余量、使用地区和用途。支持文件列举 SH 和 SZ，未确认北交所。基础档 100 个订阅额度，每只每类占 1，至少 1 分钟后才能反订阅，所有连接反订阅才释放。
- [快照](https://openapi.futunn.com/futu-api-doc/quote/get-market-snapshot.html) `get_market_snapshot(code_list)` 每批最多 400 个标的、每 30 秒最多 60 次。代码、名称、当前价更新时间 `update_time`、最新、昨收、开高低、成交量 `volume`、成交额 `turnover`、停牌及换手率。A 股当前价时间按北京时间解释。更新时间能校验源端新鲜度，无法证明交易所每笔成交时间或平台稳定性。须以实包和对照源核实股/手、金额缩放，暂停和空值分开。
- [报价](https://openapi.futunn.com/futu-api-doc/quote/get-stock-quote.html) 订阅 QUOTE 后用回调或 `get_stock_quote(code_list)` 读取同一份推送缓存，按 `data_date`、`data_time` 核对源端时点。FAQ 说明初订阅取数可能等待 3 秒。避免在同一股同一时点同时发快照和订阅拉取。
- [分时](https://openapi.futunn.com/futu-api-doc/quote/get-rt.html) 订阅 RT_DATA 后 `get_rt_data(code)`，字段 time、cur_price、avg_price、volume、turnover。明确拒绝 `is_blank=True` 的填充点，仅接纳状态明确正常的数据。分时点不含盘中高低，不能用于替代分钟柱。
- [实时分钟线](https://openapi.futunn.com/futu-api-doc/quote/get-kl.html) 先订阅 K_1M。示例参数为 `get_cur_kline('SH.600000', 240, ktype=KLType.K_1M, autype=AuType.NONE)`。最多 1000 根，需显式指定[不复权](https://openapi.futunn.com/futu-api-doc/quote/quote.html#6907)，默认前复权。返回 code、time_key、OHLC、volume、turnover。[FAQ Q18](https://openapi.futunn.com/futu-api-doc/qa/quote.html#625) 明确分钟 time_key 为窗口结束时刻。仍须核实当天沪深首尾端点，剔除未闭合柱、错误证券、停牌填充、重复冲突和跨日数据。实时 K 线换手率文档按小数，快照换手率按百分点，不能直接混列。
- 容量推算仅作排程参考。以 5,582 个沪深标的为例，400 一批需 14 批，40 秒一批的轮转为 560 秒，墙钟还须实测。22 **只**重点股各订阅 QUOTE、RT_DATA、K_1M 共 66 个额度。22 个股票池的实际去重证券数另计，宜把分时与 K 订阅留给在看的证券。不能由接口上限推断每股 5 秒必更新。
- 代码对照 `V6_BO/public/nova/muse-source-futu.mjs:28–45,143–193,337–357`。原代码把 400 上限和时区列为待核，现获文档说明。沿用 normalizeFutuQuote 结果时仍要检查源时点不晚于真实接收时间，禁止将 calcFutuRiseSpeed 的任意间隔按昨收折算值替代 `V6_BO/src/core/fast-stock-moves.js:38–60`。后者以同一证券、来源、时段和未复权基础的两笔有效报价按 `(新价 / 窗口起点价 − 1) × 100%` 计算，仅允许源端精确相隔 60 或 300 秒。原生缺失继续标注，不触发交易或通知。

### 2. 迅投 XtData 的当日全推 K 线可避免额外逐股下载

[迅投官方 XtData 文档](https://dict.thinktrader.net/nativeApi/xtdata.html#获取最新交易日k线数据) HTTP 200。当前仓库查不到 `get_full_kline` 的调用。此入口取最新交易日，不能用来拉历史日。依赖已经获权并实际运行的 MiniQMT，随券商权限和终端数据而变，官方公开说明没有承诺免费、具体请求数量或刷新周期。[PyPI 元数据](https://pypi.org/pypi/xtquant/json) 为 250807.1.2，列 Windows x64。未下载/运行客户端。

在已有合法且零增费的终端上，单股验证可使用下列参数。未在本次核验执行。

```python
bars = xtdata.get_full_kline(
    field_list=['time','open','high','low','close','volume','amount'],
    stock_list=['600000.SH'], period='1m', count=240,
    dividend_type='none', fill_data=False)
```

- `fill_data` 默认 True，必须禁用填充。按每字段 DataFrame 的行代码和列时标对齐，核对 `time` 毫秒与交易日、实际收到时刻及闭合区间。只采用完整同源的分钟窗，缺成交量时不能把空值写成零。报价的 volume 与 pvolume 需验证单位。仓库没有真实用户终端回包，未知分钟标记对应窗口起止，必须先核实。
- `subscribe_whole_quote(['SH','SZ'],callback)` 为全推，`get_full_tick` 可读取最新切面。单股订阅官方建议不超过 50 只。已有全推时共用一个接收器，按证券分发，不重复按卡片订阅。分笔字段 time、lastPrice、lastClose、amount、volume、pvolume、stockStatus、五档价量。北交所另核。周期表列 1m、5m、15m、30m、1h，实际终端需核对支持列表。没有现成终端就不启动这条链。

## 其他实查入口与停用原因

|来源及实际文档结果|权限和可用边界|
|---|---|
|[通达信本地 TQ](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1hdhbmi50d038.html) 与[覆盖说明](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1ctuhthaq5qmg/) 200|已有支持 TQ 的客户端才可使用本地 HTTP。文档示例 `get_market_data` 以证券为键，Date/Time、Open/High/Low/Close、Volume/Amount 数组及分页标记。示例为日线，不能据此证明盘中时标和免费额度。可另查 `get_sector_list`、`get_stock_list_in_sector` 的行业/概念成分，板块内角色仍需量价依据。|
|[通达信安装说明](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1cfsjkbf8f3is/mindoc-1d00kk3jsibbc.html)、[积分服务协议](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1hp49ff1nkrus.html)、[PC 下载](https://www.tdx.com.cn/article/vipdata.html) 200|TdxAiData 后台付费，所有 Key 共用用户积分，限大陆本人使用，频率和扣费按用户管理页。禁用。PC 下载为盘后沪深京日线，不能交付分时。|
|[同花顺 iFinD](https://quantapi.51ifind.com/) 200|官方列出实时行情、快照、日内及历史分钟 K，有申请试用入口。未确认长期免费量。沿用 `src/core/ifind-stock-quote.js:76–90`，缺允许使用的令牌、免费套餐证明或 4 项数据预算时不得联网。|
|[东财 Choice](https://quantapi.eastmoney.com/) 与[官方 Python 手册](https://quantapi.eastmoney.com/Manual?from=web) 及其下载 PDF 均 200|手册写截面和序列函数每分钟各不超过 700 次，流量函数 datastatistics 返回 THRESHOLD、USEDDATA、AVAILABEDATA、PACKAGENAME、EFFECTIVEDATE。此限频不外推到实时报价或 push2 列表，账户免费资格、剩余和 f22 含义仍未知。|
|[腾讯条款](https://www.qq.com/contract.shtml) 200 外壳，嵌入条款返回 404 提示页；[新浪知识产权声明](https://corp.sina.com.cn/chn/copyright.html) 200|两者均无本项目长期自动取价和展示的明确许可。新浪声明限制未经同意复制受保护内容。未调用任何行情接口，保留 permission-pending，未核实日额度。|
|[上交所法律声明](https://www.sse.com.cn/home/legal/)、[上证所 Level-1](https://www.sseinfo.com/services/assortment/level1/)、[经营价目表](https://www.sseinfo.com/services/assortment/level1/price/c/10836721/files/d82cb39ab6904ffe922592f3b4e5a2d1.pdf) 200|官网非商业浏览、下载与实时专线授权分别处理。Level-1 通过 MDGW/VDE，含最新、昨收、累计量额和五档。经营许可价目表列展示许可、用户使用分别每年 15 万元，不能套给个人用户，也不能当免费实时 HTTP。|
|[深交所](https://www.szse.cn/) 和[巨潮](https://www.cninfo.com.cn/) 200，其[深证信息授权](https://www.szsi.cn/cpfw/fwsq/hq/index.htm)及[服务说明](https://www.szsi.cn/cpfw/fwsq/hq/hlsdkfw.htm)均 503，[北交所](https://www.bse.cn/) 200|仅确认公开入口，未确认可程序化取数的长期免费许可或 A 股实时频率。|
|[BigQuant 定价](https://bigquant.com/pricing) 200、[Hikyuu](https://hikyuu.org/) 200|BigQuant 免费版为日频行情与基础财务 92 表，分钟数据需升级。Hikyuu 可导入历史数据，主页列出的历史分钟数据与捐赠权益绑定，不能视为免费实时数据授权。|
|[AmazingData 社区开发文档](https://amazing.ptradeapi.com/)及[银河证券主页](https://www.chinastock.com.cn/) 200|额外线索，未取得券商官方许可。社区文档列沪深北股票 onSnapshot 和 OnKLine 实时回调，要求由营业部开通。银河主页无可核实的免费方案或速率，不能按社区示例连接。|
|[聚宽](https://www.joinquant.com/help/api/help) 200 区域限制页，[长桥](https://open.longbridge.com/zh-CN/docs)、[掘金](https://www.myquant.cn/docs/python/python_object_data.html) 403|未绕过限制，不据此判断账号是否具备权限。|

## 文档读取回执

下表 SHA-256 仅用于定位本次收到的文档版本。页面可能动态变化。没有提供行情原包、密钥或个人数据。

|入口|HTTP|字节|SHA-256|
|---|---:|---:|---|
|[futu](https://openapi.futunn.com/futu-api-doc/intro/authority.html)|200|34791|`9351713b22d8e4b86015f101b78cf570182d54e6a1bbaeff7fe7f2ed60b0474c`|
|[futushot](https://openapi.futunn.com/futu-api-doc/quote/get-market-snapshot.html)|200|848866|`e2c2ae289fa08c7a030e71f98d3bcd16bf0cec4023dc3d1aa56ada5ddf07d7e3`|
|[futusub](https://openapi.futunn.com/futu-api-doc/quote/sub.html)|200|371872|`8cfd621decb17d4bcc97800e1cbe2434792eece97c9904cec4caf83bcfd3590f`|
|[futuq](https://openapi.futunn.com/futu-api-doc/quote/get-stock-quote.html)|200|318691|`4af76cc8b6727f5ad1ebb3f01a5c27a536ccef5d79c48690d2d7e47d5850fd8f`|
|[futur](https://openapi.futunn.com/futu-api-doc/quote/get-rt.html)|200|294809|`03fa64ed5fd4c781597e9aeedc1940a5b6e20575e0c2e433a6878c0a798d6a17`|
|[futuk](https://openapi.futunn.com/futu-api-doc/quote/get-kl.html)|200|317985|`7265267b7e3e97e978cb03cbd97b3b13217f7881a77d47c6f94cd0c91b2a30ac`|
|[futufaq](https://openapi.futunn.com/futu-api-doc/qa/quote.html)|200|59230|`e4f7741818514f32b2f212a70ddd17aed612a7e6d5f78db91b1463e7c473ffbb`|
|[futuc](https://openapi.futunn.com/futu-api-doc/quote/quote.html)|200|605254|`10b995b262a868ec18d4c3754e0e2a90c5b2582ad855051fc29407ed15b44fc5`|
|[ftoss](https://pypi.org/pypi/futu-api/json)|200|73136|`b7f9daa4592ff183172e1cce17a00bee8b8e5b797692bb1bb69ebf0310db5ff0`|
|[qmt](https://dict.thinktrader.net/nativeApi/xtdata.html)|200|333343|`3e3dd194b5385ac98e7ff73002b6cea82cc9d0a8fb5b2360ed017545af068c68`|
|[xtoss](https://pypi.org/pypi/xtquant/json)|200|32423|`914667c7234f31213fe24b5e85907488de74d388506cf1c73ec63dcaf1270609`|
|[tdxhttp](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1hdhbmi50d038.html)|200|26941|`7be2e0af7e492b8ca40279c3a39c5f4705d938a8690bb45693411dec538e604f`|
|[tdxmarket](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1ctuhthaq5qmg)|200|19890|`85423f8d02833f61440a5c125a0256ce5c9767301771e507d5a8b609a204b98b`|
|[tdxreg](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1cfsjkbf8f3is/mindoc-1d00kk3jsibbc.html)|200|28407|`4ecedabb7856bbd977d3c33b395abbaba22b766fbb6c64261b95069da23b0a6d`|
|[tdxterms](https://help.tdx.com.cn/quant/docs/markdown/mindoc-1hp49ff1nkrus.html)|200|53013|`3211c1ad09d5431e42cc0dd6c58347baf9361335477a9e23f00400ff4a40977a`|
|[tdxvip](https://www.tdx.com.cn/article/vipdata.html)|200|25563|`81ea9b0fe868761cdade3644b6df847331ed28426ed07280b8964f71c3774b5c`|
|[ths](https://quantapi.51ifind.com/)|200|16546|`f5d53d66d1beaede4b7639256df92793b8b4ee61d7194116aa7bf674671845b1`|
|[emapi](https://quantapi.eastmoney.com/)|200|14432|`806cfd69ef55946fdcbece5165d87330d78260784d49883edb82676679335209`|
|[emcpu](https://quantapi.eastmoney.com/Upload/EMQuantAPI_Python.pdf?_=639341571202234428)|200|1213307|`91690053d8a2242c260d5e478dcdba7bf7156a3a86e576d98812ac04d1948e11`|
|[txl](https://www.qq.com/contract.shtml)|200|3514|`5098d63be294b14dcbbffc85040fb1b168d954c081b3b64ec9c1b0a97e201f3b`|
|[txs](https://www.qq.com/static/contract20180827.htm)|200|2170|`1da50af798960587f30371eaf3e31156b3cbe25d1470e996e9da4270b466ce8e`|
|[sinadoc](https://corp.sina.com.cn/chn/copyright.html)|200|25812|`6a6e8ced314992953edba492b20d70daa812abc2ca1a7c9dc4326d6e807e9f77`|
|[ssel](https://www.sse.com.cn/home/legal/)|200|30084|`8a6f72400a45e0bd267d185cc84aa985a083883464888c252037362e78ac8f6a`|
|[sselle](https://www.sseinfo.com/services/assortment/level1/)|200|22852|`2067dd9dd5b8783e12a57f398081570544796fa6755fc0f9a05f362ef0dfbc19`|
|[ssefee](https://www.sseinfo.com/services/assortment/level1/price/c/10836721/files/d82cb39ab6904ffe922592f3b4e5a2d1.pdf)|200|88962|`158de7cec462ceb195fa9ef41805d2382f18dcb068dafd45ba33766afd3713bd`|
|[szse](https://www.szse.cn/)|200|88437|`40d695a31b5a9e00ca0e947d39b61d12db2de95d237bf972b5114cf65f62434d`|
|[cninfo](https://www.cninfo.com.cn/)|200|109240|`066695c80c81e3e24306af71e29900400a5a892f3fc44c3cf8d33593ca2892c0`|
|[bse](https://www.bse.cn/)|200|75316|`dca67b11e61e36bb5f723ee7e77818bc848dd5ae5de37f6b88dbd94416244ba9`|
|[bqp](https://www.bigquant.com/pricing)|200|363425|`aae7f0db9b4534c9bb9b1de50715c4d4177b34f785c8b843fd29acb4cb2cafc2`|
|[hks](https://hikyuu.org/)|200|95212|`3d60dac359f1dcad188c4221a9b0107eb743028fc90f3a73e9e009c430ac12c3`|
|[amzh](https://amazing.ptradeapi.com/)|200|409232|`d8d4eab4ecfd80b00f1e2d794a8d503eaa1cc2757df2b53904815a83c89a32a8`|
|[gaxy](https://www.chinastock.com.cn/)|200|277|`b5c81f4b710dfdad2dc8a63cc952878e3bc44ef098e49c90411bb17a77ae5279`|
|[joinquant](https://www.joinquant.com/help/api/help)|200|6314|`97d8b0e817bfc17ec019969fae463d3e7d05d09a78f8a237de9190d5888c13e8`|

### 采样脚本所依赖的 SDK 细节

只在内存读取 PyPI 发布的 [futu-api 10.14.7408 源码包](https://pypi.org/project/futu-api/10.14.7408/)，未安装或执行包内代码。实读归档 6,442,175 字节，SHA-256 `4650694dc702cc7a611daf42ef70fbb41ed2459450d5d210dd6efc1b5ba4f4b8`，与 PyPI 元数据相符。

1. `futu/common/open_context_base.py:61–100` 的新连接默认自动重连，采样只能复用已就绪的本机行情上下文。脚本只读该版本的主机字段，不符合时拒读。[官方订阅检查](https://openapi.futunn.com/futu-api-doc/quote/query-subscription.html) HTTP 200，`query_subscription(is_all_conn=False)` 限当前连接，不会新订阅。
2. `futu/quote/open_quote_context.py:1383–1451` 的 `get_cur_kline` 默认前复权。调用方使用 `AuType.NONE`，SDK 枚举底值是字符串 `None`，不是 Python 空值。导出统一标记 `NONE`。
3. `futu/quote/quote_query.py:1453–1483` 的 `CurKlineQuery.unpack_rsp` 优先使用高精度 hpVolume，缺失时读取 volume。协议将量、额设为可选，SDK 输出表没有保留字段存在状态或 `isBlank`。因此脚本跳过非正和空白的价格，零量额保守记为 null，需另有原始证据区分真实零与未提供。未把原始数量换算成手或股。
4. 现有上下文内通过 `runpy.run_path("scripts/futu-minute-read.py")["read_minutes"](quote_ctx, "SH.600000", free_authorized=True, already_subscribed=True)` 可生成本机 JSON 字符串。两个布尔值必须来自实际确认，非开户授权。只调用一次 K_1M，按请求开始时刻排除形成中的柱和 09:30、13:00 两个开段时标，receivedAt 是该次 SDK 返回时刻。不得据此伪造此前已收到的观测。
