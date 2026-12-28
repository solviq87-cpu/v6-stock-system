# 中央滚动裁决：116 bulk89 候选五号（2026-12-20 加速批）

只 #1149 本地源，未推送/未合并/未部署、零新增费用、
工作台未写仓库。116 与剩余 307 交集 0，本裁决
**剩余 307 不变、销账 0**，签收 453/1229 新增 0。
材料：fayo-116-bulk89-review-20261220.md（候选 7 号；
C01 已 view3 裁决转完整、C31 已销账，均不重复裁）。
中央独立复跑 bulk89+c38+view3 专项 14/14 pass，
并核 semantics-423 原始规格逐号。

## 逐号裁决（批量：0 转完整 / 4 维持 / 1 已裁确认）

| 号 | 裁决 | 理由 |
|---|---|---|
| FN005 盘中强势 | **B 不改名替代** | 规格为后端路由 /api/intraday-strong（route/day/count/items，rowsDay）；东财 QS 强势池 91/91 门全过属 vendor-defined，厂商定义≠后端强势阈值/量比/时点口径。改名展示即把厂商池冒充后端策略池，属改语义降标准。公开行保留证据，恒 adapter-mapped |
| FN006 洗盘趋势 | **B 不改名替代** | 规格 /api/wash-trend 含 snapshotDay 与趋势判定；东财 ZB 炸板池 17/17 只是炸板成员事实，无洗盘趋势判定，定义不等价。炸板事实本身已由 REVIEW03 完整口径覆盖，不重复计 |
| FN008 短线速览 | **B 不改名替代** | 规格 /api/shortline 须 candidates/snapshotDay/marketFrozen（frozenNotLive）；东财 ZT 涨停池 50/50 不供 candidates 语义与 marketFrozen，字段本身未供齐。涨停事实已由 REVIEW02 覆盖，不重复计 |
| C38 雷达订阅 | **B 维持差最后一步** | 116 规格四字段（receiverId/enabled/triggers/subscriptionId，distinctIds）本地配置回读属实（真实事件 67 条、回读指纹一致），但 receiverId 为 local- 本地身份、triggers 为本地词表，非后端接收器目标身份与支持触发集；与 40 卡 C38 裁决 B（status/revision/focus/minimumPriority、watch condition、后端词表缺）同实体同口径，不在 116 另开完整。本地闭环保留候选 |
| EV14 | **已裁确认，不重复** | 并行中央裁决 fayo-central-ev14-c36-batch-ruling 已在形状硬化+页面上下文生产者落地后转真正完整（116 complete 15→16）。本批只确认，不再计数 |

## 与先例的区分

REVIEW02-05/C05/R04/R05 转完整前提：规格语义本身即
市场事实（涨停/炸板/搜索/覆盖），公开源供齐全部
字段+第二源交叉，仅来源为 adapter。FN005/006/008
语义是后端策略池判定，公开池是另一定义；C38 缺
后端实体字段。选 A 即以相邻事实冒充原语义，违反
不降标准。七池材料包 A 改名选项同理不采纳为销账
口径（展示层可标注公开池名称供参考，但不转完整、
不扣数，须恒标公开定义≠后端池）。

## 解除条件（到账同链批量复裁，不重复开发）

- FN005/006/008：本人 edit 登录后三路由真实回包
  （route/day/count/items 及 snapshotDay/candidates/
  marketFrozen 逐字段）+ 宿主注入同链复跑；或主工程
  书面定版三池定义=公开池定义（定版须含阈值/时点），
  届时按定版语义复裁。
- C38：/api/opportunity-radar/receiver 真实回包
  （status/revision/focus/minimumPriority）+ watch
  condition + 后端触发词表定版，本地回读链复用。
- EV14：浏览器 DOM/真机呈现另计，不影响已转完整。

## 计数

- 116 真正完整 16 不变（本批新增 0；EV14 已在
  15→16 计入，防重复）。
- 剩余 **307 不变**，销账 0，签收 453/1229 新增 0，
  countsAsReal=false。
- 未验另计：登录回包、盘中、真机、授权明示、飞书。
