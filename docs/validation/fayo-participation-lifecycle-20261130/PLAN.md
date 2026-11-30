# 完整参与计划、保守回放与独立推送检查

日期：2026-11-30。执行组交接，未自行提交。开发工作区为 `fayo-lifecycle`，分支为 `work/fayo-position-lifecycle-20261130`，本组检查时 HEAD 为 `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`。最终合并提交、全量检查及部署结果由总管记录。

本文说明本组实际负责的计划计算、`nextplan` 接线、保守回放和独立对抗检查。人工成交与实际持仓详见同目录 `LEDGER.md`；不能把下列定向测试数字累加为全工程测试数，也不能据此把用户进度图中的功能项直接标成完整验收。

## 一、基线与原始能力审计

先只读核对旧工作区与交接文件，再使用最新可用已提交集成基线建立独立副本。本次没有复制其他工作区的未提交修改、实际持仓、私密配置或运行数据。

| 原模块或能力 | 开发前核查结果 | 证据与复用决定 |
| --- | --- | --- |
| `nextplan.js` 的选股评分、量比、板块/资金解释、次日条件 | 已具备 | 保留 `evaluate`、`buildPlan`、`formatPlan` 等原入口及原评分计算，原 server 的次日计划入口继续调用。 |
| `nextplan.js` 的可操作价位和确认状态 | 部分具备 | 原代码以现价百分比与 MA5 组合生成区间、止损和目标，并以分数输出可布局档位；没有完整信号版本、原始数据可知时间、分离的回调/突破机器确认和冻结版本。本轮用完整参与计划投影替换这些价位，资料不足返回 `null` 和仅观察。 |
| `holdings.js` 的人工成本/股数、持仓设置、止盈止损、私密推送及去重落盘 | 已具备，但成交链路部分具备 | 原聚合持仓和 `holdings.json` 不是逐笔实际成交档案；保留原设置与记录，不能用推送或旧聚合行代替确认成交。实际持仓沿用原 `manual-decision-loop` 追加档案的投影。 |
| `holdings.js` 的盈利回撤提醒 | 部分具备 | 原逻辑可采用近十日历史高点，并不一定属于本次实际持仓期。完整实际持仓流程改由真实首买、有效买入记录及建仓后原始报价形成高点；原高点不能移植为实际持仓利润保护依据。 |
| `paper-decision-plan.js` | 已具备 | 原条件计划与原模拟账户 `paperBuy`、权威决策、报价及持久账户连接有效；其语义属于模拟执行。本轮保留它，不把模拟成交当成用户实际成交。 |
| `decision-plan-research.js` | 已具备 | 已检查原研究来源、数值观察、决策前可知时间、同一校验身份及锁内复核。本轮相关回归继续执行，原关联不被替换。 |
| 原 `manual-decision-loop` / `research-workspace-store` | 已具备基础，完整闭环部分具备 | 已有冻结、人工成交、作废、对账、复盘、重开等原账本能力，以及私有目录、原子提交、锁、哈希链、请求幂等与修订号。本轮成交组扩展同一本账，不新建第二套模拟或实际成交账本。 |
| `quote-observation-view.js` 及 A 股日线完成性 | 已具备 | 复用原报价 15 秒规则、来源/冲突/模拟标记检查、原 `quoteAt` 与接收时间、原日线完成性。不能靠重新下载或接收时间续活旧报价。 |
| 完整结构计划、六状态、无依据观察、显式改版、成本后风险空间 | 缺失统一实现 | 新增纯计划计算模块；`nextplan` 与总管的候选桥接实际消费。计划本身没有下单能力。 |
| 原 `risk-alert-lifecycle` 的风险事实、分组、事件、去重和回执 | 已具备基础，原队列接线部分具备 | 复用原持久风险生命周期；本轮独立检查发现并修复真实出队、当前来源、配置偏好及实际入队记录的接线缺口。 |
| 原 `pushAll`、`msgGate`、`feishuq`、私密 Feishu 和共享调度 | 已具备 | 继续使用原入口、额度和私密队列，禁止实际持仓转发公开群。新增生命周期通过原 `pushAll` 发送；独立测试实际执行这些函数和队列，最终网络被隔离。 |
| 云端持续调度、部署后持久盘、真机收到、策略前向效果 | 尚未验证 | 本组没有部署、访问实际账户、发送真实 Feishu 或进行前向运行，不能由本机测试推断这些结果。 |

本组也只读对比了策略组工作区的 `event-candidate-tracking.js`、`stock-observation-monitor.js` 与 `research-signal-identity.test.js`。没有覆盖其未提交成果。当前可以接收其中明确提供的原身份和原时点；缺少合同字段时继续观察，不用别的字段名称推断一个并不存在的信号版本。

## 二、计划模块与真实调用入口

新增 `V6_BO/src/core/participation-plan.js`，schema 为 `fayo-participation-plan/v1`，研究规则版本为 `structure-observed-range-20261130.1`。

`nextplan.evaluate()` 的返回结构保留旧的 `entry`、`stop`、`target` 和解释字段，同时增加 `participationPlan`。旧价位字段只从完整计划投影；没有依据时为 `[null, null]`、`null`、`null`。原格式化入口仍能输出缺项原因，不因为旧调用方缺资料而制造统一百分比价位。`grade` 表示计划状态，分数单独保留。

总管维护 `participation-candidate-bridge.js`、server 候选注册、保存及后台消费。已有冻结计划经 `frozenParticipationPlan` 复用，只重评状态；普通报价刷新不改 `createdAt`、`planVersion` 或原始条件。创建新版本需要明确修订理由，并绑定原版本及来源候选的摘要。

### 对外函数

```js
normalizeSignal(input)
validateSignal(input, { now })
validateParticipationSettings(settings)
createParticipationPlan({
  signal, quote, history, market, settings,
  previousPlan, revisionReason, now
})
evaluateParticipationPlan(plan, {
  quote, confirmations, signal, riskFacts, now
})
verifyPlanIntegrity(plan)
reviseParticipationPlanFromCandidate(candidate, previous, { reason, now })
inspectParticipationConfirmation(plan, confirmation, quote, now)
```

这些函数不写成交账本、不调用券商、不发送通知。实际保存使用总管接入的原人工执行入口；候选目录和监测状态按原私有存储约束保存。

### 计划核心字段

| 字段 | 契约 |
| --- | --- |
| `planId` / `planVersion` | 业务计划身份；版本严格为整数 `1, 2, ...`。普通状态重评不改版本。 |
| `signalId` / `signalVersion` | 上游信号身份与版本，和计划、真实持仓身份分别保存。 |
| `code` / `name` / `strategyId` / `strategyName` / `strategyVersion` | 六位代码、名称及策略身份；同股多策略保留独立计划。 |
| `dataAt` / `createdAt` / `expiresAt` | 原信号数据时点、版本创建时点、原有效期。价格换算依据原 `dataAt`，不能用晚保存的 `createdAt` 改写价格基准。 |
| `horizon` | `{ tradingDays: number }`，取明确策略周期；不在未知资金情况下生成个性化仓位。 |
| `state` | `observe`、`wait-pullback`、`wait-breakout`、`ready`、`over-limit`、`invalid` 六状态。 |
| `entry` | 资料充分时为 `{ mode, low, high, trigger, noChase, belowRangeAction, aboveRangeAction }`；否则 `null`。 |
| `risk` | `{ initialStop, warningLine, invalidation, basis }`；没有有效计算依据则 `null`。 |
| `targets` | `[{ stage, low, high, basis }]`，当前要求至少两组可核实历史阻力。 |
| `profitProtection` | `{ activationPrice, trailingDistance, breakEvenAfterActivation, ruleVersion, basis }`；`trailingDistance` 为冻结的绝对价格距离。 |
| `costAssumptions` / `riskReward` | 明确的场景数量、滑点、费用策略及成本后盈亏空间；场景数量不代表建议仓位。 |
| `supportEvidence` / `counterEvidence` / `risks` | 支持证据、反面证据和风险，保留来源及原时点。 |
| `parameterSnapshot` / `calculationEvidence` | 原参数和完整计算依据，包含历史窗口、结构点、观察波动、流动性、市场环境、历史指纹及截断时点。 |
| `revision` / `termsHash` | 原版本/来源候选绑定与修订理由；摘要校验冻结条款。 |
| `positionReference` | 当前为 `null`；没有资金、实际组合及风险预算时不编仓位。 |
| `canTrade` / `performanceValidated` | 均为 `false`。研究参与提示不等于交易授权或策略效果认证。 |

## 三、与策略组共同使用的信号合同

信号最小完整字段为 `signalId`、明确 `signalVersion`、标的、策略名称/版本、`dataAt`、`expiresAt`、`horizon.tradingDays`、`evidence`、`confirmation`、`invalidation` 和阶段 `stage`。

兼容读取 `researchContext`；`sourceAsOf` 可映射 `dataAt`，`validUntil` 可映射 `expiresAt`，`horizon.sessions` 可映射交易日周期，`evidenceReferences` 可映射证据，`conditions.invalidation` 可映射失效条件。不会把 `rationaleVersion` 自动改成 `signalVersion`，不会以抓取时间冒充原数据时点。

每条证据需要明确 `source`、观测时点与 `availableAt` / `knownAt` / `recordedAt`。观测时间不得晚于可知时间，可知时间不得晚于信号截断时点。撤回、冲突、模拟、过期、缺失状态均阻止参与。

`confirmation` 的结构为：

```js
{
  mode: 'pullback' | 'breakout',
  conditions: [{ id, description, field, operator: 'eq' | 'gte' | 'lte', value }]
}
```

实际确认另传 `{ signalId, signalVersion, source, dataAt, availableAt, values }`，必须绑定相同信号并满足原报价新鲜度。回调须同时确认 `supportHeld` 与 `reboundConfirmed`；突破须同时确认 `breakoutHeld` 与 `volumeConfirmed`；还要满足信号声明的全部条件。价格进入区间本身不构成确认。

`stage: 'repair-observation'` 只生成观察。策略组需要用明确的新信号或版本表达升级结果；本组不会把“疑似洗盘”变成覆盖既有止损的权限。原信号撤回、替换、过期或独立风险触发会使计划失效。

## 四、计算、版本和保守回放规则

历史输入必须包含原始未复权价格基准、来源、至少所配置窗口长度的完整 OHLCV/成交额、按日期排序且在信号时点已经可知的历史。历史包及逐行可知时点都被核验；日线调用原 `assessDailyBarFinality`。晚到下载不能补写成决策时已知，前复权资料没有明确换算不能混入当前原价格计划。

结构价位来自已完成的局部支撑/阻力，确认时间包含后续确认 K 线的原可知时间。窗口长度随策略周期确定，波动采用该窗口观测到的真实波幅中位数，流动性采用成交额中位数。回调和突破采用不同结构锚点，再用冻结波动距离生成参考范围与风险线；两阶段目标取独立历史阻力。现价不作为不断上移区间的锚。

拒绝条件包含：支撑不足、阻力不足、市场环境无来源或不利、成交额不足、成本后风险空间不足、结构风险超过配置预算。拒绝后保留观察与具体 `missing`，不移动止损来凑赔率。策略参数是可调整研究规则，不是最优参数或盈利保证。

费用直接复用原 `tradingFees` / `validateFeePolicy`。成本场景冻结 `referenceQuantity`、`slippageBps`、费用来源与原生效/可知时点；比较包含双向费用、卖出税费及滑点。止损场景价格不是可成交保证，跳空与 T+1 仍可能扩大损失。

参数白名单为 `lookbackBars`、`tickSize`、`minMedianAmount`、`minNetRewardRisk`、`maxRiskPct`、`rangeFraction`、`parameterVersion`、`costAssumptions`。未知字段拒绝；没有费用场景可以保存设置，但计划保持观察。已冻结计划持有自己的 `parameterSnapshot`；更新后续设置不修改旧计划。

新版本要有理由、递增版本和原版本摘要。抬高参与上限必须有原计划之后独立确认的新支撑、新历史指纹和改变的证据，不能只刷新同一历史的接收时间。已失效计划不能以同一信号原样恢复。实际持仓层另保持已经触发的风险事实及更严格的风险边界。

新增 `participation-plan-replay.js`，对外为 `fixedPercentageReference`、`replayParticipationPlan` 和 `compareParticipationPlans`。固定比例对照参数必须事前冻结；两个方案使用同一源观察、成本、日历和执行假设。

- 触碰区间不产生假设成交。只有明确确认后的下一开盘模型能记录假设入场，仍须在范围内、具有流动性且可交易。
- 下一开盘越过不追高线取消原入场，不在后续回落时偷偷使用旧确认补成交。
- 假突破、较新失败确认或同一时点互相冲突的确认，不能恢复更早的成功确认。
- 止损触发与假设卖出分开；T+1、停牌、跌停或流动性不足时保留待执行条件，不能写成已经按止损价成交。
- 同根 K 线触及目标及止损时，调用方必须选择 `stop-first` 或 `ambiguous`。前者先记录风险并在后来允许的开盘模拟退出；后者不结算一个乐观盈亏。
- 固定对照同样复用标的身份及降级闸门，不能用价格区间替换绕过 `code` / `symbol` 冲突。

回放输出明确为假设成交，`winner: null`、`independentValueCertified: false`。本轮未用真实历史样本证明固定比例与结构方案谁更有效。

## 五、两轮检查与修复证据

### 第一轮检查发现的严重反例

本组新增 `participation-lifecycle-adversarial.test.js`，首跑四项全部失败，并将可复现原因交给总管修复：

1. 私密通道不可用时首次止损事实保存；通道恢复且仍有新鲜破位报价时，原实现一直拿旧触发时点阻止通知。
2. 出队时行情对象虽位于正确 map key，内部证券代码却属于另一股票，原实现仍放行。
3. 计划原数据时点在除权前、修订保存时间在除权后，原实现按新保存时间判断是否换算，产生错误风险线。
4. 公司事件入队后原证据被撤回，原实现未在最终派发前重新核验事件。

总管修复后独立重跑四项全部通过。随后新增计划 `code` / `symbol` 冲突检查：所有非空声明必须相同且至少一个存在。冲突报价不能参与、触发止损、触发追高或锁住开盘越界状态；固定比例回放也使用同一降级结果。

### 原推送链路独立检查

新增 `participation-push-integration.test.js`。实际执行生命周期 runtime、server 的 `participationNotificationAllowed`、`pushAll`、`msgGate`、原 `feishuq` 私密队列和共享运输调度；最终网络、原账户源适配与时钟使用隔离数据。

检查指出普通生命周期标题原本会落入每天仅一条的“其它”桶、用户配置的较长冷却没有被生命周期固定冷却继承，以及原 `pushAll` 本地额度拒绝返回 `true` 时缺少明确未入队回执。总管已将普通标题归原持仓类别、继承用户当前普通额度/冷却、保留 P1，并记录实际 `onQueued` 与明确 `not-queued`。

进一步验证发现原队列满载明确拒收时没有 `notSent` 字段，不能只靠该字段更新未入队状态。总管改为结合原规范化拒绝结果及缺少实际入队时间判断；未知网络结果仍不回退为未发送。同股同策略的候选绑定也增加独立检查：明确的新信号身份或版本不能被旧冻结候选遮蔽。

十一项实际集成检查通过：

- P1 风险通过优先级筛选后仍以 P1 进入原队列，网关受理不等于用户确认收到。
- 同股同策略的新 `signalId` 形成新候选，旧计划档案仍在。
- 同 `signalId` 的明确 v2 形成同 `planId` 的第二版，保留修订理由与原版本，区间不追现价，重复绑定不产生第三版。
- 同一持仓不同里程碑在原额度和冷却允许时可发第二条，不被无关“其它”桶截断。
- 用户 60 分钟冷却阻止新普通预留，但目标事实继续可见。
- 先由另一原盘中推送占满原额度，生命周期实际进入 `pushAll` 后被本地拒绝，结果为 `not-queued`，实际入队时间为 `null`，不显示未知网络送达。
- 新 P0 止损不被先前普通额度或普通冷却阻断。
- 原私密队列一条活跃请求和 200 条 P0 等待消息满载时，新 P1 被明确拒绝，保存 `not-queued` 与空的实际入队时点。
- 已排队消息在最终运输前重新检查订阅，用户撤订阅后不发出私密请求。
- 重启恢复原去重与用户冷却；冷却结束后基于新鲜原报价才发送此前待通知里程碑。
- 原持仓静音、锁仓、通道不可用、分类关闭、自选范围和免打扰不被暗改，风险事实继续保存；私密消息不转公开通道。

### 实际定向执行记录

在 `V6_BO` 工作目录执行：

```sh
node --test tests/paper-decision-plan.test.js tests/decision-plan-research.test.js tests/fayo-nextplan-checks.test.js tests/participation-plan.test.js tests/participation-plan-replay.test.js tests/participation-lifecycle-adversarial.test.js tests/participation-push-integration.test.js
```

第一次联合执行时队列文件有八项，结果：**66 项通过，0 失败、0 跳过**。随后固定对照补上身份降级复用，再单独运行计划和回放两个文件，**25/25 通过**。

追加队列满载未入队及两项原候选绑定反例、总管修复后，执行：

```sh
node --test tests/participation-push-integration.test.js
```

最终结果：**11/11 通过，0 失败、0 跳过**。以上为实际执行过的各次范围，不将重复执行累加。

```sh
TZ=Asia/Shanghai node _test_nextplan.js
```

结果：**87 项通过，0 失败**。原测试中与新需求冲突的八项固定百分比/强行生成价位断言改为缺依据时观察、`null` 和明确缺项，测试没有删除。另将已退役 `_publish.py` 的断言改为实际调用当前完整工程打包器的文件收录接口；把已失效的 `S.nextplan` 接线检查更正为现有 `D.nextplan`。这不是执行生产发布。

## 六、交付文件与未验证事项

本组修改或新增：

- `V6_BO/nextplan.js`
- `V6_BO/_test_nextplan.js`
- `V6_BO/src/core/participation-plan.js`
- `V6_BO/src/core/participation-plan-replay.js`
- `V6_BO/tests/helpers/participation-plan-fixture.js`
- `V6_BO/tests/participation-plan.test.js`
- `V6_BO/tests/participation-plan-replay.test.js`
- `V6_BO/tests/participation-lifecycle-adversarial.test.js`
- `V6_BO/tests/participation-push-integration.test.js`
- `V6_BO/tests/phase4-live-fourteen-evidence.test.js`（全量发现的真实依赖夹具补齐，详见下节）
- 本文。

本组没有修改其他工作区、提交分支、部署、发送真实通知或新增外部 API。总管负责汇总服务器/账本/UI 成果、合并及合并后的功能检查。

仍需分别验收的实际条件：

1. 策略组持续提供完整的真实 `signalVersion`、原证据可知时间、明确确认条件和有效期；不完整源数据目前按设计降级观察。
2. 原始价格历史、真实费用场景与市场证据在生产候选中的实际覆盖程度；前复权历史缺少换算时不能直接得到参与价位。
3. 固定比例与结构波动方案在事前冻结的真实历史样本、样本外和前向期间的效果比较、交易费用压力和复杂策略归因。本轮工程测试不能替代这些结果。
4. 已部署云端实例长时间运行、浏览器关闭后的真实持续监测、持久盘和重启恢复、私密 Feishu 网关以及用户手机实际收到。隔离队列测试没有认证这些事实。
5. 全工程回归、最终打包、实际部署与用户设备功能入口，由总管在合并后检查并如实记录。

观察降级是有效结果：上游缺少依据时，本轮不会补造价格、刷新时间、已成交状态、收益或个性化仓位。

## 七、全量检查发现的原测试夹具依赖修复

总管全量检查发现 `phase4-live-fourteen-evidence.test.js` 的实际 `nextPlanUniverse` 投影检查失败。本组在指定范围重新执行该文件，复现 **12 项中 11 项通过、1 项失败**，错误为 `ReferenceError: reviewSnapshotFields is not defined`。

只读核查确认生产 `server.js` 已定义 `reviewSnapshotFields`，并正确调用原 `recommendation-evidence-review.reviewQuoteSnapshotFields`；失败来自测试抽取了 `nextPlanUniverse` 和 `computeMyRules`，却没有抽取新增调用的真实包装函数。生产接线不需要修改。

本次仅修改该测试和本文：

- 从实际 `server.js` 抽取 `reviewSnapshotFields`，并加载真实 `recommendation-evidence-review` 模块；没有用空 stub 删除来源字段或放宽门禁。
- 保留原旧字段与十四条原证据检查，补充完整 `fourteenRaw` 保留和旧字段不变断言。
- 缺原报价时点时保持 `quoteAt:null`、缺来源保持 `quoteSource:null`；不借接收时点、当前时钟或同股较新快照补造来源。
- 原报价时点存在时原样保留，明确不能改成接收时间或当前时钟；原始证据仍完整保存。

按限定范围执行：

```sh
node --test tests/phase4-live-fourteen-evidence.test.js tests/participation-candidate-bridge.test.js tests/fayo-nextplan-checks.test.js
```

结果：**39 项通过，0 失败、0 跳过、0 取消**。没有修改生产代码，没有扩展到其他检查范围；修复完成后本组重新冻结。全量重跑与最终结果仍由总管记录。
