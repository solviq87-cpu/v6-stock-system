'use strict';
const {createHash}=require('node:crypto');
const {matchesDeclaredSecurity}=require('../strategy/repair-evidence-identity');
const {negativeQuoteDeclaration,quoteScreenMeasures}=require('./quote-observation-view');

const scalar=(x)=>typeof x==='string'||typeof x==='number'||typeof x==='boolean'?x:null;
const validAt=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15;
const dayOf=t=>new Date(t+28800000).toISOString().slice(0,10);
const sameDay=(d,day)=>d==null||typeof d==='string'&&[day,day.replaceAll('-','')].includes(d);
const denyFlags=['withdrawn','invalidated','retracted','revoked','superseded','partial','synthetic','simulated','mock',
 'fixture','sourceConflict','conflict','fundsConflict','fundsSourceConflict','fundsSynthetic','expired'];
const denyClocks=['withdrawnAt','invalidatedAt','revokedAt','retractedAt','supersededAt','expiredAt'];
const clocks=['knownAt','firstKnownAt','capturedAt','recordedAt','revisedAt','availableAt'];
const names=['status','state','evidenceStatus','fundsStatus'];
const bad=/^(invalid|unavailable|missing|partial|expired|revoked|withdrawn|retracted|conflict|delayed|stale)$/i;
function contrary(row,code,at){
 return [row,row?.quality,row?.feed].some(v=>v&&(!matchesDeclaredSecurity(v,code)||
  denyFlags.some(k=>v[k]!=null&&v[k]!==false)||denyClocks.some(k=>v[k]!=null)||
  names.some(k=>typeof v[k]==='string'&&bad.test(v[k].trim()))||
  clocks.some(k=>v[k]!=null&&(!validAt(v[k])||v[k]>at))));
}
const inBoard=(code,board)=>board==='main'?/^(00|60)/.test(code):board==='gem'?/^30/.test(code):/^(00|60|30)/.test(code);
const quoteKeys=['code','name','symbol','price','quoteAt','receivedAt','quoteSource','priceBasis','tradeDate',
 'suspended','halt','tradable','baseAnalysisAllowed','quoteFreshness','quoteMode','quoteMissingReason','quoteStatus',
 'canTrade','canNotify','sector','sectorName','riskWarning','isST','quoteConflict','quoteSourceConflict','stale','delayed'];
function stockKey(row,at){
 if(!row||typeof row!=='object')return null;
 const {pct,turnover,amount,floatCap}=quoteScreenMeasures(row);
 return JSON.stringify([quoteKeys.map(k=>scalar(row[k])),pct,turnover,amount,floatCap,contrary(row,row.code,at),
   negativeQuoteDeclaration(row,{expiredInstant:true})]);
}
// Use the received securities once. Duplicate originals make one symbol
// disputed, never two preselection slots or two weights in market breadth.
function readWashBatch(batch,board,at){
 const rows=new Map(),sourceKeys=[],disputed=new Set();
 let invalidIdentifiers=0,duplicateRows=0;
 for(const row of batch){
  sourceKeys.push(stockKey(row,at));
  const code=row?.code;
  if(typeof code!=='string'||!/^\d{6}$/.test(code)){invalidIdentifiers++;continue;}
  if(rows.has(code)){duplicateRows++;disputed.add(code);rows.set(code,null);}
  else rows.set(code,row);
 }
 const missing=new Set([...disputed].filter(c=>inBoard(c,board)));
 const current=()=>batch.length===sourceKeys.length&&batch.every((s,i)=>stockKey(s,at)===sourceKeys[i]);
 return {current,missing,stocks:[...rows.values()].filter(Boolean),inBoard:code=>inBoard(code,board),
   counts:{receivedRows:batch.length,invalidIdentifiers,duplicateRows,ambiguousSymbols:disputed.size,
     uniqueSymbols:rows.size,boardSymbols:[...rows.keys()].filter(c=>inBoard(c,board)).length}};
}
function originalHistory(code,rows,meta,at){
 const receipt=meta?.snapshot;
 if(!receipt||!validAt(receipt.receivedAt)||receipt.receivedAt>at||contrary(receipt,code,at)||
    meta.cacheLayer==='held-after-source-failure'||!Array.isArray(rows)||!rows.length)return false;
 return rows.every((r,i)=>r&&!contrary(r,code,at)&&typeof r.date==='string'&&r.date<=dayOf(at)&&
   (!i||r.date>rows[i-1].date)&&r.amountStatus!=='estimated'&&r.amountStatus!=='conflict'&&
   r.volumeStatus!=='estimated'&&r.volumeStatus!=='conflict');
}
function declaredFunds(rec,code,day,at){
 const f=rec?.data;
 if(!f||typeof f!=='object'||rec.observation||[rec,f].some(v=>contrary(v,code,at)||!sameDay(v.tradeDate,day)||
   !sameDay(v.fundsTradeDate,day)||!sameDay(v.providerTradeDate,day)||
   ['source','upstream','fundsSource'].some(k=>v[k]!=null&&!['em','eastmoney'].includes(v[k]))||
   v.fundsMethod!=null&&v.fundsMethod!=='vendor-order-size-estimate'||
   v.fundsUnit!=null&&v.fundsUnit!=='CNY'||v.mainPctUnit!=null&&!['percent','%'].includes(v.mainPctUnit)))return null;
 return f;
}
function originalFunds(rec,code,day,at){
 const f=declaredFunds(rec,code,day,at);
 if(!f)return null;
 const t=f.sourceTimestamp,r=f.retrievedAt;
 return validAt(t)&&validAt(r)&&t<=r&&r<=at&&at-t<=15000&&dayOf(t)===day&&dayOf(r)===day?f:null;
}
// Unclocked research imports predate the live adapter envelope. A malformed
// live receipt can never downgrade to that format. Its observations cannot
// flow into an interactive scan, recommendation, public count or delivery.
function undatedResearchFunds(rec,code,day,at){
 const f=declaredFunds(rec,code,day,at);
 return f&&![rec,f].some(v=>['at','retrievedAt','sourceTimestamp','upstream','fundsMethod','fundsSource',
   'fundsRetrievedAt','fundsSourceTimestamp'].some(k=>k in v))?f:null;
}
const digest=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
// A pending asynchronous funds read must not commit a previously checked
// history after that history changed. Keep only the digest in the response.
function deepKey(rows,meta,flow){
 const s=meta?.snapshot;
 return digest([s?.source,s?.receivedAt,s?.priceBasis,s?.adjust,s?.adjustment,rows,flow?.data,flow?.observation]);
}
function bindPublication(data){
 const key=()=>digest([data.asOf,data.board,data.day,data.stockSnapshotAt,data.stockSnapshotVersion,data.count,
  data.total,data.scanned,data.nWash,data.nAcc,data.nBreak,data.keptFlow,data.washCoverage,data.items,data.repairSignals]);
 const initial=key();
 return d=>d===data&&key()===initial;
}
module.exports={readWashBatch,originalHistory,originalFunds,undatedResearchFunds,contrary,deepKey,bindPublication};
