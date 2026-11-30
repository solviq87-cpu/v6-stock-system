# 2fd 历史候选：六套 CI 全部通过

日期：2026-11-30（Asia/Shanghai）。本目录仅保存 PR #643 的 **2fd 候选**远端验证证据。六个 workflow 均为 `completed/success`，全部作业也为 `completed/success`。

- 精确源提交：`2fd4d0d9973c859841ffd74a10fe2b20257756a3`
- 精确源码树：`1a6998085aaee3e908abb286db342c5ddc55d3d8`
- GitHub PR 模拟合并提交：`cd9f7d07677909c397968812f7fd79baec3a160e`
- 原开发基线：`15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`

**2fd 的本轮六套 CI 已全绿。此后 08 日常研究内容适配新增的源码不属于这个版本，必须在新精确提交上重新验证；本目录不得作为后续版本的成功回执。** 本次没有合并或部署生产，也没有认证真实设备收取消息或策略收益。

## 六项远端回执

| 门禁 | Run | 实际检出 | 结果 |
|---|---|---|---|
| PR 主 CI | [46442298223](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46442298223) | PR 模拟合并 `cd9f7d0…` | 12/12 作业；原生 9774/9774 |
| Push 主 CI | [46442286973](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46442286973) | 精确源提交 `2fd4d0d…` | 12/12 作业；原生 9774/9774 |
| PR 浏览器 | [46442298258](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46442298258) | PR 模拟合并 `cd9f7d0…` | 45 个 UI 脚本 + 1 个时钟守卫 |
| Push 浏览器 | [46442286958](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46442286958) | 精确源提交 `2fd4d0d…` | 45 个 UI 脚本 + 1 个时钟守卫 |
| PR 提交覆盖 | [46442298299](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46442298299) | PR 模拟合并 `cd9f7d0…` | 1/1 作业；核验真实逐 SHA 回执 |
| 逐提交冒烟 | [46442287002](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46442287002) | 测试作业检出精确 `2fd4d0d…` | 3/3 作业；选择、逐 SHA 测试、回执发布分别成功 |

两套原生回归均为 **0 失败、0 取消、0 跳过**，`actual PowerShell wrapper` 确实执行通过。PR 主回归约 256.6 秒，Push 主回归约 381.3 秒。另有 20/40/24/19 项关联套成功；这些与原生回归存在重叠，不相加作为独立测试总数。

主 CI 原日志直接记录实际检出 SHA 和工程清单树；PR 模拟合并与源提交的树相同。浏览器、覆盖、逐提交日志各自保留实际 checkout，再与同一精确 SHA 的主 CI 树证据关联。`head_sha` 与实际 checkout 没有混写。

## 浏览器实际执行与视觉复核

脚本清单来自 2fd 的精确 `.github/workflows/v6-ui-browser.yml`：[45 个 UI 脚本及独立 clock 清单](browser/expected-script-inventory.json)。两个原日志均包含完整命令、`set -euo pipefail`、后台历史检查的显式 `wait`，全部 workflow 步骤成功；没有使用另一专项的 47 项口径。

- `fayo-command-evidence-browser-check.js` 实际走过本次读取等待修复，输出桌面/手机的共享读取、显式筛选、旧修订保护、模板恢复、条件失效和迟到响应隔离报告。
- `fayo-research-discipline-browser-check.js` 在两套运行中均输出 1366 和 390 两个宽度 `passed=true`，并生成日常研究结论截图。
- 浏览器时钟守卫实际输出 `passed=true`，驱动为 Playwright `1.57.0`。
- [PR 执行核对](browser/pr-script-execution.json) 与 [Push 执行核对](browser/push-script-execution.json) 保存实际 JSON 报告和命令覆盖说明。

两张截图来自 PR artifact `15391456201`（`v6-isolated-ui-geometry-2670`）。根代理已正常下载完整 artifact、核对 SHA256 并提取，随后实际查看两张图片：**两宽均无裁切或重叠，未知市场、0 个优先候选、1 个观察候选，以及等待条件和风险说明清晰。** 本次整理另行检查复制后的 PNG 完整性和哈希；视觉结论的检查者明确为根代理。

- [1366 桌面截图](browser/fayo-daily-research-conclusion-1366.png)
- [390 手机宽度截图](browser/fayo-daily-research-conclusion-390.png)

这是原生浏览器使用隔离 API 夹具的验证，截图宽度不代表用户物理手机验收。未知市场与候选数量属于当次合成场景，不代表当日真实市场。

PR artifact 为 90,781,826 字节，SHA256 `6658d2e4ce62a3bc4de8c0be0852fed1e7315ae3344fed905aff603eb5f04dc9`。Push artifact 为 `15391236876`（`v6-isolated-ui-geometry-2669`），90,785,095 字节，SHA256 `07e1767043e0ab530fdf457788248bfc95e6e3b234845d96632a68d99d919e02`。本目录只保留必要截图及官方 artifact 元信息，不包含完整 ZIP、临时下载 URL 或其私有元信息文件。

## 复核索引

[INDEX.json](INDEX.json) 是本目录的入口，包含六个 run 的精确头、checkout、tree、作业数、原生日志统计、官方链接、artifact 来源以及每个交付文件的字节数和 SHA256。

- `runs/`：六份终态回执，保留逐作业及逐步骤结果。
- `logs/`：六份相关原作业日志的 gzip，包括两套主回归、两套浏览器、实际逐 SHA 测试和覆盖检查。解压后与保存在 scratch 的完整新 CI 日志逐字节一致，没有重写日志内容。
- `browser/`：精确脚本清单、两套执行核对及两张日常结论 PNG。

`INDEX.json` 中 `files` 校验交付字节；每个 run 的 `log.originalSha256` 校验解压后的原日志。索引不记录自身哈希，避免自引用。原日志中的 GitHub runner 路径属于历史执行记录，不是部署配置或新环境的默认路径。

后续新源码需要独立冻结、执行及读取新头门禁；不能因为本目录保留了历史成功证据就提前签收新版本。
