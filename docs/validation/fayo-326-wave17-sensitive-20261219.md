# 326 波次17 C5b sensitive15 定性（2026-12-19 晚）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 只改 `V6_BO/public/nova/muse-p3a-role-gate.mjs` + 专项测试
> `V6_BO/test/muse-p3a-role-gate-wave17.test.mjs` + 本凭据。
> 未改中央文件（live-entry/hub/dispatch-truth/live.html）、未改
> p3a58 隔离仓、未推送/合并/部署，零新增费用。
> **转完整 0/15（326 仍 0/326），正式签收 453/1229 新增 0。**
> 身份/落库定性全部待中央/主工程裁决，敏感值不回显（本文与
> 代码结果只出现规范键名，不出现任何敏感值）。

## 实测发现（改前探针复现，改后复跑）

通用声明门此前只认精确键名，以下藏匿全部静默放行（改前探针
实测 ok:true），改后通用门全拒：

- 异角色变体键：`ROLE` / `rOlE` / `user_role` / `' role'` /
  `data.User_Role` / `SESSION.role`（包装键大小写变体）；
- 串项变体键：`Id` / `task-id` / `data.case_id`；
- Symbol 隐藏声明 `Symbol('role')`（改后不得满足门、一律拒）；
- 原型链继承的变体键声明。

敏感/身份键此前透传无登记：`token/password/authorization/
sessionId/userId` 等改后通用门登记规范键名
（`sensitiveKeysPresent`/`identityKeysPresent`，值永不进结果），
且结果恒带 `identityVerified:false` +
`identitySource:'self-asserted-role'|'unknown'`，自报不冒充
服务端会话验证。通用门对敏感/身份键只登记不拒绝（兼容既有
调用方 hub/p3a58 等）；任意键名深层嵌套藏声明在通用门仍不扫
（兼容 payload 数据面），由 C5b 严格门深扫拒绝（见下）。

## 本波交付（role-gate 内，现有调用方即时生效部分 + 定性层）

1. **声明键归一化同判**（通用门，hub/p3a58/idem/pool 等现有
   调用方即时生效）：键名去空白/小写/去 `-_`/空白分隔后匹配
   id/role/包装/敏感/身份类别；含原型链、非枚举键；访问器
   声明 fail-closed 且永不触发 getter；枚举抛错（Proxy）拒绝。
2. **C5b 定性表** `C5B_CLASSIFICATION` / `classifyC5bSensitive`：
   15 条逐条登记组别/字段证据/身份范围/落库形态/敏感处理/
   待裁决项。编号集与 p3a58 `P3A58_SENSITIVE15_IDS`、字段与
   `P3A58_FIELD` 由专项测试逐条对账防漂移（role-gate 被 p3a58
   import，不能反向 import，故双写+测试对账）。
3. **C5b 严格门** `sensitive15Gate(id, opts)`：通用门之上深扫
   opts 全部嵌套（任意键名/数组、描述符读取、有界防环）；
   任一敏感键、任一自报身份键、深层异角色/串项/访问器/
   隐藏声明一律 fail-closed 零调用；结果只含键名与定性。
   **尚未被 p3a58/hub 调用**（文件边界外），待中央集成采纳；
   在此之前严格门证据只到本专项测试，不冒充正式入口已接。

## 15 条定性（身份/落库，全部 pending 待裁决）

共同待裁决：`server-session-identity-source`（服务端 session
如何绑定 actor/owner）、`backend-persistence-contract`（落库
载体/保留/加密/审计）、`real-write-authorization`（真实写授权）。
现有落库形态均为隔离内存仓，重启即失，不预设后端语义。

| 编号 | 组 | 字段 | 身份范围（现隔离实现） | 落库形态 | 组别待裁决 |
|---|---|---|---|---|---|
| FN078/FN082/FN083 | research 采集 | captured | actor 作用域（自报） | 内存 actor 桶，ack 只带摘要 | 采集记录保留范围 |
| FN077 | research 封存 | sealed | actor 作用域（自报） | 内存 actor 桶，封存不可改 | 封存不可变/保留 |
| FD054/FD055/FD056/FD058 | 改锁 | ok/role/unchanged/purpose | 仅锁主（自报绑定） | 内存只存摘要 | 锁主绑定真源、找回策略 |
| FD088/FD089 | 授权码 | role/expMin | 签发=核销同 actor（自报） | 内存摘要、一次性、过期拒 | 签发权限、投递通道 |
| FD264–FD268 | 配置 | revision/writable/investmentAssistant/cfgSet/cfgRange | **任意 actor，未决** | 内存 revision CAS | 配置写者身份范围、内键契约 |

如实缺口：配置组隔离仓只验 actor 非空、无 owner 校验，与改锁
组 owner-only 口径不一致——定性标 `any-actor-unresolved`，
不冒充已定；修复在 p3a58/后端契约侧，超出本路文件边界，
列入裁决问题（下）。

## 本地执行证据（单列，不计转完整）

- p3a58 既有隔离闭环本波复跑：sensitive15 逐条 ok、封存不可
  改/串 actor/改锁错主/授权码过期重放/配置 CAS 越界只读、
  外部 8 恒 pending（`muse-p3a58-sensitive-isolated.test.mjs`
  9/9）。隔离 ok ≠ 身份已验证/已落库/真实写。
- 本专项 `muse-p3a-role-gate-wave17.test.mjs` 5/5：定性对账、
  变体键同判、敏感键不回显（含访问器不触发）、严格门 15 条
  正例+深层反例、通用门兼容（ignoreRole/汇总串项/null）。
- 消费方回归（role-gate 相关 14 文件：p3a58/write-classify/
  write-closeout/p3a77/idem/pool/p3a19/p3a50/p3a69×2/write-hub/
  hub-p2b/hub-shape/本专项）：**125/125 pass，fail/cancelled 0**。
  batch94 单跑 14/14（与他路并行落地同跑时曾一文件失败，
  单跑复绿，未归因于本改动）。全量回归由中央攒批统一跑，
  本路未跑全量、未推送。

## 剩余与阻断（15/15 未转完整）

真阻断（开发侧不可自产，待裁决/真值）：

1. 身份真源：服务端 session 如何绑定 actor/锁主/签发者；
   自报 role/actor 在裁决前恒 `identityVerified:false`。
2. 落库定性：后端载体、保留期、加密、审计、封存不可变
   是否落库强制——15 条共同未决。
3. 配置写者身份范围（任意 actor vs owner-only）+ 内键契约。
4. 改锁锁主绑定真源与找回策略；授权码签发权限与投递通道
   （投递若依赖真实通道，按敏感降档规则可能移外部重算）。
5. 真实写授权实调（另计验收，不卡定性登记）。

中央集成需求（本路边界外，只提需求不直改）：

- p3a58 `runSensitive15Isolated` / hub 敏感入口采纳
  `sensitive15Gate` 替代裸 `p3aRoleGate`，使深扫与定性进
  正式单链；采纳后复跑原反例（深层藏声明/敏感键骑载）。
- 配置仓 owner 校验按裁决结果补齐（p3a58 文件归属路执行）。

下一步：中央对上列 1–4 裁决后，本路按裁决更新定性表
pending 项并复跑专项；裁决前 15 条维持隔离+pending，
不申请转完整/交付。
