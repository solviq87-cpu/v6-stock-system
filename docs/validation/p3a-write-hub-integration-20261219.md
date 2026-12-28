# 中央集成5：P3-A 写链89 接汇总层（2026-12-19）

基线：本地共享副本（#1149 独立分支口径）。未推送/合并/部署，不签收，
零新增费用，API 消耗 0（外科接线+回归，未调用 sol）。
真实 POST 禁止：全程内存 mock，`realPost:false`、`countsAsReal:false`。

## 接线面

- `muse-integration-hub.mjs`（汇总层）新接 `muse-p3a-idem`
  （simple12）+ `muse-p3a77-write-loop`（lock4/query15/pool35/
  sensitive23），合计 89，与 `classifyP3a` 三档
  （simple12/medium19/complex58）对账零重叠、零遗漏。
- 导出 `P3A_WRITE_IDS`、`P3A_WRITE_WIRING`、`p3aWriteTier(id)`；
  `INTEGRATION_WIRED` 新增 `p3aIdem:12 / p3a77:77 / p3aWrite:89 /
  p3aLock:4 / p3aQuery:15 / p3aPool:35 / p3aSensitive:23`。
- 同步 `dispatchIntegrated` 对 89 条只分类贴标、不执行写：
  `state:'classified', ok:false, route:'p3a-write-isolated',
  proof:'isolated', acceptance:'not-formally-accepted'`，补齐此前
  无 ok/acceptance 的贴标缺口；载荷 `id` 串项、已知非 edit 角色
  fail-closed `rejected`，判定真源拒绝仍优先。
- 异步 `dispatchP3aWriteIsolated(id, scenario)` 按档路由原隔离环
  （simple→idem、lock→write-loop、query→repeat、pool→contract、
  sensitive→retry-gate），场景白名单外 `unsupported-scenario`
  零调用，未知编号 `undecided/wired:false`。
- `runP3aWriteSummary()` 汇总 89 条：`doneCount:16`
  （simple12+lock4 隔离闭环）、`queryOkCount:15`（只读，永不写
  done）、`pendingBackendCount:58`（pool35+sensitive23 待主工程
  契约，ok 仅表隔离契约/门禁证据），三类分开报、不混签收；
  `formalSignoff:'453/1229', signoffDelta:0`。
- `muse-p3a-idem` / `muse-p3a-write-closeout` 头注「待中央集成」
  已改为已接 hub 口径。

## 共享测试（原反例经 hub 复跑）

新增 `V6_BO/test/muse-p3a-write-hub.test.mjs` 4 组：计数对账、
同步 89 全贴标不执行+串项/非 edit 拒绝、五档原反例经 hub
（simple 重放 apply=1、lock 断链同键、query 非 done、pool 冲突
pending、sensitive 零调用）、汇总 16/15/58 分报。
与 p3a77-write-loop、p3a-idem、p3a-write-closeout、
p3a-write-classify 合跑 31/31 通过；hub 共享消费者
（integration-hub-p2b、p1a-integration、p1b-dispatch-wiring、
p3bc-dispatch-integration、p1b-recon-health-recalc、
batch83/84、p3bc-remaining36）合跑 62/62 通过，fail/cancelled 0。
并发中央1/3 同改 hub 后复跑 p3a-write-hub+p2b+p3bc 16/16 通过。

## 剩余/如实登记

- 89 条仍全隔离证据、正式签收新增 0、干净轮次仍 0；真实写
  POST→GET 回读、后端幂等契约（pool 定性、sensitive 认证/配置）、
  正式入口集成、真机/盘中/飞书归主工程/外部，未冒充。
- 架构门禁 `muse-architecture-convergence` 仍 1 失败（既有
  `muse-p2b-route.mjs` 弱 ok 判定，非本次引入，8/9 通过）。
- 候选页同步派发只展示 classified 贴标；异步隔离汇总未接页面
  展示，待中央统一页面汇报口径时再接，不在页面触发任何写。
