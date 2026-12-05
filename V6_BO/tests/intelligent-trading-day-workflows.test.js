'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const {marketFrame}=require('../src/core/opportunity-visuals');
const {marketTurnover}=require('../src/core/close-review-evidence');
const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
const {createDecisionCenterBackground}=require('../src/server/decision-center-background');
const day='2026-11-25',at=Date.parse(day+'T10:00:00+08:00'),close=Date.parse(day+'T15:30:00+08:00'),code='600000';
test('A46 original report label cannot move premarket, auction or close to another session',()=>{
 for(const [key,start,end,now] of [['premarket','09:26','09:31','09:27'],['auction','09:30','09:35','09:31'],['close','14:30','14:35','14:31']]){
  const r=buildAssistantScheduledReport({key,day,dueAt:Date.parse(day+'T'+start+':00+08:00'),expiresAt:Date.parse(day+'T'+end+':00+08:00')},{now:Date.parse(day+'T'+now+':00+08:00'),session:{calendarKnown:false}});
  assert.equal(r.ready,false);assert.equal(r.reason,'REPORT_TIME_OR_IDENTITY_INVALID');
 }
});
test('A47 hotspot aggregation excludes duplicate, future and cross-day original quote identities',()=>{
 const q=patch=>({code,pct:1,sector:'行业',quoteSource:'tencent',quoteAt:at,receivedAt:at,...patch});
 const r=marketFrame([q(),q({pct:3}),q({code:'000001'}),q({code:'000002',quoteAt:at+1}),q({code:'000003',tradeDate:'2026-11-24'})],at);
 assert.equal(r.count,1);assert.equal(r.mean,1);assert.equal(r.excludedRows,4);
 assert.equal(marketFrame([q(),q({code:'000001',pct:-1})],at).mean,0);
});
test('A48 close turnover refuses conflicting duplicate exchange receipts, bad time and wrong identity',()=>{
 const a=['1.000001','0.399001'].map(code=>({code,tradeDate:day,quoteAt:close,turnoverAmountYuan:1e8}));
 assert.equal(marketTurnover(a,day),2e8);
 assert.equal(marketTurnover([...a,{...a[0],turnoverAmountYuan:2e8}],day),null);
 for(const patch of [{quoteAt:String(close)},{sourceConflict:true},{symbol:'0.399001'}])assert.equal(marketTurnover([{...a[0],...patch},a[1]],day),null);
});
test('B13/B37 old board and changed session cannot enqueue a new original freeze',async()=>{
 for(const scenario of ['board','phase','day']){
  let now=at,s={openDay:true,minute:600,day},calls=0;
  const board={day,sessionOpen:true,weather:{status:'ok'},cards:[],scan:{},ruleVersion:'v'};
  const runtime=createDailyPickRuntime({enabled:()=>true,session:()=>s,now:()=>now,options:()=>({}),decision:async()=>{
   if(scenario==='phase'){s={...s,minute:690};now+=90*60000;}
   if(scenario==='day'){now+=86400000;s={...s,day:'2026-11-26'};}
   return scenario==='board'?{...board,day:'2026-11-24'}:board;
  },job:async()=>{calls++;return {ok:true};}});
  await runtime.tick();assert.equal(calls,0);
 }
});
test('future backfill receipt cannot rotate cursor or trigger a collection',async()=>{
 let calls=0;
 const runtime=createDailyPickRuntime({enabled:()=>true,session:()=>({openDay:true,minute:930,day}),now:()=>close,options:()=>({}),job:async()=>({ok:true,result:{day:'2026-11-26',needed:[{symbol:code,provider:'tencent'}]}}),collect:async()=>{calls++;return {ok:false};}});
 await assert.rejects(runtime.tick(),/日期/);assert.equal(calls,0);
});
test('background work cannot start under previous day or explicitly unknown calendar',async()=>{
 for(const session of [{openDay:true,trading:true,minute:600,day:'20261124'},{openDay:true,trading:true,minute:600,day:'20261125',calendarKnown:false}]){
  let calls=0;const worker=createDecisionCenterBackground({clock:()=>at,enabled:()=>true,isPrimary:()=>true,session:()=>session,candidates:()=>[code],collectHistory:async()=>{calls++;},collectFinancials:async()=>{calls++;return {ok:false};}});
  await worker.tick();assert.equal(calls,0);
 }
});
