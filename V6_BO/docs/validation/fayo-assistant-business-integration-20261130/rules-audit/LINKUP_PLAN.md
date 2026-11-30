# 第一份规则最新交付核对与第二份联测接线方案

审阅时间：2026-11-30 12:48 UTC。只读基线：第二份 `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`；第一份 `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb` / `2026-11-30.2`。本轮没有改源码、执行测试或启动服务。

## 1. 最新版本结论

**没有找到比 `.2` 更新的正式 H01 活动预留合同。** 第一份本地工作区仍在 `feat/fayo-push-rules-v1-recovery-20261130`，工作区干净；五个规则运行文件和五个专项/夹具文件的 SHA-256 全部与原 `validation.json` 一致。

GitHub 本轮实际读取：已知规则分支 ref 返回 404；精确 `8a54454b` 提交返回 422；`dev` 和 `3eb96d9a` 下规则 `index.js` 均返回 404。`rule`、`push` 分支搜索已翻至空页；开放 PR 只有 [#641](https://github.com/solviq87-cpu/v6-stock-system/pull/641)。`H01` 和 `智能推送范围` 的 PR 搜索未发现新规则交付；#613 的 H01 是历史 H 组主机资源编号，与当前 queued 合同无关。

这些结论限定于已读取的本地工作区和可见的精确 ref/提交/搜索结果，不能证明任何未知或未索引交付绝对不存在。第一份仍可作为**固定的本地规则候选**评审接入，但不能登记为“已有 H01 新版已正式交付”。远端失败状态、搜索摘要、两树指纹及后续计划见同目录 `RULES_AUDIT.json`。

第一份的原专项 228/228、样例 24/24、全量 9891 项（9887 通过、4 条件跳过）是读取的原交付记录；本轮没有重跑，也不把旧结果称为当前联测或生产通过。

## 2. H01 的精确阻断

第一份 `V6_BO/src/core/push-rules/index.js` 的 19、322—331 行：`queued / accepted / unknown / receiver-confirmed` 均占用同用户、账户、事件及版本；一旦命中同版本就返回 `DUPLICATE_EVENT_VERSION`。没有当前活动预留字段、可信解析分支或合法续接例外。正式契约第 7 节要求完整原台账，第 9 节又要求实际出站和每次重试前重新审核。

第二份 `investment-assistant-runtime.js` 的 312—319 行先同步持久化 `queued`，再执行 `beforeSend`；随后保存 `sending` 并再次执行同一规则复核。`assistant-dispatch-index.js` 将 `sending` 保守投影成 `unknown`。因此，原始证据完整且初审通过也不能解决“如实传回自身占位后被拒绝”的问题。

现成 `fixed-rules-probe.json` 和 `fixed-rules-chain-probe.json` 已记录这一反例，固定的 .2 字节未变，所以本轮不重复跑它。原探针是隔离契约证据，其合成审核记录不能成为生产批准。

需要第一份与总管交付的合同范围如下；这是联测要求，尚非本轮新定义的接口：

- 原权威队列出具不可由消息载荷伪造的当前活动尝试证明，绑定消息、用户/账户、事件版本、冻结正文与证据摘要、规则文件指纹、持久序号、当前尝试和唯一实例/权限代次。
- 明确同一合法 `queued` 和确证尚未外发阶段的续接语义。现有 `sending → unknown` 不能直接改成可重发；已外发结果未知必须继续占位。
- 完整台账仍传给规则。其他任务的占位、已受理、未知、终结、重启遗留、撤权、到期或规则改版仍拒绝。
- 原平台明确拒绝/限频后的合法重评与未知响应分开；同进程活动许可不得跨重启复活。

禁止以过滤自身历史、读取失败当空台账、提高事件版本、伪造 rejected 或恢复未知消息实现“通过”。

## 3. 当前真实接口，及不能替代的输入

第二份 `server.js:12219` 只向 `createAssistantPolicyBridge` 注入 `config`、`deliveryReview`。三个生产回调 `buildRuleInput / resolveEvidence / timingPolicies` 仍未接线；当前第二份也未包含规则五文件。仅复制规则只能从 `RULE_MODULE_MISSING` 走到 `RULE_EVENT_EVIDENCE_ADAPTER_MISSING`，不会提供批准。

| 合同 | 当前明确要求 | 必须采用的真实来源与实现边界 |
|---|---|---|
| 消息身份 | adapter 要求 64 位小写十六进制 messageId；事件 ID 必须与原 event 一致；generatedAt 等于原 judgedAt | 先封存原消息身份，再进入实际审核；不能事后哈希既有审批的 ID，不能在重试重新生成身份 |
| 正文与内容绑定 | 原规则 payloadDigest 绑定正文、用途、事件版本、规则编号、事实引用、原报价、原期限、原消息关联、更正内容、来源标签等 | 同一最终正文贯穿预览、入队、出队；任何改变重新取得对应审核，不临时填 passed |
| 逐条事实 | 每个请求规则须有同事件/版本的可信原事实；每规则最多 20 引用；冲突和未知不当通过 | 复用新闻 journal、原信号档案、paper service、风险生命周期、taskState；原事实存在不等于已触发所有规则 |
| 来源审核 | source-review 必须是当前原记录，与 messageId/digest/user/eventVersion 及时间绑定，coverage=complete 且有 violations 数组 | 单条新闻原文哈希、quote gate、模型自述或“无错误”不能当完整来源审核 |
| 策略和独立风险 | 普通 A01—A06、B01—B04 投资报告按用途保留策略与独立风险审核；A04 九项共同成立 | 原学习晋级、approved-factor-cache 有范围较窄的真实审批，应保留并可读，但不能扩成整条消息批准 |
| 身份归属 | authenticated userId；本人私密 channel.ownerId；持仓须匹配 accountId；系统事实须匹配 systemId | 原核验流程与持久化配置共同确定稳定归属，权限 revision/epoch 与身份分开；不能用会话、Webhook、OTP HMAC、默认 owner 或重启新 ID |
| 用途时效 | 执行报价沿用 15 秒；OTP 原期限；历史研究原 asOf；其他用途读取批准 maxAge；摘要使用原 publishedAt/observedAt | 规则纯函数只检查传入 maxAgeMs 合法，批准来源/版本/撤销须由可信 adapter 保证；60 秒样例、缓存 TTL、冷却、发送窗口不是批准 |
| 同步证据 | resolver 同步、正确 ID、非 fixtureOnly；返回值冻结 | 异步原 reader 先真正完成，再冻结同版快照；最终复查 revision/epoch/记录当前性；Promise、失败、过期、换版拒绝 |
| 台账 | 成功读取、完整状态链、实际归属；原 unknown 保留 | 原 index/archive 当前只证明五类定时报告的捕获范围；不能把 wholeHistoryComplete=false 变成全部生产者完整历史 |
| 定时 | P3 使用有效 schedule id/at/windowEnd、Asia/Shanghai、enabled=true、deliveryMode=scheduled | 使用原日历、用户设置、原报告 dueAt/expiresAt；窗口前等待，到期不补发，不用摘要生成时间给子事件续期 |

规则的两个用途区分应保留：纯 A 类 `risk_alert` 可以依据已确认风险事实提示，不要求先获得“适合参与”审批，但已有当前正文/用途绑定的明确策略/风险拒绝仍阻断；纯系统 A08/B05 不混投资时不自动要求策略/风险审批，仍需要完整来源审核、系统所有者、时效和权限。不能将这两个例外扩展到普通投资报告。

验证码单独使用原安全队列。当前 catalog 投资 adapter 明确拒绝 `account_otp`，不应为了报告接通把验证码混入投资历史。

## 4. 可直接推进的接线顺序

1. **固定候选源码与合同。** 总管按五文件完整清单接收本地 `.2`，原规则/测试/追溯成套保留；H01 新正式版本到来后单独更新并重新冻结。不要新造另一份 A/B/C 目录。
2. **先接真实原引用。** 从现有新闻、生产信号、风险生命周期、真实任务结果读取 event/version/change、原时点与来源。已确定触发语义的先实现映射；缺重大性阈值、批准范围或原事实的保持 unknown。此步不依赖 H01。
3. **接稳定归属、原审批与批准 TTL。** 与原身份核验/配置、研究审批、独立风险、完整来源审核的负责处协同。较窄审批只按真实覆盖范围使用；没有的档案须由真实审核流程产生，不能在 adapter 自签。
4. **接三个正式回调并统一读法。** `buildRuleInput` 构造准确原消息与相关性；`resolveEvidence` 仅读后台权威当前记录；`timingPolicies` 只读批准配置。初审、预览、原队列派发及记录使用同一桥。此步可以先验收真实读档和拒绝链，不宣称可发送。
5. **逐 producer 接完整历史。** 复用原 pushgov index/archive、状态转移和读后校验；当前范围明确为 `assistant-scheduled-reports-v1`。覆盖之前的未知、未迁移生产者及旧缺归属保留；不能把展示日志裁剪后的空数组作为完整性证明。`throughAt` 不因 GET 或普通 quota 保存而刷新。
6. **按正式 H01 合同完成最终出队。** 同一个真实活动预留允许续接，其余重复/未知/撤权等保持拒绝。先在原实际函数与队列上联测，再做冻结回归。没有合同之前不以 fixture 清空历史跑一个“成功发送”。
7. **单独取得现场证据。** 唯一正式实例、真实网关、用户手机、持久卷及冷恢复、重启升级分别签收；工程回调可用、测试通过和 accepted 都不等于设备收到。

可优先考虑已有准确事实且语义较窄的系统消息（例如真实保存失败 A08.03、任务汇总 B05.04），但也必须具备对应来源审核、系统归属与批准时效。不能仅以 task.ok=false 将其升级成关键任务异常 A08.01 或 P0；关键性和业务影响另有原依据。

## 5. 必须在产品上明确的现有边界

保存助理配置后，原摘要明确交由新 runtime 负责：开启走新 runtime；保存关闭则停发。旧摘要的入队/出队也会退出。这是用户配置生效的要求，不应回退绕过。

但是新规则模块、真实三个 adapter 回调、审批或 H01 任一未齐时，新五时段报告仍被阻断。故当前真实问题是：**保存成功不等于报告发送链已可用。** 应显示明确可核对的阻塞原因并完成新链；不能以恢复 legacy 摘要掩盖未接通，也不能将这一业务缺口缩减成“只缺真实手机验收”。

## 6. 下一轮必要联测；本轮未执行

- 固定新正式规则与原 reader，完整跑初审 → 原 queued 持久化 → 同一次出队；自身记录始终存在。
- 伪造或错配消息、用户/账户、事件、序号、规则指纹、实例/权限代次不能借用预留。
- unknown、accepted、重启遗留、到期、撤权、规则变化仍停止；明确限频/拒绝的合法重评与未知区分。
- 原正文/报价/事实引用/来源标签变化使旧审核失效；缺完整来源审核、任一明确拒绝、A04 任一反面证据均阻断。
- 缺身份、TTL、历史覆盖，证据 Promise/fixtureOnly/读取失败、状态冲突都不能产生许可。
- P3 定时与非交易日使用原日历；原 15 秒执行报价、独立风险、普通偏好、P0 合法额度语义及实际平台限流保持。
- 已保存设置的原/新报告接管、关闭、规则不可用提示和旧队列复查贯通，不能 legacy fallback。

现有可复用专项文件：`assistant-catalog-rule-adapter.test.js`、`investment-assistant-policy.test.js`、`assistant-delivery-ledger.test.js`、`assistant-delivery-history.test.js`、`assistant-send-authority.test.js`、`investment-assistant-runtime.missing-rules-new.test.js`、`investment-assistant-runtime.recovered-subset.test.js`。新增正式联测应直接调用固定规则和原生产 reader/队列；合成用例明确只证明工程合同。

本轮仅创建本目录报告，双方源码树在哈希核验时均与各自 HEAD 一致。报告写后其他代理已开始 horizon、producer 及相关测试改动；它们不在本组只读结论范围，本组没有触碰。第一份工作区仍干净；本组没有提交、推送、合并、部署或真实外发。
