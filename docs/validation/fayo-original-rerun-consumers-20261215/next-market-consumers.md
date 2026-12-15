# 原补跑增加两项实算消费

基线 `01c751d92d07ecd24df6952f76bc98ca8a08f40a`。原目录仍为 17 键，现有 4 个键同时注册实际消费与撤回，剩 13 个未注册。`dtl-rerun-schedule` 已从代码注册表生成感知、准备和缺口，无需修改入口。原 10.a、30.b 已签范围继续有效，30.e/f/g 暂无新增验收。未启用生产定时器、未调用生产、未改正式阈值和权重。

| 原键 | 实际接线 | 仍缺的生产输入 |
|---|---|---|
| `index-breadth-same-window`（10.a） | 0600 私有收盘原件经原有界读取；核字节 SHA、数据源、指数 ID、广度范围、日期和取得时点，再核原件逐日指数、涨跌家数与元回执一致。`indexReturnUnit` 明示 `ratio` 或 `percent` 后与原 `indexChangePct` 对照，交 `projectIndexBreadthDivergence` 实算。缺值不补零，权重护盘仍限描述。 | DAT/QS/C 需提供原私有复合收盘原件及匹配的回执绑定，明示原指数、范围和指数收益单位。已验同窗研究不用重跑。 |
| `recovery-dimension-series`（30.b/e/f/g） | 复用原私有 reader 的广度、成交量、核心股、策略信号测量和原 `projectRecoveryOrder`。逐维校数值、单位、范围、来源和实际时钟；真实原件中原声明的低谷日、阈值和原算法结果须获得对应序列指纹。原有据未恢复单列，可返回有效结果，缺数据不冒有据未恢复。 | DAT/C 各维和 QS 提供四维原始数值、原口径、同日时钟和相应阈值/低谷。原目录对整体键的就绪条件未变，缺维仍在就绪报告逐维列出，日研究既有各维输出不受影响。 |

感知和准备从代码固定的四键读实际文件哈希。消费对同一私有原件复核实际字节，封存结果在原 `dtl-rerun-result` 记录观察日数、实算结果计数、原件及计算指纹，完整投影由原回调返回。两键的计数分别为背离观察日和恢复维数。普通回调自报摘要不能进入原件证明。结算复核读取身份后才推进状态，换件和缺原件保持失败记录。退回未就绪时，原 journal 封存撤回，不删除原件和此前结果。默认日研究读取返回原结构，实际核对用的测量行只由固定代码显式请求。

从旧读回清单重新核对 12 个已保存的单日收盘原件，12/12 字节数及 SHA-256 一致。后续按固定映射将它们转换成一份仅在隔离回调验证中使用的私有输入，结果见下文。

剩余 13 键为 `source-scope-receipt`、`producer-exclusion-receipt`、`auction-minute-method-receipt`、`event-original-receipt`、`recovery-contract-receipt`、`daily-eligibility-receipt`、`trading-rule-contract-receipt`、`liquidity-original-receipt`、`frozen-cohort-maturity`、`long-window-regime-accumulation`、`intraday-minute-clock`、`style-membership-pit`、`ablation-independent-sample`。“已注册”仅说明代码中已有实际回调。“已知数据”与“验收通过”沿原台账处理。

修前目标文件 14 通过、5 失败，无跳过。修后原补跑消费者、原第40批注册表、原就绪、恢复候选及调度模板/journal 五文件 54/54 通过，无跳过。修前和修后原始日志保存在 `/workspace/recovery-evidence/next-rerun-01c751d9-before.tap` 和 `next-rerun-after.tap`。本提交未改验收台账或历史审计。原精准验收校验因 `factor-daily-research-cycle.js` 当前源码身份不同在旧审计绑定处拒绝，主线需保留原审计及旧源码指纹并续接新源码身份。

## 独审核对和真实原件接线验证

对 `546677e4e8e14046cf8531092fa2c7a0cd54bb1e` 的独审 9 项控制 4 通过、5 失败。显式行级来源、版本、单位、已知和记录时钟与实际原件矛盾时，旧回调仍可完成；实际调度控制也复现了状态推进。现在逐行核显式身份、时钟和已支持的别名。未声明的新字段可沿原合同省略，声明为日粒度的原 `knownAt` 只与实际日比对，数值时标必须逐值一致。原生命周期、阈值、默认日研究输出以及正式认证均维持原边界。五文件修后 55/55，无跳过。独审固定源失败保存在本地 `/workspace/recovery-evidence/a-final-review/consumers-546/`；修前扩别名控制及修后日志在 `/workspace/recovery-evidence/next-rerun-aliases-546-before.tap` 和 `next-rerun-aliases-after.tap`。

先在仓库外 0600 固定 12 日原字节、原 collector revision、原指数及广度各自来源和 `knownAt`/`quoteAt`、已有 2026 SSE/SZSE 研究日历和既存研究的精确身份，再生成派生文档。日期只取原 2026-11-20 至 12-07 的 12 个交易日，北交所日历和来源许可保持未认证。保存了原逐通道时间，复合 `knownAt`/`quoteAt` 分别取原两通道较晚时点。`recordedAt` 是本次本地转换记录时点，没有倒填。每日声明总数和实际观测人数分别保留，12 日均有漏报。上证指数是既存五指数报告的首个固定条目，未据结果选取。转换清单 SHA-256 为 `a3d96bce9a2f6395b6f5bec27132b86363c227842af7d1fea2fe55edd6993652`，派生证据为 `2c90c38e20f4fe20c553fc127326e58b61fb6f3b5a3808ec011f8a0bccc19f47`。

原调度实际调用 `index-breadth-same-window` 一次，形成 12 个可观察日，背离 3 个、护盘型符号 2 个，上涨占比前后半窗为 43.8245% 和 47.3547%，与既存上证聚合一致。原 journal 封存计算指纹 `b36b5b0c0a82c5f66b3121f0c06c55f67f2d110e7622fcdd5fec09b6fd7c06cf`，结算复验后写入隔离状态。观察脚本首次误把旧结果的日期数组直接与新计数比较，失败全文保留。之后通过原 `already-executed` 读取已封存结果并完成该次结算，新增回调 0。无市场重跑、无生产写入、无部署或正式验收增量。原件、私有转换清单、故障日志、执行及恢复回执均留于仓外 `/workspace/recovery-evidence/next-rerun-real-smoke-20261215/`。

`recovery-dimension-series` 本次调度未就绪，实际调用 0。既有 DAT 30.b 声明按 `(上涨-下跌)/有效观察数` 研究两日确认的非负净广度，原结果仍为 11/27 过零、11/30 保持。现有复合 reader 的广度是 `上涨/声明总数` 且要求完整覆盖，不能用该比例替换已冻结的净广度定义。另三维缺口是原档只报成交额 CNY、无股/手量额口径；首日固定的三只核心股候选仅 3 日队列完整、18 个证券日缺值；供应商页面的形态股票数、组数或出现次数没有 FAYO 原冻结策略身份和可核的逐日原信号分母。复合回执保留可核的既有净广度和三项缺项，不补造波谷日、不再形成 30.h 候选。
