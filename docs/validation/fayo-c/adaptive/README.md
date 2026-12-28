# FN095、STR08 · 自适应研究的可用时点

#1151 c798e631 原入口检查 knownAt，未完整处理显式收件、记录和撤回。隔离控制中晚两日到账的价格仍生成预测和回评，开盘后 1 毫秒才收齐的权重或行业档仍能通过开仓及后续学习。保留原始输入摘要，在计算副本使用已声明时间的最晚值，不用回看时钟补缺。原发布时间约束、最低样本、指数、回避条件和正式权重不变。见 [独立补丁](../../../../scripts/fayo-c/adaptive/timing.patch)。

修前 1/4，修后连同历史回归共 179/179。原 runAdaptiveJob 工作线程还实读 WB122 的 24 股、389 个共同日，末日 12/25 全部缺四指数同窗，24 股均不准入，学习无新增样本。已验证拒绝链。四指数及板块、权重、状态的原时点实证仍缺。正向时钟测试仅用原有合成夹具，不能当成市场预测。

在根目录隔离副本复验，Node v24.22.3。修前后回执为 before.tap.gz 和 after.tap。

```sh
git apply scripts/fayo-c/adaptive/timing.patch
node --test --test-reporter=tap scripts/fayo-c/adaptive/timing.test.cjs V6_BO/tests/{adaptive-*,native-adaptive-*,fayo-a-index-forecast-evidence,fayo-a-adaptive-publication,research-stage2-adaptive-averages,intelligence-residual-interval,evolution-market-integration}.test.js
```
