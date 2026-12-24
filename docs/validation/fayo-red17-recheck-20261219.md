# 17号红队复验：R1/R2 修复 + 新模块生产消费（2026-12-19 晚）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 方法：独立内存探针（/tmp，不入仓）构造原反例+变体 + grep 生产
> 消费方 + hub-shape/架构门禁复跑。只审不改共享代码、未推送/
> 合并/部署、零真实写/通知。审计期间并行线仍在落盘，结论以
> 复跑时刻最新落盘为准。
> 裁决：**不通过**。R1/R2 原反例已关，但同根因变体仍可刷绿；
> 转完整 0/326，剩余 326，签收 453/1229 新增 0，干净轮次 0。

## R1 原反例：已关（复跑确认）

`countsAsReal:true`→partial、`simulated:true`→partial、
`stale:true`→undecided、`meta:{ok:false}`→rejected、ok 缺失→
undecided；干净绿仍可达。永久回归 hub-shape 12 例全过。

## 高：R1 同根因变体仍刷绿（已接正式入口 live-entry）

- **键名大小写/别名绕过**：`CountsAsReal:true`、`SIMULATED:true`、
  `Stale/STALE/IsSimulated:true` 均 `ok/green:true`。META 集已
  小写化（证据面修了），但 `flagOn/flagPresent` 仍精确键名匹配，
  降级门没跟上。真源已有键名归一（架构门禁「键名大小写/全角」
  用例），本层未复用。
- **嵌套深度/节点封顶即放行**：`stale`/`ok:false` 埋 10 层、
  或 600 节点填充后置 `ok:false`，均 green。封顶防环可以，
  但超限应 fail-closed 降级，不得静默当无拒绝。
- **嵌套 countsAsReal 不降级**：`meta:{countsAsReal:true}` green
  （顶层同键降 partial，口径不一致）。
- **字符串/非布尔降级信号不认**：`success:'false'`、
  `responseVerified:0`、`proof:'Isolated'`、`level:'Partial'`、
  `issues:'boom'`、`missing:'price'`、`conflicts:'x'` 均 green。
  其中 missing/conflicts 非数组应按形状残缺未判定，不得忽略。
- 守住：`simulated:'true'/1`、深 3 层 stale、数组内拒绝态、
  getter 抛错、wired 字符串、meta-only 无证据，均正确降级。

整改：降级门键名走真源归一（含大小写/下划线别名）；嵌套扫描
超限 fail-closed；嵌套 countsAsReal 与顶层同口径；success/
responseVerified/proof/level 走真源真值判定；missing/issues/
conflicts 非数组形状残缺降级。永久回归须含以上变体。

## R2 原反例：已关；变体仍有洞

已关：伪造行、green:false+id-mismatch、无 id、expectedIds
字符串/重复大小写、非数组 rows，均不全绿；干净行 allGreen。
架构门禁 13/13（distill13/14 死 import 已清）。

- **中：shapeIssues 与 verdict=ok 矛盾不降级**。行带
  `simulated-flag/stale-flag/counts-as-real-claim/ok-missing/
  nested-simulated/nested-ok-not-true` 且 verdict ok →
  allGreen:true。复核降级表只覆盖 id-mismatch 等少数 issue，
  R1 新增 issue 未同步。整改：降级表与 normalize 全部
  issue 同步，未知 issue 至少降 partial。
- **中（固有边界，须登记）**：完整伪造行+伪造 detail
  （detail 本身是自报绿原始结果）→ allGreen:true。汇总层
  无法区分真 normalize 输出与完整伪造，`summarizeHubShapes`
  只能防残缺伪造；消费方不得把 allGreen 当来源可信证明，
  须只汇总本进程 dispatch 产出行。当前该函数与
  dispatchHubShape/isHubGreen **生产零消费**（仅 hub-shape
  自身+测试，live-entry 只用 normalizeHubResult），接中央
  汇总前须先修 issue 降级表并写明来源约束。

## 新模块生产消费核查（grep 实证）

真进生产链（正式入口/hub/核心链有调用方）：
- `muse-scan-core-bridge`：live.html 建单例、核心链点击
  `startFullRound` 真调用（名册为页面回包汇总、非权威，
  已如实标注）；candidate 未接。
- `muse-source-core-bridge`：live+candidate `runRoutedCoreChain`
  真调用，hub 亦引用。
- `muse-distill13-supply-scan`：market-scheduling
  `runSupplyScan`、source-supply `buildSupplySnapshot` 真调用
  （经 ScanExecutor/供数链间接进正式入口）。
- `createPersistentLedger26`：live-entry 真构造+写面角色门，
  但仅 `ledger26Requested`/宿主注入时启用，默认不挂载——
  属「可启用」非「已启用」，不得报默认持久化已通。
- `muse-p1a-closeout`：hub dispatch 真引用。

仅注册未消费（不得计业务完成，凭据已如实
`formalEntryWired:false/countsAsReal:false/signoffDelta:0`）：
- `DISTILL_MODULES/DISTILL_WIRING`（distill-core/13/14/15/16 +
  supply-scan/feishu-cards 命名空间注册）：hub 外零消费方，
  只有注册测试。注册≠接线，口径如实，红队确认无虚报；
  但 14-feishu-cards 除注册外无任何调用方，飞书卡仍未进
  通知链（恒 not_sent 须保持）。
- distill14/15/16、distill-core 本体：除 supply-scan 间接
  引用 13/core/storage 外，策略计算/回测风控/快照无正式
  入口/核心链直接调用，待中央功能重叠裁决后接线。

## 未验

真实后端回包、自然盘中、真机、飞书实发、真实写闭环；
ScanExecutor 重复行/陈旧完整（旧 N3）、15 碎股/滑点
（旧 N4）本波未复跑，不等于已关。
