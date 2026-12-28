# STR06、STR08、STR10、FN096 · 分日期费用与样本外重放

基线 #1151 c798e631498099f33a2faf57b07aea29a4b24df7。共享源码仅交付 [独立补丁](../../../../scripts/fayo-c/cost/dated.patch)。根目录在干净的临时工作树内执行以下命令。使用 Node v24.22.3。

```sh
git apply --check scripts/fayo-c/cost/dated.patch
git apply scripts/fayo-c/cost/dated.patch
node --test --test-reporter=tap scripts/fayo-c/cost/dated.test.cjs
node scripts/fayo-c/cost/replay.cjs
cd V6_BO
node --test --test-reporter=tap tests/{complete-workbench-cost-stress*,research-validation-suite.test.js,preopen-cost-stress.test.js,ledger-opening-limit-causality.test.js,position-ledger-backtest.test.js}
```

- STR06、FN096 的完整工作台原先只翻倍固定费率，账本优先使用原日期表。修正后与多窗口评估共用佣金及最低佣金加倍函数，保留生效日、首知时刻、印花税与过户费。标量列取首个可执行日，逐笔仍取当日费率。超限场景拒绝。合成两版费率经原入口与四次独立账本比对，见 before.tap.gz 和 after.tap，1/3 → 3/3。未证明用户实际费率或 HTTP 业务验收。
- STR08、STR10 单测含开盘晚 1 毫秒、截点以后变表、超限及不可变输入。wb122.json 独立复用 WB129 原训练和固定前三名，逐日核对沪深日历和输入前缀。每个拟合目标必须早于留出首日，按买卖两腿逐笔核费用，核三日持有与卖出时序。未做参数寻优。回放由原账本与相同加压函数执行，选股与默认扫描器区分。历史归档已被研究多次，无首次盲测或前向证明。
- 真实原价共 24 股、109 日，手续费 8 bp、卖出税 5 bp、最低 5 元、滑点 10 bp 是压力测试假设。四组均亏损，不能据此认定策略衰减或自动调权。日线无法核实当时可成交量、完整除权及实收，留出段存在已知权益断点。只用于检验费用与账本行为。
- 原回归两次均退出 1，各 70/72，无跳过。regression-base.tap.gz 与 regression-after.tap.gz 保留相同两处诊断闭包断言失败，原断言 456，实际 460。未改基线断言、发布入口或策略。撤回时从隔离工作树反向应用本补丁。
