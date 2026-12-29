"use strict";
// ============================================================
// 短线速览分析模块（2026-11-02，合并自 a_share_short_term_system）
// 把短线系统的核心洞察并入量化看盘速览页：
//   ① 情绪周期定位（强势股反馈率 → 修复期可做/亢奋期回避/冰点期谨慎）
//   ② 趋势择时（指数20日线）
//   ③ 短线候选股（复用精选池 + 亢奋期高位股回避）
// 数据来源：复用现有 S.ztPool / S.klines + 同花顺直连渠道（实时，免 em 慢链）。
// ============================================================

const {aShareCalendarDate}=require('./src/core/a-share-calendar');
const {nextDay,tradeDay}=require('./src/core/learning-outcome-integrity');
const {BASE_QUOTE_MAX_AGE_MS}=require('./src/core/quote-observation-view');
const {watchShortline}=require('./src/core/shortline-screening-receipt');
const {shortlineResult,strongPositiveRate,sentimentCycle,trendTiming}=require('./src/selection/shortline');
async function fetchThsPool(date){
  const day=String(date).replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
  if(!tradeDay(day))return null;
  const book=await require('./src/research/shortline-market-backfill').fetchVerifiedThsBook(day);
  return book?.sealed.records.map(r=>({code:r.symbol,name:r.name}))??null;
}
async function fetchSinaKline(symbol,count=30){
  if(symbol!=='sh000001'||!Number.isSafeInteger(count)||count<21||count>250)return null;
  const url='https://quotes.sina.cn/cn/api/json_v2.php/CN_MarketDataService.getKLineData?symbol='+symbol+'&scale=240&ma=no&datalen='+count;
  const {raw}=await require('./src/core/research-curl-bytes').requestResearchBytes(url,{timeoutMs:3500});
  const rows=JSON.parse(raw.toString('utf8'));
  if(!Array.isArray(rows)||rows.length<21)return null;
  return rows.map(r=>({date:r?.day,close:/^\d+(?:\.\d+)?$/.test(String(r?.close))?Number(r.close):null}));
}

// A read can share public market inputs, never another request's shortlist.
let latest;
async function indexObservation(em,day){
  const {fetchKlineTx}=em||{};
  if(typeof fetchKlineTx==='function'){
    try{
      const snapshot=await fetchKlineTx('1.000001',30);
      if(snapshot?.indexCode==='1.000001'&&snapshot.src==='tx'&&snapshot.adjust==='unadjusted'&&
         snapshot.frequency==='1d'&&snapshot.rows?.at(-1)?.date===day&&snapshot.rows.length>=21)
        return {value:snapshot.rows,receivedAt:snapshot.receivedAt,source:'tencent-index'};
    }catch(error){
      if(error.code==='MARKET_RESTRICTED')throw error;
    }
  }
  const value=await fetchSinaKline('sh000001',30);
  return {value,receivedAt:Date.now(),source:'sina-index'};
}
function observation(day,now,em){
  if(latest?.day===day&&now>=latest.start&&now<latest.until)return latest.task;
  const slot={day,start:now,until:now+60000};
  latest=slot;
  slot.task=Promise.allSettled([
    require('./src/research/shortline-market-backfill').fetchVerifiedThsBook(day).then(value=>({value,receivedAt:Date.now()})),
    indexObservation(em,day)
  ]).then(([pool,index])=>({
    pool:pool.value,index:index.value,errors:[pool,index].flatMap((r,i)=>r.status==='rejected'?
      [{source:i?'sh000001':'ths',reason:String(r.reason?.code||'fetch-failed').slice(0,50)}]:[])
  }));
  return slot.task;
}

async function analyzeShortline(S,em,options={}){
  const now=Date.now(),day=aShareCalendarDate(now);
  if(!tradeDay(day))return shortlineResult({},day,null,null,now);
  const current=watchShortline(S);
  const prior=options.readPrior?.(day);
  let timeout;
  const bounded=new Promise(resolve=>{
    timeout=setTimeout(()=>resolve({errors:[{source:'overview',reason:'timeout'}]}),9000);
  });
  const [packet,archive]=await Promise.all([Promise.race([observation(day,now,em),bounded]),prior]).finally(()=>clearTimeout(timeout));
  if(day!==aShareCalendarDate(Date.now()))return {status:'not-ready',candidates:[],completeForScope:false,note:'交易日切换，等待刷新'};
  if(!current())return {status:'not-ready',candidates:[],completeForScope:false,canTrade:false,canNotify:false,
    note:'短线原批次在读取时发生变更，请读取最新结果。'};
  return shortlineResult(S,day,archive,packet,Date.now());
}
module.exports={analyzeShortline,strongPositiveRate,sentimentCycle,trendTiming,fetchThsPool,fetchSinaKline,shortlineResult};
