# 绯曜 FAYO · 第二份36项分轴交接

日期：2026-11-30（北京时间）。原36项编号和名称保持，历史恢复表和全部失败记录保留，不新增任务数量。

工程、规则、生产和设备分别记录。**当前源码的本地完整回归已通过，最近精确c9的完整CI/UI已通过；统一业务闭环及正式现场仍有余项。** 原`complete:false`保留整项业务/现场签收语义，不能用作工程轴的统一红灯，也不能把“有工程证据”换算成只剩少数现场任务。不汇总完成百分比。

## 版本与验证口径

- **当前冻结源码**：`aa8312d47cd32302f9781c3a3bc93111ea45d6b5d34114eaa5c02c390496ecdb`，2942个活动代码/配置/测试文件；本地全量10363项10359通过、0失败/取消、4原条件跳过，373.169秒；静态、完整后台正常/禁网启动通过，源码前后一致。[源码清单](../fayo-assistant-recovery-closeout-20261130/SOURCE_MANIFEST.json) · [完整本地回执](../fayo-assistant-recovery-closeout-20261130/full.json) · [本轮验证](../fayo-assistant-recovery-closeout-20261130/VALIDATION.json)。
- **最近已完成远端检查点**：精确`c9c091053798dbbe6ac07aeeb49f3ca9d869a5ff`六工作流全部成功；两套原生各10332/10332、零失败/取消/跳过；两套完整47入口UI通过，助理/设置1440/390与K线320/390/1366通过。[六工作流](../fayo-assistant-recovery-closeout-20261130/PARENT_SIX_RUNS.json) · [原生CI](../fayo-assistant-recovery-closeout-20261130/PARENT_NATIVE_CI.json) · [完整UI](../fayo-assistant-recovery-closeout-20261130/PARENT_BROWSER_CI.json)。
- **当前源码远端复验**：继续在原PR #641精确新提交头记录六工作流。源码指纹不是提交SHA；上述c9成功不作为新源码的远端通过凭据。
- 第36项按源码及回归门禁判断，生产/手机不作附加条件。第26项后台同步、第35项完整UI分别保留已通过的精确工程证据；35的完整业务联动仍有H01和全生产者历史缺口。第22项真实本次手机回执、第30项正式独立卷/防回退/容器恢复仍待。

## 本轮实际生产者工程续接

P03 盘中、P12 即时新闻和 P07 模拟账户成交通知已接原实际入口，消费保存的设置并在发送前复查原事实。共用结构化股票入口已接原 `pushAll`，完成原回调后的同一报价／新闻复查，最终定向 **282/282 = 32 新增 + 250 原关联**、独立组合 **2/2**；P06 name-only 主行没有正文代码时，持仓／自选／行业模式整条拒发。原 99 个具名调用点只是静态清单，不等于全部迁移。

各阶段计数、原始证据、四处标签与回退影响见 [PRODUCER_PATHS.md](PRODUCER_PATHS.md)。P03 历史 202/202 和最新 25/25、P12 143/143、paper 新增 12 与关联 51/51 分开登记；共用股票早期 280/280 保留为阶段记录，最终 282/282 与独立 2/2 分开登记，不相加为全项目回归。这些历史专项与当前新源码门禁分别记录；最近完整远端c9已经通过，本轮新精确SHA的六工作流由总管追加，28ab及更早绿灯仍只属各自检查点。

此前归档／授权码阶段的9961项9957过、0败/取消、4条件跳过保留为历史记录；已接的跨日捕获只限五类定时报告，更早历史与其他producer仍未知，详见 [FOLLOWUP.md](FOLLOWUP.md)。

## 36项状态

| 编号 | 原验收项 | 工程证据与剩余范围 | 规则接入 | 生产与设备 |
| --- | --- | --- | --- | --- |
| 01 | 三类推送范围及审核标准 | **工程部分完成**。目录适配保留A/B/C范围、P0—P3优先级及规则版本；缺规则或可信输入不派发。 待办：正式事实/审核解析器与当前合法预留合同未接通。 | 接线受阻：H01尚未解除；buildRuleInput、resolveEvidence、timingPolicies及完整历史待真实接入。 | 生产：正式实例采用的规则版本及完整准入链待验。 设备：实际通知内容与允许/拒绝原因待现场核对。 |
| 02 | 四级优先级 | **组件范围已验**。P0—P3、同级FIFO、有界队列及一次性P0普通额度/免打扰豁免已有隔离验证；伪造优先级、force、manual不能授予豁免。 新增原配置最低摘要优先级，预览/排队/发送前按真实批准的优先级消费；默认P3，不能用调用方P0或偏好授予豁免。当前仅作用于五类助理摘要。 待办：真实规则批准仍待接；c9完整门禁已通过，本轮冻结源码精确远端复验另列，不将优先级设置扩大为全生产者已消费。 | 待验：H03工程接线已验；H01和可信审批未完成，不能宣称真实P0已联通。 | 生产：正式主实例的排序、原权限与共享平台间隔待运行验收。 设备：真实P0与普通通知接收次序待验。 |
| 03 | 高质量个股机会准入 | **工程部分完成**。原报价时点、封存条件和正文证据保护保留；P03实际封存原signalId/triggerAt/quoteAt/strategyVersion，缺失保持未知。重要机会模式缺真实一级依据时拒绝，不由高分或偏好生成批准。 待办：全部正式候选、可信目录审批及真实高质量机会样本待联调；本轮偏好收窄不构成规则准入。 | 待验：机会事实、原策略批准和规则目录须绑定同一事件/版本；H01仍阻断。 | 生产：真实来源与原风险决策到发送链待验。 设备：实际机会提醒依据与时效待验。 |
| 04 | 重大市场事件 | **工程部分完成**。六中心已有市场只读投影，原生产者保留。 待办：重大事件生产者到统一规则事实及台账的完整接线未证实。 | 待验：重大事件可信记录、时效政策与准入判断待接。 | 生产：真实重大事件运行链待验。 设备：实际重大事件消息接收待验。 |
| 05 | 板块重要变化 | **工程部分完成**。原板块资料保留，展示区分资金估算与成交代理。 本轮P04无候选板块观察绑定原factEvidence及首次观察时点，按实际sector范围复核保存偏好与原10分钟窗口；修复板块观察/板块暴动两种原标题跨重启去重遗漏。P05封板事实绑定实际原池记录、选中行和全池计数，不提升为当前报价或机会批准。 待办：正式重要性与独立来源批准、统一消息历史及实际生产事件链仍待。 | 待验：板块重要变化的可信证据和正式规则准入待接。 | 生产：真实板块事件到发送链待验。 设备：实际板块提醒接收及依据待验。 |
| 06 | 持仓重大风险 | **工程部分完成**。保留原独立风险私密通道；当前持仓/自选范围重读和用户/账户漂移阻断已有隔离证据。 待办：正式账户风险生产者的全链联调待验。 | 待验：真实账户归属、风险审批及H01预留续接合同待接。 | 生产：正式账户、权限与唯一实例的风险发送链待验。 设备：真实持仓风险通知接收待验。 |
| 07 | 原判断失效提醒 | **工程部分完成**。P12实际refreshNews固定正文入选的原新闻版本，入队和每次发送复核修订/撤回；P03复查当前设置/名单；P07原成交通知绑定账户代次与原事件，账户重置或原事件变化阻断旧通知。共用股票入口在原回调后再次复核同一原报价/新闻，回调造成的失效也阻断。 本轮学习/回验/复盘/摘要复查原正文来源；新闻汇总绑定全部计数与频次贡献、当期持仓风险和原账户代次。浏览器普通复盘在保存关闭后撤销旧普通发送许可，风险告警保留。 待办：本轮阻断失效旧正文，全类独立更正/解除/恢复事件及真实规则联调仍待。 | 待验：更正/恢复阶段与原消息事实、版本及完整历史待统一。 | 生产：真实修订和失效事件的完整发送链待验。 设备：更正/失效消息实际接收待验。 |
| 08 | 低价值信息拦截 | **工程部分完成**。原机会分级与低置信度关闭保留；P03/P12/P07实际消费保存的分类和模式，缺真实一级机会依据不放行important-opportunities，不改消息类型绕过模式。共用股票三类原结构化路径的同类限制已通过最终282/282定向关联及独立组合2/2。 本轮继续覆盖P02洗盘普通观察、P04无候选板块、P05封板、P08研究、P11旧摘要、P13四条复盘、P14/P15空结果摘要、P17新闻汇总及P28普通WebPush。各路径按实际内容范围收窄，不按标题生成一级机会或风险批准。 待办：正式规则目录的完整低价值判断、全生产者可信准入和现场验证仍待。 | 待验：真实内容证据与A/B/C准入需由第一份规则统一判定。 | 生产：正式事件的允许/拒绝记录待验。 设备：接收到的消息与用户偏好一致性待验。 |
| 09 | 不真实信息拦截 | **工程部分完成**。缺来源、缺时点和伪造证据仍不产生有效机会；P03不可变封存原行、P12重查原journal入选版本、P07重查原账户已提交成交。来源完整性检查不等于独立来源审核批准。共用股票复用冻结的原已验证行，不以当前查找或偏好补足缺失的原行业、机会等级或审核。 封板与板块观察保留原事实行；历史汇总使用原新闻证据判定，当前持仓风险使用原当前新闻判定。统计reader拒绝旧非规范summary，仅从原严格样本重算；没有把网关或描述性涨跌当独立真实性/收益认证。 待办：本条正文绑定的正式source-review、strategy-review、risk-review等可信事实合同仍待，不由本轮局部保护补成通过。 | 待验：正式resolveEvidence不得用隔离证据、前端标签或缺失审核代替。 | 生产：真实来源完整性与拒绝链待验。 设备：实际消息的证据可追溯性待验。 |
| 10 | 过期行情拦截 | **工程部分完成**。原15秒报价、摘要/验证码期限和等待后复核保留；P03沿用原报价/新闻否决，P12检查原新闻时点，P07显示原成交时间且不以发送时间续期。共用股票在原回调后重用同一报价/新闻复查；两个时序反例修前0/2，修后纳入282/282，独立组合2/2。 板块和持仓观察保留原窗口，复盘按原报告日期与收盘窗口，竞价空结果保持原阶段；历史新闻不套新三日TTL，当前持仓新闻仍沿原时效。原收盘时点到达且原接收记录已可知后才使用成熟结果，保留原首次可知时间，不用当前读取时钟补历史。 待办：第一份正式批准timingPolicies及所有真实事件用途的期限联调仍待；本轮没有自定批准TTL。 | 待验：批准的timingPolicies与原事实时点待接；不能重写接收时间续期。 | 生产：正式行情及消息原期限在排队/重试链待验。 设备：到期消息不再抵达的实际场景待验。 |
| 11 | 数据冲突拦截 | **工程部分完成**。原价格、来源、时点冲突与台账身份/序号矛盾保护保留；P12正文绑定实际入选新闻版本，P07对账户代次和原成交完整引用复核，修订、删除或重置后阻断旧通知。共用股票保持原行与正文范围绑定，原回调后的新闻变更仍由同一原门禁否决。 复盘绑定原review、使用的池/学习数据；新闻摘要复核真实贡献行、原归档计数、账户代次及正文投影。原writer锁、样本格式与同文件读取检查阻止冲突或不完整统计进入摘要。 待办：全类真实来源冲突、正式审核绑定及全部原生产者覆盖仍待。 | 待验：可信来源/审核记录及跨日完整历史尚未接通。 | 生产：正式冲突数据的阻断与状态留存待验。 设备：冲突消息不误推的实际场景待验。 |
| 12 | 重复消息去重 | **组件范围已验**。五报告跨日捕获已接原pushgov写者，原关联83/83保留；P03实际组合证明撤权释放原未出网占位、未知结果仍保留，强信号替换不丢已保存设置约束；P12/P07复用原去重与合并，不增加未知重放。独立共用股票公共unknown反例证明一次网关、无重试，消息额度及原股票/模块占位均保留。 修复板块观察原标题日去重遗漏；各新路径保留原日锁与未知占位。浏览器继续沿原空push的独立有界重试合同，不把它混写成飞书unknown不重发的同一协议。 待办：完整历史只覆盖已有明确捕获范围；全部原生产者正式归属历史和H01合法queued续接仍待。 | 接线受阻：固定规则仍把自身合法queued预留判重复；未过滤自身历史、伪造拒绝或提升事件版本绕过。 | 生产：正式卷和唯一实例上的跨日/重启去重待验。 设备：用户实际接收不重复待验。 |
| 13 | 多策略候选合并 | **工程部分完成**。原四套策略保留；P03在原合并器先筛选再排序取最多4个信号，来源引用与最终入选一致，补持续大单流入原正文分组；预拼多股正文不能安全重排时整段拒绝。P12只绑定实际入选最多8条原新闻。 最新原生产者完整保留；另按同股同原报价证据合并展示前候选，保留32行预算外同股否决及冲突限制，不用命中数升级。实际摘要适配清空股票时同步清空范围，新增反例修前0/1、关联189/189。 待办：全部正式候选到统一事实、目录裁决和完整台账的合并链仍未完成。 | 待验：合并后的同一事件、正文、来源和风险审核待真实规则联调。 | 生产：真实多策略候选合并到发送链待验。 设备：合并消息的完整依据与去重接收待验。 |
| 14 | 免打扰及频率控制 | **组件范围已验**。共享设置、原普通额度、免打扰和普通/验证码/自检同机器人1200ms间隔保留；P03/P12/P07及共用结构化股票入口在原路径附加偏好与事实复查，没有新发送器、P0授权或额度豁免。 待办：正式所有发送路径的频率与实际P0批准仍待现场；最近完整c9门禁已通过，新源码精确远端复验另列。 | 待验：P0豁免需真实规则批准；H01及可信事实未解除，普通P1—P3原约束保持。 | 生产：正式同机器人所有路径的限频、额度和免打扰待验。 设备：实际免打扰及通知频率待验。 |
| 15 | 定时推送 | **工程部分完成**。原digest调度接入五时段、北京时间和交易日历；原窗口/期限保留。 P11显式保存enabled=false不再掉入旧早/午/收盘三报告；旧排队报告见到保存设置后停止。P08沿原定时器调用原writer和原私密队列，通知关闭仍生成原研究档案。P13/P17与空计划/竞价仍用原定时窗口和日锁，无新定时器。 待办：五时段统一规则的可信生产输入、H01与实际主实例按时接收仍待。 | 待验：原schedule、dueAt/expiresAt和当前用户偏好需与真实规则绑定；H01仍待。 | 生产：正式主实例按时执行与停机恢复待验。 设备：各时段实际接收待验。 |
| 16 | 盘中事件推送 | **工程部分完成**。P03实际enqueueIntraday/enqueueIntradayMsg/flushIntraday已接原tick与池调用，冻结原事实、原占位和trace；保存的monitor/category/mode及当前持仓/自选在合并前和出队生效。最新替换修复专项25/25，历史关联202/202单列。共用pushAll对另外三类原结构化推荐/观察附加同一保存设置限制，最终282/282包含当前P03专项。 本轮补齐原无候选板块/封板与持仓洗盘观察、空竞价摘要分支的保存偏好和等待后原事实核对，非空原报价/新闻路径保留。 待办：全盘中生产者到正式目录可信输入、完整台账和H01的迁移仍待；99个调用点是历史清单。 | 待验：全部盘中生产者的可信证据、规则判断与活动预留续接待接。 | 生产：真实盘中事件全链待验。 设备：盘中消息实际接收待验。 |
| 17 | 非交易日推送 | **工程部分完成**。研究模式、休市原时点与未知日历关闭门禁已有工程证据。 每日/周末/假期新闻原五个入口共用同一原私密队列守卫；冻结原日期内所有统计贡献，历史摘要保留原证据用途；学习通知消费原非交易日研究偏好。 待办：非交易日正式新闻/公告的独立审核及实际发送/接收仍待。 | 待验：非交易日原事实/时效和正式规则准入待接；休市旧价不能改为执行信号。 | 生产：正式非交易日运行待验。 设备：非交易日允许消息的实际接收待验。 |
| 18 | 个性化设置 | **工程部分完成**。既有八种模式、八类分类和五时段设置保留；P03/P12/P07开始由原实际发送入口消费已保存开关及相应范围。已受保存配置约束的在途消息，在配置消失后不退回旧用户兼容。共用股票核对冻结行和可绑定的实际正文范围；P06 name-only 无法证明全文身份时，在持仓/自选/行业模式整条拒发。保存设置撤销、回调内变更及Promise拒绝已纳入最终282/282，独立组合2/2。 本轮多个原裸摘要分支开始消费保存设置；news=true、portfolio=false可生成并发送纯新闻正文，零账户读取。私密beforeSend提前到页面提醒/观察封存前，同时保留原入队及逐次检查。WebPush普通review与独立risk按原类型分别处理，研究档案不因关闭通知而抹除。 五类摘要新增最低优先级保存与重新发送复核；原其他生产者仍消费各自已接的分类/模式，不宣称已经全类统一消费minimumPriority。 待办：本轮只据可证明范围收窄；无完整个人/行业正文身份时拒绝整条，正式规则、全原生产者和现场设置生效仍待。 | 待验：偏好仅约束已审核消息，不能代替可信事实/独立风险或H01。 | 生产：正式用户设置及权限变更后生效待验。 设备：真实双端偏好及接收一致性待验。 |
| 19 | 公共与私密通道隔离 | **组件范围已验**。默认私密、失败不转公共、P0授权私密绑定及独立安全队列保留；P03/P12/P07继续使用原私密队列，P07保留编辑者SSE范围。新增偏好守卫不改变风险或验证码用途。共用股票个人模式在公共/邮箱路径拒绝读取私密范围，原回调撤销新闻后两路零发送；有效原助理grant仍由自己的审核链控制。 新接线继续走原私密队列；初始私密守卫拒绝时不再先产生编辑者页面alert。WebPush保留原空payload、同源入口及独立订阅，不转成飞书或公共消息。 待办：正式通道及设备归属、实际网关与收件人仍需现场核验。 | 待验：真实规则的隐私级别与已核验通道归属待接；工程不能放宽裁决。 | 生产：正式公共/私密通道和配置归属待验。 设备：收件对象正确且私密内容不进公共群待验。 |
| 20 | 飞书链接及密钥保存 | **工程部分完成**。沿用原私有配置存储、接口脱敏及换通道核验；等待期间通道变化阻断旧发送。 待办：本轮未接触真实密钥或完成正式通道换绑。 | 本项不适用：密钥保存本身不由A/B/C规则授权；真实消息仍须通过统一规则。 | 生产：正式私有配置保存/换绑/读回待验。 设备：真实新通道收码与归属确认待验。 |
| 21 | 飞书真实网关连接 | **工程部分完成**。原飞书发送器及签名/回执路径通过受控传输检查，未连接真实网关。 本轮修复原自检受理/拒绝/未知的日志和显示，受控HTTPS专项通过；未连接真实网关。 待办：未取得本候选真实通道与网关回执。 | 待验：投资消息需先解除H01并接真实审批；自检仍受原请求授权。 | 生产：真实网关连接、签名与接受回执待验。 设备：网关接受不代表手机收到，设备证据仍待。 |
| 22 | 用户手机实际接收消息 | **待验**。用户明确确认现有手机可以收到；本轮已获一条私密测试授权，尚未发送对应新测试。 待办：仍缺当前完整Node入口/授权管理会话与本次关联的真实手机回执。自检软件修复已验不等于已发出本轮测试；保留用户现有可收的明确说明。 | 待验：工程不伪造receiver-confirmed；若有正式设备证据须依真实契约接入。 | 生产：本候选实际发送与对应网关回执待验。 设备：用户2026-11-30明确报告现有手机可收到并授权单次测试；尚缺当前正式软件入口及与本候选对应的实际发送/接收确认。 |
| 23 | 验证码发送及输入验证 | **组件范围已验**。原私密OTP和独立安全队列保留。/api/auth/code签发、派发及兑换统一原五分钟期限，严格六位随机码、碰撞耗尽拒绝、原用途/账户/通道/签发者/主实例代次绑定；确认设备后再复核。安全98/98、HTTP及持久化17/17、OTP及最新WebPush消费者51/51为隔离关联证据。 待办：真实网关、手机输入及全部安全用途仍分别待现场。 | 本项不适用：验证码沿原独立安全流程，不借投资P0或A/B/C规则权限。 | 生产：正式验证码签发、请求绑定和失效待验。 设备：真实私密收码、输入和兑换待验。 |
| 24 | 密码修改及找回 | **工程部分完成**。原密码修改/找回流程保留并纳入既有隔离回归。 待办：真实账户改密/找回全流程待验。 | 本项不适用：密码身份流程沿原安全授权，不因投资订阅或P0扩大权限。 | 生产：正式账户改密、旧新口令与保存读回待验。 设备：真实设备收码、输入及重新登录待验。 |
| 25 | 设备授权 | **工程部分完成**。原授权码通知与grant存活、角色、原到期及当前请求权限绑定，已兑/撤权/替换后不再外发。 授权码签发/发送/兑换绑定原用途、账户、私密通道、签发者与主实例代次；设备确认后再次复核，撤权再恢复不会复活旧授权。 待办：正式跨设备签发/兑换和设备接收仍待现场，原授权流程保持。 | 本项不适用：设备身份流程沿原授权；投资消息仍按当前身份和规则复核。 | 生产：正式设备审批、撤权及持久化待验。 设备：真实新增/被撤设备行为待验。 |
| 26 | 双端设置同步 | **所列工程范围已通过**。两个已登录HTTP客户端共享原配置的CAS/冲突/读回证据保留；本轮P03/P12/P07及共用结构化股票入口消费同一后台保存值并在等待后重读。四处标签改名不改变配置字段。 本轮新接线使用同一原配置正本；WebPush普通许可由原配置提交同步撤销，其他原生产者在实际发送前重读保存值。 原HTTP覆盖最低优先级的共享保存、旧客户端省略字段保留已有值与修订冲突；页面保留最新四处行为标签。 精确c9两套完整浏览器均通过助理/设置1440/390，真实原Node HTTP支持电脑保存、手机宽度独立客户端读回、409保留草稿/明确重基、写失败保全和单次提交后读回；非localStorage冒充。当前冻结全量亦包含原真实双客户端、重新登录与进程替换持久化用例。 待办：正式电脑/手机连接同一正式Node的同步与冲突处理仍待现场。c9双宽工程通过事实已取得；本轮新源码的完整远端浏览器回执单列，不以手机接收通知作为设置同步的前提。 | 本项不适用：设置同步不等于规则事实接通；保存后的偏好须由同一原发送流程消费。 | 生产：正式主实例配置保存与两端读回待验。 设备：用户真实电脑/手机同步与冲突处理待验。 |
| 27 | 网络中断及恢复 | **工程部分完成**。未知回执占位和不自动补发保留；P03真实enqueue→flush→原私密队列组合证明等待撤权停止I/O、新闻否决仍有效、ETIMEDOUT不释放占位。P12发送尝试重查原新闻。共用股票独立公共unknown组合反例保持原额度和事件占位，不自动重试。 待办：真实断网/恢复和全部生产者完整业务链待验。 | 待验：未知历史仍交规则拒绝重复；H01不能使未知或重启遗留恢复发送。 | 生产：正式断网/恢复及持久状态待验。 设备：断网恢复后的实际接收和不重复待验。 |
| 28 | 发送失败及未知结果处理 | **组件范围已验**。旧日合法迟到回执归档且不覆盖今日索引的2个午夜反例保留；本轮生产者沿用原回执处理，确定未出网才释放原占位，未知结果不由偏好层重新解释为失败或自动重发。共用股票初始偏好拒绝只退原undo/modDay；独立公共unknown反例保持额度1、原句柄不退。 新增实际路径保留原私密unknown不释放/不重试；原WebPush单独保留有界重试及unknown网关状态。初始守卫拒绝在页面alert之前返回原未发送状态；统计writer失败保全旧档并按原输入变化再试。 本轮原/api/test-push只在status与ok一致时记受理/拒绝，其他保持unknown；受理和未知均即时保全原出站记录，未知不引导重发。旧自检失败但detail:unknown只读投影为未确认，原status/detail/去重身份不变，receiverConfirmed始终false。 待办：完整生产者回执统一迁移及真实网络故障场景仍待。 | 待验：仅完整证明的明确失败链可投影rejected；实际批准重试还需H01及真实规则。 | 生产：正式失败/超时/矛盾回执状态链待验。 设备：实际收到与网关记录逐条对应待验。 |
| 29 | 后台重启恢复 | **工程部分完成**。五报告跨日在原写者、真实临时文件与新Node进程读回通过，unknown/accepted保留，相关83/83；本轮P03/P12/P07及共用股票的原事实封存仅进程内，不声称重启自动恢复或补发。 本轮严格统计仅通过原writer的锁、fsync与原子替换持久化；板块旧标题去重补核。新普通通知事实封存仍为进程内，不声称重启后自动恢复发送许可。 待办：正式后台/私有卷停启、所有历史连续性和唯一实例待现场验证。 | 待验：重启不恢复旧进程发送许可；跨日完整历史和可信生产接线仍待。 | 生产：正式后台停启后配置/台账/去重保留待验。 设备：重启后双端状态与通知不重复待验。 |
| 30 | 容器回收及持久化恢复 | **组件范围已验**。单文件校验可拒绝已观察到的回退、结构损坏和未确认写入；不把这称为完整容器恢复。 本轮原加密/灾备工具实际读取绑定清单size/hash、封装预算前置、输入/输出祖先链接核验、排他目标创建、失败仅清自身输出、manifest最后提交及末尾目录集合复核，6文件关联52/52。原schemaVersion:1/AES-GCM/AAD和旧包格式兼容；Linux/WSL增加目录句柄锚定，portable分支保留原可用流程。 待办：上述为备份组件工程通过。真实独立持久卷、备份代次与冷启动外部最新依据、Cloud Studio容器回收/恢复仍待；同一卷的一致旧快照不能自证最新。portable模拟不代表native Windows现场或同等任意父目录置换保护。 | 待验：规则完整历史与活动预留不得因容器恢复归零或复活；真实接线仍待。 | 生产：正式容器回收和原私有卷恢复待验。 设备：恢复后实际双端状态及不重复接收待验。 |
| 31 | 正常升级后配置保留 | **工程部分完成**。旧索引与缺归属记录保留，history/index失败不抹为空；本轮三生产者及共用股票入口继续使用原配置正本，未新增持久账本或迁移格式，从未保存配置的旧用户兼容单独验证。共用股票已见保存配置后再缺失不能回退旧用户允许。 新接线继续区分从未保存与在途已见保存配置；关闭通知不清空研究档案/设备记录。原严格结果文件格式与writer不另建；旧不可信派生summary保留文件但不再用于消息结论。 待办：正式升级与回退须保全私有配置、全部账本和pushgov archive/index；旧版本可能忽略新增消费的偏好，需验证实际行为。 | 待验：升级后的规则版本固定、旧预留处理及真实事实接线待总管集成。 | 生产：正式升级回执与私有配置/台账保全待验。 设备：升级后实际双端登录、设置和接收待验。 |
| 32 | 唯一推送主实例检查 | **工程部分完成**。保留原主副角色和权限代次；出队等待期间主→副→主仍阻断旧任务。 待办：正式节点数量、跨节点唯一发送及部署权威未核验。 | 待验：规则或P0批准不授予主实例身份；原实例授权及H01仍需正式集成。 | 生产：唯一正式推送主实例待现场核验。 设备：多实例情况下不重复接收待验。 |
| 33 | 历史推送效果统计 | **工程部分完成**。原pushOutcomesReport定时路径已调用同一严格writer，从原pushlog与已有K线缓存生成并保全规范样本；reader校验原文件及锁并重算当日和最近30个实际观察日。无成熟样本不写空有效档，输入变化后可恢复；关闭通知不阻止档案生成。仅描述收盘相对前收变化，覆盖/真实设备接收/推送后收益/净收益及策略效果均不据此认证。 待办：真实生产历史覆盖、完整归属与成熟样本连续性、实际消息后的统计效应及现场签收仍待。 | 待验：历史消息身份、完整归属/时点与真实结果关联待核实。 | 生产：正式历史数据连续性和成熟结果待验。 设备：实际消息接收证据不能替代效果统计；本项仍未签收。 |
| 34 | 敏感信息保护 | **组件范围已验**。原配置脱敏、日志白名单及安全队列隔离保留；P03/P12/P07沿原私密通道，P07编辑者SSE不扩大。完整正文及原事实封存为内存消费，未新增公开账本或泄露凭据。共用股票仅在原结构化推荐/观察类型收窄偏好，个人模式不向公共/邮箱路径读取私密持仓；原风险/安全用途和grant审核链保留。 纯新闻配置不会读取或带出账户；共用私密守卫先于编辑者SSE和观察封存。浏览器原风险与普通通知区分，仍发送空payload，私有研究内容不出现在推送载荷。 授权码返回和兑换接口no-store；历史显示消息/事件身份，不包含验证码明文；安全队列及原限流保持。 新自检历史不记录密钥、验证码或设备已收声明；原私密鉴权与平台调度未改。原私有加密包/恢复文件保留0600和目录0700保护，失败不向既有目标覆写；只确认自身输出归属后清理。 待办：正式私有配置、实际日志/通道及设备权限仍需现场验证。 | 待验：真实规则隐私等级、用户/账户和通道归属需可信输入，缺失不得放行。 | 生产：正式密钥存储、日志脱敏及权限隔离待验。 设备：实际收件范围与私密展示待验。 |
| 35 | 双端完整 UI 及业务联动 | **完整UI在c9已通过；全业务联动部分完成。**历史ef7两套完整UI失败及其原日志保留，原首页同步修复没有降低等待预算或断言。最近精确c9两套完整47脚本入口均成功；助理/设置1440/390与K线320/390/1366的真实隔离Node/HTTP流程通过，包含保存读回、冲突和失败处理。原三方标签与优先级/历史身份展示已在该精确检查点通过。 待办：完整UI已有明确c9工程通过证据；统一规则H01、可信事实、全部生产者历史及正式双端完整业务链仍未完成。本轮新冻结源码的精确完整UI回执单列，真实电脑/手机现场另验。 | 待验：UI预览/诊断存在不等于H01、可信事实或全部生产者已接通。 | 生产：正式完整Node实例及双端业务联动待验。 设备：用户真实电脑/手机完整流程待验。 |
| 36 | 全量回归测试 | **当前冻结源码本地完整回归通过**。当前aa8312d冻结源码2942文件，全量10363项10359通过、0失败、0取消、4原条件跳过，373.169秒，源码前后一致；静态、完整后台正常和禁网启动通过。最近精确c9原PR/push两套主CI各10332/10332、零跳过，两套完整47入口UI及其余门禁共六工作流成功。两份证据各自绑定来源，不借父绿认证新源码。 待办：本轮新提交的原六工作流及完整47入口UI须按原PR精确SHA追加。当前源码本地完整回归工程通过已经成立；生产部署、真实网关/手机和业务规则闭环不作为本项工程通过的附加前提。 | 本项不适用：规则真实业务接线仍在相关条目待验；本项判断源码测试门禁，保留H01反例不等于先要求其业务闭环完成。 | 生产：正式部署/生产回归独立待验；不作为本项冻结源码回归通过的附加条件。 设备：真实手机/电脑现场仍由相应项目验收；不作为本项源码回归通过的附加条件。 |

## 共同未关闭项

- **H01：当前合法预留。** 自身真实queued占位仍被固定规则判重复；不能删除自身历史、伪造失败、提升版本或借重启取得发送资格。
- **可信事实与全部生产者。** 正式事实/审核解析器、批准时效、完整历史和全类更正/恢复链仍待；五报告捕获和99调用点清单不等于全量接线完成。
- **偏好与效果评价。** 投资周期实际选择、完整周末总结、同消息成熟/未成熟/取消/失败结果及费用/T+1/成交限制口径仍按原范围完成；不把保存字段或描述性涨跌当闭环。
- **正式现场。** 保留用户现有手机可收的说明；本轮关联测试尚未外发。真实网关/手机、验证码身份流程、唯一主实例、独立卷、重启/容器回收/升级需各自回执。网关受理不能代替设备收到。
- **本轮精确远端。** 当前源码本地门禁已通过，原PR新提交的六工作流另取证；最近c9成功已记录，不能继续显示为待验，也不能挪用给新提交。

## 证据索引

源码、测试文件和日志各自注明范围；测试存在本身不等于运行通过。历史失败、条件跳过与各阶段结果保留，专项计数不相加为全量。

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

精确c9的两套47入口完整UI成功，助理/设置1440/390真实隔离后台保存读回通过；本轮新冻结源码的精确远端复验与正式真机分列。

- [V6_BO/public/nova/investment-assistant-view.mjs](../../../public/nova/investment-assistant-view.mjs)
- [V6_BO/tests/investment-assistant-ui.test.js](../../../tests/investment-assistant-ui.test.js)
- [V6_BO/scripts/fayo-assistant-browser-check.js](../../../scripts/fayo-assistant-browser-check.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/browser-local.json](browser-local.json)
- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/PARENT_BROWSER_CI.json](../fayo-assistant-recovery-closeout-20261130/PARENT_BROWSER_CI.json)

### kline

精确c9的两套完整UI中，原K线320/390/1366实际应用路由及HTTP流程全部通过；旧失败及本机限制留档，新源码与现场另验。

- [V6_BO/scripts/fayo-kline-learning-browser-check.js](../../../scripts/fayo-kline-learning-browser-check.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/browser-local.json](browser-local.json)
- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/PARENT_BROWSER_CI.json](../fayo-assistant-recovery-closeout-20261130/PARENT_BROWSER_CI.json)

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

四处标签组件历史13/13保留；精确c9已有完整双宽浏览器成功，不再只停留于组件待浏览器。新源码精确复验和真机现场分列。

- [V6_BO/public/nova/investment-assistant-view.mjs](../../../public/nova/investment-assistant-view.mjs)
- [V6_BO/tests/investment-assistant-ui.test.js](../../../tests/investment-assistant-ui.test.js)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/producer-functional-round/paper/ui-labels.tap](producer-functional-round/paper/ui-labels.tap)

### completionRound

本轮原生产者、严格统计生成与浏览器前置同步；所有阶段和限制独立记录。

- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/COMPLETION_ROUND.md](COMPLETION_ROUND.md)
- [V6_BO/docs/validation/fayo-assistant-continuation-20261130/VALIDATION.json](VALIDATION.json)

### integratedFixes

同股证据、五类摘要优先级/历史身份、五分钟授权码与实际摘要适配修复；组件与精确版本门禁，不代替生产或真机。

- [V6_BO/docs/validation/fayo-assistant-integrated-fixes-20261130/README.md](../fayo-assistant-integrated-fixes-20261130/README.md)
- [V6_BO/docs/validation/fayo-assistant-integrated-fixes-20261130/VALIDATION.json](../fayo-assistant-integrated-fixes-20261130/VALIDATION.json)

### completedC9

精确c9的六完整工作流、两套10332零跳过及完整47入口UI已通过；隔离合成数据，不是生产或手机回执。

- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/PARENT_SIX_RUNS.json](../fayo-assistant-recovery-closeout-20261130/PARENT_SIX_RUNS.json)
- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/PARENT_NATIVE_CI.json](../fayo-assistant-recovery-closeout-20261130/PARENT_NATIVE_CI.json)
- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/PARENT_BROWSER_CI.json](../fayo-assistant-recovery-closeout-20261130/PARENT_BROWSER_CI.json)

### currentFrozenSource

当前aa8312d冻结源码2942文件，本地10363项10359过/0败/4条件跳过，静态及正常/禁网启动通过；新精确远端回执单独追加。

- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/SOURCE_MANIFEST.json](../fayo-assistant-recovery-closeout-20261130/SOURCE_MANIFEST.json)
- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/full.json](../fayo-assistant-recovery-closeout-20261130/full.json)
- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/VALIDATION.json](../fayo-assistant-recovery-closeout-20261130/VALIDATION.json)

### selfTestHistory

原自检真实路由与受控HTTPS的状态/持久化专项56/56，原通道46/46、强化私密守门16/16；没有真实外发或设备回执。

- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/self-test-history/summary.json](../fayo-assistant-recovery-closeout-20261130/self-test-history/summary.json)

### encryptedBackup

实际字节与清单、预算、父路径、排他发布、失败清理和旧格式兼容，原6文件关联52/52；正式卷、独立最新代次和容器恢复仍待。

- [V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/recovery-integrity/EVIDENCE.json](../fayo-assistant-recovery-closeout-20261130/recovery-integrity/EVIDENCE.json)

## 保存与恢复边界

由总管统一集成、部署与最终验收。本轮未生产发布、未真实外发，无本次真机接收认证。升级/回退保全原私有设置、账户/订单/账本、研究和通知记录及同版pushgov archive/index，不以旧数据卷覆盖新记录。

备份组件验证仅保护实际字节、输出归属和恢复操作。Linux/WSL目录句柄增强与portable分支的路径保护边界不同；模拟兼容测试不代表native Windows现场。没有独立最新依据时，一致旧快照仍不能自证未回退。
