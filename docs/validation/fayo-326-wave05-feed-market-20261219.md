# 326 主任务 20 路之 05：字段供数·行情类 B4（2026-12-19 晚）

> 本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 未推送、未合并、未部署、不签收、不申请交付，零新增费用，未调用
> 付费 API。只改 owner 文件 `muse-p2a-producer-feed.mjs`（含与并行
> 「模块5」适配段共存，未覆盖其内容）+ 自己测试
> （`muse-p2a-producer-feed-market.test.mjs` 新增、
> `muse-p2a-producer-feed.test.mjs` 一处断言更新）+ 本凭据。
> 未改中央文件（live-entry/hub/dispatch-truth/live.html）、未改
> complex52/fdget158 本体（并行线一度把 complex52 改出语法错误，
> 其自行修复后复跑通过，本路未触碰）。

## 方法（真实 2026-12-18 历史，经 producer-feed 供数入口）

此前批次 b 的 consumed 15 是手工拼路由表经正式入口派发；
producer-feed 统一供数入口只有合成样本测过。本路把真实历史
原始形状映射进 producer-feed `sources`，逐条判定 B4 45：

- 新增 `marketSourcesFromHistory(history)`：新浪报价行/东财
  push2ex 池行/新浪日K 行 -> sources；`feedB4MarketHistory`
  输出 45 条逐条报告（证据等级/supplied/deepState/shapeState/
  blockers/missingReason）。导出分区 `B4_MARKET_EVIDENCE`(16) +
  `B4_BACKEND_MISSING`(29)，互斥合计 45。
- 真实取数（串行，免费源；并行取数 15s 超时为批次 b 已登记坑，
  本路首跑复现后改串行）：fetchedAt 2026-12-19T14:16:00.623Z，
  交易日 2026-12-18 收盘。新浪 17 报价（12 股 + 5 指数：上证
  3619.74、深证成指 10722.548、创业板指 2338.389、沪深300
  3990.6961、科创50 1343.896）+ 腾讯 12 股现价交叉差全 0 +
  东财涨停池 50 / 炸板池 17 / 跌停池 12 + 新浪 600000 日K 30
  （末根 2026-12-18 收 10.41、量 49,476,486 股）+ 新浪池代码
  名册 67/67（与东财池行名称零不一致、池价与新浪价差 0、
  日期全 2026-12-18）。录制值固化为自己测试夹具并标注来源。
- 诚实边界：quant/auction/intraday/dashboard 为样本股、非后端
  池成员（sample-pool 单列）；watch/radar 截取（最早封板
  10/20）为适配器选择，行源于真实涨停池；matches 只派生
  totalSignals=67 真实行数，totalScanned/totalStocks 不臆造；
  kline 成交额仅末行同日报价 reported 516,867,852 元，其余
  29 行 null 不估算；breadth 无全市场涨跌家数真集不供（池计数
  不冒充 upCount，C3 FD119 仍 missing）；roster 不自派生，只认
  样本股新浪名 + 调用方外部名册，池行自身名称不入 roster 自证；
  后端真值（holdings/pick-review/closeSession/receiver/evidence/
  政策/diag/config/lock）一律不供。

## 结果：B4 45 逐条（consumed 15 / undetermined 1 / missing 29）

与批次 b consumed 集合完全一致（同一真实历史、不同供数路径
互证）；consumed ≠ 转完整，转完整仍 **0/326，剩余 326**，
正式签收 453/1229 新增 0。convertibleCandidate 15 仅为候选，
待中央裁决（FD024/FD138 候选口径同批次 b）。

| 编号 | 路由 | 判定 | 证据等级/缺失原因 |
|---|---|---|---|
| FD138 | /api/state | consumed | strong 指数 observation 双源 |
| FD160 | watch | consumed | strong 涨停池行名+外部名册核 |
| FD024 | /api/kline | consumed | strong 日K 量+单位 |
| FD025 | /api/kline | consumed | strong 末行额 reported（29 行 null 如实） |
| FD116 | /api/shortline | consumed | strong 涨停池 50 |
| FD243 | /api/wash-trend | consumed | strong 炸板池 17 |
| FD141 | /api/state | consumed | strong radar=涨停池封板时点 |
| FD161 | watch | consumed | weak condition 契约可省略、实际缺席 |
| FD140 | /api/state | consumed | sample-pool 样本股行，非后端 dashboard |
| FD178/FD182 | quant-picks | consumed | sample-pool 池资格未经后端核验 |
| FD196/FD200 | auction-resonance | consumed | sample-pool 同上 |
| FD225/FD229 | intraday-strong | consumed | sample-pool 同上 |
| FD173 | /api/v6/matches | undetermined | items 67 真实行，coverage 分母后端真值缺失 |
| FD101/FD105 | holdings | missing | 持仓归档真值，行情价不造持仓（06 路） |
| FD157/FD158 | pick-review | missing | 冻结价/窗口后端归档，收盘价不冒充冻结价 |
| FD126 | receiver | missing | focus 用户配置真值，涨停池不冒充 |
| FD092/FD096 | evidence/政策 | missing | 研究归档/政策后端真值 |
| FD006 | diag | missing | diag.financial 后端诊断真值 |
| FD149/FD150 | state | missing | closeSession 后端会话真值，行情不拼会话 |
| FD262/FD263/FD259/FD260 | config | missing | 配置/版本/writable 后端真值（06 路） |
| FD048–FD053 | lock/status | missing | 权限标志后端真值（03/04 路） |
| FD077–FD079 | lock/phone | missing | 绑定/脱敏后端真值（03/04 路） |
| FD080–FD084 | lock/devices | missing | 设备真值后端（03/04 路） |

## 反例复跑中发现并修复的供数缺陷（producer-feed 内）

1. 旧报价仍 consumed：样本股报价日期改旧一日后，FD182/200/229
   此前仍 consumed。修复：observation.tradeDay 与供数 tradeDay
   不一致时不挂池行、不补持仓价，缺供数如实 missing。
2. 旧候选行仍 consumed：摘掉旧报价后 FD178/196/225 候选行
   tradeDay 旧仍 deep consumed。修复：候选/watch/radar 行日期
   与供数 tradeDay 不一致记 missingInputs（不计 supplied），
   报告 consumed 须 supplied+deep consumed 双齐。
3. 空池冒充供数：空历史此前 9 条 deep 非 missing（空数组
   ok-empty）。修复：mapper 无真实行时整键不供，空历史
   45 全 missing。
4. roster 同包自证：池行名称入 roster 时串名反例测不出。
   修复：roster 只认异源名册；串名（002045 改名）-> FD116
   invalid；无外部名册 -> FD116 undetermined，如实降级。
5. 末行成交额缺失：FD025 如实 missing、amountMethod 不声明
   reported、全行 amount=null，不估算（原有行为，新增回归锁定）。

## 测试（实测）

- 专项 `muse-p2a-producer-feed-market` 6/6（分区互斥、真实
  逐条 15/1/29、空历史、旧报价/旧行、串名/无名册、额缺失）；
  与 producer-feed + fdget158 合跑 26/26（fail/cancelled 0）。
- 相关回归 complex52 + real-batch-b + backend-producers 34/34。
- 未跑全量（并行 20 路同目录改动中，全量由中央攒批门禁跑）；
  未推送，推送由中央串行统一执行。

## 剩余与阻断

- 本路行情可供上限即 15 consumed + FD173 undetermined：
  B4 其余 29 条全为后端真值（分工见上表 03/04/06 路），
  行情源再扩也喂不到，不以样本/池数据冒充。
- 转完整阻断不变：样本池资格后端核验、FD161 弱 consumed
  口径、FD173 coverage 分母、中央裁决、真实后端回包逐卡、
  自然盘中新鲜度、真机双端、飞书实发均未验。
- 供中央集成需求：`feedB4MarketHistory` 已可被中央在真实
  后端回包注入时与后端 sources 合并复跑（backend 段由
  06 路供数后，29 条 missing 逐条转判定）；本路不直改中央文件。
