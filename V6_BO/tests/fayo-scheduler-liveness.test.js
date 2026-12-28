'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createScheduledTrace,projectScheduledTrace}=require('../src/core/runtime-trace');
function fixture(){
 let now=1760000000000,mono=0;
 const trace=createScheduledTrace({clock:()=>now,monotonic:()=>mono});
 const specs=[{id:'risk',intervalMs:5000,maxRunMs:60000},{id:'news',intervalMs:10000,maxRunMs:60000}];
 assert.equal(trace.expect(specs),true);
 return {trace,move:n=>{now+=n;mono+=n;},back:n=>{now-=n;},now:()=>now,task:id=>trace.report().tasks.find(x=>x.id===id)};
}
test('a declared task that never registers is detected separately from an idle registered timer',()=>{
 const f=fixture();f.trace.wrap('news',()=>{},10000);
 f.move(31000);
 assert.equal(f.task('risk').status,'registration-missed');
 assert.equal(f.task('news').status,'callback-missed');
 assert.equal(f.trace.report().status,'fault');
});
test('a previously returning callback becomes overdue without a new receipt',()=>{
 const f=fixture(),run=f.trace.wrap('risk',()=>42,5000);
 f.move(5000);assert.equal(run(),42);
 assert.equal(f.task('risk').status,'callback-returned');
 assert.equal(f.task('risk').businessSuccessCertified,false);
 f.move(15001);assert.equal(f.task('risk').status,'callback-overdue');
});
test('never-settling callback is detected without releasing original task or auto-retry',async()=>{
 const f=fixture();let finish,calls=0;
 const run=f.trace.wrap('risk',()=>{calls++;return new Promise(r=>{finish=r;});},5000);
 f.move(5000);const p=run();f.move(60001);
 assert.equal(f.task('risk').status,'callback-overdue-running');assert.equal(calls,1);
 finish(7);assert.equal(await p,7);assert.equal(f.task('risk').active,0);
});
test('throw and promise rejection are not swallowed by the observer',async()=>{
 const f=fixture(),run=f.trace.wrap('risk',()=>{throw Error('synthetic');},5000),other=f.trace.wrap('news',()=>Promise.reject(Error('synthetic')),10000);
 assert.throws(run,/synthetic/);await assert.rejects(other(),/synthetic/);
 assert.equal(f.task('risk').status,'callback-rejected');assert.equal(f.task('news').status,'callback-rejected');
 assert.equal(f.trace.report().status,'fault');
});
test('backward wall clock does not report current callback health',()=>{
 const f=fixture(),run=f.trace.wrap('risk',()=>{},5000);
 f.move(5000);run();f.back(10000);
 assert.equal(f.task('risk').status,'clock-unverified');
});
test('duplicate registration or forged projection is not certified',()=>{
 const f=fixture();f.trace.wrap('risk',()=>{},5000);f.trace.wrap('risk',()=>{},5000);
 assert.equal(f.trace.report().status,'invalid-evidence');
 const g=fixture();g.move(31000);const raw=g.trace.report();
 assert.equal(projectScheduledTrace(raw,g.now()).status,'fault');
 raw.status='callbacks-observed';assert.equal(projectScheduledTrace(raw,g.now()).status,'invalid-evidence');
});
test('real server registration uses a declared schedule before startup and does not await multi-minute full-market retry',()=>{
 const server=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const init=server.slice(server.indexOf('async function init() {'),server.indexOf('// 高频涨跌停记录与慢节奏板块资金分开'));
 assert.ok(!init.includes('for (let i = 1; i <= 40 && isTradingTime()'));
 assert.match(init,/initStep\('全A首轮'/);
 assert.match(init,/guard\('allStocks',\(\)=>refreshAllStocks\(\)\)/);
 assert.ok(server.indexOf('_scheduleTrace.expect([')<server.indexOf('init().catch(e => console.error'));
 for(const name of ['market-tick','allstocks','holdings','pool','news','paper-conditions','risk-participation','runtime-acceptance'])
  assert.ok(server.includes("tracedInterval('"+name+"'"),name);
 assert.match(server,/schedules:_scheduleTrace.report\(\)/);
});

test('scheduler labels cannot fabricate registration, completion or active counters',()=>{
 const f=fixture(),risk=f.trace.wrap('risk',()=>42,5000),news=f.trace.wrap('news',()=>42,10000);
 f.move(10000);risk();news();const valid=f.trace.report();
 assert.equal(projectScheduledTrace(valid,f.now()).status,'callbacks-observed');
 for(const change of [t=>{t.registeredAt=null;},t=>{t.calls=0;},t=>{t.lastSettledAt=null;},
  t=>{t.lastReturnedAt=null;t.lastRejectedAt=t.lastSettledAt;},t=>{t.active=1;},t=>{t.lastCallbackAt=t.expectedAt-1;},t=>{t.status='callback-running';}]){
  const forged=structuredClone(valid);change(forged.tasks[0]);
  assert.equal(projectScheduledTrace(forged,f.now()).status,'invalid-evidence');
 }
});
test('old callback receipts cannot masquerade as current scheduler health',()=>{
 const f=fixture(),risk=f.trace.wrap('risk',()=>42,5000),news=f.trace.wrap('news',()=>42,10000);
 f.move(10000);risk();news();const valid=f.trace.report();f.move(15001);
 const stale=projectScheduledTrace(valid,f.now());
 assert.equal(stale.status,'unverified');assert.equal(stale.reason,'SCHEDULE_RECEIPT_STALE');
 assert.deepEqual(stale.tasks,[]);assert.equal(stale.observedAt,valid.observedAt);
 assert.equal(f.trace.report().status,'fault');
});

test('production scheduled evidence rejects one failed sibling, waits for both and recovers with no client',async()=>{
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const line=source.split('\n').find(x=>x.includes("tracedInterval('risk-participation'"));
 const f=fixture();let run,release,fail=true,started=0;
 const adapter=source.slice(source.indexOf('function scheduledTraceForTimers('),source.indexOf('const _scheduleTrace='));
 const observed=require('node:vm').runInNewContext(adapter+'\nscheduledTraceForTimers')(f.trace);
 const error=()=>{throw Error('private-identity-NOT-IN-REPORT');};
 require('node:vm').runInNewContext(line,{
  _scheduleTrace:observed,tracedInterval:(id,fn,ms)=>{
   assert.equal(id,'risk-participation');run=observed.wrap('risk',fn,ms);return {unref(){}};
  },
  riskWorkbenchRuntime:()=>({tick:async()=>fail?error():true}),
  participationLifecycleRuntime:()=>({tick:()=>{started++;return new Promise(resolve=>release=resolve);}})
 });
 const pending=run();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(started,1);assert.equal(f.task('risk').active,1);release();await pending;
 assert.equal(f.task('risk').status,'callback-rejected');
 assert.doesNotMatch(JSON.stringify(f.trace.report()),/private-identity/);
 fail=false;f.move(5000);const next=run();await new Promise(resolve=>setImmediate(resolve));release();await next;
 assert.equal(f.task('risk').status,'callback-returned');
 assert.equal(f.task('risk').businessSuccessCertified,false);
 assert.equal(f.task('risk').lastRejectedAt,f.now()-5000);
});

test('guard never prints raw exception content and releases the lock for recovery',async()=>{
 const server=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const body=server.slice(server.indexOf('function guard(name, fn)'),server.indexOf('// All formerly unguarded full-sector'));
 const logs=[],busy=new Map();
 const guard=require('node:vm').runInNewContext(body+'\nguard',{_taskBusy:busy,console:{error:(...a)=>logs.push(a.join(' '))}});
 for(const error of [Error('private-test-token'),{stack:'private-test-account'},'private-test-url']){
   await guard('allStocks',async()=>{throw error;})();
   assert.equal(busy.size,0);
 }
 assert.equal(logs.length,3);
 assert.match(logs[0],/guard:allStocks/);
 assert.doesNotMatch(logs.join(' '),/private-test/);
 assert.equal(await guard('allStocks',async()=>42)(),42);
});

test('news intake exception clears risk status before emitting a sanitized message',async()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const news={riskSnapshot:{status:'available'}},logs=[];
 const run=require('node:vm').runInNewContext(src.slice(src.indexOf('async function refreshNews()'),src.indexOf('// 每日新闻汇总（工作日21:00推送'))+'\nrefreshNews',
 {S:{news},fetchNewsPage(){throw Error('private-test-endpoint');},console:{error:(...args)=>logs.push([news.riskSnapshot.status,...args].join(' '))}});
 await run();assert.equal(news.riskSnapshot.columnsComplete,false);
 assert.match(logs[0],/^unknown \[news\]/);assert.doesNotMatch(logs[0],/private-test/);
});

test('clientless guarded timers record failed scans before containment and recover without leaking errors',async()=>{
 const server=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const vm=require('node:vm');
 const block=(from,to)=>{
  const start=server.indexOf(from),end=server.indexOf(to,start);
  assert.ok(start>=0&&end>start,from);
  return server.slice(start,end);
 };
 const trace=createScheduledTrace(),tasks=['allstocks','holdings','pool','myrules'];
 assert.ok(trace.expect(tasks.map(id=>({id,intervalMs:5000,maxRunMs:60000}))));
 const timers=[],logs=[],busy=new Map();
 let fail=true,minute=600,attempts=0,launch,holdingFailure='holding-notice-state-save-failed';
 const work=async()=>{attempts++;if(fail)throw Error('secret-provider-message');};
 const ctx=vm.createContext({trace,_taskBusy:busy,console:{error:(...a)=>logs.push(a.join(' '))},
  setInterval:fn=>timers.push(fn),setTimeout:fn=>{launch=fn;},
  require:()=>({nextBaseDelay:()=>1}),REFRESH_LAYERS:{allMarket:{producerMs:5000}},
  HOLD_WATCH_MS:5000,POOL_REBUILD_MS:5000,MYRULES_SCAN_MS:5000,
  marketDisplaySession:()=>({minute}),isTradingTime:()=>true,isTradeDay:()=>true,isDataWindow:()=>true,
  refreshAllStocks:work,HD:{watch:async()=>{attempts++;return {ok:false,reason:holdingFailure};}},rebuildPool:work,computeMyRules:work});
 vm.runInContext(block('function scheduledTraceForTimers(','const _scheduleTrace=')+
  'const _scheduleTrace=scheduledTraceForTimers(trace);\n'+
  block('function tracedInterval(','const panelRefreshPolicy=')+
  block('function guard(name, fn)','// All formerly unguarded full-sector')+
  block("  const baseRound=guard('allStocks'",'  // ⛔ if 轮')+
  block("  tracedInterval('holdings',",'  setTimeout(')+
  server.split('\n').filter(line=>/^  tracedInterval\('(pool|myrules)',/.test(line)).join('\n'),ctx);
 const first=trace.report().tasks.find(t=>t.id==='allstocks');
 assert.equal(first.status,'awaiting-first-callback');
 assert.equal(first.calls,0);
 assert.equal(timers.length,3);
 minute=690;await launch();assert.equal(attempts,0);
 assert.equal(trace.report().tasks.find(t=>t.id==='allstocks').calls,1);
 assert.equal(timers.length,4);
 minute=600;
 await Promise.all(timers.map(run=>run()));
 assert.equal(attempts,4);assert.equal(logs.length,4);assert.equal(busy.size,0);
 const failed=trace.report();
 assert.equal(failed.status,'fault');
 assert.ok(failed.tasks.every(t=>t.status==='callback-rejected'&&t.active===0));
 assert.doesNotMatch(JSON.stringify([failed,logs]),/secret-provider-message/);
 fail=false;holdingFailure='holding-notice-basis-expired';
 await Promise.all(timers.map(run=>run()));
 assert.equal(attempts,8);assert.equal(busy.size,0);
 assert.ok(trace.report().tasks.every(t=>t.status==='callback-returned'&&t.lastRejectedAt&&t.businessSuccessCertified===false));
});
