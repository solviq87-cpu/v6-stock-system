# 与相邻专项的固定版本组合验证

最终验证基于本专项融合提交 `8c2d60792f8f23b5946c27b27df21a85ee24b9c4`。最新 dev `975d5871d7ca780a892673fd7f12fac2dd6576c0` 已包含 #660。两轮均在独立的分离工作目录装配，保留全部应用、测试、部署说明和交接说明。前一轮 994 项定向组合全部通过；融合后的应用和测试逐字节相同，另在最终树上重跑 26 项原入口及本专项用例，全部通过。以下数字均为本地 Linux / Node v24.22.3 的实测。[输入与分叉点、测试清单、哈希](validation/interop-receipt.json)

|组件|固定版本|纳入方式|
|---|---|---|
|本专项第一轮| `a8befbc36da0e3c933d249d38b799ec9204a6779` |基于 dev `2f07d70` 的原始功能冻结提交|
|#660 决策卡与复盘| `01139661ff36d6ebfcc9fef5102bf4df293801e6` |第一轮对 `2f07d70` 取差。最终轮直接使用已合入该头的 dev|
|#661 证据获取及原消费者| `79ae5ef8aab70fc03787c92be786a2da06e833b4` |相对其实际分叉点 `c958da0` 作三方装配|
|#662 行情与资金| `717788bb67b850d8cd284f845c0d64d1e30ba155` |同上|
|#663 证据契约与补证| `521d1ddd384fe43411b582cc7299eb6f19c09790` |同上|
|#664 正式披露与事件| `07989c41bb44aa50fb226aa35c49522a41e88951` |同上|

## 共享路径与复核

本专项业务增量与五组同路径生产文件为零。#661 与 #663 共同改动 `decision-center-background.js`，Git 三方装配保留双方的历史采集回执约束与候选轮换，合成 blob 为 `0748304e092817a442962d44a5a7c78c913ea297`。该交集产生一项可复现的测试契约冲突。原 #663 游标夹具返回 `status:admitted`；#661 要求提供具体证券、日期、采集时间、独立组及指纹后才确认完成。原用例 4 项中 3 项通过，游标用例失败。在组合目录应用 #661 交付的 `docs/evidence-acquisition/validation/e1-history-fixture.patch`，补齐测试回执。各专项源码、游标断言和生产准入要求均保持原样。[夹具适配前 TAP](validation/interop-raw.tap.gz)

部署与交接说明的 PR 增量为段落插入。装配脚本核对每个 PR 的原始分叉版本，依次将新增段落映射到当前文档的原行边界，核对保留内容的行与数量。最终整树为 `88e91245fe0c900f53ddd28d65f2f6724ed9f8b2`，与第一轮实际运行 994 项的整树 `f492b31a8f469ec2b383f0048da706dbb933907b` 相比，仅 `.github/workflows/v6-ui-browser.yml` 有差异。两轮的 `V6_BO` 子树均为 `164e3e88f0f3d000aca71299f36895b68b5f8eac`。最终轮实际重跑覆盖取数健康报告、E1 游标、候选漏斗、推送事实、推荐核验及会话时点。[完整定向组合 994/994](validation/interop-combined.tap.gz) · [最终树定向确认 26/26](validation/interop-final-confirm.tap.gz)

## 原业务实际消费

- 组合运行了 104 个原测试文件及一个跨组服务入口。通过的原业务包括采集时钟进入 readiness、财务原始文件及指纹进入风险视图、十四条策略读取原始行情、缺字段和失效证据阻断历史学习、公告标题只进入对应的证据类别、纸面推演及通知回执的原门禁。测试并发为 2，994 项耗时 58.67 秒，跳过与取消均为零。[原始 TAP](validation/interop-combined.tap.gz)
- 用腾讯 600000 的已存公开行情回执重放报价投影、E2 休市边界和本专项推荐审核。响应原始 SHA-256 为 `54efcc9dede7c8cf89ee467e349e56a445f30f9e45d4888be318b7412591e470`，报价 10.26，保留原始时点。结果为带日期快照，实时核验未通过，即时推荐被拒绝。闭市跨源请求为零。本次使用已存回执。[报价消费回执](validation/interop-quote.json)
- 已归档的同一标的 120 个日期输入原四套策略后，可配对的可执行标的日期为零。原前瞻评估登记总尝试为 16，5、20、60 日的各 4 项均缺乏可计算净收益的条件。另以 #660 原复盘入口重放 600000 腾讯未复权归档，7 月的四个历史截点均为 `unavailable-at-cutoff`，成熟效果样本为零。[四套策略回执](validation/interop-strategies.json) · [选股复盘回执](validation/interop-pick-replay.json)

上述组合在本地使用原归档、合成测试和隔离存储。生产流量、真实手机和生产账户不在本项验收范围。最终的应用子树同一性足以复用同一份 994 项结果，最终轮独立执行数为 26。后续专项新提交需重新固定版本。

## 复现

在含所列 Git 对象的仓库根目录执行。源报告目录与新工作树分离。默认 `--base` 和 `--topic` 对应第一轮；下列命令指定最终版本。装配脚本按祖先关系跳过已纳入的 PR。执行测试仅使用临时工作树。

```bash
set -eu
bundle="$PWD/docs/real-world-quality"
trial="$(mktemp -d)/stack"
python3 "$bundle/validation/assemble-interop.py" "$trial" \
  --base 975d5871d7ca780a892673fd7f12fac2dd6576c0 \
  --topic 8c2d60792f8f23b5946c27b27df21a85ee24b9c4
cd "$trial"
git apply --check docs/evidence-acquisition/validation/e1-history-fixture.patch
git apply --index docs/evidence-acquisition/validation/e1-history-fixture.patch
test "$(git write-tree)" = 88e91245fe0c900f53ddd28d65f2f6724ed9f8b2
python3 - "$bundle/validation/interop-receipt.json" <<'PY'
import json, subprocess, sys
files = json.load(open(sys.argv[1]))['testFiles']
subprocess.run(['node', '--test', '--test-concurrency=2', '--test-reporter=tap', *files], check=True)
PY
node docs/validation/fayo-cards-pick-review-20261201/replay-public.cjs
mkdir -p docs/real-world-quality/validation
cp "$bundle/real-quote-chain.cjs" docs/real-world-quality/
cp "$bundle/validation/real-quote-chain.json" "$bundle/validation/strategies-real-replay.cjs" docs/real-world-quality/validation/
node docs/real-world-quality/real-quote-chain.cjs --replay docs/real-world-quality/validation/real-quote-chain.json
node docs/real-world-quality/validation/strategies-real-replay.cjs
```

回滚组合验证只涉及临时分离目录。总管可从对应的固定头重新装配；各 peer 的原分支及历史保留在原位。[固定版本装配脚本](validation/assemble-interop.py)
