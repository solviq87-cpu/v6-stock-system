# 326 真实历史批量业务验证 + 40 卡逐卡指标证据（批次 b，2026-12-19）

> 本地源 `~/workspace/fayo-frontend-wiring-src`，分支/PR 以中央为准。
> 未推送、未合并、未部署、不签收、不申请交付，零新增费用，未调用
> 付费 API。新建 `V6_BO/public/nova/muse-real-batch-b.mjs` +
> `V6_BO/test/muse-real-batch-b.test.mjs`，不改他人文件。

## 方法（同一份真实历史供数，双层验证）

- 真实取数 fetchedAt 2026-12-19T13:27:20.943Z（北京时间 21:27，周六），
  交易日 2026-12-18 收盘：新浪 17 报价（12 股 + 5 指数）+ 腾讯
  逐码交叉（12 股现价差全 0）+ 东财 push2ex 涨停池 50 /
  炸板池 17 / 跌停池 12 + 新浪行业板块 49 +
  600000 日K 30 / 5 分钟K 60 / 周K 12 /
  月K 12（末根 2026-12-18 收 10.41）+ 腾讯未复权日K
  60 根（MA5 10.364 / MA10 10.348 /
  MA20 10.4185，computed 标注）+ 新浪主力资金流 3 股。
  指数：上证 3619.74（+0.10%）、深证成指 10722.548（-0.84%）、
  创业板指 2338.389（-1.19%），双源 crossVerified。
- 合并 A 路 9 路由 + B 路 state 时钟/search/analyze/kline，共注入
  11 路由（/api/analyze, /api/auction-resonance, /api/fast-stock-moves/watch, /api/intraday-strong, /api/kline, /api/quant-picks, /api/search, /api/shortline, /api/state, /api/v6/matches, /api/wash-trend），经正式入口单链
  `createLiveEntryMount → injectRealPayloads → dispatchLive`
  逐项跑 326（台账解析唯一 326，派发耗时 11636ms）；
  同供数喂 40 卡 `verifyRealCardsB` 逐卡逐指标。补齐真实可派生
  字段：state.marketClock/snapshotDay/dashboard.observedAt、各池
  snapshotDay、shortline.generatedAt（适配器生成时点）、
  fast-watch limit=20（契约值）、kline 末行成交额 reported
  （其余 59 行 amount=null 不估算）。
- 诚实边界：adapter-mapped 标注来源时点，不冒充后端回包；
  sessionRole/白名单/内键/账本/分母/池资格真源等后端真值未供、
  不填零。quant/auction/intraday 三路由 items 为样本股、非真实
  池成员：326 层保留只证字段形状，**卡层剔除**；东财涨停/炸板
  为真实外部池，卡层计有值但单列 realPoolValued=14，
  不冒充后端候选真源。板块/跌停池/分钟周月K/资金流无契约路由
  语义，本批只作取数证据未喂判定（见缺陷 3）。

## 结果一：326 逐项（如实，转完整 0）

- `ok:true` **0/326**；consumed **15**、undetermined 1（FD173）、
  missing 79、rejected 84、incomplete-denominator 30、
  classified 69、classified-isolated-contract 48（合计 326）。
- 与 A 路单跑对照 consumed 不变（15）：本批新增字段
  （marketClock/snapshotDay/count/generatedAt/limit 等）对应的
  FD 编号不在 326 的 B4 45 子集内，只提升卡层有值（见下），
  不虚增 326。B4 45 内：consumed 15 / undetermined 1 / missing 29
  （missing 中 diag/state-closeSession/shortline-timing/cycle/
  research/holdings/push-log/pick-review/lock/config 等路由无
  真实回包，行情喂不到）。
- consumed 15 逐条与证据强度（强 8 / 样本依赖 7）：
  强：FD138 state.indices[]、FD141 radar.items[]（涨停池）、
  FD116 shortline.candidates[]（涨停 50）、FD243 wash.items[]
  （炸板 17）、FD160 fast.items[].name、FD161
  fast.items[].condition（契约允许省略、实际缺席，弱）、
  FD024 kline.rows[].volume、FD025 kline.rows[].amount
  （仅末行 reported 非空）。
  样本依赖（池资格未经后端核验）：FD140 dashboard.rows[]、
  FD178/FD182 quant、FD196/FD200 auction、FD225/FD229 intraday。
- FD173 undetermined：matches items 为真实涨停+炸板 67 行，但
  totalScanned/totalStocks 为后端全市场扫描真值、池数据无从
  得知，不臆造——如实未判定。
- 反例复跑：空供数重跑 consumed 15 + FD173 共 16 条，全部
  回落 missing（无一条假 consumed），证明 consumed 依赖真实供数。
- **转完整 0/326，剩余 326**：consumed ≠ 转完整（样本池资格、
  后端回包、中央裁决均未齐）；仅提请中央复核候选 2 条
  （FD024 量、FD138 指数 observation：真实双源 + 反例通过 +
  边界已标注），未裁决前不计数。正式签收 453/1229，新增 0。

| ownerRoute | verdict | n |
|---|---|---:|
| batch82-market | missing | 2 |
| p1a-dispatch | missing | 17 |
| p1b-backend10-isolation | classified-isolated-contract | 10 |
| p1b-recon-health-readback | incomplete-denominator | 30 |
| p1b82-isolation | classified-isolated-contract | 38 |
| p1b82-isolation | rejected | 1 |
| p2a-fdget158 | consumed | 15 |
| p2a-fdget158 | missing | 36 |
| p2a-fdget158 | undetermined | 1 |
| p2b | rejected | 58 |
| p3a-write-isolated | classified | 69 |
| p3bc-overlay49 | missing | 14 |
| p3bc-overlay49 | rejected | 15 |
| wire01 | rejected | 1 |
| wire02 | missing | 6 |
| wire02 | rejected | 2 |
| wire03 | missing | 4 |
| wire05 | rejected | 7 |

## 结果二：40 卡逐卡指标证据

- 指标合计 297（唯一绑定 268）：**有值 64**（唯一绑定
  40，其中真实外部池路由 14）、
  **缺失 232**、**未判定 1**
  （C06 kline rows[].amount ok-null：59/60 行 null 如实）；
  note 字段有值 0/31。对比 B 路单跑：有值 42 → 64、
  唯一 27 → 40、真达卡 6 → 8
  （C01, C02, C03, C05, C06, C07, C17, C38，新增 C03 机会池、C07 推送偏好
  靠真实池/fast-watch 路由）；全指标有值仍仅 C05（5/5，样本
  范围仅取数代码）。verdict：{'invalid': 7, 'blocked-no-contract': 17, 'wiring-complete-offline': 1, 'missing': 14, 'local-only': 1}。
  invalid 7 卡字段 invalid 数为 0（有值+缺失），源于缺路由
  issue 口径（B 路已登记），非真实值无效。
- responseVerified 恒 false；卡层有值不计真实回包签收。

| 卡 | 层级/证据 | verdict | 指标有值/总 | 缺失 | 未判定 | note有值/总 | 已喂路由 |
|---|---|---|---|---|---|---|---|
| C01 刷新与时点状态胶囊 | simple/contract | invalid | 7/27 | 20 | 0 | 0/0 | /api/state |
| C02 市场脉冲 | medium/contract | invalid | 7/20 | 13 | 0 | 0/0 | /api/state |
| C03 机会池（七池） | simple/contract | invalid | 8/65 | 57 | 0 | 0/0 | /api/wash-trend,/api/shortline,/api/v6/matches |
| C04 竞价复盘 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C05 全局搜索 | simple/contract | wiring-complete-offline | 5/5 | 0 | 0 | 0/0 | /api/search |
| C06 个股详情 | medium/contract | invalid | 17/25 | 7 | 1 | 0/0 | /api/analyze,/api/kline |
| C07 自动推送偏好与实发 | medium/contract | invalid | 3/21 | 18 | 0 | 0/0 | /api/fast-stock-moves/watch |
| C08 持仓资产簿 | medium/contract | missing | 0/12 | 12 | 0 | 0/0 | - |
| C09 风控巡检 | medium/contract | missing | 0/12 | 12 | 0 | 0/0 | - |
| C10 模拟盘 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/3 | - |
| C11 推送记录与回执 | medium/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C12 检测中心 | simple/contract | missing | 0/7 | 7 | 0 | 0/0 | - |
| C13 身份与访问 | medium/contract | missing | 0/6 | 6 | 0 | 0/0 | - |
| C14 口令安全（修改密码） | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/2 | - |
| C15 设备授权与管理 | medium/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C16 找回手机 | medium/contract | missing | 0/3 | 3 | 0 | 0/0 | - |
| C17 板块主线与指数 | medium/contract | invalid | 7/20 | 13 | 0 | 0/0 | /api/state |
| C18 ETF 及大资金 | simple/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C19 政策事件与新闻公告 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/5 | - |
| C20 策略竞争 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C21 AI 研究与因子 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C22 历史回测 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C23 复盘进化与学习 | medium/contract | missing | 0/7 | 7 | 0 | 0/0 | - |
| C24 研究档案 | medium/contract | missing | 0/3 | 3 | 0 | 0/0 | - |
| C25 通知路由与通道 | medium/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C26 数据采集与研究证据 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C27 权威账本 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C28 风险证据导入 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C29 36 规则 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C30 自适应与完整实验 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C31 缓存磁盘实验 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C32 模型运行与容量检测 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C33 系统就绪与版本 | medium/contract | missing | 0/6 | 6 | 0 | 0/0 | - |
| C34 受控源码 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C35 发布收件箱 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C36 外观与本机偏好 | local/none | local-only | 0/0 | 0 | 0 | 0/0 | - |
| C37 决策中心与每日选股复盘 | medium/contract | missing | 0/7 | 7 | 0 | 0/0 | - |
| C38 机会雷达与异动盯盘 | medium/contract | invalid | 10/28 | 18 | 0 | 0/0 | /api/state,/api/fast-stock-moves/watch |
| C39 投资助手 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C40 证据工作台与深度研究 | medium/contract | missing | 0/3 | 3 | 0 | 0/0 | - |

## 缺陷与剩余（如实）

1. 口径不一致：C03 卡层 `/api/v6/matches items[]` 判 ok 有值，
   326 层 FD173 同字段 undetermined（缺 totalScanned）——两判定
   器对同供数结论不同，待中央统一口径，本批不擅改。
2. 资金流与报价不一致：600519 资金流 trade=1520.98 vs 报价
   1516.44（差 4.54，XD 除息口径疑似），600000/300750 差 0；
   资金流未喂任何判定，防串口径。netamount：浦发 25,520,048 /
   宁德 85,036,849.39 / 茅台 760,850,940.45 元（仅证据）。
3. 已取未喂：板块 49（榜首造纸 +1.61%）、跌停池
   12、5 分钟/周/月K、资金流——无契约字段语义映射，
   喂入即冒充；待主工程补 decision-sector-context 等契约。
4. 剩余真阻断不在行情：326 中 missing/rejected/incomplete/
   classified 共 310 条须后端回包（session/白名单/账本/内键/
   分母/写回读/证据原件）；40 卡缺失 232 指标同理，
   另 18 卡无契约指标（note 12 + 无证据 6）待补契约。
5. 性能：326 逐项派发 11636ms（A 路 24.5s、本批
   11.6s，波动大），正式入口逐项全量仍需批量/缓存；并行取数
   触发免费源 15s 超时，已改串行（模块内注释）。

## 实测

- 专项 `muse-real-batch-b` 3/3（合并/剔除样本池/计数，合成
  夹具只验逻辑）；相关回归 real-cards-b + card-evidence +
  card-tier-verify + batch-b 共 12/12，live-entry +
  dispatch-truth 13/13。未跑全量（并行线同目录改动中）。
- 三计数分开：接线层台账不变（已接 150 + 隔离 176）；本批
  consumed 15 / 卡有值 64 为真实历史证据层；转完整
  0/326、正式签收 453/1229 新增 0。真实回包逐卡、正式入口
  登录、真机双端、自然盘中、飞书实发、真实写闭环、全量回归
  与 CI 终态均未验。
