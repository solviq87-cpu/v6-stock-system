# 原36/39及12/13：继承已有成交规则证据

本包只读固定e10源码和原准确CI通过行，没有运行JS、账户、市场、交易或新实验。现有日线规则控制可直接继承，不因千股/分钟数据不足而停掉其工程验收；本包不签真实成交、全证券类型或千股极端行情。

|规则|已有实际断言/可复用位置|未覆盖边界|
|---|---|---|
|t-plus-one|原14452：31日收盘pass→32日开盘买→33日卖，unknown不交易；9218/9246：同日卖拒绝且文件不变，次日卖账实守恒；14081：原HTTP多日批次/冻结可卖数量。 t收盘→下一所给session开盘、普通购买批次T+1与卖出预留为已有控制。|fixture自然日期不是认证交易日历；不是全证券T+0/T+1制度表；没有真实券商撮合。|
|limit-nonfill|14472/14473及原ledger opening测试：买入开盘触上限、卖出开盘触下限即阻止，盘中后来解锁不补造开盘成交；9876–79：无效相反侧/矛盾限价和越界开盘拒绝；14081真实HTTP拒绝上界quote且文件不变。 已有严格的不可成交拒绝路径，低于/高于相应界内的纸面委托仍走原模型。|现代手工fill对两个边界均拒绝，是保守限制；日线模型只限对应买/卖方向。都没有盘口队列、排队份额/撤单和千股涨跌停真实覆盖。|
|historical-status|14448–51：逐日ST/停牌状态优先，显式null不借当前宽松值；历史停牌阻止退出，原持仓保留至下一可交易session；2172/14454保留受阻头寸。 历史状态拒绝/受阻续持，不把无法卖出变成已退出。|缺省旧状态仍有未认证stock级fallback；不能拿今天ST、停牌或名称认证过去，也不能凭零量自行认定真实停牌。|
|security-and-special-session|14475/9886：noPriceLimit或ipoNoLimit明确unsupported；17–20：B02整数分/制度日期/板块边界测试；historical-session只导入roundToTickCents/minimumChangeApplies，并保留caller百分比。 明确特殊无涨跌幅日不能进入有限限价模型；实际给定日期/证券制度和分价可复用原边界函数。|B02率表测试不是回放完整消费证明；历史默认main10/chinext20/star20/bse30与ST5并非完整逐时期规则。现代服务仅原100/科创最小200股范围，native全局lotSize默认100；不认证基金、ETF、转债、所有证券或IPO特殊撮合。|
|fees|2337/2340/2343：生效边界、最低佣金、转让费、版本证据与原研究ledger实际接线；14460：佣金进入可买数量；14027：重启/跨日按原费率版本累计，旧事件不改；原fee完整性测试拒绝虚假先前费用抵扣。 tradingFees/maxAffordableQuantity、现代权威服务配置和历史版本冻结可直接复用，费率knownAt晚于当日开盘会拒绝。|测试费率为fixture，不是已认证券商/历史法定完整费率；无schedule仍用明确默认。参数存在不等于合法费率已取得。|
|slippage|14476/2171：原开盘价±slippageBps后夹到已给涨跌停边界，保存executionCertified=false；非观测到的逐单滑点。 可做预声明费用/滑点参数敏感性，保原不可成交开盘拒绝。|夹到边界价格不证明可排队成交；没有盘口冲击/实际成交校准；现代手工服务按核验quote成交而不是另估一套slippage模型。|
|capacity|14461–71：前日股数参与率、显式unknown单位拒绝、小于一手拒绝、部分退出成本/现金守恒、按成交片段收最低佣金及费用不得透支；9244：同日容量已用量不能再次fill。 日线executionCapacity为逐委托前日近似；现代服务按当前quote股数量及本账户同日同证券已成交累计量限制部分fill。原CAPACITY研究1071行已完成，只引用不重算。|未配置参与率时日线原数量保持，不代表实际足量；无amount的成交额门禁是未知/不足。前日量不保证次日成交，现代quote也非订单簿或全市场容量。|
|risk-exit|原风险链接测试修改同日未来价格不改先前订单，回撤/日亏暂停仅读前收；2338/2341/2342包含pending、缺估值拒绝、fill重核和前日风险时点；原停牌/限价/容量受阻不删除持仓。 native固定一session持有，前收触止损只改变退出reason，仍须下一开盘通过成交约束；legacy另有前收止损或不在picks的再平衡；现代卖出保T+1且不被新增买入门禁阻断。|native不是可配置全套持有期/技术/板块退出策略；停止新买不等于已清仓；分钟突然跳水/通知延迟、真实强平、实际退出效果未证明。|
|calendar-and-basis|createTradingCalendar严格覆盖每个自然日并assertDates校验连续open sessions；calendar-contract-reuse测试拒绝非法日期；9247原服务缺日历或过期quote无写入；原price-basis测试禁止复权价进入成交/权益。 明确日历+未复权执行价+状态占位可准备日线规则输入；现代服务必须calendar.isOpen，日线ledger可声明tradingDates。|calendar元数据verifiedExternal=false；assertDates逻辑存在并非本包已额外实跑所有日历条件。native仅validateDataset日期同形，不自动接入完整交易所日历；fixture自然日期不可认证交易日。|
|settlements-and-http|2094–97/2100：现金/送股不同到期、FIFO成本、配股/退市、已授权送股可卖日、零股必须清全仓且不绕T+1；14081真实原HTTP跨日多批费用/预留/权益/零股守恒；14027原full server重启保旧事件与仅到账权益。 现代createPaperApplicationService与applyResearchSettlements可直接接原证据；native要求四体系分别结算数组，不能把共享结算借给独立账户。|imported/fixture是测试输入标签，不等于外部已认证公司行为；有接线不代表已有合法完整历史事件及实际到账凭据。|

三条原入口必须分开：

- `core/unified-strategy-project.runUnifiedStrategyProject(history,options)`原生信号→`strategy-portfolio-lab.replayStrategyPortfolios(history,signals,{config})`四隔离账户；正式pass才做下一所给session开盘纸面委托，版本与输入冻结原合同保持。
- `core/paper-application-service.createPaperApplicationService({file,clock,calendar,...})`原现代权威服务，submit/fill/settle/configure/reconcile复用原订单状态机、ledger、费用与结算。真正业务调用需保原权限、私有文件、日历、时钟和证据合同，本材料不授权真实账户或生产操作。
- `core/paper-replay.replayPaperAccount(history,settings)`和`core/paper-session`是legacy日线有限模型。session会冻结feeSchedules/settlements上下文，但replay核心实际仍用固定feeBps/sellTaxBps、简化corporateAction，不完整消费逐日feeSchedules/settlements；不能据字段存在签真实费用/权益。原position-ledger/research-v2 ledger已可消费显式feeSchedules/settlements，不需重造引擎。

历史状态、逐日限价、当时可知时间、未复权执行价、交易日历、金额/股数单位与合法来源仍须独立备齐。已有120根600000归档可复用既有容量/价格研究，不具有当日排队、历史状态、完整日历或成熟真实成交样本。没有数据不等于规则工程控制不存在，也不允许用当前名称/名册或未来状态补回历史。

核查采用18份测试和18份源码身份及选中literal通过行；不是运行依赖闭包或所有动态/嵌套测试的穷举。B02制度表单元测试与historical-session实际接线分开记录，不能把其10/20/30或日期测试当所有证券规则均被回放消费。旧position-ledger脚本断言未另冒成新增测试；所有本包通过行均原CI身份。

原CI为e10后端15331/15331、0失败/取消/跳过，证据引用ff0固定integration-1010-merged.json；这里只继承选中准确行，不独立认证远端完整日志或冒成新跑。源/测试Git blob与SHA、原行号/正文、ff0回执均见JSON；最新工作树可合法推进，不要求它永远与旧源码相同。

原12/13尚缺千股同时涨跌停/连续锁定/排队、全市场历史身份与成交条件；原36尚缺全证券及特殊规则、真实费用和执行校准；原39尚缺多数退出假设的独立成熟历史效果。只能登记已有局部规则控制与有限案例，不能认定全部条款完成。正式策略、费用、风险门禁、API/UI及生产接线仍归原C/A/D/OPS owner。

`python3 V6_BO/docs/validation/digital-twin-20261211/execution-rules-inherited.py --check`只核保存JSON/MD、固定Git与已保存原通过行，不运行JS或账户；若scratch原摘录不存在，只报告其不可重读，保存的选中原文仍保留。缺Git对象即失败，不改旧SHA。未新增费用、网络、模型、平台、registry/rootdocs或生产更改。
