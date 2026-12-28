# 行情源第4轮：云厂商数据市场路（2026-12-19）

## 增量结论（先行）
六家云厂商**无一家自营、授权明确的A股盘中批量行情**；云市场/插件全是第三方卖家转售或社区软文，上游未披露或与现有主链同源，**不构成独立备用源，不补主力/涨速/异动/全市场批量缺口**。唯一免注册可用的是经云插件接入的 ashareapi 免费端点，但实测为日级数据、限额极低，仅可作日级旁证。隔离适配器已写：`V6_BO/public/nova/muse-source-cloud.mjs` + 测试（通过），未接正式入口、未推送、未注册未付费。

## 逐家核查
| 云厂商 | 渠道 | 接口/商品 | 免费额度 | 覆盖/时延 | 上游/授权 | 判定 |
|---|---|---|---|---|---|---|
| 阿里云 | 云市场API专区（第三方卖家） | 沪深港行情查询（北京艾特阿尔法，2019上架，字段序与新浪hq_str一致）；A股实时行情批量 xhuabu（≤20只/次，价格单位厘）`https://xhuabu.market.alicloudapi.com/api/v2/quote/real`；ShowAPI `https://ali-stock.showapi.com/realtime-k` | 部分商品50–100次试用（需阿里云账号开通）；沪深港查询2元/100次、100元/1万次 | 单股/小批量；商品页响应~3958ms | 上游未披露，疑似新浪聚合；ShowAPI明示"仅学习分析，不得对外展示，需自取上交所/深交所授权" | 非独立、非免费批量 |
| 阿里云 | 百炼插件/MCP广场 | 预置"股价查询"插件；金融MCP `market-cmapi00073529`（FinQuery/SmartStockSelection，需百炼Key）；可自定义接入 ashareapi MCP | 随百炼账号 | 结构化查询，非盘中推流 | 第三方数据商，未披露上游 | 非独立 |
| 腾讯云 | MCP广场/开发者社区 | 今日投资金融数据MCP（`data-api.investoday.net`，商业许可，需其API Key，含盘口异动/涨跌分布宣称）；社区软文推 xtick（核心指标含涨速、全市场日K批量）、itick、stocktv | 无自营免费额度 | 宣称实时，未实测（需Key） | 今日投资/xtick/itick均为第三方，授权以合同为准 | 非云自营；xtick涨速/全市场若后续愿付费可单独评估（不在本轮） |
| 华为云 | 云商店（怜花数科/极速数据） | 股票行情查询（A股报价/排行/K线复权）`lhtygphqcx.apistore.huaweicloud.com`；极速数据股票查询（分钟粒度） | **0元/100次**试用规格（需华为云账号下单开通），其后10元/1千次起 | 单股查询 | 上游未披露；明示"仅学习分析，不得用于交易" | 非独立；试用需注册，未开通 |
| 火山引擎 | 开发者社区/方舟插件 | 无自营数据市场股票商品；社区软文推 itick/infoway/AllTick/CMES（cmesdata全市场快照、Level2宣称） | 无自营免费额度 | 第三方宣称 | 全第三方软文，AllTick已查过 | 无新增 |
| 百度智能云 | API商城/智能体 | 未找到股票行情API商品；开发者中心教程均要求"自备行情数据源+凭证" | — | — | — | 无 |
| 京东云 | 云市场/智慧数据 | 智慧数据=宏观/行业投研（首席经济学家框架），无个股盘中行情API商品；JoyClaw金融场景为智能体应用 | 商务合作 | 宏观研究 | — | 无 |

## 唯一可用：ashareapi（云插件路）
- 接入面：阿里百炼/腾讯云智能体开发平台/腾讯元器/火山方舟/豆包均可填 `https://api.ashareapi.com/mcp`（streamable-http）；REST `https://api.ashareapi.com/v1/quote|kline|hot|market-overview|changedist` 免费免Key。
- 限额（其文档，不同页面有出入）：匿名5次/分、单次≤30条、2000条/天；PoW提额15次/分（本轮未做，不绕限制）。
- 实测（2026-12-19周六，各1次）：`quote?code=sh600519` 返回ok、tier=free、source="multi"、elapsed 534ms，data为**日级历史序列**（最新2026-12-18，open/last/high/low/volume手/amount元/turnover%），非盘中快照；`changedist` 返回涨跌家数（涨1631/跌3726/涨停57/跌停22，两市成交13466亿），elapsed 6ms疑似缓存，无数据日期字段。
- 上游：自称"70个数据源自动切换"，名单未披露，source恒为"multi"——**不能证明与腾讯/新浪/东财独立**，授权未明示交易所授权。
- 缺口相关能力（主力大单/异动/竞价/五档/分时）全在付费端点（Key 9.9元起），本轮未调用、未注册。
- 定位：日级收盘校验 + 涨跌分布旁证；严禁冒充盘中实时/主力/涨速/异动/全市场批量。5次/分限额决定其不可能承担全市场扫描。

## 适配器
- `muse-source-cloud.mjs`：`CLOUD_SOURCES`注册表（七渠道、independent全false、上游/授权/免费/时延）；`parseAshareQuote`（强制granularity=daily、time=null、notUsableFor清单）；`parseAshareChangeDist`；`cloudMarketRequest`（阿里批量/ShowAPI/华为怜花模板，无APPCODE一律disabled不发请求）；`fetchAshareQuote`（代码格式校验+注入fetch）。
- `muse-source-cloud.test.mjs`：实测样本断言+缺失/禁用/坏代码反例，node运行全过。

## 未验/后续
- 盘中时段 ashareapi quote 是否变为实时快照未验（今日周六）；即便实时，5次/分也不改变定位。
- 华为云0元/100次、阿里云试用需本人账号开通，未做；开通后也只是单股校验，不补缺口。
- 腾讯云社区 xtick（涨速+全市场批量宣称）与今日投资MCP（盘口异动宣称）属付费第三方，如主工程愿评估付费源可另开轮次核授权与时延。
