# 原生产者迁移表

固定源码 cdcb7513d160a9df61a60ddfe729aa79be728d53；固定规则 2026-11-30.2（8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb，未发布）。

表中规则族是供规则所有者核对的候选映射，不是已经确认的 ruleId、fact assertion 或发送许可。精确逐条位置见 CALLSITES.md；完整调用表达式见 callsites.json。

## P01 外围与板块联动

**入口：** V6_BO/server.js:784；V6_BO/server.js:920

**候选规则/用途：** 候选 B01.07/B02.03/B02.06；A03 重要性不能由旧标题推定

**原门禁和证据：** refreshExtLink、sectorSurgeScan；recommendationSendOptions 冻结原推荐行，原来源/报价时点/量价与新闻复查，原组/板块冷却及 undo/modDay。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。若含当前参与建议需 strategy-review、risk-review；模型驱动还需 model-validation；A04 要九项事实全齐。

**迁移必须保留：** 冻结原外盘/板块/股票行及各自时点；合并后重绑最终正文；保留组冷却和明确失败退占位，未知不释放。

## P02 历史技术形态与持仓形态

**入口：** V6_BO/server.js:2801；V6_BO/server.js:3268；V6_BO/server.js:3294；V6_BO/server.js:7631；V6_BO/server.js:7634

**候选规则/用途：** 候选 B03/B04；用途须按真实正文判定 historical_research

**原门禁和证据：** pushZtPre、pushSteadyUp、pushTrendScan、scanWashDistributeAlerts；前3入口有 newsRecommendationSendOptions，持仓形态有原 researchEvidence 日期/来源。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。投资类历史研究仍需 strategy/risk-review；旧历史日期标签不等于本条审核。持仓须真实 owner/account 绑定。

**迁移必须保留：** 保留 tradeDate/receivedAt 和原历史用途；不得把重新排队时刻当历史可用时刻；无当前价格不得改为 execution_hint。

## P03 盘中合并器及上游

**入口：** V6_BO/server.js:5607；V6_BO/server.js:6756；V6_BO/server.js:10975；V6_BO/server.js:11034

**候选规则/用途：** 候选 B03/B04；A04 需单独完整条件

**原门禁和证据：** rebuildPool/tick→enqueueIntradayMsg/enqueueIntraday→flushIntraday；保留 signalRefs、推荐行、newsRows、undo/modDay。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。合并后的正文尚无完整审核、稳定合并事件身份、全部原证据关联。

**迁移必须保留：** 先稳定筛选和排序再生成 messageId/digest；保留每个入选原事件引用；被裁掉条目不能计入已发送；过期当前建议只能按原流程明确转历史并重新审核。

## P04 盘中候选及异动哨兵

**入口：** V6_BO/server.js:6831；V6_BO/server.js:8277；V6_BO/server.js:8468；V6_BO/server.js:13095；V6_BO/server.js:14080；V6_BO/server.js:14133；V6_BO/server.js:14178；V6_BO/server.js:14396；V6_BO/server.js:14440；V6_BO/server.js:18591；V6_BO/server.js:18745

**候选规则/用途：** 候选 B02/B03；A04 不得由强信号自动升格

**原门禁和证据：** tick、scanBigMoneyPush、scanSimilarPush、notifyAbnormalMoves、ztRushScan、sectorSurgeSentinel、surgeScan、washTrendScan、pushAuctionResonanceTop3、scanPrePush、computeBuZhang；绝大多数传 recommendationSendOptions；sectorSurgeSentinel 无 picks 时走空 options。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。当前建议需原 strategy/risk-review；同信号独立模型验证；A04 九项触发证明；不能把 signal journal.partial 改为 complete。

**迁移必须保留：** 逐 producer 注册，不按正文标题识别；原 signalId/triggerAt/quoteAt/price/strategyVersion 不变；最终再次执行原15秒/新闻/冲突/T+1等相关门禁。

## P05 封板池事实观察

**入口：** V6_BO/server.js:14044

**候选规则/用途：** 候选 B03.10；A01.05 必须另证市场级重要异常

**原门禁和证据：** ztSealPush 使用 factEvidence 的 tradeDate/source/observedAt，明确非当前可成交或买入指令。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。fact-broadcast 的 canBroadcast 不是 .2 verified fact；分类重要性/正文与事实绑定尚缺。

**迁移必须保留：** 播报封板池观察而非价格指令；不可借新报价更新时间；sourceKind 不得由媒体来源猜 official。

## P06 复盘潜力、一进二、连板及竞价候选

**入口：** V6_BO/server.js:17784；V6_BO/server.js:17992；V6_BO/server.js:18206；V6_BO/server.js:18322

**候选规则/用途：** 候选 B03；execution_hint 另需 A04 全条件

**原门禁和证据：** _computeReviewInner、pushYiEr、pushLianbanRelay 走 newsRecommendationSendOptions；pushYiErAuction 走原推荐行与报价复核。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。前3不能凭新闻无利空获得当前报价资格；策略/独立风险/模型验证和原发布用途缺失。

**迁移必须保留：** 分清 dated-stock-observation 与 intraday-recommendation；保持 sentDate/代码去重，但将仅入队/网关受理/收到状态分开。

## P07 模拟盘成交流水汇总

**入口：** V6_BO/server.js:10563；V6_BO/server.js:15777；V6_BO/server.js:15861

**候选规则/用途：** 需规则专项明确交易回执归类；不能强套股票机会

**原门禁和证据：** paperBuy/paperSell→pushPaperDigest，原账户服务持久记录；当前缓冲只存格式化字符串，sseEdit/private。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。缓冲缺持久原订单/成交eventId、accountId/epoch、原时点引用与批准 report TTL。

**迁移必须保留：** 从已提交的原账户事件形成只读 envelope；不重建成交、不写账户；保留金额私密与5分钟合并语义，不能把文本当成交权威。

## P08 学习与回验报告

**入口：** V6_BO/server.js:11797；V6_BO/server.js:11855；V6_BO/server.js:13905；V6_BO/server.js:20322

**候选规则/用途：** 候选 B04.03/B04.04/B04.07/B05.03

**原门禁和证据：** pushLearnReport、pushOutcomesReport、learnMissedSeals、定时 buildLearnReport；原样本/归档统计和日闭锁。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。研究型 B04 仍需 strategy/risk-review；摘要 sourceAt/集合版本与批准 report TTL/时窗缺；训练评分不是 model-validation。

**迁移必须保留：** 只统计真实成熟样本和原失败记录；不宣称胜率认证、正式模型升级或收益；保留样本截止与逐条证据引用。

## P09 投资助理定时报表

**入口：** V6_BO/server.js:12081

**候选规则/用途：** B01/B05 等需根据实际内容逐规则分类

**原门禁和证据：** investmentAssistantRuntime、settings revision/authority epoch、schedule、report冻结、私密grant、append-only dispatch index、final recheck已存在。

**缺少的审核/绑定：** 生产 buildRuleInput/resolveEvidence/timingPolicies 尚未注入；市场/学习/手工持仓 aggregate原时点缺失明确为null；均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。

**迁移必须保留：** 直接复用已存在 newsDecisionAllowsItem，不加重复新闻层；新适配必须持有后台原事实引用与当前身份；H01只挡最终活动预留延续。

## P10 条件计划及风险工作台

**入口：** V6_BO/server.js:12355；V6_BO/src/server/decision-evidence-runtime.js:85；V6_BO/src/server/risk-workbench-runtime.js:318

**候选规则/用途：** 候选 A05；账户/账本一致性需 A08.04 精确归属

**原门禁和证据：** decision-evidence-runtime→riskWorkbenchRuntime.sendPlanAlert→dispatch→pushAll；原观察持久化后通知、原风险lifecycle/reservation、同accountEpoch、beforeSend重读账本/报价/计划状态。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。非投资建议 risk_alert 可按规则免strategy/risk-review，但仍缺 verified触发映射、准确user/account/system绑定及已批准risk TTL；entry机会不享该豁免。

**迁移必须保留：** 不丢独立风险否决、unknown保留、恢复确认、reopened/previousEventVersion、原entryEventId/T+1；双ledger不得互相伪造占位已失败。

## P11 通用定时盘面摘要

**入口：** V6_BO/server.js:15023

**候选规则/用途：** 候选 B01/B02/B03

**原门禁和证据：** pushDigest→原 buildDigest；原窗口/日闭锁与私密推送。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。aggregate输入版本/原观测时点；投资审核、report TTL与schedule合同。

**迁移必须保留：** 最终摘要先冻结再审核；每个段落可追溯原输入，无法证明聚合原时点就保留unknown。

## P12 当前快讯关联股票

**入口：** V6_BO/server.js:16620

**候选规则/用途：** 候选 B03.07/news_digest；A02官方/重大事件不自动成立

**原门禁和证据：** refreshNews；newsDecisionAllowsItem对当前journal revision/撤回/内容校验，个人范围beforeSend，真实news eventHash信号引用。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。原journal SOURCE_NOT_INDEPENDENTLY_VERIFIED/SUMMARY_ONLY；新闻原publishedAt与批准news_digest TTL；A02相关条款需官方原文。

**迁移必须保留：** 沿用 journal，不把关键词正负面改成核实结论；撤回/修订立即拒旧稿，订阅撤销立即失效；更正需关联原message。

## P13 收盘复盘自动、启动补发与手动

**入口：** V6_BO/server.js:19177；V6_BO/server.js:19219；V6_BO/server.js:20120；V6_BO/server.js:22766

**候选规则/用途：** 候选 B01.04

**原门禁和证据：** init收盘timer、_reviewStartupCheck、_healthHealReview、/api/review-digest；reviewBusy、sentToday、数据日期与原复盘结果。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。投资审核、汇总源版本/原时点、report TTL与显式schedule；请求手动补发不代表放宽旧事件期限。

**迁移必须保留：** busy/持久闭锁保持；补发使用原版本和有效窗口，过期不集中补推；重算只能形成真实新版本并说明实质变化。

## P14 次日计划自动与自愈

**入口：** V6_BO/server.js:19311；V6_BO/server.js:19347；V6_BO/server.js:20135

**候选规则/用途：** 候选 B01.05

**原门禁和证据：** _nextPlanStartupCheck、定时器、_healthHealNextPlan；nextPlanBusy、news options和日闭锁。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。正文绑定策略/风险审查、report TTL、时窗与前后交易日身份。

**迁移必须保留：** 交易日历未知拒；保持原次日而不是排队日；不把当日旧quote包装成次日执行建议。

## P15 竞价预案、定稿与手动重发

**入口：** V6_BO/server.js:19664；V6_BO/server.js:19753；V6_BO/server.js:19763；V6_BO/server.js:22820；V6_BO/server.js:22858

**候选规则/用途：** 候选 B01.02/B03；即时机会单独A04

**原门禁和证据：** init竞价timer、/api/auction相关手动入口；auctionSendOptions冻结原auction行；历史手动路径明确historical=true。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。策略/风险/模型审查与原auction快照身份；report TTL/窗口；即时提示需原15秒行情。

**迁移必须保留：** 9:25/9:30窗口和竞价阶段保留；重拉快照不能替代已冻结原触发；迟到不装作盘中机会。

## P16 发布流程及发布后复核

**入口：** V6_BO/server.js:19819；V6_BO/server.js:19823；V6_BO/server.js:19862；V6_BO/server.js:19897；V6_BO/server.js:19916；V6_BO/server.js:19945；V6_BO/server.js:19961；V6_BO/server.js:19994；V6_BO/server.js:21842；V6_BO/server.js:21847；V6_BO/server.js:21916；V6_BO/_release_publish.js:183；V6_BO/_release_publish.js:234；V6_BO/_post_publish_check.js:110；V6_BO/_post_publish_check.js:118；V6_BO/_post_publish_check.js:126

**候选规则/用途：** 候选 A08.08/故障恢复A08.09；普通版本B05.05

**原门禁和证据：** release指令/熔断、rpub.publish callback、runPostPublishCheck；原指令状态/版本/联检/线上读回结果；仅结论外发。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。systemId/user归属、原指令版本和observedAt、重要影响及已恢复证明；system/report TTL。

**迁移必须保留：** 流程中间态仍留面板；真实部署回执不等于CI通过；保留唯一本地执行者与发布权限，通知迁移不执行发布。

## P17 晚间、周末、假期新闻汇总

**入口：** V6_BO/server.js:20048；V6_BO/server.js:20076；V6_BO/server.js:20245；V6_BO/server.js:21998；V6_BO/server.js:22037

**候选规则/用途：** 候选 B01.07/B03.07，news_digest

**原门禁和证据：** pushWecom=pushAll；自动日报/周末/假期与/api/news-digest；原快讯档案及日期筛选；休市仍可研究。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。每条新闻current revision/原publishedAt，完整source review、news_digest TTL、schedule；历史档案不自动成为当前新闻。

**迁移必须保留：** 保留原新闻范围及真正发布时间；周末汇总不借周一clock重获新鲜度；原未知/撤回条目不得漏审。

## P18 健康告警、开盘自检及业务失败通知

**入口：** V6_BO/server.js:20105；V6_BO/server.js:20274；V6_BO/server.js:22781；V6_BO/server.js:22826

**候选规则/用途：** 候选 A08/B05；自检是主动诊断而非风险事实

**原门禁和证据：** _healthAlert、开盘timer、手动复盘/竞价失败；原task outcome、bootAt和持久push log；原诊断文本。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。长期中断/严重故障的明确阈值与已批准timing；systemId/user范围及事件lifecycle；本进程记录不能证明全系统离线。

**迁移必须保留：** 缺数据不当恢复；每日一次不能冒充事件版本；fullSystemOffline必须独立监控capability，不能自身发起认证。

## P19 源码包状态发送

**入口：** V6_BO/server.js:20702

**候选规则/用途：** 候选 B05.05/A08.08，需按原事实分类

**原门禁和证据：** srcPkgShip直接feishuProbe；共享scheduler、配置revision/authority epoch；原源码包/版本结果。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。缺原producer envelope、审批/时效与dispatch ledger；不能因为是probe函数就当已审核。

**迁移必须保留：** 源包处理与发送分开；保留私密及原请求owner，过期后不发旧状态；不新增发布者。

## P20 密码修改结果通知

**入口：** V6_BO/server.js:21364

**候选规则/用途：** 候选 A07.06/security_notice

**原门禁和证据：** sendPwdCard；原口令变更成功路径后只发结果，不发密码；共享scheduler和主实例/配置复核。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。结果eventId/version、当前用户/通道owner、原提交时点及security TTL；不是account_otp。

**迁移必须保留：** 正文不含凭据；可使用真实变更回执作为事实来源，不复用OTP明文或豁免whole-source-review。

## P21 通道设置自检与新旧通道探针

**入口：** V6_BO/server.js:21538；V6_BO/server.js:21713；V6_BO/server.js:21742

**候选规则/用途：** 主动诊断；A07.07仅在真实通道变更已提交时

**原门禁和证据：** handleFeishuSettings/probe与原/API体检；本人editor/token/目标通道check、shared scheduler、revision/epoch终检。

**缺少的审核/绑定：** 探针成功只能证明该网关响应；不得据此生成其他producer fact或receiver-confirmed。应有专属request-bound诊断合同，而非普通库存信号。

**迁移必须保留：** 保留主动请求/选定目标绑定；安全结果与设为生效通道分开；新增目标不写配置，回执未知不自动改收件人。

## P22 用户自定义通知

**入口：** V6_BO/server.js:21773

**候选规则/用途：** 需单独正式用途/规则；不能从自填title获得A/P0

**原门禁和证据：** /api/push-note，requireEditor，正文/标题限长，manual/force参数；pushAll默认private。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。前端正文不具备可信fact/review/owner证据；manual/force不授予独立审核或P0豁免。

**迁移必须保留：** 把人工请求作为原request事实，正文另审；不允许客户端注入ruleIds、approved、sourcePolicy、TTL或用户归属。

## P23 盘中模拟与发送链路自检

**入口：** V6_BO/server.js:22101；V6_BO/server.js:22141

**候选规则/用途：** 专属diagnosticOnly；不得进入真实A/B事实

**原门禁和证据：** /api/scan-now显式dry/simulate及代码000000自检标识；原开发者权限。

**缺少的审核/绑定：** 测试载荷不能进入生产resolveEvidence；链路演示无法作为策略、数据源或手机送达证明。

**迁移必须保留：** 诊断独立purpose/身份/日志标签；保留现有明确模拟说明；真实规则结果不能被测试fixture替代。

## P24 只读设备申请与放行

**入口：** V6_BO/server.js:23235；V6_BO/server.js:23317

**候选规则/用途：** 候选 A07.04/A07.05/security_notice

**原门禁和证据：** _viewGate申请与放行route；原pending/device记录、editor动作和私密发送。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。冻结本次请求/批准记录id、actor/user、原时点、原配置revision；security TTL。

**迁移必须保留：** 以原存活pending/明确批准回执核验，撤销或替换不得复活；不披露额外私人信息到公共/SSE只读连接。

## P25 登录设备授权码（root正在修）

**入口：** V6_BO/server.js:23628

**候选规则/用途：** 请求安全专用流程；A07验证码子类须按实际operation定义

**原门禁和证据：** checkpoint /api/auth/code将AUTH_CODES中的6位码经pushAll普通队列；原exp/兑换表可同步核验。

**缺少的审核/绑定：** 当前普通队列缺本次challenge存活/原expiresAt绑定；本轮root正迁到原pushVerifyCode，不计为已完成。

**迁移必须保留：** 保留原AUTH_CODES对象身份/请求身份/exp；兑换、换码、撤权、过期、ABA全部拒；不经普通配额/静默，不把结果未知变失败重试。

## P26 手工持仓清空、监控与巡检

**入口：** V6_BO/holdings.js:500；V6_BO/holdings.js:1104；V6_BO/holdings.js:1119

**候选规则/用途：** 候选 A07.08/B03/A05；涉及加仓必须按execution_hint核验

**原门禁和证据：** holdings.clearAll/watch/checkNow；手工申报持仓，原行情/资金/新闻门禁、mute、quiet及private。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。手工持仓不是券商认证；清空动作与风险观察分用途；owner/account绑定、精确来源/独立投资审核或risk TTL缺。

**迁移必须保留：** 保留用户静音、盯盘去重、私密金额、stop/target实际配置；原acts.canNotify=false不得升格。

## P27 本机CLI风险通知

**入口：** V6_BO/scripts/private-risk-notify.js:23

**候选规则/用途：** 独立原手工风险观察，未纳入统一规则发送

**原门禁和证据：** scripts/private-risk-notify.run→sendPrivateRiskSummary；仅--send且CONSENT=YES，原15s、私有receipt lock、pending-unknown、每日/冷却；独立fetch。

**缺少的审核/绑定：** 均缺 .2 本条正文/用途/版本/用户绑定的完整 source-review；不能把 old gate.ok 视为 passed。独立进程无法复用当前内存scheduler/主实例代次；手工持仓观察未经独立认证；统一身份/规则/时效/ledger接线缺。

**迁移必须保留：** 必须决定保留显式隔离工具或经唯一主server授权提交；不能以模块级单例声称跨进程同机器人限流；不自动启用/更改env。

## P28 浏览器WebPush研究提醒

**入口：** V6_BO/src/research/shortline/web-notices.mjs:181

**候选规则/用途：** 不同transport/purpose：每日研究提醒；非飞书发送成功

**原门禁和证据：** tickWebNotices；原book/device订阅、primary/shared lease、dailyReviewTime、pending.token、网关HTTP状态，发送empty push。

**缺少的审核/绑定：** 当前未消费 .2 catalog；需决定规则范围并正式保留独立订阅与空push合同；浏览器网关成功不证明设备读到。

**迁移必须保留：** 不换成飞书、不丢撤销订阅/token/重试合同；若迁统一策略只共享审核和身份，实际transport/receipt仍分开。

## T01 普通传输公共边界（非额外producer）

**入口：** V6_BO/server.js:10428；V6_BO/server.js:10519；V6_BO/server.js:10527

**候选规则/用途：** transport，不从payload声明取得规则许可

**原门禁和证据：** pushAll→private/public Feishu及显式public时QQ邮件；普通额度/静默、私密无public fallback、多通道回执共同决定释放。

**缺少的审核/绑定：** 当前只有assistantEvent专用grant消费统一审核；其他producer仍走原门禁。全部迁移前不能宣称统一接通。

**迁移必须保留：** 消息队列、通道网关、device receipt分别记录；unknown保持占位；public额外授权不能从private=false推定。

## T02 共享原始飞书发送边界（非额外producer）

**入口：** V6_BO/server.js:10688；V6_BO/server.js:10771；V6_BO/server.js:21332

**候选规则/用途：** transport scheduler / private queue / security queue

**原门禁和证据：** feishuProbe、_fsPrivateQueue sender、feishuSecurityQueue sender→feishuProbeSend；均由同进程机器人key共享出站间隔。

**缺少的审核/绑定：** 共享slot只管容量，不批准正文或触发事实；CLI独立进程不在此共享范围。

**迁移必须保留：** 不得让任意新caller直接调用raw sender；安全挑战独立排队并复查同一lease；P0来自审核或原安全流程，非字符串标签。
