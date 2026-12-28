# 49.b、49.d、49.e、49.g、STR08 · 成对比较时点

原模块已按交易日核期限，但只要求预测早于目标收盘。重算摘要后，周五的 T+5 信号允许用下周四已知的输入，在相同目标和模型下形成了错误的合格配对。另有晚取、资金来源冲突和有效期到点仍可进入样本。九组控制修前全部失败，见 before.tap.gz。仅在独立补丁收紧二元包，原不带质量包的 49.a/f 协议不变。

候选以既有开盘模型的下一交易日北京时间 09:30 为预测最晚边界，到点拒绝。保留周末和节假日，按原交易所日历取下一场。它是防止使用后续交易信息的上界，不能证明输入在更早的信号时点或竞价时已可得。逐包仍核原 cutoff、来源、记录时间、版本和撤回。复用 flowClocksOK 与 flowMetadataOK。没有使用真实外部新闻或填造历史预测。

在根目录的隔离副本执行以下命令，见 after.tap，93 过、0 败、0 跳。Node v24.22.3。

```sh
git apply scripts/fayo-c/pairs/paired-clock.patch
node --test --test-reporter=tap scripts/fayo-c/pairs/pairs.test.cjs V6_BO/tests/{dtl-original-data-kind-pairs,dtl-nextbatch3-consumers,factor-shadow-evolution,fayo-a-factor-evidence-integrity}.test.js
```

配对样本为测试控制，原始独立贡献仍未知。独审 c1a8e6f3 的 recheck/strategy/raa52/source-window.json、pair-horizon.json 已确认知识版本可用时段极短、资金实收迟到、原预测缺失。新对照不替代四类信号当时封存的有无输入两臂、同一模型与成本、独立时期及后效。49.d 外部授权继续保留。
