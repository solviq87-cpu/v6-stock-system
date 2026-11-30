# 精确提交的两套完整浏览器回执

## 结论

PR #641 与同一次 push 的 V6 UI Browser Geometry 均已完成并成功。两套 run 及 job 自身的 head_sha 均为 `d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76`，run_attempt 均为 1。只读获取本次回执，未重新运行工作流，未修改仓库源码。

原工作流包含 47 个独立脚本：时钟门禁 1、主浏览器步骤 42、research36 1、WorkBuddy 3。两套原日志包含全部 47 个脚本命令，相关实际步骤全部完成且 success；主步骤保留 `set -euo pipefail` 和对四个历史脚本进程的强制 `wait`，没有跳过失败继续运行。

| 触发 | Run | Job | Attempt | 开始 / 完成 UTC | Artifact |
|---|---|---|---:|---|---|
| pull_request | [46456444617](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444617) | [141980642177](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444617/job/141980642177) | 1 | 2026-11-30T15:58:33Z / 2026-11-30T16:09:37Z | [v6-isolated-ui-geometry-2685](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444617/artifacts/15396734993) |
| push | [46456424577](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424577) | [141980572212](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424577/job/141980572212) | 1 | 2026-11-30T15:58:23Z / 2026-11-30T16:08:20Z | [v6-isolated-ui-geometry-2684](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424577/artifacts/15396609911) |

## 实际 checkout 与源码树

push 直接 checkout `d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76`。PR 按原 checkout 行为测试 GitHub 合并提交 `11e480a07d5e8807bb8e1c30cde7a152389904cd`，其 parents 为 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb` 与上述 PR head。原日志及 Git commit API 已交叉确认两者的源码树均为 `62cafd7ffbd2258464c6f21979b4db500975ebf2`。没有把 PR merge commit 误写为直接 checkout head。

## 重点实际输出

- 助理页：两套均输出 `passed-isolated-ui`，视口为 1440、390。实际脚本开启并保存设置后，仍断言真实 policy 阻断状态与“尚无绑定最终摘要的来源、策略及独立风险审核”。两种视口分别查询 120 条已保存状态记录，核对第 1—100 条、第 101—120 条与末页禁用，再按旧消息编号和 `unknown` 查询得到 1 条。此前原有跨端读回、409 保留草稿、显式重基、默认值只改草稿、取消恢复、网络失败不自动重发、写成功读回失败只补读等断言也全部通过。

- 设置页：两套均输出 1440/390 browser passed。原绑定、取消、隔离后端持久化设置、无效通道拒绝、候选通道回执、新设备及恢复 OTP 经隔离邮箱流程仍通过。

- K 线学习：两套均输出 `ok:true`，320/390/1366 三个视口均为 actualAppRoute/actualManualHttp/allFourTabs=true。原导入 60 条、追加 5 条、2 次样本修正、四标签、导出和无浏览器错误等原断言通过。输出 productionReleased=false。

- 两套原日志内嵌 Node TAP 组分别为历史浏览器 4 项与 WorkBuddy 13 项，均 fail 0、skipped 0；这两个 TAP 数量与 47 个脚本口径不同，不能混加。所有 job 步骤均 completed/success，原日志没有 GitHub error annotation。

## 原始证据与校验

保存的是 GitHub job logs API 返回的原解码 UTF-8 文本，BOM 和末尾换行保留；同目录另有确定性 gzip 压缩、逐文件 SHA-256，以及 run、精确 attempt jobs、artifact 和 PR checkout commit 原 API JSON。Artifact 元数据与官方 digest 已保留，截图压缩包仍由下列 GitHub artifact URL 提供，未把未下载的截图包宣称为本地保存。

| Run | 原日志字节 | 原日志 SHA-256 | gzip 字节 | gzip SHA-256 |
|---|---:|---|---:|---|
| 46456444617 | 156672 | `20a8905aa03faba268619ca67929ad36d82c327d1460f360cc1b7a2045aecae9` | 28114 | `1ad4d1f60879033af42d7bb4a047770b9fc9bcf0e8564d00ab54c52a3c4ddffb` |
| 46456424577 | 155817 | `d203cc588e49353051fdf8b826685eaf89ba1ba4b3d112d50f40f3d064ebcca3` | 27542 | `158d327b8de51e4e33a7e81ad3302742ccde0ec454ea25b2e74926dd68b182b8` |

Artifact 当前回执：

- 46456444617：91345772 bytes，`sha256:145cccbf3f7fb44a46185255fef0d04b9c117d2c0face25c9430d19c42b23f57`，到期时间 2026-12-07T16:09:30Z。
- 46456424577：91356713 bytes，`sha256:f5bbd0c21c1df011c5018564a5627852861df5f95f6fcd74e3636c6df1f5bdb7`，到期时间 2026-12-07T16:08:13Z。

主要文件：

- `summary.json`：两套完整核验摘要、重点原输出、原日志行号和 47 脚本逐项归属。
- `expected-scripts.json` 与 `v6-ui-browser.workflow.yml`：精确提交中的工作流和脚本清单。
- `*-verified-summary.json`：各 run 独立摘要；`*-log-integrity.json`：原日志与 gzip 校验。
- `SHA256SUMS.json`：本目录证据文件的完整 SHA-256。
- `summarize_browser_evidence.py`：可在仓库外用已保存回执重新生成摘要；不会调用 GitHub 或重跑测试。

## 完整 47 脚本范围

| # | 脚本 | 原步骤 |
|---:|---|---|
| 1 | `scripts/verify-browser-clock.js` | 7 |
| 2 | `scripts/fayo-browser-check.js` | 8 |
| 3 | `scripts/ui-unified-workspace-browser-check.js` | 8 |
| 4 | `scripts/ui-original-workspace-browser-check.js` | 8 |
| 5 | `scripts/ui-reference-browser-check.js` | 8 |
| 6 | `scripts/ui-learning-workbench-check.js` | 8 |
| 7 | `scripts/fayo-command-evidence-browser-check.js` | 8 |
| 8 | `scripts/fayo-replay-boundaries-browser-check.js` | 8 |
| 9 | `scripts/fayo-research-discipline-browser-check.js` | 8 |
| 10 | `scripts/fayo-decision-browser-check.js` | 8 |
| 11 | `scripts/fayo-execution-browser-check.js` | 8 |
| 12 | `scripts/fayo-risk-browser-check.js` | 8 |
| 13 | `scripts/fayo-advanced-safety-browser-check.js` | 8 |
| 14 | `scripts/fayo-intelligence-browser-check.js` | 8 |
| 15 | `scripts/fayo-deep-research-browser-check.js` | 8 |
| 16 | `scripts/fayo-evolution-browser-check.js` | 8 |
| 17 | `scripts/fayo-operations-browser-check.js` | 8 |
| 18 | `scripts/fayo-settings-browser-check.js` | 8 |
| 19 | `scripts/fayo-assistant-browser-check.js` | 8 |
| 20 | `scripts/fayo-product-browser-check.js` | 8 |
| 21 | `scripts/fayo-source-review-browser-check.js` | 8 |
| 22 | `scripts/fayo-manual-loop-browser-check.js` | 8 |
| 23 | `scripts/fayo-kline-learning-browser-check.js` | 8 |
| 24 | `scripts/fayo-close-freeze-browser-check.js` | 8 |
| 25 | `scripts/ui-mobile-roles-browser-check.js` | 8 |
| 26 | `scripts/ui-cache-upgrade-browser-check.js` | 8 |
| 27 | `scripts/fayo-offline-entry-browser-check.js` | 8 |
| 28 | `scripts/fayo-pending-evidence-browser-check.js` | 8 |
| 29 | `scripts/ui-picks-three-k-browser-check.js` | 8 |
| 30 | `scripts/ui-stream-recovery-browser-check.js` | 8 |
| 31 | `scripts/ui-stock-list-import-browser-check.js` | 8 |
| 32 | `scripts/ui-research-decision-review-check.js` | 8 |
| 33 | `scripts/ui-research-workspace-check.js` | 8 |
| 34 | `scripts/ui-model-forecast-check.js` | 8 |
| 35 | `scripts/ui-model-library-check.js` | 8 |
| 36 | `scripts/ui-research-summary-cards-check.js` | 8 |
| 37 | `scripts/ui-research-selection-check.js` | 8 |
| 38 | `scripts/ui-research-navigation-check.js` | 8 |
| 39 | `scripts/ui-research-tab-race-check.js` | 8 |
| 40 | `scripts/ui-research-recovery-check.js` | 8 |
| 41 | `scripts/ui-research-context-check.js` | 8 |
| 42 | `scripts/ui-market-linkage-check.js` | 8 |
| 43 | `scripts/ui-model-library-context-check.js` | 8 |
| 44 | `scripts/ui-research36-check.js` | 9 |
| 45 | `scripts/workbuddy-static-browser-check.js` | 10 |
| 46 | `scripts/workbuddy-module-browser-check.js` | 10 |
| 47 | `scripts/workbuddy-news-browser-check.js` | 10 |

## 边界

这些是 GitHub Actions 中真实 Chrome/Playwright 对隔离后台和夹具页面的执行回执。助理脚本原结果明确 productionDeployed=false、realGatewayVerified=false、realDeviceReceipt=false、externalMessagesSent=false。不能据此宣称生产部署、真实飞书/手机接收、当前交易许可或最终摘要审批已完成。
