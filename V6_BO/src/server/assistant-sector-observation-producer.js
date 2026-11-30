'use strict';

const {assistantSubscription}=require('../core/investment-assistant-preferences');
const {reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');

// Keep the original provider row distinct from the local first-seen clock.
// These references live only with the existing daily sentinel entries.
const sources=new WeakMap();
function freeze(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}
function captureSectorObservation(row,at){
  const event=Object.freeze({at,code:row?.code});
  try{
    const snapshot=freeze(structuredClone(row));
    sources.set(event,{original:row,snapshot,signature:JSON.stringify(snapshot)});
  }catch{}
  return event;
}

// Only the no-picks, one-sector original observation calls this adapter.
// It narrows subscriptions and rechecks original facts; it grants no rule,
// source certification, opportunity grade, P0 priority or approved TTL.
function createSectorObservationNotice({sector,events,text,readConfiguration,readSourceState,isCurrent,isAuthorized,clock}={}){
  const originalEvents=Object.freeze(Array.isArray(events)?events.slice():[]);
  let blocked=null,requireConfigured=false,lastClock=0;
  const deny=reason=>blocked||(blocked=Object.freeze({ok:false,why:'原板块观察已暂停：'+reason,reason}));
  if(typeof sector!=='string'||!sector.trim()||sector.length>80||typeof text!=='string'||!text||
      originalEvents.length<3||new Set(originalEvents.map(event=>event?.code)).size!==originalEvents.length)
    deny('sector-observation-scope-unavailable');
  function beforeSend(){
    if(blocked)return blocked;
    try{
      const now=clock();
      if(!Number.isSafeInteger(now)||now<=0||now<lastClock)return deny('original-observation-clock-invalid');
      lastClock=now;
      if(isAuthorized()!==true)return deny('original-private-authority-unavailable');
      const current=readConfiguration();
      if(!current||typeof current.configured!=='boolean'||current.configured!==(current.preferences!==undefined))
        return deny('saved-settings-unavailable');
      if(!current.configured&&requireConfigured)return deny('saved-settings-removed');
      if(current.configured){
        requireConfigured=true;
        const selected=assistantSubscription(current.preferences,{center:'sector',kind:'summary',
          contentCategories:['sector'],codes:[],sectors:[sector],authorization:{authorized:true}});
        if(selected.matches!==true)return deny(selected.reason||'sector-subscription-mismatch');
      }
      if(isCurrent(originalEvents)!==true)return deny('original-sector-window-changed');
      const state=readSourceState();
      if(state?.ready!==true||state.status!=='ready'||!state.sourceTradeDate||
          state.sourceTradeDate!==state.requestedTradeDate)return deny('original-pool-source-unavailable');
      for(const event of originalEvents){
        const source=sources.get(event);
        if(!source||!/^\d{6}$/.test(event.code||'')||!Number.isSafeInteger(event.at)||event.at<=0||event.at>now||
            source.snapshot?.code!==event.code||JSON.stringify(source.original)!==source.signature)
          return deny('original-pool-record-changed');
        const fact=source.snapshot.factEvidence;
        if(fact?.tradeDate!==state.sourceTradeDate||
            reviewRecommendationEvidence(source.snapshot,{purpose:'fact-broadcast',now:event.at}).canBroadcast!==true||
            reviewRecommendationEvidence(source.snapshot,{purpose:'fact-broadcast',now}).canBroadcast!==true)
          return deny('original-pool-fact-unavailable');
      }
      if(isAuthorized()!==true)return deny('original-private-authority-unavailable');
      return {ok:true};
    }catch{return deny('original-sector-observation-unavailable');}
  }
  return Object.freeze({text,beforeSend});
}

module.exports={captureSectorObservation,createSectorObservationNotice};
