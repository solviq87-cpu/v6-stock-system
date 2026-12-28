# 任务F · p1b82 隔离82项真实执行层（2026-12-19）

本地新建，未推送/未合并/未部署/不签收。只改 p1b82 相关 + 测试 + 本凭据。

## 根因（176 中 p1b82 82 项）

82 = research38（样本管线）+ handler16（research 后台 handler）+
ledgerRoute28（持仓/模拟盘账本16 + 权威账本/路由12）。
隔离状态机此前已存在（`muse-p1b82-isolation` 样本管线、
`muse-p1b-research16-idem-readback`、`muse-p1b-ledger-isolation`、
`muse-p1b-authority-route-contract`），但 hub 同步派发对后端44
只贴标 `classified-isolated-contract` 不执行，执行须调用方自建
内存工厂、重启即丢、无统一回读/幂等证据，永远转不了完整
（见 fayo-rootcause-zero-complete-20261219.md 根因2/4）。

## 本批交付

- 新执行层 `V6_BO/public/nova/muse-p1b82-execution.mjs`：
  分组真源互斥自检（38+16+28=82，并集恰 `P1B82_IDS`，漂移抛错）；
  业务判定全委托现有模块，不重写、不放宽（权限/路由/幂等/
  乐观并发/样本门槛口径不变；research38 补 V|E 权限门，
  可信门槛只认 `ctx.trusted` 宿主注入）。
- 本地持久化：宿主注入 localStorage 式同步适配器
  `{getItem,setItem,removeItem}`；成功执行追加哈希链日志
  （脱敏载荷 + 可信 ctx 最小集 + 收据）落盘后才报成功。
  未注入明示 `persistence:'memory-only'`；落盘失败实例毒化
  fail-closed，不报假成功；日志满拒绝新执行不淘汰旧键。
- 重启恢复：新实例读日志→验哈希链→逐条重放委托层重建状态→
  与日志收据核心比对；`ctx.nowMs/today` 派发时捕获入日志，
  预检令牌/结算日期重放确定性。日志损坏/篡改/重放不一致
  一律 fail-closed，绝不静默清空。
- 回读幂等：执行层幂等命名空间=账号×编号×键（覆盖委托层无
  幂等的研究38/路由/读）；同键同载荷重放原收据不重复执行、
  不追加日志；同键异载荷冲突；拒绝/样本不足不占键不入日志。
  写类强制 `idempotencyKey`，纯读可缺省并明示。`readback`
  须同账号+V/E，跨账号与不存在同报 not-found。
  密钥键/自报身份不落盘（委托层先以原载荷判定，成功后脱敏
  入日志，不弱化权威层拒绝口径）。
- 接 hub（`muse-integration-hub.mjs` p1b82 相关段）：
  `createP1b82HubExecution(opts)` 工厂（hub 不持单例）；
  `dispatchIntegrated`（hub 分支39）与 `dispatchP1b82Isolated`
  （全82）在宿主注入 `opts.p1b82Execution` +
  `opts.p1b82Ctx`（可信 ctx）+ `opts.p1b82Req`
  （method/idempotencyKey/expectedRevision 等）时同步真执行，
  route=`p1b82-execution`；未注入保持原贴标/样本判定口径
  如实不冒充；畸形注入 fail-closed 拒绝不回落贴标。
  `P1B82_WIRING` 增 handler16/ledgerRoute28 分组计数。
  既有 owner 判定不抢、不重复计数（dispatch-truth 未改）。

## countsAsReal 边界（如实）

本地持久化只证明「本地真执行 + 落盘 + 回读一致」，不证明
服务端记录、真实账户、真实全集样本、正式入口或主工程签收。
故全部结果 `countsAsReal:false`、`proof:'local-persisted-isolated'`、
`realPost:false`、`signoffDelta:0`、
`acceptance:'not-formally-accepted'`。转完整仍须真实输入供数、
真实回包与中央裁决；本层完成只补齐候选证据链的执行/回读段。

## 验证

- 新增 `V6_BO/test/muse-p1b82-execution.test.mjs` 7 项：
  分组划分、三组真执行+落盘+回读+幂等重放/冲突、重启恢复
  （含预检令牌跨重启消费、revision 延续）、拒绝不占键、
  日志篡改/损坏 fail-closed、落盘失败毒化、密钥不落盘、
  hub 注入真执行/未注入贴标/畸形注入拒绝。全过。
- 关联回归：central7 hub、p1b82 isolation、ledger isolation、
  research16 idem-readback、authority-route contract 共 57 项全过。

## 未验/剩余

- 正式入口（muse-live）挂载与宿主 storage/ctx 注入未做，
  属正式入口路；真实回包、真实全集样本、服务端承接、
  主工程签收仍外部。日志为全量 JSON 重写，条目上限 5000
  （可调），大载荷/高频场景须主工程评估分片或服务端账本。
