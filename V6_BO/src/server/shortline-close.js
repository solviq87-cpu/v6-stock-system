'use strict';
// A close review is not an intraday snapshot. Use a single complete board
// definition on both days and the retained Shanghai composite series only.
const {strongPositiveRate,sentimentCycle,trendTiming}=require('../../_shortline');
const {tradeDay,nextDay}=require('../core/learning-outcome-integrity');
const {createHash}=require('node:crypto');
const {archiveUntil}=require('../core/shortline-screening-receipt');
const safe={historicalOnly:true,canTrade:false,canNotify:false,decisionUsable:false,
 liveCertified:false,completeForScope:false,snapshotRetained:false};
const unique=rows=>rows?.length===1?rows[0]:null;
const validHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const received=(at,day,now)=>Number.isSafeInteger(at)&&at>=Date.parse(day+'T15:10:00+08:00')&&at<=now;
function sealed(state,date,now){
 const row=unique(state.market.filter(x=>x.date===date));
 const pool=unique(row?.structurePools?.filter(x=>x.provider==='ths-backfill'&&x.date===date));
 if(!pool||pool.complete!==true||pool.scope!=='同花顺沪深主板、创业板和科创板池'||
    pool.source!=='同花顺涨停聚焦'||!received(pool.knownAt,date,now)||!Array.isArray(pool.sealed)||
    !pool.sealed.length||pool.sealed.length!==pool.totalCount||
    !pool.sealed.every(r=>/^\d{6}$/.test(r?.code)&&typeof r.code==='string')||
    new Set(pool.sealed.map(x=>x.code)).size!==pool.totalCount||archiveUntil([row,pool,...pool.sealed],date,now)==null)return null;
 return pool;
}
function themeComparison(today,prior){
 const {groupPool}=require('../core/shortline-structure');
 const groups=p=>p.sealed.every(r=>Array.isArray(r.refs)&&r.refs.length&&
   r.refs.every(t=>t?.provider==='ths'&&t.kind==='theme'&&typeof t.name==='string'&&t.name.trim()))
   ?groupPool(p).filter(g=>g.kind==='theme'&&g.tagged===p.totalCount):[];
 const previous=groups(prior),current=groups(today);
 if(!previous.length||!current.length)return null;
 const byName=new Map(previous.map(g=>[g.name,g])),names=new Set(current.map(g=>g.name));
 return {day:today.date,priorDay:prior.date,source:today.source,scope:today.scope,
  prior:prior.totalCount,today:today.totalCount,knownAt:Math.max(prior.knownAt,today.knownAt),
  priorOnly:previous.filter(g=>!names.has(g.name)).map(g=>({name:g.name,prior:g.members.length})),
  rows:current.map(g=>{
   const old=byName.get(g.name),codes=new Set(old?.members.map(m=>m.code)||[]);
   return {name:g.name,prior:codes.size,today:g.members.length,continued:g.members.filter(m=>codes.has(m.code)).map(m=>m.code)};
  })};
}
function review(scan,archive,now=Date.now()){
 const {day,priorDay,benchmark:b}=scan||{},state=archive?.state,receipt=archive?.readReceipt;
 if(!day||!priorDay||!tradeDay(day)||nextDay(priorDay)!==day||!received(scan.knownAt,day,now)||
    !archive?.ok||state?.scope!=='live'||!Array.isArray(state.market)||!validHash(receipt?.sha256)||
    state.revision!==receipt.revision||b?.symbol!=='sh000001'||b.source!=='tencent-index'||
    !validHash(b.rawHash)||!received(b.retrievedAt,day,now)||!Array.isArray(b.records))return null;
 const window=b.records.slice(-21);
 if(window.length!==21||window.at(-1).tradeDate!==day||
    !window.every((r,i)=>Number.isFinite(r.shanghaiClose)&&r.shanghaiClose>0&&
      (i===0||nextDay(window[i-1].tradeDate)===r.tradeDate)))return null;
 const today=sealed(state,day,now),prior=sealed(state,priorDay,now);
 if(!today||!prior||today.previousDay!==priorDay)return null;
 const rate=strongPositiveRate(today.sealed,prior.sealed);
 const current=new Set(today.sealed.map(x=>x.code));
 const repeated=prior.sealed.map(x=>x.code).filter(code=>current.has(code)).sort();
 const cycle=sentimentCycle(rate,null),timing=trendTiming(window.map(r=>({close:r.shanghaiClose})));
 const evidence={source:today.source,scope:today.scope,priorDay,prior:prior.totalCount,today:today.totalCount,
  priorAt:prior.knownAt,todayAt:today.knownAt,repeated,revision:receipt.revision,archiveHash:receipt.sha256,
  index:b.symbol,indexSource:b.source,indexHash:b.rawHash,indexAt:b.retrievedAt,window:window.slice(-20)};
 const reviewId=createHash('sha256').update(JSON.stringify([scan.snapshotId,evidence])).digest('hex');
 return {ok:true,...safe,scope:'shortline-close-review',snapshotDay:day.replaceAll('-',''),snapshotId:scan.snapshotId,
  reviewId,generatedAt:now,knownAt:Math.max(scan.knownAt,prior.knownAt,today.knownAt,b.retrievedAt),
  themeComparison:themeComparison(today,prior),strongPositiveRate:rate,cycle:{stage:cycle.stage,tone:cycle.tone},timing,evidence,
  note:'仅按收盘原档复算情绪与择时，未恢复盘中精选或预选名单。'};
}
function priorSealReceipt(archive,previous,day,now){
 const state=archive?.state,receipt=archive?.readReceipt;
 if(!tradeDay(day)||!tradeDay(previous)||nextDay(previous)!==day||!archive?.ok||state?.scope!=='live'||
   !Array.isArray(state.market)||!validHash(receipt?.sha256)||state.revision!==receipt.revision)return null;
 const pool=sealed(state,previous,now);
 if(!pool)return null;
 const validUntil=archiveUntil([state.market.find(r=>r.date===previous),pool,...pool.sealed,receipt],previous,now);
 return validUntil==null?null:{codes:pool.sealed.map(r=>r.code),day:previous,knownAt:pool.knownAt,scope:pool.scope,
   source:pool.source,sha256:receipt.sha256,...(Number.isFinite(validUntil)?{validUntil}:{})};
}
module.exports={review,priorSealReceipt};
