# 绯曜 FAYO 推送规则调用约定

接口版本 `schemaVersion: 1`，规则版本 `ruleSetVersion: "2026-11-30.2"`。

本候选按原任务书和对话中已经固定的 v1 字段恢复，基线为 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`。原 `.1` 文件及提交 `90457e1` 未能恢复，本候选使用新的源码、提交和验证记录，不声称与旧包逐字节相同。

## 1. 调用边界

```js
const { evaluatePushRules, payloadDigest, getRuleCatalog } = require('./src/core/push-rules');
const decision = evaluatePushRules(input, {
  now: Date.now(),
  resolveEvidence: id => originalTrustedEvidenceStore.get(id),
  timingPolicies: approvedTimingPolicies
});
```

三个导出保持 CommonJS；另导出 `SCHEMA_VERSION`、`RULE_SET_VERSION`。无新增依赖。执行报价复用 `recommendation-evidence-review.js`，正文安全复用原 `client-error-diagnostics.js` 检测。评估函数不启动网络、队列、定时器或交易，不写账户、配置或投递台账。

`resolveEvidence` 为同步只读适配器，解析现有权威事实、完整来源审核、策略、独立风险、模型验证及用户请求记录。输入自称 `verified`、模型写出的 passed 或客户端附带的证据对象不产生可信依据。解析器缺失、抛错、返回 Promise、返回错误 ID 或无法读取记录时不放行。

调用方从可信业务流程确定消息用途、严重程度、用户相关性、实质变化及当前授权，不能直接采用未经认证的客户端或模型字段。事实断言需要真实来源、原始时点、当前事件版本和已有批准的业务阈值。本模块不自行发现股票、核准数据许可或创造风险阈值。

## 2. 四种结论与两个独立维度

| 字段/值 | 含义与接入动作 |
|---|---|
| `decision: allow` | 本次规则审核允许；实际发送与重试前用原消息和最新权威状态再次评估 |
| `decision: deny` | 已确认违反准入、禁止、时效、撤销或重复要求，停止发送并记录原因 |
| `decision: insufficient` | 原证据、配置、授权或状态不足，等待补齐后重评 |
| `decision: digest` | 条件具备，等待原摘要或定时窗口；合并后的正文须重新绑定审核 |
| `scopeCategory: A/B/C/null` | 推送范围分类；null 表示尚未得出可确认的分类 |
| `priority: P0/P1/P2/P3/null` | 独立发送优先级；不替代真实性、风险或权限审核 |

正文直接命中 C 类时拒绝并输出 C 类；其他步骤的拒绝可能仍保留已确认的 A/B 范围。调用方不得仅看类别或优先级决定发送，只有 `decision === 'allow'` 可进入原发送链。

## 3. 输入结构

```json
{
  "schemaVersion": 1,
  "message": {
    "id": "msg-001",
    "eventId": "event-001",
    "eventVersion": 1,
    "ruleIds": ["A05.01"],
    "purpose": "risk_alert",
    "text": "持仓触发已批准的风险条件，请核对。",
    "generatedAt": 1796003999900,
    "change": "first",
    "sensitivity": "holdings",
    "relatedSymbols": ["000001"]
  },
  "factEvidence": {"A05.01": ["fact-001"]},
  "reviews": {"source": "source-review-001"},
  "context": {
    "userId": "user-001",
    "accountId": "account-001",
    "authorized": true,
    "relevant": true,
    "severity": "critical",
    "enabledModules": {},
    "channel": {"visibility": "private", "authorized": true, "ownerId": "user-001"},
    "eventState": "active",
    "deliveryMode": "direct",
    "previousDeliveries": []
  }
}
```

所有时间使用原始 Unix 毫秒数。示例只是字段说明；完整可运行数据见 `acceptance-examples.v1.json`，全部标记 `fixtureOnly:true`，不能进入生产解析器。

`purpose` 为 `execution_hint`、`historical_research`、`news_digest`、`account_otp`、`risk_alert`、`security_notice`、`system_alert`、`report`。

`change` 为 `first`、`update`、`escalated`、`resolved`、`correction`、`retraction`、`reopened`。事件版本为正整数；重排、重试、改正文不能制造实质变化。`context.materialChange` 由真实事件比较结果产生。

`context` 必须来自已认证用户及现有配置。即时参与必须有目标 `accountId`；持仓事实须匹配用户和该账户。系统所有者事件须有 `systemId`，并与事实及独立监控目标一致。A02.04 的“持仓或重点关注方向”为或关系：当前用户重点关注方向可以单独满足相关性；采用持仓依据时仍由原适配器核对权威账户及持仓版本。

`enabledModules` 的键为 A01—A08、B01—B05。明确关闭不得绕过，A04 另须显式开启。A/B 范围必须确认当前用户相关性；A 类不自动扩大授权。

## 4. 可信事实和审核记录

事实示例：

```json
{
  "id": "fact-001", "kind": "fact", "status": "verified",
  "eventId": "event-001", "eventVersion": 1,
  "observedAt": 1796003999000,
  "sourceKind": "account-risk", "sourceRef": "original-risk-record-001",
  "userId": "user-001", "accountId": "account-001",
  "assertions": {"A05.01": true}
}
```

每条触发规则通过 `factEvidence[规则编号]` 引用记录。`assertions` 中 true 表示确认触发、false 表示确认未触发，缺少或无法解析为未知；同条件可信记录冲突不能放行。每个请求的正向规则必须有依据。任意 A04 请求均核对 A04.01—A04.09 全部九项，不允许只传一项高分。

事实记录必须具备来源性质、原引用、合法观察时点和相同事件版本；`current:false` 或已过 `expiresAt` 的记录不可用。用户专属的持仓、账户、订阅和系统所有者事实必须匹配归属。一般市场事实可无用户字段，但只要记录带用户，就不能跨用户使用。

审核记录：

```json
{
  "id": "source-review-001", "kind": "source-review", "status": "passed", "current": true,
  "userId": "user-001", "accountId": "account-001",
  "messageId": "msg-001", "eventId": "event-001", "eventVersion": 1,
  "observedAt": 1796004000000, "sourceRef": "original-review-record-001",
  "payloadDigest": "由payloadDigest(input)生成并保存在原审核记录中",
  "coverage": "complete", "violations": []
}
```

`kind` 包括 source-review、strategy-review、risk-review、model-validation；状态包括 passed/rejected/unknown。当前用户、消息 ID、事件版本、正文摘要及时点必须匹配；审核不得早于正文生成。风险审核的账户必须严格相同，包括双方是否缺省；删除目标账户不能借用账户专属审批。

来源审核必须 `coverage:'complete'` 且有 `violations` 数组，覆盖消息全部事实和当前已知相关证据。`violations` 可包含 C01—C04 的完整规则编号。规则引擎对所有 C 条目执行否决检查；不能通过省略请求的 C 编号绕过已知违规。已引用的禁止依据无法核实，返回条件不足。

`payloadDigest` 绑定正文、用途、标的、事件版本、规则编号、事实引用全集、原报价、消息期限、原推送编号、更正内容、历史时点、原请求和来源标签。改变这些内容需要新的原审核，不能临时自填 passed。摘要和验证码不得写进公开日志。

普通投资研究保留策略与独立风险审核。真实 A 类风险提醒可使用已确认风险事实，不以取得“适合参与”的审批为前提；但是已有与当前正文/用途绑定的明确拒绝仍阻断。此例外不能夹带 B 类建议。模型驱动的执行提示还须独立模型验证。

## 5. 来源性质与用途时效

来源性质检查覆盖所有用途，改变用途不能把传闻变正式政策。传闻或未确认来源必须明确为假设，不能作为 A 类事件的已确认触发事实。正式政策和正式澄清（A02.01—.04、.07）须有对应正式原始来源；多个佐证中至少有该正式来源。

新增可选 `message.sourceLabel: official | reported | hypothesis`，用于把来源性质与历史展示用途分开。旧调用可继续使用 `presentation:reported/hypothesis` 表示来源；历史假设研究可同时设置 `presentation:'historical'` 和 `sourceLabel:'hypothesis'`。来源标签属于摘要绑定内容。

| 用途 | 原时点与门禁 |
|---|---|
| execution_hint | 复用原 `reviewRecommendationEvidence`；原 quoteAt 最多 15 秒，原 receivedAt、来源、许可、活动及状态均检查；15000ms 边界沿用原门禁 |
| historical_research | 必须 `presentation:'historical'`、有效 `historicalAsOf`；旧价可作历史研究，不能成为当前执行资格 |
| news_digest | 使用事实原 `publishedAt` 及已批准的 `news_digest.maxAgeMs`，不拿正文生成/收到时间刷新新闻 |
| account_otp | 使用原请求 createdAt/expiresAt；取消、替换、消费、过期即时失效 |
| 风险、安全、系统及 report | 使用原事实 observedAt 及该用途已批准的 maxAgeMs |

`timingPolicies` 示例 `{risk_alert:{maxAgeMs:60000}}` 的 60 秒仅为隔离夹具。接入方须传已有批准配置；缺少配置即条件不足，不默认无限期，也不全部套 15 秒。消息显式 `expiresAt` 只会进一步收紧有效期。单独核实的当前数据异常可作为风险提醒，不因附带旧报价而冒充当前机会。

## 6. 验证码与私密隔离

A07.01/.02/.03 必须使用 account_otp，用途分别 login/change-password/reset-password；一条验证码只选择一项，不得夹带投资规则。`input.requestEvidenceId` 解析原 `kind:'user-request'` 记录，其 `requestId`、`userId`、`operation`、`createdAt`、`expiresAt`、`status:'active'`、`current:true` 和原冻结 `payloadDigest` 必须齐备。正文替换或追加、操作错配、期限延长均拒绝。

当前个人推送目录全部 `privacy:'private'`。调用者自称敏感性低不能降级目录要求。私密通道的 ownerId 必须是当前用户，授权须有效；没有公共群回退字段。正文守卫拒绝长期密码、完整 Webhook/签名、令牌、设备凭证、私钥、Cookie 和秘密 URL，包括参数内嵌套的秘密 URL。只在当前绑定的原请求通过后允许其验证码正文。

正文上限 64KiB UTF-8。普通来源 URL、正常政策引用和明确否定不会被普遍改写；秘密值整条拒绝。文本检查不能发现所有私人资料，原完整内容审核及可信隐私元数据仍必需。

## 7. 去重、撤销、更正与恢复

`previousDeliveries` 必须来自成功读取的原台账；确实无历史才传 `[]`。每行有 messageId/eventId/eventVersion/userId/status；账户事件须带 accountId。缺失、损坏、无账户范围或未知枚举不能当作其他用户记录而忽略。

queued/accepted/unknown/receiver-confirmed 保留同用户、账户、事件版本去重；仅明确 rejected 可重新审核。新闻转载由原生产者归到同一规范 eventId，规则不会按转载网址另造事件。台账原子预留与并发冲突由原队列实现；纯函数的一次 allow 不提供原子发送许可。

旧事件 revoked 时拒绝其旧消息。A06 必须 `change:correction/retraction`；更正或撤回需要同事件、同账户的原推送编号、更高版本、实质变化，以及 `correction:{originalStatement,latestChange,reason}`。三项说明绑定审核。A05.09 可来自从未推送过的用户配置计划；此时可以提示真实条件失效，不强求不存在的原推送。实际修正已有消息时仍执行上述关联要求。

A05.10/A08.09 必须使用 resolved，并同时有 resolutionConfirmed:true、当前 eventState:resolved 和确认事实。缺数据不能当恢复；活动状态与恢复正文冲突拒绝。原台账须保留 change 阶段；只增版本重复恢复拒绝。新一轮恢复需可信 active→resolved 转移，其前版在上次解除之后、当前版本之前，并有实质变化。

reopened 需要可信 resolved→active 转移、实质变化，previousEventVersion 为正整数、小于当前版本，且不能落后于已经记录的后来阶段。原持续故障不能改标签重新当作首次。

## 8. 摘要、定时与独立监控

P0：已核实严重风险、验证码、重要账户异常和关键故障。其他 A 为 P1，普通 B 研究 P2，日常报告 B01/B05 或 report 为 P3。调用者 force/manual/requestedPriority 不绕过任何检查。

P2 direct 返回 digest；原聚合器在合并内容重新审核后使用 deliveryMode:digest。P3 需 `schedule:{id,at,windowEnd,timeZone:'Asia/Shanghai',enabled:true}`；未来或未由 scheduled 消费时等待，到期后拒绝补发。汇总时保留每个子事件的身份、原时点、账户范围和去重，不能用汇总生成时间给子事件续期。

若 `fullSystemOffline:true`，`monitorEvidenceId` 须解析到当前有效的 independent-monitor-capability，包含 verified、authorized:true、independent:true、原来源、observedAt/expiresAt，以及匹配的 userId/systemId。本进程中的函数本身不提供独立离线告警能力。

## 9. 输出和发送方义务

输出字段固定包含 schemaVersion/ruleSetVersion/decision/scopeCategory/priority/matchedRules/reasons/freshness/checks/requiredActions。每个原因有 ruleId/code/message/evidenceIds；原因使用固定文案，不包含私人正文、验证码或完整凭据。

`checks` 列出 D01—D11，尚未评估、通过、拒绝、条件不足、用途不适用分别表示；D10/D11 始终 pending-integration。`requiredActions` 明确最终重评后原发送、原回执记录；输出固定 `canExecute:false`、`deliveryVerified:false`、`requiresFinalRecheck:true`。

发送方须在最后实际出站以及每次重试前重新评估当前权限、证据、原时效和台账。allow 不是网关回执，网关 accepted 也不是设备确认。调用方可记录版本、规则编号与固定原因，禁止把完整输入或证据对象直接写入公共日志。

## 10. 版本和归属

规则目录和判定器须成套升级。兼容新增字段记录规则版本；改变既有字段含义或结构需升级 schema 主版本。变更见 CHANGELOG.md。本专项只新增规则模块/配置/验证文档；队列、发送、设置和部署由总管协调另一专项接入。根 HANDOFF/DEPLOYMENT 仅追加状态，合并检查点由总管协调。
