# 蓝方整改第十轮 batch22 凭据（2026-12-18）

基线：batch21 556/556。分支 `feat/muse-frontend-wiring-20261218` / PR #1149
背景。第十轮红方复攻（API sol 反例）追加装箱原语绕过整改后统一推送同一分支，不合并、不部署。

架构：三真源 EnvelopeDecision（信封拒绝分层）/ ProvenanceDecision
（模拟来源判定）/ SafeProjection（业务行拒绝 + 输出白名单/脱敏）。
信封控制路径与业务行分离防误杀：强负标志（revoked/banned/
deactivated/invalidated 词干）任意非行节点拒绝；弱负标志与正标志
false 仅信封佐证（信封形/包装父键/集合键或 ok/status 等控制键）
时拒绝，receiver `enabled:false`、semantics `degraded:true`、单实体
disabled/deleted/offline 不误杀。`kind:'paper'` 双账账本不判模拟，
`coverage=1` 按比率满格。

## 红 A 清项

- H1 信封拒绝变体：负标志/正标志 false/status 同义词（中英）/复合
  code（ACCOUNT_LOCKED/AUTH_FAILED/TOKEN_EXPIRED 等词干）/freshness
  out-of-date·historical·cached/字符串完整性（coverageRatio:'0.5'
  等）/不可见字符 status（U+2060/FE0F/202A–202E 剥离归一）全判拒绝。
- H2 模拟后缀/来源组合：布尔键词干归一（mockFlag/sim/isSim/
  demoFlag/dryRunFlag/mockModeEnabled/fixtureData/seedData/
  simulationEnabled/paperTradingEnabled/mockedData）；强来源键
  （feedType/sourceSystem/provider/vendor/recordSource/quoteSource/
  dataOriginType 等）值 simulated/mock/estimated/generated/
  ai-generated/fictitious/hypothetical/modeled/interpolated/
  projected/unknown/cached/historical 判模拟（仅强来源键，
  `kind:'estimated'` 不误杀）；env uat/qa/preprod、mode preview、
  channel beta、dataset uat 判模拟。pipeline 上限
  candidate-simulated / market degraded，不进 candidate。
- H3 敏感复合键：去 value/val/data 等后缀词干判定
  （passWordValue/bankCardNoValue/idCardNumberValue/clientIdValue/
  securityCodeValue/vehiclePlateValue/assertion/samlAssertion/
  credValue/passVal 等）+ 中文（通讯/联系/户籍/收货地址、车牌号、
  QQ号、微信、支付宝）+ qq/wechat/telegramId/username/ip/lat/lng/
  telegramBot 全剥离。
- H4 redactText：leet（passw0rd/t0ken/s3cret）、不可见字符、百分号/
  HTML 实体编码标签、publicKey 多 token 整段、中文标签（通讯地址/
  车牌号/QQ号/微信/支付宝/密保答案/社保卡号/家庭电话）、裸令牌
  hf_/npm_/dop_v1_/SG./xapp-1-/ya29./Telegram bot、base64 编码
  password: 全脱敏。
- H5 pipeline：kind approx 经 fuseQuotes estimated 后 market
  degraded；basis 无证据证据 unknown；pool ready:false/行 status
  error 不入池；account revoked/ready:false blocked；notify
  failed->failed 不 ok；bars 无 code/ok:false 判 unknown；now 上海
  日期 ≠ targetDay blocked。
- H6 takeover 直用接真源：judgeEvidence/combineEvidence/poolState/
  uiState/acceptResponse 模拟不 hit/ready；fuseQuotes/cacheGet kind
  simulated/approx/未知非空判 estimated 不原生；cacheGet ttl
  Infinity/超封顶按 decisionMs/fullMarketMs 封顶旧缓存不冒充；
  calcSpeed 模拟点过滤；radarEvents 模拟过滤 + 输出白名单；
  rankSources/screenSources 输出白名单不 spread apiKey，
  screenSources evidence none/负依据拒绝；fuseQuotes tencent+
  腾讯财经同源别名只计一源。takeover-05 reviewEvidence 模拟/
  负依据不 complete/learnable。
- H7 视图：analyzeView name 脱敏、ma 剥敏感、asOf 未来 invalid/
  超 30 天 stale 清业务字段；marketOverview 错误行过滤、旧/未来
  日期不 ok；boardShell 数组 root 异股 identity_mismatch、rows
  status error 不 ready；evidenceBoard 形态词后否定（失败/未成立/
  疑似等）不计数；classifyRole 否定/时态/距离前缀不算当前角色、
  role>tier>level>tag>label 优先级；extractRows/listView/
  poolGenericState 过滤拒绝/模拟行；executeCardQuery 拒绝/模拟/
  权限/过期回包不透传业务体；hitReasons 无 code/异股（传 expect）
  /拒绝行不返回。
- H8 semanticsEntryGate：rules/evidence 等任意数组扫描强拒绝行与
  身份串项，recordId 纳入身份键，revoked 拒绝；合法 rules/
  evidence 业务行（generic id、enabled）不误杀。
- H9 strictReadbackMatch：cachedRows/historyData/oldValue/
  previousState 等历史类节点不作回读证据（前缀/后缀词干，
  holdings/threshold 不误跳）；标量收集深度 12，超深 fail-closed
  不忽略。
- 中风险：classifyState status:'500'/auth-failed、data:403、
  data:'maintenance'/'revoked' 判 error；concentration 无 code/
  非法持仓判 missing 不忽略；riskAlert resolved->triggered 再
  触发；regressionVerdict 基线 total 矛盾/当前 total 缺失或缩水
  不 pass；sectorMove NaN/空 valid/minCoverage 非法判 missing；
  createSearchSession select/context 拷贝隔离引用污染；随机串键
  （字母数字高频交替/连续字母序/低元音）判 secret-like 掩码。

## 红 B 清项

- P1/P11：占键等待期/authority 等待期会话吊销，拿到占键也不
  apply（401，applied=0）；apply 前与 verified 前复核 gate。
- P2：ack 负存在（existed/found/removed/acknowledged/applied/
  changed/created/updated/deleted/pruned=false、affected 等计数
  0）与 ack 实体矛盾（qty/price/level/note/name/date/prefs/paper
  state 与动作矛盾，含 ack.result.entity/ack.data.result.entity
  深层节点）全不 sufficient。
- P3：receiver enabled+prefs 必须同实体满足，任一权威实体矛盾
  即 fail；holdings/alerts 同代码/同 id 重复矛盾行不忽略；
  prune prunedIds 重复计数 fail。
- P4：GET 读中账户归属移除/变更 403 不透传；POST 写中
  accountAuthority ownership 移除不 verified（error-unknown
  终态，禁止换键重写说明保留）。
- P6：settled 分支 release() hang 以 500ms race 超时不挂请求；
  同 store 多 executor 重入同键（claim 回调内另一 executor
  settle）AsyncLocalStorage 重入检测解 inFlight 死锁，合法并发
  重复仍等待回放。
- P7：createSession 写后验读全字段核对（sid/sub/role/accountIds
  集合/expiresAt/revoked），store 静默扩张账户/延过期拒绝签发
  抛错；revoke 先落内存墓碑，落盘失败 return false 但本进程
  verify/authorize 仍拒绝；setSessionRole 落盘失败墓碑吊销整
  会话 fail-closed。
- P7b：token 载荷绑 accountIds 哈希（HMAC 覆盖），store 篡改加
  VICTIM 与 token 不符拒绝；record expiresAt 超 token exp+
  skew 拒绝，session expiresAt 封顶 token exp。
- P8：毒化幂等记录 getter throw 全程 fail-closed（validateRecord/
  prune/capacity/session 字段读取均 try/catch），不 throw。
- P9：GET 敏感 qq/wechat/telegramId/username/ip/lat/lng/
  telegramBot 经敏感真源剥离。
- P12：损坏墓碑（released 但 meta 不完整/gen 非法）held-unknown
  不回收、fencing gen 不复用；合法墓碑 gen+1。残余：损坏墓碑
  占键需集成定期清理 claim 目录/人工处置。
- P13：executor remove ack existed:false 不 verified，重放亦
  false。
- P5/P10/P14 已拦口径不误修：corrupt claim future mtime
  held-unknown 保留；orphan mutex future mtime 改可回收；
  renew 推进 fencing token 为既有口径保留；replay ownership
  flip forbidden 保留；permission/planWrite 变体已拦保留。

## 测试与统计（分开计）

- 专项测试：新增永久回归 `V6_BO/test/muse-closure-batch22.test.mjs`
  32 条；全量 `node --test V6_BO/test/*.test.mjs` **588/588 通过**
  （基线 556 + 32，fail 0/cancelled 0）。
- 第十轮红方复攻追加：装箱原语（new Boolean/String/Number）绕过
  拒绝/模拟判定已在真源层统一解包（原生 valueOf 验品牌、不调用
  输入自有 valueOf），revoked/ready/status/simulated/来源/行判定
  与原语同口径，恶意 valueOf 不执行。
- 实际功能：仍为 partial（联调预览口径），本批只清红方反例，
  不新增功能完成声称。
- 真实业务签收：453/1229，本批新增 0。
- 干净轮次：仍 0，待下一轮红方独立复攻。

## 改动文件

- 真源：`muse-wiring-state.mjs`、`muse-wiring-sensitive.mjs`
- 前端接线：`muse-wiring-batch1.mjs`、`muse-wiring-envelope.mjs`、
  `muse-wiring-write.mjs`、`muse-wiring-runtime.mjs`、
  `muse-wiring-boards.mjs`、`muse-wiring-shell.mjs`、
  `muse-wiring-stock.mjs`、`muse-wiring-cards.mjs`、
  `muse-wiring-batch10.mjs`、`muse-pipeline.mjs`、
  `takeover-01.mjs` 至 `takeover-06.mjs`
- 服务端：`muse-server-auth.mjs`、`muse-server-handler.mjs`、
  `muse-server-write.mjs`、`muse-atomic-claim.mjs`
- 测试：`V6_BO/test/muse-closure-batch22.test.mjs`（新增 32 条）
- 凭据：本文档

夹具契约更新：`muse-closure-batch17b` H1 的 accountAuthority
调用序列由 ['victim-h','mine-h'] 改为 ['victim-h','mine-h','mine-h']
（P4 写前+写后复核，收紧非放宽）。ack `changed:false` 等负存在按
fail-closed 收紧，无既有夹具冲突。另修 redactText 编码标签正则
限长防长串二次回溯（200k 字符 469ms，原挂死）。

## sol API 消耗（逐次）

1. 架构方案（父任务已调用）：2491 tokens。
2. 长方案审查：2820 tokens，content 为空（reasoning 耗尽），
   无可用结论。
3. 短方案审查：1037 tokens，8 条误杀提示已据此保持分层口径
4. 红方反例首调：2728 tokens，content 为空（reasoning 耗尽）。
5. 红方反例次调：2041 tokens，5 条反例复跑 4 条已拦、1 类装箱
   原语绕过确认真缺陷。
6. 装箱修复方案：3822 tokens，已据此在真源层统一解包。
   （历史错误旁路、generated/unknown/cached 合法场景、公告类
   地址/车牌、ack 负值并存、session 轮换、账户别名、atomic
   墓碑占键残余）。

## 剩余/无法独立验证

真实回包逐卡、正式入口集成、iOS 真机、盘中自然触发、飞书实发、
写闭环实调、D24 外部阻断、453 逐条清单均未验；atomic 损坏墓碑
需集成清理；revoke 墓碑为进程内，跨进程靠 store 记录，集成须
保证 store 可用/共享墓碑；旧 token（无 acct 哈希）仍可验但受
exp 封顶，新签发全绑哈希。hitReasons 异股判定需调用方传
expect.code，无 expect 时只过滤无 code/拒绝/模拟行。
