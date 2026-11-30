# 第二份：真实事实适配与原生产者迁移设计

审查日期：2026-11-30。只读静态设计，不是生产接通或发送验收。

第二份固定检查点：`cdcb7513d160a9df61a60ddfe729aa79be728d53`。
第一份固定本地规则：`/workspace/scratch/58a117ba9138/fayo-rules-recovery`，提交 `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb`，`RULE_SET_VERSION=2026-11-30.2`，未发布；未修改任何规则文件。

## 结论

真实事实读取、生产者事件封存、准确归属、同步证据快照、审批档案读取、时效配置读取及原入口逐项迁移，都能作为独立工程推进。H01 只涉及“这次合法队列预留已经落盘后，如何在同版本规则复查中继续同一次尝试”。不能把其他未实现工作并入 H01。

目前已找到可复用的正式代码接口：原新闻 journal、生产信号 journal、原 paper account 服务、风险生命周期、配置校验和原任务状态；它们证明的范围各不相同。未发现满足固定 `.2` 本条正文/用户/事件版本绑定合同的生产 `source-review`、`strategy-review`、`risk-review`、`model-validation` 存储或读取接线；也未发现用途级“已批准 `timingPolicies`”档案。生产目录中的同名研究阶段、UI 选择器、原 quote 用途校验或信号指纹都不能补成这些记录。

未读取用户真实生产凭据或私有数据内容；“可读取”指已有正式代码接口及其校验能力，并不证明当前部署有满足条件的记录。本次没有运行 server、发送飞书、运行 CLI --send、更改配置、改生产/测试文件或重跑套件。根代理正在单独修 `/api/auth/code` 的安全队列接线；该修复不纳入本报告固定检查点的完成结论。

## 文件与覆盖

- `MIGRATION_TABLE.md`：28 类生产者、2 类传输边界；每类列出确切入口、原门禁/证据、缺哪种审核与迁移语义。
- `CALLSITES.md`：99 个具名调用点逐项定位，另补 6 个回调/成员调用/别名接线。
- `callsites.json`：固定提交的完整调用表达式及函数作用域，便于复核原参数。
- `producer-groups.json`：迁移表的结构化版本，所有 99 个调用点均归组且无重复。
- `scan-producer-calls.cjs` / `build-migration-table.cjs`：只解析固定提交源码并输出 scratch 审查文件；不加载业务模块、不联网。

静态扫描覆盖受版本控制的 V6_BO JavaScript；排除 tests/public/node_modules、浏览器测试 fixture 和维护用 `_test/_scan/_fix/_patch`。使用本检查环境 Node 内嵌 Acorn 解析，0 个解析失败。调用点不是业务功能数：其中含上游缓冲入口及下游传输边界。补充审查核对 `pushWecom=pushAll`、OTP callback、holdings 注入、plan→risk 桥、CLI fetch 和 WebPush，避免只搜索 `pushAll(` 漏掉旁路。它不是任意动态函数别名的形式化完备证明。

## 一、固定 .2 规则实际要求

规则依据为第一份 `V6_BO/src/core/push-rules/index.js`；第二份适配入口为 `V6_BO/src/server/assistant-catalog-rule-adapter.js` 和 `investment-assistant-policy.js`。

| 合同 | 规则实际要求 | 当前可做工程与缺口 |
|---|---|---|
| 原消息 | schemaVersion、messageId、eventId、整数 eventVersion、明确 change/purpose、生成/到期原时点、精确正文、合法 ruleIds | producer 原点冻结，聚合最终正文稳定后再算 digest；重试不刷新时点/版本。当前多数 legacy caller 只交字符串。 |
| 当前授权 | userId/authorized、channel.authorized、private ownerId==userId；部分规则另需 accountId/systemId | 复用 config verify + role/epoch/channel revision，但稳定用户、系统和账户归属不能凭“本机单用户”猜。 |
| 触发 fact | 由可信 resolver 返回 `kind=fact,status=verified`，含 sourceRef、sourceKind、原 observedAt、同 event/version、各 ruleId 的布尔 assertion；持仓/账户/系统规则核对 owner | 已有原档可读取；需要原事实所有者的真实校验与准确字段映射。哈希完整性或格式校验本身不能生成 verified。 |
| source-review | 非 OTP 必需；同 messageId/payloadDigest/event/version/user；`current=true`、observedAt>=generatedAt、status=passed、coverage=complete、合法 violations | 未发现该正式档案。原 `prepareRecommendationDelivery` 没有 recommendationRows 时仅返回 other-purpose，不能取作 source 审核通过。 |
| strategy/risk review | execution_hint、A04、以及一般投资类消息需本条绑定的 passed；risk-review 还绑定 accountId | 未发现同 `.2` 合同正式档案。原信号风险/账户门禁有较窄证明范围，不可直接改名。投资类 historical_research 也不自动豁免。 |
| 风险告警豁免范围 | purpose=risk_alert 且全为非 A04 的 A 类规则，可不要求策略/风险 passed；明确 rejected 仍不能忽略 | 这不豁免 source-review、原触发 fact、归属、TTL、历史和生命周期；entry机会不能伪装risk_alert。 |
| 模型 | modelDriven=true 且 execution_hint 要本条 model-validation passed | 模型评分、已训练权重或普通样本计数不是独立验证。 |
| 新机会 A04 | 任一 A04 请求展开全部九项，全部必须 true | 保留原市场/板块/策略/量价/不可交易风险/反证/时效/独立风控/参与与失效条件；不能用“高分”代替。 |
| 历史 | previousDeliveries 必须完整且状态可核验，最多 10000；同用户/账户/事件/版本去重 | 另一代理处理跨日保全。损坏、缺账户或超过容量不能当空历史、截断或删除自身预留。 |
| 更正/解除/重开 | 原消息链接、实质变化、确认解除，部分场景需原状态迁移 previousEventVersion | 可映射原risk lifecycle；消息修订不能独立增版本以逃避去重。 |
| 最终队列 | 当前 `.2` 把同版本 queued/accepted/unknown/receiver-confirmed 判重 | 这是 H01。此报告不提出过滤自身历史、修改既有版本或伪造明确失败。 |

## 二、已有原记录：哪些可同步读，哪些仍必须拒绝

| 正式入口 | 同步性与已有依据 | 可以证明 | 不足与拒绝边界 |
|---|---|---|---|
| `news-evidence-journal.readJournal`；server `newsEvidenceCurrent`/`newsDecisionAllowsItem` | 同步；私有目录/文件权限、连续序号/hash、原版本/撤回、同内容和真实发布时间字段 | 哪一版来源声明何时被本机收到、当前是否被替换/撤回；已有消费层会复查引用文件与链 | FLAGS 原为 independentlyVerified=false/canNotify=false，含 SOURCE_NOT_INDEPENDENTLY_VERIFIED；provider-summary 仍只是摘要。不能当官方政策或完整独立真实性审核；缺publishedAt拒 news_digest时效。应直接复用现有门禁，不增重复层。 |
| `production-signal-journal.readEvidence(root,{date,code,id})` | 同步精确读取内容寻址记录；校验 archiveHash、原 signalFingerprint、code/date/id | 原策略版本、触发时点、报价/条件/输入快照及其明确 missingReasons | 读者还须校验 recordedAt/triggerAt 不晚于当前/决策截点，保留 partial/observation 状态；指纹不认证供应商，不提供本条source/strategy/risk review。无精确id不得用分页首条替换。 |
| `paper-application-service.read()`；server `_paperAuthority[key].read()` | **同步**；快照指纹、订单reducer、成交/账本/资金一致性、原对账和防御事件链 | 原 paper account 的真实内部状态/版本、成交事件和限制；可供最终复查 | paperOnly/brokerConnected=false；不是券商持仓、外部托管对账或新交易许可。必须绑定原账户与epoch，不能把任何被用户提交的对象当service读取结果。 |
| `buildAccountSafetyRiskEvidence` | 同步纯投影，消费上项同一book；核对defensive receipt与原approved release | 原新增敞口被阻、明确批准解除与同版对账 | 已有 `last.approved=true` 只用于该次原账户防御解除，不能借给推送/source/timing审批。reconciliation的now是本次计算时刻，不能冒充历史首次风险出现。 |
| `risk-alert-lifecycle.read()` | **同步**；原私有风险状态、版本、分组/事件及回执校验 | 原active/resolved/未知观察缺口、持久事件身份和发送状态 | 生命周期事实不是本条完整source-review。恢复条件不能因缺数据而成立；不能借新事件id掩盖旧unknown。 |
| `paper-plan-observation-store.read()` | **异步**；校验manifest、批次链、记录与alerts派生、revision/时间顺序 | 原条件观察确曾持久化，非发送/成交 | 不能直接作为同步resolveEvidence。须在原worker/producer等待真实完成，冻结已校验snapshot与revision，再用原代次/当前状态校验拒绝陈旧快照；不得发Promise或以status缓存代替。 |
| `runWorkspaceJob` 读取shortline/research档案 | **异步worker边界**；原研究归档有自身校验 | 对应原冻结计划、原研究事件、最早本地记录时间 | worker完成只证明研究读取，不批准通知；不能伪造历史recordedAt/回填旧时点；原研究canNotify=false不变。 |
| `stock-observation-store.readObservedStock` | 同步；按原asOf读观察链、原recordedAt/observedAt、hash | 本机已保留的历史研究数据及版本 | researchOnly/verifiedLive=false/canNotify=false；不能升级为当前行情或已验证fact。 |
| `userConfigStore.verify`、noticeAuthorityVersion、feishuChannel、当前actor/session | 同步原配置完整性/修订、主副角色代次、选定通道与请求会话 | 当前“是否允许该人/该实例/该通道做原动作” | 配了Webhook不证明owner，TTL批准或来源核实；OTP account HMAC是进程内请求绑定，不能用作稳定跨日userId。 |
| `HD.raw`/`fastStockWatch.read()`/assistant preferences | 同步当前手工申报/关注列表及设置 | 当前订阅相关性，用户原手工数据 | 不证明券商持仓。HD原编辑时间不是市场观察时点。撤销订阅后旧稿必须拒；不能从行里取任意用户归属。 |
| `taskState()` | 同步内存投影；lastAttemptAt由原task writer记录 | 本进程某次任务尝试/成功/empty/fail原事实 | 非持久事件审批库；无完整系统离线或独立监控证据。GET时钟不能替代attemptAt。 |
| 原OTP/AUTH_CODES | 同步Map，原exp与对象/摘要/请求身份；安全队列当前配置与lease | 本次主动挑战仍存活且未兑换/替换、原期限 | 仅该请求流程；不作为一般系统通知审核或A07任意子类授权。root独立修AUTH_CODES普通队列旁路。 |
| 原assistant dispatch index | 同步原归属与迁移记录投影；跨日补强由另一代理完成 | 原队列/网关/unknown历史 | 不得截断历史、从pushLog文本补造用户，或把gateway-accepted当手机收到。 |

### 稳定身份是独立缺口

`.2` 的 userId、channel.ownerId、accountId、systemId 与源码里的 pool/pre、编辑令牌、设备授权或webhook配置不是天然等价。既有 `sensitiveOtpScope` 使用带临时密钥的账户/通道摘要和当前client绑定，目的是挑战撤销，不能拿来作跨重启稳定用户历史键。

最小工程接口应从原账户/配置权威读取一个已建立的持久owner/system映射，并把权限代次独立记录。若现有部署没有该映射，必须显式报 OWNER_BINDING_UNAVAILABLE；不可硬写“owner”、用当前会话冒充历史用户、导出密码/电话摘要、或在每次重启换一个userId清空去重。新增原配置字段或迁移需要在主线明确的原账户初始化/修订流程实施，不由本只读审查变更。

## 三、真正的审核及TTL缺口清单

1. **事实声明与ruleId映射**：旧producer从未保存 `.2` 的逐rule布尔assertions。可从原记录计算受限、可复核的事实，但必须由对应原事实/规则所有者定义含义，不能适配器见数据非空就设置verified。来源“当前未撤回”与“事件已核实重大”是不同事实。
2. **完整source-review**：需要真实审核者/可信原模块对最终消息及所用全部来源进行审核，保留messageId、固定版本payloadDigest、userId、eventId/version、原observedAt、current/expiry、coverage=complete、violations。当前生产桥没有其writer/reader。实施持久格式/读取能力可以先完成，不能预填passed来过测试。
3. **策略、独立风险、模型验证**：原quote/negative-news/risk限制继续作为必要门禁；它们未绑定新最终摘要的payloadDigest，不自动覆盖全部消息。生产 `createProductionSignalEvidence` 归档和 `validateSignalEvidence` 结构自洽不能当成已由独立审核者签出的消息批准。审核拒绝须保留，不能被投影降成missing后再放行。
4. **用途级批准时效**：`.2` 仅检查传入 timingPolicies[purpose].maxAgeMs 为正数；“批准”是生产调用方必须保证的信任边界，不能把任意数值或测试fixture叫approved。现有server创建bridge未传此provider，亦未找到正式审批存储。
5. **每条事件稳定身份、生命周期、原时点**：大部分legacy入口传文本；盘中及paper合并器当前没有完整每源事件封存合同。可先补原引用/冻结版本/原因清单，不等待H01。
6. **同步最终复核**：同步resolver需读取同一已校验原快照；异步研究/plan档案必须在发送前预读并完成原revision/epoch有效性验证。读取失败、权限变动、未完成、过期、对象换版和fixture都返回缺失/拒绝，不能“最后一次可用”替代当前授权。
7. **单producer覆盖与transport范围**：普通caller尚未经过assistant一次性grant。CLI独立进程无server内存scheduler；WebPush是独立订阅与transport。只能逐项明示接线和状态，不能靠central函数存在就宣称全部迁移。

| 用途 | 固定 .2 的时效基准 | 可直接沿用的原硬限制 | 不能当批准TTL的现有值 |
|---|---|---|---|
| execution_hint | 同一原quote.quoteAt + 15000；原推荐证据门禁 | 既有15秒、原来源用途、冲突/停牌/正成交、同交易日 | 不能借queue时间、候选刷新时间或另一张quote续期。该15秒不用新增普通用途maxAge。 |
| account_otp | 原request.createdAt/expiresAt；原请求仍active/current | 原privateOtp 5分钟、AUTH_CODES原10分钟（按各自challenge合同） | 显示minutes不决定到期；重发不延长；普通sender不能复用此豁免。 |
| historical_research | 原historicalAsOf与明确historical presentation；还受原message expiresAt限制 | 日期与原采集/记录顺序、原non-current文字 | 不是无期限许可，也不豁免source和投资审核。 |
| news_digest | 所有匹配fact记录中最早publishedAt +批准maxAge | journal发布/接收/修订顺序和当前revision | 新闻3日可见缓存、读取时钟、周末汇总窗口、NEWS风险快照5分钟均不等同用途批准。 |
| report | 匹配fact最早observedAt +批准maxAge；P3还需用户开启的北京时间发送窗口 | assistant原5分钟发送窗和交易日历可作为schedule上界 | schedule窗口不是全部数据已新鲜的证明，也不是report.maxAge审批。 |
| risk_alert | 原风险触发fact observedAt +批准maxAge | 价格相关风险继续15秒、同日/时段/当前账户复核；非价格风险也保留原current条件 | 原risk cooldown/MAX_DAILY/queue confirmation不等同事件TTL；不能给所有risk默认1天。 |
| security_notice | 真实安全事件原observedAt +批准maxAge | 原请求/配置revision/actor存活；秘密不出正文 | 不能把OTP期限套给密码变更结果、设备放行等不同用途。 |
| system_alert | 真实故障/恢复原observedAt +批准maxAge | 原任务状态/当前仍故障、正式恢复回执、主实例 | 发布“15分钟卡住”检测阈值、健康每日一次或机器人1200ms间隔不是消息TTL。 |

建议未来时效provider读取原有修订受控配置/批准档案中的用途、maxAge、批准来源/时间、版本及生效/撤销；由工程检查这些原字段再投影规则所需的maxAge。未知/冲突/撤回/未来批准/错用途仍拒绝。本报告未添加该记录、未推荐具体新TTL数值、未更改用户配置。

## 四、最小可落地分阶段方案

### 阶段A：原事件与归属准备（不依赖H01）

以本表为固定覆盖基准，为每个producer保留稳定producerId、原eventId/version/change、原生成/截止时点、原来源引用、用途、owner/account/system、内容及原门禁返回。只在生产者已经取得真实原记录后生成，不从前端预览重建。优先原身份/权限和当前AUTH_CODES安全旁路，随后原risk lifecycle、news journal、production-signal journal，最后文本聚合报表。

主线可先实现只读消费和明确阻断原因，并在原私密诊断中显示哪些原输入已就绪。不要添加无消费的重复news helper。每个producer实际接线到统一入口前，标注“原门禁运行，统一审核尚未迁移”，不宣称完成。

### 阶段B：生产证据bundle与真实审批reader（不依赖H01）

原producer在异步读取完成后，封存精确最终正文与有来源的原输入，建立有界bundle。`buildRuleInput(event,context)`只读取backend拥有的bundle id及当前授权/完整历史；忽略/拒绝message请求中自带的record正文、approved、sourcePolicy和任意ruleId声明。

`resolveEvidence(id)`在同一次review中提供从原权威验证的不可变记录，按id精确定位、拒fixture、当前已撤/已替换、错事件/版本/用户/账户、未来/过期及异步返回；不能创建缺失review。`timingPolicies()`读取真实已有批准记录，不设“暂时默认”。若只有原事实但没有审查，返回具体insufficient原因；此状态本身可验收为工程正确保守拒绝。

现有 bridge 的“3个函数都存在”只证明接口形状，不能表示证据已经齐全。应区分 reader已接、某次原记录available、审批记录available、规则结果allow、实际发送和设备收到；不以回调存在计业务完成。

### 阶段C：逐producer统一预览/入队/出队审核（大部分不依赖H01）

先完成同输入预览/入队/出队/日志使用同入口的接线和行为反例，确保旧gate都仍执行。当前规则拒绝要显示准确原原因，不改规则、不增版本绕过。切换每批时保持原去重、undo/modDay、task日期闭锁、风险lifecycle、用户静音和明确失败/unknown语义。聚合消息审核以最终实际发出的正文及全部来源为单位；批准后内容改变就重新审核。

不能为“已接通”而立即把全部legacy有用功能关闭，也不能在旁边留一个隐蔽不审通道；应在主线明确每批切换状态与待审批缺口，并保持功能展示/归档。何时将其真实发出，以真实source/策略/风险/时效审批及规则合同齐备为界。

账户安全专用挑战保留独立安全队列、原时效/请求绑定与当前authority；普通system/security消息不得伪装OTP。通道自检保留明确的主动诊断授权合同。CLI是否保留隔离工具或改为提交唯一主实例，需要明确产品范围；不能宣称跨进程限流已经由同进程scheduler解决。WebPush订阅与回执保留原transport语义。

### 阶段D：正式活动预留合同与真实发送验收（依赖H01及真实现场）

待第一份给出正式active-reservation延续合同后，只接该正式版本，不过滤原queued历史。原权威必须证明同一活动尝试、同消息/用户/账户/事件版本/规则版本、原持久序号、当前实例/权限代次；accepted/unknown/终结/重启/撤权/过期/其他任务不能延续。

再对完整生产候选做受控发送、真实网关与设备回执和唯一主实例验证。隔离fixture只验证工程分支，不能成为生产fact、真实消息送达或已发布规则证据。

## 五、未来实施时有意义的边界验证

本次只做静态设计，以下为下一批实施验收目标，未声称运行：

- 当前journal引用被修订/撤回、正文被改、source时间缺失、记录晚于决策截点、坏链、分页遗漏：旧消息拒绝，不能换当前数据续原稿。
- 完整source-review缺失、仅源记录哈希有效、review绑定另一用户/账户/正文/版本、review早于正文、current撤销：不产生许可。
- 真实quote过15秒、当前价格变化、资金/停牌/新闻出现新反证：保留原拒绝；不能因A/P0绕过。
- 异步reader未完成或拒绝、权限在读取期间撤销/恢复、账户epoch/配置revision变化：同步最终复核拒绝；不泄漏unhandled rejection。
- report发送窗有效但来源超过批准TTL、或来源新但发送窗已过：两者任一失败均拒；重试不刷新generatedAt/expiresAt。
- 风险resolved而原recoveryEvidence缺失、同版本unknown、重启旧预留、跨日原queued/accepted：保留原限制；不借missing/新id重发。
- aggregation裁掉原条目、正文排序/内容变动、混有一个未审来源：不能套用此前digest的审核；只记录真正入选事件。
- caller只传manual/force/P0/approved或fixtureOnly：不能获得正式sourcePolicy或额外额度；普通诊断不进入真实触发档案。

## 六、本轮实际验证与边界

实际执行：固定提交AST解析和逐调用点映射，99条全部归组，0解析失败，6处回调/成员/别名补充核查；两份scratch脚本语法检查；文件JSON可解析与统计自洽。生产源码、server、tests、规则、配置均未由本代理修改。没有网络发送、生产数据读取或运行时suite。

剩余阻塞明确分别为：生产事件envelope/稳定归属未全迁移；正式source/策略/独立风险/模型审核档案缺；用途TTL批准缺；异步原证据的同步最终复核合同缺；所有producer与CLI/WebPush范围尚未统一；H01活动预留合同缺；真实现场部署/网关/设备与主实例证据缺。只有其中H01一项属于固定规则活动预留依赖。
