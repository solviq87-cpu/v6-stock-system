import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const client=await import('data:text/javascript;base64,'+readFileSync(new URL('../public/nova/client.js',import.meta.url)).toString('base64'));
const prior={sessionRole:'edit',trading:false,isSnapshot:true,pool:[{code:'600000'}],signals:[{id:'old-risk'}],sectors:[{name:'old'}],yierList:[{code:'600001'}],dashboard:{rows:[{code:'600000'}],counts:{candidates:1}}};
test('explicit zero, revocation, missing and permission projections never resurrect browser rows',()=>{
 for(const extra of [{},{completeForScope:true},{status:'not-scanned'},{ok:false},{status:'data-missing'},{status:'revoked'},{sessionRole:'view',readOnly:true}]){
  const incoming={trading:false,isSnapshot:true,pool:[],signals:[],sectors:[],yierList:[],dashboard:{rows:[],counts:{candidates:0}},...extra};
  const copy=structuredClone(incoming),old=structuredClone(prior),value=client.retainMarket(prior,incoming);
  assert.deepEqual(value,incoming);assert.deepEqual(incoming,copy);assert.deepEqual(prior,old);
 }
 for(const incoming of [{trading:false},{trading:false,pool:null},{trading:false,pool:false},{trading:false,pool:0}])assert.deepEqual(client.retainMarket(prior,incoming),incoming);
});
test('legal server-owned historical reference keeps its original source and day without client promotion',()=>{
 const incoming={sessionRole:'edit',trading:false,pool:[],dashboard:{rows:[]},closeSession:{day:'2026-12-01',cards:{pool:{items:prior.pool,snapshotDay:'20261201',snapshotRetained:true,canTrade:false}}}};
 assert.equal(client.retainMarket(prior,incoming),incoming);assert.deepEqual(incoming.pool,[]);assert.equal(incoming.closeSession.cards.pool.snapshotDay,'20261201');
});
test('formal pool reader returns authoritative empty and failed results and rejects superseded publication',async()=>{
 const source=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');const start=source.indexOf('async function readPool('),end=source.indexOf('\nfunction context(',start);
 let role='edit';const controller=new AbortController();
 const sandbox={role,sessionController:controller,state:{trading:false},poolReadGuard:client.createLatestReadGuard(),DOMException,poolCache:new Map([['pool:all',{items:prior.pool}]]),rowsFrom:v=>Array.isArray(v)?v:[],reviewDate:v=>v};
 const read=vm.runInNewContext(source.slice(start,end)+'\nreadPool',sandbox);
 for(const response of [{items:[],completeForScope:true},{items:[],status:'revoked'},{ok:false,error:'unavailable'},{items:[],hidden:true},null])assert.equal(await read('pool:all',async()=>response),response);
 let finish;const old=read('pool:all',()=>new Promise(resolve=>finish=resolve));const empty={items:[],completeForScope:true};assert.equal(await read('pool:all',async()=>empty),empty);finish({items:prior.pool});await assert.rejects(old,{name:'AbortError'});
});
test('targeted event domains coalesce, full recovery dominates, and in-flight old reads cannot publish',async()=>{
 const jobs=[],controller=new AbortController();let unblock;
 const queue=client.createStateRefreshQueue({signal:controller.signal,interval:0,read:async(job,current)=>{jobs.push({job,current});if(jobs.length===1)await new Promise(r=>unblock=r);}});
 const first=queue.request(client.stateEventReadOptions('holding'));
 await queue.request(client.stateEventReadOptions('pushed'));assert.equal(jobs[0].current(),false);
 unblock();await first;await new Promise(r=>setImmediate(r));assert.deepEqual(jobs[1].job.domains,['push']);
 controller.abort();
 assert.equal(client.stateEventAffectsRoute({view:'assets',sub:'holdings'},['account']),true);
 assert.equal(client.stateEventAffectsRoute({view:'inbox',sub:'all'},['account']),false);
 assert.equal(client.stateEventAffectsRoute({view:'lab',sub:'evidence'},['evidence']),true);
 assert.equal(client.stateEventAffectsRoute({view:'new-view'},['push']),true,'unknown consumers conservatively refresh');
 assert.equal(client.stateEventAffectsRoute({view:'inbox'},undefined),true,'recovery always reaches every consumer');
 assert.equal(client.stateEventReadOptions('future-unknown').domains,undefined);
});
function automaticHarness(api){
 const source=readFileSync(new URL('../public/nova/automatic-research.js',import.meta.url),'utf8').replace(/^import .*\n/,'').replaceAll('export function ','function ');
 const box={Map,WeakMap,Date,queueMicrotask,document:{hidden:false},navigator:{onLine:true},closeSessionDay:s=>s.closeSession?.day||'',selectResearchPicks:()=>({items:[]}),rowsFrom:v=>Array.isArray(v)?v:[]};
 const functions=vm.runInNewContext(source+'\n({onResearchRead,readAutomatic})',box),callbacks=[],controller=new AbortController();
 const ctx={stock:'600000',state:{marketClock:{trading:false}},signal:controller.signal,api,onState:fn=>callbacks.push(fn)};
 return {box,ctx,functions,callbacks,controller};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const evidence=version=>({result:{symbol:'600000',tradeDate:'2026-12-01',stock:{symbol:'600000',bars:[{date:'2026-12-01'}]},version}});
test('completed research invalidates the existing shared read once and bypasses only its own cooldown',async()=>{
 let calls=0;const h=automaticHarness(async()=>evidence(++calls));let runs=0;
 for(let i=0;i<2;i++)h.functions.onResearchRead(h.ctx,async()=>{runs++;await h.functions.readAutomatic(h.ctx);});
 await settle();assert.equal(calls,1);assert.equal(runs,2);
 const tick={manual:false,invalidate:true,domains:['market']};await Promise.all(h.callbacks.map(fn=>fn(null,tick)));assert.equal(calls,1);
 const changed={manual:false,invalidate:true,domains:['research']};await Promise.all(h.callbacks.map(fn=>fn(null,changed)));
 assert.equal(calls,2,'all cards share one new request for the same completion event');assert.equal(runs,4);
 h.controller.abort();await Promise.all(h.callbacks.map(fn=>fn(null,changed)));assert.equal(calls,2);
});
test('a completion during opening fences the older result and coalesces the burst into one follow-up',async()=>{
 let release,calls=0,revision=0;const published=[];
 const h=automaticHarness(async()=>++calls===1?await new Promise(resolve=>release=resolve):evidence(calls));
 h.functions.onResearchRead(h.ctx,async()=>{const started=revision;const value=await h.functions.readAutomatic(h.ctx);if(started===revision)published.push(value.version);},()=>revision++);
 await settle();assert.equal(calls,1);
 for(let i=0;i<1000;i++)await h.callbacks[0](null,{invalidate:true,domains:['evidence']});
 release(evidence(1));await settle();await settle();assert.deepEqual(published,[2]);assert.equal(calls,2);
 h.controller.abort();
});
test('hidden research does no work and foreground full recovery cannot be swallowed by the old cooldown',async()=>{
 let calls=0;const h=automaticHarness(async()=>evidence(++calls));h.functions.onResearchRead(h.ctx,()=>h.functions.readAutomatic(h.ctx));await settle();
 h.box.document.hidden=true;await h.callbacks[0](null,{invalidate:true,domains:['research']});assert.equal(calls,1);
 h.box.document.hidden=false;await h.callbacks[0](null,{invalidate:true});assert.equal(calls,2);h.controller.abort();
});
test('ordinary authority polling detects a missed research event using existing receipt versions rather than whole-state hashes',()=>{
 const before={systemReadiness:{asOf:100,components:[{id:'model-evidence',lastProjectionAt:80,status:'missing-data'}]}};
 assert.equal(client.stateResearchChanged(before,{systemReadiness:{...before.systemReadiness,asOf:200}}),false);
 assert.equal(client.stateResearchChanged(before,{systemReadiness:{components:[{id:'model-evidence',lastProjectionAt:150,status:'missing-data'}]}}),true);
 assert.equal(client.stateResearchChanged(before,{systemReadiness:{components:[{id:'model-evidence',lastProjectionAt:null,status:'failed'}]}}),true);
 assert.equal(client.stateResearchChanged(before,{}),true,'loss of existing version information cannot retain a research certificate');
});
test('the original push persistence publishes a non-durable read revision only after successful writes',()=>{
 const source=readFileSync(new URL('../server.js',import.meta.url),'utf8'),start=source.indexOf('function pushLogFlush() {'),end=source.indexOf('\n}',start);
 const rows=[{status:'queued',ts:1}],wire=JSON.stringify(rows);let saved=true,mirrors=0;
 const flush=vm.runInNewContext(source.slice(start,end+2)+'\npushLogFlush',{PUSH_LOG:rows,PUSH_LOG_FILE:'synthetic-only',dataCapOf:()=>200,atomicWrite:(_path,body)=>{assert.equal(body,wire);return saved;},mirrorDurable:()=>mirrors++,console:{error(){}}});
 flush();assert.equal(rows.readRevision,1);assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(rows)),'readRevision'),false);assert.equal(JSON.stringify(rows),wire);
 saved=false;flush();assert.equal(rows.readRevision,1);assert.equal(mirrors,2);
 Object.freeze(rows);saved=true;flush();assert.equal(mirrors,3,'optional version hints cannot break original persistence');
});
test('a queued full reconciliation dominates scoped changes and never loses its configuration read',async()=>{
 let visible=false;const jobs=[];
 const q=client.createStateRefreshQueue({interval:0,visible:()=>visible,read:job=>jobs.push(job)});
 await q.request(client.stateEventReadOptions('holding'));await q.request(client.stateEventReadOptions('resync'));await q.request(client.stateEventReadOptions('pushed'));
 visible=true;await q.request();assert.equal(jobs.length,1);assert.equal(jobs[0].config,true);assert.equal(jobs[0].domains,undefined);q.stop();
});
test('a relevant invalidation fences pending decision responses and expires even the 2.5 second result cache',async()=>{
 const source=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8'),start=source.indexOf('function invalidateDecision(){'),end=source.indexOf('async function readPool(',start);
 let release,calls=0;const seen=[],controller=new AbortController();
 const sandbox={role:'edit',sessionController:controller,gateGeneration:1,poolReadGuard:client.createLatestReadGuard(),decisionPayload:null,decisionPending:null,decisionReadAt:0,
  api:async()=>{calls++;return await new Promise(resolve=>release=resolve);},performance,decisionDataListeners:new Set([value=>seen.push(value)]),publishReadListeners:client.publishReadListeners,runReadConsumer:client.runReadConsumer,reportReadFailure:()=>()=>{}};
 const context=vm.createContext(sandbox),fns=vm.runInContext(source.slice(start,end)+'\n({loadDecisionCenter,invalidateDecision})',context);
 const first=fns.loadDecisionCenter();fns.invalidateDecision();release({version:1});assert.equal(await first,null);assert.equal(sandbox.decisionPayload,null);assert.deepEqual(seen,[]);
 sandbox.api=async()=>({version:2});assert.equal((await fns.loadDecisionCenter()).version,2);assert.equal(sandbox.decisionPayload.version,2);
 fns.invalidateDecision();assert.equal(sandbox.decisionPayload,null);assert.deepEqual(seen,[{version:2},null]);
 sandbox.api=async()=>({version:3});assert.equal((await fns.loadDecisionCenter()).version,3,'invalidation bypasses the original TTL without restoring old results');
 const waiting=[];sandbox.api=()=>new Promise(resolve=>waiting.push(resolve));fns.invalidateDecision();
 const obsolete=fns.loadDecisionCenter();fns.invalidateDecision();const follower=fns.loadDecisionCenter();
 waiting.shift()({version:4});assert.equal(await obsolete,null);await Promise.resolve();
 assert.equal(waiting.length,1,'an existing consumer joins one fresh read after the obsolete request settles');
 waiting.shift()({version:5});assert.equal((await follower).version,5);assert.equal(sandbox.decisionPayload.version,5);
 controller.abort();
});
test('the actual quote publisher emits only after real recoverable persistence and successful original price ingestion',async t=>{
 const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path'),{createRequire}=await import('node:module');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'linkage-market-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=readFileSync(new URL('../server.js',import.meta.url),'utf8'),take=name=>{const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}',start);assert.ok(start>=0&&end>start);return source.slice(start,end+2);};
 let now=Date.now();const events=[],rows=Array.from({length:100},(_,i)=>({code:String(600000+i),price:10,quoteAt:now,receivedAt:now,quoteSource:'isolated-source',synthetic:true,canTrade:false}));
 const sandbox={require:createRequire(new URL('../server.js',import.meta.url)),Date:class extends Date{static now(){return now;}},Map,_stocksSnapshotRuntime:null,STOCKS_SNAP_FILE:path.join(root,'quotes.json'),em:{fetchAllStocks:async()=>rows},S:{stocks:[],lastPx:new Map()},_diskFail:()=>{},sseSend:type=>events.push(type)};
 const roster=sandbox.require('./src/server/exchange-roster');
 sandbox.exchangeRoster=roster.createExchangeRoster(root);
 sandbox.supplementMarketListings=roster.createListingSupplement();
 const context=vm.createContext(sandbox),runtime=vm.runInContext(take('marketSweepFocus')+'\n'+take('ingestPx')+'\n'+take('marketSnapshotRuntime')+'\nmarketSnapshotRuntime()',context);
 await runtime.refresh();assert.equal(runtime.status().status,'normal');assert.equal(sandbox.S.stocks,rows);assert.equal(sandbox.S.lastPx.size,0,'read-only fixture data cannot become executable prices');assert.deepEqual(events,['market']);
 await runtime.refresh();assert.deepEqual(events,['market'],'the same persisted version does not create another market event');
 const version=sandbox.S.stocksVersion;now++;sandbox.ingestPx=()=>{throw Error('isolated consumer failure');};
 await assert.rejects(runtime.refresh(),/MARKET_CONSUMER_PUBLICATION_FAILED/);assert.equal(sandbox.S.stocksVersion,version);assert.deepEqual(events,['market']);
});

test('SYS38 pool reads including paged continuations expire at open, a new server boot or a changed closing batch',async()=>{
 const source=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function readPool('),source.indexOf('\nfunction context('));
 let now=1000;
 const sandbox={role:'edit',sessionController:new AbortController(),poolReadGuard:client.createLatestReadGuard(),
   Date:{now:()=>now},DOMException};
 const read=vm.runInNewContext(code+'\nreadPool',sandbox);
 for(const append of [true,false]){
  for(const change of ['boot','batch','open','time']){
   now=1000;
   sandbox.state={marketClock:{day:'2026-12-21',trading:false,nextOpenAt:2000},
      pushLogRevision:{boot:'one'},closeScan:{snapshotId:'old'}};
   let finish;
   const pending=read('matches:all',()=>new Promise(resolve=>finish=resolve),{append});
   if(change==='boot')sandbox.state.pushLogRevision.boot='two';
   if(change==='batch')sandbox.state.closeScan.snapshotId='new';
   if(change==='open')sandbox.state.marketClock.trading=true;
   if(change==='time')now=2000;
   finish({items:[{}]});
   await assert.rejects(pending,{name:'AbortError'});
  }
 }
 const {closeUrl}=await import('../public/nova/close-scan-panel.mjs');
 const day='2026-12-18',state={marketClock:{trading:false,nextOpenAt:Date.now()-1},
  closeScan:{day,historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false},
  localCloseBreadth:{day}};
 assert.equal(closeUrl('/api/v6/matches',state,day),null);
});
