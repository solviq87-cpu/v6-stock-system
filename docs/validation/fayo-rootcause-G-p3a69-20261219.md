# 任务G 根因凭据：P3-A69 本地后端写执行（2026-12-19）

范围：P3-A 隔离 69 项 = B5 19（lock4+query15）+ pool35 +
sensitive15。只改 p3a 相关 + 专项测试 + 本凭据；不推送、不合并、
不部署、零真实 POST、零真实通知/账户写，正式签收新增 0
（仍 453/1229）。外部 8（绑手机/忘记/验证码）不在 69 内，
仍 pending-external，未冒充。

## 根因

69 项此前只有分类不执行（就本地后端口径）：

- 同步 `dispatchIntegrated` 对 p3a 只贴 `state:'classified'`
  分类标，明确「未执行写」；
- 异步入口 `dispatchP3a69EntryDisplay` 只跑每跑新建的隔离
  mock/契约仓展示（lock/query 用 mock client 常量回包、
  pool/sensitive 每跑新建仓），无持久本地后端状态；
- 权限只有调用方自报 role 的入口门（self-asserted），无隔离
  账号注册表、无账号归属校验、跨账号串读无从核对；
- 「执行→落状态→回读核对」不在同一后端实例上闭环，执行后
  独立回读无状态可读。

## 修复（复用 write-closeout / pool-contract 既有层）

新增 `V6_BO/public/nova/muse-p3a69-local-backend.mjs`：

- 隔离账号注册表：宿主注册账号（默认 isolated-owner/edit、
  isolated-viewer/view），ctx 由宿主注入；账号未注册、
  ctx.role 与注册角色不一致（冒充 edit）、view 写、正文自报
  accountId/串项 id、访问器 ctx 一律零落库拒绝。FD086 正文
  `id` 为设备业务字段，剔除后核余部声明。
- 每账号持久本地状态：待审批/设备/查询执行记录 + pool35
  守卫仓（`createPool35GuardedStore`，其内复用 pool-contract
  契约仓）+ sensitive15 四仓（research/lock-change/authcode/
  config，复用 p3a58）。lock4 真改 pending/devices 并以
  `verifyLockReadback` 全核；query15 对本地状态执行并按
  `QUERY_CASES` 绑定核实际状态（不再比 mock 常量期望）；
  pool35 post→get 回读→`verifyPool35Strict`；sensitive15
  执行后回读绑定，改锁明文/授权码 secret 永不进结果。
- 幂等：同账号同键同载荷重放原 ack 零重复 apply，同键异
  载荷/异编号 conflict；缺省正文同键重提直接重放（状态推进
  后缺省正文变化不误判 conflict）。跨账号同键各自 apply，
  跨账号回读 forbidden，sensitive15 回读须 edit 账号。
- 独立 `readback(id, ctx)` 现取本地状态再核：lock 核后置
  条件（后续条目改同一状态时不拿 ack 时刻快照全等误杀，
  如 FD086 撤销后 FD085 remainingCount 已变），query/pool
  按原绑定复核，敏感字段 ack∪回读在场。
- 碰撞口径：lock 本地回读不带 `stats.pending` 碰撞叶
  （FD064 真实 ack/回读形态仍待主工程契约，见 p3a19 碰撞
  登记）；信封判定走判定真源 envOf 口径，业务叶
  （hasLock/unchanged/retired）不误杀。设备种子字段用
  `retired`（本地字段名，非后端契约）避 `expired` 叶被
  判定真源判 stale 误杀 FD086 单跑。

接入口：

- hub 新增 `dispatchP3a69LocalBackend(id, opts)` +
  `createP3a69LocalBackend`/`P3A69_LOCAL_WIRING` 导出：宿主
  须注入后端单实例 + 可信 ctx（同 backend10 口径），缺失
  零执行；结果只出白名单标量，ack/readback 明细不进 hub。
- 候选页 `muse-candidate.html` P3-A69 区新增本地后端行
  （`outP3a69Local`）：页面持隔离后端单实例，ctx 角色只认
  服务端 `sessionRole`，view/未登录由后端权限校验拒绝零
  落库；与既有隔离展示行并列、代际守卫同拦旧结果。

## 证据

专项 `V6_BO/test/muse-p3a69-local-backend.test.mjs` 6/6：

- G1：69/69 本地执行 ok（done4 / isolated-query-ok15 /
  response-ok35 / isolated-ok15），applyCount 69，逐条
  执行后独立回读 readback-ok，状态真落本地（r1/r2 已处理、
  d-old 已清理、d1 已撤销）；
- G2：全量重放 okCount 69、applyCount 0；同键异载荷
  conflict；坏幂等键 invalid；
- G3：view/冒充 edit/未注册/缺 role/标量 ctx/正文自报
  身份/访问器 ctx 全 forbidden/rejected 零落库；
- G4：跨账号同键各自 apply、串读 forbidden、未执行回读
  readback-missing、外部 8/未知编号 not-p3a69；
- G5：改锁明文与授权码 secret 不进结果序列化；配置 stale
  revision conflict 零落库；
- G6：hub 入口无宿主注入零执行、注入后只出标量；候选页
  接线静态核；模块无 fetch/XHR/beacon/WebSocket。

回归：p3a 相关 8 个测试文件 79/79（entry-display /
write-closeout / pool-contract / p3a58 / p3a50 / write-hub /
p3a19 / p3a77）；central-shared-wiring + central7 +
batch76-candidate-hub 18/18。`muse-architecture-convergence`
1 项失败为并行任务文件 `muse-p1b82-execution.mjs` 未接判定
真源，非本任务范围、未擅改，如实登记待其 owner 处理。

## 可转完整口径与未验

- 可转完整：隔离层内 69 条已从「分类/展示」转为「本地后端
  执行+回读+权限校验」完整闭环，`convertibleToComplete:
  'isolated-layer-only'`。
- 未验/不冒充：真实后端契约（pool POST 定性、sensitive
  配置内键、lock ack 碰撞形态、query 落库定性）仍待主工程
  裁决；真实 POST、真实身份会话、正式入口集成、真机双端、
  飞书实发均未验。全部结果 proof:'isolated'、
  countsAsReal:false、realPost:false、
  acceptance:'not-formally-accepted'、signoffDelta:0。
