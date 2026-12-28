# P3-BC49 overlay 接派发集成（2026-12-19）

基线：本地共享副本（#1149 独立分支口径）。未推送/合并/部署，不签收，
零新增费用，API 消耗 0（本次为外科接线+回归，未调用 sol）。

## 接线面

- 中央 hub `muse-integration-hub.mjs` 已路由 P3-BC 49 条（与 P1-B 56、
  P2-B guard 65 编号零重叠，优先级不吞条）；本次补：
  `dispatchIntegrated(id,payload,opts)` 透传 opts
  （nowMs/today/expectedModules/expectedCards 权威分母与时点，
  缺失时 overlay 标未达标、不自报通过）、导出 `P3BC_IDS`、
  候选页大写化 `80.I/80.P` 归一回 `80.i/80.p`、route 标
  `p3bc-overlay49`。
- 候选页 `muse-candidate.html`：中央已改先问 hub 再设门禁
  （P3-C 21 条不在 423 表/batch72，不再派发前被挡）；本次补展示
  overlay 未达标/可交主工程复核原因，避免只剩基础层 partial。
  候选页未传权威分母 opts，REPORT01 等在页面上如实标未达标，
  待主工程提供权威名册来源后接。

## 原反例复跑（经 hub，非直调 overlay）

新增 `V6_BO/test/muse-p3bc-dispatch-integration.test.mjs` 5 组：
49/49 全路由 wired/bucket/封顶 partial/acceptance
not-formally-accepted/空载荷不可送审；80.I/P 归一；
UI02 0/10、REPORT03 0/40、REPORT08 非真机、ACT07 空栈、
REPORT02 覆盖 0、REPORT06 期望 -99、OUT06 自报 accepted、
STATE01 非规范阶段均标 unmet，SITE05 重名、REPORT10 cpu999
仍 rejected；opts 透传（REPORT01 无分母 unmet/有分母
closeoutReady 仍封顶 partial、REPORT13 按 opts.today 判过期）；
未知编号不贴标；候选页先派发后门禁+原因展示静态断言。
与 p3bc-closeout、batch72-dispatch 合跑 13/13 通过
（fail/cancelled 0）。

## 剩余/如实登记

- 49/49 仍 partial、正式签收新增 0、干净轮次仍 0；简单 13 待
  真实入口回包复跑，中等 28 待真实证据组装，复杂 8 待
  真机/盘中/长周期/权威签收（分类见 p3bc-closeout-20261219.md）。
- 架构门禁 `muse-architecture-convergence` 当前 1 失败：
  先触发于并发新文件 `muse-card-tier-verify.mjs` 未接判定真源；
  且 hub 与 p3bc-closeout 本身亦未 import muse-wiring-state，
  需中央裁决豁免（委托 exempt 语义层）或真接 payloadRejection，
  未用注释字符串绕过。batch70-central 同跑通过。
- 全量回归、正式入口（非候选页）集成、真机双端、盘中、飞书、
  写实调与正式签收归主工程/外部，未冒充。
