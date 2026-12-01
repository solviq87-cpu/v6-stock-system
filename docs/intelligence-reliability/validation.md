# 冻结代码的独立验证

本轮在独立检出 `f8cd35b94472bee3ab926d1b26e5227758709d28` 运行两批合在一起的源码，`V6_BO` Git tree 为 `1a3e4c3d5b938c1773569e3bc656af364915c1c3`。相对 `c958da0c151255dc72abd762726e884cc3a3aadd` 有 20 个 V6_BO 源码及测试路径发生变化。开始与结束均核对检出状态，暂存、工作树及未跟踪路径为空。

## 全量回归

根目录 `npm test` 在 2026-12-01 UTC 13:46:55.133 至 13:54:20.773 执行，Node TAP 报告 **12,011 项，其中 12,010 通过、0 失败、0 取消、1 条件跳过**。跳过项为 Linux 上的 Windows PowerShell 原生用例。墙钟 445.64 秒，子进程树用户和内核时间合计 848.74 秒，单个子进程最高 RSS 466,548 KiB。文件系统输入和输出块分别为 13,456 和 7,955,928，按 Linux getrusage 计。同期有其他验证与浏览器进程，共享环境资源数值仅反映本次执行。[全量原始 TAP](validation/final-full.log.gz)

Linux x86_64 6.18.64，CPU 配额 4 核、内存限制 16 GiB，独立临时 HOME。Node 22.23.5，Node 测试文件并发 2。命令行 Python 3.12.14，系统 /usr/bin/python3 为 3.13.5，模型环境 Python 3.12.14、scikit-learn 1.8.0、LightGBM 4.6.0、XGBoost 3.1.3。模型原生线程各 1。浏览器为本地 Chromium 156.0.8078.79。

## 独立组合与原入口

|组别|结果与范围|
|---|---|
|改动测试及关联业务|149/149 通过，含两批改动的 9 个测试文件，以及网页提醒、原订阅、worker 预算等原有测试。冻结版本单跑故障测试 8/8。完整场景见[调度回执](faults.md)|
|Python 及独立策略|根 tests 96/96，V6_BO/tests 33/33，独立策略实验室 20/20。Python 根套件已包含下列安全审计单测|
|静态检查|npm run check 通过，89 个原生前端模块语法通过。运行依赖静态检查覆盖 1772 个 Git 跟踪文件，配套测试 12/12|
|完整服务|按原脚本分别进行正常启动和禁止出站的正常初始化，两次均通过业务路由、鉴权、PC 和手机入口检查|
|学习、情报和风险页面|三套原生 Chromium 脚本均通过。学习页面使用真实本地 HTTP 与临时私有 worker。情报与风险使用隔离数据。物理设备与生产送达未经测试|
|自适应研究原生入口|PC 1440、移动 390 像素从 `#/lab/strategies` 提交同一 110 天合成历史，通过正常服务与研究 worker，HTTP 200；四个指数模型均提供配对点预测误差及区间复核，`coverageGuaranteed=false` 和 `canTrade=false`。两端各无意外外部请求及页面异常。[浏览器驱动](validation/native-adaptive-browser.cjs) · [双端回执](validation/final-browser-native-adaptive.log.gz)|
|历史辅助脚本|另行执行的 adaptive-view-browser-check.js 在基线及本冻结代码都等待旧控件 #token 超时。当前 /research.html 路由由 Nova 原生入口接管；该脚本中其余旧界面断言未运行。[基线输出](validation/baseline-browser-adaptive.log.gz) · [本次输出](validation/final-browser-adaptive.log.gz)|

原生浏览器驱动以当前工作目录选择受测工程。配好此项目已有的 Playwright 和 Chromium 后，在冻结 worktree 根目录执行 `node /path/to/handoff/validation/native-adaptive-browser.cjs`，可通过 `V6_UI_BROWSER` 指定系统 Chromium。

各套件有交集，表内通过数按各自分母计算。源树 `git diff --check` 通过，未进行生产部署。此表不评价股票收益，也未测线上高峰延迟。原始日志索引附每条命令、真实起止时间、SHA、退出码、资源消耗及压缩和解压后 SHA-256。[运行索引](validation/runs.json)
