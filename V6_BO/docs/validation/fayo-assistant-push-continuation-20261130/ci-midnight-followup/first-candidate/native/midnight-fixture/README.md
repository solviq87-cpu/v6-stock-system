# 单一 CI 失败：报价正例测试时钟跨北京时间日期

## 结论与修改范围

`d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76` 的两个原生 CI，树均为 `62cafd7ffbd2258464c6f21979b4db500975ebf2`。原 push 的唯一失败来自测试正例使用实时 `Date.now()`，恰在北京时间午夜开始后的 15 秒内运行；其 `quoteAt = now - 15000` 已落在上一日。生产估值 reader 的同日门禁按预期拒绝报价，所以权益为 `null`。PR 同名测试晚 25.7 秒执行，报价和评估时点均在同一日，因此通过。

此次仅修改 `V6_BO/tests/deep-research-workspace.test.js` 一个正例：将 `Date.now()` 固定为 `Date.parse('2026-11-26T10:00:00+08:00')`，与原 `day: '2026-11-26'`、持仓日期一致，并加一句原因注释。没有修改生产代码、15 秒时效、同日判断或任何原断言；原 15000 ms 允许、15001 ms 拒绝、缺接收时间、模拟标记、显式 `canTrade: false` 的判据逐字保留。没有重跑、取消任何 CI。

## 原日志与生产读取链

| 原运行 | 同名测试日志时间 UTC | 北京时间 | 同名测试 | 完整 npm test |
|---|---|---|---|---|
| push 46456424812 / job 141980573016 | 2026-11-30 16:00:11.300 | 2026-12-01 00:00:11.300 | null ≠ 2000，失败 | 10777 总数，10776 通过，1 失败，0 跳过 |
| PR 46456444625 / job 141980642931 | 2026-11-30 16:00:37.014 | 2026-12-01 00:00:37.014 | 通过 | 10777 总数，10777 通过，0 失败，0 跳过 |

日志时间为测试结果输出时间，外部注入选取这个时窗的代表时刻；它不是对原 `Date.now()` 返回值的直接记录。原失败耗时仅 1.599179 ms，PR 对照 1.70975 ms；测试也将同一 `now` 显式传入估值 reader，因此根因并非运行超过 15 秒。

真实调用链：`deepAccountProjection` → `boundQuoteValuationMark` → `markOf` → `quoteObservationView` + `aShareCalendarDate`。

- `quoteObservationView` 在年龄为 15000 ms 时仍返回 `recent-unverified`，15001 ms 时返回 `stale`。
- `markOf` 还要求 `view.tradeDate === aShareCalendarDate(now)`；跨日的恰 15 秒报价因此被拒绝，`reason` 为 `QUOTE_OBSERVATION_ONLY`。
- `deepAccountProjection` 的 `day` 参数用于持仓 T+1/预留量检查，不替代报价本身的日期，因此测试中硬编码 `day` 不能消除实时 `now` 的跨日风险。
- `aShareCalendarDate` 按固定北京时间偏移计算日期；无需改变 CI 操作系统时区。

## 确定性反例与修复验证

`freeze-now.cjs` 只在测试子进程覆盖 `Date.now()`，未修改仓库或生产模块。保留的完整原测试文件和 SHA 见 `deep-research-workspace.before.js`、`baseline.json`。

| 执行 | 外部测试时钟 | 完整原测试文件结果 |
|---|---|---|
| 修改前 | 2026-12-01 00:00:11.300 +08:00 | 9 通过 / 1 失败，与原 CI 相同断言 |
| 修改前对照 | 2026-12-01 00:00:37.014 +08:00 | 10/10 通过 |
| 修改前固定盘中对照 | 2026-11-26 10:00:00 +08:00 | 10/10 通过 |
| 修改后 | 2026-12-01 00:00:11.300 +08:00 | 10/10 通过 |
| 修改后对照 | 2026-12-01 00:00:37.014 +08:00 | 10/10 通过 |

上述每次均零取消、零跳过。`before-runs.json`、`after-runs.json` 保存完整命令与退出码，分别对应同名 TAP 文件。

`probe-midnight.cjs` 直接加载原生产 reader，9/9 边界符合原合同：原 push 和 PR 时窗；00:00:14.999 跨日拒绝、00:00:15.000 同日允许；固定盘中恰 15 秒允许；15001 ms、缺接收时间、模拟、显式拒绝均拒绝。实际输出保存于 `production-boundaries.json`。

关联原测试只运行：`tests/deep-research-workspace.test.js`、`tests/account-equity-evidence.test.js`、`tests/quote-observation-view.test.js`，共 **33/33 通过，0 失败/取消/跳过**。`node --check` 和 `git diff --check` 通过。四个实际生产 reader 文件的修前与修后 SHA256 相同。

## 文件与证据边界

- `baseline.json`：原精确提交、Node 版本、原测试和四个真实生产文件哈希。
- `fixture-clock.patch`：唯一允许的修改；已程序断言剩余字节完全一致。
- `deep-research-workspace.after.js`：修改后精确测试字节，SHA256 `5764bf566eb24eb60515550610f09cfc6ddb61d891434b5a2a07ab74ad54a8ca`。
- `before-*.tap`、`after-*.tap`：完整实际测试输出，包括最初失败。
- `../download-manifest.json`：全部 24 个原生 job 的解码原日志与存储 gzip 哈希，34 个原始证据文件均已重新读取验证。
- `../SUMMARY.json`、`../SUMMARY.md`：两个 run 各自的 head、attempt、12 个 job 结论和准确 URL、checkout/tree、完整主测试计数及唯一失败上下文。

该修复只消除正例夹具依赖现实墙钟的偶发性。新的精确提交及 CI 由 root 另行验证；原失败永久保留，不将原 PR 成功移作新头通过。
