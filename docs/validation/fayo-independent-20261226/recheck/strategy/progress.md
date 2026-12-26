# SYS46 独立反例与隔离候选

基准为 #1151 的 `362a0802b64468a437e8b1f29bafefee45adb5f1`。原文件 `V6_BO/src/core/factor-forward-progress.js`。所有价格、选股和时钟均来自仓库的合成工程夹具，通过原 `scripts/factor-research-agent.js` 的单次入口、原预检和原私有临时目录读写。实测没有外部连接、通知、交易、审批、正式试验或自然前向新增。进度的 `recorded` 仅表明已归档。

| 原号及位置 | 输入、实际与预期 | 候选和复测 |
|---|---|---|
| SYS46、STR08，原 35–47、59、64 行 | 检查行情、选股、因子中的 22 项单字段负控。11 项明确过时、撤销或不可能的日线首知声明，4 项与研究权限不相容的声明，被旧入口放入采集档。其余 7 项原有门禁拒绝。以首知为例，行情 16:03 采收、16:04 运行，日线声明 16:04:05 才首知仍落 1 份档案。预期不得落档。权限冲突组只证来源标记在投影中丢失，原系统并未获得任何新增执行权限。 | `progress-input.patch` 补同字段和来源状态。隔离后 0/22 落档，正常 16:02:59 及显式 stale 为 false 的两项仍成功。若原业务数据另含可交易性事实，主工程需区分该事实和执行权限，不能因事实本身改变选股。 |
| SYS46、C21、C32，原 197–208、222 行 | 终点应显示 4 条可估（含 1 条真实数值为零的合成对照）、1 条停牌、1 条公司行动。保持总数 6 不变，单独把派生摘要改成 6、0、0 并按原格式重建摘要自身校验，原 `readProgress` 和 `inspectLearningRuntime` 都继续显示 recorded。此为隔离完整性反例，无证据表明生产发生过。 | `progress-counts.patch` 由核过完整结果的原执行进程另存一份 0600 只写一次的摘要承诺。预检只比对承诺，不读留出结果。两入口改为 unverified。它解决单一摘要错写，无法认证两个文件同时被更写或外部源真伪。旧档无该凭据应标未核实或按原件另核，不得据此重跑学习。 |

原 9 个 SYS46 测试通过。隔离候选的 3 个相关测试文件共 40 个通过。合成冻结日 2026-11-16，2027-02-17 是第 60 个交易日，逐日留档 7 天、缺 53 天。T+1、5、20、60 分别有 6、6、6、4 条可核价格。同批重跑 unchanged，所有审批、自动晋级、交易、通知与前向认证标志均为假。输入及读回详见 `progress-check.json` 与 `progress-isolated.json`。首次试跑的临时路径含保留段 strategy，原私有目录保护按约拒绝，换用 /tmp 下由夹具随机创建、结束即删除的独立目录后完成。没有修改生产路径保护。

## 复现

在已有基准的独立副本运行。不得把补丁应用到主工作树。D 为本目录绝对路径，S 为新建私有临时目录，原脚本有意只运行合成样本。

```bash
set -euo pipefail
D="$(pwd)"
S="$(mktemp -d)"
git -C "$CANDIDATE" archive 362a0802b64468a437e8b1f29bafefee45adb5f1 V6_BO | tar -x -C "$S"
cd "$S/V6_BO"
env -i HOME="$S" TMPDIR=/tmp TZ=Asia/Shanghai PATH="$PATH" node "$D/progress-check.cjs" "$S/before.json"
env -i HOME="$S" TMPDIR=/tmp TZ=Asia/Shanghai PATH="$PATH" node --test tests/fayo-forward-progress.test.js
cd "$S"
git apply "$D/progress-input.patch"
git apply "$D/progress-counts.patch"
cd "$S/V6_BO"
env -i HOME="$S" TMPDIR=/tmp TZ=Asia/Shanghai PATH="$PATH" node "$D/progress-check.cjs" "$S/after.json"
env -i HOME="$S" TMPDIR=/tmp TZ=Asia/Shanghai PATH="$PATH" node --test tests/fayo-forward-progress.test.js tests/factor-research-agent.test.js tests/learning-runtime-preflight.test.js
```

测试记录只保留用例名称、统计和原输出 SHA-256。对照原件无需任何行情凭据。独立验收不修改主分支、不另开常驻进程，不签收。T+60 自然观察仍未成熟，不阻塞系统交付。
