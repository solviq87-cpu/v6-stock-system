# 原17键最终差量94bc独立源码审查

准确head94bc6a871726ce0b59f9275457fcb89de1b9f8a7，tree7ff8d082091f0a1fa871c12303d53c5af8127024，/workspace/rerun-eligibility-integration，核查时树干净。父51297d9dd9d1b5f5a0a0fca204fa2f1525b17525/tree83b49f9bc69cafb47739dde9a64a52cc9df24b04；链为b109→23ef→88eb→51297→94bc。ROOT其他统一候选及研究差量不在本准确源头中，不用本报告替它们的完整门禁。

结论：原已发现三组绑定问题以及512新增冻结strategyAt剥离问题均已消除，支持此准确源差量进入ROOT正常整合和原门禁。不是32.j或80.p正式签认，也不是外部人工A签名。代码目录17/17消费与撤回不等于17个研究/验收，亦不替代80.p原15产物分母；无真实原计划仍不签32.j/80.p。

## 本次只复查94bc新差量

复制frozen-strategy-clock-512.cjs，仅改准确head/独立输出目录，原两个输入与断言不改：2/2通过。原合格策略时钟可从review省略，仍从原冻结行取得并消费；原freeze.selected.strategyAt晚于信号at、review省略该字段时，现在安全拒绝，不再进入eligibleRows。512原1通过1失败及其规范格式合成原档/脚本/日志完整保留。

只读512..94差量确认：

- 原freeze本体和原行的撤回/冲突等veto不能靠review剥离；从真实原行加实际event hash/at/recordedAt重建frozen，再调用既有frozenReviewInputProblem。策略时钟、报价、接收及冻结时钟资格由原行决定。
- 传给projectFrozenReviewDiagnostics的是verifiedReviews/verifiedRows；决定事实来自实际original，review只携经原档重放的窗口。不是先校验一份、统计另一份。
- 每行仅复制自己冻结注册binding.horizons中的窗口。未注册H3等额外窗口不会进入统计；原horizon注入控制由owner已实际通过，本审查仅读该控制与路径，不重跑。
- 原档重放/producer/longWindow和第17helper未被该新差量重做或放宽。本次没有再跑原archive9、原7、13静态集、17 cold加载、55专项、旧市场研究、原参与引擎或完整CI。

## 512已完成的必要独审直接继承

1. b109原7控保持原输入/断言复制到512后是6通过1失败。唯一失败是旧“valid T1”正控仅有OHLC与自报hash、没有实际archive，修复后正确拒绝；它并非尚存业务阻断，不能悄改旧控制而报7/7。b109原4通过3失败和512完整结果均保存。
2. 另用规范analysis journal原档格式的**合成边界原件**进行9控9/9：有实际event text/SHA/hash/inputHash的T1正控、原接收时钟、T2假标T1、缺档、自报错价、原撤回、冲突修订、换档字节和无后效unknown。它们不是新增真实历史行情或研究样本。producer无需中央ID的原控制行可核，未补造decisionId。
3. 原archiveHistory核实际事件字节及规范完整性；verifiedReviewObservation按原日历核目标，再用原reviewOriginalPriceWindow重放指定archive和全部所供后续history，核窗口hash/收件/OHLC/幅度，后续撤回/冲突不能继承旧observed。只认证所供原件内部绑定，不宣称提供者之外历史绝对完整或第三方真值。
4. 原long元回执行的显式源/代次/范围/单位/时钟及数值与实际快照绑定；缺省旧字段不新增必填。原source-scope/announcement/recovery/trading/frozen/style/ablation等十二适配器实际调用原方法，失败不推进state、撤回保旧journal，WeakMap仅封存固定实际方法产生的有界证明。
5. 容量共享层b109已做15项原函数/支持常量/去docs静态身份核对15/15，原qualified/settingsFor/reservation及预算语义、原档字节未改。原独立standalone CLI/watcher/第二journal未挂入新调度；后续512/94没有改变这些字节。

## 第17 daily-eligibility合同与原引擎

helper与5d0a4965d9bf2f9765ce47e7ee2e6332fdc4f616源文件完全同字节，helper测试artifact整个文件也相同；原两个人工helper控制以及512三个调度场景的已有执行结果直接继承，没有再执行它们。原participation-plan、participation-plan-replay、trading-fees等引擎字节与b109不变。512静态身份13/13及冷加载17/17结果原样保留，不改写为94新执行。

五部分signal/plan/rules/fees/market以原text/SHA进私有外层5MiB、0600有界输入，并由originalReceipt与当前回执深度匹配。plan raw SHA就是receiptHash；signal等于原sealed plan.signal、支持证据和策略/信号/版本/期限一致。形态绑定只取原plan固有signal.evidence里的同证券形成日pattern id/version/kind/pass，不能用外添标签/当前研究结论创建计划、策略信号或新政策。

规则数量/参与率/同K线/T+1与费用直接来自原owner冻结件，成本政策与plan及parameterSnapshot一致；来源、dataset、环境、证券日、实际时钟、未复权OHLC/股数/终态与原日历连续性核对。原replayParticipationPlan原样接收plan/bars/confirmations及原assumptions，原函数拒绝时helper返回null而非伪造结果。输出保not-filled/ambiguous/hypothetical-open/hypothetical-closed和原成本，actualExecutionClaim/canTrade/canNotify/acceptanceClaimed=false；完成日线成交量是模型假设，不冒开盘时已知流动性、实际成交或净收益认证。

512冷注册导入在禁止docs路径、文件写入、网络请求及interval启动的守卫下通过，17 consume/17 withdraw、gap0；没有调用任何adapter或参与引擎。94仅函数内部冻结行权限修复，不加导入/启动路径，故继承该启动结论。

## 证据与边界

原失败与本次输出分别在consumers-b109、consumers-512、consumers-94b仓外目录。512静态初查的两个辅助误报（把5d整测试artifact当只有前两控前缀，以及owner已依授权修源后仍检查live clean）保留eligibility-static-initial.json；已改为核完整测试字节和固定Git对象，未改任何业务阈值或旧失败。唯一真实512源码新问题strategyAt剥离有独立2控修前1通过1失败、修后2通过0失败证据，分开保存。

本审查没有新增真实计划/市场样本、实际通知、生产定时器、账户/仓位操作、费用或正式验收。既有有效研究不重开，17目录接通不证明所有现实原件已到。ROOT应将准确94字节继承到最终统一候选后一次执行原门禁与正常合并；若头改变，只继承未变字节的审查部分。
