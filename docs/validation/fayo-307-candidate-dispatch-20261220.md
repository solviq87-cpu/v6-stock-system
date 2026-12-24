# 307 统一运行器候选自动送裁链（加速批-开源审查，2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148，
> 零新增费用，工作台未写仓库。
> **销账 0、真正完整 0、剩余 307 不变、签收 453/1229 新增 0。**

## 链路（此前只有候选名单，无送裁包/幂等/回执）

- 新增 `muse-307-candidate-dispatch.mjs`：
  `dispatchUnified307(evidenceById, opts)` = 统一运行器
  （覆盖不完整不送裁）→ `buildDispatchPackets` 自动组包 →
  中央逐号裁决 → `applyCentralReceipts` 回执校验。
- 候选由 rows 明细复算，不信自报 candidates 汇总；已销 19 号
  （含 FD025/C31）、重复号、missing 非空、自报
  countsAsReal/signoffDelta、顶层模拟/拒绝一律不送裁，
  逐号登记 held 原因，防重复销账。
- 按 side/root 分组、每批 ≤20（10–20 组攒批口径），确定性
  排序；逐号证据指纹（distill19 `payloadDigest` 规范 JSON
  SHA-256）+ 包指纹，`priorFingerprints` 幂等：同证据重跑
  跳过、证据变化只重送受影响包，不重复送裁。
- 回执校验：未知包/包外号/重复裁决/非法判定/模拟信封逐条
  登记不计；writeoff 只汇总 `pendingLedgerWriteoff` 待中央
  登记台账，本链不自扣剩余、writeoff 恒 0、整包不整批扣减。
- 入口工厂 `createCandidateDispatchEntry()` 已备；正式入口
  mount 归集成 owner 静默窗口挂载，未擅改公共 live-entry。

## 实跑验证

- 空输入全链：coverageComplete=true、候选 0、送裁包 0、
  冻结 307、剩余 307（外部条件未到账如实，不假绿）。
- 专项 5 + 统一运行器 2 + 防重复销账门禁 3 合跑 **10/10
  pass**（含已销/重复/missing 拦截、45 号分批 20/20/5、
  幂等跳过与证据变化重送、回执五类非法不计原反例）。
- 架构门禁合跑 1 红为并行线新模块
  `muse-checkpoint9-backend-sample-pack.mjs` 未接判定真源，
  非本批引入，未抢改未放宽；本模块已接
  payloadRejection/simulatedMarker 判定真源。

## 差最后一步

- 外部真值（登录/后端样本/治理/研究样本/盘中/真机/飞书）
  到账后同一证据包喂 `dispatchUnified307`，候选自动分批
  送中央滚动逐号裁决，回执经 `applyCentralReceipts` 校验
  后由中央登记台账扣减；盘中/真机/登录未验。
