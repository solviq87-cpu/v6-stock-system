'use strict';

const {normalizeAssistantDispatchPolicy,takeAssistantReservationContinuation}=require('./investment-assistant-runtime');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
function synchronous(value){
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
  return true;
}
function freeze(value){
  if(object(value)||Array.isArray(value)){for(const item of Object.values(value))freeze(item);Object.freeze(value);}
  return value;
}

// A policy's serializable priority is diagnostic data, not an exemption. The
// original sender accepts only a one-use capability issued after the same
// current policy review used by preview and dispatch. Capabilities are never
// persisted or returned through HTTP and do not survive process replacement.
function createAssistantSendAuthority({review,now=Date.now}={}){
  if(typeof review!=='function'||typeof now!=='function')throw TypeError('assistant send authority dependencies');
  const grants=new WeakMap();
  function current(grant,text){
    try{
      const at=now();
      if(!stamp(at)||at<grant.lastAt||at>=grant.expiresAt||text!==grant.text)return false;
      grant.lastAt=at;
      const ready=grant.beforeSend();
      if(!synchronous(ready)||ready!==true&&ready?.ok!==true)return false;
      const reviewedAt=now();
      if(!stamp(reviewedAt)||reviewedAt<grant.lastAt||reviewedAt>=grant.expiresAt)return false;
      grant.lastAt=reviewedAt;
      let continuationVerified=false;
      const value=review(grant.event,{text,now:reviewedAt,eventId:grant.eventId,report:grant.report,
        ...(grant.continuation?{verifyReservationContinuation:proof=>{
          const accepted=grant.continuation(proof);
          if(accepted===true)continuationVerified=true;
          return accepted;
        }}:{})});
      if(!synchronous(value)||grant.continuation&&!continuationVerified)return false;
      const completedAt=now();
      if(!stamp(completedAt)||completedAt<grant.lastAt||completedAt>=grant.expiresAt)return false;
      grant.lastAt=completedAt;
      const policy=normalizeAssistantDispatchPolicy(value,grant.eventId,completedAt);
      return policy?.decision==='allow'&&policy.privacy==='private'&&policy.category!=='C'&&
        JSON.stringify(policy)===grant.policyJson;
    }catch{return false;}
  }
  function issue(text,options){
    try{
      const at=now();
      if(typeof text!=='string'||!text||Buffer.byteLength(text,'utf8')>64000||!stamp(at)||
        !object(options)||options.private!==true||options.public===true||
        typeof options.beforeSend!=='function'||!object(options.assistantEvent)||!object(options.assistantReport)||
        options.assistantEventId!==options.assistantEvent.eventId||!stamp(options.expiresAt)||options.expiresAt<=at||
        !stamp(options.assistantReport.expiresAt))
        return null;
      const policy=normalizeAssistantDispatchPolicy(options.assistantPolicy,options.assistantEventId,at);
      if(policy?.decision!=='allow'||policy.privacy!=='private'||policy.category==='C'||
        !policy.sourcePolicy||policy.sourcePolicy.purpose==='account_otp'||
        options.expiresAt>policy.expiresAt||options.expiresAt>options.assistantReport.expiresAt)return null;
      const continuation=takeAssistantReservationContinuation(options.beforeSend);
      if(continuation===false)return null;
      const grant={text,eventId:options.assistantEventId,event:freeze(structuredClone(options.assistantEvent)),
        report:freeze(structuredClone(options.assistantReport)),expiresAt:options.expiresAt,
        policy,policyJson:JSON.stringify(policy),priority:policy.priority,beforeSend:options.beforeSend,continuation,lastAt:at,
        exempt:policy.priority==='P0'&&policy.sourcePolicy.priority==='P0'&&
          policy.sourcePolicy.urgent===true&&policy.sourcePolicy.bypassOrdinaryQuota===true};
      if(!current(grant,text))return null;
      const token=Object.freeze(Object.create(null));
      grants.set(token,grant);return token;
    }catch{return null;}
  }
  function claim(token,text){
    const grant=object(token)?grants.get(token):null;
    if(!grant)return null;
    grants.delete(token);
    if(!current(grant,text))return null;
    let revoked=false;
    const beforeSend=()=>{
      if(revoked||!current(grant,text)){revoked=true;return {ok:false,why:'assistant-send-approval-revoked'};}
      return {ok:true};
    };
    return Object.freeze({ok:true,eventId:grant.eventId,policy:grant.policy,priority:grant.priority,bypassOrdinaryQuota:grant.exempt,
      bypassQuietHours:grant.exempt,beforeSend});
  }
  return Object.freeze({issue,claim});
}

module.exports={createAssistantSendAuthority};
