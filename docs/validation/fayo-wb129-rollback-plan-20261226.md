# WB-129 · 本轮新增/改动文件最小回退方案（仅描述与索引，不执行回退）

**基线**：HEAD `f8feacf8fdd27475167bb9a57eb39f2ca0839917`，分支 `workbuddy/fayo-wb04-local-20261223`；数据采集自真实 `git status --porcelain` 与 `git diff --name-status`（未执行任何回退/删除/提交）。

**范围**：46 个路径，其中已跟踪修改 5 个、未跟踪新增 41 个；`git diff --stat`：5 files changed, 2356 insertions(+), 95 deletions(-)。

## 一、分区与文件数（按真实清单）

| 分区 | 文件数 |
|---|---|
| .github/workflows/wb129-* | 1 |
| V6_BO/data/ | 4 |
| V6_BO/src/core/wb129-* | 11 |
| V6_BO/tests/wb129-* | 12 |
| docs/validation/fayo-wb129-* | 11 |
| docs/validation/wb129-*（CI 回归证据） | 2 |
| 已跟踪修改（M） | 5 |

## 二、逐文件回退索引

| 路径 | 所属分区 | 修改类型 | 回退方式（仅描述，不执行） | 影响的门禁与证据 |
|---|---|---|---|---|
| `.github/workflows/wb129-full-regression.yml` | 阶段⑧ Linux 全量回归复验分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 独立免费 Linux/Node22 回归 workflow，不改/不发布既有门禁状态；回退仅移除复验凭证入口 |
| `6_BO/src/core/fayo-integration-runtime.cjs` | 既有正式 HTTP 基础层运行时 | 已跟踪文件修改（git diff --name-status: M） | 仅描述、不执行：确认无其它代理在途改动后，用 `git restore -- 6_BO/src/core/fayo-integration-runtime.cjs` 恢复到 HEAD f8feacf8fdd27475167bb9a57eb39f2ca0839917；须同步复核引用该文件的测试/workflow，禁止 `git checkout --` 覆盖他人在途成果 | 影响原调用链/正式只读入口；不新增或削弱门禁 |
| `V6_BO/data/order-accounts/pool.json` | 运行时数据/守卫产物（非源码） | 未跟踪新增文件（??） | 仅描述、不执行：本文件为运行时产物，需先确认无消费者后再由所有者决定是否移除；不删除、不移动 | 本地运行时数据与 .guard 守卫产物；不属于 CI 门禁，也不属于正式签收证据 |
| `V6_BO/data/order-accounts/pool.json.guard` | 运行时数据/守卫产物（非源码） | 未跟踪新增文件（??） | 仅描述、不执行：本文件为运行时产物，需先确认无消费者后再由所有者决定是否移除；不删除、不移动 | 本地运行时数据与 .guard 守卫产物；不属于 CI 门禁，也不属于正式签收证据 |
| `V6_BO/data/order-accounts/pre.json` | 运行时数据/守卫产物（非源码） | 未跟踪新增文件（??） | 仅描述、不执行：本文件为运行时产物，需先确认无消费者后再由所有者决定是否移除；不删除、不移动 | 本地运行时数据与 .guard 守卫产物；不属于 CI 门禁，也不属于正式签收证据 |
| `V6_BO/data/order-accounts/pre.json.guard` | 运行时数据/守卫产物（非源码） | 未跟踪新增文件（??） | 仅描述、不执行：本文件为运行时产物，需先确认无消费者后再由所有者决定是否移除；不删除、不移动 | 本地运行时数据与 .guard 守卫产物；不属于 CI 门禁，也不属于正式签收证据 |
| `V6_BO/src/core/taskbook-real-verification-runtime.cjs` | 原任务书真实验证运行时 | 已跟踪文件修改（git diff --name-status: M） | 仅描述、不执行：确认无其它代理在途改动后，用 `git restore -- V6_BO/src/core/taskbook-real-verification-runtime.cjs` 恢复到 HEAD f8feacf8fdd27475167bb9a57eb39f2ca0839917；须同步复核引用该文件的测试/workflow，禁止 `git checkout --` 覆盖他人在途成果 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/total-taskbook-closure-runtime.cjs` | 总任务书闭合运行时（closure-ledger） | 已跟踪文件修改（git diff --name-status: M） | 仅描述、不执行：确认无其它代理在途改动后，用 `git restore -- V6_BO/src/core/total-taskbook-closure-runtime.cjs` 恢复到 HEAD f8feacf8fdd27475167bb9a57eb39f2ca0839917；须同步复核引用该文件的测试/workflow，禁止 `git checkout --` 覆盖他人在途成果 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-architecture-audit.cjs` | 架构体检与去重分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-baseline-p0-audit.cjs` | 基线/P0 与行情原件核证分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-dual-branch-integration.cjs` | 双分支无损集成分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-execution-constraints.cjs` | 成交约束/成本/风险分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-intraday-consumers.cjs` | 盘中消费者分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-learning-ledger.cjs` | 自主学习与净化分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-realtime-gates.cjs` | 实时链与门禁分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-research-evidence.cjs` | 研究证据与预注册分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-scheduler-fault-recovery.cjs` | 调度容错与恢复分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-strategy-pools.cjs` | 攻防策略与22池分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/core/wb129-upstream-license-dailyk.cjs` | 上游许可与同花顺日K分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 bootstrap dispatch / 既有 1229 集成测试或对应专项测试消费；回退影响只读运行时回执与实质判据 |
| `V6_BO/src/server/bootstrap.js` | server dispatch 主链（唯一真实入口） | 已跟踪文件修改（git diff --name-status: M） | 仅描述、不执行：确认无其它代理在途改动后，用 `git restore -- V6_BO/src/server/bootstrap.js` 恢复到 HEAD f8feacf8fdd27475167bb9a57eb39f2ca0839917；须同步复核引用该文件的测试/workflow，禁止 `git checkout --` 覆盖他人在途成果 | 影响原调用链/正式只读入口；不新增或削弱门禁 |
| `V6_BO/tests/fayo-integration-http-1229.test.js` | 既有 1229 真实 flock HTTP 集成测试 | 已跟踪文件修改（git diff --name-status: M） | 仅描述、不执行：确认无其它代理在途改动后，用 `git restore -- V6_BO/tests/fayo-integration-http-1229.test.js` 恢复到 HEAD f8feacf8fdd27475167bb9a57eb39f2ca0839917；须同步复核引用该文件的测试/workflow，禁止 `git checkout --` 覆盖他人在途成果 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-architecture-audit.test.mjs` | 架构体检与去重分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-baseline-p0-audit.test.mjs` | 基线/P0 与行情原件核证分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-closure-substance.test.mjs` | 台账收口与实质判据分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-dual-branch-integration.test.mjs` | 双分支无损集成分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-execution-constraints.test.mjs` | 成交约束/成本/风险分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-factor-learning-verification.test.mjs` | 因子与学习验证分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-intraday-consumers.test.mjs` | 盘中消费者分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-learning-ledger.test.mjs` | 自主学习与净化分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-realtime-gates.test.mjs` | 实时链与门禁分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-research-evidence.test.mjs` | 研究证据与预注册分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-scheduler-fault-recovery.test.mjs` | 调度容错与恢复分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `V6_BO/tests/wb129-upstream-license-dailyk.test.mjs` | 上游许可与同花顺日K分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 被 wb129-full-regression.yml 动态选取执行（TAP 逐测试凭证）；回退会改变真实测试文件集合 |
| `docs/validation/fayo-wb129-external-authorization-seven-elements-20261226.json` | 外部授权七要素分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-formal-signoff-readback-20261226.json` | 四项登记回读分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-formal-signoff-readback-20261226.md` | 四项登记回读分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-remaining-106-corrected-20261226.json` | 106 项纠正分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-remaining-106-corrected-list-20261226.txt` | 106 项纠正分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-remaining-106-list-20261226.txt` | 106 项清单分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-remaining-106-overview-20261226.txt` | 106 项概览分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-rollback-plan-20261226.md` | 最小回退方案分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-signoff-evidence-index-20261226.json` | 签收证据索引分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-signoff-evidence-index-20261226.md` | 签收证据索引分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/fayo-wb129-technical-174-batch-submission-20261226.md` | 174 项批量提交分区（acceptance-docs） | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/wb129-ci-regression-20261226.json` | CI 回归证据分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |
| `docs/validation/wb129-ci-regression-20261226.md` | CI 回归证据分区 | 未跟踪新增文件（??） | 仅描述、不执行：未跟踪文件，如需回退由所有者在确认无测试/运行时消费者后单独移除；不删除、不移动 | 不参与编译或 CI 门禁；为验收/证据索引，影响 WB129 证据可追溯与 S8 判据消费 |

## 三、回退后必须保留的 WB126–128 有效成果与不可回退项

1. **不可回退（口径与事实）**：唯一正式台账 Issue #168 与 PR #1150 仅作口径参考；原 949 项已签收继承、WB-126 `fayo-wb126-lineage-acceptance-1229.json`（1229 项逐号状态、174 项技术通过清单、resolutionAttempts106）、WB-127/128 真实运行时与 19 号验证申请，均属已落盘既有证据，不在本轮回退范围，不改写、不覆盖、不重做。
2. **不可回退（门禁）**：既有 `v6-linux-env-gate-recheck.yml`、`V6 PR Commit Coverage / commit-status-coverage` 结构性失败及其历史 per-SHA 缺状态事实、同一 token/只读/requireEditor 门禁、真实 util-linux flock 要求；不得以回退 WB129 文件关闭、跳过、重写或削弱任何门禁。
3. **必须保留**：WB126–128 的三个正式只读入口 `/api/fayo/*` 口径、42 条凤凰契约与字段核对、WB128 的 267 笔模拟成交标识与五期限后效、24 核验点原实质条件；回退只影响 WB129 本轮新增探针/文档，不否定既有真实验收结果。
4. **不可回退（授权事实）**：4 项原范围正式签收登记（C16/RT013/RT015/REPORT12）的所有者第一节确认与回读结论；回退文档索引不改变登记事实，也不得据此重新登记或重复计数。

## 四、回退后 953/1229 与 106 条件项口径如何保持不冲突

- 回退只移除/还原 WB129 本轮的证据索引、专项模块、专项测试与独立复验 workflow，不改变 1229 分母、不新增编号、不重做原 949。
- 953/1229 = 949 原已签收继承 + 4 项原范围正式签收登记；170 = 174 项技术通过清单减去 4 项；106 = 23 真实缺口 + 33 依赖 + 8 盘中 + 42 外部。
- 三类互斥仍为 953 + 170 + 106 = 1229，174 + 106 = 280（4 项含在 174 内，不是 174+4+106）。
- 106 项条件不因回退而减少：其条件来自原验收标准与真实外部/自然窗口，见 `fayo-wb129-remaining-106-corrected-20261226.json` 与 `fayo-wb129-external-authorization-seven-elements-20261226.json`（若这些索引被回退，仍以附录A 原 280 项逐号条件和 WB-126 `resolutionAttempts106` 为口径来源，不得据此宣布条件已解除）。
- 若某分区被回退导致专项测试/CI 复验凭证缺失，应如实记为「该凭证缺失、待复验」，不得把是否上传、测试数量、文件存在、哈希或自报 passed 当作正式通过或签收。

## 五、边界与执行约束

- 不覆盖已有效成果、不强推、不合并 dev、不部署生产、不实盘、不实发通知
- 不削弱门禁、不降低标准、不伪造证据、不擅自正式签收、不另增分母
- 零新增费用；不改正式策略权重/阈值；不重复开发或重复有效测试
- 本方案只做描述与索引：不执行任何 `git restore`、删除、移动、提交、推送或网络写操作
- 回退前须核本地/远端/PR head 一致并确认无其它代理在途改动；逐文件按上表最小范围处理

## 六、真实状态快照（供交叉核对）

```
$ git diff --name-status
M	V6_BO/src/core/fayo-integration-runtime.cjs
M	V6_BO/src/core/taskbook-real-verification-runtime.cjs
M	V6_BO/src/core/total-taskbook-closure-runtime.cjs
M	V6_BO/src/server/bootstrap.js
M	V6_BO/tests/fayo-integration-http-1229.test.js
$ git diff --stat
V6_BO/src/core/fayo-integration-runtime.cjs        |  445 +++++++-
 .../core/taskbook-real-verification-runtime.cjs    |  776 ++++++++++++--
 V6_BO/src/core/total-taskbook-closure-runtime.cjs  | 1086 +++++++++++++++++++-
 V6_BO/src/server/bootstrap.js                      |    4 +-
 V6_BO/tests/fayo-integration-http-1229.test.js     |  153 ++-
 5 files changed, 2369 insertions(+), 95 deletions(-)
```

**索引来源**：本文件、`fayo-wb129-signoff-evidence-index-20261226.json`、`fayo-wb129-formal-signoff-readback-20261226.json`、`fayo-wb129-remaining-106-corrected-20261226.json`。
