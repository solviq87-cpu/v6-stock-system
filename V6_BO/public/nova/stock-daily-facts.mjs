import {decisionDay} from './decision-model.mjs';

// Descriptive fields from the same returned K-line page, never an execution quote.
export function stockDailyFacts({code,rows=[],quality={},source,day,now=Date.now()}={}){
 if(!Number.isSafeInteger(now)||now<=0||now>=8e15||!Array.isArray(rows)||!quality||typeof quality!=='object')return null;
 const target=decisionDay(day);
 source=quality.source||source;
 if(!/^\d{6}$/.test(code||'')||!target||typeof source!=='string'||!source.trim()||quality.missingReason&&quality.missingReason!=='source-behind-target')return null;
 if(quality.receivedAt!=null&&(!Number.isSafeInteger(quality.receivedAt)||quality.receivedAt<=0||quality.receivedAt>now))return null;
 const observedAt=quality.receivedAt??now,observedDay=new Date(observedAt+28800000).toISOString().slice(0,10);
 const closed=rows.filter(row=>decisionDay(row?.date)===row.date&&row.date<=target&&
  !(row.date===quality.tradeDate&&quality.dailyBarFinalityUsable===false)&&
  (row.date<observedDay||row.date===observedDay&&observedAt>=Date.parse(observedDay+'T15:10:00+08:00')));
 if(!closed.length)return null;
 const date=closed.map(row=>row.date).sort().at(-1),same=closed.filter(row=>row.date===date),row=same[0];
 const values=['open','high','low','close'];
 if(same.some(r=>r.code&&r.code!==code||values.some(k=>!Number.isFinite(r[k])||r[k]<=0||r[k]!==row[k]))||
  row.high<Math.max(row.open,row.close,row.low)||row.low>Math.min(row.open,row.close,row.high))return null;
 const fields=values.map((key,i)=>({key,label:['开盘','最高','最低','收盘'][i],value:row[key],unit:'元'}));
 if(['shares','share'].includes(quality.volumeUnit)&&Number.isFinite(row.volume)&&row.volume>=0)
  fields.push({key:'volume',label:'成交量',value:row.volume,unit:'股'});
 if(quality.amountUnit==='CNY'&&['reported','close-times-volume-estimate'].includes(quality.amountMethod)&&Number.isFinite(row.amount)&&row.amount>=0)
  fields.push({key:'amount',label:quality.amountMethod==='reported'?'成交额':'估算成交额',value:row.amount,unit:'元'});
 return {code,date,source,priceBasis:quality.priceBasis||'unknown',receivedAt:quality.receivedAt??null,fields,
  status:'closed-daily-history',canTrade:false,canNotify:false};
}
