'use strict';
// Purpose-specific review of this exact row. No code lookup, IO, or permissions are granted here.
const {quoteUseEligibility,quoteSourceAllowsUse,quoteSnapshotFields,quoteMeasureFields}=require('./quote-observation-view');
const PURPOSES=new Set(['intraday-recommendation','dated-observation','fact-broadcast']);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const time=value=>Number.isSafeInteger(value)&&value>0&&value<=8e15;
const text=value=>typeof value==='string'?value.trim().slice(0,500):'';
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const simulated=value=>/simulat|synthetic|mock|模拟/i.test(text(value))||
 /(?:^|[-_.:/\s])(?:fixture|test|testing|backtest|backtesting|demo)(?:$|[-_.:/\s])/i.test(text(value));
const conflicting=value=>value?.sourceConflict===true||value?.conflict===true||
 value?.evidenceStatus==='conflict'||value?.quoteStatus==='conflict';
const activeFlag=value=>value===true||value===1||(typeof value==='string'&&!!text(value)&&!/^(false|none|normal|no|0|无|正常|否)$/i.test(text(value)));

// Dated evidence has its own clock. A disabled live use does not reject
// historical research, but an invalid source cannot become observable by
// being copied to a row with canTrade:false and canNotify:false.
const {researchReceiptLayers,sameResearchBatch}=require('./market-research-context');
const {researchInstant}=require('./observed-market-timing');
const availability=['knownAt','firstKnownAt','availableAt','recordedAt','publishedAt','capturedAt','revisedAt',
 'firstObservedAt','receivedAt','retrievedAt','observedAt','asOf','quoteAt','vendorQuoteAt','quoteTimestamp','quoteAvailableAt'];
const revoked=['retracted','revoked','withdrawn','invalidated','superseded','expired','partial'];
const revokedAt=['retractedAt','revokedAt','withdrawnAt','invalidatedAt','supersededAt','expiredAt',
 'quoteRetractedAt','quoteRevokedAt','quoteWithdrawnAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'];
const invalidLabel=/^(?:withdrawn|retracted|invalidated|superseded|revoked|expired|conflict(?:ing)?|invalid|unavailable|failed|incomplete|partial|missing)$/i;
function datedSourceIssue(row,evidence,now){
 const code=row?.code??row?.symbol??evidence?.code??evidence?.symbol;
 const sourceDay=evidence?.tradeDate,compact=typeof sourceDay==='string'?sourceDay.replaceAll('-',''):null;
 if(!sameResearchBatch(row,evidence))return 'CONFLICTING_RESEARCH_EVIDENCE';
 for(const origin of [row,evidence])for(const part of researchReceiptLayers(origin)){
  if(!part||typeof part!=='object')continue;
  if(Array.isArray(part)||revoked.some(key=>activeFlag(part[key]))||revokedAt.some(key=>part[key]!=null)||
     part.complete===false||part.valid===false||part.currentSourceConfirmed===false||
     ['status','state','evidenceStatus','feedStatus','quoteStatus'].some(key=>invalidLabel.test(text(part[key]))))
   return 'INVALIDATED_RESEARCH_EVIDENCE';
  if(['code','symbol'].some(key=>part[key]!=null&&part[key]!==code))return 'MISMATCHED_RESEARCH_SECURITY';
  if(['tradeDate','sourceTradeDate'].some(key=>part[key]!=null&&part[key]!==sourceDay&&part[key]!==compact))return 'CONFLICTING_RESEARCH_DATE';
  if(conflicting(part)||part.quoteConflict===true||part.quoteSourceConflict===true||
     part!==origin&&part.quoteSource!=null&&origin.quoteSource!=null&&part.quoteSource!==origin.quoteSource||
     origin.quoteAt!=null&&['quoteAt','quoteTimestamp','vendorQuoteAt'].some(k=>part[k]!=null&&part[k]!==origin.quoteAt))
   return 'CONFLICTING_RESEARCH_EVIDENCE';
  if(['mock','isMock','fixture','synthetic','isSimulated','simulated','testSample'].some(key=>activeFlag(part[key]))||
     [part.mode,part.quoteMode,part.quoteSource].some(simulated))return 'SIMULATED_RESEARCH_EVIDENCE';
  for(const key of availability)if(part[key]!=null){
   const at=researchInstant(part[key]);
   if(at==null||at>now)return 'INVALID_RESEARCH_AVAILABILITY';
  }
  if(part.firstKnownAt!=null&&part.knownAt!=null&&researchInstant(part.firstKnownAt)>researchInstant(part.knownAt)||
     part.quoteAt!=null&&part.receivedAt!=null&&researchInstant(part.quoteAt)>researchInstant(part.receivedAt))
    return 'INVALID_RESEARCH_AVAILABILITY';
  for(const key of ['validUntil','expiresAt'])if(part[key]!=null){
   const end=researchInstant(part[key]);
   if(end==null||end<=now)return 'EXPIRED_RESEARCH_EVIDENCE';
  }
 }
 return null;
}
// A ranked daily board is one publication. Filtering a revoked constituent
// out of that list cannot prove the remaining order or an actual zero.
function readDailyPublication(state,key,now=Date.now(),historical=false){
 const basis=state[key+'Basis']??null,publication=basis?.publication;
 const items=state[key]??[],at=publication?.scannedAt??now;
 const cutoff=historical?at:now;
 const valid=(row,evidence)=>{
  if(datedSourceIssue(row,evidence,at))return false;
  if(cutoff===at)return true;
  for(const source of [row,evidence])for(const part of researchReceiptLayers(source)){
   for(const name of ['validUntil','expiresAt'])if(part?.[name]!=null&&researchInstant(part[name])<=cutoff)return false;
  }
  return true;
 };
 if(!Number.isSafeInteger(at)||at<=0||at>now||!Array.isArray(items)||
    !valid(basis,publication)||!items.every(r=>r&&valid(r,r.researchEvidence??{tradeDate:r.tradeDate})))
  return {ok:false,status:'unavailable',items:[],count:null,basis,error:'日线扫描原件已失效，请重新读取。'};
 return {ok:true,items,basis};
}
// A daily observation depends on the series as well as the individual bar.
// Its research clock is the original receipt, never the time of this replay.
function projectResearchSnapshot(snapshot,bar,tradeDate,now){
  const code=snapshot?.code??snapshot?.symbol??bar?.code??bar?.symbol;
  const evidence={tradeDate,source:snapshot?.src||snapshot?.source||null,receivedAt:snapshot?.receivedAt??null,
    ...(code!=null?{code}:{})};
  const cutoff=Number.isSafeInteger(evidence.receivedAt)?Math.min(evidence.receivedAt,now):now;
  const original=projectResearchEvidence(snapshot,evidence,cutoff);
  return projectResearchEvidence(bar,original,cutoff);
}
function projectResearchEvidence(row,evidence,now){
 if(!evidence||typeof evidence!=='object'||Array.isArray(evidence))return null;
 if(datedSourceIssue(row,evidence,now))return {...evidence,evidenceStatus:'invalidated'};
 // Retain the earliest declared deadline when leaving the original pool.
 let until=Infinity;
 for(const source of [row,evidence])for(const part of researchReceiptLayers(source)){
  for(const key of ['validUntil','expiresAt'])if(part?.[key]!=null)until=Math.min(until,researchInstant(part[key]));
 }
 return Number.isFinite(until)?{...evidence,validUntil:until}:evidence;
}

// Copy provenance alongside the originating price. It never manufactures a source,
// timestamp, notification permission, or canTrade:true for a scored candidate.
function reviewQuoteSnapshotFields(row,now=Date.now()){
 const input=row&&typeof row==='object'?row:{};
 const copied={...quoteSnapshotFields(input),...quoteMeasureFields(input)};
  for(const field of ['mode','simulated','imported','fixture','mock','synthetic','readOnlyBackup','tradable','suspended','halt','riskWarning','isST','selectionEvidenceStatus','limitUpCount','streakCont','boardRiskEvidence','retracted','revoked','withdrawn','invalidated','superseded','expired','retractedAt','revokedAt','withdrawnAt','invalidatedAt','supersededAt','expiresAt','validUntil','kind','evidenceType','status','knownAt','availableAt','recordedAt']){
  if(Object.hasOwn(input,field))copied[field]=input[field];
 }
 const fields=require('./candidate-entry-receipt').screeningFields(input,now);
 // This exception applies only to the normalized instant-timeout marker.
 if(fields.baseAnalysisAllowed===true&&copied.evidenceStatus==='invalidated')delete copied.evidenceStatus;
 return {...copied,...fields};
}

function reviewRecommendationEvidence(row,{purpose,now=Date.now(),boardRisk}={}){
 if(!time(now))throw Error('推荐证据审核时钟无效');
 const input=row&&typeof row==='object'?row:{};
 // Resolve the real module unconditionally: a missing dependency must fail visibly.
 const quote=quoteUseEligibility(input,now),support=[],contra=[],missing=[];
 const add=(list,code,message,fields)=>{if(!list.some(item=>item.code===code))list.push({code,message,...(fields?{fields}:{})});};
 const addSupport=(...args)=>add(support,...args),addContra=(...args)=>add(contra,...args),addMissing=(...args)=>add(missing,...args);
 let canRecommend=false,canObserve=false,canBroadcast=false;
 const attachedQuote=()=>{
  if(quote.canNotify===true)addSupport('ATTACHED_QUOTE_USE_ELIGIBLE','附带报价通过同一原始行的通知用途校验。',{quoteAt:quote.quoteAt,source:quote.quoteSource});
  else addMissing('ATTACHED_QUOTE_UNAVAILABLE','附带报价不具备即时推荐资格，保留其缺失或不可用原因。',{reason:quote.missingReason||'notification-permission-unknown',quoteAt:quote.quoteAt,source:quote.quoteSource});
 };
 // These declarations belong to the evidence under review. An unrelated
 // revoked quote must not erase an independently attributed issuer fact.
 const reviewState=(evidence,label)=>{
  let usable=true;
  const reject=(code,message)=>{usable=false;addContra(code,message);};
  if(['retracted','revoked','withdrawn','invalidated','superseded','expired'].some(key=>activeFlag(evidence[key]))||
    ['retracted','revoked','withdrawn','invalidated','superseded','expired'].includes(evidence.status)||
    ['retracted','revoked','withdrawn','invalidated','superseded'].includes(evidence.kind))
   reject('INVALIDATED_'+label+'_EVIDENCE','原始证据已明确撤回、失效或被替代。');
  if(evidence.kind==='model-generated'||evidence.evidenceType==='model-generated')
   reject('GENERATED_'+label+'_EVIDENCE','模型生成内容不能作为独立事实证据。');
  for(const field of ['knownAt','availableAt','recordedAt']){
   if(evidence[field]==null)continue;
   if(!time(evidence[field])||evidence[field]>now)
    reject('INVALID_'+label+'_AVAILABILITY','证据可知或入档时点无效或晚于本次审核。');
  }
  for(const field of ['expiresAt','validUntil']){
   if(evidence[field]==null)continue;
   if(!time(evidence[field])||evidence[field]<=now)
    reject('EXPIRED_'+label+'_EVIDENCE','证据声明的使用期限已到或格式无效。');
  }
  for(const field of ['retractedAt','revokedAt','withdrawnAt','invalidatedAt','supersededAt']){
   if(evidence[field]!=null)
    reject('INVALIDATED_'+label+'_EVIDENCE','证据附有撤回或替代声明，需要重新核对有效版本。');
  }
  return usable;
 };
 const checkDatedEvidence=(evidence,timeField,label)=>{
  if(!evidence||typeof evidence!=='object'||Array.isArray(evidence)){addMissing('MISSING_'+label+'_EVIDENCE','缺少此用途的原始日期和来源证据。');return false;}
  const source=text(evidence.source),date=evidence.tradeDate,at=evidence[timeField];
  const issue=label==='RESEARCH'?datedSourceIssue(input,evidence,now):null;
  if(issue)addContra(issue,'原始研究记录的证券、来源或可见时点不一致，或证据已失效。');
  const stateValid=reviewState(evidence,label)&&(label!=='RESEARCH'||reviewState(input,label))&&!issue;
  const outer=['code','symbol'].filter(k=>input[k]!=null).map(k=>input[k]);
  const inner=['code','symbol'].filter(k=>evidence[k]!=null).map(k=>evidence[k]);
  const identityValid=!inner.length||inner.every(id=>typeof id==='string'&&/^\d{6}$/.test(id))&&
   new Set(inner).size===1&&outer.every(id=>id===inner[0]);
  if(!identityValid)addContra('MISMATCHED_'+label+'_SECURITY','证据声明的证券与此条消息的证券不一致。');
  if(!source)addMissing('MISSING_'+label+'_SOURCE','缺少此用途证据的来源。');
  // A preferred mode alias cannot hide another explicit simulation marker.
  // A fact's own evidence is independent of its optional attached quote.
  const isSimulated=[source,evidence.mode,evidence.quoteMode].some(simulated)||evidence.simulated===true||input.simulated===true||
    ['fixture','mock','synthetic'].some(field=>evidence[field]===true||input[field]===true)||
    (label==='RESEARCH'&&[input.quoteSource,input.quoteMode,input.mode].some(simulated));
  const hasConflict=conflicting(evidence)||(label==='RESEARCH'&&conflicting(input));
  if(isSimulated)addContra('SIMULATED_'+label+'_EVIDENCE','模拟来源不能作为真实观察或事实播报依据。');
  if(hasConflict)addContra('CONFLICTING_'+label+'_EVIDENCE','同一用途的原始证据存在明确冲突，须核对后使用。');
  if(!validDate(date))addMissing('INVALID_'+label+'_DATE','缺少合法的 YYYY-MM-DD 证据日期。');
  else if(date>day(now))addContra('FUTURE_'+label+'_DATE','证据日期晚于当前北京时间日期。',{tradeDate:date});
  if(!time(at))addMissing('MISSING_'+label+'_TIME','缺少合法的证据接收或观察时点。');
  else if(at>now)addContra('FUTURE_'+label+'_TIME','证据接收或观察时点晚于当前时点。',{[timeField]:at});
  else if(validDate(date)&&date>day(at))addContra('MISORDERED_'+label+'_TIME','证据日期晚于其接收或观察时点，因果顺序无效。',{tradeDate:date,[timeField]:at});
  return stateValid&&identityValid&&!!source&&validDate(date)&&date<=day(now)&&time(at)&&at<=now&&date<=day(at)&&!isSimulated&&!hasConflict;
 };

 if(!PURPOSES.has(purpose))addMissing('UNKNOWN_PURPOSE','必须明确即时推荐、带日期观察或事实播报用途。');
 else if(purpose==='intraday-recommendation'){
  boardRisk=boardRisk||require('./recommendation-board-risk').assessRecommendationBoardRisk(input,{now});
  if(boardRisk.blocked===true)addContra('FOUR_CONSECUTIVE_LIMIT_UPS','当时有效证据已显示四连板及以上，按原硬风险规则排除即时推荐。',{consecutiveLimitUps:boardRisk.maximumKnownConsecutive});
  reviewState(input,'QUOTE');
  if(input.selectionEvidenceStatus === 'incomplete')addMissing('INCOMPLETE_SELECTION_EVIDENCE','此候选关键选股证据不足，仅保留观察，不能作为即时推荐。');
  if(!text(input.quoteMode||input.mode))addMissing('MISSING_QUOTE_MODE','缺少同一原始报价行的用途模式。');
  const name=text(input.name);
  if(input.isST===true||activeFlag(input.riskWarning)||/^(?:S\*?ST|\*+\s*ST|ST)|退市/i.test(name))addContra('ST_OR_RISK_WARNING','ST、退市或明确风险警示标的不能进入即时推荐。');
  if(activeFlag(input.suspended)||activeFlag(input.halt)||input.tradable===false)addContra('HALTED_OR_UNTRADABLE','停牌、暂停或明确不可交易标的不能进入即时推荐。');
  if(finite(input.price)&&input.price<=0)addContra('NONPOSITIVE_PRICE','明确为零或负的价格不能作为即时推荐依据。',{price:input.price});
  for(const field of ['volume','amount']){
   if(finite(input[field])&&input[field]<=0)addContra(input[field]===0?'ZERO_'+field.toUpperCase():'NEGATIVE_'+field.toUpperCase(),field==='volume'?'明确零成交量或负成交量不能进入即时推荐。':'明确零成交额或负成交额不能进入即时推荐。',{[field]:input[field]});
  }
  if((finite(input.volume)&&input.volume>0)||(finite(input.amount)&&input.amount>0))addSupport('OBSERVED_POSITIVE_ACTIVITY','同一原始行至少有一项正成交量或正成交额。',{volume:finite(input.volume)?input.volume:null,amount:finite(input.amount)?input.amount:null});
  else addMissing('MISSING_POSITIVE_ACTIVITY','缺少同一原始行的正成交量或正成交额。');
  if(quote.canNotify===true)addSupport('LIVE_QUOTE_USE_ELIGIBLE','同一原始报价行通过时间、来源及通知用途校验；这不认证供应商或预测收益。',{quoteAt:quote.quoteAt,receivedAt:quote.receivedAt,source:quote.quoteSource});
  else{
   const reason=quote.missingReason;
   if(input.canNotify===false||input.canTrade===false)addContra('QUOTE_USE_DISABLED','原始行明确禁止该报价用途。');
   if(!quoteSourceAllowsUse(input))addContra('QUOTE_SOURCE_USE_BLOCKED','原始行情用途合同拒绝该来源、模式或交易状态。');
   if(['future-original-time','invalid-reception-time','different-trade-date','stale-original-time'].includes(reason))addContra('INVALID_QUOTE_TIMING','原始报价过期、未来、跨日或接收顺序无效。',{reason,quoteAt:quote.quoteAt,receivedAt:quote.receivedAt});
   else if(reason&&reason!=='observation-only-source'&&reason!=='use-disabled-by-source')addMissing('MISSING_ORIGINAL_QUOTE','缺少同一原始报价行的有效价格、来源或时点。',{reason});
   if(input.canNotify!==true&&input.canTrade!==true&&input.canNotify!==false&&input.canTrade!==false)addMissing('MISSING_NOTIFICATION_PERMISSION','原始行没有明确通知用途许可。');
   if(!reason&&input.canNotify===true)addMissing('QUOTE_USE_NOT_ELIGIBLE','原始行情用途合同未批准该报价。');
  }
  canRecommend=quote.canNotify===true&&contra.length===0&&missing.length===0;
 }else if(purpose==='dated-observation'){
  attachedQuote();
  const evidence=input.researchEvidence,valid=checkDatedEvidence(evidence,'receivedAt','RESEARCH');
  if(!finite(input.price))addMissing('MISSING_RESEARCH_PRICE','带日期观察缺少真实数值价格。');
  else if(input.price<=0)addContra('NONPOSITIVE_RESEARCH_PRICE','带日期观察价格必须为正。',{price:input.price});
  canObserve=valid&&finite(input.price)&&input.price>0;
  if(canObserve)addSupport('DATED_RESEARCH_EVIDENCE','记录具有日期、来源和接收时点的观察，不能转成即时推荐。',{tradeDate:evidence.tradeDate,source:text(evidence.source),receivedAt:evidence.receivedAt});
 }else{
  attachedQuote();
  const evidence=input.factEvidence,valid=checkDatedEvidence(evidence,'observedAt','FACT');
  if(!text(evidence?.kind))addMissing('MISSING_FACT_KIND','事实播报缺少明确事实种类。');
  canBroadcast=valid&&!!text(evidence?.kind);
  if(canBroadcast)addSupport('DATED_FACT_EVIDENCE','可播报有原始来源、观察时点和日期的事实；不授予价格推荐资格。',{kind:text(evidence.kind),tradeDate:evidence.tradeDate,source:text(evidence.source),observedAt:evidence.observedAt});
 }
 const allowed=canRecommend||canObserve||canBroadcast;
 return {schemaVersion:1,purpose:typeof purpose==='string'?purpose:null,decision:allowed?'support':contra.length?'contra':'missing',support,contra,missing,
  ...(purpose==='intraday-recommendation'?{boardRisk}:{}),
  reasons:[...new Set([...contra,...missing,...support].map(item=>item.message))],canRecommend,canObserve,canBroadcast,quote};
}
module.exports={reviewRecommendationEvidence,reviewQuoteSnapshotFields,projectResearchEvidence,projectResearchSnapshot,readDailyPublication};
