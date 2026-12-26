'use strict';
// Ex-post exclusion diagnostic with true acquisition clocks, no changes to either source, no value imputations or action-adjusted prices.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const req=require('node:module').createRequire(path.resolve('server.js'));
const L=req('./src/core/wb129-learning-ledger.cjs'),F=req('./src/core/forward-signal-observer');
const ctx=L.loadContext('..'),queue=L.frozenSignalQueue(ctx),O=process.argv[2],read=f=>JSON.parse(fs.readFileSync(f));
const e=read(path.join(O,'action-source.json')),replay=read(path.join(O,'replay456.json'));
assert.equal(e.unexpectedBreaks.length,0);assert.equal(e.events.length,27);
const known=Math.max(...e.receipts.map(m=>Date.parse(m.knownAt)));assert.ok(known>Date.parse('2026-12-26T00:00:00Z'));
const end=ctx.days.at(-1),days=ctx.dates;
const stocks=ctx.syms.map(symbol=>({symbol,bars:[...ctx.bySym.get(symbol).values()].map(b=>({date:b.date,close:b.close,volume:b.volume,suspended:false})),corporateActions:e.events.filter(a=>a.symbol===symbol).map(a=>a.day)}));
const actions=new Map(stocks.map(s=>[s.symbol,s.corporateActions]));
const crosses=(c,a,b)=>actions.get(c).filter(x=>x>a&&x<=b);
const feed={...ctx.feed,datasetId:'WB122-independent-crosscheck-with-ex-date-annotations-after-the-fact'};
const view=F.evaluateForward(F.freezeCohort({schemaVersion:1,feed,signals:queue.signals},{now:known,recordProtocol:true}),{schemaVersion:1,feed,calendar:days,stocks,asOf:end,observedAt:known},{now:known});
assert.ok(!view.verifiedLive&&!view.canTrade&&!view.executionSimulated&&!view.prospectiveCertified);
const final=L.forwardForDay(ctx,queue,end),warnings=[];
const mean=x=>x.length?x.reduce((s,n)=>s+n,0)/x.length:null;
const impact={};
for(const [j,h] of F.HORIZONS.entries()){
 let missing=0,within=[],flagged=[];
 for(const [i,r] of view.records.entries()){
   const w=r.windows[j],o=final.records[i],u=o.windows[j];
   assert.equal(o.signalId,r.signalId);assert.equal(w.targetDate,u.targetDate);
   if(w.status==='calendar-incomplete'){missing++;assert.equal(u.status,w.status);continue}
   const flaggedDates=crosses(r.symbol,r.signalDate,w.targetDate);
   if(!flaggedDates.length){assert.equal(w.status,'observed');assert.equal(u.priceReturnPct,w.priceReturnPct);within.push(w.priceReturnPct)}
   else{
    assert.equal(w.status,'corporate-action-unresolved');assert.equal(w.priceReturnPct,null);assert.equal(u.status,'observed');flagged.push(u.priceReturnPct);
    warnings.push({h,id:r.signalId,target:w.targetDate,exDates:flaggedDates,before:u.status,diagnostic:w.status})
   }
 }
 assert.equal(replay.final[h].observed,within.length+flagged.length);assert.equal(replay.final[h].incomplete,missing);
 assert.equal(view.groups[0].windows[j].observedCount,within.length);
 impact[h]={reported:within.length+flagged.length,incomplete:missing,exDateOverlap:flagged.length,remain:within.length,beforeUnadjustedGrossPct:replay.final[h].meanGrossPct,excludingFlaggedGrossPct:mean(within),flaggedGrossPct:mean(flagged)};
}
const byH={},original=[1,3,5,10,20],research=[1,5,20,60];
for(const h of new Set([...original,...research])){
 let flagged=0,all=0,prefix=0,both=0,exSignal=0,tail=0;
 for(let i=ctx.input.splitDay;i<days.length;i++)for(const s of ctx.syms){
    const d=days[i-h],target=days[i];all++;
    const cross=crosses(s,d,target).length>0,featureCross=crosses(s,days[i-h-20],d).length>0;
    if(cross){flagged++;if(i>=days.length-60)tail++}
    if(featureCross)prefix++;
    if(cross&&featureCross)both++;
    if(actions.get(s).includes(d))exSignal++;
 }
 byH[h]={all,distinctExDateTargets:flagged,distinctExDateInFeaturePrefix20:prefix,inBoth:both,signalAtExDate:exSignal,unaffectedByEither:all-flagged-prefix+both,overlapInLast60TargetSessions:tail};
}
const totals=hs=>hs.map(h=>byH[h]).reduce((r,a)=>Object.fromEntries(Object.keys(a).map(k=>[k,(r[k]||0)+a[k]])),{});
const business=read(path.join(process.argv[3],'before.json')).business;
const risks={};
for(const [name,b] of Object.entries(business)){
 const holdings=new Map(),spans=[],pending=[],trades=[],review=Object.fromEntries(original.map(h=>[h,{unmatured:0,flagged:0,noFlag:0}]));
 for(const x of b.fillsDetail){
   assert.ok(x.simulated);
   if(x.side==='BUY'){
     assert.ok(!holdings.has(x.code));holdings.set(x.code,x);const i=days.indexOf(x.tradingDay);
     for(const h of original){
       const target=days[i+h];
       if(!target){review[h].unmatured++;continue}
       if(crosses(x.code,x.tradingDay,target).length){review[h].flagged++;trades.push({h,buy:x.id,target,exDates:crosses(x.code,x.tradingDay,target)});}
       else review[h].noFlag++;
     }
   }else{
     const prior=holdings.get(x.code);assert.ok(prior);holdings.delete(x.code);
     const dates=crosses(x.code,prior.tradingDay,x.tradingDay);
     if(dates.length)spans.push({symbol:x.code,buy:prior.tradingDay,sell:x.tradingDay,quantity:x.quantity,exDates:dates})
   }
 }
 for(const [s,x]of holdings){
   const dates=crosses(s,x.tradingDay,end);
   if(dates.length)pending.push({symbol:s,buy:x.tradingDay,asOf:end,quantity:x.quantity,exDates:dates})
 }
 risks[name]={review,closedAcrossEx:spans,openAcrossEx:pending,reviewWarnings:trades};
}
const summary={head:replay.head,asOf:end,diagnosticFirstPossibleAt:new Date(known).toISOString(),actionEvents:e.events.length,withinReport:e.exDatesInReport,impact,warnings,allMatured109Days:{byHorizon:byH,receipts:totals([...original,...research]),unique:totals(new Set([...original,...research]).values().toArray())},paperFillScope:risks,realForwardAdded:0,exDatePolicy:'Flag only when signalDate < exDate <= targetDate. The 20-session factor prefix considers the 20 transitions up to and including the signal day. Unresolved actions are excluded; no rescaling, dividends credited, date shifts, or inference that a quiet interval was certified.',caution:'Ex-post diagnostic only. The augmented view is independent in memory with its own dataset ID. Source clocks kept separate from original, no frozen histories modified.'};
fs.writeFileSync(path.join(O,'actions.json'),JSON.stringify(summary,null,2)+'\n');console.log({impact,unique:summary.allMatured109Days.unique,receipts:summary.allMatured109Days.receipts,closed:risks.candidate.closedAcrossEx,open:risks.candidate.openAcrossEx,reviews:risks.candidate.review});
