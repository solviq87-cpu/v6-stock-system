'use strict';

const {assistantSubscription}=require('../core/investment-assistant-preferences');
const revisionOk=value=>Number.isSafeInteger(value)&&value>=0;
function synchronous(value){
 if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
 return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
// This narrows only ordinary research review notices. Original role, book,
// subscription and factor-risk authority remain with their existing owners.
function readReviewNoticeConfiguration(reader,requireConfigured=false){
 const deny={allowed:false,configured:null,revision:null};
 if(reader===undefined)return requireConfigured?deny:{allowed:true,configured:false,revision:null};
 try{
  if(typeof reader!=='function')return deny;
  const value=reader();
  if(!synchronous(value)||typeof value.configured!=='boolean'||!revisionOk(value.revision))return deny;
  if(value.configured===false)return {allowed:!requireConfigured&&value.preferences===undefined,configured:false,revision:null};
  if(!synchronous(value.preferences))return {...deny,configured:true};
  return {configured:true,revision:value.revision,allowed:assistantSubscription(value.preferences,
   {center:'research',kind:'summary',contentCategories:['research'],authorization:{authorized:true}}).matches===true};
 }catch{return deny;}
}
function reviewNoticeMatches(captured,current){
 if(current?.allowed!==true)return false;
 // Pre-upgrade records keep their retry behavior only for legacy users who
 // have never saved assistant preferences. A configured user needs a binding.
 if(captured===undefined)return current.configured===false;
 if(!captured||captured.allowed!==true||typeof captured.configured!=='boolean')return false;
 if(captured.configured)return current.configured===true&&revisionOk(captured.revision)&&captured.revision===current.revision;
 return current.configured===false&&captured.revision===null;
}
function projectReviewNotices(result,current){
 if(!result||!Array.isArray(result.notices))return result;
 return {...result,notices:result.notices.map(n=>n.type==='review'?{...n,muted:n.muted===true||!reviewNoticeMatches(n.reviewAuthority,current)}:n)};
}
module.exports={readReviewNoticeConfiguration,reviewNoticeMatches,projectReviewNotices};
