# P1-B handler169 新方式分类与简单项补齐（2026-12-19）

基线：batch81 后本地最新代码；169 编号真源
`fayo-parallel-b-1229-partial-20261219.md` 附录 P1-B，标题/handler
以 `muse-wiring-runtime.mjs` C329_BINDINGS 为准。只改独占文件：
新增 `V6_BO/public/nova/muse-p1b-handler-complete.mjs` 与本文件，
未改共享派发/正式入口/他人模块。未合并、未部署、不签收、零新增费用。

## 分类口径
- 简单：给定结构化输入，纯离线判定/复算/状态机即可完全决定标题语义。
- 中等：离线样本复算框架可做，结论依赖样本量/真实样本/契约词表，
  现有底座（batch68 对账/策略健康、batch71 classify10/evidence13/
  雷达研究8/策略研究21、batch72 派发）只到 partial 内部加固。
- 复杂：后端 POST 真实执行/回读、路由权限、权威账本、真机、飞书实发、
  长稳基础设施，离线代码不能冒充完成。

## 简单 56（本批补齐转代码完整）
15.a、18.a、C07、C09、C16、C25、C27、C28、EV01、EV04、EV05、EV15、FLOW01、FLOW02、FLOW03、FLOW04、FLOW05、FLOW06、FLOW07、FLOW08、FLOW09、FLOW10、FN041、FN112、MD01、MD02、MD03、MD11、MD13、MD27、MD33、OUT02、REPORT05、STR06、STR08、STR10、STR13、SYS03、SYS05、SYS06、SYS09、SYS13、SYS14、SYS15、SYS18、SYS21、SYS23、SYS29、SYS37、SYS38、SYS39、SYS40、SYS41、SYS49、UI12、UI13
实现：`dispatchP1bSimple(id,payload)` 逐编号 handler，复用既有
quotaGate/validateBars/screenSources/cacheGet/sectorMove/calcSpeed/
scheduleDue/concentration/sellableQty/tradeCost/regressionVerdict/
noLookahead/maskSensitive/auditRecord/backupManifest/configConflict/
idempotency 底座，叠加逐编号字段勾稽与复算（FLOW01–10 阶段对+
样本/代码/冻结哈希三键同源、SYS29 守恒与仓位复算、EV04 全集
勾稽、FN112 宽度计数、REPORT05/MD13 覆盖与 10 分钟时效、
STR13 衰减告警且禁自动晋级等）。缺输入 unknown、违规 rejected、
齐备 code-complete；acceptance 恒 not-formally-accepted。
代码完整 ≠ 正式签收：真实回包、正式入口集成、签收仍归外部。

## 中等 63（剩余）
09.a、09.o、09.p、09.r、41.c、41.d、42.b、44.a、45.a、45.b、48.c、48.e、49.b、49.d、49.e、49.g、51.a、51.b、51.c、51.d、53.e、STR04、STR09、11.a、11.b、13.a、30.d、30.f、30.g、40.a、16.a、16.b、20.a、21.a、21.b、22.b、23.a、25.a、R01、R02、R03、R10、R11、R13、R16、R19、R23、17.a、27.a、28.a、31.a、31.b、32.j、STR05、04.a、04.b、MD17、MD18、SYS04、14.b、SYS50、15.b、12.a
剩余原因：研究型标题需历史全样本/长周期与最小样本门槛，
R01–R23（除 R21）需原 24 项对应真实回包逐项核，classify 余项
（04.a/04.b/MD17/MD18/SYS04）需历史名册/日线真实样本。

## 复杂 50（剩余）
FN095、FN096、FN099、FN103、FN104、FN106、FN109、FN111、FN113、FN116、FN117、FN022、FN023、FN024、FN025、FN026、FN027、FN028、FN029、FN030、FN031、FN032、FN035、FN036、FN037、FN038、FN039、FN040、FN042、FN043、FN044、FN045、FN046、FN097、RT041、RT042、R21、FN090、FN115、FN110、C15、RT011、FN114、RT065、FN107、SYS31、UI06、ACT14、ACT15、RT071
剩余原因：FN 类 POST 后端执行与回读、RT 路由权限、R21 飞书实发、
C15 设备授权、UI06 验证码、ACT14/ACT15 双端真机、SYS31 长稳。

## 完成/剩余
- 完成（代码完整）：简单 56 条，编号见上。
- 剩余：中等 63 + 复杂 50 = 113 条，编号见上。
- 正式签收仍 453/1229，新增 0；1229 分布未变，不申请交付。
- API sol：gpt-5.6-sol 单次小审查 615 tokens，空返回，如实记录，
  未重试控额度；本地实施。
