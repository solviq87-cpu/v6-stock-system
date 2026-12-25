# 策略 C/QS/DAT 分类草案（仅草案，待确认，不改台账）

- 生成时间：2026-12-25
- 依据：用户裁决 3=A「先出草案，不改台账」；来源 `V6_BO/src/core/strategy-registry-coverage.js:115-152` 的 `pendingRatification` 六条与 `completeness:'pending-owner-ruling'`。
- 边界：本文件是**分类草案**，不是裁定结果。不修改 `workbuddy-total-taskbook-20261223.txt`、1229 项五类（949/43/123/8/64/42）、`declaredLeaves()`、`unclassified`、`excluded`、`commonDenominator`、`pendingRatification` 或任何验收状态；不签收 C03/C37。

## 一、三方职责草案

| 方 | 建议职责 | 对应待裁定条 |
|---|---|---|
| C（策略口径裁定） | 决定"正式策略"边界与策略分母的分类归属 | 31.a/31.b 正式 vs 研究；adaptive 三规则与 playbooks 是否计入全部策略；fourteen/bazi/python 三轮是否拆叶子 |
| QS（量化统计裁定） | 决定同基准、分箱与统计估计量口径 | 51.c 同基准口径（指数/等权/现金）；27 环境分箱、28 极端/统计优势判据、51 排名估计量 |
| DAT（数据/时点接线） | 决定历史时点输入合同与可接线性，不改分类口径 | research36 与需评分输入的 playbook 接入 runner 的历史时点输入合同；接线前一律保持 `not-wired`/`unknown` |

## 二、逐条草案建议（不写入代码）

1. **31.a/31.b 正式 vs 研究边界（C）**：草案维持 `registryScope:'source-enumerable-native-only'` 与 `completeness:'pending-owner-ruling'`，不在裁定前把 native 四体系与 GPT 子策略写成"全部正式策略"；`canTrade:false`、`subVerdictBasis:'own-minScore; not ensemble pass'` 保持。
2. **adaptive 三规则与 playbooks（C/QS）**：`unclassified` 三项 `ma_cross`/`donchian_breakout`/`bollinger_reentry` 与 `research-playbooks.json` 的 `engine-wired` 叶子草案上仍标"待裁定"，不擅自升降 `wiredLeafCount`/`engineWiredLeafCount`；仅需 `bars` 的 playbook 已由原 `evaluatePlaybooks` 引擎评价，草案不把它改写成 native runner wired。
3. **fourteen 14 条 / bazi 维度 / python 三轮（C）**：草案不拆叶子，保持源码可无歧义导出原则；拆叶子与否由 C 决定，避免与"来源可枚举"口径冲突。
4. **51.c 同基准（QS）**：`benchmarkStatus:'unknown-pending-qs'`、`rankingStatus:'descriptive-only-fair-basis-gated'` 保持；现金 0 对照不冒充市场基准。
5. **27/28/51 判据（QS）**：环境分箱、极端/统计优势门槛、排名估计量均不设草案数值，避免变相变更正式阈值。
6. **research36 / playbook 输入合同（DAT/C）**：接线前维持 `not-wired`/`unknown`；DAT 只负责时点输入合同，不代 C 裁定分母。

## 三、草案与台账隔离声明

- `strategy-registry-coverage.js` 位于 456 文件诊断闭包内，本批**未修改**该文件（除同花顺继承引起的 `market-request-governor.js` 变化外，闭包文件名单仍为 456）。
- 本草案不产生新的分母、不产生新的正式策略、不产生新的验收编号，也不改变 `policyFiles=16`、`SEEDS=26`、`research-workspace files=24`、`signal-rule-manifest FILES=25`。
- 待用户确认草案后，方可由 C/QS/DAT 分别裁定；裁定结果仍须走原台账与正式签收流程。
