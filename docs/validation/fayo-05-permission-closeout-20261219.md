# 05 权限组闭环（2026-12-19 22:55，#1149 本地源，未推送/未合并/未部署）

绑定编号：B2-P2B51 权限契约 51 + C4-P2B7 预认证 7 = **58 号**
（326 内）；FN091 不在 326 台账内，单列。机制：
`fayo-326-closeout-mechanism-20261219.md`。不换任务，组装已有
局部成果补最后缺失环节。

## 本批组装（断点→接通）

断点：入口组装层 `dispatchP2bEntry/buildP2bEntryPayload`
（身份只认宿主会话、route/method/action 只取真源）此前
**零生产调用**，hub 直喂原始载荷、正式入口整表喂逐条契约
恒 missing/rejected，局部成果未转化。

接通三处（最小改动）：
1. `muse-integration-hub.mjs`：`opts.p2bSession` 宿主会话供给
   且编号在入口表内时走 `dispatchP2bEntry` 组装派发；无宿主
   会话保持原始派发 fail-closed，不以载荷自报身份组装。
2. `muse-live-entry.mjs`：mount 新增 `getSessionAuthenticated`，
   dispatchLive 供给 `opts.p2bSession`——role 只认服务端
   sessionRole，authenticated 只认宿主严格 true（provider 或
   ctx.authenticated），不由 role 推断、不收载荷自报。
3. `muse-live.html` / `muse-candidate.html`：
   `getSessionAuthenticated: () => sessionRole==='edit' ? true : null`
   （edit 须登录认证后由 /api/state 下发；view 可能匿名不推断）。

## 正式入口实跑证据（mount 派发，非直调组装层）

| 会话 | partial | missing | rejected |
|---|---:|---:|---:|
| edit + authenticated | **29** | 29 | 0 |
| view + authenticated | 3 | 29 | 26 |
| view/unknown 无 authenticated | 0 | 58 | 0 |

载荷自报 `role/sessionRole/authenticated=edit/true` 在 view
会话下仍 rejected，strippedKeys 登记。永久回归
`V6_BO/test/muse-05-permission-closeout.test.mjs` 5 项；
关联 p2b69/hub-p2b/entry-backend/server-p2b-entry 合跑
44/44、live-entry/05 角色合跑 12/12 pass。

## 逐号最后一步（真正完整 0，差最后一步 58）

### route 29（edit 会话已 partial，差真实后端验证）
RT073 RT016 RT003 RT019 RT049 RT105 RT088 RT072 RT081
RT082 RT017 RT018 RT078 RT079 RT091 RT092 RT005 RT009
RT029 RT032 RT033 RT035 RT053 RT054 RT055 RT056 RT097
RT098 RT102
- 已闭环：权限真源登记、入口组装、宿主会话供给、正式入口
  派发、view/unknown 拒绝证据。
- 最后一步（外部）：真实登录会话（edit/view）下逐路由真实
  回包 + 服务端真实身份校验回执；无此证据最高 partial，
  不转完整、不签收。

### special-route 2 + action 11 + custom 3（missing 业务字段）
RT077（code/source/observedAt）、RT103（channelId/
channelKind/confirm/idempotencyKey）、FN051（path）、
FN052/FN054（confirm）、FN056（req/decision/confirm）、
FN057（deviceId/confirm）、FN058（targetRole）、
FN059（purpose/ticket）、FN060（purpose/targetRole/ticket）、
FN061（masked）、FN062（revision/cfg）、FN064（path/hash）、
C14（steps）、C34（path）、C35（requests）
- 最后一步：step-up ticket/confirm 须服务端真实身份签发
  （外部）；业务字段真实值须真实回包/真实操作供给，
  本地不造票、不造 confirm。

### evidence 6（missing 证据字段）
SYS11（backgroundRunning/lastScanAt）、SYS25
（editSession/viewSession）、SYS26（deviceA/deviceB/
decision）、SYS27（deviceId/actorRole）、REPORT09（checks）、
STATE07（injectedState/role/route/method/denied/
leakedFields/trace）
- 最后一步：真实双会话/双设备/四域实操证据（外部实操）；
  本地合成证据不冒充。

### preauth 7（前端恒阻断，后端承接已备）
FN068 FN069 FN070 FN071 FN073 FN074 FN075
- 已闭环：入口组装形状、前端 fail-closed 阻断、服务端
  preauth 窄入口承接（server-p2b-entry 专项覆盖）。
- 最后一步（外部）：真实预认证流程（本人身份/OTP/票据）
  + 主工程定版 roles 真值；不擅自开预认证入口。

### FN091（不在 326，单列）
- 已闭环：extractFN091 判定、riskCenterView 视图、
  `/api/research/risk-center` edit-only 权限真源登记
  （view/unknown 拒绝、edit 放行已回归锁定）。
- 最后一步（外部）：真实登录 edit 会话下 risk-center
  真实回包（day/riskLevel/evidenceCount）；当前正式入口
  空载荷 missing 如实。

## 口径

真正完整 **0**；差最后一步 **58**（+FN091 单列）；外部限制
统一为真实身份/真实回包/真实票据/实操证据，不阻塞其他组。
326 还剩 **326 项**，转完整 0，签收 453/1229 新增 0，
不虚报。未验：真实登录会话、服务端定版白名单、真机、盘中。
