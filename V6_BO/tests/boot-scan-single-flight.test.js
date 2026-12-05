'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function harness(overrides={}){
 const calls={trend:0,steady:0,ingest:0,ztpre:0},done=[];
 const ctx={S:{trendScan:[{}],steadyUp:[{}],ztPre:[{}]},laDb:()=>({n:1}),
  scanTrendUniverse:async()=>{calls.trend++;return overrides.trend?overrides.trend(calls.trend):{ok:true};},
  scanSteadyUp:async()=>{calls.steady++;return {ok:true};},
  runZtpreIngest:async()=>{calls.ingest++;return {added:0};},
  scanZtPre:async()=>{calls.ztpre++;return overrides.ztpre?overrides.ztpre(calls.ztpre):{ok:true};},
  remedySkip:()=>{},remedyDone:(name,result,n)=>{done.push({name,result,n});return !result.running&&result.ok!==false;},
  console:{log:()=>{},error:()=>{}}};
 const start=source.indexOf('  let _bootScanDone ='),end=source.indexOf('  const _bootScanTimer =',start);
 assert.ok(start>=0&&end>start);vm.createContext(ctx);
 vm.runInContext(source.slice(start,end)+'\nglobalThis.tick=_bootScan;globalThis.finished=()=>_bootScanDone;',ctx);
 return {calls,done,tick:ctx.tick,finished:ctx.finished};
}
test('an in-flight boot chain is not started again by another timer probe',async()=>{
 let resolve;const pending=new Promise(r=>{resolve=r;}),h=harness({trend:()=>pending});
 h.tick();h.tick();h.tick();assert.equal(h.calls.trend,1);assert.equal(h.done.length,0);
 resolve({ok:true});await flush();assert.equal(h.finished(),true);
 assert.deepEqual(h.calls,{trend:1,steady:1,ingest:1,ztpre:1});
});
test('a busy stage retries without rescanning already completed stages',async()=>{
 const h=harness({trend:n=>n===1?{ok:false,running:true}:{ok:true}});
 h.tick();await flush();assert.equal(h.finished(),false);assert.equal(h.done[0].result.running,true);
 h.tick();await flush();assert.equal(h.finished(),true);
 assert.deepEqual(h.calls,{trend:2,steady:1,ingest:1,ztpre:1});
});
test('failure releases the boot flight and does not certify completion',async()=>{
 const h=harness({ztpre:n=>{if(n===1)throw Error('source unavailable');return {ok:true};}});
 h.tick();await flush();assert.equal(h.finished(),false);assert.equal(h.done[0].result.ok,false);
 h.tick();await flush();assert.equal(h.finished(),true);
 assert.deepEqual(h.calls,{trend:1,steady:1,ingest:2,ztpre:2});
});
test('a completed boot chain ignores the delayed startup probe',async()=>{
 const h=harness();h.tick();await flush();assert.equal(h.finished(),true);
 h.tick();await flush();assert.deepEqual(h.calls,{trend:1,steady:1,ingest:1,ztpre:1});
});

function initHarness(backoffStats){
 const warnings=[],errors=[],ctx={Date:{now:()=>123456},Promise,setTimeout:()=>0,em:{backoffStats},
  console:{log:()=>{},error:x=>errors.push(x),warn:x=>warnings.push(x)}};
 const start=source.indexOf('async function initStep('),end=source.indexOf('// ⛔ 渠道健壮性',start);
 assert.ok(start>=0&&end>start);vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
 return {run:ctx.initStep,warnings,errors};
}
test('restricted startup logs sanitized governor observations without making another request',async()=>{
 const h=initHarness(()=>({marketRequests:[{provider:'tencent',restrictionStatus:403,lastStartAt:120000,
  url:'https://private.invalid/?token=secret',headers:{Authorization:'secret'}}]}));
 await h.run('精选池',()=>Promise.reject(Object.assign(Error('Market supplier temporarily restricted'),{code:'MARKET_RESTRICTED'})),1000);
 assert.equal(h.errors.length,1);assert.equal(h.warnings.length,1);
 const receipt=JSON.parse(h.warnings[0].slice('[market-health] '.length));
 assert.equal(receipt.scope,'governor-state');assert.equal(receipt.observedAt,123456);
 assert.equal(receipt.providers[0].provider,'tencent');assert.equal(receipt.providers[0].restrictionStatus,403);
 assert.equal(receipt.providers[0].lastStartAt,120000);assert.doesNotMatch(h.warnings[0],/secret|private.invalid|Authorization/);
});
test('diagnostic failure never aborts a handled startup failure',async()=>{
 const h=initHarness(()=>{throw Error('diagnostic unavailable');});
 await h.run('精选池',()=>Promise.reject(Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'})),1000);
 assert.equal(h.errors.length,1);assert.match(h.warnings[0],/unavailable/);
});
