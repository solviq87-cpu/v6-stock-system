# 原编号第5批验收

本批12条，累计187/452；整项14/80。原文、旧审核和全部失败不改；只继承已有直接证据，无新实验或重复测试。

|条件|实际证据及范围|
|---|---|
|06.c 重演市场分析|原CI12821实际marketPosition经三会话warming，同日覆盖补齐为relative-front；成员漂移/会话缺口unknown。签合成输入下真实分析函数重演，不认证全市场判断。|
|06.d 重演策略扫描|原真实scanner对子进程封存up100/down100/strict100三组实际重演3/3、exit0，逐组核原输入、业务投影hash、计数和bar身份。签扫描重演，不认证真实全市场覆盖或策略优势。|
|06.e 重演正式条件判断|原CI12817实际buildWorkspaceDecision运行独立四体系，GPT/Python正例pass；缺市场证据unknown、异证券/未来证据拒绝，原fourteen真实零保留。签原正式条件判断重演，不代策略有效性。|
|06.g 重演风险评价|原CI12794实际holdingDefense测持仓权重20%、失效1及集中度警告；过期估值使权重null/quote-unusable，账户字节不变。签合成账户风险评价重演，不改真实账户。|
|06.i 重演持续跟踪|原CI6658–6659实际runOnce/readSnapshot：首revision1、重复不增版；后会话revision2及pending转observed、价格变化50%，保存两版且冻结信号不变；倒退及改旧价拒绝。签合成时间的持久跟踪重演。|
|06.j 重演自动复盘|固定e10原CI2176–2177实际freezeBoard→dailyReview(save:true)：周五冻结/周一复盘selected1/down1、重复hash不变；冲突保存第二outcome并unknown/conflict，五期限分开保留。当前测试已变化，绑定原受测快照；不冒自然周期全部成熟。|
|06.k 重演研究学习|原CI13821–13822实际模拟账户结算→importSettledPaperTrades→readLearningRows/predict：学习1例、隔离0、恢复1，旧截点0且原账户字节不变。签合成账户研究学习重演，不认证真实市场训练效果。|
|31.c 保留原策略版本|原封存134行保留四family版本及codeVersion指纹，原commit=null仍保留。原版本保存本身已满足，不叠加31.a/b全部独立实验结果。|
|31.d 保留原参数|原封存134行条件/阈值逐字保留，原运行回执确认参数及旧评价协议身份未变。签参数保存，不叠加其他编号市场统计成熟条件。|
|31.e 保留必要准入条件|原封存条件状态、coverageOnly、缺项及blockers保留，不用默认值提升unknown；回执验证原条件/协议未变。签保留必要准入，不认证所有旧实现正确或全部策略有效。|
|35.a 优先复用原模拟账户与组合研究|原CI14452四隔离账户入口有两账户非空成交及独立计账，14458复用统一入口；真实五股2500根继续原入口且收益unknown。签优先复用动作，不把unknown填收益0或代组合暴露研究。|
|47.a 复用已有五维历史相似能力|原CI14145实际sample-kline→已有五维similarCases得到非空neighbours→原readout，输入原值不变。签复用原能力；原算术夹具明确为合成，不代真实市场相似效果及47.e–h展示。|

证据路径、逐文件SHA256和parent审核hash见[audit.json](audit.json)。未成熟、缺历史名册、未执行与失败继续分开保留，正式系统API零运行依赖、费用/隔离门禁不变。dev状态须另核准确PR门禁与正常合并。
