# 07 后台权限：承接入口三真源品牌化（2026-12-19）

> 范围：20 子代理分工 07（后台接口/权限/持久化/统一执行）。
> 成果只落 #1149 本地源，未推送、未合并、未部署、不签收，
> 零真实 POST、零新增费用。转完整 **0**，326 还剩 **326**，
> 正式签收 453/1229 新增 0。

## 实证缺陷（原反例）

`createP2bServerEntry` 此前只鸭子类型检查注入对象的方法：
view 角色真实会话 + 伪造 `backendPermission.authorize`
自报 `allow:true` 且 sub/sid/role 与会话对齐，即可绕过
定版白名单、角色上限与 step-up，执行 handler 返回 200；
伪造 `auth`（authenticate/createSession/revokeSession）
与伪造 `preauth.attempt` 同样被接受。模块03 已给
`createBackendPermission` 加身份真源品牌，但承接入口
这一层未同步，三真源仍可整体伪造。

## 修复

- `V6_BO/server/muse-server-permission.mjs`：导出
  `isBackendPermissionInstance`（GATE_BRAND）；
  `backendAcceptanceReport` 对 preauth 改品牌校验，
  伪造 describe 自报 handlers/mode 记
  `preauth-gate-unbranded`、`configured:false`。
- `V6_BO/server/muse-server-preauth.mjs`：新增
  PREAUTH_GATE_BRAND + `isPreauthGateInstance`，
  `createPreauthGate` 产物冻结并登记品牌。
- `V6_BO/server/muse-server-p2b-entry.mjs`：构造期强制
  `isServerAuthInstance(auth)`、注入的 backendPermission
  须品牌实例、preauth 须品牌实例，伪造一律抛错，
  handler 不进。未注入 permission 时仍同 auth 构造。
- 测试：`muse-server-p2b-entry.test.mjs` 两组旧 fake
  形状测试改构造期拒绝 + 真实门登录/RT095 三面恒拒；
  `muse-server-permission.test.mjs` 伪造 preauth 断言
  改 `preauth-gate-unbranded`。

原反例复跑：`REJECTED: p2b-entry: backendPermission
须为 createBackendPermission 实例（伪造 authorize 拒绝）`。

## 验证

server-p2b-entry + server-permission + server-preauth +
server-auth + p2b-entry-backend + batch92 + batch93：
**92/92 pass，fail/cancelled/skipped 0**。
未跑全量（并行组同目录改动，待中央攒批统一全量+CI）。

## 仍缺（不虚报转完整）

定版白名单 roles 真值、真实身份/OTP、持久化 store、
真实 handler 写闭环、正式入口集成、真机/盘中/飞书
未验；B2 51 + C4 7 本轮转完整 0，待中央裁决与
登录真实回包逐编号复跑。
