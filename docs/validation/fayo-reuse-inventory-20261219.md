# 绯曜 FAYO #1149 今日新增模块接线与复用清单（2026-12-19）

> 本地源：`~/workspace/fayo-frontend-wiring-src`（无 `.git`，无法用提交历史定界；文件 mtime 受检出/攒批触碰影响，不作新增依据）。
> 定界口径：以 2026-12-19 dated 验证文档（batch25–83、P1/P2/P3、并行线）首次引入的源码模块为准，共 **72** 个；不含测试（158 个）、验证文档、12-18 的 wiring/semantics/takeover/server 基座。未推送、未合并、未部署、不签收。
> 核查方法：静态 import 图 + 候选页实际调用点 + 核心链/hub/dispatch 调用点 + batch67 指标治理 + batch82/83 凭据。`import 可达 ≠ 业务调用 ≠ 正式入口集成 ≠ 签收`。

## 结论计数（主分类互斥，合计 72）

| 主分类 | 数量 | 含义 |
|---|---:|---|
| 接业务（直接复用） | 46 | 已被候选页 `muse-candidate.html` / 核心链 `runCoreChain` / `dispatchIntegrated` / `dispatchBatch72` 实际调用链触达；仅候选入口，正式入口未集成 |
| 未接线 | 9 | 只有测试、再导出或无人 import，候选页不调用 |
| 需改后复用 | 3 | 已接或为入口本身，但口径/执行器/正式集成未闭环 |
| 独立函数（台账） | 1 | 纯治理台账，不参与裁决、无业务调用方 |
| 不采用 / 冻结 | 13 | research 指标 12 组冻结扩充不升级裁决 + 分钟资金流未授权隔离 |
| **合计** | **72** | 正式签收新增 0（仍 453/1229） |

附带标签（与主分类重叠，不另计入合计）：独立纯函数 26 个（business 6 + research 12 + 数据解析/复算类 8，见下）；重复/重叠待合并至少 8 组（见 §5）。

全仓参照：`V6_BO/public/nova` 共 110 个文件（含 2 HTML），候选页 import 可达 104 个；候选页与预览页均不可达的只有 4 个：`muse-indicator-governance.mjs`、`muse-minute-fund-flow.mjs`、`muse-p2a-card-candidate.mjs`、`muse-radar-review-paper-risk-core.mjs`（其中前 2 个为有意隔离/台账，后 2 个为真未接线）。

## 1. 接业务（46）

### 1.1 核心链直调（21）— `muse-core-chain.mjs` import 并在 `runCoreChain` 内调用，候选页调用 `runCoreChain/deriveCoreInputs`
`muse-core-chain`、`muse-quote-backup`（腾讯备源/双源核对）、`muse-minute-series`、`muse-fund-flow`（新浪日级）、`muse-sector-board`、`muse-index-quote`、`muse-daily-bars`、`muse-fundamentals`、`muse-data-tiers`、`muse-patterns6`（六形态）、`muse-radar-offline`、`muse-paper-equity`、`muse-fourteen-recheck`（十四复算）、`muse-batch82-market-timeliness`（16 编号，核心链实值复核 MD07/SYS01/SYS02，其余 13 项须 `marketEvidence` 入参、缺失登记不阻断）、`muse-volume-structure`（strategy 档）、business 6 组证据：`muse-returns`、`muse-price-position`、`muse-volatility`、`muse-cost-structure`、`muse-gap-structure`、`muse-candle-structure`。
- 复用建议：直接复用；business 6 组只作复盘/风控/证据上下文，不自创阈值（batch67）。
- 剩余：真实回包逐卡、盘中实收、13 项行情证据生产者、真实交易日历未验。

### 1.2 batch71 经 batch72 适配接派发（6）+ 信封表（1）
`muse-batch71-line01-classify`（←wire01）、`muse-batch71-line03`（←wire03）、`muse-batch71-evidence13`（←wire02）、`muse-radar-study-guard-batch71`（←wire05）、`muse-batch71-line07-m03-gaps`（←wire07）、`muse-batch71-envelope-collision`（←wire07/wire10）、`muse-envelope-collision-table`（←`muse-wiring-envelope` + 上项）。
- 复用建议：直接复用，但与 `dispatch423`/integration-hub 存在多派发入口（见 §5），正式集成时须定唯一派发真源。

### 1.3 batch72 中央派发（7）
`muse-batch72-dispatch`（候选页直调 `dispatchBatch72/batch72RouteFor`）、`wire01`、`wire02`、`wire03`、`wire05`、`wire07`、`wire10`（信封 prepare 前置）。
- 注意：dispatch 只逐 id 路由 wire01/02/03/05/07 + wire10 前置；wire04/06/08/09 仅再导出（见 §2）。

### 1.4 P 系列经 integration-hub / wire07（6）
`muse-p1a-closeout`、`muse-p1b-handler-complete`（简单 56）、`muse-p2a-fdget158`、`muse-p2b-permission-guard`（守卫 65，中等 61+复杂 8 在 hub 内 fail-closed 阻断）、`muse-p3bc-closeout`（49 overlay）均经 `dispatchIntegrated`；`muse-p1a-m03` 经 wire07。
- 复用建议：直接复用；P1-A 仍 63 等真实回包 + 21 提取未补 + 22 阻断，P2-B 剩余 69 不得批量放行。

### 1.5 集成/流程/卡片（5）
`muse-integration-hub`（候选页直调）、`muse-flow-market-pool-stock`（候选页直调，市场→池→选股→K线）、`muse-card-tier-verify`（候选页直调）、`muse-card-wiring-tiers` 与 `muse-card-evidence`（经 card-tier-verify）。
- 复用建议：直接复用；40 卡逐卡真实回包未验，拒绝载荷不计接线完成（batch83）。

## 2. 未接线（9）— 只有测试/再导出，候选页不调用

| 模块 | 状态证据 | 处置 |
|---|---|---|
| `muse-batch72-wire04` | dispatch 仅再导出 `adaptCoreChainHealth` 等，候选页未 import | 需改：接核心链健康段或删除再导出假象 |
| `muse-batch72-wire06` | 同上再导出 `wireBatch71Line06` 等 | 同上 |
| `muse-batch72-wire08` | 同上再导出 `adaptWire08` 等 | 同上；与 p2a-fdget158 双源定键重叠（§5） |
| `muse-batch72-wire09` | 同上再导出 `createGuardedWriteExecutor`，无写执行器调用方 | 需改：接服务端写链前不得宣称写闭环 |
| `muse-batch71-line04-recalc` | 仅被 wire04 import，随 wire04 未接 | 随 wire04 一并接或冻结 |
| `muse-batch71-line06-extract` | 仅被 wire06 import，随 wire06 未接 | 随 wire06 一并接或冻结 |
| `muse-batch71-line09-write-guard` | 仅被 wire09 import，随 wire09 未接 | 随 wire09 一并接或冻结 |
| `muse-p2a-card-candidate` | 无任何源码 import（仅测试+文档）；与 card-tier-verify 功能重叠 | 二选一合并，勿双轨逐卡核验 |
| `muse-radar-review-paper-risk-core` | 无任何源码 import（仅测试+文档）；自述应在 deriveCoreInputs 与 runCoreChain 之间，实际未插入 | 需改：插入核心链并回归，或明确不采用；现状态不得计入四域接线 |

## 3. 需改后复用（3）

| 模块 | 问题 | 改法 |
|---|---|---|
| `muse-technical` | MA 与主工程 `/api/analyze` 的 `ma.ma5/ma10/ma20` 重复造口径（batch67 已定正式口径以主工程为准） | 降为离线交叉核对，量比部分保留；正式集成时删本地 MA 裁决用途 |
| `muse-p3a-write-classify` | hub 只做分类（`state:'classified'`），无写执行/回读闭环 | 接服务端写链 + ack/回读闸门后再计业务接线 |
| `muse-candidate.html` | 候选入口本身：正式入口未集成、真机/盘中/飞书未验，动态 `import('./client.js')` 依赖正式环境提供 | 主工程正式入口集成时迁移调用点，勿把候选页当生产入口 |

## 4. 独立函数 / 不采用冻结（14）

- 独立台账（1）：`muse-indicator-governance` — 三档台账+准入约束，纯函数、无业务调用方；直接复用为治理工具，不接裁决。
- research 冻结（12）：`muse-oscillators`、`muse-trend-strength`、`muse-money-flow-index`、`muse-accumulation`、`muse-cci-williams`、`muse-ichimoku`、`muse-parabolic-sar`、`muse-aroon`、`muse-vortex`、`muse-chaikin`、`muse-ultimate-oscillator`、`muse-keltner`。虽被核心链调用作研究证据段，但 1229 标题无依据、十四/36 内容未确认，batch67 定冻结扩充、`mayUpgradeVerdict:false`；正式裁决不采用，去留由主工程定，移除须同步核心链证据段与测试。
- 未授权隔离（1）：`muse-minute-fund-flow` — 东财 push2 分钟资金流授权/额度无官方承诺，模块自述默认不接核心链不进信号；授权确认+自然盘中实测前不采用，与新浪日级 `muse-fund-flow` 严格分离。

独立纯函数标签（26，重叠计数）：business 6 + research 12 + `data-tiers/patterns6/fourteen-recheck/paper-equity/radar-offline/batch82-market-timeliness/indicator-governance/minute-fund-flow` 8 个；均可单独复用/单测，但纯函数通过不等于业务闭环。

## 5. 重复 / 重叠待合并（至少 8 组）

1. `muse-technical` MA ↔ 主工程 `/api/analyze` ma 字段（正式口径重复）。
2. 三套派发入口：`dispatch423`（semantics）↔ `dispatchBatch72` ↔ `dispatchIntegrated`，同一编号可能多路判定，正式集成须定唯一真源与优先级。
3. `muse-p2a-card-candidate` ↔ `muse-card-tier-verify`+`muse-card-evidence`（逐卡核验双轨，前者未接线）。
4. `muse-radar-review-paper-risk-core` ↔ 核心链既有 radar/review/paper/risk 段 + `muse-wiring-batch14/15` 视图（四域复核双轨，前者未插入）。
5. `muse-batch72-wire08` 双源定键 ↔ `muse-p2a-fdget158` 字段消费 ↔ `muse-quote-backup` 双源核对。
6. `muse-envelope-collision-table` ↔ `muse-wiring-envelope` 信封定义（重名表与定义源须同源生成，防漂移）。
7. research 12 组之间指标重叠（如 oscillators/ultimate/cci-williams 同为震荡类，trend-strength/vortex/aroon 同为趋势类）——冻结后不应再扩，启用时先合并。
8. `muse-minute-fund-flow`（分钟/东财）↔ `muse-fund-flow`（日级/新浪）：口径不同已分离，命名相近易误接，集成时须防串用。
9. 附带（非今日模块）：全仓同名导出 6 个（`actionGuard/classifyState/diagView/maskSensitive/miss/rateLimit` 跨 wiring/takeover），import 时须别名，属既有重复。

## 6. 给主工程的复用顺序建议

1. 先接正式入口 + 唯一派发真源（§5.2），再迁 46 个接业务模块；候选页调用点清单即迁移清单。
2. 未接线 9 个逐个裁决：wire04/06/08/09 及其 batch71 下游要么接核心链/写链，要么删除再导出；p2a-card-candidate 与 radar-review-paper-risk-core 二选一/插入核心链，不保留双轨。
3. research 12 + minute-fund-flow 维持冻结/隔离，主工程确认策略/授权后再启用。
4. 未验项不变：真实回包逐卡、正式入口、真机双端、自然盘中、飞书实发、写闭环；本清单不构成签收（453/1229，新增 0）。
