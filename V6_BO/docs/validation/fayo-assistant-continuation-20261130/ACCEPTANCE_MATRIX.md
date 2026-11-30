# 绯曜 FAYO · 第二份36项分轴交接

日期：2026-11-30（北京时间）。原编号与名称逐项取自恢复目录的36项表，历史表不修改，不新增任务数量。

本表分别记录工程、规则接入、生产和设备。**组件范围已验只表示表中列明的隔离工程证据；36项均尚未完成完整业务及现场签收。** 不把各轴合成完成百分比。

## 版本与验证口径

- 主线基线：`15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`；工程续接父：`d86d0c091960d4dcdcd569e5b60ad85913833a94`。
- 第一份固定规则：`8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb / 2026-11-30.2`。本表不替代规则专项的定义与交付。
- 父版9844/9844、助理1440/390通过，以及上一轮9910项（9906通过、0失败、4跳过）均为**历史证据**，不能移用为当前精确提交通过。父版完整UI工作流随后在K线页失败。
- 首候选本地原生9917项：9913通过、0失败、4条件跳过；静态和完整后台普通/禁网初始化通过。精确候选SHA/远端门禁由包含本表的提交及候选PR回执绑定，JSON 的 `verification.currentCandidate` 单独登记。各专项含重叠，不相加成全量总数。
- 本次独立复核重新跑通K线隔离HTTP前置和语法检查；正常启动助理浏览器仍遭平台socket权限阻断，未进入页面，新增截图0张。保留原26个断言调用和三种K线视口，新精确UI待原远端门禁。
- 本轮103项发送安全和83项归属专项已复验，新增7项验证码配置/核验期间撤权边界反例通过；其余组件以本轮完整回归及原专项证据限定范围。真实网关接受、用户手机接收、持久化恢复分别验收。

- 首轮远端候选 `bd95e279` 已9917/9917、主CI12/12通过，但设置浏览器旧邮箱stub失败，后续助理和K线尚未执行。隔离邮箱修复及2项HTTP反例（0/2→2/2）见 `settings-fix.json`。后续6adb3736原生9919/9919、两套主CI各12/12；settings与assistant双端通过，整组随后在K线归档时钟处失败。当前修K线隔离写档时钟和助理历史审核信息投影（3新反例修前0/3、相关修后32/32），最新完整门禁另验，见 `REMOTE_SECOND_RUN.json` 和 `kline-clock-fix.md`。

## 最新工程续接

冻结全量9961项：9957通过、0失败/取消、4条件跳过。已接原写者五报告跨日归档及原授权码独立安全队列；旧cdcb的两套完整CI/UI全部成功，新精确提交另验。见[FOLLOWUP.md](FOLLOWUP.md)，只在已证明范围内记录，不将更早未知或其他producer计作完成。

## 36项状态

| 编号 | 原验收项 | 工程证据与剩余范围 | 规则接入 | 生产与设备 |
|---|---|---|---|---|
| 01 | 三类推送范围及审核标准 | **局部工程**。目录适配保留A/B/C范围、P0—P3优先级及规则版本；缺规则或可信输入不派发。 待：正式事实/审核解析器与当前合法预留合同未接通。 证据：catalog；ledger。 | **接口阻断**。H01尚未解除；buildRuleInput、resolveEvidence、timingPolicies及完整历史待真实接入。 | **生产待验**：正式实例采用的规则版本及完整准入链待验。 **设备待验**：实际通知内容与允许/拒绝原因待现场核对。 |
| 02 | 四级优先级 | **组件范围已验**。P0—P3、同级FIFO、有界队列及一次性P0普通额度/免打扰豁免已有隔离验证；伪造优先级、force、manual不能授予豁免。 待：精确最终候选复验另记；真实规则批准仍待接。 证据：priority；authority；transport。 | **待验**。H03工程接线已验；H01和可信审批未完成，不能宣称真实P0已联通。 | **生产待验**：正式主实例的排序、原权限与共享平台间隔待运行验收。 **设备待验**：真实P0与普通通知接收次序待验。 |
| 03 | 高质量个股机会准入 | **局部工程**。原报价时点、封存条件、正文证据及独立风险绑定有行为验证。 待：全部正式策略候选和真实高质量机会样本待联调。 证据：message；catalog。 | **待验**。机会事实、原策略批准和规则目录须绑定同一事件/版本；H01仍阻断。 | **生产待验**：真实来源与原风险决策到发送链待验。 **设备待验**：实际机会提醒依据与时效待验。 |
| 04 | 重大市场事件 | **局部工程**。六中心已有市场只读投影，原生产者保留。 待：重大事件生产者到统一规则事实及台账的完整接线未证实。 证据：message；recovery。 | **待验**。重大事件可信记录、时效政策与准入判断待接。 | **生产待验**：真实重大事件运行链待验。 **设备待验**：实际重大事件消息接收待验。 |
| 05 | 板块重要变化 | **局部工程**。原板块资料保留，展示区分资金估算与成交代理。 待：重要变化的真实事实链及统一消息接线待验。 证据：message；recovery。 | **待验**。板块重要变化的可信证据和正式规则准入待接。 | **生产待验**：真实板块事件到发送链待验。 **设备待验**：实际板块提醒接收及依据待验。 |
| 06 | 持仓重大风险 | **局部工程**。保留原独立风险私密通道；当前持仓/自选范围重读和用户/账户漂移阻断已有隔离证据。 待：正式账户风险生产者的全链联调待验。 证据：legacyNewsRisk；runtime；ledger；authority。 | **待验**。真实账户归属、风险审批及H01预留续接合同待接。 | **生产待验**：正式账户、权限与唯一实例的风险发送链待验。 **设备待验**：真实持仓风险通知接收待验。 |
| 07 | 原判断失效提醒 | **局部工程**。新闻修订/撤销、当前持仓或自选移除、出队撤权均阻断旧任务。 待：全类原判断失效、更正与恢复消息链待接。 证据：runtime；ledger。 | **待验**。更正/恢复阶段与原消息事实、版本及完整历史待统一。 | **生产待验**：真实修订和失效事件的完整发送链待验。 **设备待验**：更正/失效消息实际接收待验。 |
| 08 | 低价值信息拦截 | **局部工程**。机会分级、分类偏好和低置信度默认关闭已有工程验证。 待：正式规则目录的完整低价值判断未完成生产联调。 证据：message；preferences；catalog。 | **待验**。真实内容证据与A/B/C准入需由第一份规则统一判定。 | **生产待验**：正式事件的允许/拒绝记录待验。 **设备待验**：接收到的消息与用户偏好一致性待验。 |
| 09 | 不真实信息拦截 | **局部工程**。缺来源、缺时点、伪造证据和fixture来源不能形成有效当前机会。 待：真实源审查和可信解析器生产接线待验。 证据：message；catalog。 | **待验**。正式resolveEvidence不得用隔离证据、前端标签或缺失审核代替。 | **生产待验**：真实来源完整性与拒绝链待验。 **设备待验**：实际消息的证据可追溯性待验。 |
| 10 | 过期行情拦截 | **局部工程**。原15秒报价门禁保留；摘要/验证码原到期时间、等待后过期和发送前复核已有反例。 待：真实消息类别的原时效政策及最终候选复验另记。 证据：message；runtime；authority；transport；security。 | **待验**。批准的timingPolicies与原事实时点待接；不能重写接收时间续期。 | **生产待验**：正式行情及消息原期限在排队/重试链待验。 **设备待验**：到期消息不再抵达的实际场景待验。 |
| 11 | 数据冲突拦截 | **局部工程**。价格、来源、信号及证据时点冲突阻断保留；台账身份/序号矛盾和非法状态迁移有反例。 待：全类真实来源冲突和完整生产者覆盖待验。 证据：message；ledger；catalog。 | **待验**。可信来源/审核记录及跨日完整历史尚未接通。 | **生产待验**：正式冲突数据的阻断与状态留存待验。 **设备待验**：冲突消息不误推的实际场景待验。 |
| 12 | 重复消息去重 | **组件范围已验**。五报告跨日捕获已接原pushgov原子写者；裁剪UI日志、新进程、索引错位、迟到回执与保存失败均有实际反例，相关83/83。 待：更早历史未知；全部生产者、完整归属历史及H01仍待。 证据：ledger；persistence；runtime；capture。 | **接口阻断**。固定规则仍把自身合法queued预留判重复；未过滤自身历史、伪造拒绝或提升事件版本绕过。 | **生产待验**：正式卷和唯一实例上的跨日/重启去重待验。 **设备待验**：用户实际接收不重复待验。 |
| 13 | 多策略候选合并 | **待验**。原四套策略及既有候选保留。 待：全部正式生产者候选的统一合并链未取得完整证据。 证据：message；recovery。 | **待验**。合并后的同一事件、正文、来源和风险审核待真实规则联调。 | **生产待验**：真实多策略候选合并到发送链待验。 **设备待验**：合并消息的完整依据与去重接收待验。 |
| 14 | 免打扰及频率控制 | **组件范围已验**。共享设置、普通额度持久化、免打扰及普通/验证码/自检同机器人1200ms出站间隔已有隔离验证；P0不绕过平台间隔。 待：精确候选验证另记；正式节点与真实通道仍待验。 证据：preferences；persistence；authority；transport。 | **待验**。P0豁免需真实规则批准；H01及可信事实未解除，普通P1—P3原约束保持。 | **生产待验**：正式同机器人所有路径的限频、额度和免打扰待验。 **设备待验**：实际免打扰及通知频率待验。 |
| 15 | 定时推送 | **局部工程**。原digest调度接入五时段、北京时间和交易日历；原窗口/期限保留。 待：真实规则和定时消息的实际派发未验。 证据：runtime；preferences；catalog。 | **待验**。原schedule、dueAt/expiresAt和当前用户偏好需与真实规则绑定；H01仍待。 | **生产待验**：正式主实例按时执行与停机恢复待验。 **设备待验**：各时段实际接收待验。 |
| 16 | 盘中事件推送 | **待验**。原盘中生产者继续保留，未删除原发送/风险门禁。 待：新事件到统一事实、规则、台账和队列的全量接线未证实。 证据：runtime；recovery。 | **待验**。全部盘中生产者的可信证据、规则判断与活动预留续接待接。 | **生产待验**：真实盘中事件全链待验。 **设备待验**：盘中消息实际接收待验。 |
| 17 | 非交易日推送 | **局部工程**。研究模式、休市原时点与未知日历关闭门禁已有工程证据。 待：非交易日真实新闻/公告及消息联调待验。 证据：runtime；preferences；message。 | **待验**。非交易日原事实/时效和正式规则准入待接；休市旧价不能改为执行信号。 | **生产待验**：正式非交易日运行待验。 **设备待验**：非交易日允许消息的实际接收待验。 |
| 18 | 个性化设置 | **局部工程**。八种模式、八类分类、五时段、期限和当前名单重读已有隔离验证。 待：真实持仓/自选授权及全生产者消费待验。 证据：preferences；runtime；ledger。 | **待验**。偏好仅约束已审核消息，不能代替可信事实/独立风险或H01。 | **生产待验**：正式用户设置及权限变更后生效待验。 **设备待验**：真实双端偏好及接收一致性待验。 |
| 19 | 公共与私密通道隔离 | **组件范围已验**。默认私密、失败不转公共；一次性授权绑定私密路由/事件，不能转为公共发送或公共SSE；安全队列独立。 待：精确候选复验及真实通道对象另验。 证据：authority；transport；security。 | **待验**。真实规则的隐私级别与已核验通道归属待接；工程不能放宽裁决。 | **生产待验**：正式公共/私密通道和配置归属待验。 **设备待验**：收件对象正确且私密内容不进公共群待验。 |
| 20 | 飞书链接及密钥保存 | **局部工程**。沿用原私有配置存储、接口脱敏及换通道核验；等待期间通道变化阻断旧发送。 待：本轮未接触真实密钥或完成正式通道换绑。 证据：security；preferences；transport。 | **独立流程**。密钥保存本身不由A/B/C规则授权；真实消息仍须通过统一规则。 | **生产待验**：正式私有配置保存/换绑/读回待验。 **设备待验**：真实新通道收码与归属确认待验。 |
| 21 | 飞书真实网关连接 | **局部工程**。原飞书发送器及签名/回执路径通过受控传输检查，未连接真实网关。 待：未取得本候选真实通道与网关回执。 证据：transport；security。 | **待验**。投资消息需先解除H01并接真实审批；自检仍受原请求授权。 | **生产待验**：真实网关连接、签名与接受回执待验。 **设备待验**：网关接受不代表手机收到，设备证据仍待。 |
| 22 | 用户手机实际接收消息 | **待验**。界面与日志明确receiverConfirmed:false，网关接受显示为接收未确认。 待：没有真实设备接收证据，未实现可虚构的确认状态。 证据：ui；ledger。 | **待验**。工程不伪造receiver-confirmed；若有正式设备证据须依真实契约接入。 | **生产待验**：本候选实际发送与对应网关回执待验。 **设备待验**：用户手机实际收到消息待验。 |
| 23 | 验证码发送及输入验证 | **组件范围已验**。原/api/auth/code六位授权码通知已复用独立私密安全队列；原10分钟兑换、最长5分钟派发、当前grant/权限复核。8反例0/8→8/8，关联48/48及HTTP3/3。 待：真实网关、手机输入及全部安全用途仍分别待现场。 证据：security；transport。 | **独立流程**。验证码沿原独立安全流程，不借投资P0或A/B/C规则权限。 | **生产待验**：正式验证码签发、请求绑定和失效待验。 **设备待验**：真实私密收码、输入和兑换待验。 |
| 24 | 密码修改及找回 | **局部工程**。原密码修改/找回流程保留并纳入既有隔离回归。 待：真实账户改密/找回全流程待验。 证据：security；persistence。 | **独立流程**。密码身份流程沿原安全授权，不因投资订阅或P0扩大权限。 | **生产待验**：正式账户改密、旧新口令与保存读回待验。 **设备待验**：真实设备收码、输入及重新登录待验。 |
| 25 | 设备授权 | **局部工程**。原授权码通知与grant存活、角色、原到期及当前请求权限绑定，已兑/撤权/替换后不再外发。 待：正式跨设备签发/兑换和设备接收仍待现场，原授权流程保持。 证据：security；persistence；transport；authority。 | **独立流程**。设备身份流程沿原授权；投资消息仍按当前身份和规则复核。 | **生产待验**：正式设备审批、撤权及持久化待验。 **设备待验**：真实新增/被撤设备行为待验。 |
| 26 | 双端设置同步 | **局部工程**。两个已登录HTTP客户端共用原配置，修订CAS、冲突保留草稿、重新登录/读回已有证据；父版助理1440/390浏览器曾通过。 待：当前精确候选的双端浏览器待远端CI，不移用父版通过。 证据：preferences；ui；persistence。 | **独立流程**。设置同步不等于规则事实接通；保存后的偏好须由同一原发送流程消费。 | **生产待验**：正式主实例配置保存与两端读回待验。 **设备待验**：用户真实电脑/手机同步与冲突处理待验。 |
| 27 | 网络中断及恢复 | **局部工程**。未知回执保留占位且不自动补发；等待过期/撤权、晚到回调和重复结算有隔离验证。 待：真实断网/恢复与完整业务链待验。 证据：transport；runtime；ledger。 | **待验**。未知历史仍交规则拒绝重复；H01不能使未知或重启遗留恢复发送。 | **生产待验**：正式断网/恢复及持久状态待验。 **设备待验**：断网恢复后的实际接收和不重复待验。 |
| 28 | 发送失败及未知结果处理 | **组件范围已验**。旧日已启动消息的合法迟到回执可归档且不覆盖当天索引；未知不重发，2个午夜反例0/2→2/2。 待：全部producer回执迁移及真实断网现场仍待。 证据：transport；ledger；runtime；capture。 | **待验**。仅完整证明的明确失败链可投影rejected；实际批准重试还需H01及真实规则。 | **生产待验**：正式失败/超时/矛盾回执状态链待验。 **设备待验**：实际收到与网关记录逐条对应待验。 |
| 29 | 后台重启恢复 | **局部工程**。五报告跨日记录在实际原写者、真实临时文件和新Node进程读回通过；旧unknown/accepted占位保留，相关83/83。 待：真实容器/私有卷/唯一正式实例仍待；一致旧快照回退不能由内部摘要认证。 证据：persistence；ledger；authority；capture。 | **待验**。重启不恢复旧进程发送许可；跨日完整历史和可信生产接线仍待。 | **生产待验**：正式后台停启后配置/台账/去重保留待验。 **设备待验**：重启后双端状态与通知不重复待验。 |
| 30 | 容器回收及持久化恢复 | **待验**。单文件校验可拒绝已观察到的回退、结构损坏和未确认写入；不把这称为完整容器恢复。 待：真实容器回收、独立持久卷和备份代次未验证；冷启动前一致旧快照不能靠同一文件自证。 证据：recovery；persistence；ledger。 | **待验**。规则完整历史与活动预留不得因容器恢复归零或复活；真实接线仍待。 | **生产待验**：正式容器回收和原私有卷恢复待验。 **设备待验**：恢复后实际双端状态及不重复接收待验。 |
| 31 | 正常升级后配置保留 | **局部工程**。旧索引与缺归属记录原样保留；新增history与index绑定，失败不抹成空历史。 待：回退须停写保全同版pushgov并核验旧写者兼容，不能直接旧代码继续写或删archive。 证据：persistence；recovery；catalog；capture。 | **待验**。升级后的规则版本固定、旧预留处理及真实事实接线待总管集成。 | **生产待验**：正式升级回执与私有配置/台账保全待验。 **设备待验**：升级后实际双端登录、设置和接收待验。 |
| 32 | 唯一推送主实例检查 | **局部工程**。保留原主副角色和权限代次；出队等待期间主→副→主仍阻断旧任务。 待：正式节点数量、跨节点唯一发送及部署权威未核验。 证据：transport；authority；runtime。 | **待验**。规则或P0批准不授予主实例身份；原实例授权及H01仍需正式集成。 | **生产待验**：唯一正式推送主实例待现场核验。 **设备待验**：多实例情况下不重复接收待验。 |
| 33 | 历史推送效果统计 | **待验**。保留旧研究与消息元数据，不把网关接受或已读当收益标签。 待：缺成熟样本，未认证历史胜率、净收益或策略晋级。 证据：recovery；ledger。 | **待验**。历史消息身份、完整归属/时点与真实结果关联待核实。 | **生产待验**：正式历史数据连续性和成熟结果待验。 **设备待验**：实际消息接收证据不能替代效果统计；本项仍未签收。 |
| 34 | 敏感信息保护 | **组件范围已验**。配置接口不回显密钥；日志白名单不存正文/OTP；授权不能改投公共通道，调度诊断不泄露机器人/签名/验证码。 待：正式配置、日志与通道的现场保护待验；精确候选复验另记。 证据：security；ledger；authority；transport；ui。 | **待验**。真实规则隐私等级、用户/账户和通道归属需可信输入，缺失不得放行。 | **生产待验**：正式密钥存储、日志脱敏及权限隔离待验。 **设备待验**：实际收件范围与私密展示待验。 |
| 35 | 双端完整 UI 及业务联动 | **待精确候选**。cdcb精确检查点两套完整UI通过，settings/assistant1440/390、K线320/390/1366及所有后续47脚本入口实测成功。 待：本轮新增后台归档/授权码后的新精确SHA仍须完整UI；真机现场另验。 证据：ui；kline；preferences。 | **待验**。UI预览/诊断存在不等于H01、可信事实或全部生产者已接通。 | **生产待验**：正式完整Node实例及双端业务联动待验。 **设备待验**：用户真实电脑/手机完整流程待验。 |
| 36 | 全量回归测试 | **待精确候选**。本轮冻结全量9961项：9957过、0败/取消、4条件跳过；源码前后相同。前检查点cdcb远端9922/9922及6工作流完整成功。 待：新SHA自己的远端全量和完整UI仍须回读；历史结果不挪用。 证据：recovery；ledger；ui；kline。 | **待验**。固定规则联探针证明H01阻断；规则专项测试或隔离替身不能替代生产联调。 | **生产待验**：原生回归不证明生产部署、持久卷或现场完成。 **设备待验**：浏览器隔离回归不证明真机接收或现场恢复。 |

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

归属与完整状态链投影、固定规则只读联测；H01、跨日完整历史及真实生产者未完成。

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

父版助理1440/390浏览器曾通过；当前本机启动被socket权限阻断，新精确UI待远端。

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

## 保存与恢复边界

由总管统一合并、部署与最终验收。本候选未生产发布、未真实外发、无真机接收认证。升级或回退只切代码，保全原私有设置、账户/订单/账本、研究与通知记录，不用旧数据卷覆盖新记录。
