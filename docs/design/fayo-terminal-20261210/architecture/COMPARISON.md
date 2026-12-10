# 开源金融终端：源码架构与20维差距

本线任务复用 PR986 的 OSS 认领，要求索引见原《唯一统一总任务大纲》CHAT-D986-R09—12 / D01—22。此为源码级对照及前端改造，不是对第三方部署、性能、投资效果或FAYO生产闭环的认证。具体commit、53个原始文件散列及永久链接见 [SOURCES.md](SOURCES.md)。没有抄入第三方源码或执行安装脚本。

## 十个项目的实际调用链

|项目 / 本次根许可|实际阅读的模块与调用|值得吸收及代价/限制|
|---|---|---|
|OpenBB / Apache-2.0|Router.command登记→FastAPI/OpenAPI→utils/widgets.py build_json按端点/供应商参数生widget→merge_widgets.py恢复相对endpoint/wsEndpoint/options路径；实际读取其合并回归|能力/参数/展示分离。不能把Workspace商业服务当作整个平台免费版；数据许可仍逐供应商核对|
|FinceptTerminal / AGPL-3.0|DashboardScreen中symbol_activated→EventBus.publish(nav.open_symbol)；hub_resubscribe_ticker按证券topic订阅值和错误→缓存重建ticker；DataHub提供owner解绑与topic状态；WidgetRegistry稳定type_id→工厂|布局只存type_id与尺寸，视图退订不能停业务生产者。AGPL义务须单独评估，本批只吸收思想；Qt组件不直接移植|
|daily_stock_analysis / MIT|StockAnalysisPipeline.analyze_stock取得资料/趋势→analyzer.analyze；run逐future记录成功/失败，成功且single_stock_notify才单股通知；results送_send_notifications；NotificationService区分ChannelAttemptResult/DispatchResult|独立逐股结果与分通道回执、失败不混入成功摘要。LLM和若干数据/搜索源可能付费，不能据“开源”认定零费用全链|
|TradingAgents / Apache-2.0|本次实际main已为TypeScript：src/engine/engine.ts管理session/event；contracts/events.ts为版本化JSON事件；data/router.ts按能力/错误类别尝试下一provider，no_data/invalid终止而不是无限换源；instrument-key.ts保留证券键|不照搬旧Python/LangGraph印象。吸收事件版本、来源回退原因与终止类别；模型/托管研究key可能收费，不启用|
|Qlib / MIT|BaseProvider.features→DatasetD.dataset，calendar/instruments按时域；TopkDropoutStrategy.generate_trade_decision用shift=1的信号窗口并按可交易性筛选；QlibRecorder记录实验、对象和指标|因子版本、实验与执行区隔，时点可用性。其signal_strategy注释明示多列信号仅取第一列，不把该处当多策略共振实现|
|VeighNa/vn.py / MIT|Gateway.on_tick→on_event→EventEngine.put→队列_process→按类型handler；MainEngine注册gateway/engine；OmsEngine以vt_symbol维护tick/contract缓存并注册事件|统一证券身份与单次分发值得复用。网关连接/交易权限需单独授权；本项目不引入实盘或重复事件服务|
|NautilusTrader / LGPL-3.0|Rust common/msgbus/core.rs区分typed与Any发布通道并告诫混用不投递；data/engine注册commands/process/response端点；cache/clock/client路由与订阅registry分离|带类型的事件与唯一引用身份、明确订阅生命周期。引入大型Rust交易内核与本项目不匹配；不移植执行权限|
|Freqtrade / GPL-3.0|FreqtradeBot.process刷新市场/持仓/白名单→DataProvider.refresh→strategy.analyze→先退出持仓再入场→RPC队列；DataProvider按pair/timeframe/candle_type缓存；RPCManager每handler worker避免慢端点阻塞|监控/通知不阻塞分析、已持仓优先、积压治理。主要是加密交易，不照搬A股日历/T+1/策略参数；GPL组合义务另审|
|QuantConnect LEAN / Apache-2.0|Engine注入datafeed/provider/result handler；AlgorithmManager把timeSlice同步交付OnData与OnFrameworkData，处理security changes/交易/结果同步事件；QCAlgorithm暴露订阅与事件|一致时间切片与universe变更传播、结果端分离。QuantConnect云/数据市场不等于免费，A股适配和授权另验|
|Backtrader / GPL-3.0-or-later|Cerebro.run/runstrategies→_runnext按timeframe/compression排序data→next到达→strategy._next；先处理store通知与停止事件|可重复时序、feed/strategy/broker隔离。回测引擎不是现成A股实时终端，不引入第二套回测/账户|

读取边界：未启动上述十套完整应用，未进行商业许可法律认证；根许可证已核实，依赖/服务/数据/子目录或商标仍需具体引入时复核。曾请求的InvestAPI仓库404，不纳入有效对标。取到源码不等于其任意功能全部验证。

## 20维功能差距矩阵

“具备”只指定位到现有代码；“可用”按本线可取得证据限定。全部业务运行级改进归主执行线，UI实现归产品设计；跨域故障修复不得在两线重复修改。

|ID / 能力|他方实际实现|FAYO已有 / 本线可用证据|当前不足与重复性|值得吸收 / 合法免费路径|实际方案、责任与价值|
|---|---|---|---|---|---|
|01 采集与底座|Qlib Provider、OpenBB router|原data-source注册、market-data-center、source-ledger已有；持续覆盖未验|已有122渠道旧登记，不能重建另一个采集器；登记≠授权/有效/消费|是；复用原中心与字段合同，无需移植引擎|主线继承原来源台账核对真实资产→消费者，避免重复采集|
|02 订阅/事件|vn.py EventEngine、Nautilus typed msgbus|client.js SSE/快照poller与onState域过滤已有|浏览器刷新不是行情源订阅或重算证明|是；沿原SSE和版本门禁|主线以原事件身份串计算链；前端统一selection revision，防迟到响应|
|03 切源/缓存/恢复|TradingAgents router错误分类、Fincept DataHub|原quote来源/TTL/备用门禁已有，主线#978/#985在途成果继承|不能把空结果与连接失败混为一类；不能覆盖另线修复|是；原provider合同上区分失败原因|主线继续原路径；UI保留真实缺口及缓存原日，不强刷伪实时|
|04 板块/资金/个股|Fincept证券事件；Qlib按instruments/fields取数|decision-sector-context、opportunity-stock相对图已存在|完整全证券跨卡片仍待；资金口径不得借用报价时点|是；复用现有readers|统一证券/日域作为展示上下文，资金与价量保持各自证据|
|05 多策略共振|Qlib此处单列signal；不能假称原生共振|原decisionResonance含策略名单/共用报价组，前批已回归|共用价格/高度相关策略非独立票数|是；本系统原合同优先|不新增共振算法；UI并列来源组/支持反对未知|
|06 自动扫描/信号|daily按future结果；Freqtrade白名单→analyze|原扫描、decision-center、后台worker已有|本线无真实沪深北全名册逐策略覆盖回执|是；用原扫描audit而非新增全市场任务|主线输出应扫/实扫/有效/排除/漏扫/候选/正式及耗时|
|07 策略→图/卡|OpenBB widgets从schema生成|原decision-view/mini reader、原股票研究图已有|首批改善仅原卡；新自由工作台暂为隔离预览|是；新增小型原生原语|新registry静态模块可独立重建，布局不含取数/调度|
|08 个股双向联动|Fincept nav.open_symbol|原chooseDecision/linkedDecisionPanel已联动部分板块/计划|不应重建第二个业务选择器；全域范围仍需兼容|是；适配原ctx而非另采数据|新UI context仅定义展示选择；正式接线待方向确认|
|09 实时→飞书|daily分通道attempt/dispatch；Freqtrade非阻塞RPC|原中央发送、私密/公共回执与#985修复已有|实际手机送达/0/422完整闭环未由本线验收|是；本线不新增sender|主线唯一处理发送/去重/期限；UI区分受理与设备送达|
|10 自选/观察追踪|Freqtrade active whitelist/持仓；LEAN securities changes|opportunity-watch、原观察池/冻结身份存在|用户观察与正式推荐不是同义|是；沿原池身份|主线定义退出原原因；UI保留观察与正式信号标签|
|11 风险/失效|Freqtrade退出优先；Nautilus消息端分离|risk-workbench/readiness与有效期原门禁存在|“未返回”不能当无风险；必须逐信号过期|是；现有生命周期优先|UI固定风险卡、清除迟到上下文；主线发原失效通知|
|12 归档/复盘|Qlib Recorder、LEAN results|原daily-pick-review/历史研究/窗口已存在|生产T+1/3/5/10/20成熟链需真实周期回执|是；不重建第二套归档|主线冻结信号ID/成本/成熟日；UI按原日/期限读出|
|13 因子/评分/排名|Qlib signal/experiment|原策略/因子模型及排名存在，后台共享模型已迁core|模型存在/回归通过不等于样本外有效|是；复用原研究工具|主线保留版本、样本与模型尺度；UI不把分数显示成概率|
|14 研究与正式隔离|Qlib实验与策略；TradingAgents数据/计算/控制事件分类|原shadow、批准模型和权限门禁存在|前端选择/布局不得成为晋级入口|是；原审批准入|新layout白名单只保存展示元数据；不增加后台权限|
|15 多窗/自由布局|Fincept WidgetRegistry/type_id；OpenBB widgets|本轮新workbench-layout/editor，12截图/交互检查通过|仅预览，本机保存非跨端同步；正式迁移待方向确认|是；原生Pointer+CSS grid，无新依赖|拖拽/尺寸菜单/键盘/替换/重建/保存/恢复，风险保留|
|16 点击同步卡片|Fincept symbol_activated→EventBus|原部分联动+本轮八卡共享证券/范围已测|空态同步不等于已接通资金/通知/历史数据|是；复用原上下文适配|只转选择；后台快照不匹配或晚到必须拒绝，不重贴旧数据|
|17 统一身份/范围/筛选|vn.py vt_symbol、Nautilus InstrumentId、Qlib时间域|原code/day/quoteAt存在；新market+code+from/to+filter/revision已测|现有接口部分仅6位code，交易所需权威名册确认|是；清晰typed contract思想|不前端猜交易所；主线保持证券主键，UI保留范围代次|
|18 双端配置/一致性|本次未验证竞品跨设备同步|原云端配置/权限客户端；本轮响应式与分方向本机布局已测|浏览器存储不能冒充账户配置或跨设备同步|是；原配置CAS接口|主线/配置责任方确认字段合同后再接；现阶段明示本机|
|19 健康/主动故障|Fincept错误topic；Freqtrade RPC队列|原systemReadiness进程trace及主线健康告警已有|未完成真实长期故障→报警→恢复→复验|是；原健康摘要为唯一源|本线不新增timer/重启；UI分别展示成功/缺失/失败/待验|
|20 后台独立/UI可换|LEAN handler注入、vn.py engine、OpenBB接口|原后台工作器不靠网页；本批新modules零业务网络调用|前端自由布局能力还未迁入正式路由|是；静态renderer allowlist+原API|关闭/删除/重建卡片不删除后台任务；统一发布主体最终部署|

## 主动补充：低复杂度但有价值的差距

- 取消/重入与迟到结果：TradingAgents源回退尊重AbortSignal，Nautilus弱引用避免已销毁消费者。本轮新增context revision与dispose，布局重建解绑旧订阅，不因前端操作多发请求。
- 错误分类：no_data/invalid与unavailable/quota不可混同。沿原依赖门禁区分“合法零”与“未完成”，不把所有未知变硬阻断。
- 排序/布局的可恢复性：固定risk、静态模块白名单、严格尺寸枚举、版本错误回默认；storage拒绝仍可用；恢复确认保留取消。不能导入任意脚本/URL。
- 精确研究版本：本次TradingAgents和Nautilus目录/语言与旧印象不同；必须依据实际文件而非套用过去架构图。
- 数据/模型成本：许可证开放不授予数据商用权，不代表LLM推理免费；本轮没有接第三方服务、安装依赖或启用付费key。

不新增第二个事件后台、第二套行情、第二套回测/账户、第二个推送器或第二个统一任务台账。
