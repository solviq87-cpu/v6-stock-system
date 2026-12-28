# 02 下一波：红队 R2 summarizeHubShapes 伪造行全绿整改（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 未推送、未合并、未部署、零新增费用。转完整 **0**，326 还剩
> **326 项**，正式签收 453/1229 新增 0，不虚报。

## 原反例（修复前复现）

`summarizeHubShapes` 对形似已归一的行（有 `verdict`+`green`+
`shapeIssues` 键）直接信任自报、不复核：

- `{id:'X1',verdict:'ok',green:true,shapeIssues:[]}` →
  `allGreen:true, ok:true`
- `{id:'X1',verdict:'ok',green:false,shapeIssues:['id-mismatch']}`
  → 同样全绿
- `{verdict:'ok',green:true,shapeIssues:[]}`（无 id）→ 同样全绿
- `expectedIds:'A'`（字符串）被静默忽略，期望不符也全绿

来源：`fayo-red17-incremental-20261219.md` R2（高）。
`summarizeHubShapes` 生产零消费方（仅自身测试），本整改先修
判定本身，中央接汇总前不宣称已有汇总防线已接正式业务。

## 修复（`V6_BO/public/nova/muse-hub-shape.mjs`）

- 新增 `reverifySummaryRow`：凡带 `verdict`/`green`/`shapeIssues`
  任一键的行按「自报不可信」逐行复核；原始 hub 结果照旧先经
  `normalizeHubResult` 归一。
- 一致性校验：id 须非空字符串；`ok`/`green` 须布尔且与
  `verdict==='ok'` 一致；`shapeIssues`/`missing`/`reasons` 须
  字符串数组；`wired` 须布尔且 ok 行须 true；ok 行 state 须绿
  状态、missing 须空；`acceptance`/`signoffDelta` 封顶不符
  降级并复位。`id-mismatch`/`ok-state-conflict`/
  `conflicts-or-violations-present` 等拒绝类 issue 按 rejected
  取严，`id-missing`/`empty-payload`/`green-without-evidence`
  等按 undecided 取严。
- detail 复核：用行内 `detail` 原始结果重跑
  `normalizeHubResult(detail,{expectedId:id})`，结论取自报与
  复核更严者（只降不升，空载荷强制未判定不被洗回）；自报 ok
  无 detail 证据降未判定。事后篡改 verdict/green、detail 与
  自报矛盾均被打回。汇总不改写调用方行对象（复核行是副本）。
- `expectedIds` fail-closed：非数组、含非字符串/空条目、重复
  条目，或 opts 本身非对象，一律 `expectedIdsInvalid:true`、
  总判定至少 undecided、`allGreen:false`，不静默忽略。
- getter 抛错行降未判定不崩溃（`summary-row-unreadable`）。

## 验证

- 原反例复跑：伪造行 → undecided 不全绿；green:false+
  id-mismatch → rejected；无 id → undecided；expectedIds
  字符串 → `expectedIdsInvalid:true` 不全绿。
- 真绿不误杀：`normalizeHubResult` 真绿行、JSON 往返行、
  `dispatchHubShape('FN072',有证据载荷)` 汇总仍 allGreen；
  空载荷 FD003 仍 undecided 不洗成 partial。
- 新增永久回归 `muse-hub-shape.test.mjs` 第 11 项（R2 三反例、
  expectedIds 六种非法、detail 篡改、事后刷绿、签收篡改、
  真绿/JSON 往返、getter 抛错、不改写输入）。
- 专项全跑：hub-shape **12/12 pass**（含并行 R1 第 12 项）；
  关联 live-entry + architecture-convergence **20/20 pass**。

## 未验 / 剩余

- `summarizeHubShapes` 仍生产零消费，待中央集成接汇总后须走
  正式链复跑本反例；真实回包、盘中、真机、飞书未验。
- detail 被脱敏剥离唯一证据时复核降未判定（fail-closed，
  如实降级不冒充绿）。
- 待中央统一攒批推送 #1149。
