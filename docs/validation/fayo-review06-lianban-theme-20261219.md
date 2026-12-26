# REVIEW06 连板网题材字段验证（2026-12-19）

本地 #1149 源，未推送、未合并、未部署。当前剩余320（父级口径），本批不改计数。

## 字段核验结论：题材字段真实存在
- 复盘页（lianban.net/days/2026-12-17.html，抓取核对）：「热点题材」按题材分组，含题材名、涨停家数（如机器人概念12家/数字经济7家/端侧AI 5家）、题材龙头（★）、逐股题材标签、驱动逻辑；当日主线含主线板块/驱动逻辑/板块龙头。
- MCP（lianban.net/mcp，免凭证）：get_daily_review 含「热点题材及涨停家数」，引用须署名“连板网”并附页面链接；另有 get_lhb/get_stock_history/list_trade_dates，get_emotion_mainlines 为 SVIP 专享不采用。
- 题材源链页面自述：今日开盘啦（含盘中梯队）→今日复盘网→上一交易日已确认标注；涨停数采用开盘啦聚合数。二次聚合，不计独立源；上游是否完整覆盖北交所页面自述未确认。

## 两个未通点（如实，不冒充已接通）
1. 程序化直连未通：本机 curl 复盘页返回0字节、MCP initialize 30秒超时。浏览器抓取可读≠生产可取数；解除需国内出口/宿主侧取数或源站放行后实测 JSON/CSV 开放下载端点。
2. CC BY 4.0 授权原文未在页面文本核到：仅见「JSON/CSV 开放下载」与 MCP 署名要求。此前 wave6 登记的 CC BY 4.0 免费商用说法待源站授权页确认，确认前不作正式授权/签收依据；署名+链接按已见要求强制执行。

## 落地
- muse-p1a-public-supply.mjs：REVIEW06_THEME_SOURCES 连板网条目更新为 fields-verified-fetch-blocked 并登记上述核验；新增 normalizeLianbanThemes 宿主注入归一（题材名/涨停家数/龙头→REVIEW06 themes 形状，caliber=theme、claimedTheme=true、强制署名；畸形/串日/重复/拒绝信封整批未判定）。
- 现供 REVIEW06 仍为涨停池 hybk 行业聚合 caliber=industry、claimedTheme=false，未冒充题材；连板网行注入后可切换题材口径。
- 测试 muse-review06-lianban-theme 3项 + public-supply103 + closure116 合跑 10/10 pass。

## 差最后一步
宿主/国内出口实测连板网 JSON/CSV 或 MCP 取数通路 + 源站 CC BY 授权原文确认；两者齐备后 REVIEW06 转题材口径供数并复跑116审计裁决。外部替代：同花顺扶摇本人Key、主工程裁决行业口径。
