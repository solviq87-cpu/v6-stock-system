# batch92 本地攒批统一收口（2026-12-19 晚）

基线远端 head `8d86162edcb3006daeaef12a09535b298475f37c`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168，正式签收 453/1229）。本地攒 13 组离线缺陷
统一测试审查、单次推送，禁止小批；未扩 research、
未扩指标。对象为 batch88–91 未覆盖的接线/执行层模块
（派发缓存/入口挂载/p1b82 执行层/p3bc21 生产者/字段
路由/ledger26 供数/p2a52 供数/中央 hub/p2b 服务端入口）
红队探针实证缺陷，原反例复跑留永久回归
（muse-batch92-offline-defects）。不自报转完整、不改分布。

## 本批 13 组（9 模块 + 服务端入口 + 专项测试 + 本凭据）

1. 批量缓存键（dispatch-cache-d）：非字符串 id 经
   String(id) 与 '1'/'null'/'[object Object]' 撞键共享
   别的编号派发结果（串号）→ 非字符串不入缓存逐项派发，
   字符串同号仍去重共享（只读消费口径不变）。
2. 批量单项异常（dispatch-cache-d）：单项派发抛错整批
   崩、宿主 yieldFn 抛错丢已派发结果 → 单项降未判定、
   yield 失败计数续跑，stats 增 errors/yieldFailures。
3. 入口挂载（live-entry）：createLiveEntryMount(null/非
   对象) 解构抛错 → 降空配置，dispatchLive 本就
   fail-closed 不报正常。
4. p1b82 执行层：opts=null 读 .storage 抛错 →
   降空配置明示 memory-only；maxEntries 天文（1e15）与
   storageKey 超长（10 万字）照单全收 → 钳 50000/128。
5. p3bc21 生产者：produceP3bc21Evidence(null/options=
   null) 解构与读 .nowMs 抛错 → 降空归档如实 missing。
6. 字段路由形态（source-field-router）：routeField
   options=null 解构抛错、registry 非数组迭代抛错、
   healthySourceIds 传字符串被 Set 拆字符集静默全不
   健康 → 降默认注册表/空健康集走 pending 口径。
7. 探针健康（healthySourceIdsFromProbes）：空回包体、
   ok 字符串、simulated 回包、未知源 id 全部计
   healthy（东财空行式假健康）→ 只认注册表内源 +
   ok 严格 true + 判定真源无拒绝 + 非模拟。
8. 源保留/注册表自检：evaluateSourceRetention(null)、
   validateRegistry(非数组)、畸形源 cap 缺 scenarios
   数组均抛错 → 判不可用/报 invalid 不抛。
9. ledger26 报告：ledger26Report(null/c1/b1 非对象)
   解构与读编号抛错 → 降空供数如实 not-supplied。
10. p2a52 供数：produce/feed ctx=null 读 .now 抛错
    → 降空 ctx 如实 success=false。
11. cardGapCentral：ctx=null 深处读 .role 抛错 →
    降空 ctx，40 卡如实、signoffDelta 0。
12. p2b 服务端入口：createP2bServerEntry(null) 解构
    TypeError 掩盖缺 session 真源 → 统一走 auth 必
    注入明确错误，仍抛错 fail-closed 不放宽。
13. backend10 hub 后端：createP1bBackend10HubBackend
    (null) 深处读 .now 抛错 → 降空配置。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 13/13；受影响模块复跑
  304/304（含本批 13）；本地全量 2445 pass / 2446，
  fail 0、cancelled 0、skipped 1（LIVE 小量公开请求，
  离线跳过）。fail/cancelled 为 0 才推送。
- 功能完成：本批为离线缺陷整改，不自报新增完成数，
  1229 分布不变（453+362+390+24）。
- 正式签收：453/1229，新增 0；未合并、未部署、
  不签收、不申请交付。

## API 小审查

整批单次 gpt-5.6-sol 小审查，消耗 658 tokens
（prompt 308 + completion 350，completion 全为
reasoning），空返回，按规矩未重试。残余风险登记：
skipped 1 仍为未验证盲区；null/畸形入参降级只覆盖
本批探针面，getter 抛错/Proxy/循环引用等异常面未
全覆盖；批量共享结果对象仍为只读消费约定，消费方
改写仍会污染同号结果（既有测试断言共享身份，未改）；
探针健康收紧后宿主若以非 ok:true 形态回包将如实
pending，需主工程集成时核对真实探针形状。以上如实
登记，不冒充已闭环。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中实收、
飞书实发、真实写闭环、CI 终态均未验，待主工程集成
审查与统一回归。
