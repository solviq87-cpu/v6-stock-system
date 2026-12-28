# batch94 本地攒批统一收口（2026-12-19 晚）

基线远端 head `20e76e24f2ebaead6b483861feeb8a4e5e30fd0f`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168，正式签收 453/1229）。本地攒 14 组离线缺陷
统一测试审查、单次推送，禁止小批；未扩 research、
未扩指标。对象为 batch88–93 未覆盖的核心链/隔离执行/
审计层（core-order/freshness/radar/closure3/5/64 裁决/
板块指数取数/role-gate/backoff/p3bc 组装/语义审计/
会话门/前端写）红队探针实证缺陷，原反例复跑留永久
回归（muse-batch94-offline-defects）。推送前远端已由并行线推进至
bdd59ad，本批在其上单次推送 17 文件（14 模块+
mod0912 依赖+专项测试+本凭据；closure3 已合并
bdd59ad 的 throwIfAborted 不回退，其余文件远端
与基线一致无覆盖；并行线其余本地文件不纳入本批，
待其统一收口）。不自报转完整、不改分布。

## 本批 14 组（14 模块 + 专项测试 + 本凭据）

1. core-order：derivePaperOrder(null) 解构 TypeError
   掩盖 invalid → 降空如实 invalid、order null。
2. core-freshness：classify/produce(null) TypeError →
   降空 undecided，gated 不放行。
3. radar-offline：computeRadarOffline(null) TypeError
   → 降空 invalid。
4. closure3 隔离写：createIsolatedWriteLoop(null)/
   execute(null) TypeError → 降空 missing/needs-confirm
   不假执行；timeout/ttl 此前钳 24.8 天、maxRecords
   1e15 记录近乎无限堆积 → 钳 120 秒/24 小时/十万。
5. closure5 候选链：createCandidateChain(null) 读
   .fetchers TypeError、run(null) 解构抛错 → 降空
   missing/rejected；fetchers 非对象降空、timeoutMs
   天文值钳 60 秒防 setTimeout 溢出误报。
6. 64 裁决：summarizeAdjudication64(null) TypeError、
   payloadByRoute 字符串使可达数 64 误降 19 → 非普通
   对象降空，可达 64 恒 partial、signoffDelta 0。
7. 板块/指数取数：fetchSinaIndustryBoards/
   fetchSinaIndexes(null) 解构 TypeError → missing。
8. role-gate：checkP3aClaims(null) TypeError 掩盖
   fail-closed → 明确拒绝 role unknown。
9. backoff：null TypeError；failures 小数、base/cap
   1e15 使重试近乎永不到期、未来 lastFailureAt 照单
   produced → failures 须非负整数、cap 域上限 1 小时、
   未来失败时点不产冷却结论。
10. p3bc 组装：assembleP3CEvidence(null)/options=null
    TypeError 掩盖不送审 → fail-closed 不送审不抛。
11. 语义审计：audit1229(null) TypeError、字符串清单
    逐字迭代抛错、畸形条目读 .file 抛错、signedCount
    字符串强转/1e9 循环堆积、分布统计把字符串字符当
    绑定计数 → 非数组降空、畸形条目计 invalidEntries
    不冒充条目、signedCount 须 0..5000 整数否则回退
    453 登记口径、probeIndistinguishable 畸形返 []。
12. 会话门：executorSessionGate(null) TypeError、
    authority 抛错直通、弱 ok('yes') 直通 → 全部
    fail-closed，仅严格 ok:true 通过。
13. 前端写：executeWrite(null) TypeError 掩盖
    disabled → disabled 不抛；timeoutMs 钳 120 秒。
14. snapshot：snapshotExpanded(value,null) TypeError、
    展开上限天文值使预算形同虚设 → opts 降默认、上限
    钳 maxNodes 十万/maxChars 4MiB/maxDepth 128。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 14/14；冻结快照本地
  全量 3004 pass / 3005，fail 0、cancelled 0、
  skipped 1（LIVE 小量公开请求，离线跳过）。
  fail/cancelled 为 0 才推送。
- 功能完成：本批为离线缺陷整改，不自报新增完成数，
  1229 分布不变（453+362+390+24）。
- 正式签收：453/1229，新增 0；未合并、未部署、
  不签收、不申请交付。

## API 小审查

整批单次 gpt-5.6-sol 小审查，消耗 332 tokens
（prompt 167 + completion 165），结论：总体收紧、
无明显安全放宽；主要风险误杀合法调用/时钟偏差/
超时钳制兼容回归，需确认 453 回退不构成绕过。
登记：signedCount 回退仅审计展示的台账常数，
不产生签收/放行效力；配置上限为本层口径，主工程
集成若需更长超时须正式评审；null/畸形降级只覆盖
本批探针面，getter 抛错/Proxy 等异常面未全覆盖；
skipped 1 仍为未验证盲区。以上如实登记。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中实收、
飞书实发、真实写闭环、CI 终态均未验，待主工程集成
审查与统一回归。
