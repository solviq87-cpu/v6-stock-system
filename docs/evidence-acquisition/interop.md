# 证据专项组合验证与总管交接

2026-12-01 在 #661 代码冻结后固定了五组输入，在隔离工作目录装配业务代码、测试及 `docs/`。最后一次运行覆盖 55 个测试文件，543 项全部通过。这个结果对应下表中的提交、#661 冻结提交和一处 E1 测试夹具补丁。双端实机、全组合全量回归、四套策略样本外评价及生产部署仍待总管验收。[机器清单及摘要](validation/interop.json)

|责任|组合输入|
|---|---|
|共同 dev 基线|`c958da0c151255dc72abd762726e884cc3a3aadd`|
|#660 总管，决策卡、模拟账本、复盘|`7df31c0856e9c46cc46194fa7f2e3ac628c38dc6`|
|#661 公开来源与既有消费者|冻结提交 `b75531e361f2a0dce86a490b388b9821349accfa`，对应 `V6_BO` Git tree 为 `b9d30dead52a13a6a310b09161d2fc70bd8c4848`|
|#662 E2 行情、资金及国际市场|`717788bb67b850d8cd284f845c0d64d1e30ba155`|
|#663 E1 契约、补证及业务联动|`7d37256e19cd5a945db48733e7f2dbb0a08fc087`|
|#664 E3 公告、财报及事件|`07989c41bb44aa50fb226aa35c49522a41e88951`|

## 共享接口与测试夹具

文件 `V6_BO/src/server/decision-center-background.js` 为 #661 和 E1 的实际业务交叉点。E1 增加缺失财务字段的异步读取和候选筛选，#661 校验历史采集回执所绑定的证券、交易日、采集时间、版本指纹及独立来源数。#661 将派发时刻保存在该次任务的 `dispatchedAt`，沿用原四参数 `successful(kind, result, task, now)`。两份代码以共同 dev 为基准可自动三方合入，组合文件的 Git blob 为 `0748304e092817a442962d44a5a7c78c913ea297`。

两组定时任务测试原先模拟了不同的输入。#661 的云端生命周期夹具现显式返回按证券读取的空财务归档和缺失原因。E1 的游标拥塞测试原来只返回 `status=admitted`，严格历史回执校验会拒绝这个夹具。配套补丁在该测试中填入派发任务的证券、日期、时间及测试指纹，保留原游标断言。这一处交给总管或 E1 在组合时核对，补丁可独立审阅。[E1 测试夹具补丁](validation/e1-history-fixture.patch)

根目录 `DEPLOYMENT.md`、`HANDOFF.md` 的多方改动需要总管逐段保留。这里的装配范围是 `V6_BO` 和 `docs`，其中包含实际模块、原消费者、测试、复盘脚本及公开样本。原工作分支、生产部署与主线不在本次装配写入范围内。

## 组合实测

|轮次|组成与范围|通过 / 执行|失败数|
|---|---|---:|---:|
|第一次|#660、#661 工作树、E2 `6af30a7`、E1 `fcbb5c3`、E3 `07989c4`，47 文件|480 / 482|2|
|夹具接通后|同一组接口和 47 文件，两份夹具均符合实际调用契约|482 / 482|0|
|更新后复验|#661 在审工作树、#660 `10f4552`、E1/E2 更新，补充归档完整性、研究能力及原有共享存储等，52 文件|524 / 524|0|
|#661 冻结后|冻结提交 `e9a333c`、#660 `10f4552`，新增来源字段及研究评估并发回归，54 文件|532 / 532|0|
|总管更新后|#661 `e9a333c`、#660 `7df31c0`，增加研究工作区原测试，55 文件|542 / 542|0|
|#661 最终提交|上表五组固定提交，新增对原始巨潮目录整页声明的回归，55 文件|543 / 543|0|

环境为隔离的 Linux 工作树、Node v22.23.5、`--test-concurrency=2`。末轮取消与跳过均为零。原始 TAP 按轮压缩，清单分别记录压缩前后 SHA-256、文件列表及业务子树。[第一次](validation/interop-initial.tap.gz) · [夹具接通](validation/interop-compatible.tap.gz) · [首次更新](validation/interop-expanded.tap.gz) · [#661 冻结](validation/interop-frozen.tap.gz) · [总管更新](validation/interop-manager-refreshed.tap.gz) · [最终提交](validation/interop-worker-final.tap.gz)

## 真实归档通过哪些判断

- 巨潮 600519 月度目录的一个真实响应含四行，E3 接受四份目录元数据。公告 `1225649896` 仅精确至 2026-10-31，盘中发布时间未知。通过 E1 实际契约得到 `SOURCE_TIME_OR_VALUE_UNQUALIFIED`、`records=0`、`assessment=missing`。补证任务、交易权限均未激活。目录只能证明这些目录行出现过，不能证明全月完整或公告中的经营事实。`localReadAt` 记录这次离线重读时刻。
- E2 对 31 项需求给出 22 项有目录类别候选、9 项目录缺口和 122 条路由。美国 10 年期国债需求映射到 #661 的 `us-treasury-yield-curve`，实际独立上游组一个。#661 存档可读 249 个 2025 年交易观测日，最后一天 2025-12-31 为 4.18%。E2 的 2026-12-01 当日需求要求两个独立组，实际字段覆盖、当日观测及持续可用率均未知，`dispatchAllowed=false`。
- #660 原脚本重放 600000 腾讯未复权真实历史字节。四个较早的决策截点均返回 `unavailable-at-cutoff`，有独立成熟结果的样本数为零。这份归档支持防止未来数据倒填的复验，尚不足以核算四策略收益。

以相同的四行原始巨潮目录另做一次 Python worker 到 Node 消费者的离线复验。原始响应产生四条可见目录，分别注入 `synthetic`、`withdrawn`、`sourceConflict` 整页声明后，三组均保留声明，返回 `invalid-or-stale` 和零条可见目录。这三组是构造反例，网络读取和研究授权在这项离线复验中以本地输入替代。复跑随代码提交的整页声明回归可执行 `node --test --test-name-pattern="CNINFO worker preserves adverse" V6_BO/tests/optional-research-sources.test.js`。

三条记录均使用公开数据和离线回放，没有发起生产交易或通知。原始响应摘要、分母、时钟、契约输出及归档版本详见 [组合回执](validation/interop.json)。

## 总管复验

在仓库根设置 `trial` 为全新临时工作目录的绝对路径。先核对 `git rev-parse "$topic:V6_BO"`。若不同于清单中的输入子树，应登记新快照并重跑。需先抓取表中各 PR 对象，以便三方比较。

```bash
set -eu
topic=b75531e361f2a0dce86a490b388b9821349accfa
base=c958da0c151255dc72abd762726e884cc3a3aadd
fixture="$PWD/docs/evidence-acquisition/validation/e1-history-fixture.patch"
manifest="$PWD/docs/evidence-acquisition/validation/interop.json"
git worktree add --detach "$trial" "$topic"
for head in 7df31c0856e9c46cc46194fa7f2e3ac628c38dc6 717788bb67b850d8cd284f845c0d64d1e30ba155 7d37256e19cd5a945db48733e7f2dbb0a08fc087 07989c41bb44aa50fb226aa35c49522a41e88951; do
  git diff --binary "$base...$head" -- V6_BO docs | git -C "$trial" apply --3way --index -
done
git -C "$trial" apply --check "$fixture"
git -C "$trial" apply --index "$fixture"
cd "$trial"
git rev-parse "$(git write-tree):V6_BO"
python3 -c 'import json,sys; print("\n".join(json.load(open(sys.argv[1]))["testFiles"]))' "$manifest" | xargs node --test --test-concurrency=2 --test-reporter=tap
node V6_BO/scripts/e2-market-evidence-audit.js
node docs/validation/fayo-cards-pick-review-20261201/replay-public.cjs
```

固定组合下的 `V6_BO` 子树应为 `537e2c1c1beaa958c7e003e8b2ffca4f7eaeb63d`。E1 后续若已吸收同一测试夹具，可先通过 `git apply --reverse --check` 核对它已存在，再跳过该补丁。各 PR 有新提交时，总管须同时核对时点、证券身份、归档版本、上游分组和原消费者权限。

整体组合回执按表中固定提交保存。E1 之后的 `38d41b3` 修改财报原始字节准入，本组在额外隔离目录重测了四个直接相关文件 31/31 及四股八份真实财报响应。该增量复测聚焦财务路径，不能套用旧版整体组合计数。[原件、反例与复跑入口](cross-group/README.md)

E1 的 `db886386ca173359eb8ed7175c41e1adfc4acc6a` 随后加入既有调度器可绑定的补证执行器。在上述财务组合上继续应用 E1 的差异，复查执行器、E1 契约、字段查询、既有来源审核、收盘市场补证及财报六个文件。首次隔离装配缺少两个包清单，npm 入口校验失败一项；补入同一棵树原有的根与后端清单后，53/53 通过。此处验证两个补证实现能在同树运行以及各自契约，尚未在生产中绑定外部调度 owner。[分轮日志哈希](validation/e1-adaptation.json)
