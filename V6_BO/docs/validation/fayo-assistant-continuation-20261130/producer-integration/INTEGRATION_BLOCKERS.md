# 生产接线交接：下一轮直接实施项

2026-11-30。本文补充当前状态，不改写静态历史扫描。`CALLSITES.md`、`callsites.json` 和原迁移表仍固定于 **cdcb7513d160a9df61a60ddfe729aa79be728d53**：99 个具名调用点、28 类生产者、2 类传输边界及 6 个补充接线；不是当前已迁移数量。第一份仍按本地 **8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb / 2026-11-30.2（未发布）**核对。

## 当前已经更新的 P25

`/api/auth/code` 已由 root 迁入原 `pushVerifyCode` 独立安全队列，绑定原 `AUTH_CODES` 记录存活、原到期时点及当前请求身份；普通队列挂起不阻塞安全通道，已兑换、替换、过期、撤权、角色变化和延长期限均不能继续发送，未知结果不重放。

8 项反例 **0/8 → 8/8**，关联 **48/48**，真实 HTTP 线路 **3/3**。已只读核对 `../auth-code-security/before.tap`、`after.tap`、`http-after.tap`；HTTP 日志明确 `realHttp=true, realGateway=false`。这是 P25 原安全流程的工程修复，不代表真实飞书或设备收到，也不代表其余生产者已迁移。原静态表 P25 的“当时待修”保留为历史，当前状态以本段为准。

## 尚缺什么，以及谁必须给出什么

| 缺口 | 当前已有与尚缺 | 第一份或总管须确定的合同 | 第二份自身仍须实施 |
|---|---|---|---|
| 原触发事实 | 有新闻原版/撤回链、原信号档案、模拟账本、风险生命周期和任务状态；缺多数 producer 的同事件/版本、逐 rule 事实映射及完整原时点绑定 | 第一份只需澄清现有目录不能唯一确定的触发阈值、重要性、severity、实质变化及用途归类；不能用标题/分数猜 A/P0 | 根据已明确条款逐 producer 封存原引用/原时点，保留 partial/unknown；实现真实映射和拒绝原因。不能把所有映射工作交回第一份 |
| 本条真实审核 | 未找到满足 `.2` exact messageId/payloadDigest/user/event-version 合同的生产 source/strategy/risk/model 审核档案；原quote校验、信号指纹和账户防御批准的范围较窄 | 总管指定真实审核权威与档案所属原流程；第一份确认歧义场景的审核覆盖/撤销语义。完整 source-review 不能由接线者自行签 passed | 在原流程实现审核记录的封存/读取及当前性校验；最终正文稳定后绑定 digest。缺记录继续 insufficient，拒绝记录不得降级消失 |
| 稳定归属 | 有配置revision、角色epoch、会话、通道和pool/pre原账户；尚无接入 `.2` 的持久 userId/channel.ownerId/systemId/账户范围映射 | 总管确定与原账户/部署绑定的稳定身份来源、初始化/迁移/重置语义；权限代次与身份分离 | 从原权威读取并持久绑定事件及历史；不能用会话、Webhook、临时OTP HMAC、默认“owner”或重启新ID替代 |
| 批准用途TTL | 原执行报价15秒和原OTP期限存在；未找到 report/news_digest/risk_alert/security_notice/system_alert 的用途批准档案 | 总管给出各用途实际批准的 maxAge、批准来源/版本、生效和撤销范围；第一份确认特殊用途时效语义。不得把缓存/冷却/次数/发送窗口当批准TTL | 实现原配置/档案 reader、版本钉住、到期/撤销校验及最早原时点计算；不设临时默认数值，不在重试刷新期限 |
| H01活动预留 | `.2` 在最终复查仍把本条真实 queued 视为同版本重复 | 第一份与总管给出正式规则版本及可信active-reservation合同，绑定消息/用户/账户/事件版本/规则版本、原持久序号、当前尝试与实例/权限代次；明确重启/unknown/accepted/过期/撤权不得延续 | 消费正式合同并验证原预留。不得过滤自身历史、提高事件版本或伪造rejected；这是最终dispatch特有依赖 |
| CLI/WebPush范围 | CLI风险工具独立fetch/ledger；WebPush有原book/device订阅与empty-push回执 | 总管明确保留显式隔离工具还是纳入唯一主实例，以及WebPush属于何种统一审核范围 | 实现明确接线/范围标记；不声称内存scheduler能跨进程限流，不改变订阅或把网关回包当设备接收 |

上述“未找到”指已审查的正式代码与接线，不证明用户部署的私有档案为空；本轮未读取真实凭据或私有记录。后续只能按已确认的原接口定位，不把测试 fixture 当生产事实。

## 第二份可以立即做、无需等 H01 的工程

1. **原事件封存与全入口覆盖。** 按 `MIGRATION_TABLE.md` 逐项接原 producer；先安全/风险与已具原档案的新闻、信号，再报表/盘中/paper聚合。保留原 sourceRef、event/version/change、用途、原时点、归属、最终正文及每个被实际选入的原事件；正文/范围改变重新审核。已有事实不足就留下明确缺口，不造事实。
2. **真实桥接。** 在原 `investment-assistant-policy.js` / `assistant-catalog-rule-adapter.js` 的 `buildRuleInput/resolveEvidence/timingPolicies` 接后台权威读取。复用现有 `newsDecisionAllowsItem`，不增无消费的重复helper。三个回调存在只算接口接线，不算证据/审批可用。
3. **同步最终复查。** 新闻journal、生产信号精确id读取、paper application `read()`、risk lifecycle `read()`、配置verify均可同步复用。plan observation `read()` 与workspace worker异步：先等原读取真实完成，再冻结同版快照，核验revision/epoch/current后供同步resolver；读失败、未完成、换版、撤权、未来/过期或fixture均拒。
4. **同一入口贯穿预览、入队、出队、记录。** 保留原15秒、来源冲突/停牌/成交、新闻避险、独立风险、T+1、静音、undo/modDay和unknown不释放语义。消费本轮新增跨日读取工程时仍保留“截点前历史未知”和旧归属缺失，不能从裁剪展示日志补造；新能力不等于所有原producer历史已齐备。
5. **真实批准与完整迁移分别验收。** 可以先验收读档/身份/封存/拒绝路径；真实发送必须等对应审批、TTL和H01合同齐备。逐类注明迁移状态，不能把原通道继续运行记成统一审核通过，也不能把本次P25修复扩大成全部迁移完成。

下一轮直接以本目录的精确入口和已确认reader实施；只有表中具体合同的缺项需要向第一份/总管收口，不再以“等H01”暂停其余接线。此次仅新增本交接文件、读取现有日志；未编辑冻结源码或原扫描结果，未新跑测试。
