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
