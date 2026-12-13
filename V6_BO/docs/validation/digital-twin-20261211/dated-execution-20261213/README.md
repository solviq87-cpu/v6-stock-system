# 原36.h：按日制度预检薄入口（仅准备，未执行）

基线a5f3dbe2d95dc6267fb2af265c7d7649745e7e8d；全部新增文件限本DTL目录，不改core、strategy、旧工具、canonical或生产。当前只有静态设计/源码及12项控制准备，**未运行Node、Node语法检查、测试、回放或实验，不签36.h或其他原条件**。launcher仅作Python AST静态解析，不导入或执行它。

## 现有能力与实际缺口

- 原`historical-validation.validateDataset/historicalUniverseCoverage`已有显式PIT、日期对齐、逐日master/ST/停牌/limitPct、开盘前来源/knownAt/availableAt、费用与公司行为门禁，直接复用。
- 原`historical-session.atLockedLimit`仍在缺声明时用固定板型/ST的`limitPct`；它只复用精确整数分，没有按日期调用`rateBpFor`。本包不修改这一正式旧路径。
- 原`history-session-inventory.limitObservation`已有按日`exactLimitPrices`审计，但没有接到`runValidatedBacktest`；不是等价回放consumer。
- 原`evolution-research-statistics.executionEvidence`及`fayo-risk-replay-review`已有statusKnownAt/limitKnownAt/corporateActionKnownAt与限价参考字段，但只作诊断/投影，不是按日制度入门门禁。前者旧浮点近似不作为本包规则来源。
- 原`runValidatedBacktest`定义/导出了`assertAdmissibleHistoricalEvidence`却未自行调用。本薄入口无条件调用这个原negative gate；不把只`validateDataset`说成质量全门禁。

因此只需一个新隔离入口，不再建规则表、研究库、撮合器或调度器。

## 新接口及明确字段

`consumer.cjs`只导出下列薄接口：

1. `inspectDeclaredRules(history)`：纯制度一致性诊断。复用原validateDataset/basis/PIT门禁，逐bar调用原`rateBpFor`与`exactLimitPrices`。可检查明确人工合同的算术/时点，但返回`admissionChecked=false`、`backtestInvoked=false`及全部权限false，不能把诊断当准入。
2. `preflight(history)`：复用原negative gate，并沿原`marketEvidenceAdverse/isLearningTestSample`检查数据、逐bar、master/费用/公司行为来源声明；再检查实际now/前根价条对下一开盘的可用性。保留并拒绝test/synthetic/fixture/冲突/撤回等，不为正向控制清标；通过才返回ready。
3. `runDatedExecution(history)`：冻结原输入副本，完整预检通过才直接调用原`runValidatedBacktest`，不提供测试绕过或自定义backtest注入。原回放再次执行自己的所有门禁，releaseEligible必须仍false；结果不能改变输入hash。
4. `runFile(input,report)`/显式CLI：本地有界私有JSON→上述入口→唯一原子报告，不造另一个store。

调用者必须已经提供`requirePointInTime:true`及原完整universeHistory/securityMaster/费用证据；本包不创建或补齐它们。每bar须有显式日期、isST/suspended/tradable布尔、未复权priceBasis、noPriceLimit=false/ipoNoLimit=false、原公司行为声明、limitPct、limitReferencePrice和limitUpPrice。遗漏/未知全组needs-data，不从当前stock元数据兜底。

原三类状态/限价/公司行为clock须为开盘前已知的原毫秒时点；OHLC的knownAt保持原收件时间且不早于该日收盘，**不得为了通过把它倒填开盘**。两类时钟不互相代用。公司行为必须仍通过原权益和公布时点检查，不推测除权参考。

资格preflight还无条件调用`inspectPriceAvailability`：拒绝knownAt晚于实际now、asOf晚于实际北京日期；每个前一根OHLC/volume要被下一根开盘决策消费时，其原knownAt必须不晚于那个next open。2026年才收到的2024价条不能因此变成2024当时已知。不会要求当日完整close在同日open前：最后一根无后继开盘依赖，仅作原实际now上界与日K完成时点检查。单独调用该检查也不授准入；其now参数只供人工时钟控制，完整preflight始终自行取实际Date.now，不开放调用方覆盖。

参考价核对原engine实际使用的`corporateAction.referenceClose ?? prior.close`；首个暖启动bar没有prior，只检查其显式参考，不补值。limitPct须与当日原helper一致；已有upperLimit/lowerLimit override及limitUpPrice必须与原精确限价相符。未提供的上下界不写回，原回放只会用已完整核过的显式逐日limitPct，不进入固定板型/ST表fallback。显式IPO/无幅会话当前模型不适用，整体拒绝，不手搓撮合。

`baseline-table-pending-2026-audit`原状态原样保留；这里只是“与仓库当前基线表一致”，不是制度法律认证、PIT源认证或真实执行认证。verifiedExternal/pointInTimeCertified/historicalDecisionCertified/executionCertified/releaseEligible/canTrade/canNotify/canTrain均false。

## 12项控制准备及尚未验证的范围

`controls.test.cjs`已准备：原10项为纯诊断/输入不变、创业板与主板ST日期转换、缺逐日状态拒绝、错误比例/板型/历史BSE拒绝、三clock与原price receipt、真实engine参考及原CA引用、2.65元一分钱边界、IPO/未知幅、原negative/test目的拒绝、私有唯一报告与symlink/权限。静审另补两项：历史价条晚到next open拒绝/不倒填，以及future knownAt/asOf分别拒绝。均为源fixture/sampleSet=test的人工合同，不是行情；没有删除这些声明。

有明确人工声明的控制不能充当全链正向准入。本阶段也没有合格真实输入，**原backtest正向分支只有明确源码接线，尚未实跑**。后续root若授权，仅运行这12控制的有界独立新组；正向实际回放另需原合法已合格输入，不复算旧五股、5000bar、旧消融或旧容量组。

## CLI、报告及停止边界

未来经源码/计划审查后可用显式`--once <绝对输入JSON> <新绝对报告JSON>`。输入最大8MiB、原普通私有0600文件、禁public/www/htdocs与symlink；报告父目录须预先为0700，禁源码树/输入重叠。最多10000根总bar是本工具资源预算，不是策略/制度阈值。原始报告最多8MiB，调用前发现已有报告即拒绝，原writer以原子hard-link/O_EXCL保存0600，不覆盖。

CLI只输出固定状态/code；原文件读取前后字节必须一致。recordedAt只为真实外层报告时钟，不能冒历史决策/上游时点。保存replayed返回0，保存needs-data/rejected返回2，入口/读取/写入失败返回1。停止即退出命令，无timer、模型、网络、账户、通知或训练能力；不改原正式caller。

当前没有执行上述CLI或控制。`preparation.json`保留最初10项未运行草案；`preparation-v2.json`保留补时钟的12项草案。两者只记录相应历史静态版本，不作为当前源码身份或授权。

## 唯一控制组launcher（已准备，未执行）

当前待审身份为`plan.json`及`study.py`。launcher只适配原failure-context执行器和其已冻结公开corpus，再加入本consumer/test/launcher/说明；包含实际使用的`scripts/factor-shadow-evolution.js`writer，不把选读17文件当完整闭包。计划本身另由准确SHA批准，执行HEAD必须由root及独审统一commit后精确绑定，要求Git干净且原基线为祖先。

唯一未来子命令是原`deny-network-connect.py`包装Node22，`--max-old-space-size=128 --test-concurrency=1 --test-reporter=tap --test controls.test.cjs`。15秒、每进程CPU5秒、单核、nice10、core0、每文件2MiB；原内核过滤及ENETUNREACH探针必须成功，无网络回退。只设置明确PATH/locale/TZ/TMPDIR及本控制组批准变量，不继承HOME替代值、V6_SOURCE_COMMIT或凭据。

O_EXCL新0700运行目录保存原计划/批准、stdout.raw/stderr.raw、wait4实际退出/资源、source/Node前后清单；失败保留、0retry。Node test.after仅在launcher精确指定的`DTL_DATED_CONTROL_OUTPUT`与批准变量下，向同一owner目录O_EXCL写0600实际require.cache路径/长度/hash及Node版本，不写原数据。launcher同时核真实TAP12/12、0fail/skip/cancel/todo及所有实际loadedSources属于冻结corpus；require.cache只证明加载，不冒backtest正向调用。source/Node/plan/HEAD变化或缺manifest，即使business exit0也必须effective exit非零。

这不提供当前执行授权。必须等root及独审审完最终plan/工具SHA并写原准确批准文件，才能显式执行一次；本轮不启动，也没有合格backtest正向假证。
