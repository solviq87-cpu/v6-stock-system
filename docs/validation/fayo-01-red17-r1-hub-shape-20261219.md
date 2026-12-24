# 01 下一波：17 红队 R1 normalizeHubResult 刷绿整改（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 未合并、未部署、未推送（待中央统一攒批串行推送），零新增费用。
> 转完整 **0**，326 还剩 **326 项**，正式签收 453/1229 新增 0，不虚报。

## 原反例（整改前实测全 `ok:true/green:true`）

- `{id:'X1',state:'ok',wired:true,countsAsReal:true}` → green
  （META_KEYS 存 `'countsAsReal'` 与小写比对不一致，被当证据）
- `{...,simulated:true}` / `{...,stale:true}` /
  `{...,meta:{ok:false}}` → 均 green（自报标记/嵌套拒绝被当证据）
- ok 缺失仅记 shapeIssue 不阻断；该层已接正式入口
  `muse-live-entry` dispatchLive，owner 结果带上述任一键即可盖绿章。

## 整改（`V6_BO/public/nova/muse-hub-shape.mjs`）

1. META_KEYS 键名全小写（`countsasreal`），并补
   simulated/isSimulated/stale/isStale/meta/envelope/evidenceIssuer/
   payloadSource/sourceRoute/source/sourceType/selfAsserted：
   自报标记与来源类永不作证据。
2. 绿候选降级门（取严，复用真源 `isTruthyFlag`，`'false'`/0 不误伤）：
   - 嵌套拒绝扫描（深度≤6、节点≤500、防环、getter 抛错 fail-closed）：
     任意嵌套层 `ok` 非真值 / `success:false` / 拒绝态
     state/status/verdict 与顶层绿矛盾 → `rejected`；
   - `simulated` 真值（顶层或嵌套）→ `partial`；
   - `stale` 真值（顶层或嵌套）→ `undecided`（过期未判定）；
   - `countsAsReal` 任意自报（true 声称未经核实 / false 隔离证明）
     → `partial`，本层恒不计真实。
3. ok 缺失不得 green → `undecided`（owner 未明确报 ok 真值，
   本层不替它盖章；ok 非真值+绿状态原已按矛盾拒绝）。

## 原反例复跑（整改后）

- countsAsReal:true → partial；simulated:true → partial；
  stale:true → undecided；meta:{ok:false} → rejected；
  四者 green/ok 恒 false。带 ok:true+真证据的同类变体同样降级；
  `simulated:false/stale:false` 不误杀真绿
  （ok:true+ready+wired+证据仍 green，acceptance 恒封顶不签收）。

## 影响如实登记

- FN072 owner 结果无 ok 字段，此前经本层判绿，现 `undecided`
  （shapeIssue `ok-missing`）。待 owner 补 ok 真值或中央裁决，
  不在本批擅改 owner 语义冒充绿。
- 并行 R2 代理同改 `muse-hub-shape` 汇总与同名测试文件；
  其测试 11 绿行助手已同步补 `ok:true` 与 R1 口径一致。

## 验证

- 永久回归：`V6_BO/test/muse-hub-shape.test.mjs` 新增测试 12
  （R1 原四反例+带证据变体+ok 缺失+false 不误杀），
  测试 7/9 按新口径更新；全文件 **12/12 pass**。
- 关联：`muse-live-entry.test.mjs` **7/7 pass**（正式入口链）、
  `muse-wave20-central.test.mjs` **2/2 pass**。
- 未验：真实后端回包、自然盘中、真机、飞书实发、真实写闭环；
  全量回归与统一推送归中央。
