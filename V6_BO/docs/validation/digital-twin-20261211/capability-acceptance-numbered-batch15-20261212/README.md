# 原编号第15批：旧研究控制与数量合同核证

本批仅登记既有e10实际通过的10条有限能力，累计290/452、整项26/80，新增关闭57与60。原80项/452原文、旧audit及已签条件不改；本批作者核证待另线独审，不自称独立验收或正式市场效果认证。

固定原执行版本为 `e10ffff165ddfa5db4e9c57930ea8613c149f957`。原公开CI摘录解压1,436,961字节，SHA256 `912448cf68e2f03721083524a0aa89f815178d67b94b4683f506989bd8bd4d13`，本地scratch同字节。只摘录已保存通过行，不重复复制6MB原日志、不下载CI；[ci-excerpt.json](ci-excerpt.json)保存原行号/原文，[source-manifest.json](source-manifest.json)保存21份指定历史源码的Git blob及原/压缩字节SHA。不是完整依赖闭包，也不是当前源码运行认证。

|原条件|原实际输出、中文解释及限制|
|---|---|
|48.d 识别重复因子|原e10 CI3349/3350/3353/3355实际assessFactorRedundancy：25日×6合成横截面，a/b秩相关1、25可比日、抑制较弱b；反向相关不自动抑制、短样本/平值不认证。签固定输入重复识别能力，不认真实市场因子有效或删除正式因子。|
|53.b 区分正常波动|原e10 CI3253/3263实际assessFactorReliability/assessShadowDecay：交替正负日IC不增加权重；两个同时亏损版本但影子相对较好时alert=false/no-decay-detected；仅4日为insufficient-fresh-evidence。签已实测噪声/相对变化/样本不足区别，不声称真实策略稳定。|
|53.c 区分环境变化|原e10 CI3254/3255/3279/3280实际环境分组诊断：32条合成日IC分两环境各16日、方向相反时阻止总体正IC误导；未知环境不作已知环境，环境内前后反转单独暴露。签该固定环境诊断能力，不认真实行情状态/生产策略退化已证。|
|57.c 适用滚动验证|原e10 CI14483/14484实际rollingPaperDiagnosis使用同版本、相同合成日期窗得到paper-deterioration-review/changePp=-4；更换评估器版本后unknown/changePp=null，前后2/-2描述值仍保留。CI3277/3278实核尾部滚动五项且不增加独立块数。签适用滚动方法，不认策略有效或市场收益。|
|57.e 防幸存者偏差|原e10 CI1687/1688实际eventWindowReview固定同一已知成员群：删成员、换源、晚到、公司行为、名单缺项等返回unknown并使两比较null；较新冲突名册不能选旧有利名册绕过。签原事件同群比较路径的防幸存者选择控制，不认全市场历史名册已完整。|
|60.b 候选须独立验证及原授权审核|原e10 CI5429–5434实际modelComparison/shortlineJob原锁内审批：同100个合成计划公平分母、未成熟/缺独立队列和原风险review拒晋级；payload自带回执409，可信native合同回执仍需训练集/时间外/样本外/成本压力/风险五关及人工原edit角色、正确revision才新增版本2，任一关失败保持版本1。签既有候选独验/原授权门禁；回执为合成服务合同，不认实际市场候选独验通过或自动采用。|
|80.l 形成策略优化候选|原e10 CI3407/3408/3412真实调用重复诊断→proposeFromSealedResearch→preregisterCandidate→verifyPreregisteredCandidate：25日×6合成值有150行完全重复，形成a1.08/b0.98有界影子候选；冻结36日前缀、下一新signal消费通过，篡改权重拒绝。签候选形成及消费；sourceAuthenticated/independenceCertified=false、正式权重不变，不声称改善或采用。|
|47.e 展示样本数量|原e10 CI14145实际非空原five-dimensional similarCases报告进入readSimilarCases，out.rows.length等于原neighbours.length，成熟+不可用=匹配，篡matched拒绝；旧报告不改。中文说明展示原数量传递/守恒合同，具体旧样本数量未由stdout保存且本轮不重算；不是新市场统计或正式UI视觉验收。|
|47.f 展示相似依据|原e10 CI3018实际扩展相似报告有11维，明确包括成交额/相对强弱/竞价/盘中结构/当时已知消息，逐邻居相似度=matched/total，可比维度≤总维度。中文逐值解释这些实际断言；与CI14145五维原consumer分列，不冒所有案例同维度、独立证据或上涨概率。|
|50.d 研究证据完整性|原e10 CI3230/3231/3235实际factor-health证据诊断：缺失/无效各1使validCount=0、均值null；陈旧/未来/模拟/错源/时间错/缺证据各自分类；3行中2行有效在minValidFraction=.75不足、改原门槛2/3时均值偏移10且within-thresholds；两因子分母独立，第二因子均值0且缺失1。签因子评分证据完整性研究，不认全部综合评分或高分历史优势。|

47.e的原输入包含算术fixture；原target和原consumer均实际非空，计数沿原report传递且经过守恒/矛盾检查，但历史stdout没有打印具体matched/mature数字，本轮不新算补值。47.f为另一个扩展11维fixture，不把它冒充五维consumer本次值；新中文公开的是原输出合同与已断言的11、matched/total等值，而非正式UI现场/视觉验收。47.h仍未签：原条件循环中的未知null规则不能证明当时存在非零未知邻居，不以空循环推断实际截尾分布。

50.d不只是门槛配置：原API实际先返回low-coverage/insufficient-data，再在2/3边界返回within-thresholds、meanShift=10；缺失/无效/陈旧等分类保留，已知0不当缺失。它不证明高评分导致上涨。60.b的五关为训练集、时间外、样本外、成本压力、风险检查；可信review仍不可自批，原locked shortlineJob在人工edit角色、正确revision后生成版本，payload伪造或五关失败不生成版本。原可信服务回执是合成合同fixture，不称实际独立服务给真实候选认证。

80.l确已产生并经原consumer消费有界候选，不把候选形成升级为正式权重采用；原sourceAuthenticated与independenceCertified均为false。53/57合成IC/日期输入只验证诊断、滚动和同群控制，不声称真实市场、真实策略退化或消除全部偏差。

仍保留48.b/c/e、49各独立贡献、50.a/b/c/e、53.e、54.a、58.a、64.g、68.g及80.p原缺口，不借本批候选/合同签其他原条件。原风险形态Fraction失败及所有先前失败不改。新增市场/指标计算0、测试/实验/checker0、消费者执行0、采集0、通知/账户/生产操作0；这里引用的e10通过均是既有执行。本次仅Git读取、原字节快照、摘录和台账登记，root统一渲染/必要门禁，另线做独审。
