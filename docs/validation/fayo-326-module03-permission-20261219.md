# 326 模块03：B2 权限白名单真值（2026-12-19）

> 范围：协调波次表路03，owner `V6_BO/server/muse-server-permission.mjs`，
> B2 51 前半共同依赖；成果只落 #1149 本地源，未推送、未合并、
> 未部署、不签收，零新增费用。转完整 **0**，326 还剩 **326**，
> 正式签收 453/1229 新增 0。

## 本轮实证缺陷与修复

原反例：`createBackendPermission` 只检查注入对象有
`authenticate` 函数。伪造 auth 自报
`{ok:true, session:{sub:'attacker', sid:'sid1', role:'edit'}}`，
配合仅放行 RT073 的定版表，`authorize(RT073)` 返回
`allow:true/status:200`。这与模块口径“身份只认
createServerAuth 服务端会话真源”冲突：白名单/账本/门面已有
品牌校验，身份真源本身却可鸭子类型伪造。

修复：

- `V6_BO/server/muse-server-auth.mjs`：`createServerAuth`
  产物冻结并登记 WeakSet 品牌，新增导出
  `isServerAuthInstance(value)`。
- `V6_BO/server/muse-server-permission.mjs`：构造期强制
  `isServerAuthInstance(auth)`，伪造 `authenticate` 直接抛错；
  合法服务端会话判定不变。
- `V6_BO/test/muse-server-permission.test.mjs`：新增永久回归
  “wave03 身份真源品牌：伪造 authenticate 自报 edit 构造期拒绝”，
  并验证合法 auth 对 RT073 仍按真实 edit 会话放行。

原反例复跑：修复后构造期
`REJECTED ... 伪造 authenticate 拒绝`，不再进入 authorize。

## 已有成果复核（不重复开发）

- 51 编号 / 63 白名单条目 / step-up 12，逐条路由、方法、
  角色上限来自 `P2B51_TRUTH_SPECS`；定版表只能收窄，
  扩权、串路由、RT095/阻断编号、step-up 降级整表无效。
- 未注入定版白名单恒 501；全拒绝模板 edit 亦 forbidden，
  守卫通过不等于后端放行。
- 63 条目 view/edit/step-up 矩阵、伪造真值/账本/门面、
  账本故障面已有 wave03 专项覆盖，本轮只补身份真源品牌缺口。

## 验证

- `muse-server-permission` + `muse-server-p2b-entry` +
  `muse-p2b-entry-backend` + `muse-batch93-offline-defects`：
  **50/50 pass，fail/cancelled 0**。
- `muse-server-preauth` + `muse-batch70-permission` +
  `muse-p2b-permission-guard` + `muse-p2b-route`：
  **38/38 pass，fail/cancelled 0**。
- `muse-server-auth`：**18/18 pass，fail/cancelled 0**。
- 未跑全量：并行组同目录改动中，待中央攒批统一全量+CI；
  本轮不推送。

## 仍缺（不虚报转完整）

- 主工程定版白名单 roles 真值未注入：本模块不自动生成放行表，
  未定版恒拒绝。63 条目逐条填 roles 须治理/主工程裁决。
- 真实身份真源、持久化 step-up store、真实 handler 写闭环、
  登录真实回包、真机/盘中/飞书实发未验。
- 因此 B2 51 本轮转完整 0；共同底层身份伪造面已关闭，
  待定版真值与中央裁决后逐编号复跑。
