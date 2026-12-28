# STR08、C23、FN095、49.b/d/e/g、STR06 联合复验

原提交 [5074d001](https://github.com/solviq87-cpu/v6-stock-system/commit/5074d0017dbe74fc84836487fdd99eea9f7ccb9d) 的 base.log.gz 和 combined.log.gz 留存 #1151 当时的 c798e631 上的同组原回归和七补丁合用回归，585/588 与 621/624。三处原断言均锁定 456 个文件，实际 460。

#1151 推进至 1ca78963efe390c02172ecdcc1ddbb24dc1d75ba 后，从新提交建候选。保留新引入的证券归属、错码、重复行和学习窗校验，仅在两个新版函数上叠加回执和参考价差异。新增 4 个回归在移植后初验 [16/20](clocks-before.tap.gz)，补齐时钟后 [20/20](clocks-after.tap)。复验命令为在已应用补丁的隔离根运行下列测试。

```sh
node --test --test-reporter=tap scripts/fayo-c/{adaptive/timing.test,pairs/pairs.test,shadow/receipt.test}.cjs
```

批次、证券或指数包撤回，或晚于研究总截点才收到时拒绝研究。合法历史批次时钟不覆盖逐行时钟。逐条使用已有模型可知时点字段，另验首次观察及发布时间，修订须有对应回执。配对预测的行情或发布时间不得晚于原版本，WB122 逐行校验修订和收件上界。仅复验档案内部一致性，不能证明来源真实性。

## 1ca78963 与七补丁联合结果

| 原编号及范围 | 已运行 | 留证 |
| --- | --- | --- |
| STR08、STR06、FN095、FN096 等原选定回归，含新加入的学习窗口测试 | 588/591 | [未打补丁](latest-base.log.gz) |
| 同组加 C 线 40 项，七份补丁同时应用，含新版本主工程原断言 | 628/631 | [应用后](latest-combined.log.gz) |
| STR01、EV04、FN103、SYS46、STR12，既有形态、首记、前向及注册 | 253/253 | [inherited](inherited.tap.gz) |
| C23、FN099、STR13、SYS46，既有学习状态、回执、影子与撤回 | 228/228 | [observations](observations.tap.gz) |
| 31.a/b、STR05、11.b、28.a、40.a、45.b，策略独立副本 | 47/47 | [strategy](latest-strategy.tap) |
| FN095、FN096、STR06，原 HTTP 及工作线程 | 6/6 | [HTTP](../http/README.md) |

基线和联合测试均退出 1，未跳过用例。三项失败分别见 complete-workbench-cost-stress-display.test.mjs 第 407 行、complete-workbench-cost-stress.test.mjs 第 108 行和 final-evaluation-80de-projections.test.js 第 243 行。历史断言首项均要求 456，实测 460，因此后面的旧指纹比较未执行。没有替换或跳过原断言，也没有改动历史指纹。

另行[逐文件比对](manifest.json)两个副本。460 个路径和顺序一致。4 个文件摘要随补丁改变，诊断指纹随之改变，整合前须保留这项差异。25 个信号来源及指纹相同，四份名单计数分别为 16、26、24、25。候选在 V6_BO 无直接改动，应用全部补丁后为 10 个文件有改动、2 个新增。重新运行成本及影子回放，输出与前批封存 JSON 逐字节一致。没有重跑整仓 CI 或认定原失败通过。

以仓库根为当前目录，将干净副本创建在同层。Node v24.22.3，Linux，Bash。基线仅运行原用例。未应用时运行策略独立复验，避免叠打补丁。

```bash
set -euo pipefail
git worktree add --detach ../c-check HEAD
(
 cd ../c-check
 (cd V6_BO && npm ci --omit=optional --ignore-scripts --no-audit --no-fund)
 node --test --test-reporter=tap scripts/fayo-c/strategy/{replay,exposure}.test.cjs V6_BO/tests/{dtl-nextbatch2-consumers,fayo-market-mechanism-risk,phase4-execution-limit-integrity}.test.js
 sed -n '/^export TMPDIR/,$p' scripts/fayo-c/combined.sh | sed '/^for file in /,/^done/d;/scripts\/fayo-c\/{adaptive/d' > ../c-original-tests.sh
 unshare -rn bash -ec 'ip link set lo up; bash ../c-original-tests.sh' || echo "原选集失败，核对上表"
 for p in scripts/fayo-c/*/*.patch docs/validation/fayo-c/strategy/research36.patch; do
   git apply --check "$p"
   git apply "$p"
 done
 unshare -rn bash -ec 'ip link set lo up; bash scripts/fayo-c/combined.sh' || echo "联合选集失败，核对上表"
 unshare -rn bash -ec 'ip link set lo up; bash scripts/fayo-c/inherited.sh'
 unshare -rn bash -ec 'ip link set lo up; bash scripts/fayo-c/observations.sh'
 unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap scripts/fayo-c/http/research.test.cjs'
 node scripts/fayo-c/cost/replay.cjs | cmp - docs/validation/fayo-c/cost/wb122.json
 node scripts/fayo-c/shadow/monitor.cjs | cmp - docs/validation/fayo-c/shadow/monitor.json
)
node scripts/fayo-c/manifest.cjs ../c-check
```

撤销时仅在该副本逐份执行 `git apply -R --check` 与 `git apply -R`，核对副本状态。旧基线每批独立复验应取当批 SHA。新基线统一取当前七份，切勿与旧补丁叠用。
