# 因子学习、同池模型比较与反事实核对

基线 `c958da0c151255dc72abd762726e884cc3a3aadd`，首批源代码 `ae2b7722dcb188f2a52b798bebc3c5b36e052f58`。仅研究输入冻结、复盘和统计读路径有改动。既有四套策略、生产权重、概率标准与批准流程沿用原配置。

| 已复现问题 | 原路径与影响 | 验证修复 |
|---|---|---|
| 同池两模型的 Rank IC 分母不同 | `factor-rank-baselines.evaluate` 在一个市场日上只要该模型分数全平，就单独剔除该模型该日。基线反例等权可定义 4/5 天、线性 5/5 天，在不同日期计算均值 | 相同市场、股票和评估日，两者均有定义才汇总双方 IC；分母均为 4 天，记录具体排除日期。Top-3 对照继续展示该例中全部 5 天的同池结果 |
| Top-K 内部并列误报边界不确定 | 当第 2、3 名同分且第 4 名分数更低时，基线错误报告 5 个评估截面均有入选边界歧义 | 仅并列延伸到第 K 名以外才计入；同一例候选 0 个歧义日。真正跨界并列继续按剩余名额等份计入 |
| 迟到、错来源版本、撤销和冲突的因子被转成当日可用 | `factor-evidence-capture.factorProofValid → captureFactorEpisode → factor-shadow-evolution.freezeFeatureEpisode` 原来主要透传源名和 observation 时间，明示的较晚到达时刻和反证会丢失 | 两入口共用逐因子核对；当显式出现 knownAt、availableAt、firstKnownAt、receivedAt、recordedAt、revisedAt、证券、数据集或撤稿/冲突标记时检查它们。新冻结行保留白名单来源、观测时钟、已提供的可知时钟及证明 ID，已存在的旧冻结版本继续按旧哈希回读。通过原 `verifyAndJoin` 核验有效时钟确实进入原研究管道 |
| 原生历史回放接纳次日入档或更正 | `research-causal-diagnostics.nativePointInTime` 只核对少数时钟，公告最外层也未参与完整可知时刻过滤。复现实例使过期时点看到当日尚不可用的原生策略输出 | 检查输入对象中显式声明的三类附加时钟；公告目录、历史快照与嵌套证据分别过滤。恢复原十四策略证据前检查该包未被时点裁剪。真实函数输出在移除晚到证据前后严格一致；及时样本仍能改变对应日结果 |

## 原工程链路与验收边界

| 功能 | 实际入口与判据 | 已知边界 |
|---|---|---|
| 因子登记、训练、衰减、冷却和恢复 | `extended-factor-pack.json → freezeFeatureEpisode → verifyAndJoin → selectNonOverlappingMaturedCrossSections → evolveShadowFactors`。包、上一个已接受模型、样本前缀和已使用保留集指纹均有核对，冷却后须见新证据。 `factor-health.evaluateFactorHealth` 另行观察输入覆盖和同证券样本漂移 | 旧冻结版本缺少细化的分项凭据；在新版本中，源只给观察时钟时也无法证明实际首次公开时间。影子状态不自动晋升正式模型 |
| 重复因子与不稳定因子 | `factor-redundancy.assessFactorRedundancy` 使用并列平均秩、训练早晚分段和覆盖门槛；候选压制范围限影子增量。`assessFactorReliability` 检查同方向、分段、去掉最强支持日和新旧块反转 | 相同数值与高相关不证明定义相同；相关和稳定性不构成因果或未来收益 |
| 模型公平竞争 | `intelligence-research.buildWalkForward → compareFrozenRankModels` 使用同池训练方向、冻结训练权重、相同阶段和价格标签。 `compareShadowVersions` 对原始/已接受/候选各版本逐日配对并做留一日诊断。回测过拟合评估沿用 `evolution-research-statistics.overfittingStudy` 的完整试验矩阵与非重叠区间 | 同样本价格标签未计可成交成本。无覆盖时仍无模型比较结论，稀疏的 pairedRankIcDays 须和总参与天数同时审阅 |
| 成熟及失败样本、未选与遗漏 | `researchCohortCoverage` 对照所有原观察、成熟结果和排除原因；`strategyCompetition` 在同组分列选中、明确失败、未知；`research-daily-conclusion` 区分未入选、遗漏、过期和未覆盖。成熟学习按证券去重，重复覆盖的收益窗口不得当成新独立标签 | 缺失样本、未发生交易和明确失败不互相替代；没有原候选池无法估计真实错过机会 |
| 敏感性、反事实和归因 | `sensitivityStudy` 使用事前列出的情景、成本、时延与同一历史；`assessFactorMarginalContribution` 比较有无单因子增量；`reviewDecisionAlternatives / replayDecisionAlternatives` 读取事前冻结备选方案；`nativeCausalDiagnostics` 运行原生日级策略以测试未来扰动。独立策略归因使用原观察而非反推当时选择 | 替代路径和重复市场样本仅提供描述性比较。缺少真实成交、标签或原决定时不认证贡献，不推导因果结论 |

## 实测

2026-12-01，在独立 Linux 工作树 / Node v24.22.3 执行原生测试。训练、持出、错配及时钟反例使用确定性合成样本，单市场示例每天 6 只股票。基线先运行因子测试文件两份，原有 12 项通过，4 项新增红灯；修复后 16/16。补充的原生历史回放复现测试在基线失败，修复后通过。组合验证 302/302，通过、失败、未知、冲突、晚到、并列和旧格式场景均走原模块。另运行策略归因、当日候选、遗漏与边际贡献组合 37/37。两个组合存在相同文件，不叠加计数。

```bash
cd V6_BO
node --test tests/{factor-rank-baselines,factor-evidence-capture,factor-shadow-evolution,factor-health,factor-model-comparison,factor-marginal-contribution,factor-learning-reliability,factor-redundancy,research-cohort-coverage,research-state-review,intelligence-research,evolution-statistics,evolution-model-causality,fayo-causal-audit-output,fayo-intelligence-evolution,factor-authorized-market-bridge,phase4-workspace-fourteen-replay,deep-decision-research}.test.js
node --test tests/{independent-strategy-attribution,research-daily-conclusion,live-candidate-coverage,factor-marginal-contribution}.test.js
```

在当前工作树另行重跑 `docs/validation/fayo-intelligence-quality-20261130/live-intake/replay.cjs`，归档校验通过，真实公开日 K 120 根，原消费者 16 次研究尝试、0 已建模结果、0 独立成熟效果样本。期间联网 0、消息 0、effectVerified=false。该回放无法给出上述因子优化的实盘影响、真实选股提升率或独立样本外收益。不同构建下的真实开盘 CPU、内存与尾延迟需在总管授权环境采集；测试耗时仅作工程回归。

回滚时撤销对应源文件及回归改动。旧无 factorEvidence 的归档继续按指纹回读；新写的因子凭据位于冻结样本内部，旧版本忽略该附加字段，原文件与模型不能通过手动编辑去除。已提交的归档与原模型留存供复核。

## 本轮可复核收据

原始 TAP 采用无损 gzip。清单保存每份原文与压缩件的字节数、SHA-256、统计及对应源代码版本。比对 SHA 指受测模块的实现；基线负例包含为这次问题编写的新测试。[校验清单](validation/factor-validation-manifest.json)

- 基线 4 项因子反例与 1 项原生回放反例。[因子基线 TAP](validation/factor-capture-rank-before.tap.gz) · [回放基线 TAP](validation/factor-native-causal-before.tap.gz)
- 修复后的对应复测。[因子修复 TAP](validation/factor-capture-rank-after.tap.gz) · [回放修复 TAP](validation/factor-native-causal-after.tap.gz)
- 受影响模块组合 302/302，单列归因、遗漏与候选覆盖组合 37/37。[302 项 TAP](validation/factor-combined.tap.gz) · [37 项 TAP](validation/factor-attribution.tap.gz)
- 真实公开归档在当前源树用原脚本再执行一次，输出 120 根日线、16 次研究尝试、独立成熟效果样本 0。收据清单记载这次复跑的精确 HEAD 和时间。[原脚本输出](validation/factor-public-archive-replay.json)
