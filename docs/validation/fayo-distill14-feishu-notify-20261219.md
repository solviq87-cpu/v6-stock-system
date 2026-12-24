# 14号再下一波：飞书卡接通知链调用面（2026-12-19）

范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，待统一攒批
推送，未合并、未部署、未签收、零新增费用。**不发真实通知**：真实
飞书通道待本人配置（地址/密钥不进前端/日志/本地存储），全链恒
`not_sent`，回执形状预埋不冒充已发/已送达。

## 探针断点（修复前实测）

`muse-distill14-feishu-cards` 只有 `buildFeishuCard`，`delivery`
仅 `{state:'not_sent'}`：无入队/派发/通道状态调用面，无回执形状，
pipeline notify 段与 push-log-readout 无可消费的飞书回执对象。

## 实际落地

- `V6_BO/public/nova/muse-distill14-feishu-notify.mjs`：
  - `createFeishuNotifyChain({preferences,nowFn})` 调用面：
    `enqueue({card,code?,dedupeKey?,preferences?,channel?})` 内部
    真构建卡（不信调用方自报 built）；built 卡入本地队列
    （`persisted:false`），undetermined 卡 held（必填缺失列名、
    不进可发队列），rejected 卡不入队；同 dedupeKey 去重返回
    原条目。偏好只做例外管理（默认自动入队，
    `mutedCardTypes`/`minSeverity` 命中 suppressed 留痕）。
  - `attemptDispatch()` 恒 `not_sent`
    （`channel-not-configured-pending-owner`），注入 sender 永不
    调用（测试 spy 计数 0），`networkAttempts/sent` 恒 0。
  - `feishuChannelStatus()` 恒 `configured:false`、
    `pending-owner-configuration`，列明待本人服务端配置项；
    自报 `configured:true` 不采信留痕。
  - 回执形状 `emptyFeishuReceipt`/`FEISHU_RECEIPT_FIELDS` 预埋
    对齐既有链：pipeline notify 读
    `{state,at,channel,source,conflict,code}`（`not_sent`→unknown
    不记成功）；`toFeishuPushLogRow` 投影
    `{deliveryStatus:'not-sent',gatewayAccepted:false,sentAt:null,
    receiptAt:null}`，经 `projectPushLogReadout` 真读判
    「本次未发送」、deviceConfirmed false。
    `sentAt/receiptAt/messageId/gatewayCode/at/source` 恒 null，
    `gatewayAccepted/deviceConfirmed` 恒 false，`attempts` 恒 0，
    retry 策略 `pending-owner-channel`、nextAttemptAt null。
  - 防伪：伪造 `receipt/sentAt/messageId/gatewayAccepted` 等投递
    声明整单拒绝（`fake-delivery-claim`）；webhook/secret/token
    等敏感键拒绝且不回显；getter 入参 fail-closed 不触发；
    拒绝信封接判定真源 `payloadRejection`。

## 验证

- 新增 `V6_BO/test/muse-distill14-feishu-notify.test.mjs` 4/4
  （12-18 对账卡入队：每日复盘 queued、持仓风险 held 缺失
  affectedCount/riskLevel/summary；去重；sender 不调用；伪造/
  敏感/getter 拒绝；偏好 suppressed；push-log 投影真读）。
- 与飞书卡+对账合跑 **10/10 pass**；架构门禁
  `muse-architecture-convergence` **13/13 pass**。

## 对应原编号（代表，逐号中央绑定）

R21、REPORT04、EV07、FLOW07/FLOW08、C25、SYS14/SYS23。

## 如实口径与未验

- 326 转完整 0，还剩 326 项，签收 453/1229 新增 0，不虚报。
  本批只证明通知链调用面与回执形状在未配置通道下恒 not_sent
  且防伪，不等于通知业务闭环完成。
- 未验：hub/正式入口中央注册（hub 正被并行线编辑，本批未直改
  防冲突，待 19/20 号把 `feishuNotify14` 注册进
  `DISTILL_MODULES` 并更新注册测试）、本人配置真实通道后的
  服务端发送与真实回执回填、队列持久化、盘中触发、真机渲染。
