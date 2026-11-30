# 绯曜 FAYO · 第二份36项分轴交接

日期：2026-11-30（北京时间）。原编号与名称逐项取自恢复目录的36项表，历史表不修改，不新增任务数量。

本表分别记录工程、规则接入、生产和设备。**组件范围已验只表示表中列明的隔离工程证据；36项均尚未完成完整业务及现场签收。** 不把各轴合成完成百分比。

## 版本与验证口径

- 当前基于 `28abdbbc`：前版六原工作流成功，PR/push各9961/9961，双套完整浏览器通过，见 `REMOTE_FOURTH_RUN.json`。这些只属于上一版。
- 本轮冻结全量 **10064项：10060通过、0失败、0取消、4条件跳过**，源码指纹前后相同，见 `VALIDATION.json`。首次全量1个旧VM依赖失败及修复45/45单列，不删除失败证据。静态、完整后台与禁网启动已通过。
- 本轮精确提交原完整CI/UI待PR #641回执；原36项完整业务和现场签收没有因此自动变绿。用户当前手机可收为用户明确报告，本轮单次测试尚未发出。
- 第一份仍固定 `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb / 2026-11-30.2`；不修改规则定义，不绕过H01活动预留合同。

## 本轮实际生产者工程续接

P03 盘中、P12 即时新闻和 P07 模拟账户成交通知已接原实际入口，消费保存的设置并在发送前复查原事实。共用结构化股票入口已接原 `pushAll`，完成原回调后的同一报价／新闻复查，最终定向 **282/282 = 32 新增 + 250 原关联**、独立组合 **2/2**；P06 name-only 主行没有正文代码时，持仓／自选／行业模式整条拒发。原 99 个具名调用点只是静态清单，不等于全部迁移。

各阶段计数、原始证据、四处标签与回退影响见 [PRODUCER_PATHS.md](PRODUCER_PATHS.md)。P03 历史 202/202 和最新 25/25、P12 143/143、paper 新增 12 与关联 51/51 分开登记；共用股票早期 280/280 保留为阶段记录，最终 282/282 与独立 2/2 分开登记，不相加为全项目回归。最终全量及精确提交 CI/UI 由总管另登，28ab 六绿仅为历史检查点。

此前归档／授权码阶段的9961项9957过、0败/取消、4条件跳过保留为历史记录；已接的跨日捕获只限五类定时报告，更早历史与其他producer仍未知，详见 [FOLLOWUP.md](FOLLOWUP.md)。

## 36项状态

| 编号 | 原验收项 | 工程证据与剩余范围 | 规则接入 | 生产与设备 |
|---|---|---|---|---|
| 01 | 三类推送范围及审核标准 | **局部工程**。目录适配保留A/B/C范围、P0—P3优先级及规则版本；缺规则或可信输入不派发。 待：正式事实/审核解析器与当前合法预留合同未接通。 证据：catalog；ledger。 | **接口阻断**。H01尚未解除；buildRuleInput、resolveEvidence、timingPolicies及完整历史待真实接入。 | **生产待验**：正式实例采用的规则版本及完整准入链待验。 **设备待验**：实际通知内容与允许/拒绝原因待现场核对。 |
| 02 | 四级优先级 | **组件范围已验**。P0—P3、同级FIFO、有界队列及一次性P0普通额度/免打扰豁免已有隔离验证；伪造优先级、force、manual不能授予豁免。 待：精确最终候选复验另记；真实规则批准仍待接。 证据：priority；authority；transport。 | **待验**。H03工程接线已验；H01和可信审批未完成，不能宣称真实P0已联通。 | **生产待验**：正式主实例的排序、原权限与共享平台间隔待运行验收。 **设备待验**：真实P0与普通通知接收次序待验。 |
| 03 | 高质量个股机会准入 | **局部工程**。原报价时点、封存条件和正文证据保护保留；P03实际封存原signalId/triggerAt/quoteAt/strategyVersion，缺失保持未知。重要机会模式缺真实一级依据时拒绝，不由高分或偏好生成批准。 待：全部正式候选、可信目录审批及真实高质量机会样本待联调；本轮偏好收窄不构成规则准入。 证据：message；catalog；producerIntraday；producerStock。 | **待验**。机会事实、原策略批准和规则目录须绑定同一事件/版本；H01仍阻断。 | **生产待验**：真实来源与原风险决策到发送链待验。 **设备待验**：实际机会提醒依据与时效待验。 |
| 04 | 重大市场事件 | **局部工程**。六中心已有市场只读投影，原生产者保留。 待：重大事件生产者到统一规则事实及台账的完整接线未证实。 证据：message；recovery。 | **待验**。重大事件可信记录、时效政策与准入判断待接。 | **生产待验**：真实重大事件运行链待验。 **设备待验**：实际重大事件消息接收待验。 |
| 05 | 板块重要变化 | **局部工程**。原板块资料保留，展示区分资金估算与成交代理。 待：重要变化的真实事实链及统一消息接线待验。 证据：message；recovery。 | **待验**。板块重要变化的可信证据和正式规则准入待接。 | **生产待验**：真实板块事件到发送链待验。 **设备待验**：实际板块提醒接收及依据待验。 |
| 06 | 持仓重大风险 | **局部工程**。保留原独立风险私密通道；当前持仓/自选范围重读和用户/账户漂移阻断已有隔离证据。 待：正式账户风险生产者的全链联调待验。 证据：legacyNewsRisk；runtime；ledger；authority。 | **待验**。真实账户归属、风险审批及H01预留续接合同待接。 | **生产待验**：正式账户、权限与唯一实例的风险发送链待验。 **设备待验**：真实持仓风险通知接收待验。 |
| 07 | 原判断失效提醒 | **局部工程**。P12实际refreshNews固定正文入选的原新闻版本，入队和每次发送复核修订/撤回；P03复查当前设置/名单；P07原成交通知绑定账户代次与原事件，账户重置或原事件变化阻断旧通知。共用股票入口在原回调后再次复核同一原报价/新闻，回调造成的失效也阻断。 待：全类原判断失效、更正与恢复消息链仍待；本轮只是阻断不再成立的原消息。 证据：runtime；ledger；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。更正/恢复阶段与原消息事实、版本及完整历史待统一。 | **生产待验**：真实修订和失效事件的完整发送链待验。 **设备待验**：更正/失效消息实际接收待验。 |
| 08 | 低价值信息拦截 | **局部工程**。原机会分级与低置信度关闭保留；P03/P12/P07实际消费保存的分类和模式，缺真实一级机会依据不放行important-opportunities，不改消息类型绕过模式。共用股票三类原结构化路径的同类限制已通过最终282/282定向关联及独立组合2/2。 待：正式规则目录的完整低价值判断及全生产者覆盖未完成。 证据：message；preferences；catalog；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。真实内容证据与A/B/C准入需由第一份规则统一判定。 | **生产待验**：正式事件的允许/拒绝记录待验。 **设备待验**：接收到的消息与用户偏好一致性待验。 |
| 09 | 不真实信息拦截 | **局部工程**。缺来源、缺时点和伪造证据仍不产生有效机会；P03不可变封存原行、P12重查原journal入选版本、P07重查原账户已提交成交。来源完整性检查不等于独立来源审核批准。共用股票复用冻结的原已验证行，不以当前查找或偏好补足缺失的原行业、机会等级或审核。 待：真实源审查、可信解析器和全部生产者的正式证据接入仍待。 证据：message；catalog；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。正式resolveEvidence不得用隔离证据、前端标签或缺失审核代替。 | **生产待验**：真实来源完整性与拒绝链待验。 **设备待验**：实际消息的证据可追溯性待验。 |
| 10 | 过期行情拦截 | **局部工程**。原15秒报价、摘要/验证码期限和等待后复核保留；P03沿用原报价/新闻否决，P12检查原新闻时点，P07显示原成交时间且不以发送时间续期。共用股票在原回调后重用同一报价/新闻复查；两个时序反例修前0/2，修后纳入282/282，独立组合2/2。 待：批准timingPolicies与全类消息原期限仍待；新候选精确全量和现场另验。 证据：message；runtime；authority；transport；security；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。批准的timingPolicies与原事实时点待接；不能重写接收时间续期。 | **生产待验**：正式行情及消息原期限在排队/重试链待验。 **设备待验**：到期消息不再抵达的实际场景待验。 |
| 11 | 数据冲突拦截 | **局部工程**。原价格、来源、时点冲突与台账身份/序号矛盾保护保留；P12正文绑定实际入选新闻版本，P07对账户代次和原成交完整引用复核，修订、删除或重置后阻断旧通知。共用股票保持原行与正文范围绑定，原回调后的新闻变更仍由同一原门禁否决。 待：全类真实来源冲突及全部生产者覆盖待验。 证据：message；ledger；catalog；producerNews；producerPaper；producerStock。 | **待验**。可信来源/审核记录及跨日完整历史尚未接通。 | **生产待验**：正式冲突数据的阻断与状态留存待验。 **设备待验**：冲突消息不误推的实际场景待验。 |
| 12 | 重复消息去重 | **组件范围已验**。五报告跨日捕获已接原pushgov写者，原关联83/83保留；P03实际组合证明撤权释放原未出网占位、未知结果仍保留，强信号替换不丢已保存设置约束；P12/P07复用原去重与合并，不增加未知重放。独立共用股票公共unknown反例证明一次网关、无重试，消息额度及原股票/模块占位均保留。 待：更早历史未知；本轮封存为进程内，不新增持久账本，全部生产者完整归属历史和H01仍待。 证据：ledger；persistence；runtime；capture；producerIntraday；producerNews；producerPaper；producerStock。 | **接口阻断**。固定规则仍把自身合法queued预留判重复；未过滤自身历史、伪造拒绝或提升事件版本绕过。 | **生产待验**：正式卷和唯一实例上的跨日/重启去重待验。 **设备待验**：用户实际接收不重复待验。 |
| 13 | 多策略候选合并 | **局部工程**。原四套策略保留；P03在原合并器先筛选再排序取最多4个信号，来源引用与最终入选一致，补持续大单流入原正文分组；预拼多股正文不能安全重排时整段拒绝。P12只绑定实际入选最多8条原新闻。 待：全部正式候选到统一事实、目录裁决和完整台账的合并链仍未完成。 证据：message；recovery；producerIntraday；producerNews。 | **待验**。合并后的同一事件、正文、来源和风险审核待真实规则联调。 | **生产待验**：真实多策略候选合并到发送链待验。 **设备待验**：合并消息的完整依据与去重接收待验。 |
| 14 | 免打扰及频率控制 | **组件范围已验**。共享设置、原普通额度、免打扰和普通/验证码/自检同机器人1200ms间隔保留；P03/P12/P07及共用结构化股票入口在原路径附加偏好与事实复查，没有新发送器、P0授权或额度豁免。 待：精确候选验证及正式所有发送路径的频率仍待现场。 证据：preferences；persistence；authority；transport；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。P0豁免需真实规则批准；H01及可信事实未解除，普通P1—P3原约束保持。 | **生产待验**：正式同机器人所有路径的限频、额度和免打扰待验。 **设备待验**：实际免打扰及通知频率待验。 |
| 15 | 定时推送 | **局部工程**。原digest调度接入五时段、北京时间和交易日历；原窗口/期限保留。 待：真实规则和定时消息的实际派发未验。 证据：runtime；preferences；catalog。 | **待验**。原schedule、dueAt/expiresAt和当前用户偏好需与真实规则绑定；H01仍待。 | **生产待验**：正式主实例按时执行与停机恢复待验。 **设备待验**：各时段实际接收待验。 |
| 16 | 盘中事件推送 | **局部工程**。P03实际enqueueIntraday/enqueueIntradayMsg/flushIntraday已接原tick与池调用，冻结原事实、原占位和trace；保存的monitor/category/mode及当前持仓/自选在合并前和出队生效。最新替换修复专项25/25，历史关联202/202单列。共用pushAll对另外三类原结构化推荐/观察附加同一保存设置限制，最终282/282包含当前P03专项。 待：其余未接入的盘中生产者分支、统一目录可信输入、完整台账和H01仍待；99个具名调用点只是静态清单，不是全部迁移。 证据：runtime；recovery；producerIntraday；producerRound；producerStock。 | **待验**。全部盘中生产者的可信证据、规则判断与活动预留续接待接。 | **生产待验**：真实盘中事件全链待验。 **设备待验**：盘中消息实际接收待验。 |
| 17 | 非交易日推送 | **局部工程**。研究模式、休市原时点与未知日历关闭门禁已有工程证据。 待：非交易日真实新闻/公告及消息联调待验。 证据：runtime；preferences；message。 | **待验**。非交易日原事实/时效和正式规则准入待接；休市旧价不能改为执行信号。 | **生产待验**：正式非交易日运行待验。 **设备待验**：非交易日允许消息的实际接收待验。 |
| 18 | 个性化设置 | **局部工程**。既有八种模式、八类分类和五时段设置保留；P03/P12/P07开始由原实际发送入口消费已保存开关及相应范围。已受保存配置约束的在途消息，在配置消失后不退回旧用户兼容。共用股票核对冻结行和可绑定的实际正文范围；P06 name-only 无法证明全文身份时，在持仓/自选/行业模式整条拒发。保存设置撤销、回调内变更及Promise拒绝已纳入最终282/282，独立组合2/2。 待：全生产者消费、正式个人身份和授权及现场设置变化生效仍待；偏好不能补足规则批准。 证据：preferences；runtime；ledger；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。偏好仅约束已审核消息，不能代替可信事实/独立风险或H01。 | **生产待验**：正式用户设置及权限变更后生效待验。 **设备待验**：真实双端偏好及接收一致性待验。 |
| 19 | 公共与私密通道隔离 | **组件范围已验**。默认私密、失败不转公共、P0授权私密绑定及独立安全队列保留；P03/P12/P07继续使用原私密队列，P07保留编辑者SSE范围。新增偏好守卫不改变风险或验证码用途。共用股票个人模式在公共/邮箱路径拒绝读取私密范围，原回调撤销新闻后两路零发送；有效原助理grant仍由自己的审核链控制。 待：精确候选复验及正式通道收件归属另验。 证据：authority；transport；security；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。真实规则的隐私级别与已核验通道归属待接；工程不能放宽裁决。 | **生产待验**：正式公共/私密通道和配置归属待验。 **设备待验**：收件对象正确且私密内容不进公共群待验。 |
| 20 | 飞书链接及密钥保存 | **局部工程**。沿用原私有配置存储、接口脱敏及换通道核验；等待期间通道变化阻断旧发送。 待：本轮未接触真实密钥或完成正式通道换绑。 证据：security；preferences；transport。 | **独立流程**。密钥保存本身不由A/B/C规则授权；真实消息仍须通过统一规则。 | **生产待验**：正式私有配置保存/换绑/读回待验。 **设备待验**：真实新通道收码与归属确认待验。 |
| 21 | 飞书真实网关连接 | **局部工程**。原飞书发送器及签名/回执路径通过受控传输检查，未连接真实网关。 待：未取得本候选真实通道与网关回执。 证据：transport；security。 | **待验**。投资消息需先解除H01并接真实审批；自检仍受原请求授权。 | **生产待验**：真实网关连接、签名与接受回执待验。 **设备待验**：网关接受不代表手机收到，设备证据仍待。 |
| 22 | 用户手机实际接收消息 | **待验**。界面与日志明确receiverConfirmed:false，网关接受显示为接收未确认。 待：没有真实设备接收证据，未实现可虚构的确认状态。 证据：ui；ledger。 | **待验**。工程不伪造receiver-confirmed；若有正式设备证据须依真实契约接入。 | **生产待验**：本候选实际发送与对应网关回执待验。 **设备待验**：用户2026-11-30明确报告现有手机可收到并授权单次测试；尚缺当前正式软件入口及与本候选对应的实际发送/接收确认。 |
| 23 | 验证码发送及输入验证 | **组件范围已验**。原/api/auth/code六位授权码通知已复用独立私密安全队列；原10分钟兑换、最长5分钟派发、当前grant/权限复核。8反例0/8→8/8，关联48/48及HTTP3/3。 待：真实网关、手机输入及全部安全用途仍分别待现场。 证据：security；transport。 | **独立流程**。验证码沿原独立安全流程，不借投资P0或A/B/C规则权限。 | **生产待验**：正式验证码签发、请求绑定和失效待验。 **设备待验**：真实私密收码、输入和兑换待验。 |
| 24 | 密码修改及找回 | **局部工程**。原密码修改/找回流程保留并纳入既有隔离回归。 待：真实账户改密/找回全流程待验。 证据：security；persistence。 | **独立流程**。密码身份流程沿原安全授权，不因投资订阅或P0扩大权限。 | **生产待验**：正式账户改密、旧新口令与保存读回待验。 **设备待验**：真实设备收码、输入及重新登录待验。 |
| 25 | 设备授权 | **局部工程**。原授权码通知与grant存活、角色、原到期及当前请求权限绑定，已兑/撤权/替换后不再外发。 待：正式跨设备签发/兑换和设备接收仍待现场，原授权流程保持。 证据：security；persistence；transport；authority。 | **独立流程**。设备身份流程沿原授权；投资消息仍按当前身份和规则复核。 | **生产待验**：正式设备审批、撤权及持久化待验。 **设备待验**：真实新增/被撤设备行为待验。 |
| 26 | 双端设置同步 | **局部工程**。两个已登录HTTP客户端共享原配置的CAS/冲突/读回证据保留；本轮P03/P12/P07及共用结构化股票入口消费同一后台保存值并在等待后重读。四处标签改名不改变配置字段。 待：当前精确候选完整双端浏览器及真实设备同步仍待；不移用前检查点结果。 证据：preferences；ui；persistence；producerIntraday；producerNews；producerPaper；producerLabels；producerStock。 | **独立流程**。设置同步不等于规则事实接通；保存后的偏好须由同一原发送流程消费。 | **生产待验**：正式主实例配置保存与两端读回待验。 **设备待验**：用户真实电脑/手机同步与冲突处理待验。 |
| 27 | 网络中断及恢复 | **局部工程**。未知回执占位和不自动补发保留；P03真实enqueue→flush→原私密队列组合证明等待撤权停止I/O、新闻否决仍有效、ETIMEDOUT不释放占位。P12发送尝试重查原新闻。共用股票独立公共unknown组合反例保持原额度和事件占位，不自动重试。 待：真实断网/恢复和全部生产者完整业务链待验。 证据：transport；runtime；ledger；producerIntraday；producerNews；producerStock。 | **待验**。未知历史仍交规则拒绝重复；H01不能使未知或重启遗留恢复发送。 | **生产待验**：正式断网/恢复及持久状态待验。 **设备待验**：断网恢复后的实际接收和不重复待验。 |
| 28 | 发送失败及未知结果处理 | **组件范围已验**。旧日合法迟到回执归档且不覆盖今日索引的2个午夜反例保留；本轮生产者沿用原回执处理，确定未出网才释放原占位，未知结果不由偏好层重新解释为失败或自动重发。共用股票初始偏好拒绝只退原undo/modDay；独立公共unknown反例保持额度1、原句柄不退。 待：全部producer回执迁移及真实断网现场仍待。 证据：transport；ledger；runtime；capture；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。仅完整证明的明确失败链可投影rejected；实际批准重试还需H01及真实规则。 | **生产待验**：正式失败/超时/矛盾回执状态链待验。 **设备待验**：实际收到与网关记录逐条对应待验。 |
| 29 | 后台重启恢复 | **局部工程**。五报告跨日在原写者、真实临时文件与新Node进程读回通过，unknown/accepted保留，相关83/83；本轮P03/P12/P07及共用股票的原事实封存仅进程内，不声称重启自动恢复或补发。 待：正式容器/私有卷/唯一实例待验；一致旧快照回退不能由内部摘要认证。 证据：persistence；ledger；authority；capture；producerRound；producerStock。 | **待验**。重启不恢复旧进程发送许可；跨日完整历史和可信生产接线仍待。 | **生产待验**：正式后台停启后配置/台账/去重保留待验。 **设备待验**：重启后双端状态与通知不重复待验。 |
| 30 | 容器回收及持久化恢复 | **待验**。单文件校验可拒绝已观察到的回退、结构损坏和未确认写入；不把这称为完整容器恢复。 待：真实容器回收、独立持久卷和备份代次未验证；冷启动前一致旧快照不能靠同一文件自证。 证据：recovery；persistence；ledger。 | **待验**。规则完整历史与活动预留不得因容器恢复归零或复活；真实接线仍待。 | **生产待验**：正式容器回收和原私有卷恢复待验。 **设备待验**：恢复后实际双端状态及不重复接收待验。 |
| 31 | 正常升级后配置保留 | **局部工程**。旧索引与缺归属记录保留，history/index失败不抹为空；本轮三生产者及共用股票入口继续使用原配置正本，未新增持久账本或迁移格式，从未保存配置的旧用户兼容单独验证。共用股票已见保存配置后再缺失不能回退旧用户允许。 待：回退先停写保全同版pushgov并核验旧写者兼容，不能删archive或换旧卷；旧代码可能忽略新消费的偏好，须核验实际关闭/范围行为。 证据：persistence；recovery；catalog；capture；producerRound；producerStock。 | **待验**。升级后的规则版本固定、旧预留处理及真实事实接线待总管集成。 | **生产待验**：正式升级回执与私有配置/台账保全待验。 **设备待验**：升级后实际双端登录、设置和接收待验。 |
| 32 | 唯一推送主实例检查 | **局部工程**。保留原主副角色和权限代次；出队等待期间主→副→主仍阻断旧任务。 待：正式节点数量、跨节点唯一发送及部署权威未核验。 证据：transport；authority；runtime。 | **待验**。规则或P0批准不授予主实例身份；原实例授权及H01仍需正式集成。 | **生产待验**：唯一正式推送主实例待现场核验。 **设备待验**：多实例情况下不重复接收待验。 |
| 33 | 历史推送效果统计 | **待验**。保留旧研究与消息元数据，不把网关接受或已读当收益标签。 待：缺成熟样本，未认证历史胜率、净收益或策略晋级。 证据：recovery；ledger。 | **待验**。历史消息身份、完整归属/时点与真实结果关联待核实。 | **生产待验**：正式历史数据连续性和成熟结果待验。 **设备待验**：实际消息接收证据不能替代效果统计；本项仍未签收。 |
| 34 | 敏感信息保护 | **组件范围已验**。原配置脱敏、日志白名单及安全队列隔离保留；P03/P12/P07沿原私密通道，P07编辑者SSE不扩大。完整正文及原事实封存为内存消费，未新增公开账本或泄露凭据。共用股票仅在原结构化推荐/观察类型收窄偏好，个人模式不向公共/邮箱路径读取私密持仓；原风险/安全用途和grant审核链保留。 待：正式配置、日志、通道归属和精确候选保护另验。 证据：security；ledger；authority；transport；ui；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。真实规则隐私等级、用户/账户和通道归属需可信输入，缺失不得放行。 | **生产待验**：正式密钥存储、日志脱敏及权限隔离待验。 **设备待验**：实际收件范围与私密展示待验。 |
| 35 | 双端完整 UI 及业务联动 | **待精确候选**。前检查点28ab六个原工作流已通过，仅为历史；本轮共享电脑/手机组件4处标签改名，组件13/13，原保存字段不变，P03/P12/P07及共用结构化股票入口实际读取设置。 待：本轮精确SHA完整CI/UI与真机现场仍待；组件或旧检查点不能替代当前版本。 证据：ui；kline；preferences；producerLabels；producerRound；producerStock。 | **待验**。UI预览/诊断存在不等于H01、可信事实或全部生产者已接通。 | **生产待验**：正式完整Node实例及双端业务联动待验。 **设备待验**：用户真实电脑/手机完整流程待验。 |
| 36 | 全量回归测试 | **当前候选待验**。本轮冻结全量10064项：10060通过、0失败、0取消、4条件跳过，前后源码指纹一致；首次10064项中1个旧VM夹具缺依赖失败已留档，补真实依赖后45/45，完整重验见VALIDATION。 待：本轮精确SHA原完整CI/UI待远端回执；现场及真实规则接入仍分别待验。 证据：recovery；ledger；ui；kline；producerRound；producerIntraday；producerNews；producerPaper；producerStock。 | **待验**。固定规则联探针证明H01阻断；规则专项测试或隔离替身不能替代生产联调。 | **生产待验**：原生回归不证明生产部署、持久卷或现场完成。 **设备待验**：浏览器隔离回归不证明真机接收或现场恢复。 |

## 共同未关闭项

- **H01：当前合法预留。** 自身真实queued占位仍被固定规则判重复；不能删除自身历史、伪造失败、提升版本或借重启取得发送资格。
- **可信事实及全量接线。** 生产事实/审核解析器、批准时效、跨日完整历史、所有原生产者及全类更正/恢复链仍需总管与规则专项集成。
- **现场。** 真实网关、手机接收、验证码输入、正式唯一主实例、独立持久卷、后台重启、容器回收和正常升级分别取得回执；网关接受不能代替设备接收。
- **当前候选验证。** 新精确SHA的原全量及完整UI门禁须重新取得结果；本表不改变任何原门禁或生产授权。

## 证据索引

索引指向真实源码、测试和已存记录；测试文件存在本身不构成运行通过。具体范围与时点以对应日志、源码指纹和精确提交为准。

### recovery

恢复候选的原实现与隔离测试，保留当时状态，不代表当前精确提交或现场通过。

- [V6_BO/docs/validation/fayo-assistant-recovery-20261130/RECOVERY_PROVENANCE.md](../fayo-assistant-recovery-20261130/RECOVERY_PROVENANCE.md)

### catalog

统一目录适配、完整裁决、缺依赖拒绝及有限诊断。测试入口存在不等于生产可信事实已接入。

- [V6_BO/src/server/assistant-catalog-rule-adapter.js](../../../src/server/assistant-catalog-rule-adapter.js)
- [V6_BO/tests/assistant-catalog-rule-adapter.test.js](../../../tests/assistant-catalog-rule-adapter.test.js)
- [V6_BO/tests/investment-assistant-runtime.missing-rules-new.test.js](../../../tests/investment-assistant-runtime.missing-rules-new.test.js)

### authority

已记录的隔离P0授权、发送前复核和私密路由反例；精确当前提交验证单独登记。

- [V6_BO/src/server/assistant-send-authority.js](../../../src/server/assistant-send-authority.js)
- [V6_BO/tests/assistant-send-authority.test.js](../../../tests/assistant-send-authority.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/admission-current.tap](admission-current.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/authority-review.json](authority-review.json)

### priority

P0—P3队列、同级顺序与有界容量的组件行为。

- [V6_BO/feishuq.js](../../../feishuq.js)
- [V6_BO/tests/assistant-priority-queue.test.js](../../../tests/assistant-priority-queue.test.js)

### ledger

归属与完整状态链投影、固定本地规则只读联测；跨日捕获只限五类定时报告，更早历史未知，H01及全部生产者仍未完成。

- [V6_BO/src/server/assistant-dispatch-index.js](../../../src/server/assistant-dispatch-index.js)
- [V6_BO/tests/assistant-delivery-ledger.test.js](../../../tests/assistant-delivery-ledger.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/RULE_LEDGER.md](RULE_LEDGER.md)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/ledger-validation.json](ledger-validation.json)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/fixed-rules-chain-probe.json](fixed-rules-chain-probe.json)

### transport

普通、验证码、自检同机器人1200ms共享出站间隔及等待后的权限/期限复核，均为受控传输。

- [V6_BO/src/server/feishu-transport-scheduler.js](../../../src/server/feishu-transport-scheduler.js)
- [V6_BO/src/server/feishu-security-queue.js](../../../src/server/feishu-security-queue.js)
- [V6_BO/tests/feishu-server-transport.test.js](../../../tests/feishu-server-transport.test.js)
- [V6_BO/tests/feishu-transport-scheduler.test.js](../../../tests/feishu-transport-scheduler.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/transport-server-verification.json](transport-server-verification.json)

### runtime

报告调度、入队/出队复查、修订与范围变化阻断，不证明全部真实事件接线。

- [V6_BO/src/server/investment-assistant-runtime.js](../../../src/server/investment-assistant-runtime.js)
- [V6_BO/tests/investment-assistant-runtime.recovered-subset.test.js](../../../tests/investment-assistant-runtime.recovered-subset.test.js)
- [V6_BO/tests/investment-assistant-news-recheck.test.js](../../../tests/investment-assistant-news-recheck.test.js)

### message

六中心只读投影、原文/报价/独立风险和消息构造边界。

- [V6_BO/src/core/investment-assistant-center.js](../../../src/core/investment-assistant-center.js)
- [V6_BO/src/core/investment-assistant-message.js](../../../src/core/investment-assistant-message.js)
- [V6_BO/tests/investment-assistant-center.test.js](../../../tests/investment-assistant-center.test.js)
- [V6_BO/tests/investment-assistant-message.test.js](../../../tests/investment-assistant-message.test.js)
- [V6_BO/tests/investment-assistant-policy.test.js](../../../tests/investment-assistant-policy.test.js)

### preferences

共享原配置、八种模式、五时段、修订CAS与隔离HTTP持久化。

- [V6_BO/src/core/investment-assistant-preferences.js](../../../src/core/investment-assistant-preferences.js)
- [V6_BO/src/server/investment-assistant-settings.js](../../../src/server/investment-assistant-settings.js)
- [V6_BO/tests/investment-assistant-preferences.test.js](../../../tests/investment-assistant-preferences.test.js)
- [V6_BO/tests/investment-assistant-settings.test.js](../../../tests/investment-assistant-settings.test.js)
- [V6_BO/tests/investment-assistant-http.test.js](../../../tests/investment-assistant-http.test.js)

### persistence

真实临时文件及新进程的局部恢复/失败行为；正式卷、容器回收与升级另验。

- [V6_BO/tests/assistant-message-quota-persistence.test.js](../../../tests/assistant-message-quota-persistence.test.js)
- [V6_BO/tests/user-config-http.test.js](../../../tests/user-config-http.test.js)
- [V6_BO/tests/device-access-persistence.test.js](../../../tests/device-access-persistence.test.js)

### security

原私密验证、用途/请求/到期绑定、安全队列和配置保护的隔离证据。

- [V6_BO/tests/assistant-security-queue.test.js](../../../tests/assistant-security-queue.test.js)
- [V6_BO/tests/otp-delivery-behavior.test.js](../../../tests/otp-delivery-behavior.test.js)
- [V6_BO/tests/otp-request-origin-binding.test.js](../../../tests/otp-request-origin-binding.test.js)
- [V6_BO/tests/feishu-private-config-guard.test.js](../../../tests/feishu-private-config-guard.test.js)

### ui

前检查点28ab原六工作流通过仅为历史；本轮四处标签组件13/13，精确当前SHA完整双端UI另验。

- [V6_BO/public/nova/investment-assistant-view.mjs](../../../public/nova/investment-assistant-view.mjs)
- [V6_BO/tests/investment-assistant-ui.test.js](../../../tests/investment-assistant-ui.test.js)
- [V6_BO/scripts/fayo-assistant-browser-check.js](../../../scripts/fayo-assistant-browser-check.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/browser-local.json](browser-local.json)

### kline

隔离观察档案HTTP前置重新通过；保留原全部断言及三视口，不能替代浏览器通过。

- [V6_BO/scripts/fayo-kline-learning-browser-check.js](../../../scripts/fayo-kline-learning-browser-check.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/browser-local.json](browser-local.json)

### legacyNewsRisk

保留原风险/私密新闻消费者的工程保护，真实账户及新统一规则仍另验。

- [V6_BO/tests/private-risk-feishu-delivery.test.js](../../../tests/private-risk-feishu-delivery.test.js)
- [V6_BO/tests/fayo-r-holding-news-relevance.test.js](../../../tests/fayo-r-holding-news-relevance.test.js)
- [V6_BO/tests/fayo-f493-private-news-context.test.js](../../../tests/fayo-f493-private-news-context.test.js)

### capture

原pushgov同一原子提交的有界跨日状态保全，旧日回执、损坏及恢复；不是全部生产者或完整既往历史。

- [V6_BO/src/server/assistant-delivery-history.js](../../../src/server/assistant-delivery-history.js)
- [V6_BO/tests/assistant-delivery-history.test.js](../../../tests/assistant-delivery-history.test.js)
- [V6_BO/tests/assistant-message-quota-persistence.test.js](../../../tests/assistant-message-quota-persistence.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/SERVER_INTEGRATION.md](SERVER_INTEGRATION.md)

### producerRound

本轮原实际生产者行为、原36项映射与分阶段证据；28ab仅为历史，最终全量/CI/UI另登。99具名调用点是清单，不代表全迁移。

- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/PRODUCER_PATHS.md](PRODUCER_PATHS.md)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/REMOTE_FOURTH_RUN.json](REMOTE_FOURTH_RUN.json)

### producerIntraday

P03真实入队/合并/出队及原发送组合：历史202/202与后续managed替换修复25/25分开；不生成目录批准。

- [V6_BO/src/server/assistant-intraday-producer.js](../../../src/server/assistant-intraday-producer.js)
- [V6_BO/tests/assistant-intraday-producer.test.js](../../../tests/assistant-intraday-producer.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/intraday/README.md](producer-functional-round/intraday/README.md)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/intraday/related-final.tap](producer-functional-round/intraday/related-final.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/intraday/managed-replacement-before.tap](producer-functional-round/intraday/managed-replacement-before.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/intraday/managed-replacement-after.tap](producer-functional-round/intraday/managed-replacement-after.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/review/p03-managed-replacement-before.json](producer-functional-round/review/p03-managed-replacement-before.json)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/review/p03-managed-replacement-after.json](producer-functional-round/review/p03-managed-replacement-after.json)

### producerNews

P12原refreshNews实际入选新闻封存、原journal出队复查与个人范围；最终143/143，独立入选/未入选撤回反例；只限即时正向新闻。

- [V6_BO/src/server/news-producer-send-guard.js](../../../src/server/news-producer-send-guard.js)
- [V6_BO/tests/news-producer-dispatch-recheck.test.js](../../../tests/news-producer-dispatch-recheck.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/news/README.md](producer-functional-round/news/README.md)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/news/validation.json](producer-functional-round/news/validation.json)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/news/after-final.tap](producer-functional-round/news/after-final.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/review/p12-selected-body-journal.json](producer-functional-round/review/p12-selected-body-journal.json)

### producerPaper

P07原paperBuy/paperSell提交成功后的通知，绑定原事件与账户代次，重置/删除配置阻断；12新增及关联51/51，独立代码审查未代替运行。

- [V6_BO/src/server/assistant-paper-producer.js](../../../src/server/assistant-paper-producer.js)
- [V6_BO/tests/assistant-paper-producer.test.js](../../../tests/assistant-paper-producer.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/paper/before.tap](producer-functional-round/paper/before.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/paper/settings-removal-before.tap](producer-functional-round/paper/settings-removal-before.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/paper/related-final.tap](producer-functional-round/paper/related-final.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/review/paper-producer-review.json](producer-functional-round/review/paper-producer-review.json)

### producerStock

原pushAll只限三类原已验证结构化股票推荐/观察路径；32新增+250原关联=282/282，独立组合复核2/2。原回调后重用同一报价/新闻复查；P06 name-only 在持仓/自选/行业范围整条拒发，不制造目录、一级机会批准或TTL。早期280/280仅为前一阶段，不能充作全项目回归。

- [V6_BO/src/server/assistant-stock-producer.js](../../../src/server/assistant-stock-producer.js)
- [V6_BO/tests/assistant-stock-producer.test.js](../../../tests/assistant-stock-producer.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/PRODUCER_PATHS.md](PRODUCER_PATHS.md)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/before-final-27.tap](producer-functional-round/stock/before-final-27.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/after-first.tap](producer-functional-round/stock/after-first.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/related-first.tap](producer-functional-round/stock/related-first.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/transport-related-first.tap](producer-functional-round/stock/transport-related-first.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/README.md](producer-functional-round/stock/README.md)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/validation.json](producer-functional-round/stock/validation.json)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/source-boundaries-before.tap](producer-functional-round/stock/source-boundaries-before.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/final-source-probe-before.json](producer-functional-round/stock/final-source-probe-before.json)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/stock/related-final.tap](producer-functional-round/stock/related-final.tap)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/review/shared-stock-review.json](producer-functional-round/review/shared-stock-review.json)

### producerLabels

共享投资助理组件四处标签改名，组件13/13；不改变配置字段，不代表当前浏览器或真机验收。

- [V6_BO/public/nova/investment-assistant-view.mjs](../../../public/nova/investment-assistant-view.mjs)
- [V6_BO/tests/investment-assistant-ui.test.js](../../../tests/investment-assistant-ui.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/paper/ui-labels.tap](producer-functional-round/paper/ui-labels.tap)

## 保存与恢复边界

由总管统一合并、部署与最终验收。本候选未生产发布、未真实外发、无真机接收认证。升级或回退只切代码，保全原私有设置、账户/订单/账本、研究与通知记录，不用旧数据卷覆盖新记录。
