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

## 已有档案补缺及中断恢复

#1036 已合入 dev 04f847be，#1041 组合 640dce0e 已包含 C 的候选资金接入。下文只涉及原离线计划。本批复用同一命令、目录、原件门禁与预算。无在线请求。

- `tasks[].repairs` 可选，形如 `{"2026-12-10":"原件的64位小写SHA256"}`。每个键对应一个拟补交易日，值指向同目录内哈希加 .json 的原始回执，全部任务合计最多 60 个日期。适用于已合法持有并有日期索引的原件，禁止凭文件名推定内容。可由既有归档程序原子交付。只处理原结果确认的缺失日，身份未知、已观察和停牌都不会触发。先算主文件，再按交易日顺序逐轮补齐，一个原件可含多个交易日。
- 待补时读 `--status` 的 repairDate、confirmedMissing 及 missingFiles。缺少补件为 repair-unavailable，已归档但缺口仍在为 repair-mismatch，跟随文件权限或大小不合规为 invalid-evidence。错误原件不延长已有记录的时效。校验失败仍受原预算限次，修复对应文件和哈希后再跑。共享链损坏时全局停止。
- 接收时间决定历史可见性。同股同源交易日以截点内取得时间较新的原件为准。同一取得时点有不同回执时拒收，晚送旧件须包含新增日期。重复输入不重写已完成结果。可按 `readHistoryWindow({...,asOf,seriesHead})` 精确复现同毫秒内某个版本，必须同时满足证券、来源、档案版本和截点。历史身份摘要只覆盖当时盘前已知的逐日身份。
- 结果保留主件 archiveHash、该股同源最后入库版本 seriesHead、上版结果 priorResultHash。原件写成后中断会使旧结果转为 pending。固定主件已入库即可从原链补算。follow 仍须保留最新交付文件作为身份依据。若停机回退，旧程序以追加顺序读取重叠交易日，**不可用旧程序读取已补入迟到回执的新分区**。停调度，封存完整新分区，用独立旧快照仅作历史只读核对，修复后恢复完整新分区。
- 证据基线 640dce0e。原 9 项通过，[6 个负控](receipts-20261212/continuity-base-complete.tap.gz) 复现。初次测试中本机 umask 使权限样例实际进入 JSON 解析，现显式 chmod 并独立测无效内容。[开发中失败](receipts-20261212/pass1.tap.gz) 还发现缺文件时遗漏预期日，已修复。另补时点、私密错误和索引限额测试。[组合 153/153](receipts-20261212/continuity-after.tap.gz) 及 [check](receipts-20261212/continuity-check.log) 通过。隔离时钟下用旧版实际写入仓库新浪原件，移去交付文件后新版结果哈希一致，原始链、结果链和预算文件哈希均不变，见[兼容回执](receipts-20261212/continuity-compat.json)。原两份日线重放输出与本页原 replay.json 逐字节相同。缺口修复、冲突及中断用例均为隔离样本。

```bash
cd V6_BO
node --test --test-reporter=tap tests/{history-receipt-*,history-backfill-budget,research-workspace-store,kline-source-continuity,public-stock-history,a-share-session-coverage,research-calendar-source,news-evidence-journal,shortline-minute-archive,market-feed-consensus,market-feed-input-integrity}.test.js
```

## 资金批次留存与单股归因

沿用 [0/422 原现场记录](../fayo-system-health-20261210/FUNDS_BATCH_RECOVERY.md)。C 原 fetchBatchFlowEM 返回的 fundsCoverage 不可枚举，普通数组转 JSON 会丢失回执。原模板的资金原始时间为空，采集时钟不替代资金时钟。只有当日实际适用代码、规范行、批次和实际消费者范围均保存，才可复核各自分母和缺失影响。

现有采集程序可在私有低优先级作业中调用 `src/core/fund-batch-archive.js` 的 archiveFundBatch。成功路径传入 `{root,rosterRoot,eligible,rows,consumers}`，rows 为原返回数组。失败路径使用空行并显式传 `coverage: error.fundsCoverage`。不能传原错误对象、URL、账户或凭据。文件交付用 UTF-8 私有 JSON、权限 0600、至多 2 MiB，顶层为 eligible、rows、coverage、consumers，**须在序列化前单独取出 coverage**。eligible 是实际适用代码数组。consumers 是原 auditFundDependencies 的 id、codes、required 数组。未提供消费者时不推测影响。

```sh
node V6_BO/scripts/audit-archived-funds.js /PRIVATE/funds --import /PRIVATE/receipt.json /PRIVATE/rosters
node V6_BO/scripts/audit-archived-funds.js /PRIVATE/funds --day 2026-12-10
node V6_BO/scripts/audit-archived-funds.js /PRIVATE/funds --day 2026-12-10 1797062399999 600000
```

- 只读本地文件，无自动联网或生产接入。名册根目录可省略，省略时 N 为空，仅对提供的适用范围核对。指定时必须有该日批次开始前已经取得的完整名册和原站材料。名册校验失败不降级。按采集日查询时，截止毫秒必须不晚于当前时钟，并且排除截止后才入库的批次。
- 结果按入库顺序返回。priorBatchHash 只连接同日、同名册哈希、同适用与计划代码集、同消费者范围的上一份入库记录。不得将最后导入的记录当作实时资金。原始档案含规范行和适配器回执，未取得供应商响应字节，无法认证真实机构交易。单股缺失为 null，真实返回的估算零为 0。当前精确模板所有资金原时点缺失，T 固定无可用记录。模板变更应独立验收。
- 复用原研究存储的私有独立目录和每条 2 MiB、2000 条、128 MiB 总上限，超限拒写，保留原文件。停止、升级和回退均保留原链，禁止用预算或历史数据重置来重试。
- 原适配器函数在隔离环境运行，未发供应商请求。422 合成代码分别返回 0 行、322 行、422 个零值，原时点均缺失。该组结果不能说明真实供应商或生产已恢复。当前仓库缺少原现场批次明细和当时消费者清单。覆盖合并名册、拒绝伪造时钟、重复导入、跨域对象、截点重放和链损坏。[首次隔离错误](receipts-20261212/funds-archive-before.tap.gz) 为跨 VM 对象未经转换便比较，已在对照前单独复制回执。[117 项组合](receipts-20261212/continuity-final.tap.gz)、[离线启动](receipts-20261212/continuity-boot.log) 和 [check](receipts-20261212/continuity-final-check.log) 已通过。与历史专项重叠，不相加。

```bash
cd V6_BO
node --test --test-reporter=tap tests/{fund-batch-*,dated-market-coverage,candidate-fund-evidence,em-funds-batch-recovery,bigmoney-funds-recovery,fund-history-cache,history-receipt-*,history-backfill-budget,quote-observation-view,research-workspace-store,funds-linkage-integrity,signal-condition-producers}.test.js
```

## 中断时的暂存文件

在隔离子进程实际执行原单轮命令。受控时钟下重放原新浪回执，目录 fsync 完成后、投影之前强制终止这一个测试子进程，移走临时交付文件，再从独立进程查询和继续。第一次预留仍在，状态 pending，冷却中不重试。第二次预留补算成功，后续 idle，只有 1 个已提交原件、1 个结果。见[脚本](receipts-20261212/restart.cjs)和[原始回执](receipts-20261212/restart.json)。复验在仓库根执行 `node docs/validation/fayo-data-capability-20261211/receipts-20261212/restart.cjs`。仅用于 Linux 私有临时目录，不触碰实际计划。

这次中断留下一个 .stage 文件名，与原件为同一 inode。更早中断还可能留下单独占空间的暂存文件。1ebe916c 的共享结果链只核已提交文件。本次在 DAT 三个分区复用原写锁和回调，最多含 8 个暂存文件名（含在写文件），每个 2 MiB，按 inode 去重核对原 128 MiB 总限额。已有残留时写前预留单条最大空间，可能提前拒写。遇超限、符号链接或权限异常，暂停新写入，仍可读取已校验结果。停调度、核对原件与独立备份，隔离核实残留，不自动删除。未改变共享存储、研究线或其他业务写入规则。

[3 个原始负控](receipts-20261212/stage-before.tap.gz) 和同一资金组合命令的 [120/120](receipts-20261212/stage-final.tap.gz)、[静态检查](receipts-20261212/stage-check.log)。旧头 1ebe916c 的 CI 48950315120 主原生 15588/15588 属于追加此修复之前的版本。

## 与原缓存核对和 #1042 组合

#1043 已按正常历史继承 dev 51bd13a1 和 [#1044 的只读核对](CACHE_COVERAGE.md)。合并 #1042 时只有两份交接冲突，已逐行保留并移出已合入的 #1036 历史段。#1044 原头 ab4fe15b 主 CI 48951022952 为 15582/15582。实际合入看最终组合头自己的门禁。此前 38abe861 和 ab4fe15b 的组合树 e774d5d9 在[进程实际时钟](receipts-20261212/daytime-safety.json)下已有输入、未显式暂停，中国时间 16 时，命令按窗口暂停，仅建立锁，无预算扣减。继承 #1042 后，[本地组合 176/176](receipts-20261212/combined-1042.tap.gz)、[check](receipts-20261212/combined-1042-check.log) 通过，强制退出恢复回执与 restart.json 逐字节相同。

```bash
cd V6_BO
node --test --test-reporter=tap tests/{history-cache-coverage,history-receipt-*,history-backfill-budget,fund-batch-*,dated-market-coverage,candidate-fund-evidence,em-funds-batch-recovery,bigmoney-funds-recovery,fund-history-cache,research-calendar-source,kline-source-continuity,kline-session-recovery,cached-kline-contract-reuse,quote-observation-view,public-stock-history,daily-pick-review}.test.js
```
