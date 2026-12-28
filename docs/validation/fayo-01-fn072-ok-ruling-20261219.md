# 01 再下一波：FN072 ok 中央裁决 A 已落地（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 未合并、未部署、未推送（待中央统一攒批串行推送），零新增费用。
> 转完整 **0**，326 还剩 **326 项**，正式签收 453/1229 新增 0，不虚报。
> 下文前半为裁决前核查记录；文末「裁决 A 落地」为现行口径。

## 核查（实测，非推测）

- FN072 owner = `extractFN072`（`muse-p1a-closeout.mjs`），经
  `dispatchP1a` 包装后结果只有 `state/missing/conflicts/wired/
  acceptance/remaining` 等，无 `ok` 字段：
  - 有证据载荷 → owner `state:'ready'`，hub-shape 判
    `undecided`（shapeIssue `ok-missing`，green/ok 恒 false）；
  - `pendingCount=0` 却有 oldest → owner `conflict`，hub `rejected`；
  - 空载荷 → owner `missing`，hub `undecided`。
  即 ok 缺失只挡绿、不洗白冲突/缺失，R1 口径守住。
- **不是 FN072 独有**：专用提取器 **53/53** 经 `dispatchP1a` 全无
  `ok`（收口10+中等21+复杂22）；规格提取器 **63/63** 恒
  `ok:false`（state 最高 partial）；`auditP1aRealPayloads` 亦恒
  `ok:false`。FN048、EV14 同为 ready 同样判 undecided（已入回归）。

## 为何本波不直接补 ok

1. 只给 FN072 补 `ok:true`（ready 时）= 单条特判刷绿，与同为
   ready 的其余 52 条口径不一致，属形式整改，禁止。
2. 在 `dispatchP1a` 统一补 `ok = state==='ready'` 是中央契约
   语义变更，影响面超出 FN072：
   - 复杂22 ready 仍带 `externalRemaining`（真机/写链/数据源
     阻断未消失），直接 ok:true 会经 hub 判绿掩盖外部阻断；
   - 账本7隔离回读 ready 带 countsAsReal=false（hub 会降
     partial，相对安全）；内部闭环 open 的 ready 仍有步未齐；
   - 与规格63 `ok:false`+partial 的封顶口径如何对齐（专用
     ready 强于规格 partial，是否应可绿）须一并定。
3. 补 `ok:false` 亦非真值补充：hub 对 `ok:false`+ready 判
   `rejected`（ok-state-conflict），会把提取完整误报成拒绝，
   比现 undecided 更失真。

## 待中央裁决（二选一，裁决后统一落地）

- **方案 A（推荐）**：`dispatchP1a` 专用路径统一派生
  `ok = state==='ready' && !externalRemaining
  && payloadSource!=='p1a-ledger7-isolated'
  && closure?.closure!=='open'`，其余 `ok:false`；
  hub 绿仍只是离线判定通过（acceptance 恒封顶、signoffDelta
  恒 0），正式入口 live-entry 另有 injected/stale/影子拒绝门
  把关，不等于真实回包已验/签收。FN072 随统一规则转绿，
  不特判。须同步更新 hub-shape 测试7 与本波回归。
- **方案 B**：维持封顶口径，专用路径统一 `ok:false` 且
  ready 降 `partial`（与规格63 对齐），真实回包逐卡核对前
  永不判绿。代价：hub 绿对 P1-A 116 条恒不可达，
  undecided/partial 区分度下降。

裁决前现状保持：FN072 ready = undecided，如实未判定，不冒充绿。

## 验证

- 新增永久回归 `V6_BO/test/muse-01-fn072-ok-ruling.test.mjs`
  3 项（ready undecided、conflict/missing 不洗白、53/63 范围
  钉 + FN048/EV14 同口径）。
- 合跑 hub-shape + p1a-closeout：**26/26 pass**。
- 未验：真实 `/api/lock/pending-status` 回包、正式入口真机、
  盘中、飞书；全量回归与统一推送归中央。

## 裁决 A 落地（01 再下一波）

- `muse-p1a-closeout.mjs` 新增单一派生 `deriveP1aOk`，不读编号、
  不特判 FN072，覆盖 `dispatchP1a` 全部返回路径（专用53、
  规格63、无提取器兜底）：
  `ok = state==='ready' && !externalRemaining
  && payloadSource!=='p1a-ledger7-isolated'
  && closure?.closure!=='open'`，其余 `ok:false`。
  规格63 state 最高 partial，同公式下恒 false。
- 全部路径后置覆盖 `acceptance='not-formally-accepted'`、
  `signoffDelta=0`、`formallyAcceptedNew=0`，提取器自报
  ok/acceptance/signoff 不采信。`auditP1aRealPayloads` 同步
  传播派生 ok 与封顶字段，不再硬编码 `ok:false` 制造
  ready 矛盾；`realPayloadVerified` 口径不变。
- `muse-hub-shape.mjs` 同步封顶语义：ready 带
  externalRemaining（键名变体同口径）/隔离账本/闭环 open
  （及 unjudged/conflict）时，`ok:false` 降 **partial** 不误报
  rejected，自报 `ok:true` 亦最高 partial；acceptance 越封顶、
  signoffDelta/formallyAcceptedNew 非 0 自报同样 partial，
  汇总复核降级表已同步。missing/stale/嵌套拒绝等更严门优先。
- 实测：FN072/FN048/EV14/EV08 ready → `ok:true`、hub 离线绿；
  C22（external+闭环 open）、C31（闭环 closed 仍 external）、
  EV10（隔离账本回读）ready → `ok:false`、hub partial；
  FN072 conflict/missing 不洗白；专用53+规格63 空载荷全
  布尔 `ok:false` 且封顶字段齐全。
- 验证：裁决回归+hub-shape+P1-A 集成/中等21/复杂22/116审计
  **41/41 pass**；正式入口+汇总+账本26供数+架构收敛+
  batch84+closeout **64/64 pass**。hub-shape 测试7 已同步。
- 如实口径：离线绿只表本层判定完整，不等于真实回包已验、
  转完整或正式签收；转完整 **0**、326 还剩 **326**、签收
  453/1229 新增 0。未验真实 `/api/lock/pending-status` 回包、
  正式入口真机、盘中、飞书；全量回归与统一推送归中央，
  本批未推送、未合并、未部署。
