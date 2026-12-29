'use strict';
// Read-only fourteen-rule input projection. The existing next-plan universe,
// candidate ordering, thresholds and account/transaction paths remain unchanged.
const {quoteObservationView}=require('./quote-observation-view');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const {stamp,day,chinaDay,bounds,rejected,closeTime,retainedPoolRow,usableBoardReceipt}=require('./limit-receipt-gates');
function originalPoolRow(row,date,now){
 return retainedPoolRow(row,date,now)&&(now<closeTime(date)||row.receivedAt>=closeTime(date));
}
function originalQuote(row,date,now){
 return bounds(date,now)&&!rejected(row)&&typeof row?.quoteSource==='string'&&
  /^(eastmoney|tencent|sina|ths)(?:$|[-_:])/i.test(row.quoteSource.trim())&&
  stamp(row.quoteAt)&&chinaDay(row.quoteAt)===date&&stamp(row.receivedAt)&&row.receivedAt>=row.quoteAt&&row.receivedAt<=now&&
  quoteObservationView(row,now).missingReason!=='conflicting-quote-evidence';
}
// Eastmoney's lbc is the continuous board height. zttj.days (streak in
// our adapter) is the width of a statistical window, never a replacement
// for lbc. Missing window days are allowed; an impossible pair is not.
function validPoolHeight(row){
 return row.streakCont!==false&&
  (row.streak==null||Number.isSafeInteger(row.streak)&&row.streak>=1&&
   (row.limitUpCount==null||Number.isSafeInteger(row.limitUpCount)&&row.limitUpCount<=row.streak));
}
function projectStock(candidate,date,now){
 const r=candidate?.fourteenRaw;
 const bound=!!r&&r.code===candidate.code&&(originalPoolRow(r,date,now)||originalQuote(r,date,now)&&
  (now>=closeTime(date)?r.quoteAt>=closeTime(date):
   require('./market-snapshot-quote-time').chinaMarketWindowHint(now).window==='closing-auction-window'?
    r.quoteAt>=closeTime(date)-180000&&now-r.quoteAt<=require('./quote-observation-view').QUOTE_NOTIFY_MAX_AGE_MS:
    require('./quote-observation-view').baseQuoteEligibility(r,now).screeningEligible));
 const pool=bound&&originalPoolRow(r,date,now);
 const amount=k=>bound&&finite(r[k])&&r[k]>=0?r[k]:null;
 const count=k=>pool&&Number.isSafeInteger(r[k])&&r[k]>=0?r[k]:null;
 return {code:candidate.code,name:candidate.name,price:bound&&finite(r.price)&&r.price>0?r.price:null,
  pct:bound&&finite(r.pct)?r.pct:null,floatCap:amount('floatCap'),amount:amount('amount'),
  sealAmount:pool?amount('sealAmount'):null,limitUpCount:pool&&validPoolHeight(r)?count('limitUpCount'):null,breakCount:count('breakCount'),
  preClose:bound&&finite(r.preClose)&&r.preClose>0?r.preClose:null,
  amountUnit:bound?r.amountUnit:undefined,currency:bound?r.currency:undefined};
}
// A recovered directory is scoped to the exact array installed by this
// boot. Never promote it to live sector flow, notification or trading state.
const restoredPools=new WeakMap();
function retainSectorBatch(pool,capturedAt){
 if(Array.isArray(pool)&&pool.length&&pool.length<=6000&&stamp(capturedAt)){
  restoredPools.set(pool,{capturedAt,identities:pool.map(r=>[r?.code,r?.sector,r?.receivedAt])});
 }
}
function retainedSectors(pool,poolDate,date,now){
 const saved=restoredPools.get(pool),capturedAt=saved?.capturedAt;
 if(!stamp(capturedAt)||capturedAt>now||day(poolDate)!==date||chinaDay(capturedAt)!==date||
    pool.length!==saved.identities.length)return null;
 const receivedAt=pool[0]?.receivedAt,seen=new Set(),groups=Object.create(null);
 for(const [i,row] of pool.entries()){
  const [id,sector,stampAt]=saved.identities[i];
  if(row?.code!==id||row?.sector!==sector||row?.receivedAt!==stampAt)return null;
  const e=row?.poolEvidence;
  if(!originalPoolRow(row,date,now)||row.receivedAt!==receivedAt||receivedAt>capturedAt||
     typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||seen.has(row.code)||
     row.symbol!=null&&row.symbol!==row.code||[row,e,row.factEvidence].some(x=>x&&(x.withdrawn||x.retracted||x.superseded||x.invalidated||x.expired))||
     e?.scope!=='eastmoney-limit-up-pool'||e.source!=='em'||rejected(e)||day(e.tradeDate)!==date||
     day(e.requestedDay)!==date||e.receivedAt!==receivedAt||
     [e.reportedCount,e.returnedCount,e.uniqueCount].some(n=>n!==pool.length))return null;
  seen.add(row.code);
  if(typeof row.sector!=='string'||!row.sector.trim()||row.sector==='未知')continue;
  (groups[row.sector]??=[]).push(row);
 }
 return {groups,receipt:{source:'em',scope:'restored-limit-up-sectors',tradeDate:date,
   capturedAt,receivedAt,records:seen.size,canTrade:false,canNotify:false,canTrain:false}};
}
function projectSector(name,rows,groups,poolDate,meta,date,now,minCount){
 if(!name||name==='未知')return null;
 const same=(Array.isArray(rows)?rows:[]).filter(x=>x?.name===name&&!rejected(x)&&day(x.tradeDate)===date&&
  stamp(x.sourceTimestamp)&&chinaDay(x.sourceTimestamp)===date&&stamp(x.retrievedAt)&&x.sourceTimestamp<=x.retrievedAt&&x.retrievedAt<=now);
 const sec=same.length===1?same[0]:null;
 const members=day(poolDate)===date&&Array.isArray(groups?.[name])?groups[name]:[];
 const codes=new Set(members.filter(x=>originalPoolRow(x,date,now)&&x.sector===name&&/^\d{6}$/.test(x.code)).map(x=>x.code));
 // A partial provider group can support the existing positive threshold, not
 // certify an absence or a below-threshold count. Never treat a missing group as 0.
 // The review union's completeness is not certification of this mapped
 // sector's membership or of all excluded/retained records.
 const ztCount=Number.isSafeInteger(minCount)&&codes.size>=minCount?codes.size:null;
 return {name,ztCount,observedZtCount:codes.size,pct:sec&&finite(sec.pct)?sec.pct:null,mainInflow:sec&&finite(sec.mainInflow)?sec.mainInflow:null};
}
function projectAuction(snapshot,code,date,now){
 if(day(snapshot?.date)!==date||snapshot.amtReliable!==true||snapshot.phase!==3)return null;
 const rows=(Array.isArray(snapshot.strong)?snapshot.strong:[]).filter(x=>x?.code===code);
 if(rows.length!==1)return null;
 const r=rows[0],e=r.fourteenAuctionEvidence;
 if(!e||!originalQuote(e,date,now)||e.code!==code||!finite(e.amount)||e.amount<0||!finite(e.pct))return null;
 const open=Date.parse(date+'T09:25:00+08:00'),end=Date.parse(date+'T09:30:00+08:00');
 if(e.quoteAt<open||e.quoteAt>=end)return null;
 return {auctionAmount:e.amount,auctionPct:e.pct};
}
function historyGap(code,rows,meta,date,now,session){
 const snapshot=meta?.snapshot;
 if([snapshot?.code,snapshot?.symbol].some(id=>id!=null&&id!==code))return 'identity';
 if(!Array.isArray(rows)||!rows.length)return 'absent';
 if(rows.at(-1)?.date!==date||meta?.targetDate!==date)return 'session';
 if(rows.length<60)return 'short';
 if(meta.cacheLayer==='partial-source')return 'partial';
 if(!['memory','disk','source'].includes(meta.cacheLayer))return 'held';
 return usableKline(rows,meta,date,now,session)?null:'invalid';
}

function usableKline(rows,meta,date,now,session){
 if(!bounds(date,now)||!Array.isArray(rows)||rows.length<60||rows.at(-1)?.date!==date||meta?.targetDate!==date||
  !['memory','disk','source'].includes(meta.cacheLayer))return false;
 // Each historical bar must itself have a distinct, ordered original day.
 // Checking only the tail admitted repeated or future-dated rows as 60 bars.
 let previous=null;
 for(const row of rows){
  if(!row||day(row.date)!==row.date||row.date>date||previous!==null&&row.date<=previous||
     !finite(row.close)||row.close<=0||rejected(row)||
     ['withdrawn','retracted','revoked','expired','invalidated','superseded'].some(k=>row[k]===true))return false;
  if([0,6].includes(new Date(row.date+'T00:00:00Z').getUTCDay())||session&&session(row.date)!==true)return false;
  previous=row.date;
 }
 const at=meta.snapshot?.receivedAt,final=Date.parse(date+'T15:10:00+08:00');
 const {dailyEvidenceAvailable,dailyKlineResearchEvidenceValid}=require('./kline-source-continuity');
 if(!stamp(at)||at>now||chinaDay(at)<date||rejected(meta.snapshot)||
    !dailyEvidenceAvailable(meta.snapshot,at)||rows.some(r=>!dailyEvidenceAvailable(r,at)))return false;
 if(now>=final&&(at<final||!dailyKlineResearchEvidenceValid(meta.snapshot,{rows,observedAt:at,now})))return false;
 return true;
}
function seatEvidence(map,code,date,now){
 const batch=map?.lhbEvidence,r=map?.get(code),d=day(r?.sourceTradeDate);
 if(!bounds(date,now)||!d||d>date||!r||rejected(r)||rejected(batch)||!batch?.complete||
    r.source!=='eastmoney'||batch.source!==r.source||day(batch.requestedDate)!==d||
    day(batch.sourceTradeDate)!==d||r.receivedAt!==batch.receivedAt||!stamp(r.receivedAt)||
    r.receivedAt<closeTime(d)||r.receivedAt>now||r.code!=null&&r.code!==code)return null;
 return r;
}
function projectTicks(ticks,code,date,now){
 return !rejected(ticks)&&ticks?.code===code&&day(ticks.tradeDate)===date&&stamp(ticks.receivedAt)&&ticks.receivedAt<=now&&
  chinaDay(ticks.receivedAt)>=date?ticks:null;
}

module.exports={originalPoolRow,originalQuote,validPoolHeight,retainSectorBatch,retainedSectors,
 historyGap,seatEvidence,projectStock,projectSector,projectAuction,usableKline,projectTicks};
