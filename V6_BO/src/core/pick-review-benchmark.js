'use strict';
const {digest}=require('./research-workspace-store');
const {aShareCalendarDate}=require('./a-share-calendar');
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const clash=row=>['withdrawn','retracted','superseded','conflict','sourceConflict','quoteSourceConflict','simulated','synthetic','mock','fixture'].some(key=>row?.[key]===true);
function anchors(indices,at){
 return (Array.isArray(indices)?indices:[]).filter(q=>['1.000001','0.399001'].includes(q.code)&&
  ['tencent-index','sina-index'].includes(q.quoteSource)&&!clash(q)&&valid(q.price)&&
  Number.isSafeInteger(q.quoteAt)&&Number.isSafeInteger(q.receivedAt)&&q.quoteAt<=q.receivedAt&&
  q.receivedAt<=at&&at-q.quoteAt<=15000&&aShareCalendarDate(q.quoteAt)===aShareCalendarDate(at))
  .map(q=>({code:q.code,price:q.price,quoteAt:q.quoteAt,receivedAt:q.receivedAt,source:q.quoteSource}));
}
function forPick(anchors,code,at){
 const index=/^6/.test(code)?'1.000001':/^[03]/.test(code)?'0.399001':null;
 const rows=anchors.filter(q=>q.code===index&&q.quoteAt===at);
 if(!rows.length||rows.some(q=>q.price!==rows[0].price))return null;
 return rows[0];
}
function closingIndex(anchor,date,series,now,prior){
 if(!anchor||!date||Date.parse(date+'T15:10:00+08:00')>now)return null;
 // A stored reference hash is useful only when it authenticates these exact
 // displayed fields. Never reuse an unrelated or internally changed quote.
 const priorBase=prior?.target===date&&prior.code===anchor.code&&prior.startAt===anchor.quoteAt&&prior.startPrice===anchor.price&&
  prior.startSource===anchor.source&&valid(prior.closePrice)&&typeof prior.endSource==='string'&&!!prior.endSource.trim()&&
  Number.isSafeInteger(prior.receivedAt)&&prior.receivedAt>=Date.parse(date+'T15:00:00+08:00')&&prior.receivedAt<=now&&!clash(prior);
 const priorValid=priorBase&&(prior.status==='conflict'?prior.changePct===null:
  prior.status==='observed'&&Number.isFinite(prior.changePct)&&Math.abs(prior.changePct-(prior.closePrice/anchor.price-1)*100)<=1e-8&&
  hash(prior.referenceHash)&&prior.referenceHash===digest([anchor,date,{price:prior.closePrice,source:prior.endSource,receivedAt:prior.receivedAt}]));
 if(priorValid&&prior.status==='conflict')return prior;
 const records=[];
 for(const group of series||[]){
  if(group.code!==anchor.code||!group.source||group.day<date||clash(group)||!Number.isSafeInteger(group.knownAt)||
     group.knownAt>now||group.knownAt<Date.parse(date+'T15:00:00+08:00')||!Array.isArray(group.bars))continue;
  for(const bar of group.bars)if(bar[0]===date&&valid(bar[1]))records.push({price:bar[1],source:group.source,receivedAt:group.knownAt});
 }
 if(!records.length)return priorValid&&hash(prior.referenceHash)?prior:null;
 const end=records[0],common={code:anchor.code,target:date,startPrice:anchor.price,startAt:anchor.quoteAt,
  startSource:anchor.source,status:'observed',closePrice:end.price,endSource:end.source,receivedAt:end.receivedAt};
 if(records.some(row=>row.price!==end.price)||priorValid&&prior.closePrice!==end.price)return {...common,status:'conflict',changePct:null};
 const changePct=(end.price/anchor.price-1)*100;
 return Number.isFinite(changePct)?{...common,changePct,referenceHash:digest([anchor,date,end])}:null;
}
module.exports={anchors,forPick,closingIndex};
