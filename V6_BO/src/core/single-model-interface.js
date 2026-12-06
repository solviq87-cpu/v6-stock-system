'use strict';
const {createHash}=require('node:crypto');
// Share only within the same explicitly supplied adapter object. Neither an ID
// nor a matching prompt grants access to another adapter's private responses.
const adapters=new WeakMap();
const validTime=n=>Number.isSafeInteger(n)&&n>0;
const receipt=(mode,calls)=>Object.freeze({mode,adapterCalls:calls,scope:'explicit-adapter-process-local',inferenceCertified:false});
/** Exactly one explicitly supplied adapter; no built-in provider, credentials or automatic data transmission. */
function createSingleModelInterface({adapter=null,clock=Date.now}={}){
 if(adapter!==null&&(!adapter||typeof adapter.complete!=='function'||typeof adapter.id!=='string'||!adapter.id.trim()))throw Error('模型适配器无效');
 const id=adapter?.id,complete=adapter?.complete;
 let state=adapter&&adapters.get(adapter);
 if(adapter&&(!state||state.id!==id||state.complete!==complete)){
  state={id,complete,cache:new Map(),pending:new Map(),counts:{requests:0,cacheHits:0,inFlightJoins:0,adapterCalls:0,failures:0}};
  adapters.set(adapter,state);
 }
 const identity=request=>request?.reuseScope==null?null:
  typeof request.reuseScope==='string'&&/^[a-f0-9]{64}$/.test(request.reuseScope)?
   createHash('sha256').update(JSON.stringify([id,request.reuseScope,request.prompt])).digest('hex'):(()=>{throw Error('模型复用范围无效');})();
 return Object.freeze({
  status:()=>({configured:!!adapter,model:id||null,providers:adapter?1:0}),
  reuseStats:()=>Object.freeze({...state?.counts,scope:'explicit-adapter-process-local'}),
  discard(request){if(state){const key=identity(request);if(key)state.cache.delete(key);}},
  async complete(request){
   if(!adapter)return {status:'unavailable',reason:'尚未指定模型',text:null};
   if(adapter.id!==id||adapter.complete!==complete)throw Error('模型适配器已变化');
   if(!request||typeof request.prompt!=='string'||!request.prompt.trim()||Buffer.byteLength(request.prompt)>16384)throw Error('模型输入无效或超过16KB');
   const prompt=request.prompt,key=identity(request),at=clock();if(!validTime(at))throw Error('模型复用时点无效');
   state.counts.requests++;
   const hit=key&&state.cache.get(key);
   if(hit&&at<hit.completedAt)throw Error('模型复用时钟发生倒退');
   if(hit&&hit.completedAt<=at&&hit.until>at){state.counts.cacheHits++;return {...hit.value,reuse:receipt('cache',0)};}
   const flight=key&&state.pending.get(key);
   if(flight){
    if(at<flight.startedAt)throw Error('模型复用时钟发生倒退');
    state.counts.inFlightJoins++;
    try{return {...await flight.work,reuse:receipt('in-flight',0)};}
    catch(error){throw Object.assign(new Error(error.message,{cause:error}),{reuse:receipt('in-flight',0)});}
   }
   if(state.pending.size>=6)throw Error('已有模型研究正在执行');
   // Publish before invoking the adapter, including synchronous failures.
   const work=Promise.resolve().then(async()=>{
    let calls=0;
    try{
     if(adapter.id!==id||adapter.complete!==complete)throw Error('模型适配器已变化');
     state.counts.adapterCalls++;calls=1;
     const result=await complete.call(adapter,{prompt});
     if(!result||typeof result.text!=='string'||Buffer.byteLength(result.text)>65536)throw Error('模型响应无效');
     const completedAt=clock();if(!validTime(completedAt)||completedAt<at)throw Error('模型复用时钟发生倒退');
     if(adapter.id!==id||adapter.complete!==complete)throw Error('模型适配器已变化');
     const value=Object.freeze({status:'completed',model:id,text:result.text});
     if(key){state.cache.set(key,{value,completedAt,until:completedAt+300000});if(state.cache.size>48)state.cache.delete(state.cache.keys().next().value);}
     return value;
    }catch(error){state.counts.failures++;throw Object.assign(new Error(error?.message||'模型请求失败',{cause:error}),{reuse:receipt('executed',calls)});}
   }).finally(()=>{if(key)state.pending.delete(key);});
   if(key)state.pending.set(key,{work,startedAt:at});
   return {...await work,reuse:receipt('executed',1)};
  }
 });
}
module.exports={createSingleModelInterface};
