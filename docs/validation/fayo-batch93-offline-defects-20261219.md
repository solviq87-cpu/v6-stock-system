# batch93 本地攒批统一收口（2026-12-19 晚）

基线远端 head `19c76da75e9e831f6fc0fadd7afb67b0181374c5`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168，正式签收 453/1229）。本地攒 12 组离线缺陷
统一测试审查、单次推送，禁止小批；未扩 research、
未扩指标。对象为 batch88–92 未覆盖的服务端层
（auth/permission/preauth/write/recon/atomic-claim/
handler）红队探针实证缺陷，原反例复跑留永久回归
（muse-batch93-offline-defects）。不自报转完整、不改分布。

## 本批 12 组（7 服务端模块 + 专项测试 + 本凭据）

1. auth 配置域：maxTtlMs 可配 1e15 使会话近乎永不
   过期（实测存活 31688 年）、maxIssued* 天文值、
   now 非函数构造期放行签发期误报 store 篡改 →
   12 小时硬上限、容量上限、now 须函数。
2. auth null：createServerAuth(null)/createSession(null)
   解构 TypeError 掩盖 fail-closed → 明确错误。
3. permission null：createBackendPermission/
   createWhitelistTruth(null) TypeError →
   明确错误；backendAcceptanceReport(null) 降空报告
   如实 not-configured。
4. stepUp 账本：maxTtlMs=1e15 票据近乎永不过期、
   maxEntries 天文 → 钳 1 小时/百万（与 preauth
   同口径）；consume(null) 抛错 → step-up-denied。
5. preauth：createPreauthGate(null) 抛错 → 降空配置
   （{} 本就合法）；now 非函数放行 → 构造期拒绝；
   issueTicket/attempt(null) 抛错 → invalid-binding/
   403 拒绝不抛。
6. write 假 store：store={}/字符串照单全收且
   durability 误报 'store' 冒充持久化 → 构造期
   须实现 get/set/delete 明确拒绝；now 须函数；
   createWriteExecutor(null) 降空配置 memory-only。
7. write execute(null) 解构抛错 → 401 unauthenticated
   不执行；maxEntries 天文钳百万容量门不失效。
8. recon：createReconReadHandlers(null) TypeError →
   明确须注入导出错误；ledgerOpts 非对象照单
   全收透传 → 构造期拒绝。
9. atomic-claim：createAtomicClaimStore(null)
   TypeError → dir 必填明确错误；now 须函数；
   prune(null) 读 retentionMs 抛错 → 降默认；
   retentionMs 天文使墓碑永不回收 → 钳 7 天。
10. handler：createServerHandler(null) TypeError →
    明确 auth 错误；readHandlers/writeHandlers
    非普通对象照单全收请求期才 501 掩盖配错、
    logger 非函数静默 → 构造期拒绝。
11. backendPermission 方法层：authorize/issueStepUp
    (null) 解构抛错 → 拒绝不抛。
12. stepUp issue(binding, null) opts 解构抛错 →
    invalid-binding 不抛。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 12/12；受影响模块复跑
  83/83（含本批 12）；本地全量 2457 pass / 2458，
  fail 0、cancelled 0、skipped 1（LIVE 小量公开请求，
  离线跳过）。fail/cancelled 为 0 才推送。
- 功能完成：本批为离线缺陷整改，不自报新增完成数，
  1229 分布不变（453+362+390+24）。
- 正式签收：453/1229，新增 0；未合并、未部署、
  不签收、不申请交付。

## API 小审查

整批单次 gpt-5.6-sol 小审查调用返回 HTTP 400，
按控额度规矩未重试；消耗未取得 usage 回包，
不冒充已审查。残余风险登记：skipped 1 仍为
未验证盲区；配置上限为本层口径（auth 12 小时/
stepUp 1 小时/容量百万），主工程集成若需更长
会话须走正式评审改硬上限，不得靠配置放大；
null/畸形入参降级只覆盖本批探针面，getter
抛错/Proxy 等异常面未全覆盖。以上如实登记，
不冒充已闭环。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中实收、
飞书实发、真实写闭环、CI 终态均未验，待主工程集成
审查与统一回归。
