# 390 核心链输入组缺口盘点（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，只读盘点，
> 未改代码、未推送、未合并、未部署、不签收。
> 对象：`V6_BO/public/nova/muse-core-chain.mjs`（`deriveCoreInputs` +
> `runCoreChain`，1206 行）唯一页面调用方 `muse-candidate.html`
> （`btnCoreChain`），及 batch84 四域闸门
> `muse-radar-review-paper-risk-core.mjs` 的 patch 注入。
> 依据：`fayo-390-wiring-map-20261219.md`（可接线 166/390）、
> `fayo-batch82-core-chain-20261219.md`、`fayo-batch84-offline-defects-20261219.md`
> （分布已派生更新为代码完整等集成 383 / 还需开发 369，本文文件名沿用
> 390 基线，计数以 batch84 为准）。
> 口径铁律：`import 可达 ≠ 业务调用 ≠ 正式入口集成 ≠ 真实回包验收 ≠ 签收`。

## 结论

核心链声明输入 `INPUTS` 共 19 项，候选页实际传 17 项；**2 项永缺**
（`order` 无生产者、`series` 靠注入取数兜底），另有 2 个签名参数
从未传入（`marketEvidence`、`reviewPrices`）。其余缺口不是「没接线」，
而是三类：①依赖页面旧状态而非点击时新鲜取数；②edit 角色门控下
view 角色整组为空（设计如此，但正式入口须明示）；③证据生产者不在
前端（交易日历、13 项时效证据、订单意图、真实回包）。
**核心链目前只在候选页可达，正式入口（muse-live）未挂载**——
`V6_BO/public/nova/` 下无 live 入口文件，`runCoreChain` 页面引用仅
候选页一处。这是 390 接线图 W1 在核心链上的具体落点。

## 1. 输入组逐组盘点

| 组 | 字段 | 生产者（现状） | 候选页传参 | 缺口 |
|---|---|---|---|---|
| A 环境 | code/market/now/targetDay/minutes/role | 页面时钟（Asia/Shanghai 算 day 与 minutes） | 全传 | `isTradingDay` 为星期近似且用设备本地时区 `getDay()`，与上海日/minutes 口径不一致；节假日无交易日历，SYS01/SYS02 判据归主工程。`market` 仅 `/^[69]/→sh` 否则 sz，北交所代码（4/8/92 开头）无正确前缀，报价 key 会错 |
| B 行情自取 | 主源 fetchImpl、backup/series/bars/fund/sector/index/fundamentals 7 路注入 | 核心链内自取（新浪主源、腾讯备份/分时/日线、资金/板块/指数/财务） | 7 路全注入 | 备份失败即单源（`single-source-no-backup` 登记，不冒充双源）；板块回包无时点不进信号；资金流为厂商计算值；日线兜底为腾讯未复权，与 /api/kline 口径不同，靠末收偏差 ≤5% 防串股。stale 路径 pipeline 整段不跑，C/D/E 组输入在 stale 时不评估（只登记 missing） |
| B′ 派生指标 | technical…keltner 共 20 组 + patterns6/radarOffline | 由 bars 在链内计算 | 不传（链内派生） | bars 缺失或根数不足则整组 missing；research 12 组维持隔离（`mayUpgradeVerdict:false`），不属本盘点扩充范围 |
| C 策略 | pools/bars/fourteen/patterns/rules36 | `deriveCoreInputs` 从页面已有状态组装（poolsView、lastKline、lastAnalyze、matchesPayload）+ 点击时新鲜取 strategy36 | 全传（可为 null） | **pools/patterns/bars/fourteen 不是点击时新鲜取数**，依赖此前页面操作；kline/analyze 有代码一致性守卫，poolsView/matchesPayload 无取数时点新鲜度核对，旧状态可能进链。patterns 无时点无数值，pipeline 恒判 unknown；rules36 研究候选恒不判 hit（设计如此） |
| D 账户/风险 | ledgerA/ledgerB/positions/account/declaredAccount/riskLimits/paperEquity/peakEquity | derive 组装后经四域闸门 patch 注入（batch84 已接） | 全传 patch 值 | 全部 edit 路由：view 角色整组 null。`order` **永缺**：INPUTS 声明、pipeline 有订单校验（账户一致/可交易/涨跌停填充/T+1 可卖/费用），但无任何生产者、候选页从未传参，订单段恒空转 |
| E 事件 | radar/notify/reviewEvidence/reviewReturns/learning | radar 来自 /api/state + 接收器闸门；其余 edit 路由新鲜取数 | 全传（reviewReturns 经 patch） | notify 回执受理≠实收（不伪造迁移）；reviewReturns 固定期限样本须 ≥30 才判健康，样本不足恒 undecided；`reviewPrices` 签名存在但**从未传入**，pipeline 复盘价格段无输入 |
| F 时效证据 | marketEvidence（batch82 16 编号） | MD07/SYS01/SYS02 链内实值复核；其余 13 项须调用方传真实证据 | **从未传** | 13/16 每跑恒 missing（源授权/覆盖/熔断/耗时/排序/限频/快照/去重/全市场覆盖/缺页/文档/日线连续/指标依赖），证据生产者在后端/采集层，前端补不了；missing/incomplete 不阻断 candidate 的判据未定，归主工程（batch82 已登记） |

## 2. 缺口分级与接线顺序

| # | 接线点 | 影响 | 责任方 | 前置条件 |
|---|---|---|---|---|
| C1 | 正式入口 muse-live 挂载核心链 + 唯一派发真源定版（390 图 W1） | 核心链全部输入组 | 主工程 | 定真源与优先级；候选页调用点即迁移清单 |
| C2 | `order` 生产者：订单意图来源（模拟下单预览/干跑）定性 | D 组订单段由空转转可判 | 主工程裁决后中央攒批 | 先定「只读干跑不下单」边界与账户绑定契约，前端不自行造订单 |
| C3 | `marketEvidence` 13 项证据生产者（源注册表/覆盖/限频计数等） | F 组 13/16 由恒 missing 转可复核 | 后端/采集层 | 证据字段契约 + 全市场覆盖口径（10 分钟/重点 5–10 秒/决策 15 秒分层） |
| C4 | 交易日历替代星期近似，`isTradingDay` 与上海日同口径 | A 组 SYS01/SYS02 判据 | 主工程（日历真源） | 日历数据源定版；前端只换入参不造日历 |
| C5 | pools/matches 点击时新鲜取数或时点新鲜度核对 | C 组旧状态进链风险 | 中央攒批（前端可自主） | 与候选页并行线核文件所有权，避免覆盖 |
| C6 | 北交所 market 前缀规则 | A/B 组北交所股报价 key | 中央攒批（前端可自主） | 先核新浪/腾讯北交所代码格式真实回包，不猜前缀 |
| C7 | `reviewPrices` 去留：接复盘价格序列或删签名参数 | E 组复盘段 | 主工程裁决 | 与 reviewReturns 样本口径一并定，避免双轨 |
| C8 | view 角色整组缺失的正式入口明示（非缺陷，防误读为故障） | D/E 组 | 随 C1 | 正式入口 UI 文案与角色契约一并定 |

前端可自主的只有 C5/C6 两项（且 C6 须先有真实回包核格式）；
C2/C3/C4/C7 依赖后端契约或主工程裁决，不冒充可接线。
这与 390 接线图结论一致：核心链输入组缺口的主体在
「不可自主接线 224」一侧，不在差中央 import 的 64 条里。

## 3. 三计数（分开，不混）

- 专项测试（盘点时复跑）：core-chain + batch82-core-chain +
  batch84-core-closure-wiring = 72/72 通过，fail 0、cancelled 0
  （未跑全量，中央攒批统一跑；离线夹具不冒充真实回包）。
- 本盘点：输入组 7 组（A/B/B′/C/D/E/F）；永缺字段 2（order、
  marketEvidence 13 项）+ 未传参数 1（reviewPrices）+ series 靠注入兜底；
  前端可自主接线点 2（C5/C6），其余归主工程/后端/裁决。
- 1229 分布（batch84 派生口径）：已签 453 + 代码完整等集成 383 +
  还需继续开发 369 + 外部阻断 24 = 1229。本文不转分布。
- 正式签收：453/1229，本文新增 0。未合并、未部署、不申请交付。

## 4. 未验与风险（如实登记）

- 真实回包逐组复跑、正式入口集成、真机双端、自然盘中
  （全市场 10 分钟/重点 5–10 秒/决策 15 秒实收）、飞书实发、
  写闭环、全量回归与 CI 终态：全部未验，归中央攒批/主工程。
- C5 旧状态进链、C6 北交所前缀、A 组时区口径不一致为静态核查
  发现，未经真实回包/真机复现，修复时须原反例复跑，不得只改文案。
- 核心链与四域闸门、hub 派发共用候选页，C1 定版前改共享文件
  先核并行线所有权，避免互相覆盖。
