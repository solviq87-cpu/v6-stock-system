'use strict';
const {discoveryRuleFacts}=require('./discovery-rule-facts');
const dayAt=at=>new Date(at+28800000).toISOString().slice(0,10);
const types=new Set(['后排涨停概率','大单快速流入','趋势票','涨停','🔁 持续大单流入']);

// The monitor retains the journal identity and the original observation. A
// later quote or account decision cannot change the frozen discovery price.
function intradayDiscoveries(signals,day,now){
 const latest=new Map();
 for(const signal of signals||[]){
  if(signal?.publicMarketDiscovery!==true||signal.evidenceArchiveStatus!=='archived'||!signal.signalId||
    !types.has(signal.type)||!/^\d{6}$/.test(signal.code)||signal.qualityEvidence?.canNotify!==true||
    !Number.isSafeInteger(signal.ts)||!Number.isSafeInteger(signal.quoteAt)||!Number.isSafeInteger(signal.receivedAt)||
    signal.quoteAt<=0||signal.quoteAt>signal.receivedAt||signal.receivedAt>signal.ts||
    signal.ts>now||signal.ts-signal.quoteAt>15000||dayAt(signal.quoteAt)!==day||
    !Number.isFinite(signal.price)||signal.price<=0||!signal.quoteSource)continue;
  const old=latest.get(signal.code);
  if(old&&old.discoveredAt>=signal.ts)continue;
  latest.set(signal.code,{ruleFacts:discoveryRuleFacts(signal),code:signal.code,name:signal.name,discoveredAt:signal.ts,quoteAt:signal.quoteAt,
   receivedAt:signal.receivedAt,quoteSource:signal.quoteSource,price:signal.price,pct:Number.isFinite(signal.pct)?signal.pct:null,
   sector:signal.sector||null,signalId:signal.signalId,type:signal.type,strategyVersion:signal.strategyVersion||null,
   risk:typeof signal.risk==='string'?signal.risk:null,invalidWhen:typeof signal.invalidWhen==='string'?signal.invalidWhen:null});
 }
 return {day,scope:'current-instance-retained-public-frozen-triggers',items:[...latest.values()].sort((a,b)=>b.discoveredAt-a.discoveredAt)};
}
// Public monitoring must not reveal a symbol whose only origin is a private
// account. Unclassified historical records remain available to its editor.
function publicSignals(rows){
 return (rows||[]).filter(row=>row?.publicMarketDiscovery===true&&row.evidenceArchiveStatus==='archived'&&row.signalId);
}
module.exports={intradayDiscoveries,publicSignals};
