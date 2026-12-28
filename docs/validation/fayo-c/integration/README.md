# STR08、C23、FN095、49.b/d/e/g、STR06 联合复验

原提交 [5074d001](https://github.com/solviq87-cpu/v6-stock-system/commit/5074d0017dbe74fc84836487fdd99eea9f7ccb9d) 的 base.log.gz 和 combined.log.gz 留存 #1151 当时的 c798e631 上的同组原回归和七补丁合用回归，585/588 与 621/624。三处原断言均锁定 456 个文件，实际 460。

#1151 推进至 1ca78963efe390c02172ecdcc1ddbb24dc1d75ba 后，从新提交建候选。保留新引入的证券归属、错码、重复行和学习窗校验，仅在两个新版函数上叠加回执和参考价差异。新增 4 个回归在移植后初验 [16/20](clocks-before.tap.gz)，补齐时钟后 [20/20](clocks-after.tap)。复验命令为在已应用补丁的隔离根运行下列测试。

```sh
node --test --test-reporter=tap scripts/fayo-c/{adaptive/timing.test,pairs/pairs.test,shadow/receipt.test}.cjs
```

批次、证券或指数包撤回，或晚于研究总截点才收到时拒绝研究。合法历史批次时钟不覆盖逐行时钟。逐条使用已有模型可知时点字段，另验首次观察及发布时间，修订须有对应回执。配对预测的行情或发布时间不得晚于原版本，WB122 逐行校验修订和收件上界。仅复验档案内部一致性，不能证明来源真实性。
