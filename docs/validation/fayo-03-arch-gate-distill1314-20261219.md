# 03 下一波：架构门禁红修复（distill13/14 接判定真源）2026-12-19

范围：只改本地 #1149 源 `~/workspace/fayo-frontend-wiring-src`，未合并、未部署、未推送，待中央统一攒批。

## 背景

18 号登记：`muse-distill13-screening.mjs` / `muse-distill14-strategy-calc.mjs`
未接判定真源 `payloadRejection`，架构门禁
`muse-architecture-convergence.test.mjs` 红（判定真源覆盖 + 死 import 两道）。

复跑确认：distill13 已由其作者接真源（import + `envelopeRejected`
实调用，快照信封被拒整批不跑）；门禁当前唯一红为 distill14 未接。

## 探针复现的真缺陷（distill14）

修复前，拒绝信封/行四入口全判正常：

- 行带 `ok:false,error:'denied'` → `evaluateFactors` status `ok`、rejected 0
- 数组命名属性 `rows.ok=false` → status `ok`
- `dedupeFactors(rows,{ok:false,factors:{...}})` → status `ok`
- `vectorSweep({ok:false,...})` → status `ok`

即拒绝回包里的旧数据可冒充因子证据/扫描结果。

## 修复（真实调用，非死 import）

文件：`V6_BO/public/nova/muse-distill14-strategy-calc.mjs`

- import `payloadRejection`（`./muse-wiring-state.mjs`），新增
  `envelopeRejected`：对象只抽 `ok/success/error` 信封键判定；
  数组只看命名属性信封层，不逐行误杀整批。
- `evaluateFactors`：数组信封被拒整批 `missing` +
  `reason:'envelope-rejected'`、rejected=全量；逐行被拒计 rejected
  跳过；因子 id 只从已接受行收集，被拒行不留幽灵因子。
- `dedupeFactors`：rows 信封或 evaluation 信封被拒 →
  `undetermined`；被拒行不进相关计算。
- `walkForwardSplits`：dates 信封被拒 → `invalid`。
- `vectorSweep`：入参信封被拒 → `invalid`；单列信封被拒 →
  该列 `invalid`、`totalReturn:null` 不填零。

不改策略阈值/因子口径；正常输入行为不变。

## 验证

- 新增永久回归（`V6_BO/test/muse-distill14-strategy-calc.test.mjs`）：
  拒绝行全拒 factors 为空、数组信封 missing、dedupe/sweep/单列
  拒绝、正常输入仍 icMean>0.99。
- distill13 + distill14 专项：14/14 pass。
- 架构门禁 `muse-architecture-convergence`：13/13 pass
  （含判定真源覆盖、死 import 两道）。
- 期间并行线 `muse-hub-shape.mjs` 一度死 import `isTruthyFlag`
  致门禁滚动新红，其作者随即真引用修复，本路未改该文件，
  复跑后门禁全绿。

## 如实口径

- 转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
- 未验：中央 hub/正式入口注册、真实研究样本注入、盘中/真机。
- 未推送、未合并、未部署，待中央统一攒批 #1149；攒批前
  须复跑门禁（并行新模块仍可能滚动新红，未绿不推）。
