# 绯曜 FAYO｜原 1229 项总任务书 · WB-122 按原编号统一验收报告

日期：2026-12-25　裁决与验收：阿音　候选分支：`workbuddy/fayo-lineage-coverage-20261223`　PR：#1150

## 一、结论与边界

本轮继承 WB-121 与 PR #1150 全部有效成果，**949 项已签收不重做**，1229 项唯一台账与六类分母 `949/62/121/47/8/42` 及原验收标准不变。本轮不是重新整理台账，而是真实完成可自主的遗留任务：可恢复原始档案的真实恢复、合法免费真实数据的取得与既有引擎真实执行、按原编号逐项证据核实。

**本验收不等于 1229 项全部完成**：正式签收与 47 项候选技术签收由阿音裁定；仅真正依赖交易时段或外部授权的事项，以及本机既有 Windows 环境门，才保留待验。

## 二、分批真实工作（每批真实验证后立即提交上传并核实远端 SHA）

### 批次 1 · 可恢复原始档案真实恢复与逐编号口径核对（`76c06cc8`）
- 恢复 8 份仓库内真实冻结原档：`pick-journal`、`frozen-stage-route`、`close-audit`、`review-entry`、`review-core`、`review-price-windows`、`browser-review`、`candidate-cards`。
- 复用既有 `readResearchCalendar`（bundled 2026 + operator-only 2027 `calendarFile`）与 `pick-review-horizons` 真实重算：T+1/T+3/T+5 = `2026-12-23`/`2026-12-25`/`2026-12-29`，与冻结档案已登记目标日**逐项一致**，证明既有日历口径正确；T+10/T+20 = `2027-01-06`/`2027-01-20`，真实解除 `pick-journal` 中的 `calendar-unknown`（FD158 `windows[]`）。2027 日历为研究口径（`sourceAuthenticated/verifiedExternal/tradeEligible/runtimeEligible=false`），不构成交易认证或后效实盘证据。
- 恢复 FD155 `code`、FD156 `freezeHash`、FD157 `price`、FD158 `windows[]` 四字段真实原值、时点、双宽展示、缺值与真零标记；10 只合法免费 `FREE_DATA_v0` 标的 × 5 期限共 50 组真实日线摘要已核（4110 行、104 个 flat、1 个真零收益、50 个唯一 digest）。
- 验证 `V6_BO/tests/restore-1229-original-archives.test.mjs` 4/4/0。

### 批次 2 · 合法免费真实行情取得与四个既有 CLI 真实执行（`b4fc0f7e`）
- 合法免费新浪不复权日线真实取得 **24 只 × 400 根**，真实交集 **389 个共同交易日**（2025-05-09～2026-12-25）；`sz000586`/`sh688981` 起始日不同如实保留，不补齐、不伪造。可复现输入 `fayo-wb122-real-market-input-20261225.json`（SHA `0f46bfe8…`），10 只与恢复档案对齐、6 只与 WB-121 输入对齐。
- 四个既有 CLI 模式真实执行：`public-factors`、`holdout`、`walk-forward-v2`、`scan`，输出哈希与证据逐一相同且可复现。
- 真实效果均为描述性/门禁拒绝：`public-factors` 24/24 `unavailable(SOURCE_METADATA_REQUIRED)`（不复权合法免费源无法满足既有复权元数据门，**不伪造满足**）；`scan` 24→0 全部在质量门真实拒绝；`holdout` 样本内 253 / 样本外 109 观察、`returnPct=0`、零成交；`walk-forward-v2` `descriptive-only`、361 观察、零成交、`canTrade=false`、`executionCertified=false`。全部 `productionWeightsChanged=false`、`autoPromotion=false`。
- 验证 `V6_BO/tests/real-market-data-1229.test.mjs` 4/4/0（真实重跑 4 个 CLI 并核输出哈希）。

### 批次 3 · 按原编号统一验收（本提交）
- 真实核实 47 项候选逐项证据（47/47）、46 项 A 直接继承证据（46/46）、39 项 B 证据路径、65 项 C 逐项点名证据（65/65）。
- 修正批次 2 证据中 4 项 group 标注（`45.a` → C26；`STR04`/`STR05`/`STR09` → C39），确保按原编号归属准确。
- 真实运行既有 `research-live-http-isolated.test.js`：本机因 `本地研究目录已被其他进程占用或缺少 flock` 失败，属既有 Windows 环境门（Linux 差异）。**不绕过、不计通过、不放宽门禁**；接口类编号的隔离 HTTP 真实回执因此登记为待 Linux 环境复验，不伪造回执。
- 验证 `V6_BO/tests/unified-acceptance-1229.test.mjs` 5/5/0。

## 三、按原编号统一验收

| 分类 | 分母 | 本轮真实核实 | 处置 |
| --- | --- | --- | --- |
| 已签收 | 949 | 台账与开发台账一致 | 不重做、不重复计数 |
| 47 项候选 | 47 | 47/47 证据齐备、47 份复核记录 | 按各自原验收条件复核，不叠加条件、不重复开发；技术签收交阿音 |
| 46 项 A 已有成果 | 46 | 46/46 证据路径存在 | 直接继承、不重复开发、不重复计数 |
| 39 项 B 已有实现 | 39 | 39/39 证据路径存在 | 按原条件补证，证据充分者提交阿音技术签收 |
| 65 项真实缺口 | 65 | 65/65 点名证据存在 | 本轮按原编号真实处置 42 项；23 项保留真实待验条件 |
| 8 项盘中待验 | 8 | 条件登记 | 依赖真实交易时段，本轮延期 |
| 42 项外部阻断 | 42 | 条件登记 | 按真实阻断与解除条件处理，不采购、不解权限 |

183 项 A/B/C/D 分布不变：`A=46 / B=39 / C=65 / D=33`。

本轮 65 项 C 中按原编号真实处置覆盖 42 项，其中 `real-integration-completed` 1 项（FD158 目标日）、`restored-real-value` 3 项、`evidence-restored` 5 项、`data-acquired-and-executed` 4 项、`data-acquired-partial` 2 项、`real-execution-descriptive` 17 项、`real-gate-rejection` 5 项等。

**23 项真实保留待验**（不虚假签收）：`FLOW09`、`FLOW10`、`EV05`、`R18`、`R19`、`R20`、`MD25`、`EV15`、`SYS14`、`MD02`、`53.e`、`FN095`、`14.b`、`30.d`、`30.f`、`30.g`、`REPORT01`、`REPORT07`、`REPORT09`、`STATE01`、`EV09`、`EV10`、`FN086`。其共同真实条件为：同日冻结后效原档、观察期、真实交易时段或外部授权档案；接口类另受上述既有 `flock` 环境门约束。

## 四、统一复验与冻结接口

- 关联组合：批次 1、2 两测试 8/8/0；批次 3 5/5/0；`npm run check` `failures=[]`；`git diff --check` = 0。
- 冻结接口未变：`diagnosticImplementationManifest` 456 文件 / `43ee211c…b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181f…b11`；`SEEDS=26`。本轮仅新增验证测试与证据文件，均在冻结闭包内之外。
- 远端与 CI：每批提交均经既有 GitHub API 合规通道精确复现（tree/author/committer/message 全字段一致，非另造提交），并核实远端 SHA 与本地 HEAD、PR head 一致；PR #1150 仍 open/draft、merged=false。

## 五、交付文件

- 证据：`fayo-wb122-original-archive-restoration-20261225.json`、`fayo-wb122-real-market-input-20261225.json`、`fayo-wb122-real-market-effect-20261225.json`、`fayo-wb122-unified-acceptance-20261225.json`、本报告。
- 验证：`V6_BO/tests/restore-1229-original-archives.test.mjs`、`real-market-data-1229.test.mjs`、`unified-acceptance-1229.test.mjs`。

## 六、边界

零新增费用；不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收；不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不放宽验收标准；不把完成一轮审查或证据补齐当作 1229 项全部完成。
