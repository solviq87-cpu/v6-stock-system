# 集成源码验收

## 第一轮完整回归

2026-12-01 UTC 15:31:22–15:38:45，在独立干净检出 `4869401864f319430181b41e2e1e02c1ff29b166` 运行根目录 `npm test`。其中 V6_BO Git tree 为 `1197ba80b88c1f44faa942466f78c490abf1b76f`。共 12,298 条，其中 12,295 通过、2 失败、0 取消、1 项 Windows PowerShell 条件跳过。该版本没有通过整轮验收。[完整 TAP](validation/candidate-4869401/fi-final-full.log.gz) · [SHA、环境命令与整轮指标](validation/candidate-4869401/final-runs.json)

|反例|原路径与结果|
|---|---|
|私密通知的静态门禁|原门禁在整个函数按中文状态文本计数。合法的不完整网关回执增加第三处相同文字，引发门禁失败。后续修改改查原回包超时和异常超时各自记录的私密状态与通道，并核验两个分支都在保留去重的条件下提前返回。三个负向变异分别去除真实 unknown 流水、释放去重、去除提前返回，均应被门禁检出。|
|并发矛盾回执|两个独立进程同时归档相反的传输结果，原 `recordReceipt → load → readEvents` 在列表采集期间有新记录入库，抛出“研究历史读取期间证据变化”。全量保留本次失败记录。|

同版 `npm run check`、完整本地服务器启动、离线正常初始化、12 个变更测试文件 106/106、A 股实验子工程 20/20 通过。真实 Chromium 在桌面与手机宽度分别完成 16 条原生操作，并复核逐股复盘选择历史日、迟到响应及局部读取失败。设备独立签收、生产部署及真实交易未参与上述测试。[回执与截图索引](validation/candidate-4869401/final-runs.json)

## 环境与计量

Debian GNU/Linux 13，UTC，Node 22.23.5。原生 Python 3.13.5 与模型 Python 3.12.14 独立，scikit-learn 1.8.0、LightGBM 4.6.0、XGBoost 3.1.3。模型库线程数为 1，全量 Node 文件并发 2。进程环境使用独立 HOME。容器 CPU 配额每 100ms 为 400ms、内存上限 16 GiB。Chromium 156.0.8078.79 与 Playwright 1.62.1 使用原生网页、隔离临时账簿及合成身份，物理终端数为零。原生完整启动按进程守卫封锁外部连接，再核对原数据目录清单。静态审计只核对已跟踪文件。逐进程日志记录壁钟、子进程累计 CPU 和体系报告的单进程最大 RSS。同时启动的多个测试共享容器，因此单项计时不能作为生产承诺。

## 第二轮候选 da9326d

在独立干净检出 `da9326d346d867d5494fa69299be2b55c13f48ed` 读取到 V6_BO tree `bae3d4ff2a88db4eed4cbea58447cb15002e1dce`，根树 `e94b15436caa6a556f940e5e9ce9f788f665113f`。下表仅统计该检出。文档更新后可用 `git rev-parse HEAD:V6_BO` 核对应用及测试是否保持同一树。

|检查|当轮结果|
|---|---|
|根目录 `npm test` 与原 TAP 完整性校验|通过。12,307 条。12,306 通过、0 失败、0 取消、1 条件跳过。UTC 15:47:41.189–15:54:57.265，436.076 秒，子进程 CPU 合计 818.427 秒，最大进程 RSS 445,380 KiB。|
|与最初组合比较的 17 个变更测试文件|149/149 通过，0 失败、0 跳过。覆盖两处旧轮失败及本次新增回归。|
|正式静态检查与上下文入口|根 `npm run check` 和 `context:resume` 退出码分别为 0、0。前端 90 个原生模块通过语法检查，在库配置审计通过。|
|服务和子项目|原隔离服务启动及封网正常初始化分别退出 0、0。鉴权、404、原页面、API、临时资产清理均由原脚本检查。A 股策略子项目 20/20 通过。|
|运行依赖静态审查|审查 1,793 个跟踪文件，退出码 0。|
|桌面 1440 × 1000、手机 390 × 844|两种原生入口各 16/16 条操作。浏览器页面异常 0、尝试跨域 0。复盘独立双端另测历史切日、迟到回包、单卡故障及零写入。|
|首页真实并行读取|两种视口的 `/api/research/evolution` 和 `/api/research/shortline` 在重新挂载首页后，共 4 个完成响应，其中 4 个 200。另见原始请求阶段及取消情况。|

该次 Linux 跳过项属于 Windows PowerShell 封装路径。真实设备消息签收、生产部署、真实账户操作和自然交易日稳定性另行登记。

[最终命令、时钟、原始日志和哈希](validation/candidate-da9326d/final-runs.json) · [全量 TAP](validation/candidate-da9326d/fi-final-full.log.gz) · [原生操作逐路径](validation/candidate-da9326d/final-browser/native-paths.json) · [逐股复盘两端记录](validation/candidate-da9326d/final-pick-review/隔离逐股复盘.json) · [首页逐请求](validation/candidate-da9326d/final-home-read.json) · [该版同输入原始负载](validation/candidate-da9326d/current-bounded-performance.json)

## GitHub Actions 的独立结果

在 `da9326d346d867d5494fa69299be2b55c13f48ed` 上，本地全量返回成功。同一远端分支的 push 工作流失败，确认参与账本的两个并发写者争用同一修订时，原断言预期 1 个成功写者，实际 0 个。测试登记在 `confirmed-participation-ledger.test.js:188`，断言位于第 198 行。push 的 12,307 项中有 12,306 通过、1 失败、0 跳过。[失败的 verify 作业](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46683407857/job/142770682468)

PR 合并预览实际检出 `23b8a0e3f06ce4f5583a0bb5dc67535de483ee18`。其父提交为主线 `975d5871` 和分支 `da9326d3`，根树及 V6_BO 子树均与上述 push 相同。同名用例在此轮通过，12,307 项全部通过。两种执行结果均保留。这一版本没有取得所有上下文的全绿结论。[成功的 verify 作业](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46683427819/job/142770744729) · [失败作业逐项摘录](validation/github-46683407857-verify.txt.gz) · [合并预览逐项摘录](validation/github-46683427819-verify.txt.gz) · [原始与压缩 SHA、时间及统计](validation/github-da9326d-verify.json)

## 最终冻结代码

在独立干净检出 `056336a1c3ef86fe2a937220a14644a1474df7ce` 读取到 V6_BO tree `610c5eb26d650de54ed1968ab35c8e2017ff3752`，根树 `a60ad9292b4076c5e26828d0c0a202820458db44`。下表仅统计该检出。文档更新后可用 `git rev-parse HEAD:V6_BO` 核对应用及测试是否保持同一树。

|检查|当轮结果|
|---|---|
|根目录 `npm test` 与原 TAP 完整性校验|通过。12,310 条。12,309 通过、0 失败、0 取消、1 条件跳过。UTC 16:03:35.960–16:10:55.501，439.541 秒，子进程 CPU 合计 845.726 秒，最大进程 RSS 445,732 KiB。|
|与最初组合比较的 19 个变更测试文件|173/173 通过，0 失败、0 跳过。包含前两轮本地与远端暴露的并发写者和投递门禁反例。|
|正式静态检查与上下文入口|根 `npm run check` 和 `context:resume` 退出码分别为 0、0。前端 90 个原生模块通过语法检查，在库配置审计通过。|
|服务和子项目|原隔离服务启动及封网正常初始化分别退出 0、0。鉴权、404、原页面、API、临时资产清理均由原脚本检查。A 股策略子项目 20/20 通过。|
|运行依赖静态审查|审查 1,793 个跟踪文件，退出码 0。|
|桌面 1440 × 1000、手机 390 × 844|两种原生入口各 16/16 条操作。浏览器页面异常 0、尝试跨域 0。复盘独立双端另测历史切日、迟到回包、单卡故障及零写入。|
|首页真实并行读取|两种视口的 `/api/research/evolution` 和 `/api/research/shortline` 在重新挂载首页后，共 4 个完成响应，其中 4 个 200。另见原始请求阶段及取消情况。|

该次 Linux 跳过项属于 Windows PowerShell 封装路径。真实设备消息签收、生产部署、真实账户操作和自然交易日稳定性另行登记。

[最终命令、时钟、原始日志和哈希](validation/final-runs.json) · [全量 TAP](validation/fi-final-full.log.gz) · [原生操作逐路径](validation/final-browser/native-paths.json) · [逐股复盘两端记录](validation/final-pick-review/隔离逐股复盘.json) · [首页逐请求](validation/final-home-read.json) · [当前负载对照](performance.md)
