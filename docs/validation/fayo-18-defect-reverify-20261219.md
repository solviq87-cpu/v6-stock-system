# 18号缺陷复验（2026-12-19）

- 范围：独立审查43组中已整改34组原反例、剩余7组、两架构失败、F1/F5剩余。
- 复跑：source-audit-1149 + fayo-1149 decision/handler/scheduling + semantics×2 + kline-business + architecture + remaining7 + candidate-entry + live-entry + live-formal-entry，共181例，180 pass / 1 fail。
- 唯一 fail：架构死 import 门禁，`muse-backend-producers.mjs` 的 `simulatedMarker` import 在文件尾、使用在前，门禁只查 import 后引用。已最小修复：import 移至文件头（真实使用不变），未删测试未降标准。
- 修复后架构门禁滚动新红：并行蒸馏新模块 `muse-distill13-screening.mjs`、`muse-distill14-strategy-calc.mjs` 先后落盘未接判定真源（同类根因复发：新模块落盘前未跑架构门禁）。属13/14号在途模块，未代改以免冲突；攒批推送前必须由作者接 `muse-wiring-state` 真源并统一复跑架构门禁，未绿不推。
- 结论：34组原反例仍全过，冻结UI/remaining7 复验通过；F1/F5 候选页 A 段适配仍剩余；架构门禁当前因并行新模块未绿，如实登记不冒充全绿。
- 326转完整0，剩余326，签收453/1229新增0，未合并未部署。

## 下一波：全量门禁预跑（2026-12-19 22:27–22:49 上海，攒批推送前清单）

- 方法：本地源快照331个测试文件分8片 `node --test --test-concurrency=4`；
  2692 pass / 7 fail / 1 skipped（共2700）。跑动期间并行新增22文件，
  补跑86例84 pass / 2 fail。未删测试、未降标准、未推送/合并/部署。
  注意：20路并行编辑中，红项含中间态；下表以复跑分类为准，攒批前
  必须在静默窗口统一复跑全量，未绿不推。

### 持续红（攒批前必须清零，归谁修）

1. `muse-hub-shape.test.mjs` 2例（汇总 partial→undecided、真绿可达）：
   R1/R2整改收紧 normalize/summarize 后语义与旧断言不一致。
   归19/20中央（hub-shape owner）裁决正确语义并同步实现/断言，
   不得放宽防刷绿。复验：R1四反例(countsAsReal/simulated/stale/
   meta.ok:false)现全降级、R2伪造行全绿已关。
2. `muse-central-shared-wiring.test.mjs:185`：candidate入口
   fetchersByField 由展开改直传、断言正则未同步。归19/20中央
   （入口接线owner）确认直传为有意变更后同步断言并验供数单例。
3. `muse-01-fn072-ok-ruling.test.mjs` 2例：FN072 owner无ok时
   hub仍判绿(actual true/expected false)。归01号修判定，
   不得改断言迁就。
4. `muse-closure-batch12` redactText ReDoS时序：隔离241–364ms、
   门槛1000ms，满载超限。归11号稳定安全/脱敏owner做性能优化
   或中央在无并行负载窗口复跑确认；禁止放宽1000ms断言。

### 中间态红（复跑已绿，登记防复发）

- 架构判定真源覆盖、40卡总览证据、B-H3 boards/shell：首跑红、
  复跑绿（并行编辑中间态）。R3蒸馏模块未接真源已清：
  distill13/14/15/core现均接 payloadRejection，架构门禁绿。
- central4/6/7+shared文件级SyntaxError：`muse-flow-market-pool-stock.mjs:53`
  编辑中间态，复跑语法OK、4文件仅剩上表第2项。
- closure-batch17b late settle：分片红、复跑绿，时序敏感，
  归07/08写闭环owner关注，攒批复跑再红按持续红处理。

### 17号红队R4–R6仍开（非测试红，推送前登记）

- R4：live/candidate仍挂 `window.__FAYO_LIVE_ENTRY__` 全局注入面，
  归09/10+19/20。
- R5：`sensitive15Gate`/C6 producer仍生产零调用，归19/20中央接线。
- R6：`INTEGRATION_WIRED` 仍含硬编码 p1a43:43 等不可加总，
  归19/20中央加去重口径。

- 326转完整0、剩余326，签收453/1229新增0。结论：当前不可攒批
  推送，先清持续红4组+静默窗口全量复跑全绿。

## 再下一波：持续红4组清零复验（2026-12-19 22:50后）

1. hub-shape：复跑已绿（R1/R2收紧后语义同步在位，含真绿可达/
   partial汇总/R1四反例/R2伪造行），未放宽防刷绿。
2. FN072：复跑已绿（owner无ok不判绿、ready派生ok、封顶partial），
   未改断言迁就。
3. central-shared:185：确认candidate直传供数单例为06接线有意变更
   （健康/熔断/同轮memo共用，注释在位）；断言同步直传形并新增锁
   healthySourceIds同传，防回退绕健康记账。
4. redactText性能：隔离实测32000 a为619–1681ms（非仅满载问题）。
   CPU剖析热点为标签解码/复合键/邮箱三正则在无分隔符长串逐位回溯。
   修复：四处语义等价前置守卫（无[:=]跳标签解码与复合键、无[at]
   形态跳[at]邮箱、无@跳邮箱；正则无此字符不可能命中），未放宽
   1000ms断言。修复后约107–197ms；带冒号长串417ms仍<1000ms。
- 复验：4组+敏感隔离39/39；wiring-sensitive全部消费者24文件
  313/313 pass。未删测试、未降标准、未推送/合并/部署。
- 326转完整0、剩余326，签收453/1229新增0。攒批前仍须静默窗口
  全量复跑（并行编辑中间态红另计）。

## 闭环机制绑定：门禁/推送不换任务（2026-12-19 22:59 上海起）

- 18号绑定原始任务=缺陷复验+全量门禁+配合19/20攒批推送，
  不因局部完成换无关任务；门禁未全绿、未推送读回前不算闭环。
- 静默窗口判据（19/20开跑全量前逐项核）：①开跑前3分钟
  `V6_BO` 无文件修改；②开跑/收尾测试文件数一致（本刻371，
  仍在增长）；③跑动期间无新增/改动文件。三项任一不满足，
  结果只作预跑，红项先分类不直接归持续红。
- 本刻实测非静默：3分钟内17文件改动、10分钟43文件，
  故未冒充静默全量。门禁子集8文件65例64过1红，唯一红为
  架构弱ok判定（并行15号新文件编辑中间态）；文件落定后
  grep弱判定已消失，架构门禁复跑13/13绿，分类=中间态红
  已清，登记防复发（新模块落盘前先跑架构门禁）。
- 静默全量清单：`V6_BO/test/*.test.mjs` 全集（开跑时计数
  冻结）分8片 `node --test --test-concurrency=4`，加架构
  门禁、hub-shape、FN072、central-shared、closure-batch12
  持续红4组定向复跑；通过线 fail=0 且 cancelled=0，
  skipped逐项登记，时序红隔离复跑一次仍红转持续红归owner。
- 中间态红分类规则：跑动期间文件mtime变化且落定复跑绿=
  中间态（登记）；静默窗口复跑仍红=持续红（归owner修，
  不删测试不降标准）；时序/负载红隔离绿、满载红=性能红
  归owner优化，禁止放宽阈值。
- 配合19/20：18只给清单/分类/复跑结论，19/20在静默窗口
  跑全量、全绿后单次串行攒批推送#1149并读回head/CI终态；
  未绿不推半成品。R4-R6（全局注入面/sensitive15零调用/
  INTEGRATION_WIRED不可加总）推送前登记，不阻塞门禁本身。
- 真正完整：本批326转完整0；差最后一步=静默窗口全量
  全绿+19/20攒批推送读回（门禁闭环本身）；326还剩326，
  签收453/1229新增0。外部验证（盘中/真机/飞书/登录回包）
  单独登记，不伪造、不阻塞门禁与推送。

## 门禁组全量分片预跑（2026-12-19 23:08–23:21 上海）

- 非静默预跑：开跑382测试文件、3分钟内24文件改动；收尾395文件
  （跑动期间+13），故只作预跑分类，不冒充静默全量。
- 8片 node --test --test-concurrency=4：tests 2935、pass 2927、
  fail 7、cancelled 0、skipped 1。
  分片：00:244/244、01:485/485、02:408/410、03:283/283、
  04:377/380、05:306/308、06:529/530(1 skipped)、07:295/295。
- 红项隔离复跑分类（23:22）：
  1. 中间态已清1：central-shared-wiring backend10（missing≠
     isolated-ok）隔离6/6绿。
  2. 持续红（隔离仍红，归owner）：closure-batch17b late settle
     （error-unknown≠verified）；ledger26-direct11-live-entry-08
     两例 R14/C26 rejected≠ready；p2a-card-candidate 逐卡
     5≠41。
  3. 文件级崩溃2（同一根因）：real-batch-a、real-cards-d
     ReferenceError TRADE_DAY TDZ，疑循环导入，归11/10号。
- 结论：当前不可攒批推送。静默窗口（3分钟无改动+文件数冻结）
  须重跑全量，持续红清零后19/20单次串行推送#1149读回。
  326转完整0、剩余326，签收新增0，未推送/合并/部署。

## 门禁组：持续红4例+TRADE_DAY崩溃2文件清零（2026-12-19 23:21后）

- TRADE_DAY TDZ 根因：batch-a→live-entry→internal22→
  public-supply→batch-c→batch-b 循环导入，batch-b 顶层
  `SNAPSHOT_DAY=TRADE_DAY...` 在 batch-a 求值前执行。
  修：snapshotDay 惰性求值。real-batch-a/real-cards-d 恢复。
- ledger26-direct11 R14/C26：影子 dispatch423 误拒——
  C26 mode=read-archive（规格枚举）含 archive 被强来源词表
  判模拟；R14 logLines[].at epoch ms 被信封判非严格日期。
  修：碰撞表窄豁免 C26 mode 枚举、R14 cleanLogLines
  （仅 {at:有限数,text:字符串} 行形，脏行不放行，永久回归）。
  连带 R18：denom/rateRecalc 分母补 signalCount 全集口径。
  direct11 11条 dispatchLive 全 ready（ok=false 外部未消）。
- p2a-card-candidate：blocked 41→5 为 valuationStatus=pending
  合法枚举窄豁免后 C07/C08/C09 解阻，C11 push-log 仍 blocked
  5行；断言已同步（并行线落盘，本组复核实跑）。
- closure-batch17b late settle：隔离复跑已绿。
- 验证：目标6文件 35/35；关联 batch71/fd101/direct11/
  real-batch-b/c/d 27/27。非静默（3分钟9文件改动），
  未冒充静默全量；静默窗口仍须 19/20 全量复跑后攒批。
- 剩余310（中央口径），本组转完整0、签收新增0，未推送/
  未合并/未部署，只 #1149 本地源。

## 集成静默全量攒批推送准备（2026-12-20 00:32 上海）

- 非静默：开跑419测试文件、3分钟内31文件改动；收尾432文件、
  3分钟内29文件改动，文件数未冻结，只作预跑不冒充静默全量。
- 分片预跑（8片清单冻结于开跑，实际完成0-4片，5-7片因工具
  超时未跑完，不计全量）：00:371/371、01:425/425、
  02:332/333(1 skipped)、03:305/313 fail8、04:167 pass
  cancelled30（超时截断，非持续红证据）。
- 03片8红根因同一：并行编辑中间态 muse-backend-producers.mjs
  SyntaxError missing )（FD150行），落定后 node --check OK；
  7个失败文件隔离复跑44/44 pass，分类=中间态红已清。
- 攒批推送清单（19/20静默窗口执行）：①3分钟无改动+测试文件数
  开跑/收尾一致；②全集8片 node --test --test-concurrency=4
  fail=0 cancelled=0 skipped逐项登记；③架构门禁/hub-shape/
  FN072/central-shared/closure-batch12定向；④全绿后单次串行
  攒批推送#1149并读回head/CI终态，未绿不推。
- 本地源非git仓库目录（无.git），推送须由19/20在仓库副本执行
  文件同步，本组不推送/合并/部署。剩余309，转完整0，签收新增0。

## 门禁组：静默检查+全量预跑（2026-12-20 00:24–00:42 上海）

- 静默判据不满足：开跑 400 测试文件、V6_BO 近3分钟0改动，
  但跑动期间并行线持续落盘，收尾 441 文件、近3分钟51文件
  改动。故只作预跑分类，不冒充静默全量，不可直接攒批推送。
- 冻结清单402文件8片 node --test --test-concurrency=4：
  tests 3051、pass 3048、fail 2、cancelled 0、skipped 1。
  分片：00:251/252、01:509/509、02:435/435、03:296/296、
  04:372/372、05:335/336、06:537/538(1 skipped)、07:313/313。
- 红2隔离复跑全绿，分类中间态/负载红已清：
  architecture-convergence 判定真源覆盖（新模块
  muse-43-unlock-check 落盘中间态未接真源，并行线补接后
  13/13绿）；p2a52-central-integration 文件级失败隔离7/7绿。
- 跑动期间新增30测试文件补跑：102例98过4红；隔离复跑
  scan51-laststep8 4/4、under5-signalat 3/3 绿（中间态）；
  card-local-records 1红根因 complete:false 部分扫描被
  payloadRejection 整组误杀，owner 修复后4/4绿。
  新增文件红项清零，无持续红遗留（以本刻复跑为准）。
- 攒批准备结论：红项已清，但非静默（文件数仍在增长），
  19/20 须等静默窗口（3分钟无改动+文件数冻结）重跑全量
  全绿后单次串行攒批推送 #1149 并读回 head/CI；未绿不推。
- 剩余309（中央口径），本组转完整0、签收453/1229新增0，
  未推送/未合并/未部署，只 #1149 本地源。

## 门禁下一批（2026-12-20 00:43 上海）
- 非静默：459测试文件、近3分钟30文件改动，不冒充静默全量。
- 新文件15个+架构门禁合跑87例1红：新模块未接判定真源
  同类根因连发4个（accept13-formal309/c1-extractor-consume/
  next35-release-kit/paper-dual-assembly），逐个接
  payloadRejection 真源（只验载荷不误杀ok=false派发判定），
  弱ok判定1处并行线已改真源。复跑40/40 pass。
- 根因登记：并行新模块落盘未默认接判定真源，架构门禁
  每次抓1个；建议新模块模板默认带真源守卫（待中央定）。
- 剩余309，转完整0，签收新增0，未推送/未合并/未部署，
  只#1149本地源；静默窗口全量全绿后19/20攒批。

## 门禁下一批：新模块模板守卫（2026-12-20 00:48后）
- 落地 muse-new-module-template.mjs：guardPayload 默认守卫
  （payloadRejection+simulatedMarker，拒绝/模拟/锁定/嵌套拒绝/
  空载荷不报正常）、NEW_MODULE_TEMPLATE 自带真源骨架、
  checkModuleSource(s) 批量检查一次列全未接真源/死import/弱ok，
  不再门禁逐个 fail 逐个返工。
- 首跑批量抓3个并行新模块：checkpoint-realrun/industry弱ok
  并行线已修，intraday-verify 本组补接真源（模拟/拒绝样本
  不计成功样本），其专项4/4绿。
- 验证：template-guard+architecture-convergence 17/17 pass，
  全仓现存模块批量自查违规零（以本刻为准，并行落盘后须复跑）。
- 剩余308，转完整0，签收新增0，未推送/未合并/未部署，
  只#1149本地源；新模块落盘前应先跑 checkModuleSources 自查。

## 门禁下一批（2026-12-20 00:53后，剩余308）
- 非静默：472测试文件、近3分钟48文件改动，不冒充静默全量。
- 最新20文件+架构/hub-shape 23文件215例：213过2红，隔离复跑
  仍红=持续红。根因 muse-core-chain 旧测试日期不一致：池日
  12-19 vs 期望日12-18被新鲜度硬门正确拒（pool-stale），
  实现无误不放宽；测试场景统一对齐12-18并新增旧池拒绝断言。
- 复跑 muse-core-chain 63/63 pass，持续红清零。
- 剩余308，转完整0，签收新增0，未推送/未合并/未部署，
  只#1149本地源；静默窗口全量全绿后19/20攒批推送。

## 门禁下一批（2026-12-20 01:00后，剩余307）
- 非静默：488→493测试文件、近3分钟31文件改动，不冒充静默全量。
- 最新20文件+架构门禁180例179过1红：新模块
  muse-116-classify-fix-packet 未接判定真源（同类根因连发），
  并行线补接信封守卫后 classify+architecture+template
  24/24 pass，持续红清零。
- 剩余307，转完整0，签收新增0，未推送/未合并/未部署，
  只#1149本地源；静默窗口全量全绿后19/20攒批推送。

## 门禁下一批（2026-12-20 01:04后，剩余307）
- 非静默：494→505测试文件、近3分钟31→39文件改动，
  不冒充静默全量，不可直接攒批推送。
- 最新20文件+架构/hub-shape/模板23文件198例全绿（开跑时）。
- 口径统一：正式入口 integrationNext2/3/4 层 remaining
  旧309/308/308 同步台账§15的307（内部历史字段不动），
  与 next5/6 一致；对应测试断言同步。
- 并行改名中间态红补齐：REMAINING309→308 后
  local-next101/report01-arch40 import 未同步、plan309Waves
  →plan308Waves 后 blocked208/local-next101 import 未同步，
  集成入口链文件级崩溃，补齐 import 后 next2-6 全绿。
- 新模块未接真源2件补守卫：auto-after-select（拒绝/模拟
  信封不启动流程）、feishu-channel-config（拒绝/模拟包
  rejected-envelope，example 模板判定保留）；架构门禁
  弱 ok 红为模板模块注释字面量误报，改写后13/13绿。
- 终验定向33例31过2红，红2为 next3 并行改名中间态，
  隔离复跑已绿；模板全仓自查6文件红（dispatch-cache-d/
  multitimeframe-kline/p2b69/quote-backup/source-sina-extra/
  workbench-market）为并行线检查器硬化扫描误剥在途
  （multitimeframe/quote-backup 正文实际引用真源），
  归检查器 owner 收口，本组未抢改检查器、不放宽门禁。
- 剩余307，转完整0，签收新增0，未推送/未合并/未部署，
  只#1149本地源；静默窗口全量全绿后19/20攒批推送。

## 门禁下一批：新模块模板守卫全仓复查（2026-12-20 01:14后，剩余307）
- 旧“全仓零违规”口径不实：只扫 nova 顶层，server/takeover
  未扫；且检查器可绕过——注释/字符串提及真源、双引号与跨
  目录路径死 import、多行/括号/宽松/反序弱 ok、同行真源
  调用豁免、字符串冒充引用、.js 新模块全放行；guardPayload
  正路与纯转发垫片反误报。逐条反例实测确认后硬化
  muse-new-module-template：真源只认判定符号真实 import+
  正文引用（字符扫描剥注释/字符串/模板/正则字面量，正则
  剥离曾误剥 multitimeframe/quote-backup 等真实引用已修），
  模板骨架未实现恒未判定不报正常。
- 全仓生产三目录复查（347 文件）：nova 仅 dispatch-cache-d/
  p2b69 两委托层缺真源（无自有载荷放行判定，已裁定登记）；
  muse-takeover 6 纯转发垫片零违规；server 20 项已裁定——
  权威/组装/委托层不强塞死 import，auth-contract 弱 ok 为
  error 形状规格，login-evidence-kit 弱 ok×5 真阳性待 owner
  接真源（200+status:error/模拟自报身份可过），server-handler
  businessRejection 死 import 待 owner 清理。模板守卫测试
  锁已裁定文件×类型，新增违规即 fail，owner 修掉不误红。
- 验证：template-guard+integration-next6+architecture 20/20
  pass（全仓扫描受并行负载约10秒）。架构门禁本身仍 nova
  单目录+字符串提及口径，建议后续统一改走 checkModuleSources。
- 剩余307，转完整0，签收新增0，未推送/未合并/未部署，
  只#1149本地源；静默窗口全量全绿后19/20攒批推送。

## 门禁下一批（2026-12-20 01:13后，剩余307）
- 非静默：510→523测试文件、近3分钟34→40文件改动，
  不冒充静默全量，不可直接攒批推送。
- 最新20文件+架构/hub-shape/模板23文件139例全绿（开跑时）。
- 实证假候选：accept13登记表仍308口径，已销C31（台账§15）
  满供可 candidate-now，重复销账风险。封死：新增
  SOLD_AFTER_308/REMAINING307，登记表切307（C31混入登记
  已销号issues、永不候选），REMAINING308历史对账集保留
  供既有消费方-1对账；next2 accept13Remaining同步307。
  原反例永久回归入 accept13 专项。
- 并行中间态红3处均落定自愈/owner补齐：309资产图改名
  自引用别名SyntaxError、43-four-conditions未接真源、
  handler5弱ok判定；架构门禁复跑13/13绿。
- 验证：accept13+next2+local-next101 12/12，架构13/13。
- 剩余307，转完整0，签收新增0，未推送/未合并/未部署，
  只#1149本地源；静默窗口全量全绿后19/20攒批推送。

## 加速批集成防回归（2026-12-20 01:35后，剩余307）
- archive17红1处定位：REPORT12问题行缺rootCause/fix时生产者
  仍produced，语义严格门才拦截、recompute-rerun槽无法登记。
  生产端同口径校验id/rootCause/fix/verified布尔+id互异，
  缺失如实missing-material不产原件；原反例永久回归入
  archive17-original-producer专项。archive17相关18/18 pass。
- 并行新模块distill19-unlock78-batch未接判定真源：补顶层
  信封守卫（证据包/选项模拟或拒绝标记整批降级，不深扫
  逐槽业务字段）；其专项6/6。随后market-43并行落盘中间态
  红由owner补齐，architecture+template-guard复跑18/18绿。
- 静默监测：01:36-01:40 CST测试文件560→573、近3分钟
  32→79文件改动，非静默，不冒充全量、不可直接攒批推送。
- 剩余307，转完整0，销账0，签收453/1229新增0；只#1149
  本地源，未推送/未合并/未部署。静默窗口（3分钟无改动+
  文件数冻结）全量全绿后19/20单次串行攒批推送并读回。

## 加速批集成防回归：静默监测+新模块守卫批量（2026-12-20 01:41-02:01 CST，剩余307）
- 静默监测：01:42-02:01 CST 测试文件 579→630、近3分钟改动
  58→49（峰值112），全程非静默，不冒充全量、不可直接攒批
  推送；静默窗口（3分钟无改动+文件数冻结）全量全绿后
  19/20 单次串行攒批推送 #1149 并读回 head/CI。
- 批量首跑最新20+架构/hub/模板 106例104过2红：
  307统一运行器冻结数组 push、shanghai-day 未接判定真源；
  前者 owner 落盘自愈，后者本批补信封守卫（拒绝/模拟对象
  恒 null 不猜日）+永久回归入 under16 专项。
- 守卫批量连修新模块未接真源（只查顶层信封不深扫误杀）：
  checkpoint9 后端样本包（供数包/payload 模拟拒绝整号冻结，
  回归入其专项）、threshold4 页面门（顶层 simulated/mock
  整行未判定，深扫误杀 ok=false 门状态行已避）、rt095
  离线演练（opts 顶层信封不启动恒 locked）、m13 amend
  适配门（evidence 顶层信封整包不放行）、unlock78 余45
  复核（证据包顶层信封整批不送候选、complete 清空）。
  并行自愈：research36 两件、page-replay10 死 import、
  feishu hub 演练、wiring-batch16 注释吞闭合语法红、
  owner-leg drill/threshold 深扫误杀回退。
- 验证（02:00-02:01 CST 此刻）：threshold4双页+rt095+
  架构+模板全仓扫描+hub-shape 41/41 pass；m13+unlock78
  余45+checkpoint9+under16 16/16 pass。并行持续落盘，
  新模块违规可能再现，落盘前 checkModuleSources 批量自查。
- 剩余307不变，转完整0，销账0，签收453/1229新增0；只
  #1149 本地源，未推送/未合并/未部署、不介入 #1148，
  工作台未写仓库。
