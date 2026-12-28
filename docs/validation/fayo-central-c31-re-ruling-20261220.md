# 中央复裁 C31（2026-12-20，剩余308→307，只#1149本地）

## 裁决：C31正式销账1号，剩余308→307

C31在308内，未销账过，无重复计数。对照上轮解除条件
（fayo-central-c1-extractor-re-ruling-20261220.md：六路由逐路由
写入确认+回读逐项入账，可单独复裁）与原始标题语义
（缓存磁盘实验：区分扫描、缓存及持久化，写入须确认并回读，
失败保留原状态）逐项复核：

- 六路由逐项真实执行：cache-scan scanned10/skipped0、
  cache-ledger items10逐股hit+readbackOk、disk-save
  confirmWrite严格true才写且verifiedLive=true、disk-scan
  scanned10（未落盘恒missing不借内存）、disk-ledger分区1
  rows10含checksum、history-refresh refreshed added0/skipped10
  幂等。整包入C1Ledger回读六行指纹/顺序，指纹3ba8ab9d。
- 真实样本：2026-12-18十只日线实取errors空，同日supply=
  supplied、串日2026-12-17 missing不假绿。
- 反例：未确认不写且storage原文不动（失败保留原状态）、
  空/串日不假绿、畸形K线落盘拒绝，专项钉死。
- 正式入口接线：muse-live-entry引用integration-next4-entry，
  后者调用runC31SixRoutes/appendC31SixRoutes，非孤立模块。
- 独立复跑：c31-six-routes+c1三专项15/15 pass。

与backend10/MD18先例同口径：本号语义即本地缓存/磁盘实验
的扫描-缓存-持久化区分与确认回读，本地handler真实执行即
语义真值，不依赖后端选股/信号定性。

另计保留：本地handler≠后端回包、公开接口授权未明示
countsAsReal=false、真机/盘中/正式签收453/1229新增0。
未推送/未合并/未部署，零新增费用。台账§15登记307。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
