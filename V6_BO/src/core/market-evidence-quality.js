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
function flowMetadataOK(row,provider='eastmoney'){
 if(!row||typeof row!=='object'||Array.isArray(row)||['simulated','synthetic','mock','retracted','fundsConflict','fundsSourceConflict'].some(k=>row[k]===true)||
    ['unknown','unavailable','not-requested','retracted','simulated','conflict','partial-evidence'].includes(row.status))return false;
 if(['source','provider','upstream','fundsSource'].some(k=>row[k]!=null&&row[k]!==provider)||
    ['unit','fundsUnit','amountUnit','currency'].some(k=>row[k]!=null&&row[k]!=='CNY')||
    row.fundsMethod!=null&&row.fundsMethod!=='vendor-order-size-estimate')return false;
 const aliases=fundAmounts.filter(k=>row[k]!=null).map(k=>row[k]);
 return aliases.length<2||aliases.every(x=>Number.isFinite(x)&&x===aliases[0]);
}
const fundTimes=['sourceTimestamp','firstObservedAt','retrievedAt','observedAt','knownAt','receivedAt','availableAt','recordedAt','fundsRetrievedAt','fundsSourceTimestamp'];
function flowClocksOK(row,upper,tradeDate=null){
 if(!flowClock(upper))return false;
 const times={};
 for(const k of fundTimes){
  if(row[k]==null)continue;
  const t=flowTime(row[k]);if(t===null||t>upper||tradeDate&&flowDay(t)<tradeDate)return false;
  times[k]=t;
 }
 for(const [a,b] of [['sourceTimestamp','retrievedAt'],['sourceTimestamp','receivedAt'],['sourceTimestamp','knownAt'],
  ['sourceTimestamp','availableAt'],['observedAt','knownAt'],['observedAt','availableAt'],
  ['availableAt','recordedAt'],['firstObservedAt','retrievedAt'],['fundsSourceTimestamp','fundsRetrievedAt']]){
  if(times[a]!==undefined&&times[b]!==undefined&&times[a]>times[b])return false;
 }
 return !(times.fundsRetrievedAt!==undefined&&times.retrievedAt!==undefined&&times.fundsRetrievedAt!==times.retrievedAt||
    times.fundsSourceTimestamp!==undefined&&times.sourceTimestamp!==undefined&&times.fundsSourceTimestamp!==times.sourceTimestamp);
}

function dailyFlowReceipt(layers,{day,provider,code,kind='stock',market,amount,receivedAt}){
 if(kind==='stock'&&!require('../strategy/kline-bar-validation').barOwnersMatch({code,feed:{source:provider}},layers))return null;
 const clocks={};
 let partial=false;
 for(const row of layers){
  if(!flowMetadataOK(row,provider)||marketEvidenceAdverse(row,{historical:true})||
     ['fundsConflict','fundsSourceConflict'].some(k=>Object.hasOwn(row,k)&&row[k]!==false)||
     ['tradeDate','fundsTradeDate'].some(k=>row[k]!=null&&row[k]!==day)||
     fundAmounts.some(k=>row[k]!=null&&row[k]!==amount))return null;
  if(kind!=='stock'&&(
     (row.market!=null&&row.market!==market&&row.market!==Number(market))||
     ['code','symbol',kind==='sector'?'sectorCode':'indexCode'].some(k=>row[k]!=null&&row[k]!==code)))return null;
  for(const k of fundTimes){
   if(row[k]==null)continue;
   const at=flowTime(row[k]);
   if(at===null||clocks[k]!=null&&clocks[k]!==at)return null;
   clocks[k]=at;
  }
  if(row.partial===true||row.dailyResearchEligible===false)partial=true;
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
module.exports={evaluateMarketEvidence,marketEvidenceAdverse,flowClock,flowDay,flowTime,flowMetadataOK,flowClocksOK,dailyFlowReceipt};
