# FAYO 完整策略体系与本次补强位置

核查日期：2026-11-30。基线 `dev@15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`；独立工程 `/workspace/scratch/efe976623be8/fayo-patterns`。下表路径均相对该工程的 `V6_BO/`。其他工作区未提交改动不计入本表的已实现能力，详见 `BASELINE.md`。

**状态口径**：C=代码存在；R=有回放/测试入口；I=已找到生产入口调用链；P=已有外发入口；E=真实策略效果证据。本轮没有访问生产节点或外发消息，因此 I/P 仅证明接线，不能写成盘中实际运行和设备收件成功。R 未注明本轮实跑时，只代表可复用入口。所有下列策略增量的 E 均为“尚未验证”。

## 11 类能力矩阵

| 类别 | 已有实现与调用入口 | 数据要求 | C / R / I / P / E | 本次结论、复用与真实缺口 |
| --- | --- | --- | --- | --- |
| 01 市场环境与宽度 | `src/core/market-breadth.js:analyzeMarketBreadth/summarizeRecentStructure` → `observed-market-regime.js:classifyObservedMarket`；`server.js:marketMood`、`V6ClassifyObservedMarket`、`live-market-research.js` | 同时点且覆盖充分的个股涨跌、有效证券分母、指数/交易日历及来源时点 | C有；R既有入口；I有；P经原市场/候选文案；E未验 | 复用已有覆盖率、缺失及市场分类，不能把一个上涨日直接归为牛市。本次离线结果按环境展示；历史市场基准缺失时不填零、不宣称超额收益。 |
| 02 板块强弱与联动 | `server.js:sectorOfStock/sectorHeat/computeMainline`；`src/strategy/daily-sector-strength.js`、`sector-rotation-history.js`、`market-sector-resilience.js` → `market-sector-pattern-linkage.js`、`universe-scanner.js`；`scripts/sector-daily-chain.js` | 当时板块成员、统一来源/日期的板块收益、广度和成交；不能用当前成员回填历史 | C有；R既有日链/回放；I旧主池及研究链；P旧池复用；E未验 | 旧 `sectorHeat` 已实用于洗盘预筛；研究联动的合格历史板块证据与旧热度标签不是同一质量等级。新形态保留板块证据缺失与冲突，不制造“板块同步转强”。 |
| 03 个股相对市场/板块强度 | `src/strategy/a-share-patterns.js:attachRps`、`sector-cohort-rps.js:evaluateSectorCohortRps` → `universe-scanner.js`、`research-explanation-projection.js` | 相同期限收益、可比价基、当时可见市场/行业比较组及完整分母 | C有；R研究入口；I研究接口；P无独立授权；E未验 | 复用条件齐全的 RPS/比较组；单股上涨和板块标签不等于相对强。新信号中的市场/板块比较只有真实字段齐全才成立。 |
| 04 趋势与形态 | `analysis.js:bigMoneyContext/volPricePattern`、`bazi.js:evaluate/dimPosition` → `server.js:rebuildPool`；`scanTrendUniverse/scanSteadyUp`；`a-share-patterns.js:detectPatterns`；`washVsDistribute/relayWashOf/accumulateOf` | 完整历史 OHLCV、观察窗口、原始时间、复权口径、有效证券状态 | C有；R新旧纯函数与 VM；I旧池有，relay 基线存在30/35断点；P原pushAll；E未验 | 新 `repair-pattern-research.js` 复用形态原语，固定候选/确认/失效条件。`bazi` 保留“洗盘位”字段及原研究分数，但只能观察，不把缩量等同洗盘成功。连续涨停/高位加速单列风险。 |
| 05 波动、成交性与流动性 | `server.js:capTooSmall/washTrendScan/nextPlanUniverse`；`src/strategy/risk-filter.js:prepareCandidateRisk`；`src/core/execution-risk.js`；`nextplan.js` 原准入 | 有效成交额及单位、换手率分母、流通市值、停牌/涨跌停状态、当时价格 | C有；R风险/成交测试入口；I旧池/计划/研究风险链；P沿原信号；E未验 | VM 保留原 ST/小市值/低成交排除；连续跟踪突破旧预筛只为记录变化，不降低准入。缺量不等于卖压衰竭，封板/不可成交不并入普通趋势表现。 |
| 06 成交分布与假设成本 | `analysis.js:chipPeakOf` → `server.js` 多候选池及 `nextplan.js`；本次 `src/strategy/volume-profile-research.js` | 日线只有 volume-at-close 粗近似；分钟或逐价成交有更高精度但需真实输入；衰减必须有可信时点股本/换手 | C有；R本次边界测试；I旧消费者已存在；P经原解释；E未验 | 修复上方峰相对参考价、主峰也可能位于上方。外部报价与历史价基必须声明一致；未核对复权时不据此对现价加减分。历史成交分布与假设留存成本分别输出，不称真实主力持仓/账户成本。 |
| 07 成交量、成交额与量价过程 | `analysis.js:volTenOf/volPricePattern`、`bazi.js:dimSupport`；`quality-volume-reversal-research.js` 已有20日 OBV 类；本次 `volume-process-research.js` | 完整20日量窗、有效涨跌幅、量/额单位；同时点比较需历史同分钟累计量；VWAP需真实成交额/股数与未复权价格 | C有；R本次反例与新模块测试；I旧量能影响多池/计划；P原解释；E未验 | 12–19根不冒充20日均量；未知/零/异常不造健康；涨跌日按日均量比较并保留总量比和天数。OBV/CMF/VWAP是共同价量证据家族，不能重复堆分或称真实资金流。 |
| 08 公告事件、新闻及经营变化 | `src/core/news-evidence-journal.js`、`news-signal-evidence.js`、`fayo-news-attention.js`；`server.js:newsRiskSnapshotView/newsWarnsCode/newsDecisionAllowsItem`；`public-market-context.js`；财报读取旧 `external_data` 链 | 公开来源、发布时间与首次可知时间、公告修订/撤回链、明确标的关联；经营字段须有报告期 | C有；R证据日记/因果测试入口；I新闻风险实际用于洗盘与计划；P原新闻与风险发送；E未验 | 负面事实优先且独立保存；情绪标题不能替代核验公告。新修复基线只接旧负面风险门，不编造独立事件催化或经营改善。完整正面事件输入仍需合格档案。 |
| 09 候选解释与参与计划 | `candidate-rationale.js` → `scan-with-rationale.js/research-explanation-projection.js`；`server.js:nextPlanUniverse/computeNextPlan` → `nextplan.js:buildPlan`；本次 `repair-pattern-plan.js` | 原信号ID/版本/有效期、支持及反面证据、确认/失效价位、现价/同基准和独立风险 | C有；R新 VM 与计划测试；I新适配已接原函数；P原计划通道；E未验 | 原四池分数和 minScore 不降低；研究确认进入原计划核查，未发布晋级仅保存 drafts/blocked。无确认、价基不明或追价时等待；旧信号撤回使关联草案失效而原止损/价格不被改写。 |
| 10 真实持仓与风险控制 | `holdings.js:verdict/compute/watch` → `server.js` 定时 `HD.watch`；`holding-signal-evidence.js:holdingEvidence/asHoldingsAct`；`src/core/risk-alert-lifecycle.js/portfolio-risk-gate.js` | 用户真实持仓和已配置风险边界、有效报价、结构和重大负面证据 | C有；R既有持仓测试；I独立巡检；P原私密通道；E本专项不认证 | 本组不写持仓、不修改止损。修复假设可与风险同时存在，不能压低风险等级。必须在总管合并后核对另一组持仓、统一提醒和最终参与区间的真实联调。 |
| 11 信号追踪、回放与样本学习 | `signal-pool-lifecycle.js`、`signal-outcome-journal.js`、`pattern-outcome-study.js`、`public-rule-forward-audit.js`、`research-signal-episodes.js`；`six-linkage-research-runner.js`、`intelligence-research.js`；本次 `repair-pattern-runtime/evaluation` | 全部当时扫描样本、原始特征/首次可知、交易日历、成熟未来标签、成本、市场/板块/原策略基线 | C有；R旧回放与新增评估器；I研究任务/本次扫描档案；P由状态事件交原通道；E未验 | 旧信号日记偏看涨命中，不能代表全候选总体；新档案保留未命中/风险/不足。按时间隔离标签、同股重叠样本、参数尝试和固定测试集。可运行工程不等于有足够真实样本或前向效果。 |

## 方法选择、重复性和算力

| 方法 | 增量用途 | 数据约束与降级 | 计算成本与重复性控制 | 验证方式 |
| --- | --- | --- | --- | --- |
| 收盘价成交直方图 | 找到历史成交密集/稀疏区，说明结构附近的近似成交分布 | 日线只提供整日分配到收盘价的粗近似；价基不明时仅历史末收盘参照 | 60根×30桶，缓存可复用；不再另造“主力成本分” | 峰在现价上下、主峰高于现价、零/异常量、价格基准错配反例；再做配对增量对照 |
| OHLC/分钟分布与衰减成本 | 在数据允许时研究日内分配及换手留存假设 | 分钟缺失不插补成真实逐价；没有可信股本/换手时成本分布未知 | 离线有限窗口；假设成本与成交分布分栏，避免把相同成交重复计权 | 固定分箱/基准/衰减假设，改变假设的敏感性；全部参数版本留档 |
| 日均量比、量分位和回撤/反弹量 | 区分“跌日量是否更重”、收缩是否持续 | 完整窗口；涨跌参与天数分别披露；单侧样本不虚构比较 | O(窗口)，盘中固定规则；上涨天数不通过总量比重复加权 | 9涨1跌等不平衡反例、低流动性、全跌、假修复及整体下跌对照 |
| VWAP/锚定 VWAP | 对照已观察成交均价与原事件后成交过程 | 真实成交额、显式股/手单位及未复权；锚点须在当时已知；未知单位/额估算不计算 | 复用累积量额，不训练模型；锚点不从未来最低点倒推 | 单位×100、前复权混用、未来锚点、未完成日和拆分时点反例 |
| OBV/CMF及量价过程 | 解释持续性、量价背离、失守或假突破 | 同源价量派生，不代表账户买卖方向；缺失保持未知 | 复用既有 OBV 类，家族合并证据、保留冲突，不叠加多个同义分数 | 与原规则固定同股同日配对，分别去掉该家族做消融，不择优反复挑最终测试 |
| 同时点相对量 | 避免上午累计量与整日终量错误比较 | 必须有历史同交易时点；竞价/午休/停牌/未完成分别处理 | 缓存已有分钟归档；数据不够时禁用，不新增外部 API | 交易时段、时区、晚到记录、当日终量回填等边界；成熟后前向观察 |

## 基础合同与本轮实测

- `volTenOf` 兼容极短历史返回 null；12–19 根返回 `usable:false/verdict:'unknown'`；完整窗口返回 `samples`、日均量与总量比各自字段。`healthy/warn/bad` 只在可用证据上赋值。消费者不得将 unknown 当 healthy，也不得把未校准研究分叫上涨概率。
- `chipPeakOf` 保留函数名与历史字段，新增 `method/approximate/samples/referenceKind/priceBasisUnknown`；对象第二参为 `{price,priceBasis,historicalPriceBasis}`。数字第二参接受但因缺价基证明降级；无第二参只说明历史末收盘参照。
- `bazi.dimSupport` 不再把缺失跌日成交量当零并奖励“抛压衰竭”。“洗盘位”保留旧研究分数，但 `hypothesisOnly:true`、`confirmationRequired:true` 且不直接 `actionable`；高位加速/破位否决保留。
- 本次新增 `volume-chip-contract.test.js` 实跑17项通过；首12项原实现全部失败，原始 before 留存。新增价基反例修改前失败记录为 `chip-price-basis-before.tap.gz`。结果只验证计算合同。
- 旧 `_test_pool_hard_dim.js` H14 原来把全跌样本解释成“红瘦绿肥”。已改为实际涨跌参与且跌日均量更高，另加全跌 unknown 反例。修前11过8败，8项失败源自基线已有 `bodyAt` 误取 `rebuildPool({follow=false}={})` 的16字符参数对象；修正定位函数体后19/19通过。原断言目的保留，空值守卫加强为 null+usable，新参数调用断言相应兼容。原始回执为 `legacy-pool-before.txt/legacy-pool-after.txt`。
- 实际 `server.js` 提取函数 VM 证明80根回源、原relay >=35、正日/破坏日连续跟踪及原准入门槛，具体运行回执见 `after-wiring.tap`。该测试隔离网络、私有档案和外发边界，不代表生产执行或设备收件。

## 尚未具备的效果证据与集成边界

新研究不会因近期几次成功自动晋级或调高权重。真实总体覆盖、时间外收益、市场/板块可比基准、可成交性和前向观察的样本不足必须逐项公开。另一组订阅配置、统一回执/去重及真实持仓功能的合并由总管负责；本工作区不存在该模块时新研究提醒保持 integration-pending。UI 整体重构不在本次先行范围。
