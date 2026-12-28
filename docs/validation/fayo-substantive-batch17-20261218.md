# 架构收敛第六轮凭据（2026-12-18）

基线 batch16 454/454（0364484），同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收。
两路红方独立复攻确认（不复用蓝方测试）+ 跨模块自查：本轮发现新致命/高风险，
干净轮次归零（仍 0），连续两轮独立无新致命/高未达成，须下一轮独立复攻确认。

## 红方发现与整改

### 判定/信封/脱敏/权限（8 类）
1. Unicode 同形字归一不完整：normalizeConfusableText 加 NFKC+去重音，
   𝐨𝐤/ⓞⓚ/ók/töken/pässword 信封拒绝与敏感键/文本同口径，status fàiled 拒绝。
2. simulatedMarker 变体：simulation/mockMode/demo/fake/synthetic/testData/
   dryRunMode/isSimulation/simulatedData 键与 provenance/source 值
   demo/test/fake/synthetic/sample-data、嵌套 {kind}/数组一律模拟判定。
3. status 拒绝词表扩：unauthenticated/rate-limited/degraded/offline/revoked/
   declined/pending/queued/unknown/warning 等 + 500.0/E500/code PENDING/ret 1。
4. semanticsEntryGate 嵌套数组信封拒绝与串项 id 拒绝。
5. writePostcondition：bars/members 非权威集合、集合矛盾、echo+ts、
   receiver 空 prefs 不 verified。
6. executorSessionGate：now 非有限 fail-closed、revoked 非布尔真值拒绝。
7. 敏感同义词与 redactText 形态：中文密匙/校验码/通行码/电子邮件/联系电话/
   居住地址/姓名/出生年月/证件号码，refresh/hash/fingerprint/webauthn/
   pa55word/cell/birth 等；空格分隔标签、中文 spaced 标签、recovery/backup/
   security/login/confirmation/authenticator code、多词整段、JSON unicode
   escape、token%3A、password&#61;、pass-word、Amex/点分卡号、
   sk_test_/whsec_/glpat-、password-reset/share 路径、a(at) 邮箱、国际电话。
   accountId/code/uuid 不入敏感键表（业务标识，误杀代价高，如实注明）。
8. 非枚举/继承信封键直探、locked 1n、denied function、ok=[true]；
   isNegativeBasisText 扩表；candidate chain 嵌套串股/异池/负面建议；
   idempotencyScope 区分 Date/Map/-0/fn；stripSensitive Map 敏感键/birth Date。

### 写闭环/服务端（6 类高/中高）
1. 跨账户省略绕过：id 类资源与无 accountId 动作强制归属核定或拒绝，
   holdings add 禁自铸 id，paper 动作 accountId 必填或权威核定。
2. 假 verified：缺席类须 ack 绑定/存在性证明，echo 路由真实后置条件，
   receiver read 非写 verified，prefs 顶层 enabled 核对。
3. revoked 非布尔真值（1/'true'/'yes'）truthy 真源吊销。
4. 幂等容量并发预留，损坏记录计容量，outcome 大小上限。
5. prune 不删损坏记录（503 store-corrupt 不重执行）；recordSecret 注入时
   记录 HMAC 校验伪造 verified 拒绝（无 secret 为集成义务，见剩余）。
6. issuedSessions 弱引用/有界，verifyToken 不泄漏。
中风险：atomic claim at 未来毒化/gen 耗尽回收/ttl 域校验、迟到 settle
代次守卫不覆盖新记录、accountAuthority/claim 截止、handler recheck 归属、
readback-failed 禁换键 note、verifyToken store 抛错 503。

### 跨模块自查（2 处）
1. classifyState 模拟回包报 ok/数据正常 → 新增 simulated 状态
   （模拟数据（非真实）），extractRows 模拟行不可用，
   executeCardQuery 路由状态 simulated。
2. runPipeline 空输入崩溃（noLookahead violations 缺失）→ 统一返回形状，
   pipeline 守卫；模拟证据不计真实证据（删除 &&false 死代码）。

## 跑通（分开统计）
- 专项测试：480/480（454 + 26 永久回归 batch17a 12 + 17b 10 + 17c 4；
  旧夹具 muse-wiring-write paper toggle echo 改 start 真实状态后置条件）。
- 红方原探针复跑：判定面 A–D 类与写闭环 A–G 类主体拦截。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、盘中、
  飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 无 recordSecret 注入时规整伪造幂等记录仍可回放（集成须注入 secret +
  持久化 store 权限隔离）；accountAuthority/claimStore/prefs 白名单外字段
  生产注入归主工程。
- accountId/code/uuid 未入敏感键表；parseSina 无 expectedDate 时旧日期
  仅如实带 date，时效由调用方核。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调；D24、453 逐条清单、真实凭据核查、自然盘中、
  真机、正式签收与集成归主工程。
