# 307 送裁日志 outbox（加速批-开源审查，2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148，
> 零新增费用，工作台未写仓库。
> **销账 0、真正完整 0、剩余 307 不变、签收 453/1229 新增 0。**

## 缺口与落地

送裁链（统一运行器→自动组包→中央回执）此前幂等靠调用方手传
`priorFingerprints`、回执无跨运行记忆：重跑重复送裁、重复回执
可重复登记 writeoff。借鉴成熟开源 outbox/journal 机制净室独立
实现（不下载不运行外部代码）：

- 新增 `muse-307-dispatch-journal.mjs`：
  `createDispatchJournal(adapter)`，适配器契约
  `{get,set}` 同步（宿主 localStorage/IDB/文件注入）；无适配器
  恒内存并标 `durable:false`，不冒充已持久化。
- `dispatch()`：读日志已送指纹作 prior 喂送裁链，新包先登记
  日志再视为已送，崩溃重跑不重复送；证据包模拟/拒绝信封整批
  不送裁（接判定真源）。
- `applyReceipts()`：已裁决号跨运行去重（重复回执逐号登记
  issue 不计），writeoff 进待台账队列去重排队，仍不扣剩余。
- `confirmLedgerRegistered(ids)`：中央登记台账后确认出队，
  只清队列不改裁决记录，出队后重复回执仍被挡、不会重新排队；
  未知号如实登记。
- 防篡改：日志事件哈希链（distill19 规范 JSON SHA-256）+
  状态与链事件重演一致性复算；只改队列/裁决不改链、改链事件、
  链断裂、形状非法、不可解析——整本冻结不送裁，不带病运行。

## 实跑验证

- 新专项 4 + 送裁链 5 + 统一运行器 2 合跑 **11/11 pass**：
  空输入 0 包非持久标注、回执跨实例去重、writeoff 排队与确认
  出队、篡改/损坏冻结、模拟包整批拒。
- 探针：仅篡改 `pendingLedgerWriteoff` 塞入 FD777（链不动）
  → 状态重演不一致整本冻结，假 writeoff 进不了队列。
- 架构/模板门禁合跑 2 红为并行线新模块
  `muse-research36-owner-leg-drill.mjs`、
  `muse-threshold4-page-gate.mjs` 未接判定真源，非本批引入，
  未抢改未放宽；本模块已接 payloadRejection/simulatedMarker。

## 差最后一步

- 正式入口 mount 与宿主持久适配器注入归集成 owner 静默窗口
  落地，未擅改公共 live-entry；外部真值到账后同一日志实例
  喂证据包自动送裁、回执入日志、中央登记台账后确认出队。
- 盘中/真机/登录/飞书未验。
