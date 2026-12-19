# 模块8/20 扫描51差最后一步8条组装（2026-12-20）

本地源 #1149，未推送、未合并、未部署。**本批销账0，
剩余309不变，签收新增0**；组装齐≠转完整，中央裁决销账。

## 做了什么

此前 `muse-03-scan51-adjudication.mjs` 的 adjudication8
只有裁决材料清单，登录回包无逐字段组装判定、正式入口
零消费。新增 `V6_BO/public/nova/muse-03-scan51-laststep8.mjs`
真组装，并经 `muse-live-entry.mjs` 的
`mount.scan51LastStep8` 接正式入口可调用（实测 mounted、
空供数 total8/assembled0/remaining309）。

组装三条件逐号判定 `assembleScan51LastStep8({closure,
loginSupply, intradaySupply})`：

1. 闭包证据：7条须 supplied+consumed；FD173 须扫描分母
   已组装+供数（名册口径如实，4605不冒充5582）。
2. 登录回包：只认宿主 `sourceKind=fetched`，拒绝信封、
   manual/样本不升级；逐字段形状核对——FD138 indices
   非空逐行 code/symbol、FD141 radar items 数组、FD116
   candidates 逐行 code/symbol、FD243 wash items 数组、
   FD160 watch items[].name 逐行在场、FD024/FD025 kline
   rows[].volume/amount 逐行有限非负数（字符串不强转、
   不填零）、FD173 matches items+分母整数自洽且与扫描
   轮次分母一致（防串轮次）。
3. 盘中项（FD141/FD160/FD173）：只认
   `intraday-observed` 登记；FD173≥2轮，FD160 异动
   插队 maxLatencySec≤10。

三者齐才 `assembled=true/candidateForCentral=true`
提请中央裁决；`complete` 恒 false、converted0、
countsAsReal false。缺项逐号列 `missing[]` 与 unlock。

## 当前状态（无登录/盘中供数）

8条（FD138/141/116/243/160/024/025/173）全部 pending：
差登录 fetched 回包逐号核验，盘中3条另差自然交易时段
登记。解除：本人登录后宿主取各路由回包以 fetched 喂
`mount.scan51LastStep8.assemble(...)`、盘中登记齐后
同日复跑，assembled 逐号提请中央裁决销账。无合法替代，
公开行情/样本不冒充。

附带发现：闭包历史样本 zbPool 为空时 FD243 为 missing
（wash-trend 供数源于炸板池），组装正确拦截不放行；
专项样本补炸板行后 consumed。

## 验证

新增专项4项，与 scan51-adjudication、scan-closure 合跑
**10/10 pass**（无供数8 pending、供数齐8组装仍不转
完整、manual不升级/数值强转拒绝/分母串轮次/盘中时延
超限四反例拦截、入口命名空间可调用）。正式入口 mount
实测可达。未验：登录真实回包、自然盘中、真机、全量
回归（中央攒批）。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
