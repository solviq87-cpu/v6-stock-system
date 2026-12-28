import {redactSensitive} from './phoenix-sensitive.mjs';
import {researchReadFailure} from './evidence-workbench.mjs';
import {h,button,section,field,note,empty,table,dateTime,format,safeLink} from './ui.js';
const arr=value=>Array.isArray(value)?value:[];
const titles={67:'事件影响',68:'预期差',69:'产业与公司关系',70:'盘口与竞价',71:'交易时段',72:'主题拥挤',73:'组合目标权重',74:'换仓成本门槛',75:'决策稳健性',76:'事前对照复盘'};
const statuses={unknown:'证据不足',pending:'等待成熟证据','no-adjust':'暂不调整','not-evaluated':'暂不能评估',
 'declared-issuer-guidance':'公司预告原文声明，未认证','declared-consensus-entitlement':'一致预期授权声明，未独立认证','continued-relative-strength-counterexample':'事后继续相对走强（反例）','pre-strength-post-relative-fade':'事前相对强、事后相对转弱（观察）','common-downside-not-stock-specific':'共同下跌，未见个股特异走弱','stock-relative-weakness':'个股相对同行与市场走弱','relative-underperformance-mixed':'相对表现分化','elapsed-needs-new-evidence':'观察窗已到期，需新证据','in-window':'固定观察窗内','needs-new-screen-after-revision':'需修订后重新筛选核对','same-day-frozen-screen-association':'当日封存同股关联（非因果）','historical-screen-not-current':'历史筛选，非当前候选','source-evidence-unknown':'原文或时点不足','retracted':'已撤稿','no-current-support':'无当前支持证据','same-security-only':'仅同证券关联',
 'observed-research':'已有研究记录','declared-review':'来源声明待核','declared-path-review':'业务路径待核','public-time-only':'仅有海外发布时间','declared-issuer-document':'发布主体声明未认证','authority-unknown':'来源权威性未知','declared-plan':'计划声明','declared-execution-statement':'执行声明，非成交回执','review-only':'仅供核对','declared-text-clue':'原文线索待核','current-account-association':'当前账户关联','observed-unverified':'观察未认证','partial-or-unknown':'部分或未知','descriptive-unverified':'描述性研究未认证','upward-price-context':'长期价格向上','downward-price-context':'长期价格向下','mixed-price-context':'长期价格分化','first-session-observed':'首日已观察','two-sessions-observed':'两日已观察','first-day-rise-faded':'首日上涨次日消退','first-day-fall-faded':'首日下跌次日消退','no-first-day-direction':'首日无方向','weakened':'幅度减弱','continued':'幅度延续','candidate':'研究候选','prospective':'事前冻结','post-hoc-exploration':'事后探索',
 'development-modified':'开发副本有改动','development-source-only':'源码副本，尚非安装验收','verified-local-manifest':'本地安装文件校验一致',
 'pending-real-observation':'等待真实运行积累','evidence-or-remediation-required':'需补齐证据或修复问题','ready-for-independent-review':'达到观察窗口，等待独立复核',
 'integrated-candidate-inventory':'统一候选版本代码盘点，非交付验收',
 'implemented':'代码已实现','connected':'接口已接通','waiting':'待验证','not-deployed':'尚未部署','partial':'部分具备','available':'已有数据','passed':'验证通过','failed':'验证失败',
 'missing':'缺少实现或证据','blocked':'存在阻塞','observing':'观察积累中','verified':'已有核验登记','deployed':'已有部署登记'};
const labels={policyStudy:'政策实施与经营传导',macroStudy:'宏观信用及事前预期',creditEconomicState:'历史信用与经济方向对照',creditSpread:'同期限信用利差（声明研究）',margin:'披露融资余额',surprises:'事前预期差',hypotheses:'预登记假设',strategyPriceStudies:'事件价格观察（非净收益）',status:'状态',reason:'原因',missing:'缺失依据',rejected:'未纳入记录',source:'来源',sourceUrl:'原始来源',
 symbol:'股票',eventType:'事件类型',title:'事件',revision:'修订',publishedAt:'公开时点',firstKnownAt:'首次获知',recordedAt:'保存时点',
 horizonSessions:'观察交易日',horizonDays:'持有交易日',stockReturnPct:'价格变化 %',benchmarkReturnPct:'同期市场变化 %',excessReturnPct:'市场调整差额 %',
 samples:'样本数',independentEvents:'独立事件数',independentDates:'独立日期数',averageExcessReturnPct:'平均市场调整差额 %',failureCases:'失败与反向案例',
 events:'事件档案',groups:'分组比较',durationProfile:'不同观察窗口',rows:'可核对记录',limitations:'适用边界',evidence:'证据',
 eventTracking:'按来源与事件编号追踪原文和修订',eventId:'原事件编号',original:'原版本',revisionCount:'版本数量',truncatedRevisions:'未显示的旧版本数',removedSecurities:'已移除或撤稿关联证券',candidateStatus:'候选关联核对状态',screenStatus:'原筛选状态',screenRunId:'原筛选封存编号',newsDependencyVerified:'新闻导致入选已核实',industryReaction:'事前冻结同行对照',peerReturnPct:'同行等权价格变化 %',peerExcessPct:'相对同行价格差额 %',marketExcessPct:'相对全市场价格差额 %',pricedInObservation:'事前强弱与事后反例',weaknessObservation:'个股相对走弱观察',pricedInConfirmed:'提前兑现已认证',invalidationConfirmed:'失效原因已认证',windowLifecycle:'固定观察窗与到期状态',requiresNewEvidence:'到期后需新证据',autoRenew:'自动续期',expectationBasis:'事前预告与一致预期的证据范围',consensusAuthorized:'一致预期授权已独立认证',entitlementReference:'授权声明引用',
 eventReview:'事件与资金证据复核',reviewOrder:'去重后的研究阅读顺序（非通知队列）',holdingRelated:'当前持仓是否关联',holdingsStatus:'持仓关联状态',authority:'发布主体声明',authorityClue:'发布主体原文线索',sourceAuthorityVerified:'来源权威性已认证',notificationQueueVerified:'真实通知队列已认证',policy:'政策适用路径',policyClause:'政策适用条款',productId:'产品标识',businessClause:'企业业务条款',overseas:'海外事件与境内敞口',region:'海外区域',sourceTime:'带时区的原发布时间',domesticExposure:'境内业务关联',impactDirection:'影响方向',benefitAmount:'受益金额',exposureAmount:'敞口金额',fund:'资金行为证据',plan:'计划声明',executionDisclosure:'执行声明',executionRecord:'实际成交回执',buyerIdentity:'实际交易主体',netSubscriptions:'净申赎',mechanisms:'并列待证资金机制',preEventStudy:'事前固定窗口对照',placeboGrossExcessPct:'伪事件市场调整差额 %',regimeOverlay:'事件后长短期背景',longContext:'事件前60日价格背景',shortReaction:'事件后短期观察',dayOneReturnPct:'首日指数变化 %',twoDayReturnPct:'两日累计指数变化 %',productionRegimeChanged:'生产市场分类是否改变',causalInferenceVerified:'因果推断是否认证',phase:'变化阶段',
 industry:'产业链经营证据',businessPaths:'业务路径',conceptObservations:'概念线索（非业务）',revenueShare:'同口径收入占比',orderEvidence:'订单声明',realizedRevenue:'已实现收入',costDirection:'成本传导假设',profitImpact:'实际利润影响',catalyst:'催化日历',plannedAt:'计划时间',actualAt:'实际发生时点',previousPlannedAt:'原计划时间',policyExpectation:'政策原文对照',textBaseline:'原文引用线索',negationHint:'否定句线索',microstructure:'盘口与成交分层',microstructureSessions:'分时段原记录覆盖',pressureKind:'压力证据种类',pressure:'压力代理',declaredDirectionalProxy:'未认证方向代理',priceImpact:'价格冲击',realizedSlippage:'实际滑点',opportunityCost:'同条件机会成本',differenceFromHold:'相对持有方案差额',differenceFromCash:'相对现金方案差额',
 expectation:'事前预期',actual:'披露结果',surprise:'预期差',classification:'分类',assessment:'判断',value:'值',metric:'指标',period:'所属期间',
 from:'关系起点',to:'关系终点',relation:'关系类型',relationClass:'业务关系类别',strength:'证据强度',validFrom:'生效时点',validUntil:'失效时点',edges:'关系',paths:'潜在传导路径',
 granularity:'数据粒度',capabilities:'能够支持的分析',spreadBps:'买卖价差（基点）',microprice:'一档微价格（原报价单位）',bookImbalance:'挂单数量失衡',imbalance:'可见深度失衡',quoteAt:'原始报价时点',receivedAt:'取得时点',
 session:'交易时段',strategy:'策略',system:'策略体系',regime:'市场状态',netReturnPct:'成本后变化 %',grossReturnPct:'成本前变化 %',unassigned:'未能归属四套策略的样本',
 name:'名称',concentration:'成交集中程度',hhi:'成交集中指数',coverage:'覆盖',account:'原账户敞口',theme:'主题',members:'已知成员',
 action:'研究选择',candidate:'候选方案',current:'原方案',equalWeight:'等权参照',weights:'研究权重',weight:'目标权重',currentWeight:'当前权重',
 expectedReturn:'同周期收益估计',conservativeReturn:'保守收益估计',volatility:'同周期波动估计',estimatedCosts:'预估总成本',constraintsSatisfied:'是否满足研究约束',violations:'不满足的约束',changes:'假设调整',
 baseline:'原始结论',scenarios:'扰动情景',label:'情景',sensitivity:'敏感性',maximumWeightChange:'最大权重变化',rankingChanged:'排名变化',
 inputOrigin:'证据取得方式',independentlyVerified:'是否独立认证',knownAt:'可知时点',sourceSha:'源码提交',checkedFiles:'已核验文件',
 constraints:'约束依据',costs:'成本依据',reviews:'后续对照',records:'已冻结方案',classification:'时点性质',selectedId:'当时选择',
 task:'任务编号',replayLimit:'本次显示上限',replayMeaning:'复盘口径',replay:'复盘对照',historyEvidence:'历史证据覆盖',
 informationCutoff:'当时信息截止',snapshotAt:'账户取样时点',accountRevision:'原账户版本',capital:'同条件资金',
 sourceSnapshot:'原始封存依据',freezeTime:'冻结时间与执行边界',selected:'是否当时选择',differenceFromSelected:'与当时选择的差额',
 pendingOrders:'未终结订单数',availableCash:'可用现金',pendingBuyOrders:'未终结买单数',pendingSellOrders:'未终结卖单数',
 code:'代码状态',interface:'接口状态',realData:'真实数据状态',validation:'验证状态',deployed:'部署状态',observation:'观察状态'};
Object.assign(labels,{derivatives:'衍生品快照研究（非实时风险）',snapshots:'完整快照及模型依据',optionVolatilities:'隐含波动率（小数，非上涨概率）',termStructure:'波动率期限结构',skew:'上下行波动率偏斜',basis:'期现与持有成本参照',volatilityUnit:'波动率口径',snapshotAsOf:'原报价截点',firstKnownAt:'系统首次收到时点',evaluatedAt:'本次研究时点',timing:'时点性质',currentRiskAssessment:'是否当前账户风险结论',requestedSnapshots:'有效快照数',maxSnapshots:'本次快照预算',modelIndependentlyValidated:'模型是否独立验证',sourcePermissionCertified:'数据用途是否认证',canTrain:'是否允许训练',contractId:'合约标识',right:'期权类型',strike:'行权价',expiryAt:'到期时点',bid:'买价条件值',mid:'中间条件值',ask:'卖价条件值',farMinusNear:'远期减近期波动率',putMinusCall:'认沽减认购波动率',rawBasisPoints:'期货减现货点数',rawBasisPct:'期货相对现货差额 %',carryAdjustedPoints:'相对持有成本参照点数',carryAdjustedPct:'相对持有成本参照差额 %'});
Object.assign(statuses,{'conditional-imported-research':'导入快照条件研究','conditional-research':'有条件的离线研究','conditional-model-implied':'模型条件反算','conditional-matched-moneyness':'同价内外程度期限比较','conditional-symmetric-otm-skew':'同行权程度偏斜比较','conditional-carry-reference':'持有成本条件参照','retrospective-explicit-import':'事后导入研究，不是事前实时判断','input-budget-exceeded':'输入预算超限，未运行','not-observed':'尚未取得该类记录'});
Object.assign(labels,{assetTransmission:'跨资产传导研究',impliedVolatility:'条件反算波动率（小数）',underlyingId:'对应标的（声明）',datasetId:'声明数据集',snapshotId:'快照记录标识'});
const value=x=>x==null?'未知':typeof x==='boolean'?(x?'是':'否'):typeof x==='number'?format(x,Number.isInteger(x)?0:6):typeof x==='string'&&Object.hasOwn(statuses,x)?statuses[x]:String(x);
function facts(rows){return h('dl',{class:'fy-facts'},rows.map(([k,v])=>h('div',{class:'fy-fact'},h('dt',{},k),h('dd',{},value(v)))));}
function evidence(data,depth=0){
 if(data==null)return empty('尚无该项证据');
 if(typeof data!=='object')return h('p',{},value(data));
 if(depth>5)return h('p',{class:'fy-muted'},'更多逐项依据可导出本次报告查看。');
 if(Array.isArray(data))return h('div',{class:'fy-stack'},...data.slice(0,50).map((row,index)=>typeof row==='object'&&row?
  h('details',{class:'fy-details'},h('summary',{},row.title||row.label||row.name||row.symbol||row.id||'记录 '+(index+1)),evidence(row,depth+1)):
  typeof row==='string'&&/^https?:\/\//.test(row)?safeLink(row,'查看交付依据'):h('p',{},value(row))),
  data.length>50?h('p',{class:'fy-muted'},'显示前50条；导出包含完整服务端结果。'):null);
 const simple=[],details=[];
 for(const [key,item] of Object.entries(data)){
  if(/password|secret|credential|cookie|bearer|token/i.test(key)||['canTrade','canNotify','researchOnly','productionWeightsChanged','writesAccount','schemaVersion'].includes(key))continue;
  if(item&&typeof item==='object')details.push(h('details',{class:'fy-details'},h('summary',{},key==='current'&&typeof data.eventId==='string'&&data.original?'当前版本':labels[key]||key),evidence(item,depth+1)));
  else if((key==='sourceUrl'||key==='url')&&item)details.push(safeLink(item,'查看原始来源'));
  else simple.push([labels[key]||key,/At$/.test(key)||key==='snapshotAsOf'?dateTime(item):item]);
 }
 return h('div',{class:'fy-stack'},facts(simple),...details);
}
export function covarianceReadout(result,asOf){
 const host=h('details',{class:'fy-details','data-covariance-diagnostics':true,style:'overflow-wrap:anywhere'},h('summary',{},'共同窗口协方差质量（只读）'));
 const validTime=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
 const symbols=result?.symbols,n=symbols?.length;
 const matrix=m=>Array.isArray(m)&&m.length===n&&m.every(row=>Array.isArray(row)&&row.length===n&&row.every(v=>typeof v==='number'&&Number.isFinite(v)));
 const diag=d=>d&&typeof d.psd==='boolean'&&typeof d.positiveDefinite==='boolean'&&Number.isSafeInteger(d.numericalRank)&&d.numericalRank>=0&&d.numericalRank<=n&&
  Number.isFinite(d.minimumEigenvalue)&&(d.conditionNumber===null||Number.isFinite(d.conditionNumber))&&Number.isFinite(d.relativeTolerance);
 const usable=result?.status==='descriptive-aligned-history'&&result.researchOnly===true&&result.canTrade===false&&result.canNotify===false&&result.weightsChanged===false&&result.actualExecutionClaim===false&&
  Array.isArray(symbols)&&n>0&&n<=12&&new Set(symbols).size===n&&symbols.every(s=>typeof s==='string'&&/^\d{6}$/.test(s))&&
  Number.isSafeInteger(result.sampleCount)&&result.sampleCount>=20&&result.sampleCount<=60&&Number.isSafeInteger(result.horizonDays)&&result.horizonDays>0&&result.horizonDays<=60&&
  validTime(result.knownAt)&&validTime(result.asOf)&&result.knownAt<=result.asOf&&result.asOf===asOf&&
  typeof result.source==='string'&&!!result.source.trim()&&/^[a-f0-9]{64}$/.test(result.sampleFingerprint||'')&&result.priceBasis==='unadjusted-with-explicit-entitlements'&&
  result.units==='squared-fractional-return-per-fixed-horizon'&&result.annualized===false&&
  result.shrinkageEstimator==='fixed-scaled-identity-comparison-not-Ledoit-Wolf'&&matrix(result.covariance)&&matrix(result.downsideSemicovariance)&&diag(result.diagnostics)&&diag(result.downsideDiagnostics)&&
  Array.isArray(result.comparisons)&&result.comparisons.length===4&&result.comparisons.every((c,i)=>c?.intensity===[0,.25,.5,1][i]&&c.parameterPolicy==='fixed-before-comparison'&&matrix(c.matrix)&&diag(c.diagnostics));
 if(!usable){host.append(note('共同窗口协方差质量未知；未取得同一固定窗口、完整标的和匹配时点的可用诊断，未补零或拼接不同样本。'));
   if(result?.reason)host.append(note('原回执原因：'+result.reason));return host;}
 // Keep small-scale values visible: a legal positive eigenvalue must not be
 // rounded to a displayed zero while the original diagnostics say PD.
 const number=v=>v===null?'未知':typeof v==='number'&&Number.isFinite(v)?v!==0&&(Math.abs(v)<1e-5||Math.abs(v)>=1e8)?v.toExponential(6):String(v):'未知';
 const properties=d=>facts([['半正定（PSD）',d.psd],['正定（PD）',d.positiveDefinite],['数值秩',d.numericalRank],
  ['最小特征值（同方差单位）',number(d.minimumEigenvalue)],['条件数（奇异则未知）',number(d.conditionNumber)],['相对数值容差',number(d.relativeTolerance)]]);
 const matrixView=m=>table([{label:'标的',value:r=>r.symbol},...symbols.map((s,i)=>({label:s,value:r=>number(r.values[i])}))],m.map((values,i)=>({symbol:symbols[i],values})));
 // G06 shrinkage research: descriptive only, bound to the exact same aligned
 // archive fingerprint as the diagnostics above; an unverified block stays
 // visibly unknown and never turns a non-PSD raw matrix into a PD claim.
 const sc=result.shrinkageComparison,boolean=v=>typeof v==='boolean';
 const scUsable=!!sc&&typeof sc==='object'&&!Array.isArray(sc)&&sc.schemaVersion===1&&sc.status==='descriptive-aligned-history'&&
  /^[a-f0-9]{64}$/.test(sc.sampleFingerprint||'')&&sc.sampleFingerprint===result.sampleFingerprint&&
  sc.source===result.source&&sc.knownAt===result.knownAt&&sc.asOf===result.asOf&&sc.priceBasis===result.priceBasis&&
  sc.researchOnly===true&&sc.canTrade===false&&sc.canNotify===false&&sc.weightsChanged===false&&sc.actualExecutionClaim===false&&
  Number.isSafeInteger(sc.assets)&&sc.assets===result.symbols.length&&Number.isSafeInteger(sc.days)&&sc.days===result.sampleCount&&
  sc.estimator==='ledoit-wolf-style-intensity-not-optimal'&&typeof sc.note==='string'&&Array.isArray(sc.limitations)&&
  typeof sc.shrinkageIntensity==='number'&&Number.isFinite(sc.shrinkageIntensity)&&sc.shrinkageIntensity>=0&&sc.shrinkageIntensity<=1&&
  boolean(sc.rawPSD)&&boolean(sc.shrunkPSD)&&boolean(sc.smallSample);
 const reason=typeof sc?.reason==='string'?sc.reason:typeof result.reason==='string'?result.reason:null;
 const shrinkageView=h('details',{class:'fy-details','data-shrinkage-comparison':true},
  h('summary',{},'G06 收缩协方差研究对照（只读）'),
  scUsable?h('div',{class:'fy-stack'},
   note('仅描述同一封存共同窗口的 Ledoit–Wolf 风格收缩强度对照；强度由样本协方差元素离散度归一化得到，不是参数寻优结论，也不是方向判断或收益保证；原始半正定不等于正定，不认证组合权重、预测或交易权限。'),
   facts([['收缩强度（描述性对照）',number(sc.shrinkageIntensity)],['原始样本半正定（PSD）',value(sc.rawPSD)],
    ['收缩后半正定（PSD）',value(sc.shrunkPSD)],['小样本提示',value(sc.smallSample)],['样本指纹',sc.sampleFingerprint],['研究备注',sc.note]])):
   h('div',{class:'fy-stack'},note('收缩协方差研究对照未知；未取得同源指纹、完整窗口与匹配时点的可用估计，不补零、不拼接不同样本，也不认证权重。'),
    reason?note('原回执原因：'+reason):null));
 host.append(note('仅描述原封存共同窗口；半正定与正定分别展示。预先固定的缩放单位阵收缩比较不是 Ledoit–Wolf 最优强度估计，不改变原组合权重。'),
  facts([['共同标的',symbols.join('、')],['共同成熟窗口数',result.sampleCount],['每窗交易日',result.horizonDays],['起止日期',result.firstDate+' → '+result.lastDate],
   ['原窗口可知时点',dateTime(result.knownAt)],['研究截点',dateTime(result.asOf)],['来源',result.source],['价格口径',result.priceBasis],
   ['单位','小数收益平方 / 固定持有周期'],['是否年化',false],['小样本提示',result.smallSample],['样本指纹',result.sampleFingerprint]]),
  h('details',{class:'fy-details'},h('summary',{},'原样本协方差与半正定诊断'),properties(result.diagnostics),matrixView(result.covariance)),
  h('details',{class:'fy-details'},h('summary',{},'零阈值下行半协方差'),properties(result.downsideDiagnostics),matrixView(result.downsideSemicovariance)),
  h('details',{class:'fy-details'},h('summary',{},'固定收缩强度对照'),
   table([{label:'固定强度',value:r=>r.intensity},{label:'半正定',value:r=>value(r.diagnostics.psd)},{label:'正定',value:r=>value(r.diagnostics.positiveDefinite)},
    {label:'数值秩',value:r=>r.diagnostics.numericalRank},{label:'最小特征值',value:r=>number(r.diagnostics.minimumEigenvalue)},{label:'条件数',value:r=>number(r.diagnostics.conditionNumber)}],result.comparisons),
   ...result.comparisons.map(c=>h('details',{class:'fy-details'},h('summary',{},'强度 '+c.intensity+' 的原矩阵'),matrixView(c.matrix)))),
  shrinkageView,
  ...arr(result.limitations).map(text=>note(text)));return host;
}
function downloadReport(report,name){const url=URL.createObjectURL(new Blob([JSON.stringify(redactSensitive(report),null,2)],{type:'application/json'}));
 const link=h('a',{href:url,download:name});link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

// The four level conditions and the six lifecycle states are a read-only
// projection of the original server contract: researchOnly, canTrade:false,
// canNotify:false and lifecycle six keys all null. Any mismatch stays unknown
// instead of turning an unconfirmed state into a delivery or fill claim.
const RISK_LEVEL_TERMS=Object.freeze(['苗头','积累','触发','紧急防御']);
const RISK_LIFECYCLE_TERMS=Object.freeze([['displayed','展示'],['queued','排队'],['delivered','送达'],
 ['executionIntent','执行意图'],['orderSubmitted','委托提交'],['fillConfirmed','成交确认']]);
const RISK_LIFECYCLE_BOUNDARY='研究观察本身不提交订单；预警/送达/成交分别由原后台门禁回执确认，六态未确认不等于未发生或已发生；不改变原风险阈值或交易权限';
const riskText=x=>typeof x==='string'&&!!x.trim();
function riskLifecycleReason(result,observations){
 const levels=result?.riskLevels;
 if(!Array.isArray(levels)||levels.length!==RISK_LEVEL_TERMS.length)return '风险级别清单缺失或不是原四项';
 for(const [index,row] of levels.entries()){
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==2||
   !riskText(row.level)||!riskText(row.condition)||row.level!==RISK_LEVEL_TERMS[index])return '风险级别标签或条件与原四级不一致';
 }
 for(const [index,row] of observations.entries()){
  if(!row||typeof row!=='object'||Array.isArray(row))return '第'+(index+1)+'行风险观察格式不符';
  if(!RISK_LEVEL_TERMS.includes(row.level))return '第'+(index+1)+'行程度不属于原四级';
  if(row.status!=='observed'&&row.status!=='resolved')return '第'+(index+1)+'行状态不属于原两种研究状态';
  if(!riskText(row.uncertainty))return '第'+(index+1)+'行不确定性说明缺失或非字符串';
  if(row.researchOnly!==true||row.canTrade!==false||row.canNotify!==false)return '第'+(index+1)+'行只读与交易、通知权限合同不符';
  const lifecycle=row.lifecycle,keys=lifecycle&&typeof lifecycle==='object'&&!Array.isArray(lifecycle)?Object.keys(lifecycle):null;
  if(!keys||keys.length!==RISK_LIFECYCLE_TERMS.length||
   !RISK_LIFECYCLE_TERMS.every(([key])=>Object.hasOwn(lifecycle,key))||
   keys.some(key=>lifecycle[key]!==null))return '第'+(index+1)+'行生命周期六态未保持六键全未知';
 }
 return null;
}
function riskLifecycleReadout(result,observations){
 const host=h('details',{class:'fy-details','data-risk-lifecycle-readout':true},
  h('summary',{},'渐进风险级别条件与生命周期六态（只读）'));
 const reason=riskLifecycleReason(result,observations);
 if(reason){host.append(note('渐进风险级别条件与生命周期六态未知；'+reason+'。不产指标、不补零，也不把未知写成送达或成交。'),
  riskText(result?.reason)?note('原回执原因：'+result.reason):null);return host;}
 host.append(note(RISK_LIFECYCLE_BOUNDARY),
  h('details',{class:'fy-details'},h('summary',{},'四级程度与条件'),
   table([{label:'程度',value:r=>r.level},{label:'条件',value:r=>r.condition}],result.riskLevels)),
  ...observations.map((row,index)=>h('details',{class:'fy-details'},h('summary',{},'观察 '+(index+1)+' · '+row.level),
   facts([['状态',row.status],['不确定性',row.uncertainty],
    ...RISK_LIFECYCLE_TERMS.map(([key,label])=>[label,row.lifecycle[key]])]))));
 return host;
}
export function renderDeepRiskObservations(result){
 const observations=arr(result?.observations||result?.riskObservations);
 const host=section('渐进风险观察','预警、送达与成交分别核对。研究观察本身不提交订单。',
  observations.length?table([{label:'程度',value:r=>r.level},{label:'风险与对象',value:r=>(r.risk||'研究观察')+' · '+arr(r.affected).join('、')},
   {label:'依据与限制',value:r=>h('details',{class:'fy-details'},h('summary',{},r.stale?'证据已过时，请重新核对':'查看条件'),
    facts([['原始时点',dateTime(r.dataAt)],['触发',r.triggerCondition],['升级',r.escalationCondition],['解除',r.releaseCondition],['限制',arr(r.restrictions).join('；')]]),evidence(r.evidence))}],observations):empty('尚无新增风险证据，不能据此认定没有风险'));
 host.append(riskLifecycleReadout(result,observations));return host;
}

// Runtime summaries are observation evidence, not full-market coverage. Keep
// missing receipts and unknown calendar population visible on both clients.
const countValue=n=>Number.isSafeInteger(n)&&n>=0?n:null;
function observationCounts(data,names){
 if(!data||typeof data!=='object')return null;
 const result=Object.fromEntries(names.map(name=>[name,countValue(data[name])]));
 return Object.values(result).some(n=>n===null)?null:result;
}
export function renderRuntimeObservationCoverage(observation){
 const calendar=observation?.calendar||{};
 const confirmed=observation?.elapsedTradingDaysComplete===true&&calendar.runtimeEligible===true&&
  ['omittedAttemptDays','versionMismatchDays','unverifiedVersionDays'].every(key=>Array.isArray(calendar[key])&&calendar[key].length===0);
 const validDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
 const rawDays=arr(observation?.days),byDay=new Map(),duplicates=new Set();let invalidDays=0;
 for(const d of rawDays){
  if(!validDay(d?.day)){invalidDays++;continue;}
  if(byDay.has(d.day))duplicates.add(d.day);else byDay.set(d.day,d);
 }
 const coverageRows=[...byDay.keys()].sort().slice(-60).map(day=>{
  const d=byDay.get(day);
  if(duplicates.has(day))return {day,held:null,account:null,duplicate:true};
  let held=observationCounts(d.heldMonitorCoverage,['attemptedMinutes','observedMinutes','missingMinutes','observedExpectedSymbolMinutes','observedFreshSymbolMinutes']);
  if(held&&(d.heldMonitorCoverage.scope!=='original-monitor-held-symbols-v1'||d.heldMonitorCoverage.fullMarketCertified!==false||held.observedMinutes+held.missingMinutes!==held.attemptedMinutes||held.observedFreshSymbolMinutes>held.observedExpectedSymbolMinutes||!held.observedMinutes&&held.observedExpectedSymbolMinutes!==0))held=null;
  let account=observationCounts(d.accountReconciliation,['attempted','verifiedLocal','unsuccessful','unknown']);
  if(account&&(d.accountReconciliation.scope!=='original-paper-local-joint-reconciliation-v1'||d.accountReconciliation.verifiedExternal!==false||account.verifiedLocal+account.unsuccessful+account.unknown!==account.attempted))account=null;
  if(Object.hasOwn(d,'attemptSamples')){
   const attempts=countValue(d.attemptSamples);
   if(held&&(attempts===null||held.attemptedMinutes!==attempts))held=null;
   if(account&&(attempts===null||account.attempted!==attempts))account=null;
  }else if(held&&account&&held.attemptedMinutes!==account.attempted){held=null;account=null;}
  return {day,held,account};
 });
 const receiptLabel=r=>r.duplicate?'重复交易日，待核':r.held&&r.held.attemptedMinutes?`${format(r.held.observedMinutes,0)} / ${format(r.held.attemptedMinutes,0)}（缺 ${format(r.held.missingMinutes,0)}）`:'未知';
 const coverageLabel=r=>r.held&&r.held.observedMinutes&&r.held.observedExpectedSymbolMinutes>0?`${format(r.held.observedFreshSymbolMinutes,0)} / ${format(r.held.observedExpectedSymbolMinutes,0)} · ${format(100*r.held.observedFreshSymbolMinutes/r.held.observedExpectedSymbolMinutes)}%`:'未知';
 const accountLabel=r=>r.account&&r.account.attempted?`本地一致 ${format(r.account.verifiedLocal,0)} · 未成功 ${format(r.account.unsuccessful,0)} · 未知 ${format(r.account.unknown,0)}`:'未知';
 return section('运行观察与持仓覆盖','只展示原持仓巡检和原双账户的已取得回执；不代表全市场覆盖或外部券商对账。',
  facts([['交易日窗口',confirmed?'范围已核对':'完整范围待核'],['已知结束交易日',countValue(observation?.elapsedTradingDays)],
   ['历史观察日被当前日历漏列',Array.isArray(calendar.omittedAttemptDays)?calendar.omittedAttemptDays.length:null],
   ['日历版本变化日',Array.isArray(calendar.versionMismatchDays)?calendar.versionMismatchDays.length:null],
   ['日历版本证据待核日',Array.isArray(calendar.unverifiedVersionDays)?calendar.unverifiedVersionDays.length:null],['重复观察日待核',duplicates.size],['无效观察日记录',invalidDays]]),
  coverageRows.length?table([{label:'交易日',value:r=>r.day||'未知'},{label:'持仓回执分钟（取得 / 已尝试）',value:receiptLabel},
   {label:'已取得股票×分钟有效覆盖',value:coverageLabel},{label:'原双账户本地检查',value:accountLabel}],coverageRows):empty('尚无真实观察回执','等待已验证安装和真实交易日采样。'),
  byDay.size>60?note('仅显示最近60个已知交易日，完整记录可导出。'):null,
  duplicates.size||invalidDays?note('重复或无效交易日不计入本表的有效回执；原报告保留。'):null,
  note('此处的已尝试分钟不是完整交易时段；未尝试和缺失分钟不进入已取得覆盖率的分母，但完整窗口评价仍需保留这些缺口。没有原回执时保持未知。'));
}

// WB-112: read-only, item-by-item projection of the original runtime acceptance
// report. The six distinctions (:635) and the four missing cost-evidence terms
// (:622) are restated with their exact keys and enums; journal/response/workload
// scopes and flags come from :555-635. Any mismatch keeps the whole section
// unknown instead of filling zeros or granting an acceptance conclusion.
const ACCEPTANCE_DISTINCTIONS=Object.freeze([
 ['warning','observation only'],['queued','not delivery'],['delivered','receipt required'],
 ['intent','not an order'],['submittedOrder','not a fill'],['confirmedFill','original execution evidence only']]);
const ACCEPTANCE_MISSING_COST_EVIDENCE=Object.freeze(['electricity-meter-and-tariff','hosting-invoices','authorized-data-invoices','operator-time-and-rate']);
const ACCEPTANCE_JOURNAL_SCOPE='verified-runtime-observation-journal-files-only';
const ACCEPTANCE_RESPONSE_SCOPE='five-comparable-local-collector-days';
const ACCEPTANCE_WORKLOAD_SCOPE='qualified-local-collector-attempts-and-verified-journal-bytes-only';
const ACCEPTANCE_TIMING_COVERAGE=Object.freeze(['complete-recorded-attempts','partial-or-invalid-total','not-observed']);
const ACCEPTANCE_RESPONSE_STATUS=Object.freeze(['pending-comparable-local-measurement','remediation-required','ready-for-target-review']);
const ACCEPTANCE_PROPOSAL_METHOD='worst-daily-p95-plus-25-percent-rounded-up-100ms-capped-by-existing-criterion';
const ACCEPTANCE_WORKLOAD_KEYS=Object.freeze(['scope','attemptSamples','timedSamples','missingTimingSamples','observedCollectionWallMs',
 'totalRecordedCollectionWallMs','timingCoverage','verifiedJournalBytes','costMinor','currency','monetaryCostEvidence','missingCostEvidence',
 'totalCpuTimeCertified','totalMaintenanceCostCertified']);
const ACCEPTANCE_JOURNAL_KEYS=Object.freeze(['scope','listedDays','verifiedDays','knownBytes','totalBytes','days','maxDayBytes','maxDays',
 'atomicSnapshot','wholeDatabaseCertified','growthCertified']);
const ACCEPTANCE_RESPONSE_KEYS=Object.freeze(['scope','status','comparableDays','configuredCollectionP95Ms','worstObservedDailyP95Ms',
 'logicalCpus','expectedSymbols','minAvailableBytes','proposedReviewTargetMs','proposalMethod','criteriaChanged','hostIdentityCertified',
 'securityPopulationIdentityCertified','externalEndToEndCertified']);
const ACCEPTANCE_BOUNDARY='仅原样列示原运行验收回执的六项区别与四类成本证据缺项；不认证费用、CPU 总时长、健康或送达结论，不写完成率或验收结论。';
const acceptancePlain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const acceptanceExact=(value,keys)=>acceptancePlain(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const acceptanceCount=n=>countValue(n)!==null;
const acceptanceNumber=n=>n===null||typeof n==='number'&&Number.isFinite(n)&&n>=0;
const acceptanceDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
export function acceptanceReadoutReason(observation){
 if(!acceptancePlain(observation))return 'acceptance-readout-missing';
 if(typeof observation.criteriaHash!=='string'||!/^[a-f0-9]{64}$/.test(observation.criteriaHash))return 'acceptance-criteria-hash-invalid';
 const d=observation.distinctions;
 if(!acceptanceExact(d,ACCEPTANCE_DISTINCTIONS.map(([key])=>key))||ACCEPTANCE_DISTINCTIONS.some(([key,text])=>d[key]!==text))return 'acceptance-distinctions-invalid';
 const j=observation.journalStorage;
 if(!acceptanceExact(j,ACCEPTANCE_JOURNAL_KEYS)||j.scope!==ACCEPTANCE_JOURNAL_SCOPE||
  ['listedDays','verifiedDays','knownBytes','maxDayBytes','maxDays'].some(key=>!acceptanceCount(j[key]))||
  j.verifiedDays>j.listedDays||j.maxDayBytes===0||j.maxDays===0||
  !Array.isArray(j.days)||j.days.length!==j.listedDays||
  j.days.some(row=>!acceptanceExact(row,['day','bytes'])||!acceptanceDay(row.day)||!(row.bytes===null||acceptanceCount(row.bytes)))||
  j.verifiedDays!==j.days.filter(row=>row.bytes!==null).length||
  j.knownBytes!==j.days.reduce((total,row)=>total+(row.bytes??0),0)||
  !(j.totalBytes===null||j.listedDays>0&&j.verifiedDays===j.listedDays&&j.totalBytes===j.knownBytes)||
  j.atomicSnapshot!==false||j.wholeDatabaseCertified!==false||j.growthCertified!==false)return 'acceptance-journal-storage-invalid';
 const w=observation.maintenanceWorkload;
 if(!acceptanceExact(w,ACCEPTANCE_WORKLOAD_KEYS)||w.scope!==ACCEPTANCE_WORKLOAD_SCOPE||
  ['attemptSamples','timedSamples','missingTimingSamples'].some(key=>!acceptanceCount(w[key]))||
  w.timedSamples>w.attemptSamples||w.missingTimingSamples!==w.attemptSamples-w.timedSamples||
  !acceptanceNumber(w.observedCollectionWallMs)||w.verifiedJournalBytes!==j.totalBytes||
  !(w.totalRecordedCollectionWallMs===null||w.totalRecordedCollectionWallMs===w.observedCollectionWallMs)||
  !ACCEPTANCE_TIMING_COVERAGE.includes(w.timingCoverage)||
  w.timingCoverage==='not-observed'&&(w.timedSamples!==0||w.totalRecordedCollectionWallMs!==null)||
  w.timingCoverage==='complete-recorded-attempts'&&(w.attemptSamples===0||w.missingTimingSamples!==0||
   w.observedCollectionWallMs===null||w.totalRecordedCollectionWallMs===null)||
  w.timingCoverage==='partial-or-invalid-total'&&(w.timedSamples===0||w.totalRecordedCollectionWallMs!==null)||
  w.costMinor!==null||w.currency!==null||w.monetaryCostEvidence!=='unknown'||
  w.totalCpuTimeCertified!==false||w.totalMaintenanceCostCertified!==false)return 'acceptance-maintenance-workload-invalid';
 if(!Array.isArray(w.missingCostEvidence)||w.missingCostEvidence.length!==ACCEPTANCE_MISSING_COST_EVIDENCE.length||
  w.missingCostEvidence.some((term,i)=>term!==ACCEPTANCE_MISSING_COST_EVIDENCE[i]))return 'acceptance-missing-cost-evidence-invalid';
 const o=observation.responseObjective;
 if(!acceptanceExact(o,ACCEPTANCE_RESPONSE_KEYS)||o.scope!==ACCEPTANCE_RESPONSE_SCOPE||
  !ACCEPTANCE_RESPONSE_STATUS.includes(o.status)||!acceptanceNumber(o.configuredCollectionP95Ms)||
  o.proposalMethod!==ACCEPTANCE_PROPOSAL_METHOD||o.criteriaChanged!==false||o.hostIdentityCertified!==false||
  o.securityPopulationIdentityCertified!==false||o.externalEndToEndCertified!==false||
  o.comparableDays!==0&&o.comparableDays!==5||!acceptanceNumber(o.worstObservedDailyP95Ms)||!acceptanceNumber(o.proposedReviewTargetMs)||
  [o.logicalCpus,o.expectedSymbols,o.minAvailableBytes].some(x=>x!==null&&!acceptanceCount(x))||o.logicalCpus===0||
  o.status==='pending-comparable-local-measurement'&&(o.comparableDays!==0||o.worstObservedDailyP95Ms!==null||
   o.logicalCpus!==null||o.expectedSymbols!==null||o.minAvailableBytes!==null||o.proposedReviewTargetMs!==null)||
  o.status!=='pending-comparable-local-measurement'&&(o.comparableDays!==5||o.worstObservedDailyP95Ms===null)||
  o.status==='remediation-required'&&!(o.worstObservedDailyP95Ms>o.configuredCollectionP95Ms)||
  o.status==='ready-for-target-review'&&!(o.worstObservedDailyP95Ms<=o.configuredCollectionP95Ms)||
  !(o.proposedReviewTargetMs===null||o.worstObservedDailyP95Ms>0&&o.worstObservedDailyP95Ms<=o.configuredCollectionP95Ms&&
   o.proposedReviewTargetMs===Math.min(o.configuredCollectionP95Ms,Math.max(100,Math.ceil(o.worstObservedDailyP95Ms*1.25/100)*100)))
  )return 'acceptance-response-objective-invalid';
 const isolated=observation.isolatedOrUnverifiedDays,excluded=observation.excludedDayEvidence,missing=observation.missingTradingDays;
 if(!Array.isArray(isolated)||isolated.some(day=>!acceptanceDay(day)))return 'acceptance-isolated-days-invalid';
 if(!Array.isArray(excluded)||excluded.length!==isolated.length||excluded.some((row,i)=>!acceptancePlain(row)||row.day!==isolated[i]))
  return 'acceptance-excluded-day-evidence-invalid';
 if(!Array.isArray(missing)||missing.some(day=>!acceptanceDay(day)))return 'acceptance-missing-trading-days-invalid';
 return null;
}
const acceptanceLiteral=x=>x===null?'null':typeof x==='boolean'?String(x):typeof x==='number'&&Number.isFinite(x)?format(x,Number.isInteger(x)?0:6):String(x);
const acceptanceFacts=rows=>h('dl',{class:'fy-facts'},rows.map(([k,v])=>h('div',{class:'fy-fact'},h('dt',{},k),h('dd',{},acceptanceLiteral(v)))));
export function acceptanceReadoutBlock(observation){
 const host=h('details',{class:'fy-details','data-acceptance-readout':true},h('summary',{},'运行验收回执逐项区别与成本证据缺项（只读）'));
 const reason=acceptanceReadoutReason(observation);
 if(reason){host.append(note('运行验收回执逐项明细未知 · '+reason+'；不补零、不拼接其他样本，也不把未知写成验收结论。'),note(ACCEPTANCE_BOUNDARY));return host;}
 const w=observation.maintenanceWorkload,j=observation.journalStorage,o=observation.responseObjective;
 host.append(note(ACCEPTANCE_BOUNDARY),
  h('details',{class:'fy-details'},h('summary',{},'原六项区别（distinctions）'),
   table([{label:'原回执键',value:r=>r.key},{label:'原回执值',value:r=>r.text}],ACCEPTANCE_DISTINCTIONS.map(([key,text])=>({key,text})))),
  h('details',{class:'fy-details'},h('summary',{},'四类成本证据缺项（missingCostEvidence）'),
   table([{label:'序号',value:r=>r.index},{label:'原回执缺项',value:r=>r.text}],ACCEPTANCE_MISSING_COST_EVIDENCE.map((text,index)=>({index:index+1,text})))),
  h('details',{class:'fy-details'},h('summary',{},'原标志位与口径（原样列示）'),
   acceptanceFacts([['criteriaHash',observation.criteriaHash],['maintenanceWorkload.scope',w.scope],['timingCoverage',w.timingCoverage],
    ['monetaryCostEvidence',w.monetaryCostEvidence],['totalCpuTimeCertified',w.totalCpuTimeCertified],
    ['totalMaintenanceCostCertified',w.totalMaintenanceCostCertified],['costMinor',w.costMinor],['currency',w.currency],
    ['attemptSamples',w.attemptSamples],['timedSamples',w.timedSamples],['missingTimingSamples',w.missingTimingSamples],
    ['observedCollectionWallMs',w.observedCollectionWallMs],['totalRecordedCollectionWallMs',w.totalRecordedCollectionWallMs],
    ['verifiedJournalBytes',w.verifiedJournalBytes],['journalStorage.scope',j.scope],['journalStorage.listedDays',j.listedDays],
    ['journalStorage.verifiedDays',j.verifiedDays],['journalStorage.knownBytes',j.knownBytes],['journalStorage.totalBytes',j.totalBytes],
    ['journalStorage.atomicSnapshot',j.atomicSnapshot],['journalStorage.wholeDatabaseCertified',j.wholeDatabaseCertified],
    ['journalStorage.growthCertified',j.growthCertified],['responseObjective.scope',o.scope],['responseObjective.status',o.status],
    ['responseObjective.comparableDays',o.comparableDays],['responseObjective.configuredCollectionP95Ms',o.configuredCollectionP95Ms],
    ['responseObjective.worstObservedDailyP95Ms',o.worstObservedDailyP95Ms],['responseObjective.proposedReviewTargetMs',o.proposedReviewTargetMs],
    ['responseObjective.proposalMethod',o.proposalMethod],['responseObjective.criteriaChanged',o.criteriaChanged],
    ['responseObjective.hostIdentityCertified',o.hostIdentityCertified],['responseObjective.securityPopulationIdentityCertified',o.securityPopulationIdentityCertified],
    ['responseObjective.externalEndToEndCertified',o.externalEndToEndCertified],['excludedDayEvidence 条数',observation.excludedDayEvidence.length],
    ['isolatedOrUnverifiedDays 条数',observation.isolatedOrUnverifiedDays.length],['missingTradingDays 条数',observation.missingTradingDays.length]])),
  note('以上字段仅取自同一份原报告；缺少任一项原形状时整段保持未知，原始证据仍可导出。'));
 return host;
}

export function renderBackgroundArchive(overview){
 const names={'szse-fund':'深交所ETF证券成交月报',ecb:'ECB参考汇率','sec-edgar':'SEC财报事实',worldbank:'世界银行宏观指标'};
 const valid=overview?.mode==='official-background-archive-overview'&&overview.canTrade===false&&overview.pointInTimeBacktestReady===false;
 const state=valid?overview.status:'unavailable';
 const labels={unconfigured:'尚未配置原背景档案','missing-archive':'尚未取得原档案',empty:'该截点尚无背景记录',unavailable:'档案不可用，保留未知',partial:'部分范围待校验',available:'已核对显示范围的最新回执'};
 const rows=valid?arr(overview.rows).slice(0,12):[];
 const scopeLabel=r=>r.provider==='szse-fund'?r.scope.month:r.provider==='ecb'?`${r.scope.currency} / EUR · ${r.scope.start} 至 ${r.scope.end}`:
  r.provider==='sec-edgar'?`CIK ${r.scope.cik} · ${r.scope.tag} · 截至 ${r.scope.asOf}`:
   `${r.scope.country} · ${r.scope.indicator} · ${r.scope.startYear} 至 ${r.scope.endYear}`;
 return section('官方背景档案','列出本地已取得的历史资料、报告期和原文回执。',
  facts([['状态',labels[state]||labels.unavailable],['本地信息截止',valid?dateTime(overview.asOf):null],['可见数据范围',valid?overview.totalScopes:null],
   ['已复核最新回执',valid&&overview.totalScopes!=null?overview.checkedLatestReceipts:null],['待核范围',valid?overview.unverifiedScopes:null]]),
  rows.length?rows.map(r=>{
   const ok=r.status==='verified-latest-receipt'&&Object.hasOwn(names,r.provider)&&r.scope&&Array.isArray(r.records)&&r.sourcePublishedAt===null&&r.sourceRevisedAt===null;
   return h('details',{class:'fy-details'},h('summary',{},`${names[r.provider]||'背景来源'} · ${ok?scopeLabel(r):'回执待核'}`),
    facts([['本地接收',dateTime(r.observedAt)],['实际入档',dateTime(r.availableAt)],['该版本首次本地获知',dateTime(r.firstKnownAt)],
     ['原始发布时间','未知'],['原始修订时间','未知'],['档案版本',r.version],['回执SHA-256',r.archiveHash],
     ['原响应SHA-256',r.dataVersion],['本次复核',ok?'原响应与投影哈希一致':r.status==='not-checked-budget'?'超过本次读取预算，未核验':'回执不可用']]),
    ok?facts([['记录数',r.recordCount],['明确缺值数',r.missingValues],['原始字节依据',r.byteBasis==='response-body'?'响应字节':'解码后的正文']]):null,
    ok&&r.provider==='szse-fund'?h('div',{class:'fy-etf-monthly'},
     note('报告期 '+r.scope.month+'。二级市场成交额以万元人民币计。净申购未知，交易主体未知。'),
     r.records.length?table([{label:'观察基金（深市）',value:x=>x.symbol+' '+x.name},
      {label:'目标指数',value:x=>x.trackingIndex??'未知'},{label:'当月成交额（万元）',value:x=>x.monthlyTurnoverWanCny==null?'未知':String(x.monthlyTurnoverWanCny)}],r.records):empty('本期未列入所选观察基金'),
     /^W\d{21}\.html$/.test(r.scope.documentId)?h('a',{href:'https://docs.static.szse.cn/www/market/periodical/month/'+r.scope.documentId,target:'_blank',rel:'noopener noreferrer'},'深交所月报原表'):null):
    ok&&r.records.length?table([{label:'观察或报告期间',value:x=>x.period},{label:'数值',value:x=>x.value==null?'未知':value(x.value)},
     {label:'单位',value:x=>x.unit??'未知'},{label:'申报日期',value:x=>x.filedDate??'不适用'}],r.records.slice(0,5)):empty(ok?'暂无该范围的可见数值':'尚无已复核数值'));
  }):empty(labels[state]||labels.unavailable,'只读页面不会发起采集或创建档案。'),
  note('最多显示最近12个数据范围、每个最新回执的5条记录。较早版本原档案保留；本页不认证全部历史原文或真实外部发布时间。'));
}

// The original task ledger has a fixed denominator. Each positive state is
// specific to its own axis, and even a positive declaration is not certification.
const TASK_AXES=[['code','代码','implemented'],['interface','接线','connected'],['realData','真实数据','available'],['validation','验证','passed'],['deployed','部署','deployed'],['observation','观察','verified']];
const TASK_COMMON=new Set(['unknown','missing','partial','failed','blocked']);
// Presentation rechecks the same reference shapes as the original server.
// This is not a network verification or independent acceptance grant.
const safeRef = value => typeof value==='string'&&value.length<=300&&(
    /^https:\/\/github\.com\/solviq87-cpu\/v6-stock-system\/(?:pull\/[1-9]\d*|commit\/[a-f0-9]{40}|actions\/runs\/[1-9]\d*(?:\/attempts\/[1-9]\d*)?)(?:#[A-Za-z0-9_-]+)?$/.test(value)||
    /^(?:V6_BO|docs|tests)\//.test(value)&&!/[\\?:#%\x00-\x20\x7f]/.test(value)&&value.split('/').every(part=>part&&part!=='.'&&part!=='..'));
const receiptRef = ref => /^(?:V6_BO\/)?docs\/validation\/.+\.(?:json|md|txt|log|tap)$/i.test(ref);
  const runRef = ref => /^https:\/\/github\.com\/solviq87-cpu\/v6-stock-system\/actions\/runs\//.test(ref);
  const completionRef = (axis,ref,sha) => {
    if(axis==='code')return /^V6_BO\/(?:src\/|scripts\/|public\/|strategies\/|config\/|deploy\/)/.test(ref)&&
      !/\/(?:tests|fixtures|docs)\//.test(ref)&&/\.(?:js|cjs|mjs|json|py|ts|tsx|css|html|sh|ps1|ya?ml)$/i.test(ref)||
      ref==='https://github.com/solviq87-cpu/v6-stock-system/commit/'+sha;
    if(axis==='interface'||axis==='validation')return runRef(ref)||receiptRef(ref);
    return receiptRef(ref);
  };
function taskStatus(row,key,positive){
 const axis=row?.[key],status=axis?.status;
 if(!Array.isArray(axis?.evidence)||!axis.evidence.some(safeRef))return 'unknown';
 if(status===positive){
  if(typeof row.sourceSha!=='string'||!/^[a-f0-9]{40}$/.test(row.sourceSha)||axis.reason!=null||
    axis.evidence.length>12||!axis.evidence.every(safeRef)||!axis.evidence.some(ref=>completionRef(key,ref,row.sourceSha)))return 'unknown';
  return status;
 }
 return TASK_COMMON.has(status)||key==='deployed'&&status==='not-deployed'||key==='observation'&&['waiting','observing'].includes(status)?status:'unknown';
}
export function summarizeTaskDelivery(entries){
 const byId=new Map(),duplicates=new Set();let invalidRows=0;
 for(const row of arr(entries)){
  if(!Number.isInteger(row?.id)||row.id<1||row.id>78){invalidRows++;continue;}
  if(byId.has(row.id)||arr(row.issues).includes('duplicate-task-id'))duplicates.add(row.id);
  if(!byId.has(row.id))byId.set(row.id,row);
 }
 const rows=Array.from({length:78},(_,i)=>{
  const id=i+1,recordState=duplicates.has(id)?'duplicate':byId.has(id)?'received':'missing';
  const record=recordState==='received'?byId.get(id):null;
  const statuses=Object.fromEntries(TASK_AXES.map(([key,,positive])=>[key,taskStatus(record,key,positive)]));
  return {id,recordState,record,statuses,allPositive:TASK_AXES.every(([key,,positive])=>statuses[key]===positive),
   blocked:Object.values(statuses).some(status=>status==='failed'||status==='blocked')};
 });
 const axes=TASK_AXES.map(([key,label,expected])=>{
  const positive=rows.filter(r=>r.statuses[key]===expected).length,partial=rows.filter(r=>r.statuses[key]==='partial').length,
   failed=rows.filter(r=>['failed','blocked'].includes(r.statuses[key])).length;
  return {key,label,positive,partial,failed,pending:78-positive-partial-failed};
 });
 return {total:78,received:rows.filter(r=>r.recordState==='received').length,
  duplicateIds:rows.filter(r=>r.recordState==='duplicate').map(r=>r.id),missingIds:rows.filter(r=>r.recordState==='missing').map(r=>r.id),
  invalidRows,allPositive:rows.filter(r=>r.allPositive).length,axes,rows};
}
export function renderTaskDeliveryStatus(entries){
 const summary=summarizeTaskDelivery(entries),list=h('div',{class:'fy-stack'}),visible=note('');
 const choices=[['all','全部78项'],['remaining','六阶段登记未齐备'],['blocked','明确失败或阻塞'],['missing','缺失或重复编号']];
 const filter=h('select',{'aria-label':'筛选任务交付状态',onChange:()=>draw()},choices.map(([key,label])=>h('option',{value:key},label)));
 filter.value='all';
 function draw(){
  const rows=summary.rows.filter(row=>filter.value==='remaining'?!row.allPositive:filter.value==='blocked'?row.blocked:filter.value==='missing'?row.recordState!=='received':true);
  visible.textContent=`当前显示 ${rows.length} / 78 项`;
  list.replaceChildren(rows.length?table([{label:'编号',value:r=>String(r.id).padStart(2,'0')},{label:'任务与依据',value:r=>r.recordState==='received'?
   h('details',{class:'fy-details'},h('summary',{},r.record.title||'沿用原任务，等待对应组证据'),evidence(r.record)):
   r.recordState==='duplicate'?'编号重复，回执待核对':'缺少该编号回执'},
   ...TASK_AXES.map(([key,label])=>({label,value:r=>value(r.statuses[key])}))],rows):empty('该筛选条件下没有记录','其余任务的未知状态仍然保留。'));
 }
 draw();
 return section('逐项交付状态（78项）','六个阶段各自统计原台账登记；不是整体完成率，也不是正式部署或独立验收证明。',
  facts([['收到唯一任务编号',summary.received],['缺少任务编号',summary.missingIds.length],['重复待核编号',summary.duplicateIds.length],
   ['无效编号记录',summary.invalidRows],['六阶段均有正向登记（非验收）',summary.allPositive]]),
  table([{label:'交付阶段',value:r=>r.label},{label:'正向登记 / 78',value:r=>r.positive},{label:'部分具备',value:r=>r.partial},
   {label:'失败或阻塞',value:r=>r.failed},{label:'待核或未完成',value:r=>r.pending}],summary.axes),
  h('details',{class:'fy-details'},h('summary',{},'查看78项任务明细'),h('div',{class:'fy-toolbar'},field('显示范围',filter)),visible,list),
  note('缺失或重复编号保留在78项分母中；不明状态或没有证据的正向声明保持待核。正向登记必须匹配源码版本和相应阶段的证据类型；原始证据可随完整报告导出。'));
}

// Only the original server's filtered context supports this current-purpose
// summary. Old reports and historical direction tables must not fill it in.
export function renderMacroCurrentContext(study){
 const current=study?.currentResearchContext;
 const eligible=current?.purpose==='slow-frequency-research-background'&&current?.policyVersion==='macro-background-one-observed-period-v1'&&
  ['eligible-background-observation','multiple-or-conflicting-observations'].includes(current.status);
 const directions={increase:'增加',decrease:'减少',unchanged:'持平',unknown:'未知'};
 return section('当前宏观背景（低频研究）','按原始公开时点和本地研究用途预算核对；不代表实时资金或交易许可。',
  facts([['当前用途',eligible?'预算内背景观察，外部真实性待核':'未知：缺少完整依据或研究预算已到期'],
   ['研究截点',dateTime(current?.asOf)],['当前可用方向对照',eligible?arr(current?.pairs).length:0],['已到期指标',current?.expiredSeries??null]]),
  eligible?table([{label:'范围与数据期间',value:r=>r.scope+' · '+r.currentPeriod},
   {label:'经济观察',value:r=>directions[r.economicDirection]||'未知'},
   {label:'信用观察',value:r=>directions[r.creditDirection]||'未知'},
   {label:'研究背景到期',value:r=>dateTime(r.validUntil)}],arr(current.pairs)):
   empty('当前背景保持未知；历史指标和原始证据仍可展开查看。'),
  note('预算按原始公开后一个完整观察周期计算，修订或刷新不续期；不是官方下次发布日期，未改变策略、权重或独立风控。'));
}

export function projectRelationshipLogic(data,{asOf}={}){
 const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<=asOf,text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=256;
 const proof=(p,cutoff=asOf)=>p&&text(p.id)&&text(p.source)&&Number.isSafeInteger(p.revision)&&p.revision>0&&
  [p.publishedAt,p.firstKnownAt,p.recordedAt].every(stamp)&&p.publishedAt<=p.firstKnownAt&&p.firstKnownAt<=p.recordedAt&&p.recordedAt<=cutoff;
 const valid=Number.isSafeInteger(asOf)&&asOf>0&&data?.task===69&&data.researchOnly===true&&data.canTrade===false&&data.canNotify===false&&Array.isArray(data.rows)&&data.rows.length<=2000;
 if(!valid)return {status:'unavailable',asOf,rows:[],paths:[],rejected:null,omitted:0};
 const counts=new Map();for(const r of data.rows){const key=JSON.stringify([r?.evidence?.source,r?.id]);counts.set(key,(counts.get(key)||0)+1);}
 const rows=data.rows.filter(r=>text(r?.id)&&text(r.from)&&text(r.to)&&r.from!==r.to&&text(r.relation)&&['business','indirect','concept'].includes(r.relationClass)&&
  stamp(r.validFrom)&&(r.validUntil==null||Number.isSafeInteger(r.validUntil)&&r.validUntil>asOf)&&proof(r.evidence)&&r.id===r.evidence.id&&counts.get(JSON.stringify([r.evidence.source,r.id]))===1);
 const paths=[],inputPaths=arr(data.directedExposure?.rows).reduce((total,event)=>total+arr(event?.paths).length,0);let rejectedPaths=0,reviewedPaths=0;
 for(const event of arr(data.directedExposure?.rows).slice(0,100))for(const path of arr(event.paths).slice(0,100)){
  reviewedPaths++;
  const nodes=arr(path.nodes),edges=arr(path.edges);
  if(event.canTrade!==false||event.holdingAtEventCertified!==false||event.relationDirectionBasis!=='declared-from-to-business-links-only'||!stamp(event.eventCutoff)||!proof(event.eventEvidence)||
   event.eventEvidence.id!==event.eventId||event.eventEvidence.recordedAt!==event.eventCutoff||nodes.length<2||nodes.length>3||new Set(nodes).size!==nodes.length||nodes[0]!==event.entity||nodes.at(-1)!==path.symbol||!/^\d{6}$/.test(path.symbol)||
   edges.length!==nodes.length-1||!edges.every((edge,i)=>edge.from===nodes[i]&&edge.to===nodes[i+1]&&text(edge.relation)&&proof(edge.evidence,event.eventCutoff)&&edge.evidence.id===edge.id)){rejectedPaths++;continue;}
  paths.push({eventId:event.eventId,eventEvidence:event.eventEvidence,eventCutoff:event.eventCutoff,nodes,edges,symbol:path.symbol,impactDirection:null,holdingAtEventCertified:false});
 }
 return {status:'available',asOf,rows:rows.slice(0,100),paths:paths.slice(0,100),rejected:data.rows.length-rows.length+arr(data.rejected).length+rejectedPaths,
  omitted:Math.max(0,rows.length-100)+Math.max(0,paths.length-100)+inputPaths-reviewedPaths,originalRelations:data.rows.length,relationTotal:rows.length,pathTotal:paths.length,originalPaths:inputPaths,reviewedPaths};
}
export function renderRelationshipLogic(data,options){
 const p=projectRelationshipLogic(data,options),types={business:'原文声明的业务关系',indirect:'间接关联',concept:'概念关联'};
 const panel=section('关系方向与证据路径','关系由原档案投影；箭头只表示声明方向。价格影响方向与因果保持未知。');panel.dataset.relationshipLogic=p.status;
 if(p.status!=='available'){panel.append(empty('关系图证据尚不可用','没有完整的原模块与时点回执。'));return panel;}
 panel.append(facts([['研究截点',dateTime(p.asOf)],['原关系记录',p.originalRelations],['可展示关系',p.relationTotal],['未纳入或待核记录',p.rejected],['有界展示省略',p.omitted]]));
 if(!p.rows.length)panel.append(empty('当前没有可用关系路径','到期、撤回、冲突或缺少原来源的关系不能作为当前连线。'));
 for(const r of p.rows){
  const line=h('article',{class:'fy-panel','data-relationship-id':r.id},h('h4',{},types[r.relationClass]),
   h('ol',{'aria-label':'原关系方向'},h('li',{},r.from),h('li',{},r.relation+' → '+r.to)),
   facts([['原记录',r.id],['有效起点',dateTime(r.validFrom)],['有效截止',r.validUntil==null?'原记录未声明':dateTime(r.validUntil)],['原来源',r.evidence.source],['来源修订',r.evidence.revision],['首次获知',dateTime(r.evidence.firstKnownAt)],['原保存时点',dateTime(r.evidence.recordedAt)]]),
   h('details',{class:'fy-details'},h('summary',{},'查看关系原始来源'),evidence(r.evidence)));
  panel.append(line);
 }
 const historical=section('原事件路径与当前持仓对照','最多两跳，仅沿原事件时点已知的业务方向；当前持仓不代表事件当时持仓。');
 if(!p.paths.length)historical.append(empty('尚无完整的事件到持仓业务路径','缺少事件、业务关系或当前持仓证据时保持未知。'));
 for(const path of p.paths)historical.append(h('article',{class:'fy-panel','data-event-path':path.eventId},h('h4',{},path.eventId+' · '+path.symbol),
  h('ol',{'aria-label':'原事件业务传导路径'},h('li',{},path.nodes[0]),path.edges.map(edge=>h('li',{},edge.relation+' → '+edge.to))),
  facts([['原事件截点',dateTime(path.eventCutoff)],['价格影响方向','未知'],['事件当时持仓','未认证']]),
  h('details',{class:'fy-details'},h('summary',{},'查看每一步的原证据'),evidence({event:path.eventEvidence,edges:path.edges}))));
 panel.append(historical);return panel;
}

export function renderDeepResearch(ctx){
 const status=note('读取现有事件、研究档案与原账户证据。'),output=h('div',{class:'fy-stack'});
 const choices=[['events','事件与预期'],['relations','关系与拥挤'],['sessions','盘口与时段'],['portfolio','组合与稳健性'],['review','对照复盘'],['mechanisms','市场现象与研究效果'],['acceptance','版本与运行']];
 const choose=h('select',{'aria-label':'深度研究主题'},choices.map(([key,label])=>h('option',{value:key},label)));
 let report=null,acceptance=null,turn=0,imported=null,pendingFreeze=null,pendingImport=null,pendingArchive=null,archiving=false,fileTurn=0;
 let locked=false;
 const editable=()=>!locked&&!ctx.signal?.aborted&&!ctx.readOnlyPreview&&ctx.role==='edit'&&
  (!('canEdit' in ctx)||ctx.canEdit===true);
 const active=id=>{
  if(!editable()){lock();return false;}
  return id===turn;
 };
 const denied=error=>[401,403].includes(error?.status)||error?.body?.locked===true;
 const exportReport=(data,name)=>{if(editable()&&data)downloadReport(data,name);};
 const root=section('深度研究与决策核对','事件、组合、对照与真实运行证据共享原后台。缺少依据时保留未知。',
  h('div',{class:'fy-toolbar'},field('研究主题',choose)),status,output);
 root.dataset.deepResearch='true';
 function modules(ids){return ids.map(id=>{
  const data=report?.research?.modules?.[id];
  const count=arr(data?.rows).length;
  const summary=(id===67?'原始事件关联 '+arr(data?.events).length+' 条 · 成熟结果 ': '可用观察 ')+count+' 条'+
   (data?.status==='unknown'?' · 证据不足，暂不能判定':'')+(data?.missing?.length?'。'+data.missing.join('。'):'');
  if(id===69)return section(titles[id],summary,renderRelationshipLogic(data,{asOf:report.research.asOf}),evidence(data));
  if(id===68)return section(titles[id],summary,renderMacroCurrentContext(data?.macroStudy),
   h('details',{class:'fy-details'},h('summary',{},'历史宏观、事前预期与原始研究证据'),evidence(data)));
  return section(titles[id],summary,evidence(data));
 });}
 function draw(){
  output.replaceChildren();
  if(choose.value==='acceptance'){
   if(!acceptance)return output.append(empty('点击“读取当前证据”核对版本与真实运行'));
   const release=acceptance.release||{},observation=acceptance.observation||{};
   output.append(facts([['安装核验',release.status],['精确提交',release.sourceSha],['双端与接口版本',release.versions?.compatible],['依赖清单',release.sbom?.status],
    ['实际有采样交易日',observation.observedTradingDays],['完整观察交易日',observation.completeObservationDays],['长期验收',observation.longTermAccepted===true?'已通过':observation.longTermAccepted===false?'尚未通过':'待核验']]),
    table([{label:'观察窗口',value:r=>r.tradingDays+'个交易日'},{label:observation.elapsedTradingDaysComplete===true?'已到交易日':'已知交易日（范围待核）',value:r=>r.elapsedTradingDays},{label:'完整观察日',value:r=>r.completeObservationDays},
     {label:'状态',value:r=>value(r.status)},{label:'待核对',value:r=>arr(r.blockers).join('；')}],arr(observation.stages)),
    renderRuntimeObservationCoverage(observation),
    renderTaskDeliveryStatus(acceptance.tasks??observation.tasks),
    h('details',{class:'fy-details'},h('summary',{},'逐日缺口与版本分段'),evidence({days:observation.days,versionSegments:observation.versionSegments,criteria:observation.criteria})),
    button('导出版本与运行证据',()=>exportReport(acceptance,'fayo-runtime-acceptance.json'),'secondary'));
   output.append(acceptanceReadoutBlock(observation));
   return;
  }
  if(!report)return output.append(empty('等待服务器研究证据'));
  if(choose.value==='mechanisms'){
   const coverage=report.marketMechanismEffectCoverage,history=report.marketMechanismHistory;
   const labels=['异常发现','内部风险提前发现','状态转换','板块传导','错误修正速度','假反转与假突破','上涨质量','动态与固定策略','选股质量','持仓风险','遗漏与追高','独立边际贡献','环境稳定性','计算与长期资源'];
   const measured=coverage?.mode==='market-mechanism-effect-coverage-v1'&&coverage.canTrade===false?arr(coverage.metrics):[];
   output.append(section('十四项研究效果','评价时点 '+dateTime(report.generatedAt),
    table([{label:'评价目标',value:r=>r.label},{label:'本次记录',value:r=>r.metric?.status==='observed-count-only'&&Number.isSafeInteger(r.metric.value)?r.metric.value+' 条观察':
     r.metric?.status==='local-report-measurement'&&Number.isFinite(r.metric.value)?format(r.metric.value,1)+' ms':'待独立验证'},
     {label:'证据及限制',value:r=>r.metric?.reason||'未取得本项证据'}],
    labels.map((label,i)=>({label,metric:measured.find(m=>m?.id===i+1)})))));
   const records=history?.mode==='market-mechanism-observation-v1'&&history.canTrade===false?arr(history.rows):[];
   const archive=button('归档本次市场现象',async()=>{
    if(!editable()||archiving||!Number.isSafeInteger(report?.revision))return;
    archiving=true;archive.disabled=true;
    pendingArchive??={type:'archive-market-mechanisms',requestId:crypto.randomUUID(),revision:report.revision};
    const id=++turn;
    try{
     await ctx.api('/api/research/deep/evidence',{method:'POST',body:pendingArchive,signal:ctx.signal,timeoutMs:60000});
     pendingArchive=null;archiving=false;
     if(active(id))await load();
    }catch(error){
     if(error.status===409)pendingArchive=null;
     if(denied(error)){lock();return;}
     if(active(id))status.textContent=error.message||'归档回执待核对';
    }finally{archiving=false;if(active(id)&&editable()&&report)archive.disabled=false;}
   },'secondary');
   archive.disabled=!editable()||archiving||!Number.isSafeInteger(report.revision);
   output.append(section('不可变市场现象档案','服务器按当前版本重新读取证据。历史记录保留原始时点和指纹。',archive,
    records.length?table([{label:'归档时间',value:r=>dateTime(r.recordedAt)},{label:'研究截点',value:r=>dateTime(r.data?.asOf)},
     {label:'版本与原始证据',value:r=>h('details',{class:'fy-details'},h('summary',{},'版本 '+r.revision),evidence(r))}],records):
     empty('尚无可展示的市场现象归档')));
  }
  if(choose.value==='events')output.append(renderBackgroundArchive(report.background),...modules([67,68]));
  if(choose.value==='relations')output.append(...modules([69,72]),renderDeepRiskObservations(report));
  if(choose.value==='sessions')output.append(...modules([70,71]));
  if(choose.value==='portfolio'){
   const archive=report.decisions?.archiveEvidence,{covarianceDiagnostics,...other}=archive||{};
   output.append(...['portfolio','rebalance','robustness'].map((key,index)=>section(titles[index+73],'研究候选须经原风控与批准流程。',evidence(report.decisions?.[key]))),
    h('details',{class:'fy-details'},h('summary',{},'原历史证据与描述性参照'),covarianceReadout(covarianceDiagnostics,report.generatedAt),evidence(archive?other:null)));
  }
  if(choose.value==='review'){
   const horizon=h('select',{'aria-label':'对照持有周期'},[1,5,20,60].map(n=>h('option',{value:n},n+'个交易日')));
   const selected=h('select',{'aria-label':'当前研究选择'},h('option',{value:'hold'},'继续持有'),h('option',{value:'cash'},'保持现金'));
   if(pendingFreeze){horizon.value=String(pendingFreeze.horizonDays);selected.value=pendingFreeze.selectedId;horizon.disabled=true;selected.disabled=true;}
   const freeze=button('封存当前对照方案',async()=>{
    if(!report||!editable())return;freeze.disabled=true;
    const payload=pendingFreeze||{revision:report.revision,requestId:crypto.randomUUID(),horizonDays:Number(horizon.value),selectedId:selected.value,
     alternatives:[{id:'hold',action:'hold',label:'继续持有',weights:[]},{id:'cash',action:'cash',label:'保持现金',weights:[]}]};
    pendingFreeze=payload;const id=++turn;
    try{const saved=await ctx.api('/api/research/deep/alternatives',{method:'POST',body:payload,signal:ctx.signal,timeoutMs:60000});
     if(!active(id))return;pendingFreeze=null;status.textContent='对照已由后台保存；这不是订单或成交。';await load();
    }catch(error){if(denied(error)){lock();return;}if(active(id))status.textContent=error.message||'未取得保存回执，请重新读取后核对，勿重复修改同一对照。';}
    finally{if(editable())freeze.disabled=false;}
   },'secondary');
   output.append(section('冻结少量备选',pendingFreeze?'上一请求尚未取得回执，再次点击会核对原方案。':'后台保存同一账户版本、信息截止时间及成本约束。后续缺少成熟数据时继续等待。',
    h('div',{class:'fy-toolbar'},field('持有周期',horizon),field('当时选择',selected),freeze)),evidence(report.alternatives));
  }
  output.append(h('details',{class:'fy-details'},h('summary',{},'来源覆盖与缺口'),evidence({sources:report.sources,missing:report.missing})),
   button('导出本次研究证据',()=>exportReport(report,'fayo-deep-research.json'),'secondary'));
 }
 async function load(){
  if(!editable()){lock();return;}
  const id=++turn,audit=choose.value==='acceptance';
  if(audit)acceptance=null;else report=null;
  output.replaceChildren();status.textContent='正在读取原后台证据…';
  try{
   const response=await ctx.api('/api/research/deep'+(audit?'/acceptance':''),{signal:ctx.signal,timeoutMs:60000});
   if(!active(id))return;
   if(response?.locked===true){lock();return;}
   const r=response.result;
   if(response.ok!==true)throw Error('研究读取未完成');
   if(audit){
    if(!r?.release?.status||!Array.isArray(r.observation?.stages))throw Error('运行记录与请求不一致');
    acceptance=r;
   }else{
    if(r?.mode!=='fayo-deep-research'||r.schemaVersion!==1||r.researchOnly!==true||r.canTrade!==false||
       r.canNotify!==false||r.writesAccount!==false||!Number.isSafeInteger(r.generatedAt)||r.generatedAt<=0||
       r.generatedAt!==r.research?.asOf||!Number.isSafeInteger(r.revision)||r.revision<0||
       ![67,68,69,70,71,72].every(k=>r.research.modules?.[k]?.task===k))
     throw Error('研究证据格式或截点未通过核对');
    report=r;
   }
   draw();status.textContent=audit?'已读取版本与运行证据。':'服务端研究 · '+dateTime(r.generatedAt)+' · 档案版本 '+r.revision;
  }catch(error){
   if(!active(id))return;
   if(audit)acceptance=null;else report=null;
   if(denied(error)){lock();return;}
   output.replaceChildren();status.textContent=researchReadFailure(error,'深度研究');
  }
 }
 const refresh=button('读取当前证据',load,'primary');root.insertBefore(h('div',{class:'fy-toolbar'},refresh),status);
 choose.addEventListener('change',()=>{
  if(!editable()){lock();return;}
  turn++;draw();
  if(choose.value==='acceptance'){
   if(!acceptance)void load();else status.textContent='已读取版本与运行证据。';
  }else status.textContent=report?'服务端研究 · '+dateTime(report.generatedAt)+' · 档案版本 '+report.revision:'请读取当前证据。';
 });
 const file=h('input',{type:'file',accept:'.json,application/json','aria-label':'选择结构化研究证据'});
 const importStatus=note('仅接收自有或已授权证据；macroEvidence / policyEvidence 使用原新闻档案指纹，首次获知时间由后台登记，不能把声明当认证。');
 file.addEventListener('change',async()=>{imported=null;pendingImport=null;const ticket=++fileTurn,selected=file.files?.[0];if(!selected||!editable())return;
  if(selected.size>500000){importStatus.textContent='文件超过500KB，请按来源分批导入。';return;}
  try{const parsed=JSON.parse(await selected.text());if(!parsed||!Array.isArray(parsed.records)||!parsed.type)throw Error();if(!editable()||ticket!==fileTurn)return;imported=parsed;importStatus.textContent='已读取 '+parsed.records.length+' 条，点击保存后才会进入研究档案。';}
  catch{if(editable()&&ticket===fileTurn)importStatus.textContent='文件需包含type和records；请核对来源导出格式。';}});
 const save=button('保存研究证据',async()=>{
  if(!editable())return;
  if(!imported||!report){importStatus.textContent='请先读取当前证据并选择文件。';return;}
  const id=++turn;save.disabled=true;
  pendingImport??={type:imported.type,records:imported.records,revision:report.revision,requestId:crypto.randomUUID()};
  try{await ctx.api('/api/research/deep/evidence',{method:'POST',body:pendingImport,signal:ctx.signal,timeoutMs:60000});
   if(!active(id))return;imported=null;pendingImport=null;file.value='';importStatus.textContent='已保存带服务器接收时点的证据版本。';await load();
  }catch(error){if(denied(error)){lock();return;}if(active(id))importStatus.textContent=error.message||'证据未保存，请核对当前版本';}
  finally{if(editable())save.disabled=false;}
 },'secondary');
 root.append(h('details',{class:'fy-details'},h('summary',{},'导入自有或已授权研究证据'),file,importStatus,save));
 function lock(){
  if(locked)return;
  locked=true;turn++;fileTurn++;
  report=null;acceptance=null;imported=null;pendingFreeze=null;pendingImport=null;pendingArchive=null;
  file.value='';importStatus.textContent='';output.replaceChildren();
  refresh.disabled=true;save.disabled=true;file.disabled=true;
  status.textContent='请先验证本人身份，再读取私有研究。';
 }
 if(!editable())lock();
 ctx.onState?.(()=>{if(!editable())lock();});
 ctx.signal?.addEventListener('abort',lock,{once:true});
 return root;
}
