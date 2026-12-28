# 326 主任务 20 路之 19：63 提取器逐条供数（2026-12-19）

> 边界：只改 `muse-p1a-closeout.mjs`（owner）+ 本路专项测试 +
> 本凭据；未改中央文件（live-entry/hub/dispatch-truth/live.html）、
> 未推送、未合并、未部署、零新增费用。63 与 326 交集 0
> （P1-A 116 内），**不计 326 转完整：转完整仍 0/326、剩余
> 326，正式签收 453/1229 新增 0**。partial ≠ 转完整/签收，
> acceptance 恒 not-formally-accepted。

## 结论先行

提取判定此前已接（任务 D），本波补的是**供数翻译断点**：
真实回包形状到了 owner 却被丢弃/误判的三处已打通，63 条逐条
供数清单机器可读（`P1A_SPEC63_SUPPLY`），宿主/中央按清单取数
即可逐条复跑，不再靠猜字段名。

## 改动（owner 文件内）

1. **逐条供数清单** `P1A_SPEC63_SUPPLY`（63 条）：池 22
   （poolBoard+denominator，含 poolSource/poolRoute/分母来源
   口径）、路由语义 16（route-table + 声明路由）、无路由语义
   25（direct-view）；每条带 required。`dispatchP1a` 63 条
   结果附 `supply` 同源清单。
2. **池分母供数**（此前恒缺）：路由池 `totalScanned` 在
   poolBoard 行 `meta` 里、旧代码只读行顶层——现多源收集：
   行/meta、路由回包、`/api/state` 池对象/收盘卡/dashboard/
   ztReviewPoolMeta、宿主 `opts.poolDenominators[POOLxx|池名]`
   （数或 `{denominator|totalScanned|…,day,source}`）。
   口径：只认 denominator/totalScanned/totalStocks/
   universeCount/scannedCount（扫描/名册全集）；**totalSignals/
   total/count 不是分母**（防 count<=denominator 恒真）；
   串日分母拒绝、非法（负/小数）不供、多源不一致标 conflict
   且不取其一；来源逐项标注 `denominator<=…` +
   `denominatorSupply{value,source}`。
3. **路由回包形状翻译**：信封 `result`/`data` 解包（内外同
   字段不一致标 conflict）、行容器别名（items<=rows/candidates/
   list/results/picks/stocks/alerts/records/logs/holdings，
   devices/indices/strategies/receipts/tiers/rules/conditions/
   bars/points/orders 同理）、标量别名（learnState<=state、
   sampleCount<=samples、marketFrozen<=frozen、page/pageSize、
   sampleSize/winCount/claimedWinRate/strategyVersion、
   auctionDay/nextDayReturnPct 等）；只在目标缺失且本条
   required 需要时补，逐项 `derivedFields` 标注。`count` 优先
   回包自报 `reportedCount`（与行数不一致由规格如实拒绝，不
   以行数派生掩盖），无自报才 `count<=items.length`。
4. **身份锚点供数**：code/accountId 缺失只认宿主会话
   `opts.code/accountId` 并标注 `(host)`；载荷自报与宿主不
   一致标 conflict（防串股/串账户）。
5. **逐条直供兜底** `opts.supplyById[id]`：路由表缺本条路由/
   无路由条目时宿主逐条直供，`payloadSource='opts.supplyById'`；
   已取回包不被覆盖。形状仍过同一翻译+规格判定。
6. **冲突取严**：供数 conflict（串日/多源/身份/信封/ctx 自相
   矛盾）不再被规格 partial 掩盖，降 `rejected`。

## 实测

- 新增专项 `muse-326-wave19-extractor63` **5/5**：63 清单
  22/16/25 分列+16 路由串路由逐条 missing；池分母 meta/
  state/宿主三源 partial 且标注；totalSignals 不算分母、串日/
  多源/非法分母如实；信封/别名翻译+信封冲突+reportedCount
  不一致拒绝；身份锚点/串账户拒绝/supplyById 兜底不覆盖。
- 关联回归：wave19+group-d+p1a-closeout+p1a-integration
  **34/34**；live-entry+hub-shape+p1a-medium21+p1a43+
  dispatch-truth **30/30**。
- `muse-architecture-convergence` 1 项失败在并行路文件
  `muse-backend-producers.mjs` 死 import（simulatedMarker
  零引用），非本路文件、按边界未改，待该路/中央处理。
- 未跑全量（20 路并行同目录改动中，待中央攒批统一全量+CI）。

## 剩余 / 阻断（如实）

- 供数翻译已通，剩**真实供数本身**：池分母真源（后端扫描
  全集/名册数逐池同日）、池成员资格后端候选真源、16 路由
  真实后端回包（lock/holdings/push-log/learn-status 等）、
  25 直供条目的视图载荷生产——均须登录会话/后端真值，
  开发侧不可自产，缺则 missing 如实不填零。
- 中央待办（本路只提需求不直改）：live-entry/hub 宿主把
  `poolDenominators`（名册/扫描分母+day+source）与
  `supplyById`（无路由 25 条）接进 executionSupply 透传，
  并按 `P1A_SPEC63_SUPPLY` 逐条取数复跑登记。
- 未验：登录真实回包逐条、正式入口实测、真机双端、自然
  盘中、全量回归与 CI 终态、中央/主工程裁决。
