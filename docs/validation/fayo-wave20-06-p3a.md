# wave20 第6路 · P3-A 写链 hub/入口接线只读核查（2026-12-19 晚）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，只读核查
> P3-A 写链在 hub（`muse-integration-hub.mjs`）与入口
> （`muse-candidate.html` + `muse-live-entry.mjs`）的接线。
> 零真实 POST：全程静态 grep + 本地 Node 内存探针 + 专项测试，
> 未发任何网络请求；未改共享代码、未推送、未合并、未部署、不签收。
> 核查期间 hub 有并发更新（中央集成7 p3a58 落盘），关键探针已复跑，
> 下文为复跑后口径。
> 口径铁律：`hub 已接 ≠ 入口全覆盖 ≠ 真实写闭环 ≠ 签收`。

## 结论

hub 层接线成立：P3-A 89 条唯一真源、同步只贴标、异步隔离环
role fail-closed、全内存 mock。入口层只接通其中 19 条的异步展示，
其余 70 条在页面上只有同步分类贴标；正式入口 `muse-live.html`
本地源不存在（只有隔离挂载模块 + 候选页）。无致命/高危发现；
中危 3 项（入口覆盖缺口、role 贴标不一致、汇总形状误读面），
低危 3 项。正式签收仍 453/1229，本路新增 0，干净轮次仍 0。

## 1. hub 接线（实测，非读文档）

| 项 | 实测结果 |
|---|---|
| 名册 | `P3A_WRITE_IDS` 89 条唯一；simple12 + lockDryRun4 + queryRead15 + poolResponse35 + sensitiveGate23，与 classify 三档（12+19+58）对账零重叠 |
| 唯一真源 | `dispatchTruthFor` 对 89 条 owner 全为 `integrated/p3a-write-isolated`，无影子抢判定、无被前置分支（P2-B/P1-B/P3-BC/FD158/P1-A）遮蔽 |
| 同步派发 | `dispatchIntegrated` 89 条空载荷全 `classified/ok:false/realPost:false/countsAsReal:false`，只贴标不执行写；`opts.role:'view'` 全 89 `rejected` |
| 异步隔离 | `dispatchP3aWriteIsolated` 须显式 edit：缺失/view 零调用 `rejected`，未知编号 `undecided/wired:false`，场景白名单外 `unsupported-scenario` 零调用；结果恒标 `evidenceIssuer:'self-asserted'`（role 自报、非服务端验证，如实标注） |
| 汇总 | `runP3aWriteSummary({role:'edit'})`：total/unique 89，done16（simple12+lock4）、isolated-query-ok15、response-ok35、pending-backend-contract23，pendingBackend58 分开报，`signoffDelta:0` |
| p3a58 子集（中央集成7） | `P3A58_WIRING` 58=pool35+sensitive15+external8；同步派发 89 中 58 条挂 `p3a58` 描述符（不改 owner state）；`dispatchP3a58Isolated` view 零调用拒绝，pool35 复用既有契约环不双判定 |
| p3a19 契约 | hub re-export `P3A19_*`（lock4+query15，`contractConfirmed:false`），只挂规格不抢判定 |
| 专项测试 | `node --test test/muse-p3a-write-hub.test.mjs` 9/9 通过，fail/cancelled 0（本地内存，未跑全量/CI） |

零真实 POST 证据：hub 与全部 `muse-p3a*.mjs` 无 `fetch`/
`XMLHttpRequest`/`sendBeacon`/`WebSocket`；出现的 `method:'POST'`
是 mock 路由规格与隔离环内字面量客户端
（`muse-p3a-idem`/`muse-p3a77-write-loop` 的 `client={api:async…}`
内存 store，经真实 `executeWrite` 判定逻辑但传输为内存 mock）。
候选页无 POST 字面量，P3-A 路径不调页面 `apiGet`/client。

## 2. 入口接线（候选页 + live-entry 挂载）

- 候选页 import `dispatchP3aWriteIsolated/p3aWriteTier`，经
  `liveEntry.dispatchLive`（三派发唯一真源）取 owner 判定后，
  **仅 lockDryRun4+queryRead15（P3-A19）** 在同步 `classified`
  时异步跑隔离环展示状态（`outP3a19`）；同步被拒不跑环、显未判定。
- `sessionRole` 只来自 `/api/state` 回包且白名单 edit/view，
  页面不自报；异步环以该 role 调用，null/view 被 hub 拒绝如实展示。
- 异步写回有代际守卫（`gen.check423`+`gen.identity`，401/身份
  变化/注入新回包均失效），返回串项（id/route/state 不符）显未判定；
  展示只取白名单标量并 `esc` 转义，不回显载荷。
- `window.__FAYO_LIVE_ENTRY__` 暴露注入接口（宿主注入真实回包表），
  注入深克隆冻结、快照不回显回包值；属候选页联调面，非正式入口。
- 旧预览页 `muse-wiring-preview.html` 不接 hub/P3-A，写区明示
  禁写不调用写路由，与本链无关、勿混口径。

## 3. 发现（中 3 / 低 3，无致命高危）

### 中1 入口异步覆盖只有 19/89，70 条页面上仅贴标
simple12+pool35+sensitive23 在候选页只有同步 `classified` 标签，
`runP3aWriteSummary`/`dispatchP3a58Isolated` 未接页面，
同步结果里的 `p3a58` 描述符候选页也不展示。hub「已接 89」
不能读成入口已覆盖 89；页面汇报口径须明示 19/89，或中央统一
决定是否把汇总/58 描述符接上展示（只读展示、不触发写）。

### 中2 同步 role 贴标随载荷形态不一致（假覆盖标签）
实测 FD064 经 live-entry：手动单载荷/空载荷时 view/null →
同步 `rejected`；已取回包为 `/api/` 路由表时 view/null →
同步 `classified`（role 未注入、标 unknown），随后异步环才拒绝。
无写风险（异步门 fail-closed、mock），但同一身份同一编号
两种标签，`classified` 易被读成已覆盖/已判定。建议中央定版：
路由表形态也把会话 role 经 opts 透传 hub 同步门，或页面对
unknown-role 的 classified 明示「未核身份、仅分类」。

### 中3 汇总 ok/形状误读面
`runP3aWriteSummary` 的 `okCount=89/89` 含 pool35
`response-ok` 与 sensitive23 `pending-backend-contract`
（ok 仅表隔离契约/门禁证据），且 pool 逐项 `applyCount:1`；
汇总逐项 89 条全缺 `realPost/acceptance/wired`（只有信封层有），
`calls` 形状不一（汇总 51 条 undefined/38 条数字；异步单条
simple/lock 为调用数组、query 为数字、pool 缺失）。
候选页目前不展示汇总故未误导页面，但任何新消费者按
okCount/逐项字段读都会高估。建议逐项补齐
`realPost:false/acceptance/wired` 并统一 calls 口径，
okCount 改名或分档报（done/query/pending 已有，勿再给总 ok）。

### 低1 子集计数双算面
`INTEGRATION_WIRED` 同时有 `p3aWrite:89` 与 `p3a58:58`
（89 的子集），另有 p3a19 子集 re-export；hub 注释明示不重复
计数，但无机器守卫，消费者求和即双算。建议字段名标注 subset
或在接线表注明不可加。

### 低2 叠加模块双判定风险未收口
`muse-p3a50-task11-pool35` 仅被自身测试 import（孤儿）；
`muse-p3a-pool-contract` 未被 hub 直引（经 p3a58/p3a50/测试）；
p3a19 有契约模块与 write-loop 两套实现，候选页只用后者，
`judgeP3a19Ack/runP3a19Isolated` 无页面消费者。后续接线须先
定唯一真源，禁止与既有环并行判定同一编号。

### 低3 同身份刷新不失效在途 P3-A19 展示
`refreshAll` 清注入但不递增 `gen.check423`；身份/交易日不变时
刷新，在途隔离环结果仍可写回旧校验区。同 id/同 role/mock，
仅标签时效问题；建议刷新时一并失效 check423 区。

## 4. 剩余外部（非自主，不冒充）

- 真实写 POST→GET 回读、后端幂等/冲突契约（pool35 定性、
  sensitive23 认证/配置 revision/采集契约、external8）待主工程；
  FD064/FD086 ack 词表碰撞（approved/revoked）待主工程定契约，
  前端未自行放宽。
- 正式入口 `muse-live.html` 挂载、真实会话/step-up 绑定、
  登录真实回包逐条、真机双端、飞书实发全部未验；
  本地源只有候选页 + 隔离挂载模块。
- query15 落库定性、lock4 后台真实身份与归属待授权实调。

## 5. 三计数（分开，不混）

- 接线层：hub 89/89 已接（同步贴标+异步隔离环）；入口异步
  展示 19/89，70 条仅贴标；p3a58 子集描述符 58 条已挂 hub、
  未上页面。
- 隔离证据层：done16 + query 只读15 + 待契约58，
  `proof:'isolated'/countsAsReal:false/realPost:false`，
  不计真实写。
- 正式签收：453/1229，本路新增 0；未合并、未部署、
  不申请交付；全量回归与 CI 终态归中央攒批，未验。
