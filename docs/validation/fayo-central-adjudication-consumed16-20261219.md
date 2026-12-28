# 中央验收裁决：consumed16 销账 + EV14/EV08 空表假绿修复（2026-12-19 23:06）

> 本地源 #1149，未推送、未合并、未部署、不放宽标准，零新增费用。

## consumed16 逐号核原始标准

核对依据：中央台账 16 号均在 326 内（已接可达/p2a-fdget158）；
`fayo-11-closeout-consumed16-20261219.md` 证据包；五条件
①语义实现/接线可达 ②缺失如实 ③原反例+永久回归 ④证据边界
⑤中央裁决登记（本文件）。

| 编号 | route/path | 入口判定 | 空供数反例 | 裁决 |
|---|---|---|---|---|
| FD138 | /api/state dashboard.indices[] | consumed | missing | 销账 |
| FD140 | /api/state dashboard.rows[] | consumed | missing | 销账 |
| FD141 | /api/state opportunityRadar.items[] | consumed | missing | 销账 |
| FD160 | /api/fast-stock-moves/watch items[].name | consumed | missing | 销账 |
| FD161 | /api/fast-stock-moves/watch items[].condition | consumed | missing | 销账 |
| FD116 | /api/shortline candidates[] | consumed | missing | 销账 |
| FD178 | /api/quant-picks items[] | consumed | missing | 销账 |
| FD182 | /api/quant-picks items[].currentCardObservation.quote | consumed | missing | 销账 |
| FD196 | /api/auction-resonance items[] | consumed | missing | 销账 |
| FD200 | /api/auction-resonance items[].currentCardObservation.quote | consumed | missing | 销账 |
| FD225 | /api/intraday-strong items[] | consumed | missing | 销账 |
| FD229 | /api/intraday-strong items[].currentCardObservation.quote | consumed | missing | 销账 |
| FD243 | /api/wash-trend items[] | consumed | missing | 销账 |
| FD024 | /api/kline rows[].volume | consumed | missing | 销账 |
| FD025 | /api/kline rows[].amount | consumed | missing | 销账 |
| FD173 | /api/v6/matches items[] | consumed | missing | 销账（adapter 名册 scope 明示，liveCertified=false） |

证据：真实取数（新浪 hs_a 名册 5582/5582、科创617+北交360
补齐、池行 79/79 名称价格一致）、正式入口
createLiveEntryMount→injectRealPayloads→dispatchLive 实跑
16/16 consumed、空供数 16/16 missing 无假 consumed、
batch-c+d 回归 8/8 本轮复跑通过。边界如实：adapter-mapped
历史收盘（2026-12-18）、非后端回包、responseVerified=false、
ok 恒 false 签收封顶。另计验收不解除：登录回包逐卡、盘中、
真机、飞书、正式签收 453/1229 新增 0。

**裁决：16 号符合五条件，正式销账。326 → 310。**

## EV14/EV08 空表假绿修复（不销账）

缺陷：空路由表 `{}` 时 produceEV14 派生缺项五要素 ready、
EV08 not-run 被供数，均无真实取数证据即假绿。
修复：`fetchEvidenceOf` 真实取数证据门——表中至少一条未被
拒绝的 fetched 路由回包，或 fetchEvidence 记录实际取数尝试
（attemptedRoutes+fetchedAt）；无证据 produceEV14 返回 null、
assessCloseout4/deriveP1aLiveSupply 不供 EV08、trulyComplete
恒 false。与并行红队 fetchAttempts 门合并保留（更严）。
回归：closeout4 7/7（含新增空表反例）。
EV14/EV08 差最后一步：正式入口真实取数尝试证据下 fetched
实跑登记后另行裁决，本轮不销账、不计入 310 扣减。
