# 原80项：真实数据与可执行剩余工作只读实核

**原80仍未收口，不能把全部剩余事项判成外部阻塞。** 固定648f的80项/452条件不变；原01已验收，28行仍用笼统“未核实”。本附件逐项拆出工程已证、实验局部事实、目标缺数、原owner责任和DTL可独立动作，不另建任务/验收表、不改原表。唯一总表仍[#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)；[本次认领](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7619187720)。

## 先看可做什么、缺什么

- 120根单股真实来源归档、600旧标签足够支持有限日线条件研究；不能替代全市场、正式四类样本、成熟cohort或实际可成交业绩。12月已有部分派生/盘中元数据和真实源失败，既不是全无事实，也不是可分类全市场的完整日线。
- 原fdf0成交规则控制、784a四消融及da8b费用边界独立引用各固定Git对象；它们不在648f原表的部分字段中，不冒当时已登记/已合并。来源/退出错误/无结果各自保留。
- 原24/65/66/70并未被缺真实行情“封死”：真实worker、磁盘保存、预算、riskHTTP及queue接口具备有限同场补证条件；但现preloader无通用disk命令，需要DTL私有适配及真实重叠时间线，不能用held/no-op或分轮stub拼出全链。
- native质量/修订准入和sourceObservation漏analysis属于已实证C入口缺口；学习工作台/正式展示/长期主机各由原C/D/QS/A/OPS负责。本线仍能做限定数据研究、证据继承与有意义合成组合。

## 下一步最值得做的三组原任务

1. **原64/69/37**：先复用3条已通过缓存治理控制及原适配器/lifecycle控制，补原投影尚未挂的具体旧快照/过期/不复活证据；无新业务运行。
   原接口：`createResearchGovernanceCache.remember/read`、`strategyDecayFromProjection`、`adaptCachedKline`、`signal-pool-lifecycle.updateLifecycle`。是精确旧CI继承与边界核对，不重跑同样cache/污染/ambient案例。边界：缓存模块局部可签范围由root审定；不代表全链旧信号/完整64或69完成。

2. **原38/14/37**：只从旧五状态/episode与旧600标签按同资格窗口做first/continuing/reentry固定分组的五期后效；不再调用形态/基线，不算新标签。
   原接口：`native-pattern-window-baseline-result.rows/summaries.repeatedMatching`、`pattern-window-baseline-public.rows.labels`。旧已计算episode/continuing总数与状态总组，当前绑定资料未定位首次/连续分组后的同窗价格描述；先复查新在途PR仍无重复再执行。边界：仅研究形态状态，不是真实正式推荐/通知；小样本与同股重叠完整保留。

3. **原24/65/66/68/70**：私有full-server/原预算下真实研究worker负载，同一窗口并发原runWorkspaceJob磁盘保存失败和核心riskHTTP；必要时只在私有fixture适配极端scan/queue memory sink。
   原接口：`createFixtureService.request/command`、`workerBudget.tryAcquire/lease.options`、`runWorkspaceJob(action=research-disk)`、`runDiskOperation`、`persistent-research-cache.store`、`createQueue`、`scanUniverse`。旧B31 CPU+HTTP与慢盘+timer、队列洪峰分轮；本建议要求同一轮真实接口时段重叠/失败/恢复/原记录保护。不是重做B31对照或顺序stub拼接。边界：当前preloader无通用disk命令，需仅DTL私有fixture适配，不改core；真实任务/故障强制时间线及预算需先固定。即使通过也只签限定合成组合，不能签8故障全系统/生产极限。

## 逐项实核

下表是原条款的接续解释，不是新的状态表。工程/实验均只按已绑定证据叙述；完整原条件逐项ID及文本hash在JSON，原452全文仍只读引用原验收表。数据缺项只指本包未提供对应范围，未检查其他合法私有库。

|原ID/事项|已证工程与局部实际实验|完整范围还缺|DTL仍可独立做的具体动作/责任边界|
|---|---|---|---|
|01 全系统能力映射|13能力16映射条件已有签认；84源码/证据绑定<br>只读映射核验完成，不是全链运行<br>证据：MAP|本映射所需已齐，其他条款另验|映射项已完成，其余79项不代签<br>原01不重复做索引；后续仅版本变化维护对应|
|02 统一实验环境|D06独立注册、配置、文件锁/结果状态已有旧CI；source身份不完整<br>执行前暂停/显式恢复已证，完整隔离入口全链未逐条实跑<br>证据：EXPERIMENT-API/MAP/IDENTITY|完整运行依赖身份签认；各数据范围的真实适用输入|可独立补证或有限研究<br>复用D06原通过断言绑定02.b-h；避开重复CLI；对新独立实验继续显式记录外部Git/hash，不冒原sourceObservation已修<br>原owner：C原实验版本owner：sourceObservation漏analysis.js（已证该具体阻塞）|
|03 虚拟时间系统|显式NOW和交易阶段辅助、D06执行前暂停可复用<br>4×100 ambient隔离通过，非所有交易阶段推进<br>证据：CLOCK/CONTROLS/EXPERIMENT-API|真实盘中/竞价时点资料；各业务consumer历史阶段驱动接线|可独立补证或有限研究<br>先复用原阶段/时钟CI，核未覆盖阶段入口；日线实验不等分钟；不得新建虚拟时间引擎|
|04 历史全市场重演|historical-universe/PIT读取已有合成控制及合并修复<br>完整真实全市场重演未完成<br>证据：REPLAY-API/DATA120/CONTROLS|逐日全市场真实证券名册含IPO/退市/停牌/特殊状态；同范围时点行情/公司行为/法律来源|有工程可继承；目标真实实验需新输入<br>可以实核原PIT名册控制和可接收范围合同；全市场实跑须新合法名册/对应行情，不能拿今天名册补齐|
|05 历史数据快照|paper-replay/QS共用时点及native独立旧入口边界已识别<br>native9控制中5反例；源/修订/质量并未全系统统一<br>证据：CLOCK/REPLAY-API/DATA120|历史板块/资金/财报/事件时点正文及修订版本；当时已知与事后收件分离证据|可独立补证或有限研究<br>继续用原时点函数作新入口资格审计而非造历史快照；native问题交C，其他合法日线继续<br>原owner：C原native研究owner：native坏bar质量/修订准入（已证该具体阻塞）|
|06 全业务链路回放|统一project和六链/工作台部件已存在且有局部CI，不等全部接线<br>原档workspace回放/知识片段已跑；采集至学习全链未证<br>证据：MAP/EXPERIMENT-API/KNOWLEDGE/ARCHIVED|同一实验身份贯通12环节的实际回执；正式条件/机会池消费与模拟通知完整接线|可独立补证或有限研究<br>先复用MAP逐环节列原consumer，给一个有输入的限定链保存真实运行/未接线；不把顺序模块调用称全业务链|
|07 实验状态持久化|paper-session批次/增量恢复、锁、备份已有原控制<br>41旧控制继承；知识跨进程+原字节恢复实际完成<br>证据：CONTROLS/KNOWLEDGE/EXPERIMENT-API|任意长任务盘中暂停/细粒度checkpoint尚未证|可独立补证或有限研究<br>先归并D06/增量session/知识恢复各自边界；新长实验仅在原持久批次边界续接，不重跑三阶段SIGKILL|
|08 实验可复现性|大部分输入/工具/Git/seed/环境保存已跑；原身份观察漏依赖<br>源身份注释反例实际复现，不能签完整同版本语义<br>证据：IDENTITY/CLOCK/GOLDEN|sourceObservation完整依赖闭包签认；跨主机相同环境复现证据|可独立补证或有限研究<br>原失败留档、只读版本核验可独立继续；原登记修复由C，不用再跑相同注释反例<br>原owner：C原实验版本owner：sourceObservation漏analysis.js（已证该具体阻塞）|
|09 近期A股真实行情专项|原collector与元数据回执可追溯；不认证全市场采集<br>12-01部分事实和12-11盘中落盘元数据纳入；两次BaoStock无包<br>证据：RECENT/DAT/DATA120|12月完整原始个股/指数/广度/交易名册/量额/资金/热点；正式策略扫描全分母、冻结信号与成熟后效|目标近期全市场缺输入，部分日线仍可做<br>日线已有材料继续有限研究；不盲重试原连接；向DAT/C索取合法新原包并按原日历/时点/发布门禁验，不把元数据差值分类行情<br>原owner：DAT/C：BaoStock具体源连接与目标包（已证该具体阻塞）|
|10 指数与个股严重背离|原指数/单股差异计算和独立核验已实跑<br>119邻接对两指数异向18、同涨股跌32/同跌股涨35<br>证据：INDEX/DAT|多数股票广度/指数成分权重、同期全市场赚钱效应；指数原响应正文独立验证|局部已完成；完整市场结论需新范围<br>不重算119对；接新全市场原快照后按原breadth/classify入口核多数股/权重证据；目前不能从单股推全市|
|11 全市场大面积下跌|原风险/扫描/规则工程控制可复用<br>下行5000仅合成；非真实普跌策略群体表现<br>证据：SCANS/RULES/PORTFOLIO-API|全市场同期广度/恐慌/行业扩散；版本化策略信号/风险排除/成熟后效|可独立补证或有限研究<br>可继续真实接口合成风险洪峰且标人工；真实普跌评价须同范围全市场及策略分母|
|12 千股跌停及流动性枯竭|原T+1/跌停拒卖/停牌保仓/容量已有规则CI<br>未做真实千股连跌停；费用极端假设native保仓已有一例<br>证据：RULES/FEE/SCANS|千股限价/状态/连续锁板历史与盘口成交条件|规则控制可继承；真实流动性结论缺数<br>先继承RULES限价与受阻续持断言；新合成连续锁板场景若查重后未覆盖可用原portfolio/API，不能称实际千股收益|
|13 千股涨停及极端普涨|原涨停买不进方向与特殊无涨幅日拒绝已有规则CI<br>未做真实千股排队/正式策略集中命中<br>证据：RULES/SCANS/QUEUE|千股涨停名单、逐日制度及买入排队/份额证据|可独立补证或有限研究<br>继承上界开盘拒买，避免同规则重跑；可查原多信号准入/去重容量未覆盖的有限合成，不能编造买得进|
|14 连续阴跌与慢性风险|原策略/生命周期与前缀状态可消费，不需分钟<br>未做长期市场慢跌/反复推荐价值验证<br>证据：PATTERNS/DATA120/CACHE-API|更长跨环境多股窗口、正式连续推荐身份与风险排除|可独立补证或有限研究<br>优先只用旧状态+600标签按首次/连续分组，看后续价格差异；只称单股研究状态，不冒正式推荐或全市场阴跌|
|15 盘中突然跳水|风险HTTP/worker隔离与queue延迟已有局部控制<br>未实测真实盘中指数/板块/个股跳水响应链<br>证据：RESOURCE/QUEUE/COMPOUND-API|可信分钟/逐笔原时点、风险识别/发送全过程原回执|可独立补证或有限研究<br>可用合成突然跌价和原真实接口查处理/排队时序，保持人工标签；真实行情延迟待分钟及系统原回执|
|16 高开低走与竞价失效|原日线命名谓词可直接调用；strict early入口闭合/fresh不足<br>720风险状态已实跑，1浮点差异+38传播；乌云仅日线局部<br>证据：RISK/DATA120|原集合竞价/开盘后分钟路径及信号时间；射击之星精确与binary64语义差异未作策略修复|已有有限日线研究；目标竞价缺资料<br>复用RISK原结果/失败，不再跑；竞价整体资格不足不可补closed/fresh，接真实资料后再研究竞价失效|
|17 冲高回落与突破失败|原上影/长阴等已有命名输出；early failed-breakout整体资格未过<br>上影放量零匹配真实保留；射击之星数值边界失败留存<br>证据：RISK/PATTERNS|资金背离原资金资料、真假突破严格入口资格；分钟先后/交易意图证据|日线局部完成；资金/严格突破资格待输入<br>不解释主力/诱多意图；保留零命中与数值反例，原严格突破入口资料不足不提取内层绕门禁|
|18 天地板与地天板|原规则限价/状态更新部件可复用<br>未有真实天地板日内序列实验<br>证据：RULES/CLOCK|逐笔/分钟路径、原涨跌停制度和时点信号/风险升级|可独立补证或有限研究<br>可以合成极端逆转验证状态机，不把日OHLC断言天地先后；真实研究等待相应资料|
|19 龙头集体退潮|原梯队/板块联动算法可复用；不是已供完整历史<br>原120单股无龙头群体/跟风分母<br>证据：MAP/DAT|同期龙头/跟风名册与板块成员时点、连板高度及广度|目标真实实验需新群体输入<br>复用原联动与阶段入口，先接同窗真实群体资料；不以单股走弱认证龙头退潮|
|20 热点快速轮动|原板块轮动/成员版本入口可复用<br>完整热点迁移历史未实跑<br>证据：MAP/DAT|分日同口径板块成员、强度/成交/资金窗口；首次可知热点身份及策略响应回执|目标真实实验需板块/资金输入<br>先验证原同窗与成员来源控制，再用真实新资料研究轮动；强弱不能冒资金迁移|
|21 大小盘严重分化|原双指数/单股比较已有真实算术<br>不能由一股/两指数称大小盘或成长价值适配<br>证据：INDEX/EVALUATION|时点市值/风格分类、各组证券分母与策略版本后效|可独立补证或有限研究<br>不重算原指数；当分类/群体齐后用同基准分组，当前大小盘适配保持不可评|
|22 缩量反弹与放量暴跌|原缩量支撑/放量长阴定义可复用<br>支撑3次、T5两跌一涨；长阴/破位零；非市场反转证明<br>证据：RISK/DATA120|多股/跨市场环境与资金/板块恢复轨迹|可独立补证或有限研究<br>复用日线真实零/负后效；不得把三次价格变化推因果，完整弱反弹/修复/反转需多维环境证据|
|23 政策及突发事件冲击|原事件首次可知/撤回/修订和sourceRefs部件已有<br>未完成合法重大事件与市场因果历史研究<br>证据：DATA120/DAT/MAP|可合法复用事件正文/公告首次发布与实际收件/修订时间；同窗指数/板块/个股反应及当时策略证据|目标事件研究缺正文/时点输入<br>优先复用已有事件clock控制；新事件需实际合法时间档，不回填事后解释或造新闻数据|
|24 极端行情复合故障|实际worker/预算/磁盘/queue接口齐；旧局部故障控制已证<br>旧CPU+HTTP、慢盘+timer、queue洪峰各自实测；未同轮全复合<br>证据：RESOURCE/COMPOUND-API/QUEUE/CONTROLS|一个明确同场重叠时间窗与实际故障/恢复回执；全部8故障及报警/历史保护全覆盖未做|可独立设计有意义合成组合，未完成不属全局缺数<br>可独立先做有限同场：真实可选worker有负载时并发原磁盘worker写失败与核心riskHTTP；如加极端scan仅私有adapter实际调用原scan，保存重叠证据。不能hold/no-op或顺序stub冒全链；逐步扩展8故障，不依赖真实市场数据|
|25 市场状态分类|原observed-market-regime有独立日期/广度资格控制<br>双指数/一股事后描述不是牛熊状态分类<br>证据：INDEX/MAP/DAT|同日全市场广度/量/资金/评分来源及阈值依据|可独立补证或有限研究<br>先复用原分类CI，真实资料齐才分类；缺项保持unknown，禁止指数单独定行情|
|26 市场状态转换|原环境/时点接口可做因果前缀状态<br>真实状态转换历史未实跑<br>证据：CLOCK/MAP|时间序列全市场同口径广度/独立状态标签/第一可知|合成机制可继承；真实转换需时间序列<br>可先以合法合成序列核旧状态不被未来变更，不代真实强弱转换；真实分类后才研究转换|
|27 全策略市场适配矩阵|策略评价/版本分组入口已有消费者与旧CI<br>全策略×市场环境实绩矩阵尚无合格真实分母<br>证据：ARCHIVED/PATTERNS/EVALUATION|全部策略原版本/参数/准入清单；同窗市场状态与真实冻结信号/未入选/成熟可成交基准|目标适配统计需真实分母<br>先复用原评价输出合同/版本清单，不把134条件/100子条件当策略数；新完整信号与环境资料齐才计算矩阵|
|28 策略生存能力|原风险/费用/组合压力工程可复用<br>没有极端群体/OOS优势证据；价格均值不足<br>证据：RULES/CAPACITY/PORTFOLIO-API|极端时期多股/多策略冻结样本；真实可成交约束、基准与风险分布/OOS|可独立补证或有限研究<br>可补新合成生存场景但不称统计优势；真实生存报告待分母和执行证据|
|29 合法零入选与观察机制|原质量/完整扫描/正式条件原因有接口<br>原Nov30四family unknown，非合法零；synthetic eligible0也非市场零<br>证据：ARCHIVED/RECENT/SCANS|同日当时名册、扫描覆盖回执、每层拒绝/缺失/错误身份|可独立补证或有限研究<br>先将原证据按unknown/漏扫/故障/确实零分层复用；不能拿0池或无数据签合法零；真实分类需完整扫描分母|
|30 市场风险恢复研究|市场/板块/资金/策略恢复入口已映射<br>没有多维同窗极端结束后修复序列<br>证据：MAP/DAT|广度、资金、板块、量、核心股、策略信号同窗首次可知序列|目标恢复研究缺同窗资料<br>可定义原候选检验合同并接续已有库；真实恢复顺序待全维序列，不造市场恢复候选通过|
|31 全策略独立实验|原四原生/研究项目/严格准入保留；有D06旧CI<br>单次unknown档案及五子形态非全部策略独立验收；native时点5反例<br>证据：ARCHIVED/PATTERNS/CLOCK/EXPERIMENT-API|全部正式/研究策略身份/足够历史及必要资金/竞价等证据；native准入修复与独立成熟可成交结果|可独立补证或有限研究<br>已做五目标不重算；先复用原策略清单及缺项，不伪补十四/bazi因子凑pass；C问题解除前不签该native入口质量<br>原owner：C原native研究owner：native坏bar质量/修订准入（已证该具体阻塞）；C原实验版本owner：sourceObservation漏analysis.js（已证该具体阻塞）|
|32 六大形态专项验证|三研究定义+两原生子条件保原版本阈值<br>360+240状态与旧600标签完成；强趋势仍not-evaluable<br>证据：PATTERNS/RULES|正式六形态完整准入；历史名称/ST/限幅身份；多市场样本及实际可成交条件|局部已完成；剩余强趋势/真实执行缺输入<br>五目标/标签不重算；新合法强趋势身份资料齐后用原gate，不能拿当前name/ST填过去|
|33 多策略共振实验|旧状态/组合交集工具已做，不是策略共振新引擎<br>20双三/140组独立0差异，只有粘合+箱体6交集；无增益证明<br>证据：COOBS/PATTERNS|正式策略独立证据/同资格大样本/可成交/OOS|可独立补证或有限研究<br>不重算旧交集；可把同源/未知分母合同交QS/D；更多策略须新合格来源，不能把4相关试验当多独立证据|
|34 策略组合实验|原strategy-portfolio-lab/风险压力模型已有控制<br>共观察不等组合账户；完整策略组合未实跑<br>证据：PORTFOLIO-API/RULES/COOBS|同口径多策略真实信号/冲突处理、行业分类、可成交约束|可独立补证或有限研究<br>可用原paper接口查尚未覆盖的有限合成组合冲突，不重复已继承T+1/费用；真实组合效益待信号/分类资料|
|35 虚拟投资组合|原虚拟账户/持仓/权益/组合压力接口及CI继承<br>有部分合成账户，不是本条真实集中/风格相关性研究<br>证据：PORTFOLIO-API/RULES|多证券同窗持仓和版本、时点行业/风格分类及估值/费用|可独立补证或有限研究<br>先复用原账户/压力，不建第二账户；可做明确假设的持仓集中合成，但真实行业/风格/相关需输入且标未知|
|36 真实交易规则模拟|原10规则分组CI精确继承；native/modern/legacy实现分开<br>容量真实算术完成；非常规fee两API出现不同返回；无负现金报告<br>证据：RULES/FEE/CAPACITY/PORTFOLIO-API|实际历史证券类型/制度/停复牌/IPO状态；合法历史费率/公司行为、滑点/盘口执行校准|可独立补证或有限研究<br>不要重跑规则或fee组。继承fdf0实际控制并交C审查fee边界语义；真实成交性只在具备状态/费率等证据时研究<br>原owner：C原账本owner：非常规准入fee下ledger Error语义（未判为全局外阻）|
|37 信号有效窗口|lifecycle的研究时钟first/confirm和原queue TTL已有控制<br>queue虚拟延迟实跑，真实生成→通知→失效完整窗口未证<br>证据：CACHE-API/QUEUE/PATTERNS|真实信号生成/确认/发送/失效原始时间；分钟级延迟与成交效果|可独立补证或有限研究<br>先继承原研究时钟/缓存/通知控制；可对原state/label作预声明日级延迟或首次/连续分组，不能称真实通知时效|
|38 持续入选与重复推荐|五目标episode/continuing/最长串已计算，可直接复用<br>首次/连续分组的同窗后效尚未定位；原正式重复推荐未研究<br>证据：PATTERNS/COOBS/CACHE-API|正式producer连续signal身份/共振版本/通知历史|可独立补证或有限研究<br>下一高价值：不重跑任何形态，只用旧状态按同资格窗口分首次/连续/重新进入，复用600标签做全部五期描述；记录重叠/样本小，不冒正式推荐|
|39 风险退出实验|原风险退出/T+1/停牌保仓与限价拒绝有旧CI<br>native仅固定session退出，fee边界保仓/旧ledger Error，非全部技术/板块退出<br>证据：RULES/FEE/PORTFOLIO-API|真实失效/技术/板块退出证据与成熟路径、实际可成交数据|可独立补证或有限研究<br>继承已做退出约束；如新退出假设须独立研究ID和原模型，不改正式策略；fee原问题交C不重跑补内部值|
|40 机会容量与可成交性|原executionCapacity/逐账户用量控制已有<br>119×9真实容量算术1071行与独立核验；非成交<br>证据：CAPACITY/RULES|其他规模股票/成交额、盘口及实际滑点/冲击/排队|可独立补证或有限研究<br>原单股容量不重算；新真实股票/金额齐后再扩展，未配置参与率的原数量不当实际成交容量|
|41 四类样本体系|冻结/评价/四类索引合同已有受控CI<br>原四类均not-evaluable/null，不是0失败样本<br>证据：ARCHIVED/EVALUATION/RESEARCH-API|事前完整选中/未选/风险排除全分母、期限/基准；真实成熟cohort与版本、可成交性/首知时点|目标四类真实研究需冻结cohort<br>可实核原分类准入和成熟等待机制；无合格真实四类数据则接既有积累流程，不能用形态匹配/价格涨跌替代正式四类|
|42 成功案例研究|成功案例/诊断查询可复用<br>形态后上涨有描述，不认证成功信号统计优势<br>证据：PATTERNS/EVALUATION/RESEARCH-API|同版本成功signal及完整基准/风险/执行分母|可独立补证或有限研究<br>可整理既有研究正后效为有限例子；不能命名真实成功交易或重算原案例作新样本|
|43 失败案例研究|原失败/缺失/撤回/负结果存档与知识接口可复用<br>数值反例/源身份反例/fee错误均保；非完整真实失败选股库<br>证据：RISK/IDENTITY/FEE/KNOWLEDGE/RESEARCH-API|失败信号时点市场/策略/风险/数据完整联合记录|可独立补证或有限研究<br>可把原失败元证据沿原知识索引合同复用，若不满足analysis/mature problem就保拒绝；不伪装聚合报告成成熟源|
|44 漏选案例研究|原未选原因/扫描分母接口有受控合同<br>没有完整真实未选后大涨分母<br>证据：ARCHIVED/EVALUATION/RESEARCH-API|全市场事前未选名册、实际每层排除/缺失/故障原因；同评价期限与基准后效|可独立补证或有限研究<br>先查原freeze/diagnostics原因合同；真实漏选归因需完整全市场扫描/未选分母，单股未命中不等漏选缺陷|
|45 正确拒绝研究|原风险过滤/正确拒绝评价接口存在<br>未有真实全排除分母及后效价值验证<br>证据：RULES/EVALUATION/RESEARCH-API|事前正式排除原因及被排除证券全范围；同窗成熟基准/成交/时点证据|可独立补证或有限研究<br>可继续继承已有reject门禁真实性；正确拒绝价值待真实排除cohort，不用模拟拒绝证明实盘保护收益|
|46 反事实研究|原参数/规则和新反事实工具复用，无改正式<br>容量9条件及4单条件移除变体已实跑、独立0差异<br>证据：ABLATION/CAPACITY|多市场新输入/OOS；其他风险规则实际适用证据|可独立补证或有限研究<br>原4变体/容量不重算、不挑最好；新参数/风险反事实仅在高价值未覆盖假设且有新资料时预声明，保持原策略不动|
|47 历史相似场景引擎|原五维similarCases/演化研究入口存在，工作台G17待原接线<br>未完成真实市场/板块/个股相似后效验证<br>证据：RESEARCH-API/MAP/EVALUATION|合法特征/首次可知/原runId/成熟样本绑定；同口径历史市场/板块/个股库|部分独立合同可核；正式接线由原owner<br>先复用原五维，不建引擎；DTL可核输入与失败/不确定性合同，正式G17消费与UI交C/D<br>原owner：C/D：原G17相似工作台接线/展示（已证该具体阻塞）|
|48 因子消融实验|新4移除子条件方法不改正式因子<br>480状态/100描述组独立0差异；替换因子与有效性未认证<br>证据：ABLATION/RISK/RESEARCH-API|替换因子事前假设/足够多股OOS样本；重复/无效/有效统计识别所需独立证据|可独立补证或有限研究<br>继承本次4变体和无增益限制；不要以新增匹配数移除正式门槛；因子替换研究须有独立数据与先验方案|
|49 数据增量价值实验|本次仅价量子条件有限反事实；非全数据增量平台<br>4移除条件描述完成，不证明独立因果贡献<br>证据：ABLATION/KNOWLEDGE/DAT|资金/板块/新闻/基本面/历史经验独立时点及对照；同scope/evaluator/样本外可解释质量目标|可独立补证或有限研究<br>价量4变体不重算；其他数据缺证记不可评、不填0、不强制各策略使用全数据；原knowledge只证明可检索不证明预测增益|
|50 综合评分可信度实验|原评分/证据分层与消费者保留规则版本<br>四family unknown与条件17/28/89不构成评分可信度统计<br>证据：ARCHIVED/EVALUATION/RESEARCH-API|多信号评分冻结/风险/证据完整性随时间历史；同口径成熟后效/基准及可成交成本|可独立补证或有限研究<br>可核原unknown/缺证/评分语义；真实分层优势须新完整cohort，不把高分作上涨概率|
|51 公平策略排名|七producer五期限同版本评价消费者有实际受控验证<br>全策略公平排名未完成；原四family不可比unknown<br>证据：EVALUATION/ARCHIVED/PORTFOLIO-API|全部策略同数据/时间/基准/执行条件的合格样本；独立成熟效果与风险回撤分布|可独立补证或有限研究<br>先核原统一口径/负结果/版本冲突合同；无公平分母保持不排名，不用研究形态均值冒策略榜|
|52 五期限统一评价|原七producer五期限成熟/追加/冻结机制已有CI<br>旧600标签561可用39未成熟；不是正式五期限cohort<br>证据：PATTERNS/EVALUATION|真实source/task/receipt/rule版本冻结且成熟的完整生产者结果|可独立补证或有限研究<br>接续原积累/成熟，不提前填原窗口外39；不要把旧1/5/20/60协议改名五期限或重复算600|
|53 策略衰减检测|原策略健康/治理cache可分缺证/过期；不认证衰减<br>没有近期与历史独立同口径真实优势差异研究<br>证据：EVALUATION/CACHE-API/RESEARCH-API|长期/近期同版本cohort、市场环境、数据质量；足够独立样本及事前衰减检测阈值|可独立补证或有限研究<br>先继承原unknown与过期投影控制；真实衰减需cohort/环境齐，不能用单窗/单日或数据失败指退化|
|54 自主学习训练场|原学习周期/agent/不可变知识与成熟等待已受控验证<br>真实unknown知识生命周期已做；训练/有效成熟效果0<br>证据：KNOWLEDGE/EVALUATION/RESEARCH-API|四类真实成功/失败/漏选/正确拒绝证据；学习引用对照及后续独立检验|可独立补证或有限研究<br>可审原学习是否引用原hash/反证而非文字；不能把4ca/784聚合结果塞成analysis或成熟problem；真实训练效果待资料|
|55 学习知识库|原知识索引+私有store复用，原字节派生诊断归档/恢复入口完成<br>8编辑控制+一次恢复已证，current仍withdrawn、原unknown保留<br>证据：KNOWLEDGE/OPS|更多真实失败实验/环境/策略证据类型；跨主机长期运行与检索增益效果|可独立补证或有限研究<br>原组/恢复不重跑；后续只纳原API允许的合法源并保拒绝；两diagnostic可随Git存，不改旧时间/复活撤回知识|
|56 优化候选生成|原sealed candidate proposer/影子候选合同可用<br>未产生独立验证通过的策略优化候选；工程缺口已交C<br>证据：CLOCK/IDENTITY/ABLATION/RESEARCH-API|可解释学习假设、独验/OOS/风险和退出标准；不得由单股事后结果直接定优化|可独立补证或有限研究<br>可将真实缺陷按原candidate合同记录待证假设；不把移除条件收益高的小样本晋级，C工程修复非正式策略调参|
|57 样本外与滚动验证|原时间顺序/holdout/滚动与多试验门禁可复用<br>新4反事实明确无OOS；原真实长期滚动验证未做<br>证据：ABLATION/EVALUATION/RESEARCH-API|未看过的新日期/证券数据、分层名册避免幸存者偏差；足够训练/测试/embargo范围及固定试验登记|可独立补证或有限研究<br>先继承原日期/首知/参数泄漏控制，当前窗口已多次后验不可改称独立OOS；等待真正新资料后固定滚动方案|
|58 新旧策略版本竞争|原candidate/正式版本竞争与账户比较合同存在<br>没有一套原授权候选/正式公平OOS竞争实绩<br>证据：IDENTITY/EVALUATION/PORTFOLIO-API|原授权候选版本/相同时间输入/执行与基准；独立样本外成熟结果|可独立补证或有限研究<br>复用同版本/输入公平对照机制；没有候选不强造版本，不把源码注释复用反例当策略新旧输赢|
|59 研究成果转化|现有中文结果、原发表DTO/读研究接口与CAP对应已有<br>正式UI/业务动态消费未由本线现场验收<br>证据：MAP/EVALUATION/PATTERNS/KNOWLEDGE|对应brief/pool/risk/explain/review正式consumer回执；动态producer/D展示所需授权数据合同|交付合同可独立继续；正式接入原owner<br>DTL可交精确字段/用途/边界并与QS/D共享现成产物；正式接入由C/D，不新建前端或业务工作台<br>原owner：C/D/QS：正式成果消费/DTO/界面（未判为全局外阻）|
|60 正式策略升级边界|原升级/审批/权限门禁保留，本线未改正式策略<br>native5反例/源码漏依赖/fee语义线索分原owner，不自动调正式参数<br>证据：CLOCK/IDENTITY/FEE|独立验证/原授权审核/生产发布回执（本线不执行）|可独立补证或有限研究<br>继续保存候选与反证，不以日/单窗/合成故障改正式策略；原C审查门禁/版本缺口<br>原owner：C原native研究owner：native坏bar质量/修订准入（已证该具体阻塞）；C原实验版本owner：sourceObservation漏analysis.js（已证该具体阻塞）|
|61 全市场集中异动压力测试|原scanUniverse与有限压力tool/预算实证<br>8case及9000一次实际跑；eligible0不等正式同时触发<br>证据：SCANS/COMPOUND-API|正式合格大量信号/任务积压与调度实际关联回执|可独立补证或有限研究<br>不重跑5000/9000；可在原准入下设计少量真正有业务负载/积压重叠场景，不降标准造pass|
|62 通知洪峰实验|原createQueue参数/虚拟clock/memory sink实跑<br>5×5000队列情景/独立算术通过；active任务阻塞P0未解除<br>证据：QUEUE/RESOURCE/COMPOUND-API|正式通知准入/上游去重/跨通道完整链；真实收件和生产时效属于原owner|可独立补证或有限研究<br>队列旧轮不重跑；可将queue与实际研究/存储故障同场但不实发，原P0 active阻塞交C审查，不绕准入|
|63 数据源失效实验|原collector诊断保真实错误层次；原governor可注入fetch<br>BaoStock两轮登录/连接失败非主备容灾全覆盖<br>证据：RECENT/DAT/COMPOUND-API|主备故障/限流/格式变化/恢复同场回执；该源目标合法包|合成降级仍可做；只该源采集有实阻<br>不盲试原外连；可以原governor/fetch注入故障做有意义合成降级，不改源许可或平台限制；真实采集只待解除条件/合法归档<br>原owner：DAT/C：原具体BaoStock连接/目标包（已证该具体阻塞）|
|64 数据污染实验|原guarded污染拒绝消息/错误分类与输入身份已证<br>14扰动13至少一层拒绝；旧cache TTL尚未纳此projection签认<br>证据：POLLUTION/CACHE-API/CONTROLS|跨业务旧快照/过期贯通与完整真实单位证明|可独立继承既有未挂控制/必要新边界<br>优先继承e10 cache治理过期/乱序/失效不复活的精确通过行，若真正缺新跨层case再预声明，别重跑已有14扰动|
|65 跨模块故障传播实验|原worker/可选SDK/磁盘/派生journal故障隔离有真实局部CI<br>RESOURCE分场景已做；没有数据源+存储+任务+前端同轮证明<br>证据：RESOURCE/COMPOUND-API|同场各真实接口与故障传播时间线、必要/可选依赖实际连线|可独立有界同场补证，不是市场数据外阻<br>可独立补与66/70同场的磁盘失败+真实负载+risk读取；前端故障也只限私有fixture可检测响应/权限，不能从stub推出全链|
|66 后台任务资源竞争实验|预算共享槽/风险独立槽/CPU+HTTP/慢盘worker已有原实证<br>未有行情、scan、历史回测、学习、通知、保存全部实际竞争同场<br>证据：RESOURCE/COMPOUND-API|同一运行各业务真实重叠、busy/恢复、资源/输出身份回执|可独立有界同场补证，不需分钟<br>用原准入预算设计小型2-3业务重叠，保存worker实际开始/结束证明；不重开B31固定/自适应CPU对照，不将held/no-op称CPU洪峰|
|67 进程崩溃及重启实验|原41控制SIGKILL/幂等/历史保护与16源事故上下文已继承<br>原67.e/f文档继承完成；旧SIGABRT stderr/生产因果未取<br>证据：CONTROLS/RESOURCE|缺失旧原stderr与完整生产退出因果；未覆盖真实全系统恢复不属本线现场验证|旧控制已继承；生产因果须原owner<br>不再人工制造SIGABRT/OOM补生产因果；隔离多故障若需进程退出可新预声明，旧真实故障根因交A/C<br>原owner：A/C：真实生产退出因果（未判为全局外阻）|
|68 存储异常实验|ENOSPC/EIO/半写/内核guard并发及备份边界已证<br>41旧控制继承；非所有原始信号/任务状态全链保护<br>证据：CONTROLS/RESOURCE/COMPOUND-API|多故障同场各原记录/任务状态保护及恢复时间线|可独立补证或有限研究<br>不重跑已有ENOSPC/EIO；在65/66/70新实际负载同窗观察原磁盘worker失败保护，不填满真实卷|
|69 时间及交易日历异常|原跨日/时区/合成节假日/日历修订有控制<br>ambient4通过；全阶段/旧信号生命周期未完整覆盖<br>证据：CLOCK/CONTROLS/CACHE-API|交易所完整历史日历认证、全业务阶段切换回执|可独立补证或有限研究<br>先复用阶段/旧证据不复活控制；新缺口只在原显式钟和已存输入上核，不改OS/用weekday猜日历|
|70 多故障同时发生|原queue局部复合、真实worker失败+诊断不可用和资源隔离可复用<br>完整市场+网络+积压+存储+通知同轮尚未做<br>证据：QUEUE/RESOURCE/COMPOUND-API|一个新有意义实际同场窗口、多个真实接口/故障/恢复身份|可独立有界同场补证，不能默认外阻<br>与24/65/66合并唯一同场实验责任：CPU/真实研究worker+原磁盘失败+risk响应，可加原queue memory sink而不实发；标人工/局部，不拼接旧轮成全系统成功|
|71 新版本数字预演|原golden及完整CI按准确版本保身份<br>39a/07各stage不同；未公平跑新旧所有业务场景<br>证据：GOLDEN/IDENTITY|同历史场景新旧差异与语义身份签认；native源码漏依赖未修|可独立补证或有限研究<br>只对实际变化模块和必要场景做准确对照；优先复用已有golden/新CI，不重跑所有历史研究或借旧绿灯<br>原owner：C原实验版本owner：sourceObservation漏analysis.js（已证该具体阻塞）|
|72 关键业务黄金样本|三scan黄金样本、41旧控制及真实原档可复用<br>3golden已实跑/失败路径保留，非全历史业务齐<br>证据：GOLDEN/CONTROLS/RISK|完整真实全链、合法真实零与恢复样本|可独立补证或有限研究<br>将已做失败/合法未知按原回归方式归档复用；不能自动改旧expected使失败绿或将合成eligible0标合法零|
|73 自动回归场景库|原full-regression自动发现3golden+原80证据checker已有实跑<br>新check验证档案一致，仍保risk独立exit1不混成功<br>证据：GOLDEN/RISK|尚未覆盖的真实跨链历史与行为回归；不能将hash通过代数学或业务实际成功|可独立补证或有限研究<br>不另建工作流/场景库；既有证据checker可随原root合法新增证据覆盖，必要行为回归由原owner明确触发，不重复压力市场|
|74 系统能力退化识别|原扫描覆盖/producer版本/源时点及golden能识别部分退化<br>源码注释反例仅身份缺口，不证明业务退化<br>证据：GOLDEN/IDENTITY/EVALUATION|扫描/策略/通知/数据/历史全部新旧行为同窗对照|可独立补证或有限研究<br>在原71同一差异入口核真实回归；不把未测当退化、源码变化当收益下降或元数据0当漏扫|
|75 研究结果真实性检查|分层source/raw/runtime/public/oracle/失败身份已有工具<br>risk失败、fee未知、native反例、120真实/合成各自保留<br>证据：RISK/FEE/IDENTITY/PATTERNS/ABLATION|本包外所有业务真实性最终组合仍未逐一认证|可独立补证或有限研究<br>可独立维护原分层/缺失/未成熟标签和新增证据hash，不以本文或CI代全系统最终实验；原80原文不变|
|76 实验性能与零费用治理|有限预算/零网络/缓存/旧600复用、源码绑定方法已实际用<br>4ablation主/独立各一次；旧大压力/5定义不重算<br>证据：ABLATION/SCANS/OPS|长期资源占用/持续增长自然观测|可独立补证或有限研究<br>复用现成输入/结果与固定hash；下一步只补有信息价值未覆盖边界，避免以更多同股切片代完整统计范围|
|77 会员到期后的实验持续性|本地Node/Python/Git/offline路径不调用AI会员<br>没有会员后长期现场持续性证明<br>证据：OPS/KNOWLEDGE|实际长期主机/私有配置/持久盘/免费期限；合法持续供数及样本自然成熟|当前固化可做；长期真实持续性外阻<br>DTL可固化读取/恢复/断点命令和依赖合同；长期现场由OPS/C/A验证，不开第二守护进程或无据永久免费承诺<br>原owner：OPS/C/A/原平台：会员后长期主机、持久盘与合法供数（已证该具体阻塞）|
|78 实验结果持久保存|原代码/工具/失败/结果已在固定Git对象可读<br>648只反映其准确阶段；784/fdf/da8另Git对象有实际证据未冒648已集成<br>证据：REGISTRY/KNOWLEDGE/OPS|最新准确组合门禁/远端保存/PR合并状态须原回执；私有完整源与跨主机保全另验|可独立补证或有限研究<br>本审计只补可追溯接续；root按原PR/门禁统一保存，不能以本地对象说远端永久保全或已部署|
|79 主动发现其他研究缺口|已实证时点/依赖身份/数值边界/费用语义等缺口<br>原反例/未返回未知/0值均保留，未把潜在全部缺口收口<br>证据：CLOCK/IDENTITY/RISK/FEE/ABLATION|跨市场、长期资源、正式实绩仍有高价值问题待证|可独立补证或有限研究<br>优先24/65/66/70同场与38旧状态分组等原范围可执行项；原工程问题交唯一owner，不以发现本身签全部原79|
|80 全系统最终实验评价|原01映射完成；其余15成果族有部分工具/实际证据<br>最终全系统独立评价未执行，本文不是第二验收表<br>证据：REGISTRY/MAP/EVALUATION/OPS|全市场/全策略/四类成熟/OOS/长期运行各完整闭环；最终原责任线独立组合验收|未收口；仍有独立动作与外部条件并存<br>持续执行本附件明确可做事项；其余据真实数据/owner解除条件接续，不能虚称全部独立工作已收口|

## 复合故障的实际接口判断

另只读查重固定648f的10个磁盘/风险/worker词交集测试，加3个直接资源基线源码，共13份。未定位可原样运行就覆盖“真实CPU负载+文件写失败+风险HTTP”三合一的现成测试；这是有界检索结论，不证明所有间接路径不存在。deep HTTP/producer/problem/notice/risk-workbench等交集并不自动代表同一test同场负载。已有B31、慢盘worker、真实worker失败分别直接复用，各自缺的组合维度不相互补票。完整源码SHA/清单及已覆盖/未覆盖记录在JSON的compoundDuplicateReview。

原full-service fixture是真实私有server/认证/risk读取，原runWorkspaceJob是真实worker/共享预算，原runDiskOperation消费原persistent cache。新同场实验可先锁有限负载和两个故障，记录入场/结束时间、拒绝/恢复、源/历史字节及实际HTTP结果；如需scanUniverse极端行情，必须在私有adapter里真实调用且不伪造正式pass。原createQueue仅memory sink，不能外发。

旧证据只分别证明CPU+HTTP、慢盘+timer、worker失败+诊断写不可用等，未证明全部实时行情/扫描/回测/学习/通知/保存竞争。所提组合未在本审计执行，也不预告成功；更不能据接口存在签原24全部8故障、原65/66全业务或原70全系统。

## 可直接继承的旧快照/不复活证据

原e10的下列精确通过行及源/测试Git身份已保存于JSON；不新跑缓存、14污染或ambient原案例：

- `ok 12409 - 过期、未来、乱序与修改返回对象不能刷新或篡改原证据`。
- `ok 12411 - same-time governance conflicts remain unavailable until a newer receipt`。
- `ok 12412 - impossible governance dates and invalidation cannot resurrect older evidence`。

这些控制只限原治理cache及其消费者；并不把其3条通过升级成所有旧信号/缓存/全业务验收。

## 固定身份及复核

原验收表SHA256 `f151c36ad1001e48e2c344c8b1805bee9e109b4b78a93da9ddf51fc5b9f5abef`；原80条件数452、唯一ID连续；本附件没有改变任务状态、子条件文本或签认。实际新市场计算/测试/Node业务/独立实验/供数/生产/消息/交易/费用均0。源与结果来自以下固定Git对象，JSON逐个保SHA256/bytes/Git blob；Git对象可本地读取不等于已远端永久保存。

|证据组|类型与原适用事实|固定commit数/对象数|
|---|---|---|
|REGISTRY|固定原验收投影；唯一验收表不修改，80/452原文身份|1/1|
|MAP|已完成原01映射/旧实证复用；13能力/16条件，非全链生产运行|1/2|
|CLOCK|局部合成实测；4显式时间扫描控制与9native准入控制；5反例未修|1/4|
|IDENTITY|实际原API源身份反例；analysis注释后仍复用旧结果、myrules控制拒绝；非行为收益退化|1/3|
|DATA120|既有真实来源归档/时点身份；一股120根/Nov30统一收件，observed-unverified、源定稿未认证|1/2|
|RECENT|真实部分元数据及实际失败；12-01部分派生/12-11盘中元数据；BaoStock两轮无包不外推全源|1/5|
|DAT|原数据责任线实测/未认证边界；既有单次公开源失败和许可/覆盖未知；不等世界无合法源|1/1|
|CAPACITY|真实归档条件算术；119邻接对×9，容量上界非成交/PnL|1/3|
|INDEX|真实归档派生上下文；119单股/双指数对；不代全市广度、大小盘或当时可知|1/2|
|PATTERNS|事后数学重建/原公共映射；三研究+两native子条件；旧600标签/561可用39未成熟；非正式样本|1/4|
|COOBS|旧状态共观察/独立复核；20双三组合/140组；同价量证据族，无增益证明|1/2|
|RISK|事后原谓词实跑但独立不全通过；1原始浮点状态差异+38传播；其他五未报差异，不重跑调值|1/4|
|ABLATION|新反事实实际一次/独立通过；4变体480状态、238可判/242未知、100描述组差异0；不调用旧baseline/5目标函数|1/4|
|ARCHIVED|原封存判断解释投影；134相关条件17/28/89、四family unknown；四类正式样本不可评|1/1|
|KNOWLEDGE|真实原analysis+合成编辑生命周期；登记/幂等/身份/晚登记/跨进程/自然到期/撤回及原字节恢复已实跑，训练0|1/4|
|SCANS|合成扫描负载实跑；8负载+唯一9000，非全市实际/正式全触发/全部队列积压|1/2|
|QUEUE|原队列合成虚拟实跑；五洪峰情景，P0受活动普通任务阻塞，非正式准入/真实飞书|1/3|
|POLLUTION|合成污染/明确拒绝守卫；14扰动13至少一层拒绝；单位只合成；旧轮不合并|1/2|
|CONTROLS|原准确CI继承/非新跑；41断言/21源码，SIGKILL/ENOSPC/EIO/锁/恢复/时钟限指定夹具|1/3|
|RESOURCE|原准确CI资源局部继承；CPU+风险HTTP、慢盘+timer、held workers及诊断写失败在各原场景；不是同场全复合|1/2|
|RULES|原准确CI规则继承/非新跑；10规则分组/18测试与18源；native、modern、legacy路径不同，真实规则来源未认证|1/2|
|FEE|一次合成非常规参数边界；native拒绝透支保仓；ledger Error未返回最终现金/仓位，因果未认证|1/3|
|GOLDEN|已有回归实跑/无新市场算术；三扫描golden+原证据完整性Node接入full-regression，不能签所有历史场景|1/5|
|EVALUATION|原正式研究消费者/旧受控验证；七producer五期限冻结/成熟/负结果接入，不认证真实全策略绩效|1/1|
|OPS|原运行责任线实际观察/外部条件；长期主机/持久盘/供数免费资源合同未取得，不等所有后台不存在|1/1|
|EXPERIMENT-API|源码入口；不以存在签实跑；原注册/同步执行前暂停/恢复、paper增量、版本审计复用|1/3|
|REPLAY-API|源码入口；不以存在签实跑；原PIT名册/快照/交易规则，不补历史身份|1/4|
|COMPOUND-API|源码可接接口；本审计未新实跑；真实worker、私有full-server、磁盘原API、风险HTTP、队列及scan可建有限同场新夹具；并非已接完整实验|1/8|
|CACHE-API|源码与待精确继承控制；缓存TTL、source/quote时点和lifecycle已有控制，先继承不再造同样过期case|1/4|
|PORTFOLIO-API|源码入口；不以存在签实跑；复用原组合/压力/规则/fee，不能把source或假设当真实成交|1/4|
|RESEARCH-API|源码入口；不以存在签实跑；原评分/四类/相似/衰减/候选/OOS可复用，不新造研究引擎|1/4|
|COMPOUND-DUPCHECK|13份测试源码查重；未定位精确三合一，旧实际控制分轮继承，不是新跑13测试|1/13|

只读校验：从本附件JSON的evidenceGroups逐个执行`git show <commit>:<path>`并比对sha256/bytes及`git rev-parse <commit>:<path>`的blob；registrySnapshot固定648f。原条件ID/text hash与648f原表逐条比对；不得用当前推进后的dev覆写旧source。检查不调用任何市场函数或测试。

仍可由DTL独立执行的事项明确保留，本文不声称本轮已完成这些新实验，也不声称全部独立事项已经收口。

可直接执行以下标准库只读检查（不运行市场/测试/原业务）：

```bash
python - <<'PY_AUDIT'
from pathlib import Path
import hashlib,json,subprocess
root=Path.cwd()
p=root/'V6_BO/docs/validation/digital-twin-20261211/remaining-executability-audit.json'
d=json.loads(p.read_text())
def git(*args): return subprocess.check_output(['git',*args],cwd=root)
def digest(b): return hashlib.sha256(b).hexdigest()
r=d['registrySnapshot']; raw=git('show',r['commit']+':'+r['path'])
assert digest(raw)==r['sha256']
original=json.loads(raw)
assert [x['originalItem'] for x in d['rows']]==list(range(1,81))
assert sum(len(x['sourceConditionIds']) for x in d['rows'])==452
objects=[x for g in d['evidenceGroups'] for x in g['objects']]+d['exactCacheCiInheritance']['sourceObjects']
for x in objects:
    b=git('show',x['commit']+':'+x['path'])
    assert digest(b)==x['sha256'] and len(b)==x['bytes']
    assert git('rev-parse',x['commit']+':'+x['path']).decode().strip()==x['gitBlob']
for row,source in zip(d['rows'],original['items']):
    pairs=[(x['id'],x['requirement']) for x in source['acceptanceConditions']]
    assert row['sourceConditionIds']==[x[0] for x in pairs]
    assert digest(json.dumps(pairs,ensure_ascii=False,separators=(',',':')).encode())==row['sourceConditionsSha256']
assert d['originalRegistryModified'] is False and d['notAllIndependentWorkClosed'] is True
print(json.dumps({'originalItems':80,'conditions':452,'gitObjectsVerified':len(objects),'newBusinessOrMarketRuns':0}))
PY_AUDIT
```
