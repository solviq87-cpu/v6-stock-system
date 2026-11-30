# 原权威记录、稳定身份与五类定时摘要接线审计

## 结论与范围

审计基线为 `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`，工作树 `/workspace/scratch/d1231d228727/fayo-integrated`。本报告来自实际源码定向读取和隔离原保存器测试；没有读取正式私有配置值、密钥或运行账户，没有发送外部消息。共享工作树其他代理正在接线，本报告不把其未冻结增量算作基线能力。

原系统已有可复用的新闻版本/撤稿链、原信号归档、原模拟账户与风险事件、模型人工批准及撤回复查、配置修订和最终发送撤权检查。它们各自证明的范围不同，不能合并成一份并不存在的“该最终消息全部审核通过”。原系统在本轮以前没有独立稳定的用户/逻辑系统身份，也没有在私密通道确认后保存稳定 owner 绑定。

本组已完成的代码增量仅为稳定身份及原 access 加载器校验：首次身份只能由原成功身份核验动作准备，用原保存器写入；普通加载、登录和测试发送不创建身份。旧消息和旧账户归属保持未知。39 项关联测试实际通过，0 失败、0 跳过、0 取消。源文件清单、哈希和测试命令见 `identity-after-strict.json`，原始 TAP 见 `identity-after-strict.tap`。server / Feishu 原动作接线由总管负责，不能用本组单元/保存器结果替代其 HTTP 结果或生产验收。

## 1. 当前规则桥实际状态

| 入口 | 已有保障 | 不能据此声称已完成的内容 |
| --- | --- | --- |
| `server.js` 的 `investmentAssistantPolicy = createAssistantPolicyBridge(...)` | 传原配置与 `prepareRecommendationDelivery`；原检查仍先执行 | 基线未传真实 `buildRuleInput`、`resolveEvidence`、`timingPolicies`，没有完整生产证据适配 |
| `src/server/investment-assistant-policy.js` 的 `loadRepositoryRules`、`createAssistantPolicyBridge` | 固定规则文件指纹；同步原审核；最终文字必须保持一致；暴露证据适配就绪状态 | 回调存在或原报价检查通过不等于 source / strategy / risk 记录齐备 |
| `src/server/assistant-catalog-rule-adapter.js` 的 `reviewCatalogRules` | 精确事件、消息、最终全文、版本、时间；禁止 Promise 与测试夹具证据；逐 ID 解析；私密 owner 与 scope 匹配 | 不能用测试规则 ID、当前登录者、临时随机 ID 或常量 `passed` 补真实来源/审核 |
| `src/server/assistant-send-authority.js` | 原审核在授予、领取及最终 beforeSend 重新执行；WeakMap 一次性能力；重启不恢复授权 | 序列化优先级、历史标记或新稳定身份不授予 A / P0、不证明唯一主实例 |

目录规则 `.2` 的正式安装/钉住以及 H01 活动预留合同由独立规则专项负责；本组没有改规则、删历史预留、增加版本来绕过未知结果，或将消息回执提升为设备收到。

## 2. 稳定身份审计与已实现增量

### 原数据能证明什么

- `src/server/access-settings.js` 原来校验 `salt/hash`、view、phone，并沿原路径加载/迁移 JSON；没有可复用的稳定 UUID/创建时间。原 `setAt` 随密码操作重写，不能作为稳定身份。
- `server.js` 原 `ACCESS_FILE`、`saveAccess`、`saveAccessOrRestore` 是唯一保留的写入链；setup/change/reset 的 `...previousAccessSecret` 保留未知字段，适合保留新增身份字段。
- 密码 hash/salt、phone 标识、token、deviceId、`machineKey()`、`owner-recovery.accountBinding`、`sensitiveOtpScope` 和 `noticeAuthorityVersion()` 都有各自授权/撤权用途，不能改称稳定用户或系统 ID。特别是原恢复授权绑定随凭据变化，不是历史 owner。
- `src/server/feishu-settings.js` 原 pending owner 绑定的是请求 token 与账户验证态摘要；成功 `confirmPrivate` 原来只提交 proposal 和清除 pending，没有保存稳定 principal 关联。
- 原 private bot ID 的摘要只能确认当前接收目标未被替换，不能用它产生用户身份，更不能将旧消息倒填归属于当前用户。

### 本组新增 API

新模块：`V6_BO/src/server/assistant-principal-identity.js`。

```js
readPrincipalIdentity(access, {now} = {})
preparePrincipalIdentity(access, {verifiedAction, verifiedAt, verify, randomUUID} = {})
preparePrivateChannelOwnerBinding(identity, {channelId, channelRevision, verifiedAt, verify} = {})
verifyPrivateChannelOwnerBinding(binding, identity, {channelId, channelRevision, now, eventAt} = {})
```

原 `access.json` 新增可选 `identity` 字段，精确结构为：

```js
{schemaVersion:1, principalId:'principal-'+UUIDv4,
 systemId:'system-'+UUIDv4, revision:1, establishedAt:serverVerifiedTime,
 establishedBy:'initial-setup'|'change-password'|'reset-password'|'private-channel-confirm'}
```

两枚随机 UUID 独立生成，拒绝相同值、错误版本/variant、非字符串与生成器异常；不派生自密码、电话、通道或机器名。`revision` 是身份记录版本，不是随密码改变的 auth generation。已有正确身份在密码改变、找回和私密通道确认时保持不变；旧 access 没有 identity 时返回未知；已有空值/坏值拒绝再生。

`prepare*` 无文件写入和输入 mutation；只能在已通过原认证的动作内调用，并要求同步 `verify()` 两次严格返回 `true`。异步 Promise、对象、真值、异常均不能授权。调用方应提供当前原 auth generation / primary epoch / 路由修订的重验谓词；不能把“一次性消费验证码”函数直接作为需要执行两次的谓词。

私密 owner 绑定由总管放入原 config 的 `feishuPrivateOwnerBinding`，精确结构为：

```js
{schemaVersion:1, principalId, systemId, identityRevision,
 channelRevision, channelDigest, verifiedAt}
```

`channelRevision` 必须是原实际私密通道修订；`channelDigest` 为带域分隔符的实际 bot ID SHA-256，不包含 webhook、签名 secret 或 token。每次消费核对当前有效 bot ID、修订、principal、system 和身份修订。配置来自环境时，环境目标变化即使没有人工提高修订也会因 digest 不同拒绝。`eventAt` 指原消息生成时点；早于身份或该通道绑定的消息拒绝归属，不能拿当前时间替换。

严格记录边界只接受 Object/null 原型、精确 `Reflect.ownKeys`、固定 own enumerable data descriptors；拒绝 Proxy、getter、隐藏字段、symbol 和自定义原型。读取顶层 `access.identity` 同样不执行 getter。返回最小冻结标量快照，兼容原 JSON 加载路径。

`src/server/access-settings.js` 只增加对现存 identity 的严格读取校验。没有 identity 的原 schema 继续加载和迁移；坏 identity 进入原受控恢复错误，不静默创建新账户。未新增数据文件、writer、机器人或后台。

### 原动作接线及失败边界（总管实施）

| 原动作 | 允许准备/保留身份的时点 | 必须保留的失败行为 |
| --- | --- | --- |
| initial setup | 原 setup authority 和密码有效后，原 access save 前 | save 失败恢复原内存/磁盘，不采纳未落盘 identity |
| change password | 原密码/私密验证码核验成功后 | 原 gen 轮换、会话撤销和 rollback 保持；稳定 principal/system 不轮换 |
| reset password | 原 reset grant 或恢复授权真实成立后 | 保留恢复标识前置、预留/释放、原落盘回滚；不绕过已有恢复规则 |
| private confirm | 原 pending owner、ticket、候选通道验证码和现有权限全部核验后 | 先确保原 access identity 保存成功，再在原 config CAS 中原子提交 route + owner binding；access 失败不切换 route |
| load/GET/login/unlock/test/probe/challenge | 不创建 | 保留未知，不能用测试网关接受代替核验 |

两个原私有文件之间没有新造跨文件事务：若 access identity 已保存但后续 config CAS 失败，身份可以存在，但新路由/绑定没有生效；原有效通道和原 config 留存，通知审核保持拒绝缺失绑定。不能在这种情况下声称通道切换成功。

### 验证证据

修前实际调用原 `loadAccessSettings` 读取隔离目录：legacy 无 identity 保持未知；坏 identity 原来被未校验接受。两类原文件字节均未改变，见 `identity-before.json`。修后同一加载器拒绝坏 identity；新的 helper、真实原保存器、原 config CAS 与保存失败回滚共同通过 39 项关联测试。

新增专项覆盖 14 个测试，关联原 25 个测试断言保持。涵盖：真落盘/重启、0600、旧字段保留、密码变更身份稳定、合法原动作、无权/撤权、随机数异常、坏记录不可重建、恶意对象不执行 getter、路由/版本/时间/旧消息错配、CAS 拒绝旧修订、access 保存失败不污染原字节。三文件语法检查和定向 diff 检查通过。没有运行或声称新的全量回归、生产迁移、真实收件确认。

## 3. 原账户身份与 owner 是两件不同的事实

`src/core/paper-application-service.js` 的 `createPaperApplicationService().read()` 同步读取原模拟账户，校验 schema、摘要、reducer、账本与 reconciliation，最大 20 MiB。`src/core/account-equity-evidence.js` 的 `authorityOf` / `accountEpochOf` 复用原 `accountId` 与由 initialCash、archives revision、legacy 初值等计算的重置 epoch。它们能够防止跨账户/重置混用，仍明确 `paperOnly:true`、`brokerConnected:false`。

pool/pre 等原账户命名空间与 research workbooks 的 main/demo/custom book 不同；既有账户/研究簿 ID 不是稳定用户身份。基线没有 accountId→principalId 的可信授权关联。本轮身份建立不能自动宣布所有旧账户和历史都属于该用户。五类通用摘要若没有个人账户内容且规则允许，应如实 `accountId:null`；不得为了过审核编造 global/owner account。

## 4. 原审批记录可复用的实际范围

| 记录/函数 | 原字段、独立性与撤回 | 可复用范围 / 禁止替代 |
| --- | --- | --- |
| `public/nova/shortline/learning.mjs` 的 `learn:decision` | 五阶段检验、validationFingerprint、候选、reviewer、reason、approvedAt、版本、权重/threshold；保留驳回与旧版 | 模型/策略参数人工批准；reviewer 为录入归因文字，不是已认证稳定 principal；不是某条最终推送的审批 |
| `src/research/shortline/store.mjs` 的升级校验 | 原 archive revision/编辑者/replica 检查；数值模型要求封存 prospective trial、独立 cohort、原 `readProspectiveReview` 风险评审 | 原模型晋级权限；不把 HTTP 客户端对象或 `authorizedRole:'edit'` 变成 owner/消息批准 |
| `public/nova/shortline/sample-quality.mjs` 的 `approvedModelEvidenceReview` | 原训练 cutoff、source IDs、原批准链；源修订/撤回要求重新验证 | 当前该已批准模型证据仍有效；不能保证任意未来预测、校准概率或当前消息 |
| `src/server/approved-factor-cache.js` 的 `read/tick/projectApprovedFactors` | 同步冻结缓存；原权限 epoch、输入文件 revision；原 worker 异步读档；训练 cutoff/标签可知时点/同 t 日与相邻 t+1 校验 | 已批准 t+1 research ranking，`canTrade:false`、不变更原打分和门禁；15 分钟是缓存 TTL，不是推送用途批准 TTL |
| 原 paper defensive release / `buildAccountSafetyRiskEvidence` | 原账本版本、释放/对账回执、账户条件 | 该原风险处置/账户事实；`approved:true` 不可泛化成新闻/源/消息风险批准 |
| `src/core/source-commercial-evidence.js` | 精确 route + purpose + observed/effective/expiry + documentSha256，最新声明含 revoked/restricted，<=32 licenses/<=24 cost rows | 操作者声明的来源用途档案；始终 `independentlyVerified:false`、`licenseGrantsRuntimePermission:false`、`actualAuthorizationVerified:false` |
| `data-source-lineage.js` 与 readiness audit | 原路由、上游关联、就绪缺项 | 来源登记/关系；不是真实许可、当前有数据、事实可信或 source-review |

因此不能写“没有任何审批记录”，也不能用这些局部记录拼成不存在的最终消息批准。基线尚未找到绑定最终 messageId + 规则 payloadDigest + event/version + user/account + scope/时效的完整 source-review、strategy-review、risk-review、model-validation 生产写档/读取链；同名研究阶段标记不满足它。也没有找到经原有授权批准、能供 `timingPolicies` 消费的用途 TTL 档案。需由真正原审批权威形成记录，不能由适配器自证通过。

## 5. 可直接复用的有界同步事实入口

| 入口 | 界限和当前性 | 适配建议 |
| --- | --- | --- |
| `news-evidence-journal.readJournal` | <=10000 events，<=128 KiB/file，<=128 MiB总量；权限、sequence/hash chain、修订/撤稿 | 原发布/收到/修订事实；`canNotify:false`、`independentlyVerified:false`；不要每次排队重扫全档 |
| server `newsEvidenceCurrent`、`newsEvidenceAllowsItem`、`newsDecisionAllowsItem` | 当前引用文件 identity 每用检查；有界 metadata 扫描最多每秒一次；变化重载；原 publishedAt 与 eventHash/sourceRevisionId 匹配 | 首选同步当前新闻读取与撤稿重验；不将标题关键字或旧 recency check 当全 source/impact 审批 |
| `production-signal-journal.readEvidence({date,code,id})` | 精确 ID <=600 KiB；校验 archiveHash 与原 ProductionSignalEvidence；列表最多200输出/2000目录项；写入<=16 MiB | 原信号策略版本、触发、报价、条件及缺失项；不可用最新一条填补缺失历史 |
| 原 `_paperAuthority[key].read()` | 同步原验证账本，<=20 MiB | 原内部模拟账户事实；不是券商账户或新交易授权 |
| `risk-alert-lifecycle.read` | accountId/accountEpoch 精确域；<=32 MiB/2000groups/20000events；状态/版本/回执 | 原风险 active/resolved/reopened 历史；未知不能当解除 |
| `approvedFactorCache.read({day})` | 同步当前缓存；原输入修订、原权限撤权与 freshness；原 worker 填充 | 使用原审批后的狭窄研究投影，不阻塞扫描64 MiB档案 |
| `userConfigStore.verify()` | 原磁盘与内存相等、修订检查 | 当前配置完整性；不是用户/通道 owner |
| 当前 preferences、HD.raw、`fastStockWatch.read()` | 原设置/手动记录 | 当前相关性筛选；手动持仓不冒充券商真实持仓 |
| `taskState()` | 原有界进程内 task 状态、lastAttemptAt、错误 | 本进程尝试/成功/失败事实；不等于持久系统事件、独立审批或重大故障等级 |

`paper-plan-observation-store.read`、`shortlineJob`、`runWorkspaceJob` 等原异步读取不可直接当同步 `resolveEvidence` 回调。应复用原 worker 在已有资源预算内读取并封存投影，记录原 revision，并在最终同步消费时重验当前权限/版本；不额外重复模型或采集计算。新闻风险快照的 5 分钟缓存和关键词不是 news_digest 用途许可。

## 6. 五类定时摘要的真实用途映射

共同入口：`src/core/investment-assistant-preferences.js` 的 `ASSISTANT_REPORTS` / `assistantSchedule`，server 的 `investmentAssistantSnapshot` / `investmentAssistantRuntime`，`src/core/investment-assistant-center.js` 的 `buildAssistantScheduledReport`。

原计划使用真实 A 股日历、北京时间、原 schedule day/key，窗口最长五分钟；竞价不跨09:30、盘前不跨09:25，去重为 `investment-assistant:<day>:<key>`。这是调度窗口上限，不是所有内容的批准 TTL。不可单凭报告名称授予规则、A类或 P0。

| 原 key / 默认时间 | 当前可复用正文及缺项 | 条件式用途映射 |
| --- | --- | --- |
| premarket /08:50 | 现有来源合格的板块/研究新闻；市场聚合与 learning 基线缺封存原时点，不虚补全球/政策事实 | ordinary report；若最终全文仅真实发布新闻，才选 news_digest；历史资料明确 asOf 后可 historical_research |
| auction /09:25 | 原 `S.auction` 的实际原报价日/阶段；按偏好保留板块/研究 | 原竞价事实摘要，不因为09:25就变 execution_hint；旧/不全竞价保持历史/缺失 |
| noon /11:35 | 实际已保留的板块/新闻原证据 | report；午休历史报价标签保留，不能重置为当前可执行价 |
| close /15:15 | 原实际市场/板块/研究可用项；learning 基线 null | report / 明确历史研究；未成熟结果不计算胜率，不凭显示时钟补原价格 |
| evening /21:00，非交易日模式 | 仅实际新闻/研究及明确原日期的材料；nontrading researchOnly | news_digest 或 historical_research 取决于最终实际正文；不是过期行情机会 |

每一种用途仍需要其真实批准 TTL、来源和投资评审；映射不能越过缺失记录。最终 retained body 才决定类别，不能一边裁掉事实、一边保留其授权元数据。

基线 snapshot 中 sector 上限32，候选扫描32，三路新闻各扫描96/保留32，最终可见新闻<=12，实际 `newsDecisionAllowsItem` 通过后保留原 evidence rows。`market:null`、`learning:null`、`holdings:[]` 是明确证据缺口，不用现在时间或手动更新时间充当 sourceAt。原 buildReport 明确传 `candidates:[]`，选股推荐继续由原个股生产者独立受15秒/风控检查。

构造器原 `sourceReference` 拒绝冲突、撤稿、模拟、不合格原时点、未来时间和错日；15秒是展示当前/历史判断，不能当 source-review。news records 保留 publishedAt/receivedAt/evidenceId；sourceAt 是最终实际保留来源中的最早原时点。事件有 eventId、judgedAt、sourceAt、sourceRefs、contentCategories、privacy、researchOnly、`authorizesDelivery:false`、`canTrade:false`，基线没有凭空创建稳定 owner 或 eventVersion/完整规则事实批准。

## 7. 最小实施顺序与交付边界

1. 本轮身份模块与原已成功核验动作接线，建立前向 principal/system/channel owner；原历史不补归属。
2. 复用上表同步当前读取，给最终全文建立准确 event/version/source snapshot 和原生成/有效期，不重复采集/算模型。
3. 由原真实批准机制形成精确消息/用途/版本/时效批准；缺审批保持不足，不在适配器内自行 `passed`。
4. 使用真正原批准的 purpose timing policy；不把调度窗口、缓存 TTL 或报价15秒变成通用批准。
5. 由独立规则专项解决钉住版本与 H01；完整读取原历史和未知回执，不过滤自己预留来制造 allow。
6. 最终仍走原唯一主实例/原权限/原发送器/原限流和去重。飞书网关与用户手机接收证据分别验收。

回退仅限代码，不删除或回写原 access/config、push 历史、账户或研究档案。新字段是原私有存储的附加字段；旧凭据动作通常保留 spread 字段，但向更旧版回退前须核实该精确版本。已有坏 identity 必须走受控备份恢复，禁止用再生成身份掩盖损坏。systemId 是逻辑原服务身份，不能替代原主实例锁和运行 epoch。没有真实生产入口和授权数据时，本轮不能宣称生产身份已迁移、正式规则业务已开放或手机已收件。
