'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reviewCrossMarketLead:lead,reviewCommonAssetShock:shock}=require('../src/core/cross-market-lead-review');
const knownAt=Date.parse('2025-11-01T00:00:00Z'),cnSrc='documented-cn',hkSrc='documented-hk';
const mk=(market,code,source,day,cl,open,close)=>({market,code,source,day,adjustment:'hfq',currency:market==='CN'?'CNY':'HKD',suspended:false,canTrade:false,open,close,consensusKnownAt:cl+3000,supportingSources:[source,source+'-independent'],knownAt:cl+1000,observedAt:cl+1000,availableAt:cl+2000});
function fixture(){const days=[];for(let t=Date.parse('2025-12-01');days.length<58;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))days.push(new Date(t).toISOString().slice(0,10));
 const close=(d,m)=>Date.parse(d+(m==='CN'?'T15:00:00+08:00':'T16:00:00+08:00'));
 const calendar=m=>({status:'observed',source:'documented-'+m+'-calendar',knownAtMs:knownAt,days:[...days],openAtByDay:Object.fromEntries(days.map(d=>[d,d+'T09:30:00+08:00'])),closeAtByDay:Object.fromEntries(days.map(d=>[d,d+'T16:00:00+08:00']))});
 const admitted=[];let v=100;for(let i=0;i<days.length;i++){const d=days[i],delta=(i%3===0?-.01:i%3===1?.012:.018);const old=v;v*=1+delta;admitted.push(mk('HK','HSI',hkSrc,d,close(d,'HK'),old,v));const sign=i<34?1:i%2?1:-1;admitted.push(mk('CN','000985',cnSrc,d,close(d,'CN'),100,100*(1+sign*(.005+i%4*.002))));}
 const plan={leader:{market:'HK',code:'HSI',source:hkSrc,currency:'HKD'},target:{market:'CN',code:'000985',source:cnSrc,currency:'CNY'},trainStart:days[3],trainEnd:days[26],testStart:days[28],testEnd:days[55],registeredAt:close(days[27],'CN')+600000};
 return {plan,calendars:{CN:calendar('CN'),HK:calendar('HK')},admitted,asOf:close(days.at(-1),'CN')+600000,days};}
test('actual original cross-market function evaluates only previous completed foreign sessions, disjoint holdouts and descriptive correlation',()=>{const x=fixture(),r=lead(x);assert.equal(r.status,'descriptive-holdout-comparison');const pairs=[...r.training.pairs,...r.holdouts.flatMap(h=>h.pairs)];assert.ok(pairs.every(p=>p.foreignDate<p.targetDate&&p.signalKnownAt<p.targetOpenAt&&p.targetKnownAt>=p.targetCloseAt));assert.equal(new Set(pairs.map(p=>p.foreignDate)).size,pairs.length);assert.ok(r.holdouts.every(h=>Number.isFinite(h.pairedReturnCorrelation)));assert.equal(r.causalTransmissionVerified,false);assert.equal(r.canTrade,false);assert.equal(r.leadingConfirmed,false);});
test('fake supports, withdrawn observations and explicit late receipts cannot enter paired study',()=>{for(const mutate of [r=>r.supportingSources=[r.source,'mock-source'],r=>r.supportingSources=['a','b'],r=>r.sourceConflict=true,r=>r.withdrawn=true,r=>r.availableAt=r.consensusKnownAt+1,r=>r.evidence=[{source:r.source,synthetic:true},{source:r.source+'-independent'}]]){const x=fixture();for(const r of x.admitted.filter(r=>r.market==='HK'))mutate(r);const v=lead(x);assert.equal(v.training.paired,0);assert.equal(v.correlationChange,null);assert.ok(v.unknownRows.length>0);}});
test('strict local-date, sparse and false exchange calendar evidence fail closed',()=>{for(const mutate of [x=>delete x.calendars.HK.days[2],x=>x.calendars.HK.closeAtByDay[x.days[2]]='2025-02-30T16:00:00+08:00',x=>x.calendars.HK.source='fixture-calendar',x=>x.calendars.HK.retracted=true]){const x=fixture();mutate(x);assert.equal(lead(x).status,'unknown');}});
test('same-session asset shock requires intact original source-admission evidence',()=>{const x=fixture(),date=x.days[20],t=Date.parse(date+'T15:00:00+08:00'),series=[{code:'000985',kind:'broad-index',source:cnSrc},{code:'510001',kind:'industry-etf',source:cnSrc}],plan={series,date,registeredAt:knownAt,thresholdPct:1},admitted=series.map(s=>mk('CN',s.code,s.source,date,t,100,98)),comparisons=series.map(s=>({market:'CN',code:s.code,day:date,adjustment:'hfq',status:'admitted',independentSources:2}));const run=()=>shock({plan,calendar:x.calendars.CN,gate:{admitted,comparisons},asOf:t+600000});assert.equal(run().shock,'common-down-observation');admitted[0].retracted=true;assert.equal(run().shock,null);delete admitted[0].retracted;comparisons[0].sourceConflict=true;assert.equal(run().shock,null);assert.equal(run().canTrade,false);});

test('cross-market pairs require explicit source receipts to cover the declared support at the decision cutoff',()=>{
 const run=mutate=>{
  const x=fixture();
  for(const r of x.admitted.filter(r=>r.market==='HK')){
   r.evidence=r.supportingSources.map(source=>({source,publisher:source,market:r.market,code:r.code,day:r.day,availableAt:r.availableAt}));
   mutate(r);
  }
  return lead(x).training.paired;
 };
 assert.ok(run(()=>{})>0);
 for(const change of [
  r=>{r.evidence[1].source=r.evidence[0].source;},
  r=>{r.evidence[1].publisher=r.evidence[0].publisher;},
  r=>{r.evidence[1].code='other';},
  r=>{r.evidence[1].availableAt=r.consensusKnownAt+1;}
 ])assert.equal(run(change),0);
});
