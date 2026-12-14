# Muse接续：原80项中的未验条件（原96，现91）

原80/452不变。62.f已于batch34、44.d-g已于batch35按原条件验收，正式43/361；剩余整项37，细项91。分类沿旧111审查求交：A2/B57/C0/D11/E22；不把历史分类冒充当前全部外阻。

机器可读原句、入口、方法、owner、解除条件见 [完整JSON](MUSE_REMAINING_96_20261213.json)。

## 04.a｜历史全市场重演

在合法历史数据范围按历史交易日真实名册扫描全市场

状态：部分工程控制已实证；整条件未验收；继承分类：E；责任：DAT/C供数合同；DTL按支持范围回放。

依据：现有PIT名册/日线准入方法可复用；今日名册不能证明旧日新退停及特殊状态全覆盖。

接线：已有原consumer；输入范围不足

解除/完成条件：DAT给合法逐日历史名册/状态与同源行情、首知版本，再沿原历史入口补缺日。

源码/证据：`V6_BO/src/core/historical-universe.js`；`V6_BO/src/core/historical-validation.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 04.b｜历史全市场重演

覆盖当时股票、新股、退市股、停牌股和特殊状态

状态：未逐条件验收；继承分类：E；责任：DAT/C供数合同；DTL按支持范围回放。

依据：现有PIT名册/日线准入方法可复用；今日名册不能证明旧日新退停及特殊状态全覆盖。

接线：已有原consumer；输入范围不足

解除/完成条件：DAT给合法逐日历史名册/状态与同源行情、首知版本，再沿原历史入口补缺日。

源码/证据：`V6_BO/src/core/historical-universe.js`；`V6_BO/src/core/historical-validation.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.a｜近期A股真实行情专项

纳入2026年12月以来已发生且有合法完整数据支持的阶段

状态：未逐条件验收；继承分类：E；责任：DAT/C；DTL。

依据：单股500根日线/其中12月9根；另五股2500根归档不是完整近期阶段；来源许可/用途和同范围资料未齐。

接线：日线归档与timer已具备；不新增采集器

解除/完成条件：DAT/C确认现有来源可用范围及同日完整原件后按原日期积累；不等分钟阻挡日线。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 09.b｜近期A股真实行情专项

核查指数与个股表现

状态：未逐条件验收；继承分类：B；责任：DAT/C原市场供数；DTL原回放。

依据：原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。

接线：现有方法与日线归档已具备；全市同窗输入接入/回执未证

解除/完成条件：复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.c｜近期A股真实行情专项

核查市场广度

状态：未逐条件验收；继承分类：B；责任：DAT/C原市场供数；DTL原回放。

依据：原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。

接线：现有方法与日线归档已具备；全市同窗输入接入/回执未证

解除/完成条件：复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.d｜近期A股真实行情专项

核查上涨家数

状态：未逐条件验收；继承分类：B；责任：DAT/C原市场供数；DTL原回放。

依据：原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。

接线：现有方法与日线归档已具备；全市同窗输入接入/回执未证

解除/完成条件：复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.e｜近期A股真实行情专项

核查下跌家数

状态：未逐条件验收；继承分类：B；责任：DAT/C原市场供数；DTL原回放。

依据：原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。

接线：现有方法与日线归档已具备；全市同窗输入接入/回执未证

解除/完成条件：复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.f｜近期A股真实行情专项

核查涨跌停结构

状态：未逐条件验收；继承分类：B；责任：DAT/C原市场供数；DTL原回放。

依据：原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。

接线：现有方法与日线归档已具备；全市同窗输入接入/回执未证

解除/完成条件：复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.h｜近期A股真实行情专项

核查资金流向

状态：未逐条件验收；继承分类：E；责任：DAT/C资金owner。

依据：真实资金范围/时点及422恢复未证，价格/强弱不能代净流入。

接线：原资金/联动消费者存在；该源真实合法输入缺

解除/完成条件：DAT/C取得合格资金回执及统计范围/首次可知；不盲试旧失败源或补零。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.i｜近期A股真实行情专项

核查热点变化

状态：未逐条件验收；继承分类：B；责任：C/QS/DAT；DTL。

依据：板块历史journal和原workspace导出已具备；热点变化还缺真实成员/分类版本同窗输入。

接线：已有journal/export，无需新导出器；真实板块序列消费未证

解除/完成条件：C/QS/DAT补原分类/成员生效时点与同basis序列，在原联动入口补跑。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 09.j｜近期A股真实行情专项

核查策略表现

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.k｜近期A股真实行情专项

用真实数据分类，不预先假定行情

状态：未逐条件验收；继承分类：B；责任：DAT/C市场输入；QS解释；DTL。

依据：原数值分类及风险解释consumer已实跑方法；真实近期同窗证据不足仍unknown。

接线：分类器已具备；合格真实输入待原链补齐

解除/完成条件：真实广度/指数/成交/风险/首知同窗通过原准入后调用；不预设牛熊、单指数代全市。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.l｜近期A股真实行情专项

研究实际识别的机会

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.m｜近期A股真实行情专项

研究遗漏的机会

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.n｜近期A股真实行情专项

研究失败信号

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.o｜近期A股真实行情专项

研究正确拒绝的股票

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.p｜近期A股真实行情专项

研究明显退化策略

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.q｜近期A股真实行情专项

研究评分与实际表现背离

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.r｜近期A股真实行情专项

研究行情异常导致漏选

状态：未逐条件验收；继承分类：B；责任：C原producer/原研究consumer；QS；DTL。

依据：已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。

接线：冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足

解除/完成条件：沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 09.s｜近期A股真实行情专项

研究整体市场风险识别

状态：未逐条件验收；继承分类：B；责任：DAT/C市场输入；QS解释；DTL。

依据：原数值分类及风险解释consumer已实跑方法；真实近期同窗证据不足仍unknown。

接线：分类器已具备；合格真实输入待原链补齐

解除/完成条件：真实广度/指数/成交/风险/首知同窗通过原准入后调用；不预设牛熊、单指数代全市。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 10.a｜指数与个股严重背离

研究指数涨多数股跌、权重护盘、赚钱效应恶化

状态：局部证据已实证；整条件未验收；继承分类：E；责任：DAT/QS/C；DTL。

依据：旧119对仅方向/来源局部证据；多数股下跌、权重护盘与健康判断需要真实广度/权重。

接线：原方法具备；同窗真实群体范围缺

解除/完成条件：补合法权重/成分历史和市场广度；复用旧119对，不重复其计算。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 11.a｜全市场大面积下跌

研究普跌、恐慌抛售、风险扩散、策略集体退化

状态：未逐条件验收；继承分类：E；责任：DAT/C/QS；DTL。

依据：普跌/恐慌/跨策略风险暴露是实际群体研究；人工风险洪峰已做不能再充真实结果。

接线：现有风险方法可用；极端真实群体与策略标签缺

解除/完成条件：取得同范围极端阶段、真实策略冻结和净成本后效；不新造人工洪峰。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 11.b｜全市场大面积下跌

分析不同策略风险暴露、错误入选比例、风险过滤价值

状态：未逐条件验收；继承分类：E；责任：DAT/C/QS；DTL。

依据：普跌/恐慌/跨策略风险暴露是实际群体研究；人工风险洪峰已做不能再充真实结果。

接线：现有风险方法可用；极端真实群体与策略标签缺

解除/完成条件：取得同范围极端阶段、真实策略冻结和净成本后效；不新造人工洪峰。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 12.a｜千股跌停及流动性枯竭

研究大量跌停、连续跌停、成交不足、无法合理退出

状态：未逐条件验收；继承分类：E；责任：DAT/C执行数据；QS；DTL。

依据：原成交规则和拒买方法可继承；千股极端/连续锁板/排队退出的真实资料不齐。

接线：执行方法已具备；真实极端范围和盘口资料缺

解除/完成条件：合法连续限停/停牌/量额和可退出资料；日线只支持其能回答部分，不能假定买进/卖出。

源码/证据：`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`；`V6_BO/docs/validation/digital-twin-20261211/capacity-study.cjs`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/docs/validation/digital-twin-20261211/cap-size-consumer-20261212/consumer.cjs`。

## 13.a｜千股涨停及极端普涨

研究普涨、大量同时命中、涨停排队和买不进

状态：未逐条件验收；继承分类：E；责任：DAT/C执行数据；QS；DTL。

依据：原成交规则和拒买方法可继承；千股极端/连续锁板/排队退出的真实资料不齐。

接线：执行方法已具备；真实极端范围和盘口资料缺

解除/完成条件：合法连续限停/停牌/量额和可退出资料；日线只支持其能回答部分，不能假定买进/卖出。

源码/证据：`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`；`V6_BO/docs/validation/digital-twin-20261211/capacity-study.cjs`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/docs/validation/digital-twin-20261211/cap-size-consumer-20261212/consumer.cjs`。

## 14.a｜连续阴跌与慢性风险

研究长期缓跌、反复弱反弹、成交萎缩、赚钱效应持续下降

状态：未逐条件验收；继承分类：E；责任：DAT/QS；DTL。

依据：旧50组只有限形态描述，不能证明长期弱反弹、缩量和赚钱效应趋势。

接线：有限日线结果已有；真实长期同范围资料缺

解除/完成条件：自然积累多日同口径量价及群体后效；复用已存50组不重算。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 14.b｜连续阴跌与慢性风险

检查长期重复推荐逐渐失效信号

状态：未逐条件验收；继承分类：B；责任：C原producer/复盘；QS；DTL。

依据：重复推荐是否逐渐失效需要原推荐身份、时点与成熟标签，已有冻结/原复盘可承接。

接线：原冻结/窗口具备；真实重复推荐串联研究回执未证

解除/完成条件：沿原decisionId/freezeHash读取重复推荐及各自后效，禁止事后突出股反造信号。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 15.a｜盘中突然跳水

研究指数、板块、个股快速下跌

状态：未逐条件验收；继承分类：E；责任：DAT/C/A原时序/风险；DTL。

依据：快速下跌/极端日内反转及实际延迟不能由日OHLC确定先后；现有状态/队列控制不代真实事件。

接线：原控制可继承；实际日内行情与系统时间回执缺

解除/完成条件：合法分钟/逐笔与事件/任务/通知实际时钟；仅此日内结论待分钟，不阻日线研究。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`；`V6_BO/feishuq.js`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-baseline.json`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-independent.json`。

## 15.b｜盘中突然跳水

验证风险识别、数据更新、策略响应和通知延迟

状态：未逐条件验收；继承分类：E；责任：DAT/C/A原时序/风险；DTL。

依据：快速下跌/极端日内反转及实际延迟不能由日OHLC确定先后；现有状态/队列控制不代真实事件。

接线：原控制可继承；实际日内行情与系统时间回执缺

解除/完成条件：合法分钟/逐笔与事件/任务/通知实际时钟；仅此日内结论待分钟，不阻日线研究。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`；`V6_BO/feishuq.js`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-baseline.json`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-independent.json`。

## 16.a｜高开低走与竞价失效

研究强竞价后开盘快速转弱

状态：有限日线研究已运行但保独立边界失败；整条件未验收；继承分类：E；责任：QS原方法；DAT/C输入；DTL保失败。

依据：旧有限日线研究和39差异保留；竞价/日内/资金语义不在该OHLC证据内。

接线：有限结果已保存；不可补造成竞价/诱多/资金证据

解除/完成条件：DAT给竞价/分钟/资金及首次可知；先交QS明确旧窗口方法数值语义，不为收口重跑同组。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 16.b｜高开低走与竞价失效

分析竞价信号有效窗口和失败特征

状态：有限日线研究已运行但保独立边界失败；整条件未验收；继承分类：E；责任：QS原方法；DAT/C输入；DTL保失败。

依据：旧有限日线研究和39差异保留；竞价/日内/资金语义不在该OHLC证据内。

接线：有限结果已保存；不可补造成竞价/诱多/资金证据

解除/完成条件：DAT给竞价/分钟/资金及首次可知；先交QS明确旧窗口方法数值语义，不为收口重跑同组。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 17.a｜冲高回落与突破失败

研究放量冲高回落、假突破、诱多、价格资金背离

状态：有限日线研究已运行但保独立边界失败；整条件未验收；继承分类：E；责任：QS原方法；DAT/C输入；DTL保失败。

依据：旧有限日线研究和39差异保留；竞价/日内/资金语义不在该OHLC证据内。

接线：有限结果已保存；不可补造成竞价/诱多/资金证据

解除/完成条件：DAT给竞价/分钟/资金及首次可知；先交QS明确旧窗口方法数值语义，不为收口重跑同组。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 18.a｜天地板与地天板

研究极端日内反转、信号状态快速变化

状态：未逐条件验收；继承分类：E；责任：DAT/C/A原时序/风险；DTL。

依据：快速下跌/极端日内反转及实际延迟不能由日OHLC确定先后；现有状态/队列控制不代真实事件。

接线：原控制可继承；实际日内行情与系统时间回执缺

解除/完成条件：合法分钟/逐笔与事件/任务/通知实际时钟；仅此日内结论待分钟，不阻日线研究。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`；`V6_BO/feishuq.js`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-baseline.json`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-independent.json`。

## 19.a｜龙头集体退潮

研究核心龙头走弱、跟风风险扩散、连板高度下降和热点退潮

状态：未逐条件验收；继承分类：B；责任：C/QS/DAT；DTL。

依据：原market-linkage-history已做同窗/成员控制与强弱迁移；龙头/跟风/轮动还缺真实群体持续序列。

接线：journal与现有export具备；实体/群体输入合同待C/QS

解除/完成条件：复用原板块/成员/核心股身份、版本与连续合法时钟；资金迁移不得用价格强弱冒充。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 20.a｜热点快速轮动

研究板块频繁切换、资金迁移、热点持续缩短和策略滞后

状态：未逐条件验收；继承分类：B；责任：C/QS/DAT；DTL。

依据：原market-linkage-history已做同窗/成员控制与强弱迁移；龙头/跟风/轮动还缺真实群体持续序列。

接线：journal与现有export具备；实体/群体输入合同待C/QS

解除/完成条件：复用原板块/成员/核心股身份、版本与连续合法时钟；资金迁移不得用价格强弱冒充。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 21.a｜大小盘严重分化

研究权重、小盘、成长、价值分化

状态：局部证据已实证；整条件未验收；继承分类：E；责任：DAT/QS/C；DTL。

依据：单股/两指数不是大小盘成长价值分组，策略适配亦无完整真实分母。

接线：原分组/统计方法可复用；历史风格成员与标签缺

解除/完成条件：合法市值/风格成员时点、策略信号及后效同窗，保持未覆盖范围未知。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 21.b｜大小盘严重分化

评价各策略适配范围

状态：未逐条件验收；继承分类：E；责任：DAT/QS/C；DTL。

依据：单股/两指数不是大小盘成长价值分组，策略适配亦无完整真实分母。

接线：原分组/统计方法可复用；历史风格成员与标签缺

解除/完成条件：合法市值/风格成员时点、策略信号及后效同窗，保持未覆盖范围未知。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 22.b｜缩量反弹与放量暴跌

区分弱反弹、趋势修复、风险释放和真实反转

状态：有限日线研究已运行但保独立边界失败；整条件未验收；继承分类：D；责任：QS原方法owner；DTL。

依据：旧描述和独立39差异已保留；重复人工改阈值不能证明弱反弹/真实反转，业务价值未证。

接线：旧组完成但边界未解；不运行新人工同组

解除/完成条件：QS先说明数值/谓词差异是否影响业务假设，再以真实独立时期解除延期；不抹失败。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 23.a｜政策及突发事件冲击

仅研究合法历史资料支持的政策、重大公告和外围冲击

状态：未逐条件验收；继承分类：B；责任：C事件接口/DAT合法源；QS；DTL。

依据：原事件journal/queryAt和撤回/修订方法已具备；缺实际合法事件与市场反应的同窗研究。

接线：原时钟/历史回放接口已有；真实事件→后效消费未证

解除/完成条件：用已授权事件原件的首次可知/修订版本和后效，不事后填事件叙事；复用原事件journal。

源码/证据：`V6_BO/src/core/news-evidence-journal.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 25.a｜市场状态分类

研究牛、熊、震荡、弱修复、强加速、退潮、流动收缩及其他适用状态

状态：未逐条件验收；继承分类：E；责任：DAT/QS/C；DTL。

依据：原分类解释能力已完成；多种真实市场阶段及适用状态研究仍需实际样本。

接线：原分类入口可用，非待建模型

解除/完成条件：自然取得合格不同阶段资料，按原数值分类保unknown，不预设近期牛熊。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 26.a｜市场状态转换

研究强转弱、弱转强及其他状态转换

状态：未逐条件验收；继承分类：D；责任：QS研究价值；C原API；DTL保冻结材料。

依据：974f人工7控制仅未执行方法预备；无新研究假设/真实资料价值，停止推进该人工组。

接线：原递归分类API已具备；正转换准备未执行且不授权

解除/完成条件：出现合格多日真实输入和明确要回答的转换问题后再评估原API，不为增加完成数运行。

源码/证据：`V6_BO/src/core/strategy-ensemble-research.js`；`https://github.com/solviq87-cpu/v6-stock-system/blob/974f9d058d0587844fa260a2985168449e8cffc9/V6_BO/docs/validation/digital-twin-20261211/market-transition-method-20261212/plan.json`；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`。

## 27.a｜全策略市场适配矩阵

全部现有策略按环境建立历史表现矩阵

状态：未逐条件验收；继承分类：B；责任：C策略注册/原runner；DAT/QS；DTL。

依据：原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。

接线：有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认

解除/完成条件：C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 27.b｜全策略市场适配矩阵

呈现适用范围、失效条件、风险暴露、统计不确定性

状态：未逐条件验收；继承分类：B；责任：C策略注册/原runner；DAT/QS；DTL。

依据：原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。

接线：有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认

解除/完成条件：C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 28.a｜策略生存能力

研究极端下仍有统计优势和明显退化的策略

状态：未逐条件验收；继承分类：B；责任：C策略注册/原runner；DAT/QS；DTL。

依据：原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。

接线：有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认

解除/完成条件：C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 30.a｜市场风险恢复研究

研究极端结束后的修复过程

状态：未逐条件验收；继承分类：B；责任：DAT/C各维来源；QS恢复合同；DTL。

依据：原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。

接线：已有库/归档；多维恢复消费回执未证，无需新恢复引擎

解除/完成条件：按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 30.b｜市场风险恢复研究

分析市场广度恢复顺序

状态：未逐条件验收；继承分类：B；责任：DAT/C各维来源；QS恢复合同；DTL。

依据：原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。

接线：已有库/归档；多维恢复消费回执未证，无需新恢复引擎

解除/完成条件：按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 30.c｜市场风险恢复研究

分析资金恢复顺序

状态：未逐条件验收；继承分类：E；责任：DAT/C资金；QS。

依据：资金恢复顺序需要真实合格资金时序，现有价格强弱不能代用。

接线：原联动可用；真实资金时序缺

解除/完成条件：合法同口径资金多日回执及首次可知；不造净流入。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 30.d｜市场风险恢复研究

分析板块恢复顺序

状态：未逐条件验收；继承分类：B；责任：DAT/C各维来源；QS恢复合同；DTL。

依据：原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。

接线：已有库/归档；多维恢复消费回执未证，无需新恢复引擎

解除/完成条件：按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 30.e｜市场风险恢复研究

分析成交量恢复顺序

状态：未逐条件验收；继承分类：B；责任：DAT/C各维来源；QS恢复合同；DTL。

依据：原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。

接线：已有库/归档；多维恢复消费回执未证，无需新恢复引擎

解除/完成条件：按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 30.f｜市场风险恢复研究

分析核心股票恢复顺序

状态：未逐条件验收；继承分类：B；责任：DAT/C各维来源；QS恢复合同；DTL。

依据：原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。

接线：已有库/归档；多维恢复消费回执未证，无需新恢复引擎

解除/完成条件：按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 30.g｜市场风险恢复研究

分析策略信号恢复顺序

状态：未逐条件验收；继承分类：B；责任：DAT/C各维来源；QS恢复合同；DTL。

依据：原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。

接线：已有库/归档；多维恢复消费回执未证，无需新恢复引擎

解除/完成条件：按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 30.h｜市场风险恢复研究

产生可验证市场恢复研究候选

状态：未逐条件验收；继承分类：D；责任：QS原研究；C候选入口；DTL。

依据：尚无真实恢复序列支持可检验假设；现在再造候选JSON只增产物，不产生有效研究。

接线：原候选/研究接口可复用；当前不新增候选组

解除/完成条件：上游30各维形成明确反证/预测目标后由QS提出候选，再复用原评估，保未完成。

源码/证据：`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 31.a｜全策略独立实验

全部现有正式策略独立历史验证

状态：未逐条件验收；继承分类：B；责任：C策略注册/原runner；DAT/QS；DTL。

依据：原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。

接线：有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认

解除/完成条件：C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 31.b｜全策略独立实验

全部现有研究策略独立历史验证

状态：未逐条件验收；继承分类：B；责任：C策略注册/原runner；DAT/QS；DTL。

依据：原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。

接线：有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认

解除/完成条件：C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 32.h｜六大形态专项验证

按不同环境分析命中质量

状态：未逐条件验收；继承分类：B；责任：DAT/C/QS；DTL。

依据：原五种有限形态与五期限描述已完成；跨环境命中/失败/可成交后效需原身份及真实成熟样本。

接线：原形态runner/成本门禁已有；合格历史身份/环境和后效缺

解除/完成条件：原DAT/C逐日资格与状态准入，沿原窗口新增资料自然补跑，不重算旧600及50组。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`。

## 32.j｜六大形态专项验证

分析实际可成交表现

状态：未逐条件验收；继承分类：B；责任：DAT/C/QS；DTL。

依据：原五种有限形态与五期限描述已完成；跨环境命中/失败/可成交后效需原身份及真实成熟样本。

接线：原形态runner/成本门禁已有；合格历史身份/环境和后效缺

解除/完成条件：原DAT/C逐日资格与状态准入，沿原窗口新增资料自然补跑，不重算旧600及50组。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`。

## 36.h｜真实交易规则模拟

按证券类型实际适用规则处理

状态：静态发现实际规则归属缺口；未验收；继承分类：A；责任：C原执行/回放owner；A复核。DTL不越权改正式策略。

依据：当前historical-session.limitPct仍固定board/ST fallback，与按日期rateBpFor合同冲突；有明确误用风险。

接线：两个原helper已存在；原回放caller规则归属未统一

解除/完成条件：C复用按日期/板型/ST原规则或未知拒绝，保显式已给边界路径；A核真实caller，不必新市场实验。

源码/证据：`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`。

## 40.a｜机会容量与可成交性

研究不同成交量、股票规模和市场流动性下的策略可执行程度

状态：局部条件实验已实证；整条件未验收；继承分类：B；责任：DAT/C原输入；QS口径；DTL。

依据：薄consumer、原monitor显式capacity manifest hook与独审已完成；缺真实同源PIT规模/量额联合cohort。

接线：接线已具备；不得再建容量consumer或新timer

解除/完成条件：DAT提供合法市值/量额/市场流动性原件，走原manifest按新身份补跑，旧1071直接复用。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/capacity-study.cjs`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/docs/validation/digital-twin-20261211/cap-size-consumer-20261212/consumer.cjs`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 41.a｜四类样本体系

研究选中后表现良好的股票

状态：未逐条件验收；继承分类：B；责任：C producer/复盘；QS标签；DTL。

依据：原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。

接线：统计consumer已有；真实四类同分母成熟标签接续不足

解除/完成条件：原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 41.b｜四类样本体系

研究选中后表现不佳的股票

状态：未逐条件验收；继承分类：B；责任：C producer/复盘；QS标签；DTL。

依据：原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。

接线：统计consumer已有；真实四类同分母成熟标签接续不足

解除/完成条件：原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 41.c｜四类样本体系

研究未选中但后来表现突出的股票

状态：未逐条件验收；继承分类：B；责任：C producer/复盘；QS标签；DTL。

依据：原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。

接线：统计consumer已有；真实四类同分母成熟标签接续不足

解除/完成条件：原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 41.d｜四类样本体系

研究被排除且后来表现不佳的股票

状态：未逐条件验收；继承分类：B；责任：C producer/复盘；QS标签；DTL。

依据：原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。

接线：统计consumer已有；真实四类同分母成熟标签接续不足

解除/完成条件：原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`。

## 42.a｜成功案例研究

找成功信号共同特征

状态：未逐条件验收；继承分类：B；责任：QS统计/特征；C原归档；DTL。

依据：已有原特征/事件超额/置信方法，不能以两人工事件证明成功共同特征或统计优势。

接线：方法具备；真实成功样本与基准成熟消费不足

解除/完成条件：原成功样本、共同分母/环境/基准与独立时期够用后复用统计；不反造成功信号。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 42.b｜成功案例研究

区分统计优势和偶然市场上涨

状态：未逐条件验收；继承分类：B；责任：QS统计/特征；C原归档；DTL。

依据：已有原特征/事件超额/置信方法，不能以两人工事件证明成功共同特征或统计优势。

接线：方法具备；真实成功样本与基准成熟消费不足

解除/完成条件：原成功样本、共同分母/环境/基准与独立时期够用后复用统计；不反造成功信号。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 44.a｜漏选案例研究

分析明显上涨股票未选原因

状态：未逐条件验收；继承分类：B；责任：C原扫描/理由/归档；QS判因；DTL。

依据：现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。

接线：原冻结/理由consumer已有；真实漏选样本与原因全链未证

解除/完成条件：原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 44.d｜漏选案例研究（已验收，batch35）

区分异常漏扫

状态：已验收（batch35，review-case-contract.js四类missedReason区分方法，测试18/18，合成fixture不认证真实归因；44.a仍阻塞）；原状态：未逐条件验收；继承分类：B；责任：C原扫描/理由/归档；QS判因；DTL。

依据：现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。

接线：原冻结/理由consumer已有；真实漏选样本与原因全链未证

解除/完成条件：原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 44.e｜漏选案例研究（已验收，batch35）

区分信号滞后

状态：已验收（batch35，review-case-contract.js四类missedReason区分方法，测试18/18，合成fixture不认证真实归因；44.a仍阻塞）；原状态：未逐条件验收；继承分类：B；责任：C原扫描/理由/归档；QS判因；DTL。

依据：现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。

接线：原冻结/理由consumer已有；真实漏选样本与原因全链未证

解除/完成条件：原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 44.f｜漏选案例研究（已验收，batch35）

区分策略适用范围

状态：已验收（batch35，review-case-contract.js四类missedReason区分方法，测试18/18，合成fixture不认证真实归因；44.a仍阻塞）；原状态：未逐条件验收；继承分类：B；责任：C原扫描/理由/归档；QS判因；DTL。

依据：现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。

接线：原冻结/理由consumer已有；真实漏选样本与原因全链未证

解除/完成条件：原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 44.g｜漏选案例研究（已验收，batch35）

区分真实设计缺陷

状态：已验收（batch35，review-case-contract.js四类missedReason区分方法，测试18/18，合成fixture不认证真实归因；44.a仍阻塞）；原状态：未逐条件验收；继承分类：B；责任：C原扫描/理由/归档；QS判因；DTL。

依据：现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。

接线：原冻结/理由consumer已有；真实漏选样本与原因全链未证

解除/完成条件：原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`。

## 45.a｜正确拒绝研究

观察风险条件/策略门禁排除后的后效

状态：未逐条件验收；继承分类：B；责任：QS因果/统计；C原排除记录；DTL。

依据：原被拒后效与避免损失统计方法存在；人工cash/rejection不是过滤条件真实经济价值。

接线：原共同cohort方法具备；真实排除后效/对照缺

解除/完成条件：同一候选范围、成本及成熟窗口保拒绝条件/后效，统计不因未交易自动归功过滤。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 45.b｜正确拒绝研究

验证过滤条件真实价值

状态：未逐条件验收；继承分类：B；责任：QS因果/统计；C原排除记录；DTL。

依据：原被拒后效与避免损失统计方法存在；人工cash/rejection不是过滤条件真实经济价值。

接线：原共同cohort方法具备；真实排除后效/对照缺

解除/完成条件：同一候选范围、成本及成熟窗口保拒绝条件/后效，统计不因未交易自动归功过滤。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 47.b｜历史相似场景引擎

研究市场相似场景

状态：未逐条件验收；继承分类：B；责任：C/QS/DAT原owner；DTL，不新引擎/工作台。

依据：已有workspace/export完整联动证据；当前similarCases候选仍stock，缺原生market/sector实体消费合同。

接线：保存导出已有；原entity/query/特征/成熟标签接线确缺，禁止stock改码

解除/完成条件：C在原相似入口接实体/query，QS定特征/成熟标签，DAT给合法成员/首知序列；DTL只补必要适配。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 47.c｜历史相似场景引擎

研究板块相似场景

状态：未逐条件验收；继承分类：B；责任：C/QS/DAT原owner；DTL，不新引擎/工作台。

依据：已有workspace/export完整联动证据；当前similarCases候选仍stock，缺原生market/sector实体消费合同。

接线：保存导出已有；原entity/query/特征/成熟标签接线确缺，禁止stock改码

解除/完成条件：C在原相似入口接实体/query，QS定特征/成熟标签，DAT给合法成员/首知序列；DTL只补必要适配。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`。

## 48.c｜因子消融实验

识别有效因子

状态：未逐条件验收；继承分类：B；责任：QS统计/因子；DAT/C；DTL。

依据：原消融真实失败与零值须保；移除后局部匹配增减不能证明有效/无效因子。

接线：框架已有；真实有效性/独立成熟样本缺

解除/完成条件：在合法独立时期/证券与成本同口径检验原假设；不为PASS删因子或提高收益叙述。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs`；`V6_BO/src/core/factor-shadow-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 48.e｜因子消融实验

识别无效因子

状态：未逐条件验收；继承分类：B；责任：QS统计/因子；DAT/C；DTL。

依据：原消融真实失败与零值须保；移除后局部匹配增减不能证明有效/无效因子。

接线：框架已有；真实有效性/独立成熟样本缺

解除/完成条件：在合法独立时期/证券与成本同口径检验原假设；不为PASS删因子或提高收益叙述。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs`；`V6_BO/src/core/factor-shadow-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.a｜数据增量价值实验

研究行情独立贡献

状态：价量子条件差异有旧描述；独立数据贡献未证，整条件未验收；继承分类：D；责任：QS原增量研究；DAT/C；DTL。

依据：已有四变体/五期限及失败数值；重复同窗口不能识别独立数据贡献，先停止无新信息重算。

接线：旧方法/产物保留；独立贡献未证，不称完成

解除/完成条件：QS明确新增数据的可反证假设并有新独立真实cohort才解除；不重复旧500/600窗口。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs`；`V6_BO/src/core/factor-shadow-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.b｜数据增量价值实验

研究资金独立贡献

状态：未逐条件验收；继承分类：B；责任：QS增量口径；C各源consumer；DAT；DTL。

依据：原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。

接线：原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐

解除/完成条件：C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/news-evidence-journal.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.c｜数据增量价值实验

研究板块独立贡献

状态：未逐条件验收；继承分类：B；责任：QS增量口径；C各源consumer；DAT；DTL。

依据：原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。

接线：原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐

解除/完成条件：C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/news-evidence-journal.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.d｜数据增量价值实验

研究新闻独立贡献

状态：未逐条件验收；继承分类：B；责任：QS增量口径；C各源consumer；DAT；DTL。

依据：原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。

接线：原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐

解除/完成条件：C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/news-evidence-journal.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.e｜数据增量价值实验

研究基本面独立贡献

状态：未逐条件验收；继承分类：B；责任：QS增量口径；C各源consumer；DAT；DTL。

依据：原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。

接线：原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐

解除/完成条件：C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/news-evidence-journal.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.f｜数据增量价值实验

研究技术形态独立贡献

状态：价量子条件差异有旧描述；独立数据贡献未证，整条件未验收；继承分类：D；责任：QS原增量研究；DAT/C；DTL。

依据：已有四变体/五期限及失败数值；重复同窗口不能识别独立数据贡献，先停止无新信息重算。

接线：旧方法/产物保留；独立贡献未证，不称完成

解除/完成条件：QS明确新增数据的可反证假设并有新独立真实cohort才解除；不重复旧500/600窗口。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs`；`V6_BO/src/core/factor-shadow-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.g｜数据增量价值实验

研究历史经验独立贡献

状态：未逐条件验收；继承分类：B；责任：QS增量口径；C各源consumer；DAT；DTL。

依据：原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。

接线：原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐

解除/完成条件：C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。

源码/证据：`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`；`V6_BO/src/core/news-evidence-journal.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 49.h｜数据增量价值实验

检验新增数据是否改善质量

状态：价量子条件差异有旧描述；独立数据贡献未证，整条件未验收；继承分类：D；责任：QS原增量研究；DAT/C；DTL。

依据：已有四变体/五期限及失败数值；重复同窗口不能识别独立数据贡献，先停止无新信息重算。

接线：旧方法/产物保留；独立贡献未证，不称完成

解除/完成条件：QS明确新增数据的可反证假设并有新独立真实cohort才解除；不重复旧500/600窗口。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs`；`V6_BO/src/core/factor-shadow-evolution.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 50.e｜综合评分可信度实验

检验高分历史统计优势

状态：未逐条件验收；继承分类：E；责任：C冻结/后效；QS统计；DTL。

依据：9/8/unknown1评分分层是方法实证，不是高分真实历史优势；没有独立成熟真实评分分布。

接线：分层/校准方法已有；统计目标样本自然积累中

解除/完成条件：原评分时点、全部候选与后效同口径积累至可解释分母/不确定性；不杜撰桶n或高分优势。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 51.a｜公平策略排名

全部策略同数据口径

状态：未逐条件验收；继承分类：B；责任：C策略注册/评价；QS口径；DAT；DTL。

依据：已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。

接线：公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner

解除/完成条件：C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`。

## 51.b｜公平策略排名

全部策略同时间范围

状态：未逐条件验收；继承分类：B；责任：C策略注册/评价；QS口径；DAT；DTL。

依据：已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。

接线：公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner

解除/完成条件：C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`。

## 51.c｜公平策略排名

全部策略同基准

状态：未逐条件验收；继承分类：B；责任：C策略注册/评价；QS口径；DAT；DTL。

依据：已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。

接线：公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner

解除/完成条件：C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`。

## 51.d｜公平策略排名

全部策略同可成交条件

状态：未逐条件验收；继承分类：B；责任：C策略注册/评价；QS口径；DAT；DTL。

依据：已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。

接线：公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner

解除/完成条件：C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`。

## 53.e｜策略衰减检测

区分真实策略退化

状态：未逐条件验收；继承分类：E；责任：QS策略健康；C原记录；DTL。

依据：衰减/置信诊断方法已有；真实退化须足够自然成熟序列，不能用程序失败/缺数判策略退化。

接线：原成熟检测与健康reader已有；真实时间/样本不足

解除/完成条件：自然积累原策略版本同范围成熟窗口，保不确定性/数据变化分解，不额外造故障组。

源码/证据：`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 54.a｜自主学习训练场

用成功/失败/漏选/正确拒绝形成假设

状态：未逐条件验收；继承分类：B；责任：C原problem/knowledge；QS研究目标；DTL。

依据：原problem intake仅forecast-error-vs-naive；真实四类股票案例到学习假设尚无消费回执，不能塞聚合analysis冒成熟问题。

接线：知识/问题接口已有；四类stock-case→类型化假设消费合同缺

解除/完成条件：C/QS在原知识/问题接口限定case身份/原hash/目标/反证与预算，再用真实成熟四类输入，不另建学习平台。

源码/证据：`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`；`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`。

## 62.f｜通知洪峰实验（已验收，batch34）

重大风险通知不被普通消息阻塞

状态：已验收（#1070经#1086合入dev，feishuq.js p0PreemptMs=3000双触发有界抢占、未知不重试保去重）；整62闭合，43/80、357/452。原状态：该队列层边界已实测；整条件未验收；继承分类：A；责任：C通知队列/调用者；A时效/重复审查，DTL不实发。

依据：原queue实测active普通消息/补发阻塞P0，悬挂例风险到期未派发；这是具体安全时效缺口非行情不足。

接线：原优先队列/guard/重试已有；active阶段风险时效合同待修

解除/完成条件：C/A明确重大风险deadline/普通任务有界占用及未知发送结局，修原队列/调用者，不绕重试幂等或真实准入；只需必要原回归。

源码/证据：`V6_BO/feishuq.js`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-baseline.json`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-independent.json`。

## 80.d｜全系统最终实验评价

形成市场环境与策略适配矩阵

状态：未逐条件验收；继承分类：D；责任：C/总融合汇总；QS原研究；DTL交原件。

依据：本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。

接线：现有源产物可引用；待对应真实研究形成，不新平行报表/引擎

解除/完成条件：C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`。

## 80.e｜全系统最终实验评价

形成全策略历史评价

状态：未逐条件验收；继承分类：D；责任：C/总融合汇总；QS原研究；DTL交原件。

依据：本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。

接线：现有源产物可引用；待对应真实研究形成，不新平行报表/引擎

解除/完成条件：C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`。

## 80.i｜全系统最终实验评价

形成四类样本研究

状态：未逐条件验收；继承分类：D；责任：C/总融合汇总；QS原研究；DTL交原件。

依据：本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。

接线：现有源产物可引用；待对应真实研究形成，不新平行报表/引擎

解除/完成条件：C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`。

## 80.j｜全系统最终实验评价

形成数据及因子增量价值研究

状态：未逐条件验收；继承分类：D；责任：C/总融合汇总；QS原研究；DTL交原件。

依据：本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。

接线：现有源产物可引用；待对应真实研究形成，不新平行报表/引擎

解除/完成条件：C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。

源码/证据：`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`。

## 80.p｜全系统最终实验评价

上述每项均有实际运行能力及可追溯证据，不能只有报告

状态：未逐条件验收；继承分类：D；责任：C/总融合；A准确门禁；DTL。

依据：实际可运行与可追溯要求必须保留；不再启动一轮全80人工实验来制造全完成率。

接线：各已成能力有原入口/证据；其余仍按本111分类，不重复总组

解除/完成条件：总融合逐源验调用身份/有限scope，真实未知/延期独立保留；不是取消或签D完成。

源码/证据：`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`；`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`。
