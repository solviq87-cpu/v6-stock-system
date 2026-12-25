# WB129 · 阶段⑧ 完整回归与交付：固定候选 SHA 的 CI 真实结果与回归复验

日期：2026-12-26　｜　证据 JSON：`docs/validation/wb129-ci-regression-20261226.json`　｜　新 workflow：`.github/workflows/wb129-full-regression.yml`

## 1. 结论先行

以固定候选 SHA `f8feacf8fdd27475167bb9a57eb39f2ca0839917`（PR #1150，分支 `workbuddy/fayo-lineage-coverage-20261223`）为唯一基准，用只读 GitHub REST API 核实：**该 SHA 共 7 次 workflow 运行，6 项 success、1 项 failure**。唯一失败是 `V6 PR Commit Coverage` 的 `commit-status-coverage`，属于**历史 per-SHA 缺真实状态的结构性缺口，必须交阿音裁决**，本轮不伪造、不关闭、不重写门禁。

本轮新建一份**只用于真实回归复验**的免费 Linux / Node 22 workflow，动态选取 WB129 专项测试与 wb126/127/128 测试，强制真实 util-linux `flock`，输出逐提交/逐测试真实凭证 JSON。**该 workflow 尚未推送、尚未触发真实 CI 运行**，因此其凭证路径均登记为「待执行」，不冒充已通过。

## 2. 固定候选与 CI 真实结果

| 项目 | 值 |
| --- | --- |
| 固定候选 SHA | `f8feacf8fdd27475167bb9a57eb39f2ca0839917` |
| 仓库 / PR | `solviq87-cpu/v6-stock-system` / #1150（open，193 commits） |
| base SHA | `4baad166ee0d8c879e1f4cfce30fc55188e2fc0d` |
| 本地 HEAD | 与候选 SHA 一致（`workbuddy/fayo-wb04-local-20261223`） |
| 核实时点 | 2026-12-25T20:14:50Z，仅 GET |

7 次运行（`created_at` 均为 2026-12-25T19:19:0xZ，attempt 1，head_sha 全部等于候选 SHA）：

| runId | workflow | event | conclusion |
| --- | --- | --- | --- |
| 51835393926 | V6 Linux Env Gate Recheck | push | success |
| 51835393936 | V6 Release Gate Quiescence Guard | push | success |
| 51835393938 | V6 Per-Commit Smoke | push | success |
| **51835401067** | **V6 PR Commit Coverage** | **pull_request** | **failure** |
| 51835401078 | V6 Release Gate Quiescence Guard | pull_request | success |
| 51835401105 | V6 CI | pull_request | success |
| 51835401127 | V6 UI Browser Geometry | pull_request | success |

Check-runs 共 23 项：11 success、11 skipped、1 failure。11 项 skipped 为 V6 CI 的 L4 条件性 job 与 `merge-history`；按阶段⑧「草稿 CI 跳过不算通过」，一律不计通过。6 项已 success 属**同 SHA 同输入证据复用**，不重跑原 949、不重复全量完整回归。

## 3. 结构性缺口：commit-status-coverage

- 失败 job `160253600753`，失败步骤 `Check exact PR head against each real per-SHA test result`；19:19:08Z→19:25:37Z。
- annotation：`Unhandled error: Error: unverified-pr-commits: ... missing-smoke-status`（脚本 `details.slice(0,1000)` 截断，日志可见 29 个完整 + 1 个截断前缀）。
- 逐 SHA 只读核实 `/commits/{sha}/status`（193/193 全部取回）：**155 个有 `v6/per-commit-smoke` success，38 个缺状态**；候选 head 自身有 success（`per-sha-f8feacf8` job `160253634921`、`per-commit-evidence` job `160253828480`）。38 个 SHA 的完整清单见证据 JSON `coverageStructuralGap.missingSmokeStatusShas`。
- 根因与 `docs/validation/fayo-unified-ruling-ci-rootcause-20261225.json` 一致：部分由 #1149 侧并入的历史提交未作为本仓库分支 push 事件引入，因而无真实 per-SHA 状态；只读门禁 `V6_BO/scripts/verify-pr-commit-statuses.js` 逐 SHA 精确核证时如实失败。
- **处置**：须为这 38 个 SHA 提供真实逐提交执行凭证，**或由原负责人阿音裁决处理方式**。二者未取得前不得称该门禁通过。禁止发布状态、关闭门禁、重写 `v6-pr-commit-coverage.yml` / 校验脚本，或用新 workflow 掩盖。本轮未改这两个文件，也未改既有门禁 `v6-linux-env-gate-recheck.yml`。

## 4. 新建回归复验 workflow

`.github/workflows/wb129-full-regression.yml`（`WB129 Full Regression Reverify`）：

- `ubuntu-24.04` + `setup-node@22`，零新增费用；`workflow_dispatch`（可传 40 位固定候选 SHA）+ push 到候选分支；权限仅 `contents/actions/statuses: read`，**不发布 commit status、不写 GitHub**。
- **动态选取**：`fs.readdirSync('V6_BO/tests')` 按 `/^(wb129-.*|wb12[678]-.*)\.test\.(mjs|js)$/` 实时选文件，不硬编码文件名。WB129 专项测试若尚未存在于所 checkout 的提交，就只跑既有 wb126/127/128，不伪造 wb129 通过。
  - 固定候选 SHA 内已存在：`wb126-lineage-acceptance-1229.test.mjs`、`wb127-total-taskbook-closure.test.mjs`、`wb128-real-verification.test.mjs`、`fayo-integration-http-1229.test.js`。
  - **WB129 专项测试在 `f8feacf8` 中尚未合入**（本轮新产出、工作树中未提交），随后续提交进入工作树后自动纳入；写作时工作树快照为 5 个 `wb129-*.test.mjs`，仅为快照，不是 CI 结果。
  - 额外同输入复验既有 `fayo-integration-http-1229.test.js`（`V6_FAYO_HTTP_FIXTURE=1`，与 `v6-linux-env-gate-recheck.yml` 一致；该 fixture 在 Linux 上只强制真实 util-linux flock，shim 分支仅 `win32`）。
- **真实 util-linux flock**：必须 `/usr/bin/flock` 或 `/bin/flock` 可执行且为 ELF（`7f454c46`）、`--version` 含 `util-linux`、PATH 未被 shim 取代；再用持锁 `flock` 与 `flock -n` 真实竞争，观察到 `real-exclusive-lock-confirmed` 才继续。**不硬编码 Windows shim、不建 symlink shim**。
- **不跳过**：每个文件单独 `node --test --test-reporter=tap`，记录独立 TAP 日志与 `logSha256`；最终断言 `0 fail / 0 skipped / 0 todo / 0 cancelled` 且 `pass == tests`，任一不满足 job 失败。
- **凭证输出**：`${{ runner.temp }}/wb129-evidence/` 下 `commit.json`（精确 SHA/tree/parents，`statusesPublished=false`）、`flock.json`、`selection.json`、`results.tsv`、逐文件 `*.tap.txt`、汇总 `wb129-full-regression-evidence.json`（`perCommit[]`、`perTest[]`、`totals`、`coverageStructuralGap`、`unmetConditions`），并由 `upload-artifact@v4` 以 `wb129-full-regression-evidence-<sha>` 留存 14 天。这些路径在本证据中均标注「待真实 CI 执行」。
- 汇总 JSON 内**硬编码登记** `V6 PR Commit Coverage` / `commit-status-coverage` 为「需阿音裁决的结构性缺口」、`notClosedByThisWorkflow: true`、`noStatusPublishing/noGateRewrite/noGateRelaxation: true`。新 workflow 与该失败门禁无任何依赖或覆盖关系。

## 5. 逐提交凭证结论

候选 head `f8feacf8…` 已有**真实**逐提交凭证（`per-sha-f8feacf8` success、`per-commit-evidence` success、`v6/per-commit-smoke` success），PR 193 提交中 155 个有 success 状态；**38 个历史 SHA 缺状态且既无真实逐提交执行凭证、也无原负责人裁决**。新 workflow 用 `git rev-parse HEAD` / `HEAD^{tree}` / `git log -1` 生成精确 SHA 凭证但明确不发布状态，不能替代这 38 个 SHA 的历史凭证。

## 6. 本地验证（结构验证，非 CI 通过证据）

- YAML：PyYAML 6.0.5 `safe_load` 通过（YAML 1.1 将 `on` 解析为布尔 `True`，属解析器特性）；triggers、permissions（全 read）、9 steps 结构正确。
- 6 个 `run` 块 `bash -n` 通过；5 段内嵌 JS `node --check` 通过。
- 结构模拟：动态选取在本工作树选出 8 个真实文件；聚合脚本产出可被 `json.load` 的空凭证 JSON。**该模拟不是 CI 通过证据**。
- `npm run check`：pass；`git diff --check`：pass；证据 JSON：`python3 json.load` 严格合法。

## 7. 仍需阿音裁决 / 所有者批准的条件

1. **阿音裁决**：38 个历史 per-SHA 缺 `v6/per-commit-smoke` 状态的处理方式，或批准为它们补真实逐提交执行凭证；在此之前 `commit-status-coverage` 保持 failure。
2. **所有者/主代理决定**：是否推送并在固定候选 SHA 上真实触发新 workflow，产生逐测试/逐提交凭证 artifact；本轮未推送、未触发。
3. **合入确认**：WB129 各专项测试与源码进入同一固定候选后按动态选取复验；不得用不存在的测试文件或计数/哈希冒充通过。
4. **现场验证授权**：真实原入口/角色/双端、自然盘中窗口、真机、实发通知、实盘历史凭据，仅在所有者另有批准后按原冻结合同与 24 核验点取证。
5. **正式签收**：1229 项与 24 核验点逐项回读后由阿音/所有者统一裁决；本代理不擅自正式签收、不另增分母、不判全部完成。

## 8. 边界

零新增费用；不改任何既有 workflow / V6_BO 源码或测试 / package.json / `docs/validation` 下 `fayo-wb129-*` 前缀文件；不 `git add/commit/push`；只读核 GitHub API（不写状态、不改 PR、不触发实发）；不合并 dev/main、不部署、不实盘、不改正式策略权重/阈值、不改 `server.js` 字节；不削弱/跳过/关闭门禁、不降低标准、不伪造证据；原 949 不重做。
