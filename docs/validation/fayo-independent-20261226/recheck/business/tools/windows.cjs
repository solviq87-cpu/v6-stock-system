'use strict';
// Original engine only, no state writes. Use an independent SZSE control series.
// This does not create Tencent journal entries and cannot fill an original gap.
const path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {reviewOriginalPriceWindow}=require(path.resolve('src/core/daily-pick-review'));
const input=require(path.resolve(process.argv[2]));
const asOf=input.checksAsOf,source='szse-market-snapshot';
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const out={scope:'Original calculation invoked with a late SZSE-only control. The corporate-action flag in this control means official ex date. Other corporate effects not attested. No original journal insertion.',asOf,rows:[]};
for(const code of ['000795','000837','002475']){
 const data=input.securities[code],seq=data.rows;
 const anchor=input.anchors.find(s=>s.code===code);
 assert.equal(data.haltNoticeInWindow,false);
 const dates=seq.slice(2).map(r=>r.date);
 const bars=seq.slice(2).map(r=>{
  const {date,open,high,low,close}=r;
  return {date,open,high,low,close,volume:Math.round(Number(r.reportedWanShares)*10000),
     priceBasis:'unadjusted',knownAt:Date.parse(input.quotes.knownAt),corporateAction:r.exInMemo,
     corporateActionKnownAt:Date.parse(input.memos['ex'+date.slice(-2)].xlsx.receivedAt)};
 });
 const event={kind:'analysis',recordedAt:asOf,data:{symbol:code,provider:source,priceBasis:'unadjusted',currency:'CNY',asOf,observationHash:digest(bars),bars}};
 event.hash=digest(event);
 for(const n of [1,3]){
  const ref={code,source,price:seq[1].close,priceBasis:'unadjusted'};
  const control=reviewOriginalPriceWindow(ref,dates,n,[event],asOf,true);
  const original=anchor?reviewOriginalPriceWindow({code,source:anchor.source,price:anchor.price,priceBasis:'unadjusted'},dates,n,[event],asOf,true):null;
  const unknownBars=bars.map(({corporateAction,corporateActionKnownAt,...rest})=>rest);
  const absentEvent={...event,data:{...event.data,observationHash:digest(unknownBars),bars:unknownBars}};
  delete absentEvent.hash;absentEvent.hash=digest(absentEvent);
  const noActionField=reviewOriginalPriceWindow(ref,dates,n,[absentEvent],asOf,true);
  const atHistoricalClose=reviewOriginalPriceWindow(ref,dates,n,[event],Date.parse(dates[n-1]+'T16:00:00+08:00'));
  const r={code,n,reference:ref.price,control:{status:control.status,execution:control.execution,changePct:control.changePct,netReturn:control.netReturn,unadjustedDigest:digest(control)},unmatchedOriginal:original?.status,missingAction:noActionField.status,atHistoricalClose:atHistoricalClose.status};
  out.rows.push(r);
  assert.equal(control.status,code==='002475'?'corporate-action-present':'observed');
  assert.equal(noActionField.status,'corporate-action-unknown');
  assert.equal(atHistoricalClose.changePct,null);
  if(anchor){
   assert.equal(original.changePct,null);
   assert.ok(Math.abs(control.changePct-anchor.observations.find(e=>e.days===n).fromOfficialClosePct)<=0.00000051);
  }else assert.equal(control.changePct,null);
 }
}
console.log(JSON.stringify(out,null,2));
