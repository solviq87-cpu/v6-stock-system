# C31 六路由逐项入账（2026-12-20，剩余308，只#1149本地）

中央复裁（fayo-central-c1-extractor-re-ruling-20261220.md）解除条件：
C31 六路由逐路由写入确认+回读逐项入账，可单独复裁。

## 落地
- `muse-c31-six-routes.mjs`：`runC31SixRoutes` 逐路由真实执行，
  `appendC31SixRoutes` 整包入 C1Ledger 并回读六行指纹/顺序。
  1. `/api/research/cache-scan`：逐股写 MaterializedCache 并回读，
     scanned/skipped/codes/limit 契约字段齐。
  2. `/api/research/cache-ledger`：items 逐股 cacheState/readbackOk。
  3. `/api/research/disk-save`：confirmWrite 严格 true 才写；
     ColumnarHistoryStore 序列化落 storage，恢复校验和逐分区
     回读一致才 verifiedLive，回读不成立恢复原状态。
  4. `/api/research/disk-scan`：从落盘恢复体扫描，未落盘恒
     missing 不借内存冒充。
  5. `/api/research/disk-ledger`：items 落盘分区账目（date/rows/checksum）。
  6. `/api/research/history-refresh`：同批重入幂等
     added0/skipped全，status=refreshed 回读。
- 区分扫描、缓存及持久化；未确认不写、失败保留原状态
  （storage 原文不动，专项钉死）。

## 真实样本实跑（2026-12-18 日线，新浪公开接口授权未明示）
10 只实取（600000/000001/601318/000858/600519/300750/688981/
002594/601899/000333），errors 空。六路由 6/6 done：
cache-scan scanned10/skipped0、cache-ledger items10、
disk-save verifiedLive=true、disk-scan scanned10、
disk-ledger 分区1（rows10）、history-refresh refreshed
added0/skipped10。入账 ok/readbackOk，指纹 3ba8ab9d；
同日 supply=supplied，串日 2026-12-17 missing。
明细 fayo-c31-six-routes-20261220.json。

## 验证
c31-six-routes 4 项（确认入账/未确认保留原状态/空与串日
不假绿/畸形K线落盘拒绝）+ c1 三专项合跑 15/15 pass；
架构门禁 13/13 pass。

## 口径
countsAsReal=false、converted0、signoffDelta0，剩余308不变，
签收453/1229新增0。本地 handler 真实执行≠后端回包，
公开接口授权未明示恒标注。差最后一步：中央单独复裁 C31
是否销账。未推送/未合并/未部署，零新增费用。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
