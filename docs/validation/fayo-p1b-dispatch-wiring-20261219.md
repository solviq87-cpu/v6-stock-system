# P1-B169 handler 接派发：实际接线核查与修复（2026-12-19）

范围：`muse-p1b-handler-complete.mjs` 简单 56 条 handler 的派发接线。
未合并、未部署、不签收、零新增费用；正式签收仍 453/1229，新增 0。

## 核查发现（修复前实际状态）
- 集成 hub `muse-integration-hub.mjs:dispatchIntegrated` 已 import
  `dispatchP1bSimple/P1B_SIMPLE56_IDS`，56 条在 hub 层全部 `wired:true`，
  与 P2B guard 65 条零重叠，不存在影子遮挡。
- 但候选页 `muse-candidate.html` btn423 门禁为 `!in423 && !hubRoute`
  提前 return：56 条中 0 条在 423 语义表、仅 8 条有 batch72 路由
  （EV01/FLOW02/MD11/MD27/SYS03/SYS05/SYS06/SYS13），其余 48 条
  在到达 `dispatchIntegrated` 前被挡，页面上实际不可达。
- 候选页编号先 `.toUpperCase()`，`15.a/18.a` 变 `15.A/18.A`，
  与 handler 编号大小写失配，hub 精确匹配不到。

## 本批修复（3 文件）
1. `V6_BO/public/nova/muse-candidate.html`：btn423 先调
   `dispatchIntegrated(id,payload)`，门禁改为
   `!in423 && !hubRoute && !integrated.wired`；展示用归一后
   `integrated.id`。只展示状态/验收，不回显载荷证据。
2. `V6_BO/public/nova/muse-integration-hub.mjs`：P1-B 派发前做
   大小写归一（15.A→15.a、18.A→18.a），返回加
   `route:'p1b-handler169'` 便于核对实际路由。
3. 新增 `V6_BO/test/muse-p1b-dispatch-wiring.test.mjs`（4 测试）。

## 实测证据
- 56 条逐条 `dispatchIntegrated(id,{})`：全部 `wired:true`、
  `route:'p1b-handler169'`、`acceptance:'not-formally-accepted'`；
  空载荷状态 rejected 28 / unknown 28，无一冒充 code-complete。
- 正样本真到达 handler：FLOW01 完整阶段对 → `code-complete`；
  SYS37 `{mode:'readonly'}` → `code-complete`。
- `15.A→15.a`、`18.A→18.a` 归一后 wired。
- 中等/复杂样本 `09.a`、`FN095` 仍 `wired:false`（undecided），
  本批不冒充中等 63 + 复杂 50 已接线。
- 测试：p1b-dispatch-wiring + batch76 + batch72-dispatch +
  batch68-p1b 共 20/20 通过；候选页 module script 解析 OK。

## 未验/剩余
- 正式入口（muse-live）集成、真实回包、真机双端、飞书实发未验，
  归主工程集成与签收；本批只证明候选页→集成hub→handler 链可达。
- P1-B 剩余：中等 63 + 复杂 50 = 113 条，清单见
  `fayo-p1b-handler169-20261219.md`，未变。
