# 第十六批：F08/F17十项原跨市场与ETF研究消费

父#627实际dev为5bd7c2ef6fc41682782a16c3c1830993f3185c00，树473b6a9145c997e86fd7743fe44791a4d36bc67d与41d6ad0候选一致；原7门禁/实际解码9003、主CI12/Windows3通过，实际dev自身四项另验，不挪用候选绿灯。原跨市场统计与原assetObservations私有日志已存在，本批不新增采集/API/模型/账户/交易/页面或数据许可。

|原ID|原计算及实际消费者|局部范围及未证明事项|
|---|---|---|
|F08.1 港美领先|cross-market-lead-review.reviewCrossMarketLead→intelligence-research.crossMarket.leadReview→原研究中心HTTP/worker/样本日期证据及完整导出|原CN/HK/US时区、显式开收盘/日历先验、固定前一海外交易段、训练期常数方向与两段留出比较已有；重复海外休市段不重用，缺行/迟到保留；leadingConfirmed/preregistered=false，不作真实领先承诺|
|F08.2 汇率利率|原ecb-fx-daily/collect-ecb-fx日参考值及原研究背景；既有宏观期现条件声明复用|深化原局部，保留此前实际5条日参考记录；本轮只跑原隔离测试，没有新联网。ECB日参考不是当前执行汇率；利率期限、报价方向/单位及行业传导仍需真实数据/独立价值|
|F08.3 商品传导|asset-transmission-review.commodity核已提供合约单位/乘数/到期/换月状态和企业成本或产出敞口→原模块69.assetTransmission.F083/详情与导出|同窗两端原报价及许可声明缺失未知；成本与产出方向分开，currencyConversionVerified/causalityVerified=false，不能虚构CNY财务影响或提前收益|
|F08.4 股指期现|conditional-market-research.futures同步CFFEX现货/期货、同合约/币种/分红与连续持有成本条件→原模块69.assetTransmission.conditionalMarkets.carry|原15秒时间/接收、事前profile和范围授权声明保留；basis/成本残差变化是条件研究，arbitrageVerified=false，不作执行价格或确定预测|
|F08.5 相对价值|asset-transmission-review.ah核同发行主体、A/H身份/同股权、同刻CNY/HKD报价和精确HKD→CNY汇率→原F085/双端证据与导出|停牌/不同刻/未知汇率与权利/股比不符不算溢价；arbitrageVerified=false，市场分割与资本限制未消失，不自动下单|
|F08.6 领先失效|原固定海外滞后/训练基线与不重叠两段测试，relationshipReversal/缺失/弃权→原crossMarket证据和导出|固定滞后不事后搜索；符号关系反转是描述观察，独立经济增益/真正策略停用联动待验，不按短期冠军改权重|
|F17.1 行业ETF|asset-transmission-review.industry使用事前完整唯一成分/权重和同刻基金/行业指数/成分价格→原F171/双端及导出|权重合计/成员完整性/日历和许可声明检查，分开基金/篮子/行业差额；trackingErrorVerified=false，价格篮子不是完整总回报或已证资金传导|
|F17.2 宽基行业分化|原F02.2相同5分钟累计成交额窗口/基金身份→原F172宽基与行业成交分组，份额原始披露另查→原模块69|同窗同源、开收盘/调仓排除；滞后份额未知，netSubscription=null，完整ETF市场覆盖未认证；月度官方背景不替代分钟量额|
|F17.3 期现背离|原conditionalMarkets.divergence共享F08.4同步carry原样观察/计数→原模块69|同合约现货/期货和分红成本条件缺任一不算；明确sharedEvidence=F08.4，不重复模型/指标加权，不签发独立交易信号|
|F17.4 共同风险|reviewCommonAssetShock使用原已准入CNY宽基/行业ETF同一CN交易段和预登记阈值声明→原研究中心commonAssetShock/双端原始详情及导出|共同下跌/共同上涨/无联合阈值分开；缺源/争议证据仅incomplete-source-evidence，sourceFault=not-established，不把共同波动当单源故障/因果冲击或自动风控授权|

原相关专项分4组：跨市场/公共市场上下文23、资产/原衍生品/月度ETF24、期现条件7、ECB日参考6，共60通过，失败/取消/跳过0；不与原完整9003相加成新全仓数量。私有导入先核原授权、实际入档时间覆盖载荷声明时间，原asOf不见未来；原deep-research-workspace把同一计算接模块69，generic deep-research详情和完整导出读取原字段，没有前端二次定价。

本批深化F08.2、补其余9项局部消费映射：父经理111/117/0核对后为120局部/108待验/0完整。实际父版本已核，价值/授权/现场列逐格保护；精确本头门禁和集成另外记录。源225/3、J—O价值/用途/现场、228唯一ID和50模块/三批保持。所有来源/授权/模型价值flags保持未认证，不把数据声明或历史样本当实际接通或真实领先。

原15秒/T+1/账户守恒、独立风险、人工审批、数据许可及唯一发布者不变；无新UI设计/依赖/API/采购/实盘/手动生产部署。真实设备/大陆网络/合法实时数据/成熟独立价值、36完整场景、5/20/60日、UI300档案及管理保护403继续待验，回退不覆盖新账户/订单/账本/研究卷。新精确候选原完整回归/双端/Windows/逐提交及覆盖另验。
