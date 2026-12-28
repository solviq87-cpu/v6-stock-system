# 326 主任务 20 路之 08：P1-A 账本供数 C1 17 项（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149，
> 未合并、未部署、未推送、零新增费用、不签收、不申请交付。
> 只改 `muse-p1a-p1b-ledger26-supply` 相关 + 自己测试 + 本凭据；
> 未改中央文件（muse-live-entry/hub/dispatch-truth/live.html），
> 未改判定真源（ledger7/internal-closure/p1a-closeout 提取/
> manifest 只复用）。合成供数只到候选，不自报转完整。
> C1 17 = 账本7（C03/EV09/EV10/C04/R14/R15/R18）+ 闭环10
> （C22/C31/C37/C39/REVIEW09/REVIEW11/REVIEW13/R20/REVIEW12/C26）。

## 本波实测与修复（对抗探针原反例，修复前均实跑复现）

既有供数链（任务E）已使合成行下 17 条提取 ready/闭环 closed/
分母指纹 verified。本波逐项探针发现并修复假候选/假证据漏洞：

1. **假候选（指纹绕过）**：直用 `ledger7` 实例落账（分母指纹
   `not-registered`）时，`dispatchLedger7` 不随附 denominator，
   `ledger26Report` 凭 `ledger.state==='produced'` 判
   `denominatorVerified=true` 并给候选。修复：`dispatchLedger7`
   按编号键随附 `denominator7` 证据（未登记如实
   `not-registered`，提取 ready 不冒充指纹已验）；报告候选
   严格要求 `denominator.state==='verified'` + 闭环 closed
   （produced）/落账 produced（ready）证据齐备，最小伪造
   `{state,denominator}` 不成候选。
2. **C39 伪造 preview 步**：未预览直接 `saveC39` 会自动补一条
   未实际发生的 preview 步序证据。修复：未登记 preview 时
   保存 `undetermined`；送达回执同号幂等、异号不覆盖。
3. **行级模拟标记被归一化剥除**：C37/REVIEW09/REVIEW11/R20/
   REVIEW12/REVIEW13/C26 行内 `simulated:true` 经 norm 剥除后
   落账产出。修复：各 record 路径对原始行显式
   `simulatedMarker` 拒绝；`recordLedger7` 输入、C31 content、
   C39 config 同口径。
4. **未来账本产出**：C37 day=2099、R20 样本日 2099、C26 档案
   行日 2099 均曾 produced。修复：账本日/样本日/档案行日不得
   晚于落账时点（上海日历日，`at` 缺失不臆造时点）；REVIEW12
   planDay 未来计划日不在此列。C26 close 须 >0。
5. **同批同股双计数**：C37/REVIEW09 同批同 code 异 id 双行
   （含双 outcome）分母双计。修复：同批同股异行拒绝（含跨
   追加），同行幂等重放放行。
6. **R14 分母重放膨胀**：幂等重放使分母行集 rowCount 增长、
   duplicateCount>0、revision 递增。修复：分母行集按
   sampleId+内容去重合并，revision 只在行集真变化时递增。
7. **C31 二次写指纹停旧摘要**：同 key 二次写入行冲突被静默
   吞，分母指纹停留在旧摘要 verified。修复：每次写入独立
   行（`key#n`），指纹随新摘要更新、denominator=写入次数。
8. **C22 时序**：stoppedAt/result 时点早于 started 曾落账。
   修复：早于 started 拒绝。REVIEW12 watch 行与 noWatch 明示
   自相矛盾拒绝。

## 验证证据（本代理实跑）

- 专项 `V6_BO/test/muse-p1a-p1b-ledger26-supply.test.mjs`：
  **12/12 过**（既有 8 + wave08 新增 4：指纹绕过不成候选、
  C39 步序/回执、模拟标记/未来/双计数、R14/C31/C22 时序）。
  含 C1 17 合成供数全链 ready/closed/verified 与 B1 9 不回归。
- 关联回归：batch92（ledger26Report 消费方）、p1a-ledger7、
  p1a-internal-closure 共 **33/33 过**。未跑全量（中央攒批）。
- 三计数分开：专项新增 4 项过；C1 17 合成供数达候选条件
  （candidate-pending-external）；转完整 0/326 不变，正式
  签收 453/1229 新增 0，`countsAsReal` 恒 false。

## 剩余 / 阻断（外部，非本路可自产）

- 真实账本供数输入：后端账本/归档行集真源未供（stillNeeds），
  合成行只证明落账→派生→指纹→提取判定计算链自洽。
- 正式入口挂载归中央：`dispatchLedger7`/`loadRows` 注入
  live-entry/hub 须中央串行集成，本路未改中央文件。
- C26 capture/import 执行、C31 真实磁盘持久化、C39 真实送达
  回执、C22 后台停止实调：外部/授权执行项，本层只登记证据。
- 登录真实回包逐卡复跑、中央裁决登记、全量回归+CI 终态：
  转完整前置，未齐前 17 条只到候选。

## wave08b 增量（独立复核探针，2026-12-19 晚）

并行线 wave08 落地后独立复跑专项 12/12，并新增对抗探针
复现三处假证据（修复前实跑）：

1. **C39 预览不绑配置**：`previewC39` 不收配置，预览 A（或
   无配置预览）后保存 B 仍形成 preview->save 步序并 produced。
   修复：预览必须带 config 并登记 configHash，保存须与最近
   一次预览同哈希，否则 undetermined（串配置）。
2. **C39 送达回执串配置**：配置 1 送达后保存配置 2，
   `readC39` 仍 `deliveredClaimed=true` 沿用旧回执。修复：
   回执绑定保存时 configHash；配置变更后旧回执不冒充新配置
   送达（deliveredClaimed=false），新回执可登记、同配置异
   回执仍不覆盖。
3. **opts 覆盖落账上下文**：`readC37(batch,{day:'2099-01-01'})`
   可覆盖落账日改变判定。修复：6 处 read 的 day/code 改为
   opts 之后钉死落账值，调用方上下文不可篡改。

验证：专项 13/13（新增 wave08b 1 项，含原反例复跑）；
关联 batch92+p1a-ledger7 合跑 35/35；internal-closure+
p1a-closeout 22/22。未跑全量（中央攒批）。

口径不变：C1 17 合成供数只到候选，转完整 0/326，剩余
326，正式签收 453/1229 新增 0。中央挂载仍未通：
`muse-p1a-p1b-ledger26-supply` 目前仅测试与 batch92 引用，
hub/live-entry/pipeline 未 import，须中央串行集成把
dispatchLedger7/loadRows 接入正式入口，真实账本行集供数
仍待后端真源。

## 08 持久化闭环增量（2026-12-19 晚，20 路调度 08 号）

断点：账本26（C1 17 + B1 9）此前纯内存，重启全丢；C31
自称 persisted 实为 Map。按 p1b82 既有口径在 owner 文件
`muse-p1a-p1b-ledger26-supply.mjs` 新增
`createPersistentLedger26({storage,storageKey,maxEntries})`：

- 成功写（state=recorded，C1 16 法 + recon appendRows）以
  方法+钉死 at 的入参+收据入 SHA-256 哈希链日志，落盘成功
  才报 persisted:true + journalSeq/Hash；undetermined 不入
  日志，敏感键入参拒绝执行不落盘。
- 重启：读日志→验链→逐条重放重建→收据逐字比对；篡改/
  损坏/重放不一致 fail-closed corrupt，读与写全拒，不静默
  清空。原始 ledger7 实例不外露，防直写绕日志。
- 双实例同 storage 分歧写前拒绝覆盖并毒化；落盘失败毒化，
  毒化实例读不回显未落盘状态，以存储重建后该写不存在。
- 未注入适配器明示 persistence:'memory-only'，不冒充跨重启；
  注入 localStorage 式 {getItem,setItem} 适配器即真持久化。
- 验证：新增专项 `muse-ledger26-persistence-08.test.mjs` 5/5
  （重启恢复 C37/C31/C39/recon、篡改 corrupt、分歧/落盘
  失败毒化、敏感拒绝、memory-only），与既有 ledger26 专项
  合跑 18/18 pass。未跑全量（中央攒批）。

口径不变：本地持久化只证明本地真执行+落盘+重启回读一致，
countsAsReal 恒 false；真实账本行集真源、正式入口挂载
（中央须以注入 storage 的 createPersistentLedger26 替换裸
createP1aSupplyLedger/createReconSupplyStore）、真实回包、
中央裁决仍外部。转完整 0/326，剩余 326，签收 453/1229
新增 0。未推送、未合并、未部署，待中央统一攒批推送 #1149。

## 08下一波：正式入口挂载持久化账本26 + 重启重放（2026-12-19 晚）

遗留断点（上节）：正式入口未挂载，`dispatchLive('C03')` 实测
`ledger.state='not-supplied'`（p1aLedger7 未注入）。本波接通：

- `muse-live-entry.createLiveEntryMount` 新增挂载选项：
  `ledger26`（宿主实例，形状校验）/ `ledger26Storage` /
  `ledger26StorageKey` / `ledger26MaxEntries` / `ledger26Config`；
  mount 持单实例 `createPersistentLedger26`，坏适配器登记
  error 如实未供给不崩入口，未供给 `ledger26Supply()=null`。
- `muse-live.html` 正式页注入探活可写的 `window.localStorage`
  （隐私模式/禁用传 null → 明示 memory-only 不冒充跨重启）。
- 写面角色门：落账方法（`LEDGER26_MUTATORS` 导出清单）只认
  服务端会话 edit，view/未知/异常拒绝不执行不落盘；读面透传。
- 派发回读：26 条编号 `dispatchLive` 自动供只读门面
  `c1.ledger7Read`（供数层新增，原始 ledger7 写面不外露；
  corrupt/poisoned/diverged 守卫同口径 fail-closed）为
  `opts.p1aLedger7`，executionSupply 显式供给优先不覆盖；
  结果附 `ledger26` 挂载状态（计数/持久口径，不回显日志行）。
- 身份清除不清日志（清了即丢账），`clearRealPayloads` 如实
  标注 `ledger26Retained:true`，不冒充已清。

验证：新增专项 `muse-ledger26-live-entry-08.test.mjs` 6/6
（edit 落账 C03/C37/recon 11.a → 新 mount 同 storage 重启
重放 journalEntries=3、C37 produced、派发 C03 ledger
produced；view/未知写拒绝零落盘；未供给/memory-only/坏
适配器/坏宿主实例标注；日志篡改重启 corrupt 派发不报
produced；身份清除 retained；正式页静态守卫）。关联合跑：
ledger26 供数+持久化+live-entry 共 31/31，正式入口 e2e+
UI 恢复+架构接线 14/14。未跑全量（中央攒批）。

口径不变：本地 localStorage 账本只证明正式入口挂载+落盘+
重启重放链，countsAsReal 恒 false；真实账本行集真源、真实
登录回包逐卡、真机 localStorage/视口、中央裁决仍外部。
转完整 0/326，剩余 326，签收 453/1229 新增 0。未推送、
未合并、未部署，待中央统一攒批推送 #1149。

## 08再下一波：账本26真实行集真源核对（2026-12-19 晚）

核对方法（不造数据）：①全仓搜真实回包/归档行文件——本地源仅
2 个 JSON（`fayo-card40-offline-archive-20261219.json` 自述
"本地无真实回包归档样本"、`batch71-line08-sample` 为行情字段
样本），无账本行集文件；②逐编号查登记路由
（`p1aSourceRouteFor` 实跑）与空载荷 missing；③真实注入凭据
`fayo-real-injection-326-20261219.md`：C1 17 全 missing
（账本供数输入缺）、B1 9 全 incomplete-denominator（真实全集
行+分母指纹缺），consumed 9 项均为 FD 字段非账本26；
④空账实跑 coverage：ledger7 recorded 全 0、闭环10 supplied
[]、B1 supplied []、ledger26Report candidateCount 0。
测试中行集均为合成（文件自述），不计真实。

**结论：26/26 无真实回包/归档行，真实行集真源 0 条。**
逐项缺口（真源须主工程后端/登录会话供，本地不可自产）：

| 编号 | 登记路由 | 缺的真实行集 |
|---|---|---|
| C03 | 七池路由（quant-picks 等） | 七池真实回包：各池 denominator/分页/代码行/日期 |
| EV09 | 无 | poolId/modelVersion/learningProfileDay 真实学习档案 |
| EV10 | 无 | input/kept/invalidated 真实代码集 |
| C04 | /api/auction-review | code/auctionDay/frozenSignal/nextTradingDay 真实竞价复盘 |
| R14 | 无 | runId/日志行/startedAt/lastLineAt 真实运行日志 |
| R15 | 无 | strategyId/paramKeys/scanning/lastScanAt 真实扫描状态 |
| R18 | 无 | day/信号集 hit 标记真实信号账本 |
| C22 | /api/backtest/result | 真实回测 taskId/结果行/停止回读 |
| C31 | /api/research/cache-ledger | 真实缓存扫描/确认/写入/回读账本 |
| C37 | /api/decision-center | decisionId/batchId/version/逐股 outcome/arrived 真实行 |
| C39 | /api/investment-assistant | 真实配置/历史/送达回执 |
| REVIEW09 | 无 | day/batchId 逐股 selected/hit 真实复盘行 |
| REVIEW11 | 无 | strategyId 逐样本 win/returnPct 真实样本 |
| REVIEW13 | 无 | archiveId/source/档案行真实历史档案 |
| R20 | 无 | 逐样本 strategyId/returnPct/day 真实排行样本 |
| REVIEW12 | 无 | day/planDay/watch 行真实明日计划 |
| C26 | 无 | code/provider/档案行真实采集档案（capture/import 另需授权） |
| 11.a | —（loadRows 注入） | 普跌日全名册扩散全集行+分母指纹 |
| 11.b | — | 普跌策略暴露/过滤全集行（分母=通过集） |
| 13.a | — | 涨停拥挤全集行（分母=命中集） |
| 30.d | — | 板块恢复顺序全集行 |
| 30.f | — | 核心股恢复顺序全集行 |
| 30.g | — | 策略信号恢复顺序全集行 |
| 40.a | — | 机会容量/可成交性全集行+正式阈值 |
| STR04 | — | 市场分层样本收益风险全集行 |
| STR09 | — | 当时名册（幸存者偏差）全集行 |

可部分借力的真实行情（不等于账本行）：2026-12-18 新浪收盘
报价/K线（600000 等）已归档于 real-injection/batch71 样本，
只能喂 FD 字段；C26/REVIEW13 档案行、EV10 代码集若以行情
拼凑即冒充后端档案/候选真源，禁止。B1 用 12-18 全名册收盘
行构造只能验复算算法（criteria-C 口径），不能替代当时全集。

口径不变：转完整 0/326，剩余 326，签收 453/1229 新增 0。
解锁条件单一：主工程提供上述路由登录真实回包/全集样本导出
（含分母指纹与正式阈值），届时经 recordLedger7/recordRows/
appendRows 落账复跑即可逐项转候选；在此之前不合成冒充。
未推送、未合并、未部署，待中央统一攒批推送 #1149。

## 08再下一波：解锁清单交接格式 + 本地落账入口合成全链复跑

- 交接清单：`fayo-ledger26-handoff-08-20261219.md`（26条逐项
  路由/分母口径与三指纹/阈值/样本导出字段/落账入口），机器
  可读真源 `LEDGER26_HANDOFF`/`ledger26Handoff()` 导出于
  `muse-p1a-p1b-ledger26-supply.mjs`，C1 路由取
  `p1aSourceRouteFor`、B1 分母口径取 `RECON_DENOMINATOR_BASIS`，
  专项守卫不漂移；未登记路由 11 条、待定版阈值明示。
- 全链复跑：正式入口挂载（edit）合成 26 条 29 写全
  recorded+persisted → 重启重放 → `ledger26Report`
  candidateCount=26（缺一条 25、空 0），countsAsReal=false。
- 复跑修复真缺陷：敏感键子串正则误杀 11.b `passedFilter`
  致其经持久化入口永不能落账，改整键/后缀匹配，apiKey 仍拒绝。
- 验证：新增 `muse-ledger26-handoff-08.test.mjs` 2/2；关联
  供数+持久化+live-entry+交接合跑 26/26。未跑全量（中央攒批）。
- 口径不变：真实回包/全集 0 条，转完整 0/326，剩余 326，
  签收 453/1229 新增 0。未推送、未合并、未部署，待中央攒批 #1149。
