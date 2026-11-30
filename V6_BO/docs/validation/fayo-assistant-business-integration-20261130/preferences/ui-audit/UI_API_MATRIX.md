# 投资助理管理中心 25 项源码与 API 核查

本次核查保留原 25 项编号。工程状态与生产现场条件分开；第 22 项只修原记录已有元数据的前端投影，不把它计为全生产链签收。未新增后台、真实发送、统计或交易。

| 编号 | 原要求 | 工程结论 | 实际路径与边界 | 证据 |
|---|---|---|---|---|
| 01 | 推送总开关 | 工程已接线（范围明确） | enabled 经原配置 CAS 保存，调度、摘要和原已接入 producer 消费。页头明确独立风险巡检、验证码仍沿原安全规则。 不能把助理开关当作绕过或关闭强制风险、安全规则。 | UI,API,PREF |
| 02 | 分类推送开关 | 工程已接线（范围明确） | 八类字段完整读回；摘要按实际正文类别过滤，原 producer 继续独立审批。 不据前端开关声称全部历史 producer 已统一。 | UI,PREF,CENTER |
| 03 | 市场提醒 | 工程已接线 | 市场类别与摘要范围有实际消费者；原始来源缺失时保持未知。 真实市场数据可用性不是 UI 缺陷。 | UI,PREF,CENTER |
| 04 | 板块提醒 | 工程已接线 | sector 开关参与整条资料筛选和最终事件类别。 原资金证据和独立规则仍必需。 | UI,PREF,CENTER |
| 05 | 智能个股提醒 | 工程已接线（证据约束） | stock 开关、原股票 producer 和已保存周期共同收窄；没有原批准不能升级机会。 短中长期无可信原周期合同的限制已在本轮核心交接保留。 | UI,PREF,CENTER |
| 06 | 自选股提醒 | 工程已接线（模式入口） | watchlist-only 模式引用原后台自选列表，出队复查；不是另一份本地名单。 整条资料范围不明时不纳入，不凭当前名单倒推旧归属。 | UI,PREF,API |
| 07 | 持仓风险提醒 | 工程已接线（保留原独立风险） | portfolio 类别及 holdings-only 模式真实保存；原持仓巡检、独立风险规则继续保留。 此页不承诺接管原全部风险任务。 | UI,PREF,API |
| 08 | 新闻及政策提醒 | 工程已接线 | news 开关过滤原已核验新闻，最终事件与可见新闻身份对应。 缺少原新闻证据时拒绝形成正文，属于正确门禁。 | UI,PREF,CENTER |
| 09 | AI研究提醒 | 工程已接线（证据约束） | research 开关与 AI 研究模式沿原研究来源，训练日志不能构成投资结论。 不承诺有成熟样本、模型晋级或新周期证明。 | UI,PREF,CENTER |
| 10 | 系统运行提醒 | 入口与后端消费已接 | operations 类别已保存；本轮总管接入原运维 producer 的复查链。 本轮运维组合完整门禁由总管统一验证，不能引用父提交绿替代。 | UI,PREF,API |
| 11 | 推送时间设置 | 工程已接线 | 五个北京时间报告时刻、盘中监控、非交易日和周末偏好均由实际调度消费。 仅在实际日历和到时时段生成，不补造休市交易窗口。 | UI,PREF,CENTER |
| 12 | 推送频率设置 | 工程已接线 | cooldownMinutes 双向映射原 pushCooldownMin；原频率门禁消费。 仍执行各原 producer 和平台限制。 | UI,SAVE,API |
| 13 | 消息优先级设置 | 工程已接线（五摘要范围） | minimumPriority 仅按已审核等级筛选五类摘要，P0 不被等级偏好删除；UI 明示范围。 不是全生产者优先级统一完成证明。 | UI,PREF,RUNTIME |
| 14 | 普通消息数量限制 | 工程已接线 | maxOrdinaryPerDay 映射原 pushDailyMsgs；0 明确表示不设普通数量上限。 紧急规则、平台限流和权限门禁不受此偏好替代。 | UI,SAVE,API |
| 15 | 免打扰模式 | 工程已接线 | 起止时间与启用状态保存到原 quietStart/quietEnd；冲突和无效值拒绝。 原强制安全和重要风险例外保持原规则。 | UI,SAVE,API |
| 16 | 飞书链接添加 | 工程已接线，现场另验 | 原通道管理入口，私密候选先验身份和新通道；确认后才替换原路由。 真实机器人配置及接收需现场授权条件。 | UI,OPS_UI,FEISHU |
| 17 | 签名密钥管理 | 工程已接线 | 密码输入，留空保留；读取只返回 hasSecret/掩码，使用原私有设置持久化。 不将私有文件保护表述成不存在的全链路加密保证。 | OPS_UI,FEISHU,API |
| 18 | 通道验证及测试 | 工程已接线，现场另验 | 实际 settings/feishu 测试/候选确认路径区分网关拒绝、未知、受理；UI 明示终端待确认。 概览 gatewayVerified/receiverConfirmed 仍保守 false；真实网关和手机回执不由浏览器夹具证明。 | OPS_UI,FEISHU,API |
| 19 | 实际消息预览 | 工程已接线（当前时段/已保存配置） | GET investment-assistant 调用原 runtime.preview，显示当前到时且获准的实际正文；草稿与六中心观察明确另列。 未到时/数据或审批不足会无正文；不是 UI 静态假预览，也不是草稿发送模拟。 | UI,API,CENTER,RUNTIME |
| 20 | 历史推送查询 | 工程部分完成（覆盖明确） | 助理历史按状态和 event/message ID 查询近期100条；原投递追踪展示200条、API上限500。 不等于全 producer/全时间段持久历史检索；原 H01 覆盖缺口继续保留。 | UI,OPS_UI,API,INDEX |
| 21 | 发送失败原因 | 工程已展示现有返回原因 | 助理 reason 与审核版本、原流水 error/note 和投递依据可见；未知与失败不写成设备收到。 后台只记录概括原因时，前端不补造更细原因或自动重发。 | UI,OPS_UI,DELIVERY,INDEX |
| 22 | 原消息修正及失效状态 | 本轮修复前端投影；整项仍部分完成 | 已显示 expired/revoked。新增仅从同一 event/message 绑定且 scope/sourcePolicy 一致的原 change/version 展示更正、撤回和版本；未记录明确未知。 不补造前一消息关联、不证明每个 producer 已发出更正事件、不宣称全生产链完成。 | UI,RUNTIME,INDEX |
| 23 | 历史机会表现 | 仍有实质工程缺口 | 当前按钮只导航 lab/records；该页查询研究 workspace，并未携带消息或事件身份。旧 pushed-outcome-review 是按日/证券的收盘方向描述统计。 缺同消息到原研究/成熟结果的可信关联；不能把通用研究页或收盘上涨率当推送后收益/胜率。 | UI,RESEARCH_UI,OUTCOMES |
| 24 | 恢复默认设置 | 工程已接线 | 默认值来自后台 defaults，先进入草稿；确认保存复用原 CAS，取消恢复已存值，读取默认不会清除历史。 这是明确的草稿工作流，不是未实现保存。 | UI,API,HTTP_TEST,BROWSER |
| 25 | 配置保存及跨设备同步 | 工程已接线，有原真实后端证据 | 同 GET/POST config、expectedRevision、持久存储读回；409 保草稿并显式合并，读回失败不重复 POST。原 HTTP 覆盖双登录/进程替换。 3eb 的1440/390隔离浏览器已通过；本轮新增列和新组合完整UI由总管CI再验，不称真机或借父绿。 | UI,API,SAVE,HTTP_TEST,BROWSER |

## 本轮第 22 项修复与验证

修前有效原记录的 change/eventVersion 被 UI 投影丢弃。现在只在原 sourcePolicy、deliveryScope 与当前 event/message 身份一致时展示原变更类型和版本；不显示 owner/account，不创建更正前后关系。缺字段或冲突保持“未记录”。

原 13 条 UI 测试逐字保留，追加 3 条：原有效合同展示、伪造或错绑拒绝、最终单元格标签。修前 16 项 14 过 2 败；与原优先级和设置专项合并后 **35/35 通过**，0 失败/取消/跳过。原 14 冻结文件字节保持不变。

完整修后命令：

```sh
node --test --test-reporter=tap tests/investment-assistant-ui.test.js tests/investment-assistant-priority.test.js tests/investment-assistant-settings.test.js
```

没有新跑浏览器。3eb 精确提交的两套 47 入口、助理/设置 1440/390 证据仍只属于原提交；当前新增列和组合由总管本轮完整 CI 验证，不挪用旧绿。

## 最小剩余工程

1. 第 20 项：保留原 H01 / 全 producer 历史覆盖与跨期查询缺口。
2. 第 22 项：本轮仅展示已有可信 metadata；全部 producer 的原判断失效/更正事件、前一消息关联仍须源端事实支持。
3. 第 23 项：建立可信同消息到原研究/成熟结果的关联后才能接真实表现；现有泛研究入口和收盘方向统计均不能代替。

真实飞书通道、用户手机接收、生产部署及现场持久化演练属于现场条件，未归咎为 UI 缺陷。

## 源证据索引

- **UI**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/public/nova/investment-assistant-view.mjs`；renderInvestmentAssistant, createAssistantSettingsSession, assistantHistoryRows, assistantEventChangeLabel。
- **API**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/server.js`；investmentAssistantView, userConfigView, commitUserConfig, GET /api/investment-assistant, GET/POST /api/config, GET /api/push-log。
- **PREF**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/core/investment-assistant-preferences.js`；assistantSchedule, assistantSubscription, assistantPrioritySubscription。
- **SAVE**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/server/investment-assistant-settings.js`；readAssistantSettings, assistantSettingsPatch。
- **CENTER**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/core/investment-assistant-center.js`；buildAssistantScheduledReport。
- **RUNTIME**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/server/investment-assistant-runtime.js`；createInvestmentAssistantRuntime, normalizeAssistantDeliveryScope。
- **OPS_UI**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/public/nova/operations.js`；investmentAssistant, preferences, settingForm, channelCard, pushLog。
- **FEISHU**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/server/feishu-settings.js`；view, change, confirmPrivate。
- **DELIVERY**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/core/notification-delivery-view.js`；projectPushLogDelivery。
- **INDEX**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/server/assistant-dispatch-index.js`；normalizeRecord, OUTCOMES, NEXT。
- **RESEARCH_UI**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/public/nova/research-records.js`；renderRecords, /api/research/workspace。
- **OUTCOMES**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/src/core/pushed-outcome-review.js`；collectAcceptedGroups, reviewPushedOutcomes, summarizeOutcomes。
- **HTTP_TEST**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/tests/investment-assistant-http.test.js`；authenticated devices/relogin/process replacement, defaults via original configuration CAS。
- **BROWSER**：`/workspace/scratch/d1231d228727/fayo-integrated/V6_BO/scripts/fayo-assistant-browser-check.js`；1440/390 actual UI, desktop-save/mobile-readback, 409 draft rebase, default draft/cancel, readback failure without duplicate POST。

## 两个修改文件指纹

- `public/nova/investment-assistant-view.mjs`：SHA-256 `6babd6e4419dcf0cfb5ab2ec978608599f40a10c351c9c32962773447011bc80`，27562 字节。
- `tests/investment-assistant-ui.test.js`：SHA-256 `df508180d83883d39df574f954c87850a5c3550e91dba8c865faa5704d4d5a84`，17817 字节。
