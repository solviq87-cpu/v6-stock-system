# 06 下一波：quoteBatch 调用链接通（2026-12-19）

02 遗留三项：`quoteBatch` 无生产调用者、正式入口 quote 直连绕健康
记账、未传 `dispatchableSourceIds`。本批接通，未推送/未合并/未部署，
只 #1149 本地源，待中央统一攒批。

## 改动

- `muse-source-supply.mjs`
  - `fetchersByField` 新增 `batch` 字段真取数器（腾讯入口，
    `quoteBatch` 内新浪补缺/校验，行标 `source/failover` 不冒充；
    codes 由桥 ctx/建表 ctx 传名册，缺省单股；同轮 memo）。
  - 新增 `scanFetchBatch({source,codes,targetDay})` 供 03
    `ScanExecutor` 注入：调度选 sina 走新浪整批（`primarySource:'sina'`，
    不回头重打腾讯，`failover.reason='scheduler-backup-sina'`），
    选 tencent 走主+补缺；返回 `{rows,...}` 供逐码对账，缺码不填零。
  - 修真缺陷：`track` 空报价判定把 `quotes` Map 当空对象
    （`Object.keys(Map)` 恒空），批量成功反计失败、三批后误熔断
    腾讯；Map 排除对象形判定。
- `muse-source-core-bridge.mjs`：本地自算（`local-compute`）不受
  供数健康清单过滤——`dispatchableSourceIds()` 只含供数源，
  原样传路由会误杀自算涨速/异动引擎。
- `muse-integration-hub.mjs`：`runMarketSupplyCoreChain` 未显式传
  `healthySourceIds` 时默认 `s.dispatchableSourceIds()`（熔断源路由
  跳过、未探针首探放行）；新增 `codes` 入参透传 batch 名册；
  结果附 `supplyDispatchableSourceIds`。
- `muse-live.html` / `muse-candidate.html`：删除 quote 页面直连
  覆盖（`fetchTencentQuote`/`fetchSinaQuotes` 及导入），整表走供数
  单例 `fetchersByField`（健康/熔断/同轮 memo 与五档/重点共用），
  `runRoutedCoreChain` 传
  `healthySourceIds: coreMarketSupply.dispatchableSourceIds()`。

## 验证（假回包，不联网）

- 新增 `test/muse-06-quotebatch-wiring.test.mjs` 5/5：batch 经桥
  真分发+健康记账、ScanExecutor 经 scanFetchBatch 真拉批+选备源
  零腾讯请求、熔断路由跳过+自算豁免、hub 默认可分发源+batch
  证据、双入口无直连断言。
- 关联 70/70：source-supply / core-bridge / market-scheduling /
  central7-hub / live-formal-entry / live-ui-restore /
  candidate-entry / batch91；module12-source 旧展开断言更新为
  新直连供数写法后 8/8（含本批）。

## 未验（如实）

- 盘中未验：全市场 10 分钟连续两轮、异动插队 5–10 秒、15 秒
  未判定、主源真实风控切换，待下一交易日实测。
- 正式入口全市场名册来源（权威 roster）未接：batch 名册由调用方
  ctx 传，页面核心链仍单股场景；ScanExecutor 页面触发面未建
  （执行器+适配已通，触发归中央/调度集成）。
- 326 转完整 0、还剩 326，签收 453/1229 新增 0，不虚报。
