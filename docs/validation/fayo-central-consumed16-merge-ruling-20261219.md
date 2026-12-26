# 中央验收合并裁决：FD024/FD138 + consumed16 + REPORT03/FD048（2026-12-19 23:06）

> 本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
> 未推送、未合并、未部署、零新增费用。本裁决只做证据核验与
> 防重复计数，不放宽原始验收标准。

## 证据复核（本批实跑）

- 02 A组：`muse-02-a-group-closeout.test.mjs` 3/3；
  11 consumed16：`muse-real-batch-d.test.mjs` 4/4；
  合跑 **7/7 pass**（本批复跑）。
- FD024 `/api/kline rows[].volume`、FD138
  `/api/state dashboard.indices[]`：2026-12-18 真实收盘
  样本经正式入口单链 `createLiveEntryMount →
  injectRealPayloads → dispatchLive` 判定 **consumed**，
  空供数 missing 反例成立；但 `ok=false`、
  `responseVerified=false`，供数是免费源 adapter-mapped，
  非后端登录真实回包。
- consumed16（11号）：FD138/140/141/160/161/116/178/
  182/196/200/225/229/243/024/025/FD173，16/16
  consumed、空供数 16/16 missing、issues 空、`ok` 恒
  false；FD173 名册 5582/5582（科创617+北交360补齐）。
  全部为 adapter-mapped 历史收盘，非后端回包、非盘中。

## 防重复计数（合并裁决核心）

- 02 A组四号 {FD024, FD138, REPORT03, FD048} 与
  11 consumed16 的交集 = **{FD024, FD138} 共2号**。
  FD024/FD138 是 consumed16 的子集，**不得按
  「A组2号 + consumed16」计18号候选**。
- 本批唯一编号并集 = consumed16 + REPORT03 + FD048
  = **18号**（16+2），其中候选 consumed 16号、
  partial 1号（REPORT03）、missing 1号（FD048）。
- 16号均在326中央台账逐编号表中各出现一次
  （已接可达、空载荷 missing），REPORT03/FD048 同在
  台账各一次；无台账外编号、无重复登记。
- EV14/EV08/MD30/SYS38/116 ready5 属其他中央组，
  与本批18号零交集，合并汇报时另计不重叠。

## 裁决：本批正式销账 0号（不放宽标准）

consumed 只证明「真实历史数据被正式入口判定层消费」，
不等于原始任务验收完成：

1. 原始语义是后端字段（`GET /api/kline`、
   `GET /api/state` 等）真实回包的键名/类型/单位/null
   口径；现供数 adapter-mapped，FD024 量单位
   （股/手+`volumeUnit`）、FD138 指数原始行
   （key/name/price/prevClose/date/量额单位）均未经
   后端回包逐行核对，producer 明示「后端供原始值」。
2. 16号 `ok=false`、`responseVerified=false`，
   未经实际页面逐卡逐指标展示核对（40卡口径），
   接口/判定层证据不能替代页面真实验收。
3. 因此 11号「只差中央裁决一步、登记后326→310」
   **不采纳**：中央裁决不能替代后端回包与页面验收，
   采纳即放宽标准。16号定级为**候选（consumed证据齐、
   差后端回包+页面验收）**，与02 A组裁决一致，
   两线证据合并为同一证据包，不重复计数、不重复开发。

## 计数口径（本批）

- 本轮开始剩余：326
- 本批正式验收完成/销账：**0号**
- 本批候选：consumed **16号**（含FD024/FD138，只计一次）
- 当前正式剩余：**326**（本批不扣减；其他中央组
  EV14等若销账由其裁决单独扣减，零交集不重叠）
- 正式签收 453/1229 新增 0。

## 外部阻塞清单（逐号，不阻塞其他编号）

| 编号 | 已完成 | 尚缺真实证据 | 替代方案 | 需谁提供 | 解除后验收 |
|---|---|---|---|---|---|
| consumed16（FD138/140/141） | 真实收盘 consumed+反例 | 后端 `/api/state` 登录回包原始行逐行核对+页面C01/C02/C17/C38等逐指标展示 | 无合法替代（免费源已用作候选证据，不能冒充后端） | 本人登录正式入口，宿主供给 fetched 回包 | 同链复跑 responseVerified+页面核对，逐号销账 |
| consumed16（FD160/161/116/178/182/196/200/225/229/243/173） | 同上，FD173分母5582补齐 | 各池路由（fast-stock-moves/shortline/quant-picks/auction-resonance/intraday-strong/wash-trend/matches）登录回包+池成员资格真值；FD173 coverage adapter scope 须后端信号扫描确认 | 无 | 本人登录+主工程池真值 | 同上逐号复跑；FD173若后端不认adapter scope退回undetermined，其余15不受影响 |
| consumed16（FD024/025） | 同上 | `/api/kline` 登录回包量单位定版（股/手+volumeUnit）、amountMethod（reported/估算） | 无 | 本人登录+主工程单位定版 | 同上 |
| REPORT03 | 本地注册表复算 partial 34/40，注入态证据丢失断点已修 | ①6卡（C20/C21/C26/C34/C35/C36）字段契约/note证据；②40卡登录真实回包逐卡验收（responseVerified 0/40） | 无（不可自创字段冒充证据） | 主工程补6卡契约；本人登录供给40卡回包 | 契约到后复算40/40+逐卡页面验收后销账 |
| FD048 | 接线/判定/反例齐，无回包 missing 不填零，未知角色不冒充 | 后端 `/api/lock/status` 登录回包 `role` 真值（edit/view/null）与会话角色一致性 | 无（会话投影 consumed 不计，已排除） | 本人登录正式入口供给 fetched 回包 | fetched 复跑 role 一致即销账 |

注：FD048 与 FN048（`/api/devices`，01组外部清单）
是不同编号，不得混计；FN072/FN048 归01组。

## 下一步（内部可做，不等外部）

- 16号证据包冻结，外部回包到达时同链批量复跑销账，
  不再重复开发/重复测试本组。
- 内部代理调往116审计89缺失与40卡页面验收等
  可自主攻坚组；本组仅保留回包到达后的复跑动作。
- 未验：登录回包、页面逐卡、盘中、真机、飞书、
  全量回归与CI（19/20门禁组）。待中央统一攒批推送 #1149。
