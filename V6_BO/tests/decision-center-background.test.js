'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDecisionCenterBackground}=require('../src/server/decision-center-background');
function historyReceipt({code,day,now}){
  return {ok:true,result:{ok:true,status:'admitted',code,day,capturedAt:now,admittedGroups:1,fingerprint:'0'.repeat(64)}};
}
function financialEvidence(code,receivedAt){
  const {parseFinancials}=require('../src/core/public-stock-financials');
  const row=(date,roe)=>({SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:date,
    NOTICE_DATE:date==='2025-09-30'?'2025-10-30':'2026-10-30',UPDATE_DATE:'2026-10-30',ROEJQ:roe,
    ZCFZL:40,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10});
  const rows=[row('2025-09-30',10),row('2026-09-30',12)],raw=data=>JSON.stringify({success:true,result:{data}});
  const period=parseFinancials(raw(rows),{symbol:code,kind:'period',receivedAt});
  const quarter=parseFinancials(raw([rows[1]]),{symbol:code,kind:'quarter',receivedAt,period});
  return {symbol:code,source:'eastmoney-financials',datasets:{period,quarter}};
}
function fixture() {
  const s={now:Date.parse('2026-11-25T10:00:00+08:00'),primary:true,enabled:true,session:{openDay:true,trading:true,minute:600,day:'20261125'},calls:[]};
  const collect=kind=>async value=>{s.calls.push({kind,...value});return kind==='history'?historyReceipt(value):
    {ok:true,result:{marketContext:{financials:financialEvidence(value.code,s.now)}}};};
  const worker=createDecisionCenterBackground({clock:()=>s.now,enabled:()=>s.enabled,isPrimary:()=>s.primary,session:()=>s.session,
    candidates:()=>['600000','600001','600000','bad'],collectHistory:collect('history'),collectFinancials:collect('financials')});
  return {s,worker};
}
test('only the primary collects, one research task per minute and no history before close',async()=>{
  const {s,worker}=fixture();s.primary=false;await worker.tick();assert.equal(s.calls.length,0);
  s.primary=true;s.enabled=false;await worker.tick();assert.equal(s.calls.length,0);
  s.enabled=true;await worker.tick();await worker.tick();assert.equal(s.calls.length,1);assert.equal(s.calls[0].kind,'financials');
  s.now+=60000;await worker.tick();assert.equal(s.calls.length,2);assert.notEqual(s.calls[0].code,s.calls[1].code);
  s.now+=60000;await worker.tick();assert.equal(s.calls.length,2,'successful financials are not recaptured every minute');
  s.session.minute=915;s.session.trading=false;s.now+=60000;await worker.tick();assert.equal(s.calls.length,2);
  s.session.minute=960;s.now+=60000;await worker.tick();assert.equal(s.calls[2].kind,'history');
  assert.equal(s.calls[2].day,'2026-11-25');assert.equal(worker.status().running,false);
});
test('failed evidence stays missing and retries are bounded; a busy collector never overlaps',async()=>{
  let now=Date.parse('2026-11-25T15:15:00+08:00'),calls=0,release;
  const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
    session:()=>({openDay:true,trading:false,minute:960,day:'20261125'}),candidates:()=>['600000'],
    collectHistory:()=>{calls++;return new Promise(r=>{release=r;});},collectFinancials:async()=>({ok:false})});
  const first=worker.tick();await worker.tick();assert.equal(calls,1);release({ok:false});await first;
  assert.equal(worker.status().lastResult.status,'incomplete');
  now+=60000;await worker.tick();assert.equal(calls,1);
  now+=15*60000;const second=worker.tick();await new Promise(setImmediate);release({ok:false});await second;assert.equal(calls,2);
  now+=15*60000;const third=worker.tick();await new Promise(setImmediate);if(calls===3){release({ok:false});await third;}else await third;
  // Let the other independently bounded source task take its turn.
  if(calls<3){now+=15*60000;const retry=worker.tick();await new Promise(setImmediate);release({ok:false});await retry;}
  now+=20*60000;await worker.tick();assert.equal(calls,3,'three failed source captures per code/day at most');
});
test('holidays and lunch never start collection and next day has its own close evidence',async()=>{
  const {s,worker}=fixture();s.session.openDay=false;await worker.tick();assert.equal(s.calls.length,0);
  s.session.openDay=true;s.session.trading=false;s.session.minute=720;await worker.tick();assert.equal(s.calls.length,0);
  s.session.minute=960;await worker.tick();assert.equal(s.calls.length,1);
  s.now+=86400000;s.session.day='20261126';await worker.tick();assert.equal(s.calls[1].day,'2026-11-26');
});
test('a prior frozen signal keeps its outcome collection after it leaves every current pool',async()=>{
  let now=Date.parse('2026-11-26T16:00:00+08:00'),reads=0;
  const calls=[];
  const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
    session:()=>({openDay:true,trading:false,minute:960,day:'20261126'}),candidates:()=>[],
    historyCandidates:async()=>{reads++;return {ok:true,codes:['600000'],coverage:{nextCursor:40}};},
    collectHistory:async value=>{calls.push(value);return historyReceipt(value);},
    collectFinancials:async()=>{assert.fail('no current candidate financial collection');}});
  await worker.tick();assert.equal(calls.length,1);assert.equal(calls[0].code,'600000');
  assert.equal(calls[0].day,'2026-11-26');
  now+=60000;await worker.tick();assert.equal(reads,1);assert.equal(calls.length,1);
  now+=5*60000;await worker.tick();assert.equal(reads,2);assert.equal(calls.length,1,'already completed code is not recaptured');
});
test('pending history is paged and retains unresolved codes without confusing per-code retries',async()=>{
  let now=Date.parse('2026-11-26T16:00:00+08:00');const calls=[],cursors=[];
  const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
    session:()=>({openDay:true,trading:false,minute:960,day:'20261126'}),candidates:()=>['600009'],
    historyCandidates:async({cursor})=>{cursors.push(cursor);return {ok:true,codes:[cursor===0?'600000':'600001'],coverage:{nextCursor:cursor===0?40:0}};},
    collectHistory:async value=>{calls.push(value.code);return value.code==='600000'?{ok:false}:historyReceipt(value);},
    collectFinancials:async()=>({ok:false})});
  await worker.tick();assert.deepEqual(calls,['600000'],'pending outcome has priority over current picks');
  now+=5*60000;await worker.tick();assert.deepEqual(cursors,[0,40]);assert.deepEqual(calls,['600000','600001']);
  now+=11*60000;await worker.tick();assert.equal(calls.at(-1),'600000','unresolved previous page is retained');
});
test('an archive lookup cannot overlap and a role change during the lookup cannot dispatch collectors',async()=>{
  let primary=true,release,reads=0,calls=0;
  const worker=createDecisionCenterBackground({clock:()=>Date.parse('2026-11-26T16:00:00+08:00'),enabled:()=>true,isPrimary:()=>primary,
    session:()=>({openDay:true,trading:false,minute:960,day:'20261126'}),candidates:()=>[],
    historyCandidates:()=>{reads++;return new Promise(resolve=>{release=resolve;});},
    collectHistory:async()=>{calls++;},collectFinancials:async()=>{calls++;}});
  const running=worker.tick();await worker.tick();assert.equal(reads,1);
  primary=false;release({ok:true,codes:['600000']});await running;
  assert.equal(calls,0);assert.equal(worker.status().running,false);
});
test('a partial financial capture remains incomplete and retries instead of entering the six-hour success cache',async()=>{
  let now=Date.parse('2026-11-25T10:00:00+08:00'),calls=0;
  const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
    session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>['600000'],
    collectHistory:async()=>assert.fail('no intraday history'),collectFinancials:async()=>{
      calls++;const financials=financialEvidence('600000',now);
      if(calls===1)delete financials.datasets.period;
      return {ok:true,result:{marketContext:{financials}}};
    }});
  await worker.tick();assert.equal(worker.status().lastResult.status,'incomplete');
  now+=60000;await worker.tick();assert.equal(calls,1);
  now+=15*60000;await worker.tick();assert.equal(calls,2);assert.equal(worker.status().lastResult.status,'collected');
  now+=15*60000;await worker.tick();assert.equal(calls,2);
});
test('a new trading day clears retries but continues the bounded archive scan cursor',async()=>{
  let now=Date.parse('2026-11-25T16:00:00+08:00'),day='20261125';const cursors=[];
  const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
    session:()=>({openDay:true,trading:false,minute:960,day}),candidates:()=>[],
    historyCandidates:async({cursor})=>{cursors.push(cursor);return {ok:true,codes:[],coverage:{nextCursor:cursor+40}};},
    collectHistory:async()=>assert.fail('no pending code'),collectFinancials:async()=>assert.fail('no current candidate')});
  await worker.tick();now+=86400000;day='20261126';await worker.tick();
  assert.deepEqual(cursors,[0,40]);
});

test('actual background collection and incomplete receipts use one bounded parent trace without extra dispatch',async()=>{
 const {createRuntimeTrace}=require('../src/core/runtime-trace');
 let now=Date.parse('2026-11-25T16:00:00+08:00'),calls=0;
 const trace=createRuntimeTrace({clock:()=>now});
 const worker=createDecisionCenterBackground({trace,clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:false,minute:960,day:'20261125'}),candidates:()=>['600000'],
  collectHistory:async()=>{calls++;return {ok:false,privatePayload:'must not enter trace'};},
  collectFinancials:async()=>assert.fail('history must retain priority')});
 await worker.tick();await worker.tick();
 assert.equal(calls,1);
 const rows=trace.read().spans,root=rows.find(r=>r.stage==='task.decision-background'),stage=rows.find(r=>r.stage==='market.history');
 assert.ok(root&&stage);assert.equal(root.traceId,stage.traceId);assert.equal(stage.parentSpanId,root.spanId);
 assert.equal(stage.status,'unknown');assert.equal(root.status,'unknown');
 assert.equal(trace.read().active,0);
 // Match the symbol as a field value, not digits inside a valid timestamp/hash.
 assert.doesNotMatch(JSON.stringify(rows),/"600000"|must not enter trace|privatePayload/);
 for(const row of rows){assert.deepEqual(row.refs,{});assert.deepEqual(row.versions,{});}
});

test('late history lookup cannot dispatch or advance its cursor across the trading-day boundary',async()=>{
 let now=Date.parse('2026-11-25T16:00:00+08:00'),day='20261125',release;
 const calls=[],cursors=[];
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:false,minute:960,day}),candidates:()=>[],
  historyCandidates:({cursor})=>{cursors.push(cursor);return cursors.length===1?new Promise(r=>{release=r;}):
   Promise.resolve({ok:true,codes:['600001'],coverage:{nextCursor:40}});},
  collectHistory:async v=>{calls.push(v);return historyReceipt(v);},
  collectFinancials:async()=>assert.fail('no current candidate')});
 const first=worker.tick();await new Promise(setImmediate);
 now+=86400000;day='20261126';release({ok:true,codes:['600000'],coverage:{nextCursor:999}});
 await first;assert.equal(calls.length,0);assert.equal(worker.status().lastAttempt,null);
 await worker.tick();assert.deepEqual(cursors,[0,0]);
 assert.equal(calls.length,1);assert.equal(calls[0].day,'2026-11-26');assert.equal(calls[0].code,'600001');
});
test('disabled collector while awaiting archive does not consume its real attempt budget',async()=>{
 let now=Date.parse('2026-11-26T16:00:00+08:00'),enabled=true,release,reads=0,calls=0;
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>enabled,isPrimary:()=>true,
  session:()=>({openDay:true,trading:false,minute:960,day:'20261126'}),candidates:()=>['600000'],
  historyCandidates:()=>++reads===1?new Promise(r=>{release=r;}):Promise.resolve([]),
  collectHistory:async()=>{calls++;return {ok:true,result:{status:'admitted'}};},
  collectFinancials:async()=>assert.fail('history must take priority')});
 const first=worker.tick();await new Promise(setImmediate);
 enabled=false;release([]);await first;assert.equal(calls,0);assert.equal(worker.status().lastAttempt,null);
 enabled=true;now+=60000;await worker.tick();assert.equal(calls,1);
});

test('F25 delayed collector receipt cannot report current success across day, role, permission, phase or clock change',async()=>{
 const {createRuntimeTrace}=require('../src/core/runtime-trace');
 for(const change of ['day','role','permission','phase','clock']){
  let now=Date.parse('2026-11-25T16:00:00+08:00'),day='20261125',primary=true,enabled=true,minute=960,release,calls=0;
  const trace=createRuntimeTrace({clock:()=>now});
  const worker=createDecisionCenterBackground({trace,clock:()=>now,enabled:()=>enabled,isPrimary:()=>primary,
   session:()=>({openDay:true,trading:minute<900,minute,day}),candidates:()=>['600000'],
   collectHistory:()=>{calls++;return new Promise(resolve=>release=resolve);},collectFinancials:async()=>assert.fail('unexpected collection')});
  const running=worker.tick();await new Promise(setImmediate);await worker.tick();assert.equal(calls,1);
  if(change==='day'){now+=86400000;day='20261126';}
  if(change==='role')primary=false;
  if(change==='permission')enabled=false;
  if(change==='phase')minute=915;
  if(change==='clock')now--;
  release({ok:true,result:{status:'admitted'}});await running;
  const state=worker.status();assert.equal(state.running,false);assert.equal(state.lastResult.status,'superseded');
  assert.equal(state.lastAttempt.day,'2026-11-25');assert.equal(state.lastSuccessAt,null);
  assert.equal(state.lastResult.completedAt,change==='clock'?null:now);
  const spans=trace.read().spans;assert.equal(spans.find(x=>x.stage==='market.history').status,'blocked');
  assert.equal(spans.find(x=>x.stage==='task.decision-background').status,'blocked');
 }
});
test('F25 superseded history does not enter success cache and next trading day remains independent',async()=>{
 let now=Date.parse('2026-11-25T16:00:00+08:00'),day='20261125',release,calls=[];
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:false,minute:960,day}),candidates:()=>['600000'],
  collectHistory:v=>{calls.push(v);return calls.length===1?new Promise(r=>release=r):Promise.resolve(historyReceipt(v));},
  collectFinancials:async()=>({ok:false})});
 const first=worker.tick();await new Promise(setImmediate);now+=86400000;day='20261126';
 release({ok:true,result:{status:'admitted'}});await first;
 assert.equal(worker.status().lastSuccessAt,null);await worker.tick();
 assert.deepEqual(calls.map(x=>x.day),['2026-11-25','2026-11-26']);
 assert.equal(worker.status().lastResult.status,'collected');assert.equal(worker.status().lastSuccessAt,now);
});
test('F25 a rejected late callback is historical, not a current failure or success',async()=>{
 let primary=true,reject;
 const worker=createDecisionCenterBackground({clock:()=>Date.parse('2026-11-25T16:00:00+08:00'),enabled:()=>true,isPrimary:()=>primary,
  session:()=>({openDay:true,trading:false,minute:960,day:'20261125'}),candidates:()=>['600000'],
  collectHistory:()=>new Promise((resolve,r)=>reject=r),collectFinancials:async()=>assert.fail('unexpected')});
 const p=worker.tick();await new Promise(setImmediate);primary=false;reject(Error('late supplier failure'));await p;
 assert.equal(worker.status().lastResult.status,'superseded');assert.equal(worker.status().lastSuccessAt,null);
});

function afterCloseTask(collectHistory){
  let now=Date.parse('2026-11-26T16:00:00+08:00');
  const background=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
    session:()=>({openDay:true,trading:false,minute:960,day:'20261126'}),candidates:()=>[],
    historyCandidates:async()=>['600000'],collectHistory,collectFinancials:async()=>assert.fail('no financial task')});
  return {background,advance:ms=>{now+=ms;},clock:()=>now};
}
test('background requires an original history receipt bound to this identity, day and collection clock',async()=>{
  for(const patch of [{code:'600001'},{day:'2026-11-25'},{ok:false},{admittedGroups:0},
    {fingerprint:null},{capturedAt:Date.parse('2026-11-26T15:59:59+08:00')},{capturedAt:Date.parse('2026-11-26T16:00:01+08:00')}]){
    const {background}=afterCloseTask(async payload=>({ok:true,result:{...historyReceipt(payload).result,...patch}}));
    await background.tick();
    assert.equal(background.status().lastResult.status,'incomplete');
    assert.equal(background.status().lastSuccessAt,null);
  }
});
test('reused history carries the original freeze time and fingerprint across a later scheduler check',async()=>{
  const {clock,advance,background}=afterCloseTask(async payload=>{
    const r=historyReceipt(payload);
    Object.assign(r.result,{status:'already-collected',reused:true,capturedAt:payload.now-60000});
    return r;
  });
  advance(60000);
  const r=await background.tick();
  assert.equal(r.status,'collected');
  assert.equal(r.historyReceipt.capturedAt,clock()-60000);
  assert.equal(r.historyReceipt.fingerprint,'0'.repeat(64));
  assert.equal(r.historyReceipt.reused,true);
});
test('background worker contention does not exhaust an unspent upstream attempt budget',async()=>{
  let calls=0;
  const {advance,background}=afterCloseTask(async payload=>++calls<=3?
    {ok:false,httpStatus:503,code:'WORKSPACE_BUSY'}:historyReceipt(payload));
  for(let i=0;i<3;i++){
    assert.equal((await background.tick()).status,'deferred');
    advance(15*60000);
  }
  assert.equal((await background.tick()).status,'collected');assert.equal(calls,4);
});
test('after a restart, the persisted supplier deadline takes precedence and its final cap prevents extra admissions',async()=>{
  for(const exhausted of [false,true]){
    let calls=0;
    const {advance,background}=afterCloseTask(async payload=>{
      if(++calls>1)return historyReceipt(payload);
      return {ok:true,result:{ok:false,code:payload.code,day:payload.day,status:'bounded-retry-wait',
        attempts:exhausted?3:1,nextEligibleAt:exhausted?null:payload.now+2*60000}};
    });
    const first=await background.tick();assert.equal(first.status,'deferred');
    advance(60000);await background.tick();assert.equal(calls,1);
    advance(exhausted?3600000:60000);await background.tick();assert.equal(calls,exhausted?1:2);
  }
});
test('a current financial score cannot certify a new refresh using an old report receipt',async()=>{
 let now=Date.parse('2026-11-25T10:00:00+08:00'),calls=0;
 const background=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
   session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>['600000'],
   collectHistory:async()=>assert.fail('no intraday history'),collectFinancials:async()=>{
     const f=financialEvidence('600000',now);
     if(++calls===1)f.datasets.period={...f.datasets.period,receivedAt:now-60000};
     return {ok:true,result:{marketContext:{financials:f}}};
   }});
 assert.equal((await background.tick()).status,'incomplete');
 now+=15*60000;assert.equal((await background.tick()).status,'collected');
});
test('committed financial capture and later withdrawal notify once without making observers authoritative',async()=>{
 let now=Date.parse('2026-11-25T10:00:00+08:00'),archived=null,collections=0;const events=[];
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>['600000'],
  onChange:event=>{events.push(event);throw Error('observer failure must not fail committed collection');},
  readExistingFinancials:()=>({validationByCode:{'600000':{status:'ready',asOf:now,completedAt:now,expiresAt:now+1000}},byCode:archived?{'600000':archived}:{},missingByCode:archived?{}:{'600000':'尚无已封存的原始财报回执'}}),
  collectHistory:async()=>assert.fail('not a close session'),
  collectFinancials:async({code})=>{collections++;archived=financialEvidence(code,now);return {ok:true,result:{marketContext:{financials:archived}}};}});
 await worker.tick();assert.equal(worker.status().lastResult.status,'collected');assert.equal(events.length,1);assert.equal(events[0].available,true);
 now+=60000;archived=null;await worker.tick();assert.equal(events.length,2);assert.equal(events[1].available,false);assert.equal(worker.status().lastResult.status,'incomplete');
 now+=60000;await worker.tick();assert.equal(events.length,2);assert.equal(collections,1,'withdrawal does not bypass original retry cooldown');
});

test('L24 needs-based financial collection skips removed candidates after the original async archive lookup',async()=>{
 let now=Date.parse('2026-11-25T10:00:00+08:00'),candidates=['600000','600001'],release,reads=0;const calls=[],lookups=[];
 const missing=codes=>({validationByCode:Object.fromEntries(codes.map(code=>[code,{status:'ready',asOf:now,completedAt:now,expiresAt:now+1000}])),
  byCode:{},missingByCode:Object.fromEntries(codes.map(code=>[code,'尚无已封存的原始财报回执']))});
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>candidates,
  readExistingFinancials:codes=>{reads++;lookups.push(codes.slice());return reads===1?new Promise(r=>{release=r;}):Promise.resolve(missing(codes));},
  collectHistory:async()=>assert.fail('intraday must not start historical outcome collection'),
  collectFinancials:async({code})=>{calls.push(code);return {ok:false};}});
 const running=worker.tick();await new Promise(setImmediate);
 candidates=['600001','600002'];release(missing(['600000','600001']));await running;
 assert.deepEqual(calls,['600001']);assert.deepEqual(lookups,[['600000','600001']]);
 assert.equal(worker.status().lastAttempt.code,'600001');
 now+=60000;await worker.tick();assert.deepEqual(calls,['600001','600002']);
 assert.deepEqual(lookups[1],['600002']);
});

test('L24 disappearing candidates do not consume a financial retry or start an unreviewed new code',async()=>{
 let now=Date.parse('2026-11-25T10:00:00+08:00'),candidates=['600000'],release,reads=0;const calls=[];
 const missing=codes=>({validationByCode:Object.fromEntries(codes.map(code=>[code,{status:'ready',asOf:now,completedAt:now,expiresAt:now+1000}])),
  byCode:{},missingByCode:Object.fromEntries(codes.map(code=>[code,'尚无已封存的原始财报回执']))});
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>candidates,
  readExistingFinancials:codes=>++reads===1?new Promise(r=>{release=r;}):Promise.resolve(missing(codes)),
  collectHistory:async()=>assert.fail('unexpected historical collection'),
  collectFinancials:async({code})=>{calls.push(code);return {ok:false};}});
 const running=worker.tick();await new Promise(setImmediate);
 candidates=['600099'];release(missing(['600000']));assert.equal(await running,null);
 assert.deepEqual(calls,[]);assert.equal(worker.status().lastAttempt,null);
 candidates=['600000'];now+=60000;await worker.tick();
 assert.deepEqual(calls,['600000']);
});

 
// Exercise the original server factory (including its real scheduler) rather
// than constructing a different candidate publisher in the acceptance test.
// Only the archive and outbound supplier boundaries are controlled fixtures.
function originalServerBackgroundFixture(){
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 const start=source.indexOf('function decisionBackground(){'),end=source.indexOf('\nlet _paperConditionalStore=',start);
 assert.ok(start>=0&&end>start);
 const s={now:Date.parse('2026-11-25T10:00:00+08:00'),primary:true,replica:false,enabled:true,epoch:1,
  candidatePool:[{code:'600000'},{code:'600001'}],trendPool:[{code:'600001'},{code:'600002'},{code:'600003'}],
  archives:new Map(),pending:new Set(['600002']),corrupt:new Set(['600003']),calls:[],invalidated:[],events:[],reads:[]};
 s.archives.set('600000',financialEvidence('600000',s.now-1000));
 const reader={
  readReady(codes,{now}){
   s.reads.push([...codes]);
   const validationByCode={},byCode={},missingByCode={};
   for(const code of codes){
    validationByCode[code]={status:s.pending.has(code)?'pending':'ready',asOf:now,completedAt:now,expiresAt:now+1000};
    if(s.archives.has(code))byCode[code]=s.archives.get(code);
    else if(!s.pending.has(code))missingByCode[code]=s.corrupt.has(code)?'原始财报校验失败':'尚无已封存的原始财报回执';
   }
   return {validationByCode,byCode,missingByCode};
  },invalidate(code){s.invalidated.push(code);}
 };
 const options={jobGroup:'automatic',acceptanceFixture:true};
 const modules={
  './src/server/decision-center-background':{createDecisionCenterBackground:args=>createDecisionCenterBackground({...args,clock:()=>s.now})},
  './src/research/shortline-notice-scheduler':{noticeAuthorityVersion:()=>s.epoch},
  './src/server/research-workspace-job':{runWorkspaceJob:async()=>assert.fail('no historical collection during intraday research')},
  './src/server/stock-observation-job':{runStockObservationJob:async(payload,opts,permission)=>{
   s.calls.push({payload,opts});
   assert.equal(permission.authorize(),true);
   if(s.beforeCommit)return s.beforeCommit(payload,opts,permission);
   const evidence=financialEvidence(payload.symbol,s.now);
   s.archives.set(payload.symbol,evidence);
   return {ok:true,result:{marketContext:{financials:evidence}}};
  }}
 };
 const factory=new Function('require','S','sseSendEdit','decisionCenterEnabled','isReplica','researchPrimary',
  'marketDisplaySession','decisionFinancialReader','stockObservationOptions',
  'let _decisionBackground=null;\n'+source.slice(start,end)+'\nreturn decisionBackground;');
 const create=factory(id=>{assert.ok(Object.hasOwn(modules,id),id);return modules[id];},s,(kind,value)=>s.events.push({kind,...value}),
  ()=>s.enabled,()=>s.replica,()=>s.primary,()=>({openDay:true,trading:true,minute:600,day:'20261125'}),
  ()=>reader,()=>options);
 return {s,worker:create()};
}
test('L24 original server candidate publishers start only needs-based automatic local research and read back the same identity',async()=>{
 const {s,worker}=originalServerBackgroundFixture();
 const r=await worker.tick();
 assert.equal(r.status,'collected');assert.equal(r.code,'600001');assert.equal(r.kind,'financials');
 assert.deepEqual(s.reads,[['600000','600001','600002','600003'],['600001']]);
 assert.deepEqual(s.calls,[{payload:{symbol:'600001',provider:'auto',historyDays:120,includeContext:false,includeFinancials:true,trigger:'decision-center-financial-refresh'},
  opts:{jobGroup:'automatic',acceptanceFixture:true}}]);
 assert.deepEqual(s.invalidated,['600001']);assert.deepEqual(s.events,[{kind:'evidence',code:'600001'}]);
 assert.equal(worker.status().supplyReview.reused,1);
 assert.equal(worker.status().supplyReview.pending,1);
 assert.equal(worker.status().supplyReview.blocked,1);
 assert.equal(worker.status().supplyReview.needsCollection,1);
 assert.equal(s.archives.has('600001'),true);
});
test('L24 original server route reuses complete archives and leaves pending and corrupt inputs without supplier calls',async()=>{
 const {s,worker}=originalServerBackgroundFixture();
 s.archives.set('600001',financialEvidence('600001',s.now-1000));
 assert.equal(await worker.tick(),null);
 assert.deepEqual(s.calls,[]);assert.deepEqual(s.events,[]);assert.deepEqual(s.invalidated,[]);
 assert.equal(worker.status().supplyReview.reused,2);
 assert.equal(worker.status().supplyReview.pending,1);
 assert.equal(worker.status().supplyReview.blocked,1);
 assert.equal(worker.status().supplyReview.needsCollection,0);
});
test('L24 original server automatic worker permission is revoked before a supplier worker is admitted',async()=>{
 const {s,worker}=originalServerBackgroundFixture();
 s.beforeCommit=async(payload,opts,permission)=>{
  s.primary=false;
  assert.equal(permission.authorize(),false);
  // Real admission boundary: false authorization returns before spawning a
  // worker or contacting any provider, not a mocked successful capture.
  const denied=await require('../src/server/stock-observation-job').runStockObservationJob(payload,opts,permission);
  assert.equal(denied.httpStatus,403);assert.equal(denied.code,'WORKSPACE_AUTH_REVOKED');
  return denied;
 };
 const r=await worker.tick();assert.equal(r.status,'superseded');
 assert.equal(s.calls.length,1);assert.deepEqual(s.invalidated,[]);assert.deepEqual(s.events,[]);
 assert.equal(s.archives.has('600001'),false);
});


test('L24 removed live candidate cannot revive the in-flight original automatic worker even after reappearance',async()=>{
 const {s,worker}=originalServerBackgroundFixture();
 s.beforeCommit=async(payload,opts,permission)=>{
  assert.equal(payload.symbol,'600001');
  s.candidatePool=s.candidatePool.filter(row=>row.code!==payload.symbol);
  s.trendPool=s.trendPool.filter(row=>row.code!==payload.symbol);
  assert.equal(permission.authorize(),false,'the original worker commit permit loses candidate eligibility');
  s.candidatePool.push({code:payload.symbol});
  assert.equal(permission.authorize(),false,'a fresh selection cannot revive the prior revoked capture');
  const denied=await require('../src/server/stock-observation-job').runStockObservationJob(payload,opts,permission);
  assert.equal(denied.httpStatus,403);
  assert.equal(denied.code,'WORKSPACE_AUTH_REVOKED');
  return denied;
 };
 const result=await worker.tick();
 assert.equal(result.status,'superseded');
 assert.equal(worker.status().lastSuccessAt,null);
 assert.equal(s.calls.length,1);assert.deepEqual(s.events,[]);assert.deepEqual(s.invalidated,[]);
 assert.equal(s.archives.has('600001'),false);
});

test('L24 financial receipt already archived is not published as current success after candidate removal during readback',async()=>{
 const now=Date.parse('2026-11-25T10:00:00+08:00'),code='600000',evidence=financialEvidence(code,now);
 let codes=[code],release,reads=0,permission;const events=[];
 const validation={status:'ready',asOf:now,completedAt:now,expiresAt:now+1000};
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>codes,
  readExistingFinancials:()=>++reads===1?Promise.resolve({validationByCode:{[code]:validation},byCode:{},
   missingByCode:{[code]:'尚无已封存的原始财报回执'}}):new Promise(r=>{release=r;}),
  collectHistory:async()=>assert.fail('not a historical outcome task'),
  collectFinancials:async(payload,permit)=>{permission=permit;assert.equal(payload.code,code);assert.equal(permit.authorize(),true);
   return {ok:true,result:{marketContext:{financials:evidence}}};},
  onChange:event=>events.push(event)});
 const running=worker.tick();await new Promise(setImmediate);
 assert.equal(reads,2);assert.equal(typeof release,'function');
 codes=[];release({validationByCode:{[code]:validation},byCode:{[code]:evidence},missingByCode:{}});
 const result=await running;
 assert.equal(result.status,'superseded');assert.equal(worker.status().lastSuccessAt,null);
 assert.deepEqual(events,[]);assert.equal(permission.authorize(),false);
});
