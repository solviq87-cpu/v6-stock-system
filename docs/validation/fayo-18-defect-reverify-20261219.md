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
