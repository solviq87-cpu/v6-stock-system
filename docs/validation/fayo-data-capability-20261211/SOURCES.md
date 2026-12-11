# 合法免费来源候选清单及实际核查

2026-12-11核查。合法使用条件明确的范围才可启用；公开URL可读不等于允许批量抓取、商用、转发或实时交易。这里**没有新增获授权生产数据源清单**。已有14路权限状态保持不变；依据见原config/data-source-catalog.json。探测为无凭据、无重试、不跟重定向的隔离请求，不启用后台采集器。

|来源/实际入口|覆盖与更新证据|费用/频率/授权边界|本轮实际结果及裁定|
|---|---|---|---|
|东方财富 push2 `/api/qt/stock/get`、`ulist.np/get`；push2his `/api/qt/stock/kline/get`；push2ex专题池；datacenter-web财报/龙虎榜|现em.js与public-stock-financials有适配，报价、订单大小资金、历史K、专题、披露为不同契约|公开技术可访问不等于可复制分发；固定免费配额未知。Choice、efinance、AKShare东财路由都属同族；不新增并行限流桶|现报价探针超时；单股不复权日线HTTP503，未获K线；[条款入口](https://about.eastmoney.com/home/terms)302未跟随，未取得本轮条款正文。不能签授权/长期可用|
|腾讯 `qt.gtimg.cn/q=`；`web.ifzq.gtimg.cn/appstock/app/fqkline/get`|已有批量原报价时间与历史前复权适配；单股5根请求仅核可达，不验全历史|无官方固定免费QPS证据；[协议入口](https://www.qq.com/contract.shtml)301未跟随。单次诊断不授予转发权|Cloud报价超时、历史HTTP501；不能认定是供应商真实业务错误或生产不可达；生产只读切片有4指数原时点，非全市场证明|
|新浪 `hq.sinajs.cn/list=`、`vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData`|报价与名册观察列表分开；列表不含可靠逐票quoteAt不能当即时源|频率/全市场分发权未知；不得Referer伪装或多出口绕封禁|现quote探针超时；本轮[条款候选入口](https://finance.sina.com.cn/other/src/sinafinance.shtml)404，不以旧链接当当前有效条款|
|同花顺 [数据首页](https://data.10jqka.com.cn/)；现em的dataapi/limit_up/limit_up_pool、d.10jqka.com.cn/v6/line/hs_…|专题涨停原因/封板时点、历史K、主动买卖；不能称资金与东财净额同义|网页读取、自动化API、问财与iFinD权限分别核查；固定免费额度未知，不运行登录/验证码接口|首页200，仅HTML标题/字节证据，原编码未认证；未请求专题API，不把首页200当字段/日期/覆盖已验证。生产专题历史retrying仅切片证据|
|[AKShare官方股票文档](https://akshare.akfamily.xyz/data/stock/stock.html)|文档200；接口目录；具体接口真实上游按后缀及源码逐项核，未安装/执行|开源软件许可不授予源数据权；无统一AKShare数据配额；受原发布方约束|页面声明版本1.20.76，不代表安装版本；不能把文档或包装器算独立备源。未逐接口生产验证|
|[Tushare权限](https://tushare.pro/document/1?doc_id=108)、[积分频次表](https://tushare.pro/document/1?doc_id=290)|两页200，正文实际读到daily于交易日15–17点更新；weekly/月线/财报/分钟分权限|表声明120积分：50次/分、8000次/日、价格0，仅不复权日线；2000以上列200元/年。分钟/实时日线/新闻/公告/竞价为独立付费权限，零费范围排除。不购买、不注册、不调用数据API|**已核官方声明而非账户实际额度**；无token和有效120积分状态，日线也仅候选。不是全能免费备源；公开接口返回限制仍优先，未来条款可能变更|
|[上交所股票/存托凭证](https://www.sse.com.cn/assortment/stock/list/share/)|200 HTML目录，不证明已导出实时完整名册|公开披露可参考；下载/批量API许可及行情分发另外核，不把交易所公开页当免费实时L1|只核页面存在；尚未拿到带日期的证券明细/全量分母|
|[深交所名册候选页](https://www.szse.cn/market/product/stock/list/index.html)|200但标题“深交所主页”，可能是前端外壳/回退页|不能凭HTTP200认证名册；数据API未调用|名册数据未验证，需原页面合法下载入口与当日行数/市场分区核验|
|[北交所股票列表](https://www.bse.cn/nq/listedcompany.html)|200列表HTML页面；未抽取全部证券|相同公开披露/机器调用边界；不推断全历史覆盖|当日全量名册、上市/退市生效与可知时间仍待取得|
|[巨潮资讯](https://www.cninfo.com.cn/)|200门户；原optional-research-sources已实现`new/hisAnnouncement/query`但permission-pending|门户/正文/附件/批量API分开；不擅自POST启用原禁用采集器；转载、PDF分发权另核|本轮未请求公告API/正文；主页200不认证财报表格/股东/全部公告可用|
|[BaoStock官方PyPI](https://pypi.org/project/baostock/)|JSON元数据200：0.9.4，历史中国股市工具；说明“Free china stock market data”|软件BSD不是行情转授权；原目录仅enabled-private-research，不商用转发、不扩至即时|元数据及免费声明已读，未安装SDK/登录/连数据服务器。复用既有normalizer；网络/分钟范围/日更新时刻/修订保障待验|
|证监会/政府政策、基金管理人、SEC、世界银行、ECB等原registry|披露、NAV、宏观有独立价值但各自发布日/地域/币种，不是A股实时报价备源|按具体数据集许可证/署名/访问要求；SEC频率/识别要求等不能忽略；本轮不启用新外部服务|沿已有source registry与collectors；本轮没有新生产可达证据，不计已验证来源数|

固定SDK、第三方宣传、公开仓库星数及“免费”标签均不构成当前接口/授权证明。Tushare额度是实际读取的官方**声明值**，其余无法取得可靠条款/固定限额的来源明确为未知；不猜QPS、不压测找封禁阈值。

原始技术回执在public-probes.json、quote-health.json；条款/权限相关有限摘录在document-extracts.json与tushare-frequency.json。保留SHA256仅用于响应前缀身份，不用其冒充完整法律文件签名（complete=false时尤其如此）。
