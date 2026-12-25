# WB-129 凤凰定版候选真实 HTTP 请求-响应与 DOM/字段证据联调（同一候选隔离环境）

- 日期：2026-12-26
- 依据：《绯曜 FAYO｜麒麟·原1229项与长版总任务书统一最终执行书》第二节第 6 项（第 34 行）、第三节阶段⑦（第 45 行）、阶段⑧（第 46 行）、第四节第 52–61 行「凤凰交接的全部后端接口要求」八组。
- 机器可读证据：[`wb129-phoenix-dom-integration-20261226.json`](wb129-phoenix-dom-integration-20261226.json)（由测试从真实 HTTP 回包生成，非手工自报）
- 测试：[`V6_BO/tests/wb129-phoenix-dom-integration.test.mjs`](../../V6_BO/tests/wb129-phoenix-dom-integration.test.mjs)
- 验证：`node --test V6_BO/tests/wb129-phoenix-dom-integration.test.mjs` → 7/7 通过；`npm run check` → `failures: []`。

## 一、结论先行

1. **WB128 的 151 字段匹配确属后端契约内部核对**：`taskbook-real-verification-runtime.cjs::phoenixFieldLinkage` 取 `buildContractPayloads` 的 42 条 `envelope.data.fields` 键。本测试在真实 HTTP `?contract=BC-P2A-01` 回包上验证 `replyFor` 纯函数枚举与真实回包字段逐键一致，再枚举 42 条契约实测 **151** 个后端字段键，与 `fayo-wb128-real-verification-20261226.json` 的 `frontendFieldsChecked=151`、`mismatches=0` 一致；与 `fayo-wb125-phoenix-backend-runtime-20261226.json` 的 `phoenixLinkage` 42 行 / 142 项前端声明字段也一致。这些**只是后端契约字段存在**，不作凤凰定版网页的请求/响应和 DOM 证明。
2. **真实前端 DOM 显示未通过**：既有真实浏览器逐卡复核 `fayo-1149-browser-review.json` 为 40 卡 / 286 条逐字段记录，**142 ok / 128 missing / 16 ok-null**，视口 `[1440,390]`，覆盖 `5577/5582`；前端契约模块声明的 65 条唯一字段路径命中 82 条浏览器记录，其中仍 **35 ok / 42 missing / 5 ok-null**。`fayo-1149-refresh229.json` 的 `cardRefresh.liveVerification=false`（历史显示会话回放 `displaySessionReplay=1797768000000`，`cardInitialReads=1`、`cardVisibilityReads=1`、`remainedOpen=3`），`fayo-1149-joint228.json` 同为 `liveVerification=false`。因此不得把 151 字段或 `mismatches=0` 说成前端完成。
3. **真实联调覆盖**：`createFixture` 同一候选隔离环境真实启动 `server.js`，落 **122 条真实 HTTP 请求-响应包**；凤凰定版候选网页及 7 份前端静态资源（2 份 HTML + 5 份 mjs/js 模块）均实测 200、`no-store`；八组接口要求（45 引用 / 41 唯一编号）映射到 C01–C40 的 **105 条**真实路由并逐条 GET，实测状态分布 `200:62, 400:5, 404:11, 405:20, 422:3, 500:2, 503:2`，其中 25 条路由字面量出现在真实下发的定版页原文中。
4. **未通过项如实登记**：九窗口定版、22 池四组身份区分、真实 DOM 操作场景、八组「回包→页面字段→操作结果」链路，以及 G4 刷新调度组的真实联调；每项给实测值与原因，见第三、四节。

## 二、真实 HTTP 联调证据（同一候选隔离环境）

### 2.1 凤凰定版候选前端资源（真实请求-响应包）

| 资源 | 状态 | 回包字节 | Content-Type |
|---|---|---|---|
| `/nova/muse-live.html`（正式入口，未签收） | 200 | 130408 | text/html; charset=utf-8 |
| `/nova/muse-candidate.html` | 200 | 129440 | text/html; charset=utf-8 |
| `/nova/muse-backend-contract.mjs` | 200 | 12148 | text/javascript |
| `/nova/muse-wiring-batch1.mjs` | 200 | 25124 | text/javascript |
| `/nova/card-audit.mjs` | 200 | 27406 | text/javascript |
| `/nova/card-workspaces.mjs` | 200 | 1544 | text/javascript |
| `/nova/app.js` | 200 | 74090 | text/javascript |

七项均 `Cache-Control: no-cache, no-store, must-revalidate`。对真实下发 `muse-live.html` 解析得：**102 个 DOM id**、6 类 `data-*` 属性、13 个 `<section>`、58 个 `$('id')` DOM 绑定、4 类事件声明（input/keydown/resize/visibilitychange）、21 个 `/api/` 单引号路由字面量；页面原文含 `22 池`、`40卡`、`不冒充正式信号`、`真机待验`、`双端模拟（390/1440 静态断言）`；`outPools`/`inCardId`/`btnCardAll`/`identity`/`chart`/`sec423`/`secClosure`/`bottomNav`/`btnRefresh` 等 DOM id 逐个核到。

### 2.2 后端契约与真实字段路径

- `/api/fayo/phoenix-contract?view=summary`：200，`summary.totalContracts=42`、`archiveResolution.remainingNoSourceRoute=0`。
- `/api/fayo/phoenix-contract?contract=BC-P2A-01`：200，`envelope.ok=true`，`linkage[]` 的 `frontendPath` 与 `muse-backend-contract.mjs::backendContractList()` 声明字段路径逐项一致（比对项 >0）。
- `/api/fayo/total-taskbook-closure?section=architecture`：200，`pools22.count=22`、`cards40.count=40`、`cards40.apiRoutes=195`、`cards40.targetRoutesInApiIndex=126`、八组 `totalIds=45` / `uniqueIds=41`、`nineWindows.note` 明示本仓库无九窗口布局清单。
- `/api/fayo/taskbook-verification?view=summary`：200，`phoenixFieldLinkage` = 42 行 / 151 字段 / mismatches 0（后端契约内部核对，不作前端证明）。
- 真实 HTTP 首条契约回包字段与 `replyFor` 纯函数枚举逐键一致，故 42 条契约的 151 后端字段键是可复核的实测值，不是自报计数。

### 2.3 阶段⑦ 布局与身份

- **POOLS22**：从真实下发 `muse-wiring-batch1.mjs` 解析出 22 个池名且互不重复（系统精选…蓄势池…短线信号），页面「22 池」原文出现 5 次；`API.json` 真实索引 40 卡 C01–C40 / 195 路由。
- **四类身份文字实测**：正式信号 3、观察候选 **0**、研究 5、历史 4；页面「九窗口」**0** 次、C40 **0** 次。
- **C01–C40 逐卡字段**：真实浏览器复核仍有 128 项 missing，故卡片索引存在不等于逐卡页面字段完成。

## 三、八组后端接口要求：真实请求-响应逐组实测

仅发 GET；POST 专用路由的 GET 实测非 200 逐项登记，不触发写入、通知或实盘。

| 组 | 原编号（引用数） | 关联卡片 | 真实路由数 | 200 JSON | 非 200 | 页面声明路由 | 判定 |
|---|---|---|---|---|---|---|---|
| G1 学习日报 | 3（C23/FN099/FN093） | C23 | 4 | 4 | 0 | 2 | 部分完成 |
| G2 因子评价 | 3（C20/C21/FN093） | C20,C21 | 6 | 4 | 2 | 0 | 部分完成 |
| G3 影子审批 | 1（C20） | C20 | 3 | 2 | 1 | 0 | 部分完成 |
| G4 刷新调度 | 5（C01/C12/STATE05/06/08） | C01,C12 | 2 | **0** | **2** | 2 | **未通过** |
| G5 持仓风险 | 6（C08/C09/EV05/FN038/039/043） | C08,C09 | 4 | 3 | 1 | 1 | 部分完成 |
| G6 复盘 | 16（C23/C37/REVIEW04/09–13/FD155–158/EV06/R18–R20） | C23,C37 | 6 | 6 | 0 | 3 | 部分完成 |
| G7 行情与逐票 | 5（C02/C03/C06/C17/C38） | C02,C03,C06,C17,C38 | 19 | 17 | 2 | 13 | 部分完成 |
| G8 其他接口与统一权威口径 | 6（C20/C33/C26/C07/C22/C11） | 6 卡 | 24 | 12 | 12 | 2 | 部分完成 |

- 合计 45 引用 / 41 唯一编号；C01–C40 共 105 条唯一 targetRoutes，逐条真实 HTTP 回包，62 条 200 JSON（实测顶层键按组汇总，例：G7 58 个、G8 90 个、G6 34 个）。
- **G4 未通过实测**：`/api/state=500`、`/api/diag=500`，200 JSON 0 条、实测回包顶层键 0 个。夹具子服务日志定位为共享工作树 `server.js::sharedMarketRead` 读取 `stockSnapshotAt` 的 TypeError，非本测试伪造；不以路由存在、字段存在或后端契约状态冒充该组联调成功。
- 所有「部分完成」组同样**不作前端完成判定**：真实 HTTP 回包可核，但「回包→页面字段→操作结果」的真实 DOM 渲染与操作回执为 0 条。

## 四、未通过项（实测值 + 原因）

| 项 | 实测值 | 原因 |
|---|---|---|
| 独立凤凰定版网页真实请求/响应与 DOM 显示 | 40 卡 142 ok / 128 missing；声明路径命中记录仍有 42 项 missing；`liveVerification=false` | 真实浏览器逐字段复核有缺项；刷新复核是历史显示会话回放；静态 DOM 解析不可替代真实渲染值 |
| 九窗口定版 | 页面「九窗口」0 次；架构回包 `phoenixApiCards=40`/`phoenixApiRoutes=195` | 九窗口清单属凤凰独立分支 `feat/phoenix-ui-final-20261225`，本候选隔离环境无可核清单，不臆造编号 |
| 22 池四组 / 正式信号·观察候选·研究·历史区分 | 22/22 池名可解析；四类文字 3/0/5/4 | 缺「观察候选」文字，且无真实 DOM 分组渲染回执 |
| 切股三连切、A慢B快、跨日、身份切换、空值/真零、双端滚动触控、折叠、刷新倒计时、底部遮挡 | 页面「切股/三连/触控/刷新倒计时/身份切换/真零」均 0 次，`touchstart` 声明 0 次；`gen.stock` 代际守卫 6 处、`hashchange`1、`visibilitychange`1、`dualViewportSimulation`2、`details`5、`bottombar`4、`btnRefresh`4；逐场景 DOM 操作回执 **0** 条 | 无 Chromium/Playwright、无真实设备/双端现场；只有 390/1440 静态视口断言与源码声明 |
| 八组「回包→页面字段→操作结果」DOM 链路 | 105 路由回包可核，页面字段渲染/操作回执 0 条 | 无真实浏览器运行时，静态资源解析不替代 DOM 渲染 |

## 五、仍需真实设备/双端现场的条件

1. 真实 Chromium/Playwright 或真机双端（1440/390）执行切股三连切、A慢B快、滚动触控、折叠与底部遮挡，产生逐场景 DOM 操作回执。
2. 真实交易时段的刷新倒计时、跨日、身份切换与空值/真零现场回包；G4 的 `/api/state`、`/api/diag` 真实 200 回包与其真实调度时点、上次成功更新、采集/重试状态（禁止虚构倒计时）。
3. 凤凰独立分支 `feat/phoenix-ui-final-20261225` 的九窗口布局清单，与同一候选隔离环境双分支从共同祖先无损集成后的真实网页联调。
4. 所有者授权后的真机/双端正式验收、真实通知与实盘条件（本测试不涉及）。

## 六、边界与一致性

- 仅用仓库既有 `V6_BO/tests/helpers/v6-studio-fixture.js::createFixture`；Windows 冷启动时间竞争只在测试进程内把 helper 的 `wait(100ms)` 拉长到 350ms 并立即恢复，helper、服务端、门禁均未改；flock 兼容仅存在于一次性夹具副本。
- 无外部浏览器依赖：采用真实 HTTP + 静态资源/DOM 解析 + 既有真实浏览器复核档案的可验证路径，并明确上述边界；不以哈希、文件存在、自报布尔、后端字段存在或 `mismatches=0` 冒充前端完成。
- 零新增费用、不合并 dev、不部署、不实盘、不实发通知、不改正式策略权重/阈值、不削弱门禁、不降低标准、不伪造证据、不擅自正式签收（`formalSignoffNew=0`）、不另增分母、不改 `server.js` 字节、不重新设计前端布局。
- MD 中所有数值与 `wb129-phoenix-dom-integration-20261226.json` 的 `httpPackets`、`frontendResources`、`phoenixPage`、`backendContractFieldExistence`、`frontendDomDisplay`、`stage7`、`requirementGroups8`、`routeIntegration`、`domOperationScenarios`、`conclusions` 对应；JSON 由同一测试从真实回包生成。
