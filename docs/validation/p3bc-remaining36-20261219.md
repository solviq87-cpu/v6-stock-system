# P3-BC36（390 剩余）收口接线（2026-12-19）

基线：本地共享副本 #1149 口径。未推送/合并/部署，不签收，零新增费用，
API 消耗 0。只改 P3-BC 独占模块与其测试，未动 hub/候选页共享层
（hub 已透传 opts、候选页已展示 overlay 原因，沿用既有接线）。

## 核查发现（原反例，修复前实测）

390 中 P3-BC36 = 中等28 + 复杂8（简单13 已转代码完整等集成）。
修复前最小自报载荷即可 closeoutReady：ACT11 自报宽高、ACT17 自报
inputType、UI05 自报同日同股、REPORT08 realDevice=true、REPORT06
自报期望、REPORT10 自报 uptime/预算、OUT06 authorityRef='x'、
STATE01 两阶段自报 trace、REPORT03 cardsTotal=1、REPORT01 单模块
+调用方 expectedModules=1、REPORT04/11 分母=1、SITE05 无入口引用；
assembleP3CEvidence 接受自选名册与 21 份 {status:'passed',
evidenceRef} 自报送审。另 ACT12 严格规则被未来日 case 吞掉不可达。

## 本次补接线

- 权威分母取仓内真源：REPORT03=40 卡注册表、REPORT01/UI04=12 模块
  （423 表 01–12，编号名须覆盖名册）；调用方自报分母与真源不符标
  未达标。REPORT04/11 仓内无权威名册，须主工程经
  opts.expectedIndicators/expectedFeatures 提供，缺失标未达标。
- 复杂8（ACT11/ACT17/UI05/REPORT08/80.p/REPORT06/REPORT10/OUT06）
  载荷自报永不送审，恒 unmet 并注明外部条件；STATE01–06/08 基础层
  selfReported/injectionVerified=false 时不送审（真实故障注入未验）。
- 中等结构反例补齐：ACT01 空查询/重复行、ACT02 空筛选、ACT03 时点
  倒流/未来、ACT06 栈路径、ACT07 空状态、ACT09 today 自报、ACT10
  单根/串股/未来 bars、ACT12 缺切换前模式、ACT13 序列重复、UI07
  分页分母/行数、80.i kind 重复、REPORT02 重名源/率值域/asOf 未来、
  REPORT07 步数未全过、REPORT12 未验证/重复 id、SITE05 缺 entryRef、
  OUT01 哈希格式/受测步数、REPORT11 removed 非数组。
- assembleP3CEvidence：名册以 P3C_IDS(21) 为权威，子集只算
  assembledSubset 永不 ready、名册外 fail-closed、revision 必填、
  每项带 payload 逐项 p3bcCheck 复核，自报 status 不算通过。
- 新增导出 P3BC_COUNTS / P3BC_REMAINING36_IDS / P3BC_AUTHORITATIVE /
  p3bcRemaining() 供中央汇总 390 口径。

## 测试

新增 `V6_BO/test/muse-p3bc-remaining36.test.mjs`（36 口径、中等21
齐备证据经 hub 送审、原反例、STATE7+复杂8 不送审、组装缺口）；
更新 p3bc-closeout / p3bc-dispatch-integration 两处自报分母旧正例。
专项合跑 24/24（p3bc 三文件+batch83 架构接线），关联回归
134/134（架构门禁/batch70/423/mod0912/候选页/batch72），
fail/cancelled 0。未跑全量（中央攒批）。

## 完成/剩余（分开统计，不混）

- 代码接线完成：36/36 严格复核经 hub 可达；中等 21 条
  （ACT01/02/03/06/07/08/09/10/12/13、UI07、REPORT03/04/11、80.i、
  REPORT01/02/07/12、SITE05、OUT01）齐备证据可交主工程复核。
- 仍剩余（正式口径）：36/36 仍 partial、正式签收新增 0、390 与
  453/1229 不变（21 条是否转「代码完整等集成」由中央裁决，本线
  不自报）。21 条待真实回包/正式入口原反例复跑（REPORT04/11 另待
  主工程权威分母、SITE05 待真实隔离入口引用）；STATE7 待真实故障
  注入；复杂8 待真机/盘中/长周期/权威签收（外部）。真机双端、盘中、
  飞书、写实调、全量回归与正式签收归主工程/外部，未冒充。
