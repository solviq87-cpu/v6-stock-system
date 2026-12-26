# 116下一：分类修复裁决材料（2026-12-20）

本地 #1149，未推送/未合并/未部署，零新增费用。
本包只供中央裁决，不擅改判定真源：转完整0、
剩余增减0、正式签收453/1229新增0。
材料包 `fayo-116-classify-fix-packet-20261220.json`，
新模块 `muse-116-classify-fix-packet.mjs`，
正式入口 `mount.muse116ClassifyFixPacket` 纯本地。

## 剩余口径核对（308/309）

116 与剩余待核交集0，本批对任一口径增减均为0。
本地文档口径链：FD025 销账后 309→308；其后
`fayo-central-c31-re-ruling-20261220.md` 登记 C31
销账 308→307，但更晚的扫描文档仍写剩余308不变，
两口径并存冲突，待中央台账对账，本批不取舍。
旧模块仍写的 remaining309 为 FD025 销账前口径。

## 根因（实测，非数据被拒）

POOL05/06/07/20/21/22 恰为 `POOL_DEFS` 全部
editOnly 池。非 edit 角色 poolBoard 恒 forbidden
（仅编辑、未请求，rows/count=null 不计0，行为
正确）；提取器 `extractBySpec423` 映射
poolState='locked'，规格入口 gate 把 locked 值判
业务拒绝 → rejected 且 missing 清空
（denominator/count/items 缺失信息丢失）。
同基线（2026-12-18 空路由表）三角色逐号实测：

- view/unknown：六池 rejected、missing=[]、
  reason=入口gate拒绝：业务拒绝：locked
- edit：六池 missing、missing=[denominator,
  count,items]（角色为唯一差异）
- 对照 POOL02（非 editOnly）view：missing，
  missing 同上三字段
- 审计 byState：view missing108/partial2/
  rejected6；edit missing114/partial2
- 闭环裁决：六池现 verdict=incomplete
  （category=null），分布外部58/未完成56/
  差最后一步2（空基线口径）

更正旧登记：修复后审计 rejected6→missing6，
但闭环六池仍 incomplete；旧文「rejected6→
missing/external」中 external 不成立，除非中央
另把六池登记外部类。签收不变。

## 四方案

- **A 提取器改映射** forbidden→not-run+权限标记：
  可行但须硬化。反例实测直供 not-run 全字段
  （denominator/count=0/items=[]）现判 partial；
  poolBoardRows 注入 forbidden+rows+宿主分母若
  只改映射将假 partial，须强制 count/items=null
  且标记不可被供数覆盖。
- **B gate 窄豁免** 池规格 poolState=locked
  （仿 R05 stale 豁免）：不推荐单行。直供 locked
  全字段现 rejected，豁免后将过
  poolStateConsistent（locked 在枚举内）判
  partial，须同步改检查，触碰真源面最大。
- **C 提取层短路（推荐）**：row.state=forbidden
  时短路返回 missing+externalRemaining（edit
  会话权限）+missing 三字段，不进 dispatch423。
  直供 locked 仍 gate rejected，注入 rows 亦
  短路不 partial；不改 gate/规格真源。须保证
  poolBoard 与 poolBoardRows 两路径同短路、
  edit 角色不触发。
- **D 不修**：权限未请求继续误报数据拒绝、
  missing 信息持续丢失，不推荐。

## 反例（现行为实测，裁决后逐条复跑）

直供 locked 全字段 rejected；直供 not-run 全
字段 partial（A 风险）；locked+claimedZeroHit
rejected；poolBoardRows forbidden+rows+分母
rejected（gate 兜底，修复后须仍非 partial）；
模拟信封 not-run 全字段 rejected。

## 裁决后验收清单

view/null 六池 missing+permission 且 missing
三字段逐号；edit 行为不变；直供 locked 仍
rejected；注入 forbidden+rows 不 partial；
模拟/claimedZeroHit 不冒充；审计 byState
rejected-6/missing+6，闭环分布与签收不变，
closure116/pool-rejected6 专项期望同步后全绿。

## 验证

专项 classify-fix-packet 6 + pool-rejected6 6 +
closure116 4 = 16/16 pass。未验：中央裁决、
方案 C 实际落地、edit 会话真解锁回包、盘中/真机。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
