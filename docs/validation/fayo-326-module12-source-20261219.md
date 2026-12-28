# 326 模块12（source 供数）2026-12-19

## 根因（复扫实测）
- `muse-source-supply.mjs` 统一供数层此前仅 hub 转出口；正式入口
  `muse-live.html`/候选页只手工注入 quote 腾讯+新浪两源，
  mainForce/stockAnomaly/orderBook5/focus 路由有计划、无取数器，
  分发结果恒 `no-fetcher-wired`/missing。
- supply `fetchersByField` 捕获建表 ctx，桥分发 ctx 被忽略，
  切股后有串股/串日风险；quote/orderBook5 若同接会重复取数。

## 本批打通（复用已有适配器，不新增源/模块）
1. `muse-source-supply.mjs`：桥 ctx 覆盖建表 ctx；同一轮
   quote/orderBook5/focus 同源报价 memo 只取一次（不跨轮借旧价）；
   新增 `focus` 取数映射（重点股新鲜报价复用同轮回包）。
2. `muse-integration-hub.mjs`：新增 `runMarketSupplyCoreChain`
   驱动（supply 单例可注入保健康/限频），结果附
   `supplyHealth/supplyHealthySourceIds`；pending 源仍不分发。
3. `muse-live.html`+`muse-candidate.html`：单例
   `coreMarketSupply`，`fetchersByField` 并入统一供数面，
   页面原双源 quote 注入保留不回退。
4. 测试 `V6_BO/test/muse-326-module12-source.test.mjs`（3 项）：
   五字段真分发、主力门 usable、双源 verified、同源只取一次、
   pending 登记、桥 ctx 不串股、双入口接线断言。

## 验证
- `muse-326-module12-source` + `muse-source-supply`：14/14 pass。
- central-shared-wiring 第5项（core-bridge 真进候选链）：1/1 pass；
  同文件第3项 backend10 `isolated-ok` 失败为并行线既有问题，
  非本模块改动面，如实登记待中央收口。
- 未联网实测（假回包注入）；盘中东财主力/异动稳定性、重点股
  5–10 秒刷新、15 秒决策仍待下一交易时段。326 转完整 0，
  剩余 326，不虚报；待统一代理攒批推送 #1149，未合并未部署。
