'use strict';
const {normalizeDay}=require('./limit-reason-evidence');
const RETRY_MS=5*60*1000;
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<253402271999999;

function reviewSourceSession(value,now=Date.now()){
 const day=normalizeDay(value);
 if(!day||!stamp(now))throw Error('涨停证据日期或时钟无效');
 const china=new Date(now+28800000),today=china.toISOString().slice(0,10);
 if(day>today)throw Error('涨停证据交易日在未来');
 // 过去交易日始终使用收盘档，避免午夜把同一份休市资料切回盘中档并重复采集。
 return day.replaceAll('-','')+(day<today||china.getUTCHours()>=15?':close':':session');
}

function limitReviewVerificationDue(meta,attempt,now=Date.now()){
 if(!stamp(now)||attempt?.status==='checking')return false;
 // 时钟倒退或已有失败冷却时，不发起第二轮采集。
 if(attempt&&(!stamp(attempt.attemptedAt)||now<attempt.attemptedAt||
   attempt.finishedAt!=null&&(!stamp(attempt.finishedAt)||now<attempt.finishedAt||
    attempt.status!=='not-current-date'&&now-attempt.finishedAt<RETRY_MS)))return false;
 const day=normalizeDay(meta?.tradeDate),sources=Array.isArray(meta?.sources)?meta.sources:[];
 const ready=day&&meta.status==='ready'&&meta.providerComplete===true&&meta.partial!==true&&!(meta.heldRecordCount>0)&&
  ['eastmoney','cls'].every(name=>{
   const source=sources.find(row=>row?.source===name);
   return source?.status==='available'&&source.providerComplete===true&&normalizeDay(source.tradeDate)===day&&
    stamp(source.receivedAt)&&source.receivedAt<=now&&new Date(source.receivedAt+28800000).toISOString().slice(0,10)>=day&&
    Number.isSafeInteger(source.totalCount)&&source.totalCount>=0&&source.fetchedCount===source.totalCount&&source.uniqueCount===source.totalCount;
  });
 return !ready;
}

module.exports={RETRY_MS,reviewSourceSession,limitReviewVerificationDue};
