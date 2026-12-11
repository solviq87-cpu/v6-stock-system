# FAYO 全球金融产品能力差距研究（增量）

基线 `dev 2c9fdbb07a84915b387294cca44d5bb848c5f73e`，研究日2026-12-11 UTC。唯一认领 [PROD-GAP-40 / #168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7608226145)。本报告是40方向证据受限的差距裁决，不是40项生产验收通过或商业终端完整实测认证。仅新增研究材料及离线验证；未修改业务/UI，未合并、部署、实发消息、交易或发生新增费用。

## 继承与方法

继承根AGENTS、V6_BO/AGENTS、DEPLOYMENT、context:resume及#168的HIS/CTL、U44、OPP25/LRN13、N28、PERM17、ARC30原条件。原182/Radar完整原始文本、原手机附件及遗失网关原件仍来源缺失，不能声称全历史逐字已覆盖。当前主要生产阻塞沿原账，不以本研究替代恢复。

直接引用原[十项目53文件/20维对照](../../design/fayo-terminal-20261210/architecture/COMPARISON.md)、[源码固定版本与许可](../../design/fayo-terminal-20261210/architecture/SOURCES.md)、[商业产品研究](../../design/fayo-terminal-20261210/RESEARCH.md)和[数据消费及八闭环缺口](../../design/fayo-terminal-20261210/architecture/DATA_AND_CLOSURE.md)，不重抓、不重复复制相同分析。新增LSEG/Wind官方资料请求及IBKR失败记录见[SOURCES.md](SOURCES.md)。

证据分为官方功能描述、公开操作说明、固定版本源码、隔离运行、生产连续运行五层；层级不能相互代替。商业功能描述不用于认定实际效果；本轮没有商业终端账户实测。FAYO逐项锚定实现/调用合同，48项既有测试定向核验已具备能力；不是逐项全链或全仓运行认证。matrix.json保存每项文件哈希与定位，以实际源码而非文件名判定范围。不能由未找到入口推断全仓没有实现。

## 核心结论

优先恢复可信供数→全市场扫描→原条件解释→统一机会→正式通知→冻结复盘闭环；这些是已有任务，不另立开发。最明确的静态接线缺口是相似研究工作台仍返回pending-integration，而原shortline五维算法已经存在。自定义价格提醒、实验生命周期、知识索引、研究导出和服务端配置均已有实现，不能按竞品名称重开发。免费条件不能支撑全球实时、L2完整逐笔、机构研报及一致预期全覆盖，保持有证据的A股研究定位。

## 40方向差距矩阵

每行“已有”仅指代码及注明的隔离证据；实际供数、真实用户价值、部署与长期自然周期默认待原owner验收。P0为已有核心链阻塞，不代表本线新增实现优先级。参考缩写与证据边界见SOURCES。

|# / 能力|筛选主类 / 优先级|成熟产品可参考方法|FAYO已有源码|缺口、数据条件|候选与唯一接续方|
|---|---|---|---|---|---|
|01 市场全景分析|核心必需能力 / P0|EM/THS/LEAN（限来源证据范围）|[market-regime.js](../../../V6_BO/src/core/market-regime.js#L25)：已有观测覆盖与旧兼容分值；缺项时 observedRegime=null|不能把兼容占位50当实测情绪；全市场覆盖未现场验收；既有盘面快照；免费源权利与持续覆盖待DAT核签|沿DAT-FRESH-15-01展示observedInputs和原日，不新评分；C/D|
|02 市场主线及热点追踪|高价值完善能力 / P1|EM/THS（限来源证据范围）|[decision-sector-context.js](../../../V6_BO/src/core/decision-sector-context.js#L16)：已有板块投影与留存|板块强度不等于已验证主线生命周期/龙头归因；题材归因授权、成员历史版本不足|复用板块档案，补生命周期证据而非AI编理由；C/D|
|03 板块轮动|已有能力但体验不足 / P1|EM/Qlib（限来源证据范围）|[sector-rotation-history.js](../../../V6_BO/src/strategy/sector-rotation-history.js#L15)：已有按交易日轮动历史评价|缺生产持续档案与全域联动验收；板块成员时点/历史口径需一致|沿原轮动结果显示起终日期、覆盖及不可比原因；C/D|
|04 全市场股票筛选|核心必需能力 / P0|LEAN/THS（限来源证据范围）|[research-workspace.js](../../../V6_BO/src/core/research-workspace.js#L79)：研究筛选冻结全行含拒绝记录；不等于正式全市场|真实当日名册、逐策略漏斗与合法零仍缺签收；当日沪深北名册及原始报价持续可用待验|沿SEL-01/#994逐策略核分母，不增加第二扫描器；C|
|05 多策略机会汇聚|已有能力但体验不足 / P0|LEAN/OpenBB（限来源证据范围）|[multi-strategy-engine.js](../../../V6_BO/src/core/multi-strategy-engine.js#L53)：原多策略引擎与统一池均有|统一信号身份及各策略独立条件完整性待验；复用既有冻结信号无新增源|沿OPP-UNI-01同股聚合保留各signalId；C|
|06 个股深度分析|已有能力但体验不足 / P1|OpenBB/Futu（限来源证据范围）|[deep-research-workspace.js](../../../V6_BO/src/core/deep-research-workspace.js#L270)：已有深度研究聚合|模块多不代表有效输入/用户实际使用价值；基本/事件/技术各自更新频率与权利|复用原研究工作器与个股上下文，缺项局部降级；C/D|
|07 技术形态识别|已有能力但体验不足 / P1|TV/Qlib（限来源证据范围）|[native-technical-pattern-evidence.js](../../../V6_BO/src/core/native-technical-pattern-evidence.js#L37)：已有原生技术窗口和形态投影|真实命中质量/OOS不能由图示或规则存在认证；合法日K及复权依据；不能回填未来数据|复用原六形态及条件解释，独立评估后再变规则；C/RES-QUANT|
|08 资金及成交结构|当前不具备数据条件的能力 / P0|EM/THS（限来源证据范围）|[decision-evidence.js](../../../V6_BO/src/core/decision-evidence.js#L27)：已有资金可用性与流动性证据合同|全市场持续资金覆盖/422恢复待验；免费逐笔盘口不能假定；供应商大单估计≠真实机构持仓流入，L2非免费承诺|只复用已合法取得的明确口径；缺失不补0；C/DAT|
|09 基本面研究|高价值完善能力 / P1|Wind/OpenBB（限来源证据范围）|[decision-evidence.js](../../../V6_BO/src/core/decision-evidence.js#L132)：已有财务健康/披露/估值证据与四规则评分|不是完整机构研报/盈利预测库；首次可知及覆盖待验；公开财报可研究，批量再利用权需核签；一致预期不足|复用财务reader按公告时点与修订记录，不购预测库；C/DAT|
|10 新闻公告及事件分析|已有能力但体验不足 / P0|THS/Futu/Agents（限来源证据范围）|[news-signal-evidence.js](../../../V6_BO/src/core/news-signal-evidence.js#L152)：已有事件证据与后台摘要生产者|版权、归因、晚到修订和真实通知仍需组合验；合法公开公告优先，新闻全文权利不可默认|沿原news证据链接/发布时间/首次可知；技术策略不强依赖新闻；C/DAT|
|11 多维综合评分|已有能力但体验不足 / P1|Qlib（限来源证据范围）|[research-workspace-decision.js](../../../V6_BO/src/core/research-workspace-decision.js#L73)：已有体系对齐及证据完整度|分数≠胜率，共享上游不能当多份独立支持；已有数值与来源证据；校准历史未成熟|保留分尺度、版本、缺项、支持反对未知，不建新总分；C/RES-QUANT|
|12 风险评价|核心必需能力 / P0|Futu/Freqtrade（限来源证据范围）|[account-safety-risk-evidence.js](../../../V6_BO/src/core/account-safety-risk-evidence.js#L99)：已有账户与个股风险证据、风险工作台|未知非无风险；真实持仓权限和连续性待现场验；只读已授权持仓；缺行业映射不估算相关性|沿原风险门禁/过期规则，不接实盘；C/A|
|13 自定义股票筛选器|高价值完善能力 / P1|TV/THS（限来源证据范围）|[research-workspace.js](../../../V6_BO/src/core/research-workspace.js#L114)：已有封存筛选按状态/证券/分值/分页查阅|结果过滤不是任意公式筛选器，不能冒完全支持；优先现有合格因子；不存在字段不开放|先保存现有筛选预设，后受控AND/OR白名单；不引入脚本eval；C/D|
|14 自定义预警条件|已有能力但体验不足 / P1|TV/Koyfin（限来源证据范围）|[watch-condition-alert.js](../../../V6_BO/src/core/watch-condition-alert.js#L5)：已有价格上下穿/接近/撤回与有效期|不是任意公式预警；当前20观察股容量不能静默放大；复用现有原始报价，免费数据时效门禁不松|沿fast-stock-watch及唯一sender，集中展示启用/到期/拒因；C/D|
|15 策略命中解释|核心必需能力 / P0|Qlib/daily（限来源证据范围）|[research-explanation-contract.js](../../../V6_BO/src/core/research-explanation-contract.js#L216)：已有封存解释合同与条件证据|任意股未选未推的同批完整追溯仍未验；只读当时阈值/实际值/版本，无新源|沿SEL-EXPLAIN-01明确未评估、正常排除、缺数；C/D|
|16 多策略共振|已有能力但体验不足 / P1|Qlib/Agents（限来源证据范围）|[research-workspace-decision.js](../../../V6_BO/src/core/research-workspace-decision.js#L73)：已有多体系通过/冲突/未知|独立增益须同口径历史对照；Qlib单列信号不证明共振；依赖原lineage，独立性未知时不加票|复用共振展示与原上游去重，不按策略数机械加权；C/RES-QUANT|
|17 历史相似场景研究|已有能力但尚未接通 / P1|Qlib（限来源证据范围）|[research-interaction-workbench.js](../../../V6_BO/src/core/research-interaction-workbench.js#L369)：已有条件分组，shortline另有五维similarCases|工作台similarCases显式pending-integration，非五维匹配；须有合格封存特征、截止前标签；自然样本不足保留未知|C1：复用原五维算法，通过身份/时点/样本映射后只读接线；C/RES-QUANT/D|
|18 策略回测及评价|已有能力但体验不足 / P1|LEAN/Backtrader（限来源证据范围）|[native-strategy-experiment.js](../../../V6_BO/src/core/native-strategy-experiment.js#L185)：已有注册实验/公平对照与前向评价|成本/可成交/样本外与生产收益不得混淆；合法历史日K不足以证明逐笔成交顺序|沿原评测协议；不引入第二引擎/账户；RES-QUANT/C|
|19 因子研究|已有能力但体验不足 / P1|Qlib（限来源证据范围）|[factor-shadow-evolution.js](../../../V6_BO/src/core/factor-shadow-evolution.js#L802)：已有影子演化与因子研究|真实增益、相关性、失效样本及衰减待验；现有历史需完整失败分母/存活证券|复用原因子字典/统计检验，不自动晋级；RES-QUANT|
|20 市场环境与策略适配|适合未来研究的能力 / P2|Qlib（限来源证据范围）|[market-regime.js](../../../V6_BO/src/core/market-regime.js#L25)：已有环境判别及兼容weights|存在规则权重不证明适配有效；不能直接改正式参数；分环境独立样本与成本验证不足|冻结现权重，以研究对照验证，拒绝单日优化；RES-QUANT/C|
|21 策略版本及实验管理|已有能力但体验不足 / P1|Qlib Recorder（限来源证据范围）|[native-strategy-experiment-view.js](../../../V6_BO/src/core/native-strategy-experiment-view.js#L83)：已有注册/暂停/恢复/历史投影|自然运行版本与回退效果尚未签收；仅现有实验档案，无新数据订阅|C2：沿原实验历史查询与分页，不引入MLflow服务；C/RES-QUANT/D|
|22 自动复盘|核心必需能力 / P0|daily/Qlib（限来源证据范围）|[daily-pick-review.js](../../../V6_BO/src/core/daily-pick-review.js#L379)：原五期限及#993接续已合并|合并不等生产自然成熟，所有失败样本/日报送达未验；原冻结信号与合法后续日K；未成熟不能造值|沿REV-01/NOT-DAILY-REVIEW-01，生产自然周期独立验收；C|
|23 历史研究知识库|已有能力但体验不足 / P1|Qlib/Agents（限来源证据范围）|[research-knowledge-index.js](../../../V6_BO/src/core/research-knowledge-index.js#L146)：已有来源hash、有效期、版本冲突与决策读取|有索引不代表知识实际改善决策；仅原合法研究档案；禁存新闻版权全文|C3：复用知识索引与消费证据；不建向量库；C/CAP-FUSION/RES-QUANT|
|24 智能研究助手|已有能力但体验不足 / P1|Agents/daily（限来源证据范围）|[research-interaction-workbench.js](../../../V6_BO/src/core/research-interaction-workbench.js#L627)：已有封存证据问答及显式loopback本地模型适配|无本地模型时未配置；不能宣称免费LLM已运行；本地硬件/模型许可证/资源预算待验|默认证据检索可用，模型可选且不授予写策略权限；C/D|
|25 实时通知及消息治理|核心必需能力 / P0|daily/Freqtrade（限来源证据范围）|[assistant-send-authority.js](../../../V6_BO/src/server/assistant-send-authority.js#L90)：已有统一发送授权、期限、分通道回执|API受理不是终端实到；故障恢复/免扰须沿N28逐验；仅现有已授权飞书；本轮不实发|沿NOT-01与N28复用sender，风险/纠错不得静默；C/D|
|26 个人关注及观察体系|已有能力但体验不足 / P1|Futu/TV（限来源证据范围）|[fast-stock-watch.js](../../../V6_BO/src/core/fast-stock-watch.js#L20)：已有私有观察持久化与条件校验，MAX_WATCH=20|手动观察≠正式推荐；跨端/容量使用体验待验；复用私有配置不扩大角色|保持原观察身份与首时点，清晰到期/退出原因；C/D|
|27 持仓风险研究|高价值完善能力 / P1|Futu/Freqtrade（限来源证据范围）|[research-workspace-analytics.js](../../../V6_BO/src/core/research-workspace-analytics.js#L241)：已有账户防守研究|仅单股风险汇总不能证明组合共因集中风险完整；用户授权真实持仓只读；协方差历史与行业映射可能不足|复用risk-workbench，以行业/主题敞口起步，缺项明示；C/A|
|28 跨市场关联研究|当前不具备数据条件的能力 / P2|Wind/LSEG/OpenBB（限来源证据范围）|[research-stage4-crossasset.js](../../../V6_BO/src/core/research-stage4-crossasset.js#L250)：已有ETF/AH/敏感度与时段校验|全球实时/宏观修订历史合法免费覆盖不足；时区、币种、交易时段与历史版本；不购跨市feed|保留原离线证据研究；不当实时领先预测；DAT/RES-QUANT/C|
|29 专业图表及分析工具|已有能力但体验不足 / P1|TV/Fincept（限来源证据范围）|[daily-candle-chart.mjs](../../../V6_BO/public/nova/daily-candle-chart.mjs#L5)：已有原生图表与逐日表替代|多图联动、键盘效率与真实手机需单独验；复用原历史接口；图表许可不授予行情权利|沿原图表/证券上下文，不更换框架或移植商用终端；D|
|30 全局搜索及历史查询|已有能力但体验不足 / P1|Fincept/TV（限来源证据范围）|[app.js](../../../V6_BO/public/nova/app.js#L2)：已有全局搜索及档案按证券/时点查询|跨股/信号/通知/未选原因完整查询未验；只读现有授权索引，跨角色必须隔离|复用原搜索器，增索引适配而非第二搜索服务；D/C|
|31 数据来源及可信度展示|核心必需能力 / P0|OpenBB（限来源证据范围）|[data-source-lineage.js](../../../V6_BO/src/core/data-source-lineage.js#L88)：已有来源分组、冲突及严格身份解析|注册表明确authorizedLiveFeedsVerified=0，不能当授权认证；代码许可与数据权利分证；403/429停止|C4：复用lineage，在各结论显示原时点/用途/未知；DAT/C/D|
|32 自定义工作台及模块化扩展|已有能力但尚未接通 / P1|Fincept/OpenBB（限来源证据范围）|[workbench-layout.mjs](../../../V6_BO/public/nova/workbench-layout.mjs#L3)：已有受控布局与隔离预览|预览不等正式迁移；跨端配置合同正由D/C认领；不新增采集/服务；layout只存白名单元数据|沿原D布局任务及#168 CAS合同，不再造registry；D/C|
|33 跨设备同步|已有能力但体验不足 / P1|OpenBB（限来源证据范围）|[user-config-store.js](../../../V6_BO/src/server/user-config-store.js#L180)：已有服务端用户配置CAS；工作台本机草稿已有|本机localStorage不冒跨端；布局新字段尚待合同接通；仅账户配置，不同步私有令牌/行情快照|C5：复用revision冲突处理，双端读回验证；不自建同步后端；C/D|
|34 数据导出及研究报告|已有能力但体验不足 / P1|Wind/Qlib（限来源证据范围）|[research-workspace.js](../../../V6_BO/src/core/research-workspace.js#L201)：已有research-reproducible-export、范围及omitted|导出当前页非全库；第三方再分发权未自动具备；自有派生证据优先；供应商内容逐项授权|C6：复用导出，标注分页范围/生成时点，不另造报告引擎；C/D/DAT|
|35 用户设置及控制权|核心必需能力 / P1|TV/OpenBB（限来源证据范围）|[research-workspace.js](../../../V6_BO/src/core/research-workspace.js#L89)：已有研究设置、预设与授权写入|研究偏好与正式策略配置不可混同；实际生效需验；沿原白名单与配置持久化；不扩权|复用settings CAS、显示作用域与恢复；取消/暂停按原权限；C/D|
|36 系统运行健康及故障处理|核心必需能力 / P0|Fincept/Freqtrade（限来源证据范围）|[research-workspace-diagnostics.js](../../../V6_BO/src/core/research-workspace-diagnostics.js#L52)：已有诊断与原runtime-trace/readiness|进程存活/HTTP200不代表扫描推送业务健康；现有脱敏计数/时延，不新增监控基础设施|沿OPS-01真实任务最后成功/阻塞/恢复；C/A/D|
|37 数据及历史记录保护|核心必需能力 / P0|Qlib/LEAN（限来源证据范围）|[research-workspace-store.js](../../../V6_BO/src/core/research-workspace-store.js#L226)：已有封存事件/私有权限/持久门禁|全域恢复与309/2301对象分别待验，不由本线重测；仅合成隔离测试；真实私有数据不入Git|沿RES-03/AUD认领，不绕完整恢复门禁；A/C|
|38 自动化任务及智能服务|已有能力但体验不足 / P0|daily/Freqtrade（限来源证据范围）|[investment-assistant-runtime.js](../../../V6_BO/src/server/investment-assistant-runtime.js#L478)：已有后台任务/生产者/研究worker|关页独立、七时段/故障补偿及长期运行须现场证据；优先原任务资源预算；不买API/云|沿OPS-01/N28/ARC30，不加第二scheduler；C/A|
|39 产品使用效率|高价值完善能力 / P2|TV/Fincept（限来源证据范围）|[research-records.js](../../../V6_BO/public/nova/research-records.js#L112)：已有同证券上下文、筛选与历史入口|缺真实任务完成时间/错误率基线，不能宣称更高效；复用现有操作路径，无新数据|对查一股为何入选→来源→通知→复盘做双端定向验收；D|
|40 其他高价值能力：纠错与失效传播|高价值完善能力 / P1|TradingAgents/Qlib（限来源证据范围）|[evidence-gap-ledger.js](../../../V6_BO/src/core/evidence-gap-ledger.js#L54)：已有缺口账及知识source变化拒绝|原数据修订影响派生结论/旧通知纠错全链未签收；历史修订、首次可知和消费者身份必须保留|沿U44-07/ARC30-09，最小影响清单；不静默改旧信号；C/DAT/A|

## 可复用资产与候选验证

以下为可接续候选而非已落地新能力。所有正式消费者接入仍由原owner认领，用户未要求本线修改其核心模块。C=全系统体检/集成；D=产品设计；A=独立审计；RES-QUANT、DAT、CAP-FUSION沿#168各自认领。

|候选|输入→输出/消费者|复用及必要/可选依赖|实际验证与独立验收条件|维护代价/裁决|
|---|---|---|---|---|
|C1 相似场景接线|封存证券/特征/decisionAt/asOf→neighbours/coverage/excursions→既有证据工作台|复用shortline/backtest.mjs similarCases；必要为真实冻结特征及因果样本，可选扩展特征不提高缺项排名|3项原相似测试通过：未来数据/后续新闻修订不改旧排名，缺可选输入不抬分；离线探针证实无档案为unknown。未实现跨表示适配，条件分组≠五维相似，须C+RES-QUANT验映射/日期粒度/来源/样本隔离，D展示|中：两种数据表示需兼容。P1优先接现引擎，禁止新算法。未证明真实预测价值|
|C2 实验版本检索|封存experimentId/版本/时间→历史及暂停/恢复→研究页|复用native-strategy-experiment/view及原分页；必要实验注册/源码身份，不依赖新数据库|原view测试在48项内通过；未来需核真实历史长尾分页、组合SHA/授权/回退记录；不重新跑已有效生命周期全套|低：现有合同适配。不得用新MLflow服务替代|
|C3 历史知识消费|原档案hash/版本/期限/asOf→合法知识候选→原决策与助手|复用knowledge-index和readKnowledgeForDecision；必要来源仍有效、版本未变，可选LLM|原知识索引测试在48项内通过；需CAP-FUSION证明实际消费，RES-QUANT判断知识增益；不得只报知识条数|低到中：过期/来源变更治理必须保留。不建向量库|
|C4 可信度展示|sourceId/upstreamGroup/原时点→来源/未知/冲突→所有结论|复用data-source-lineage及原reader；必要身份合同，授权真实性由DAT核签|原lineage测试通过；探针确认注册表授权实时源核验数为0、未知源拒绝；不等于现实没有合法源|低：统一适配，禁前端另算可信分或假独立源|
|C5 跨端偏好|受控布局/筛选元数据+expectedRevision→新revision/409→双端|复用user-config-store；必要原身份权限/CAS，可选本机草稿|本轮只读代码，未重跑D/C已认领用户配置测试；必须双端冲突不覆盖、撤权不复活、重启读回；原#168布局合同继续|中：字段演进/兼容。暂不另开发，沿原D/C任务|
|C6 研究导出|已授权view与asOf→当前研究范围JSON→报告/用户下载|复用exportResearch；必要原档案授权与内容再利用权，不含账户/token/Webhook|原workspace测试含导出通过；探针确认canTrade=false/canNotify=false、scope与omitted、缺扫描为no-screen-run；全库导出未验证|低：显示分页/范围/数据日，不搭PDF服务，不夸称全量备份|
|C7 价格预警控制|现有私有watch condition+唯一原始报价→near/confirmed/撤回→唯一sender|复用watchConditionAlert/currentWatchInputs；必要15秒、到期/保存条件一致；策略分析可选不替代风控|原identity四测试在48项内通过；实际server.js:7005–7006调用已定位。未发消息，不签实到；20股容量保留|低：集中展示与控制现有功能；复杂任意表达式暂缓|

[候选探针](candidate-probe.cjs)不启动server、不联网、不发送、不持久修改仓库，仅合成临时空档案，用真实导出与读取函数核验未知、只读和接线边界。七项通过见[candidate-results.json](candidate-results.json)。工具直接导入既有相似引擎确认可复用；接线缺口仅作为静态观察输出，不以缺口持续存在作为通过条件，避免后续C修复接线反使工具失败。仍不能当真实效果测试。

## 七类筛选与当前不采纳项

主类是候选裁决，不互斥地证明实现阶段：核心必需优先恢复；高价值完善需明确验收；已有未接通先连消费者；已有体验不足由原D/C改适配；未来研究保持隔离；数据条件不足不制造数据。第七类“不适合绯曜”明确如下，不能为凑齐终端能力而新增：

|不适合或当前排除的候选|原因及替代|成本/风险|
|---|---|---|
|购买Bloomberg/Wind/LSEG/IBKR实时及研报/一致预期库来补齐矩阵|违反零新增费用；保留公开公告、已有合法日频证据与未知状态|订阅及再分发授权不可假设|
|完整全球实时L2/逐笔与交易执行终端|当前A股研究定位与免费数据不符；持仓只读研究，保持模拟/正式隔离|数据/交易权限、复杂日历与长期运行负担高|
|移植Nautilus/VeighNa/LEAN完整后台或Fincept Qt终端|已有研究、账户、发送、事件与原生前端；只借接口思想|重复基础设施和许可维护负担高|
|自动更改正式策略/LLM自主下单或扩通知通道|有效性/授权不足；沿影子实验、独立OOS与人工批准|无法用生成解释证明因果；费用/权限风险|
|可执行脚本的任意公式筛选/插件URL和无限观察数|现阶段收益不抵控制/资源/安全复杂度；受控条件白名单优先|引擎沙箱、版本、配额与恢复成本高|
|分布式数据湖、消息集群、向量数据库与新监控套件|已有本机worker/持久档案/知识索引足够支持候选；没有容量证据不扩基建|违背低维护目标；零购买也有机器与运维成本|

## 建议次序与跨线缺口

1. P0直接继承原C的DAT-FRESH-15/SEL/OPP/SEL-EXPLAIN/NOT/REV/OPS及A的完整恢复；本专项不添加功能阻塞其交付。先有可信数据和真实阶段回执，再签“全部”“实时”“已送达”。沿#994原报价修复；不覆盖其server/em及CI helper。
2. P1在原消费者上接C1、澄清C4/C6/C7与条件范围，复用C2/C3。D已有工作台/CAS方案沿原认领，不新开第二工作台。逐项先取得来源权利、时点合同、实际消费者和使用验收再立实现。
3. P2分环境效果、跨市场关联、用户任务效率与复杂自定义条件须独立样本/性能基线，保留研究；不得为功能数量拖延P0或承诺生产收益。

明确交接：G17相似引擎未接由C接入、RES-QUANT验证、D展示；G08资金持续覆盖/G09财务首次可知/G28跨市权利由DAT研究、C正式接入；G31来源注册不等授权由DAT/C保留证据边界；G32–33布局跨端沿D/C已认领合同；G40修订影响传播沿U44-07/ARC30-09由C统、DAT给版本证据、A反验。以上都是原任务深化，不声明别线已遗漏或新建重复issue。其余生产缺口沿原#168原ID。

## 验证、边界和恢复

- `node --test`定向运行fast-stock-watch-identity、research-workspace、research-knowledge-index、native-strategy-experiment-view、data-source-lineage五文件：48/48，0跳过，完整日志[existing-tests.tap](existing-tests.tap)。额外evolution-market-similarity：3/3，见[similarity-tests.tap](similarity-tests.tap)。这是为候选复用做一次必要合同验证，既有全量证据沿原记录继承，不重跑全套。
- `node docs/research/fayo-product-gap-20261211/candidate-probe.cjs`：7项离线边界通过。本地模型configured=false；未执行推理、真实数据回测、商业终端操作、生产负载或真机测试。
- 逐行source path存在/哈希已存matrix.json；不把链接/静态引用当运行消费率，未测使用率/真实效果/第三方性能。40方向均完成本轮源码锚定与裁决，尚未完成各自完整运行验收；Bloomberg/IBKR资料缺口与商业客户端实测均保留。
- 新增文件均在本研究目录，另更新HANDOFF当前指针。无业务/配置/接口/数据格式/依赖变化；无需服务发布或重启。回退只撤本研究提交及交接指针，不删历史/私有数据，不回退其他线。报告允许被后续更强证据更新，保留原SHA与失败请求。

## 收口接续（2026-12-11）

PR#998由草稿转正式审查，正常继承dev97bc7861；只保留本线研究目录与HANDOFF指针增量。原商业访问限制/免费源/成熟样本外阻不再反复探测。唯一融合消费者为RES-FUSION-01/#1000：直接读取本目录matrix.json和候选C1–C7，不复制盘点器、不再立同类研究。

G17执行任务归C：沿原GET evidence-workbench mode=similar及evidence-gaps的similarSamples，在原worker读取路径内复用shortline.similarCases；Q负责封存runId/证券/decisionAt/asOf/样本集映射，D复用原similarEvidence展示。接入条件为原授权通过、真实封存特征可对应、截止前样本与标签可核对、资源预算沿现有单槽；缺条件继续unknown，保留已有条件分组且不得改名冒五维结果。验收需同run/asOf/特征在既有shortline与工作台的neighbours/coverage/excursions一致；未来新闻/价格不改旧排名、缺可选维度不抬分、测试样本隔离、撤权/无档案不返回私有结果、不新增取数/发送/正式参数变更。本线已保全3项相似反证与可导入引擎/未知边界，可在C完成后按相同身份独立复核，当前不并发改core。

G32/33沿D的DES-B-LIVE-01.c与C配置合同：后端只校验有界展示元数据，不绑定当前11卡目录；D当前风险卡保护保留，未来组件不兼容不能自动覆写。G08/09/28沿DAT/#999给合法免费与时点证据；G40沿C的U44-07/ARC30-09给修订传播回执；缺外部证据则登记阻塞，不再加源/矩阵/候选。本线可独立修复的是自身永久探针的进度误判：已将“pending必须存在”的断言改为接线状态观察，并直接导入原引擎，防止他线完成业务接线后本工具反报失败。生产/真实效果未认证。
