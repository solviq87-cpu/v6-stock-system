# C23、FN099、FN093、STR08 · 研究日报与原行情回执

基于 #1151 c798e631，独立补丁 [receipt.patch](../../../../scripts/fayo-c/shadow/receipt.patch)。在隔离树已装入同分支 dated.patch，对现有日期表与学习日报回归，不改共享源文件。Node v24.22.3，仓库根执行以下命令。

```sh
git apply --check scripts/fayo-c/shadow/receipt.patch
git apply scripts/fayo-c/shadow/receipt.patch
node --test --test-reporter=tap --test-concurrency=3 scripts/fayo-c/shadow/receipt.test.cjs V6_BO/tests/{fayo-ledger-*,fayo-learning-approval-clock*,fayo-competition-overlap*,wb129-learning-ledger*,wb129-shadow-receipt-scope*,wb129-factor-learning-verification*,fayo-wb129-label-clock*,fayo-recheck-selection*,shadow-rollback-executor*,factor-shadow-evolution*,dtl-original-data-kind-pairs*,factor-learning-reliability*}
```

- before.tap.gz 三个负控均复现。用 WB122 原价，单改 7 月 21 日回执到 16 时后 1 毫秒，修前次日仍计入 −2.0787746170678467%。修后次日和跨日均不可估，冻结队列不变。日诊断、前向观察各用自身截止时刻，明确的晚收、空时钟或时序冲突不能伪装成已在 observedAt 形成的截面。
- 沿用市场证据失效判据。撤回批次、股票声明冲突、错位切分或错位日报拒绝。个别失效行只影响依赖它的样本。原档未提供的可选时间不补造。
- after.tap 共 156 过、0 败、0 跳。包括 109 份历史日报、108 个成熟日的真实 IC、前向 1/5/20/60 与复盘 1/3/5/10/20 分开核算，隔离回滚和晋级拒绝。这里的训练资格只指原离线诊断约定。无新增真实前向、实际训练、持久试验或晋级，不代替业务端验收。

## 09.p、53.e、STR13、SYS46 · 影子衰减的配对回放

在同一隔离树中应用 `scripts/fayo-c/factors/training.patch` 后，运行 `node scripts/fayo-c/shadow/monitor.cjs` 对照 [monitor.json](monitor.json)。以 `node --test --test-reporter=tap scripts/fayo-c/shadow/monitor.test.cjs` 重跑 [3 项边界](monitor.tap)。原日期表、价格、分割、公式和冻结方向不变。调用原 assessShadowDecay 与 assessShadowRecovery，按目标日递增，只有触发之后新形成的完整两组五日才能验证恢复。合成反例覆盖触发、恢复、缺测和重复，不能与历史预警合计。

历史日报没有获准影子权重，原自比不能回答权重差异。这里按原 WB129 消融的两臂比较方向相同的等权与训练权重，按 24 股同一截面计算分数与次日原价涨幅的秩相关。108 个成熟日，按训练段分位划分的样本池下行、平稳、上行分别有 37、39、32 日，相关性平均差分别为 −0.00171、−0.02153、−0.04349。只反映样本池。事后排除 21 日特征窗至目标日任一股有已知权益断点的整个截面，只剩 25 天，缺口留在窗口中。两种口径都没有触发原联合衰减条件。不能推断正式策略稳定或有效，未登记为真实试验。

按 WB129 原 456 条历史信号逐项复核，1/5/20/60 日分别有 432/432/360/216 个原价观察，其中 2/8/29/52 个窗口跨已知权益断点。另有 24/24/96/240 个目标超出历史日历。未把原价当可归因收益，不改原观察，不新增前向天数。
