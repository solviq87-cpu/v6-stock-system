# 15号蒸馏：回测/模拟撮合/账户风控（2026-12-19）

范围：vn.py、RQAlpha、Backtrader、QuantConnect LEAN。只读公开资料，
未下载、未运行外部代码；成果在 #1149 本地源，待统一攒批推送，
未合并、未部署、零新增费用。326 转完整 0、还剩 326，不虚报。

## 许可证（先核实）
- vn.py（VeighNa）：MIT，可商用；复制须保留声明。本批未复制代码。
- LEAN：Apache-2.0。本批未复制代码。
- RQAlpha：非商用限制，商用须米筐许可——只借鉴公开机制、独立实现。
- Backtrader：GPL-3.0 且主仓长期停滞——只借鉴机制，不引入代码/依赖。

## 蒸馏机制 → 绯曜缺口 → 落地
| 机制（来源） | 绯曜现状 | 本批落地 |
|---|---|---|
| 事前风控：下单流量/单量/撤单上限（vn.py risk manager） | 有权限/判定层，无统一事前风控执行守卫 | `preTradeRiskCheck`：整手100、现金、T+1可卖量、单量/流量/撤单上限，缺数据=未判定不放行 |
| 事件驱动订单状态机、数据订阅时序（LEAN） | 判定层强、执行层隔离 | 次根撮合时序语义：信号确认后第一根已完成K开盘成交 |
| 次根撮合/交易日历/停牌涨跌停不成交（RQAlpha/Backtrader 机制） | 费用滑点判定已有（takeover-04），缺撮合守卫 | `nextBarFill`：同根/确认前/未完成K拒绝，停牌、涨停买、跌停卖不成交，滑点 bps 明示 |
| 账户记账/双账守恒 | muse-paper-equity、账本隔离已有 | 不重复开发；本批守卫供模拟盘/回测调用，中央接线待攒批 |

对应原编号（代表，逐号由中央绑定）：C10、C27、FN019、FN106/FN109、
SYS28/SYS29。模块建成≠编号转完整，须真实回包/中央裁决另计。

## 文件与验证
- `V6_BO/public/nova/muse-distill15-backtest-risk.mjs`（独立实现）
- `V6_BO/test/muse-distill15-backtest-risk.test.mjs`：2/2 pass
  （现金/T+1/整手/流量；防未来/未完成K/涨跌停/停牌反例）

## 不引入
整仓/Python 重栈、券商网关与真实下单、对方策略阈值、GPL/非商用代码。
未验：中央 hub/正式入口接线、真实历史回放对账、盘中模拟盘闭环。

## 下一波：接模拟双账闭环（2026-12-19 晚）
- `simulatePaperOrderLoop`（同文件）：derivePaperOrder 双账组装 →
  preTradeRiskCheck 事前风控（findings 现金/T+1 阻断撮合不吞单）→
  nextBarFill 次根撮合 → 限价保护（买 fill>限价/卖 fill<限价不成交）
  → tradeCost 费用后现金复核 → 账目投影（persisted:false，买入
  新股 T+1 可卖不变、卖出扣可卖）。串股 K、拒绝载荷 K、真实交易
  意图、未完成 K 均不成交。execution 恒 none-evidence-only、
  countsAsReal=false，零网络/下单/写操作，投影非成交回执。
- preTradeRiskCheck 账户证据按方向要求（买须现金/卖须可卖），
  买入 sellableQty=null 不再误杀；相关证据缺失仍未判定。
- 本模块已接判定真源 payloadRejection（K 线载荷拒绝检查），
  架构门禁 muse-architecture-convergence 13/13。
- 验证：新增 muse-distill15-paper-loop.test.mjs 3 项（买/卖闭环
  + 六类阻断），与 distill15/core-order/agent11 合跑 16/16 pass。
- 未验：中央 hub/正式入口调用本闭环、真实双账回包+真实 K 回放
  对账、盘中模拟盘落账回读。326 转完整 0、还剩 326，不虚报。

## 再下一波：红队中3组整改（2026-12-19 晚）

原反例先复现（修复前）：可卖600卖50碎股 `allowed`、卖50.5股亦
`allowed`；未排序K `[{300,open12},{200,open11}]` 确认150取到300
价12（错过次根200）；滑点20000bps（200%）卖出成交价 **-11**、
买入33。

修复（仅 `muse-distill15-backtest-risk.mjs`）：
1. 碎股卖出：A股非整手卖出只能一次性全部卖出——
   `qty%100!==0 && qty!==sellableQty` 拒绝
   `sell-odd-lot-must-clear-all`（可卖50卖50、可卖650卖650合法；
   650卖550拒绝）；qty 须安全整数（50.5 未判定），可卖量须
   非负安全整数否则账户证据未判定。
2. 未排序K：次根改取确认后 `startAt` 最小一根，与数组顺序无关；
   最早一根未完成不跳更晚已完成K；同刻多根口径冲突
   `next-bar-conflict` 未判定不任选造价。
3. 滑点：显式给值须 `0<=bps<10000`，200%/100%/负/NaN 一律
   `slippage-out-of-range` 未判定，不静默归零；成交价再守
   有限正数 `fill-price-invalid`。

验证：新增永久回归「红队中3组」1项（含合法清仓碎股、最早未完成、
同刻冲突、滑点边界）；distill15 两文件 6/6、关联 core-order+
agent11 11/11 pass；原反例复跑：碎股卖50 rejected、未排序取
200价11、滑点200% undetermined。326转完整0、剩余326，签收新增0；
本地 #1149 源待统一攒批推送，未合并未部署。

## 再下一波：真实历史K回放对账模拟闭环（2026-12-19 晚）

行情唯一来源（不造数据）：`batch71-line08-sample-20261219.json`
腾讯日K + 新浪量股数，600000 浦发银行 2026-12-16/17/18 三根
（12-18 开10.50 高10.57 低10.36 收10.41，与双源报价一致）。
测试直接读该样本文件组装 bars，不抄价格、不补K；初始现金
100000 为隔离模拟假设，非真实账户。新增 `replayPaperHistory`
（同模块）：确认日→次根真实开盘撮合→限价保护→tradeCost 费用
→现金/持仓/可卖投影（买入次日解锁 T+1）→逐笔对账 checks；
确认日不在样本/末日无次根未判定不虚构下一交易日，任一笔阻断
即停不继续造价，投影 persisted:false、countsAsReal=false。

逐笔对账实跑：
| 确认日 | 成交日 | 方向 | 成交价(次根开盘) | 金额 | 费用(佣/印/过) | 现金后 | 持仓/可卖 |
|---|---|---|---|---|---|---|
| 12-16 | 12-17 | 买1000 | 10.35 | 10350 | 5.10(5/0/0.10) | 89644.90 | 1000/0 |
| 12-17 | 12-18 | 卖1000 | 10.50 | 10500 | 10.36(5/5.25/0.11) | 100134.54 | 0/0 |

checks 全 true：成交价=次根开盘（≠确认日收盘）、金额/现金分位
守恒、OHLC 区间、量手/股口径差如实披露（12-17 差 -1 股、
12-18 差 +14 股，手取整容差内）。阻断反例：12-18 确认无次根
undetermined 零成交、买入同日卖 T+1 阻断、限价未达、量口径
冲突（+10万股）、串股K 均不回放。
验证：新增 muse-distill15-replay.test.mjs 2 项，distill15 三文件
8/8 pass。未验：中央 hub/正式入口调用回放、真实双账回包注入、
更长真实K序列（样本仅3根）、盘中模拟盘落账回读。
326 转完整 0、还剩 326，签收新增 0；本地 #1149 源待统一攒批
推送，未合并未部署。

## 再下一波：模拟回放接 hub/正式入口调用面（2026-12-19 晚）

探针先复现缺口：hub 只有 `DISTILL_MODULES.backtest15` 命名空间
注册（`DISTILL_WIRING.formalEntryWired=false`），无命名消费口；
正式入口 `createLiveEntryMount` 无回放方法；入参带
`countsAsReal/persisted/realAccount/accountId/execution:'real'`
时被静默忽略照跑（结果标注虽恒 false，声明未被显式拒绝）。

落地（追加式，不改回放核心口径）：
- hub `runPaperReplayIsolated` + `PAPER_REPLAY_WIRING`
  （`muse-integration-hub.mjs` 尾部）：唯一命名消费口。入参
  白名单（code/bars/intents/initialCash/initialHoldings/
  initialSellable/limits/rates/slippageBps/barsSource）经属性
  描述符读+structuredClone 克隆，accessor/不可克隆 fail-closed
  不触发 getter；真实账户类声明（countsAsReal/persisted/
  realAccount/isRealAccount/accountId/realTrade/liveTrade/
  execution/formallyAccepted/signoff/responseVerified）出现即
  rejected 零回放、值不回显。结果恒隔离标注：countsAsReal/
  persisted/realAccount/success/responseVerified 恒 false、
  execution='none-evidence-only'、signoffDelta 0、isolation
  明示假设账非真实账户未落账；barsSource 未申报如实标
  「未申报」不升级。不进 INTEGRATION_WIRED 计数、不认领
  dispatchIntegrated 编号。`DISTILL_WIRING.formalEntryWired`
  仍 false（其余蒸馏模块未接正式入口，不因本口改口径）。
- 正式入口 `mount.paperReplay(input)` +
  `mount.paperReplaySummary()`（`muse-live-entry.mjs`）：只经
  hub 消费口；不读注入真实回包、不取会话 role/accountId、
  不落账，sourceKind='caller-supplied-isolated'。

验证：新增 `muse-distill15-replay-hub-entry.test.mjs` 3 项
（hub 口真跑 batch71 真实K逐笔守恒+隔离标注、mount 消费且
注入回包现金/宿主 accountId 不进账目结果、六类真实声明+
accessor getter 零触发+畸形入参+末日无次根 fail-closed）；
与 distill15 三文件、distill-hub-registration、live-entry、
architecture-convergence 合跑 **33/33 pass**。

未验/如实剩余：muse-live.html 页面 UI 区未接回放展示
（PAPER_REPLAY_WIRING.pageUiWired=false，冻结 UI 归 09 号/
中央串行）；真实双账回包注入回放、更长真实K序列、盘中
模拟盘落账回读未验。326 转完整 0、还剩 326，签收新增 0；
本地 #1149 源待统一攒批推送，未合并未部署。

## 再下一波：回放页面 UI 区接线（2026-12-19 晚）

探针先复现缺口：`muse-live.html` 内 paperReplay 引用 0 处，
`PAPER_REPLAY_WIRING.pageUiWired=false`——回放只到 hub/入口
调用面，页面模拟区无展示，用户无从在正式入口跑/看回放。

落地（追加式，不改回放核心/hub 隔离口径）：
- `muse-live.html` secCoreChain（模拟盘/核心链区，C10/C27 与
  「模拟盘」二级目录既有直达区）新增「模拟盘隔离回放（假设账，
  非真实账户）」子区：`inPaperReplay` JSON 输入 +
  `btnPaperReplay` + `outPaperReplay`。只经
  `liveEntry.paperReplay(input)`（hub 唯一消费口）运行，
  页面不直摸 `replayPaperHistory/runPaperReplayIsolated`，
  不读已取/注入真实回包、不取会话身份/账户、不落账不下单。
- 假设账标注三处恒显（子区标题、说明、结果头）+ 结果恒列
  countsAsReal/persisted/realAccount/success/responseVerified
  =false、execution=none-evidence-only、signoffDelta=0；
  逐笔表（确认日/成交日/方向/数量/限价/次根开盘成交价/金额/
  费用佣印过/现金后假设账/持仓可卖/对账 checks）+ 期末投影
  （假设账，末根收盘不作估值收益结论）+ barsSource 来源申报
  （未申报如实）。全部字段 esc 转义。
- 畸形 JSON/非对象未判定零回放；真实账户类声明经 hub 口整单
  拒绝零回放、身份值不回显；改输入即清旧结果，
  `invalidateDerived`（刷新/身份/换股）同清 outPaperReplay，
  旧回放不跨身份残留。
- hub `PAPER_REPLAY_WIRING.pageUiWired=true` +
  `pageUi='muse-live.secCoreChain.paperReplay'`；仍不进
  INTEGRATION_WIRED 计数、不认领编号、signoffDelta 0，
  `DISTILL_WIRING.formalEntryWired` 口径不变。

验证：新增 `muse-distill15-replay-page-ui.test.mjs` 1 项
（假 DOM 真点击：batch71 真实K样本逐笔展示次根开盘价/对账/
期末投影+假设账标注、改输入清旧、accountId 拒绝不回显、
畸形/非对象/空输入零回放、barsSource 注入标记转义）；
distill15 五文件 12/12，关联 live-entry/ui-restore/
architecture-convergence 22/22 pass。

未验/如实剩余：独立模拟盘页（资产簿/委托成交/双账面）仍未
接通，本区为核心链模拟区内隔离回放展示，不冒充独立页；
真实双账回包注入回放、更长真实K序列、盘中模拟盘落账回读、
真机双端视口未验。326 转完整 0、还剩 326，签收新增 0；
本地 #1149 源待统一攒批推送，未合并未部署。

## 再下一波：新浪真实日K 60根长序列隔离回放对账（2026-12-19 晚）

真实取数（不造数据）：经既有 `fetchSinaKline('sh600000',240,
datalen=60)` 真实请求新浪 CN_MarketData.getKLineData，60/60 根
2026-09-18→2026-12-18 全 closed 落盘样本
`fayo-distill15-sina-daily60-sample-20261219.json`（含取数时刻、
adjust=sina-unverified 如实标注，复权未核不与未复权混算结论）。
序列核验：无周末K、日期严格递增、OHLC 区间、量手=股/100；
国庆长假缺口 09-30→10-08 真实存在；尾3根（12-16/17/18）OHLC
与 batch71 腾讯日K逐项一致、量手为股数取整，双源互证。

探针先复现两缺陷并修复（`replayPaperHistory`）：
1. 非法日历日K（2026-02-30→02-31）此前照常回放成交 → day 须
   `isStrictDateString` 真实日历日。
2. 声明 barState='forming' 的未完成K此前被硬编码 completed 作
   次根成交 → barState 非 closed 整批未判定零回放。

回放实跑（初始现金100000、限价=确认日收盘±10% 均为隔离模拟
假设，非真实账户/非策略信号；6笔跨长假多轮买卖）：
| 确认日 | 成交日(次根) | 方向/量 | 成交价(次根开盘) | 金额 | 费用 | 现金后 | 持仓/可卖 |
|---|---|---|---|---|---|---|---|
| 09-30 | 10-08 | 买1000 | 9.45 | 9450 | 5.09 | 90544.91 | 1000/0 |
| 10-23 | 10-26 | 卖1000 | 9.48 | 9480 | 9.83 | 100015.08 | 0/0 |
| 11-06 | 11-09 | 买2000 | 9.94 | 19880 | 5.20 | 80129.88 | 2000/0 |
| 11-27 | 11-30 | 卖2000 | 10.48 | 20960 | 15.93 | 101073.95 | 0/0 |
| 12-11 | 12-14 | 买1000 | 10.31 | 10310 | 5.10 | 90758.85 | 1000/0 |
| 12-16 | 12-17 | 卖1000 | 10.35 | 10350 | 10.28 | 101098.57 | 0/0 |

逐笔 checks 全 true（成交价=次根真实开盘、金额/现金分位守恒、
量口径差≈0、卖出含印花买入不含、买入当日可卖0），测试内独立
复算现金链/持仓与模块期末投影一致（现金101098.57、持仓0；
该数字为假设账回放结果，不作策略收益结论）。阻断：非法日历日、
forming 末根、末日（12-18）确认无次根均零回放不造K。

验证：新增 muse-distill15-replay60.test.mjs 3 项，distill15
六文件合跑 15/15 pass。未验：真实双账回包注入、盘中模拟盘
落账回读、复权口径核对（sina-unverified）、真机。326 转完整 0、
还剩 326，签收新增 0；本地 #1149 源待统一攒批推送，未合并
未部署，零真实交易。

## 闭环机制：七编号逐号组装（2026-12-19 晚，不换任务）

新模块 `muse-distill15-paper-closure.mjs` `runPaperClosure15`：
组装双账组装→风控/次根撮合/费用/投影→真实60根K回放对账→
内存/磁盘账本权益勾稽→隔离/守恒反例，一次跑通逐号登记
localClosed 与 lastStep（还差最后一步、具体缺什么）。
真实双账缺列外部（dualLedgerSource 如实标注 isolated-sample
不升级），countsAsReal 恒 false、signoffDelta 0，不认领转完整。

逐号结果（隔离双账样本+真实K+注入 storage 实跑）：
| 编号 | 本地链 | 最后一步（外部） |
|---|---|---|
| C10 模拟盘 | 双账→风控→撮合投影通，切账户 missing 不串显 | 真实 /api/paper+/api/paper/ledger 双账回包+盘中落账回读 |
| C27 权威账本 | 单侧账本 missing 不拼接，kind/source 恒定 | 研究/申报/模拟三账真实回包互核 |
| FN019 回测启动 | 计划校验+真实K回放执行通（2笔，期末现金100015.08） | POST /api/backtest 后端启动+结果回包 |
| FN106 内存账本 | 权益勾稽通（equity=100015.08） | 后端 cache-ledger 真实回包字段核对 |
| FN109 磁盘账本 | 注入 storage 落盘读回全等 | 后端 disk-ledger 真实回包字段核对 |
| SYS28 隔离 | 真实意图 invalid、execution 恒 none | 四面真实配置核查 |
| SYS29 守恒 | 现金链守恒、仓位复算、可卖零卖出拒绝 | 真实账本守恒/仓位回包复算 |

口径如实：FN106/FN109 在 326 台账隔离层，其余五号不在 326
台账（属已完整/签收侧口径，中央核对）；本批本地闭环 7/7
不等于转完整，326 还剩 326、转完整 0、签收新增 0。
验证：新增 muse-distill15-paper-closure.test.mjs 1 项，关联
distill15 六文件+core-order+agent11 合跑 27/27，架构门禁
13/13（含新模块接判定真源、弱 ok 判定清零）。
本地 #1149 源待统一攒批推送，未合并未部署，零真实交易。

## 续记 2026-12-19 23:03 弱ok架构门整改+FN106/FN109裁决材料
- paper-closure 顶层 ok 外部未清恒 false（localOk/verdict/externalRemaining 单列），SYS29 拒绝判定走 payloadRejection 真源，FN106 空 entries 不空真，FN109 读回解析+字段一致。
- 验证：paper-closure 2 + architecture-convergence 13 + batch83 合跑 25/25；distill15 全系 17/17。
- 裁决材料：fayo-15-fn106-fn109-adjudication-20261219.md。真正完整 0，326 剩余 326，真实双账/后端回包外部。
