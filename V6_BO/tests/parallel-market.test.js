'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createParallelMarket:create,validateSnapshot:validate,readParallelMarket:read}=require('../src/core/parallel-market');
const ids=['ifind','choice','sina'],now=Date.parse('2026-11-06T02:00:00Z');
const sources=ids.map(id=>({id,url:'https://'+id+'.example.com/quotes'}));
function snapshot(id,price=10){return {schemaVersion:1,provider:id,observedAt:now,quotes:[{exchange:'SZ',code:'000001',currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',status:'normal',timestamp:now,price,previousClose:9,volume:10000}]};}
const response=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
test('all three requests begin before any reply and agree without combining provider prices',async()=>{const waiting=[];const c=create({sources,clock:()=>now,fetchImpl:url=>new Promise(resolve=>waiting.push({url,resolve}))});const p=c.sync();assert.equal(waiting.length,3);assert.equal((await c.sync()).busy,true);waiting.forEach((r,i)=>r.resolve(response(snapshot(ids[i]))));const r=await p;assert.equal(r.analysis[0].status,'consistent');assert.equal(r.analysis[0].observations.length,3);assert.equal(r.canTrade,false);assert.equal(r.verifiedLive,false);});
test('one never-resolving vendor times out without blocking other feeds or using old cache',async()=>{const r=await create({sources,timeoutMs:100,clock:()=>now,fetchImpl:url=>url.includes('sina')?new Promise(()=>{}):Promise.resolve(response(snapshot(url.includes('ifind')?'ifind':'choice')))}).sync();assert.equal(r.sources[2].status,'unavailable');assert.equal(r.analysis[0].status,'insufficient');});
test('conflicting prices are retained and never voted into a trade signal',async()=>{const r=await create({sources,clock:()=>now,fetchImpl:async url=>{const id=ids.find(i=>url.includes(i));return response(snapshot(id,id==='choice'?11:10));}}).sync();assert.equal(r.analysis[0].status,'conflict');assert.equal(r.analysis[0].observations[1].price,11);});
test('source identity, duplicate quotes, future, stale, unit and adjustment mismatch reject',()=>{for(const change of [s=>s.provider='other',s=>s.observedAt=now+1,s=>s.quotes[0].timestamp=now-15001,s=>s.quotes[0].volumeUnit='lot',s=>s.quotes[0].adjustment='qfq',s=>s.quotes.push({...s.quotes[0]}),s=>s.quotes[0].price='10']){const s=snapshot('ifind');change(s);assert.throws(()=>validate(s,'ifind',now));}});
test('time skew and suspension prevent normal consensus',async()=>{for(const mode of ['time','halted']){const r=await create({sources,clock:()=>now,fetchImpl:async url=>{const id=ids.find(i=>url.includes(i)),s=snapshot(id);if(id==='sina'){if(mode==='time')s.quotes[0].timestamp-=6000;else s.quotes[0].status='halted';}return response(s);}}).sync();assert.equal(r.analysis[0].status,mode==='time'?'time-mismatch':'halted');}});
test('dashboard reader recomputes analysis and expires output rather than trusting persisted conclusions',async t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'parallel-market-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'view.json');const r=await create({sources,clock:()=>now,fetchImpl:async url=>response(snapshot(ids.find(i=>url.includes(i))))}).sync();r.analysis=[{status:'buy'}];fs.writeFileSync(file,JSON.stringify(r));assert.equal(read(file,now).analysis[0].status,'consistent');assert.equal(read(file,now+16000).status,'invalid-or-stale');assert.equal(read().status,'unconfigured');});
test('credentials never appear in output and duplicate source identities are rejected',async()=>{assert.throws(()=>create({sources:[sources[0],sources[0],sources[1]]}));const r=await create({sources:sources.map(s=>({...s,tokenEnv:'V6_TEST_MISSING_VENDOR_TOKEN'})),clock:()=>now,fetchImpl:async()=>{throw Error('sensitive details');}}).sync();assert.ok(r.sources.every(s=>s.status==='unavailable'));assert.ok(!JSON.stringify(r).includes('sensitive'));});
test('actual CLI refuses unverified native polling and still writes normalized injected three-source output',t=>{
 const {spawnSync}=require('node:child_process');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'parallel-cli-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const preload=path.join(dir,'fetch.cjs'),injected=path.join(dir,'injected.cjs'),config=path.join(dir,'config.json'),out=path.join(dir,'result.json'),attempt=path.join(dir,'unexpected-request');
 const modulePath=path.resolve(__dirname,'../src/core/parallel-market.js'),script=path.resolve(__dirname,'../scripts/parallel-market.js');
 // A native regression must never make an actual request, even in the negative child.
 const fixture="async url=>{require('node:fs').writeFileSync("+JSON.stringify(attempt)+",'attempted');const provider=['ifind','choice','sina'].find(i=>url.includes(i)),now=Date.now();return new Response(JSON.stringify({schemaVersion:1,provider,observedAt:now,quotes:[{exchange:'SZ',code:'000001',currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',status:'normal',timestamp:now,price:10,previousClose:9,volume:1000}]}),{headers:{'content-type':'application/json'}});}";
 fs.writeFileSync(preload,'global.fetch='+fixture+';');
 fs.writeFileSync(config,JSON.stringify({sources,outputFile:out}));
 fs.writeFileSync(out,'preserved-old-report');
 const denied=spawnSync(process.execPath,['--require',preload,script,config],{encoding:'utf8',timeout:10000});
 assert.equal(denied.status,1,denied.stderr);assert.match(denied.stderr,/费用未核验/);
 assert.equal(fs.existsSync(attempt),false);assert.equal(fs.readFileSync(out,'utf8'),'preserved-old-report');
 assert.throws(()=>create({sources,clock:()=>now}),/费用未核验/);
 // Preserve the existing real CLI integration under explicit internal transport injection.
 fs.writeFileSync(injected,'const m=require('+JSON.stringify(modulePath)+');const original=m.createParallelMarket;const fixture='+fixture+';m.createParallelMarket=options=>original({...options,fetchImpl:fixture});');
 const run=spawnSync(process.execPath,['--require',injected,script,config],{encoding:'utf8',timeout:10000});
 assert.equal(run.status,0,run.stderr);const result=JSON.parse(fs.readFileSync(out));
 assert.equal(result.sources.length,3);assert.equal(result.analysis[0].status,'consistent');assert.equal(result.verifiedLive,false);
});
