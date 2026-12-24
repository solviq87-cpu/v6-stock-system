# 05再下一波：apiGet探活/UI05/核心链 role view 中央裁决+双页统一（2026-12-19）

范围：本地源 #1149，未推送、未合并、未部署。双页
`muse-live.html`/`muse-candidate.html` + UI05 模块
`muse-flow-market-pool-stock.mjs` + 新增专项。

## 中央裁决清单（逐项）

| # | 位置（双页同型） | 旧口径 | 裁决 | 依据 |
|---|---|---|---|---|
| 1 | apiGet 守卫 | 未知=`view` 读全部非编辑查看路由 | **改：未知只探 `/api/state`**，其余 `unknown-role-probe-only` 拒绝 | 探活只需发现服务端 sessionRole；旧口径身份未明即可读 search/analyze/matches 等，超出探活。unknown 直传 permissionFor 连 state 都拒（unknown-role）致身份无法发现，故探活单列 view 口径仅 state 一条，编辑路由仍拒。服务端仍真实校验 |
| 2 | UI05 `runMarketPoolStockFlow` role | `roleSnap ?? 'view'`，模块缺省 `role='view'` | **改：`?? 'unknown'`，模块缺省 `'unknown'`** | poolBoard 仅 `effRole!=='edit'` 判 forbidden，view/unknown/null 步骤等价（探针实测），改标注不回退功能 |
| 3 | 核心链 coreArgs role | `sessionRole ?? 'view'` | **改：`?? 'unknown'`** | **真缺陷**：pipeline 入口 `rolePermission(role,'read')` view 放行、unknown 默认拒绝阻断 guard（探针实测）；旧口径未知身份冒充 view 可产核心链裁决，与 pipeline「角色缺失=unknown 默认拒绝，不默认 view」注释相悖 |
| 4 | 模拟链 `createCandidateChain({role:'view', simulated:true})` | 显式 view | **保留** | 标注模拟数据，不冒充真实身份，双页一致 |
| 5 | verify/evidence/cardGap/evidenceBoard | 已 `?? 'unknown'`（前两波） | 已统一，回归锁定 | skipped 不少报、形态证据不冒充命中 |

## 双页分叉核查

- 上表 1–5 双页逐项同型，已同批统一，无单页先行分叉。
- 额外分叉发现并统一：候选页 apiGet 401 清理带身份代际守卫
  `requestIdentity === gen.identity`（旧身份在途 401 不清新身份），
  正式页缺失——已补正式页。统一后双页 apiGet 函数体仅注释一字差。
- 剩余共享模块缺省 `role='view'`（登记待中央，不在本批擅改共享面）：
  `muse-wiring-shell.mjs` evidenceBoard、`muse-wiring-boards.mjs`
  boardFromRoutes/reviewBoard/sectorBoard/learningBoard、
  `muse-closure-batch3/5.mjs`。双页 evidenceBoard 已显式传
  unknown 不受缺省影响；其余调用方是否依赖缺省 view 须中央逐
  调用方核查后统一改 unknown，避免并行冲突与未知回归。

## 验证

- 新增永久回归 `V6_BO/test/muse-05-role-view-central.test.mjs` 3 项：
  双页静态统一（含 401 代际守卫、模拟 view 保留）、行为依据
  （rolePermission/permissionFor view vs unknown 不等价）、
  UI05 缺省 unknown 步骤等价。
- 关联合跑 16/16 pass：本专项 + 双页 verify-ctx + UI05 flow +
  live-formal-entry + candidate-f1-401；另双页入口九文件 29/29
  （live-entry/formal/ui-restore/candidate d2d6/gen/f1/overview/
  F5 双页），fail/cancelled/skipped 0。

## 如实口径

转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
未验：真实登录回包（未知→state 探活→view/edit 发现全流程）、
真机、盘中。待中央统一攒批推送 #1149。
