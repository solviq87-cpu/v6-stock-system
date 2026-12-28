# C23、FN099、FN093 · 学习日报的净化计数

WB129 日报原来把每条输入质量原因当成一项已标记的影子候选。用 WB122 原档和临时反例走原 buildLearningDailyLedger 与 queryLearningDailyHistory 两个入口。只在临时副本将最后一天的部分行标为停牌，验证缺样本与低覆盖的区别。真实原档当日没有这些告警。

| 模拟停牌行数 | 受影响输入 | 预警 | 原报候选 | 修后候选 | 实际提议 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0 | 0 | 0 | 0 | 0 | 0 |
| 13 | 3 | 3 | 3 | 0 | 0 |
| 22 | 3 | 6 | 6 | 0 | 0 |

[独立补丁](../../../../scripts/fayo-c/purification/warnings.patch)保留全部预警，按实际因子列出受影响的输入，日报内候选标记数跟随本次提议数。只读历史诊断自身不生成提议。档案的预算消费独立核算。未改变有效率、衰减、停牌、预算、退役和正式权重判据。

[原版 0/3](before.tap.gz)。零停牌组缺分项字段，其余两组复现预警冒充候选。[补丁合用 52/52](after.tap.gz)含三项本批、三项回执与原回归。Node v24.22.3，基线 2b9e069e。在应用独立补丁的隔离副本中执行。

```bash
unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap --test-concurrency=3 scripts/fayo-c/purification/health.test.cjs scripts/fayo-c/shadow/receipt.test.cjs V6_BO/tests/{wb129-learning-ledger,wb129-factor-learning-verification}.test.mjs V6_BO/tests/{fayo-ledger-*,fayo-learning-approval-clock,fayo-competition-overlap,wb129-shadow-receipt-scope,fayo-wb129-label-clock,fayo-recheck-selection,fayo-study-window-inputs}.test.js'
```
