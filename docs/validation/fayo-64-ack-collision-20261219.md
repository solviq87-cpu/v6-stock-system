# ack/回读碰撞核查：FN100 / FD064 / FD086（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src` 只读核查 + 隔离样本实测。
> 本文件只登记现状与豁免建议，不改共享 gate/词表、不接正式入口、不发真实请求、
> 不推送。结论先行：**三处碰撞均仍真实存在于共享判定层；已有一层窄判定
> （`muse-ack-collision`）备好但无人 import；豁免只能按「编号+精确路径+精确值域+
> 目标绑定+回读一致」窄口径做，禁止全局词表放宽。主工程未确认契约前，三条
> 一律 `pending-backend-contract`，不计完成、不计签收。**

## 1. 碰撞是什么

业务字段与信封（envelope，回包外层通用校验）拒绝词表同名，合法业务值被
通用判定当成失败/拒绝整包误杀：

| 编号 | 路由 | 碰撞路径 | 合法业务含义 | 被谁误杀 |
|---|---|---|---|---|
| FN100 | GET `/api/research/learning-runtime` | `conditions[].ok=false` | 某项研究运行条件未满足（业务结论） | `payloadRejection` 全量扫描把嵌套 `ok:false` 判 `rejected` |
| FD064 | POST `/api/lock/pending-approve` + 回读 GET `/api/lock/pending-list` | `ack.state='approved'` | 设备审批已批准（该字段的期望值本身） | ack 终态词表 `TERMINAL_OK_STATUS` 无 `approved`，判「非成功终态」 |
| FD064 | 同上回读 | `readback.stats.pending=1`（计数） | 待批准设备数量 | 信封集合键 `pending` 要求数组，计数被判「必须是数组」 |
| FD086 | POST `/api/lock/revoke` + 回读 GET `/api/lock/devices` | `ack.revoked=true` | 设备撤销已生效（该字段的期望值本身） | 强负标志词干 `revoked` 判 `rejected` |

既有登记一致：`fayo-390-wiring-map-20261219.md`、
`fayo-390-reuse-map-20261219.md`、`fayo-390-backend-reuse-20261219.md`、
`fayo-390-progress-wave20-20261219.md` 均记为「须主工程定 ack/回读契约或
词表豁免，前端不自行放宽」，且是 W1 中央接线（64 条）的前置项之一。

## 2. 现状实测（隔离样本，2026-12-19 本地直跑）

样本：FN100 `{ok:true,runtimeReady:false,conditions:[{name:'data',ok:false}]}`；
FD064 ack `{ok:true,req:'r1',allow:true,name:'dev-a',state:'approved'}`、
回读 `{ok:true,list:[{req:'r2'}],recent:[{req:'r1'}],stats:{pending:1}}`；
FD086 ack `{ok:true,id:'d1',removed:true,revoked:true}`。

| 判定入口 | FN100 | FD064 ack | FD064 回读 | FD086 ack |
|---|---|---|---|---|
| `payloadRejection`（`muse-wiring-state`） | `rejected` ✗误杀 | `null` | `null` | `rejected` ✗误杀 |
| `validateEnvelope(kind:'ack')`（`muse-wiring-envelope`） | — | `invalid`「写确认状态 approved 非成功终态」✗误杀 | — | `rejected` ✗误杀 |
| `semanticsEntryGate`（`muse-wiring-envelope`） | `rejected`「嵌套数组信封拒绝」✗误杀 | `ok:true`（非 ack 模式不查终态词） | `invalid`「信封字段 pending 必须是数组」✗误杀 | `rejected`（另有 id 串项检查先行） |
| 业务提取/干跑 | `dispatchP1a` 已可提取（见 §3） | `runLockDryRun('FD064','collision')` → `ok:false,state:'error-unknown'` | 干跑回读不带 `stats`，绕开 | `runLockDryRun('FD086','collision')` → `ok:false,state:'rejected'` |
| `judgeAckCollision`（默认） | `pending-backend-contract` | `pending-backend-contract` | （含在 FD064 判定内） | `pending-backend-contract` |

要点：

- **同一载荷在不同入口结论不一致**（FD064 ack 过 `semanticsEntryGate`、
  不过 ack 校验），接线时若选错入口会假正常或假失败，须统一走 §5 的窄判定。
- 干跑层（`muse-p3a-write-closeout`）现状是**绕开而非解决**：FD064 干跑 ack
  不带 `state/stats`、以执行终态 `done` 代替；FD086 干跑 ack 只带 `removed`、
  `revoked` 由 `done+removed` 推导。`scenario='collision'` 专门复跑真实形态
  且断言不报成功（`muse-p3a-write-closeout.test.mjs:30-31`）。干跑 ack 形态
  不得当真实契约。

## 3. FN100 已部分修复，但只修了一条路径

- `muse-p1a-closeout.extractFN100` 已用 `guardExempt` 对 `conditions`
  做域内豁免：`conditions[].ok/met=false` 不再整包 error，实测
  `dispatchP1a('FN100', 样本)` 返回 `runtimeReady:false, unmet:['data']`，
  `muse-backend-gaps.knownWiringDefects()` 探针 `currentState` 已为
  `conflict`（`knownDefectsOpen` 归 0）。
- 但共享层未修：`payloadRejection` 与 `semanticsEntryGate('FN100', …)`
  对同一样本仍 `rejected`。即经 p1a 派发可达、经语义入口 gate 仍误杀，
  两条路径口径分裂，中央接线选哪条入口决定 FN100 生死。
- 附带命名风险：`dispatchP1a` 返回 `state:'ready'` 指「提取器就绪」，
  与业务 `runtimeReady:false` 并存，易被上层误读为运行就绪；接线时须
  以 `runtimeReady/unmet` 为业务结论，不得用提取 `state` 冒充。

## 4. 已备判定层 `muse-ack-collision`：成形但未接线

`V6_BO/public/nova/muse-ack-collision.mjs`（+ 专项测试 8 条，本次实跑
连同 p3a-write-closeout、backend-gaps 共 18/18 通过）已实现窄判定：

- 契约表 `ACK_COLLISION_CONTRACT` 钉死三条的路由/回读路由/碰撞路径/规则；
- `judgeFN100/judgeFD064/judgeFD086`：精确值域 + 目标绑定
  （FD064 `ack.req/allow` 绑定写入、FD086 `ack.id` 绑定）+ 回读一致
  （目标已消失、`stats.pending` 非负整数且等于 `list` 行数、行 id/req 唯一）；
- `sanitizeAckCollision` 只剔登记的碰撞叶字段生成 gate 副本，余部仍过
  `payloadRejection`/`simulatedMarker`/`hasRevokedRow`/`rowRejection`
  全扫，嵌套同名、变体键（如 `Revoked`）、额外拒绝、模拟标记一律不洗白；
  原载荷不修改；
- 默认 fail-closed：`opts.contractConfirmed !== true` 时形态全匹配也只报
  `pending-backend-contract`；`countsAsReal` 恒 `false`、
  `formallyAcceptedNew` 恒 0。

**未接线证据**：全仓（`V6_BO` 的 `.mjs/.html`）除模块自身与专项测试外，
无任何文件 import `muse-ack-collision` / `judgeAckCollision` /
`sanitizeAckCollision`。即判定层是孤岛，正式入口/hub/写链均未消费，
三条在业务路径上仍按 §2 被误杀或绕开。

判定层自身两个接线注意点（红队口径）：

1. `sanitizeAckCollision` 单独用不够：它不查目标绑定与回读一致
   （FD064 ack 副本不验 `req/allow`、FD086 不验 `id`、FN100 不验
   `runtimeReady` 一致性）。接线必须以 `judge*` 为前置判定，
   `sanitize` 只作其内部 gate 副本，不得单独对外放行。
2. `contractConfirmed` 是调用方传入的布尔，若接线时由请求/页面参数
   透传即成自报确认。确认开关必须来自主工程定版的服务端/中央配置常量，
   且与真实回包样本核对记录绑定，不得由前端调用方自填。

## 5. 豁免建议（给主工程裁决，前端不自行放宽）

### 5.1 禁止的全局放宽（逐条否决理由）

| 做法 | 否决理由 |
|---|---|
| 把 `approved` 加进 `TERMINAL_OK_STATUS` 全局终态词表 | 任意写路由 ack 带 `state:'approved'` 即成正向证据，含 `allow=false`、串目标、无回读场景；终态词表是全系统写成功真源，不能为单字段开全局口 |
| 从强负标志词干移除 `revoked` | 行内真吊销（设备/账号被吊销）将不再被拒，`hasRevokedRow` 等多处防线同时失效；撤销生效与被吊销同名正是要靠上下文区分，不能靠删词 |
| `pending` 集合键全局允许数字 | 其他回包 `pending` 数组被计数顶替时行数核对失效；且掩盖「数组缺失只剩计数」的残缺回包 |
| 嵌套 `ok:false` 全局不判拒绝 | 任意嵌套业务失败被洗白，信封拒绝判定整体失效 |

### 5.2 推荐：窄豁免 = 主工程确认契约 + 接 `judge*` 前置判定

豁免粒度固定为「编号 + 精确路径 + 精确值域 + 目标绑定 + 回读一致」，
其余同名字段、其他编号、其他阶段一律维持原判定：

- **FN100**：仅 `conditions[].ok`（布尔，`ok/met` 同现须一致、条件名
  唯一非空）豁免信封拒绝；`runtimeReady` 与全部条件满足与否必须一致，
  不一致报 `conflict` 而非 error/ready。建议同时把 p1a 的 `guardExempt`
  与语义入口 gate 收敛到同一判定，消除 §3 的双口径。
- **FD064**：仅 `allow=true` 且 `ack.state` 恰为 `'approved'`、
  `ack.req/allow` 与写入绑定、回读 `list` 不含目标 req、
  `stats.pending` 为非负整数且等于 `list` 行数时豁免两处碰撞。
  `allow=false` 的 `state` 值域（`denied`/`rejected`/其他）**未登记**，
  须主工程先定契约，在此之前 fail-closed，不得猜词。
- **FD086**：仅 `ack.revoked` 恰为 `true` 且 `removed=true`、
  `ack.id` 绑定写入目标、回读 `items` 不含目标 id 且行 id 唯一时豁免；
  回读行内 `revoked:true` 仍按真吊销拒绝。

### 5.3 备选：后端改名/改形态（若主工程愿改契约）

后端把 ack 业务字段改到不碰撞的名字（如 `state` 改终态词 `done` 并另设
`decision:'approved'`、`revoked` 改 `revokeApplied:true`、
`stats.pending` 改 `stats.pendingCount`、`conditions[].ok` 改 `met`），
则前端零豁免、共享词表不动。代价是后端改契约 + 字段登记（FD064/FD086
的期望字段本身就是 `state/revoked`，改名须同步改 1229 登记口径）。
二选一由主工程定；**不建议**「后端不改 + 前端全局放宽词表」的第三条路。

## 6. 落地顺序与验收（建议）

1. 主工程确认三条真实 ack/回读形态（含 FD064 `allow=false` 值域、
   FN100 `conditions` 项结构 `name/key` 与 `ok/met` 哪个为准），
   给出登录真实回包样本逐字段核对；样本未到前维持
   `pending-backend-contract`。
2. 中央接线：hub/写链在共享 gate 前先过 `judgeAckCollision`，
   `contractConfirmed` 由中央配置注入（见 §4 注意点 2）；
   FN100 双口径收敛（§3）。
3. 原反例复跑：§2 样本三条由误杀转正确业务结论；专项测试反例
   （串目标、`allow=false` 带 `approved`、计数≠行数、回读仍含目标、
   变体键、嵌套强拒绝、模拟标记）仍全 fail-closed；全量回归通过。
4. 真实写闭环（真实身份/归属、真实执行+回读）与正式签收不在本项内，
   仍归主工程/授权流程；本项完成只解除「合法回包被误杀」，
   不等于 FD064/FD086 写功能完成。

## 7. 三计数（分开，不混）

- 专项测试：`muse-ack-collision` 8/8（本次连跑相关三文件 18/18）——
  只证明隔离判定逻辑，不证明接线与真实回包。
- 业务接线：0/3 已接正式路径（判定层无人 import，§4）。
- 正式签收新增：0。FN100/FD064/FD086 维持未完成口径，
  待主工程契约确认 + 中央接线 + 真实回包逐条核对。
