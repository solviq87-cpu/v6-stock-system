# C1六号账本handler供数建设（2026-12-20，剩余309，只#1149本地）

六号 C03/C04/C22/C31/C37/C39。按中央裁决解除条件建账本存储+
handler供数：`muse-c1-ledger-handler.mjs` append-only账本、
指纹校验、写入→回读一致、同日供数喂 p1aProducers、串日拒绝、
空账如实missing。路由登记：C31六路由、其余逐号（C1_ROUTES）。

验证：专项4+候选3合跑7/7 pass；空账 supplied0/missing6 不假绿；
C03七池样本写入回读 supplied，串日 missing。

口径：countsAsReal=false、converted0、signoffDelta0，剩余309不变。
差最后一步：真实样本逐号入账（七池成员/竞价冻结/backtest任务/
cache-disk六路由/decision凭据/preferences-history）+正式入口同日
实测后中央复裁。未推送/未合并/未部署。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
