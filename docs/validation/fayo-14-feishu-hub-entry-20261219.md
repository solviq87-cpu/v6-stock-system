# 14 再下一波：飞书通知链 hub 注册 + 正式入口 localStorage 挂载（2026-12-19）

范围：只 #1149 本地源，未推送、未合并、未部署；不发真实通知，
恒 `not_sent`。真实飞书通道待本人服务端配置（地址/密钥不进
前端/页面/日志/本地存储）。

## 此前断点

- `muse-distill14-feishu-notify.mjs`（入队/派发尝试/回执预埋/
  队列哈希链持久化）与 `muse-distill14-feishu-reconcile.mjs`
  （12-18 真实证据五卡对账）仅测试引用，hub/正式入口零注册；
  队列 `storage` 注入无正式挂载点，跨重启去重只在测试里成立。

## 本波落地

1. **hub 注册**（`muse-integration-hub.mjs`）：
   `DISTILL_MODULES.feishuNotify14 / feishuReconcile14` 补注册
   （九模块），`DISTILL_WIRING.modules` 同步 9 项；不进
   `INTEGRATION_WIRED` 计数、不认领编号、`signoffDelta 0`。
2. **hub 命名消费面** `createFeishuNotifyHubChain` +
   `FEISHU_NOTIFY_WIRING`（`formalEntryWired:true`、
   `pageUiWired:false` 如实）：
   - 入参白名单 `storage/storageKey/maxEntries/preferences/nowFn`；
     `sender/webhook/secret/token/channel/configured/receipt/
     sentAt/countsAsReal` 等真实发送类声明出现即抛错拒绝，
     值不回显；accessor 入参 fail-closed 不触发；
     `preferences` 只认 `mutedCardTypes/minSeverity` 例外管理。
   - 产出品牌化实例（`isFeishuNotifyHubChain` 验真），伪造链
     不得经正式入口冒充已发送。
   - `enqueue/attemptDispatch/list/status/channelStatus` 结果
     恒 `not_sent` 标注：`delivery.state='not_sent'`、回执真实
     发送字段恒 null/false/0、`sent` 恒 0、`countsAsReal/
     realPost` 恒 false；`sender` 永不调用、自报已配置不采信。
3. **正式入口挂载**（`muse-live-entry.mjs`，照 08 账本26 先例）：
   mount 选项 `feishuNotify`（只认 hub 品牌实例）/
   `feishuNotifyStorage` / `feishuNotifyStorageKey` /
   `feishuNotifyMaxEntries` / `feishuNotifyPreferences` /
   `feishuNotifyConfig`；构造异常登记 error 不崩入口、如实
   未供给。`feishuNotifySupply()` 供数面：入队（本地持久写）
   与 `list`（队列内容）只认服务端会话 `edit`，view/未知拒绝
   不落盘；`status/channelStatus/attemptDispatch` 只报计数/
   通道。`feishuNotifySummary()` 只报计数/持久口径/通道状态，
   不回显队列条目。身份清除不清队列日志（去重防重复入队），
   `clearRealPayloads` 如实标注 `feishuNotifyRetained`。
4. **页面注入**（`muse-live.html`）：`feishuNotifyStorage` 注入
   本页 `localStorage`（探活可写才注入，隐私模式/禁用传 null
   明示 memory-only）；`window.__FAYO_FEISHU_NOTIFY_STATUS__`
   只读状态面。页面 UI 区未接，不冒充已展示。

## 验证

- 新增永久回归 `V6_BO/test/muse-14-feishu-hub-entry.test.mjs`
  5 项：hub 注册+恒 not_sent、真实发送类声明/accessor/偏好
  白名单拒绝、注入 storage 跨重启去重+edit 门、未供给/伪造
  宿主链/损坏日志 fail-closed、页面注入探活在位。
- 专项合跑（本波+hub 注册+notify/queue-persist/cards/
  reconcile）**20/20 pass**；关联（live-entry/formal-entry/
  ui-restore/ledger26-live/distill15-replay-hub-entry）
  **20/20 pass**；架构门禁（batch83/convergence）**23/23 pass**。
- `muse-distill-hub-registration.test.mjs` 断言同步九模块。

## 如实口径

- 转完整 **0**，326 还剩 **326 项**，签收 453/1229 新增 0。
- 未验：真实飞书通道（待本人服务端配置后由服务端发送并回填
  真实回执）、页面 UI 区展示、真机 localStorage、盘中自动
  触发入队（业务信号→入队调用方待中央接线）、中央统一攒批
  推送 #1149 后 CI。
