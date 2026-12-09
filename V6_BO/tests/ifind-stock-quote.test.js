'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fetchIfindStockQuote,parseQuote,createBudgetedIfindQuote}=require('../src/core/ifind-stock-quote');
const now=Date.parse('2026-12-03T09:35:00+08:00');
const sample=()=>({errorcode:0,dataVol:4,tables:[{thscode:'600000.SH',table:{tradeDate:['2026-12-03'],tradeTime:['09:34:59'],latest:[10.01],preClose:[10]}}]});
const settings={code:'600000',token:'FIXTURE_TOKEN',freePlanConfirmed:true,remainingCells:4,clock:()=>now};
const response=p=>new Response(JSON.stringify(p),{status:200,headers:{'Content-Type':'application/json'}});
test('official fixed POST; research only, exact source clock and no credential echo',async()=>{
 let n=0;const out=await fetchIfindStockQuote({...settings,fetchImpl:async(url,o)=>{n++;assert.equal(url,'https://quantapi.51ifind.com/api/v1/real_time_quotation');assert.equal(o.method,'POST');assert.equal(o.redirect,'error');assert.equal(o.headers.access_token,'FIXTURE_TOKEN');assert.deepEqual(JSON.parse(o.body),{codes:'600000.SH',indicators:'tradeDate,tradeTime,latest,preClose'});return response(sample());}});
 assert.equal(n,1);assert.equal(out.status,'fresh-unverified');assert.equal(out.quote.quoteAt,now-1000);assert.equal(out.receivedAt,now);assert.equal(out.quote.price,10.01);assert.equal(out.dataVol,4);assert.equal(out.canTrade,false);assert.equal(out.canNotify,false);assert.equal(out.canTrain,false);assert.equal(out.verifiedLive,false);assert.ok(!JSON.stringify(out).includes('FIXTURE_TOKEN'));
});
for(const [label,change] of [['no credential',s=>delete s.token],['invalid credential',s=>s.token='bad\r\n'],['no entitlement',s=>s.freePlanConfirmed=false],['insufficient budget',s=>s.remainingCells=3],['closed market',s=>s.clock=()=>Date.parse('2026-12-03T12:00:00+08:00')]])test(label+' makes zero requests',async()=>{const s={...settings};change(s);const out=await fetchIfindStockQuote({...s,fetchImpl:()=>{throw Error('unexpected request');}});assert.equal(out.requestAttempted,false);assert.equal(out.quote,null);});
for(const [label,change] of [['wrong symbol',p=>p.tables[0].thscode='000001.SZ'],['duplicate rows',p=>p.tables.push(p.tables[0])],['unknown timestamp',p=>delete p.tables[0].table.tradeTime],['future timestamp',p=>p.tables[0].table.tradeTime=['09:35:01']],['invalid date',p=>p.tables[0].table.tradeDate=['2026-11-31']],['missing price',p=>p.tables[0].table.latest=[null]],['duplicate price',p=>p.tables[0].table.latest=[10,11]],['provider error',p=>p.errorcode=1],['unknown quota',p=>delete p.dataVol],['unexpected usage',p=>p.dataVol=5]])test(label+' rejects without leaking response',async()=>{const p=sample();change(p);p.errmsg='FIXTURE_TOKEN';const out=await fetchIfindStockQuote({...settings,fetchImpl:async()=>response(p)});assert.equal(out.status,'unavailable');assert.equal(out.requestAttempted,true);assert.equal(out.quote,null);assert.ok(!JSON.stringify(out).includes('FIXTURE_TOKEN'));});
test('exact 15s boundary; old and cross-date quotes stay dated',async()=>{for(const [date,time,status] of [['2026-12-03','09:34:45','fresh-unverified'],['2026-12-03','09:34:44.999','dated-snapshot'],['2026-12-02','15:00:00','dated-snapshot']]){const p=sample();p.tables[0].table.tradeDate=[date];p.tables[0].table.tradeTime=[time];const out=await fetchIfindStockQuote({...settings,fetchImpl:async()=>response(p)});assert.equal(out.status,status);}});
test('transport timeout and oversized body fail closed, no retry',async()=>{let n=0;const out=await fetchIfindStockQuote({...settings,timeoutMs:100,fetchImpl:()=>{n++;return new Promise(()=>{});}});assert.equal(n,1);assert.equal(out.status,'unavailable');const big=await fetchIfindStockQuote({...settings,fetchImpl:async()=>new Response('x'.repeat(65537),{headers:{'Content-Type':'application/json'}})});assert.equal(big.status,'unavailable');});
test('redirect is rejected even if a transport reports HTTP 200',async()=>{const r=response(sample());Object.defineProperty(r,'url',{value:'https://untrusted.invalid/'});const out=await fetchIfindStockQuote({...settings,fetchImpl:async()=>r});assert.equal(out.status,'unavailable');assert.equal(out.quote,null);});
test('clock rollback rejected',async()=>{let n=0;const out=await fetchIfindStockQuote({...settings,clock:()=>n++===0?now:now-1,fetchImpl:async()=>response(sample())});assert.equal(out.status,'unavailable');});
test('Shenzhen identity, no invented time aliases',()=>{const p=sample();p.tables[0].thscode='000001.SZ';assert.equal(parseQuote(p,'000001',now).quote.exchange,'SZ');delete p.tables[0].table.tradeTime;p.tables[0].time=[now];assert.throws(()=>parseQuote(p,'000001',now));});

test('covered weekday excluded by research calendar does not spend quota',async()=>{
 let calls=0;
 const out=await fetchIfindStockQuote({...settings,readCalendar:opts=>{
  assert.deepEqual(opts,{asOf:now,symbol:'600000'});
  return {status:'available',tradeDates:['2026-12-02','2026-12-04']};
 },fetchImpl:async()=>{calls++;throw Error('unexpected request');}});
 assert.equal(calls,0);assert.equal(out.requestAttempted,false);assert.equal(out.reason,'outside-research-trading-calendar');assert.equal(out.quote,null);
});
test('calendar unknown, malformed, or unreadable fails closed before quota use',async()=>{
 for(const readCalendar of [()=>({status:'unavailable',tradeDates:[]}),()=>({status:'available',tradeDates:null}),()=>{throw Error('unreadable');}]){
  let calls=0;const out=await fetchIfindStockQuote({...settings,readCalendar,fetchImpl:async()=>{calls++;throw Error('unexpected');}});
  assert.equal(calls,0);assert.equal(out.reason,'trading-calendar-unavailable');assert.equal(out.requestAttempted,false);
 }
});
test('original bundled calendar refuses a weekday beyond its coverage',async()=>{
 let calls=0;const out=await fetchIfindStockQuote({...settings,clock:()=>Date.parse('2027-01-04T09:35:00+08:00'),fetchImpl:async()=>{calls++;throw Error('unexpected');}});
 assert.equal(calls,0);assert.equal(out.reason,'trading-calendar-unavailable');assert.equal(out.requestAttempted,false);
});
test('receipt clock jumping to another session day cannot return a quote',async()=>{
 let n=0;const out=await fetchIfindStockQuote({...settings,clock:()=>n++===0?now:now+86400000,fetchImpl:async()=>response(sample())});
 assert.equal(out.status,'unavailable');assert.equal(out.quote,null);assert.equal(out.requestAttempted,true);
});

const budgetEnv={V6_IFIND_ACCESS_TOKEN:'FIXTURE_TOKEN',V6_IFIND_FREE_PLAN_CONFIRMED:'1',V6_IFIND_BUDGET_FILE:'/private/fixture.json'};
const budgetClock={clock:()=>now,isOpenDay:()=>true};
test('direct native iFinD transport cannot bypass the persistent free grant',async()=>{
 const originalFetch=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async()=>{calls++;return response(sample());};
  const out=await fetchIfindStockQuote(settings);
  assert.equal(calls,0);assert.equal(out.requestAttempted,false);assert.equal(out.reason,'free-budget-unavailable');assert.equal(out.quote,null);
 }finally{globalThis.fetch=originalFetch;}
});
test('configured free grant is used without a separate enable flag',async()=>{
 let reservations=0,calls=0;
 const read=createBudgetedIfindQuote({env:budgetEnv,governor:{run:async(u,fn)=>fn(),checkResponse(){}},
  reserve:(file,at)=>{assert.equal(file,budgetEnv.V6_IFIND_BUDGET_FILE);assert.equal(at,now);return ++reservations===1;},
  fetchImpl:async()=>{calls++;return response(sample());}});
 assert.equal((await read('600000',budgetClock)).status,'fresh-unverified');
 const depleted=await read('600000',budgetClock);assert.equal(depleted.requestAttempted,false);assert.equal(depleted.reason,'free-budget-unavailable');assert.equal(calls,1);
});
test('missing entitlement or governor denial never spends quota',async()=>{
 let reservations=0,calls=0;
 for(const env of [{},{...budgetEnv,V6_IFIND_FREE_PLAN_CONFIRMED:'0'},{...budgetEnv,V6_IFIND_BUDGET_FILE:''},budgetEnv]){
  const read=createBudgetedIfindQuote({env,governor:{run:async()=>{throw Error('restricted');},checkResponse(){}},
   reserve:()=>{reservations++;return true;},fetchImpl:async()=>{calls++;return response(sample());}});
  assert.equal((await read('600000',budgetClock)).requestAttempted,false);
 }
 assert.equal(calls,0);assert.equal(reservations,0);
});
test('a failed physical request consumes a reservation without retries',async()=>{
 let reservations=0,calls=0;
 const read=createBudgetedIfindQuote({env:budgetEnv,governor:{run:async(u,fn)=>fn(),checkResponse(){}},
  reserve:()=>++reservations===1,fetchImpl:async()=>{calls++;throw Error('network');}});
 assert.equal((await read('600000',budgetClock)).requestAttempted,true);
 assert.equal((await read('600000',budgetClock)).requestAttempted,false);
 assert.equal(calls,1);assert.equal(reservations,2);
});
