# C1真实样本入账+正式入口实测（2026-12-20，剩余309，只#1149本地）

六号 C03/C04/C22/C31/C37/C39。真实取数（2026-12-18 收盘，
公开接口授权未明示恒标注）+ 本地真实执行，经正式入口挂载
`createLiveEntryMount` edit 会话入账实测。

## 落地
- `muse-c1-real-sample.mjs`：真实样本组装/取数/入账。
  东财三池实取涨停50/炸板17/跌停12 complete；新浪 600000
  日线 OHLC 10.50/10.57/10.36/10.41；上证指数80日交易日历；
  C31 缓存真实写→回读。七池成员后端独有逐池 unpublished
  不造名单，外部三池只作证据字段；C04 竞价冻结档案未供
  archiveState=missing 显原因；C39 history 不可用如实。
- `muse-live-entry.mjs`：C1账本正式入口接线——mount 单实例、
  `appendC1Sample` 只认服务端 edit 会话、`c1LedgerSupply(day)`
  同日供数、dispatchLive 同日账本回读供 supplyById（宿主已供
  不覆盖、串日不供）。
- 修碰撞误杀：C37 `rejected/pending` 业务计数被
  payloadRejection 拒入账，账本 append 改经碰撞表窄豁免
  剔除合法字段后判定，拒绝信封仍拒。

## 实测（正式入口，edit 会话，tradeDay=2026-12-18）
- 六号入账 ok+readbackOk 6/6，指纹逐号登记（JSON 明细）。
- 同日供数 supplied 5/6；C04 partial（下一交易日日历未覆盖，
  不臆造节假日）。
- 串日（12-17）supplied 0；view 会话入账拒绝零落账。
- dispatchLive 六号 owner（p1a-dispatch）仍 missing/conflict：
  账本供数面已通，owner 提取器未消费账本载荷，如实登记，
  不冒充派发通过。

## 验证
专项 muse-c1-real-sample 3 + ledger-handler 4 + algo6候选 3
合跑 10/10；架构门禁 13/13；live-entry 7/7。
明细：fayo-c1-real-sample-20261220.json。

## 口径
countsAsReal=false、converted 0、signoffDelta 0，剩余309不变，
签收453/1229新增0。差最后一步：中央复裁（224口径真实样本
入账+正式入口同日实测已齐）；后端七池成员/竞价冻结/
preferences-history 真值与 dispatch owner 提取消费另计保留。
未推送/未合并/未部署，零新增费用。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
