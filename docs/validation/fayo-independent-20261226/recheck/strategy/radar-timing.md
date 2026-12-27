# R16、R18、R19、R20 的日期与回执复核

#1151 从 3e29ad446a3b3f053d8090ed46a85015617723fe 到 522f98cebfd7adff52c422fb73255dfe01823e55。按后一版 tests/radar-public-review-clock.test.js 的方式，用临时所有者、本机隔离合成档案核原后端和原页面函数。未启用其他身份、未发通知。真实首见与实际行情另见 [雷达原档复核](radar.md)。本轮不把合成流程计作自然盘或真实策略有效性。

## 旧问题和本次发现

* 比较 [旧版](radar-clock-original.json) 和 [新候选](radar-clock-current.json) 的 reverse。12 月 4 日第二次观察 at 为 10 点 30 分 10 秒，报价早 500 毫秒，收件早 200 毫秒。时钟前移至 at−200 或 at−1，旧版的 2 条规则确认被新版撤回，缓存详情也返回待核验。at 和报价后正好 15 秒均保留 2 条，超出 1 毫秒和跨日均不保留。原生时钟修正有效。
* 同一个新候选在前移 200 毫秒和 1 毫秒时，V6_BO/src/server/opportunity-radar.js 第 483 至 491 行仍在顶层输出 currentValid 为真及“原条件确认”。详情输出待核验。这是原读取器直接生成的两种结果。新 Tianshu 的 mapRadar 在 tianshu.html 第 3311 行另核 observedAt，不推定该入口一定显示了错误确认。
* 在缓存副本逐一引入矛盾，V6_BO/public/nova/radar-receipt-view.mjs 第 230 至 245、297 至 301 行主要检查公开观察时间。原源记录中的首见晚于修订、证券不符、价格或版本冲突等 15 个矛盾中有 14 个仍显示共振。V6_BO/src/core/radar-public-strategy-review.js 第 40 至 57 行拒绝了多数冲突，但首次发现推到次日、首次报价晚于发现时仍算两条。保留旧格式缺嵌套时钟且顶层完整相符的正例。
* 同一信号 12 月 4 日是周五，原交易日历给 12 月 7 日周一收盘。用原读档器直到 15 点 10 分前为待收盘，到 15 点 10 分至 16 点收件前为缺原条目，16 点起有 1 次观察，三版相同。用已有回执做单字段负控，原客户端把目标日改到周六或周日、或只换来源，仍可显示收盘及统计。把完整跨日汇总 asOf 倒填到信号当天或晚于收盘但早于收件 1 毫秒，仍显示 1 次观察。该组是读取端的受控反例，未发现原生产者自动生成周末目标日。
* [隔离建议](radar-timing.patch) 限原读取链。顶层确认须已到修订时点，原根的首见、首报和已有确认相符。次日回执随原绑定保留目标日与来源。已观察的日汇总保留末目标日、末收件时钟，读回时不能早于该时钟。保留旧字段兼容，不按周一至周五伪造法定交易日历。历史无绑定字段的回执仍缺少同等交叉证明。

[隔离版](radar-clock-isolated.json) 同一两次时钟回退后顶层均不确认。缓存 15 个矛盾全部撤回共振，兼容旧例和 15 秒边界仍通过。次日改日期和来源的错误读回消除，规则版本冲突只隐藏规则统计，真实价格观察独立保留。汇总早于收件 1 毫秒拒绝，收件时回读通过。所选 5 个文件 [128 项通过](radar-clock-tests.json)，只执行与本任务有关的测试范围。实际策略对照与原号签收仍分开。

## 复算

按 [临时副本说明](reproduce.md) 创建 S、L、R 和 inFayo，R 指旧 3e29ad44。另取 522f98ce 为 J。各次运行只读原源码，架设的合成档案使用临时路径后清理。

```bash
J="$T/newReader"
M="$T/fixedReader"
newPin=522f98cebfd7adff52c422fb73255dfe01823e55
extractFayo "$newPin" "$J"
cp -a "$J" "$M"
patchFayo "$M" radar-timing
inFayo "$R" "$S/radar-clock-check.cjs" "$pin" "$L/original.json"
inFayo "$J" "$S/radar-clock-check.cjs" "$newPin" "$L/current.json"
inFayo "$M" "$S/radar-clock-check.cjs" "$newPin" "$L/isolated.json"
inFayo "$M" --test --test-skip-pattern='viewer|role change|editor alone|revocation|notification|Feishu|runtime log' tests/{radar-public-strategy-review.test.js,radar-strategy-cohort.test.js,radar-next-session-review.test.js,radar-receipt-view.test.mjs,radar-cohort-view.test.mjs}
```
