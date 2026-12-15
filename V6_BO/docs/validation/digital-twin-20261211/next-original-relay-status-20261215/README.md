# 盘后接力的次日成熟标签

## 修前差异

在 `14e9af14b2ae62d3430983409a8a5ccf8fe5aed3`，状态接口沿用信号日已封且信号后最高涨幅不超过 0.5% 的事后判断，误伤盘后研究次日能否封板的登记。原 78 条中 57 条归入事后，18 条显示已验，3 条待验。原始计算与旧回执保存在 [原接力批次](../next-original-relay-20261215/README.md)，对应源码快照为此修前提交。旧界面笼统写其他类型检验次日最高涨幅。原接口、交互界面和两条分类对照的四项失败保留在 [修前输出](before.txt)，仅去除工作区路径和行末空格。

## 核对口径

- 使用现有 `probability-contract.targetFor` 和原生产者的时间窗。只对 `yier` 与 `lianban` 识别同交易日北京时间 15 时 30 分起登记的次日封板目标。原生产者把目标写在观察证据，旧学习记录可按已声明的类型识别。若登记显式给出冲突事件，不能认定已验。
- 使用原交易日历、`validNext` 和既有下一交易日 15 时 10 分日线可用时点。次日封板须有布尔值，涨幅命中位不能代替。保留源否决、无效标签、历史回测、作废及事后登记。盘中、缺时钟或未来时间的接力暂待核验，不能据此推判失败。隔日才登记的旧卡归入事后。原始板位冲突与次日有效结果可同时留存。
- `zt`、`review` 与 `ztsent` 归入事后。原 `ztSealPush` 走事实播报，按封单额选取后登记，固定 50 不能解释为提前预测。未读取该类样本，未将其加入这 78 条。
- 状态页及任务前后计数复用同一分类。类型明细按行，任务回执沿用类型、代码、登记日去重。已验仅指研究标签成熟。原 `temporalNext`、`validNext`、`hasOutcome`、模型准入、校准、策略及阈值均未改动。

## 同一原件复核

[聚合回执](receipt.json) 沿用原 584 条登记中受通知选择影响的 78 条接力投影、原日历与原截止时点。逐行核对完整原件提供的两个有效性布尔值，未重做市场实验。78 条中一进二 70 条已验、3 条待验，连板接力 5 条已验。75 条成熟标签的次日封板 25 条、未封 50 条，另按价格分为 55 涨、20 跌。盘后原板位 59 封、6 未封、13 未知，6 条矛盾登记的次日未封全部保留。原件没有变化。

这次更正限状态显示与任务计数。投影受登记选择、剪枝、缺少独立冻结和历史原始档案限制。不能据此推断模型改善、收益、同版重复衰减或未登记机会。未增加市场样本、实验或正式验收数。

## 复核方法

在 V6_BO 下执行。私有投影仅由获授权的本地复核者读取，仓内只存摘要。

```sh
node --test --test-name-pattern='relay status|real learning HTTP' tests/learning-relay-base-integrity.test.js tests/learning-workbench.test.js tests/learning-status-http.test.js
node --test tests/learning-relay-base-integrity.test.js tests/learning-status-http.test.js tests/learning-workbench.test.js
node --test tests/learning-outcome-integrity.test.js tests/learning-contract-boundaries.test.js tests/probability-target-integrity.test.js tests/fayo-calendar-reload.test.js tests/fayo-ux-acceptance-group1.test.mjs
node docs/validation/digital-twin-20261211/next-original-relay-status-20261215/check.cjs "$PROJECTION_DIR"
```

首条命令使用新测试与修前源码保留失败，修后包含在第二条 39/39 中。第三条 51/51。界面仅调整原说明，使用本仓 FAYO Design Skill。浏览器与资产身份由主线合并差量后集中验证。未上线、未实发、未操作账户。

## 损坏的事件字段

独审在 `f831cf01` 发现，事件值或冻结目标若是含有同名 `toString` 属性的对象或其嵌套数组，转换成键会使整批状态和任务计数同时报错。[修前六组对照](target-before.json) 中三组异常值触发错误，三组正常值通过。修复只在接力状态入口先检查目标类型。非空非字符串仅使该条无效，正常行继续计数。空值和缺省值仍使用类型的默认目标，合法字符串及原别名不变。专项回归可执行以下命令。

```sh
node --test --test-name-pattern='malformed relay event targets' tests/learning-relay-base-integrity.test.js
```

另核对原档附加标志聚合件，SHA-256 为 `dd160162cd9ab6dd200f7472bb3ba2be0236222bbe42519eaa7900bb2906fb28`。聚合件所列原档、投影与事件契约摘要均匹配。主线逐行匹配原 78 条，显式事件、冻结目标、两种目标冲突、历史标记及两种历史回测模式计数均为 0。未发现上述异常值，沿用原 0 条事后、75 条成熟、3 条待验的复核结果。聚合件未认证原行情真值，本次未重跑市场研究。
