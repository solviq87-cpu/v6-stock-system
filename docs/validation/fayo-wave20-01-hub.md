# wave20 第1路：integration-hub 导出接线核查（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，只读静态核查
> `V6_BO/public/nova/muse-integration-hub.mjs`（339 行）全部导出，对照
> `muse-candidate.html`（1391 行）与 `muse-live-entry.mjs`（334 行）的
> import/调用；live-entry 经 `muse-dispatch-truth.mjs` 间接引用 hub，
> 一并核。只写本文件，未改共享代码、未推送、未合并、未部署、不签收。

## 结论先行

hub 共 **41 个导出**。候选页/入口层真正可达 **9 个**（候选页直连 5 +
经 dispatch-truth 间接 4）；**32 个导出未被候选页/live-entry 直接调用**。
但 32 个里多数不是业务缺口：3 个已被 `dispatchIntegrated` 内部收口
（行为可达、只是导出名没被页面引用），多为纯透传 re-export（原模块被
别处直连、绕过 hub）或仅测试消费的计数常量。真正「有功能、页面无入口」
的只有 **3 个**：`summarizeP3bcEvidenceCentral`、`runP3aWriteSummary`、
`ledgerReconReadback`。另有 2 个导出全仓零消费者：`P2B_WIRING`、
`P3A19_WIRING`。

## 1. 已接线 9 个（证据）

候选页直连 hub（`muse-candidate.html:195-196` import，逐个有调用点）：

| 导出 | 调用点 |
|---|---|
| `p1aCoreChain` | candidate:999 |
| `p2a52CardView` | candidate:1246、1296 |
| `formatP2a52CardView` | candidate:344 |
| `p3aWriteTier` | candidate:1148 |
| `dispatchP3aWriteIsolated` | candidate:1165（P3-A19 lock4/query15 隔离环，role=sessionRole） |

live-entry **不直连 hub**（其 import 只有 dispatch-truth / semantics-423 /
batch72-dispatch / wiring-state，live-entry:22-32；文中 dispatchIntegrated
仅注释出现）。经 `muse-dispatch-truth.mjs:29-31` 从 hub import、
候选页经 `createLiveEntryMount`（candidate:186、381）→ `dispatchLive`
（candidate:1084）→ `dispatchByTruth`（live-entry:264）间接可达 4 个：
`dispatchIntegrated`、`P2B_IDS`、`P3BC_IDS`、`P3A_WRITE_IDS`
（后三者作 integrated 分支名册，dispatch-truth:44-54）。
即编号级派发（P2-B/P1-B56/P3-BC49/P2-A158/batch82/recon-health31/
P1-A/P3-A89 各分支）页面可达，靠的是这一个 `dispatchIntegrated`。

注意：live-entry 头注释明示「不接正式入口」，全仓引用
`createLiveEntryMount` 的页面只有 muse-candidate.html——正式入口
muse-live 未挂载 hub/live-entry，此项未变。

## 2. 未接线 32 个（分组，逐个列）

### A. 已被 dispatchIntegrated 内部收口（行为可达，非缺口）3 个

- `p3bcEvidenceSpecFor`：hub 内 p3bc 分支附 `evidence` 字段，
  候选页 candidate:1120-1121 已渲染证据规格/外部阻断。
- `dispatchP1a`：hub 内 P1-A 分支直调（透传 re-export）。
- `dispatchReconHealth`：hub 内 recon-health31 分支直调（透传）。

### B. 有功能、页面无入口（真未接线）3 个

- `summarizeP3bcEvidenceCentral`（hub:40）：P3-BC 36/49 双视图证据包
  中央汇总（一致性/污染/反例复跑门）。候选页只显示单条 evidence 规格，
  无证据包汇总入口；仅测试 `muse-p3bc-evidence-integration.test.mjs` 消费。
- `runP3aWriteSummary`（hub:117）：P3-A 写链 89 条隔离汇总。候选页只
  逐条跑 P3-A19 的 19 条（candidate:1145-1165），无 89 条全量汇总入口；
  仅测试消费。
- `ledgerReconReadback`（hub:334）：双账对账回读（无 1229 编号）。
  候选页/live-entry 均无入口；服务端 handler 走原模块直连
  （`server/muse-server-recon.mjs:14-18、61、66` import
  `createReconHealthReadbackHandler`/`createLedgerReconReadbackHandler`
  原模块，不经 hub），hub 这层命名入口仅测试消费。

### C. 纯透传 re-export，原模块被别处直连（绕过 hub，非缺口）19 个

- P3-BC 证据 6：`assembleP3bcEvidence`、`assembleP3bc36Evidence`、
  `p3bcEvidenceGaps`、`compareP3bcEvidenceBundles`、
  `verifyP3bc36CounterexampleReplay`、`P3BC36_COUNTEREXAMPLES`
  （已被 B 的 `summarizeP3bcEvidenceCentral` 内部组合，页面单独接
  它们反而形成双路组装，hub:26-32 注释明示禁止各报 ready）。
- P3-A19 6：`P3A19_IDS`、`P3A19_CONTRACT`、`classifyP3a19`、
  `judgeP3a19Ack`、`runP3a19Isolated`、`p3a19Summary`（19 条已由
  已接线的 `dispatchP3aWriteIsolated`+`p3aWriteTier` 覆盖同一批
  lock4/query15，再接属重复判定，不新增覆盖）。
- `runMarketPoolStockFlow`：候选页从原模块直连
  （candidate:194 import、885 调用），功能已接、只是不经 hub。
- `dispatchP1a43`、`p1aRemaining`：P1-A43 提取/余量，原模块与测试
  消费；页面经 dispatchIntegrated 的 P1-A 分支已覆盖判定。
- `P1B_RECON_HEALTH_IDS`：dispatch-truth 从原模块直连
  （dispatch-truth:35、51），名册已进真源表。
- `createReconHealthReadbackHandler`、`createLedgerReconReadbackHandler`、
  `RECON2_ROUTE`：服务端直连原模块（见 B），hub 透传无人用。

（C 组实数 6+6+1+2+1+3=19；与 A3+B3+D7 合计 32，下表对账。）

### D. 计数/接线常量，仅测试或零消费（展示层）7 个

`INTEGRATION_WIRED`、`P3BC_EVIDENCE_WIRING`、`P3A_WRITE_WIRING`、
`P2A52_WIRING`、`P1B_RECON_WIRING`（仅测试消费）；
`P2B_WIRING`、`P3A19_WIRING`（全仓零消费者，死导出）。
候选页/live-entry 对全部 `*_WIRING`/`INTEGRATION_WIRED` 零引用，
页面无 hub 接线总览展示。

对账：已接 9 + 未接 32（A3 + B3 + C19 + D7）= 41，与 hub 导出
总数一致（脚本解析 export 声明含多行 re-export，唯一 41）。

## 3. 对 326 的可减少证据

326 口径（据 `fayo-369-reclassify-20261219.md` /
`fayo-224-reclassify-20261219.md`）：369 剩余 = 已接可达 145 +
内部可自解 181 + 真正外部 43，**326 = 145 + 181**（非外部部分）。
本路证据对 326 的含义，分开说：

- **不能靠接 hub 导出直接减 326**：hub 全部接线常量与结果恒标
  `acceptance:'not-formally-accepted'`、`signoffDelta:0`
  （hub:33、84、91、93、142、336），接线成立 ≠ 转完整 ≠ 签收；
  326 内的条目转完整仍须真实回包/正式入口/裁决登记，正式签收
  仍 453/1229、本路新增 0。
- **可减少的是「未接线」这一层，且只有 3 处真缺口**（B 组）：
  把 `summarizeP3bcEvidenceCentral`（P3-BC36/49 证据包）、
  `runP3aWriteSummary`（P3-A89 隔离汇总）、`ledgerReconReadback`
  （双账回读）挂到候选页，即可消除 hub 功能导出在页面侧的全部
  真未接线；其余 29 个未接导出接了也不新增条目覆盖
  （A 已收口、C 重复/绕行、D 纯展示），不应为凑接线数去接，
  尤其 C 组 P3-A19 六件与证据六件会制造双判定。
- **326 内部已接证据（145 侧）本路复核成立**：编号级派发经
  candidate→live-entry→dispatch-truth→dispatchIntegrated 单链可达，
  P3-A19 隔离环、P2-A52 逐卡、P1-A 核心链均有页面调用点（§1）。
  但正式入口 muse-live 未挂载（§1 末），145 的「已接」只到候选页层，
  这是 326 转完整前仍欠的集成步，不因本核查解除。
- D 组 2 个死导出（`P2B_WIRING`、`P3A19_WIRING`）可由中央决定
  删除或接展示，属清理项，不计 326 减少。

## 4. 未验

静态 import/调用核查，未运行页面、未跑测试、未验真实回包；
调用点存在 ≠ 运行时判定正确。hub 内部各分支判定质量不在本路范围。
