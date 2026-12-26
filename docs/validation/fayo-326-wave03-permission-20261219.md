# 326 wave03 权限白名单真值 B2 前半（2026-12-19，本地未推送）

范围：B2 P2-B51 权限契约前半，owner 仅
`V6_BO/server/muse-server-permission.mjs` + 自己专项测试 + 本凭据。
未改中央文件（entry/hub/dispatch-truth/live.html）、未改 guard/
preauth（04 路）、未推送、未合并、未部署、零新增费用、不签收。
口径：守卫/契约过 ≠ 后端放行；不自扩 edit（view 上限仅 M 三条
GET）；转完整 0，候选仅供中央/主工程裁决。

## 逐条核对（实测，非编号映射）

51 编号 / 63 条目逐条跑后端 authorize 矩阵（新增专项测试）：
定版全拒绝表下 edit 逐条 forbidden；view 仅 maxRoles 含 view
的 M 条目可达、其余 forbidden；edit 对非 step-up 条目放行；
12 条 step-up（C14/FN051/052/054/056/057/058/059/060/061/
062/064）无票 step-up-required → 签票（purpose 与真值逐条
一致）→ 单次放行 → 重放拒绝。checked=63、stepUpChecked=12。

## 本波真缺陷与修复（原反例探针先复现后修）

1. **伪造白名单真值扩权**：`createBackendPermission` 此前鸭子
   类型接受任意 `{lookup,version,fingerprint}` 对象，伪造
   lookup 恒给 `roles:['view','edit'],stepUp:false` 可让 view
   放行 edit-only 的 POST /api/config，绕过「只能收窄」。
   修：WeakSet 品牌，只认本模块 `createWhitelistTruth` 产物
   或 `{entries,version}` 定版表；伪造构造期抛错。
2. **伪造 step-up 账本**：任意 `{issue,consume}` 对象 consume
   恒 ok 可任意票放行 FN057。修：同品牌校验，只认本模块
   `createStepUpLedger`（自定义持久化走其 store 注入）。
3. **承接报告自报骗过**：`backendAcceptanceReport` 对假门面
   describe（entryCount 0、指纹非 hex、mode 任意串）曾报
   `structureReady:true`。修：未品牌门面列
   `backend-permission-unbranded` 不采信；定版须 entryCount=63
   + 指纹 64hex + version 非空，否则
   `whitelist-describe-inconsistent`；账本/preauth mode 未知
   分列缺口。
4. **账本故障面**：NaN 时钟 consume 曾烧票（写后验读失败）；
   毒化记录 `then` 访问器抛错外抛 authorize；绑定 getter
   翻转可产生未校验记录。修：时钟非有限恒拒绝不烧票
   （issue 报 `clock-unavailable`→503）、readRecord 全程
   try、绑定单次快照后校验与落账同副本；authorize/issueStepUp
   入参访问器抛错恒 403 `invalid-request` 不外抛。

注意：品牌校验要求集成方与本模块同实例；跨模块副本构造的
真值/账本/门面会被拒绝（fail-closed），中央集成时留意。

## 证据

- 专项 `muse-server-permission.test.mjs` 14/14（原 11 + wave03
  新增 3：品牌拒绝、63 条目逐条矩阵、账本故障面）。
- 关联 75/75：server-permission + server-preauth +
  server-p2b-entry + p2b-entry-backend + batch93 +
  p2b-permission-guard + batch70，fail/cancelled 0。
  （首跑曾因 04 路并发改 entry 测试出现 1 红，复跑全绿，
  非本路改动引入。）
- 未跑全量（中央攒批门禁统一跑）；未推送。

## 候选 / 剩余 / 阻断

- 候选：无转完整候选。51 条后端真值结构与 step-up 绑定已
  逐条实测，但定版白名单真实 roles 仍须主工程注入（本模块
  只给全拒绝骨架，不自生成放行表、不扩 edit）。
- 剩余：真实会话真源/定版 roles/持久化账本生产部署、真实
  handler 写闭环、登录真实回包逐卡、真机/盘中/飞书实发，
  均未验；RT095 与阻断 18 恒拒绝不变，待裁决。
- 阻断：真值型——B2 白名单定版 roles 属主工程真值，开发侧
  不可自产；acceptance 恒 not-formally-accepted，正式签收
  453/1229 新增 0，326 转完整 0、剩余 326。
