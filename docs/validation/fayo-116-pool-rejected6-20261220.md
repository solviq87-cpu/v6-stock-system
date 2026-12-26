# 116下一：池拒绝6根因替代方案（2026-12-20）

本地 #1149，未推送/未合并/未部署，零新增费用。
116与309交集0：转完整0，剩余309不变，签收新增0。

## 根因（实测复现，非数据被拒）
POOL05/06/07/20/21/22 恰为 `POOL_DEFS` 全部
editOnly 池。审计以 view/unknown 角色跑 poolBoard
时六池恒 forbidden（仅编辑、未请求，rows/count=null
不计0，行为正确）；提取器映射 poolState='locked'，
规格入口 gate 把 locked 当业务拒绝 →
state='rejected' 且 missing 被清空
（denominator/count/items 缺失信息丢失，专项逐号
对账 dispatchP1a 实测）。其余池 missing 态映射
unjudged/not-run 故如实 missing。即权限未请求被
误分类为数据拒绝，旧登记「内部池行判定拒绝」不准，
本批更正。

## 替代三件套（新模块 muse-116-pool-rejected6）
1. **真解锁（首选）**：本人 edit 会话供 poolBoard
   行+逐池同日分母（05/06/07 取 /api/state
   yierList/lianbanList，20/21/22 取声明路由），
   sourceKind=fetched 复跑审计，同其他池口径判定。
   `diagnosePoolRejected6` 逐池重分类
   permission-blocked-not-data-rejected 并恢复
   missing 清单+逐池 unlock 契约；edit 角色如实
   报池行真实状态不预设。
2. **分类修复（须中央裁决）**：forbidden 应映射
   missing+permission 而非 locked 拒绝；改后 116
   分布 rejected6→missing/external，签收不变。
   本批不擅改判定真源（closure116 分布依赖现状）。
3. **公开候选派生（仅05/06/07）**：前一交易日东财
   涨停池 lbc 定义口径派生候选集+当日晋级交集，
   adapter 标注待主工程裁决口径替代，不改名内部
   池。POOL20/21/22 内部策略路由无公开等价，
   如实登记不拼凑。

## 实跑（prevDay 2026-12-17 → tradeDay 2026-12-18）
首跑候选源不完整如实登记（candidateVerified 0），
复跑全通、源失败0：前日涨停池48/48、当日50/50。
- POOL05 一进二候选40（lbc=1），当日晋级二板8
- POOL06 二进三候选6（lbc=2），当日晋级三板2
- POOL07 连板接力候选8（lbc>=2），当日晋级2
- POOL20/21/22：no-public-equivalent 登记
候选为定义性全集，内部池额外筛选口径未知，
candidateCount 不等于内部池 count。
明细 `fayo-116-pool-rejected6-20261220.json`。
正式入口 `mount.muse116PoolRejected6` 挂载不发
请求，diagnose 纯本地，fetchAlternative 显式取数。

## 验证
专项 pool-rejected6 6 + public31 6 + closure116 4
= 16/16 pass（复跑时并行线 muse-pipeline 瞬时
语法错误致整文件失败、其自愈后 6/6；架构门禁
1红为并行线 muse-intraday-verify 未接判定真源，
非本批文件，未擅改）。未验：edit 会话真解锁回包、中央
分类修复裁决、公开候选口径替代裁决、盘中/真机。
116 分布不变：完整/差最后一步/外部58/池拒绝6
（根因更正为权限误分类），剩余309不变。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
