'use strict';
// Read the f70ee237 producers at their original timestamps. File recovery
// never constitutes a new publication, authorization, or proof of delivery.
const path=require('node:path');
const {readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay}=require('../core/settled-calendar');
const {stamp,day:dayOf,rejected}=require('../core/limit-receipt-gates');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {validResearchContext,sameResearchBatch}=require('../core/market-research-context');
const {retainableQuote}=require('../core/quote-observation-view');
const {createMarketSnapshotRuntime}=require('../server/market-snapshot-runtime');
const {readAuctionArchive,auctionReviewScope}=require('../core/auction-review-read');
const {restoredAuctionClock,auditAuctionResonanceBasis,auctionScreenRows}=require('../core/auction-resonance-basis');
const {readRoster,verifiedBoardCoverage}=require('./ranked-roster');

const sizeMiB=Object.freeze({
 'stocks_snapshot.json':64,'sectors.json':8,'sector_history.json':8,
 'auction_snapshot.json':16,'news.json':16,'sentinel_log.json':2,
 'stockBoards.json':32,'stock_industry.json':2
});
const logs=['auction_log.json','durable/auction_log.json'];
const files=Object.freeze([...Object.keys(sizeMiB),'stocks_snapshot.json.write-pending',...logs]);
const codeOK=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const nameOK=v=>typeof v==='string'&&v.trim()&&v.length<=128;
const eligible=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&!rejected(x)&&!marketEvidenceAdverse(x);
const sameDay=(at,day,now)=>stamp(at)&&at<=now&&aShareCalendarDate(at)===day;
function evidence(root,file,warnings){
 try{
  return readBoundedJsonEvidence(path.join(root,file),{maxBytes:sizeMiB[file]*1048576,
   localOnly:true,rejectPublic:true,requireMode600:true}).data;
 }catch(error){
  if(error.code!=='ENOENT')warnings.push(file+' 私有原件不可读');
  return null;
 }
}

// server.js 4837–4969, 24422–24449 and market-snapshot-runtime.
// Keep the digest over the original publication, even if a rejected security
// leaves a coverage gap. A duplicate is never resolved by array order.
function restoreStocks(S,root,packet,now){
 if(!packet)return;
 const {day}=S,{at,rows,snapshotVersion}=packet;
 if(!eligible(packet)||!sameDay(at,day,now)||!validResearchContext(packet,day,now)||
    !Array.isArray(rows)||!rows.length||!/^[a-f0-9]{64}$/.test(snapshotVersion)){
  S.inputWarnings.push('全市场快照缺原始批次、日期或时点');return;
 }
 const runtime=createMarketSnapshotRuntime({file:path.join(root,'stocks_snapshot.json'),now:()=>now});
 try{
  // Reuses the original >=100 rows gate, pending-write marker and
  // snapshotVersionOf({at,rows}). No fetch, save, publish or clock rewrite.
  runtime.observeRecovery(packet);
 }catch{S.inputWarnings.push('全市场快照未完成写入、覆盖不足或指纹异常');return;}
 const seen=new Set(),duplicates=new Set();
 for(const row of rows){
  if(seen.has(row?.code))duplicates.add(row?.code);
  seen.add(row?.code);
 }
 const accepted=rows.filter(r=>codeOK(r?.code)&&!duplicates.has(r.code)&&nameOK(r.name)&&
  eligible(r)&&Number.isFinite(r.price)&&r.price>0&&
  sameDay(r.quoteAt,day,at)&&sameDay(r.receivedAt,day,at)&&r.quoteAt<=r.receivedAt&&
  (r.sourceAt==null||stamp(r.sourceAt)&&r.quoteAt<=r.sourceAt&&r.sourceAt<=r.receivedAt)&&
  (r.priceBasis==null||r.priceBasis==='unadjusted')&&retainableQuote(r)&&
  validResearchContext(r,day,at)&&sameResearchBatch(r,packet));
 S.stockCoverage={received:rows.length,accepted:accepted.length,excluded:rows.length-accepted.length};
 if(accepted.length!==rows.length)S.inputWarnings.push('部分行情身份、来源或时间无法核对');
 if(accepted.length)Object.assign(S,{stocks:accepted,stocksVersion:snapshotVersion,stocksAt:at});
}

// server.js 21428, 22364–22390. Retain original order. Incomplete flow rows
// cannot be silently dropped, as that would promote every following rank.
function restoreSectors(S,snapshot,history,now){
 const {day}=S;
 if(snapshot){
  const valid=row=>eligible(row)&&nameOK(row.name)&&/^BK\d+$/.test(row.code)&&
   sameDay(row.retrievedAt,day,now)&&validResearchContext(row,day,now,{primary:false})&&
   !row.stale&&!row.expired&&row.currentSourceConfirmed!==false&&
   (row.knownAt==null||sameDay(row.knownAt,day,now))&&
   (row.sourceTimestamp==null||sameDay(row.sourceTimestamp,day,row.retrievedAt));
  if(eligible(snapshot)&&dayOf(snapshot.day)===day&&sameDay(snapshot.at,day,now)&&
     Array.isArray(snapshot.rows)&&snapshot.rows.length&&snapshot.rows.every(valid)&&
     new Set(snapshot.rows.map(r=>r.code)).size===snapshot.rows.length&&
     new Set(snapshot.rows.map(r=>r.name)).size===snapshot.rows.length){
   S.sectors=snapshot.rows;
   S.sectorsAt=snapshot.at;
   S.sectorsDay=snapshot.day;
   // em.js reports a dated leaderboard even when the endpoint omits
   // its source event clock. Do not infer that clock from retrievedAt.
   if(snapshot.rows.some(row=>row.sourceTimestamp==null)){
    S.sectorClockIncomplete=true;
    S.inputWarnings.push('板块排名缺资金源时钟，不能确认即时资金');
   }
   if(Array.isArray(snapshot.ind)&&snapshot.ind.every(valid))S.sectorsInd=snapshot.ind;
  }else S.inputWarnings.push('板块原始日期、来源或排名范围待核对');
 }
 if(!eligible(history))return;
 for(const [compact,rows] of Object.entries(history)){
  const d=dayOf(compact);
  // Earlier dated summaries do not contain source clocks. Never use an
  // undated same-day close to retrospectively improve an opening score.
  if(!/^\d{8}$/.test(compact)||!d||d>=day||!tradeDay(d)||!Array.isArray(rows)||
     rows.length>60||new Set(rows.map(r=>r?.name)).size!==rows.length||
     !rows.every(r=>eligible(r)&&nameOK(r.name)&&validResearchContext(r,d,now)&&
       (r.mainInflow==null||Number.isFinite(r.mainInflow))))continue;
  S.sectorHistory[compact]=rows;
 }
}

// 18025, 21453 and 21642. A reverse board cache is a membership hint,
// never an observed constituent vote or a price source (em.js 1013).
function restoreBoards(S,industry,boards,now){
 if(eligible(industry)&&stamp(industry.at)&&industry.at<=now&&eligible(industry.map)&&
    industry.n===Object.keys(industry.map).length&&Object.entries(industry.map).every(
     ([code,name])=>codeOK(code)&&nameOK(name)))S.industry=industry.map;
 if(!Array.isArray(boards))return;
 const names=new Map(S.stocks.map(s=>[s.code,s.name]));
 const counts=new Map();
 for(const pair of boards)if(Array.isArray(pair))counts.set(pair[0],(counts.get(pair[0])||0)+1);
 for(const pair of boards){
  if(!Array.isArray(pair)||pair.length!==2)continue;
  const [code,entry]=pair;
  if(!codeOK(code)||counts.get(code)!==1||!eligible(entry)||!stamp(entry.time)||entry.time>now||
     !Array.isArray(entry.boards)||entry.boards.some(b=>!eligible(b)||!nameOK(b.name)||
      !/^BK\d+$/.test(b.code)||b.source!=='eastmoney'||!stamp(b.receivedAt)||b.receivedAt>entry.time))continue;
  S.stockBoards.set(code,entry);
  for(const board of entry.boards){
   if(!S.boardMembers.has(board.code))S.boardMembers.set(board.code,[]);
   S.boardMembers.get(board.code).push({code,name:names.get(code)||'',price:null,pct:null,amount:null,
     turnover:null,mainInflow:null,mainPct:null,stale:true,source:'local-cache',receivedAt:entry.time});
  }
 }
}

// 4814–4831 and 14477–14609. A recovered copy cannot acquire the
// in-memory opening coverage witness. Legacy reduced ticks omit quoteAt.
function restoreOpening(S,archive,now){
 const day=S.day.replaceAll('-','');
 if(eligible(archive)&&sameDay(archive.at,S.day,now)&&S.stocksAt){
  const auction=restoredAuctionClock(archive,now);
  const basis=auditAuctionResonanceBasis({auction,stockSnapshotAt:S.stocksAt,
    now,calendarDay:day,expectedDay:day,stockSnapshotDay:day});
  if(basis.eligibleForAuctionEvidence&&eligible(auction)&&Array.isArray(auction.strong)&&auction.strong.length&&
     stamp(auction.signalObservedAt)&&auction.signalObservedAt<=archive.at&&
     (auction.publishedAt==null||auction.publishedAt<=archive.at)){
   const {rows,disputed}=auctionScreenRows(auction,basis,archive.at);
   if(!disputed.size&&rows.size===auction.strong.length)return auction;
  }
 }
 return null;
}
function restoreAuction(S,root,archive,now){
 // The incremental intake may be the only stock publication in this
 // installation. Validate against its actual clock once available.
 if(eligible(archive)&&sameDay(archive.at,S.day,now)){
  if(!S.stocksAt)S.openingArchive=archive;
  else{
   S.auction=restoreOpening(S,archive,now);
   if(!S.auction)S.inputWarnings.push('竞价快照日期、阶段或逐股回执不齐');
  }
 }
 try{
  const result=readAuctionArchive(logs.map(f=>path.join(root,f)),{privateOnly:true});
  if(result.unavailableArchives||result.conflicts.size)S.inputWarnings.push('竞价日志存在冲突或不可读副本');
  const rows=result.records.filter(r=>dayOf(r.date)===S.day&&auctionReviewScope(r,now)!=='unknown');
  if(rows.length)S.auctionLog=rows;
 }catch{S.inputWarnings.push('竞价日志原件不可读');}
}

// 21315 and 21506. The cache alone cannot prove an intact journal, a
// current revision or clean news coverage. Never bootstrap newsRisk here.
function restoreNews(S,archive,now){
 if(!eligible(archive))return;
 const {newsIsCurrent}=require('../core/news-sentiment');
 S.news={};
 for(const key of ['goodAll','badAll','neutralAll']){
  const rows=archive[key];
  if(!Array.isArray(rows))continue;
  S.news[key]=rows.filter(r=>eligible(r)&&r.type===key.slice(0,-3)&&nameOK(r.title)&&
    newsIsCurrent(r.publishedAt,now)&&/^[a-f0-9]{64}$/.test(r.newsEvidence?.eventHash)&&
    (r.receivedAt==null||stamp(r.receivedAt)&&r.receivedAt>=r.publishedAt&&r.receivedAt<=now));
 }
}
function loadInputs(root,now=Date.now()){
 if(!stamp(now)||typeof root!=='string'||!path.isAbsolute(root))throw Error('行情私有目录或计算时点无效');
 const day=aShareCalendarDate(now);
 const S={day,recovered:true,stocks:[],stocksAt:null,stocksVersion:null,sectors:[],sectorsInd:[],
  sectorsDay:null,sectorsAt:null,sectorHistory:{},stockBoards:new Map(),boardMembers:new Map(),
  fundDays:new Map(),flow5d:new Map(),flowByCode:new Map(),newsRisk:new Map(),
  auction:null,auctionTicks:{},roster:null,dailyRoster:null,inputWarnings:[]};
 if(!tradeDay(day)){S.inputWarnings.push('非已确认交易日');return S;}
 const read=file=>evidence(root,file,S.inputWarnings);
 restoreStocks(S,root,read('stocks_snapshot.json'),now);
 const roster=readRoster(path.join(root,'data','exchange-roster'),day,{privateOnly:true});
 // Daily results are evaluated now. Do not retroactively bind a later
 // exchange roster to the separate, earlier intraday publication.
 if(verifiedBoardCoverage(roster,now)){
  S.dailyRoster=roster;
  if(S.stocksAt==null||roster.receivedAt<=S.stocksAt)S.roster=roster;
 }
 restoreSectors(S,read('sectors.json'),read('sector_history.json'),now);
 restoreBoards(S,read('stock_industry.json'),read('stockBoards.json'),now);
 restoreAuction(S,root,read('auction_snapshot.json'),now);
 restoreNews(S,read('news.json'),now);
 const events=read('sentinel_log.json');
 if(Array.isArray(events)){
  const rows=events.filter(e=>eligible(e)&&codeOK(e.code)&&sameDay(e.at,day,now)&&
   ['surge','rush','seal'].includes(e.type)&&validResearchContext(e,day,e.at));
  if(rows.length)S.ztSentLog=rows;
 }
 return S;
}
module.exports={loadInputs,files,restoreOpening};
