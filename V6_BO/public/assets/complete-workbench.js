'use strict';
(()=>{
const el=id=>document.getElementById(id),buttons=['completeRun','paperAppend','paperRead'];

function renderSelection(report){
 const old=el('historicalSelection');if(old)old.remove();
 if(!report||!Array.isArray(report.candidates))return;
 const root=document.createElement('section');root.id='historicalSelection';root.className='card';
 el('completeSummary').after(root);
 const add=(parent,tag,value,cls)=>{
  const child=document.createElement(tag);child.textContent=String(value??'—');
  if(cls)child.className=cls;parent.append(child);return child;
 };
 add(root,'h3','历史选股理由 · 大盘 / 板块 / 个股联动');
 add(root,'p','截至 '+(report.asOf||'日期未知')+' · '+(report.dataStatus||report.status)+
   ' · 历史研究，非实时行情，不能作为实盘委托','muted');
 if(report.status!=='evaluated'){
  add(root,'p',report.reason||'本次历史数据不足，无法生成选股理由','muted');return;
 }
 // Historical snapshot only; separate industry and concept tables, no live quote claims.
 const sectorStateLabel={ 'broad-strength':'广泛强势',
  'leader-concentrated':'龙头集中', 'developing-strength':'酝酿走强',
  weak:'偏弱',mixed:'内部分化' };
 const daily=report.dailySectorStudy;
 if(daily){
  if(daily.status!=='imported-unverified')
   add(root,'p','板块强弱研究：证据不足（'+(daily.reason||'无有效数据')+'）','muted');
  else{
   add(root,'p','板块涨幅 × 上涨家数 × 成分股中位涨幅 × 龙头集中度（截至 '+daily.tradeDate+
    '；来源 '+daily.provider+'；导入未核验，非实时行情）','muted');
   for(const category of ['industry','concept']){
    const rows=(daily.sectors||[]).filter(s=>s.category===category&&s.rank!==null)
      .sort((a,b)=>a.rank-b.rank).slice(0,5);
    if(rows.length)add(root,'p',(category==='industry'?'行业':'概念')+'观察：'+
      rows.map(s=>s.rank+'.'+s.name+' '+s.score+'/100'+'｜上涨 '+s.upPct+
       '%｜板块 '+s.changePct+'%｜'+(sectorStateLabel[s.state]||s.state)).join('；'),'muted');
   }
   if(!daily.rankedSectorCount)
    add(root,'p','同类有效板块不足3个，暂不生成强弱排名；缺价不补0','muted');
  }
 }
 const controls=document.createElement('div');controls.className='decision-actions';root.append(controls);
 const label=add(controls,'label','按命中策略查看：');
 const select=document.createElement('select');label.append(select);
 const options=new Map();
 for(const c of report.candidates)for(const rule of c.rationale?.selection?.rules||[])
  if(!options.has(rule.id))options.set(rule.id,rule.name||rule.id);
 const option=(value,title)=>{
  const o=document.createElement('option');o.value=value;o.textContent=title;select.append(o);
 };
 option('','全部股票');for(const [id,name] of options)option(id,name);
 const count=add(root,'p','','muted');
 const list=document.createElement('div');root.append(list);
 const more=document.createElement('button');more.type='button';more.textContent='显示更多历史股票';
 root.append(more);let visible=0,rows=[];
 function stockDetail(item){
  const d=document.createElement('details');d.className='card';
  const rationale=item.rationale||{},selection=rationale.selection||{};
  add(d,'summary',(item.symbol||'')+' '+(item.name||'')+
    ' · 命中 '+(selection.ruleCount??0)+' 项 · '+(item.dataStatus||'未核实'));
  add(d,'p','入选说明：'+(selection.explanation||'暂无足够证据'));
  for(const rule of selection.rules||[]){
   add(d,'p','✓ '+(rule.name||rule.id)+'｜'+(rule.evidence||[]).filter(Boolean).join('；'));
  }
  const evaluations=rationale.strategyEvaluations;
  add(d,'p','原多策略综合研究（独立策略结果，不改变原评分或交易资格）','muted');
  if(!Array.isArray(evaluations)||!evaluations.length)add(d,'p','原策略逐项证据未提供，不能判断是否存在反证','muted');
  else for(const evaluation of evaluations){
   const identity=evaluation.strategyId||evaluation.strategyIdentity||'身份未知';
   const label=(evaluation.name||'原策略')+' ['+identity+']';
   const statuses={passed:'原条件通过','not-passed':'原条件未通过','invalid-configuration':'配置无效，不计有效支持',unknown:'状态未知'};
   add(d,'p',label+'｜'+(statuses[evaluation.status]||'状态未知')+'｜原分 '+(evaluation.score??'未知'));
   if(evaluation.status==='invalid-configuration')continue;
   for(const hit of evaluation.hits||[])add(d,'p','原条件命中：'+(hit.label||hit.id||'未知')+'｜权重 '+(hit.weight??'未知'),'muted');
   for(const e of evaluation.counterEvidence||[]){
    const status={'negative-weight-match':'负权重条件命中','condition-not-met':'条件未满足','input-unavailable':'输入缺失',unknown:'状态未知'}[e.status]||'状态未知';
    add(d,'p','反面或待核验条件：'+(e.label||e.id||'未知')+'｜'+status+'｜观察值 '+(e.observedValue??'未知'),'muted');
   }
   if(evaluation.evidenceStatus!=='provided')add(d,'p','原逐规则证据不完整，反证状态未知','muted');
   else if(!(evaluation.counterEvidence||[]).length)add(d,'p','本次原规则未报告反面或待核验条件，不代表没有风险','muted');
  }
  const market=rationale.market||{},sector=rationale.sector||{};
  add(d,'p','大盘：'+(market.status==='imported-unverified'?('宽度分数 '+(market.breadthScore??'未知')):'证据不足')+
   '；板块：'+(sector.name||'未知')+'｜'+(sector.relativeStrength??'未知'));
  const resilience=rationale.marketSectorResilience||{};
  if(resilience.status==='market-sector-observed-unverified'){
    add(d,'p','大盘状态：'+resilience.marketRegime+
      '｜指数均值 '+(resilience.coreBenchmarkChangePct??'未知')+
      '%｜板块涨跌 '+(resilience.sectorChangePct??'未知')+
      '%｜相对超额 '+(resilience.relativeToCorePct??'未知')+
      '%｜'+resilience.sectorRegime,'muted');
    if((resilience.support||[]).length)
      add(d,'p','逆势/抗跌观察：'+resilience.support.join('；'),'muted');
  }else if(resilience.status==='market-observed-sector-unverified'){
    add(d,'p','已导入大盘指数，但缺少可核实的同日板块涨跌幅，暂不判断逆势强弱','muted');
  }
  const weakPreference=rationale.weakMarketPreference;
  if(weakPreference?.researchDeprioritized)
    add(d,'p','弱市板块偏好：观察次序降低｜'+weakPreference.reason+
      '（保留命中记录；不改正式策略权重）','muted');
  const factors=rationale.factors||[];
  if(factors.length)add(d,'p','扩展因子（未经逐项核验）：'+factors.map(f=>f.label+' '+(f.score??'未知')).join('；'),'muted');
  const qualityFactors=rationale.qualityFactors||[];
  if(qualityFactors.length)
    add(d,'p','趋势/量价/恢复因子：'+qualityFactors.map(f=>
      f.label+' '+(f.value===null||f.value===undefined?'未知':f.value+f.unit)+
      '（'+f.status+'）').join('；'),'muted');
  const linkedFactors=rationale.linkedFactors||[];
  if(linkedFactors.length)
    add(d,'p','新增研究因子：'+linkedFactors.map(f=>
      f.label+' '+(f.value===null||f.value===undefined?'未知':f.value+f.unit)+
      '（'+f.status+'）').join('；'),'muted');
  const linkedContext=rationale.linkedFactorResearch?.contextEvidence;
  if(linkedContext?.status==='imported-unverified')
    add(d,'p','20日联动：'+linkedContext.marketIndex+'指数 '+linkedContext.metrics.marketReturn20Pct+
      '%｜'+linkedContext.sectorName+'板块 '+linkedContext.metrics.sectorReturn20Pct+
      '%｜个股 '+linkedContext.metrics.stockReturn20Pct+
      '%（导入历史数据，未经独立核验）','muted');
  else add(d,'p','20日大盘—板块—个股联动：缺少同日对齐的独立指数/板块历史数据，暂不判断','muted');
  const cohort=rationale.sectorCohortRps;
  if(cohort?.status==='imported-unverified')
    add(d,'p','板块横向研究分位：'+cohort.sector+
     '｜20日收益 '+cohort.return20Pct+
     '%｜样本内分位 '+cohort.rpsPct+
     '/100（仅比较本批'+cohort.cohortSectors+'个板块；不代表全市场强度或资金流）','muted');
  const dailyStrength=rationale.dailySectorStrength;
  if(Array.isArray(dailyStrength)&&dailyStrength.length)
   add(d,'p','当日所属板块参与度：'+dailyStrength.map(x=>
    x.name+'｜研究分 '+x.score+'｜上涨家数比例 '+x.upPct+
    '%｜'+(sectorStateLabel[x.state]||x.state)).join('；')+'（仅导入样本；不变更正式选股权重）','muted');
  const price=rationale.price||{},rise=rationale.whyUp||{};
  add(d,'p','历史收盘涨跌：'+(typeof price.changePct==='number'?price.changePct+'%':'不可核实')+
   '；'+(rise.conclusion||'无法核实上涨原因'));
  if((rise.possibleContributors||[]).length)
    add(d,'p','可能相关、未经证实：'+rise.possibleContributors.join('；'));
  const bulletin=rationale.issuerEvidence;
  if(bulletin?.status==='headline-research-only'){
   const summary=(bulletin.events||[]).slice(0,6).map(x=>
    x.title+'（'+x.publishedAt+'；'+x.category+'；标题未核实正文）');
   add(d,'p','上市公司公告研究：'+summary.join('；'),'muted');
  }
  const risks=rationale.risks||[];
  add(d,'p','风险：'+(risks.length?risks.join('；'):'暂未发现可核实的风险线索，不代表没有风险'),'muted');
  // Read-only display of the three already-computed descriptive research
  // projections. A missing field, wrong type/flag, unknown/unavailable status,
  // non-finite number or timing later than report.asOf keeps the section
  // unknown with a checkable reason: no zero filling, no derived labels and no
  // trading, notification or promotion entry.
  const drUnknown='未知',drNumber=v=>typeof v==='number'&&Number.isFinite(v)?String(v):drUnknown;
  const drText=v=>typeof v==='string'&&v.trim()?v:drUnknown;
  const drObject=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:null;
  const drFinite=v=>typeof v==='number'&&Number.isFinite(v);
  const drDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
  const drAsOf=drDate(report.asOf);
  const drCutoff=drAsOf?Date.parse(drAsOf+'T23:59:59.999+08:00'):NaN;
  const drWithin=v=>{
   if(drFinite(v))return Number.isFinite(drCutoff)&&v<=drCutoff;
   if(drDate(v))return !!drAsOf&&v<=drAsOf;
   return false;
  };
  const drFlags=(o,flags)=>flags.every(([key,want])=>o[key]===want);
  const drFiniteFields=(o,keys)=>keys.filter(k=>!drFinite(o[k]));
  const drSection=(title,reason,lines)=>{
   add(d,'p',title+'：'+(reason?'未知/未评估；原因 '+drText(reason):'描述性未认证研究（只读）'),'muted');
   if(!reason)for(const line of lines)add(d,'p',line,'muted');
  };
  const volatility=drObject(rationale.volatilityResearch);
  const volatilityEstimates=['parkinson','garmanKlass','rogersSatchell','yangZhang','closeToClose'];
  const volatilityNumbers=['ulcerIndexPct','maxDrawdownPct','empiricalES5LossPct','tailEquivalentObservations'];
  const volatilityReason=!volatility?'稳健波动研究证据缺失':
   volatility.status!=='descriptive-only'?'状态 '+drText(volatility.status)+' 未通过描述性研究判定'+
    (typeof volatility.reason==='string'&&volatility.reason.trim()?'：'+volatility.reason:''):
   volatility.seriesProjection!=='estimates-and-path-risk-only'?'seriesProjection 不等于 estimates-and-path-risk-only':
   !drFlags(volatility,[['canTrade',false],['canNotify',false],['autoPromotion',false]])?'canTrade/canNotify/autoPromotion 标志不符':
   !drObject(volatility.estimates)?'estimates 估计量缺失或类型不符':
   !drObject(volatility.pathRisk)?'pathRisk 路径风险证据缺失或类型不符':
   !drObject(volatility.sample)?'sample 样本口径缺失或类型不符':
   !drWithin(volatility.sample.to)||!drWithin(volatility.sample.from)?'样本时点缺失、类型不符或晚于 report.asOf':
   typeof volatility.formulaVersion!=='string'||!volatility.formulaVersion.trim()?'formulaVersion 缺失或类型不符':
   drFiniteFields(volatility.sample,['returnObservations','rangeObservations']).length?
    'sample.'+drFiniteFields(volatility.sample,['returnObservations','rangeObservations']).join('、')+' 缺失或非有限':
   volatilityEstimates.some(id=>{const estimate=drObject(volatility.estimates[id]);
    return !estimate||!drFinite(estimate.dailyVariance)||!drFinite(estimate.annualizedVolatilityPct);})?
    'estimates.'+volatilityEstimates.filter(id=>{const estimate=drObject(volatility.estimates[id]);
     return !estimate||!drFinite(estimate.dailyVariance)||!drFinite(estimate.annualizedVolatilityPct);}).join('、estimates.')+
    ' 缺失或非有限':
   drFiniteFields(volatility.pathRisk,volatilityNumbers).length?
    'pathRisk.'+drFiniteFields(volatility.pathRisk,volatilityNumbers).join('、pathRisk.')+' 缺失或非有限':
   !drAsOf?'report.asOf 缺失或格式不符，时点无法核对':null;
  const volatilityLines=volatilityReason?[]:[
   '状态 '+volatility.status+'｜公式版本 '+drText(volatility.formulaVersion)+'｜序列投影 '+volatility.seriesProjection+
    '｜样本 '+drText(volatility.sample.from)+' → '+drText(volatility.sample.to)+
    '｜收益观察数 '+drNumber(volatility.sample.returnObservations)+
    (typeof volatility.reason==='string'&&volatility.reason.trim()?'｜原因 '+volatility.reason:''),
   'OHLC 波动估计量（日方差 / 年化波动%）：'+volatilityEstimates.map(id=>{
    const estimate=drObject(volatility.estimates[id]);
    return id+' '+drNumber(estimate?.dailyVariance)+' / '+drNumber(estimate?.annualizedVolatilityPct);
   }).join('；'),
   '路径风险描述：Ulcer '+drNumber(volatility.pathRisk.ulcerIndexPct)+'%｜最大回撤 '+
    drNumber(volatility.pathRisk.maxDrawdownPct)+'%｜经验ES5损失 '+drNumber(volatility.pathRisk.empiricalES5LossPct)+
    '%｜尾部等价观察数 '+drNumber(volatility.pathRisk.tailEquivalentObservations),
   'OHLC 估计不能还原逐笔波动，仅为估计与路径风险（estimates-and-path-risk-only）；不是评分、训练或交易信号，不可交易、不可通知、不自动晋级、不改正式权重。'
  ];
  drSection('稳健波动研究',volatilityReason,volatilityLines);
  const sequence=drObject(rationale.sequenceResearch);
  const sequenceReason=!sequence?'收盘序列描述研究证据缺失':
   sequence.status!=='descriptive-only'?'状态 '+drText(sequence.status)+' 未通过描述性研究判定'+
    (typeof sequence.reason==='string'&&sequence.reason.trim()?'：'+sequence.reason:''):
   sequence.seriesProjection!=='descriptive-close-path-only'?'seriesProjection 不等于 descriptive-close-path-only':
   sequence.forwardLabelsIncluded!==false?'forwardLabelsIncluded 必须为 false':
   sequence.positiveRunSemantics!=='close-to-close-only-not-bullish-candles'?'positiveRunSemantics 口径不符':
   !drFlags(sequence,[['researchOnly',true],['canTrain',false],['canTrade',false],['canNotify',false]])?
    'researchOnly/canTrain/canTrade/canNotify 标志不符':
   typeof sequence.formulaVersion!=='string'||!sequence.formulaVersion.trim()?'formulaVersion 缺失或类型不符':
   ['observations','flips','flipFraction','comparablePairs','completedRecoveries'].some(k=>!drFinite(sequence[k]))?
    ['observations','flips','flipFraction','comparablePairs','completedRecoveries'].filter(k=>!drFinite(sequence[k])).join('、')+' 缺失或非有限':
   !drObject(sequence.permutationEntropy)?'permutationEntropy 缺失或类型不符':
   !Array.isArray(sequence.varianceRatios)||!Array.isArray(sequence.serial)||!drObject(sequence.returnSpread)?
    'varianceRatios/serial/returnSpread 缺失或类型不符':
   !drFinite(sequence.firstAvailableAt)||!drWithin(sequence.firstAvailableAt)||!drWithin(sequence.from)||
    !drWithin(sequence.to)?'时点字段缺失、类型不符或晚于 report.asOf':
   typeof sequence.calendarSha256!=='string'||!/^[0-9a-f]{64}$/.test(sequence.calendarSha256)?
    'calendarSha256 缺失或格式不符':
   drFiniteFields(sequence,['longestPositive','longestNegative']).length?
    drFiniteFields(sequence,['longestPositive','longestNegative']).join('、')+' 缺失或非有限':
   drFiniteFields(sequence.permutationEntropy,['normalized','usableTriplets','tiedTriplets']).length?
    'permutationEntropy.'+drFiniteFields(sequence.permutationEntropy,
     ['normalized','usableTriplets','tiedTriplets']).join('、permutationEntropy.')+' 缺失或非有限':
   drFiniteFields(sequence.returnSpread,['returnIqrPctPoints','returnPopulationSdPctPoints']).length?
    'returnSpread.'+drFiniteFields(sequence.returnSpread,
     ['returnIqrPctPoints','returnPopulationSdPctPoints']).join('、returnSpread.')+' 缺失或非有限':
   sequence.varianceRatios.some(x=>{const row=drObject(x);return !row||!drFinite(row.q)||!drFinite(row.ratio);})?
    'varianceRatios 元素缺失或非有限':
   sequence.serial.some(x=>{const row=drObject(x);return !row||!drFinite(row.lag)||!drFinite(row.autocorrelation);})?
    'serial 元素缺失或非有限':
   !drAsOf?'report.asOf 缺失或格式不符，时点无法核对':null;
  const sequenceLines=sequenceReason?[]:[
   '状态 '+sequence.status+'｜公式版本 '+drText(sequence.formulaVersion)+'｜序列投影 '+sequence.seriesProjection+
    '｜前向标签 '+String(sequence.forwardLabelsIncluded)+'｜样本 '+drText(sequence.from)+' → '+drText(sequence.to)+
    '｜首个可用时点(epoch ms) '+drNumber(sequence.firstAvailableAt)+'｜日历指纹 '+drText(sequence.calendarSha256),
   '观察数 '+drNumber(sequence.observations)+'｜可比相邻对 '+drNumber(sequence.comparablePairs)+
    '｜符号翻转 '+drNumber(sequence.flips)+'｜翻转比例 '+drNumber(sequence.flipFraction)+
    '｜最长连续为正 '+drNumber(sequence.longestPositive)+'｜最长连续为负 '+drNumber(sequence.longestNegative)+
    '｜已完成恢复 '+drNumber(sequence.completedRecoveries),
   '排列熵(归一化) '+drNumber(sequence.permutationEntropy.normalized)+
    '｜可用三元组 '+drNumber(sequence.permutationEntropy.usableTriplets)+
    '｜并列三元组 '+drNumber(sequence.permutationEntropy.tiedTriplets),
   '方差比（仅比值，无IID/同方差/p值断言）：'+sequence.varianceRatios.map(x=>{
    const ratio=drObject(x);return 'q '+drNumber(ratio?.q)+' / 比值 '+drNumber(ratio?.ratio);
   }).join('；'),
   '序列相关（仅描述）：'+sequence.serial.map(x=>{
    const row=drObject(x);return 'lag '+drNumber(row?.lag)+' / 自相关 '+drNumber(row?.autocorrelation);
   }).join('；'),
   '收益离散：IQR '+drNumber(sequence.returnSpread.returnIqrPctPoints)+' 个百分点｜总体标准差 '+
    drNumber(sequence.returnSpread.returnPopulationSdPctPoints)+' 个百分点',
   '仅收盘到收盘路径描述（descriptive-close-path-only），不含前向标签（forwardLabelsIncluded:false）；最长连续为正按收盘到收盘计算而非阳线；上述估计值都不是前向标签、评分、胜率或交易信号；researchOnly／不可训练／不可交易／不可通知／不改正式权重。'
  ];
  drSection('收盘序列描述研究',sequenceReason,sequenceLines);
  const factor=drObject(rationale.publicFactorResearch);
  const factorReason=!factor?'独立公开因子研究证据缺失':
   factor.status!=='available'&&factor.status!=='partial'?'状态 '+drText(factor.status)+' 不可用或未知'+
    (Array.isArray(factor.reasons)&&factor.reasons.filter(x=>typeof x==='string').length?
     '：'+factor.reasons.filter(x=>typeof x==='string').join('、'):''):
   !drFlags(factor,[['researchOnly',true],['canTrain',false],['canTrade',false],['canNotify',false],
    ['productionWeightsChanged',false],['autoPromotion',false]])?
    'researchOnly/canTrain/canTrade/canNotify/productionWeightsChanged/autoPromotion 标志不符':
   factor.factorHistoryProvided!==true?'factorHistoryProvided 必须为 true':
   factor.factorInput!=='stock.factorHistory-only'||factor.executionPriceInput!=='not-used'?
    'factorInput 或 executionPriceInput 不符':
   factor.researchCalendarStatus!=='available'?'researchCalendarStatus 不是 available':
   typeof factor.researchCalendarSha256!=='string'||!/^[0-9a-f]{64}$/.test(factor.researchCalendarSha256)?
    'researchCalendarSha256 缺失或格式不符':
   typeof factor.researchCalendarKnowledgeAvailableAt!=='string'||!factor.researchCalendarKnowledgeAvailableAt.trim()?
    'researchCalendarKnowledgeAvailableAt 缺失或类型不符':
   !drFinite(factor.decisionEvidenceAsOf)||!drWithin(factor.decisionEvidenceAsOf)||!drWithin(factor.observedAt)||
    !drWithin(factor.asOf)?'decisionEvidenceAsOf/observedAt/asOf 缺失、类型不符或晚于 report.asOf':
   !drObject(factor.values)?'values 缺失或类型不符':
   Object.keys(factor.values).some(k=>factor.values[k]!==null&&!drFinite(factor.values[k]))?
    'values.'+Object.keys(factor.values).filter(k=>factor.values[k]!==null&&!drFinite(factor.values[k])).join('、values.')+
    ' 缺失或非有限':
   !drAsOf?'report.asOf 缺失或格式不符，时点无法核对':null;
  const provenance=drObject(factor?.provenance)||{};
  const factorLines=factorReason?[]:[
   '状态 '+factor.status+'｜独立因子历史 '+String(factor.factorHistoryProvided)+'｜因子输入 '+factor.factorInput+
    '｜执行价格输入 '+factor.executionPriceInput+'｜研究日历 '+factor.researchCalendarStatus+
    '｜日历指纹 '+drText(factor.researchCalendarSha256),
   '研究日历可知时点（仅展示，不推导、不据此改写时点判定）：'+drText(factor.researchCalendarKnowledgeAvailableAt)+
    '｜决策证据时点(epoch ms) '+drNumber(factor.decisionEvidenceAsOf)+'｜观察时点(epoch ms) '+
    drNumber(factor.observedAt)+'｜因子日 '+drText(factor.asOf),
   '因子值（缺失或非有限为未知）：'+Object.keys(factor.values).sort().map(k=>k+' '+drNumber(factor.values[k])).join('；'),
   '来源声明（未独立核验）：核验 '+drText(provenance.verification)+'｜会话数 '+drNumber(provenance.sessions)+
    '｜最后交易日 '+drText(provenance.lastSession)+'｜输入指纹 '+drText(provenance.inputSha256),
   '独立公开因子为描述性未认证研究（researchOnly）：不可训练、不可交易、不可通知、不改正式权重、不自动晋级；研究日历可知时点只展示不推导；不生成交易、通知或晋级入口。'
  ];
  drSection('独立公开因子研究',factorReason,factorLines);
  add(d,'p','三类均为描述性未认证研究（researchOnly）：不可训练、不可交易、不改正式权重；'+
   '不生成交易、通知或晋级入口，不改变命中规则、候选排序、交易资格或数据状态。','muted');
  return d;
 }
 function draw(){
  const filtered=rows;
  count.textContent='匹配 '+filtered.length+' 只；显示 '+Math.min(visible,filtered.length)+' 只（全部为历史研究样本）';
  list.replaceChildren(...filtered.slice(0,visible).map(stockDetail));
  more.hidden=visible>=filtered.length;
 }
 function refilter(){
  const id=select.value;
  rows=report.candidates.filter(c=>!id||(c.rationale?.selection?.rules||[]).some(r=>r.id===id));
  if(rows.some(c=>c.rationale?.selection?.researchDeprioritized))
    rows.sort((a,b)=>Number(!!a.rationale?.selection?.researchDeprioritized)-
      Number(!!b.rationale?.selection?.researchDeprioritized));
  visible=Math.min(30,rows.length);draw();
 }
 select.addEventListener('change',refilter);
 more.addEventListener('click',()=>{visible=Math.min(rows.length,visible+30);draw();});
 refilter();
}

function renderForwardAudit(report){
 const existing=el('publicRuleAuditSummary');if(existing)existing.remove();
 if(!report)return;
 const root=document.createElement('section');root.id='publicRuleAuditSummary';root.className='card';
 el('completeSummary').after(root);
 const add=(tag,value)=>{
  const child=document.createElement(tag);child.textContent=String(value??'—');root.append(child);return child;
 };
 add('h3','新增公开战法 · 独立未来表现验证');
 add('p','历史研究，不是实盘收益；区分无法成交、公司行为未核对与有效模型样本。');
 if(report.status==='unavailable'){
  add('p','无法验证：'+(report.reason||'历史证据不足'));return;
 }
 const overlap=report.overlapDiagnostics;
 if(overlap?.status==='descriptive-only'){
  add('p','信号去重（同股同交易日）：原始命中 '+overlap.rawRuleSignals+
   '｜股票日 '+overlap.uniqueStockDays+
   '｜独立家族证据次数 '+overlap.independentFamilyExposures+
   '｜同家族重复命中 '+overlap.sameFamilyDuplicateSignals+
   '。同日共振不是独立回测样本，自动权重保持不变。');
 }
 const horizon=report.configuration?.horizons||[];
 const episodes=report.temporalOverlapDiagnostics;
 if(episodes?.status==='descriptive-only'){
  const summary=horizon.map(days=>{
   const x=episodes.byHorizon?.[days];
   if(!x)return null;
   return days+'日：原始 '+x.rawRuleEvents+
     ' / 同家族股票日 '+x.familyExposureDays+
     ' / 非重叠分段 '+x.nonoverlapFamilyEpisodes;
  }).filter(Boolean);
  if(summary.length)add('p','连续信号去重（只读研究）：'+summary.join('；')+
   '。分段数不等于统计独立样本量，不用于自动升降权。');
 }
 const weightReview=report.weightReviewDiagnostics;
 if(weightReview){
  add('p','战法权重人工复核：'+(weightReview.status==='descriptive-only'?
   '按5日冻结历史窗口评估升权/降权复核优先级':'证据尚不足')+
   '。从不自动修改原四套策略或15因子的实际权重。');
 }
 for(const rule of report.rules||[]){
  const detail=document.createElement('details');detail.className='card';root.append(detail);
  const heading=document.createElement('summary');heading.textContent=rule.label||rule.id;detail.append(heading);
  const cohit=overlap?.byRule?.[rule.id];
  if(cohit){
   const note=document.createElement('p');
   note.textContent='联动去重：命中交易日 '+cohit.signalDays+
    '｜同家族重叠 '+cohit.sameFamilyOverlapDays+
    '｜跨家族共振 '+cohit.otherFamilyOverlapDays+
    '｜权重建议：'+cohit.reviewNote+'（本次未改权重）';
   detail.append(note);
  }
  const review=weightReview?.byRule?.[rule.id];
  if(review){
   const kinds={'manual-up-review':'可人工复核升权假设',
    'manual-down-review':'可人工复核降权假设',
    'hold-mixed-evidence':'证据混合，保持观察',
    'insufficient-evidence':'证据不足，保持不变'};
   const row=document.createElement('p');
   row.textContent='权重评审：'+(kinds[review.review]||'未知')+
    '｜5日有效模拟 '+review.modeledEvents+
    '｜非重叠分段 '+(review.nonoverlapEpisodes??'未知')+
    '｜阻断 '+review.blockedEvents+
    '｜原因 '+(review.blockers?.length?review.blockers.join('、'):review.reason)+
    '（只读，不改权重）';
   detail.append(row);
  }
  const diagnostic=report.ruleInputDiagnostics?.[rule.id];
  if(diagnostic){
    const note=document.createElement('p');
    note.textContent='信号日证据：命中 '+diagnostic.candidateDays+
      ' ｜未命中 '+diagnostic.notMatchedDays+
      ' ｜数据不足 '+diagnostic.unverifiedInputDays+
      ' ｜风险阻断 '+diagnostic.blockedDays+
      '（数据不足不等于策略失效）';
    detail.append(note);
  }
  for(const days of horizon){
   const stats=rule.byHorizon?.[days]||{};
   const row=document.createElement('p');
   row.textContent='未来 '+days+' 日：信号 '+(stats.signals??0)+
    ' ｜可建模 '+(stats.modeled??0)+' ｜无法建模 '+((stats.signals??0)-(stats.modeled??0))+
    ' ｜净收益均值 '+(stats.averageNetReturnPct==null?'未验证':stats.averageNetReturnPct+'%')+
    ' ｜胜率 '+(stats.winRatePct==null?'未验证':stats.winRatePct+'%');
   detail.append(row);
  }
 }
 add('p','未经独立行情与成交对账；未完成模型训练及统计有效性认证，且弱市/暴跌亏损样本不能删除。');
}

function renderEightPointFlow(report){
 const old=el('eightPointSummary');if(old)old.remove();
 if(!report||!Array.isArray(report.workstreams))return;
 const root=document.createElement('section');root.id='eightPointSummary';root.className='card';
 el('completeSummary').after(root);
 const add=(parent,tag,value,cls)=>{
  const x=document.createElement(tag);x.textContent=String(value??'—');
  if(cls)x.className=cls;parent.append(x);return x;
 };
 add(root,'h3','V6 八项整体联动 · 单次研究证据');
 add(root,'p','本报告同时覆盖八项代码链路。代码接通不等于已真实验收或部署，'+
  '原四套策略、权重与模拟盘资金均不被此报告修改。','muted');
 add(root,'p','历史样本日期 '+(report.asOf||'缺少统一日期')+
  '｜代码链路 '+(report.coverage?.codeConnected??0)+'/8'+
  '｜外部已验收 '+(report.coverage?.externalAccepted??0)+'/8','muted');
 const four=document.createElement('div');four.className='cards';root.append(four);
 const learning=report.dimensions?.learning?.sandboxPriorities;
 const gates=[
  ['行情双源','公开来源检查工具已接入；行情许可与连续盘中核验待完成'],
  ['盯盘提醒','可在自己设备启用飞书风险摘要；手机实际接收待验收'],
  ['自动学习',learning?.status==='research-preview-only'?
   '研究升权假设 '+(learning.proposedUp||0)+' 条／降权假设 '+(learning.proposedDown||0)+' 条；正式权重不变':
   '冻结样本或市场风险门禁未满足；不自动调权'],
  ['电脑与手机','研究结果响应式展示；真实设备逐项操作尚未验收']
 ];
 for(const [name,detail] of gates){
  const card=document.createElement('article');card.className='card';four.append(card);
  add(card,'strong',name+' · 待外部验收');
  add(card,'p',detail,'muted');
 }
 const descriptors={
  market:x=>'上证/深证/创业板/A50证据：'+(Object.keys(x.indices||{}).join('、')||'未知')+
   '｜广度 '+(x.breadthPct??'未知')+'｜市场状态 '+(x.regime||'未知'),
  sector:x=>'有效板块 '+(x.sectors?.length||0)+'｜个股关联 '+(x.stockSectorLinks||0)+
   '｜弱市研究降序 '+(x.weakMarketDeprioritizedCount||0),
  stock:x=>'历史候选 '+(x.candidates||0)+'｜观察池本轮 '+(x.watch?.length||0)+
   '｜上期观察 '+(x.previousStateCount||0)+
   '｜缺价保留 '+(x.retainedUnavailableCount||0)+
   (x.notPersistedAcrossDates?'｜此入口不写跨日状态':'｜本机状态单独持久化'),
  explanation:x=>'逐股解释 '+(x.stocks?.length||0)+
   '｜公告标题 '+(x.issuerHeadlinesUnverified||0)+'｜上涨直接因果：未认证',
  risk:x=>'模拟盘账本核对 '+(x.paperLedgerBalanced?'通过':'未通过')+
   '｜历史回测核对 '+(x.backtestBalanced?'通过':'未通过')+
   '｜持仓提醒需通过本机私有接口核验',
  learning:x=>'5日冻结研究战法评审 '+(x.perRule?.length||0)+
   '｜大跌保护 '+(x.marketShock?.status==='observed-unverified'?
    (x.manualReviewPausedForShock?'暂缓人工调权复核':'未触发'):'数据未知')+'｜实际权重不变',
  publicRules:x=>'原有策略入口 '+(x.originalStrategyKeys?.length||0)+
   '｜新增研究战法目录 '+(x.researchCatalogCount||0)+'｜研究战法不直接晋级正式策略',
  testing:x=>'历史数据检查 '+(x.dataQualityChecked?'已执行':'未执行')+
   '｜CI/实际部署：必须使用独立日志验证'
 };
 const phaseLabels={'imported-observed-unverified':'已导入历史证据，待外部核验',
  'unavailable':'证据不足','historical-research-only':'历史研究已接入',
  'existing-guards-reconciled':'离线账本已核对',
  'reconciliation-unavailable':'账本核对未通过',
  'manual-review-only':'仅供人工复核',
  'needs-opt-in-forward-audit':'尚未启用历史前瞻审计',
  'research-layer-attached':'研究规则已接入',
  'local-evidence-constructed-ci-not-self-attested':'离线证据已汇总，CI另验收'};
 for(const line of report.workstreams){
  const info=report.dimensions?.[line.id]||{},card=document.createElement('details');
  card.className='card';root.append(card);
  add(card,'summary',line.label+'｜'+(phaseLabels[line.status]||'待核验'));
  add(card,'p',descriptors[line.id]?.(info)||'证据待核对');
  for(const missing of line.unresolved||[])add(card,'p','待验收：'+missing,'muted');
 }
 add(root,'p',(report.externalBlockers||[]).join('；'),'muted');
}

// Read-only display of the offline rolling out-of-sample suite. Missing or
// non-finite evidence stays unknown; never fill zero, certify an improvement
// or expose a trading / notification control.
const mwUnknown='未知';
const mwNumber=value=>typeof value==='number'&&Number.isFinite(value)?String(value):mwUnknown;
const mwPct=value=>typeof value==='number'&&Number.isFinite(value)?value+'%':mwUnknown;
const mwText=value=>typeof value==='string'&&value.trim()?value:mwUnknown;
function renderMultiWindowValidation(readout){
 const existing=el('multiWindowValidationSummary');if(existing)existing.remove();
 if(!readout)return;
 const root=document.createElement('section');root.id='multiWindowValidationSummary';root.className='card';
 el('completeSummary').after(root);
 const add=(tag,value)=>{
  const child=document.createElement(tag);child.textContent=String(value??'—');root.append(child);return child;
 };
 add('h3','离线多窗口样本外评估 · 只读研究');
 add('p','滚动样本外窗口＋隔离日＋两倍佣金/滑点压力情景，仅为描述性历史研究；不认证增益，不生成交易信号、晋级或通知入口。');
 add('p','评估状态 '+mwText(readout.status)+
  '｜交易资格 '+(readout.canTrade===false?'否（canTrade:false）':mwUnknown)+
  '｜生产晋级 '+(readout.productionEligible===false?'否':mwUnknown)+
  '｜原因 '+mwText(readout.reason));
 const unavailable=readout.status==='unavailable';
 const configuration=unavailable?{}:readout.configuration||{},summary=unavailable?{}:readout.summary||{};
 const dataset=unavailable?{}:readout.dataset||{},folds=unavailable||!Array.isArray(readout.folds)?null:readout.folds;
 if(unavailable)add('p','窗口数、配置、摘要与逐窗口收益/回撤/胜率证据：'+mwUnknown+'（保留不可用原因，不补零）');
 add('p','样本外窗口数 '+(folds?String(folds.length):mwUnknown)+'｜摘要窗口数 '+mwNumber(summary.folds)+
  '｜数据指纹 '+(/^[0-9a-f]{64}$/.test(dataset.sha256)?dataset.sha256:mwUnknown));
 add('p','配置：windows '+mwNumber(configuration.windows)+
  '｜testDays '+mwNumber(configuration.testDays)+'｜gapDays '+mwNumber(configuration.gapDays)+
  '｜压力倍数（佣金 '+mwNumber(configuration.stress?.commissionMultiplier)+
  '／滑点 '+mwNumber(configuration.stress?.slippageMultiplier)+
  '／卖出税 '+mwNumber(configuration.stress?.sellTaxMultiplier)+
  '／过户费 '+mwNumber(configuration.stress?.transferMultiplier)+'）');
 add('p','摘要：平均收益 '+mwPct(summary.averageReturnPct)+
  '｜压力平均收益 '+mwPct(summary.averageStressReturnPct)+
  '｜最差收益 '+mwPct(summary.worstReturnPct)+
  '｜最差回撤 '+mwPct(summary.worstDrawdownPct)+
  '｜正收益窗口 '+mwNumber(summary.positiveWindows)+
  '｜已平仓笔数 '+mwNumber(summary.closedTrades)+
  '｜压力正收益窗口 '+mwNumber(summary.stressedPositiveWindows));
 for(const [index,fold] of (folds||[]).entries()){
  const detail=document.createElement('details');detail.className='card';root.append(detail);
  const heading=document.createElement('summary');heading.textContent='窗口 '+
   (Number.isInteger(fold.fold)?fold.fold:index+1)+' · 逐窗口证据（描述性）';detail.append(heading);
  const line=value=>{const p=document.createElement('p');p.textContent=value;detail.append(p);};
  line('样本外区间 '+mwText(fold.startDate)+' → '+mwText(fold.endDate)+
   '｜隔离日 '+mwNumber(fold.embargoDays));
  line('基准收益 '+mwPct(fold.baseline?.returnPct)+
   '｜压力收益 '+mwPct(fold.stress?.returnPct)+
   '｜收益差 '+mwNumber(fold.stressReturnDeltaPctPoints)+' 个百分点');
  line('阻断订单 '+mwNumber(fold.blockedOrders)+'｜警告：'+
   (Array.isArray(fold.warnings)&&fold.warnings.some(w=>typeof w==='string'&&w.trim())?
    fold.warnings.filter(w=>typeof w==='string'&&w.trim()).join('；'):mwUnknown));
 }
 const limits=Array.isArray(readout.limitations)?readout.limitations.filter(x=>typeof x==='string'&&x.trim()):[];
 add('p','时点成分与原报告限制（交易资格不可交易，不构成上线许可）：');
 if(!limits.length)add('p',mwUnknown);
 else for(const limit of limits)add('p',limit);
}

// Read-only display of the pre-declared pattern/environment projection. A
// missing field, wrong flag/type, unknown status or non-finite number keeps
// the whole section unknown with a checkable reason; no zero filling, no
// statistical-advantage certification and no trading / promotion entry.
const peUnknown='未知';
const peNumber=value=>typeof value==='number'&&Number.isFinite(value)?String(value):peUnknown;
const peText=value=>typeof value==='string'&&value.trim()?value:peUnknown;
const peObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:null;
const peFinite=value=>typeof value==='number'&&Number.isFinite(value);
const peDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null;
const peFiniteFields=(o,keys)=>keys.filter(key=>!peFinite(o[key]));
const peFlags=(o,flags)=>flags.every(([key,want])=>o[key]===want);
const peBadFields=(prefix,o,keys)=>prefix+'.'+peFiniteFields(o,keys).join('、'+prefix+'.');
function renderPatternEnvironmentQuality(readout){
 const existing=el('patternEnvironmentQualitySummary');if(existing)existing.remove();
 if(!readout)return;
 const root=document.createElement('section');root.id='patternEnvironmentQualitySummary';root.className='card';
 el('completeSummary').after(root);
 const add=(tag,value)=>{
  const child=document.createElement(tag);child.textContent=String(value??'—');root.append(child);return child;
 };
 add('h3','形态命中质量按预先声明市场环境分层 · 只读描述性投影');
 add('p','环境定义在分层运行前冻结；形态、逐日环境与单元格仅作描述性历史投影，不认证统计优势，不生成交易结论、晋级或通知入口，不改正式权重。');
 const r=peObject(readout),status=r?.status,definition=peObject(r?.definition),cells=peObject(r?.cells);
 const patterns=Array.isArray(r?.patterns)?r.patterns:null;
 const environmentByDate=Array.isArray(r?.environmentByDate)?r.environmentByDate:null;
 const mainCells=Array.isArray(cells?.main)?cells.main:null;
 const sensitivityCells=Array.isArray(cells?.sensitivity)?cells.sensitivity:null;
 const cellReason=(name,list)=>{
  for(const [index,cell] of list.entries()){
   const c=peObject(cell),prefix=name+'['+index+']';
   if(!c)return prefix+' 缺失或类型不符';
   for(const key of ['patternId','state','environment'])
    if(typeof c[key]!=='string'||!c[key].trim())return prefix+'.'+key+' 缺失或类型不符';
   const bad=peFiniteFields(c,['formationRows','n','immature','horizon']);
   if(bad.length)return peBadFields(prefix,c,['formationRows','n','immature','horizon'])+' 缺失或非有限';
   for(const key of ['meanPct','medianPct'])
    if(c[key]!==null&&!peFinite(c[key]))return prefix+'.'+key+' 缺失或非有限';
  }
  return null;
 };
 const validate=()=>{
  if(!r)return '投影证据缺失或类型不符';
  if(status!=='observed'&&status!=='invalid')return '状态 '+peText(status)+' 未按 observed/invalid 判定';
  if(r.mode!=='pattern-environment-quality')return 'mode 不等于 pattern-environment-quality';
  if(!peFlags(r,[['canTrade',false],['verifiedLive',false],['statisticalAdvantageVerified',false]]))
   return 'canTrade/verifiedLive/statisticalAdvantageVerified 标志不符';
  if(!peFinite(r.schemaVersion))return 'schemaVersion 缺失或非有限';
  if(!definition)return 'definition 缺失或类型不符';
  if(typeof definition.version!=='string'||!definition.version.trim())return 'definition.version 缺失或类型不符';
  if(definition.declaredBeforeRun!==true)return 'definition.declaredBeforeRun 必须为 true';
  if(typeof definition.main!=='string'||!definition.main.trim()||
    typeof definition.sensitivity!=='string'||!definition.sensitivity.trim())
   return 'definition.main/sensitivity 缺失或类型不符';
  if(!Array.isArray(definition.horizons)||!definition.horizons.length||
    definition.horizons.some(h=>!peFinite(h)))return 'definition.horizons 缺失或非有限';
  if(!patterns||!environmentByDate||!mainCells||!sensitivityCells)
   return 'patterns/environmentByDate/cells.main/cells.sensitivity 缺失或类型不符';
  if(status==='invalid'){
   if(typeof r.reason!=='string'||!r.reason.trim())return 'invalid 分支原因缺失或类型不符';
   if(patterns.length||environmentByDate.length||mainCells.length||sensitivityCells.length)
    return 'invalid 分支的形态/逐日环境/单元格未保持空数组';
   return null;
  }
  if(!peFinite(r.formationRows)||!peFinite(r.indexPairs))return 'formationRows/indexPairs 缺失或非有限';
  if(!peDate(r.from)||!peDate(r.through))return 'from/through 缺失或格式不符';
  if(r.overlappingWindows!==true)return 'overlappingWindows 必须为 true';
  if(r.independentSamples!==null)return 'independentSamples 必须为 null（不生成独立样本量）';
  for(const [index,pattern] of patterns.entries()){
   const p=peObject(pattern),prefix='patterns['+index+']',counts=peObject(p?.counts);
   if(!p||typeof p.id!=='string'||!p.id.trim())return prefix+'.id 缺失或类型不符';
   if(!counts)return prefix+'.counts 缺失或类型不符';
   const bad=peFiniteFields(counts,['pass','fail','unknown']);
   if(bad.length)return peBadFields(prefix+'.counts',counts,['pass','fail','unknown'])+' 缺失或非有限';
  }
  for(const [index,day] of environmentByDate.entries()){
   const d=peObject(day),prefix='environmentByDate['+index+']';
   if(!d)return prefix+' 缺失或类型不符';
   if(!peDate(d.date))return prefix+'.date 缺失或格式不符';
   for(const key of ['main','sensitivity'])
    if(typeof d[key]!=='string'||!d[key].trim())return prefix+'.'+key+' 缺失或类型不符';
   if(!peFinite(d.mainPairsUsed))return prefix+'.mainPairsUsed 缺失或非有限';
   if(d.mainCumulativePct!==null&&!peFinite(d.mainCumulativePct))
    return prefix+'.mainCumulativePct 缺失或非有限';
  }
  return cellReason('cells.main',mainCells)||cellReason('cells.sensitivity',sensitivityCells);
 };
 const reason=validate();
 if(reason){
  add('p','投影状态 '+peUnknown+'｜形态、逐日环境与单元格证据 '+peUnknown+'｜未知/未评估；原因 '+peText(reason));
  return;
 }
 add('p','投影状态 '+peText(status)+'｜模式 '+peText(r.mode)+'｜定义版本 '+peText(definition.version)+
  '｜预先声明 '+String(definition.declaredBeforeRun)+
  '｜交易资格 否（canTrade:false）｜实盘核验 否（verifiedLive:false）'+
  '｜统计优势认证 否（statisticalAdvantageVerified:false）');
 if(status==='invalid'){
  add('p','原因 '+peText(r.reason)+'｜形态形成行、指数派生对、逐日环境与单元格证据：'+
   peUnknown+'（保留不可用原因，不补零）');
  add('p','主口径/敏感性单元格为空数组，不补零、不生成单元格描述');
  return;
 }
 add('p','主口径定义：'+peText(definition.main));
 add('p','敏感性定义：'+peText(definition.sensitivity)+'｜观察期限 '+definition.horizons.map(peNumber).join('、')+' 日');
 add('p','形态形成行 '+peNumber(r.formationRows)+'｜指数派生对 '+peNumber(r.indexPairs)+
  '｜样本 '+peText(r.from)+' → '+peText(r.through)+
  '｜形态数 '+peNumber(patterns.length)+'｜逐日环境数 '+peNumber(environmentByDate.length)+
  '｜重叠窗口 '+String(r.overlappingWindows)+'｜独立样本量 '+peUnknown);
 for(const pattern of patterns)
  add('p','形态 '+peText(pattern.id)+'｜状态计数：通过 '+peNumber(pattern.counts.pass)+
   '／未通过 '+peNumber(pattern.counts.fail)+'／未知 '+peNumber(pattern.counts.unknown));
 add('p','逐日环境投影（主口径 / 累计涨跌 / 敏感性，仅只读描述）：');
 for(const day of environmentByDate)
  add('p',peText(day.date)+'｜主口径 '+peText(day.main)+
   '｜累计涨跌 '+(day.mainCumulativePct===null?peUnknown:peNumber(day.mainCumulativePct)+'%')+
   '｜使用派生对 '+peNumber(day.mainPairsUsed)+'｜敏感性 '+peText(day.sensitivity));
 const cellGroup=(name,list)=>{
  const detail=document.createElement('details');detail.className='card';root.append(detail);
  const heading=document.createElement('summary');
  heading.textContent=name+'口径单元格 '+String(list.length)+' 格｜有形态行 '+
   String(list.filter(c=>c.formationRows>0).length)+' 格｜可用标签 '+
   String(list.filter(c=>c.n>0).length)+' 格｜未成熟 '+
   String(list.filter(c=>c.immature>0).length)+' 格（描述性，不认证统计优势）';
  detail.append(heading);
  const line=value=>{const p=document.createElement('p');p.textContent=value;detail.append(p);};
  for(const cell of list)line('形态 '+peText(cell.patternId)+'｜状态 '+peText(cell.state)+
   '｜环境 '+peText(cell.environment)+'｜期限 '+peNumber(cell.horizon)+' 日｜形态行 '+
   peNumber(cell.formationRows)+'｜可用标签 '+peNumber(cell.n)+'｜未成熟 '+
   peNumber(cell.immature)+'｜均值 '+(cell.meanPct===null?peUnknown:peNumber(cell.meanPct)+'%')+
   '｜中位数 '+(cell.medianPct===null?peUnknown:peNumber(cell.medianPct)+'%'));
 };
 cellGroup('主',mainCells);cellGroup('敏感性',sensitivityCells);
 add('p','单元格为重叠窗口下的描述性计数与均值/中位数投影，独立样本量为未知；不认证统计优势，不生成交易结论、晋级或通知入口，不改正式权重、风险门或命中规则。');
}

// Read-only display of the optional eight-core opportunity research receipt.
// A missing field, wrong flag/status/type, non-finite number or a decision
// instant outside the declared trade date keeps the whole section unknown
// with a checkable reason; no zero filling, no effect certification and no
// trading / notification / promotion entry.
const eoUnknown='未知';
const eoNumber=value=>typeof value==='number'&&Number.isFinite(value)?String(value):eoUnknown;
const eoPct=value=>typeof value==='number'&&Number.isFinite(value)?value+'%':eoUnknown;
const eoText=value=>typeof value==='string'&&value.trim()?value:eoUnknown;
const eoObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:null;
const eoFinite=value=>typeof value==='number'&&Number.isFinite(value);
const eoDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null;
const eoFiniteFields=(o,keys)=>keys.filter(key=>!eoFinite(o[key]));
const eoFlags=(o,pairs)=>pairs.every(([key,want])=>o[key]===want);
const eoBadFields=(prefix,o,keys)=>prefix+'.'+eoFiniteFields(o,keys).join('、'+prefix+'.');
const eoGateFlags=[['researchOnly',true],['verifiedLive',false],['effectVerified',false],
 ['canTrade',false],['canNotify',false],['canTrain',false],['weightsChanged',false],['autoPromotion',false]];
function renderEightCoreOpportunityReview(readout){
 const existing=el('eightCoreOpportunityReviewSummary');if(existing)existing.remove();
 if(!readout)return;
 const root=document.createElement('section');root.id='eightCoreOpportunityReviewSummary';root.className='card';
 el('completeSummary').after(root);
 const add=(tag,value)=>{
  const child=document.createElement(tag);child.textContent=String(value??'—');root.append(child);return child;
 };
 add('h3','八大核心机会研究 · 只读描述性回执');
 add('p','按收盘决策时点重放八大核心链路的研究证据；仅研究、不构成交易或通知依据；不认证效果或独立样本，不生成交易、通知或晋级入口。');
 const r=eoObject(readout),status=r?.status;
 const flagsLine='标志：'+eoGateFlags.map(([key,want])=>key+' '+String(want)).join('｜');
 const rows=Array.isArray(r?.rows)?r.rows:null;
 const coverage=eoObject(r?.coverage),lifecycle=eoObject(r?.lifecycle);
 const watchlist=Array.isArray(r?.watchlist)?r.watchlist:null;
 const comparison=eoObject(r?.dynamicComparison),replay=eoObject(r?.replay);
 const validate=()=>{
  if(!r)return '回执证据缺失或类型不符';
  if(status!=='research-only'&&status!=='unavailable')
   return '状态 '+eoText(status)+' 未按 research-only/unavailable 判定';
  if(!eoFlags(r,eoGateFlags))return 'weightsChanged/autoPromotion 标志不符';
  if(!rows)return 'rows 缺失或类型不符';
  if(status==='unavailable'){
   if(typeof r.reason!=='string'||!r.reason.trim())return 'unavailable 分支原因缺失或类型不符';
   if(rows.length)return 'unavailable 分支 rows 未保持空数组';
   for(const key of ['schemaVersion','asOf','tradeDate','source','provider','coverage','lifecycle','watchlist','dynamicComparison','replay'])
    if(r[key]!==undefined)return 'unavailable 分支不得携带 '+key+' 证据';
   return null;
  }
  if(r.schemaVersion!==1)return 'schemaVersion 缺失或不等于 1';
  if(!eoFinite(r.asOf))return 'asOf 缺失或非有限';
  if(!eoDate(r.tradeDate))return 'tradeDate 缺失或格式不符';
  if(r.asOf<Date.parse(r.tradeDate+'T15:00:00+08:00')||r.asOf>Date.parse(r.tradeDate+'T23:59:59+08:00'))
   return 'asOf 不属于 tradeDate 同日收盘决策时点';
  if(r.source!=='imported')return 'source 不等于 imported 导入研究';
  if(r.provider!==null&&(typeof r.provider!=='string'||!r.provider.trim()))return 'provider 缺失或类型不符';
  if(!coverage)return 'coverage 缺失或类型不符';
  const coverageKeys=['input','qualified','earlyEvaluated','sectorEvaluated','dynamicEvaluated'];
  if(eoFiniteFields(coverage,coverageKeys).length)
   return eoBadFields('coverage',coverage,coverageKeys)+' 缺失或非有限';
  if(!lifecycle||lifecycle.schemaVersion!==1||lifecycle.mode!=='research-only'||
    lifecycle.asOf!==r.asOf||!Array.isArray(lifecycle.states)||!eoObject(lifecycle.pools))
   return 'lifecycle 模式/时点/状态/池证据缺失或不符';
  if(!watchlist)return 'watchlist 缺失或类型不符';
  if(!comparison)return 'dynamicComparison 缺失或类型不符';
  if(comparison.status!=='unavailable'&&comparison.status!=='paired-ledger-description'&&
    comparison.status!=='insufficient-comparable-fills')
   return 'dynamicComparison 状态 '+eoText(comparison.status)+' 未按描述性/不可用判定';
  if(comparison.status==='unavailable'&&(typeof comparison.reason!=='string'||!comparison.reason.trim()))
   return 'dynamicComparison.unavailable 原因缺失或类型不符';
  if(!replay)return 'replay 缺失或类型不符';
  if(replay.status!=='descriptive-replay'&&replay.status!=='unavailable')
   return 'replay 状态 '+eoText(replay.status)+' 未按 descriptive-replay/unavailable 判定';
  if(replay.status==='unavailable'&&(typeof replay.reason!=='string'||!replay.reason.trim()))
   return 'replay.unavailable 原因缺失或类型不符';
  for(const [index,item] of rows.entries()){
   const row=eoObject(item),prefix='rows['+index+']';
   if(!row)return prefix+' 缺失或类型不符';
   if(typeof row.symbol!=='string'||!row.symbol.trim())return prefix+'.symbol 缺失或类型不符';
   if(eoFiniteFields(row,['originalScore']).length)
    return eoBadFields(prefix,row,['originalScore'])+' 缺失或非有限';
   if(typeof row.originalEligible!=='boolean')return prefix+'.originalEligible 缺失或类型不符';
   if(typeof row.inputStatus!=='string'||!row.inputStatus.trim())return prefix+'.inputStatus 缺失或类型不符';
   const strategy=eoObject(row.strategyResearch),early=eoObject(row.earlyResearch);
   const sector=eoObject(row.sectorRotationResearch),rationale=eoObject(row.rationale),life=eoObject(row.lifecycle);
   if(!strategy||typeof strategy.status!=='string'||!strategy.status.trim())
    return prefix+'.strategyResearch 缺失或状态类型不符';
   if(!sector||typeof sector.status!=='string'||!sector.status.trim())
    return prefix+'.sectorRotationResearch 缺失或状态类型不符';
   if(early){
    if(typeof early.status!=='string'||!early.status.trim())
     return prefix+'.earlyResearch.status 缺失或类型不符';
    const metrics=eoObject(early.metrics),keys=['distanceToResistancePct','dayReturnPct','fiveReturnPct','drawdownPct'];
    if(!metrics)return prefix+'.earlyResearch.metrics 缺失或类型不符';
    if(eoFiniteFields(metrics,keys).length)
     return eoBadFields(prefix+'.earlyResearch.metrics',metrics,keys)+' 缺失或非有限';
   }
   if(rationale){
    if(rationale.mode!=='research-only')return prefix+'.rationale.mode 不等于 research-only';
    const rules=rationale.selection?.rules;
    if(!Array.isArray(rules)||rules.some(x=>!eoObject(x)||typeof x.id!=='string'||!x.id.trim()))
     return prefix+'.rationale.selection.rules 缺失或类型不符';
   }
   if(life){
    if(typeof life.stage!=='string'||!life.stage.trim()||!eoDate(life.lastSeen)||
      !eoFinite(life.streak)||!eoFinite(life.misses)||typeof life.confirmed!=='boolean')
     return prefix+'.lifecycle 阶段/日期/计数/确认字段缺失或类型不符';
    if(!eoFinite(life.evaluatedAt)||life.evaluatedAt>r.asOf)
     return prefix+'.lifecycle.evaluatedAt 缺失、非有限或晚于回执 asOf';
   }
  }
  return null;
 };
 const reason=validate();
 if(reason){
  add('p','回执状态 '+eoUnknown+'｜逐行研究、覆盖、动态比较、早期回放与生命周期证据 '+eoUnknown+
   '｜未知/未评估；原因 '+eoText(reason));
  add('p','门不符一律未知 · 可核原因；不补零、不认证效果、不生成交易、通知或晋级入口。');
  return;
 }
 if(status==='unavailable'){
  add('p','回执状态 '+eoText(status)+'｜schemaVersion 未声明｜原因 '+eoText(r.reason));
  add('p','逐行研究、覆盖、动态比较、早期回放与生命周期证据：'+eoUnknown+
   '（保留不可用原因，不补零、不生成确定结论）');
  add('p','研究专用（researchOnly）：不可交易、不可通知、不可训练、不改正式权重、不自动晋级');
  add('p',flagsLine);
  return;
 }
 add('p','回执状态 '+eoText(status)+'｜schemaVersion '+eoNumber(r.schemaVersion)+'｜交易日 '+eoDate(r.tradeDate));
 add('p','决策时点(epoch ms) '+eoNumber(r.asOf)+'｜来源 '+eoText(r.source)+
  '｜提供方 '+(r.provider===null?eoUnknown:eoText(r.provider)));
 add('p',flagsLine);
 add('p','覆盖：输入 '+eoNumber(coverage.input)+'｜合格输入 '+eoNumber(coverage.qualified)+
  '｜早期机会已评 '+eoNumber(coverage.earlyEvaluated)+'｜板块轮动已评 '+eoNumber(coverage.sectorEvaluated)+
  '｜动态比较已评 '+eoNumber(coverage.dynamicEvaluated));
 add('p','逐行研究证据 '+String(rows.length)+' 行｜生命周期状态 '+String(lifecycle.states.length)+
  '｜研究观察池条目 '+String(watchlist.length)+'（描述性计数，不写晋级结论）');
 if(rows.length){
  const detail=document.createElement('details');detail.className='card';root.append(detail);
  const heading=document.createElement('summary');
  heading.textContent='逐行研究证据（只读描述，不认证独立样本）';detail.append(heading);
  const line=value=>{const p=document.createElement('p');p.textContent=value;detail.append(p);};
  for(const [index,row] of rows.entries()){
   const early=eoObject(row.earlyResearch),rationale=eoObject(row.rationale),life=eoObject(row.lifecycle);
   line('逐行 '+(index+1)+' · '+eoText(row.symbol)+'｜原始分 '+eoNumber(row.originalScore)+
    '｜原可交易资格 '+String(row.originalEligible)+'｜输入状态 '+eoText(row.inputStatus));
   line('策略研究 '+eoText(row.strategyResearch.status)+'｜早期机会 '+
    (early?eoText(early.status):eoUnknown)+'｜板块轮动 '+eoText(row.sectorRotationResearch.status));
   const metrics=eoObject(early?.metrics);
   if(metrics)line('早期观察指标：距压力 '+eoPct(metrics.distanceToResistancePct)+
    '｜当日收益 '+eoPct(metrics.dayReturnPct)+'｜5日收益 '+eoPct(metrics.fiveReturnPct)+
    '｜回撤 '+eoPct(metrics.drawdownPct));
   if(rationale){
    const rules=Array.isArray(rationale.selection?.rules)?rationale.selection.rules:[];
    line('解释模式 '+eoText(rationale.mode)+'｜命中研究规则 '+String(rules.length)+' 项｜'+
     (rules.map(x=>eoText(x.id)).join('、')||eoUnknown));
   }
   if(life)line('观察生命周期：阶段 '+eoText(life.stage)+'｜最近出现 '+eoText(life.lastSeen)+
    '｜连续命中 '+eoNumber(life.streak)+'｜漏观察 '+eoNumber(life.misses)+'｜确认 '+String(life.confirmed)+
    '｜评估时点(epoch ms) '+eoNumber(life.evaluatedAt));
  }
 }
 if(comparison.status==='unavailable')
  add('p','动态策略比较 '+eoText(comparison.status)+'｜原因 '+eoText(comparison.reason)+
   '｜逐单、逐笔与收益证据 '+eoUnknown+'（不补零、不认证增益）');
 else add('p','动态策略比较 '+eoText(comparison.status)+
  '｜固定/动态逐单、逐笔与收益证据仅为描述性账本对照，独立样本外增益 '+eoUnknown+
  '，不认证增益、不改正式权重');
 if(replay.status==='unavailable')
  add('p','早期机会回放 '+eoText(replay.status)+'｜原因 '+eoText(replay.reason)+
   '｜回放股票与期限证据 '+eoUnknown+'（不补零）');
 else add('p','早期机会回放 '+eoText(replay.status)+'｜回放股票 '+
  String(Array.isArray(replay.stocks)?replay.stocks.length:0)+
  '｜期限证据仅为描述性历史回放，不补零、不认证增益');
 add('p','不认证独立样本外优势；逐行证据、覆盖计数、动态比较、早期回放与生命周期均为描述性研究投影，'+
  '不改正式权重、风险门或命中规则，仅研究、不构成交易或通知依据。');
}

// Read-only display of finalEvaluation80.runEvidence80p (DTL 80.p). The
// original run-evidence traceability projection is produced by
// acceptance-ledger-validator.projectRunEvidenceTraceability and reaches this
// page through runCompleteWorkbench -> research-worker -> research-job ->
// /api/research/complete-run -> result.finalEvaluation80. Any missing field,
// extra key, wrong enum/flag, non-safe count, bad 64-hex fingerprint or
// arithmetic inconsistency collapses the whole section to unknown with a
// checkable reason: no zero fill, no "all traceable / accepted / tradable",
// no promotion, trading or notification conclusion. Only descriptive-only
// shows a bounded slice of the per-condition rows.
const rpUnknown='未知';
const rpText=value=>typeof value==='string'&&value.trim()?value:rpUnknown;
const rpObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:null;
const rpCount=value=>Number.isSafeInteger(value)&&value>=0;
const rpPositive=value=>Number.isSafeInteger(value)&&value>0;
const rpHex64=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const rpKeys=['schemaVersion','kind','originalConditions','status','denominator','completeness',
 'traceable','notTraceable','invalidEvidenceRows','undeclaredEvidence','rows',
 'acceptanceRegistered','autoModified','canTrade','limitations'];
const rpRowKeys=['conditionId','status','missing','runId','evidenceHash','scope','entryPoint','artifactVerified'];
const rpStatuses=['unknown-duplicate-evidence','unknown-not-supplied','not-traceable','traceable-descriptive'];
const rpCompleteness=['unknown-denominator-not-declared','all-declared-traceable-descriptive','incomplete'];
const rpLimitations=['可追溯投影不等于独立验收通过；本层核原件字节及运行身份绑定；来源真实性、真实执行及独立效果仍须原验收证据',
 '只有报告、无实际运行身份的条目恒not-traceable'];
const rpBound=20;
function renderRunEvidence80p(readout){
 const existing=el('runEvidence80pSummary');if(existing)existing.remove();
 if(!readout)return;
 const root=document.createElement('section');root.id='runEvidence80pSummary';root.className='card';
 el('completeSummary').after(root);
 const add=(tag,value)=>{
  const child=document.createElement(tag);child.textContent=String(value??'—');root.append(child);return child;
 };
 add('h3','80.p 逐条件运行证据可追溯性 · 只读投影');
 add('p','可追溯投影不等于独立验收通过；来源真实性、真实执行及独立效果仍须原验收证据；不补零、不认证验收或交易资格，不生成晋级、交易或通知结论。');
 const r=rpObject(readout),status=r?.status,rows=Array.isArray(r?.rows)?r.rows:null;
 const validate=()=>{
  if(!r)return '回执证据缺失或类型不符';
  const keys=Object.keys(r);
  if(keys.length!==rpKeys.length||rpKeys.some(k=>!keys.includes(k)))return '顶层键集合不符（缺键或多余键）';
  if(r.schemaVersion!==1)return 'schemaVersion 缺失或不等于 1';
  if(r.kind!=='dtl-run-evidence-traceability')return 'kind 不等于 dtl-run-evidence-traceability';
  if(!Array.isArray(r.originalConditions)||r.originalConditions.length!==1||
    r.originalConditions[0]!=='80.p')return 'originalConditions 不恰为 [80.p]';
  if(status!=='unknown'&&status!=='descriptive-only')return '状态 '+rpText(status)+' 未按 unknown/descriptive-only 判定';
  if(r.canTrade!==false||r.acceptanceRegistered!==false||r.autoModified!==false)
   return 'canTrade/acceptanceRegistered/autoModified 标志不符';
  if(r.denominator!==null&&!rpPositive(r.denominator))return 'denominator 非 null 或正整数';
  if(!rpCompleteness.includes(r.completeness))return 'completeness 非原三值枚举';
  if(!rpCount(r.traceable)||!rpCount(r.notTraceable)||!rpCount(r.invalidEvidenceRows))
   return 'traceable/notTraceable/invalidEvidenceRows 非负安全整数不符';
  if(!Array.isArray(r.undeclaredEvidence)||!r.undeclaredEvidence.every(x=>typeof x==='string'&&x.trim()))
   return 'undeclaredEvidence 字符串数组不符';
  if(!Array.isArray(r.limitations)||r.limitations.length!==rpLimitations.length||
    rpLimitations.some((x,i)=>r.limitations[i]!==x))return 'limitations 固定数组不符';
  if(!rows)return 'rows 缺失或类型不符';
  if(r.traceable+r.notTraceable!==rows.length)return '可追溯/未可追溯计数与逐行数不一致';
  if(r.denominator!==null&&r.denominator!==rows.length)return '声明分母与逐行数不一致';
  if(r.denominator===null&&r.completeness!=='unknown-denominator-not-declared')
   return '未声明分母但 completeness 非 unknown-denominator-not-declared';
  if(r.denominator!==null&&r.completeness==='unknown-denominator-not-declared')
   return '已声明分母但 completeness 为 unknown-denominator-not-declared';
  let traceable=0;
  for(const [index,item] of rows.entries()){
   const row=rpObject(item),prefix='rows['+index+']';
   if(!row)return prefix+' 缺失或类型不符';
   if(Object.keys(row).some(k=>!rpRowKeys.includes(k)))return prefix+' 存在多余键';
   if(typeof row.conditionId!=='string'||!row.conditionId.trim()||row.conditionId.length>400)
    return prefix+'.conditionId 缺失或类型不符';
   if(!rpStatuses.includes(row.status))return prefix+'.status 非原四值枚举';
   if(row.missing!==undefined&&(!Array.isArray(row.missing)||row.missing.some(x=>typeof x!=='string')))
    return prefix+'.missing 类型不符';
   if(row.status==='traceable-descriptive'){
    traceable++;
    if(typeof row.runId!=='string'||!row.runId.trim()||typeof row.scope!=='string'||!row.scope.trim()||
      typeof row.entryPoint!=='string'||!row.entryPoint.trim())
     return prefix+' runId/scope/entryPoint 缺失或类型不符';
    if(!rpHex64(row.evidenceHash))return prefix+'.evidenceHash 不是 64 位十六进制指纹';
    if(row.artifactVerified!==true)return prefix+'.artifactVerified 未核验或伪造';
   }else for(const key of ['runId','evidenceHash','scope','entryPoint','artifactVerified'])
    if(row[key]!==undefined)return prefix+'.'+key+' 非可追溯状态不得携带';
  }
  if(traceable!==r.traceable)return '可追溯计数与逐条状态不一致';
  if(status!==(traceable>0?'descriptive-only':'unknown'))return '状态与可追溯计数不一致';
  if(r.denominator!==null&&
    r.completeness!==(traceable===r.denominator?'all-declared-traceable-descriptive':'incomplete'))
   return 'completeness 与声明分母/可追溯计数不一致';
  return null;
 };
 const reason=validate();
 if(reason){
  add('p','80.p 运行证据状态 '+rpUnknown+'｜逐行可追溯证据 '+rpUnknown+'｜未知 · 可核原因：'+rpText(reason));
  add('p','门不符一律未知 · 未知不等于零或未通过；不补零、不认证验收或交易资格，不生成晋级、交易或通知入口。');
  return;
 }
 if(status==='unknown'){
  add('p','80.p 运行证据状态 unknown｜完整性 '+rpText(r.completeness)+
   '｜可核原因：本次未取得可核验运行证据原件，逐行状态未达 descriptive-only；不补零、不列逐行明细');
  add('p','不认证独立验收、来源真实性、真实执行或独立效果；不生成晋级、交易或通知结论。');
  return;
 }
 add('p','80.p 运行证据状态 '+rpText(status)+'｜kind '+rpText(r.kind)+
  '｜schemaVersion 1｜完整性 '+rpText(r.completeness)+'｜原条件 '+rpText(r.originalConditions.join('、')));
 add('p','声明分母 '+(r.denominator===null?rpUnknown:String(r.denominator))+
  '｜逐行数 '+String(rows.length)+'｜可追溯 '+String(r.traceable)+
  '｜未可追溯 '+String(r.notTraceable)+'｜无效证据行 '+String(r.invalidEvidenceRows)+
  '｜未申报证据 '+String(r.undeclaredEvidence.length));
 add('p','标志：canTrade false｜acceptanceRegistered false｜autoModified false｜交易资格 否｜验收登记 否｜自动修改 否');
 for(const limit of r.limitations)add('p',limit);
 const bounded=rows.slice(0,rpBound);
 const detail=document.createElement('details');detail.className='card';root.append(detail);
 const heading=document.createElement('summary');
 heading.textContent='逐条件运行证据 '+String(rows.length)+' 项｜有界展示前 '+String(bounded.length)+' 项（只读描述）';
 detail.append(heading);
 const line=value=>{const p=document.createElement('p');p.textContent=value;detail.append(p);};
 for(const [index,row] of bounded.entries())
  line('逐行 '+(index+1)+' · '+rpText(row.conditionId)+'｜状态 '+rpText(row.status)+
   '｜运行身份 '+(row.runId===undefined?rpUnknown:rpText(row.runId))+
   '｜证据指纹 '+(row.evidenceHash===undefined?rpUnknown:row.evidenceHash)+
   '｜范围 '+(row.scope===undefined?rpUnknown:rpText(row.scope))+
   '｜入口 '+(row.entryPoint===undefined?rpUnknown:rpText(row.entryPoint))+
   '｜原件核验 '+(row.artifactVerified===undefined?rpUnknown:String(row.artifactVerified))+
   '｜缺项 '+(Array.isArray(row.missing)?(row.missing.join('、')||'未列明'):'未列明'));
 if(rows.length>bounded.length)
  add('p','其余 '+String(rows.length-bounded.length)+' 项按有界展示省略；完整回执仍在原 JSON 输出中，省略不等于零或未通过。');
 add('p','逐行明细仅为描述性可追溯投影，不认证独立验收、来源真实性、真实执行或独立效果；不补零、不生成晋级、交易或通知入口。');
}

// Read-only display of result.costStress (offline cost-stress backtest). The
// original workbench result reaches this page through runCompleteWorkbench ->
// research-worker -> research-job -> /api/research/complete-run. Any missing
// field, extra key, wrong enum/flag, non-finite number, bad scenario key set,
// bad date shape, bad costStressPassed state or arithmetic inconsistency
// collapses the whole section to unknown with a checkable reason: no zero
// filling, no fictitious scenarios, no "passed" from unavailable, and no
// trading / notification / promotion conclusion. Only a complete legal
// observed structure shows the per-scenario table rows.
const csUnknown='未知';
const csText=value=>typeof value==='string'&&value.trim()?value:csUnknown;
const csObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:null;
const csNumber=value=>typeof value==='number'&&Number.isFinite(value)?String(value):csUnknown;
const csFinite=value=>typeof value==='number'&&Number.isFinite(value);
const csCount=value=>Number.isSafeInteger(value)&&value>=0;
const csDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null;
const csAnnotation='仅为当前留出样本在假设成本压力下的描述性重放，不等于真实交易成本、收益认证、策略准入或验收通过；未观察不等于正常；禁止缺失补零、禁止固定亏损承诺';
const csMethod='同一留出区间、策略与初始现金独立重放。收益含未平仓估值；胜率分母仅含平仓交易。';
const csKeys=['schemaVersion','mode','status','canTrade','verifiedLive','weightsChanged','autoModified',
 'readOnly','source','strategyId','startDate','endDate','method','scenarios','costStressPassed','scope','limitations'];
const csUnavailableKeys=['schemaVersion','mode','status','canTrade','verifiedLive','weightsChanged','reason'];
const csScenarioKeys=['name','feeBps','slippageBps','sellTaxBps','metrics','winners','losers','flat',
 'realizedNetPnl','openPositions','blockedSells','changeVsBasePctPoints'];
const csScenarioNames=['baseline','doubleFee','doubleSlip','combined'];
const csMetricKeys=['initialCash','finalEquity','returnPct','maxDrawdownPct','riskPauseDays','closedTrades','winRatePct'];
const csMetricFinite=['initialCash','finalEquity','returnPct','maxDrawdownPct','riskPauseDays','closedTrades'];
const csColumns=['场景','feeBps','slippageBps','sellTaxBps','realizedNetPnl','changeVsBasePctPoints',
 'winners','losers','flat','openPositions','blockedSells','metrics.returnPct','metrics.maxDrawdownPct',
 'metrics.winRatePct','metrics.closedTrades','metrics.initialCash','metrics.finalEquity','metrics.riskPauseDays'];
function renderCostStress(readout){
 const existing=el('costStressSummary');if(existing)existing.remove();
 if(!readout)return;
 const root=document.createElement('section');root.id='costStressSummary';root.className='card';
 el('completeSummary').after(root);
 const add=(tag,value)=>{
  const child=document.createElement(tag);child.textContent=String(value??'—');root.append(child);return child;
 };
 add('h3','交易成本压力回测 · 只读描述性重放');
 add('p',csAnnotation);
 const r=csObject(readout),status=r?.status;
 const scenarios=Array.isArray(r?.scenarios)?r.scenarios:null;
 const validate=()=>{
  if(!r)return '回执证据缺失或类型不符';
  if(r.schemaVersion!==1)return 'schemaVersion 缺失或不等于 1';
  if(r.mode!=='offline-cost-stress-backtest')return 'mode 不等于 offline-cost-stress-backtest';
  if(status!=='observed'&&status!=='unavailable')return '状态 '+csText(status)+' 未按 observed/unavailable 判定';
  if(r.canTrade!==false||r.verifiedLive!==false||r.weightsChanged!==false)
   return 'canTrade/verifiedLive/weightsChanged 标志不符';
  if(status==='unavailable'){
   const keys=Object.keys(r);
   if(keys.length!==csUnavailableKeys.length||csUnavailableKeys.some(k=>!keys.includes(k)))
    return 'unavailable 顶层键集合不符（缺键或多余键）';
   if(typeof r.reason!=='string'||!r.reason.trim())return 'unavailable 原因缺失或类型不符';
   return null;
  }
  const keys=Object.keys(r);
  if(keys.length!==csKeys.length||csKeys.some(k=>!keys.includes(k)))
   return 'observed 顶层键集合不符（缺键或多余键）';
  if(r.autoModified!==false)return 'autoModified 标志不符';
  if(r.readOnly!==true)return 'readOnly 标志不符';
  if(r.scope!=='offline-cost-stress-readonly')return 'scope 不等于 offline-cost-stress-readonly';
  if(r.source!=='imported'&&r.source!=='simulated')return 'source 非 imported/simulated 枚举';
  if(r.strategyId!==null&&(typeof r.strategyId!=='string'||!r.strategyId.trim()))
   return 'strategyId 缺失或类型不符';
  if(!csDate(r.startDate)||!csDate(r.endDate)||r.startDate>r.endDate)
   return 'startDate/endDate 缺失、格式不符或区间倒置';
  if(r.method!==csMethod)return 'method 不等于固定成本压力重放说明';
  if(!Array.isArray(r.limitations)||r.limitations.length!==1||r.limitations[0]!==csAnnotation)
   return 'limitations 固定只读标注不符';
  if(r.costStressPassed!==true&&r.costStressPassed!==false&&r.costStressPassed!==null)
   return 'costStressPassed 非 true/false/null 三态';
  if(!scenarios)return 'scenarios 缺失或类型不符';
  if(scenarios.length!==4)return 'scenarios 场景数不为 4';
  for(const [index,item] of scenarios.entries()){
   const s=csObject(item),prefix='scenarios['+index+']';
   if(!s)return prefix+' 缺失或类型不符';
   const sKeys=Object.keys(s);
   if(sKeys.length!==csScenarioKeys.length||csScenarioKeys.some(k=>!sKeys.includes(k)))
    return prefix+' 键集合不符（缺键或多余键）';
   if(s.name!==csScenarioNames[index])return prefix+'.name 不等于 '+csScenarioNames[index];
   for(const key of ['feeBps','slippageBps','sellTaxBps','realizedNetPnl','changeVsBasePctPoints'])
    if(!csFinite(s[key]))return prefix+'.'+key+' 缺失或非有限';
   for(const key of ['winners','losers','flat','openPositions','blockedSells'])
    if(!csCount(s[key]))return prefix+'.'+key+' 非负安全整数不符';
   const m=csObject(s.metrics);
   if(!m)return prefix+'.metrics 缺失或类型不符';
   const mKeys=Object.keys(m);
   if(csMetricKeys.some(k=>!mKeys.includes(k)))
    return prefix+'.metrics 可核字段 '+csMetricKeys.filter(k=>!mKeys.includes(k)).join('、')+' 缺失';
   for(const key of csMetricFinite)
    if(!csFinite(m[key]))return prefix+'.metrics.'+key+' 缺失或非有限';
   if(m.winRatePct!==null&&!csFinite(m.winRatePct))return prefix+'.metrics.winRatePct 缺失或非有限';
  }
  const baseline=scenarios[0].metrics.returnPct;
  for(const [index,s] of scenarios.entries())
   if(Math.abs(s.changeVsBasePctPoints-(s.metrics.returnPct-baseline))>0.0002)
    return 'scenarios['+index+'].changeVsBasePctPoints 与基准收益差不一致';
  const allPositive=scenarios.every(s=>s.realizedNetPnl>0);
  if(r.costStressPassed===true&&!allPositive)return 'costStressPassed true 与四场景 realizedNetPnl 不一致';
  if(r.costStressPassed===false&&allPositive)return 'costStressPassed false 与四场景 realizedNetPnl 不一致';
  return null;
 };
 const reason=validate();
 if(reason){
  add('p','成本压力回测状态 '+csUnknown+'｜四场景逐项明细 '+csUnknown+'｜未知 · 可核原因：'+csText(reason));
  add('p','门不符一律未知 · 未观察不等于正常；不补零、不列虚假场景、不把不可用写成通过，不生成交易、通知或晋级入口。');
  return;
 }
 if(status==='unavailable'){
  add('p','成本压力回测状态 unavailable｜schemaVersion 1｜模式 '+csText(r.mode)+'｜原因 '+csText(r.reason));
  add('p','四场景逐项明细、成本压力判定、来源与样本时点证据：'+csUnknown+
   '（保留不可用原因，不补零、不列虚假场景、不写成通过）');
  add('p','标志：canTrade false｜verifiedLive false｜weightsChanged false｜autoModified 未声明｜readOnly 未声明｜scope 未声明');
  return;
 }
 add('p','成本压力回测状态 observed｜schemaVersion 1｜模式 '+csText(r.mode)+'｜范围 '+csText(r.scope));
 add('p','标志：canTrade false｜verifiedLive false｜weightsChanged false｜autoModified false｜readOnly true｜scope offline-cost-stress-readonly');
 const dl=document.createElement('dl');root.append(dl);
 const item=(term,description)=>{
  const dt=document.createElement('dt');dt.textContent=term;
  const dd=document.createElement('dd');dd.textContent=description;dl.append(dt,dd);
 };
 item('来源 source',csText(r.source));
 item('策略 strategyId',r.strategyId===null?csUnknown:csText(r.strategyId));
 item('样本起点 startDate',csText(r.startDate));
 item('样本终点 endDate',csText(r.endDate));
 item('方法 method',csText(r.method));
 item('成本压力只读判定 costStressPassed',r.costStressPassed===null?
  '未知（不可核，不等于通过）':
  String(r.costStressPassed)+'（描述性只读判定，不等于策略准入或验收通过）');
 item('范围 scope',csText(r.scope));
 for(const limit of r.limitations)item('限制 limitations',csText(limit));
 add('p','四场景逐项明细（table 原样列示，不补零、不改写数值）：');
 const cells=s=>[
  csText(s.name),csNumber(s.feeBps),csNumber(s.slippageBps),csNumber(s.sellTaxBps),
  csNumber(s.realizedNetPnl),csNumber(s.changeVsBasePctPoints),
  csNumber(s.winners),csNumber(s.losers),csNumber(s.flat),
  csNumber(s.openPositions),csNumber(s.blockedSells),
  csNumber(s.metrics.returnPct),csNumber(s.metrics.maxDrawdownPct),
  s.metrics.winRatePct===null?csUnknown:csNumber(s.metrics.winRatePct),
  csNumber(s.metrics.closedTrades),csNumber(s.metrics.initialCash),
  csNumber(s.metrics.finalEquity),csNumber(s.metrics.riskPauseDays)];
 const table=document.createElement('table');root.append(table);
 const thead=document.createElement('thead'),headRow=document.createElement('tr');
 thead.append(headRow);table.append(thead);
 for(const label of csColumns){const th=document.createElement('th');th.textContent=label;headRow.append(th);}
 const tbody=document.createElement('tbody');table.append(tbody);
 for(const s of scenarios){
  const tr=document.createElement('tr');tbody.append(tr);
  for(const value of cells(s)){const td=document.createElement('td');td.textContent=value;tr.append(td);}
 }
 add('p','四场景 realizedNetPnl 均 >0 时只读判定为 true、任一 <=0 为 false、不可核为 未知；该判定仅为描述性重放，不等于真实交易成本、收益认证、策略准入或验收通过。');
 add('p','四场景逐项明细、来源/时点/方法与限制均为描述性只读投影；不补零、不列虚假场景、不改正式权重、风险门或命中规则，不生成交易、通知或晋级入口。');
}

async function run(action){
 buttons.forEach(id=>el(id).disabled=true);el('completeStatus').textContent='正在处理…';el('completeOutput').textContent='';el('completeSummary').replaceChildren();
 for(const id of ['historicalSelection','publicRuleAuditSummary','eightPointSummary','multiWindowValidationSummary','patternEnvironmentQualitySummary','costStressSummary']){const old=el(id);if(old)old.remove();}
 try{
  let input=action==='read'?{}:JSON.parse(el('payload').value),payload;
  if(action==='complete'){
    payload=input.history?input:{history:input};
    if(el('publicRuleAuditEnabled')?.checked===true)payload.validatePublicRules=true;
    if(el('linkedRulesAuditEnabled')?.checked===true){
      payload.validatePublicRules=true;
      if(payload.publicRuleAuditOptions!==undefined&&
        (!payload.publicRuleAuditOptions||typeof payload.publicRuleAuditOptions!=='object'||
         Array.isArray(payload.publicRuleAuditOptions)))throw Error('公开战法回测配置必须为对象');
      payload.publicRuleAuditOptions={...(payload.publicRuleAuditOptions||{}),includeLinkedRules:true};
    }
    if(el('qualityRulesAuditEnabled')?.checked===true){
      payload.validatePublicRules=true;
      if(payload.publicRuleAuditOptions!==undefined&&
        (!payload.publicRuleAuditOptions||typeof payload.publicRuleAuditOptions!=='object'||
         Array.isArray(payload.publicRuleAuditOptions)))throw Error('公开战法回测配置必须为对象');
      payload.publicRuleAuditOptions={...(payload.publicRuleAuditOptions||{}),includeQualityRules:true};
    }
  }else{
    payload={accountId:el('paperAccountId').value,action,...(action==='append'?{history:input.history||input,...(input.paperConfig?{config:input.paperConfig}:{})}:{})};
  }
  const token=el('token').value.trim();
  const response=await fetch('/api/research/'+(action==='complete'?'complete-run':'paper-account'),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload)});
  const data=await response.json();if(!data.ok)throw Error(data.error||data.msg||'权限不足或请求失败');
  const result=data.result||data,metrics=result.backtest?.metrics||result.report?.metrics;
  if(metrics)for(const [label,value] of [['期末资产',metrics.finalEquity],['研究收益率 (%)',metrics.returnPct],['最大回撤 (%)',metrics.maxDrawdownPct],['已平仓笔数',metrics.closedTrades]]){
   const card=document.createElement('article');card.className='card';const heading=document.createElement('div'),number=document.createElement('h3');heading.textContent=label;number.textContent=value??'—';card.append(heading,number);el('completeSummary').append(card);
  }
  if(action==='complete'){
    renderSelection(result.selectionEvidence);
    renderForwardAudit(result.publicRuleForwardAudit);
    renderEightPointFlow(result.eightPointFlow);
    renderMultiWindowValidation(result.multiWindowValidation);
    renderEightCoreOpportunityReview(result.eightCoreOpportunityReview);
    renderPatternEnvironmentQuality(result.patternEnvironmentQuality);
    renderRunEvidence80p(result.finalEvaluation80?.runEvidence80p);
    renderCostStress(result.costStress);
  }else {
    const old=el('historicalSelection');if(old)old.remove();
    const audit=el('publicRuleAuditSummary');if(audit)audit.remove();
    const integrated=el('eightPointSummary');if(integrated)integrated.remove();
    const multiWindow=el('multiWindowValidationSummary');if(multiWindow)multiWindow.remove();
    const runEvidence=el('runEvidence80pSummary');if(runEvidence)runEvidence.remove();
    const costStress=el('costStressSummary');if(costStress)costStress.remove();
  }
  el('completeOutput').textContent=JSON.stringify(result,null,2);
  el('completeStatus').textContent=action==='read'?'账户已恢复':action==='append'?(data.updated?'账户已保存':'历史未变化，无重复记账'):'研究完成；外部数据与实盘成交未验收';
 }catch(e){el('completeStatus').textContent='处理失败：'+e.message;}
 finally{buttons.forEach(id=>el(id).disabled=false);}
}
el('completeRun').addEventListener('click',()=>run('complete'));el('paperAppend').addEventListener('click',()=>run('append'));el('paperRead').addEventListener('click',()=>run('read'));
})();
