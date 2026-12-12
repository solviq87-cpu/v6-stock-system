# 剩余111条件：业务价值与最终收口只读分类

正式基线 **40/80、340/452**；当前#1061候选 **41/80、341/452**，尚余111。两者分列；此文不改变原表、分母、字句或旧accepted/proof，也不签任何条件。

先处理真正有价值的工程：

- **36.h → C/A**：原historical-session固定board/ST fallback与按日期限价helper归属不一致。复用原helper处理支持范围或未知拒绝，保显式边界路径。
- **62.f → C/A**：原普通active任务/重试可阻塞P0；已有悬挂例风险到期未派发。原owner决定有界占用/deadline与未知结局合同，保重复/准入安全；本线不实发、不新建通知引擎。

这些A是原owner必要修复候选，不代表本轮授权改正式代码，亦不承诺原条件全域通过。其余先把已有真实冻结和合法资料沿原timer/成熟检测积累，避免“为了完成率”新造人工研究。

A＝有价值且当前可处理工程；B＝真实输入不足且需原自动积累/接线/补跑；C＝已有等价成果有限继承；D＝建议停止/延期的重复或价值待证动作；E＝自然周期/合法来源/外部资料。D不取消要求、不签完成。分类计数仅核覆盖111，不作目标比例：A2、B69、C2、D14、E24。

**26.a人工7控制不执行**；974f八文件完整保留为未执行材料。**43.a/f仅工程方法继承**：一个人工选择4窗口，不是4个真实失败股，不等真实研究完成。

各入口代号在文末映射精确路径，逐条字句、分类及SHA绑定见[review.json](review.json)。

## 04 历史全市场重演

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|04.a 在合法历史数据范围按历史交易日真实名册扫描全市场|E|现有PIT名册/日线准入方法可复用；今日名册不能证明旧日新退停及特殊状态全覆盖。 入口：universe,capture；已有原consumer；输入范围不足|DAT给合法逐日历史名册/状态与同源行情、首知版本，再沿原历史入口补缺日。 **DAT/C供数合同；DTL按支持范围回放**|
|04.b 覆盖当时股票、新股、退市股、停牌股和特殊状态|E|现有PIT名册/日线准入方法可复用；今日名册不能证明旧日新退停及特殊状态全覆盖。 入口：universe,capture；已有原consumer；输入范围不足|DAT给合法逐日历史名册/状态与同源行情、首知版本，再沿原历史入口补缺日。 **DAT/C供数合同；DTL按支持范围回放**|

## 09 近期A股真实行情专项

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|09.a 纳入2026年12月以来已发生且有合法完整数据支持的阶段|E|单股500根日线/其中12月9根；另五股2500根归档不是完整近期阶段；来源许可/用途和同范围资料未齐。 入口：capture,market；日线归档与timer已具备；不新增采集器|DAT/C确认现有来源可用范围及同日完整原件后按原日期积累；不等分钟阻挡日线。 **DAT/C；DTL**|
|09.b 核查指数与个股表现|B|原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。 入口：market,capture；现有方法与日线归档已具备；全市同窗输入接入/回执未证|复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。 **DAT/C原市场供数；DTL原回放**|
|09.c 核查市场广度|B|原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。 入口：market,capture；现有方法与日线归档已具备；全市同窗输入接入/回执未证|复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。 **DAT/C原市场供数；DTL原回放**|
|09.d 核查上涨家数|B|原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。 入口：market,capture；现有方法与日线归档已具备；全市同窗输入接入/回执未证|复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。 **DAT/C原市场供数；DTL原回放**|
|09.e 核查下跌家数|B|原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。 入口：market,capture；现有方法与日线归档已具备；全市同窗输入接入/回执未证|复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。 **DAT/C原市场供数；DTL原回放**|
|09.f 核查涨跌停结构|B|原指数/广度/涨跌/限停消费者已存在；有限归档缺同日合格市场分母，不能以单股补市场。 入口：market,capture；现有方法与日线归档已具备；全市同窗输入接入/回执未证|复用既有market snapshot/原归档，补真实来源时钟、成分及限停字段；原入口产出数值及unknown。 **DAT/C原市场供数；DTL原回放**|
|09.h 核查资金流向|E|真实资金范围/时点及422恢复未证，价格/强弱不能代净流入。 入口：linkage,capture；原资金/联动消费者存在；该源真实合法输入缺|DAT/C取得合格资金回执及统计范围/首次可知；不盲试旧失败源或补零。 **DAT/C资金owner**|
|09.i 核查热点变化|B|板块历史journal和原workspace导出已具备；热点变化还缺真实成员/分类版本同窗输入。 入口：linkage；已有journal/export，无需新导出器；真实板块序列消费未证|C/QS/DAT补原分类/成员生效时点与同basis序列，在原联动入口补跑。 **C/QS/DAT；DTL**|
|09.j 核查策略表现|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.k 用真实数据分类，不预先假定行情|B|原数值分类及风险解释consumer已实跑方法；真实近期同窗证据不足仍unknown。 入口：market,capture；分类器已具备；合格真实输入待原链补齐|真实广度/指数/成交/风险/首知同窗通过原准入后调用；不预设牛熊、单指数代全市。 **DAT/C市场输入；QS解释；DTL**|
|09.l 研究实际识别的机会|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.m 研究遗漏的机会|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.n 研究失败信号|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.o 研究正确拒绝的股票|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.p 研究明显退化策略|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.q 研究评分与实际表现背离|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.r 研究行情异常导致漏选|B|已有冻结/复盘/共同cohort及分层方法；当前少量unknown/合成标签不能回答近期真实后效。 入口：review,statistics,native,capture；冻结与成熟读取已有；真实同分母信号/排除→后效→统计消费回执不足|沿原producer冻结含正常排除/漏扫原因，待同期限真实标签成熟补跑原统计；不重算旧人工组。 **C原producer/原研究consumer；QS；DTL**|
|09.s 研究整体市场风险识别|B|原数值分类及风险解释consumer已实跑方法；真实近期同窗证据不足仍unknown。 入口：market,capture；分类器已具备；合格真实输入待原链补齐|真实广度/指数/成交/风险/首知同窗通过原准入后调用；不预设牛熊、单指数代全市。 **DAT/C市场输入；QS解释；DTL**|

## 10 指数与个股严重背离

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|10.a 研究指数涨多数股跌、权重护盘、赚钱效应恶化|E|旧119对仅方向/来源局部证据；多数股下跌、权重护盘与健康判断需要真实广度/权重。 入口：market,linkage；原方法具备；同窗真实群体范围缺|补合法权重/成分历史和市场广度；复用旧119对，不重复其计算。 **DAT/QS/C；DTL**|
|10.b 用广度与结构佐证，不以单一指数判市场健康|E|旧119对仅方向/来源局部证据；多数股下跌、权重护盘与健康判断需要真实广度/权重。 入口：market,linkage；原方法具备；同窗真实群体范围缺|补合法权重/成分历史和市场广度；复用旧119对，不重复其计算。 **DAT/QS/C；DTL**|

## 11 全市场大面积下跌

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|11.a 研究普跌、恐慌抛售、风险扩散、策略集体退化|E|普跌/恐慌/跨策略风险暴露是实际群体研究；人工风险洪峰已做不能再充真实结果。 入口：market,native；现有风险方法可用；极端真实群体与策略标签缺|取得同范围极端阶段、真实策略冻结和净成本后效；不新造人工洪峰。 **DAT/C/QS；DTL**|
|11.b 分析不同策略风险暴露、错误入选比例、风险过滤价值|E|普跌/恐慌/跨策略风险暴露是实际群体研究；人工风险洪峰已做不能再充真实结果。 入口：market,native；现有风险方法可用；极端真实群体与策略标签缺|取得同范围极端阶段、真实策略冻结和净成本后效；不新造人工洪峰。 **DAT/C/QS；DTL**|

## 12 千股跌停及流动性枯竭

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|12.a 研究大量跌停、连续跌停、成交不足、无法合理退出|E|原成交规则和拒买方法可继承；千股极端/连续锁板/排队退出的真实资料不齐。 入口：rules,capacity；执行方法已具备；真实极端范围和盘口资料缺|合法连续限停/停牌/量额和可退出资料；日线只支持其能回答部分，不能假定买进/卖出。 **DAT/C执行数据；QS；DTL**|

## 13 千股涨停及极端普涨

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|13.a 研究普涨、大量同时命中、涨停排队和买不进|E|原成交规则和拒买方法可继承；千股极端/连续锁板/排队退出的真实资料不齐。 入口：rules,capacity；执行方法已具备；真实极端范围和盘口资料缺|合法连续限停/停牌/量额和可退出资料；日线只支持其能回答部分，不能假定买进/卖出。 **DAT/C执行数据；QS；DTL**|

## 14 连续阴跌与慢性风险

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|14.a 研究长期缓跌、反复弱反弹、成交萎缩、赚钱效应持续下降|E|旧50组只有限形态描述，不能证明长期弱反弹、缩量和赚钱效应趋势。 入口：patterns,market；有限日线结果已有；真实长期同范围资料缺|自然积累多日同口径量价及群体后效；复用已存50组不重算。 **DAT/QS；DTL**|
|14.b 检查长期重复推荐逐渐失效信号|B|重复推荐是否逐渐失效需要原推荐身份、时点与成熟标签，已有冻结/原复盘可承接。 入口：review,capture；原冻结/窗口具备；真实重复推荐串联研究回执未证|沿原decisionId/freezeHash读取重复推荐及各自后效，禁止事后突出股反造信号。 **C原producer/复盘；QS；DTL**|

## 15 盘中突然跳水

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|15.a 研究指数、板块、个股快速下跌|E|快速下跌/极端日内反转及实际延迟不能由日OHLC确定先后；现有状态/队列控制不代真实事件。 入口：market,rules,queue；原控制可继承；实际日内行情与系统时间回执缺|合法分钟/逐笔与事件/任务/通知实际时钟；仅此日内结论待分钟，不阻日线研究。 **DAT/C/A原时序/风险；DTL**|
|15.b 验证风险识别、数据更新、策略响应和通知延迟|E|快速下跌/极端日内反转及实际延迟不能由日OHLC确定先后；现有状态/队列控制不代真实事件。 入口：market,rules,queue；原控制可继承；实际日内行情与系统时间回执缺|合法分钟/逐笔与事件/任务/通知实际时钟；仅此日内结论待分钟，不阻日线研究。 **DAT/C/A原时序/风险；DTL**|

## 16 高开低走与竞价失效

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|16.a 研究强竞价后开盘快速转弱|E|旧有限日线研究和39差异保留；竞价/日内/资金语义不在该OHLC证据内。 入口：patterns,market；有限结果已保存；不可补造成竞价/诱多/资金证据|DAT给竞价/分钟/资金及首次可知；先交QS明确旧窗口方法数值语义，不为收口重跑同组。 **QS原方法；DAT/C输入；DTL保失败**|
|16.b 分析竞价信号有效窗口和失败特征|E|旧有限日线研究和39差异保留；竞价/日内/资金语义不在该OHLC证据内。 入口：patterns,market；有限结果已保存；不可补造成竞价/诱多/资金证据|DAT给竞价/分钟/资金及首次可知；先交QS明确旧窗口方法数值语义，不为收口重跑同组。 **QS原方法；DAT/C输入；DTL保失败**|

## 17 冲高回落与突破失败

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|17.a 研究放量冲高回落、假突破、诱多、价格资金背离|E|旧有限日线研究和39差异保留；竞价/日内/资金语义不在该OHLC证据内。 入口：patterns,market；有限结果已保存；不可补造成竞价/诱多/资金证据|DAT给竞价/分钟/资金及首次可知；先交QS明确旧窗口方法数值语义，不为收口重跑同组。 **QS原方法；DAT/C输入；DTL保失败**|

## 18 天地板与地天板

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|18.a 研究极端日内反转、信号状态快速变化|E|快速下跌/极端日内反转及实际延迟不能由日OHLC确定先后；现有状态/队列控制不代真实事件。 入口：market,rules,queue；原控制可继承；实际日内行情与系统时间回执缺|合法分钟/逐笔与事件/任务/通知实际时钟；仅此日内结论待分钟，不阻日线研究。 **DAT/C/A原时序/风险；DTL**|
|18.b 验证风险升级和原判断失效|E|快速下跌/极端日内反转及实际延迟不能由日OHLC确定先后；现有状态/队列控制不代真实事件。 入口：market,rules,queue；原控制可继承；实际日内行情与系统时间回执缺|合法分钟/逐笔与事件/任务/通知实际时钟；仅此日内结论待分钟，不阻日线研究。 **DAT/C/A原时序/风险；DTL**|

## 19 龙头集体退潮

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|19.a 研究核心龙头走弱、跟风风险扩散、连板高度下降和热点退潮|B|原market-linkage-history已做同窗/成员控制与强弱迁移；龙头/跟风/轮动还缺真实群体持续序列。 入口：linkage；journal与现有export具备；实体/群体输入合同待C/QS|复用原板块/成员/核心股身份、版本与连续合法时钟；资金迁移不得用价格强弱冒充。 **C/QS/DAT；DTL**|

## 20 热点快速轮动

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|20.a 研究板块频繁切换、资金迁移、热点持续缩短和策略滞后|B|原market-linkage-history已做同窗/成员控制与强弱迁移；龙头/跟风/轮动还缺真实群体持续序列。 入口：linkage；journal与现有export具备；实体/群体输入合同待C/QS|复用原板块/成员/核心股身份、版本与连续合法时钟；资金迁移不得用价格强弱冒充。 **C/QS/DAT；DTL**|

## 21 大小盘严重分化

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|21.a 研究权重、小盘、成长、价值分化|E|单股/两指数不是大小盘成长价值分组，策略适配亦无完整真实分母。 入口：market,native；原分组/统计方法可复用；历史风格成员与标签缺|合法市值/风格成员时点、策略信号及后效同窗，保持未覆盖范围未知。 **DAT/QS/C；DTL**|
|21.b 评价各策略适配范围|E|单股/两指数不是大小盘成长价值分组，策略适配亦无完整真实分母。 入口：market,native；原分组/统计方法可复用；历史风格成员与标签缺|合法市值/风格成员时点、策略信号及后效同窗，保持未覆盖范围未知。 **DAT/QS/C；DTL**|

## 22 缩量反弹与放量暴跌

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|22.b 区分弱反弹、趋势修复、风险释放和真实反转|D|旧描述和独立39差异已保留；重复人工改阈值不能证明弱反弹/真实反转，业务价值未证。 入口：patterns,market；旧组完成但边界未解；不运行新人工同组|QS先说明数值/谓词差异是否影响业务假设，再以真实独立时期解除延期；不抹失败。 **QS原方法owner；DTL**|

## 23 政策及突发事件冲击

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|23.a 仅研究合法历史资料支持的政策、重大公告和外围冲击|B|原事件journal/queryAt和撤回/修订方法已具备；缺实际合法事件与市场反应的同窗研究。 入口：events,linkage；原时钟/历史回放接口已有；真实事件→后效消费未证|用已授权事件原件的首次可知/修订版本和后效，不事后填事件叙事；复用原事件journal。 **C事件接口/DAT合法源；QS；DTL**|
|23.b 记录事件首次可知和后续反应|B|原事件journal/queryAt和撤回/修订方法已具备；缺实际合法事件与市场反应的同窗研究。 入口：events,linkage；原时钟/历史回放接口已有；真实事件→后效消费未证|用已授权事件原件的首次可知/修订版本和后效，不事后填事件叙事；复用原事件journal。 **C事件接口/DAT合法源；QS；DTL**|

## 25 市场状态分类

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|25.a 研究牛、熊、震荡、弱修复、强加速、退潮、流动收缩及其他适用状态|E|原分类解释能力已完成；多种真实市场阶段及适用状态研究仍需实际样本。 入口：market；原分类入口可用，非待建模型|自然取得合格不同阶段资料，按原数值分类保unknown，不预设近期牛熊。 **DAT/QS/C；DTL**|

## 26 市场状态转换

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|26.a 研究强转弱、弱转强及其他状态转换|D|974f人工7控制仅未执行方法预备；无新研究假设/真实资料价值，停止推进该人工组。 入口：transition,market；原递归分类API已具备；正转换准备未执行且不授权|出现合格多日真实输入和明确要回答的转换问题后再评估原API，不为增加完成数运行。 **QS研究价值；C原API；DTL保冻结材料**|

## 27 全策略市场适配矩阵

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|27.a 全部现有策略按环境建立历史表现矩阵|B|原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。 入口：native,capture,statistics；有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认|C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。 **C策略注册/原runner；DAT/QS；DTL**|
|27.b 呈现适用范围、失效条件、风险暴露、统计不确定性|B|原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。 入口：native,capture,statistics；有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认|C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。 **C策略注册/原runner；DAT/QS；DTL**|

## 28 策略生存能力

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|28.a 研究极端下仍有统计优势和明显退化的策略|B|原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。 入口：native,capture,statistics；有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认|C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。 **C策略注册/原runner；DAT/QS；DTL**|

## 30 市场风险恢复研究

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|30.a 研究极端结束后的修复过程|B|原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。 入口：market,linkage,native,capture；已有库/归档；多维恢复消费回执未证，无需新恢复引擎|按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。 **DAT/C各维来源；QS恢复合同；DTL**|
|30.b 分析市场广度恢复顺序|B|原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。 入口：market,linkage,native,capture；已有库/归档；多维恢复消费回执未证，无需新恢复引擎|按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。 **DAT/C各维来源；QS恢复合同；DTL**|
|30.c 分析资金恢复顺序|E|资金恢复顺序需要真实合格资金时序，现有价格强弱不能代用。 入口：linkage；原联动可用；真实资金时序缺|合法同口径资金多日回执及首次可知；不造净流入。 **DAT/C资金；QS**|
|30.d 分析板块恢复顺序|B|原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。 入口：market,linkage,native,capture；已有库/归档；多维恢复消费回执未证，无需新恢复引擎|按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。 **DAT/C各维来源；QS恢复合同；DTL**|
|30.e 分析成交量恢复顺序|B|原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。 入口：market,linkage,native,capture；已有库/归档；多维恢复消费回执未证，无需新恢复引擎|按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。 **DAT/C各维来源；QS恢复合同；DTL**|
|30.f 分析核心股票恢复顺序|B|原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。 入口：market,linkage,native,capture；已有库/归档；多维恢复消费回执未证，无需新恢复引擎|按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。 **DAT/C各维来源；QS恢复合同；DTL**|
|30.g 分析策略信号恢复顺序|B|原市场/联动/策略方法与日线存档可承接恢复序列；缺真实同窗多日恢复输入及各维对齐。 入口：market,linkage,native,capture；已有库/归档；多维恢复消费回执未证，无需新恢复引擎|按各维真实首次可知积累，先支持日线广度/量/板块/核心股/信号，不以资金或分钟缺阻其他维。 **DAT/C各维来源；QS恢复合同；DTL**|
|30.h 产生可验证市场恢复研究候选|D|尚无真实恢复序列支持可检验假设；现在再造候选JSON只增产物，不产生有效研究。 入口：market,linkage；原候选/研究接口可复用；当前不新增候选组|上游30各维形成明确反证/预测目标后由QS提出候选，再复用原评估，保未完成。 **QS原研究；C候选入口；DTL**|

## 31 全策略独立实验

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|31.a 全部现有正式策略独立历史验证|B|原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。 入口：native,capture,statistics；有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认|C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。 **C策略注册/原runner；DAT/QS；DTL**|
|31.b 全部现有研究策略独立历史验证|B|原native/独立归因与历史回放可用；四体系unknown/旧形态不等全部策略的真实独立评价。 入口：native,capture,statistics；有限原runner已具备；全部注册策略→同窗真实cohort接线/输入待原owner确认|C导出现有正式/研究策略身份与各自所需字段，复用原runner；DAT补支持子集，未支持明确列出。 **C策略注册/原runner；DAT/QS；DTL**|

## 32 六大形态专项验证

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|32.h 按不同环境分析命中质量|B|原五种有限形态与五期限描述已完成；跨环境命中/失败/可成交后效需原身份及真实成熟样本。 入口：native,patterns,rules；原形态runner/成本门禁已有；合格历史身份/环境和后效缺|原DAT/C逐日资格与状态准入，沿原窗口新增资料自然补跑，不重算旧600及50组。 **DAT/C/QS；DTL**|
|32.i 分析失败模式|B|原五种有限形态与五期限描述已完成；跨环境命中/失败/可成交后效需原身份及真实成熟样本。 入口：native,patterns,rules；原形态runner/成本门禁已有；合格历史身份/环境和后效缺|原DAT/C逐日资格与状态准入，沿原窗口新增资料自然补跑，不重算旧600及50组。 **DAT/C/QS；DTL**|
|32.j 分析实际可成交表现|B|原五种有限形态与五期限描述已完成；跨环境命中/失败/可成交后效需原身份及真实成熟样本。 入口：native,patterns,rules；原形态runner/成本门禁已有；合格历史身份/环境和后效缺|原DAT/C逐日资格与状态准入，沿原窗口新增资料自然补跑，不重算旧600及50组。 **DAT/C/QS；DTL**|

## 36 真实交易规则模拟

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|36.h 按证券类型实际适用规则处理|A|当前historical-session.limitPct仍固定board/ST fallback，与按日期rateBpFor合同冲突；有明确误用风险。 入口：rules；两个原helper已存在；原回放caller规则归属未统一|C复用按日期/板型/ST原规则或未知拒绝，保显式已给边界路径；A核真实caller，不必新市场实验。 **C原执行/回放owner；A复核。DTL不越权改正式策略**|

## 40 机会容量与可成交性

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|40.a 研究不同成交量、股票规模和市场流动性下的策略可执行程度|B|薄consumer、原monitor显式capacity manifest hook与独审已完成；缺真实同源PIT规模/量额联合cohort。 入口：capacity,capture；接线已具备；不得再建容量consumer或新timer|DAT提供合法市值/量额/市场流动性原件，走原manifest按新身份补跑，旧1071直接复用。 **DAT/C原输入；QS口径；DTL**|

## 41 四类样本体系

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|41.a 研究选中后表现良好的股票|B|原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。 入口：review,statistics,capture；统计consumer已有；真实四类同分母成熟标签接续不足|原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。 **C producer/复盘；QS标签；DTL**|
|41.b 研究选中后表现不佳的股票|B|原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。 入口：review,statistics,capture；统计consumer已有；真实四类同分母成熟标签接续不足|原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。 **C producer/复盘；QS标签；DTL**|
|41.c 研究未选中但后来表现突出的股票|B|原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。 入口：review,statistics,capture；统计consumer已有；真实四类同分母成熟标签接续不足|原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。 **C producer/复盘；QS标签；DTL**|
|41.d 研究被排除且后来表现不佳的股票|B|原strategyCompetition确分selected/rejected后效；旧40人工标签并非四类真实股，且漏选正例非空未证。 入口：review,statistics,capture；统计consumer已有；真实四类同分母成熟标签接续不足|原冻结保全部候选/排除/扫描原因，按同期限/费用补真实成熟后效；不拿null当0。 **C producer/复盘；QS标签；DTL**|

## 42 成功案例研究

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|42.a 找成功信号共同特征|B|已有原特征/事件超额/置信方法，不能以两人工事件证明成功共同特征或统计优势。 入口：review,statistics；方法具备；真实成功样本与基准成熟消费不足|原成功样本、共同分母/环境/基准与独立时期够用后复用统计；不反造成功信号。 **QS统计/特征；C原归档；DTL**|
|42.b 区分统计优势和偶然市场上涨|B|已有原特征/事件超额/置信方法，不能以两人工事件证明成功共同特征或统计优势。 入口：review,statistics；方法具备；真实成功样本与基准成熟消费不足|原成功样本、共同分母/环境/基准与独立时期够用后复用统计；不反造成功信号。 **QS统计/特征；C原归档；DTL**|

## 43 失败案例研究

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|43.a 建立失败案例库|C|原L33实际写journal/review/index及旧cutoff重演；仅一个人工选择4负窗口，不是4真实失败股/净亏交易。 入口：failure,review；工程方法与原CI已具备，可直接继承；真实研究样本未具备|直接引用7517原CI46870/46876及hash链，不再人工跑同组；真实失败研究待真实冻结/后效自然积累。 **C原复盘/归档；QS真实研究；DTL继承方法，非签整项**|
|43.b 保存失败时的市场环境|B|原freeze已有market/strategies/plan/evidence/风险相关字段及hash链；L33仅green/空metrics，未证明完整失败时上下文。 入口：failure,review；原保存/导出路径已有；上下文真实填充/失败时点对齐未证；不造新exporter|原producer保当时真实字段、来源/质量/风险版本，复用freezeHash及后效原件；缺字段由C/QS明确合同。 **C原producer/保存；QS失败上下文；DTL**|
|43.c 保存失败时的策略条件|B|原freeze已有market/strategies/plan/evidence/风险相关字段及hash链；L33仅green/空metrics，未证明完整失败时上下文。 入口：failure,review；原保存/导出路径已有；上下文真实填充/失败时点对齐未证；不造新exporter|原producer保当时真实字段、来源/质量/风险版本，复用freezeHash及后效原件；缺字段由C/QS明确合同。 **C原producer/保存；QS失败上下文；DTL**|
|43.d 保存失败时的数据质量|B|原freeze已有market/strategies/plan/evidence/风险相关字段及hash链；L33仅green/空metrics，未证明完整失败时上下文。 入口：failure,review；原保存/导出路径已有；上下文真实填充/失败时点对齐未证；不造新exporter|原producer保当时真实字段、来源/质量/风险版本，复用freezeHash及后效原件；缺字段由C/QS明确合同。 **C原producer/保存；QS失败上下文；DTL**|
|43.e 保存失败时的风险状态|B|原freeze已有market/strategies/plan/evidence/风险相关字段及hash链；L33仅green/空metrics，未证明完整失败时上下文。 入口：failure,review；原保存/导出路径已有；上下文真实填充/失败时点对齐未证；不造新exporter|原producer保当时真实字段、来源/质量/风险版本，复用freezeHash及后效原件；缺字段由C/QS明确合同。 **C原producer/保存；QS失败上下文；DTL**|
|43.f 保存失败时的后续走势|C|原L33实际写journal/review/index及旧cutoff重演；仅一个人工选择4负窗口，不是4真实失败股/净亏交易。 入口：failure,review；工程方法与原CI已具备，可直接继承；真实研究样本未具备|直接引用7517原CI46870/46876及hash链，不再人工跑同组；真实失败研究待真实冻结/后效自然积累。 **C原复盘/归档；QS真实研究；DTL继承方法，非签整项**|

## 44 漏选案例研究

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|44.a 分析明显上涨股票未选原因|B|现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。 入口：review,statistics,native；原冻结/理由consumer已有；真实漏选样本与原因全链未证|原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。 **C原扫描/理由/归档；QS判因；DTL**|
|44.b 区分正常排除|B|现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。 入口：review,statistics,native；原冻结/理由consumer已有；真实漏选样本与原因全链未证|原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。 **C原扫描/理由/归档；QS判因；DTL**|
|44.c 区分数据缺失|B|现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。 入口：review,statistics,native；原冻结/理由consumer已有；真实漏选样本与原因全链未证|原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。 **C原扫描/理由/归档；QS判因；DTL**|
|44.d 区分异常漏扫|B|现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。 入口：review,statistics,native；原冻结/理由consumer已有；真实漏选样本与原因全链未证|原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。 **C原扫描/理由/归档；QS判因；DTL**|
|44.e 区分信号滞后|B|现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。 入口：review,statistics,native；原冻结/理由consumer已有；真实漏选样本与原因全链未证|原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。 **C原扫描/理由/归档；QS判因；DTL**|
|44.f 区分策略适用范围|B|现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。 入口：review,statistics,native；原冻结/理由consumer已有；真实漏选样本与原因全链未证|原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。 **C原扫描/理由/归档；QS判因；DTL**|
|44.g 区分真实设计缺陷|B|现有排除/证据/扫描与复盘原因可承接区分；尚无真实突出未选股的同期完整原因链。 入口：review,statistics,native；原冻结/理由consumer已有；真实漏选样本与原因全链未证|原scanReceipt/候选/准入保存正常排除、缺数、漏扫、晚信号、适用域/设计原因；成熟标签到后查询原链。 **C原扫描/理由/归档；QS判因；DTL**|

## 45 正确拒绝研究

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|45.a 观察风险条件/策略门禁排除后的后效|B|原被拒后效与避免损失统计方法存在；人工cash/rejection不是过滤条件真实经济价值。 入口：review,statistics；原共同cohort方法具备；真实排除后效/对照缺|同一候选范围、成本及成熟窗口保拒绝条件/后效，统计不因未交易自动归功过滤。 **QS因果/统计；C原排除记录；DTL**|
|45.b 验证过滤条件真实价值|B|原被拒后效与避免损失统计方法存在；人工cash/rejection不是过滤条件真实经济价值。 入口：review,statistics；原共同cohort方法具备；真实排除后效/对照缺|同一候选范围、成本及成熟窗口保拒绝条件/后效，统计不因未交易自动归功过滤。 **QS因果/统计；C原排除记录；DTL**|

## 47 历史相似场景引擎

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|47.b 研究市场相似场景|B|已有workspace/export完整联动证据；当前similarCases候选仍stock，缺原生market/sector实体消费合同。 入口：linkage；保存导出已有；原entity/query/特征/成熟标签接线确缺，禁止stock改码|C在原相似入口接实体/query，QS定特征/成熟标签，DAT给合法成员/首知序列；DTL只补必要适配。 **C/QS/DAT原owner；DTL，不新引擎/工作台**|
|47.c 研究板块相似场景|B|已有workspace/export完整联动证据；当前similarCases候选仍stock，缺原生market/sector实体消费合同。 入口：linkage；保存导出已有；原entity/query/特征/成熟标签接线确缺，禁止stock改码|C在原相似入口接实体/query，QS定特征/成熟标签，DAT给合法成员/首知序列；DTL只补必要适配。 **C/QS/DAT原owner；DTL，不新引擎/工作台**|

## 48 因子消融实验

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|48.b 研究替换因子的实质差异|D|原4变体是移除/子条件差异，未有有效A→B替换假设；现在为补条款盲替换资源收益不明。 入口：ablation,learning；原消融与候选框架可用；没有已证替换实验，不冒已完成|QS提出有原失败证据和机制依据的替换目标/成本收益，合法独立样本够后再用原框架。 **QS因子假设；C原候选；DTL保旧失败**|
|48.c 识别有效因子|B|原消融真实失败与零值须保；移除后局部匹配增减不能证明有效/无效因子。 入口：ablation,statistics；框架已有；真实有效性/独立成熟样本缺|在合法独立时期/证券与成本同口径检验原假设；不为PASS删因子或提高收益叙述。 **QS统计/因子；DAT/C；DTL**|
|48.e 识别无效因子|B|原消融真实失败与零值须保；移除后局部匹配增减不能证明有效/无效因子。 入口：ablation,statistics；框架已有；真实有效性/独立成熟样本缺|在合法独立时期/证券与成本同口径检验原假设；不为PASS删因子或提高收益叙述。 **QS统计/因子；DAT/C；DTL**|

## 49 数据增量价值实验

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|49.a 研究行情独立贡献|D|已有四变体/五期限及失败数值；重复同窗口不能识别独立数据贡献，先停止无新信息重算。 入口：ablation,statistics；旧方法/产物保留；独立贡献未证，不称完成|QS明确新增数据的可反证假设并有新独立真实cohort才解除；不重复旧500/600窗口。 **QS原增量研究；DAT/C；DTL**|
|49.b 研究资金独立贡献|B|原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。 入口：linkage,events,learning,statistics；原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐|C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。 **QS增量口径；C各源consumer；DAT；DTL**|
|49.c 研究板块独立贡献|B|原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。 入口：linkage,events,learning,statistics；原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐|C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。 **QS增量口径；C各源consumer；DAT；DTL**|
|49.d 研究新闻独立贡献|B|原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。 入口：linkage,events,learning,statistics；原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐|C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。 **QS增量口径；C各源consumer；DAT；DTL**|
|49.e 研究基本面独立贡献|B|原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。 入口：linkage,events,learning,statistics；原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐|C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。 **QS增量口径；C各源consumer；DAT；DTL**|
|49.f 研究技术形态独立贡献|D|已有四变体/五期限及失败数值；重复同窗口不能识别独立数据贡献，先停止无新信息重算。 入口：ablation,statistics；旧方法/产物保留；独立贡献未证，不称完成|QS明确新增数据的可反证假设并有新独立真实cohort才解除；不重复旧500/600窗口。 **QS原增量研究；DAT/C；DTL**|
|49.g 研究历史经验独立贡献|B|原资金/板块/新闻/财务/知识档案已有局部接口；不存在已证独立贡献结论，不可混同相关或缺数。 入口：linkage,events,learning,statistics；原材料/时钟消费者部分具备；各源→同cohort有/无该源比较合同/真实回执未齐|C/QS按各源定义原字段、可知时及同分母缺项，DAT补合法原件；复用原消融，禁任意proxy替代。 **QS增量口径；C各源consumer；DAT；DTL**|
|49.h 检验新增数据是否改善质量|D|已有四变体/五期限及失败数值；重复同窗口不能识别独立数据贡献，先停止无新信息重算。 入口：ablation,statistics；旧方法/产物保留；独立贡献未证，不称完成|QS明确新增数据的可反证假设并有新独立真实cohort才解除；不重复旧500/600窗口。 **QS原增量研究；DAT/C；DTL**|

## 50 综合评分可信度实验

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|50.e 检验高分历史统计优势|E|9/8/unknown1评分分层是方法实证，不是高分真实历史优势；没有独立成熟真实评分分布。 入口：review,statistics；分层/校准方法已有；统计目标样本自然积累中|原评分时点、全部候选与后效同口径积累至可解释分母/不确定性；不杜撰桶n或高分优势。 **C冻结/后效；QS统计；DTL**|

## 51 公平策略排名

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|51.a 全部策略同数据口径|B|已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。 入口：native,statistics,rules；公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner|C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。 **C策略注册/评价；QS口径；DAT；DTL**|
|51.b 全部策略同时间范围|B|已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。 入口：native,statistics,rules；公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner|C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。 **C策略注册/评价；QS口径；DAT；DTL**|
|51.c 全部策略同基准|B|已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。 入口：native,statistics,rules；公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner|C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。 **C策略注册/评价；QS口径；DAT；DTL**|
|51.d 全部策略同可成交条件|B|已有共同cohort/费用/基准/成交方法；全部正式和研究策略清单/输入覆盖未完整绑定。 入口：native,statistics,rules；公平方法已有；全注册策略→同数据/窗口/基准/成交输入覆盖待原owner|C给原注册身份/版本与所需输入范围，沿原评价器明确支持/不支持和共同分母，不把四体系当全部。 **C策略注册/评价；QS口径；DAT；DTL**|

## 53 策略衰减检测

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|53.e 区分真实策略退化|E|衰减/置信诊断方法已有；真实退化须足够自然成熟序列，不能用程序失败/缺数判策略退化。 入口：review,statistics；原成熟检测与健康reader已有；真实时间/样本不足|自然积累原策略版本同范围成熟窗口，保不确定性/数据变化分解，不额外造故障组。 **QS策略健康；C原记录；DTL**|

## 54 自主学习训练场

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|54.a 用成功/失败/漏选/正确拒绝形成假设|B|原problem intake仅forecast-error-vs-naive；真实四类股票案例到学习假设尚无消费回执，不能塞聚合analysis冒成熟问题。 入口：learning,review,statistics；知识/问题接口已有；四类stock-case→类型化假设消费合同缺|C/QS在原知识/问题接口限定case身份/原hash/目标/反证与预算，再用真实成熟四类输入，不另建学习平台。 **C原problem/knowledge；QS研究目标；DTL**|

## 62 通知洪峰实验

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|62.f 重大风险通知不被普通消息阻塞|A|原queue实测active普通消息/补发阻塞P0，悬挂例风险到期未派发；这是具体安全时效缺口非行情不足。 入口：queue；原优先队列/guard/重试已有；active阶段风险时效合同待修|C/A明确重大风险deadline/普通任务有界占用及未知发送结局，修原队列/调用者，不绕重试幂等或真实准入；只需必要原回归。 **C通知队列/调用者；A时效/重复审查，DTL不实发**|

## 80 全系统最终实验评价

|原ID / 原文|类|短依据；现入口/接线|解除条件 / owner|
|---|---|---|---|
|80.d 形成市场环境与策略适配矩阵|D|本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。 入口：native,review,statistics,learning；现有源产物可引用；待对应真实研究形成，不新平行报表/引擎|C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。 **C/总融合汇总；QS原研究；DTL交原件**|
|80.e 形成全策略历史评价|D|本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。 入口：native,review,statistics,learning；现有源产物可引用；待对应真实研究形成，不新平行报表/引擎|C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。 **C/总融合汇总；QS原研究；DTL交原件**|
|80.f 形成策略生存能力报告|D|本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。 入口：native,review,statistics,learning；现有源产物可引用；待对应真实研究形成，不新平行报表/引擎|C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。 **C/总融合汇总；QS原研究；DTL交原件**|
|80.h 形成风险暴露及失败案例库|D|本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。 入口：native,review,statistics,learning；现有源产物可引用；待对应真实研究形成，不新平行报表/引擎|C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。 **C/总融合汇总；QS原研究；DTL交原件**|
|80.i 形成四类样本研究|D|本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。 入口：native,review,statistics,learning；现有源产物可引用；待对应真实研究形成，不新平行报表/引擎|C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。 **C/总融合汇总；QS原研究；DTL交原件**|
|80.j 形成数据及因子增量价值研究|D|本条是27/28/31/41–49等已有输出的最终融合，另造报告/重跑组没有独立研究价值；未完成原要求仍保留。 入口：native,review,statistics,learning；现有源产物可引用；待对应真实研究形成，不新平行报表/引擎|C/总融合按原ID引用上游实际产物及hash/范围；缺项如实列出，不等全部成熟卡无关安全上线。 **C/总融合汇总；QS原研究；DTL交原件**|
|80.p 上述每项均有实际运行能力及可追溯证据，不能只有报告|D|实际可运行与可追溯要求必须保留；不再启动一轮全80人工实验来制造全完成率。 入口：capture,native,review；各已成能力有原入口/证据；其余仍按本111分类，不重复总组|总融合逐源验调用身份/有限scope，真实未知/延期独立保留；不是取消或签D完成。 **C/总融合；A准确门禁；DTL**|

## 复用入口与边界

- `universe`：historicalUniverseCoverage / assertAdmissibleHistoricalEvidence / runValidatedBacktest；`V6_BO/src/core/historical-universe.js`；`V6_BO/src/core/historical-validation.js`
- `market`：classifyObservedMarket / classifyMarket；`V6_BO/src/core/observed-market-regime.js`；`V6_BO/src/core/market-regime.js`；`V6_BO/src/core/market-mechanism-risk.js`
- `transition`：prepareStrategyResearch / compareStrategyEnsemble；`V6_BO/src/core/strategy-ensemble-research.js`；`https://github.com/solviq87-cpu/v6-stock-system/blob/974f9d058d0587844fa260a2985168449e8cffc9/V6_BO/docs/validation/digital-twin-20261211/market-transition-method-20261212/plan.json`
- `native`：runNativeDaily / attributeIndependentStrategies / replayNativeStrategyEvidence；`V6_BO/src/core/native-strategy-daily-runner.js`；`V6_BO/src/core/independent-strategy-attribution.js`；`V6_BO/src/core/strategy-evidence-replay.js`
- `capture`：createArchiveMonitor / runDailyCycle / runProspectiveShadowResearch；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/src/core/factor-daily-research-cycle.js`
- `review`：freezeBoard / dailyReview / buildReviewCaseIndex；`V6_BO/src/core/daily-pick-review.js`；`V6_BO/src/core/pick-review-diagnostics.js`；`V6_BO/src/core/pick-producer-freeze.js`
- `statistics`：strategyCompetition / buildEvolutionStatistics；`V6_BO/src/core/evolution-research-statistics.js`；`V6_BO/src/core/research-stats-validity.js`；`V6_BO/tests/evolution-statistics.test.js`
- `failure`：原L33 fixture真实journal→dailyReview→buildReviewCaseIndex；原CI7686/7687；`V6_BO/docs/validation/digital-twin-20261211/failure-case-method-evidence-20261212/evidence.json`；`V6_BO/docs/validation/digital-twin-20261211/failure-case-method-evidence-20261212/ci-excerpt.json`
- `patterns`：原已保存risk-pattern-window结果与独验39差异；不是新运行入口；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-result.json`；`V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window-baseline-independent-run.json`
- `capacity`：makeCapacityOperations(...).runOnce / archive-monitor.consumeCapacity内部显式manifest hook；`V6_BO/docs/validation/digital-twin-20261211/capacity-study.cjs`；`V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs`；`V6_BO/docs/validation/digital-twin-20261211/cap-size-consumer-20261212/consumer.cjs`
- `rules`：historical-session.limitPct / a-share-price-limit.rateBpFor；`V6_BO/src/strategy/historical-session.js`；`V6_BO/src/core/a-share-price-limit.js`；`V6_BO/docs/validation/digital-twin-20261211/execution-rule-ownership-gap-20261212.json`
- `queue`：createQueue / drain/runAttempt：running期间P0不能中断active；`V6_BO/feishuq.js`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-baseline.json`；`V6_BO/docs/validation/digital-twin-20261211/notification-flood-independent.json`
- `linkage`：enrichMarketLinkageHistory / workspaceView / exportResearch；`V6_BO/src/core/market-linkage-history.js`；`V6_BO/src/core/research-workspace.js`；`V6_BO/docs/validation/digital-twin-20261211/similar-market-sector-contract-gap-20261212/inventory.json`
- `events`：appendBatch / queryAt；`V6_BO/src/core/news-evidence-journal.js`
- `ablation`：原native-subcondition-ablation四变体driver；不是替换A→B结果；`V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs`；`V6_BO/src/core/factor-shadow-evolution.js`
- `learning`：registerResearchProblem / readResearchProblems / saveKnowledge / buildEvolutionReport；`V6_BO/src/core/research-problem-intake.js`；`V6_BO/src/core/research-knowledge-index.js`；`V6_BO/src/core/intelligence-evolution.js`

原43方法固定7517主job150745469436，日志46870/46876；原同源browser日志只保身份，不代研究。39差异、旧失败、人工/真实/未知和首知范围一概保留。原market/sector entity C/QS合同、DAT合法原件、学习类型化目标各归原owner；不把正式部署当隔离研究前提。

根负责门禁、正式收口与原C/总融合；本轮0业务/新实验/旧测试/采集/checker/上传/生产。

未执行26a工具/计划保留在固定974f及隔离保存分支，本文仅把该引用改为永久Git链接，不把预备工具加入正式运行/调度；原111分类、原文和状态不变。
