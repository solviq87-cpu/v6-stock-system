# 收盘市场证据的主动补采与复核

本次修复沿用 `V6_BO/server.js` 的 `marketRecovery()`。主页与手机状态都调用 `display()`，短线研究通过 `recoveredRows → tick()` 取同一批次。服务端的收盘归档回执先于投影，已有 `onCollected(day)` 触发 `close-snapshot` 刷新。原判断函数 `emotion` 在成功发布时重新运行。本专项只改变这条收盘证据链，保留已有供应商授权、限速、主副角色及归档门禁。

## 实际修复

|代码位置|基线触发条件及影响|本次行为|
|---|---|---|
|`src/research/shortline-market-backfill.js · createMarketBackfill`|某适配器抛出异常，缓存回退后原因丢失，仍可由旧响应产生同日指标|保留出错渠道、子接口、交易日、失败分类、检查时刻和已有回执时刻。已有同日历史仍可按原始时间读取|
|`src/research/shortline-v6-data.js · readMarket`|一个采集器同步抛错可阻止另一个启动，异步拒绝和空包都显示重试；用布尔值判断上涨家数会混淆零与缺失|隔离每个分支调用，为整体失败与空响应提供独立分类，逐字段检查真实缺项|
|`src/research/market-collection-issue.js`|采集异常可能携带链接、凭据或任意响应文本|从 HTTP 状态、curl 错误、Node 网络错误及解析错误映射固定枚举。未知异常仅保留 source-failed|
|`src/research/market-recovery.js · admitCloseRows`|字段回执晚于所属采集行，或早于该日收盘，可能进入档案与策略读取|按相同准入条件向归档、策略输入与展示供数。一个异常字段不影响同一行其他可验证字段；零为有效值|
|`createMarketRecovery · run/tick`|完整快照永久忽略到期复查；同日失败重启绕过冷却；空重试清除策略读到的上一批同日数据|按原四小时完整快照周期重查。空回执和异常保持有界退避；主实例恢复本日失败退避，原档案时间不被重试时钟前移。新的交易日重新收集。并发读同一个在途任务|
|`missingCloseFields/display`|只显示 partial，无法判断能补什么；原有格式 1 投影无对应字段|导出当前目标交易日缺项及连续三日样本条件。已有等价完整市场范围沿用原门禁。旧格式 1 缺项在读时从数据推导|
|`warmDetails`|单遍最多 1,500 只股票，两个回调每只至多各一次；只限制同时扫描 3 只|每轮最多 12 只（每批 3 只），有积压时经过 30 秒再推进。按代码从上一轮末尾继续，单只持续失败不会占满下一轮|

文件位置相对于 `V6_BO/`。对外数据新增 `missingFields`、`lastAttemptIssue`、`consecutiveMisses` 与 `sources[]` 的可选 `reason/day/checkedAt/retainedAt`，时钟单位是毫秒。收盘指标时点仍在 `metrics[field].date/knownAt`。判断目标日是否已经凑齐，应同时读取 `phase` 和 `missingFields`。检查时间与数据原始可知时间可不同。一条源失败记录仅表明对应请求失败；拿到的其他字段仍可展示。

## 有界实测

- 2026-12-01 12:39 UTC，在隔离 Linux / Node 24.22.3 调用真实历史补采器、真实市场读取器和真实补证投影。股票池取同花顺公开接口，Agu 返回访问拒绝。取得同日市场行 1 条，包含涨停、跌停、炸板率及题材扩散度 4 项。临时文件归档回读后触发 1 次收集回调。每个原始回执遵循原时点。证据时间、回执 SHA-256、10 个待补项与进程资源见 [采集回执](market-live.json)。
- 12:40 UTC 再采集同花顺同交易日响应 1 页，27,596 字节，HTTPS 用时 1,611 ms。同一真实响应及相同时钟分别进入基线与候选的原生解析、计算与投影。取值与可知时点四项均相同；双方均为 partial。涨停 64、跌停 16，炸板率 36.63%，扩散度 57.81%。分母仅限该供应商该日统计池。此次控制回放仅提供这一个真实渠道，其余适配器返回空，归档和通知均由隔离回调计数。输入 SHA-256、各次投影与新增缺项见 [同包回放](market-replay.json)。
- 本次公开字段验证未取得再分发许可。随仓只保留接收哈希、测量摘要与聚合统计。主机实际生产归档、双端连接和私有推送未参与实验。

## 专测与性能

基线 `fdf171efb22c56973580b4d3804eade50cd4ebc3` 在独立目录用相同 8 项回归测试复现 8 项失败。候选通过 8 项。组合包含 `shortline*.test.js`、共享盘面、归档失败隔离、角色切换和新测试，合计 255/255 通过，无跳过。记录为本地 Node 24.22.3 运行结果。全仓及物理设备状态见总交接。[基线 TAP](validation/market-base.tap.gz) · [候选组合 TAP](validation/market-combined.tap.gz)

```bash
node --test --test-reporter=tap V6_BO/tests/evidence-market-acquisition.test.js V6_BO/tests/shortline*.test.js V6_BO/tests/market-workspace-refresh.test.js V6_BO/tests/fayo-h02-recovery-publication.test.js V6_BO/tests/fayo-r-recovery-arbitration.test.js
node docs/evidence-acquisition/market-budget.cjs /absolute/path/to/checkout
```

同一主机、同一 Node 版本、固定 120 只合成收盘股票，两个详情供应商均返回空。每个版本独立启动一个进程，6 轮中首轮预热，后 5 轮取中位数。每轮详情调用由 240 降为 24，全部是本地回调。CPU 由 1.203 ms 降至 0.944 ms，墙钟由 0.795 ms 降至 0.385 ms。含冷启动的进程峰值 RSS 分别为 44,400 与 44,604 KiB。此项测量只反映一轮争用与有界请求数；没有测量全部股票的最终完成时间或开盘交易链路的 P99。[原始各轮结果](market-budget.json)

## 交接与回退

- 根基线、两个 PR 的文件表于 12:42 UTC 前再次核对。#659 已推进到 `28dd91559360a6d80b25e2ef2d241838a8887fdf`，#660 为 `9b5e9a80f9322f6358f6bdf5c778bf2508ce78c7`。本组四个研究源文件没有与两份文件表重合。总管可原样复用上述公共投影，双端使用同一交易日、指标及缺项字段。
- 回退由总管在独立分支反向应用本组源码改动；格式 1 的原有投影、历史档案与账户文件保持原位。无需执行数据库迁移。失败退避恢复以单一授权主实例为边界，跨不同主机同时运行主实例尚未实测。磁盘故障时内存仍退避，重启恢复依赖成功落盘。冷启动的上一批原始策略输入需重新读取，成功取得前显示缺口。
- 暂存的完整市场字段仍依赖真实行情、连续交易日证据及授权可用性。本工作未建立未披露数据的替代值。全系统策略获益、真实交易、实机切换及生产资源上限各需独立验收。
