'use strict';
// The cursor authority stays in the HTTP process. Never give a credential,
// a signing key, a session identifier or a caller-provided path to a worker.
const crypto=require('node:crypto');
const {isAShareCalendarDate:valid,aShareCalendarDate:day}=require('../core/a-share-calendar');
function createHistoryReader({run,clock=Date.now}){
 const key=crypto.randomBytes(32);
 const invalid={ok:false,httpStatus:400,status:'invalid-scope',error:'请指定有效交易日期及分页条数'};
 const changed={ok:false,httpStatus:409,status:'snapshot-changed',error:'原档或会话已变化，请从第一页重新读取'};
 const denied={ok:false,httpStatus:403,locked:true,status:'access-denied',error:'需要当前所有者会话'};
 const unavailable={ok:false,httpStatus:503,status:'unavailable',error:'暂时无法完整读取原档，请稍后重试'};
 function tag(credential,tradeDate,limit,id,offset){
  return crypto.createHmac('sha256',key).update(JSON.stringify([credential,tradeDate,limit,id,offset])).digest('base64url');
 }
 return async function read(query,{credential,connected,roots}){
  if(typeof credential!=='string'||!credential||!connected())return denied;
  const now=clock(),tradeDate=query.get('day'),size=query.get('limit')??'25';
  if(query.get('scope')!=='strategies'||[...query.keys()].some(k=>!['scope','day','limit','cursor'].includes(k)||query.getAll(k).length!==1)||
    !valid(tradeDate)||tradeDate>day(now)||!/^(?:[1-9]\d?|100)$/.test(size))return invalid;
  const limit=Number(size);
  let offset=0,expectedSnapshot;
  if(query.has('cursor')){
   const fields=/^([a-f0-9]{64})\.([1-9]\d{0,3})\.([A-Za-z0-9_-]{43})$/.exec(query.get('cursor'));
   if(!fields)return invalid;
   offset=Number(fields[2]);expectedSnapshot=fields[1];
   const expected=tag(credential,tradeDate,limit,expectedSnapshot,offset);
   if(!crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(fields[3])))return changed;
  }
  try{
   const result=await run({action:'strategy-matches-read',options:{...roots,tradeDate,limit,offset,expectedSnapshot,now}},{connected});
   if(!connected()||result?.httpStatus===403)return denied;
   if(result?.ok!==true)return unavailable;
   const page=result.result;
   if(page?.status==='snapshot-changed'||offset&&expectedSnapshot!==page?.snapshotId)return changed;
   if(!page?.ok||page.scope!=='strategies'||page.tradeDate!==tradeDate||page.limit!==limit||page.offset!==offset||
      page.canTrade!==false||page.canNotify!==false||page.canTrain!==false||page.researchOnly!==true||
      !/^[a-f0-9]{64}$/.test(page.snapshotId)||!Array.isArray(page.items)||page.items.length>limit||
      (page.status==='unavailable'?page.totalStocks!==null||page.totalSignals!==null||page.items.length||offset||page.hasMore:
       page.status!=='recorded'||!page.items.length||!Number.isSafeInteger(page.totalStocks)||page.totalStocks>10000||
       !Number.isSafeInteger(page.totalSignals)||page.totalSignals<page.totalStocks||
       offset+page.items.length>page.totalStocks||page.hasMore!==(offset+page.items.length<page.totalStocks)))return unavailable;
   const {nextOffset,...response}=page;
   if(page.hasMore?nextOffset!==offset+page.items.length:nextOffset!==null)return unavailable;
   const nextCursor=page.hasMore?[page.snapshotId,nextOffset,tag(credential,tradeDate,limit,page.snapshotId,nextOffset)].join('.'):null;
   return {...response,nextCursor};
  }catch{return connected()?unavailable:denied;}
 };
}
module.exports={createHistoryReader};
