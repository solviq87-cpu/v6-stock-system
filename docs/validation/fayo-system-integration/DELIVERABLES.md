# 交付索引与签收条件

本轮签收单位为一个可核对的业务结果。浏览器使用隔离账户，除另列的腾讯公开日线外，行情事件来自工程夹具。程序包经过构建和读回。现场账户、常开主机、实盘交易、设备接收和策略收益分别保留自己的验收状态。

| 编号 | 交付物 | 可核对的证据和未完成范围 |
|---:|---|---|
| 1 | 全系统架构 | [主实例、研究与通知的边界](README.md#架构与业务入口)。详细图聚焦本次实际修改链路。 |
| 2 | 模块依赖 | [六个入口的逐文件边表](dependencies.tsv)与[循环分量](cycles.json)。反射、动态表达式等运行期依赖未完全覆盖。 |
| 3 | 数据及事件流 | [行情、策略、信号档案、双端展示、提醒及影子反馈](README.md#架构与业务入口)。 |
| 4 | 原功能保护 | [117 项原能力、接口、权限和原测试回执](../fayo-opensource-20261202/capabilities/matrix.tsv)。本次本地和 CI 复测记录另见[回归](regression.json)。 |
| 5 | 规则与条件 | [95 项逐规则对照](../fayo-opensource-20261202/rule-crosswalk.tsv)、[研究台 363 条](../fayo-opensource-20261202/condition-audit.tsv)及[正式条件](../fayo-opensource-20261202/native-conditions.tsv)。26 个规则的两套条件数不同。 |
| 6 | 开源源码复用 | [被采用的源码、协议及条件](REUSE.md)和[126 项候选文件与许可证抽样](upstream.jsonl)。候选仍有依赖、许可证和数据成本待逐项审查。 |
| 7 | 策略与因子去重 | [原策略与研究方向交叉表](../fayo-opensource-20261202/strategy-directions.tsv)、[因子族](../fayo-opensource-20261202/factor-families.tsv)与[原重合证据](../fayo-opensource-20261202/factor-overlap.json)。未获得全市场逐日相关性样本。 |
| 8 | 新增及修复代码 | [PR 的实际变更](https://github.com/solviq87-cpu/v6-stock-system/pull/698/files)，包含服务端、原前端、SW、构建器和定向测试。 |
| 9 | 逻辑验证 | [回归记录](regression.json)与[合成事件回放](fixture-browser.json)。撤回、乱序、重启、事件合并及多进程发送预留见原测试。 |
| 10 | 策略研究 | [同条件的四策略结果](../fayo-opensource-20261202/four-strategy-replay.json)。共同可验证成交证券日为零。新增[31 个真实历史窗口对照](real-factor-readback.json)，两个趋势条件在相同两日命中。样本外收益待取得。 |
| 11 | 全量回归 | [各次运行、依赖环境与测试摘要](regression.json)。 |
| 12 | 双端图片 | [桌面与手机宽度原页面截图](README.md#双端截图)，区分公开历史行情与合成档案。 |
| 13 | 雷达与专业图 | [五图交互](fixture-browser.json)、[真实公开历史对比图](public-kline.json)及[首页雷达验证](radar-card.json)。 |
| 14 | 渠道兼容性 | [通知渠道、适用设备、授权、隐私及待验范围](OPERATIONS.md#通知渠道)。Bark 接线限于原私密研究通知队列。 |
| 15 | 实际通知送达 | 设备登记及撤销已在两种宽度通过。正式网关回执、真机锁屏接收及端到端时延待授权设备实测。 |
| 16 | 性能对照 | [相同输入的报价和整批发布对照](README.md#性能对照)。新增归档增加整批 CPU 及磁盘用量，生产交易日尾延迟待测。 |
| 17 | GPT 辅助部署 | [本地操作和权限边界](OPERATIONS.md#gpt-辅助本地部署)，沿用原 Windows/WSL 控制器。 |
| 18 | 在线后台方案 | [六方案、免费限制、账户权限和持久化](OPERATIONS.md#手机与后台)。未取得正式常开实例。 |
| 19 | 手机独立报告 | [七项现场验收范围](OPERATIONS.md#手机与后台)。独立后台重启、锁屏、切网和电脑关机后手机访问仍需现场核验。 |
| 20 | 自动更新 | [原升级器演练及程序包校验](release.json)。生产新版本发现、签名、发布、回滚及业务读回待验。 |
| 21 | 配置与数据保护 | [两次隔离启动和停止后的配置、guard 与模拟账本一致性](release.json)。现场私有状态待核验。 |
| 22 | 灾难恢复 | [恢复/升级专项和介质边界](OPERATIONS.md#数据保护与灾难恢复)。独立备份介质及跨节点恢复尚缺资源。 |
| 23 | 安全与许可证 | [两套 npm 依赖审计、Gitleaks 范围](regression.json)及[直接复用来源](REUSE.md)。全系统 ASVS 控制项仍需逐项验收。 |
| 24 | 准确版本 | [构建清单内的运行代码 SHA 与三个产物摘要](release.json)。独立文档提交与运行代码可在 PR 按文件对照。 |
| 25 | PR | [集成候选 #698，目标 dev](https://github.com/solviq87-cpu/v6-stock-system/pull/698)。 |
| 26 | 剩余事项 | [按总任务章节列出的缺口与继续执行条件](README.md#发布渠道和遗留项)。 |
