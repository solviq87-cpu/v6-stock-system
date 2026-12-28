# C05 searchItems 差1确认 + 回落门批量验收（2026-12-20 加速批）

只 #1149 本地源，未推送/未合并/未部署，工作台未写仓库。
剩余 **307 不变**，本批销账 0，签收 453/1229 新增 0，
responseVerified 0/40，countsAsReal=false。C05 与剩余 307
无交集（116/40 卡公开口径），不整包扣减。

## 差1确认（根因闭合）

- 新浪 hs_a 全册实跑：count=rows=5582（主板 3193/创业
  1412/科创 617/北交 360），零价行恰 1 只：
  **301611 珂玛科技 price=0 changePct=0**。
- 旧供数三路径（real-cards-d 回退、cards-c-group、
  c05 名册载荷）把零价行整行剔除，致 searchItems
  5581 与名册 5582 差 1，且该股不可搜。
- 修复：零价/负价行保留可搜，price/pct 恒 null（注册表
  契约明示未知价/涨幅允许 null），逐行登记
  noPriceRows/noPriceCodes，excluded 恒 0；广度有效样本
  剔零价口径不变（5581，upRatio 不稀释）。
- 附带根因：closure-batch3 数组字段聚合把任一合契约
  null 行判整字段 ok-null，C05 price/pct 一度 3/5；
  改与字段语义真源同口径（真坏行优先、全行 null 才
  ok-null、混合有效值 ok），全 null/真坏行仍不假绿。

## C05 回落门（批量化）

- 新增 `summarizeC05SearchPayload`（实际 items 派生对账
  摘要）+ `adjudicateC05FallbackGate`：交易日一致、
  items=expectedTotal=uniqueCodes 且 invalidRows=0、
  前导零/科创/北交可达、名称覆盖>99%+贵州探针+
  smartbox 全名实取、结果上限 15、未知恒 null 且
  noPrice 逐行对账、连搜只认最后一次实测、adapter
  诚实标注，八项全过才 complete-public-conditional。
- 40 卡 candidate 批量与验收包共用同一门：旧口径
  searchItems>0 即候选废止；任一不过 C05 回落
  last-step 并逐项列 failedChecks，不借旧轮次通过。
- 探针每轮并行实取（smartbox 贵州茅台全名 + 搜索
  代际），失败如实回落。

## 同一次真实运行批量验收

2026-12-20 01:51 CST，tradeDay 2026-12-18，errors={}：
valued 112/missing 179/undecided 6；candidate-public
C01/C02/C05/C06/C38，last-step C03/C07/C17。
C05 5/5，searchItems **5582=expectedTotal 5582**，
noPriceRows=1、noPriceCodes=[301611]，回落门八项全过
failedChecks=[]。明细 JSON 同目录
fayo-c05-fallback-gate-batch-20261220.json。
首跑曾因字段聚合根因 C05 3/5 如实回落，修复后复跑
5/5，两轮均未掩盖。

## 验证

- 关联专项 28/28 pass（C05/ candidate 批量/验收包/
  C 组供数/closure-batch3/tier-verify），含差1、串日、
  缺探针、零价冒充、全 null、真坏行原反例。
- 架构门禁 12/13：红项为并行线新模块
  muse-feishu-hub-registration-drill 未接判定真源，
  非本批引入，如实登记待其线修复。

## 差最后一步 / 未验

登录 /api/search 真实回包逐项对账、公开接口授权、
盘中、真机。C05 维持中央有条件完整（公开/离线口径），
每轮门不过自动回落；不冒充后端回包/签收。
