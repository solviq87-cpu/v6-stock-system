# STR08、STR13、SYS46 · 冷却时不得查看新候选的留出结果

麒麟任务书第 96、104–110 行及总交接第 7451 行要求按 90 个信号日统一限制 6 次查看，失败尝试也计数。原 worker 在打开目标文件前检查预算，但冷却期间允许复核已接受的影子模型。原 evolveShadowFactors 在决定本次是否计算新候选前，已计算了新候选的留出成绩和边际贡献。档案却记录未评估、未扣次。即使没有正式晋级，返回成绩也会泄露留出信息。

[独立补丁](../../../../scripts/fayo-c/cooldown/holdout.patch)先执行旧版本相对原基准的衰减与恢复判断，在新候选接触留出数据前核对预算。只监控时，给新候选评分、分组、稳定性和消融传入空留出窗口。保留训练、验证、旧权重和监控结果。testDays 仍表示窗口可用天数，holdout.candidateEvaluated 和实际评分日数区分是否评估。恢复日后五个新成熟日才能评估。既有获准或拒绝的试验、预算、历史报告均不改写。

| 既有合成夹具的路径 | 修前未扣次却评分的日数 | 修后评分日数 |
| --- | ---: | ---: |
| 首次衰减告警 | 5 | 0 |
| 预算用尽的冷却期 | 10 | 0 |
| 恢复当天 | 11 | 0 |
| 恢复后仅四个新成熟日 | 4 | 0 |
| 恢复后满五个新成熟日且计次 | 5 | 5 |

[原版](before.tap.gz) 1/5，[补丁](after.tap) 5/5。[合用前七补丁的专项回归](regression.tap.gz) 266/266，含原 worker、预注册、预算、恢复、模型比较、净化和回滚。夹具的市场和价格均为协议测试数据，没有查看新真实留出或扣减真实研究预算。

在干净隔离副本先应用补丁，再于根目录复验。

```bash
unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap --test-timeout=240000 --test-concurrency=3 scripts/fayo-c/cooldown/controls.cjs V6_BO/tests/{factor-*shadow*,factor-global-trial-budget,factor-marginal-contribution,factor-model-comparison,factor-candidate-prereg,factor-prereg-window-integrity,factor-seed-prereg,fayo-a-factor-marginal-integrity,fayo-a-global-trial-integrity,fayo-a-prereg-integrity,fayo-a-trial-budget-integrity,factor-purification-marginal-gate,phase4-shadow-audit-chain-integrity,shadow-archive-identity,shadow-rollback-executor,wb129-shadow-receipt-scope}.test.js'
```
