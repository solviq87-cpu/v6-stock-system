# P3-B28 + P3-C21 最新代码核查与接近完成项补齐（2026-12-19）

基线：本地共享副本（batch81，远端 #1149 head ec5e3dd 10:45Z 核对一致口径）。
只新增独占文件，未改共享代码，未推送/合并/部署，不签收，零新增费用：
`V6_BO/public/nova/muse-p3bc-closeout.mjs`、
`V6_BO/test/muse-p3bc-closeout.test.mjs`、本文件。
API sol 控额度：单次小审查 802 tokens（采纳：证据不足标 unmet 不误杀、
结构矛盾才 reject、overlay 不替代权威签收）。

## 核查结论（最新代码探针，原反例）

batch70 极性/注水修复仍有效，但仍有「结构自洽即 partial、未达标不
标注」假通过面，探针实测：UI02 检查 0/10、REPORT03 已查 0/40、
REPORT08 realDevice=false、UI04 modules=0、ACT07 空 stack、ACT10 空
bars、ACT08/ACT17 未来日、UI08 cancelState 任意、UI10 未删未重放却
replayRejected、ACT01 结果与查询无关、ACT03 未刷新；C 侧 REPORT02
覆盖 0/过期 100、REPORT06 期望 -99、REPORT07 ranAt=0/未来/重名、
REPORT10 cpu=999+自设预算、80.i 空类、80.p 无 id、REPORT01 分母自报、
REPORT12 自报 verified、STATE 任意阶段名 a/b、SITE05 重名步、OUT01
回退说明 'x'、OUT06 自报 accepted、REPORT13 窗口过期，均曾 partial
且无未达标标注。

## 本次补齐（接近完成项，overlay 严格复核）

新模块 `p3bcCheck(id,payload,options)` 在 dispatch423/mod0912Check 之上：
结构矛盾 rejected（时间倒流、流程/步骤/受测步重名、cancelState 枚举外、
cpu>100、ranAt 未来、80.p 共用日志哈希）；证据不足/未达标
partial+`unmet:true`+原因（未查完、非真机、空证据、未来日、分母自报、
质量/有效性未达标、自报 verified/accepted、非规范 trace 阶段等）；
全过封顶 partial、`closeoutReady=true` 仅表示可交主工程复核，
acceptance 恒 not-formally-accepted。
`assembleP3CEvidence({expectedIds,items,revision})`：权威名册对账，
缺/未知/重复/无证据引用/revision 串版/未通过 fail-closed；齐备也只
`readyForMainReview=true`，`signoffAllowed` 恒 false，不自签。

专项测试：新增 4 组（含分类全覆盖、49 条原反例、名册对账），与
batch70 回归合跑 19/19 通过（fail/cancelled 0）。1229 分布与正式
签收 453/1229 不变，本次新增签收 0，干净轮次仍 0。

## 分类（按剩余工作/证据依赖）与剩余编号

- 简单 13（离线严判已闭环，只差正式入口集成后原反例复跑）：
  ACT04、ACT05、ACT16、UI02、UI03、UI04、UI08、UI09、UI10、UI11、
  REPORT13、REPORT14、OUT04。
- 中等 28（需真实回包/权威名册/规范阶段集等可组装证据 + 入口复跑）：
  ACT01、ACT02、ACT03、ACT06、ACT07、ACT08、ACT09、ACT10、ACT12、
  ACT13、UI07、REPORT03、REPORT04、REPORT11、80.i、REPORT01、
  REPORT02、REPORT07、REPORT12、STATE01、STATE02、STATE03、STATE04、
  STATE05、STATE06、STATE08、SITE05、OUT01。
- 复杂 8（真机/盘中/长周期/权威签收，外部）：
  ACT11、ACT17、UI05、REPORT08、80.p、REPORT06、REPORT10、OUT06。

## 完成/剩余口径（分开统计，不混）

- 本次完成：49/49 分类 + 假通过面严格复核层 + 名册证据组装，
  上述原反例全部不再无标注 partial。
- 仍剩余（正式口径）：49/49 仍 partial、未正式签收；简单 13 待入口
  集成，中等 28 待真实证据组装，复杂 8 待外部条件。overlay 未接
  正式入口 dispatch（改共享层须中央集成），接线后须原反例复跑；
  fingerprint 复算/签名、signOnce 持久账本、真机双端、盘中、飞书、
  写实调、全量回归与正式签收归主工程/外部，未冒充。
