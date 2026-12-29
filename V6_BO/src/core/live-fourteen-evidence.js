'use strict';
const {sameQuotedPrice}=require('./kline-source-continuity');
// Read-only fourteen-rule input projection. The existing next-plan universe,
// candidate ordering, thresholds and account/transaction paths remain unchanged.
const {quoteObservationView}=require('./quote-observation-view');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
function day(value){
 if(typeof value!=='string')return null;
 const d=/^\d{8}$/.test(value)?value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):value;
 return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d?d:null;
}
const chinaDay=at=>stamp(at)?new Date(at+28800000).toISOString().slice(0,10):null;
function bounds(date,now){return day(date)===date&&stamp(now)&&date<=chinaDay(now);}
// Observation-only output does not excuse artificial or conflicting inputs.
const rejected=row=>!!row&&(
 ['simulated','synthetic','fixture','mock','imported','readOnlyBackup','sourceConflict','conflict'].some(k=>row[k]===true)||
 row.evidenceStatus==='conflict'||row.quoteStatus==='conflict'||
 [row.quoteSource,row.source,row.quoteMode,row.mode].some(v=>typeof v==='string'&&/simulat|synthetic|fixture|mock|replay|backtest|demo|import|readOnlyBackup|(?:^|[-_.:/\s])test(?:$|[-_.:/\s])/i.test(v))
);
const closeTime=date=>Date.parse(date+'T15:00:00+08:00');
function retainedPoolRow(row,date,now){
 const f=row?.factEvidence;
 return bounds(date,now)&&!rejected(row)&&!rejected(f)&&row?.src==='em'&&row.sourceDateStatus==='matched'&&day(row.sourceTradeDate)===date&&
  day(row.tradeDate)===date&&f?.kind==='provider-limit-up-pool-record'&&f.source==='em'&&day(f.tradeDate)===date&&
  stamp(row.receivedAt)&&row.receivedAt<=now&&chinaDay(row.receivedAt)>=date&&f.observedAt===row.receivedAt;
}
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
// All producers publish to the same board. A timer and a manual read
// must see the same in-flight batch; release its slot even on rejection.
const activeScans=new WeakMap();
function sharedScan(state,start){
 const pending=activeScans.get(state);
 if(pending)return pending;
 const task=Promise.resolve().then(start).finally(()=>activeScans.delete(state));
 activeScans.set(state,task);
 return task;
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
// Read the provider's sealed-board facts only for retrospective rules 9 and 11.
// Stored observations cannot attest to today's feed, or to an original signal.
// Provider industry and the strategy's mapped theme are different facts.
// Retained provider labels explain a close, but never regenerate a theme.
function sectorReceipts(row,rows,archive,date,now){
 const receivedAt=row.receivedAt,batch=row.poolEvidence,reportedCount=batch.reportedCount;
 const {dailyEvidenceAvailable}=require('./kline-source-continuity');
 const memberName=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=80&&
  !['未知','--','-','未分类','其他板块'].includes(s);
 const sameReceipt=x=>x?.src==='em'&&x.sourceDateStatus==='matched'&&day(x.tradeDate)===date&&
  day(x.sourceTradeDate)===date&&x.receivedAt===receivedAt&&memberName(x.name)&&finite(x.price)&&x.price>0&&
  (x.clsObservation?.price==null||x.clsObservation.price===x.price)&&
  [x,x.poolEvidence].every(v=>!rejected(v)&&dailyEvidenceAvailable(v,now))&&
  ['source','scope','tradeDate','requestedDay','receivedAt','reportedCount','returnedCount','uniqueCount']
   .every(k=>x.poolEvidence[k]===batch[k]);
 const byCode=new Map(rows.map(r=>[r.code,r]));
 const sameSource=x=>x.canTrade===false&&x.canNotify===false&&sameReceipt(x);
 const group=(name,scope,items)=>({name,scope,tradeDate:date,receivedAt,reportedCount,
  members:items.map(({code,name})=>({code,name}))});
 const tags=memberName(row.sector)?rows.filter(x=>x.sector===row.sector):[];
 const industry=tags.length&&tags.every(sameSource)?group(row.sector,'eastmoney-limit-up-pool',tags):null;
 const partial={industry,strategySector:null};
 if(!archive.groups||day(archive.groupDay)!==date||row.heldRecord===true||archive.meta.status==='retained'||
    archive.meta.currentSourceConfirmed===false)return partial;
 // Only accept a process's actual mapped members. Require the same dated
 // underlying EM records and source facts, not a second grouping by label.
 const entries=Object.entries(archive.groups).filter(([,xs])=>Array.isArray(xs)&&xs.some(x=>x?.code===row.code));
 if(entries.length!==1)return partial;
 const [name,items]=entries[0];
 const {countsInZtTally}=require('../../analysis');
 if(!memberName(name)||items.length>reportedCount||new Set(items.map(x=>x?.code)).size!==items.length||
    !items.every(x=>{
     const src=byCode.get(x?.code);
     return src&&sameSource(src)&&src.heldRecord!==true&&src.currentSourceConfirmed!==false&&
      src.strategyExcluded!==true&&x.strategyExcluded!==true&&x.heldRecord!==true&&
      x.name===src.name&&x.sector===name&&x.price===src.price&&countsInZtTally(x.name)&&
      sameReceipt(x)&&originalPoolRow(x,date,now)&&dailyEvidenceAvailable(x.factEvidence,now);
    }))return partial;
 const threshold=require('../../myrules').DEFAULTS.secZtMin;
 const sector=projectSector(name,[],archive.groups,date,archive.meta,date,now,threshold);
 if(!sector||sector.observedZtCount!==items.length)return partial;
 return {industry,strategySector:{...group(name,'mapped-strategy-sector',items),threshold,ztCount:sector.ztCount}};
}
function archivedBoard(code,date,price,archive,now){
 const meta=archive?.meta,list=archive?.rows;
 if(!Array.isArray(list)||!meta||day(meta.tradeDate)!==date||rejected(meta))return null;
 const selected=list.filter(r=>r?.code===code);
 if(selected.length!==1)return null;
 const row=selected[0],batch=row.poolEvidence,received=row.receivedAt;
 const source=require('./limit-review-pool').eastmoneyPoolReceipt(meta,date,now);
 const {dailyEvidenceAvailable}=require('./kline-source-continuity');
 if(row.src!=='em'||row.canTrade!==false||row.canNotify!==false||row.price!==price||
    row.sourceDateStatus!=='matched'||day(row.tradeDate)!==date||day(row.sourceTradeDate)!==date||
    !source||source.receivedAt!==received||
    !stamp(received)||chinaDay(received)!==date||received<closeTime(date)||received>now||
    batch?.source!=='em'||batch.scope!=='eastmoney-limit-up-pool'||day(batch.tradeDate)!==date||
    day(batch.requestedDay)!==date||batch.receivedAt!==received||
    !Number.isSafeInteger(batch.reportedCount)||batch.reportedCount<1||batch.reportedCount!==batch.returnedCount||
    batch.uniqueCount!==batch.reportedCount||source.totalCount!==batch.reportedCount||
    [row,meta,source,batch].some(x=>rejected(x)||!dailyEvidenceAvailable(x,now))||
    row.clsObservation?.price!=null&&row.clsObservation.price!==price||
    !validPoolHeight(row))return null;
 const rows=list.filter(r=>r?.src==='em'&&r.poolEvidence?.receivedAt===received&&day(r.tradeDate)===date);
 if(!require('./limit-review-pool').auditLimitPoolRows(rows,{totalCount:batch.reportedCount}).providerComplete)return null;
 const money=k=>finite(row[k])&&row[k]>=0&&[row.amountUnit,row.currency].every(x=>x==null||['CNY','yuan','元'].includes(x))?row[k]:null;
 const count=k=>Number.isSafeInteger(row[k])&&row[k]>=0?row[k]:null;
 return {code,tradeDate:date,price,source:'eastmoney',receivedAt:received,retained:row.heldRecord===true||source.status==='retained'||meta.status==='retained',
   ...sectorReceipts(row,rows,source.status==='retained'?{}:archive,date,now),
   windowDays:count('streak'),limitUpCount:count('limitUpCount')||null,breakCount:count('breakCount'),sealAmount:money('sealAmount'),amount:money('amount')};
}
function originalDailyBar(code,history,bar,now,delayed=false){
 const date=day(bar?.date);
 if(!date||!stamp(now)||!stamp(history?.receivedAt)||
    history.receivedAt>now||history.receivedAt<closeTime(date)||(history.src!=='tx'&&!(delayed&&history.src==='ths'))||
    history.adjust!=='qfq'||history.frequency!=='1d'||history.complete===false||
    bar.period!=='day'||bar.periodComplete!==true||bar.volumeStatus!=='reported'||
    !Number.isSafeInteger(bar.volumeShares)||bar.volumeShares<=0||!finite(bar.close)||bar.close<=0)return null;
 const {dailyEvidenceAvailable,dailySecurityIdentity,dailyKlineMetadataValid,dailyKlineResearchEvidenceValid}=require('./kline-source-continuity');
 if(dailySecurityIdentity(history,code)!=='matched'||!dailyKlineMetadataValid(history,{expectedBasis:'qfq'}))return null;
 const selected=history.rows.filter(r=>r.date===date);
 if(selected.length!==1||!dailyKlineResearchEvidenceValid(history,{rows:selected,observedAt:history.receivedAt,now})||
    [history,bar,selected[0]].some(x=>rejected(x)||!dailyEvidenceAvailable(x,history.receivedAt)))return null;
 const original=require('./stock-measurements').dailyBar(selected[0],history);
 if(['open','high','low','close','volumeShares','volumeStatus','amountStatus','amountYuan','turnover']
     .some(key=>original[key]!==bar[key])||selected[0].turnover!=null&&original.turnover==null)return null;
 return original;
}
// Display-only supplement. The pool and the selected bar have separate
// first-known times. Never write it back to historical bars or rank inputs.
function archivedDailyMeasures(code,history,bar,archive,now){
 const date=day(bar?.date);
 if(!date||day(archive?.meta?.tradeDate)!==date)return null;
 const original=originalDailyBar(code,history,bar,now);
 if(!original)return null;
 const {dailyEvidenceAvailable}=require('./kline-source-continuity');
 const board=archivedBoard(code,date,bar.close,archive,now);
 if(!board)return null;
 const row=archive.rows.find(r=>r.code===code);
 const batch=require('./limit-review-pool').eastmoneyPoolReceipt(archive.meta,date,now);
 if(!batch||![archive.meta,batch,row,row.poolEvidence].every(v=>dailyEvidenceAvailable(v,board.receivedAt))||
    row.amountMethod!=null&&row.amountMethod!=='reported'||row.amountStatus!=null&&row.amountStatus!=='reported'||
    row.amountYuan!=null&&row.amountYuan!==board.amount||
    row.symbol!=null&&row.symbol!==code||row.floatCapUnit!=null&&row.floatCapUnit!=='CNY'||
    row.turnoverUnit!=null&&!['%','percent'].includes(row.turnoverUnit)||
    row.priceBasis!=null&&row.priceBasis!=='unadjusted'||row.turnoverConflict||row.amountConflict||
    row.floatCapConflict||!finite(row.floatCap)||row.floatCap<=0||!finite(row.turnover)||row.turnover<=0||
    !(board.amount>0)||!['missing','estimate','reported'].includes(bar.amountStatus))return null;
 // Validate the *reported* percentage against same-day volume, pool close
 // and float cap. Never infer it when hs is missing, nor mix today's shares.
 const check=bar.volumeShares*board.price/row.floatCap*100;
 if(!finite(check)||Math.round(check*100)!==Math.round(row.turnover*100)||
    original.turnover!=null&&Math.round(original.turnover*100)!==Math.round(row.turnover*100)||
    bar.amountYuan!=null&&bar.amountYuan!==board.amount)return null;
 const amountYuan=bar.amountYuan==null?board.amount:null;
 const turnover=bar.turnover==null?row.turnover:null;
 if(amountYuan==null&&turnover==null)return null;
 return {code,tradeDate:date,source:'eastmoney',scope:'eastmoney-limit-up-pool',historySource:'tx',
  price:board.price,volumeShares:bar.volumeShares,floatCapYuan:row.floatCap,reportedTurnover:row.turnover,
  turnover,turnoverUnit:'percent',amountYuan,amountUnit:'CNY',receivedAt:board.receivedAt,
  historyReceivedAt:history.receivedAt,availableAt:Math.max(board.receivedAt,history.receivedAt),checkedAt:now,
  retrospective:true,canTrade:false,canNotify:false,canTrain:false};
}

// View over the version already bound by marketSnapshotRuntime.save/observeRecovery.
// Never renew the batch, feed the chart, or treat same-provider agreement as independent.
function marketCloseMeasures(code,history,bar,batch,now,session){
 return reconcileClose(code,history,bar,batch,now,session,false);
}
// Late retrieval is an independent retrospective receipt. The original
// published-batch entry point continues to require same-session clocks.
function delayedCloseMeasures(code,history,bar,quotes,now,session,turnoverCheck){
 if(!Array.isArray(quotes)||!day(bar?.date))return null;
 const rows=quotes.filter(x=>x?.code===code);
 if(rows.length!==1||rows[0].canTrade!==false||rows[0].canNotify!==false||
    chinaDay(rows[0].receivedAt)<=bar.date||chinaDay(history?.receivedAt)<=bar.date)return null;
 const measure=reconcileClose(code,history,bar,{rows,at:rows[0].receivedAt},now,session,true,turnoverCheck);
 if(!measure)return null;
 const {publishedAt,snapshotVersion,...facts}=measure;
 return {...facts,delayedReceipt:true,receiptBasis:'later-retrieval-only'};
}
// The scan has already re-read its immutable bar hash. A same-session
// archive is neither the published live batch nor a later retrieval.
function scanCloseMeasures(code,bar,archive,now,session){
 const {history,quote,snapshotId,turnoverCheck}=archive||{};
 const date=day(bar?.date);
 if(!date||!quote||quote.code!==code||quote.tradeDate!==date||quote.canTrade!==false||
    quote.canNotify!==false||typeof snapshotId!=='string'||!/^[a-f0-9]{24}$/.test(snapshotId))return null;
 if(chinaDay(quote.receivedAt)!==date||chinaDay(history?.receivedAt)!==date)
  return delayedCloseMeasures(code,history,bar,[quote],now,session,turnoverCheck);
 if(quote.receivedAt<closeTime(date)||history.receivedAt<closeTime(date)+600000||
    turnoverCheck||history.amountMethod!=='reported'||bar.amountStatus!=='reported')return null;
 const checked=reconcileClose(code,history,bar,{rows:[quote],at:quote.receivedAt},now,session,true);
 if(!checked)return null;
 const {publishedAt,snapshotVersion,...facts}=checked;
 return {...facts,delayedReceipt:false,receiptBasis:'same-day-close-archive'};
}
function reconcileClose(code,history,bar,batch,now,session,archiveRead,turnoverCheck){
 const date=bar?.date,publishedAt=batch?.at,historyReceivedAt=history?.receivedAt;
 if(!archiveRead&&(chinaDay(publishedAt)!==date||chinaDay(historyReceivedAt)!==date||
    typeof batch?.snapshotVersion!=='string'||!/^[a-f0-9]{64}$/.test(batch.snapshotVersion)))return null;
 if(!bounds(date,now)||!stamp(publishedAt)||publishedAt>now||
    typeof session!=='function'||!session(date)||!Array.isArray(batch.rows)||rejected(batch)||
    bar.code!=null&&bar.code!==code||bar.symbol!=null&&bar.symbol!==code)return null;
 const {dailyEvidenceAvailable,dailyProviderRowsValid,dailyKlineMetadataValid}=require('./kline-source-continuity');
 const {closingReceiptOK}=require('./closing-market-receipt');
 if(!closingReceiptOK(batch,publishedAt,code))return null;
 const original=originalDailyBar(code,history,bar,now,archiveRead);
 if(!original||!dailyProviderRowsValid(history.rows,now)||!dailyKlineMetadataValid(bar,{expectedBasis:'qfq'})||
    !['estimate','reported','missing'].includes(original.amountStatus)||bar.changeBasis!=='qfq-adjacent-session'||
    !finite(bar.adjustedPreviousClose)||!(bar.adjustedPreviousClose>0)||
    !require('./a-share-calendar').assessDailyBarFinality(date,{observedAt:historyReceivedAt,now}).usable)return null;
 const prior=history.rows[history.rows.length-2];
 if(history.rows.at(-1)?.date!==date||!prior||prior.close!==bar.adjustedPreviousClose||
    ![history,history.rows.at(-1),prior,bar].every(r=>closingReceiptOK(r,historyReceivedAt,code))||
    !dailyEvidenceAvailable(prior,historyReceivedAt)||rejected(prior)||!session(prior.date))return null;
 const hits=batch.rows.filter(r=>r?.code===code);
 if(hits.length!==1)return null;
 const row=hits[0],{quoteRecordId,retainableQuote}=require('./quote-observation-view');
 const id=quoteRecordId(row);
 if(!id||row.quoteRecordId!=null&&row.quoteRecordId!==id||row.quoteSource!=='tencent'||
    row.tradeDate!==date||row.symbol!=null&&row.symbol!==code||row.quoteAt<closeTime(date)||
    !originalQuote(row,date,publishedAt)||!retainableQuote(row)||!closingReceiptOK(row,publishedAt,code)||
    row.fieldIssues?.f5||!dailyEvidenceAvailable(row,publishedAt)||
    row.halt||row.suspended||row.tradable===false||row.preClose!==prior.close||
    row.price!==original.close||['open','high','low'].some(k=>row[k]!==original[k]))return null;
 const q=require('./stock-measurements').quoteNumbers(row);
 if(q.volumeUnitConflict)return null;
 // Compare the dated THS receipt at the original Tencent reporting
 // precision. Keep each source's actual shares and CNY measurements.
 const other=history.src==='ths';
 // Only a server-side scan witness may resolve the screening conflict.
 // Never substitute the selected percentage into the original Tencent receipt.
 let checked,volumeCheck;
 if(other){
  const witness=turnoverCheck;
  const resolve=()=>{
   if(!archiveRead||witness?.source!=='sina-hs_a'||witness.tradeDate!==date||witness.code!==code||
      !/^[a-f0-9]{64}$/.test(witness.rawHash)||!stamp(witness.receivedAt)||witness.receivedAt>now||
      witness.quoteTurnover!==row.turnover||witness.historyTurnover!==history.rows.at(-1).turnover||
      witness.volumeShares!==history.rows.at(-1).reportedVolumeShares||
      !['ths','tencent'].includes(witness.selectedSource)||!finite(witness.sinaTurnover)||
      witness.turnover!==(witness.selectedSource==='ths'?witness.historyTurnover:witness.quoteTurnover))return null;
   checked=witness;
   return checked;
  };
  const exact=history.rows.at(-1).reportedVolumeShares;
  // The Beijing feed reports to hundred yuan, Shanghai/Shenzhen to ten thousand.
  const cnyStep=/^(43|83|87|88|92)/.test(code)?100:10000;
  if(!archiveRead||history.sharesPerLot!==100||original.volumeShares!==exact||
     history.amountMethod!=='reported'||original.amountStatus!=='reported'||
     !(original.amountYuan>0)||row.amountMethod!=='reported'||q.amountStatus!=='reported'||
     row.amountUnit!=='CNY'||row.amountConflict||row.amount%cnyStep!==0||Math.abs(row.amount-original.amountYuan)>cnyStep/2)return null;
  const scan=require('./close-market-scan');
  if(cnyStep===10000&&original.amountYuan-row.amount===5000&&!scan.reportedCloseMatches(row,history,date,now))return null;
  const scanRow=scan.evaluate(row,history,date,now,null,null,resolve);
  if(!scanRow)return null;
  volumeCheck=scanRow.volumeCheck;
 }else if(q.volumeShares!==original.volumeShares)return null;
 // An explicitly reported zero with positive volume is a dispute, not
 // absence and never a verified amount. Keep it only in the review panel.
 const zero=row.amount===0&&row.amountUnit==='CNY';
 const amountYuan=(q.amountStatus==='reported'||zero)&&row.amountMethod==='reported'&&!row.amountConflict&&
    (row.amountStatus==null||row.amountStatus==='reported')&&(row.amountYuan==null||row.amount===row.amountYuan)&&
    (row.currency==null||row.currency==='CNY')?row.amount:null;
 const turnover=!row.turnoverConflict&&(row.turnoverUnit==null||['percent','%'].includes(row.turnoverUnit))?q.turnover:null;
 if(amountYuan==null&&turnover==null)return null;
 const amountStatus=amountYuan==null?(row.amount==null?'missing':'unusable'):original.amountYuan!=null&&original.amountYuan!==amountYuan?'different':
    q.amountRangeStatus==='within'?'within':zero||q.amountRangeStatus==='review'?'review':'unknown';
 let floatCapYuan=!row.floatCapConflict&&q.floatCap>0&&(row.floatCapUnit==null||row.floatCapUnit==='CNY')?q.floatCap:null;
 const calculationVolumeShares=volumeCheck?.selected??q.volumeShares;
 const calculated=floatCapYuan==null?null:calculationVolumeShares*q.price/floatCapYuan*100;
 if(volumeCheck&&floatCapYuan!=null&&Math.round(calculated*100)!==Math.round(q.volumeShares*q.price/floatCapYuan*100*100))return null;
 const recomputedTurnover=finite(calculated)&&Number.isSafeInteger(Math.round(calculated*100))?calculated:null;
 if(recomputedTurnover==null)floatCapYuan=null;
 const differs=value=>Math.round(value*100)!==Math.round(turnover*100);
 const turnoverStatus=turnover==null?(row.turnover==null?'missing':'unusable'):original.turnover!=null&&differs(original.turnover)?'different':
   recomputedTurnover==null?'unknown':differs(recomputedTurnover)?'different':'consistent';
 return {code,tradeDate:date,source:'tencent',scope:'market-close',historySource:history.src,
   ...(other?{historyVolumeShares:original.volumeShares,historyAmountYuan:original.amountYuan,
     ...(volumeCheck?{volumeCheck,calculationVolumeShares}:{}),
     volumeComparison:volumeCheck?.reason??(q.volumeShares===original.volumeShares?'exact':'rounded-lots')} :{}),quoteAt:row.quoteAt,receivedAt:row.receivedAt,
   publishedAt,historyReceivedAt,...(checked?{turnoverCheck:checked}:{}),availableAt:Math.max(publishedAt,historyReceivedAt,checked?.receivedAt||0),checkedAt:now,
   quoteRecordId:id,snapshotVersion:batch.snapshotVersion,price:q.price,volumeShares:q.volumeShares,floatCapYuan,
   amountYuan,amountUnit:'CNY',amountStatus,turnover,turnoverUnit:'percent',turnoverStatus,recomputedTurnover,
   retrospective:true,canTrade:false,canTrain:false,canNotify:false};
}

// Restrict the review to exchange-qualified Shenzhen and Shanghai equities
// supported by the sampled contract. Preserve leading zeroes in codes.
function reviewSymbol(code){
 if(typeof code!=='string'||code.length!==6||!/^\d{6}$/.test(code))return null;
 if(code.startsWith('6'))return 'sh'+code;
 if(/^[03]/.test(code))return 'sz'+code;
 return null;
}
function researchDecimal(value){
 if(typeof value!=='string'||value.length>32||!/^\d+(?:\.\d+)?$/.test(value))return null;
 const number=Number(value),[integer,fraction='']=value.split('.');
 const digits=fraction.replace(/0+$/,'');
 const canonical=integer.replace(/^0+(?=\d)/,'')+(digits?'.'+digits:'');
 if(!finite(number)||number>Number.MAX_SAFE_INTEGER||digits.length>12)return null;
 return canonical===(number<1e-6&&digits?number.toFixed(digits.length):String(number))?number:null;
}
function supplementalDailyReview(code,history,bar,poolMeasures,sample,now){
 const symbol=reviewSymbol(code),date=bar?.date,receivedAt=sample?.receivedAt;
 const {dailyEvidenceAvailable,dailyKlineMetadataValid,dailyKlineResearchEvidenceValid,dailyProviderRowsValid}=require('./kline-source-continuity');
 if(!symbol||!bounds(date,now)||sample?.source!=='ashareapi'||sample.scope!=='historical-research'||
    sample.tier!=='free'||sample.upstream!=='multi'||!Array.isArray(sample.rows)||sample.rows.length>10||
    !stamp(receivedAt)||receivedAt>now||rejected(sample)||
    sample.code!=null&&sample.code!==code||sample.symbol!=null&&sample.symbol!==symbol||
    !dailyKlineMetadataValid(sample,{expectedBasis:'qfq'})||
    !dailyProviderRowsValid(history?.rows,now))return null;
 const original=originalDailyBar(code,history,bar,now);
 if(!original||bar.code!=null&&bar.code!==code||bar.symbol!=null&&bar.symbol!==code||
    !dailyKlineMetadataValid(bar,{expectedBasis:'qfq'})||
    !dailyKlineResearchEvidenceValid(history,{rows:[bar],observedAt:history.receivedAt,now})||
    [history,original,bar,sample].some(hasDailyMeasureConflict)||
    !['missing','estimate','reported'].includes(original.amountStatus))return null;
 const seen=new Set();
 let selected=null;
 for(const row of sample.rows){
  const rowCode=typeof row?.symbol==='string'?row.symbol.slice(2):null;
  if(!rowCode||reviewSymbol(rowCode)!==row.symbol||row.code!=null&&row.code!==rowCode||
     row.tradeDate!=null&&row.tradeDate!==row.date||rejected(row)||hasDailyMeasureConflict(row)||
     !dailyKlineResearchEvidenceValid(sample,{rows:[row],observedAt:receivedAt,now}))return null;
  const key=row.symbol+'/'+row.date;
  if(seen.has(key))return null;
  seen.add(key);
  if(row.symbol===symbol&&row.date===date)selected=row;
 }
 if(!selected)return null;
 if([selected.amountUnit,sample.amountUnit].some(unit=>unit!=null&&!['CNY','yuan','元'].includes(unit))||
    [selected.turnoverUnit,sample.turnoverUnit].some(unit=>unit!=null&&!['%','percent'].includes(unit)))return null;
 const {open,high,low,close,volumeShares}=original;
 if(researchDecimal(selected.open)!==open||researchDecimal(selected.high)!==high||
    researchDecimal(selected.low)!==low||researchDecimal(selected.last)!==close)return null;
 const volume=researchDecimal(selected.volume),amount=researchDecimal(selected.amount);
 const turnover=researchDecimal(selected.turnover);
 if(!(volume>0)||selected.amount!=null&&!(amount>0)||selected.turnover!=null&&turnover==null)return null;
 const asShares=volume===volumeShares,asLots=volume===volumeShares/100;
 if(asShares===asLots)return null;
 const volumeBasis=asLots?'lots':'shares';
 if([selected.volumeUnit,sample.volumeUnit].some(unit=>unit!=null&&unit!==volumeBasis))return null;
 // An amount outside both ranges can have a different adjustment or an
 // unknown upstream convention. It cannot prove the volume unit, nor make
 // an amount match usable. A plausible VWAP only under the other scale
 // contradicts the observed volume match.
 const withinRange=shares=>amount!=null&&amount/shares>=low&&amount/shares<=high;
 const vwapMatches=withinRange(volumeShares);
 if(!vwapMatches&&withinRange(asShares?volume*100:volume))return null;
 const pool=poolMeasures;
 const matchedPool=pool?.code===code&&pool.tradeDate===date&&pool.source==='eastmoney'&&
   pool.scope==='eastmoney-limit-up-pool'&&pool.historySource==='tx'&&pool.historyReceivedAt===history.receivedAt&&
   pool.price===close&&pool.volumeShares===volumeShares&&pool.retrospective===true&&
   pool.canTrade===false&&pool.canNotify===false&&pool.canTrain===false&&stamp(pool.receivedAt)&&
   chinaDay(pool.receivedAt)===date&&pool.receivedAt>=closeTime(date)&&pool.receivedAt<=now&&
   pool.availableAt===Math.max(pool.receivedAt,history.receivedAt)&&!rejected(pool)&&
   !hasDailyMeasureConflict(pool)&&dailyEvidenceAvailable(pool,now);
 const poolTurnover=matchedPool&&pool.turnoverUnit==='percent'&&finite(pool.reportedTurnover)&&
   pool.reportedTurnover>0?pool.reportedTurnover:null;
 const poolAmount=matchedPool&&pool.amountUnit==='CNY'&&finite(pool.amountYuan)&&pool.amountYuan>0?pool.amountYuan:null;
 const turnoverReference=original.turnover??poolTurnover;
 const roundedPercent=value=>Math.round(value*100);
 const turnoverStatus=turnover==null?'missing':turnoverReference==null?'reported':
   roundedPercent(turnover)===roundedPercent(turnoverReference)?'check':'different';
 const amountReference=original.amountYuan??poolAmount;
 const amountStatus=amount==null||amountReference==null?'unchecked':
   amount!==amountReference?'different':vwapMatches?'same':'unchecked';
 return {code,tradeDate:date,historyReceivedAt:history.receivedAt,receivedAt,source:'ashareapi',scope:'historical-research',
  volumeBasis,turnover:turnoverStatus==='different'?null:turnover,turnoverStatus,amountStatus,
  canTrade:false,canNotify:false,canTrain:false};
}
function hasDailyMeasureConflict(row){
 return row.volumeUnitConflict===true||row.amountConflict===true||row.turnoverConflict===true;
}
// Descriptive close-only recalculation. It never enters S.myrules, a scanner,
// signal history, learning, permissions or order handling. Do not borrow live
// sector/auction/seat facts to fill a historical gap.
function closeReview(code,name,history,quote,now,archive,session,paired){
 const rows=history?.rows,last=Array.isArray(rows)?rows.at(-1):null,date=last?.date;
 const unavailable=reason=>({status:'unavailable',reason,retrospective:true,canTrade:false,canNotify:false,canTrain:false});
 const identity=require('./kline-source-continuity').dailySecurityIdentity(history,code);
 if(identity==='missing')return unavailable('日线缺少可核对的证券标识');
 if(!bounds(date,now)||!Array.isArray(rows)||rows.length<60||rejected(history)||
    identity!=='matched'||rows.some(r=>rejected(r)))
   return unavailable('缺少同股且足量的日线');
 const {klineObservation,quoteRecordId}=require('./quote-observation-view');
 const quality=klineObservation(history,rows,{now,expectedCode:code,session});
 let delayed=null;
 if(chinaDay(quality.receivedAt)>date&&Array.isArray(archive?.quotes)&&typeof session==='function'){
   const bar=require('./stock-measurements').chartSeries(history,{code,session,now}).rows.at(-1);
   delayed=delayedCloseMeasures(code,history,bar,archive.quotes,now,session,archive.turnoverCheck);
   if(delayed&&(delayed.quoteRecordId!==quote?.quoteRecordId||delayed.volumeShares!==quote.volumeShares||
      delayed.floatCapYuan!==quote.floatCap||quote.canTrade!==false||quote.canNotify!==false))delayed=null;
 }
 if(!quality.learningEligible||!quality.dailyBarFinalityUsable||quality.priceBasis!=='qfq'||
    !['em','tx','ths'].includes(quality.source)||!delayed&&chinaDay(quality.receivedAt)!==date||
    quality.receivedAt<Date.parse(date+'T15:10:00+08:00'))
   return unavailable('日线来源、接收日或定稿状态待核验');
 // The live snapshot may already belong to the next session. Keep the
 // original review unavailable. Only disclose separately attributable inputs
 // from the aligned, finalized daily archive and the original limit-up pool.
 // Do not copy the new day's price, float cap, name, theme or volume here.
 if(quote?.code===code&&day(quote.tradeDate)>date&&originalQuote(quote,quote.tradeDate,now)&&
    quote.quoteRecordId&&quoteRecordId(quote)===quote.quoteRecordId){
   const board=archivedBoard(code,date,last.close,archive,now);
   const archivedName=board&&archive.rows.find(r=>r.code===code)?.name;
   if(board&&typeof archivedName==='string'&&archivedName.trim()){
    const {limitUpCount,breakCount,sealAmount,amount,receivedAt}=board;
    const stock={code,name:archivedName,limitUpCount,breakCount,sealAmount,amount};
    const profitRatio=require('../../analysis').calcProfitRatio(rows);
    const {items,evaluatorVersion}=require('../../myrules').evaluateOne({stock,rows,profitRatio});
    const result=unavailable('当前报价与归档日线跨日，缺少同日原始收盘报价，未作整套判定。');
    // No pass, hit count or selection grant. A newly added rule must be
    // reviewed before it can contribute an independent archived fact.
    if(items.length!==14||items.some(i=>!i.unknown&&![3,4,9,10,11,13].includes(i.i)))return result;
    result.archivedInputs={code,tradeDate:date,source:quality.source,receivedAt:quality.receivedAt,
      priceBasis:'qfq',evaluatedAt:now,evaluatorVersion,items,
      board:{code,tradeDate:date,source:board.source,receivedAt,limitUpCount,breakCount,sealAmount,amount,price:board.price}};
    return result;
   }
 }
 // A history downloaded later must come through the explicitly dated
 // close-only projection. Never backdate a newer history to the quote.
 const later=quote?.closeReview;
 const bound=later?.retrospective===true&&later.canTrade===false&&later.canNotify===false&&
   later.code===code&&later.tradeDate===date&&later.quoteRecordId===quote.quoteRecordId&&
   later.quoteAt===quote.quoteAt&&stamp(later.computedAt)&&later.computedAt>=quality.receivedAt&&
   later.computedAt>=quote.receivedAt&&later.computedAt<=now&&!rejected(later);
 const stats=quality.receivedAt>quote?.quoteAt?(bound?later.volumeStats:null):quote?.volumeStats;
 if(!quote||quote.code!==code||quote.tradeDate!==date||!originalQuote(quote,date,now)||
    quote.priceBasis!=='unadjusted'||!finite(quote.price)||quote.price<=0||
    !delayed&&(stats?.historyReceivedAt!==quality.receivedAt||stats.historySource!==quality.source||
    stats.tradeDate!==date||stats.historyThrough!==rows.at(-2).date||rejected(stats)||stats.status!=='close'||stats.quoteAt!==quote.quoteAt)||
    !quote.quoteRecordId||quoteRecordId(quote)!==quote.quoteRecordId||quote.quoteAt<closeTime(date)||
    quote.price!==last.close||
    !finite(quote.preClose)||!sameQuotedPrice(quote.preClose,rows.at(-2).close))
   return unavailable('收盘价、前收、原始报价时点或复权基准无法对齐');
 const evaluator=require('../../myrules');
 const stock={code,name,price:quote.price,floatCap:quote.floatCap,preClose:quote.preClose};
 const linked=delayed&&paired?.scope==='paired-close-sealed'&&paired.code===code&&paired.price===quote.price&&
   paired.quoteRecordId===quote.quoteRecordId&&paired.tradeDate===date&&paired.source==='eastmoney'&&paired.unit==='CNY'&&
   paired.retrospective===true&&paired.canNotify===false&&paired.canTrain===false&&paired.canTrade===false&&
   Number.isSafeInteger(paired.limitUpCount)&&paired.limitUpCount>0&&stamp(paired.receivedAt)&&
   paired.receivedAt>=closeTime(date)&&paired.receivedAt<=now&&!rejected(paired);
 const board=linked?paired:archivedBoard(code,date,quote.price,archive,now);
 if(linked)delayed.availableAt=Math.max(delayed.availableAt,board.receivedAt);
 if(board)Object.assign(stock,{limitUpCount:board.limitUpCount,breakCount:board.breakCount,sealAmount:board.sealAmount,amount:board.amount});
 const profitRatio=require('../../analysis').calcProfitRatio(rows);
 const sector=board?.strategySector;
 const result=evaluator.evaluateOne({stock,rows,profitRatio,sector:sector?{name:sector.name,ztCount:sector.ztCount}:null},null,{includeComparisons:true});
 for(const item of result.items){
   const fromQuote=[1,2].includes(item.i),fromBoard=[5,9,11].includes(item.i);
   item.source=item.unknown?null:fromQuote?quote.quoteSource:fromBoard?board?.source:quality.source;
   item.at=item.unknown?null:fromQuote?quote.receivedAt:fromBoard?board?.receivedAt:quality.receivedAt;
   if(delayed&&item.at)item.at=delayed.availableAt;
   item.invalidation='原始证据更正、撤回或交易日不一致时失效';
 }
 return {...result,comparisonVersion:1,...(delayed?.turnoverCheck?{turnoverCheck:delayed.turnoverCheck}:{}),...(delayed?{delayedReceipt:true,availableAt:delayed.availableAt}:{}),profitRatio,board,status:'available',tradeDate:date,quoteAt:quote.quoteAt,receivedAt:quote.receivedAt,
   inputSource:quote.quoteSource,quoteRecordId:quote.quoteRecordId,historyThrough:date,
   historySource:quality.source,historyPriceBasis:quality.priceBasis,historyReceivedAt:quality.receivedAt,
   evaluatedAt:now,minHits:evaluator.DEFAULTS.minHits,retrospective:true,canTrade:false,canNotify:false,canTrain:false};
}
function usableBoardReceipt(value,cutoff){
 const {dailyEvidenceAvailable}=require('./kline-source-continuity');
 return [value,value?.factEvidence,value?.quality,value?.feed].every((x,i)=>i&&x==null||
   dailyEvidenceAvailable(x,cutoff)&&!rejected(x)&&
   (x.receivedAt==null||stamp(x.receivedAt)&&x.receivedAt<=cutoff));
}
module.exports={retainSectorBatch,retainedSectors,sharedScan,historyGap,retainedPoolRow,usableBoardReceipt,scanCloseMeasures,delayedCloseMeasures,marketCloseMeasures,archivedDailyMeasures,supplementalDailyReview,closeReview,seatEvidence,projectStock,projectSector,projectAuction,usableKline,projectTicks};
