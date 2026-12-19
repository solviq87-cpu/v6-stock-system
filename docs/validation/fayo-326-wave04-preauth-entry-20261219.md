# 326 wave04 权限/预认证承接 B2后半+C4（2026-12-19，本地未推送）

范围：路04，owner `V6_BO/server/muse-server-preauth.mjs`、
`V6_BO/server/muse-server-p2b-entry.mjs` 及对应专项测试。
未改中央文件、未推送、未合并、未部署、零新增费用、不签收。
转完整 0，326 还剩 326，正式签收 453/1229 新增 0。

## 承接闭环（隔离账号实测）

- C4 预认证 7（FN068/069/070/071/073/074/075）：窄入口精确
  (id,route,method,purpose) 绑定，RT095/T/A/51/未知恒拒绝；
  登录类成功经 accountResolver 核定账户后由服务端 session
  真源签发，token 不带角色、账户为空清单 fail-closed；
  FN073 防枚举同形 202+decoy 票，FN074 forgot 验码成功签
  FN075 reset 票，FN074/FN075 成功不签会话。
- B2 契约承接：authenticate（Bearer+服务端会话）→
  backendPermission.authorize（白名单+step-up 单次消费）→
  handler → 写后会话复核（吊销/降级/换账户结果不透传）；
  (method,route) 碰撞组恒 501 ambiguous-route-mapping，
  不按路由猜 id 绕 step-up；无路由条目只走可信 dispatch。
- step-up 签票须注入 proof verifier，未注入恒 501，
  不凭已登录会话直接签票；错路由不调 verifier 不烧 proof。

## 本波原反例与修复

1. **单 client 洪泛烧全局配额**：旧限速全局桶先递增，
   单 clientKey 超 per-client 后每次拒绝仍烧全局配额，
   一人洪泛锁死全体。修：两阶段限速，先只读核两桶、
   任一满拒绝且两桶都不计数，再逐桶 CAS 递增复核上限。
2. **gate 回包夹带/翻转**：预认证回包缺 allow/purpose、
   夹带 token/session 未知键、ok 与 allow/status 不一致、
   purpose 与请求不符、getter 翻转，此前可能忽略字段签
   会话。修：单次快照+严格键白名单+形状对账，整包无效
   503 preauth-invalid-result，不交 token。
3. **签发对不上**：createSession 回包主体/角色与 gate
   校验结果不一致时不交 token；accountResolver 自报
   subject/role 与 gate 不符整包拒绝。

## 证据

- 专项 34/34：`muse-server-preauth` +
  `muse-server-p2b-entry` + `muse-p2b-entry-backend`，
  fail/cancelled/skipped 0（2026-12-19 本地复跑）。
  首跑曾见 1 红（旧测试期望 token 夹带被忽略），已按
  收紧口径更新测试并复跑全绿，非放宽标准。
- 未跑全量（中央攒批门禁统一跑）；未推送，待统一代理
  串行攒批推送 #1149。

## 剩余 / 阻断（如实）

- 真值型：定版白名单 roles、真实 OTP/短信通道、真实
  handler、持久化共享 store 生产部署、正式入口集成，
  均归主工程/本人授权，开发侧不可自产冒充。
- 未验：登录真实回包逐卡、真实写闭环、真机双端、
  自然盘中、飞书实发、全量回归与 CI 终态。
- acceptance 恒 not-formally-accepted；隔离承接通过
  不等于生产签收，RT095 恒拒绝待裁决。
