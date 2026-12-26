# 中央集成6：P3-BC 证据层接中央汇总（2026-12-19）

基线：本地共享副本（#1149 独立分支口径）。未推送/合并/部署，不签收，
零新增费用，API 消耗 0（外科接线+回归，未调用 sol）。

## 接线面（共享层）

- 中央 hub `muse-integration-hub.mjs` 新增唯一汇总入口
  `summarizeP3bcEvidenceCentral({items, revision, subsetIds, options,
  counterexampleResults, prevBundle})`：同时组装
  `muse-p3bc-ev` 全 49 证据包与 `muse-p3bc36-evidence` 剩余 36
  证据包（36 规格为单真源，49 层复用），并附缺口清单
  （`p3bcEvidenceGaps`）、原反例复跑、跨包回归对比。
  - 双视图对账：36 视图只喂 36 名册内条目（简单13/未知不污染其
    clean 判定）；中等21 的 ready 集合与 49 视图逐项比对，分歧
    `consistent=false` 且中央就绪标志全降 false，禁止两套组装
    （含 closeout 的 P3-C21 子集视图）对同 revision 各报 ready。
  - 中央就绪门：双视图一致 + 49 包无污染（未知/重复/串证/范围外）
    + 提交反例复跑时须全过；任一不满足不送审。子集齐备只算
    `subsetReady`，外部阻断 15（STATE7+复杂8）恒不解除，
    `readyForMainReview/signoffAllowed` 恒 false、签收新增 0。
  - `INTEGRATION_WIRED` 新增派生计数 p3bcEvidence49=49 /
    simple13 / candidates34 / blocked15 / p3bc36=36 /
    p3bc36Candidates21 / p3bc36Blocked15；导出
    `P3BC_EVIDENCE_WIRING`、`p3bcEvidenceSpecFor(id)`（大小写归一、
    原型链编号 fail-closed）及两模块组装/缺口/对比/反例函数转出。
  - `dispatchIntegrated` 的 P3-BC49 路由结果新增 `evidence`
    规格字段（来源/所需证据/外部阻断/是否属剩余36，静态规格
    不回显载荷）。
- 候选页 `muse-candidate.html`：P3-BC 编号校验时展示证据规格
  （来源、所需证据、外部阻断或「齐备可交复核」），不整包回显
  证据对象、不升级签收。
- 两证据模块真接判定真源：此前 `payloadRejection` 仅 import
  未调用（架构门禁字符串检查可绕过）。现 `validate*` 真判信封层
  `isRejectedOk(item/payload)`，`ok=false` 拒绝信封即使结构齐备
  也不送审。未用全量 `payloadRejection`：实测会误杀合法正例
  UI09 `configRejected`、UI10 `replayRejected`、REPORT02
  `staleRatePct`（业务拒绝/陈旧率本身是证据数据），与 closeout
  信封层口径一致。

## 测试（共享，经 hub 复跑非直调）

新增 `V6_BO/test/muse-p3bc-evidence-integration.test.mjs` 7 组：
接线计数与规格查询、49 条派发带证据规格（阻断恰 15）、全49
中央汇总 34 齐备双视图一致、污染门（未知/跨视图串证时 36 视图
单独看似齐备也中央降级）、子集/自报/拒绝信封、原反例门+跨包
回归、候选页规格展示静态断言。
专项合跑 33/33（本文件 + p3bc36-evidence + p3bc-ev +
p3bc-dispatch-integration + p3bc-remaining36 + p3bc-closeout），
fail/cancelled 0。hub 关联回归 50/52：2 失败为架构门禁对并行线
新文件的既有问题（`muse-p2b-route.mjs` 弱 ok 判定、
`muse-p1a-m09x.mjs` 未接判定真源），非本线文件；本线四文件
弱 ok 判定 0、判定真源 import 齐全。候选页 module 脚本
`node --check` 通过。未跑全量（中央攒批）。

## 完成/剩余（分开统计，不混）

- 代码接线完成：49/49 证据规格经 hub 派发与候选页可达；34 条
  可复核候选（简单13+中等21）证据齐备经中央汇总可交主工程
  复核，中等21 与 36 视图一致。
- 仍剩余（正式口径）：49/49 仍 partial、正式签收新增 0、
  390 与 453/1229 不变（是否转「代码完整等集成」由中央裁决，
  本线不自报）。34 条待真实回包/正式入口原反例复跑
  （REPORT04/11 另待主工程权威分母、SITE05 待真实隔离入口）；
  STATE7 待真实故障注入；复杂8 待真机/盘中/长周期/权威签收
  （外部）。正式入口（非候选页）集成、真机双端、盘中、飞书、
  写实调、全量回归与正式签收归主工程/外部，未冒充。
