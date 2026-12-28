# 05 共享模块缺省 role=view 统一 unknown（2026-12-19）

范围：只改本地 #1149 源，未推送、未合并、未部署。326 转完整 0、还剩 326，签收新增 0，不虚报。

## 原缺陷（探针复现）

共享模块缺省/空角色冒充 `view`，无身份即可：

- `evidenceBoard(payload)` / `evidenceBoard(payload, null)`：形态板 `ok` 透传命中行（内部三处 `effRole ?? 'view'`）。
- `reviewBoard/sectorBoard/boardFromRoutes(payload)`：view 可读路由 `ok` 透行；`learningBoard` 因全 edit-only 恰好全 forbidden，但口径仍是冒充 view。
- `candidateEntryPlan()`：返回 `role:'view'` 并生成各步请求计划（2/4/4/4 条）。
- `createCandidateChain({fetchers})`：权限门以 view 放行，真跑 fetcher（探针 market fetcher 被调用）。

## 修复（缺省/空/非法统一 unknown，显式 view/edit 不变）

| 文件 | 改动 |
|---|---|
| `V6_BO/public/nova/muse-wiring-shell.mjs` | `evidenceBoard` 缺省 `role='unknown'`；matches/strategy36/analyze 三处 `effRole ?? 'unknown'` |
| `V6_BO/public/nova/muse-wiring-boards.mjs` | `boardFromRoutes/reviewBoard/sectorBoard/learningBoard` 缺省 `role='unknown'`；内部 `effRole ?? 'unknown'` |
| `V6_BO/public/nova/muse-closure-batch3.mjs` | `candidateEntryPlan` 缺省 `role='unknown'` 并经 `normalizeRole` 归一（null/空/非法→unknown，输出 role 如实 unknown，零请求全 skipped）；RT095 显式 view 探针保留 |
| `V6_BO/public/nova/muse-closure-batch5.mjs` | `createCandidateChain` 去掉 `role='view'` 缺省，`normalizeRole(undefined/null/非法)='unknown'`，首步 permission-denied、fetcher 零调用 |
| `V6_BO/public/nova/muse-wiring-preview.html` | 四调用方 `evidenceBoard/reviewBoard/sectorBoard/learningBoard(payload, sessionRole??'view')` → `sessionRole??'unknown'` |

## 逐调用方核查

- 生产：`muse-live.html`、`muse-candidate.html` 的 `evidenceBoard(..., sessionRole ?? 'unknown')` 已是 unknown，未动；两页模拟链 `createCandidateChain({role:'view', fetchers:{simulated:true,...}})` 为显式标注模拟数据（countsAsReal 恒 false、不发真实请求），保留并在回归中钉住。preview 页 api() 探活口径（未知仅以 view 最小权限探 /api/state 发现身份）不在本波四模块范围，未动。
- 测试调用方靠缺省 view 的已逐个改显式：batch21 B-H3（review/sector/evidence 显式 view + 新增缺省 unknown 断言）、batch19 evidenceBoard 显式 view、batch8/9/10/11 模拟链显式 `role:'view'`；batch94 null 链期望由 missing 改 permission-denied（unknown 先于 fetcher 缺失判定，更准确）。
- 其余引用文件（28 个测试文件）逐批跑过：显式 view/edit/unknown 的不变。

## 验证

- 新增永久回归 `V6_BO/test/muse-05-shared-role-unknown.test.mjs` 5 项：四模块缺省/空/非法全 forbidden 不透行、candidateEntryPlan 零请求、候选链 permission-denied 且 fetcher 零调用、显式 view/edit 不变、preview/live/candidate 调用方口径钉住。
- 关联合跑：新回归+batch21+batch19+batch94 = 63/63；closure6–12 = 42/42；batch14/17a/19/22/23a/77/79/80 = 134/135（唯一失败 batch19 已修显式 view 后在 63/63 内复跑通过）；batch81/82/94/326-module14/05-live/05-candidate = 51/52（唯一失败 batch94 期望已更新后复跑通过）；架构门禁+shell/boards/batch3/batch5/05-role-view-central = 48/48；server-auth 18/18。fail/cancelled/skipped 0（修复后口径）。

## 未验

真实登录回包、正式入口集成、盘中、真机未验；preview 页真机点击未验。待中央统一攒批推送 #1149。
