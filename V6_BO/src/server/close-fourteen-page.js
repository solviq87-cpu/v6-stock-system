'use strict';
const {startCloseRead,sharedRead}=require('./close-read-worker');
const {isMainThread,parentPort,workerData}=require('node:worker_threads');
const {reportedHistory}=require('../core/close-market-scan');
const {quoteObservationView,quoteRecordId}=require('../core/quote-observation-view');
const {stockMeasurements}=require('../core/stock-measurements');
const {closeReview,usableBoardReceipt}=require('../core/live-fourteen-evidence');

const size=25;
const safety={historicalOnly:true,canTrade:false,canNotify:false,canTrain:false,decisionUsable:false,completeForScope:false};
function project({day,snapshotId,histories,candidates,reportedBars,reconciled,sessions,offset,total,boards,boardVersion=null}){
 const now=Date.now(),calendar=new Set(sessions),session=d=>calendar.has(d);
 if(!session(day))throw Error('收盘日未通过交易日核验');
 const items=candidates.map((item,i)=>{
  const {code,name,price,score,quoteRecordId:id}=item;
  const base={rank:offset+i+1,code,name,price,score,quoteRecordId:id};
  const original=reportedHistory({day,snapshotId,reportedBars,reconciled},histories,code);
  const missing=reason=>({...base,reason,status:'unavailable'});
  if(!original)return missing('该证券缺少与本批相符的原报日线');
  const {history,quote}=original;
  if(quote.code!==code||quote.tradeDate!==day||quote.price!==price||quoteRecordId(quote)!==id||
     history.receivedAt!==item.historyReceivedAt)throw Error('收盘凭证已变更');
  const projected={code,...quoteObservationView(quote,now),priceBasis:quote.priceBasis,
   ...stockMeasurements(quote,history,{session,now})};
  // A delayed close cannot import the live session's sector, auction or limit list.
  const review=closeReview(code,name,history,projected,now,{quotes:[quote],turnoverCheck:original.turnoverCheck},session,boards?.get(code));
  if(review.status!=='available')return missing(review.reason);
  if(review.tradeDate!==day||review.quoteRecordId!==id||review.items.length!==14||review.comparisonVersion!==1||
     !review.retrospective||review.canTrade!==false||review.canNotify!==false||review.canTrain!==false)
    throw Error('十四条件归属不一致');
  const {verdict,hits,known,unknown,excluded,exclusionPending,minHits,evaluatorVersion,historySource,
         historyReceivedAt,quoteAt,receivedAt,inputSource,items:rules}=review;
  return {...base,status:'available',board:review.board??null,turnoverCheck:review.turnoverCheck,verdict,hits,known,unknown,excluded,exclusionPending,minHits,evaluatorVersion,
    historySource,historyReceivedAt,quoteAt,receivedAt,inputSource,
    delayedReceipt:review.delayedReceipt===true,availableAt:review.availableAt??null,
    rules:rules.map(({i,name,ok,unknown,note,source,at,invalidation,branches})=>({i,name,branches,
      state:unknown?'unknown':ok?'hit':'miss',note,source,at,invalidation}))};
 });
 return {ok:true,...safety,scope:'close-score-fourteen',comparisonVersion:1,day,snapshotId,boardVersion,items,total,offset,evaluatedAt:now};
}

// Positive, price-paired sealed rows only. Neither absence from a vendor
// pool nor a broken-board entry establishes a zero consecutive-limit count.
function retainedBoards(scan,report,context,now=Date.now()){
 const day=scan?.day,market=scan?.market;
 if(!day||!market||!context?.breadth||!['day','source','knownAt','quoteAt','observed','total','adv','dec','flat']
    .every(k=>context.breadth[k]===market[k]))return null;
 const pair=require('../core/close-review-evidence').pairedClosePrices(report,context,day,now);
 if(!pair?.sealed||!usableBoardReceipt(report,now)||
    ![report.poolPair,report.sealed,report.broken].every(x=>usableBoardReceipt(x,pair.poolReceivedAt)))return null;
 const quotes=new Map(Array.from(context.observations(),q=>[q.code,q]));
 const rows=new Map();
 for(const row of report.sealed.records){
  const {symbol:code,price,consecutiveLimits:limitUpCount,breakCount,sealedFundsCny:sealAmount,amountCny:amount}=row;
  const quote=quotes.get(code),id=quoteRecordId(quote);
  if(!id||!usableBoardReceipt(row,pair.poolReceivedAt)||!Number.isSafeInteger(limitUpCount)||limitUpCount<1||row.amountConflict||row.priceBasis&&row.priceBasis!=='unadjusted'||
     row.amountUnit!=null&&row.amountUnit!=='CNY'||row.currency!=null&&row.currency!=='CNY')continue;
  rows.set(code,{scope:'paired-close-sealed',source:'eastmoney',code,tradeDate:day,price,quoteRecordId:id,
   receivedAt:pair.poolReceivedAt,limitUpCount,unit:'CNY',breakCount:Number.isSafeInteger(breakCount)&&breakCount>=0?breakCount:null,
   sealAmount:Number.isFinite(sealAmount)&&sealAmount>=0?sealAmount:null,amount:Number.isFinite(amount)&&amount>0?amount:null,
   retrospective:true,canTrade:false,canNotify:false,canTrain:false});
 }
 if(!rows.size)return null;
 const version=require('node:crypto').createHash('sha256').update(JSON.stringify([scan.snapshotId,pair.poolReceivedAt,
   [...rows.values()].sort((a,b)=>a.code.localeCompare(b.code))])).digest('hex');
 for(const board of rows.values())board.boardVersion=version;
 return {version,rows};
}

// One observation per original candidate rank. A page refresh replaces
// its previous contribution, and a new scan or board revision starts empty.
const reviews=new WeakMap();
function recordPage(scan,page){
 const previous=reviews.get(scan);
 const pages=previous?.version===page.boardVersion?previous.pages:new Map();
 const rows=page.items.map((r,i)=>{
  const original=scan.candidates[page.offset+i];
  if(!original||r.code!==original.code||r.quoteRecordId!==original.quoteRecordId||
     r.rank!==page.offset+i+1)throw Error('候选与原批次不一致');
  if(r.status==='unavailable')return {code:r.code,state:'unavailable'};
  if(!['pass','fail','unknown'].includes(r.verdict)||!r.evaluatorVersion)throw Error('判据缺失');
  return {code:r.code,state:r.verdict,version:r.evaluatorVersion,minHits:r.minHits};
 });
 pages.set(page.offset,{rows,at:page.evaluatedAt});
 reviews.set(scan,{version:page.boardVersion,pages});
}
function reviewedScope(scan,readBoards){
 const saved=reviews.get(scan);
 if(!saved)return null;
 if((readBoards(scan)?.version??null)!==saved.version){reviews.delete(scan);return null;}
 const counts={pass:0,fail:0,unknown:0,unavailable:0},codes=new Set(),examples=[];
 let version=null,minHits=null,evaluatedAt=0;
 for(const [offset,page] of [...saved.pages].sort(([a],[b])=>a-b)){
  evaluatedAt=Math.max(evaluatedAt,page.at);
  for(const [i,row] of page.rows.entries()){
   if(codes.has(row.code))return null;
   codes.add(row.code);
   counts[row.state]++;
   if(row.state==='unavailable')continue;
   version??=row.version;minHits??=row.minHits;
   if(row.version!==version||row.minHits!==minHits)return null;
   if(row.state==='pass'&&examples.length<12)examples.push({code:row.code,rank:offset+i+1});
  }
 }
 return {...safety,scope:'close-score-fourteen',day:scan.day,snapshotId:scan.snapshotId,
   boardVersion:saved.version,total:scan.candidates.length,reviewed:codes.size,counts,
   evaluatorVersion:version,minHits,evaluatedAt,examples};
}

const groups=new WeakMap();
const noBoards=()=>null;
async function readPage(runtime,params,histories,session,readBoards=noBoards,signal){
 signal?.throwIfAborted();
 const scan=runtime?.read();
 if(!scan||scan.day!==params.get('day')||scan.snapshotId!==params.get('snapshot')||
    [...params.keys()].some(k=>!['day','snapshot','scope','offset','token'].includes(k)||params.getAll(k).length!==1)||
    params.get('scope')!=='close'||!/^(0|[1-9]\d{0,4})$/.test(params.get('offset')??'0'))
  throw Error('日期、批次或参数不符');
 const offset=Number(params.get('offset')??0),total=scan.candidates.length;
 if(offset%size||offset&&offset>=total)throw Error('分页越界');
 const {day,snapshotId}=scan;
 if(!groups.has(scan))groups.set(scan,new Map());
 const pending=groups.get(scan);
 const key=JSON.stringify([day,snapshotId,offset,histories]);
 const existing=pending.get(key);
 if(existing&&(existing.session!==session||existing.readBoards!==readBoards))throw Error('复核来源不一致');
 const result=await sharedRead(pending,key,()=>{
  if(pending.size>=2)throw Error('计算中，请稍后重试');
  const source=readBoards(scan),boardVersion=source?.version??null;
  const candidates=scan.candidates.slice(offset,offset+size);
  const reconciled=scan.reconciled;
  const boards=new Map(candidates.map(({code})=>[code,source?.rows.get(code)]));
  const reportedBars=new Map(candidates.map(({code})=>[code,scan.reportedBars.get(code)]));
  // Freeze the host calendar for the original bars. Do not infer trading days from weekdays.
  const sessions=[];
  for(let i=0,end=Date.parse(day+'T00:00:00Z');i<550;i++){
   const d=new Date(end-i*86400000).toISOString().slice(0,10);
   if(session(d))sessions.push(d);
  }
  const task=startCloseRead(__filename,{day,snapshotId,histories,candidates,reportedBars,reconciled,sessions,offset,total,boards,boardVersion},25000);
  return {...task,session,readBoards,validate:page=>{
   if(runtime.read()!==scan||(readBoards(scan)?.version??null)!==boardVersion)throw Error('批次已更换');
   recordPage(scan,page);
  }};
 },signal);
 signal?.throwIfAborted();
 return result;
}
if(!isMainThread&&require.main===module)parentPort.postMessage(project(workerData));
module.exports={readPage,project,retainedBoards,reviewedScope};
