'use strict';
// Extra 49 source kinds consume a frozen, paired binary-event comparison.
// Hashes bind bytes to a comparison; they cannot authenticate a provider.
// A producer still has to verify the original journal and its revision chain.
const {createHash}=require('node:crypto');
const {flowMetadataOK,flowClocksOK}=require('./market-evidence-quality');
const sourceIds=Object.freeze({funds:'49.b',sector:'49.c',news:'49.d',fundamental:'49.e',knowledge:'49.g'});
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fingerprint=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<8640000000000000;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)
 &&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const at=(day,clock)=>Date.parse(day+'T'+clock+':00+08:00');
const qualityPct=(forecast,actual)=>(10000-(forecast-100*Number(actual))**2)/100;

function sourceValid(kind,e,cutoff){
 switch(kind){
 case 'funds':
  return flowMetadataOK(e,e.source)&&flowClocksOK(e,e.recordedAt,e.tradeDate)
   &&(e.fundsTradeDate==null||e.fundsTradeDate===e.tradeDate)
   &&e.unit==='CNY'&&e.scope==='stock'&&Number.isFinite(e.net)
   &&e.knownAt>=at(e.tradeDate,'00:00')&&(e.currency==null||e.currency==='CNY')
   &&['mainNetInflow','mainInflow','mainInflowYuan','netInflowYuan'].every(k=>e[k]==null||e[k]===e.net);
 case 'sector':
  return text(e.sectorId)&&text(e.classificationVersion)&&stamp(e.membersKnownAt)&&e.membersKnownAt<=e.recordedAt
   &&stamp(e.membersEffectiveAt)&&e.membersEffectiveAt<=cutoff&&Array.isArray(e.members)
   &&e.count===e.members.length&&e.members.every(code)&&e.members.includes(e.symbol)&&new Set(e.members).size===e.count;
 case 'news':
 case 'fundamental':
  if(!stamp(e.publishedAt)||e.publishedAt>e.knownAt||(e.revisedAt!=null&&e.revisedAt<e.publishedAt)||!fingerprint(e.contentHash))return false;
  return kind==='news'?text(e.eventId):text(e.filingId)&&date(e.reportPeriod)&&at(e.reportPeriod,'00:00')<=e.publishedAt;
 case 'knowledge':
  return fingerprint(e.recordId)&&fingerprint(e.snapshotHash)&&stamp(e.validUntil)&&e.validUntil>cutoff;
 default:return false;
 }
}
function pairedReceipt(arm,pair){
 const {pairs,...basis}=arm,{receiptHash,...body}=pair;
 return digest([basis,body]);
}
// Compare actual bases inside the arm, even if every individual pair
// carries a consistent checksum. Maps live only for the current projection.
function commonBasis(seen,key,value){
 const id=JSON.stringify(key),previous=seen.get(id);
 if(previous!==undefined)return previous===value;
 seen.set(id,value);
 return true;
}
// Use the outcome review clock only for checking actual sessions, never as
// the predictor cutoff. The cache applies to one arm in one projection.
function matchesHorizon(arm,pair,seen,asOf){
 const {readResearchCalendar,symbolExchange}=require('./research-calendar-source');
 const exchange=symbolExchange(pair.symbol);
 if(!exchange||!date(pair.signalDate)||!date(pair.targetDate))return false;
 const key=JSON.stringify(['calendar',exchange,asOf]);
 if(!seen.has(key)){
  const schedule=readResearchCalendar({symbol:pair.symbol,asOf});
  const dates=schedule?.status==='available'?schedule.tradeDates:[];
  seen.set(key,new Map(dates.map((day,i)=>[day,{i,next:dates[i+1]}])));
 }
 const index=seen.get(key),start=index?.get(pair.signalDate);
 // A T+h forecast cannot include trading from inside its own outcome
 // window. Use the next session on this exchange, not a calendar-day offset.
 return !!start?.next && index.get(pair.targetDate)?.i===start.i+arm.horizonDays &&
   pair.cutoff<at(start.next,'09:30');
}
function validSourcePair(arm,pair,seen,asOf=pair.outcomeKnownAt){
 const {evidence:e,quality:q,cutoff}=pair;
 if(!q||!code(pair.symbol)||!stamp(cutoff)||cutoff<at(pair.signalDate,'00:00')
  ||cutoff>=at(pair.targetDate,'15:00')||cutoff>=pair.outcomeKnownAt)return false;
 // The two legacy kinds retain their original raw-pair protocol.
 // When a binary-event packet is supplied, validate its clocks and scores too.
 if(Object.hasOwn(sourceIds,arm.dataKind)&&(!e
  ||e.code!=null&&e.code!==pair.symbol||e.symbol!==pair.symbol||e.source!==arm.source||e.tradeDate!==pair.signalDate
  ||!stamp(e.knownAt)||!stamp(e.recordedAt)||e.knownAt>e.recordedAt||e.recordedAt>cutoff
  ||!Number.isSafeInteger(e.revision)||e.revision<1||!fingerprint(e.sourceHash)
  ||['firstKnownAt','receivedAt','availableAt','validFrom']
    .some(k=>e[k]!=null&&(!stamp(e[k])||e[k]>cutoff))
  ||['publishedAt','quoteAt'].some(k=>e[k]!=null&&(!stamp(e[k])||e[k]>e.knownAt))
  ||!flowClocksOK(e,e.recordedAt)
  ||e.validUntil!=null&&(!stamp(e.validUntil)||e.validUntil<=cutoff)
  ||e.firstKnownAt>e.knownAt||e.receivedAt>e.recordedAt
  ||['status','evidenceStatus','mode'].some(k=>typeof e[k]==='string'&&
     /^(withdrawn|conflict|conflicting|retracted|superseded|invalidated|expired|revoked|simulated|synthetic|fixture|mock)$/i.test(e[k].trim()))
  ||['withdrawn','conflict','sourceConflict','revoked','superseded','retracted','invalidated','synthetic','simulated','fixture','mock','expired']
    .some(k=>Object.hasOwn(e,k)&&e[k]!==false)
  ||['withdrawnAt','revokedAt','retractedAt','supersededAt','invalidatedAt','expiredAt']
    .some(k=>e[k]!=null&&(!stamp(e[k])||e[k]<=cutoff))
  ||e.revisedAt!=null&&(e.revision===1||!stamp(e.revisedAt)||e.revisedAt>e.knownAt)
  ||e.revision>1&&(!stamp(e.revisedAt)||!fingerprint(e.previousHash))
  ||!sourceValid(arm.dataKind,e,cutoff)))return false;
 if(![q.targetHash,q.modelHash,q.commonInputHash].every(fingerprint)||typeof q.observed!=='boolean'
  ||![q.withPct,q.withoutPct].every(x=>Number.isFinite(x)&&x>=0&&x<=100)
  ||pair.withValuePct!==qualityPct(q.withPct,q.observed)||pair.withoutValuePct!==qualityPct(q.withoutPct,q.observed))return false;
 try{
  if(pair.receiptHash!==pairedReceipt(arm,pair)||!matchesHorizon(arm,pair,seen,asOf))return false;
  if(!commonBasis(seen,'model',q.modelHash)
   ||!commonBasis(seen,['day',pair.signalDate],digest([cutoff,pair.targetDate])))return false;
  if(arm.dataKind==='sector')return commonBasis(seen,['version',pair.signalDate],e.classificationVersion)
   &&commonBasis(seen,['members',pair.signalDate,e.sectorId],digest([...e.members].sort()));
  return true;
 }catch{return false;}
}
module.exports={sourceIds,validSourcePair,pairedReceipt,qualityPct};
