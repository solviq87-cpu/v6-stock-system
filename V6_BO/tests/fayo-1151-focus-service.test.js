'use strict';
// MD36, only a disposable isolated service. Use the real time predicate,
// monitor plan, price parser, governor, scheduler, publication and /api/diag.
// The synthetic wire has no connection to an upstream source or private list.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createFixture}=require('./helpers/v6-studio-fixture');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const scheduled=source.split('\n').find(line=>line.includes("tracedInterval('market-tick',"));
const time=clock=>Date.parse('2026-12-29T'+clock+'+08:00');
function interceptWire(wall){
 let rounds=0;
 const fs=require('node:fs'),{EventEmitter}=require('node:events'),{Readable}=require('node:stream');
 // The service selects the transport from its real environment. Provide
 // identical, socket-free fixtures on both paths. Never invoke curl.
 function respond(url,cb){
  const target=new URL(url);
  if(target.pathname!=='/api/qt/ulist.np/get')throw Error('unknown test wire');
  const ids=target.searchParams.get('secids').split(',').map(x=>x.split('.')[1]);
  const stamp=Math.floor(Date.now()/1000)*1000;
  const packet=wall?{quoteAt:ids.map((_,i)=>stamp-i%3*1000)}:JSON.parse(fs.readFileSync('focus-fixture.json','utf8'));
  const diff=ids.map((f12,i)=>({f12,f13:1,f14:'sample',f2:10,f3:0,f5:200,f6:200000,f124:packet.quoteAt[i]/1000}));
  if(packet.first)Object.assign(diff[0],packet.first);
  const bytes=Buffer.from(JSON.stringify({rc:0,data:{diff}}));
  fs.appendFileSync('dispatches.jsonl',JSON.stringify({startedAt:Date.now(),requested:ids.length})+'\n');
  if(wall)setTimeout(()=>cb(bytes),++rounds*100);
  else setImmediate(()=>cb(bytes));
 }
 require('node:https').get=(url,options,cb)=>{
  const request=new EventEmitter();request.destroy=()=>{};
  respond(url,bytes=>{
   const response=Readable.from([bytes]);response.statusCode=200;response.headers={};
   cb(response);
  });
  return request;
 };
 const child=require('node:child_process'),exec=child.execFile;
 child.execFile=function(program,args,options,done){
  if(program!=='curl')return exec.apply(this,arguments);
  const file=flag=>{
   const i=args.indexOf(flag);
   if(i<0)throw Error('expected bounded response file');
   return args[i+1];
  };
  const headers=file('--dump-header'),body=file('--output');
  respond(args.at(-1),bytes=>{
   fs.writeFileSync(headers,'HTTP/1.1 200 Connection established\r\n\r\nHTTP/2 200\r\n\r\n');
   fs.writeFileSync(body,bytes);
   done(null,'200');
  });
 };
}
async function service(t,start,wall=false,count=2){
 assert.ok(scheduled);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-36-time-'));
 const clockFile=path.join(tmp,'now');
 t.after(()=>fs.rmSync(tmp,{force:true,recursive:true}));
 fs.writeFileSync(clockFile,String(start));
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const finish="S.loop.monitor = monitorCoverage(plan, snaps, now, 'observed', PAPER, rejected);";
 for(const line of [anchor,finish])assert.equal(source.split(line).length,2);
 // Only the private working copy advances the registered task. Do not start
 // background jobs or run strategies, alerts, settlements or deliveries.
 const timer=wall?scheduled:`
   const driveFocus=(()=>{
    let run;
    const tracedInterval=(name,callback,ms,schedule)=>{
     if(name!=='market-tick'||ms!==5000||schedule!==require('./src/core/refresh-cadence').scheduleFocus)throw Error('unexpected focus cadence');
     run=callback;
    };
    ${scheduled}
    return run;
   })();
   setInterval(async()=>{
    if(!fs.existsSync('next-round'))return;
    fs.unlinkSync('next-round');
    // The reader polls from another process. Publish the entire receipt
    // before exposing its filename, including a failure from driveFocus.
    let receipt;
    try{await driveFocus();receipt='ok';}
    catch(e){receipt=e.name+' '+String(e.message).slice(0,80);}
    fs.writeFileSync('complete.pending',receipt);
    fs.renameSync('complete.pending','complete');
   },10).unref();`;
 const output=wall?`fs.appendFileSync('wall.jsonl',JSON.stringify({at:now,ticks:snaps.map(r=>[r.quoteAt,r.receivedAt]),
   ids:snaps.map(r=>r.code),sources:snaps.map(r=>r.quoteSource)})+'\\n');`:
  `fs.writeFileSync('published.json',JSON.stringify({at:now,rows:snaps.length}));`;
 const serverSource=source.replace(anchor,anchor+`
   S.config.pushRole='replica';
   S.candidatePool=S.stocks.map(({code})=>({code}));
   ${timer}`).replace(finish,finish+output+'return;');
 const timeControl=wall?{clockOffsetMs:start-Date.now()}:{clockFile};
 const f=await createFixture({serverSource,count,...timeControl,extraGuard:'('+interceptWire.toString()+')('+wall+');'});
 t.after(()=>f.close());
 let token=f.token;
 const local=name=>path.join(f.tmp,name);
 const calls=()=>fs.existsSync(local('dispatches.jsonl'))?fs.readFileSync(local('dispatches.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x)):[];
 const returned=()=>fs.existsSync(local('wall.jsonl'))?fs.readFileSync(local('wall.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x)):[];
 return {calls,returned,async read(now,quoteAt,first){
   if(!wall)fs.writeFileSync(clockFile,String(now));
   if(quoteAt){
    fs.writeFileSync(local('focus-fixture.json'),JSON.stringify({quoteAt,first}));
    fs.writeFileSync(local('next-round'),'');
    for(let n=0;n<600&&!fs.existsSync(local('complete'));n++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(fs.readFileSync(local('complete'),'utf8'),'ok');
    fs.unlinkSync(local('complete'));
   }
   const diag=()=>f.request('/api/diag','GET',null,token);
   let r=await diag();
   if(r.status===403){
    const login=await f.relogin();assert.equal(login.body.ok,true);
    token=login.body.token;r=await diag();
   }
   assert.equal(r.status,200);
   assert.equal(r.body.focusRuntime.isolated,true);
   const reports=r.body.backoff.focusQuotes;
   assert.doesNotMatch(JSON.stringify(reports),/"600000"|"600001"|"sample"|pairToken|quoteSource/);
   return reports.eastmoney;
 },published:()=>JSON.parse(fs.readFileSync(local('published.json')))};
}
test('MD36 actual isolated monitor pairs same stock and source, reports repeated source ticks, real receipt gaps and read-only latency',async t=>{
 const start=time('10:00:00');
 const s=await service(t,start);
 const first=await s.read(start,[start,start-1000]);
 assert.deepEqual(s.calls(),[{startedAt:start,requested:2}]);
 assert.deepEqual(s.published(),{at:start,rows:2});
 assert.equal(first.currentSession.latest.eligible15s,2);
 const second=await s.read(start+5000,[start,start+4000]);
 assert.equal(second.currentSession.timing.advancedReceived5To10,1);
 assert.equal(second.currentSession.timing.sourceRepeated,1);
 const third=await s.read(start+15000,[start+14000,start+15000]);
 assert.equal(third.currentSession.timing.advancedReceived5To10,3);
 const gap=await s.read(start+25001,[start+25000,start+24000]);
 assert.deepEqual(gap.currentSession.timing.receivedGapMs,{count:6,min:5000,max:10001});
 assert.equal(gap.currentSession.timing.receivedOver10,2);
 assert.equal(gap.currentSession.timing.advancedReceived5To10,3);
 const later=await s.read(start+35002);
 assert.equal(later.currentSession.latestAges.receiptsOver10s,2);
 assert.equal(later.currentSession.latestAges.sourceAgeMs.max,11002);
 assert.equal(s.calls().length,4);
});
test('MD36 22 synthetic securities separate repeated source clocks, late receipts and malformed rows',async t=>{
 const at=time('10:20:00'),s=await service(t,at,false,22);
 const times=Array.from({length:22},(_,i)=>at-i%3*1000);
 const read=async(offset,stamps)=>(await s.read(at+offset,stamps)).currentSession;
 const first=await read(0,times);
 assert.deepEqual(first.latest,{requested:22,auditable:22,eligible15s:22});
 const second=await read(5000,times.map((v,i)=>i===5?v:v+5000));
 assert.equal(second.timing.sourceRepeated,1);
 assert.equal(second.timing.received5To10,22);
 assert.equal(second.timing.advancedReceived5To10,21);
 const late=await read(15001,times.map(v=>v+15000));
 assert.equal(late.timing.receivedOver10,22);
 assert.equal(late.timing.advancedReceived5To10,21);
 assert.deepEqual(late.timing.receivedGapMs,{count:44,min:5000,max:10001});
 // This wire only accepts whole source seconds. The remaining 19 rows
 // were physically supplied, so they are invalid, never absent.
 const mixed=await read(20001,times.map((_,i)=>at+20000-i*100));
 assert.equal(mixed.invalid,19);assert.equal(mixed.noRow,0);
 assert.deepEqual(mixed.latest,{requested:22,auditable:22,eligible15s:3});
 assert.equal(mixed.timing.advancedReceived5To10,24);
 assert.equal(s.published().rows,3);
 assert.doesNotMatch(JSON.stringify(mixed),/"\d{6}"|sample|quoteSource|pairToken/);
});
test('MD36 actual market-tick does not dispatch in lunch, and a closing auction remains available without becoming a continuous pair',async t=>{
 const start=time('11:29:55');
 const s=await service(t,start);
 await s.read(start,[start,start]);
 for(const at of [time('11:30:00'),time('11:30:59'),time('12:59:59')]){
  const q=await s.read(at,[at,at]);
  assert.equal(q.currentSession,null);
 }
 assert.deepEqual(s.calls(),[{startedAt:start,requested:2}]);
 const pm=time('13:00:00'), end=time('14:56:55');
 const next=await s.read(pm,[pm,pm]);
 assert.equal(next.currentSession.timing.receivedGapMs.count,0);
 await s.read(end,[end,end]);
 const closing=await s.read(end+5000,[end+5000,end+5000]);
 assert.equal(closing.currentSession,null);
 assert.deepEqual(s.calls().map(d=>d.startedAt),[start,pm,end,end+5000]);
});

// Opt-in, bounded real timer run. No clock acceleration and no upstream calls.
// Only the trading date is shifted. Synthetic response delays are 100..400 ms.
if(process.env.FAYO_MD36_TIMERS==='1')for(const count of [2,22])test(
 count===2?'MD36 four wall-clock rounds use the original isolated scheduler, wire receipt and readback':
 'MD36 all 22 synthetic identities must advance on the same source for all 66 consecutive pairs',async t=>{
 const s=await service(t,time('10:20:00'),true,count);
 const limit=performance.now()+30000;
 while(s.returned().length<4&&performance.now()<limit)await new Promise(resolve=>setTimeout(resolve,100));
 const rows=s.returned(),requests=s.calls();
 assert.equal(rows.length,4);assert.equal(requests.length,4);
 const period=(await s.read()).currentSession,elapsed=[],starts=[],delays=[],advanced=[];
 for(let n=0;n<4;n++){
  const {ticks,at}=rows[n];
  assert.equal(ticks.length,count);
  assert.equal(requests[n].requested,count);
  assert.deepEqual([...rows[n].ids].sort(),Array.from({length:count},(_,i)=>String(600000+i)));
  assert.deepEqual(rows[n].ids,rows[0].ids);
  assert.deepEqual(rows[n].sources,Array(count).fill('eastmoney'));
  if(n)starts.push(requests[n].startedAt-requests[n-1].startedAt);
  for(const [j,[quoteAt,receivedAt]] of ticks.entries()){
   assert.ok(quoteAt<=receivedAt&&requests[n].startedAt<=receivedAt&&receivedAt<=at);
   delays.push(receivedAt-quoteAt);
   if(n){
    const [prior,arrival]=rows[n-1].ticks[j];
    elapsed.push(receivedAt-arrival);advanced.push(quoteAt-prior);
   }
  }
 }
 const span=xs=>({count:xs.length,min:Math.min(...xs),max:Math.max(...xs)});
 assert.equal(period.batches,4);
 assert.equal(period.timing.eligible,count===2?8:88);
 assert.equal(period.timing.sourceRepeated,0);
 assert.deepEqual(period.timing.receivedGapMs,span(elapsed));
 assert.deepEqual(period.timing.sourceAdvanceMs,span(advanced));
 assert.deepEqual(period.receiptDelayMs,span(delays));
 assert.equal(period.timing.advancedReceived5To10,elapsed.filter(g=>g>=5000&&g<=10000).length);
 console.log(JSON.stringify({scope:'isolated-synthetic',unique:count,perRowSourceChecked:true,nativeScheduler:true,externalCalls:0,dispatchIntervalsMs:starts,
  receiptIntervalsMs:elapsed,sourceAdvanceMs:advanced,simulatedDelayMs:delays,confirmedPairs:period.timing.advancedReceived5To10}));
 assert.equal(period.timing.advancedReceived5To10,count===2?6:66);
});

test('MD36 isolated authenticated diagnostics retain raw ages while a shorter supplier deadline expires',async t=>{
 const start=time('10:00:00');
 const s=await service(t,start);
 await s.read(start,[start-5000,start],{sourceReceipt:{quality:{validUntil:start+2500}}});
 const bad=[];
 for(const [lag,eligible,early,over] of [[2500,2,0,0],[2501,1,1,0],[10000,1,1,0],[10001,1,0,1],[15000,1,0,1],[15001,0,0,2]]){
  const {latest,latestAges}= (await s.read(start+lag)).currentSession;
  assert.deepEqual(latestAges.sourceAgeMs,{count:2,min:lag,max:lag+5000});
  assert.deepEqual(latestAges.receiptAgeMs,{count:2,min:lag,max:lag});
  if(latest.eligible15s!==eligible||latest.expiredBySource!==early||latestAges.sourceOver15s!==over)
   bad.push([lag,latest.eligible15s,latest.expiredBySource,latestAges.sourceOver15s]);
 }
 assert.deepEqual(bad,[]);
 assert.equal(s.calls().length,1);
});
