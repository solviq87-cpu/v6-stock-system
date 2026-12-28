# 中央验收裁决：FD173 口径冲突 + EV14 台账归属（2026-12-19）

本地源 #1149，未推送、未合并、未部署、不签收。

## FD173 裁决：不销账，维持 undetermined（07 口径成立，11 consumed 不成立为转完整）

原始标准：FD173 = `GET /api/v6/matches` 的 `items[]`（candidate），
同组 FD167–177 为 snapshotId/totalScanned/totalStocks/totalSignals/
hasMore/nextCursor/items/completeForScope/liveCertified，即**后端全市场
信号扫描归档**的匹配信号行与覆盖分母，语义是后端扫描产出的信号，
不是任意真实池行。五条件①标题语义逐项实现，编号映射/形状判定不算。

- 11 号证据真实但语义错位：名册 5582/5582（含科创617+北交360）
  对账完整，items 为东财涨停+炸板池 adapter-mapped，coverage
  scope 自述「adapter 名册报价扫描，非后端信号扫描」，
  liveCertified=false。分母环闭合 ≠ matches 信号环闭合；
  consumed 判定只验形状+覆盖，不验 items 信号语义来源，
  以池行冒充后端 matches 信号正是防误销账要拦的假绿。
- 07 号口径正确：分母 totalStocks=5582 已齐，差后端
  archive.matches 回包（items/totalSignals/tradeDate）真值，
  state=undetermined-backend-matches，countsAsReal=false。
- 03 号同向：FD173 只到 consumed 候选，差中央裁决+登录真实回包。

结论：FD173 **不计转完整、不销账**，326 剩余不因 FD173 减少；
11 号 consumed16 证据包中 FD173 一项驳回，其余 15 号不受影响
（11 号凭据已预登记此退回路径）。解除条件单一：后端
`/api/v6/matches` 真实回包（登录宿主取数）items/totalSignals/
tradeDate 与 5582 分母同日对账，复跑 dispatchLive 后再提请裁决。
名册/分母成果保留复用，不重复开发。

## EV14（及 EV08）确认：不在 326 内，不得计入 326 减少

机器核对中央台账 §3 逐编号表：326 行、326 唯一，FD173 在内，
**EV14 不在、EV08 不在**（326 内 EV 仅 EV09/EV10）。
EV14/EV08 属 116 审计/P1-A 候选，离线绿可作 116 口径进展，
但销账不得扣减 326；攻坚分配表把 EV14/EV08 列候选时须标注
非 326，防止候选数与 326 减少混计。同理 MD30/SYS38 销账前
须先核台账归属再计。

## 计数
本裁决正式销账 0，326 还剩 326，签收 453/1229 新增 0。
