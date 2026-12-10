https://github.com/solviq87-cpu/v6-stock-system/pull/942#issuecomment-7582454237

原141-A17 正式登记：accepted-reused-existing-capability（唯一新增1项）

按原任务书 ORIGINAL_A.txt 第35行“AKShare：行情、历史K线、财务、基金与宏观数据；优先复用既有依赖，核验上游”，并继承第10/13/16行的已有功能优先复用、无合法免费资格则不启用、允许合格既有替代。五个原目标已分别取得原归档与实际原消费者依据，故按已有能力复用范围接受A17；不将SDK安装或MIT许可证当作数据授权。

1. 行情：保留600519东财/腾讯真实CNY报价1440.03/1440.41及2026-11-10 13:47:44/38+08原时点，原public-market解析→multi-source-price-consensus描述展示与陈旧/冲突拒绝。归档入口tests/public-quote-real-sample-20261110.test.js及docs/evidence-acquisition/cross-group/result.json。旧报价不提供当前执行价。
2. 历史K线：引用[已正式A23](https://github.com/solviq87-cpu/v6-stock-system/pull/942#issuecomment-7579436553)的600619同119个已收盘日OHLC对照及A39原归档；原AKShare1.20.35日/分钟档经buildBank/selectBackup消费。#961修复历史研究档被24小时门槛整批拒绝，实时15秒/同日门禁保留；原six-photo-final-live-20261106bi.json SHA256 f0bb95a21687af255bb50c07d1ae71c3b3b883f007dcb769fcddef3e4653ab2d。未知成交量单位/首次可知时间不补造。
3. 财务：继承[原A19](https://github.com/solviq87-cpu/v6-stock-system/pull/922#issuecomment-7541682251)、[原A39](https://github.com/solviq87-cpu/v6-stock-system/pull/935#issuecomment-7555161862)、[原41-D02](https://github.com/solviq87-cpu/v6-stock-system/pull/940#issuecomment-7557218785)实际600519报告/F10及财务研究消费者：2026Q3原193430字节12页PDF、16处CNY字段，cashflow/net-profit=1.259930743101135，F10原12/12；public-stock-financials→createDecisionFinancialReader→decision-evidence/research36，缺FCF/score继续null。
4. 基金：复用已正式D02的深交所2025年3/4月ETF月报450/467行，159915成交额5254497.96/6684564.10万元人民币、比值1.2721603759077298；原firstKnownAt1795797213344/1795797220651保留。szse-etf-monthly.project→archiveBackgroundResult/readBackgroundAsOf→compareArchivedMonths→原crossasset归档及/api/research/deep双端消费。原journal记录3da6d012420e34ff0a4f13d736a9fea5496d934abfadce131a548dc316ded548；不扩成实时资金流、申赎或买方身份，也不额外要求原A17未指定的全基金/NAV全集。
5. 宏观：复用已正式D02的美国财政部2025年度249条官方名义收益率，原CSV20155字节SHA256 cf2fa3da7f160384b63d2ead698532b1d76cd9f789ce4911e2304db85b14e6d5；2025-12-31的10Y4.18%、2Y3.47%、利差71bp。treasury-yield-curve.project→archiveBackgroundResult→readBackgroundOverview；取得/首次本地可知时间1796128774070/1796128774091分开，官方归属及17USC105原边界继承，不倒填历史当时已知或认证因果收益。

准确源码头154e270f37079aafe84b257d5e0b37d8cad277fb，正常合并f15efcb058f74312660d9265dbe9cd6b059094f9，同树8b460a64c5834b9853373cf5c6b85b0d5395a32a。原完整CI15073/15073、12作业及真实九视口/research36/WorkBuddy交互、覆盖、冒烟和独立审查全部通过，[准确工程合并回执](https://github.com/solviq87-cpu/v6-stock-system/pull/961#issuecomment-7582439985)。原历史银行修复实证见该合并中的A17_HISTORICAL_BANK_READBACK_20261210.json；五目标原证据身份矩阵SHA256将随本轮连续记录保全。

边界：只继承既有合法留存、有限私有离线/历史研究及已正式范围；新AKShare财务/基金/宏观接口、持续免费/持续供数权利仍source-pending/DENY_UNREVIEWED_EXTERNAL_USE，不安装、不新调用、不将东财/腾讯/新浪包装增算独立上游。修复附带200行NAV的单位仍provider-native-unverified，不拿它代替上述已合格基金证据。A23/A28及已结案编号不重复增加，B01/L01/B10生产对账、A45港美、41新适配器/PIT和收益实验均不代签。

本条生效后：原141 **130→131/141，余10**（A50/51、B46/50、L35/40）；原41保持29/41、余12；原182 **159→160/182（87.91%），余22**。本条只新增141-A17，Radar不进入分母。
