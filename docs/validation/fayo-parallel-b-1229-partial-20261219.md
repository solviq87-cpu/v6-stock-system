# 并行线B：1229 剩余 partial 可独立项清单与优先级（2026-12-19 周六）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
本线只做逐项核对与优先级，不写业务代码、不重复开发；与并行线文件边界：仅新增本文件。

## 核对方法与口径（机器复跑，非手抄）

- 真源：`audit1229({fourStateItems:FOUR_STATE_ITEMS, bindings329:C329_BINDINGS})`
  （muse-wiring-semantics / muse-wiring-batch16 / muse-wiring-runtime），本地实际运行导出。
- 结果：total 1229，full 37 / partial 715 / generic 0 / missing 477；
  missing = 453 已签清单不在本仓 + D24 外部阻断。正式签收仍 453/1229，新增 0。
- partial 构成：423 台账 423 条全 partial；329 台账 292 条 partial（另 37 full）。
  注意：423 全 partial 是语义层挂载口径，不等于业务完成；FD-POST/待后台/待验证
  虽计 partial，其真实回包/后端执行/真机均未验，下表按真实可独立程度分级，不沿用口径邀功。
- 核心链已接 26 组（batch48 口径）：双源行情、五档盘口、分时、原生指标、主力资金(日级)、
  板块异动、大盘指数、日线、财务、技术/动量/波动指标、收益回撤、价格位置、22池、十四、
  形态(未判)、rules36(研究口径)、双账、雷达、通知、复盘、申报账户、自动学习、风控阈值、时效分层。
  下列优先级以「复用这 26 组、不新造轮子」为前提；已接通部分只做映射复核，不重写。

## 优先级总表（互斥分桶，合计 715，逐项编号见附录）

| 优先级 | 桶 | 条数 | 可独立做到哪一步 | 不能独立到哪一步 |
|---|---|---:|---|---|
| P1-A | 423业务视图接核心链复核 | 116 | 逐项映射到核心链26组证据，缺映射的补接线；真实免费数据复算 | 正式入口挂载、登录回包逐卡、签收 |
| P1-B | 329业务handler逐项语义(非权限/非签收) | 169 | 逐项把共享handler拆到标题语义，离线样本复算+永久回归 | 历史全样本/长周期研究结论、后台权威账本、签收 |
| P2-A | FD-GET字段与免费源/核心链交叉核对映射 | 158 | 逐字段标注可由免费源交叉核/仅后端可核，抽样实测复算 | 登录后真实回包逐卡全量核对 |
| P2-B | 权限契约对齐(423 RT + 329 rolePermission) | 134 | 前端白名单与服务端候选模块契约对齐、隔离身份用例 | 真实身份真源、生产权限生效 |
| P3-A | 写链隔离干跑(FD-POST + 待后台FN) | 89 | 隔离干跑：幂等/回读/冲突/失败终态，不发真实写 | 真实写开启与实调（须授权+隔离账号） |
| P3-B | 待验证离线模拟(ACT/UI/REPORT) | 28 | 离线双端模拟、状态机与休市/异常路径复核 | iOS/电脑真机实操 |
| P3-C | 签收门证据组装(不自签) | 21 | 证据组装与缺口清单，供主工程签收 | 自签、正式验收结论 |

## 各桶说明与排序理由

### P1-A 业务视图接核心链复核（116）
FN33/C29/EV11/POOL22/R8/REVIEW13，均为 done-view。价值最高：直接对应
22池、雷达、复盘、证据、卡片等用户可见业务，且核心链 26 组已备好真实数据，
缺的是逐项映射与缺口清单，而非新功能。验收证据：每条给出
「编号→核心链组→真实样本复算结果或明确缺失」，无映射条目单独列，不许以视图存在冒充接通。

### P1-B 329 业务 handler 逐项语义（169）
strategyHealth39、reconcileLedgers35、radarEvents21、judgeEvidence13、
classifyState10、receiptTransition6、poolState5、screenSources4、dedupeBatch4、
decisionFresh4、cacheGet3、acceptResponse3、sectorMove/calcSpeed/validateBars/
auditRecord/idempotency/maskSensitive 各2、单例10（quotaGate/scheduleDue/uiState/
limitFill/concentration/sellableQty/configConflict/riskAlert/backupManifest/
regressionVerdict 中属 partial 者以附录为准）。
排序：对账35 与策略健康39 优先（模拟盘/复盘是业务闭环核心，离线样本可复算），
雷达21 次之（板块/指数/分时已接），证据13 与池5 随 P1-A 映射顺带核。
注意多条为研究型标题（如极端行情、全策略矩阵）：可独立的只是离线框架+已有样本复算，
研究结论须历史全样本/长周期，不在本线承诺内，逐条标注样本边界。

### P2-A FD-GET 字段交叉核对映射（158）
不逐字段重写渲染。先做映射表：字段→免费源可交叉核（行情/盘口/指标/资金日级/板块/指数/财务）
或仅后端可核（池内统计、策略内部状态、账户类）。前者抽样实测复算，后者登记待登录回包。
避免 158 条逐条人工核对消耗额度：按路由分组批量核。

### P2-B 权限契约对齐（134）
423 RT32 + 329 rolePermission102。守卫面已冻结：只做契约对齐与隔离用例，
不扩词表、不新增守卫面（15 轮不收敛教训）。真实身份与生产生效归主工程。
API sol 独立审查亦提示权限不宜脱离主链单推，与本排序一致。

### P3-A 写链隔离干跑（89）/ P3-B 待验证离线模拟（28）/ P3-C 签收门组装（21）
写链只干跑不实发；待验证只离线模拟，真机归外部；签收门只组装证据不自签。
三者都不产生签收增量，排在业务接线之后，防止以测试/报告数量掩盖业务未完成。

## 不可独立项（不参与循环，单列）

- missing 477：453 已签清单不在本仓（逐项核对无从下手，归主工程台账）+ D24 外部
  （自然盘中、飞书实发、真机、生产投放、长周期样本、发布/镜像授权）。
- partial 中越界部分：正式入口集成、登录真实回包逐卡、写闭环实调、盘中时效
  （主力/涨速/板块授权源）、形态时点数值、rules36 正式口径、账户 verified、
  order/peakEquity 证据来源、6 卡契约、RT095 裁决、全量回归与正式签收。
- 已知未修登记 12 项（低4、Proxy 描述符、意图 TTL、regate TOCTOU、gen held-unknown、
  redactText 性能、宽对象扫描、大小阈值、source 口径）维持登记，不在本线重复审查冻结面。

## 建议执行顺序（供主线/并行线分工，避免撞文件）

1. P1-A 映射复核（116）→ 缺口清单直接喂核心链接线。
2. P1-B 对账35 + 策略健康39 → 雷达21 → 其余按模块 09/07/06/01 顺序。
3. P2-A 按路由分组映射（158），与 P1-A 共用映射表格式。
4. P2-B 契约对齐（134）只在主工程契约变更时增量做。
5. P3 三桶在交易时段/真机窗口前做离线准备，不抢业务接线资源。
每批验收：原编号清单、真实样本或明确缺失、复算证据、引入问题数；
专项测试数/功能完成数/签收数分开报，partial 不冒充签收。

## API sol 独立审查（优先级挑战）

sol 建议前五：待验证28、对账35、策略健康39、证据13、雷达21；
并提示签收门不独立建、权限/业务视图/FD 不宜脱离主链单推。
采纳：签收门降 P3-C、权限降 P2-B、对账/策略健康列 P1-B 前列。
不采纳待验证28 置顶：其真机部分属外部，离线模拟不产生业务闭环增量，
故列 P3-B；业务视图116 因核心链 26 组已就绪、只差映射，保留 P1-A。
API sol 消耗：首调空返回 1,468 + 复调 627 = 2,095 tokens。

## 附录：715 条逐项编号（机器导出，按桶；329 附 handler）

### P1-A 423业务视图接核心链复核（116；模块分布 01:3 02:1 03:34 04:6 05:10 06:25 07:4 08:2 09:22 10:2 11:7）

- 模块01（3）：C01、C12、C26
- 模块02（1）：EV11
- 模块03（34）：POOL19、C03、EV08、EV09、EV10、EV12、FN003、FN004、FN005、FN006、FN007、FN008、FN009、POOL01、POOL02、POOL03、POOL04、POOL05、POOL06、POOL07、POOL08、POOL09、POOL10、POOL11、POOL12、POOL13、POOL14、POOL15、POOL16、POOL17、POOL18、POOL20、POOL21、POOL22
- 模块04（6）：FN011、C20、C29、EV02、EV03、FN018
- 模块05（10）：FN085、C05、C06、C40、EV07、EV13、FN015、FN079、FN080、FN084
- 模块06（25）：FN010、C02、C04、C17、C18、C19、C38、FN016、FN017、FN081、R04、R05、R14、R15、R17、R18、R20、R22、REVIEW02、REVIEW03、REVIEW04、REVIEW05、REVIEW06、REVIEW07、REVIEW08
- 模块07（4）：C08、C10、FN021、FN091
- 模块08（2）：C11、FN050
- 模块09（22）：C21、C22、C23、C24、C30、C31、C32、C37、C39、EV06、FN076、FN092、FN094、FN098、FN100、FN102、REVIEW01、REVIEW09、REVIEW10、REVIEW11、REVIEW12、REVIEW13
- 模块10（2）：C36、EV14
- 模块11（7）：FN072、C33、FN047、FN048、FN049、FN053、FN067

### P1-B 329业务handler逐项语义(非权限/非签收)（169；模块分布 01:17 02:3 03:4 04:13 05:3 06:21 07:42 08:6 09:44 10:5 11:8 12:3）

- takeover-05/strategyHealth（39）：09.a、09.o、09.p、09.r、41.c、41.d、42.b、44.a、45.a、45.b、48.c、48.e、49.b、49.d、49.e、49.g、51.a、51.b、51.c、51.d、53.e、FN095、FN096、FN099、FN103、FN104、FN106、FN109、FN111、FN113、FN116、FN117、SYS39、STR04、STR08、STR09、STR10、FLOW09、FLOW10
- takeover-04/reconcileLedgers（35）：11.a、11.b、13.a、30.d、30.f、30.g、40.a、C09、C27、FN022、FN023、FN024、FN025、FN026、FN027、FN028、FN029、FN030、FN031、FN032、FN035、FN036、FN037、FN038、FN039、FN040、FN042、FN043、FN044、FN045、FN046、FN097、SYS29、EV05、FLOW06
- takeover-03/radarEvents（21）：16.a、16.b、20.a、21.a、21.b、22.b、23.a、25.a、RT041、RT042、R01、R02、R03、R10、R11、R13、R16、R19、R21、R23、EV15
- takeover-02/judgeEvidence（13）：17.a、27.a、28.a、31.a、31.b、32.j、FN090、FN115、SYS05、SYS06、STR05、EV01、FLOW02
- takeover-01/classifyState（10）：04.a、04.b、FN110、MD11、MD17、MD18、MD27、SYS03、SYS04、SYS13
- takeover-02/receiptTransition（6）：C25、SYS14、SYS23、FLOW07、FLOW08、UI12
- takeover-02/poolState（5）：SYS37、EV04、FLOW01、FLOW03、FLOW04
- takeover-03/screenSources（4）：MD02、MD03、C15、OUT02
- takeover-01/dedupeBatch（4）：14.b、C28、SYS09、SYS50
- takeover-03/decisionFresh（4）：RT011、FN114、RT065、REPORT05
- takeover-03/cacheGet（3）：SYS38、FN107、SYS31
- takeover-02/acceptResponse（3）：UI06、ACT14、ACT15
- takeover-03/sectorMove（2）：FN112、RT071
- takeover-03/calcSpeed（2）：15.a、15.b
- takeover-02/validateBars（2）：MD33、FLOW05
- takeover-06/auditRecord（2）：FN041、SYS40
- takeover-06/idempotency（2）：UI13、SYS21
- takeover-06/maskSensitive（2）：C16、SYS15
- takeover-01/quotaGate（1）：MD01
- takeover-03/scheduleDue（1）：MD13
- takeover-02/uiState（1）：18.a
- takeover-04/limitFill（1）：12.a
- takeover-04/concentration（1）：SYS41
- takeover-04/sellableQty（1）：STR06
- takeover-06/configConflict（1）：C07
- takeover-04/riskAlert（1）：STR13
- takeover-06/backupManifest（1）：SYS18
- takeover-04/regressionVerdict（1）：SYS49

### P2-A FD-GET字段与免费源/核心链交叉核对映射（158；模块分布 01:27 02:4 03:65 05:10 06:9 07:12 08:5 09:7 11:19）

- 模块01（27）：FD003、FD006、FD007、FD132、FD133、FD134、FD135、FD136、FD137、FD001、FD002、FD004、FD005、FD138、FD139、FD140、FD141、FD142、FD143、FD144、FD145、FD146、FD147、FD148、FD149、FD150、FD151
- 模块02（4）：FD162、FD159、FD160、FD161
- 模块03（65）：FD116、FD117、FD118、FD119、FD120、FD121、FD122、FD123、FD167、FD168、FD169、FD170、FD171、FD172、FD173、FD174、FD175、FD176、FD177、FD178、FD179、FD180、FD181、FD182、FD183、FD184、FD185、FD186、FD196、FD197、FD198、FD199、FD200、FD201、FD202、FD203、FD204、FD214、FD215、FD216、FD217、FD218、FD219、FD220、FD221、FD222、FD223、FD224、FD225、FD226、FD227、FD228、FD229、FD230、FD231、FD232、FD233、FD243、FD244、FD245、FD246、FD247、FD248、FD249、FD250
- 模块05（10）：FD024、FD027、FD028、FD030、FD032、FD025、FD046、FD090、FD091、FD092
- 模块06（9）：FD096、FD097、FD098、FD099、FD100、FD124、FD125、FD126、FD127
- 模块07（12）：FD101、FD102、FD103、FD104、FD105、FD106、FD107、FD108、FD109、FD110、FD111、FD112
- 模块08（5）：FD013、FD014、FD015、FD016、FD017
- 模块09（7）：FD152、FD153、FD154、FD155、FD156、FD157、FD158
- 模块11（19）：FD048、FD049、FD050、FD051、FD052、FD053、FD077、FD078、FD079、FD080、FD081、FD082、FD083、FD084、FD259、FD260、FD261、FD262、FD263

### P2-B 权限契约对齐(423 RT + 329 rolePermission)（134；模块分布 01:1 02:2 03:7 04:3 05:8 06:10 07:7 08:3 09:24 11:67 12:2）

- takeover-06/rolePermission（102）：RT073、RT016、RT003、RT019、RT049、RT105、RT088、RT072、RT077、RT081、RT082、RT017、RT018、RT078、RT079、RT091、RT092、RT094、RT103、RT025、RT051、RT058、RT061、RT062、RT064、RT068、RT069、RT070、RT074、RT075、RT080、RT083、RT089、C13、C14、C34、C35、FN051、FN052、FN054、FN056、FN057、FN058、FN059、FN060、FN061、FN062、FN064、FN068、FN069、FN070、FN071、FN073、FN074、FN075、FD057、FD066、FD071、FD072、FD087、RT005、RT009、RT027、RT028、RT029、RT030、RT031、RT032、RT033、RT034、RT035、RT036、RT037、RT038、RT039、RT053、RT054、RT055、RT056、RT097、RT098、RT102、SYS07、SYS10、SYS11、SYS12、SYS16、SYS17、SYS19、SYS20、SYS22、SYS25、SYS26、SYS27、SYS28、SYS30、SYS34、SYS35、SYS36、SYS44、REPORT09、STATE07
- 423（32）：RT052、RT101、RT022、RT076、RT084、RT085、RT086、RT096、RT047、RT095、RT104、RT015、RT002、RT004、RT008、RT010、RT013、RT050、RT067、RT090、RT100、RT048、RT012、RT020、RT021、RT024、RT026、RT057、RT059、RT060、RT063、RT066

### P3-A 写链隔离干跑(FD-POST + 待后台FN)（89；模块分布 02:4 03:35 05:6 06:6 07:3 09:6 11:29）

- 模块02（4）：FD163、FD164、FD165、FD166
- 模块03（35）：FD187、FD188、FD189、FD190、FD191、FD192、FD193、FD194、FD195、FD205、FD206、FD207、FD208、FD209、FD210、FD211、FD212、FD213、FD234、FD235、FD236、FD237、FD238、FD239、FD240、FD241、FD242、FD251、FD252、FD253、FD254、FD255、FD256、FD257、FD258
- 模块05（6）：FN078、FN086、FN087、FD093、FD094、FD095
- 模块06（6）：FN082、FN083、FD128、FD129、FD130、FD131
- 模块07（3）：FD113、FD114、FD115
- 模块09（6）：FN019、FN077、FN093、FN108、FN101、FN105
- 模块11（29）：FN055、FD074、FD075、FD076、FD054、FD055、FD056、FD058、FD059、FD060、FD061、FD062、FD063、FD064、FD065、FD067、FD068、FD069、FD070、FD073、FD085、FD086、FD088、FD089、FD264、FD265、FD266、FD267、FD268

### P3-B 待验证离线模拟(ACT/UI/REPORT)（28；模块分布 10:24 12:4）

- 模块10（24）：ACT01、ACT02、ACT06、ACT07、ACT08、ACT09、ACT10、ACT11、ACT12、ACT13、ACT17、UI11、ACT03、ACT04、ACT05、ACT16、UI02、UI03、UI04、UI05、UI07、UI08、UI09、UI10
- 模块12（4）：REPORT03、REPORT04、REPORT08、REPORT11

### P3-C 签收门证据组装(不自签)（21；模块分布 12:21）

- takeover-04/signoffGate（21）：80.i、80.p、REPORT01、REPORT02、REPORT06、REPORT07、REPORT10、REPORT12、REPORT13、REPORT14、STATE01、STATE02、STATE03、STATE04、STATE05、STATE06、STATE08、SITE05、OUT01、OUT04、OUT06

## 分开统计

- 专项测试：本线未改代码，未跑（不以测试数冒充进展）。
- 实际功能：partial 715 逐项分桶完成，可独立推进顺序已定；业务代码零新增、零重复开发。
- 真实业务签收：453/1229，本线新增 0。
