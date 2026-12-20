'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {reportedHistory}=require('../core/close-market-scan');
const {quoteObservationView,quoteRecordId}=require('../core/quote-observation-view');
const {stockMeasurements}=require('../core/stock-measurements');
const {closeReview}=require('../core/live-fourteen-evidence');

const size=25;
const safety={historicalOnly:true,canTrade:false,canNotify:false,canTrain:false,decisionUsable:false,completeForScope:false};
function project({day,snapshotId,histories,candidates,reportedBars,reconciled,sessions,offset,total}){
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
  const review=closeReview(code,name,history,projected,now,{quotes:[quote],turnoverCheck:original.turnoverCheck},session);
  if(review.status!=='available')return missing(review.reason);
  if(review.tradeDate!==day||review.quoteRecordId!==id||review.items.length!==14||
     !review.retrospective||review.canTrade!==false||review.canNotify!==false||review.canTrain!==false)
    throw Error('十四条件归属不一致');
  const {verdict,hits,known,unknown,excluded,exclusionPending,minHits,evaluatorVersion,historySource,
         historyReceivedAt,quoteAt,receivedAt,inputSource,items:rules}=review;
  return {...base,status:'available',turnoverCheck:review.turnoverCheck,verdict,hits,known,unknown,excluded,exclusionPending,minHits,evaluatorVersion,
    historySource,historyReceivedAt,quoteAt,receivedAt,inputSource,
    rules:rules.map(({i,name,ok,unknown,note,source,at,invalidation})=>({i,name,
      state:unknown?'unknown':ok?'hit':'miss',note,source,at,invalidation}))};
 });
 return {ok:true,...safety,scope:'close-score-fourteen',day,snapshotId,items,total,offset,evaluatedAt:now};
}

const pending=new Map();
async function readPage(runtime,params,histories,session){
 const scan=runtime?.read();
 if(!scan||scan.day!==params.get('day')||scan.snapshotId!==params.get('snapshot')||
    [...params.keys()].some(k=>!['day','snapshot','scope','offset','token'].includes(k)||params.getAll(k).length!==1)||
    params.get('scope')!=='close'||!/^(0|[1-9]\d{0,4})$/.test(params.get('offset')??'0'))
  throw Error('日期、批次或参数不符');
 const offset=Number(params.get('offset')??0),total=scan.candidates.length;
 if(offset%size||offset&&offset>=total)throw Error('分页越界');
 const {day,snapshotId}=scan,key=snapshotId+':'+offset;
 if(!pending.has(key)){
  if(pending.size>=2)throw Error('计算中，请稍后重试');
  const candidates=scan.candidates.slice(offset,offset+size);
  const reconciled=scan.reconciled;
  const reportedBars=new Map(candidates.map(({code})=>[code,scan.reportedBars.get(code)]));
  // Freeze the host calendar for the original bars. Do not infer trading days from weekdays.
  const sessions=[];
  for(let i=0,end=Date.parse(day+'T00:00:00Z');i<550;i++){
   const d=new Date(end-i*86400000).toISOString().slice(0,10);
   if(session(d))sessions.push(d);
  }
  const task=new Promise((resolve,reject)=>{
   const worker=new Worker(__filename,{workerData:{day,snapshotId,histories,candidates,reportedBars,reconciled,sessions,offset,total}});
   const timeout=setTimeout(()=>worker.terminate(),25000);
   worker.once('message',resolve);
   worker.once('error',reject);
   worker.once('exit',()=>{clearTimeout(timeout);reject(Error('核对未完成'));});
   worker.unref();
  }).finally(()=>pending.delete(key));
  pending.set(key,task);
 }
 const result=await pending.get(key);
 if(runtime.read()!==scan)throw Error('批次已更换');
 return result;
}
if(!isMainThread&&require.main===module)parentPort.postMessage(project(workerData));
module.exports={readPage,project};
