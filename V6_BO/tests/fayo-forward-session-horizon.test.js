'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateForwardOutcomes}=require('../src/strategy/signal-outcome-journal');
const days=['2026-12-03','2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-14','2026-12-15','2026-12-16','2026-12-17'];
const at=d=>Date.parse(d+'T16:00:00+08:00');
const bar=(date,i)=>({date,open:10+i,high:11+i,low:9+i,close:10+i,volume:100});
function fixture(){
 const sessions=[];
 for(let t=Date.parse(days[0]);t<=Date.parse(days.at(-1));t+=86400000){
  const date=new Date(t).toISOString().slice(0,10);sessions.push({date,open:days.includes(date)});
 }
 const calendarByExchange={SSE:{schemaVersion:1,exchange:'SSE',source:'synthetic-only',from:days[0],to:days.at(-1),sessions}};
 return {journal:[{id:'frozen-one',code:'600001',date:days[0],price:10,observedAt:at(days[0]),frozenAt:at(days[0])}],stocks:[{symbol:'600001',bars:days.map(bar)}],now:at(days.at(-1)),calendarByExchange};
}
test('exact exchange-session targets ignore weekends, including all windows',()=>{
 const out=evaluateForwardOutcomes(fixture());
 assert.deepEqual(out.outcomes.map(x=>[x.horizon,x.exitDate]),[[1,days[1]],[3,days[3]],[5,days[5]],[10,days[10]]]);
 assert.equal(out.horizonBasis,'exchange-trading-sessions');
 assert.equal(out.prospectiveCertified,false);
 assert.equal(out.calendarEvidence[0].metadata.verifiedExternal,false);
});
test('missing or suspended target or intermediate sessions never move the horizon',()=>{
 for(const mutate of [x=>x.stocks[0].bars.splice(1,1),x=>{x.stocks[0].bars[1].suspended=true;},x=>{x.stocks[0].bars[1].volume=0;}]){
  const f=fixture();mutate(f);const out=evaluateForwardOutcomes(f);
  assert.equal(out.outcomes.length,0);assert.equal(out.metrics[1].missingOrSuspended,1);
  assert.equal(out.metrics[10].missingOrSuspended,1);assert.equal(out.metrics[10].winRate,null);
 }
});
test('unknown calendar, wrong exchange and incomplete coverage cannot generate a return',()=>{
 for(const c of [null,{}, {BSE:fixture().calendarByExchange.SSE}]){
  const f=fixture();f.calendarByExchange=c;const out=evaluateForwardOutcomes(f);
  assert.equal(out.outcomes.length,0);assert.equal(out.metrics[1].calendarUnknown,1);
 }
 const f=fixture();f.calendarByExchange.SSE.sessions.pop();
 const out=evaluateForwardOutcomes(f);assert.equal(out.outcomes.length,0);
});
test('late freezes are excluded, invalid base price is not silently rebased',()=>{
 const late=fixture();late.journal[0].frozenAt=at(days[1]);
 assert.equal(evaluateForwardOutcomes(late).metrics[1].lateObservation,1);
 const wrong=fixture();wrong.journal[0].price=9;
 assert.equal(evaluateForwardOutcomes(wrong).metrics[1].invalid,1);
});
test('evaluation at a prior cutoff does not read future OHLC validity',()=>{
 const f=fixture();f.now=at(days[1]);f.stocks[0].bars[9].close=null;
 const out=evaluateForwardOutcomes(f);assert.deepEqual(out.outcomes.map(x=>x.horizon),[1]);
 assert.equal(out.metrics[3].pending,1);
});
test('same signal twice and conflicting stock series cannot increase sample count',()=>{
 const f=fixture();f.journal.push({...f.journal[0]});
 let out=evaluateForwardOutcomes(f);assert.equal(out.metrics[1].invalid,2);assert.equal(out.outcomes.length,0);
 const g=fixture();g.stocks.push({...g.stocks[0]});out=evaluateForwardOutcomes(g);
 assert.equal(out.metrics[1].invalid,1);assert.equal(out.outcomes.length,0);
});
test('uncovered legacy dates remain unknown and previously stored bar-count receipts retain their bytes',()=>{
 const {appendOutcomeReceipts}=require('../src/strategy/signal-outcome-journal');
 const f=fixture(),current=evaluateForwardOutcomes(f).attempts[0];
 const previous=structuredClone(current);
 previous.horizonBasis=previous.outcome.horizonBasis='legacy-bar-count-unverified';
 const initial=appendOutcomeReceipts([], [previous], {asOf:f.now,recordedAt:f.now}).records;
 const bytes=JSON.stringify(initial);
 const migrated=appendOutcomeReceipts(initial,[current],{asOf:f.now,recordedAt:f.now});
 assert.equal(JSON.stringify(migrated.records.slice(0,1)),bytes);
 assert.equal(migrated.records[1].previousFingerprint,initial[0].fingerprint);
 assert.equal(migrated.summary.currentStableObserved,1);
 assert.equal(migrated.summary.currentNonconflictingMetrics[1].evaluated,1);
 const changed=structuredClone(current);
 changed.outcome.returnPct+=1;
 const revised=appendOutcomeReceipts(migrated.records,[changed],{asOf:f.now,recordedAt:f.now});
 assert.equal(revised.summary.currentStableObserved,0);
 assert.equal(revised.summary.revisedObserved,1);
 f.journal[0].date='2026-12-02';
 const uncovered=evaluateForwardOutcomes(f);
 assert.equal(uncovered.metrics[1].calendarUnknown,1);
 assert.equal(uncovered.outcomes.length,0);
});
