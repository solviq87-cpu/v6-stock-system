# 116攻坚：扫描51中央裁决材料+后端真值8组装+四池35外部清单（2026-12-19）

本地源 #1149，未推送、未合并、未部署。51 = 差最后一步8
+ 后端真值8 + 四池35，逐号唯一。**真正完整0，326还剩
326，正式销账0**；材料齐备≠销账，不放宽标准。

## 一、差最后一步8：中央裁决材料

| 编号 | 路由/字段 | 已有证据 | 裁决前缺项（checklist） | 建议 |
|---|---|---|---|---|
| FD138 | /api/state dashboard.indices[] | strong，真实历史 consumed | 中央裁决；登录真实回包核验 | 登录后可裁 |
| FD141 | /api/state opportunityRadar.items[] | strong consumed | 中央裁决；登录回包；盘中实测 | 登录+盘中后裁 |
| FD116 | /api/shortline candidates[] | strong consumed | 中央裁决；登录回包 | 登录后可裁 |
| FD243 | /api/wash-trend items[] | strong consumed | 中央裁决；登录回包 | 登录后可裁 |
| FD160 | /api/fast-stock-moves/watch items[].name | strong consumed | 中央裁决；登录回包；盘中异动插队实测 | 登录+盘中后裁 |
| FD024 | /api/kline rows[].volume | strong consumed | 中央裁决；登录回包 | 登录后可裁 |
| FD025 | /api/kline rows[].amount | strong consumed | 中央裁决；登录回包 | 登录后可裁 |
| FD173 | /api/v6/matches items[] | 分母已由扫描轮次覆盖组装（名册口径标注，4605不冒充5582） | 中央裁决；登录 matches 回包；盘中两轮覆盖实测 | 登录+盘中后裁 |

机器材料：`buildScan51Packet({closure})` 的
`adjudication8`（逐号 evidence/state/supplied/checklist/
recommendation，FD173 附 denominator）。

## 二、后端真值8：组装口已建，当前全部外部

组装规则（`backend8`）：只认宿主 `sourceKind=fetched`
真实回包；manual/样本池行不升级；拒绝信封、count 与
items 不一致、逐行 quote 键缺失、condition 未在场一律
不组装保持外部。形状齐才 `assembled=true` 提请中央裁决，
仍不自报转完整。

| 编号 | 路由/字段 | 解锁所需后端真值 |
|---|---|---|
| FD140 | /api/state dashboard.rows[] | 后端 dashboard 候选行（池资格真值） |
| FD161 | /api/fast-stock-moves/watch items[].condition | watch condition 逐行在场或后端明示省略语义 |
| FD178 | /api/quant-picks items[] | 池成员行+count 对账 |
| FD182 | /api/quant-picks items[].currentCardObservation.quote | 逐行 quote 键在场（null 明示） |
| FD196 | /api/auction-resonance items[] | 池成员行+count 对账 |
| FD200 | /api/auction-resonance …quote | 逐行 quote 键在场 |
| FD225 | /api/intraday-strong items[] | 池成员行+count 对账 |
| FD229 | /api/intraday-strong …quote | 逐行 quote 键在场 |

当前无登录 fetched 回包：**组装0/8，外部8/8**。解除方式：
本人登录后宿主取上表路由回包以 fetched 喂
`buildScan51Packet({backendSupply})` 复跑，同日证据齐后
中央裁决。替代方案：无合法替代，公开池不得改名冒充。

## 三、四池35：外部清单

FD187–195（/api/quant-picks）、FD205–213
（/api/auction-resonance）、FD234–242
（/api/intraday-strong）、FD251–258（/api/wash-trend），
逐号 route+field 在 `pool35External`（真源
P3A50_POOL35_CASES，防串池串字段）。
外部原因：缺 edit 会话后端 POST 真实回包+回读一致，
且池语义（查询/计算/写、幂等、revision）待中央/主工程
裁决；隔离执行不计真实。解除后：真实 POST→回读逐号
核对→中央裁决销账。当前 **外部35/35**，不阻塞上两组。

## 验证

新增 `muse-03-scan51-adjudication.mjs` + 专项2项，
与 scan-closure 合跑 **6/6 pass**（51唯一、FD173分母、
manual不升级、count矛盾不组装、fetched形状齐才组装）。
未验：登录真实回包、自然盘中、后端四池POST、真机、
全量回归（中央攒批）。
