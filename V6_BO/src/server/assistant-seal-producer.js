'use strict';

const {readAssistantPreferences}=require('../core/investment-assistant-preferences');
const {reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');

function freeze(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}
const sourceIdentity=state=>JSON.stringify({ready:state?.ready,status:state?.status,
  requestedTradeDate:state?.requestedTradeDate,sourceTradeDate:state?.sourceTradeDate,receivedAt:state?.receivedAt});

// This is the existing single-stock pool fact, not a recommendation or a new
// approved source. Its body also includes a whole-pool count and optional
// unstructured attribution; the principal code does not prove personal scope.
function createSealObservationNotice({row,sourceRow,poolCount,reason,formatAmount,
  readConfiguration,readSourceState,readReason,isAuthorized,clock}={}){
  let snapshot,original,signature,sourceVersion,createdAt,lastClock=0,text='',blocked=null,requireConfigured=false;
  const deny=reason=>blocked||(blocked=Object.freeze({ok:false,reason,why:'原封板观察已暂停：'+reason}));
  try{
    snapshot=freeze(structuredClone(row));original=freeze(structuredClone(sourceRow));
    signature=JSON.stringify(original);sourceVersion=sourceIdentity(readSourceState());createdAt=clock();
    if(!/^\d{6}$/.test(original?.code||'')||snapshot?.code!==original.code||
      !Number.isSafeInteger(poolCount)||poolCount<1||typeof reason!=='string')throw Error('unknown original scope');
    text=`═══ 🔴 封板哨兵 · 来源记录观察 ═══\n${snapshot.name}(${snapshot.code})　池中记录价 ${snapshot.price}\n记录日期 ${snapshot.factEvidence.tradeDate} · 来源 ${snapshot.factEvidence.source} · 本机观察 ${new Date(snapshot.factEvidence.observedAt).toISOString()}\n板块：${snapshot.sec||'未知'}（池中封板 ${poolCount} 只）\n封单 ${formatAmount(snapshot.sealAmount)}${snapshot.firstSeal?' · 首封 '+snapshot.firstSeal:''}\n${reason?'涨停原因：'+reason+'\n':''}封板池记录属于事实观察，不代表当前价格、可成交或买入建议。`;
  }catch{deny('original-seal-record-unavailable');}

  function preferences(){
    const current=readConfiguration();
    if(!current||typeof current.configured!=='boolean'||current.configured!==(current.preferences!==undefined))
      return deny('saved-settings-unavailable');
    if(!current.configured)return requireConfigured?deny('saved-settings-removed'):{ok:true};
    requireConfigured=true;
    const selected=readAssistantPreferences(current.preferences);
    if(!selected.enabled)return deny('assistant-disabled');
    if(!selected.categories.stock)return deny('stock-category-disabled');
    if(['holdings-only','watchlist-only','industries-only'].includes(selected.mode))
      return deny('whole-pool-and-reason-scope-unavailable');
    if(selected.mode==='important-opportunities')return deny('approved-opportunity-level-unavailable');
    if(selected.mode!=='custom')return deny('seal-fact-mode-evidence-unavailable');
    return {ok:true};
  }
  function beforeSend(){
    if(blocked)return blocked;
    try{
      const now=clock();
      if(!Number.isSafeInteger(createdAt)||createdAt<=0||!Number.isSafeInteger(now)||now<createdAt||now<lastClock)
        return deny('original-observation-clock-invalid');
      lastClock=now;
      if(isAuthorized()!==true)return deny('original-private-authority-unavailable');
      const selected=preferences();if(!selected.ok)return selected;
      const state=readSourceState(),rows=Array.isArray(state?.rows)?state.rows.filter(row=>row&&row.code):null;
      if(state?.ready!==true||state.status!=='ready'||state.sourceTradeDate!==state.requestedTradeDate||
        state.sourceTradeDate!==original.factEvidence?.tradeDate||sourceIdentity(state)!==sourceVersion||
        !rows||rows.length!==poolCount)return deny('original-pool-source-changed');
      const current=rows.filter(row=>row.code===original.code);
      if(current.length!==1||JSON.stringify(sourceRow)!==signature||JSON.stringify(current[0])!==signature)
        return deny('original-pool-record-changed');
      if(readReason()!==reason)return deny('original-reason-changed');
      // Preserve the original dated-fact purpose, including the supplier's
      // observedAt. No current quote, opportunity grade or approved TTL is made.
      if(reviewRecommendationEvidence(original,{purpose:'fact-broadcast',now:createdAt}).canBroadcast!==true||
        reviewRecommendationEvidence(original,{purpose:'fact-broadcast',now}).canBroadcast!==true||
        reviewRecommendationEvidence(snapshot,{purpose:'fact-broadcast',now}).canBroadcast!==true)
        return deny('original-pool-fact-unavailable');
      if(isAuthorized()!==true)return deny('original-private-authority-unavailable');
      return preferences();
    }catch{return deny('original-seal-observation-unavailable');}
  }
  return Object.freeze({text,beforeSend});
}

module.exports={createSealObservationNotice};
