# 48.c、48.e · 五期限逐因子配对消融

**20 组都无法判定独立有效或无效。** 原 WB122 为 24 股、389 个共同日，横截面及留出期已被研究过。原 WB129 的净收益比较仅移除 SUMD20。独审以 H1 参数平移多期，本次沿用其 H1 原始两组名单校验值，分别按 1、3、5、10、20 日期限，只用前 280 日内已成熟的 259、257、255、250、240 个日截面拟合。沿用四项可算的历史研究公式，缺实报人民币成交额的 Amihud 继续留空。每次仅拿掉一项，其余参数冻结。

[逐笔](paired.json.gz) 先按同一截面选前三，分数并列按比例分摊，再看后效。验证期为 2026-07-20 至 10-09，留出为 10-12 至 12-25。信号次日开盘买，持有指定共同交易日数后开盘卖，跨阶段及未到期不估值。每席 10 万元，复用原模拟账本、整手、量、非 ST 限价情景和 T+1 约束。入场触及涨跌停、出场跌停、量不足、无法买一手或资料不齐均不递补。固定期限不顺延。以 30 万元名额为分母，按分扣双边各 8 基点佣金和卖出 5 基点税，另列 2 倍和 4 倍。每组独立计算，不累加重叠收益。日线无法证明开盘可成交，未建立真实滑点和逐日资格。

[摘要](ablation.json) 中 raw 为可计日，pathScreen 剔除任一臂名单路径出现已知权益断点的日，featureAndPathScreen 再剔除任何一股 21 日特征窗有断点的日。[27 个断点](action-days.json) 仅从[独审原件](https://github.com/solviq87-cpu/v6-stock-system/blob/c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52/docs/validation/fayo-independent-20261226/recheck/strategy/action-source.json)提取股票和日期，仅作事后敏感性隔离。未据此调整训练权重，也无法证明其他日无权益事件。原价训练及收件时点仍受原档限制。

以持有 5 日为例，下表列原费税下完整组减去移除组的日均净差，单位为基点。括号内为配对信号日数。

| 原因子 | 验证期隔离路径 | 留出期隔离路径 | 留出期同时隔离特征窗 |
| --- | ---: | ---: | ---: |
| qlib_cord20 | +12.70 (35) | +2.40 (33) | +3.96 (20) |
| qlib_vsumd20 | −4.43 (37) | +5.67 (32) | −1.93 (20) |
| qlib_wvma20 | −58.29 (26) | +21.15 (19) | +60.99 (9) |
| qlib_sumd20 | −51.48 (35) | −16.69 (33) | −26.35 (20) |

验证期同时隔离特征窗后全部无样本。事前按每段首日锚定，每隔持有期加 2 个共同交易日取一组，留出期全五期限各组在两层隔离后仅余 0 至 6 个不重叠日。个别区间仅描述差异，缺 QS 最小样本及独立时期、证券的证明，不作正式显著性判定。负差、零差、无数据分列，未登记新试验、改权重或晋级。

## 仓库根复验

```bash
node scripts/fayo-c/factors/ablation.cjs
node --test --test-reporter=tap scripts/fayo-c/factors/ablation.test.cjs V6_BO/tests/{research-stage4-statistical-boundaries.test.js,research-stage4-stats-f.test.js,dtl-nextbatch-consumers.test.js}
```

[原库与新增测试](ablation.tap) 共 21 项通过，逐笔复算 5,886 个名单及费率情景。另在隔离副本应用 [训练补丁](training.md) 后单独运行 `node --test --test-reporter=tap scripts/fayo-c/factors/ablation.test.cjs`，[6 项均通过](ablation-on-patch.tap)，完整 WB122 分析与逐笔结果不变。移除本目录新增脚本及其输出即可撤销本轮独立研究。
