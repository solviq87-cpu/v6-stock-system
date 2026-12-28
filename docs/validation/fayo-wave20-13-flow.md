# Wave20 第13路只读核查：flow-market-pool-stock 与 22 池入口（2026-12-19）

范围：本地源 `~/workspace/fayo-frontend-wiring-src`，只读核查
`muse-flow-market-pool-stock.mjs`、22 池派生 `poolBoard/POOL_DEFS`
及页面入口；未改共享代码、未推送。离线探针 + 专项测试实跑，
无真实回包/盘中/真机证据，不计签收（正式签收仍 453/1229，新增 0）。

## 入口地图（实测）

- 本地源内只有两个页面：`muse-candidate.html`（候选页）、
  `muse-wiring-preview.html`（预览页）；无 `muse-live.html`，
  正式入口未集成，与既有登记一致。
- 22 池真源：`muse-wiring-shell.mjs` `POOL_DEFS`（272 行起）恰 22 池，
  与 `muse-wiring-batch1.mjs` `POOLS22` 名称/顺序逐一一致（探针
  `namesMatch=true`）。构成：ranked 1（系统精选）、focused 1（重点跟踪）、
  limits 1（涨停图谱）、state 派生 12、route 7
  （`/api/quant-picks`、`/api/auction-resonance`、`/api/intraday-strong`、
  `/api/v6/matches`、`/api/wash-trend`、`/api/preseal`、`/api/shortline`）。
  editOnly 6 池：一进二/二进三/连板接力/洗盘观察/封板前哨/短线信号。
- 候选页入口：初始/`btnRefresh` → `refreshAll()` → `loadMarket()`
  （`/api/state` 定 sessionRole/tradeDay）→ `loadPools()` 串行取
  view 4 路由 / edit 7 路由（单池失败不写入 payload、401 走 clearAll）
  → `poolBoard(payload, sessionRole)` 渲染 22 池按钮（仅有行池可点）
  → 点行代码 `selectStock`；`#secPools` + 步骤条 step2 + 底栏
  「股票池」均只滚动定位。hash `#pool=<池名>&code=<6位>` 初始解析，
  pool 须在 POOLS22 白名单、code 须 6 位；无 `hashchange` 监听，
  运行中改 hash 不生效（仅刷新时）。
- 流程入口：`#secCoreChain` 内 `btnFlow`「运行市场→池→选股→K线流程」
  （不在 1–4 步步骤条内）。点击时快照 state/poolPayloadAll/K线/analyze，
  edit 且交易日合法才新鲜取 `/api/research/strategy36`（view 不发请求），
  代际号+身份代际+代码三重防旧结果写回；结果进 `createFlowArchive`
  同股同日归档，旧 at 不覆盖、被拒不展示（有保留新结果则显新结果）。
- 预览页入口与候选页不一致：`bpool` 只取 `/api/state`+`/api/v6/matches`
  后 `poolBoard(payload, sessionRole)`，其余 6 个 route 池恒 missing
  （文案已明示「手动查档 archiveOnly=1」）；且不传 expectDay（见缺陷 4）。

## flow 七步口径（muse-flow-market-pool-stock.mjs，203 行）

market → pools → select → patterns（六形态日线复算）→ fourteen
（独立复算）→ rules36（研究口径，评估须 ≥36）→ kline-basis
（三依据齐备才 ready）；全步 ready 才总 `ready`，且恒
`acceptance='not-formally-accepted'`、judgement「依据齐备，待主工程
正式判定」。拒绝回包经 `payloadRejection` 真源判定；串股/串日/非日线/
交易日缺失一律 undecided。归档深冻结副本、at 畸形/未来拒绝
（batch85 已修）。专项测试实跑：flow 5 + pool22 5 = 10/10 pass。

## 探针确认的问题（未修，待主工程裁决/后续批次）

1. **pools 步 ready 门槛为 ≥1 个有数据池**：探针仅 1 池 ready、
   21 池缺档/无权时 pools/select 均 ready，summary 如实写
   `1有数据/0空池/22池`；现有测试亦断言 ready=1 且总 state=ready。
   与「22池全量回包/齐备」表述有落差：view 角色 6 池恒 forbidden、
   空池不阻断，`ready` 实为「至少一池可用」而非 22 池齐备。
   建议改名 partial 或要求非 forbidden 池全部 resolved
   （ready/empty）才 ready，二选一须主工程定口径。
2. **market 步无日期即 ready（新鲜度未验证）**：市场日期只查
   `dashboard.date/date/tradeDate/day`，不认候选页 state 的
   `currentQuote.tradeDate/marketClock.day/snapshotDay`；日期缺失时
   探针 undated 指数直接 ready，显式旧日才 undecided。与 pools
   （expectDay 已知无日期判 missing）、patterns（无交易日整组
   undecided）的 fail-closed 口径不一致。且 `btnFlow` 传
   `daySnap=tradeDay`（state 自报 marketClock.day）而非
   `trustedTradeDay()`：旧 state 整链可按旧日 ready（页面显旧
   交易日、不冒充今日，但 ready 语义需明示为旧日依据）；
   跨日仅靠 visibilitychange 失效，页面常开跨零点不触发。
3. **归档接受伪造 ready 对象**：`createFlowArchive.put` 只验
   code/day/at，探针 `{state:'ready',steps:[...]}` 直接入档。
   候选页内仅存流程结果、无外部写入面，风险低；但模块已导出，
   后续消费者若信任 `get()` 须先验 id/steps/state 结构。
   归档亦无容量上限（页面生命周期内同股同日一条，可接受）。
4. **poolBoard 无 expectDay 时旧 route 池 ready**：探针
   tradeDate=2020-01-01 的 quant 池无 expectDay 时 ready、
   传 expectDay 时 stale。候选页 loadPools 不传 expectDay，
   靠 poolBoard 默认取 `state.marketClock.day` 兜底——state
   缺失/无 marketClock 时 route 池任意旧日 ready，与 flow
   （传 expectDay=day）同页两口径；预览页 bpool 同样不传。
5. **patterns judged=0 仍 ready**：无主工程阈值时六形态仅结构
   指标、judgement 明示未判定，但 step/kline-basis/总 state
   均可 ready。文案已披露，属「证据齐备≠形态判定」语义，
   与缺陷 1 同类，建议总判定文案区分「依据齐备/形态未判定」。
6. **模块层不设角色门**：flow 的 role 只传 poolBoard；
   strategy36/analyze 载荷只要传入即消费，view 角色亦然。
   候选页取数层已门控（36 仅 edit 发请求、apiGet 权限守卫），
   属纵深防御缺口，非现行泄漏。
7. 入口体验/一致性小项：loadPools 串行 4–7 路由、单路超时 10s，
   最坏约 70s 才出 22 池（无逐池渐进渲染）；step2 无论
   ready=0 与否都标 done；meta 把 stale/simulated/error/locked/
   forbidden 统称「缺档/锁定/无权」；空池/缺档池按钮 disabled，
   无法点开看 label 详情（hash 预选时 renderPoolRows 可显）；
   池行仅显前 100 无分页/搜索；刷新中 btnFlow 不禁用，
   可用新 market/day + 旧 poolPayloadAll 拼快照（同日时不被
   expectDay 拦下，跨日会被判 stale/missing，fail-closed 大体成立）。

## 已核对无误 / 既有登记更正

- 空 payload：view = missing 16 + forbidden 6，edit = missing 22，
  恒 22 池、不计 0、不抛错；null/非对象入参归一 undecided。
- 池行中央过滤（poolResult）：同池同 code 去重（探针 3 行→2）、
  非六位/BK 板块码、未来/非法日历日、pct 越界、负量额、模拟/拒绝行
  均过滤，全坏判 error 不计 0；symbol-only 行保留且 select 可命中。
  注：`fayo-pool22-offline-20261219.md`「同池重复 code 不去重」
  登记已过时（batch79 后已去重），后续引用以代码为准。
- candidates 回包、state 无行数组、limits 旧档、closeSession
  优先、snapshotDay 与 marketClock 矛盾判 stale 等既有修复在位。
- select 只认 ready 池命中，hits 带池名/原因/tradeDate；
  relay-second 为 lianbanList 子集、与 relay-next 重叠为原设计。

## 未验（如实登记）

正式入口集成、22 池真实回包逐池形状、自然盘中时效、view/edit
真实会话、真机双端、飞书实发均未验；本路仅离线逻辑与入口接线
核查，结论不升级签收、不申请交付。
