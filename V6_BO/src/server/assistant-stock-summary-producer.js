'use strict';

const {createHash}=require('node:crypto');
const {readAssistantPreferences,assistantSubscription}=require('../core/investment-assistant-preferences');
const PURPOSES=new Set(['next-plan-empty','auction-summary','auction-preview-empty']);
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function synchronous(value){
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

// Explicit original producer fallbacks only. Empty/global summaries have no
// proven personal universe and are not opportunity or recommendation evidence.
// In particular, an auction source's leader record receives no invented quote.
function stockSummaryOptions({purpose,snapshot,readSnapshot,readConfiguration,privateReady,includeSector=false}={}){
  let blocked=null,requireConfigured=false,original;
  const deny=reason=>{blocked||=Object.freeze({ok:false,reason,why:'原股票摘要当前条件未通过：'+reason});return blocked;};
  try{
    if(!PURPOSES.has(purpose)||!synchronous(snapshot)||typeof includeSector!=='boolean'||
      [readSnapshot,readConfiguration,privateReady].some(value=>typeof value!=='function'))throw Error('original summary unavailable');
    original=fingerprint(snapshot);
  }catch{deny('original-summary-unavailable');}
  const categories=['stock'];
  if(includeSector&&(snapshot?.globalLeader||Array.isArray(snapshot?.sectors)&&snapshot.sectors.length))categories.push('sector');
  function preferences(){
    if(blocked)return blocked;
    const privateAllowed=privateReady()===true;
    if(!privateAllowed)return deny('original-private-channel-unavailable');
    const state=readConfiguration();
    if(!synchronous(state)||typeof state.configured!=='boolean')return deny('settings-unavailable');
    if(!state.configured)return requireConfigured?deny('saved-settings-removed'):{ok:true};
    requireConfigured=true;
    if(!synchronous(state.preferences))return deny('settings-unavailable');
    const p=readAssistantPreferences(state.preferences);
    const match=assistantSubscription(p,{center:'stock',kind:'summary',codes:[],sectors:[],contentCategories:categories,
      // Existing pushAll/private queue still own manual/primary, quote, news,
      // quota and send authority. This flag cannot grant or bypass any of them.
      authorization:{authorized:privateAllowed}});
    return match.matches?{ok:true}:deny(match.reason);
  }
  const beforeSend=()=>{
    try{
      const checked=preferences();if(!checked.ok)return checked;
      const current=readSnapshot();
      if(!synchronous(current)||fingerprint(current)!==original)return deny('original-summary-snapshot-changed');
      return preferences();
    }catch{return deny('original-summary-or-settings-unavailable');}
  };
  // Bind a saved record at construction, before a caller can remove it and
  // accidentally reinterpret the pending message as a legacy subscription.
  beforeSend();
  return Object.freeze({private:true,beforeSend});
}

module.exports={stockSummaryOptions};
