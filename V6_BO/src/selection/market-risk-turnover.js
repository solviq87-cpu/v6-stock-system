'use strict';
// Keep only per-slot totals and original clock/fingerprint comparisons
// in the private checkpoint. Reuse turnover-crowding's admission and
// 20-day comparison, including the 30 s source-clock alignment tolerance.
const {createTurnoverCrowding,liquidityView}=require('../core/turnover-crowding');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay}=require('../core/settled-calendar');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {snapshotVersionOf}=require('../server/market-snapshot-runtime');
const {verifiedBoardCoverage}=require('./ranked-roster');
const {clock,sha,usable}=require('./market-risk-evidence');
const source='eastmoney-clist-unverified-live',unit='provider-CNY-unverified';
const key=row=>row.date+'/'+row.slot;
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
function original(S,now){
 const {stocks,stocksAt,round:r,roster,day}=S;
 if(!usable(S)||r?.active!==true||r.complete!==true||r.disputed!==0||!clock(r.startedAt)||
    !clock(r.receivedAt)||r.receivedAt!==stocksAt||stocksAt>now||r.startedAt<roster?.receivedAt||
    !verifiedBoardCoverage(roster,stocksAt)||roster.day!==day||!Array.isArray(stocks)||
    r.received!==r.total||stocks.length!==r.total||r.total!==roster.codes.size||
    S.stockCoverage?.excluded||snapshotVersionOf({at:stocksAt,rows:stocks})!==S.stocksVersion)return null;
 // A later focus join, including a same-day ticker with a later receipt,
 // cannot silently supply a missing member of this exact completed round.
 if(stocks.some(q=>!usable(q)||q.tradeDate!==day||roster.names.get(q.code)!==q.name||
    q.quoteSource!=='eastmoney'||q.priceBasis!=='unadjusted'||q.amountUnit!=='CNY'||
    !clock(q.receivedAt)||q.receivedAt<r.startedAt||q.receivedAt>stocksAt||
    !clock(q.quoteAt)||q.quoteAt>q.receivedAt||q.fieldIssues?.f6||q.amountConflict))return null;
 return {source,date:day,universeSize:r.total,verifiedLive:false,
  startedAt:new Date(r.startedAt).toISOString(),retrievedAt:new Date(stocksAt).toISOString(),
  sourceCoverage:{monetaryUnit:unit},stocks:stocks.map(q=>({code:q.code,pctChange:q.pct,amount:q.amount,
   vendorQuoteAt:q.quoteAt,suspended:q.suspended,tradable:q.tradable}))};
}
function stored(history,now){
 if(!Array.isArray(history?.rows)||history.rows.length>1100||sha(history.rows)!==history.checksum)return [];
 const days=new Set(),keys=new Set();
 for(const r of history.rows){
  if(!r||keys.has(key(r))||!Number.isInteger(r.slot)||r.slot<0||r.slot>=288||
     !clock(r.end)||r.end>now||aShareCalendarDate(r.end)!==r.date||
     !days.has(r.date)&&!tradeDay(r.date))return [];
  days.add(r.date);keys.add(key(r));
  if(r.disputed===true)continue;
  if(!hash(r.memberHash)||!hash(r.quoteHash)||!hash(r.evidenceHash)||
     !Number.isSafeInteger(r.universeSize)||r.universeSize<2||r.universeSize>15000||
     !Number.isFinite(r.totalAmount)||r.totalAmount<=0||r.oldestQuoteAt>r.newestQuoteAt||
     [r.start,r.end,r.oldestQuoteAt,r.newestQuoteAt].some(t=>!clock(t)||t>r.end||
      Math.floor(t/300000)!==Math.floor(r.end/300000)||!continuousDeadline(t))||
     (Math.floor(r.end/300000)+96)%288!==r.slot)return [];
 }
 return days.size<=21?history.rows:[];
}
function checkpoint(rows){
 const days=[...new Set(rows.map(r=>r.date))].sort().slice(-21);
 rows=rows.filter(r=>days.includes(r.date));
 return {rows,checksum:sha(rows)};
}
function turnoverHistory(previous,prior,now){
 const existing=stored(previous?.turnoverHistory,now);
 if(existing.length)return previous.turnoverHistory;
 return checkpoint(stored(prior?.turnoverHistory,now));
}
function observeTurnover(snapshot,now,history){
 const result=createTurnoverCrowding().observe(snapshot,{asOf:now});
 const q=result.liquidity;
 if(!q.completeSnapshot||result.status!=='insufficient-history'||!tradeDay(result.date))return {history,view:null};
 const {date,slot,universeSize,memberHash,oldestQuoteAt,newestQuoteAt,startedAt:start,asOf:end}=result;
 const pairs=snapshot.stocks.map(r=>[r.code,r.vendorQuoteAt,r.amount,r.pctChange]).sort((a,b)=>a[0].localeCompare(b[0]));
 const entry={date,slot,universeSize,memberHash,oldestQuoteAt,newestQuoteAt,start,end,
  totalAmount:q.currentAmount,quoteHash:sha(pairs.map(([c,t])=>[c,t])),evidenceHash:sha(pairs)};
 const rows=history.rows.slice(),idx=rows.findIndex(r=>key(r)===key(entry)),old=rows[idx];
 if(!old)rows.push(entry);
 else if(old.disputed||end<old.end)return {history,view:null};
 else if(old.end===end&&(old.start!==start||old.evidenceHash!==entry.evidenceHash)||
    old.memberHash===memberHash&&old.quoteHash===entry.quoteHash&&old.evidenceHash!==entry.evidenceHash){
  rows[idx]={date,slot,end,disputed:true};
  return {history:checkpoint(rows),view:null};
 }else if(old.evidenceHash!==entry.evidenceHash||old.end!==end)return {history,view:null};
 history=checkpoint(rows);
 const references=history.rows.filter(r=>!r.disputed&&r.date<date&&r.end<start).map(r=>({...r,source,unit}));
 const coverage={...q,scopeAccepted:true,capturedAt:end};
 const view=liquidityView({...entry,source,unit,total:entry.totalAmount},coverage,references,result.status,q.dataRecovery);
 return {history,view:{status:view.status,comparableDays:view.comparableDays,required:view.referenceDaysRequired,
  sourceAt:oldestQuoteAt,currentAmount:view.currentAmount,median:view.referenceMedianAmount,
  relativeChangePct:view.relativeChangePct,canNotify:false}};
}
function updateTurnover(S,now,previous,prior){
 const history=turnoverHistory(previous,prior,now);
 if(!S)return {history,view:null};
 try{
  const snapshot=original(S,now);
  if(snapshot)return observeTurnover(snapshot,now,history);
 }catch{ /* Never discard an earlier qualified slot for an unreadable new round. */ }
 return {history,view:null};
}
module.exports={updateTurnover,observeTurnover,turnoverHistory};
