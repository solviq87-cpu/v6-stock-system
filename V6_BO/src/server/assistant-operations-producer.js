'use strict';

const {readAssistantPreferences,assistantSubscription}=require('../core/investment-assistant-preferences');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const PURPOSES=new Set(['opening-diagnostic','manual-review-failure','manual-auction-failure','source-package-ready']);
const allowed=Object.freeze({ok:true});
const instant=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
function synchronous(value){
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
  return true;
}

// Only these original ordinary diagnostic producers use this extra preference
// restriction. It grants no rule approval, urgency, TTL, trade authority or
// delivery receipt, and never owns independent risk/security notifications.
function createOperationsProducerGuard({purpose,text,generatedAt,readConfiguration,isCurrent,
  isPrimary,privateReady,clock=Date.now}={}){
  const original=Object.freeze({purpose,text,generatedAt});
  let blocked=null,capturedRevision=null,capturedConfigured=null,lastClock=0;
  const deny=reason=>blocked||(blocked=Object.freeze({ok:false,reason,why:'原普通系统通知已暂停：'+reason}));
  if(!PURPOSES.has(purpose)||typeof text!=='string'||!text.trim()||!instant(generatedAt)||
    [readConfiguration,isCurrent,isPrimary,privateReady,clock].some(value=>typeof value!=='function'))
    deny('original-operations-message-unavailable');

  function authority(){
    const now=clock();
    if(!synchronous(now)||!instant(now)||now<generatedAt||now<lastClock)return deny('original-operations-clock-invalid');
    lastClock=now;
    const primary=isPrimary(),primarySync=synchronous(primary);
    const privateChannel=privateReady(),privateSync=synchronous(privateChannel);
    if(!primarySync||primary!==true||!privateSync||privateChannel!==true)
      return deny('original-private-authority-unavailable');
    return allowed;
  }
  function preferences(){
    const auth=authority();if(!auth.ok)return auth;
    const state=readConfiguration();
    if(!synchronous(state)||!state||typeof state!=='object'||Array.isArray(state)||
      typeof state.configured!=='boolean'||!Number.isSafeInteger(state.revision)||state.revision<0||
      state.configured!==(state.preferences!==undefined))return deny('settings-unavailable');
    if(capturedConfigured===true&&!state.configured)return deny('saved-settings-removed');
    if(capturedRevision===null){capturedRevision=state.revision;capturedConfigured=state.configured;}
    else if(state.revision!==capturedRevision||state.configured!==capturedConfigured)
      return deny('original-settings-revision-changed');
    if(state.configured){
      if(!synchronous(state.preferences)||!state.preferences||typeof state.preferences!=='object'||Array.isArray(state.preferences))
        return deny('settings-unavailable');
      const selected=assistantSubscription(readAssistantPreferences(state.preferences),{
        center:'operations',kind:'summary',contentCategories:['operations'],
        // This records only the pre-existing primary/private permission. The
        // native sender still owns its queue, limits and actual send authority.
        authorization:{authorized:true}});
      if(selected.matches!==true)return deny(selected.reason||'operations-subscription-mismatch');
    }
    // Configuration readers may run callbacks; role and clock must still hold.
    return authority();
  }
  function beforeSend(){
    if(blocked)return blocked;
    try{
      const selected=preferences();if(!selected.ok)return selected;
      const current=isCurrent();
      if(!synchronous(current)||current!==true)return deny('original-operations-event-changed');
      // The original source callback cannot restore a revoked preference,
      // replace the queued report, or move its original generation time.
      return preferences();
    }catch{return deny('original-operations-recheck-unavailable');}
  }
  // Bind saved configuration and the original fact when the native producer
  // builds this message, before a queue delay or off/on change can occur.
  beforeSend();
  return Object.freeze({...original,beforeSend});
}

module.exports={createOperationsProducerGuard};
