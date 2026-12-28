'use strict';
/**
 * Research-only evidence completeness, not price accuracy, source certification,
 * a ranking of vendors, a transaction signal, or a probability.
 * The final 15 points are deliberately unobtainable without an external
 * exchange-grade proof; a perfect parity check alone never grants permissions.
 */
function evaluateMarketEvidence({catalogued,timestampComparable,volumeUnitVerified,
 amountUnitVerified,amountCoverageGapBars,amountComparedBars,comparedBars,
 suspensionCoverageComplete=false,discrepancies}={}){
 const counts=[amountCoverageGapBars,amountComparedBars,comparedBars,discrepancies];
 const flags=[catalogued,timestampComparable,volumeUnitVerified,amountUnitVerified,suspensionCoverageComplete];
 if(flags.some(v=>typeof v!=='boolean')||counts.some(v=>!Number.isSafeInteger(v)||v<0)||comparedBars===0||
    amountComparedBars>comparedBars||amountCoverageGapBars>comparedBars||
    (amountUnitVerified?amountComparedBars+amountCoverageGapBars!==comparedBars:amountComparedBars!==0||amountCoverageGapBars!==0))
  throw Error('行情质量统计分母、覆盖计数或证据标记无效');
 const amountComplete=amountUnitVerified&&amountCoverageGapBars===0&&
  amountComparedBars===comparedBars&&comparedBars>0;
 const findings=[];
 if(!catalogued)findings.push('UPSTREAM_IDENTITY_NOT_CATALOGUED');
 if(!timestampComparable)findings.push('OBSERVATION_TIME_NOT_COMPARABLE');
 if(!volumeUnitVerified)findings.push('SHARE_UNIT_NOT_VERIFIED');
 if(!amountComplete)findings.push('TURNOVER_COVERAGE_INCOMPLETE');
 if(!suspensionCoverageComplete)findings.push('SUSPENSION_EVIDENCE_INCOMPLETE');
 if(discrepancies>0)findings.push('CROSS_SOURCE_DISCREPANCY');
 // Each category contributes a bounded number of points; unlike a capped
 // oversubscribed score, a missing suspension category MUST visibly reduce it.
 const evidenceCompletenessScore=10+
  (discrepancies===0?20:0)+(catalogued?15:0)+
  (timestampComparable?10:0)+(volumeUnitVerified?10:0)+
  (amountComplete?10:0)+(suspensionCoverageComplete?10:0);
 const status=discrepancies>0?'quarantined-conflict':
  findings.length?'incomplete-evidence':'consistent-research-only';
 return {schemaVersion:1,status,evidenceCompletenessScore,
  maxWithoutExternalCertification:85,findings,
  amountCoverageComplete:amountComplete,
  suspensionCoverageComplete,
  scoreMeaning:'仅表示字段、口径、上游登记、时点与一致性证据覆盖程度，不是行情正确率或价格真实概率',
  independentlyVerified:false,exchangeVerified:false,
  canTrade:false,releaseReady:false};
}
// Explicit adverse provenance must not disappear in a numerical reconciliation.
// Legacy omission stays unknown; explicit boolean false remains compatible.
function marketEvidenceAdverse(row,{historical=false}={}){
 return ['simulated','synthetic','fixture','mock','testSample','sourceConflict','quoteSourceConflict','conflict',
  'retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>historical?row!=null&&Object.hasOwn(row,k)&&row[k]!==false:row?.[k]!==undefined&&row[k]!==false)||
  ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt',
   'quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].some(k=>row?.[k]!=null)||
  ['evidenceStatus','quoteStatus',...(historical?['feedStatus']:[])].some(k=>typeof row?.[k]==='string'&&/^(?:conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired|simulat(?:ed|ion)|synthetic|fixture|mock)$/i.test(row[k].trim()))||
  (historical&&row!=null&&(Object.hasOwn(row,'readOnlyBackup')&&row.readOnlyBackup!==false||
   ['complete','closed','isClosed','final'].some(k=>Object.hasOwn(row,k)&&row[k]!==true)));
}

// Share the receipt and unit contract between raw fund intake and archived
// research. A normalized currency label must not erase the original one.
const flowClock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const flowDay=x=>new Date(x+8*3600000).toISOString().slice(0,10);
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function flowTime(value){
 if(flowClock(value))return value;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!dateOK(value.slice(0,10)))return null;
 const x=Date.parse(value);return flowClock(x)?x:null;
}
const fundAmounts=['mainNetInflow','mainInflow','mainInflowYuan','netInflowYuan'];
// A funds record may carry a provider receipt or a quality declaration.
// Check both before projecting the narrower numerical representation.
function fundLayers(row){
 return [row,row?.quality,row?.feed,row?.feed?.quality,row?.sourceReceipt,row?.sourceReceipt?.quality].filter(x=>x!=null);
}
function flowMetadataOK(row,provider='eastmoney'){
 if(!row||typeof row!=='object')return false;
 return fundLayers(row).every(layer=>flowLayerOK(layer,provider));
}
function flowLayerOK(row,provider){
 if(!row||typeof row!=='object'||Array.isArray(row))return false;
 const {invalidated,unsupportedSource,declaredUnknown}=require('./quote-observation-view').fundsSourceDeclarations(row,provider);
 if(invalidated||unsupportedSource||declaredUnknown||marketEvidenceAdverse(row)||row.usable===false||row.fresh===false||row.stale===true||
    ['status','state','feedStatus','evidenceStatus'].some(k=>typeof row[k]==='string'&&/^(?:unknown|unavailable|missing|stale|invalid|revoked|retracted|withdrawn|invalidated|superseded|expired|conflict(?:ing)?|simulation|simulated|mock|synthetic|fixture)$/i.test(row[k].trim())))return false;
 if(row.fundsConflict===true||row.fundsSourceConflict===true||
    ['unknown','unavailable','not-requested','retracted','simulated','conflict','partial-evidence'].includes(row.status))return false;
 if(['source','provider','upstream','fundsSource'].some(k=>row[k]!=null&&row[k]!==provider)||
    ['unit','fundsUnit','amountUnit','currency'].some(k=>row[k]!=null&&row[k]!=='CNY')||
    row.fundsMethod!=null&&row.fundsMethod!=='vendor-order-size-estimate')return false;
 const aliases=fundAmounts.filter(k=>row[k]!=null).map(k=>row[k]);
 return aliases.length<2||aliases.every(x=>Number.isFinite(x)&&x===aliases[0]);
}
const fundTimes=['sourceTimestamp','revisedAt','capturedAt','firstObservedAt','firstKnownAt','retrievedAt','observedAt','knownAt','receivedAt','availableAt','recordedAt','fundsRetrievedAt','fundsSourceTimestamp'];
// Keep the strict zoned timestamp parser. Two textual representations of
// the same instant agree, but two declarations of a clock may not drift.
function readFundTimes(row,times){
 for(const layer of fundLayers(row)){
  for(const k of fundTimes){
   if(layer[k]==null)continue;
   const t=flowTime(layer[k]);
   if(t===null||times[k]!==undefined&&times[k]!==t)return false;
   times[k]=t;
  }
 }
 return true;
}
function flowClocksOK(row,upper,tradeDate=null,lower=0){
 if(!flowClock(upper))return false;
 const times={};
 if(!readFundTimes(row,times))return false;
 const source=times.sourceTimestamp??times.fundsSourceTimestamp;
 for(const t of Object.values(times)){
  if(t>upper||t<lower||tradeDate&&flowDay(t)<tradeDate||source!==undefined&&t<source)return false;
 }
 for(const [a,b] of [['observedAt','knownAt'],['observedAt','availableAt'],
  ['firstKnownAt','knownAt'],['firstKnownAt','retrievedAt'],['firstKnownAt','recordedAt'],
  ['firstKnownAt','receivedAt'],['firstKnownAt','fundsRetrievedAt'],['knownAt','recordedAt'],
  ['availableAt','recordedAt'],['firstObservedAt','retrievedAt'],['firstKnownAt','availableAt'],
  ['revisedAt','knownAt'],['revisedAt','availableAt'],['revisedAt','receivedAt'],['revisedAt','recordedAt'],
  ['capturedAt','recordedAt'],['capturedAt','retrievedAt'],['receivedAt','recordedAt']]){
  if(times[a]!==undefined&&times[b]!==undefined&&times[a]>times[b])return false;
 }
 return !(times.fundsRetrievedAt!==undefined&&times.retrievedAt!==undefined&&times.fundsRetrievedAt!==times.retrievedAt||
    times.fundsSourceTimestamp!==undefined&&times.sourceTimestamp!==undefined&&times.fundsSourceTimestamp!==times.sourceTimestamp);
}

// A partial value may be displayed as such by the public feed. It cannot
// attest a closed session, including when the adverse flag is nested.
function completeFlowDeclaration(row){
 return fundLayers(row).every(x=>!marketEvidenceAdverse(x,{historical:true})&&
   (x.partial==null||x.partial===false)&&(x.dailyResearchEligible==null||x.dailyResearchEligible===true)&&
   (x.finalized==null||x.finalized===true)&&
   !['status','state','feedStatus','fundsStatus','evidenceStatus','fundsEvidenceStatus']
     .some(k=>/^(?:partial|partial-evidence|incomplete|unfinished)$/i.test(String(x[k]??'').trim())));
}
function stockFlowIdentity(row,symbol,date,amount){
 const layers=fundLayers(row);
 if(layers.some(x=>x.market!=null||x.exchange!=null)&&
   !require('../strategy/kline-bar-validation').barOwnersMatch({symbol,feed:{source:'eastmoney'}},layers))return false;
 return layers.every(x=>
   ['symbol','code','securityCode','stockCode'].every(k=>x[k]==null||x[k]===symbol)&&
   (date==null||['date','tradeDate','fundsTradeDate'].every(k=>x[k]==null||x[k]===date))&&
   (amount==null||fundAmounts.every(k=>x[k]==null||x[k]===amount)));
}
// Read only the requested sessions from an archived estimate. Parent and
// child may have different receipt times, but a child cannot postdate its
// own batch. Earlier sessions cannot substitute for a rejected session.
function stockFundSessions(context,symbol,dates,asOf){
 const funds=context?.funds,flow=funds?.stock,received=flow?.retrievedAt;
 if(!flowClock(asOf)||!flowClock(received)||received>asOf||flow.symbol!==symbol||
    !Array.isArray(flow.records)||flow.records.length>120||!dates.length||!dates.every(dateOK))return [];
 const last=dates.at(-1),close=d=>Date.parse(d+'T15:10:00+08:00');
 let upper=asOf;
 // funds.market is the separate broad-market series, not the stock
 // exchange identifier. A scalar market declaration is still validated.
 const wrapper=funds.market&&typeof funds.market==='object'&&!Array.isArray(funds.market)?{...funds,market:undefined}:funds;
 for(const parent of [context,wrapper,flow]){
  if(!flowMetadataOK(parent)||!completeFlowDeclaration(parent)||!stockFlowIdentity(parent,symbol))return [];
  if(parent.retrievedAt!=null){
   const t=flowTime(parent.retrievedAt);
   if(!flowClock(t)||t>upper||t<received)return [];
   upper=t;
  }
  if(parent.tradeDate!=null&&(!dateOK(parent.tradeDate)||parent.tradeDate<last||parent.tradeDate>flowDay(upper)))return [];
  if(!flowClocksOK(parent,upper,null,close(last)))return [];
 }
 if(received<close(last))return [];
 const selected=flow.records.filter(x=>dates.includes(x?.tradeDate));
 if(selected.length!==dates.length||new Set(selected.map(x=>x.tradeDate)).size!==dates.length)return [];
 for(const x of selected){
  if(!flowMetadataOK(x)||!completeFlowDeclaration(x)||!Number.isFinite(x.mainNetInflow)||
    !stockFlowIdentity(x,symbol,x.tradeDate,x.mainNetInflow)||!flowClocksOK(x,received,x.tradeDate,close(x.tradeDate)))return [];
 }
 return selected.sort((a,b)=>a.tradeDate.localeCompare(b.tradeDate));
}

function dailyFlowReceipt(layers,{day,provider,code,kind='stock',market,amount,receivedAt}){
 const declarations=layers.flatMap(fundLayers);
 if(kind==='stock'&&!require('../strategy/kline-bar-validation').barOwnersMatch({code,feed:{source:provider}},declarations))return null;
 const clocks={};
 let partial=false;
 for(const row of layers){
  if(!flowMetadataOK(row,provider)||!readFundTimes(row,clocks))return null;
  if(!completeFlowDeclaration(row))partial=true;
 }
 for(const row of declarations){
  if(marketEvidenceAdverse(row,{historical:true})||
     kind==='stock'&&['stockCode','securityCode'].some(k=>row[k]!=null&&row[k]!==code)||
     ['fundsConflict','fundsSourceConflict'].some(k=>Object.hasOwn(row,k)&&row[k]!==false)||
     ['tradeDate','fundsTradeDate'].some(k=>row[k]!=null&&row[k]!==day)||
     fundAmounts.some(k=>row[k]!=null&&row[k]!==amount))return null;
  if(kind!=='stock'&&(
     (row.market!=null&&row.market!==market&&row.market!==Number(market))||
     ['code','symbol',kind==='sector'?'sectorCode':'indexCode'].some(k=>row[k]!=null&&row[k]!==code)))return null;
 }
 // Publication in the inner record cannot follow an outer receipt. A late
 // download cannot make an earlier observation a closed-session value.
 if(!flowClocksOK(clocks,receivedAt,day))return null;
 const sourceTimestamp=clocks.sourceTimestamp??clocks.fundsSourceTimestamp??null;
 const times=Object.values(clocks);
 if(sourceTimestamp!=null&&times.some(t=>t<sourceTimestamp))return null;
 if(day&&times.some(t=>t<Date.parse(day+'T15:10:00+08:00')))partial=true;
 return {sourceTimestamp,partial};
}
module.exports={evaluateMarketEvidence,marketEvidenceAdverse,flowClock,flowDay,flowTime,flowMetadataOK,flowClocksOK,dailyFlowReceipt,completeFlowDeclaration,stockFlowIdentity,stockFundSessions};
