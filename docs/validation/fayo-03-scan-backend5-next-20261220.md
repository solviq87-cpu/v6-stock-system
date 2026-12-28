# 扫描下一：后端真值8改5（剔除已销FD182/200/229，2026-12-20）

只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、
零新增费用。**本批销账0、转完整0，剩余308不变，
签收453/1229新增0**，countsAsReal=false。

## 口径核对（308，非309）

- FD182/FD200/FD229 已由 consumed16 中央终裁正式销账
  （中央台账 §7 正式销账6号含此三号），不得再列后端待核。
- 剩余：台账 §13 FD025 销账后 309→308；§14 复裁销账0、
  剩余308不变。本模块旧 `remaining309:309` 已改
  `remaining308:308`。其它模块仍写的 309 为 FD025 销账前
  口径，未在本批范围擅改，中央攒批时统一。

## 改动

`muse-03-scan51-adjudication.mjs`：`SCAN51_BACKEND8`
改 `SCAN51_BACKEND5`（FD140/FD161/FD178/FD196/FD225），
新增 `SCAN51_BACKEND_SOLD_EXCLUDED=[FD182,FD200,FD229]`；
`assembleScan51Backend5` / `createScan51Backend5Entry` 为主名，
旧名保留为指向同一改5实现的兼容别名。已销三号即使喂
完美 fetched 供数也只登记「已销号供数剔除」，不组装、
不候选、防重复计数；quote 专用校验随三号一并移除，
三池 count 对账与原假组装拦截（非对象/裸code/重复/
condition畸形/模拟/串路由/零行ok-empty不候选）保留。
`buildScan51Packet` 总数 51→48（裁决8+后端5+四池35），
新增 `backend5/backendIssues/soldExcluded/remaining308`，
`backend8` 字段兼容指向同一5条数组。
正式入口 `mount.scan51Backend5` 真接（`scan51Backend8`
兼容旧名同实现）。

## 下一扫描：后端待中央核5条（当前全部外部）

| 编号 | 路由/字段 | 解锁（差中央核前置） |
|---|---|---|
| FD140 | /api/state dashboard.rows[] | 登录 fetched dashboard 候选行（池资格真值） |
| FD161 | /api/fast-stock-moves/watch items[].condition | fetched 逐行 condition 在场或后端明示省略语义 |
| FD178 | /api/quant-picks items[] | fetched 池成员行+count 对账 |
| FD196 | /api/auction-resonance items[] | fetched 池成员行+count 对账 |
| FD225 | /api/intraday-strong items[] | fetched 池成员行+count 对账 |

无登录 fetched 回包：组装0/5、pending5/5、候选0。
解除：本人登录后宿主取上表路由以 fetched 喂
`mount.scan51Backend5.assemble(...)`，形状齐逐号提请
中央裁决；样本/manual/公开行情不冒充。无合法替代。

## 验证

专项+关联合跑 **10/10 pass / 0 fail / 0 cancelled**
（scan51-adjudication、backend8-recheck 改5、scan-closure），
含已销三号完美供数剔除反例。正式入口实测：ids 为上表5号、
total5、pending5、remaining308，旧名别名喂 FD182 完美
供数 assembled=[] 并登记剔除。未验：登录真实回包、自然
盘中、真机、全量回归（中央攒批）。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
