# 绯曜 FAYO C 线研究交付

供主工程选择补丁及 B 线复验。唯一台账为 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。基于 [#1151](https://github.com/solviq87-cpu/v6-stock-system/pull/1151) 的 `01e80dbc4c996d6e77f99a85ec82638882604dc8`，独立分支 `candidate/fayo-c-research-01e80dbc`。当前 12 份补丁与验证脚本打包提交 [257008caccf98d93a7d6d14eeb3c9a7457a646f3](https://github.com/solviq87-cpu/v6-stock-system/commit/257008caccf98d93a7d6d14eeb3c9a7457a646f3)。只写入 `docs/validation/fayo-c` 与 `scripts/fayo-c`。没有直接修改共享核心文件、正式权重、台账或部署环境。

**结论**　目前的历史证据不足以支持策略或因子晋级。109 份回放日报、5 次回放检查、0 条可验证的独立持久试验分开记录。预警不生成候选，冷却监测不再给未扣次的候选返回留出评分。真实历史研究止于 WB122 的 2026-12-25，原 280 日训练、109 日研究段均已被使用。未引入新留出或自然前向日。

[两份附件核对](original/alignment.json)确认单独任务书的 3,745 行与总交接第 3,632 至 7,376 行一致，1,229 个原号与仓库逐号一致。总交接的 276 项是旧快照。读取 #168 时记录 1,029 项正式签收、200 项未签。已从原 214 项索引剔除后续已签的 14 个原号，包括 42.b 和 80.i。[逐号关联](delivery/scope.json)列出 61 个研究及上下游关联原号，逐项给出原条件、[现有主工程证据键](../fayo-1151-evidence/index.json)、本线证据路径和未满足的真实条件。关联数不代表完成或待签数量。未上传私人交接原件。

## 批次、原号与实测

以下批次在 `candidate/fayo-c-research-2b9e069e` 上逐批推送，最新分支完整继承。重叠组不相加。涉及共享文件的补丁以[清单](delivery/patches.sha256)中的路径和内容为准，不叠加早期分支的同名文件。

| 原编号与原章节 | 提交 SHA | 对照、回归与证据 |
| --- | --- | --- |
| STR08、STR06、FN095、FN096、C23、49.b/d/e/g、48.c/e、31.a/b 等 | [c21c79fcda20c759ea7fb82116c84d0a57169260](https://github.com/solviq87-cpu/v6-stock-system/commit/c21c79fcda20c759ea7fb82116c84d0a57169260) | [继承七补丁及逐批 SHA](inherited.md)。2b9e069e 上[原组 588/591](original/baseline.log.gz)，[合用 628/631](original/inherited.log.gz) |
| STR08、STR13、SYS46 | [aa8e24b06503612b89d4fd52330f58f76d85b3c1](https://github.com/solviq87-cpu/v6-stock-system/commit/aa8e24b06503612b89d4fd52330f58f76d85b3c1) | [冷却期间隔离留出](cooldown/README.md)，1/5 → 5/5，专项 266/266 |
| 第四章 A–H、48.c/e、FN093 | [9f587986c6c2342102a3de53b1b00b3cd8b23151](https://github.com/solviq87-cpu/v6-stock-system/commit/9f587986c6c2342102a3de53b1b00b3cd8b23151) | [64 项按原语义对齐](catalog-factor/README.md)，1/4 → 4/4，原组 351/351。13 项公式和 51 项可复用构件分列 |
| STR05、27.a/b、28.a、31.a/b、51.a–d | [19185b36cda85919ae05c44216fe105db42e8501](https://github.com/solviq87-cpu/v6-stock-system/commit/19185b36cda85919ae05c44216fe105db42e8501) | [16 个家族、同日去重与成本](catalog-strategy/README.md)，0/7 → 7/7，合用 15/15 |
| STR08、48.c/e | [7db98e831298c01f28e6388e4a0be257325cefa1](https://github.com/solviq87-cpu/v6-stock-system/commit/7db98e831298c01f28e6388e4a0be257325cefa1) | [仅训练折的 55 对比较](catalog-factor/training.md)，5/5，合用 9/9 |
| C23、FN099、STR08、SYS46、S6-K2 | [9a3faef96881154130f60a78c520ffbeb6ff965e](https://github.com/solviq87-cpu/v6-stock-system/commit/9a3faef96881154130f60a78c520ffbeb6ff965e) | [持久预算与审核时钟](trials/README.md)，0/5 → 5/5，原组 56/60，合用 61/65。原实质条件从 1/2 更正为 0/2 |
| C23、FN099、FN093 | [141d253facc318176de1e1edb02500980a84fbb9](https://github.com/solviq87-cpu/v6-stock-system/commit/141d253facc318176de1e1edb02500980a84fbb9) | [告警与提议分列](purification/README.md)，0/3 → 3/3，合用 52/52 |
| 48.c/e、C23、FN093、09.p、53.e、STR13、SYS46 | [07c062c36182e78f509ee6fc33b14a69fc7ff072](https://github.com/solviq87-cpu/v6-stock-system/commit/07c062c36182e78f509ee6fc33b14a69fc7ff072) | [SUMD20 原登记到影子拒绝负控](vertical/README.md)，8/8，合用 17/17 |

## 哪些结果可以解释

- 10 条可计算的 research36 公式共命中 899 次，同一股票、交易日和原家族去重剩 621 组。739 次可估公式命中有 409 次扣费后净负。另有 42 项来源缺输入。实际入选须保留原策略版本、行情与发布身份，不能直接使用公式命中替代。
- [固定前三的成本压力回放](cost/wb122.json)共 81 笔模拟平仓，原费率下为 −6.9367%，双倍滑点及佣金时为 −15.6037%。该三日模拟与家族五日比较、因子 H1 消融各用自己的买卖窗口。
- SUMD20 与 20 日收益的训练期秩相关中位数为 0.947391。原 24 股队列内，严格筛选后可估 20 日，12 日改变研究前三名单。剔除重叠只剩 6 日，完整组减去因子组均值 −65.262 基点，区间跨零。验证段完整配对为 0 日。正式消费者缺来源元数据，原影子提案器拒绝未封存的历史报告，独立增益为未知。
- 仍需真实事前冻结、独立新时期及自然成熟后效、可核的实收时钟和证券状态、原模型档案和审批。原 60 个交易日观察与跨日恢复单列，不能凭空目录或历史重演签收。没有用外部付费服务、修改主工程或代替 B 线签收。

## 联合回归与复验方法

| #1151 基线 | 未应用 | 12 份同时应用 | 仅回环 HTTP | 失败断言比较 |
| --- | --- | --- | --- | --- |
| 2b9e069e | [627/634](original/combined/original.tap.gz) | [704/711](original/combined/patched.tap.gz) | [6/6](original/combined/http.tap) | [原组及新增项](original/combined/comparison.json) |
| 01e80dbc | [627/634](delivery/original.tap.gz) | [704/711](delivery/patched.tap.gz) | [6/6](delivery/http.tap) | [原组及新增项](delivery/comparison.json) |

两版均新增 77 项通过，未新增失败。原 7 个断言仍失败。其中 3 项要求历史诊断闭包 456 个文件，实际为 460。另 4 项来自 wb129-closure-substance.test.mjs，分别涉及两处 server.js 冻结摘要、SO-01 行情原件的继承状态、S3-K3 恢复和服务绑定。每一版均保留失败案例名、路径、期望值和实测值。两个基线的 server.js 摘要彼此不同，按各自基线对照。

旧版批次的[归档提交](https://github.com/solviq87-cpu/v6-stock-system/commit/e3d428fbc1a08abbdc97bb4211896c685a83a3bf)对应第一行。两版对照都在原始业务代码上运行，允许存在候选验证脚本与证据。使用 Node v24.22.3、Linux 临时目录和隔离网络，仅开放本机回环。未跑全仓 CI，未调整原测试或历史证据。

[补丁文件指纹](delivery/patches.sha256)及[诊断与信号清单](delivery/manifest.json)给出实际差异。12 份补丁涉及 14 个业务文件，诊断清单的 460 个路径均未增删，其中 5 个文件内容变化，25 个信号来源及其指纹相同。[历史重算](delivery/replay.json)对比 7 组结果。冷却修复改变研究代码指纹，费用与监测两份输出只有 fit 不同。因子目录的两处源码摘要随补丁改变。脚本按实际文件与现行拟合核对变化，保留原版摘要，未改写旧结果。

在当前候选分支的干净仓库根执行。两个测试命令保留原始非零退出状态，分别存档。无需将补丁直接写到共享工作区。

```bash
e=docs/validation/fayo-c/delivery
sha256sum -c "$e/patches.sha256"
w=$(mktemp -d)
git worktree add --detach "$w" HEAD
for p in scripts/fayo-c/*/*.patch docs/validation/fayo-c/strategy/research36.patch
do
  git apply --check "$p" && git -C "$w" apply --check "$p" && git -C "$w" apply "$p" || exit 1
done
# 两份 V6_BO 均按锁文件安装，已有相同环境可复用
(cd V6_BO && npm ci --omit=optional --ignore-scripts --no-audit --no-fund)
(cd "$w/V6_BO" && npm ci --omit=optional --ignore-scripts --no-audit --no-fund)
node scripts/fayo-c/manifest.cjs "$w" | cmp "$e/manifest.json" -
python3 scripts/fayo-c/original/scope.py | cmp "$e/scope.json" -
(cd "$w" && node scripts/fayo-c/original/reproduce.cjs) | cmp "$e/replay.json" -
unshare -rn bash -ec 'ip link set lo up; bash scripts/fayo-c/combined.sh --original' > "$w/base.tap" 2>&1
(cd "$w" && unshare -rn bash -ec 'ip link set lo up; bash scripts/fayo-c/combined.sh') > "$w/applied.tap" 2>&1
python3 scripts/fayo-c/original/compare.py "$w/base.tap" "$w/applied.tap" | cmp "$e/comparison.json" -
(cd "$w" && unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap scripts/fayo-c/http/research.test.cjs')
```

附件一致性可在原件所在机器上用 `python3 scripts/fayo-c/original/check.py "$handoff" "$taskbook"` 复算。脚本只输出摘要和编号统计。
