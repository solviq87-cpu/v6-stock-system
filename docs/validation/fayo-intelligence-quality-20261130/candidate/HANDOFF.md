# 候选质量子任务交接（2026-11-30）

## 最终状态与边界

本目录保存候选质量子任务的最终功能证据和必要失败历史。**31 个同输入合成案例验证的是证据约束、排序、未知状态与原行为兼容；没有证明选股效果、收益或投资价值提高。** 自然交易日效果样本为 0。

- 分支：`work/fayo-intelligence-quality-20261130`。
- 固定比较基线：`15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`。
- 本代理冻结 13 个源码／测试文件，未提交、未重置、未 stash；最终提交和集成验收由总管执行。
- 最终相关回归为 **132/132**，无失败、取消或跳过；这是功能验证结果，不能充当策略效果证据。
- 归档时逐一核对 13 文件 SHA-256，均与冻结清单一致。见 [source-freeze-manifest.json](source-freeze-manifest.json)。本目录整理没有修改运行代码。
- 本次保留原扫描顺序、原策略正常分值、风险拒绝和策略包。未扩展报价、账户、交易及推送权限。
- 原始子任务交接也保存在历史压缩包中；本文件将最终 31 例、最终 132 项回归和可移植复现命令置于主文，避免将中间结果当成最终结果。

## 实际优化及文件归属

| 文件（相对仓库根目录） | 实际变更 |
|---|---|
| `V6_BO/src/core/market-regime.js` | 原兼容计算与真实观测覆盖分开；缺项和无效观测明确未知，保留原高风险 clamp 和拒绝行为。 |
| `V6_BO/src/core/strategy-report.js` | 缺失市场观测显示“未判定”及缺项。 |
| `V6_BO/src/core/research-explanation-projection.js` | 历史策略追加规则后重算条件、独立性说明和覆盖范围。 |
| `V6_BO/src/strategy/candidate-rationale.js` | 研究排序移除类别数／规则数加成；复用共享引用摘要，保留条件、失效、来源原时点和截取说明。 |
| `V6_BO/src/strategy/scan-with-rationale.js` | 保存每行选入／排除理由及原计算范围。 |
| `V6_BO/src/strategy/market-sector-pattern-linkage.js` | 市场／板块的晚到、撤回、冲突和模拟信息不能提供正面支持。 |
| `V6_BO/src/strategy/market-sector-resilience.js` | 指数抗跌联动使用同一证据检查，避免相邻路径绕过。 |
| `V6_BO/src/strategy/research-context-evidence.js`（新增） | 共用时序与有效状态校验，复用原 `observed-market-timing.researchInstant`。 |
| `V6_BO/src/strategy/strategy-service.js` | 传递真正用于本次计算的原策略包版本及配置内容指纹。 |
| `V6_BO/src/strategy/universe-scanner.js` | 保留原评估器版本／配置指纹，不改变分值、排序或风险。 |
| `V6_BO/tests/fayo-intelligence-candidate-quality.test.js`（新增） | 已复现缺口、兼容及历史实际消费者验证。 |
| `V6_BO/tests/phase4-candidate-priority-integrity.test.js` | 为“完整观察”正控制补齐市场／板块来源时点；原断言保持。 |
| `V6_BO/tests/strategy-pack-metadata-consumption.test.js`（新增） | 原评估器、扫描、解释、档案的实际元数据消费，及无版本／同版本换配置行为。 |

### 已核实的原编号关联

| 原文档 | 关联能力 | 本次范围 |
|---|---|---|
| `docs/validation/fayo-r-final-20261128/BATCH4.md` | F22.1 共享证据与独立性、F22.2 反面证据、F22.3 撤去证据后保持未知 | 复用 `summarizeConditions`，不把规则类别数认证为独立票数。 |
| `docs/validation/fayo-r-final-20261128/BATCH17.md` | F09.1 趋势／动量扫描、F09.3 突破／战法／形态、F09.4 市场板块及可选公告联动 | 保留正常策略链，修复解释证据边界。 |
| `docs/validation/fayo-r-final-20261128/BATCH21.md` | F13.1 机会与风险分离、F13.6 原扫描信号生命周期 | 传递真实策略身份，保持交易风险门禁。 |
| `docs/validation/fayo-r-final-20261128/BATCH3.md` | F21.2 市场／策略研究 | 改进未知状态表达及原入口消费。 |

这些是已核实的能力关联，不代表上述大项或整个专项已整体验收。

## 原业务消费与接口

原扫描消费为 `universe-scanner.evaluateLinkage → scan-with-rationale.candidateRationale → researchWatchlist`。历史研究消费为 `historicalExplanations → scanUniverseWithRationale → 追加公开／关联／质量规则 → attachCandidateReview → 原历史研究观察池`。

实际策略身份消费为 `strategy-service.evaluateCandidate → universe-scanner.strategy → rationale → 原 screeningRecord.researchContext`。最后一个保存器由信号生命周期子任务负责，双方已用原实际扫描输入联测。没有另建存储、策略审批或信号。

| 新增／明确字段 | 合同 |
|---|---|
| `rationaleVersion` | `20261130-research-quality-1`，研究解释版本。 |
| `strategyVersion` | 复制原策略包声明版本；无原值为 `null`，不从解释版本推断策略版本。 |
| `strategyConfigHash` | 原评估器实际策略包 `SHA256(JSON.stringify(pack))`；原扫描字段为 `strategy.configHash`。只覆盖该策略包，不认证整个模型或扩展因子。 |
| `ruleCoverage` | 提供／显示规则数、遗漏规则身份和上游范围。上游仅有 `topDrivers` 时不声称覆盖所有策略条件。 |
| `evidenceReferences` | 保留 kind、source、tradeDate、observedAt、availableAt、knownAt、recordedAt、status；缺失原可知／接收时间不补为评估时钟。 |
| `evidenceIndependence` | 复用原共享证据语义；`independenceCertified=false`、`independentConfirmations=null`。兼容字段 `independentFamilyCount` 仍是类别数，已退出排序。 |
| `conditions` | 已报告命中、仍待证据及失效条件。命中标为 `reported-match`，不伪装独立认证。 |
| `researchSelectionAudit` | 原输入／选入数量，每行原位置与排除理由；`fullMarketCoverage=false`。 |

总管负责全量 `live-candidate-bridge` 截取和研究工作区日常结论；信号生命周期子任务负责有界保存、原信号关联等相邻合同。本子任务没有构造推送队列、伪造批准、发送消息或处理真实消息回执。

## 31 例同条件修前／修后比较

见 [same-input-comparison.json](same-input-comparison.json) 与 [compare-same-input.cjs](compare-same-input.cjs)。比较脚本递归从固定 Git 基线读取旧模块，检查原策略配置文件 SHA-256 相同；两版使用同一冻结输入与比较截点，检查输入没有变异。JSON 保留逐例完整输入、输入指纹、修前／修后输出、期望及各自分母。

| 范围 | 分母 | 基线 | 最终候选版本 |
|---|---:|---|---|
| 迟到、撤回、冲突、模拟来源、倒序时点及指数旁路的无效正面支持 | 20 | 20 例错误保留支持 | 0 例错误保留支持 |
| 有效联动、有效抗跌、两种原策略计算及越界高风险拒绝 | 5 | 原输出 | 5 例原结果保持 |
| 同一价格信息重复包装导致低原评分优先 | 1 | 1 例误升 | 0 例误升 |
| 缺失市场是否显式显示未知 | 1 | 否 | 是 |
| 仅有来源名、没有原时点 | 1 | `observed-watch` | `evidence-review` |
| 来源原时点保留 | 1 | 无新增引用合同 | 保留原时点，缺失为 `null` |
| 规则截取与重复／过期原行审计 | 2 | 原行保留但无新增审计合同 | 明确范围及每行排除／截取身份 |

这 31 例是为已复现边界构造的合成案例，不是具有代表性的市场样本，也不是 31 个交易日。原 29 例中间快照保存在压缩包，新增两例来自独立检查实际发现的问题；没有删除失败方案。

## 原策略版本的实际消费对照

见 [pack-metadata-baseline.json](pack-metadata-baseline.json) 与 [pack-metadata-baseline.cjs](pack-metadata-baseline.cjs)。该对照独立使用 2 只合成证券，其中 1 只为 ST 拒绝；不与 31 例分母合并计算准确率。

脚本从同一固定基线读取原 scanner、strategy-service、multi-strategy-engine、market-regime；其余相邻依赖使用本次工作树，因此这是原扫描／评分模块的定向兼容对照，不是完整旧版本部署回测。

- 两版原分值、证券顺序、pass、风险、权重及拒绝结果相同。
- 实际默认原包版本为 `1.0.0`；实际配置内容指纹为 `dd2d2e2c924b6cff99cd16bb3670bb59faa01097b4909a7cbfaf106afe8c4ff9`。
- 版本和指纹实际到达扫描、解释与原筛选档案；没有原声明的版本仍为 `null`。
- 相同版本名下配置内容改变会产生不同指纹；不把版本名相同视为方法完全相同。
- 原扫描没有声明的期限、到期时间及原信号身份保持未知，不生成固定 horizon、expiresAt 或 signalId。

## 两轮开发、两轮检查及独立检查

日志均在 [historical-validation.tar.gz](historical-validation.tar.gz) 中，索引及 SHA 见 [evidence-index.json](evidence-index.json)。下表按阶段披露中间失败，不能把各轮测试数相加当成独立样本。

| 阶段 | 日志（压缩包内 `history/`） | 通过／总数 | 解释 |
|---|---|---:|---|
| 首轮修前 | `before.tap` | 0/12 | 包含新增合同断言；不等于 12 个独立产品缺陷。 |
| 首轮针对修复 | `after-initial.tap` | 12/12 | 已复现边界通过。 |
| 首轮相邻回归 | `related-initial.tap` | 84/85 | 移除类别数排序后暴露唯一来源排序兼容问题，后续修复。 |
| 首轮修复复验 | `related-after.tap` | 112/112 | 包含原相关测试。 |
| 第二轮修前 | `second-round-before.tap` | 13/15 | 显式模拟来源和 helper ISO 截点归一化两个问题仍失败。 |
| 第二轮修后 | `second-round-after.tap` | 115/115 | 15 个针对案例及 100 个既有相关案例。 |
| 独立检查两问题修后 | `independent-two-fixes.tap` | 2/2 | 独立验证原高风险拒绝及缺时点降级。 |
| 独立修复相关回归 | `independent-fixes-after.tap` | 117/117 | 首次 115/115 没有被当作无缺陷保证。 |
| 元数据接线修前 | `pack-metadata-before.tap` | 0/3 | 原包版本在 scanner 丢失。 |
| 元数据只到解释、尚未到档案 | `pack-metadata-before-archive-hash.tap` | 131/132 | 原档案尚未保留配置指纹。 |
| 最终接线复验 | `final-metadata-related.tap` | 132/132 | 实际原消费者链路和相关行为通过。 |

独立检查的两项 P1 已修复并保留反例：

1. 风险分 101 的原计算会 clamp 至 100，产生 `risk_off`、突破 34 分／拒绝。首修将无效观测改为 `null` 后错误回填 50 算权重，变成 `neutral`、89 分／通过。最终将观测校验和原兼容计算分开：观测仍未知，计算保留原高风险拒绝；不得通过“未知”弱化原风险。
2. 只有来源名、没有原时点时，首修虽提示缺口，优先级仍可为 `observed-watch`。最终该缺口实际降至 `evidence-review`。正控制补齐原时点，原断言没有降低。

压缩包 `independent/fair-evaluation-before.tap` 保留另一个代理最初的 3 项失败，其中前 2 项属于本子任务；第 3 项是原筛选档案丢失撤回等旗标，由信号生命周期子任务／总管修复和验收，不能混入本子任务缺陷分母。该代理另核对的 729 组合合法市场输入兼容结果由其独立交接，本目录不以缺少本地完整材料的转述替代原证据。

## 复现命令

需要可运行现有测试的 Node.js 环境和 Git，仓库必须保留固定基线对象。两个脚本默认根据 `__dirname` 向上定位仓库，不依赖私人绝对路径；也可使用 `FAYO_REPO_ROOT` 指向完整检出。结果写回脚本所在的本目录，不修改运行源码。

在仓库根目录执行：

```sh
node docs/validation/fayo-intelligence-quality-20261130/candidate/compare-same-input.cjs
node docs/validation/fayo-intelligence-quality-20261130/candidate/pack-metadata-baseline.cjs
```

显式覆盖仓库定位的例子（仍在仓库根目录）：

```sh
FAYO_REPO_ROOT="$PWD" node docs/validation/fayo-intelligence-quality-20261130/candidate/compare-same-input.cjs
```

只将“当前源码重新运行”和本目录保存的“本次冻结快照”进行比较。源代码未来改变后，输出及 source hash 可能改变；原快照的 `candidate.status` 保留归档时 `working-tree-before-root-commit` 标识，该标识不是对重跑时 Git 提交状态的检测。归档时移植后重跑的 SHA 一致性见 [reproduction-verification.json](reproduction-verification.json)。

最终 132 项相关回归命令（在 `V6_BO` 目录）：

```sh
node --test --test-reporter=tap tests/strategy-pack-metadata-consumption.test.js tests/strategy-service.smoke.js tests/strategy-evidence-characterization.test.js tests/strategy-pack-regression.test.js tests/strategy-playbook-integration.test.js tests/extended-factor-fusion.test.js tests/fayo-intelligence-candidate-quality.test.js tests/candidate-rationale.test.js tests/phase4-candidate-priority-integrity.test.js tests/market-regime-missing.test.js tests/observed-market-regime.test.js tests/market-sector-pattern-linkage.test.js tests/market-sector-resilience.test.js tests/fayo-r-market-research-clock.test.js tests/multi-strategy-guardrails.test.js tests/phase4-strategy-input-integrity.test.js tests/research-explanation-ui.test.js tests/research-explanation-projection.test.js tests/weak-market-sector-preference.test.js tests/market-sector-stock-linkage.test.js
```

历史日志仅归档，不靠重新运行当前源码伪造过去的失败。压缩包用 `<repo>`／`evidence` 替换私人绝对路径前缀；断言、结果和错误内容保持。索引分别给出原始原件 SHA 和移植后归档 SHA，明确两者的区别。首轮 `before.tap` 实际使用 Node 默认文字 reporter，其扩展名不保证内容为 TAP。

## 数据、成本及未认证事项

自然交易日样本为 **0**。没有评估参与成交、费用、滑点、收益、回撤、真实上涨命中率、发现延迟或概率校准。31 例 JSON 的成本口径为 `not-applicable: no fills or returns evaluated`；fees 和 slippage 均为 `null`。没有使用涨幅或分数冒充推送后收益或上涨概率。

数据均为明确标注的合成功能输入。供应商名称只是输入声明，一致性检查不能认证供应商真实性；本目录也不包含外部真实数据接入证据。缺项市场的旧中性计算保留兼容，新观测字段和原报告明确“未知”。旧直接 rationale 输入没有原时点时保留兼容描述，但实际优先级为 `evidence-review`，不因有来源名就补成合格。

完整市场覆盖、可参与的自然交易日效果、目标环境性能、真实消息准入和更正回执、最终提交全量检查及合并后检查由总管按独立证据单列。未成熟的样本和未交付的外部依赖不能由本目录的功能回归标绿。
