# FAYO 八大功能中心与卡片映射（2026-12-14）

编制基线：`dev de59bf13`（#1102 合并后）。接续核验：第一批驾驶舱已由 #1103 合入 `dev 5721255d`；本映射从 #1105 去重纳入 #1104 候选。本表是《最终统一上线任务书（完整补漏整合版）》6.6 的展示映射，
不是新增后端、专项或验收分母。历史数字不作最新状态；生产、真实送达、真机与发布门禁
没有现场证据时一律保留 H，不以 CI、合并或截图替代。

## 边界

- 不修改锁定主页 `V6_BO/public/index.html`、`V6_BO/public/mobile.html`；升级只在
  `V6_BO/public/nova/` 现有认证消费者内增量进行。仓库 AGENTS 中 2026-11-09 禁改与
  2026-11-15 重构授权表述冲突，待统一文本；保守口径不阻塞 nova 内改造。
- P3–P6 暂缓，不自动重启、不作上线前置、不入分母。
- 卡片只投影真实生产者字段；缺失、未知、陈旧、冲突、未成熟与合法零分别显示。
  研究、合成、隔离结果不冒充正式选股、收益、送达或生产健康。
- `V6_WEB` 是独立研究/预览工具（E 类），不与 nova 重复建设。

## 八大中心映射

| 中心 | 现有入口 | 真实消费者/数据源 | 首页驾驶舱字段 | 状态 | 缺口与下一步 |
|---|---|---|---|---|---|
| 01 市场分析 | `pulse/market-overview`、`pulse/sectors`、`pulse/global`、`pulse/etf`、`pulse/events`、`lab/sources` | `terminal-workbench.js`、`market.js`、authenticated state、板块资金同日门禁 | 大盘交易日、快照/交易时段、来源 | B 部分应用 | 同股同批次跨卡一致性、资金/复权口径逐项对账 |
| 02 智能选股 | `opportunities/ranked` 及原机会池 | `market.js:POOLS/renderOpportunities`、首页候选投影 | 首页候选数、参考交易日 | B 部分应用 | 应扫/实扫/候选/入选/拒绝漏斗与合法零证据逐池核 |
| 03 智能决策 | `lab/desk` | `/api/decision-center`、`decision-view.mjs`、`decision-brief.mjs` | 逐股证据数、研究标签分布、原始行情日 | B 部分应用 | 可信度/冲突呈现、研究分与正式分隔离字段级核 |
| 04 成绩与复盘 | `pulse/review`、`pulse/review-details`、`pulse/auction-review`、`assets/daily-review` | `renderDailyReview`、`daily-pick-review.mjs`、复盘源端覆盖 | 复盘明细、源端/明细覆盖率 | B/H | 成熟窗口分母、飞书同身份对账需真实样本/生产证据 |
| 05 数字孪生 | `lab/records`、`lab/evolution` | `published-research-contract.mjs`、`research-status-card.mjs`、`published-research-view.mjs`、`evolution-view.js` | 首页无摘要时明确待核验；研究页状态卡显示封存成果/证券/收录时点/字段缺口 | B/D | 实验身份/进度/候选采用/补跑条件仍无专门只读入口；复用发布合同，不新建后端分母 |
| 06 量化研究 | `lab/models`、`lab/strategies`、`lab/backtest`、`lab/learning` | research/shortline 现有消费者、published research | 首页无摘要时明确待核验 | B/E | QS 原编号映射与发布量待补；研究不自动改正式权重 |
| 07 风险管理 | `assets/risk`、`assets/authority` | `risk-workbench-view.mjs`、首页 risk 卡、原权限模型 | 编辑角色风险计数；只读禁用 | B | 公共/私密隔离、撤权后不可见需现场核 |
| 08 系统运行 | `settings/diagnostics`、`settings/channels`、`settings/release` | readiness/health/delivery 卡、push log、原诊断入口 | 编辑角色正常回执数；只读禁用 | C/H | 生产版本、调度持续运行、恢复与回滚需发布主体现场证据 |

## 卡片 A–H 映射

| 卡片 | 现有卡类/消费者 | 已有真实字段 | 状态 | 缺口 |
|---|---|---|---|---|
| A 个股 | `stock`、同股抽屉、linked chart | 代码/名称、价格涨跌、报价时点/来源、板块、评分证据 | B | 资金、相似案例、过滤原因覆盖逐项核 |
| B 策略 | `strategy`、`lab/strategies`、producer evaluation | 策略身份、候选/入选、历史评价入口 | B | 扫描漏斗、胜率样本量/成本/基准披露 |
| C 共振 | `resonance`、decision board | 多策略匹配、强度、冲突 | B | 同源信号独立性反例与呈现 |
| D 预测 | forecast horizon、research records | 期限、冻结时点、成熟/未成熟状态 | B/E | 校准/准确率证据；无概率不编百分比 |
| E 复盘成绩 | `performance`、daily pick review、close review | 冻结身份、原价、期限、覆盖缺口 | B | 飞书与页面同身份对账 |
| F 数字孪生 | research status card + published research 条目 | DTL/QS 封存成果数、覆盖证券、当前证券成果、最新收录时点、字段观测/缺口、研究 ID、来源/回执路径、隔离边界 | B/D | 实验进度、样本、失败、候选采用、补跑条件 |
| G 学习研究 | evolution/learning、research card archive | 研究结果、知识/版本入口 | B | 学习输入、版本变化、独立验证状态呈现 |
| H 健康通知 | `health`、`delivery`、push log、channel status | 来源/任务/回执入口、就绪度 | B/C | 待发/受理/送达/未发/未知分级与真实回执 |

## 八大闭环初步分类

| 闭环 | 分类 | 依据与未证事项 |
|---|---|---|
| 数据 | B | 身份/时点/来源与状态词表已有消费者；跨中心一致性未实测 |
| 分析 | B | 首页汇聚市场/板块/决策/风险/研究；冲突解释逐项待核 |
| 选股 | B | 正式/研究池与筛选已有；扫描分母和合法零待验 |
| 通知 | C/H | 队列/日志/通道入口已有；真实送达与未知不重发需生产回执 |
| 跟踪 | B | 冻结机会与生命周期模块已有；重启连续性待验 |
| 复盘 | B/H | 成绩单与期限消费者已有；成熟分母依赖自然周期 |
| 交互 | B/H | 双端壳、同股联动、布局 editor/sync 已有；真机证据缺 |
| 运维 | C/H | 诊断/健康入口已有；脱离网页持续运行与恢复需生产证据 |

## 视频对标采用记录

采用：综合驾驶舱分层、顶部指标卡、真实覆盖条、中心/策略卡网格、排名与详情入口、
筛选/对比/图表沿现有消费者联动。未采用：复制第三方品牌/专有实现、引入不适用资产
交易功能、用装饰图或合成数字填满版面。本表不声称已逐帧核对原视频时间点；逐帧
观察→价值→入口→缺口→验证映射仍需以原视频为据补齐。

## 回退

驾驶舱为 nova 首页增量投影；回退只需移除 `cockpit-centers.mjs` 挂载与对应 CSS/SW
precache，不影响后台采集、选股、通知、跟踪、复盘与历史数据。布局与用户配置不迁移。
