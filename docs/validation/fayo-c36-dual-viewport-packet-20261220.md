# C36 双视口实测备料包（2026-12-20）

只 #1149 本地源，未推送/未合并/未部署，零新增费用。
C36 唯一候选（116 口径），销账 0、转完整 0，剩余
**307** 不变，116 与 307 交集 0，正式签收 453/1229
新增 0。背景见三口径中央确认件 C36 节：差真实手机+
桌面双视口实测与偏好落盘回读，解除收窄为双端各
打开正式页一次后同门复裁。本包把采集/回读/判定
一次备齐，材料到账只填槽判定，不重复开发。

## 采集包/回读槽（新模块）

`muse-c36-dual-viewport-packet.mjs`：

- 双槽 `mobile`/`desktop`，每侧一槽：
  `collectC36Readback` 一次读三键（`fayo.muse.theme`/
  `fayo.muse.density`/`fayo.muse.c36Screens`）+ 页面
  实际应用值（appliedTheme/appliedDensity），存储
  抛错/落盘损坏如实标记，不以默认冒充。
- `buildC36DualViewportPacket` 逐侧判定三一致：
  ①theme/density 落盘枚举内且应用值=落盘值；
  ②本侧视口实测（生产者=
  `c36-viewport-selfmeasure`、overflow=false、
  offenders 空数组、scrollWidth≤clientWidth、
  maxRight≤clientWidth+1、width−clientWidth∈[−1,40]
  防串侧尺寸）；③新鲜度（measuredAt 不在未来、
  ≤7 天、≤回读时刻）。cloudSyncClaimed 恒 false。
  双侧全 ready 才 `readyForCentralReruling=true`，
  `countsAsComplete` 恒 false，待中央同门复裁。
- 导出包适配：`slotFromPageEvidenceExport`/
  `buildC36PacketFromExports` 把双设备页面证据导出包
  填槽走同一判定；旧导出包缺 applied 如实列缺。
- 离线演练 `buildC36OfflineDrill`：合成双槽走通判定
  逻辑，恒 `sourceKind=offline-synthetic`+
  `simulated=true`+`drillOnly=true`，永不 ready，
  不冒充真机。

## 正式页接线

- `window.__FAYO_C36_READBACK__()`：先复测再回读
  本机三键+应用值（只读不发送）。
- 页面证据导出随包带 `applied{theme,density}` 与
  `sourceKind='real-page'`，指纹含 applied。
- theme/density 点击落盘后立即回读校验，不一致
  如实 toast，不假报已保存。

## 缺陷修复（原反例复跑）

1. 收件判定假绿：`assessPageEvidenceExports` 旧门
   overflow≠true 即 C36 candidate——overflow 缺失、
   scroll 溢出、offenders 非空、实测过期、偏好只在
   一侧、应用值未核均可候选。现统一走采集包逐侧
   判定，全 ready 才 candidate，否则 last-step 逐项
   列缺（`c36.packetMissing`）。
2. `mergeScreenEvidence` 形状非法 fresh（NaN 宽被
   归桌面、缺尺寸）可污染证据；同侧旧 fresh 可覆盖
   更新实测。现形状校验+同侧不回退。
3. `runC36SelfMeasure` 落盘损坏静默吞、另一侧证据
   不可读仍假装齐备。现返回 `existingCorrupt` 标记。
4. view3 C36 门：offenders/maxRight 与 scrollWidth
   矛盾、width/clientWidth 串侧、appliedDensity
   不一致此前可过。现逐项拒（旧供数未带字段不追溯）。

## 分区改称材料（只备料，不擅改）

C36 分区在 external-blocked（view-device，57 内），
不在 last-step 分区 7 内；「差最后一步」是状态描述，
与分区名同词不同义。`C36_PARTITION_RENAME_MATERIAL`
三选：A 只改称呼（推荐，登记统一写「external-blocked
（view-device）·唯一候选，差双端实测最后一步」，
分布 16/7/57/36 不变）；B 移入 last-step（变
16/8/56/36，须中央裁决一批同步）；C 维持。
`applied=false`，中央拍板前不改分区不改计数；
双端实测到账转完整时 C36 直接移出 external-blocked，
改称问题随之消失。

## 验证

- 新专项 8 项（双槽 ready/空槽列缺/偏好不一致逐项拒/
  视口缺陷逐项拒/演练不冒充/回读损坏标记/导出包
  组装+收件同门/改称材料分布不变）。
- 合跑：packet+c36-selfmeasure+page-evidence-export+
  view3+c36-closure+complete-reconcile **35/35 pass**；
  架构门禁+next15+dual24 **20/20 pass**（此前登记的
  并行线死 import 已不在场）；正式页模块脚本
  node --check 通过。
- 旧夹具两处同步生产者完整形状（merge fresh 补
  client/scroll、导出 screen 补 maxRight+applied），
  非放宽断言。

## 新增验收候选/剩余/关键阻塞

- 新增验收候选：C36 双端采集包/回读槽备齐（判定
  逻辑离线演练走通、合成如实标注），维持唯一候选，
  本批销账 0、转完整 0。
- 剩余 **307** 不变，116 与 307 交集 0。
- 关键阻塞/未验：真实手机+桌面各打开正式页一次
  （各点一次深浅色/密度）后双侧导出/回读填槽——
  真机数值未到账前不 ready、不转完整；分区改称
  A/B/C 待中央拍板；EV14 16 三口径确认、盘中、
  正式入口/登录回包等既有未验不变。
- API 消耗 0（未调用付费 API）。
