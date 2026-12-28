'use strict';
const dayAt=at=>new Date(at+28800000).toISOString().slice(0,10);
const types=new Set(['后排涨停概率','大单快速流入','趋势票','涨停','🔁 持续大单流入']);

// A private condition outranks an accidental public tag in an input or
// restored record. Older records may retain only the condition evidence.
function hasUserCondition(row){
 return row?.watchCondition!=null||[row?.conditionEvidence,row?.rawConditions,row?.conditions]
  .some(list=>Array.isArray(list)&&list.some(condition=>condition?.id==='user-price'));
}
function isPublicDiscovery(row){
 return row?.publicMarketDiscovery===true&&!hasUserCondition(row);
}

// The monitor retains the journal identity and the original observation. A
// later quote or account decision cannot change the frozen discovery price.
function intradayDiscoveries(signals,day,now){
 const latest=new Map();
 for(const signal of signals||[]){
  if(!isPublicDiscovery(signal)||signal.evidenceArchiveStatus!=='archived'||!signal.signalId||
    !types.has(signal.type)||!/^\d{6}$/.test(signal.code)||signal.qualityEvidence?.canNotify!==true||
    !Number.isSafeInteger(signal.ts)||!Number.isSafeInteger(signal.quoteAt)||!Number.isSafeInteger(signal.receivedAt)||
    signal.quoteAt<=0||signal.quoteAt>signal.receivedAt||signal.receivedAt>signal.ts||
    signal.ts>now||signal.ts-signal.quoteAt>15000||dayAt(signal.quoteAt)!==day||
    !Number.isFinite(signal.price)||signal.price<=0||!signal.quoteSource)continue;
  const old=latest.get(signal.code);
  if(old&&old.discoveredAt>=signal.ts)continue;
  latest.set(signal.code,{code:signal.code,name:signal.name,discoveredAt:signal.ts,quoteAt:signal.quoteAt,
   receivedAt:signal.receivedAt,quoteSource:signal.quoteSource,price:signal.price,pct:Number.isFinite(signal.pct)?signal.pct:null,
   sector:signal.sector||null,signalId:signal.signalId,type:signal.type,strategyVersion:signal.strategyVersion||null,
   risk:typeof signal.risk==='string'?signal.risk:null,invalidWhen:typeof signal.invalidWhen==='string'?signal.invalidWhen:null});
 }
 return {day,scope:'current-instance-retained-public-frozen-triggers',items:[...latest.values()].sort((a,b)=>b.discoveredAt-a.discoveredAt)};
}
// Public monitoring must not reveal a symbol whose only origin is a private
// account. Unclassified historical records remain available to its editor.
function publicSignals(rows){
 return (rows||[]).filter(row=>isPublicDiscovery(row)&&row.evidenceArchiveStatus==='archived'&&row.signalId);
}
// Only committed journal records receive durable identities. The transport adds
// its own opaque SSE ID, so a retry can refer to the same business event.
function signalStreamPayload(rows,scope,now) {
 const items=[],seen=new Set();
 const {quoteUseEligibility}=require('./quote-observation-view');
 const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
 const window=chinaMarketWindowHint(now).window;
 const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
 for(const row of rows){
  if(row?.evidenceArchiveStatus!=='archived'||!/^\d{6}$/.test(row.code)||!/^[a-f0-9]{64}$/.test(row.signalId)||
    !Number.isSafeInteger(row.ts)||row.ts<=0||row.ts>MAX_MARKET_INSTANT||row.ts>now||seen.has(row.signalId))continue;
  const isPublic=isPublicDiscovery(row);
  if(scope!==(isPublic?'public':'editor'))continue;
  // The archive survives expiry. Only its live notification expires.
  // The signal's evidenceStatus describes the *whole archive* (including
  // news, strategy and learning inputs). A partial archive is only eligible
  // here when the independently retained original quote still authorizes
  // notification, and the displayed packet is the very same observation.
  const raw=row.originalQuote;
  if(raw&&(['code','price','quoteAt','receivedAt','quoteSource'].some(k=>raw[k]!==row[k])||
     !quoteUseEligibility(raw,now).canNotify))continue;
  const observation=raw&&row.evidenceStatus==='partial'?{...row,evidenceStatus:raw.evidenceStatus}:row;
  if(row.qualityEvidence?.canNotify!==true||row.receivedAt>row.ts||
     !quoteUseEligibility(observation,now).canNotify||chinaMarketWindowHint(row.quoteAt).window!==window||
     ['weekend','pre-market','lunch-break','post-market'].includes(window))continue;
  seen.add(row.signalId);
  const quoteAt=Number.isSafeInteger(row.quoteAt)&&row.quoteAt>0&&row.quoteAt<=row.ts?row.quoteAt:null;
  const receivedAt=quoteAt!==null&&Number.isSafeInteger(row.receivedAt)&&row.receivedAt>=quoteAt&&row.receivedAt<=row.ts?row.receivedAt:null;
  items.push({type:row.type,name:row.name,code:row.code,price:row.price,pct:row.pct,prob:row.prob,
    event:{specversion:'1.0',id:row.signalId,source:'/fayo/signal-journal',type:'fayo.signal.archived',
      subject:row.code,time:new Date(row.ts).toISOString(),
      data:{scope,tradeDate:aShareCalendarDate(row.ts),quoteAt,receivedAt,strategyVersion:row.strategyVersion||null}}});
  if(items.length===8)break;
 }
 return {time:new Date(now).toLocaleTimeString('zh-CN'),items};
}
module.exports={hasUserCondition,isPublicDiscovery,intradayDiscoveries,publicSignals,signalStreamPayload};
