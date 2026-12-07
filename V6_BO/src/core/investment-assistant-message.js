'use strict';

// A bounded projection of existing evidence, never a new ranking engine or sender.
const {reviewRecommendationEvidence} = require('./recommendation-evidence-review');
const {fundsObservationView} = require('./quote-observation-view');
const SignalEvidence = require('./signal-evidence-chain');
const probabilityContract = require('./probability-contract');
const {createHash} = require('node:crypto');

const CENTERS = Object.freeze({
  market:'市场', sector:'板块与资金', stock:'智能个股', portfolio:'持仓与账户风险',
  research:'AI研究', operations:'系统运维与账户安全'
});
const MAX_STOCKS = 3;
const MAX_CANDIDATE_ROWS = 32;
const MAX_MESSAGE_CHARS = 1800;
const REPORT_TITLES = new Set(['盘前计划','集合竞价分析','午间总结','收盘复盘','明日投资预案','本周总结与下周观察']);
const validTime = value => Number.isSafeInteger(value) && value > 0 && value <= 253402271999999;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const clock = now => { if (!validTime(now)) throw Error('助理消息时钟无效'); return now; };
const short = (value, limit=240) => typeof value === 'string'
  ? [...value.slice(0,limit*2).trim()].slice(0,limit).join('') || null : null;
const number = value => finite(value) ? value : null;
const time = (value, now) => validTime(value) && value <= now ? value : null;
const lines = (...values) => [...new Set(values.flatMap(value => Array.isArray(value) ? value : [value])
  .slice(0,80).map(value=>short(value)).filter(Boolean))].slice(0,12);
const chinaDay = at => new Date(at+28800000).toISOString().slice(0,10);

function researchLink(value) {
  const text=short(value,500);
  if(!text || /[\u0000-\u0020\\]/.test(text) || text.startsWith('//')) return null;
  if(!text.startsWith('/') && !text.startsWith('#') && !text.startsWith('https://')) return null;
  try {
    const url=new URL(text,'https://fayo.invalid');
    const sensitiveKey=key=>/token|secret|password|sharecode|otp|authorization|api.?key|^key$/i.test(key);
    const fragmentQuery=url.hash.includes('?')?new URLSearchParams(url.hash.slice(url.hash.indexOf('?')+1)):null;
    if(url.protocol!=='https:' || url.username || url.password ||
      [...url.searchParams.keys()].some(sensitiveKey) || fragmentQuery&&[...fragmentQuery.keys()].some(sensitiveKey)) return null;
    return text;
  } catch { return null; }
}

function productionEvidence(row, now) {
  const evidence=record(row.signalEvidence);
  if(!Object.keys(evidence).length) return {status:'missing',evidence:null};
  try {
    if(SignalEvidence.validateProductionSignalEvidence(evidence).ok!==true ||
      evidence.code!==row.code || evidence.signalId!==row.signalId ||
      evidence.quote.price!==row.price || evidence.quote.quoteAt!==row.quoteAt ||
      evidence.quote.quoteSource!==row.quoteSource || evidence.quote.receivedAt!==row.receivedAt ||
      !validTime(evidence.triggerAt) || evidence.triggerAt>now ||
      (row.ts!==undefined && row.ts!==evidence.triggerAt)) return {status:'conflicting',evidence:null};
    // Rebuild the original envelope so a recomputed hash cannot turn its own
    // "partial" status or missing inputs into a stronger completeness claim.
    if(SignalEvidence.createProductionSignalEvidence(evidence).signalId!==evidence.signalId)
      return {status:'conflicting',evidence:null};
    return {status:evidence.status,evidence};
  } catch { return {status:'conflicting',evidence:null}; }
}

function conditionPassed(condition) {
  if(!condition || !finite(condition.value) || !finite(condition.threshold)) return false;
  const a=condition.value,b=condition.threshold;
  switch(condition.operator) {
    case '>': return a>b;
    case '>=': return a>=b;
    case '<': return a<b;
    case '<=': return a<=b;
    case '===': return a===b;
    case '!==': return a!==b;
    default: return false;
  }
}

function independentRiskRecorded(row, evidence, now) {
  const risk=record(row.riskReview);
  try {
    if(!evidence || SignalEvidence.validateSignalEvidence(risk).ok!==true) return false;
    const generated=Date.parse(risk.generatedAt),checked=Date.parse(risk.riskCheck?.checkedAt);
    return risk.symbol?.slice(0,6)===row.code && risk.signalDate===chinaDay(now) &&
      risk.source===row.quoteSource && short(risk.riskCheck.ruleSetVersion)!==null &&
      short(risk.feedGate.qualityFingerprint)!==null &&
      validTime(generated) && validTime(checked) && evidence.triggerAt<=checked &&
      checked<=generated && generated<=now &&
      risk.signal?.signalId===evidence.signalId && risk.signal?.price===row.price &&
      risk.signal?.quoteAt===row.quoteAt && risk.signal?.strategyVersion===evidence.strategyVersion;
  } catch { return false; }
}

function classifyWithReview(row, review, provenance, now) {
  const base={level:4,label:'四级 · 风险或证据不足',disposition:'no-opportunity',
    reasons:[],authorizesDelivery:false,canTrade:false};
  const suppliedRisk=record(row.riskReview);
  const veto=row.invalidated===true || row.riskBlocked===true || row.blocked===true ||
    ['blocked','rejected','fail','failed'].includes(suppliedRisk.status) ||
    ['blocked','fail','failed','rejected'].includes(suppliedRisk.riskCheck?.status);
  if(veto) return {...base,reasons:['原判断已失效或原风险审核明确阻止']};
  if(!/^\d{6}$/.test(row.code||'') || !review.canRecommend)
    return {...base,reasons:lines(review.reasons,'原始报价或必要数据未通过已有推荐证据审核')};
  if(provenance.status==='conflicting')
    return {...base,reasons:['封存信号与当前候选的身份、价格、来源或时点不一致']};
  const evidence=provenance.evidence;
  if(!evidence) return {...base,level:3,label:'三级 · 普通研究线索',disposition:'opt-in-summary',
    reasons:['原始报价可核对，完整策略触发与独立风险证据尚未提供']};
  const complete=evidence.status==='recorded' && evidence.missingReasons.length===0 &&
    evidence.recordKind==='trigger' && evidence.conditionCoverage?.status==='complete' &&
    evidence.conditionCoverage.missing?.length===0 && evidence.conditions.length>0 &&
    evidence.conditions.every(conditionPassed);
  if(complete && independentRiskRecorded(row,evidence,now))
    return {...base,level:1,label:'一级 · 可进入及时推送审核',disposition:'review-for-timely-push',
      reasons:['原封存关键条件全部成立，存在同信号、同原始报价的独立风险回执']};
  return {...base,level:2,label:'二级 · 等待条件或审核',disposition:'watchlist-summary',
    reasons:lines(complete?null:'原策略条件、输入或覆盖证据仍需补齐',
      independentRiskRecorded(row,evidence,now)?null:'尚无绑定本信号的有效独立风险回执')};
}

function classifyAssistantOpportunity(input, {now=Date.now()}={}) {
  clock(now);
  const row=record(input);
  const review=reviewRecommendationEvidence(row,{purpose:'intraday-recommendation',now});
  return classifyWithReview(row,review,productionEvidence(row,now),now);
}

function projectAssistantFunds(input,{now=Date.now()}={}) {
  clock(now);
  const row=record(input),funds=fundsObservationView(row,now);
  const documented=funds.reportedEstimateEligible===true;
  return {kind:documented?'source-reported-estimate':'unknown',
    label:documented?'供应商分类资金估算':'资金数据未知',value:documented?funds.value:null,
    currentValue:documented?funds.analysisValue:null,source:funds.source,sourceAt:funds.quoteAt,
    receivedAt:funds.receivedAt,unit:short(funds.unit,20),method:short(funds.mode,100),freshness:funds.freshness,
    missingReason:funds.analysisMissingReason,activity:{volume:number(row.volume),amount:number(row.amount),
      kind:'turnover-proxy',label:'成交量与成交额，不等同资金净流入'}};
}

function projectAssistantStock(input, {now=Date.now()}={}) {
  clock(now);
  const row=record(input),review=reviewRecommendationEvidence(row,{purpose:'intraday-recommendation',now});
  const provenance=productionEvidence(row,now),evidence=provenance.evidence;
  const funds=projectAssistantFunds(row,{now});
  const type=short(row.type,80);
  const target=probabilityContract.targetFor(type,row.eventTarget);
  const modelKind=typeof row.probKind==='string' ? row.probKind : probabilityContract.kind(type);
  const modelValue=finite(row.prob) ? row.prob : finite(row.score) ? row.score : null;
  const conditions=evidence?.conditions||[];
  const participation=lines(row.participationConditions,
    conditions.map(item=>item.label && item.value!==null && item.threshold!==null
      ? item.label+'：'+item.value+' '+item.operator+' '+item.threshold : null));
  const news=Array.isArray(row.newsPolicy)?row.newsPolicy:typeof row.newsPolicy==='string'?[row.newsPolicy]:[];
  const newsPolicy=news.slice(0,5).map(item=>typeof item==='string'?{title:short(item),source:null,sourceAt:null}
    : {title:short(item?.title),source:short(item?.source,100),sourceAt:time(item?.sourceAt,now)})
    .filter(item=>item.title);
  const opportunity=classifyWithReview(row,review,provenance,now);
  return {
    identity:{code:/^\d{6}$/.test(row.code||'')?row.code:null,name:short(row.name,80)},
    industrySector:{industry:short(row.industry,80),sector:short(row.sector,80),sectors:lines(row.sectors).slice(0,8)},
    quote:{price:finite(row.price)&&row.price>0?row.price:null,quoteAt:review.quote.quoteAt,
      receivedAt:review.quote.receivedAt,source:review.quote.quoteSource,status:review.quote.quoteStatus,
      missingReason:review.quote.missingReason},
    selectionReasons:lines(row.reason,row.why,row.reasons,evidence?.supportingReasons),
    strategyEvidence:{type,version:short(evidence?.strategyVersion||row.strategyVersion,120),
      signalId:evidence?.signalId||null,status:provenance.status,
      conditionCoverage:evidence?.conditionCoverage?.status||'unknown'},
    fundsActivity:funds,
    positionTrend:short(row.positionTrend||row.trendDescription),
    newsPolicy,
    marketEnvironment:short(row.marketEnvironment),
    risk:{level:short(row.riskLevel,80),description:short(typeof row.risk==='string'?row.risk:evidence?.risk?.text),
      independentReviewRecorded:independentRiskRecorded(row,evidence,now)},
    horizon:short(row.horizon||row.investmentHorizon,80),
    participationConditions:participation,
    invalidationConditions:lines(row.invalidWhen,row.invalidationConditions,evidence?.risk?.invalidWhen),
    opposingEvidence:lines(row.opposingReasons,row.opposingEvidence,evidence?.opposingReasons,
      review.contra.map(item=>item.message)),
    dataQuality:{status:review.decision,source:review.quote.quoteSource,
      quoteAt:review.quote.quoteAt,missing:review.missing.map(item=>item.message),
      evidenceLevel:provenance.status==='recorded'?'recorded-original-evidence':
        provenance.status==='partial'?'partial-original-evidence':'unknown',
      verifiedLive:false},
    researchLink:researchLink(row.researchLink),
    opportunity,
    // Existing contracts have no independent production calibration certificate.
    // Neither a caller's true flag nor historical frequency is such a certificate.
    probability:null,probabilityStatus:'unknown-until-independent-calibration',
    modelValue:{value:modelValue,kind:finite(row.score)&&!finite(row.prob)?'score':modelKind,
      target,calibrationCertified:false,label:'原研究值，非已校准概率'},
    authorizesDelivery:false,canTrade:false
  };
}

function candidateQuoteIdentity(row,view,now) {
  const source=typeof row.quoteSource==='string'?row.quoteSource.trim():null;
  const quote=view.quote,day=validTime(row.quoteAt)?chinaDay(row.quoteAt):null;
  const simulated=value=>typeof value==='string'&&/simulat|synthetic|fixture|mock|(?:^|[-_:/.\s])(?:test|demo)(?:$|[-_:/.\s])/i.test(value);
  if(typeof view.identity.code!=='string'||!finite(row.price)||row.price<=0||!source||source.length>100||
    source!==quote.source||!validTime(row.quoteAt)||!validTime(row.receivedAt)||
    row.quoteAt>row.receivedAt||row.receivedAt>now||['unknown','future','conflict'].includes(quote.status)||
    row.retracted===true||['conflict','conflicting'].includes(row.quoteStatus)||
    ['conflict','conflicting'].includes(row.evidenceStatus)||[source,row.mode,row.quoteMode].some(simulated)||
    row.sourceAt!=null&&row.sourceAt!==row.quoteAt||
    row.source!=null&&row.source!==row.quoteSource||
    [row.tradeDate,row.snapshotDay].some(value=>value!=null&&value!==day))return null;
  return JSON.stringify([view.identity.code,row.price,source,row.quoteAt,row.receivedAt,day]);
}

// Keep the original 32-row strategy/quote work budget. A lightweight identity
// scan records only omitted codes also present in that prefix (at most 32),
// so a later same-stock veto cannot vanish at an upstream slice. Distinct
// omitted stocks do not weaken an already complete displayed stock group.
function assistantCandidateScope(input,inherited) {
  const rows=Array.isArray(input)?input:[],validCode=code=>typeof code==='string'&&/^\d{6}$/.test(code);
  const prefixCodes=new Set(rows.slice(0,MAX_CANDIDATE_ROWS).map(row=>row?.code).filter(validCode));
  const omittedCodes=new Set();let omittedRows=Math.max(0,rows.length-MAX_CANDIDATE_ROWS),unknownCodes=false;
  if(inherited!==undefined){
    if(!inherited||typeof inherited!=='object'||Array.isArray(inherited)||
      Object.keys(inherited).some(key=>!['omittedRows','omittedCodes','unknownCodes'].includes(key))||
      !Number.isSafeInteger(inherited.omittedRows)||inherited.omittedRows<0||
      !Array.isArray(inherited.omittedCodes)||inherited.omittedCodes.length>MAX_CANDIDATE_ROWS||
      inherited.omittedCodes.length>inherited.omittedRows||
      new Set(inherited.omittedCodes).size!==inherited.omittedCodes.length||
      inherited.omittedCodes.some(code=>!validCode(code)||!prefixCodes.has(code))||
      typeof inherited.unknownCodes!=='boolean'||!inherited.omittedRows&&inherited.unknownCodes)
      throw Error('候选范围证据无效或与原候选冲突');
    omittedRows+=inherited.omittedRows;unknownCodes=inherited.unknownCodes;
    for(const code of inherited.omittedCodes)omittedCodes.add(code);
  }
  if(!Number.isSafeInteger(omittedRows))throw Error('候选范围数量无效');
  for(let index=MAX_CANDIDATE_ROWS;index<rows.length;index++){
    const code=rows[index]?.code;
    if(!validCode(code))unknownCodes=true;
    else if(prefixCodes.has(code))omittedCodes.add(code);
  }
  return Object.freeze({omittedRows,omittedCodes:Object.freeze([...omittedCodes]),unknownCodes});
}

// One display slot per stock, without constructing a new strategy or quote.
// Each original row is reviewed on its own before combining its presentation.
// A missing/conflicting quote or a veto stays visible even when it occurs after
// several positive duplicates; it cannot borrow another member's approval.
function groupAssistantCandidates(input,{now=Date.now(),candidateScope}={}) {
  clock(now);
  const scope=assistantCandidateScope(input,candidateScope);
  const groups=[],byCode=new Map();
  for(const original of (Array.isArray(input)?input:[]).slice(0,MAX_CANDIDATE_ROWS)){
    const row=record(original),view=projectAssistantStock(row,{now});
    let group=view.identity.code?byCode.get(view.identity.code):null;
    if(!group){group={rows:[],views:[],keys:[]};groups.push(group);if(view.identity.code)byCode.set(view.identity.code,group);}
    group.rows.push(row);group.views.push(view);group.keys.push(candidateQuoteIdentity(row,view,now));
  }
  return groups.map(group=>{
    const {rows,views,keys}=group,first=views[0];
    const strategySignals=[...new Map(views.map(view=>[JSON.stringify(view),view])).values()];
    const incomplete=keys.some(key=>key===null),conflict=!incomplete&&new Set(keys).size>1;
    const scopeIncomplete=scope.unknownCodes||scope.omittedCodes.includes(first.identity.code);
    const status=scopeIncomplete?'scope-incomplete':incomplete?'quote-incomplete':conflict?'quote-conflict':rows.length===1?'single':'merged';
    const sameQuote=!incomplete&&!conflict;
    const blocker=lines(scopeIncomplete?'候选范围仍有未检查的同股记录或未知股票归属，不能确认完整策略和风险结果。':null,
      incomplete?'同股候选缺少一致的原始报价绑定，不能拼接策略或审核证据。':null,
      conflict?'同股候选的价格、来源或原始时点不同，保留原记录等待核对。':null).join(' ')||null;
    // The most restrictive original result governs a combined observation.
    // Counting repeated inputs never improves a score, probability or tier.
    const restrictive=views.reduce((prior,view)=>view.opportunity.level>prior.opportunity.level?view:prior,first);
    const opportunity=blocker?{...restrictive.opportunity,level:4,label:'四级 · 风险或证据不足',
      disposition:'no-opportunity',reasons:lines(blocker,views.flatMap(view=>view.opportunity.reasons))}:
      {...restrictive.opportunity,reasons:lines(restrictive.opportunity.reasons,views.flatMap(view=>view.opportunity.reasons))};
    const sameModel=views.every(view=>JSON.stringify(view.modelValue)===JSON.stringify(first.modelValue));
    const modelValue=sameModel?first.modelValue:{value:null,kind:'multiple-original-research-values',
      target:views.every(view=>view.modelValue.target===first.modelValue.target)?first.modelValue.target:null,
      calibrationCertified:false,label:'各原策略研究值分别保留，不合成新评分'};
    const view=rows.length===1&&!blocker?first:{...first,
      quote:sameQuote?first.quote:{price:null,quoteAt:null,receivedAt:null,source:null,
        status:conflict?'conflict':'unknown',missingReason:status},
      selectionReasons:sameQuote?lines(views.flatMap(view=>view.selectionReasons)):[],
      participationConditions:sameQuote&&!scopeIncomplete?lines(views.flatMap(view=>view.participationConditions)):[],
      invalidationConditions:lines(views.flatMap(view=>view.invalidationConditions)),
      opposingEvidence:lines(blocker,restrictive.opposingEvidence,views.flatMap(view=>view.opposingEvidence)),
      risk:{...restrictive.risk,description:lines(blocker,restrictive.risk.description,views.map(view=>view.risk.description)).join('；')||null,
        independentReviewRecorded:sameQuote&&opportunity.level!==4&&views.every(view=>view.risk.independentReviewRecorded)},
      dataQuality:{...restrictive.dataQuality,status:!sameQuote?'contra':scopeIncomplete?'missing':restrictive.dataQuality.status,
        source:!sameQuote?null:restrictive.dataQuality.source,quoteAt:!sameQuote?null:restrictive.dataQuality.quoteAt,
        missing:lines(blocker,views.flatMap(view=>view.dataQuality.missing))},opportunity,modelValue};
    return {rows,view:{...view,candidateMerge:{status,sourceRows:rows.length,
      scopeComplete:!scopeIncomplete,
      distinctSignalIds:new Set(views.map(view=>view.strategyEvidence.signalId).filter(Boolean)).size},strategySignals}};
  });
}

function formatTime(at) {
  return validTime(at)?new Date(at+28800000).toISOString().slice(0,19).replace('T',' ')+' 北京时间':'未知';
}
function clipped(value, max) {
  const chars=[...value];
  return chars.length>max?chars.slice(0,Math.max(0,max-1)).join('')+'…':value;
}
function clippedLines(value,max) {
  const all=value.split('\n'),kept=[];
  let used=0;
  for(const line of all) {
    const size=[...line].length+(kept.length?1:0);
    if(used+size>max) break;
    kept.push(line);used+=size;
  }
  if(kept.length===all.length)return kept.join('\n');
  // A partial headline must not acquire the full source's symbol tags.
  if(!kept.length)return '依据较长，完整内容尚未在本条展开。';
  return kept.join('\n')+(used+2<=max?'\n…':'');
}

// Signal Field is a text-only layout, not a sender or card transport.
function renderSignalBriefText(heading,sections,footer,{maxChars,sourceAt,judgedAt,sourceKnown=false,now}){
  // These four original sections are also used by source-reference selection.
  // Keep them byte-for-byte. Decoration is optional, never a reason to truncate evidence.
  const body='\n\n结论：'+sections.conclusion+'\n\n依据：'+sections.basis+
    '\n\n条件：'+sections.conditions+'\n\n风险：'+sections.risks+footer;
  const source=time(sourceAt,now),judged=time(judgedAt,now);
  const timing=sourceKnown===true&&source!==null&&judged!==null&&source<=judged?
    '\n原资料时点：'+formatTime(source)+'\n原判断时点：'+formatTime(judged):
    '\n原始时点：待核验';
  const identity='\nSIGNAL FIELD / 信号简报';
  const compact='\n信号简报';
  const divider='\n──────────';
  const options=[identity+timing+divider,compact+timing,identity+divider,compact,''];
  for(const header of options){
    const text=heading+header+body;
    if([...text].length<=maxChars)return text;
  }
  // Never silently cut a risk or source line. An invalid caller budget fails closed.
  throw Error('原消息超过长度预算');
}

function buildAssistantMessage(input, {now=Date.now(),maxChars=MAX_MESSAGE_CHARS}={}) {
  clock(now);
  const event=record(input);
  if(!Object.hasOwn(CENTERS,event.center)) throw Error('未知推送中心');
  if(!Number.isSafeInteger(maxChars)||maxChars<400||maxChars>MAX_MESSAGE_CHARS)
    throw Error('助理消息长度预算无效');
  if(event.reportTitle!=null&&!REPORT_TITLES.has(event.reportTitle))throw Error('助理报告标题无效');
  const reportTitle=event.reportTitle??null;
  const sourceRows=Array.isArray(event.stocks)?event.stocks:[];
  const candidateScope=assistantCandidateScope(sourceRows,event.candidateScope);
  // Preserve the first occurrence order from the existing ranked producer.
  // The stock budget is applied after grouping; conflicts are never blended.
  const groups=groupAssistantCandidates(sourceRows.slice(0,MAX_CANDIDATE_ROWS),{now,candidateScope});
  const stocks=groups.slice(0,MAX_STOCKS).map(group=>group.view);
  const stockConclusion=stocks.map(stock=>(stock.identity.name||'未知名称')+'（'+(stock.identity.code||'未知代码')+'） · '+
    stock.opportunity.label+'；原价 '+(stock.quote.price===null?'未知':stock.quote.price)+'，报价 '+formatTime(stock.quote.quoteAt));
  const basis=lines(event.basis,stocks.flatMap(stock=>stock.selectionReasons));
  const conditions=lines(event.conditions,stocks.flatMap(stock=>stock.participationConditions));
  const risks=lines(event.risks,stocks.flatMap(stock=>lines(stock.risk.description,
    stock.invalidationConditions,stock.opposingEvidence)),
    '信息不构成盈利保证；仍须通过原权限、时效与独立风险审核。');
  const sections={
    conclusion:lines(event.conclusion,stockConclusion).join('\n')||'当前证据不足，等待核实。',
    basis:basis.join('\n')||'依据未知，尚未取得可核对证据。',
    conditions:conditions.join('\n')||'参与条件未知，等待原策略及风险审核。',
    risks:risks.join('\n')
  };
  const link=researchLink(event.researchLink);
  const heading='绯曜 FAYO · '+CENTERS[event.center]+(reportTitle?' · '+reportTitle:'');
  const footer=link?'\n详情：'+clipped(link,180):'';
  const budget=Math.floor((maxChars-[...heading+footer].length-28)/4);
  const renderedSections={conclusion:clipped(sections.conclusion,budget),basis:clippedLines(sections.basis,budget),
    conditions:clipped(sections.conditions,budget),risks:clipped(sections.risks,budget)};
  const judgedAt=time(event.judgedAt,now),sourceAt=time(event.sourceAt,now);
  // Layout is created before the original content fingerprint and delivery review.
  const text=renderSignalBriefText(heading,renderedSections,footer,{maxChars,sourceAt,judgedAt,sourceKnown:!!short(event.source),now});
  const result={schemaVersion:1,center:event.center,kind:short(event.kind,80),
    eventId:short(event.eventId,160),judgedAt,source:short(event.source,160),sourceAt,
    evidenceStatus:judgedAt!==null&&sourceAt!==null&&sourceAt<=judgedAt&&short(event.source)&&basis.length?'documented':'unknown',
    stocks,omittedStocks:Math.max(0,groups.length-stocks.length),
    unprocessedCandidateRows:candidateScope.omittedRows,sections,renderedSections,reportTitle,text,
    researchLink:link,authorizesDelivery:false,canTrade:false};
  result.contentFingerprint=createHash('sha256').update(JSON.stringify(result)).digest('hex');
  return result;
}

module.exports={CENTERS,MAX_STOCKS,MAX_MESSAGE_CHARS,buildAssistantMessage,renderSignalBriefText,projectAssistantStock,
  assistantCandidateScope,groupAssistantCandidates,classifyAssistantOpportunity,projectAssistantFunds};
