# 既有日 K 缓存的只读缺口核对

沿 DAT-01/02、DAT-FRESH-15-01 和 [#168 原分工](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7647891834)。不动正式预算、K 线采集、服务端、策略或生产。不使用当日全市场名册回填历史。

## 复现与适用范围

在 dev 640dce0e 用原 tests/history-backfill-budget.test.js 中的 fixture 和 wireFunction 执行原 server.js 的 klineBackfill。原函数 blob 446d41eb51dbc3090ae36a1c3cc7dd3999a97735。隔离时钟为 2026-11-13 16:15 北京时间，输入为合成测试资料，传输在内存中替代，未访问数据供应商。

[原始输出](receipts-20261212/cache-negative.json) 保留了两次 stale=0、调用数为 0 的情况。第一份末日正确、七个交易日中缺 11 月 10 日。第二份文件时间在收盘后，但末行 10:00 取得。另一次由原函数接收缺中间日的六行，addedThis 为 1。以上仅证明程序行为，无法估算现场缺口。

## 入口

```bash
node V6_BO/scripts/audit-kline-cache.js /PRIVATE/history /PRIVATE/cache-copy
```

两个不同私有绝对目录均为 0700。首目录沿用 [历史计划](ARCHIVE_OPERATIONS.md) 的 plan.json（0600），只读 schemaVersion、from、to 和 tasks 中的 symbol、universeHistory。to 可取 last-closed。第二目录为既有 .kline_cache 合法隔离副本，按六位代码加 .json 读取。不会读取当前 .universe_cache.json、扫描整目录、改文件、安排调度或发送请求。单计划最多 60 项，内容和单缓存各限 1 MiB，缓存最多 500 行；同股同身份只查一次，冲突计划拒绝。每次查询以真实进程时钟为准。

- 复用 dailySessionScope 的原交易所日历和盘前可见身份。仅覆盖有日历证据的交易日。未知身份列 unknown，已知停牌列 suspended，上市前和退市后不要求成交记录。没有合格北交所日历则显示 calendar-unavailable。
- missing 为已知应有行情且未见行的日期，unsettled 为原取得时间或行情时间不满足日线完成条件的日期。candidateDates 只含有相应历史身份的缺失或未完成日。快照重建、被删除的争议日、待核停牌和零成交列 review。continuousThrough 遇首个未确认日停止，不能用 maxObserved 覆盖缺口。
- 缓存必须符合原 em、tx、ths 的前复权日线及量额声明。腾讯收盘价乘量估算单列 estimatedAmount，不能充当真实成交额。仅日期覆盖不证明复权版本或原始响应；未声明版本保持空值。禁止把此缓存拼入原价档案。程序永不授予学习、交易或通知资格。
- invalid-cache 表示文件读取、结构、空值或路径异常，unusable-evidence 表示隔离校验未通过。检查源文件、名册及日历，不能删除或直接重写有效历史。只读命令结束即停止，无需常驻。升级或回退只替换审计程序，保留全部历史及私有副本。
- C 线可在原 klineBackfill 预留之前和写回之前使用 inspectCachedSessions。传入 symbol、snapshot、from、to、asOf、universeHistory 和可选 calendarFile。只把原预算允许、具备取得条件的候选交给原槽位；回传后核对原缺日，不能将旧行情、缺额或复权冲突标为全部恢复。正式接入仍需原负责人验证。

[首次失败](receipts-20261212/cache-test-first.tap.gz) 为文件内容 null 被当成无缓存，已区分二者。[组合 95/95](receipts-20261212/cache-final.tap.gz) 含两类反例、周末 60 股上限、时钟、停牌、错股、错市、隔离 CLI 和原门禁。[静态检查](receipts-20261212/cache-check.log) 成功。原回执回放与原 replay.json 逐字节相同。无真实全市缓存或实时达标结论。

```bash
cd V6_BO
node --test --test-reporter=tap tests/{history-cache-coverage,history-receipt-*,history-backfill-budget,research-calendar-source,kline-source-continuity,kline-session-recovery,cached-kline-contract-reuse,quote-observation-view,public-stock-history}.test.js
```
