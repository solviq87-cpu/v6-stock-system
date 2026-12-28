# blocked208 按 308 更新对账（2026-12-20）

> 范围：只 #1149 本地源 `~/workspace/fayo-frontend-wiring-src`，
> **未推送、未合并、未部署，零新增费用，API 消耗 0。**
> 本对账不销账、不签收：countsAsReal=false、signoffDelta=0，
> 正式签收仍 453/1229、新增 0。

## 对账依据

- 原口径（剩余 309）：ready101（page-flow-local-next）+
  blocked208（page-flow-blocked-external），见
  `fayo-accept13-formal-entry-309-20261220.md`。
- FD025 原在 blocked208 内，属 `root-backend-sample`
  （accept13 逐号登记：B4-P2A45 / blocked-external）。
- FD025 已正式销账 1 号：`fayo-central-fd025-ruling-20261220.md`；
  中央台账 `fayo-326-central-ledger-20261219.md` §13：
  剩余 309 − 1 = **308**。

## 更新后计数（308 口径）

| 项 | 原 309 口径 | 308 口径 |
|---|---:|---:|
| 剩余总数 | 309 | **308** |
| ready（包外） | 101 | 101 |
| blocked（本包） | 208 | **207** |
| root-login-session | 76 | 76 |
| root-backend-sample | 39 | **38**（FD025 剔除） |
| root-governance | 47 | 47 |
| root-research-sample | 36 | 36 |
| root-production-injection | 7 | 7 |
| root-card40-return | 1 | 1 |
| root-formal-device | 1 | 1 |
| root-industry-auth | 1 | 1 |

对账式：308 = 101 + 207；207 = 76+38+47+36+7+1+1+1。

## 代码变更（本地，未推送）

- `V6_BO/public/nova/muse-blocked208-collection-kit.mjs`：
  新增 `BLOCKED208_SOLD_AFTER_309=['FD025']` 与
  `BLOCKED208_RECONCILIATION_308`；编号派生时剔除 FD025，
  `BLOCKED208_IDS` 207 条唯一、FD025 走本包返回
  `not-blocked208`；返回字段 `total207/originalTotal208/
  remaining308/remaining308Unchanged`（旧
  `total208/remaining309*` 本模块内已清零）。模块名与导出名
  保留 blocked208 历史称谓，计数以 total207 为准。
  309 资产图（`muse-309-asset-graph.mjs`）历史口径不动，
  其 waiting 仍含 FD025，kit 侧过滤对账。
- `V6_BO/test/muse-blocked208-collection-kit.test.mjs`：
  对账断言更新为 207/38/308，FD025 不入包反例加入。
- `V6_BO/test/muse-integration-next5-entry.test.mjs`：
  coverage.blocked208 断言 208→207（该字段为
  `BLOCKED208_IDS.length` 实数）。

## 验证

- `node --test V6_BO/test/muse-blocked208-collection-kit.test.mjs
  V6_BO/test/muse-integration-next5-entry.test.mjs`：9/9 通过。
- 未跑全量回归/CI（本地源无 .git、未推送）；其他模块内
  `remaining309` 历史字段（如 ready101/116 线）不在本任务
  范围，未改。

## 与当前台账 307 的关系（如实标注）

中央台账 §15 后续 C31（ready 侧）销账后剩余为 307
（ready101−1=100，100+207=307）。本任务按 308 更新
blocked 侧，blocked207 在 308 与 307 两口径下均不变；
ready 侧 101→100 的对账不在本任务内。
