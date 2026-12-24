# 326 wave13 · C2d 账本写链持久化（holdings/paper 16）凭据

> 2026-12-19 晚，13 路。本地源 `~/workspace/fayo-frontend-wiring-src`，
> 草稿 PR #1149，未合并、未部署、零新增费用、不签收、不申请交付。
> 范围：C2d 28 中 holdings FN022–FN032（11）+ paper FN035–FN039（5）
> = 16 条账本面；authority/route 12 条归 14 路，本路未碰。
> **转完整 0/16（本路），326 剩余不变；正式签收 453/1229 新增 0；
> countsAsReal 恒 false。** 本地持久化只证明本地真执行+落盘+回读，
> 不证明服务端账本/真实账户/后端契约真值。

## 文件边界（与 12 路同文件声明）

- 改：`V6_BO/public/nova/muse-p1b82-execution.mjs` **仅账本段**
  （文件头 wave13 说明、账本派发分歧守卫、账本信封判定、lastRaw
  跟踪）+ **snapshot 毒化/分歧最小守卫**（共享段唯一改动，12 路
  handler 面须知：毒化/过期实例 snapshot 改为拒绝，不再回显
  未落盘/过期状态；handler 派发语义未改）。
- 新增：`V6_BO/test/muse-p1b82-ledger-write-wave13.test.mjs`
  （本路专项，未改 12 路共用测试文件）。
- 新增：本凭据。未改中央文件（entry/hub/dispatch-truth/live.html）、
  未改账本委托层 `muse-p1b-ledger-isolation.mjs`、未推送。

## 实测发现并修复的账本面缺陷（原反例复跑）

1. **账本写被嵌套信封扫描误杀（写已生效却报拒绝、不入日志）**：
   执行层对委托收据整表 `payloadRejection` 扫描，FN029/FN028
   锁仓 `result.holding.locked=true`、FN032 巡检
   `result.status=incomplete`（缺价/缺资金/缺阈值如实呈现）均被
   误报 `delegate-envelope-rejected` 并丢弃 alerts/missingPrices；
   委托层 revision 已推进但日志无此条，重启即丢账且后续
   expectedRevision 全错位。修复：账本面信封判定只看顶层
   ok/success/error，result 内业务状态原样入日志回读；巡检
   ok 仍恒按 `status==='ok'`，incomplete 不报正常。
2. **双实例同 storage 后写覆盖先写、重启丢账**：两实例（双标签页）
   各自恢复后写账，后写整表覆盖日志，先写持仓重启后消失、
   幂等键失效。修复：账本派发前比对存储原文与本实例 lastRaw，
   分歧即毒化 fail-closed（`execution-journal-diverged`），
   拒绝覆盖，须以存储重建实例；重建后可正常续写。
3. **落盘失败毒化后 snapshot 仍 ok:true 回显未落盘持仓**：
   修复：毒化/分歧实例 snapshot 一律拒绝，不冒充已持久化账面。

## 逐条证据（专项测试实跑）

16 条逐条真执行+落盘（holdings revision 0→14、paper 独立
revision 0→5 互不干扰）：FN022 add / FN023 update / FN024 remove /
FN025 removeMany / FN026 clear（capital/cfg 保留）/ FN027 mute /
FN028 setlocked 解锁 / FN029 lock / FN030 capital / FN031 cfg /
FN032 check（ok 与 incomplete 两态）/ FN035 reset（未初始化拒绝
不占键、初始化后同键可用）/ FN036 setInitial / FN037
setInitialKeep（现金同步、权益恒等）/ FN038 repairPositions
（持仓+现金+交易账导入）/ FN039 archivePhantomTrades（只归档
显式 phantom、suspect 不删证据）。
每条写均验：同键同载荷重放 `replayed:true` 不追加日志、同键
异载荷 `idempotency-key-conflict`、persisted=true、
countsAsReal=false、signoffDelta=0。
重启恢复：同 storage 新实例重放重建，holdings 行/capital/cfg/
revision、paper initial/cash/archived/revision 全延续；旧收据
（含 FN032 incomplete 收据）可回读、跨账号 receipt-not-found；
重启后同键重放不重复执行、过期 revision 拒绝、当前 revision
续写、二次重启仍延续。

## 测试结果（本路复跑）

- `muse-p1b82-ledger-write-wave13` + `muse-p1b-ledger-isolation`：
  14 pass / 0 fail / 0 cancelled。
- 关联回归 `muse-p1b82-execution` + `muse-batch92-offline-defects`：
  20 pass / 0 fail / 0 cancelled。（中途一次失败为 15 路
  `muse-p2a-complex52.mjs` 并发编辑中的语法错误，与本路无关，
  复跑已绿。）
- 全量回归由中央攒批统一跑，本路未跑全量、未推送。

## 剩余 / 阻断（如实）

- handler16/research38 面同类双实例分歧守卫不在本路范围，
  留 12 路/中央（账本守卫毒化后全实例 fail-closed，不会静默
  覆盖，但 handler 先写仍可覆盖账本日志——中央须裁决是否
  全组加守卫）。
- FN032 无键巡检每次入日志（与 alerts/ok 既有口径一致），
  高频巡检会消耗 maxEntries 挤占写链；带键巡检重放返回
  原收据（状态已变亦然，幂等语义）。是否改为巡检不入日志
  属中央设计裁决，本路未擅改。
- 真值型阻断不变：holdings/paper 后端契约真值、真实账户回包、
  正式入口单链可达、真实写/回读实调均未验，16 条仍隔离层，
  转完整须真实回包+中央裁决（五条件口径）。
