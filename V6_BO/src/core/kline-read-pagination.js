'use strict';
// Strict historical cursor: end is an EXCLUSIVE China trading-date cutoff.
// Date cursor is not a provider quote timestamp. No market requests or orders.
function dateKey(x){
 const s=typeof x==='string'&&/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(x)?x.replace(/-/g,''):'';
 return /^\d{8}$/.test(s)?s:'';
}
function validCursor(s){
 if(!/^\d{8}$/.test(s))return false;
 const y=+s.slice(0,4),m=+s.slice(4,6),d=+s.slice(6,8);
 const ms=Date.UTC(y,m-1,d);
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===
  s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8);
}
function paginateKlineRows(rows,{n=60,end=''}={}){
 if(!Array.isArray(rows))throw Error('历史K线必须是数组');
 const limit=Math.max(20,Math.min(240,Number(n)||60));
 const cutoff=parseCursor(end);
 if(cutoff===null)throw Error('K线结束日期必须是有效YYYYMMDD');
 // klineRows returns chronological rows. Refuse malformed ordering rather than
 // leaking future bars into earlier pages or silently duplicating sessions.
 let prev='';
 for(const r of rows){
  const key=dateKey(r?.date);
  if(!validCursor(key)||prev&&key<=prev)
   throw Error('历史K线日期无效、重叠或非升序');
  prev=key;
 }
 let upper=rows.length;
 if(cutoff){
  let lo=0,hi=rows.length;
  while(lo<hi){
   const mid=(lo+hi)>>1;
   if(dateKey(rows[mid].date)>=cutoff)hi=mid;
   else lo=mid+1;
  }
  upper=lo;
 }
 const start=Math.max(0,upper-limit);
 // Legacy caches can carry a placeholder zero amount on a traded bar.
 // It is unknown, not a confirmed zero. Do not rewrite the source cache.
 const page=rows.slice(start,upper).map(row=>
  Number.isFinite(row.volume)&&row.volume>0&&row.amount===0?{...row,amount:null}:row);
 const hasMore=start>0&&page.length>0;
 return {rows:page,n:page.length,asOf:page.at(-1)?.date||null,
  hasMore,nextEnd:hasMore?dateKey(page[0].date):null};
}
function parseCursor(value){
 if(value==null||value==='')return '';
 const key=dateKey(value);
 return validCursor(key)?key:null;
}
// A page selects dates, not the history from which a moving average is
// measured. Only the prior 59 bars are needed for the existing longest MA.
// Keep unfinished or truncated periods on the chart, outside completed MAs.
function pageAverages(series,page,calculate){
 if(!page.length)return null;
 const last=series.findIndex(row=>row.date===page.at(-1).date);
 const start=last+1-page.length;
 if(start<0||!page.every((row,i)=>row.date===series[start+i].date))
  throw Error('K线均线与分页日期不匹配');
 const window=series.slice(Math.max(0,start-59),last+1)
   .map(row=>row.periodComplete===true&&row.close>0?row:{close:null});
 const averages=calculate(window);
 return Object.fromEntries(Object.entries(averages).map(([k,values])=>[k,values.slice(-page.length)]));
}
// Hash only the eligible prefix. An older page must reproduce the exact
// candles used for the first page's previous close and moving averages.
// Newer sessions beyond the requested cutoff must never affect the stamp.
function pageContinuity(series,page,code,period,history){
 const start=series.length-page.rows.length;
 if(start<0||!page.rows.every((row,i)=>series[start+i].date===row.date))
  throw Error('K线分页与截点不一致');
 const digest=require('node:crypto').createHash('sha256');
 digest.update(JSON.stringify(['kline-v1',code,period,history.src,history.adjust,history.frequency,
  history.volumeUnit,history.sharesPerLot,history.amountUnit,history.amountMethod]));
 const append=rows=>{for(const row of rows)digest.update('\n'+JSON.stringify(row));};
 append(series.slice(0,start));
 const preceding=page.hasMore?digest.copy().digest('hex'):null;
 append(series.slice(start));
 return {through:digest.digest('hex'),preceding};
}
module.exports={paginateKlineRows,parseCursor,pageAverages,pageContinuity};
