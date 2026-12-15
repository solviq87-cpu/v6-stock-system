# #1122 96f 独立有界复核

准确 head `96f7d8bf06a71348559d2f8665fd79706c7f9afa`，tree `6244408c196f20c2d20051aa27240e029ea42dc0`，父 `39d6f746cefe36d8e7b6b90d781231496342d4e7`。工作树干净；唯一差量为原两数组读侧模块与对应两测试。无新增调用方。

原独立 probe 的夹具与输入逐字保留，只将 require 定位到准确工作树。本次正常对照 matched，原十个实际误报输入全部 mismatch：未知、未发、撤回、盘后、未来、池错日、复盘撤回、重复复盘、档案换事件、回执与档案重复次数不等。MAX_SAFE_INTEGER 坏时钟不再打断整批，正常身份仍 matched，坏行单独计 1。非法日计 invalid；不同根因与自报 sent 的短键仍 actual unknown；保留无效/重复键分母。17 项针对上述原输入的结果断言通过，见 original-results.json；旧 39d6 失败原件及本次输入均未改。

另做 13 项静态身份及原生命周期键映射核对，见 lifecycle-static.json。原 risk-alert-lifecycle.js 字节未改：eventFor 以账户时期、根因、事件序号及种类产生 event.id；reserveDelivery 以 digest([event.id, 'private-original-queue']) 产生 delivery.id；notificationReview 供给 eventId/eventRecordedAt/deliveryId/reservedAt。新审计使用同一公式，只计对应实际预留身份；错配、显式别名冲突、重复事件或重复预留均不计 reservation-observed。普通 date/code/kind/episode 短键只产生 hypotheticalVerdict，actual verdict 始终 unknown。已读原真实生命周期临时目录/假时钟回归及原 57/57 记录，本次不重跑其引擎或全部专项。

未见独立源审阻断。它们仍只是调用方传入数组的一致性诊断：reconciliation 的 receiverConfirmed/archiveVerified 均 false，dedup 的 cooldownCoverage 为 unknown；四源匹配不证明原 journal/分段字节完整、真实恢复、接收端确认或真实冷却覆盖，notificationReview 最近 16 条也不等于全历史。新增正式验收 0，未发送、未重试、未读取生产、未部署；新统一准确候选仍需原全部门禁。
