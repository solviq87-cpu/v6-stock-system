# 14号再下一波：飞书通知队列持久化+去重跨重启（2026-12-19）

范围：只 #1149 本地源，未推送、未合并、未部署，未发真实通知，
零新增费用。恒 `not_sent`，持久化不冒充已发送/已送达。

## 改动

- `V6_BO/public/nova/muse-distill14-feishu-notify.mjs`
  - `createFeishuNotifyChain({storage, storageKey?, maxEntries?})`：
    注入本地存储适配器 `{getItem,setItem}`（浏览器 localStorage
    同形；口径对齐 ledger26 持久化）后，入队条目（queued/held/
    suppressed）以 SHA-256 哈希链日志落盘（默认键
    `fayo-feishu-notify-queue-v1`，默认上限 5000 条）。
  - 重启恢复：新实例同 storage 读日志→验链→语义校验→恢复队列、
    counts、序号与 dedupeKey 去重集；同一卡跨重启 `duplicate:true`
    不重复入队，序号续接不撞 id。
  - 落盘成功才入队并报 `persisted:true`；写失败
    `storage-write-failed` 整单拒绝不入队。未注入 storage 保持旧
    口径 `memory-only`/`persisted:false`。
  - fail-closed：日志非 JSON/形状坏/哈希链断/语义造假（回执自称
    confirmed、sentAt 非空、gatewayAccepted=true、敏感键等，
    即使重算哈希）→ 整队 `corrupt`，拒绝新入队、不静默清空、
    不覆盖原日志，`status().corrupt` 明示原因。
  - 双实例同 storage 分歧：写入前比对原始日志，分歧
    `storage-diverged` 拒绝覆盖（防丢对方去重键）。
  - 满额 `queue-full` 如实拒绝，不淘汰旧去重键（淘汰即跨重启
    重复入队）；去重判定优先于偏好 suppressed，偏好变化不绕过
    已排队同键重复留痕。
  - 恢复条目回执仍恒 `not_sent`，sentAt/receiptAt/messageId 恒
    null，gatewayAccepted/deviceConfirmed 恒 false，attempts 恒 0，
    `countsAsReal:false`；`attemptDispatch` 仍恒 not_sent、sender
    永不调用。`status()` 新增 `persistence/corrupt/entries/cap`。
  - 新增 `createFeishuMemoryStorage()` 同形内存适配器（无
    localStorage 宿主/测试用）。
- `V6_BO/test/muse-distill14-feishu-queue-persist.test.mjs` 新增
  永久回归 3 项：跨重启恢复+去重+序号续接；篡改/重算哈希造假
  已发送/非 JSON 日志 fail-closed 不清空；写失败不入队、双实例
  分歧、满额不淘汰、非法适配器抛错、未注入旧口径。

## 验证

- 飞书四文件（cards/notify/reconcile/queue-persist）13/13 pass。
- 架构收敛 + distill hub 注册 15/15 pass。

## 如实口径

- 转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
- 未接正式入口/hub 中央注册（防并行冲突，待中央统一集成）；
  宿主注入真实 localStorage、真机重启恢复、真实飞书通道配置后
  服务端发送与真实回执均未验。通道仍待本人配置，密钥/地址不进
  本模块、不进本地存储日志。
