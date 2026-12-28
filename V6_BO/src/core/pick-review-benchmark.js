'use strict';
const {digest}=require('./research-workspace-store');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {marketEvidenceAdverse:clash}=require('./market-evidence-quality');
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
// Same accepted index identities as shortline-v6-data.indexState. Legacy
// snapshots with no name still require the original code and anchor.
const namedIndex={'1.000001':/^(?:上证指数|上证综指|上证综合指数)$/,'0.399001':/^(?:深证成指|深证成份指数|深证成指指数)$/};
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
 if(!anchor||clash(anchor)||!date||Date.parse(date+'T15:10:00+08:00')>now)return null;
 // A stored reference hash is useful only when it authenticates these exact
 // displayed fields. Never reuse an unrelated or internally changed quote.
 const priorBase=prior?.target===date&&prior.code===anchor.code&&prior.startAt===anchor.quoteAt&&prior.startPrice===anchor.price&&
  prior.startSource===anchor.source&&valid(prior.closePrice)&&typeof prior.endSource==='string'&&!!prior.endSource.trim()&&
  Number.isSafeInteger(prior.receivedAt)&&prior.receivedAt>=Date.parse(date+'T15:00:00+08:00')&&prior.receivedAt<=now;
 const priorBound=priorBase&&(prior.status==='conflict'?prior.changePct===null:
  prior.status==='observed'&&Number.isFinite(prior.changePct)&&Math.abs(prior.changePct-(prior.closePrice/anchor.price-1)*100)<=1e-8&&
  hash(prior.referenceHash)&&prior.referenceHash===digest([anchor,date,{price:prior.closePrice,source:prior.endSource,receivedAt:prior.receivedAt}]));
 const priorValid=priorBound&&!clash(prior,{historical:true});
 if(priorBound&&prior.status==='conflict')return prior;
 // An absent packet leaves the validated prior intact. A dated revocation
 // cancels this source's corresponding close, including its cached copy.
 const records=[],blocked=new Set();
 for(const group of Array.isArray(series)?series:[]){
  if(group?.code!==anchor.code||typeof group.source!=='string'||!group.source.trim()||!isAShareCalendarDate(group.day)||
     group.day<date||!Number.isSafeInteger(group.knownAt)||group.knownAt>now||group.knownAt<Date.parse(group.day+'T15:00:00+08:00'))continue;
  const matching=Array.isArray(group.bars)?group.bars.filter(bar=>Array.isArray(bar)&&bar[0]===date):[];
  if(clash(group,{historical:true})||clash({quoteStatus:group.status})||group.name!=null&&!namedIndex[group.code]?.test(group.name)){
   if(group.day===date||matching.length)blocked.add(group.source);
   continue;
  }
  for(const bar of matching)if(valid(bar[1]))records.push({price:bar[1],source:group.source,receivedAt:group.knownAt});
 }
 const available=records.filter(row=>!blocked.has(row.source)),usePrior=priorValid&&!blocked.has(prior.endSource);
 if(!available.length)return usePrior?prior:null;
 const end=available[0],common={code:anchor.code,target:date,startPrice:anchor.price,startAt:anchor.quoteAt,
  startSource:anchor.source,status:'observed',closePrice:end.price,endSource:end.source,receivedAt:end.receivedAt};
 // An identical or older replay cannot undo a withdrawal on the receipt.
 const disputedReplay=priorBound&&!priorValid&&available.some(row=>row.source===prior.endSource&&row.receivedAt<=prior.receivedAt);
 if(disputedReplay||available.some(row=>row.price!==end.price)||usePrior&&prior.closePrice!==end.price)return {...common,status:'conflict',changePct:null};
 const changePct=(end.price/anchor.price-1)*100;
 return Number.isFinite(changePct)?{...common,changePct,referenceHash:digest([anchor,date,end])}:null;
}
module.exports={anchors,forPick,closingIndex};
