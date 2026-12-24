# wave20 第8路：core-chain 与 source 桥接线只读核查

- 日期：2026-12-19（Asia/Shanghai）
- 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，只读核查；未改共享代码、未推送。本文件为本路唯一写入。
- 对象：`V6_BO/public/nova/muse-core-chain.mjs`（1258 行）、`muse-source-core-bridge.mjs`（390 行）、`muse-source-field-router.mjs`（663 行）及 30 个 `muse-source-*.mjs`、调用方 `muse-candidate.html`。
- 结论先行：**桥本身实现完整且测试全绿，但没有接进任何页面/入口——source 层至今零生产调用者；候选页仍直连核心链写死的新浪主+腾讯备串行链。** 桥接线状态 = 模块级完成、页面级未接通，不计入业务闭环/签收（两模块 acceptance 均恒 `not-formally-accepted`）。

## 1. 接线现状（谁调用谁）

| 模块 | 非测试调用者 | 证据 |
|---|---|---|
| `muse-core-chain.mjs` | 仅 `muse-candidate.html:192` import `runCoreChain, deriveCoreInputs`，`:961/:977` 实调用 | 全仓 grep：其余引用均为 test 或注释 |
| `muse-source-core-bridge.mjs` | **无**（仅 `test/muse-source-core-bridge.test.mjs`） | grep `source-core-bridge` 全仓仅测试命中 |
| 30 个 `muse-source-*.mjs` | **无页面/入口调用者**；彼此互引 + 测试（每文件 callers 0–4，`muse-source-wave7.mjs`、`muse-source-cloud.test.mjs` 为 0） | `grep muse-source- public/nova/*.mjs` 排除 source 自身后为空；candidate/live-entry/integration-hub/wiring-shell 均无引用 |
| `muse-live-entry.mjs` | 不引用 core-chain/source（只接 dispatch-truth/semantics-423/batch72） | 文件头自述不接正式入口 |

即：桥头注释自述的「此前 source 模块零调用者、核心链写死新浪主+腾讯备」在**页面层依然成立**；桥只把这件事在模块层解决了，`runRoutedCoreChain` 无人调用，`fetchersByField` 无真实取数器注入方。

## 2. 核心链现状（muse-core-chain.mjs）

- 导出：`deriveCoreInputs`(:98)、`coreChainSummary`(:466)、`auditCoreMarketTimeliness`(:526)、`runCoreChain`(:585)。
- 报价链写死：新浪主源 `fetchSinaQuotes`(:635) → 主源非 ok 时腾讯备 `fetchTencentQuote` 故障切换标 failover 单源(:646) → `crossCheckQuotes` 双源对照(:932)，未验证进 `missingInputs: single-source-no-backup`(:934)；另有 stale 备份复核(:710)。分时/资金/板块/指数/日线/基本面/K线各有独立 `*FetchImpl` 注入位，候选页全部以浏览器 `fetch` 注入（candidate:977 起）。
- 候选页接线真实：点击时并行取 strategy36/paper/ledger/state/push-log/pick-review/holdings/learn-status/receiver/capital-policy/risk-center 真实回包 → `deriveCoreInputs` → 四域闸门 `linkFourDomainCore` 隔离复核 → patch 进 `runCoreChain`，结果含 wired/missing 如实展示；`staleCore()` 防慢旧覆盖新结果。
- 纪律：毫秒 epoch 才认时点、unknown 不造 value、research 候选不转 hit、受理≠实收、brokerVerified 非 true 不判可交易——注释与实现一致（抽查 derive/run 两段）。

## 3. source 桥现状（muse-source-core-bridge.mjs）

导出：`planParallelDispatch`(:47)、`dispatchFieldParallel`(:91)、`mergeQuoteResults`(:143)、`gateMainForceResults`(:210)、`buildSpeedAnomalyEvidence`(:267)、`runRoutedCoreChain`(:290)，常量 `QUOTE_DIVERGENCE_PCT=0.5`、`QUOTE_AGREE_WINDOW_MS=15000`（与核心链 MD07 同口径）。

- 计划层：按场景默认字段表（6 场景）调 `routeField`；pending 不分发、unhealthy 不分发、同上游家族只分发首个（不计独立备份），其余如实登记 `notDispatched` 原因，零分发字段出 warning。
- 分发层：全部取数器先启动再 `Promise.allSettled` 式等待；单源抛错/超时/畸形/模拟标记/串股只隔离该源；无取数器标 `no-fetcher-wired` 不造数；local-compute 源不取数。
- 合并/门禁：报价按路由序选首个新鲜 ok，独立家族同时点（≤15s）价差 ≤0.5% 才 verified，超限标 conflict 不挑赢家，主源挂切备标 failover；未来报价（>2s）、场景过期报价拒绝。主力只收口径明确的 vendor-calculated，proxy/口径未公开/粒度错位拒绝或保留登记，经 `normalizeMainFlowBatch` 分组归一不跨厂商造值。自算涨速恒标 calculated+实际窗口，厂商涨速只作补充不进决策。
- 接核心链：`runRoutedCoreChain` 字段间与字段内均并行，series 归一后实进 pipeline（调用方已给不覆盖），路由证据进 wired、冲突/缺失进 missing 与桥门禁（blocked），不升级核心裁决；路由报价与核心链报价同时点冲突单独登记 `routed-quote-conflict-with-core`。
- 路由注册表实测（node 只读导入）：25 源 + 10 excluded；readiness 分布 ready 7 / ready-with-risk 2 / daily-ready 5 / pending-owner 10 / pending-intraday 1；`validateRegistry()` ok、issues 空。
- 六场景分发数实测：full-market-10m 各字段 1–4 源；focus-5-10s 1–4；decision-15s 1–3；daily-postclose daily 9；crosscheck quote 5。**异常：sector-watch 的 quote 分发数为 0**（有 warning），该场景报价无可分发源。

## 4. 测试证据（只读运行）

`node --test test/muse-source-core-bridge.test.mjs test/muse-core-chain.test.mjs`：**69/69 pass，0 fail**（约 24s）。桥 7 组用例覆盖计划/并行隔离/报价合并/主力门禁/自算涨速/接核心链/冲突门禁。注意：这是模块级证据，取数器为测试注入，**不证明真实源已接通**。

## 5. 缺口与风险（按严重度）

1. **桥未接页面**：`runRoutedCoreChain` 零生产调用者，候选页仍走写死新浪+腾讯串行链；126 数据源筛选/多源融合/故障切换在业务界面实际未生效。接线需在 candidate（或正式入口）注入真实 `fetchersByField`（各 source 适配器解析后记录）并展示桥门禁/wired/missing——属共享文件改动，本路未动，待统一攒批。
2. **路由报价不进核心链**：桥只把 series 注入核心链，quote/mainForce 仅作对照与门禁，核心链仍自行新浪+腾讯取数——接通后会双份取数且两套报价口径并存；`usableForDecision`（桥）与核心链 verdict 互不约束，页面若只看核心链 summary 会漏掉桥 blocked。
3. **多数字段分发结果被丢弃**：`runRoutedCoreChain` 只消费 quote/mainForce/riseSpeed，orderBook5/sector/batch/focus/daily/boardAnomaly/stockAnomaly 即使分发成功也不进 wired/missing/证据（仅 pending/零分发登记），接通后这些字段等于白取且无痕。
4. **sector-watch quote 零分发**：场景默认含 quote 但无 ready 源，计划层只出 warning；若页面按该场景运行，报价恒 `routedQuote:not-dispatched`，需确认是注册表 readiness 口径问题还是场景字段表问题。
5. **pending 占比高**：25 源中 pending-owner 10 + pending-intraday 1，ready 系仅 14；mainForce 各盘中场景仅 1 源可分发（单源无对照），与「主力不冒充」纪律一致但可用性弱，如实登记即可。
6. **`muse-source-wave7.mjs` 零调用者**（含测试），疑似孤儿模块，待主工程确认去留；`muse-source-cloud.test.mjs` 放在 public/nova 而非 test 目录，与其余测试布局不一致。

## 6. 未验项（如实登记）

- 真实源取数器注入后的盘中实收（全市场 10 分钟/重点 5–10 秒/决策 15 秒）未验——无注入方，无法验。
- 候选页核心链真实回包逐卡、正式入口集成、真机双端未在本路范围复验。
- 本路未改任何共享文件、未推送、未合并；正式签收增量为 0。
