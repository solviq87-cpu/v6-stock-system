# 绯曜 FAYO 生产只读核验与回滚条件

取证时间为 2026-12-15 13:35–13:38 UTC（北京时间 21:35–21:38）。本轮使用现有 FAYO 网关，未部署、停写、重启、启用定时器、改动账户或发送通知。恢复验证仅解压至隔离临时目录，生产程序和数据保持原状。

**结论**　生产服务可达，现网业务验收和发布回滚门禁仍有阻断。现网版本早于此次 dev 集成，禁止把现网抽查推定为新版本已上线或已通过验收。

## 生产身份与自动恢复

- production_status、deploy_identity 与 guardian_status 一致。页面版本为 `20261205aa`，生产 server.js 共 2,035,397 字节，SHA-256 为 `77a483eb401f82fc811df5efd7528c2c7830452f7921f9331c25a400f70d348b`。部署 Git SHA 返回 null。生产环境可见的本地仓库 HEAD 无法证明实际部署提交。
- runtime_identity 观察到单一 Node v22.13.1 业务进程，启动于 13:35:14.812 UTC。主线程保留的 336 份 JavaScript 源码与同机磁盘完全一致，已缓存的 4 份程序 JSON 与磁盘语义一致，另 17 份未在该缓存中。采样窗未观察到 JS worker 或 Python 子进程，其他进程、SDK、原生依赖和整个程序的实际加载身份未证实。
- 以接管时 dev `00f9dbf6e0deaae51616a423915cce6f8ecd87ff` 的 V6_BO 同路径 Git 文件对照上述 336 份源码，256 份相同，63 份不同，17 份为仅现网具有的 deploy-gateway 路径。差异包含 server.js、行情恢复、选股运行器与飞书队列。部署网关应独立保留，不可按缺失清单删除。此对照只覆盖该次观察范围，详见 [源码哈希](prod-compare.tsv)。
- Guardian 和 watchdog 在线，平台进程管理器托管 Guardian 和隧道，双端健康探测均为 HTTP 200。guardian_task_query 返回 0 条记录。没有执行故障注入、主机重建、停机拉起或跨实例持久卷恢复。平台在线期限、掉电恢复、全天业务调度及外部环境寿命未证实。
- legacy_publish_guard 在当前环境查到旧发布器进程、凭据环境变量、私有状态目录各 0 项。旧发布器 7 个文件不含现网根目录或网关前缀。托管端旧任务停用、凭据撤销、发布者锁与 journal 状态仍缺控制面证明。

## 行情、策略、选股、风控与复盘

业务数据来自 business_acceptance 的真实落盘结果及 quote_source_probe，未主动请求行情供应商。business_api_probe 只读 GET 白名单的 16 个端点均返回 200，其中 14 个返回口令锁页，另外两个为心跳和锁状态。登录后完整 API 响应仍待核验。详见 [端点回执](prod-probe.tsv)。

| 观察项目 | 核验事实与限制 |
| --- | --- |
| 行情归档 | 交易日 12 月 15 日，恢复状态 partial，连续 5 次未命中。lastAttemptIssue 为 archive-failed，lastArchiveIssue 为 MARKET_ARCHIVE_MEMORY_PRESSURE，容量状态为 null。最近一次恢复成功时间为 08:27:49 UTC，最近尝试 09:15:16 UTC，记录中的下次重试 09:47:10 UTC 已早于采样时刻。不能从这些字段推断归档随后成功或重试已发生。 |
| 情绪及广度 | 腾讯广度当日只覆盖股票列表抽样 60/60，9 个字段缺失，包括 adv、dec、leader、diffusion、premium、trend、sh、cy 和 continuous-three-session-cohort。情绪为未判定，externalDecisionEligible 为 false。 |
| 双端一致性 | PC 与手机 12 月 15 日快照的股票时间和 dashboard.snapshotVersion 相同，两端涨停池数量均为 41。指数时间相差 25,170 毫秒，无法以一个版本戳代替全部字段时间。稍后的东方财富收盘池共 40 只，较盘中少 603370。独立保留采集时点，未将两组数量混为收盘值。 |
| 策略及评分 | 一进二 3 条和连板 2 条归属 12 月 15 日。按证券代码核对 5 条策略价格，均与 PC 盘中池和稍后收盘池数值相同。5 条的条件覆盖均为 partial，模型均未独立校准，只有 receivedAt 等证据，无法认证实时性或胜率。见 [价格抽查](prod-prices.tsv)。 |
| 选股与风控 | 响应快照中的竞价和量化数据日期均为 12 月 11 日。收盘卡片 8 组中，state、mobile、preseal 为 12 月 15 日，wash 为 12 月 11 日，auction、quant、intraday、shortline 为 12 月 7 日。两端仪表盘显示有效行情样本不足，风险项为 0 不能证明风险不存在或风险规则已全量执行。 |
| 跟踪与复盘 | 收盘报告目录有 18 份文件，最新日期 12 月 15 日。单独的 review.json 日期仍为 12 月 11 日，57 条中历史可用 7 条、缺失 50 条。生产工具 7 项日期和可读性检查均通过，但 reviewHasDate 只检查日期存在。逐条原始信号冻结、通知、自然到期、后续结果、自动复盘回写尚未取得完整同链证据。 |

## 飞书与数据保全

- feishu_revision_check 显示公共、私密配置均存在，revision 均为 1，用户配置版本为 10，存在绑定信息。feishu_send_receipts 返回 12 月 9–10 日共 6 条历史受控发送回执，两通道各 3 条，HTTP 200 且飞书 code 为 0。最后一条私密回执为 12 月 10 日 14:42:22 UTC。仅证明当时服务端受理，未证明本次信号送达或手机收件。
- data_continuity 核到配置、授权、模拟盘、学习、通知五类文件均存在，data、durable 目录分别有 29、3 个条目。release_preflight 在未声明停写情况下核到 9/9 权威文件，依赖检查通过。观察时点指纹为 `096b67cedc4514fc2d31448e68e8f08dab6cf1da267b72816c307beb48587d0d`，仅用于本次快照说明，不可用作停写窗口基线。

## 回滚条件

1. verify_backup_any 查到最新现有包 `v6-fayo-backup-20261211091208-wb-allwriters-20261211.tar.gz`，248,476,002 字节，39,810 个归档成员，tar 结构通过，SHA-256 为 `3589e06afde2e29a6388ed2b928c887522bcbc15cdd72edde4e4b85be78d1d93`。归档时间为 12 月 11 日，早于后续复盘、学习和推送记录。
2. restore_drill_any 在隔离目录恢复服务器入口、行情、选股、跟踪和飞书相关 10 个程序文件，共 2,131,850 字节。逐文件均与生产磁盘一致，清单摘要为 `78b3b4109ab75cb93f30f18afcc64b26b8fc4b3a4619730e8281f7f48c865cc1`。本次约 11.06 秒，仅是抽样演练耗时。未启动业务，未验证私有数据消费者。详见 [程序恢复回执](prod-restore.tsv)。
3. 网关返回 full18DomainRecoveryCertified=false。18 个域均未认证全部有效根目录、适用性或环境恢复。研究跟踪目录 data/stock-research-followups 当前有两个子目录，旧包中该根目录下成员为 0。无法推断目录内存在多少有效记录。见 [18 域覆盖情况](prod-domains.tsv)。原 DEPLOYMENT.md 中 BACKUP_SOURCE_CHANGED 失败未解除。
4. 维持发布阻断。既有 WB-TKO-08 门禁要求准确目标源码与依赖、唯一发布者及可核验的实际停写窗口，核对 9 个权威文件与各适用数据域，再绑定当次专属完整可验证备份。恢复须经原读取器核对，确保发布后新增账户、学习、风控、跟踪、通知、journal 和去重记录保留。不得以该旧备份覆盖新数据。当前未执行生产回滚或任何发布动作。

以上后台缺口仍由后台责任方处理，不转交 MUSE 补开发。文档只记录有限运行证据，不授予上线资格。

## 核对部署入口与 Git 历史

14:06 UTC 在已取得的仓库引用上以 git log --all -m --full-history --raw --no-renames --no-abbrev --format=%H -- V6_BO/server.js 提取所有非删除版本，包括合并时相对各父提交的差异。通过 git cat-file --batch 对原始字节计算 SHA-256。共 454 份不同的 Git blob，匹配候选入口摘要 1 份，匹配生产入口摘要 0 份。[逐版本清单](server-history.csv)列出版本字节和对应的变动提交。未展开已失去引用的私有工作目录或其他路径下的发布加工产物。无法据此推断生产来源、差异成因或授权状态。必须保留独立的现网版本与数据备份，不能按相近文件大小或时间猜测部署 SHA。
