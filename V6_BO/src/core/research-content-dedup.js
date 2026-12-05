'use strict';
// L01 内容指纹与引用去重（离线研究/存储辅助）。
// 相同原始字节共享一个不可变内容对象（sha256 寻址），但每次抓取独立
// 保留引用元数据（来源、时点、权限范围、用途）。去重只在内容完全一致
// 时发生：两只证券、两个交易日或不同授权范围即使字节相同也仅共享存储，
// 引用互不合并且可独立核对；内容不同绝不合并。
const crypto=require('node:crypto');
const {snapshot}=require('./research-json-value');
const {isDeepStrictEqual}=require('node:util');
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
function createContentDedupRegistry({maxContents=100000,maxRefsPerContent=10000}={}){
 if(!Number.isSafeInteger(maxContents)||maxContents<0||!Number.isSafeInteger(maxRefsPerContent)||maxRefsPerContent<0)throw Error('invalid content dedup budget');
 const refs=new Map();
 const contents=new Map(); // hash -> {bytes, refs: Map(refId -> meta)}
 const hashOf=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
 return {
  put(refId,bytes,meta){
   if(!id(refId)||!Buffer.isBuffer(bytes)||!bytes.length)return {status:'unknown',reason:'invalid-put'};
   let copy;
   try{copy=snapshot(meta);}catch{return {status:'unknown',reason:'invalid-meta'};}
   if(!copy||!Object.hasOwn(copy,'source')||!Object.hasOwn(copy,'fetchedAt')||!Object.hasOwn(copy,'scope')||!Object.hasOwn(copy,'purpose')||!id(copy.source)||!time(copy.fetchedAt)||!id(copy.scope)||!id(copy.purpose))return {status:'unknown',reason:'invalid-meta'};
   const hash=hashOf(bytes);
   const old=refs.get(refId);
   if(old&&(old!==hash||!isDeepStrictEqual(contents.get(old).refs.get(refId),copy)))return {status:'unknown',reason:'ref-id-conflict'};
   let entry=contents.get(hash);
   if(!entry){
    if(contents.size>=maxContents)return {status:'unknown',reason:'content-budget'};
    if(maxRefsPerContent===0)return {status:'unknown',reason:'ref-budget'};
    entry={bytes:Buffer.from(bytes),refs:new Map()};contents.set(hash,entry);
   }
   if(entry.refs.size>=maxRefsPerContent&&!entry.refs.has(refId))return {status:'unknown',reason:'ref-budget'};
   if(entry.refs.has(refId)){
    const prev=entry.refs.get(refId);
    if(!isDeepStrictEqual(prev,copy))return {status:'unknown',reason:'ref-id-conflict'}; // 同引用不同元数据属冲突
    return {status:'ok',contentId:hash,deduplicated:true};
   }
   entry.refs.set(refId,copy);refs.set(refId,hash);
   return {status:'ok',contentId:hash,deduplicated:entry.refs.size>1};
  },
  // 读取：返回内容与该引用自己的元数据；拿不到别的引用
  read(refId){
   const hash=refs.get(refId),entry=contents.get(hash);
   if(entry)return {status:'ok',contentId:hash,bytes:Buffer.from(entry.bytes),meta:entry.refs.get(refId)};
   return {status:'unknown',reason:'ref-not-found'};
  },
  refsOf(contentId){
   const e=contents.get(contentId);
   if(!/^[a-f0-9]{64}$/.test(contentId||'')||!e)return {status:'unknown',reason:'content-not-found'};
   return {status:'ok',refs:[...e.refs.entries()].map(([refId,meta])=>({...meta,refId}))};
  },
  verify(refId,expectedBytes){
   if(!Buffer.isBuffer(expectedBytes))return {status:'unknown',reason:'invalid-expected-bytes'};
   const r=this.read(refId);
   if(r.status!=='ok')return r;
   return {status:hashOf(expectedBytes)===r.contentId?'ok':'unknown',reason:hashOf(expectedBytes)===r.contentId?null:'content-mismatch',contentId:r.contentId};
  },
  stats(){return {contents:contents.size,refs:[...contents.values()].reduce((s,e)=>s+e.refs.size,0)};}
 };
}
module.exports={createContentDedupRegistry};
