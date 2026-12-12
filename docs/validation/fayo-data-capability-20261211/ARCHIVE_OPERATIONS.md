# DAT-01/02 历史回执与缺口处理

沿用 [#168 原认领](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7644237983)、[原矩阵](CAPABILITY_MATRIX.md) 和 [来源边界](SOURCES.md)。本次只交付数据合同、隔离运行程序和接线候选。未改服务入口、配置、策略、通知、UI 或生产调度。

## 离线核对

在仓库根执行。只读原件，无供应商请求、账户、凭据、模型调用或依赖安装。

```sh
node V6_BO/scripts/replay-archived-history.js
node V6_BO/scripts/audit-data-source-lineage.js
node V6_BO/scripts/audit-data-source-readiness.js
```

[回放原始结果](receipts-20261212/replay.json) 按哈希绑定仓库新浪 600000 回执、腾讯响应和原 worker 归档。腾讯回执由现适配器离线重放生成，逐根核原 120 条。新浪旧接口响应无内嵌证券身份，只接受此已知原件。两个版本各 120 日，覆盖范围不同。共同 119 日无交易日缺口，取得时点相差 249436506 毫秒，原五分钟双源门禁拒绝。两者成交额和逐日身份均未知。仅对日期与 OHLCV 完整的周期聚合，周线各 25 根，月线分别 4 和 5 根。沿用既有 QS 结果，未重跑收益研究。日期覆盖不证明历史入池资格。

126 路由静态检查有 81 个上游标签、73 个具名族、8 个未解析路由、63 条共享上游路由。许可、费用、额度、可达、有效覆盖和持续性分别依赖原始证据。本次没有新的许可文件、探针及生产输入。详见 [逐项状态](receipts-20261212/readiness.json.gz) 与 [血缘](receipts-20261212/lineage.json)。沿原 commercial ledger 和 governor，未启用、申请或重新探测来源。

## 原调度器的单次入口

Linux、Node 22.6+、系统 flock。一个隔离私有分区一个绝对目录，权限 0700，目录外禁止公开映射。已有采集者可按以下合同交付获准留存的原回执，文件权限 0600。程序自身不发请求。调度接入由 C 在既有低优先级维护窗口调用此命令，单轮退出，不注册常驻任务。

```sh
node V6_BO/scripts/history-receipt-backfill.js /PRIVATE/history --status
node V6_BO/scripts/history-receipt-backfill.js /PRIVATE/history
```

固定复现输入为原 `docs/validation/fayo-strategy-comparison-20261128/source-receipt.json`。在分区中按文件 SHA256 加 `.json` 命名，原字节不能重排。对应 `plan.json` 示例仅覆盖该证券和窗口。

```json
{"schemaVersion":1,"paused":false,"provider":"sina","dailyLimit":1,
 "from":"2026-06-04","to":"2026-11-27",
 "tasks":[{"symbol":"600000","receiptHash":"042fd41c068be02d11110510239b1e507fc8385e65c13619867fb760dd490e5a"}]}
```

- 持续接收原 `fetchPublicStockHistory` 完整回执时，provider 使用 eastmoney 或 tencent。把 to 设为 `"last-closed"`，在任务中以 `"follow":true` 替换 receiptHash。生产者保留上游历版原件，将最新文件原子发布为六位代码加 `.json`，确认归档成功后再切换下一版。未进入本程序的中间版本无法恢复。仅接收未复权原件。前后复权规范数据可通过 inspectDailyHistory 单独审计，必须带调整版本，禁止混拼。
- 可选 tasks[].universeHistory 按原 historical-universe 逐股区间及 securityMaster 合同，附可选 name、concepts。盘前不可知、缺名册或缺身份仅标未知。历史 ST 股继续核行情，停牌不造 K 线。无明示涨跌幅规则、除权参考不明时不推断连板。历史列表缺失时不能用当前代码推演。日历沿用原实证覆盖，可用分区下 SSE-calendar.json、SZSE-calendar.json、BSE-calendar.json 提供相应交易所原格式私有日历，需覆盖研究窗与查询日。无北交所日历则阻断北交所。
- 每计划 1 至 60 个任务，每个输入与计划各限 1 MiB。按中国时间 18:00 至次日 08:00 前入场，每轮一股，内核排他锁，冷启动 15 分钟，批次间隔至少一分钟，每日最多 60 股，可下调至 0。同一失败输入最多预留三次，进程中断计入尝试。冷却、预算和游标存 offline-budget.json，沿用原 history-backfill-budget，仅计本地处理，不增加外部配额。
- 暂停用 paused=true 或 dailyLimit=0，原子更新计划。恢复时撤销暂停并保留原预算。停止时取消下次调度，等待在途退出。升级须停调用、保留整个分区及旧程序，隔离验证后再切换。失败回退旧程序并保留新档案，禁止回拷旧快照覆盖新数据。当前没有主机、持久卷期限或已调度证明。
- receipts 与 projections 各用原 research-workspace-store 追加链，单条 2 MiB，每链 2000 条及 128 MiB 上限，原件先落盘，结果写成才算完成。权限、哈希、时钟、日历或原件损坏时查原始证据与独立备份，禁止清空预算强试。容量到顶停止写入，运维核验迁移并保全旧分区。已知缺口、身份未知、最大日期、连续水位、前版哈希及恢复日期分列。缺少合法回执只登记待补。
- `--status` 只读。pending 表示该输入尚无对应结果，awaiting-evidence 表示无文件，calendar-unavailable 表示日历缺失。expectedWithoutReceipt 是有身份依据的预期日期，confirmedMissing 仅在已有对应计算时返回。task-attempts-exhausted 需有效新证据。idle 只代表该计划暂无新输入。

## 候选消费者

- `src/core/dated-market-coverage.js` 读取原交易所按日归档。compareDatedRosters 只描述两次观察间变化，未出现不能认定退市。auditDatedMarket 按原名册核报价、15 秒用途时点和板块统计。按日涨跌家数与 15 秒时效分开。
- `fund-batch-coverage.js` 接 fetchBatchFlowEM 原数组或失败时的 coverage 和空行。fundsCoverage 不可枚举，序列化前须单独保留。N/E/P/A/R/V/T 分别为名册、适用、计划、实际尝试、返回、字段通过和时点通过。auditFundDependencies 按实际消费者的 id、codes、required 核依赖。未给实际批次及消费者集合时没有全市场结论。422 为原现场观察，700 为活跃样本上限，均不能外推全市。东财订单规模估算与实际机构交易隔离。
- `history-receipt-projection.js` 的 readHistoryWindow 仅选截点前落盘版本，consumeHistory 使用原多周期和财务消费者。可选 minuteRoot 读取最后一日原 1m/5m 分片，缺口、争议、未声明口径不参与推算。financialRoots 传 evidenceRoot 和 observationRoot，经过原逐字节财报校验。eventWindow 使用原 newsRoot 的修订链，按实际落盘时间匹配随后开盘日。仅返回关联证据，不生成重大事件判断。晚到资料不能倒灌。原决策、复盘、策略、DTL、风险和通知未改写。
- 生产正式采集、六形态及策略实际依赖、机会池、学习、回放、图表和通知全链消费待原 owner 联合验证。没有新增正式验收项。

## 复验

源码 f106b855 的下列范围 [204 项通过](receipts-20261212/targeted.tap.gz)，[静态检查](receipts-20261212/check.log) 通过。保留[首次失败](receipts-20261212/backfill-before.tap.gz)，原测试漏判一分钟批冷却，已分别检查批次与证券两层冷却。另有[隔离启动](receipts-20261212/offline-boot.log)。全量测试在分批开发中启动，最终组合以 PR 准确头 CI 为准。

```bash
cd V6_BO
node --test --test-reporter=tap tests/{history-receipt-*,dated-market-coverage,fund-batch-coverage,history-backfill-budget,fund-history-cache,em-funds-batch-recovery,market-feed-consensus,market-feed-input-integrity,quote-observation-view,e1-financial-raw-binding,shortline-minute-archive,news-evidence-journal,kline-source-continuity,public-stock-history,a-share-session-coverage,research-calendar-source,data-source-lineage,data-source-readiness-audit}.test.js
```

## 精选池资金接线提醒

原 server.js 的 fund3dOf 读取 S.fundDays 尾三行，空时取 S.flow5d.d5。对原 blob 提取 fundsNumber、fundsWindowSum、fund3dOf 在隔离 VM 核对。以 2026-12-11 为目标日，12 月 8、9、10 日各 100 的估算返回 300，另一次三日缺失、前日无原时点的 d5 为 99 时返回 99。见[合成反例](receipts-20261212/fund-window-before.json)。这个复现仅说明函数未检查目标日，不能据此推断线上受影响股数。

给 C 的候选为原 fund-history-cache 导出的 inspectThreeSessionFunds({code,day,asOf,rows,calendarFile})。只有目标日及前两个真实交易日均有合格且收盘后取得的日记录，才给 historical-estimate。保留真实零和缺失原时点，其他状态不提供合计。五日和三日分开，不用成交量推算资金。接线时保留 status；直接把 rejected、conflict、stale 或 unsettled 映射为 null 会触发原量价分支的缺失放行。正式分支变更由 C 评审，本线未改变选股结果或阈值。

[补充原生测试](receipts-20261212/fund-window-after.txt.gz) 覆盖新合同和原条件。与前批存在重叠，不相加。

```bash
cd V6_BO
node --test tests/{fund-batch-coverage,fund-history-cache,signal-condition-producers}.test.js
```

[开发中全量](receipts-20261212/development-full.txt) 在 af27fd84 启动，过程中继续补代码，npm test 退出 0，15532 通过、0 失败、5 跳过。临时隔离补齐依赖后仅补跑原跳过项，[PowerShell 7.4.19 一项](receipts-20261212/powershell.tap)、[可选模型四项](receipts-20261212/models.tap) 均通过。未改项目依赖。两次记录分别保留，不能作为最终提交单次全量无跳过证明。
