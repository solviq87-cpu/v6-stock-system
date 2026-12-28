# 326 wave07（07 路）P3-A 写执行回读 B5 19 项（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 只改 `V6_BO/public/nova/muse-p3a69-local-backend.mjs`（owner）+
> `V6_BO/test/muse-p3a69-local-backend.test.mjs`（自己专项）+ 本凭据；
> 未改中央文件（live-entry/hub/dispatch-truth/live.html）、未推送、
> 未合并、未部署、零真实 POST、零新增费用、不签收、不申请交付。
> B5 19 = lock4（FD064/FD065/FD085/FD086）+ query15（FN055、
> FD059–FD063、FN086、FN087、FD093–FD095、FN093、FN108、FN101、
> FN105），编号源自中央台账 B5-P3A19 节。
> **隔离不计真实**：全部 `proof:'isolated'`、`countsAsReal:false`、
> `realPost:false`、`signoffDelta:0`；本路转完整 **0/19**，
> 326 剩余 326、正式签收 453/1229 新增 0，均不变。

## 本波实测发现并修复的缺陷（原反例复跑在专项 W07-2/3/4）

1. **query15 正文校验缺失**：`FN093 {factorIds:'f1'}` 直接抛
   `TypeError` 崩溃（非 fail-closed）；`FN086 {}`/`{code:''}`、
   `FN101 {}`/`{modelId:123}`、`FN093 {factorIds:[123],day:123}`、
   重复 factorIds、假日期 `2026-13-99` 均报 ok 并造值
   （未知板块/probeOk:true）；未知代码 `FN087 999999` 报
   readback-mismatch 却已 apply+占幂等账本。
   修：正文字段与契约全等（缺失/未知拒绝）；code 须 6 位数字、
   factorIds 须非空唯一字符串数组（≤64）、day 须真实日期、
   modelId 须非空；隔离种子未知代码/模型 `not-found`、
   pending 清空后行字段（FD059–FD061）`missing`，
   全部零落库、零占键、同键可重试。
2. **lock 结论语义错误**：`FD064 {allow:false}` 的 ack 报
   `approved:true`、fieldValue true（拒绝冒充批准）；已处理后
   反结论重提报 `not-found`。修：`approved=allow`；
   反结论 `conflict` 零落库；同结论重提 no-op 回原名。
3. **pending-list 独立回读回放旧快照**：执行后状态已变，
   `readback(FN055/FD059)` 仍报执行时 3 条/r1 冒充现值。
   修：pending-list 回读现取当前状态再核字段绑定；
   清空后 FD059 回读如实 mismatch 不假 ok。

## B5 19 逐条本地写+回读+账号隔离（W07-1 实跑登记）

顺序执行 lock4→query15（pending 值已反映 r1/r2 处理后剩 r3）；
每条：A 账号 execute ok/applyCount=1 → 独立 readback
`readback-ok` → B 账号未执行回读 `readback-missing`、
指定 `ownerAccountId=A` 串读 `forbidden`、view 账号 execute
`forbidden`；随后 B 独立执行同 19 条各自 apply（同缺省键
不串账），A/B applyTotal 各 19、view 0。

| 编号 | route | field | 执行 state | fieldValue | 独立回读 | 跨账号串读 |
|---|---|---|---|---|---|---|
| FD064 | /api/lock/pending-approve | approved | done | true | readback-ok | forbidden |
| FD065 | /api/lock/pending-approve | name | done | "dev-b" | readback-ok | forbidden |
| FD085 | /api/lock/devices | prunedIds | done | ["d-old"] | readback-ok | forbidden |
| FD086 | /api/lock/revoke | removed | done | true | readback-ok | forbidden |
| FN055 | /api/lock/pending-list | stats.pending | isolated-query-ok | 1 | readback-ok | forbidden |
| FD059 | /api/lock/pending-list | list[].req | isolated-query-ok | "r3" | readback-ok | forbidden |
| FD060 | /api/lock/pending-list | list[].name | isolated-query-ok | "dev-c" | readback-ok | forbidden |
| FD061 | /api/lock/pending-list | list[].ts | isolated-query-ok | 1766100120000 | readback-ok | forbidden |
| FD062 | /api/lock/pending-list | stats.pending | isolated-query-ok | 1 | readback-ok | forbidden |
| FD063 | /api/lock/pending-list | recent[].req | isolated-query-ok | "r2" | readback-ok | forbidden |
| FN086 | /api/research/public-context | publicContext.sector | isolated-query-ok | "银行" | readback-ok | forbidden |
| FN087 | /api/research/linked-intelligence | linkedIntelligence[].code | isolated-query-ok | "601398" | readback-ok | forbidden |
| FD093 | /api/research/evidence-workbench | ok | isolated-query-ok | true | readback-ok | forbidden |
| FD094 | /api/research/evidence-workbench | result | isolated-query-ok | {"templates":[{"id":"t1"}]} | readback-ok | forbidden |
| FD095 | /api/research/evidence-workbench | result.templates | isolated-query-ok | [{"id":"t1"}] | readback-ok | forbidden |
| FN093 | /api/research/public-factors | factors[].id | isolated-query-ok | "f1" | readback-ok | forbidden |
| FN108 | /api/research/disk-scan | scannedFiles | isolated-query-ok | 8 | readback-ok | forbidden |
| FN101 | /api/research/learning-runtime | probeOk | isolated-query-ok | true | readback-ok | forbidden |
| FN105 | /api/research/cache-scan | scannedEntries | isolated-query-ok | 3 | readback-ok | forbidden |

## 测试（本机实跑，非抄台账）

- 自己专项 `node --test V6_BO/test/muse-p3a69-local-backend.test.mjs`：
  **10/10 pass**（原 G1–G6 + 新增 W07-1 逐条隔离、W07-2 正文
  严格校验 14 反例+同键重试、W07-3 lock 结论语义、W07-4
  pending 现取回读/missing），fail/cancelled/skipped 0。
  首跑曾因并行路（17 路 role-gate）编辑中途
  `claimDescriptors is not defined` 失败，非本路文件未直改，
  待其恢复后复跑全绿——如实登记，不冒充一次通过。
- 关联 `muse-p3a-write-hub` + `muse-p3a69-entry-display` +
  `muse-p3a77-write-loop` + `muse-p3a-write-closeout`：**37/37 pass**。
- 全量回归/CI 由中央攒批串行执行，本路未跑全量、未推送。

## 剩余与阻断（19 条一条不转完整的理由）

- 真实后端契约未核：FD064 ack `state:'approved'`/回读
  `stats.pending`、FD086 ack `revoked` 碰撞形态仍待主工程
  契约确认（p3a19 登记），本地 ack 形态不冒充真实回包。
- query15 种子值（银行/601398/t1/因子 0.5/扫描 8/10、3/5/
  probeOk）为隔离种子，非真实 research 回包；未知代码/模型
  现如实 not-found，真实供数待登录回包注入（协调表下一波 2）。
- 正式入口 `muse-live.html` 未挂载本后端（中央串行文件，
  本路只提需求不直改）；登录真实回包逐卡、真实写实调、
  真机双端、自然盘中均未验，属验收型阻断另计。
- 账号隔离为宿主注入 ctx + 本地注册表口径，非服务端会话
  真源；真实身份/权限放行待 B2 白名单与 server 承接（03/04 路）。
