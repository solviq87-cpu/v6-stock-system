# 归档17 原始归档生产者批量闭环（2026-12-20 加速批 Q-D）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、
> 零新增费用、零真实 POST。**销账 0，剩余 307 不变，
> 签收 453/1229 新增 0**，`countsAsReal=false`。
> 6 号组装齐备只送中央滚动批量裁决，不自报销账。

## 根因与补齐

归档17 此前只有证据槽登记（candidate 包）+ 组装执行器
（assembly-run），原始归档记录无人生产，17 号恒冻结。
新增 `muse-archive17-original-producer.mjs`（只改归档面）：

- `produceArchive17Originals`：真实行材料 → 实际执行派生原件
  （搜索走 `searchPublicRoster`、筛选逐行判定、周期切换走
  `aggregateKline` 日→周聚合、连切逐股 displayedCode 核串股、
  分页全集切片、包哈希由内容派生），结论/计数执行派生，
  不收自报结论；缺料/不达标如实 missing 不造行。
- provenance 诚实盖章：数据面 `real-return`、OUT01
  `package-artifact`；页面面 7 号（ACT06/07/08/09/12/13、
  REPORT07）仅 `entryReplay=true`（正式入口页面复跑声明）
  才盖 `formal-entry-replay`，否则 `awaiting-entry-replay`
  冻结，模块执行不冒充页面原件。等价性归中央裁决。
- `runArchive17ProducerClosure` 一键闭环：生产原件 → q3 预检
  + p3bc21 生产者 + REPORT 复算（assembly-run）→ 严格门
  （`p3bcCheck` closeoutReady，produced≠达标）→ 按记录
  SHA-256 登记证据槽（复跑槽仅严格全过才登记）→ 组装终判。

顺修两处真实假冻结（本批实测发现，永久回归在专项内）：
材料包深扫信封把账本 `rejectedRows` 业务字段误判拒绝 →
只查顶层信封；原件 `revision` 字符串键被判定真源信封层
（须非负整数）整包拒绝致 REPORT 复算恒 rejected →
改 `runRevision` 键。

## 真实材料实跑（2026-12-20 凌晨，交易日 2026-12-18）

新浪 hs_a 名册 5582/5582、浦发银行 600000 报价
10.41@2026-12-18 15:34:58、日 K 60 根末根 2026-12-18。
明细 JSON：`fayo-archive17-original-producer-20261220.json`。

| 分档 | 编号 | 说明 |
|---|---|---|
| 组装齐备待中央 6 | ACT01、ACT02、ACT10、OUT01、REPORT02、REPORT12 | 原件+严格门+槽齐备，送中央逐号裁决 provenance 等价性 |
| 原件产出未达标 1 | ACT03 | 周末两次报价 quoteAt 同为周五收盘未推进，诚实冻结；周一盘中复跑 |
| 待页面复跑 7 | ACT06/07/08/09/12/13、REPORT07 | 正式入口页面实操原件未到，不冒充 |
| 缺材料 3 | UI07、80.i、REPORT01 | 真实账本行/四类样本/底层体检回包未到 |

## 验证

- 新专项 3 项 + 关联（assembly-run/q3/candidate）合跑
  **17/17 pass**，含拒绝信封整批拒、串股 K 线不产原件、
  恢复态不一致不产原件、周末 quoteAt 不推进冻结、空材料
  零齐备等原反例。
- 架构门禁 1 红为并行线新模块 `muse-market-43-acceptance`
  未接判定真源，非本批引入（本模块已直连
  `payloadRejection/simulatedMarker`），未擅改。
- 未验：中央裁决、页面真机复跑、盘中 ACT03、登录回包、
  飞书实发。公开接口授权未明示另计，恒标 adapter 口径。

## 下一步（条件到账同链复跑，不重复开发）

1. 中央滚动裁决 6 号：认 real-return/package-artifact 等价
   则逐号销账 307→301；不认则登记解除条件（页面复跑等）。
2. 周一盘中：ACT03 报价推进复跑；页面面 7 号正式入口
   实操后 `entryReplay=true` 同链批量闭环。
3. UI07 真实账本行、80.i 四类样本、REPORT01 体检回包
   到账即填材料复跑。
