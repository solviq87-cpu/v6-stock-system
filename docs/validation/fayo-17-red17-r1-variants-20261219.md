# 17 下一波：红队复验 R1 变体刷绿整改（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 未合并、未部署、未推送（待中央统一攒批串行推送），零新增费用。
> 转完整 **0**，326 还剩 **326 项**，正式签收 453/1229 新增 0，不虚报。
> 依据：`fayo-red17-recheck-20261219.md` 高组 R1 同根因变体。

## 原反例（整改前实测全 `ok/green:true`）

基线 `{id:'X1',ok:true,state:'ready',wired:true,value:1}` 叠加任一：
`CountsAsReal/SIMULATED/Stale/STALE/IsSimulated:true`（键名大小写绕过）、
`stale/ok:false` 深埋 10 层、600 节点填充后置 `meta:{ok:false}`
（封顶静默放行）、`meta:{countsAsReal:true}`（嵌套不降级）、
`success:'false'`、`responseVerified:0`、`proof:'Isolated'`、
`level:'Partial'`、`issues:'boom'`、`missing:'price'`、
`conflicts:'x'`（字符串/非布尔降级信号不认）——14 组全刷绿，
且该层已接正式入口 `muse-live-entry`。

## 整改（`V6_BO/public/nova/muse-hub-shape.mjs`）

1. **键名真源归一**：降级门与证据判定全部改走真源
   `normalizeEnvelopeKey`（大小写/全角/下划线/同形字同口径），
   禁精确键名匹配；`counts_as_real`/全角 `ＣｏｕｎｔｓＡｓＲｅａｌ`
   与 `countsAsReal` 同口径降 partial，META 证据集同步归一。
2. **嵌套扫描封顶 fail-closed**：深度 >6 或节点 >500 记
   `nested-scan-truncated` 降未判定，不再静默当无拒绝；不可读
   同理。命中取严排序（拒绝 > 截断/不可读 > 过期 > 隔离），
   深埋拒绝不再被先遇到的模拟标记遮蔽成较轻结论。
3. **嵌套同口径**：任意嵌套层 `countsAsReal`（true 声称/false
   隔离证明）、`proof` 含 isolated/simulated/mock/demo、
   `level` partial 前缀，与顶层同降 partial；嵌套
   `success/responseVerified` 非明确真值按拒绝。
4. **字符串/非布尔降级信号**：`success/responseVerified` 存在但
   非明确真值（`'false'`/0/垃圾值）降 partial；`proof:'Isolated'`、
   `level:'Partial'`（含变体键 `Level`）大小写不敏感降 partial；
   `missing/conflicts/violations` 非数组有实质值按形状残缺降
   未判定（`missing:[123]` 非字符串条目同理），`issues` 非数组
   有实质值降 partial。`OK:false` 变体键与 `ok:false` 同按矛盾拒绝。
5. **汇总降级表同步**（复验 R2 中组顺带）：`summarizeHubShapes`
   复核表补齐 R1 全部 issue（simulated/stale/counts-as-real/嵌套/
   截断/ok-missing 等），未知 issue 与自报 ok 矛盾至少降 partial；
   非 ok 行的正常留痕（如 partial 行 `ok-missing`）不重复降级。

## 原反例复跑（整改后）

- 键名变体：CountsAsReal/counts_as_real/全角→partial，
  SIMULATED/IsSimulated→partial，Stale/STALE→undecided。
- 深埋 10 层 stale/ok:false、600 节点后置 ok:false→undecided
  （`nested-scan-truncated` 留痕）。
- meta 嵌套 countsAsReal true/false→partial，meta success:'false'
  →rejected。
- success:'false'/0、responseVerified:0、proof:'Isolated'、
  level:'Partial'、issues:'boom'→partial；missing:'price'、
  missing:[123]、conflicts:'x'→undecided；OK:false→rejected。
- 真绿不误杀：干净基线、simulated/stale:false + success/
  responseVerified:true + level:'full' + 空清单仍 `ok/green:true`
  （acceptance 恒封顶不签收）。注：`missing:0` 非数组按形状残缺
  降未判定（fail-closed 口径，计数语义 owner 须改数组或中央裁决）。

## 验证

- 永久回归：`V6_BO/test/muse-hub-shape.test.mjs` 新增测试 13
  （23 组变体 + 截断留痕 + 真绿不误杀 + 汇总 issue 同步），
  全文件 **13/13 pass**。
- 关联：`muse-live-entry.test.mjs` +
  `muse-architecture-convergence.test.mjs` **20/20 pass**
  （含真源键名归一门禁）。
- 未验：真实后端回包、自然盘中、真机、飞书实发、真实写闭环；
  全量回归与统一推送归中央。完整伪造行+伪造 detail 的汇总固有
  边界（复验 R2 登记）未变：allGreen 不得当来源可信证明。
