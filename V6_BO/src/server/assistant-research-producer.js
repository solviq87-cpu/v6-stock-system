'use strict';

const {createHash}=require('node:crypto');
const {readAssistantPreferences,assistantSubscription}=require('../core/investment-assistant-preferences');
const PURPOSES=new Set(['learning-daily','missed-seals-review','pushed-close-outcomes']);
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function synchronous(value){
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

// These three original producers already create research summaries. Their
// explicit call sites, not message titles, select this narrowing preference
// check. A match grants no catalog admission, opportunity grade or send bypass.
function createResearchProducerGuard({purpose,text,day,source,readSource,readConfiguration,
  currentDay,isPrimary,privateReady,isOpenDay}={}){
  if(!PURPOSES.has(purpose)||typeof text!=='string'||!text.trim()||typeof day!=='string'||!/^\d{8}$/.test(day)||
    [readSource,readConfiguration,currentDay,isPrimary,privateReady,isOpenDay].some(value=>typeof value!=='function'))return null;
  let sourceFingerprint,blocked=null,requireConfigured=false;
  try{sourceFingerprint=fingerprint(source);}catch{return null;}
  const deny=reason=>{blocked||=Object.freeze({ok:false,reason,why:'研究通知当前条件未通过：'+reason});return blocked;};
  function preferences(){
    if(blocked)return blocked;
    if(currentDay()!==day)return deny('original-report-day-changed');
    const originalPrivateAllowed=isPrimary()===true&&privateReady()===true;
    if(!originalPrivateAllowed)return deny('original-private-channel-unavailable');
    const state=readConfiguration();
    if(!synchronous(state)||typeof state.configured!=='boolean')return deny('settings-unavailable');
    if(!state.configured)return requireConfigured?deny('saved-settings-removed'):{ok:true};
    requireConfigured=true;
    if(!synchronous(state.preferences))return deny('settings-unavailable');
    const p=readAssistantPreferences(state.preferences);
    const matched=assistantSubscription(p,{center:'research',kind:'summary',contentCategories:['research'],
      // This is only the pre-existing primary/private notification authority,
      // not an approval of the report's sources or first-specialty rules.
      authorization:{authorized:originalPrivateAllowed}});
    if(!matched.matches)return deny(matched.reason);
    const open=isOpenDay();
    if(typeof open!=='boolean')return deny('research-calendar-unavailable');
    if(!open&&!p.schedule.nonTradingResearch)return deny('non-trading-research-disabled');
    return {ok:true};
  }
  const beforeSend=()=>{
    try{
      const selected=preferences();if(!selected.ok)return selected;
      const original=readSource();
      if(original&&typeof original.then==='function'){Promise.resolve(original).catch(()=>{});return deny('original-research-source-asynchronous');}
      if(fingerprint(original)!==sourceFingerprint)return deny('original-research-source-changed');
      // Rebuilding original statistics can run callbacks. Recheck current
      // settings, role and day after that read, immediately before the queue.
      return preferences();
    }catch{return deny('original-research-source-or-settings-unavailable');}
  };
  return Object.freeze({beforeSend});
}

module.exports={createResearchProducerGuard};
