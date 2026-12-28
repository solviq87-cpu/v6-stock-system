# WB-123 最终统一验收报告

**日期**：2026-12-25　**继承基线**：`0b0101d3e756af9c49a4e67f50ea1e54328adb11`（WB-122）
**最终 SHA**：`94d7b83b973875b6408a90ae4fe7f41144113597` = 本地 HEAD = 远端分支 head = PR #1150 head
**PR #1150**：`open` / `draft=true` / `merged=false` / `commits=179` / base `feat/muse-frontend-wiring-20261218`
**提交链**：`0b0101d3` → `ac5db97e` → `f84c457d` → `2699e1a3` → `47a1b28a` → `94d7b83b`（每批真实通过后提交推送并核实远端 SHA）

## 一、本轮四批真实工作（不是重新整理台账）

1. **`ac5db97e` Linux 环境门复验 workflow**：新增只读 `.github/workflows/v6-linux-env-gate-recheck.yml`，在既有免费 `ubuntu-24.04` runner 上仅跑 3 个被 Windows 阻塞的既有测试，不改任何断言/源码/门禁、不重复跑无效测试。
2. **`f84c457d` Linux CI 真实验收结果**：run `51797345946` / job `160132317972`，`Ubuntu 24.04.5`、`flock=/usr/bin/flock`、commit=`ac5db97e`、TAP **15/15/0**（`# fail 0`）。`research-live-http-isolated.test.js`、`auction-evidence-rules.test.js`（offline CLI 子测试）、`learning-status-http.test.js`（real learning HTTP 子测试）全部在 Linux 通过。WB-121 登记的 5 项既有失败中 2 项 Windows 环境门由「待 Linux 复验」转化为「真实 Linux 复验确认环境差异」；按裁决失败不计通过、不放宽门禁，3 项自指基线漂移门维持交阿音裁定。隔离 HTTP 启动能力在 Linux 真实可用，但接口类编号仍须按各自原验收条件取得原档后才可技术验收，不因环境门解除而虚假签收。
3. **`2699e1a3` 47/39/46 逐编号真实验收**：从「路径存在」升级为**逐编号读取真实内容**——`items.csv` 原台账行、`fayo-1149-development.json` 的 `basis/proof` 原要求、每份证据真实字节与 SHA256、JSON 顶层键、`commit:` 用 `git cat-file` 核实，并与 WB-122 统一验收 / WB-120 候选复核交叉核对。132 项（47 候选 + 39 项 B + 46 项 A）**证据核验 132/132**、355 份证据条目（275 个文件 SHA256 逐条复现 + 80 个 git 对象）、47 候选 proof 集与 WB-120 复核逐项一致。结论：47 候选按各自原验收条件技术提交阿音、39 项 B 补证后技术提交阿音、46 项 A 直接继承不重复开发；**零正式签收**。
4. **`47a1b28a` 65 项缺口闭环与已成熟目标日真实后效**：42 项已处置的 45 条处置事实逐编号核验（42/42 通过，剩余真实条件如实保留、零正式签收）；复用 WB-122 真实日线与已恢复 2026/2027 官方日历，对已成熟的 T+1/T+3 目标日（`2026-12-23` / `2026-12-25`）以 `2026-12-22` 为基准、10 只档案标的真实计算 **20 个 close-to-close 后效单元**，与 `fayo-1149-review-price-windows.json` 的 `(targetClose/baseClose-1)*100` 口径一致；T+5/T+10/T+20（`2026-12-29` / `2027-01-06` / `2027-01-20`）为未来交易日，保留未知、**不补零**。FD158 的观察期条件由此部分自主解除，FLOW09/FLOW10 取得部分真实行情证据；23 项逐项登记真实条件与自主进展。

## 二、按原编号统一验收

| 分类 | 分母 | 本轮真实核实 | 处置 |
|---|---|---|---|
| 已签收 | 949 | 台账一致 | 不重做、不重复计数 |
| 47 项候选 | 47 | 逐编号证据内容 47/47 | 按各自原条件复核，技术签收交阿音 |
| 46 项 A | 46 | 逐编号证据内容 46/46 | 直接继承 |
| 39 项 B | 39 | 逐编号证据内容 39/39 | 补证后技术提交阿音 |
| 65 项 C | 65 | 42 项处置事实 42/42 核验；20 单元成熟后效 | 剩余真实条件如实保留 |
| 8 盘中 / 42 外部 | 8 / 42 | 条件登记 | 仅依赖交易时段或外部授权，延期/保留 |

183 项 A/B/C/D 分布 `46/39/65/33` 不变；六类分母 `949/62/121/47/8/42` 不变。**本轮验收不等于 1229 项全部完成。**

## 三、剩余真实待验（交阿音统一裁定，单项不停止其他任务）

- **23 项 C 缺口**：共同条件为未来交易日（T+5/T+10/T+20 目标日后效、观察期、等待封存与自然成熟）、同日冻结后效原档、外部授权/现场回执。本轮已解除的可自主条件仅为已成熟 1/3 日窗口真实行情后效，其余按原编号逐项登记真实条件，不因单项阻塞暂停其他任务。
- **阿音裁定项**：3 项自指基线漂移门、C03/C37 正式签收、47 候选技术签收结论、C65 原数据/观察期、`V6 PR Commit Coverage` 结构性缺 `v6/per-commit-smoke` 状态、凤凰九项评分与真机双端验收、BSE 2027 原站休市证据。
- **8 项盘中只读验证**（依赖交易时段）、**42 项外部条件阻断**（按真实阻断与解除条件登记，不采购、不解权限）。

## 四、CI 与统一复验

最终报告 head `94d7b83b` 共 6 次 CI 运行：**5 success**（`V6 Linux Env Gate Recheck`、`V6 CI`、`V6 UI Browser Geometry`、`V6 Release Gate Quiescence Guard`、`V6 Per-Commit Smoke`）；**1 failure**：`V6 PR Commit Coverage` 在 `Check exact PR head against each real per-SHA test result` 步骤失败，且该 workflow 连续多批同类 failure，属既有合并历史结构性缺 `v6/per-commit-smoke` 状态，交阿音裁定，不擅自发布状态、不改门禁。前一批 head `47a1b28a` 为 7 runs / 6 success / 1 同类 failure。`V6 Linux Env Gate Recheck` 在本轮 5 个 head（`ac5db97e`、`f84c457d`、`2699e1a3`、`47a1b28a`、`94d7b83b`）均 success。

本地关联测试 **15/15/0**（Linux 环境门 5、逐编号 5、缺口闭环 5）；`npm run check` `failures=[]`；`git diff --check`=0；工作区提交后干净。冻结接口未变：`diagnosticImplementationManifest` 456 文件 / `43ee211c…b3e`，`buildSignalRuleSourceManifest` complete/25 / `7c04181f…b11`，SEEDS=26。

## 五、交付文件

- `.github/workflows/v6-linux-env-gate-recheck.yml`（只读复验 workflow）
- `docs/validation/fayo-wb123-linux-env-gate-recheck-20261225.json`
- `docs/validation/fayo-wb123-per-item-acceptance-20261225.json`
- `docs/validation/fayo-wb123-gap-closure-20261225.json`
- `V6_BO/tests/linux-env-gate-recheck-1229.test.mjs`、`per-item-acceptance-1229.test.mjs`、`gap-closure-1229.test.mjs`
- 本报告 `docs/validation/fayo-wb123-final-report-20261225.md`

推送通道：git 通道可用时直连推送，超时/连接重置时改既有 GitHub API 合规通道精确复现（blob SHA 与 `git hash-object` 逐一相同、tree/parent/author/committer/message 全字段一致），远端提交与本地**完全相同**，非另造提交；每批核实远端 SHA（API 缓存旧值经 `matching-refs` 复核）。

## 六、边界

1229 项唯一台账与 `949/62/121/47/8/42` 六类分母、原验收标准不变，949 已签收不重做；零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不放宽验收标准、不扩大范围。凤凰（MUSE）独立完成前端，本轮不等凤凰、不接管其范围。
