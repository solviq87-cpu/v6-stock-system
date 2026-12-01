# 五个并行 PR 与可靠性专项的组合验证

在共同 dev 提交的独立工作目录中，实际装配可靠性专项和五个开放 PR。生产代码的三处共享路径全部保留双方的增量。两处测试夹具需要处理，其中一处复用 #661 的交付补丁。包含根目录交接文件的完整 Git tree 为 `e8eeebe64350c77e6133ee8bce92233f513418e2`，应用子树为 `56f8d0be901e4ad9cff115f353300f4abfa2586a`。下表均为实际参与装配的提交。[完整机器回执与原测试文件清单](receipt.json)

|输入|固定 SHA|
|---|---|
|共同 dev|`c958da0c151255dc72abd762726e884cc3a3aadd`|
|本专项|`f8cd35b94472bee3ab926d1b26e5227758709d28`|
|#660 决策卡、复盘、模拟账本|`7df31c0856e9c46cc46194fa7f2e3ac628c38dc6`|
|#661 公开证据与既有消费者|`79ae5ef8aab70fc03787c92be786a2da06e833b4`|
|#662 行情及量化证据|`717788bb67b850d8cd284f845c0d64d1e30ba155`|
|#663 证据契约与补证|`521d1ddd384fe43411b582cc7299eb6f19c09790`|
|#664 公告财报与事件|`07989c41bb44aa50fb226aa35c49522a41e88951`|

## 共享代码与冲突处理

|位置|装配后保留的行为|实际验证|
|---|---|---|
|`research-causal-diagnostics.js`|#660 的数值文本报价按数字计算批量、增量与重启指标。本专项的历史排名检查首次可知时间、实际记录时间和修订时间，同时检查公告外层回执。两组改动位于不同代码段。|合入原生诊断，运行双方原测试。|
|`evolution-statistics.test.js`|双方都在共同文件结尾各追加一条测试，产生文本冲突。先恢复本专项原文件，再追加 #660 相对 dev 的原始尾段。拼接结果逐字节等于共同文件加双方两个尾段。|CSV 数值路径和晚到/修订公告测试均通过。此补丁仅用于组合工作树。[测试冲突补丁](validation/interop-evolution-test.patch)|
|`server.js`|在原 readiness 路径收齐回执后取得当前时间，或沿用调用者显式指定的历史时点。#663 注入的五个源健康状态进入同一投影。后台财务归档读取和本专项 K 线快照保存均保留。|原入口时钟、回退和磁盘导入测试均运行。新增验证通过原生 cadence 和原生 readiness，确认当前时点能看到刚返回的回调，更早时点仍显示未知，证据核验、推送、交易权限均保持关闭。[跨组只读入口验证](validation/interop-readiness.cjs)|
|`decision-center-background.js`|#661 的严格历史回执校验和 #663 的异步财务筛选自动合入。第一次原游标测试仅返回 `status=admitted`，严格校验拒绝后仍有待办。|复用了 #661 交付的 `docs/evidence-acquisition/validation/e1-history-fixture.patch`，使测试回执绑定任务证券、日期、时间、独立组和指纹。保留原游标断言后，同一组合通过。|
|`DEPLOYMENT.md` 与 `HANDOFF.md`|逐组验证相对共同基线的每段文档更新均为新增。同一插入位置按 PR 号顺序保留。|各 PR 的文档均可从共同原文及自身新增段逐字节还原。完整树比业务组合多保留部署说明 30 行和交接 13 行。|

#662 与 #664 相对本专项没有同一代码路径。每个固定 PR 改动的测试文件都被纳入选择，清单另包含健康、调度、概率、研究缓存、原证据采集和消费回归。原始测试使用 Node v22.23.5、`--test-concurrency=2`，在隔离的 Linux 工作目录执行。

## 实际结果

|阶段|样本与结果|记录|
|---|---|---|
|保留两条统计测试后，应用 E1 夹具补丁前|74 文件，718 项，717 通过，1 项失败，跳过 0|[首次 TAP](validation/interop-initial.tap.gz)|
|应用 #661 的 E1 历史回执夹具后|相同 74 文件，718/718 通过，跳过 0|[修复后 TAP](validation/interop-final.tap.gz)|
|跨组服务入口单独复验|1/1 通过。真实回调的健康状态可以显示，状态中无供应方私有载荷|[入口 TAP](validation/interop-entry.tap.gz)|
|从固定输入重新装配全部文档与应用后|原 74 个文件加跨组入口，719/719 通过，跳过与取消均为零|[完整装配定向 TAP](validation/interop-complete.tap.gz)|

在组合后的代码上重跑 #660 的公开归档复盘，600000 腾讯未复权历史响应 SHA-256 为 `26132842d5b3568f8c8b9a6e195ea893faf0cb2895153299915ad52d11c6647b`。资料在四个原历史截点均尚未收到，回放得到四次 `unavailable-at-cutoff`，成熟效果样本为零。本次使用离线原始归档。组合覆盖定向回归，双端实机、生产部署与长期自然成熟样本尚未在本组合验证。

## 复现

从已取得上表 Git 对象的仓库根目录执行。`trial` 需是新的空闲路径。脚本仅创建本地分离工作树，先检查所有输入的共同基线，再对三个应用/文档目录做三方装配、处理上述两个测试、合并根文档，最后核对整树哈希。已有其他目录可以保留。

```bash
set -eu
trial="$(mktemp -d)/assembly"
receipts="$PWD/docs/intelligence-reliability"
python3 "$receipts/validation/assemble-interop.py" "$trial"
cd "$trial"
python3 - "$receipts" <<'PY'
import json, pathlib, subprocess, sys
bundle = pathlib.Path(sys.argv[1])
files = json.loads((bundle / 'receipt.json').read_text())['testFiles']
subprocess.run(['node', '--test', '--test-concurrency=2', '--test-reporter=tap',
                *files, str(bundle / 'validation/interop-readiness.cjs')], check=True)
PY
node docs/validation/fayo-cards-pick-review-20261201/replay-public.cjs
```

[固定输入装配脚本](validation/assemble-interop.py) · [每轮 TAP 摘要、组合 blob 和归档回放结果](receipt.json)
