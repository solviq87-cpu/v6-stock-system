# 行情源第4轮 · 亚洲市场联动路（2026-12-19）

范围：只查新渠道——港交所/台交所/新交所/日交所的 A股 ETF 与中国指数期货、
MSCI/FTSE 中国指数、离岸人民币与 A50 期货免费行情。零新增费用、不推送、
未接正式入口。适配器：`V6_BO/public/nova/muse-source-asia-linkage.mjs`（隔离）。

## 结论（一句话）

免费且可合法程序化接入的只有**日终/日参考层**（台交所 OpenAPI、Frankfurter/ECB）；
亚洲联动的**盘中实时层在免费档不存在合规通道**：港交所延时≥15分钟且再分发需牌照、
新交所 A50 与日交所实时收费、MSCI/FTSE 指数本体需授权。聚合商 iTick 免费层
（需注册密钥、个人用途、5 次/分钟）是唯一宣称实时 A50/CNH 的候选，但须所有者
本人注册取密钥并盘中实测后才能采信，本轮未注册、未冒充已接通。

## 逐渠道核实（接口 / 授权 / 时延 / 额度）

| 渠道 | 标的 | 接口与授权 | 时延 | 免费额度 | 裁决 |
|---|---|---|---|---|---|
| 台交所 TWSE OpenAPI | 0061 元大宝沪深、006205 富邦上证、006206 元大上证50、006207 复华沪深(沪深300)、00636 国泰中国A50、00637L 沪深300正2、00639 富邦深100、00643 群益深证中小 | 免费无密钥 JSON，OGDL-Taiwan-1.0，须注明来源 | 最新交易日**日终**，非盘中 | 未公布限额 | ✅ 已写适配器（EOD 联动校验用） |
| Frankfurter / ECB 参考汇率 | USD/CNY 参考（**在岸参考口径，非离岸 CNH**） | 免费无密钥，MIT 代码，ECB 数据注明来源可商用 | 每日一 fixing（约 16:00 CET） | 无公布上限，防滥用限流 | ✅ 已写适配器（日参考，严禁标 CNH 实时） |
| 港交所 HKEX | 2823 iShares FTSE 中国A50、3188 华夏沪深300、MSCI 中国A50互联互通指数期货 | 延时数据再分发须 HKEX-IS 牌照、须显延时标识、只能快照不能流式；延时牌照费 HK$15,000/季起（信息商） | 延时**≥15 分钟**（官网免费延时同口径） | 无免费程序化额度 | ❌ 牌照阻断 |
| 新交所 SGX | FTSE 中国A50 期货(CN)、USD/CNH 期货 | 直连 feed 牌照；2026-07-01 生效政策：非展示应用 SGD 700/月(非营收)–1,200/月(营收)/分段，衍生数据牌照 SGD 2,700/月 | 实时收费；经券商无订阅延时约 10 分钟（证券） | 无 | ❌ 费用阻断 |
| 日交所 JPX J-Quants | 东证上市中国相关 ETF | 官方 API，x-api-key，仅限个人投资者 | 免费档 **12 周延时**、2 年历史 | 免费档存在但时延无联动价值 | ❌ 时延阻断 |
| MSCI / FTSE Russell 指数本体 | MSCI China、FTSE China A50 指数点位 | MSCI Index API 仅限已授权数据；Cboe Global Indices Feed 含 MSCI/FTSE 通道，询价授权 | 实时=授权 | 无免费档 | ❌ 授权阻断（只能用 ETF/期货代理） |
| iTick（聚合商） | CHN50(SG)、外汇含 CNH、港股 ETF | 免费注册密钥，REST+WebSocket，**个人用途** | 宣称实时（未实测） | 5 REST/分钟、1 WS 连接、3 订阅 | ⚠️ 待所有者注册+盘中实测 |
| AllTick（聚合商） | CHA50 为 CFD（**非 SGX 期货本体**） | 免费注册密钥 | 宣称实时 | 10 次/分钟、仅 10 个演示品种（不含 A50）、7 天有效 | ❌ 演示档不含目标标的 |
| 台期所 TAIFEX OpenAPI | 台指期货等（无中国指数期货） | 免费无密钥，OGDL-1.0 | 日终/T+1 逐笔 CSV | 未公布限额 | ⚠️ 与 A股联动无关，仅备查 |
| Webull HK OpenAPI | 港股 ETF LV1 免费；A股(互联互通) LV1 免费但境外延时 15 分钟、内地不可用 | 须开户+OpenAPI 单独订阅 | 港 LV1 实时 / A股延时15分 | 账户制 | ⚠️ 需所有者开户决策，本轮不推进 |

## 实测证据

- 台交所 `GET https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL`
  2026-12-19 抓取返回 2026-12-18（民国 1151218）全市场日线，含
  006207 收 29.43 TWD、00636 收 25.02 TWD、00637L 收 16.22 TWD 等，
  与搜索侧日线一致。适配器以此真实回包字段为据（民国纪年转换、空值/重复/
  高低价矛盾整组 invalid、日期不符 stale、不标 realtime）。
- 适配器本地自测（node，无网络）：TWSE 解析 ok/stale/missing、非法日期
  `1150230→null`、Frankfurter 解析标注 `offshoreCnh:false`、iTick 无密钥
  返回 `missing/owner-api-key-required`，全部符合预期。
- 未实测项如实登记：iTick 实时性与 CNH 覆盖、Frankfurter v2 实际回包形态
  （适配器为防御式解析）、港/新/日三所任何实时通道（均被牌照/费用阻断，
  未尝试绕过）。

## 对天枢的用法建议（待主工程/所有者决策）

1. 日终联动校验：台股 A股 ETF（00636/006207）收盘方向 vs A股当日收盘，
   作复盘/次日情绪参考；**不得**进盘中信号（时延为日级）。
2. 盘中 A50/CNH 若确需：唯一零费用候选是所有者本人注册 iTick 免费密钥
   （个人用途、3 订阅正好覆盖 CHN50+USDCNH+2823），注册后须盘中实测
   时延、与 SGX 官网延时价交叉验证，再决定是否接入；AllTick 免费档
   不含 A50 且为 CFD 口径，不建议。
3. MSCI/FTSE 指数点位不要抓取冒充：用 2823/3188/00636 等 ETF 代理并
   标注代理口径。

## 来源

- HKEX 延时数据要求：https://www.hkex.com.hk/Services/Market-Data-Services/Real-Time-Data-Services/Data-Licensing/HKEX-IS/Market-Data-Vendor-Licence/Delayed-Data-and_or-IIS/Requirements/Business-Requirements-for-Information-Vendors?sc_lang=en
- HKEX 费用表：https://www.hkex.com.hk/-/media/HKEX-Market/Services/Rules-and-Forms-and-Fees/Rules/Market-Data-Fees/SEHK_Market-Data-Fees-for-Retail-Participation.pdf
- SGX 市场数据政策(2026-07-01)：https://api2.sgx.com/sites/default/files/2026-03/Singapore%20Exchange%20Limited%20%28SGX%29%20Market%20Data%20Policy%20%28Effective%201%20July%202026%29_0.pdf
- TWSE OpenAPI 说明：https://signal-lab.qdt.ai/datasets/twse-openapi-daily-trading
- JPX J-Quants 定价：https://apis.io/plans/jpx/jpx-plans/
- MSCI Index API：https://www.msci.com/documents/1296102/1359536/MSCI-IndexAPI-cfs-en-03.pdf/545fff43-1a3f-33fd-11f5-fa4ce6567a6d?t=1579882096197
- Cboe 全球指数 feed：https://ww2.cboe.com/us/indices/accessing-index-data/
- iTick CHN50：https://itick.org/indices-api/chn50-sgx-sg ；免费档额度：https://itick.org/
- AllTick 定价：https://alltick.co/pricing ；指数页：https://alltick.co/products/indices-api
- Frankfurter：https://signal-lab.qdt.ai/datasets/frankfurter
- Webull HK 行情权限：https://developer.webull.hk/apis/docs/market-data-api/overview/
