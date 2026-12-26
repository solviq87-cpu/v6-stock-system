# SYS46 历史 T+60 研究价格回算

基准 `40186199c07e7bcc1f327a894e38e01da410d8e5`。本次只读重放，未增加任何自然前向观察、授权、审批或签收。只复用仓库归档，未访问新数据源。运行时间见 runtime.txt，与下列历史报告时钟分开记录。

## 复现

从该基准的隔离仓库根目录执行，D 指向本目录的绝对路径。原模块与其数据档案须保持基准版本。输出写到复核副本即可。

```bash
export PATH=/workspace/runner/node_modules/node-linux-x64/bin:$PATH
env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 TZ=UTC node "$D/replay.cjs" > "$D/repeat.json"
cmp "$D/replay.json" "$D/repeat.json"
env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 TZ=Asia/Shanghai node "$D/replay.cjs" | sha256sum
env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 TZ=UTC node --test "$D/replay.test.cjs"
env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 TZ=UTC node --test --test-name-pattern='研究 1/5/20/60|只有已成熟|每日核对|基准价' V6_BO/tests/wb129-learning-ledger.test.mjs
```

`replay.cjs` 调用 V6_BO/src/core/wb129-learning-ledger.cjs 的 loadContext、frozenSignalQueue（第 285 行附近）、forwardForDay（第 323 行）及 buildLearningDailyLedger（第 768 行附近）。逐日核对原始观察器 forward-signal-observer.js 的 60 交易日状态、每日新增、价格变动、档案版本及原日报标签。按代码和交易日直接复算 100 ×（目标收盘价 − 基准收盘价）/ 基准收盘价，日历另由 research-calendar-source.js 与 trading-calendar.js 核验。未改原函数、未补行情、未写入前向档。

## 实测

* 输入取自 docs/validation/fayo-wb122-real-market-input-20261225.json。原取得说明为新浪不复权日线每股 400 根，实际交集档为 389 日 × 24 股，共 9336 行。按原 splitDay 280 继承 WB128 的 109 个日报版本，2026-07-20 至 2026-12-25。沪市 18 股、深市 6 股，含创业板及科创板，不能代表个人主板池或全市场。
* 原研究队列每隔 6 个交易日起一批，19 批 × 24 股共 456 项。到截止日有 9 批 216 项具备完整 T+60 收盘价格，最后一天新增 24 项。首项 600000 从 2026-07-20 的 9.14 元到 10-20 的 9.76 元，+6.783370%。末项 002594 从 09-24 的 84.34 元到 12-25 的 74.70 元，−11.429926%。原引擎毛价格变化均值 −1.560108%，仅描述重叠窗口，未扣费、未复权、无真实成交或选股收益含义。
* 原归档最后交易日为 12-25。原引擎最后一日原样输出 observed 216、pending 0、calendar-incomplete 240。原队列中 10-12 至 12-25 的 10 批超出原档日期上限。后验跨年研究日历把这些批次的理论到期日定位到 2027-01-05 至 03-30，全部未到期。已到期但未取得价格为 0。原 targetDate 仍为空，未将理论目标日写回原档。日报单一 targetDay 对应首批到期日，不适用其他批次。
* 109 日均与沪深研究日历的逐日开闭市记录一致。2026 日历原始首次观察为 2026-11-12T20:05:22.551912Z，晚于部分历史起点。2027 日历原始首次观察为 2026-12-25T08:12:03.465230Z，晚于末份报告 08:00:03Z。日历透过 2026-12-26 零点北京时间的只读查询事后交叉核对，未取得独立认证。历史重放日的北京时间依次为 16:00:00 研究基准、16:00:01 观察、16:00:02 重建队列冻结、16:00:03 报告。每次历史重建的冻结时钟跟随该日报日，不能证明真实信号在当年当日已登记。
* 109 日窗口的 2616 行 knownAt 与 observedAt 均填当日北京时间 15:00，缺少独立收件原件。公司行为字段声明数为零，无法确认任何窗口已排除公司行为影响。216 项只具备原引擎毛价格观察口径，严格公司行为独立清查与真实前向认证均未取得。24 股按原档重复采样，窗口重叠，不能当作 216 个独立事件。

## 回包定位

`replay.json` 的 sha256 保留源码及输入原始文件摘要，calendar 保留日历版本和 109 个日期，examples 含首末实例、基准与目标时钟、版本、各 60 个后续交易日。groups 为 19 批口径，daily 为 109 份日报状态、当日新增、版本、队列和市场指纹及原生回包摘要，rows 为 456 项 T+60 价格标签。originalLastReport 保留原口径，independentCheck 单列事后核对。5 项独立测试覆盖前一日尚未成熟、缺价、迟到、停牌、公司行为、缺基准、跨年时点与错漏日历，在内存副本注入反例。另运行两项原有相关测试，见 negative.tap、upstream.tap。
