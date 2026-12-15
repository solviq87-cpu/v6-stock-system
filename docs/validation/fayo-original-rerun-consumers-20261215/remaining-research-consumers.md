# 原80.p现有补跑调用接续

基线为 `deac1393de18789031d5b391351b7753b5fbfa06`。原目录仍为 17 个键，原先通过独审的四个调用方沿用各自消费和撤回。本组接通其余 13 个键，共 17 个键有消费和撤回。合成控制驱动了原函数，未执行新的真实市场研究，未启用生产定时器，也没有新增验收。

## 私有输入与结果

新增消费者沿原 evidence envelope 的 `originalEvidenceFile` 和 `originalFileSha256`，文件须为仓外私有的 0600 本地 JSON 且受原 5 MiB 有界读取。包装只绑定已经冻结的资料，`schemaVersion:1`、`mode:v6-dtl-original-research-rerun-input`、`originalKey`、`researchOnly:true`、`canTrade:false`、`originalReceipt` 和 `payload`。内层 `originalReceipt` 必须与当前就绪回执除两项文件引用外逐字段相同。输入文件必须在补跑输出目录之外。无可配置的执行函数或策略阈值。日期、原件版本、已知和记录时钟按各原输入合同核对。

原调度在感知、准备、消费和结算各自校验实际字节。失败结果由原 journal 封存且不推进状态。有效计算在实际读取原件后生成摘要，只有固定消费者的进程内证明可写入原结果行。日志仅保存实际原件和投影指纹及观察分母。实际投影在调用者侧保有，未把事件正文、私件路径或传给调用方的任意证明载荷持久化到适用结果摘要。原就绪退回后按原计划封存只读撤回，旧原件、旧结果和旧失败保留。

排除和队列的已观察窗口须携带 `archiveEvents`。每个元素保存原 `analysis` journal 事件文本及 SHA-256，原事件 hash、输入 hash 及已提供历史的时序一并复核。按证券的原交易日历取窗口并调用 `reviewOriginalPriceWindow` 重算原价、幅度与观察身份。再走同源同股的已提供历史核冲突或撤回。先前仅凭窗口形状通过的独审合成例和修前失败原样保留；本次正例包含原档结构和价格数据，真正的市场原件仍由原生产者提供。

## 本批可运行的原入口

| 原键和编号 | 原计算与私有资料合同 | 结果边界 |
|---|---|---|
| `source-scope-receipt` 09.a | `auditRegisteredSourceReadiness` 审确切路线的原商业证据 ledger，逐用途选当时有效声明并核原许可正文摘要；`projectRecentMarketCoverage` 投影同源同范围 `calendar/snapshots` 的收盘覆盖。 | 完整/缺维各自保留；当时许可声明和原件指纹不构成独立许可认证。 |
| `producer-exclusion-receipt` 09.o/09.r | `freezeEvent` 保留原事件 JSON 文本及其实际文件 SHA。验证原冻结事件内部 hash，并按旧中央身份或原控制行 `controlIndex/symbol` 读取 `exclusionKind`、实际理由、行情时点和原 rule。复用 `controlInputs/dailyDiagnostics`，观察后效须沿用控制行原收件时钟并命中原交易日历的下一会话。 | 旧天气等控制确有原行时不补造中央 `decisionId`；原 `status=unavailable` 不抹掉已冻 controls。缺逐股冻结的报价门禁或后效保持未知，不能据理由推出正确拒绝或漏选。 |
| `auction-minute-method-receipt` 16.a/16.b/17.a | 用实读 `method.id/version/hash` 与原分钟 `bars` 调用 `projectAuctionIntradayWindows`，要求当时可知、股数、未复权及原方法定义。 | 真竞价、开盘和弱化/放量窗口的描述。没有用价格或成交量推断资金背离。 |
| `event-original-receipt` 23.a | `createAnnouncementChain` 消费内含原公告正文摘要、当时可知与修订序列的 `documents`；按主题和原事件根核当前实际生效版本。 | 有效链只读研究；撤销、并行修订冲突和伪造正文均不推进状态。 |
| `recovery-contract-receipt` 30.a | 以原 `contract`、已知的原结束观察 `anchor` 及 `tradeDates/dimensions` 调用 `projectRecoveryOrder`。必须有实际锚点声明字节、返回逐维原序列指纹；没有自行构造阈值。 | 只计算原声明锚点之后的恢复顺序，保不恢复、未确认。不能据声明认证市场已经结束极端阶段。 |
| `daily-eligibility-receipt` 32.h/32.j | `inputs` 保存原 `signal/plan/rules/fees/market` 文本和 SHA，回执 `receiptHash` 绑定原计划。形态形成日、证券、形态 ID/版本进入原计划信号，另核原确认、进出规则和费用及同股完整交易日价量，再调用 `replayParticipationPlan`。 | 一个原回执绑定一个已有计划。相同原执行假设下分别记录假设性平仓、未平、未成交和路径歧义，只在原函数算出时保留扣费结果。未保存的真实计划/市场资料和真实成交保持未知。 |
| `trading-rule-contract-receipt` 36.h | `historicalSecurityState / atLockedLimit / limitPct` 核 `sessions` 逐股逐日板型、ST、有效开盘前时钟与未复权价，执行原买卖两侧规则。 | 保留涨跌停阻断和原适用规则，不冒实际成交。 |
| `liquidity-original-receipt` 40.a | `inputs` 分别保存 `cohort/features/receipt/liquidity` 四份原 JSON 文本和 SHA，量额件 SHA 与回执 `receiptHash` 一致。同源同口径完整原冻结队列经 `qualified`、`settingsFor` 和 `reservation` 后调用 `capacityScenarios`。三个原函数及默认配置与预算等值校验通过，运行从 `src/core/dtl40-capacity-intake.js` 加载。 | 原容量和估算现金缓冲保留，市值组是模型外分组，不能认证成交或因果。模拟 Docker 的 `/app` 扁平源码目录完成回调与封存；部署无需原审计文档。 |
| `frozen-cohort-maturity` 09.l/m/n/q、41.a–d、50.e | `freezeEvents` 原事件按原 journal hash 复核，`reviews` 绑定同一冻结行、实际决策及报价时钟、交易日历与成熟原窗。经原行情档案重放后调用 `projectFrozenReviewDiagnostics`。 | 已到期仍缺价的窗口保留，已观察值依旧是毛价格变化。无独立净收益、模型效应或新增控制样本认证。 |
| `long-window-regime-accumulation` 14.a/25.a | `projectRecentMarketCoverage / projectIndexBreadthDivergence` 按同源同窗 `calendar/snapshots` 核指数、广度、成交额及元回执逐行已声明的时钟、来源、范围、单位、版本；可选 `regimeRows` 同一原定义和时点后调用 `projectRegimeTransitions`。 | 走势、量额和赚钱效应代理分列，分箱或弱反弹阈值缺失保留未知。 |
| `intraday-minute-clock` 15.a/15.b/18.a | `minuteRows` 和同一分钟原接收身份绑定的 `events` 进入 `projectIntradayResponseChain`。按原事件、检测、更新、响应和通知时钟计算。 | 只在两端真实已知时计算延迟，不补造消息发送、缺少环节和预算不做统一合格宣称。 |
| `style-membership-pit` 21.a/21.b | 原 `cohorts` 中逐股冻结时的可见总市值和来源进入 `buildSizePartition`，阅览相对小/大固定分组。 | 分组限该冻结切面，没有行情期末后补市值或擅自认证成长、价值和策略胜出。 |
| `ablation-independent-sample` 48.c/48.e | 原 `periods` 的参考与独立样本逐证券日期对照双腿实际值、来源和成本口径，沿 `pairedClusterInterval / assessAblationEvidence` 计算。 | 样本同向或反向结果均保留。没有独验 p 值时保留仅描述，不自动删除任何因子。 |

## 真实运行仍需原件

- `daily-eligibility-receipt`（32.h/32.j）：已验的原形态环境分层价格标签沿用。C/QS 仍需提供原证券、形态版本和交易日对应的真实计划、决策时钟及执行规则，DAT/C 需给同股各交易日进出资格、原价量、费用及未成交原因。研究回放保留假设性标签；原真实成交、净后效和 80.p 的持续运行仍待原件与实际运行记录。

最早修前注册控制记录 4 ≠ 14，容量单键注册前及目录修复前均实际为 `completed-with-failures`。首个接线控制还保留错用非规范测试 hash 的实际失败。最终六文件 55/55 通过，零跳过。保留原独立容量档案 `consumer.cjs` 字节及 SHA-256 `6b032059f0454831e2991bf75f66ed2249dc36347f30830e6449433e097bf07d`。原源证据及验证日志留在仓外 `/workspace/recovery-evidence/rerun-remaining-*.{tap,log}`，旧市场试验及旧完整 CI 未重复执行。
