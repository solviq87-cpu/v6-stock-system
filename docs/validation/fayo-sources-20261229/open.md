# 免费来源的实际使用条件

2026-12-29 16:04–16:08 上海时间，对照 `bc27f41915c0f505ea23e495727110668c99cb18`。本页引用官方说明书及项目 README，除另注外文档 HTTP 200。证券数据请求由主代理统一执行，文档结果与实际回包分开计。未注册、未登录、未申请提额。

## 两条免 Key 个人研究路径

|供应商|准入和频率|数据口径与实现边界|
|---|---|---|
|[A股数据 API 条款第六条](https://ashareapi.com/terms/) · [快照](https://ashareapi.com/docs/endpoints/quote/) · [K 线](https://ashareapi.com/docs/endpoints/kline/)|仅个人非商业研究，禁止给第三方展示和分发。免费脚本每分钟 2 次，最多 5 个代码，文档对匿名日限额有按次与按条两种表述，按更严格的每次 30 条、每天 2,000 条控制。|单股 `GET /v1/quote?code=sh600000`。匿名刷新 5 分钟，返回日级数组，`last` 现价、`volume` 手、`amount` 元、`turnover` 换手率百分数。拒绝 stale 或 degraded。stale_age_s 从服务商成功取数起计。缺少可核实的证券身份或源端时分秒时，仅作研究核对，不能用于秒级信号、涨速。免费 K 默认前复权，参数说明明确分钟需 Key。|
|[TickFlow 入门](https://docs.tickflow.org/zh-Hans/quickstart) · [FAQ 使用授权及口径](https://docs.tickflow.org/zh-Hans/faq) · [批量接口](https://docs.tickflow.org/zh-hans/api-reference/k线数据/批量查询-k线数据.md)|免费服务器 free-api.tickflow.org 允许个人历史研究、本地存储与计算派生指标，禁止向第三方重发原始行情。FAQ 给出每 IP 每分钟 60 次。主站本次 403，文档正常。|日及以上周期，免费档不含实时、分钟和 WebSocket。优先核对 `/v1/klines/batch?symbols=600000.SH&period=1d&count=3&adjust=none` 返回的证券键、等长列及交易日，具体以免费服务器回包为准。timestamp 毫秒，日线标签为交易日 00:00。沪深股近年日线成交量以手计，不足一手计 0，金额元，含大宗、不含盘后固定价格。不能用量乘 100 推出精确股数或拿日标签当成交时刻。|

两者都未证明完整覆盖或即时信号资格。自动化使用需遵循服务条款、回包提示及更严格的本地预算。不要把匿名接口升级为生产默认源。

## 最值得核对的已有权益

1. **富途 OpenD 的 A 股 LV1**。[权限表](https://openapi.futunn.com/futu-api-doc/intro/authority.html) 明列境内认证客户免费、国际客户暂不支持，按 OpenD 登录 IP 区分，需合规问卷及协议。账号、设备、地区与 API 行情权限均需已有，不能借用客户端展示资格或改变网络出口。文档覆盖 SH/SZ，北交所未获证实。
   - [快照](https://openapi.futunn.com/futu-api-doc/quote/get-market-snapshot.html) 每次最多 400 只，每 30 秒最多 60 次。`code`、`update_time` 北京时间、`last_price`、`prev_close_price`、`volume`、`turnover`、`suspension` 可供原调度按批验证。以 5,582 只计算，理论 14 批即可分散在 600 秒内，实际覆盖率须按能查询的证券逐只核对。
   - [实时报价](https://openapi.futunn.com/futu-api-doc/quote/get-stock-quote.html) 订阅推送或读缓存，核对 `data_date` 和 `data_time`。最低档同时 100 份订阅，每股每类型一份，至少订阅 1 分钟才可取消。举例 22 只重点股订阅 QUOTE、RT_DATA、K_1M 合计 66 份，按一份 1 分钟序列聚合，避免重复取数。此为容量估算，时效与可用额度未经实测。
   - [实时分时](https://openapi.futunn.com/futu-api-doc/quote/get-rt.html) 拒绝 `is_blank=true` 的填充点。[实时 K](https://openapi.futunn.com/futu-api-doc/quote/get-kl.html) 调 `get_cur_kline` 必须显式指定 [AuType.NONE](https://openapi.futunn.com/futu-api-doc/quote/quote.html)，默认前复权。最多 1,000 根。[FAQ Q18](https://openapi.futunn.com/futu-api-doc/qa/quote.html) 明确 `time_key` 是窗口结束。未完成时段不能显示成收盘柱。[板块](https://openapi.futunn.com/futu-api-doc/quote/get-plate-list.html) 沪深只请求一次，两个市场入参均返回沪深板块。
2. **LongPort**。[费用与调用限制](https://open.longportapp.com/zh-CN/docs) 要求综合账户和 OpenAPI 权限，接口本身免费，[行情权益](https://open.longportapp.com/zh-CN/docs/qa/broker) 独立于客户端。[香港 API 授权协议](https://open.longportapp.com/zh-CN/docs/legal/api-license-agreement-hk) 仅个人非商业使用。一个长连接、500 个订阅标的、每秒 10 次、并发 5。当前用户免费沪深行情权益未获证明。
   - [批量报价](https://open.longportapp.com/zh-CN/docs/quote/stocks/quote) 每次上限 500 只，最新成交时间 timestamp、价 last_done、昨收 prev_close、量 volume、额 turnover。[分时](https://open.longportapp.com/zh-CN/docs/quote/stocks/intraday) 的 timestamp 表示分钟**开始**，不能直接按富途结束时标拼接。[K 线](https://open.longportapp.com/zh-CN/docs/quote/stocks/candlestick) 最近 1,000 根，[周期字典](https://open.longportapp.com/zh-CN/docs/quote/objects) 支持 1/5/15/30/60 分钟。
   - [指标](https://open.longportapp.com/zh-CN/docs/quote/analytics/calc-index) 第 18 项 `five_minutes_change_rate` 为五分钟涨幅，不能冒充 1 分钟涨速。[异动](https://open.longportapp.com/zh-CN/docs/market/unusual-items) 支持 SH/SZ，alert_time 为毫秒事件时间，不可替代报价时刻。
3. **[迅投 XtData](https://dict.thinktrader.net/nativeApi/xtdata.html)** 使用既有 MiniQMT 权限。文档建议单股订阅不超过 50，更大规模使用 subscribe_whole_quote。分笔含 time、lastPrice、lastClose、amount、volume、stockStatus。使用历史接口须关闭 fill_data 空缺填充，先核实授权、量单位和价格口径。

## 排除或只作备查

|入口|本次证据和结论|
|---|---|
|[AllTick 当前价格](https://alltick.co/pricing) · [条款](https://alltick.co/terms)|Free 仅列 10 个指定示范产品，内地资产仅 000001.SH、399001.SZ 两个指数。每分钟 10 次、一个 WebSocket。旧记录的任选 5 只无法据此成立。|
|[EasyTick SDK](https://github.com/easytick-tech/easytick)|README 标为免 Key 体验，正式使用要求订阅。FAQ 及文档目录 403，不能证明免费量。|
|[必盈价格](https://biyingapi.com/licencelt) · [接口](https://biyingapi.com/doc_hs)|免费证书标 200 次/日、3 年。公开快照每分钟、fm 五分钟涨跌幅。最新分时列 5/15/30/60 周期，但对应频率表未列免费档。全市场及 1 分钟 Pro 独立计费。|
|[KLineAPI](https://github.com/kraine2008-ux/klineapi)|项目 README 自称注册后 100 次/日，官网文档超时，许可未证实。|
|[聚合数据](https://www.juhe.cn/docs/api/id/21) · [EODHD](https://eodhd.com/pricing)|前者 5 分钟刷新、订阅付费且禁止对外展示。后者注册后免费每天 20 次，沪深盘中资格未证实。|
|[Qlib](https://github.com/microsoft/qlib) · [a-stock-quark](https://github.com/insogao/a-stock-quark) · [ashare-minute-pipeline](https://github.com/yflaz/ashare-minute-pipeline)|Qlib 官方数据暂时关闭。第二项自称日更 241 行、供学习研究，未能独立确认上游授权。第三项只给离线处理程序，需要另取大包及其他源，无法解决盘中秒级报价。未下载任何行情包。|
|[FQGate](https://github.com/fqgate/FQGate-agent) · [恢恢量化](https://github.com/Niceck/hhxg-top-hhxg-python)|前者明确非官方，插件开源不增加数据权限。后者原作者 11 月 8 日已公告停止免费 AI 接入，不能按仍存的旧分支文档调用。|
|[JoinQuant](https://www.joinquant.com/help/api/help) · [iTick](https://itick.org/) · [掘金](https://www.myquant.cn/docs/python/py_gm_api.html) · [歪枣网](https://www.waizaowang.com/doc/)|聚宽 HTTP 200 但提示区域不可用。后三者文档分别 403、403、503，未据此断言供应商行情服务故障。|
