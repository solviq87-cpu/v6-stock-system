# 门禁组：新模块判定真源架构红修复 + 静默全量准备（2026-12-19晚）

口径：本地 #1149 源，未推送、未合并、未部署。剩余320（中央口径），本批不销账、不转完整。

## 修复（4个并行落盘新模块，同类根因：落盘未接判定真源）
1. `muse-a18-report-recalc.mjs`：归档信封拒绝/锁定/模拟（meta.ok:false、simulated、locked）时 REPORT02/07/12 不 consistent/ready，生产者交叉对账标 rejected-by-state。REPORT02 原始计数域 sources[].stale/conflict 为数值计数，判定前剥除防误杀合法归档。
2. `muse-cards-c1-public-evidence.mjs`：拒绝/模拟 pools 不产 C03/C37 公开证据；ui05Input 拒绝标 rejected；东财三池回包拒绝抛错隔离。
3. `muse-industry-wikidata-selfbuilt.mjs`：拒绝/模拟 bindings/evidenceRows 不产映射；resolveIndustry 跳过被拒映射。
4. `muse-md18-calendar-c03.mjs`：七池逐池回包拒绝标 invalid（marketFrozen:true 已验证不误判锁定）；名册/日历拒绝不组装分母；指数日K拒绝不收。分母测试同步 rosterComplete 语义（无完整标记=assembled-partial-roster）。

每模块新增永久回归（判定真源门反例）。

## 验证
- 架构门禁 muse-architecture-convergence 13/13（判定真源覆盖、死 import、弱 ok 全绿）。
- 合跑：architecture + 116-c4-a18 + cards-c1 + industry-wikidata-selfbuilt + md18-calendar-c03 = **34/34 pass**。
- 全仓扫描：252 个 nova 模块，未接判定真源仅剩豁免清单（真源本身/纯规格注册表）8 个。

## 静默全量准备
- 当前测试文件 395 个（清单快照 /tmp/fayo-gate-test-manifest.txt，临时）。
- 全量口径沿用 18 号：快照分 8 片 `node --test --test-concurrency=4`，架构门禁单列。
- 前置条件：并行线仍在落盘新模块（本批期间先后新增 cards-c1、industry-wikidata、md18 三模块），全量前须中央宣布静默窗口（停落盘）或以文件清单快照为准、运行期间新增文件不计入本轮并登记。
- 全量红分类：中间态红（并行未完成）与真缺陷分开登记；未全绿不攒批推送。
