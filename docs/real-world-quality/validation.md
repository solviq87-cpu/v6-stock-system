# 最终集成验收记录

开工基线为 `2f07d70dcbd153dbacdbeb6911e6ec217c3dc586`，即 #665 已合并的 dev。两批功能代码提交为 `48d1caa` 和 `a8befbc`。#660 合入 dev 后，在包含其改动的 `8c2d60792f8f23b5946c27b27df21a85ee24b9c4` 独立干净 worktree 执行下表，V6_BO 子树为 `0a9ddab90dce9d91ccd9d974ecbdb1c94539d39e`。原始运行记录保存 UTC 开始/结束时刻、命令、退出码、压缩前后 SHA-256、进程资源统计及用例计数。[机器记录](validation/checks-8c2d607.json)

Linux x86_64，4 vCPU 配额、16 GiB 容器上限。使用 Node 22.23.5，原生 Python 3.13.5，隔离研究 Python 3.12.14，scikit-learn 1.8.0、LightGBM 4.6.0、XGBoost CPU 3.1.3；模型单线程，主套件文件并发 2。浏览器是 Chromium 156.0.8078.79 和 Playwright 1.62.1，均访问隔离的本地服务或仓库测试夹具。运行之间共享主机资源，部分浏览器、组合、完整套件并行。下表时间是命令整体墙钟时间，不用作生产响应延迟。

|检查|样本或结果|耗时（秒）|实测日志|
|---|---|---:|---|
|主工程全量 npm test|12054 通过 / 12055，0 失败，0 取消，1 跳过|444.38|[日志](validation/rw-integrated-full.log.gz)|
|两批修改及邻接推送/风控/授权/策略组合|234 通过 / 234，0 失败，0 取消，0 跳过|59.62|[日志](validation/rw-integrated-combined.log.gz)|
|npm run check（前端编译、CI 登记）|90 个原生模块语法通过、已登记的浏览器检查均有工作流步骤|8.84|[日志](validation/rw-integrated-check.log.gz)|
|独立 A 股策略实验室|20 通过 / 20，0 失败，0 取消，0 跳过|0.43|[日志](validation/rw-integrated-ashare.log.gz)|
|完整服务隔离启动及原生页面、鉴权、资产路由|退出 0|1.13|[日志](validation/rw-integrated-smoke.log.gz)|
|禁外联正常初始化及双端状态|退出 0|16.38|[日志](validation/rw-integrated-offline.log.gz)|
|生产路径网络依赖静态审计|退出 0|18.72|[日志](validation/rw-integrated-audit.log.gz)|
|正式入口 16 条操作 × 两端|32/32，两个宽度，脚本错误 0、跨源请求 0|24.62|[日志](validation/rw-integrated-browser.log.gz)|
|会话客户端细项|14 通过 / 14，0 失败，0 取消，0 跳过|0.37|[日志](validation/rw-integrated-client.log.gz)|
|#660 决策视图原浏览器脚本|退出 0|42.32|[日志](validation/rw-integrated-browser-decision.log.gz)|
|#660 K 线学习原浏览器脚本|退出 0|39.29|[日志](validation/rw-integrated-browser-kline-learning.log.gz)|
|#660 研究纪律原浏览器脚本|退出 0|7.53|[日志](validation/rw-integrated-browser-research-discipline.log.gz)|
|#660 综合产品原浏览器脚本|退出 0|135.00|[日志](validation/rw-integrated-browser-fayo.log.gz)|

主工程全量使用仓库登记的 `npm test`，覆盖 V6_BO/tests 的所有 .test.js 和 .test.mjs，通过时另核验 TAP 结束计划。组合命令与 19 个文件明列在机器记录中。Windows PowerShell 包装器需要 Windows 现场；Linux 自动跳过的具体名称保留在清单。双端截图、HTTP 状态和操作断言见[用户路径](user-paths.md)。其余浏览器驱动属于仓库已存在的隔离测试，各自的夹具或实际后端范围按附带日志解释。

## 并行分支接收与首轮修正

首次在 a8befbc 启动全量后，#660 更新了主线正式 UI，旧版本主动取消；收到了 3,435 条顶层结果，退出 -15，没有 TAP 结束计划。该轮不承担最终全量验收。旧候选上的静态门检报告新增双端脚本缺少 CI 调用；`93db9bb` 在原工作流添加一条调用，未降低检查条件，当时独立配置回归 12/12。最终融合版本重新执行静态门检、启动、桌面和手机视口及全量命令。旧版本日志保存在同一机器清单中。研究纪律浏览器脚本首次使用了不存在的默认 /tmp/chromium；显式传入仓库支持的 V6_UI_BROWSER=/usr/bin/chromium 后在同一 SHA 成功运行。综合产品脚本完成 6 个视口宽度上的 8 种场景，详见 [产品浏览器回执](validation/fayo-browser-report.json.gz)。

## 边界

以上验收没有部署产品、操作真实账户、执行真实交易或发送正式提醒。代码运行和隔离测试单列。真实用户物理设备、生产连续行情/上游授权、真实券商回执、正式推送接收和长期实盘业绩尚未在此环境验证。
