# FAYO 智能分析专项：第 06—07 组评价口径交接

工作区为本仓库根目录，基线 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`，分支 `work/fayo-intelligence-quality-20261130`。本代理未提交，供总管统一提交。未修改账户、报价、独立风控、交易权限、外部模型或发布配置。

## 本次实际修复及新增接线合同

1. **原日期窗口不被后续日历移动。** 原 `scorecards` 从最新分析取日历，历史信号的次日开盘和退出日可能随后来日历删除而变化；改为原信号日历固定窗口，后续窗口冲突保留 `calendar-revision-conflict`，不计算理想收益。原信号无日历不能用后来日历回填。
2. **观察日盘中保持未成熟。** 原实现只比较交易日期，在目标日 11:00 会把尚未闭合的目标记录为缺数据；现在固定到原目标日北京时间 15:10 的闭合证据截止，未到时 `pending`，原输入/回执与执行检查继续执行。
3. **完整分母可逐笔追溯。** 原分组计数已经保留通过/拒绝/未知等分母，本次补充 `attempts` 个体记录，包括未成熟、拒绝、未知、缺数据、无法参与和成功形成纸面估计的原信号。`observations` 兼容原结果子集。稳定 `sampleId` 与原 `runId`、系统/策略版本、期限关联，压力成本视图沿同样本身份。
4. **事前协议与历史描述明确区分。** 在原 analysis 事件的 `data.evaluationProtocol` 冻结目标、固定 1/5/20/60 交易日、成功标准、原信号和服务器登记时点、成本、日历、策略版本、股票范围和可用基准身份。缺属性的旧档案保持 `legacy-descriptive`；显式空/损坏协议阻断。晚于入场登记保留 `late-registration`，不变成可参与样本。
5. **成本与基准比较口径固定。** 新主评价默认采用原协议成本；任何显式费用覆盖都单列 `sensitivity`。原“个股成本后减基准毛收益”列保留，另提供同窗口、同百分比费用的 `benchmarkNetReturnPct` / `matchedCostExcessReturnPct`，不混为可成交指数收益。基准重复日期、非数值价格、未知/晚到/开盘前知识时点均不比较；新协议还要求原基准身份匹配，未事前提供基准保持未知。成本方案、旧/新评价模式及基准身份分别分组。
6. **原日常复盘正确消费。** `selectedRunReview` 识别新协议和日历阻断，并用单独的 `pendingCount`/pending 行区分未成熟与缺数据。原 counts 字段保留。总管已将其输入改为 `scorecard.attempts`，并接原事件保存前的协议冻结、列表分页与导出。
7. **第二轮独立交叉检查补齐旧档案质量门禁。** 原数值有效的 outcome/benchmark 仍可能带撤回、模拟、冲突或错证券/来源/价基声明；现在个股与基准父/子声明参与判定，子回执不得晚于原分析/服务器截止。原档案不删、不用较好旧价替代新的无效修订；无法比较保持未知。生命周期代理同时在原 decision 写档前拒绝不能被白名单擦除的声明，形成原输入与旧档案读取两处防线。

## 文件归属

本代理源文件：

- `V6_BO/src/core/research-evaluation-protocol.js`（新增纯函数）。
- `V6_BO/src/core/research-workspace-analytics.js`（仅 scorecards 及协议导出）。
- `V6_BO/src/core/research-review-metrics.js`（selectedRunReview 消费）。

本代理测试：

- `V6_BO/tests/research-evaluation-protocol.test.js`（新增）。
- `V6_BO/tests/research-scorecard-evaluation-causality.test.js`（新增）。
- `V6_BO/tests/research-review-metrics.test.js`（原测试保留，新增消费反例）。

总管的 `research-workspace.js` 负责保存/读取接线，不属于本代理修改；未改存储引擎或另建队列。

## 接口

`analytics.buildEvaluationProtocol(decision, {recordedAt, costs?})` 返回协议或 null。必须在原 analysis 追加前，以 appendEvent 同一 `recordedAt` 生成；失败也要保存 `evaluationProtocol: null`，不能省略属性而冒充旧档案。`validateEvaluationProtocol(protocol, decision, {recordedAt})` 重建合同并比较完整规范哈希；旧记录不能在读取时追补为事前协议。

`scorecards(events, {asOf, feeBps?, slippageBps?, sellTaxBps?})` 新增 `attempts`、`attemptTotal`、`evaluation`；每个 group 和 attempt 披露模式、规格哈希、成本、原协议哈希及基准范围。仅原协议有 `protocolHash`，旧档案为 null。无成本参数代表原冻结主口径；显式成本参数代表敏感性视图，即使数值恰好与原默认相同。

## 两轮开发 / 两轮检查证据

第一轮先固定反例，原实现 `logs/scorecard-before.tap.gz` 的 7 条需求测试均不通过。其中缺 attempts / 同成本列属于新增能力缺口，不能全部称为原逻辑错误。修复原窗口/成熟/基准输入后，与原成绩单及回执完整性测试合并通过 **53/53**（`logs/scorecard-after-first.tap.gz`）。

第二轮补事前协议、旧档案语义、冻结成本、基准身份与消费者；协议核心合并通过 **77/77**（`logs/protocol-second-round.tap.gz`）。随后 18 个相关测试文件、并发 2 的复核通过 **261/261**（`EVIDENCE_INDEX.json` 的中间轮次哈希记录）。独立交叉检查又发现旧行情/基准声明消费缺口，修复并补 2 条永久回归后，最新同范围通过 **263/263**，失败/跳过/取消均为 0（`logs/evaluation-consumers-cross-review-fixed.tap.gz`）。这不是全仓最终验收；总管负责全量/精确提交验证。

`signal_lifecycle` 代理独立检查本组 protocol/analytics/metrics 后通过 **38/38**；其另设的 3 组真实消费反例全部通过，`logs/lifecycle-evaluation-after.tap.gz` 中已撤回/冲突等不当纳入项均为空。声明擦除问题由其本人在原 decision builder 修复；本组仍独立拒绝旧档案的异常声明。最终 263 用例复核还覆盖基准父层显式币种/代码别名不一致，所有改动源文件和日志哈希见 `EVIDENCE_INDEX.json`。

运行命令（在 `V6_BO`）：

```sh
node --test --test-concurrency=2 --test-reporter=tap tests/research-evaluation-protocol.test.js tests/research-scorecard-evaluation-causality.test.js tests/research-workspace-analytics.test.js tests/research-scorecard-receipt-integrity.test.js tests/research-review-metrics.test.js tests/research-workspace.test.js tests/research-workspace-http.test.js tests/research-workspace-authority.test.js tests/model-forward-evaluation.test.js tests/fayo-a-forecast-feedback-evidence.test.js tests/fayo-a-forecast-learning-feedback.test.js tests/forward-signal-observer.test.js tests/pushed-outcome-review.test.js tests/fayo-a-pushed-outcome-integrity.test.js tests/learning-outcome-integrity.test.js tests/strategy-comparison-protocol.test.js tests/holding-period-comparison.test.js tests/research36-family-comparison.test.js
```

已执行 3 个改动源文件 `node --check` 与 `git diff --check`，通过。

## 同条件修前 / 修后比较

`comparison-evidence.cjs` 直接用 `git show 15cbd518:V6_BO/src/core/research-workspace-analytics.js` 加载确切基线实现，与当前实现消费**同一已冻结合成输入**。共同依赖明确保持一致；没有把新版候选策略表现混入评价器比较。`same-conditions-comparison.json` 保存输入和源码哈希、成本、窗口、结果、解释及限制，共 11 场景（含交叉检查发现的撤回基准和冲突行情）。

- 稳定窗口/默认费用：修前与修后均为 **-0.3162%** 纸面估计，原负结果保留。
- 删除后续日历的一天：修前入场从 4 月 10 日移到 4 月 13 日；修后仍保留原 4 月 10 日—13 日窗口，并明确冲突、净结果未知。
- 目标日 11:00：原 2 个通过信号为 pending 1 / missing 1；修后 pending 2 / missing 0。
- 同窗口基准毛收益约 1%，同成本估计约 0.5867%；新同成本超额约 -0.9029%，旧列保留。
- 原分组分母与新分母均 32 个尝试；原 8 条 observations 不删，新增 32 条个体状态，含拒绝、未知、不可参与和未成熟。
- 固定高成本 fee 32 / slippage 50 / sellTax 5 bps：显式同成本基线与原协议主评价均为 **-1.5842%**。价值在于固定口径，不能解读为提高收益。

复现：`node docs/validation/fayo-intelligence-quality-20261130/evaluation/comparison-evidence.cjs`。

所有价格/日历均为现有测试夹具，日历只是明确工作日序列，非交易所节假日认证。**独立成熟真实市场样本 = 0；选股改善、实际投资价值、概率校准均未知。**

## 复用的既有比较和研究约束

- `complete-workbench.runCompleteWorkbench({includeStrategyComparison:true})` → `strategy-portfolio-lab.replayStrategyPortfolios / describeStrategyComparison`：四独立原生纸面账户、同输入/费用/约束；完整订单/成交/权益证据。`unified-strategy-project.runUnifiedStrategyProject` 同样调用，原风险/费用/T+1 不放宽。交互输入原 20000 根总 K 线 / 单股 1000 根、结果 40000 行预算保留，超过预算返回不可用而非有利截断。
- `holding-period-comparison.runHoldingPeriodStudy`：复用原固定期限、配置指纹、完整损失/回撤/费用/不利路径与失败尝试；原 60000 workUnits / 40000 证据行预算保留。独立账户持有期研究不是相同入场样本的收益比较，旧 `trialBudgetVerified:false` / `independentHoldoutCertified:false` 保留。
- `model-forward-evaluation`：原冻结模型输入与版本、首个合格时序结果、重复/缺失/未成熟分母、完全相同输入的配对；naive（原收盘不变）/drift 透明预测基线沿同已观测行计算误差，不冒充交易净收益。原反馈至少 30 个成熟值、10 个非重叠窗口、5 只股票、完整到期结果、无修订冲突、公司行为清楚以及两类基线均胜出才能进入人工复核；即使满足也不自动训练/晋级。
- `research-problem-intake` 既有同证据研究问题绑定、最多 20 依据 / 100 问题 / 30 天范围保留；本轮没有启动外部模型/API、训练或参数晋级，不挤占核心运行资源。资源声明不等独立资源测量，不能以本轮测试认证训练预算。

## 原编号关联及范围

已核实根目录 `docs/validation/fayo-r-final-20261128/BATCH17.md` 的 F12.1（原策略公平比较）、F12.3（期限/成本/配置指纹）、F12.4（净结果/覆盖/尾部诊断）；本轮仅深化上述相关评价和消费缺口，不改写历史“局部”验收。BATCH11 的 F36.4 到期覆盖、F35.1 选择偏差与 F46.4 受控学习也有关联，既有模型反馈保护复验不冒充新完整能力。

## 尚不能认证与交接边界

未取得真实独立、自然到期的候选与执行证据；没有证明新增策略优势，未做独立概率校准。按百分比费用的 scorecard 仍为纸面估计，真实最低佣金、容量/排队与账户账本收益属于既有独立回放和现场证据。最新已知价格修订政策继续保留并标注，不篡改封存原事件。新协议存在不等于外部预注册、独立留出或研究试验额度已经认证。

真实来源长期可靠性/运行/备份恢复、线上消息送达、更正现场闭环、自然交易日积累和最终全仓合并验收由原职责继续跟踪。本轮没有实际推送或放宽发送资格。源文件差异可随本分支回退，不能删除已生成档案或回填旧协议。
