# 116攻坚：89缺失公共底层批量修复——内部账本策略22组装（2026-12-19）

> 边界：本地源 #1149，未推送、未合并、未部署、零新增费用。
> 116 与 326 交集 0：**326 剩余仍 326、正式签收新增 0**，
> 本批不销账、不虚报。候选完整 ≠ 正式签收。

## 22条构成（与 missing103 内部账本分类逐号对账）

- 复盘5：REVIEW09 REVIEW10 REVIEW11 REVIEW12 REVIEW13
- Radar4：R15 R17 R18 R20
- 策略6：C20 C21 C23 C29 EV02 EV03
- 学习3：EV09 EV10 EV11
- 后端4：C22 C31 C37 EV06

同源公共问题：内部账本/策略真值分散五组、宿主直供无
统一入口、跨号不对账、比率/总分靠宿主自报、计数语义
字段被信封判定误杀。公开行情不得反推，阈值不自创。

## 落地 `muse-p1a-internal22-assembly.mjs`

- `assembleInternal22({hostSupplyById, sourceKind,
  tradeDay, role})` 统一宿主直供入口，逐号
  `dispatchP1a` 实派裁决四态：candidate-complete
  （ready+ok+fetched+无外部剩余+对账通过，待中央
  销账）/ last-step（逐条具体缺什么）/
  external-blocked（缺内部账本供给+解除条件）/ conflict。
- 信封过判定真源 `payloadRejection`：拒绝/模拟整条不供。
  实测发现并修复同类误杀：C37 `rejected:70`（被拒数量）、
  EV10 `invalidatedCount` 等数值计数键被当拒绝标志整包
  拒绝——数值计数键不入信封探针，布尔/字符串拒绝声明
  仍整条不供。
- 确定派生标注 `derivedFields`：REVIEW10 claimedRate、
  REVIEW11 claimedWinRate、R18 claimedHitRate（百分数
  口径，与提取器复算一致）、R17 totalScore（因子加权）；
  宿主已报不覆盖，不符判冲突不洗绿。
- 跨号对账：C37×REVIEW09 同批次分母/入选、
  REVIEW11×R15×R17 strategyId、EV02×EV03 code/day、
  EV10 计数守恒；不一致整组 conflict 不取其一。

## 验证

- 新增专项 `muse-p1a-internal22-assembly` **6/6 pass**：
  22逐号对账、无供数22全外部阻断、派生标注+已报冲突、
  跨号对账四组、拒绝信封不供、fetched齐备才候选完整。
  合成夹具只验组装逻辑，不冒充真实账本回包。
- 架构门禁 1 红为并行线新模块
  `muse-cards-c1-public-evidence.mjs` 未接判定真源，
  非本批文件，未擅改，攒批前须其归属线修复。

## 如实口径 / 外部阻断

- 无真实内部账本供给时 22 条全 external-blocked，
  逐条解除条件在分类真源（复盘账本/Radar账本/策略
  口径裁决/学习账本/后端回读）。本批解决的是组装层
  公共底层：宿主供给一到即可逐号转 last-step/
  candidate-complete，不再逐条另建入口。
- 未验：真实账本回包、正式入口宿主接线（中央集成）、
  真机/盘中。转完整 0、326 剩余 326、签收新增 0。
