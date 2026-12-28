# C23、FN099、FN093、STR08 · 研究日报与原行情回执

基于 #1151 c798e631，独立补丁 [receipt.patch](../../../../scripts/fayo-c/shadow/receipt.patch)。在隔离树已装入同分支 dated.patch，对现有日期表与学习日报回归，不改共享源文件。Node v24.22.3，仓库根执行以下命令。

```sh
git apply --check scripts/fayo-c/shadow/receipt.patch
git apply scripts/fayo-c/shadow/receipt.patch
node --test --test-reporter=tap --test-concurrency=3 scripts/fayo-c/shadow/receipt.test.cjs V6_BO/tests/{fayo-ledger-*,fayo-learning-approval-clock*,fayo-competition-overlap*,wb129-learning-ledger*,wb129-shadow-receipt-scope*,wb129-factor-learning-verification*,fayo-wb129-label-clock*,fayo-recheck-selection*,shadow-rollback-executor*,factor-shadow-evolution*,dtl-original-data-kind-pairs*,factor-learning-reliability*}
```

- before.tap 三个负控均复现。用 WB122 原价，单改 7 月 21 日回执到 16 时后 1 毫秒，修前次日仍计入 −2.0787746170678467%。修后次日和跨日均不可估，冻结队列不变。日诊断、前向观察各用自身截止时刻，明确的晚收、空时钟或时序冲突不能伪装成已在 observedAt 形成的截面。
- 沿用市场证据失效判据。撤回批次、股票声明冲突、错位切分或错位日报拒绝。个别失效行只影响依赖它的样本。原档未提供的可选时间不补造。
- after.tap 共 156 过、0 败、0 跳。包括 109 份历史日报、108 个成熟日的真实 IC、前向 1/5/20/60 与复盘 1/3/5/10/20 分开核算，隔离回滚和晋级拒绝。这里的训练资格只指原离线诊断约定。无新增真实前向、实际训练、持久试验或晋级，不代替业务端验收。
