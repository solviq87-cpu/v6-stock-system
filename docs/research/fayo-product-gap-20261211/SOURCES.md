# 对标来源、证据层级与取舍

研究日期2026-12-11 UTC。历史资料直接继承2026-12-10有效成果，不重复请求。新请求的状态、正文摘录与响应字节SHA256在[public-sources.json](public-sources.json)；仅摘录不重新分发终端截图或商业全文。未登录、未购买、未试用商业终端。官方宣称的覆盖/延迟/效果未经本线实测不作为事实认证。

|产品 / 矩阵缩写|资料与实际核查程度|可参考机制 / FAYO决策|未验证与费用/许可边界|
|---|---|---|---|
|Bloomberg Terminal|[官方入口](https://www.bloomberg.com/professional/products/bloomberg-terminal/)本轮403；上轮另一官方入口亦403|保留专业终端对标对象；不从印象补写内部实现|工作流、研究库、实际功能有效性未核实；不绕访问限制，不购终端|
|LSEG Workspace / LSEG|[开发文档](https://developers.lseg.com/en/api-catalog/lseg-data-platform/lseg-data-library-for-python)200，已读统一接口/desktop session/平台访问描述及Desktop/Enterprise License字段|学习统一访问接口与数据渠道分离，沿FAYO原数据中心|SDK存在不等于数据免费；未操作Workspace，未认证检索/研究效果，不开试用|
|Wind|[EDB官方页](https://www.wind.com.cn/portal/en/EDB/index.html)200，已读宏观序列、终端/Excel动态提取、预测/实际值说明|参考序列频率、版本及导出范围管理；只在免费合法档案上做|延迟/覆盖为官方描述未实测；完整宏观修订库/一致预期不纳入免费承诺|
|东方财富 / EM|继承[RESEARCH.md](../../design/fayo-terminal-20261210/RESEARCH.md)实际公开行情页正文/截图|分类检索、资金/板块/排行分组|客户端未测；网页可读不等于批量采集再分发授权|
|同花顺 / THS|同上，公开表格GB18030解码；问财未实测|证券表比较、条件和结果联动|不声称复刻自然语言选股或已授权问财API|
|通达信 / TDX|同上，官网门户/帮助/行情授权/休市入口|日历、帮助与来源权利易查|客户端公式、回测与布局未安装验证；不复制指标公式库|
|TradingView / TV|同上，公开功能页正文及截图|证券/周期联动、筛选、提醒作为候选；图表能力需自己的实测|Supercharts未登录，付费分层不纳入；Lightweight Charts与行情授权分开|
|富途牛牛 / Futu|同上，官方行情/工具/资讯、选股器入口与风险披露|观察→筛选→研究路径，风险与时效常显|未操作客户端、账户或授权数据API，不引入交易流程|
|Interactive Brokers / IBKR|本轮3条ibkrguides帮助路径404，详见JSON；未据404判产品不支持|全市场筛选与账户风险是待核对主题，当前不作为已证实实现依据|帮助深链无法取得，TWS/Portal/Research工具未测；不连接账户或订阅行情，后续仅有具体必要性再补操作文档|
|QuantConnect / LEAN|继承固定版本53文件中的Engine/AlgorithmManager/QCAlgorithm源码|时间切片、universe变更、结果端分离|未启动全应用；Apache-2.0代码不授予云/数据市场免费权利，不引入执行内核|
|OpenBB|继承固定版本router/widgets/merge及文档|API能力/参数/展示分离；FAYO原registry优先|Apache-2.0平台与商业Workspace不同；供应商权限独立|
|Qlib|继承Provider、TopkDropoutStrategy、Recorder固定源码|时域数据、实验记录、策略与评测分离|MIT；未认证收益；所读signal_strategy仅第一列，不称多策略共振|
|TradingAgents / Agents|继承固定commit的TS engine/events/router/instrument-key|版本事件、失败类别、no_data/invalid终止|Apache-2.0；不按旧Python印象重写；LLM与数据服务可能收费，不启用|
|VeighNa / vn.py|继承Gateway/EventEngine/MainEngine/OmsEngine源码|证券身份、事件单次分发、消费者边界|MIT；网关/交易另需权限，本线不接实盘、不另造事件后台|
|NautilusTrader|继承typed/Any msgbus、data engine/cache订阅源码|类型消息、订阅生命周期|LGPL-3.0；整套Rust内核维护负担高，不迁入|
|FinceptTerminal / Fincept|继承Dashboard/DataHub/WidgetRegistry固定源码及示意截图|稳定模块id、owner解绑、错误topic与布局元数据|AGPL-3.0；不直接拷贝Qt实现/品牌素材，源码取到不等全部功能验收|
|其他：daily_stock_analysis / daily|继承StockAnalysisPipeline/NotificationService源码|逐股成功失败、通道尝试/派发回执分离|MIT；LLM/搜索可能付费；不引入第二通知器|
|其他：Freqtrade|继承bot/DataProvider/RPC源码|持仓优先、缓存维度、慢通知隔离|GPL-3.0；加密场景非A股参数，不移植交易|
|其他：Backtrader|继承Cerebro/feed/next源码|可复现时间推进、feed/strategy/broker隔离|GPL-3.0-or-later；不建第二账户/回测引擎|
|其他：Koyfin|继承官方功能页说明|集中提醒管理作为候选|未登录，商业分层不当免费能力|

上述开源的具体commit、原始字节SHA256、文件永久链接与许可证据统一在[原SOURCES.md](../../design/fayo-terminal-20261210/architecture/SOURCES.md)，不复制53份源码。根许可证核对不等于所有子模块/依赖/商标/数据合法性认证。本轮未复制上游实质代码，无新增第三方依赖；未来若引入须逐文件履行LICENSE/NOTICE/归属/分发义务，不能以“只做研究”豁免。
