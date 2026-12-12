# 原编号第21批验收

本批只追加25.b，累计319/452、34/80，整项数不变，25.a继续未验收。只复用固定e10的原消费者和CI，本批0业务/测试/实验/checker/采集。旧25对象、条件和metadata完整保priorConditions/priorMetadataAtNumberedCloseout20261212；parent20与旧1–20审计不改。

## 原实际断言

CI5257给原classifyMarket的六成分依次为：广度68、趋势72、量能65、风险30、波动42、情绪70。原断言结果为regime与observedRegime均trend，observedInputs等于inputs，覆盖6/6，趋势权重1、反转权重0.75。attack/defensive的具体旧返回数值没有打印，未在这里补算或冒成原日志。

CI8993是另一人工横截面：4证券中2涨、1跌、1平，原消费者实际计算广度50，并结合独立有日期评分，usable为true、inputs.breadth为50。它不是单股MA或只看一个指数，也不是实际全市场观测。licensed-market/independent-index仅合成合同字符串，不能认证合法许可或真实来源。

## 分类依据与顺序

六成分顺序是广度、趋势、量能、风险、波动、情绪。原attack公式为`0.28*广度 + 0.28*趋势 + 0.16*量能 + 0.16*情绪 - 0.12*风险`；原defensive为`0.45*风险 + 0.30*波动 + 0.25*(100-广度)`。

按原源码必须依序判断：先attack≥66且defensive<48为进攻risk_on；否则defensive≥60为防守risk_off；再否则趋势≥60且广度≥52为trend；再否则波动≥65且趋势<50为mean_reversion；其余neutral。因此不能只列趋势/广度两阈值，当作不看前置进攻/防守的普遍充分条件。原5257明确断言最终trend；这里说明的是冻结原结构，不新增分类运行或补造未保存的中间分数。

原模块没有逐条中文reasons字段，本页中文解释是原结构与实际断言的接续说明，不冒原日志已给八类完整中文解释。输入缺项时observedInputs/observedRegime与旧计算50占位分开，完整合成6/6不认证源、时效或近期大盘。

本条件仅“给可解释分类依据”的有限能力，不要求25.a八状态/27全部策略先成熟，也不代它们完成。09/25.a真实数据仍不足/unknown，原责任保留；未改正式分类器、策略、权限或生产。准确四源双SHA、原CI摘录、parent20与两处catalog维护见audit和source manifest。
