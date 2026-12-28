# 02 供数切换（2026-12-19）

分工：01–03 行情/供数/切换/缓存调度中的 02（多源切换）。

## 核查发现（原反例）
1. `quoteBatch` 腾讯主源抛错/空回/部分缺失时整批 `missing`，新浪只做抽样校验不补缺——全市场扫描主源一挂全丢。
2. `track` 把腾讯空 `quotes` Map 计为成功健康（假健康），连续失败永不累计，熔断/切换永不触发。
3. 供数健康只登记不回馈分发：坏源每轮被重打。正式入口 `muse-live.html` 未传 `healthySourceIds` 给 `runRoutedCoreChain`，且 quote 字段被页面直连腾讯/新浪覆盖、绕过供数健康记账（中央文件，本批未直改，待中央接线）。

## 本批修复（`V6_BO/public/nova/muse-source-supply.mjs`）
- `quoteBatch(codes,{crosscheck,failover,targetDay})`：主源失败/空/部分缺失时新浪按 500/片只补缺失代码（缺哪批补哪批），补缺行标 `source:'sina', failover:true` 不冒充腾讯行；补缺须同目标日串日不收；双源全挂如实 `missing` 列名不填零；返回 `coverageRatio/failover{attempted,filled,reason:primary-failed|primary-empty|primary-partial-missing}/primaryError`。无缺失时保留原新浪抽样校验。
- `track`：空报价集（Map/对象）判失败 `empty-quotes` 不计健康；失败统一记 `lastFailAt`。
- 熔断切换：连续失败 ≥3 熔断 30 秒，`fetchersByField` 分发直接跳过坏源（不打源、不计尝试）由备源供数；冷却后放行探活，成功清零、失败续熔断；未探针源不熔断。新增 `circuitOpen(id)` / `dispatchableSourceIds()`（供路由 `healthySourceIds` 入参；`healthySourceIds()` 仍只报实测健康）。

## 验证
`node --test muse-source-supply + muse-source-core-bridge + muse-market-scheduling + muse-source-batch-failover`：51/51 pass。新增 3 条永久回归：主源空回切新浪补缺、双源全挂 missing、熔断跳过+冷却探活。

## 未接/未验（如实）
- `quoteBatch` 仍无生产调用者；全市场 10 分钟扫描真调用链待中央/01/03 接线（调度器 `MarketScheduler` 已有 pickSource/reportOutcome 主备逻辑，与本层熔断口径一致：3 次熔断）。
- 正式入口 quote 直连覆盖绕过健康记账、未传 `dispatchableSourceIds()` 给路由——待中央改 `muse-live.html`/`muse-candidate.html`（并行编辑中，本批避冲突未动）。
- 盘中真实切换（主源风控/超时/旧价）未验，下一交易日按已定方案实测；326 转完整不虚报（本批 0），未合并未部署，待统一攒批推送 #1149。
