# 第七级红蓝对抗实质整改（对照第六级70条，基线64464f7）

口径：a08d5ce/64464f7 不签收、不合并、不部署；329绑定/306完成不作签收依据；按 L6 原编号整改，原反例复跑。

## 本批实际改代码（蓝方）+ 原反例复跑（红方）

- L6-005 fuseQuotes：无code/串股/估算洗白/tol NaN/同源拷贝投票/昨收偏离>21% 全部 missing 或低置信；单源 confidence=low。
- L6-006 reconcileLedgers：equity=cash+marketValue 勾稽、坏日期、负现金、持仓成本双缺、可用/冻结股数、frozenCash、同股拆行聚合后比对。
- L6-011 signoffGate/regressionVerdict：必须传基线总数/基线通过数，证据字段格式校验（revision/fingerprint哈希格式、log长度），skipped 上限，acceptanceStats 原型键不吞计数。
- L6-026 extractRows：warnings 不当数据行，空 rows 不遮蔽 items。
- L6-027 aggregateKline：坏OHLC/负量/同日重复行跳过并计数。
- L6-029 dedupeMoves 时间戳解析比较；judgeEvidence op 白名单（>/==/未知→unknown）；validateBars 负价/坏日期/负量剔除。
- L6-030 pickFresher 强制 code+正价+时效上限、串股拒绝；circuitStep 熔断半开单探针、阈值/计数域校验；rankSources 样本量<30 不排序、率域校验；failoverState open 期 success 不关闭。
- L6-031 screenSources 重复id/垃圾字段/负延迟/无授权证据拒绝；mainFundFlow 未知方向 missing 不显0、无code拒绝；orderBook 强制 code+时戳、交叉盘口 missing、排序。
- L6-032 concentration 缺价 missing 不低估、同股合并；limitFill 未知side/缺限价/超限价/量不足拒绝；sellableQty 坏日期/当日无 todayBuy 判据返回 null。
- L6-033 timeSplit purge 间隔+同刻切分拒绝+比率校验；rollingHitRate 有效样本<80% 显 null；strategyHealth 最小样本30下限+胜率门槛；windowReturn 负成本拒绝；hitRate NaN 阈值拒绝。
- L6-034 rolePermission 原型键不崩；sessionExpired 无过期字段/未来签发/无 lastActiveAt 判过期；backupManifest 路径穿越/绝对路径/重名/size0/MD5 拒绝；lockLease 无 requester 不发锁+fencing；integrityCheck algo 白名单+哈希长度；idempotency 原型键。
- L6-050 多函数 null/非数组入参降级不抛错；tradeCost 负费率、updateWeight NaN、rateLimit NaN、validateInput 坏日期、circuitBreaker failures>total、riskAlert 非法状态。
- L6-059/061 预览 secGen 未定义致 401 清理中断已修复定义；标题口径更新为未签收候选版。
- L6-064 lock/pending-list 移出 GET 只读白名单（后台 POST-only）。
- L6-020 敏感写路由如实标注 SENSITIVE_WRITE_ROUTES，前端守卫不构成权限，须后台真实身份校验。

## 测试
- 新增 V6_BO/test/muse-redblue-l6.test.mjs（5组原反例）。
- 全专项 node --test V6_BO/test/*.test.mjs：173/173 通过。
- API 消耗：0（未调用 GPT API）。

## 还没通过（不关闭）
- L6-001/003/004/012：329逐条语义实现、正式入口集成、306逐条分层——未解决，候选版正式页面隔离走通（市场→池→个股→K线）待主工程入口挂载后验，双端真机待验。
- L6-010 服务端真实身份/权限/账户校验：前端无法替代，待后台契约与隔离账号实测；真实凭据暴露影响范围待主工程核查。
- L6-051 三套熔断/限频重复实现未收敛（本批已统一绕过口径，收敛待集成选型）。
- 真实回包逐卡、盘中、飞书实发、写闭环实调：外部条件待验证。
- 连续两轮无新致命/高风险：未达成，不申请交付。

## 第二批（红方分片报告回收后）
- L6-061/059/060：beginSec/curSec 未定义致多区点击抛错、401 清理中断——已定义代次守卫并加回归断言。
- L6-007：pwd/dsn/deviceId 纳入敏感词表与文本脱敏。
- L6-016：空 body 回读不再 verified。
- L6-018/019：写 schema 多余字段拒绝、id/req 字符串、revision 域、qty 上限、在途防重、body 深拷贝。
- L6-022/023：十四条件与36规则 checks 按 op/threshold 复算，矛盾标 conflict，无证据未判定。
- L6-024：模拟盘 equity 勾稽、checkedAt 未来冲突、坏日期冲突、无账本不显 initial。
- L6-063：wash 池路径改回 /api/wash-trend 与注册表一致。
- 测试 174/174。

## 第三批（三核心）
- 329语义映射：按交接原文标题逐条映射具体handler，handlerClasses 12→43；路由类按路由+方法核 permissionFor；各 handler 入参解包适配；空载荷全329 missing、executed=0。
- 306/FD真渲染：预览新增全部235条FD按 route+method 分组取数逐项渲染，写路由不自动调用、权限拒绝如实标注。
- takeover业务链：K线 validateBars 前置、池 poolState 核验、雷达 radarEvents 去重、持仓 concentration、模拟盘 reconcileLedgers、市场 decisionFresh 15秒核验，均在预览真实查询路径调用。
- 未解决：329逐条正式验收、306逐条挂载证据、正式入口集成、服务端权限——仍不签收。
