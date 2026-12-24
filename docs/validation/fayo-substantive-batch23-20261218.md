# 第十一轮红蓝对抗 batch23 凭据（2026-12-18）

基线：batch22 588/588，提交 73f3b16。分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不申请交付、不签收。
两路红方独立审查（API sol 反例 + 探针实测，不复用蓝方测试）确认高 9 类、中 13 类，干净轮次归零仍 0。蓝方 A/B 分工整改后统一推送。

## 红 A 清项（高 6、中 6）

- H1 poolGenericState 对象分支模拟/行拒绝、executeCardQuery 模拟池 ready 透传：对象与数组同口径，模拟池 simulated 且业务体全 null。
- H2 takeover fuseQuotes/cacheGet 模拟冒充 calculated/native：模拟源降级 estimated/low，模拟缓存不 native。
- H3 semanticsEntryGate 业务数组 revoked/banned/deactivated 行放行：任意业务数组吊销行拒绝，合法 rules 行不误杀。
- H4 弱/正标志 false 与包装键并存不佐证：data/result/payload/detail/content 本层存在即信封佐证拒绝；单实体 receiver enabled:false、semantics degraded:true 不误杀。
- H5 batch10 diag/fourteen/strategy36 模拟 ready：模拟→simulated、吊销→error，清业务体。
- H6 poolBoard 直读行不滤拒绝行：全分支统一过滤，全坏 error。
- M1 模拟值域：simulated:'enabled' 等非否定值、faked、强来源 extrapolated/synthesized/forecast/predicted/projection/seed/ai、provenance Set/Map。
- M2 信封同义词：fail/err/exception/revoke/ban/suspend/freeze/lock/deny/reject（佐证层）、status bad-request 等与中文冻结/封禁/繁忙/频繁、code/ret RATE_LIMIT、freshness lag/delay/not-fresh。
- M3 脱敏：licensePlate/driverLicense/gps/coordinates/taxNumber/customerId/memberId/手机/电话等键，shpat_/pypi-/gsk_/r8_/xai- 裸令牌，身份证空格分组全段。
- M4 takeover/semantics：mainFundFlow 行拒绝隔离、双账模拟不 balanced、canTrade 模拟不可交易、health 模拟依赖 degraded、dedupe error 隔离、acceptResponse 双 id 缺失不放行、screenSources evidence 类型、reviewEvidence 日期/window、combineEvidence bogus→unknown、ack:'false'/ack 吊销行拒绝。
- M5 视图：analyzeView 无价/坏码 invalid、marketOverview 双空 missing、boardShell simulated-data、evidenceBoard 后置否定、classifyRole 前/准龙头未分类、aggregateKline error skipped、hitReasons 异股/error 过滤。
- M6 pipeline basis 全删仍 candidate：无有意义非否定依据→unknown 阻断。夹具契约更新：pipeline/batch18/20/21/22 ev() 补 basis，收紧非放宽。

## 红 B 清项（高 3、中 7）

- H1 崩溃窗口双写：apply 前持久化 MAC 意图记录，重放见意图未终态→error-unknown/409 不重执行，异 digest conflict，篡改 503。意图与终态同 TTL。
- H2 重入同键双 apply/异载荷绕过：ALS 记录 digest+相位，异载荷 conflict、同载荷 error-unknown 不重执行。
- H3 等待回放不复核：inFlight/claim 等待回放前复核 session+归属，吊销 401、归属移除 403。
- M1 会话记录无 MAC：记录 MAC + verify 单次快照，role 篡改/revoked 翻转/flipping getter 全拒。无 MAC 旧记录 fail-closed，升级后旧会话须重登（残余）。
- M2 setSessionRole 静默 no-op：验读失败墓碑 fail-closed。
- M3 无 entries/size 容量永不回收：自有到期表计数回收。
- M4 前端超时误分类：统一超时分类→error-unknown+禁止换键 note。
- M5 WeakRef 淘汰误杀存活会话：只回收死引用/过期，存活软上限保留。夹具契约更新：batch17b/21 淘汰断言改存活不误杀。
- M6 超大 reason 撑爆记录：capOutcome 截 reason/note。
- M7 renew 慢成功误中止：race 截止以 claim expiresAt 为界。
- mutex TOCTOU：释放原子 rename 到 grave 内验 owner，只删 grave。

## 测试与统计（分开计）

- 专项测试：新增 batch23a 12 条 + batch23b 13 条；全量 `node --test V6_BO/test/muse-*.test.mjs` **613/613 通过**（588+25，fail/cancelled 0），父级复跑确认。
- 实际功能：仍 partial 联调预览口径，不新增功能完成声称。
- 真实业务签收：453/1229，本批新增 0。
- 干净轮次：仍 0，待下一轮红方独立复攻。

## sol API 消耗（逐次）

红 A：1374 + 1661 = 3035 tokens。红 B：3039 + 1404 = 4443 tokens。
蓝 A：3640 空返回 + 1892 = 5532 tokens。蓝 B：3207 空返回 + 641 = 3848 tokens。
本轮合计 **16858 tokens**。

## 剩余/无法独立验证

真实回包逐卡、正式入口集成、iOS 真机、盘中、飞书实发、写闭环实调、D24、453 逐条清单未验。H1 意图落盘依赖 store 可用、TTL 过期后可重执行；M1 旧会话失效须重登、secret 轮换无密钥环；mutex 极端暂停窗口靠 heartbeat/stale/fencing 兜底；fuseQuotes 模拟值保留降级 estimated 供联调标注。
