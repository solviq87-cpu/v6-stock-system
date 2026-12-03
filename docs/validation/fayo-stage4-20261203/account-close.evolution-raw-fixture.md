# 明确原价的合成 benchmark 夹具纠正

基线冻结 `6dab1b937e63b245afefffdcab403c49fb71a463`，隔离分支 `work/fayo-stage4-raw-fixture-20261203`。问题 `S4-B02-RAW-FIXTURE-001` 是 B02 严格门禁接线后发现的原测试输入口径矛盾，涉及原 benchmark/敏感性研究消费者；不新增任务分母，也不把测试修正冒充运行程序功能。

原双版本全量的三处失败在 `evolution-statistics.test.js` 的 baseline/sensitivity/equal-weight。独立隔离完整重跑为 **38 项、35 pass/3 fail**；精确三项重跑为 **0 pass/3 fail，Node exit 1**，均保留原始日志。

实际原 ledger 复现表明：原 `history()` 在 dataset 和每根 bar 明确写 `priceBasis: unadjusted`，却生成 `10 + i*.015 ± .15 + j`。day61 开盘 **11.045 元（1104.5 分）**、前收10.75，被当前开盘门禁正确拒绝；day62又因半分前收拒绝。原 direct filled=0、cash=100000；原冻结等权两次入场均 blocked。没有 undefined 被错当声明，也没有 benchmark adapter 新增 raw 身份。此前7bbc只校验前收，恰好 day60 前收是分币，因而原非法 raw 开盘曾穿过。

这与此前完全未声明 priceBasis 的模型数学研究不同。不能删除 raw 声明、按 simulated 源豁免、对生产输入偷偷舍入，或放宽真实价格门禁。运行文件、adapter、model、价格声明和原全部 baseline/sensitivity/equal-weight 断言保持不变。

唯一原测试修改：明确 raw 的合成价格在生成时以整数分构造 OHLC，保持原股票数量、日期、状态、策略、费用参数和研究目标。新增一条 actual-ledger 反例验证：

- 原 baseline/sensitivity/equal-weight 所有断言仍执行，等权2只及5只覆盖恢复。
- 合法分币输入真实通过原下一开盘/T+1账本，零费用的单次往返净损益 **-2610**、最终现金/权益 **97390**；逐条 cashFlows 的 balance=前余额+amount，并核对无未平仓、原输入未变。这是刻意保留的亏损夹具及守恒验证，不是收益证据。
- 将当前开盘或前收各加半分，保持显式 raw 和 simulated 来源，均由原门禁拒绝：0成交、0已平仓、0持仓、现金100000、仅原始初始现金流，原输入未变，不能进入缺省 legacy 近似。

在准确隔离源上用 Node22.16、Node22.6（原 `--experimental-require-module` 旗）分别运行：

```sh
node --test tests/evolution-statistics.test.js tests/stage4-historical-price-basis.test.js tests/phase4-execution-limit-integrity.test.js
```

两版均 **62/62**，fail/cancelled/skipped/TODO 均0；最低版实际 Node exit0。两版是同组，不相加。原3个失败及这组相邻原声明/缺省兼容、双端镜像与严格 tick 门禁均通过。

`historical-session.js`、原 v2 ledger 和 `evolution-research-statistics.js` 与6dab源码逐字相同，其 SHA-256、原失败、actual拒绝与修复后账本回执、双版本日志在 `account-close.evolution-raw-fixture.json` 和压缩附件。没有新依赖、静态字节、生产配置/账户读写或真实外发。最终组合完整全量由总管继续；回滚仅撤销测试补丁，不撤销真实门禁或回滚用户数据。
