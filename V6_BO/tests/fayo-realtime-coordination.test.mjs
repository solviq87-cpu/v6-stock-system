import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {returnToTianshu} from '../public/nova/tianshu-session.mjs';
const {initialSnapshot,assertAuthoritySnapshot,createStateRefreshQueue,createLatestReadGuard,subscribeReadListener,runReadConsumer,publishReadListeners,retainMarket,stateResearchChanged,createStateEventParser,createStateEventGate,stateEventReadOptions,followStateStream}=await import('data:text/javascript;base64,'+readFileSync(new URL('../public/nova/client.js',import.meta.url)).toString('base64'));
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return {resolve,reject,promise};};
const clock=()=>{let at=0,id=0;const timers=new Map();return {now:()=>at,schedule:(fn,ms)=>{timers.set(++id,{fn,at:at+ms});return id;},cancel:i=>timers.delete(i),advance:ms=>{at+=ms;for(const [i,t]of timers)if(t.at<=at){timers.delete(i);t.fn();}},timers};};
test('events during an in-flight read coalesce into exactly one later read; periodic tick is not queued',async()=>{const c=clock(),first=deferred();let reads=0;const q=createStateRefreshQueue({...c,read:async()=>{if(++reads===1)await first.promise;}});const start=q.request();await q.request();assert.equal(q.pending,false);for(let i=0;i<20;i++)await q.request({invalidate:true});assert.equal(q.pending,true);first.resolve();await start;assert.equal(reads,1);c.advance(1000);await turn();assert.equal(reads,2);assert.equal(q.pending,false);});
test('event in throttle window is delayed, not discarded',async()=>{const c=clock();let reads=0;const q=createStateRefreshQueue({...c,read:()=>{reads++;}});await q.request();await q.request({invalidate:true});assert.equal(reads,1);c.advance(999);assert.equal(reads,1);c.advance(1);await turn();assert.equal(reads,2);});
test('hidden invalidations survive until visible full read',async()=>{let visible=false,reads=0;const q=createStateRefreshQueue({interval:0,visible:()=>visible,read:()=>{reads++;}});await q.request({invalidate:true});assert.equal(reads,0);assert.equal(q.pending,true);visible=true;await q.request();assert.equal(reads,1);});
test('manual refresh retains success intent and bypasses automatic throttle',async()=>{
 const c=clock(),jobs=[],first=deferred(),second=deferred();
 const q=createStateRefreshQueue({...c,read:async job=>{jobs.push(job);await (jobs.length===1?first:second).promise;}});
 const p=q.request();let completed=false;
 const manual=q.request({manual:true,showSuccess:false});manual.then(()=>{completed=true;});
 await q.request({invalidate:true});
 const joined=q.request({manual:true});assert.equal(joined,manual,'one completion per queued batch');
 await turn();assert.equal(completed,false,'enqueue is not completion');
 first.resolve();await p;await turn();assert.equal(completed,false,'prior read is not manual completion');
 assert.deepEqual(jobs,[{manual:false,showSuccess:false},{manual:true,showSuccess:true,invalidate:true}]);
 second.resolve();assert.equal(await manual,true);assert.equal(completed,true);
});
test('abort clears queued work and timers, and old completion cannot launch more reads',async()=>{const c=clock(),controller=new AbortController(),first=deferred();let reads=0;const q=createStateRefreshQueue({...c,signal:controller.signal,read:async()=>{reads++;await first.promise;}});const p=q.request();await q.request({invalidate:true});controller.abort();first.resolve();await p;c.advance(10000);await turn();assert.equal(reads,1);assert.equal(c.timers.size,0);assert.equal(q.pending,false);});
test('failed read still releases the gate and retains queued invalidation',async()=>{const c=clock(),first=deferred();let reads=0;const q=createStateRefreshQueue({...c,read:async()=>{if(++reads===1){await first.promise;throw Error('fixture');}}});const p=q.request();await q.request({invalidate:true});first.resolve();await assert.rejects(p,/fixture/);c.advance(1000);await turn();assert.equal(reads,2);});
test('heartbeat and event name alone do not invalidate; split CRLF and multiline data do',()=>{let n=0;const parse=createStateEventParser(()=>n++);parse(': ping\r\n\r\n');parse('event: holding\n\n');assert.equal(n,0);parse('event: confi');parse('g\r');parse('\ndata: a\r\ndata: b\r');assert.equal(n,0);parse('\n\r');parse('\n');assert.equal(n,1);parse('data: x\n\ndata: y\n\n');assert.equal(n,3);});
test('oversized unfinished event is rejected without dispatch',()=>{let n=0;const parse=createStateEventParser(()=>n++,8);assert.throws(()=>parse('data: 123'),/too large/);assert.equal(n,0);});
test('HTTP 503, 403, and wrong content type all retry; reconnect requests full state',async()=>{const c=new AbortController();let opens=0,waits=0,invalidations=0;const body=new ReadableStream({start(ctl){ctl.enqueue(new TextEncoder().encode(': ping\n\ndata: changed\n\n'));ctl.close();}});await followStateStream({signal:c.signal,open:async()=>{opens++;return opens===1?new Response('unavailable',{status:503}):opens===2?new Response('denied',{status:403}):opens===3?new Response('{}',{headers:{'content-type':'application/json'}}):new Response(body,{headers:{'content-type':'text/event-stream'}});},invalidate:()=>invalidations++,wait:async()=>{if(++waits===4)c.abort();}});assert.equal(opens,4);assert.equal(waits,4);assert.equal(invalidations,6);});
test('failed partial frame is discarded and reconnection reconciles state',async()=>{const c=new AbortController();let opens=0,invalidations=0;await followStateStream({signal:c.signal,open:async()=>{opens++;if(opens===1)throw Error('network');return new Response('data: incomplete',{headers:{'content-type':'text/event-stream'}});},invalidate:()=>invalidations++,wait:async()=>{if(opens===2)c.abort();}});assert.equal(opens,2);assert.equal(invalidations,3);});
test('aborted connection cannot invalidate after a late open',async()=>{const c=new AbortController(),first=deferred();let invalidations=0;const p=followStateStream({signal:c.signal,open:()=>first.promise,invalidate:()=>invalidations++});c.abort();first.resolve(new Response('data: stale\n\n',{headers:{'content-type':'text/event-stream'}}));await p;assert.equal(invalidations,0);});

test('configuration invalidation survives coalescing with ordinary market events',async()=>{
 const c=clock(),first=deferred(),jobs=[];
 const q=createStateRefreshQueue({...c,read:async job=>{jobs.push(job);if(jobs.length===1)await first.promise;}});
 const start=q.request();await q.request({invalidate:true,config:true});await q.request({invalidate:true});first.resolve();await start;
 c.advance(1000);await turn();assert.equal(jobs.length,2);assert.equal(jobs[1].config,true);
});
test('SSE event type is a bounded routing hint; data is never handed to consumers',()=>{
 const events=[],parse=createStateEventParser(type=>events.push(type));
 parse('event: config\r\ndata: {"revision":7,"private":"fixture"}\r\n\r\nevent: bad type\ndata: x\n\n');
 assert.deepEqual(events,['config','message']);
});
test('repeated failed stream opens use bounded retry intervals',async()=>{
 const c=new AbortController(),waits=[];
 await followStateStream({signal:c.signal,open:async()=>new Response('',{status:503}),invalidate:()=>{},
  wait:async(_signal,ms)=>{waits.push(ms);if(waits.length===6)c.abort();}});
 assert.deepEqual(waits,[5000,10000,20000,40000,60000,60000]);
});
test('header timeout aborts only the current connection and permits a retry',async()=>{
 const c=new AbortController(),t=clock();let attempts=0;
 const p=followStateStream({signal:c.signal,schedule:t.schedule,cancel:t.cancel,headerMs:10,
  open:s=>{attempts++;return new Promise((_,reject)=>s.addEventListener('abort',()=>reject(Error('timeout')),{once:true}));},
  invalidate:()=>{},wait:async()=>c.abort()});
 t.advance(10);await p;assert.equal(attempts,1);assert.equal(t.timers.size,0);
});
test('a silent established stream is cancelled after the heartbeat deadline',async()=>{
 const c=new AbortController(),t=clock(),events=[];let cancelled=0;
 const body=new ReadableStream({cancel(){cancelled++;}});
 const p=followStateStream({signal:c.signal,schedule:t.schedule,cancel:t.cancel,idleMs:30,
  open:async()=>new Response(body,{headers:{'content-type':'text/event-stream'}}),
  invalidate:type=>events.push(type),wait:async()=>c.abort()});
 await turn();t.advance(30);await p;
 assert.equal(cancelled,1);assert.deepEqual(events,['resync','disconnect']);assert.equal(t.timers.size,0);
});
test('foreground recovery explicitly requests full state despite a pending lightweight read',async()=>{
 const {createSnapshotPoller}=await import('data:text/javascript;base64,'+readFileSync(new URL('../public/nova/client.js',import.meta.url)).toString('base64'));
 const c=new AbortController(),page=new EventTarget(),network=new EventTarget(),first=deferred();page.visibilityState='visible';network.navigator={onLine:true};
 let tick,resumes=0,reads=0;
 createSnapshotPoller({signal:c.signal,page,network,read:async()=>{reads++;await first.promise;},resume:()=>resumes++,setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{}});
 tick();await turn();page.visibilityState='hidden';page.dispatchEvent(new Event('visibilitychange'));page.visibilityState='visible';page.dispatchEvent(new Event('visibilitychange'));await turn();
 assert.equal(reads,1);assert.equal(resumes,1);c.abort();first.resolve();await turn();
});
test('the original durable config commit emits only a private revision invalidation after success',async()=>{
 const {runInNewContext}=await import('node:vm');
 // Stop at this top-level function's closing brace, before any adjacent setup.
 const source=readFileSync(new URL('../server.js',import.meta.url),'utf8'),start=source.indexOf('function commitUserConfig('),end=source.indexOf('\n}\n',start)+2;
 assert.ok(start>=0&&end>start);
 const S={config:{pushRole:'primary'}},events=[],writes=[];let fail=false;
 const commit=runInNewContext(source.slice(start,end)+'\ncommitUserConfig',{S,userConfigStore:{persist(next,revision){writes.push(revision);if(fail)throw Error('disk');return 8;}},configError:()=>Error('denied'),sseSendEdit:(type,data)=>events.push([type,JSON.stringify(data)])});
 commit({favoriteWorkspaces:['market']},{expectedRevision:7});assert.deepEqual(events,[['config','{"revision":8}']]);assert.equal(S.config.userSettingsRevision,8);
 fail=true;assert.throws(()=>commit({favoriteWorkspaces:['other']},{expectedRevision:8}),/disk/);assert.equal(events.length,1);assert.equal(S.config.favoriteWorkspaces[0],'market');
 S.config.pushRole='replica';assert.throws(()=>commit({favoriteWorkspaces:[]},{expectedRevision:8}),/denied/);assert.equal(writes.length,2);
});

test('frozen or backward wall clock cannot starve pending invalidations',async t=>{
 let wall=10000,monotonic=0,reads=0,callback;
 t.mock.method(Date,'now',()=>wall);t.mock.method(performance,'now',()=>monotonic);
 const queue=createStateRefreshQueue({read:()=>{reads++;},schedule:fn=>{callback=fn;return 1;},cancel:()=>{}});
 try{
  await queue.request();await queue.request({invalidate:true});assert.equal(reads,1);
  wall=5000;monotonic=1000;callback();await turn();
  assert.equal(reads,2);assert.equal(queue.pending,false);
 }finally{queue.stop();}
});


test('manual waiters settle unsuccessfully on session stop, even if old work is still in flight',async()=>{
 const controller=new AbortController(),first=deferred();let reads=0;
 const q=createStateRefreshQueue({signal:controller.signal,read:async()=>{reads++;await first.promise;}});
 const active=q.request({manual:true}),queued=q.request({manual:true});
 controller.abort();assert.equal(await active,false);assert.equal(await queued,false);
 first.resolve();await turn();assert.equal(reads,1);assert.equal(q.pending,false);
});
test('manual completion is false on rejected or explicitly failed authoritative read',async()=>{
 const q=createStateRefreshQueue({read:async()=>{throw Error('fixture');}});
 assert.equal(await q.request({manual:true}),false);
 const r=createStateRefreshQueue({read:()=>false});assert.equal(await r.request({manual:true}),false);
});
test('newest pool request owns cache publication, even after it has finished',()=>{
 const guard=createLatestReadGuard(),old=guard.begin('pool:all'),latest=guard.begin('pool:all'),other=guard.begin('trend:all');
 assert.equal(guard.current('pool:all',old),false);assert.equal(guard.current('pool:all',latest),true);
 guard.finish('pool:all',old);assert.equal(guard.current('pool:all',latest),true);
 guard.finish('pool:all',latest);assert.equal(guard.current('pool:all',old),false);
 assert.equal(guard.current('trend:all',other),true);guard.reset();assert.equal(guard.current('trend:all',other),false);
});
test('actual app pool reader rejects superseded results and cannot republish after route/session cancellation',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
 const start=source.indexOf('async function readPool('),end=source.indexOf('function context(',start);
 assert.ok(start>=0&&end>start);
 const session=new AbortController(),route=new AbortController();
 const sandbox={role:'edit',online:true,sessionController:session,state:{trading:false},poolCache:new Map(),poolReadGuard:createLatestReadGuard(),
  rowsFrom:v=>Array.isArray(v)?v:[],reviewDate:v=>v,DOMException};
 const read=runInNewContext(source.slice(start,end)+'\nreadPool',sandbox);
 for(const change of [s=>s.state.marketClock.day++,s=>s.state.pushLogRevision.boot++,s=>s.role='view',s=>s.state.trading=false,s=>s.state.closeSession={},s=>s.online=false]){
  sandbox.role='edit';
  sandbox.state={trading:true,marketClock:{trading:true,day:20261222},pushLogRevision:{boot:1}};
  const reply=deferred(),post=read('quant:all',()=>reply.promise,{recalculate:true});
  change(sandbox);reply.resolve({items:[]});
  await assert.rejects(post,{name:'AbortError'});
 }
 sandbox.online=true;
 sandbox.state={trading:true,marketClock:{trading:false}};
 let sent=false;
 await assert.rejects(read('quant:all',()=>{sent=true;},{recalculate:true}),{name:'AbortError'});
 assert.equal(sent,false);
 sandbox.state={trading:false};
 const old=deferred(),newer={items:[{code:'600002'}],snapshotDay:'20261201'};
 const earlier=read('pool:all',()=>old.promise,{signal:route.signal});
 await read('pool:all',()=>newer,{signal:route.signal});old.resolve({items:[{code:'600001'}]});
 await assert.rejects(earlier,{name:'AbortError'});assert.equal(sandbox.poolCache.size,0);
 const explicitEmpty={items:[],completeForScope:true};await read('pool:all',()=>explicitEmpty);
 assert.equal(await read('pool:all',()=>explicitEmpty),explicitEmpty,'confirmed zero is returned without a browser fallback');
 const late=deferred(),pending=read('pool:all',()=>late.promise,{signal:route.signal});
 route.abort();late.resolve(newer);await assert.rejects(pending,{name:'AbortError'});
 assert.equal(sandbox.poolCache.size,0,'cancelled reads cannot build a shadow result cache');
 const privateLate=deferred(),privatePending=read('pool:all',()=>privateLate.promise);
 sandbox.sessionController=new AbortController();sandbox.poolCache.clear();sandbox.poolReadGuard.reset();
 privateLate.resolve(newer);await assert.rejects(privatePending,{name:'AbortError'});assert.equal(sandbox.poolCache.size,0);
});


test('scoped subscriptions never register after cancellation and explicit unsubscribe removes the abort hook',()=>{
 const set=new Set(),controller=new AbortController();let calls=0;
 const remove=subscribeReadListener(set,()=>calls++,controller.signal);
 publishReadListeners(set);assert.equal(calls,1);
 remove();publishReadListeners(set);assert.equal(set.size,0);assert.equal(calls,1);
 controller.abort();subscribeReadListener(set,()=>calls++,controller.signal);
 publishReadListeners(set);assert.equal(set.size,0);assert.equal(calls,1);
});
test('synchronous and asynchronous listener failures do not block other listeners or escape the dispatch',async()=>{
 const set=new Set(),errors=[],calls=[];
 subscribeReadListener(set,()=>{throw Error('sync');});
 subscribeReadListener(set,async()=>{throw Error('async');});
 subscribeReadListener(set,()=>calls.push('healthy'));
 publishReadListeners(set,[],{report:e=>errors.push(e.message)});
 await turn();
 assert.deepEqual(calls,['healthy']);assert.deepEqual(errors,['sync','async']);
});
test('a subscriber removed during dispatch is skipped and a cancelled async error is not reported to a new session',async()=>{
 const controller=new AbortController(),set=new Set(),calls=[],errors=[];
 let reject;const pending=new Promise((_,fail)=>{reject=fail;});
 let removeSecond;
 subscribeReadListener(set,()=>{removeSecond();return pending;},controller.signal);
 removeSecond=subscribeReadListener(set,()=>calls.push('removed'),controller.signal);
 subscribeReadListener(set,()=>calls.push('active'),controller.signal);
 publishReadListeners(set,[],{report:e=>errors.push(e.message)});
 controller.abort();reject(Error('old session'));await turn();
 assert.deepEqual(calls,['active']);assert.deepEqual(errors,[]);assert.equal(set.size,0);
});
test('logout inside a notification stops dispatch to the remaining consumers',()=>{
 let active=true,calls=0;
 const set=new Set([()=>{active=false;},()=>calls++]);
 publishReadListeners(set,[],{active:()=>active});
 assert.equal(calls,0);
});
test('array-shaped transport response cannot replace the retained market state',()=>{
 assert.throws(()=>retainMarket({dashboard:{rows:[]}},[]),/状态/);
});
test('actual app state reader preserves a successful transport read when component rendering fails',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
 const start=source.indexOf('async function readState('),end=source.indexOf('\nfunction cancelFastRead(',start);
 assert.ok(start>=0&&end>start);
 const controller=new AbortController(),received={dashboard:{rows:[{code:'600001'},{code:'600002'}]}},errors=[],calls=[];
 const sandbox={channelReader:null,role:'edit',sessionController:controller,state:null,online:false,lastRead:0,lastReadMonotonic:0,Date,performance,
  returnToTianshu,location:{href:'http://fayo.test/nova/index.html'},
  logout:()=>{calls.push('logout');sandbox.role=null;},
  api:async()=>received,assertAuthoritySnapshot,retainMarket,stateResearchChanged,rowsFrom:v=>Array.isArray(v)?v:[],
  quoteTrail:{add:row=>{if(row.code==='600001')throw Error('bad row');calls.push(row.code);}},
  snapshotStatus:()=>{throw Error('label');},main:null,renderRoute:async()=>{throw Error('page');},
  cancelFastRead:()=>calls.push('cancel fast'),configReads:{invalidate:()=>calls.push('invalidate config')},revisionHints:{shouldRead:()=>false},favoritesRevision:null,readFavoriteWorkspaces:async()=>{throw Error('favorite');},configListeners:new Set(),
  listeners:new Set([async()=>{throw Error('async card');},()=>calls.push('healthy card')]),
  drawer:{update(){throw Error('drawer');}},notify:(...args)=>calls.push(args[0]),
  runReadConsumer,publishReadListeners,reportReadFailure:scope=>()=>errors.push(scope)};
 const scopeStart=source.indexOf('function poolScope('),scopeEnd=source.indexOf('function context(',scopeStart);
 assert.ok(scopeStart>=0&&scopeEnd>scopeStart);
 sandbox.poolReadGuard={reset:()=>calls.push('reset pool')};
 sandbox.decisionPools={};
 const read=runInNewContext(source.slice(scopeStart,scopeEnd)+source.slice(start,end)+'\nreadState',sandbox);
 assert.equal(await read({manual:true,showSuccess:true,config:true},controller),true);
 await turn();
 assert.equal(sandbox.state,received);assert.equal(sandbox.online,true);assert.ok(sandbox.lastRead>0);
 assert.ok(calls.includes('cancel fast')&&calls.includes('invalidate config')&&calls.includes('600002')&&calls.includes('healthy card'));assert.ok(errors.includes('view')&&errors.includes('drawer'));
 assert.ok(!errors.includes('channels'),'an absent channel reader must not report a callback failure');
 const stamp=sandbox.lastRead;sandbox.api=async()=>[];
 assert.equal(await read({manual:true,showSuccess:false},controller),false);
 assert.equal(sandbox.online,false);assert.equal(sandbox.state,received);assert.equal(sandbox.lastRead,stamp);
 sandbox.api=async()=>({});assert.equal(await read({manual:false},controller),false);assert.equal(sandbox.state,received);assert.equal(sandbox.lastRead,stamp);
 sandbox.api=async()=>({sessionRole:'view',dashboard:{rows:[]}});
 assert.equal(await read({manual:false,showSuccess:false},controller),false);
 assert.ok(calls.includes('logout'));assert.equal(sandbox.state,received,'changed role never paints the new snapshot');
 // A newly read research receipt is distinct from an explicitly requested
 // recovery/revocation. Both still invalidate the current decision cache.
 sandbox.role='edit';sandbox.invalidateDecision=()=>calls.push('decision invalidated');
 const metadata=[];sandbox.listeners=new Set([(_state,meta)=>metadata.push(meta)]);
 sandbox.state={dashboard:{rows:[]},learningRevision:'before'};
 sandbox.api=async()=>({dashboard:{rows:[]},learningRevision:'after'});
 assert.equal(await read({manual:false},controller),true);
 assert.equal(metadata.at(-1).receiptOnlyResearchChange,true);assert.equal(metadata.at(-1).invalidate,true);
 sandbox.state={dashboard:{rows:[]},learningRevision:'before'};
 assert.equal(await read({manual:false,invalidate:true},controller),true);
 assert.equal(metadata.at(-1).receiptOnlyResearchChange,undefined);assert.equal(metadata.at(-1).invalidate,true);
 assert.ok(calls.includes('decision invalidated'));
 sandbox.state={dashboard:{rows:[]},pushLogRevision:{boot:1,revision:1}};
 sandbox.api=async()=>({dashboard:{rows:[]},pushLogRevision:{boot:1,revision:2}});
 assert.equal(await read({manual:false},controller),true);
 assert.deepEqual(Array.from(metadata.at(-1).domains||[]),['push']);assert.equal(metadata.at(-1).invalidate,true);
 sandbox.state={dashboard:{rows:[]},pushLogRevision:{boot:1,revision:1}};
 assert.equal(await read({manual:false,invalidate:true},controller),true);
 assert.equal(metadata.at(-1).domains,undefined,'unknown authority recovery must never narrow to the coincident push change');
 sandbox.state={dashboard:{rows:[]},pushLogRevision:{boot:1,revision:1}};
 sandbox.decisionPools.previous={};
 sandbox.api=async()=>({dashboard:{rows:[]},pushLogRevision:{boot:2,revision:1}});
 assert.equal(await read({manual:false,invalidate:true,domains:['push']},controller),true);
 assert.equal(metadata.at(-1).domains,undefined,'a server restart requires full authority recovery even during a scoped push refresh');
 assert.ok(calls.includes('reset pool'));assert.deepEqual(sandbox.decisionPools,{});
 sandbox.state={dashboard:{rows:[]},learningRevision:'before',pushLogRevision:{boot:1,revision:1}};
 sandbox.api=async()=>({dashboard:{rows:[]},learningRevision:'after',pushLogRevision:{boot:2,revision:1}});
 assert.equal(await read({manual:false},controller),true);assert.equal(metadata.at(-1).receiptOnlyResearchChange,undefined);
 sandbox.state={dashboard:{rows:[]},systemReadiness:{components:[{id:'model-evidence',status:'observed'}]}};
 sandbox.api=async()=>({dashboard:{rows:[]}});
 assert.equal(await read({manual:false},controller),true);assert.equal(metadata.at(-1).receiptOnlyResearchChange,undefined);
 sandbox.state={dashboard:{rows:[]},systemReadiness:{components:[{id:'model-evidence',status:'observed'}]}};
 sandbox.api=async()=>({dashboard:{rows:[]},systemReadiness:{components:[null]}});
 assert.equal(await read({manual:false},controller),true);assert.equal(metadata.at(-1).receiptOnlyResearchChange,undefined);assert.equal(metadata.at(-1).invalidate,true);
});


const eventId=n=>'fayo1-00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('SSE parser accepts optional versioned IDs without carrying an ID into the next event',()=>{
 const events=[],parse=createStateEventParser((type,id)=>events.push([type,id]));
 parse('event: signal\r\ndata: {}\r\nid: '+eventId(1).slice(0,15));
 parse(eventId(1).slice(15)+'\r\n\r\ndata: {}\n\n');
 parse('id: '+eventId(2)+'\nid: '+eventId(3)+'\ndata: {}\n\n');
 parse('id: old-server\ndata: {}\n\n');
 parse('id: '+eventId(4)+'\n\n');
 parse('data: {}\n\n');
 assert.deepEqual(events,[['signal',eventId(1)],['message',null],['message',null],['message',null],['message',null]]);
});
test('bounded dedupe suppresses only an exact identified event and falls back on conflicting types',()=>{
 const events=[],gate=createStateEventGate(type=>events.push(type),2);
 gate('signal',eventId(1));gate('signal',eventId(1));gate('holding',eventId(1));
 gate('signal',eventId(2));gate('signal',eventId(3));gate('signal',eventId(4));gate('signal',eventId(2));
 gate('signal',null);gate('signal',null);gate('signal','old');gate('signal','old');
 assert.deepEqual(events,['signal','resync','signal','signal','signal','signal','signal','signal','signal','signal']);
});
test('existing event scope hints and unknown/recovery events retain the full authority read',()=>{
 for(const type of ['signal','bigmoney','pushed','similar','alert','close-snapshot','auction','release','holding','news','announcement']){
  const options=stateEventReadOptions(type);assert.equal(options.invalidate,true);assert.equal(options.config,false);assert.ok(options.domains.length>0);
 }
 for(const type of ['config','resync','disconnect','message','new-producer','constructor']){
  assert.deepEqual(stateEventReadOptions(type),{invalidate:true,config:true});
 }
});
test('identified duplicate frames across reconnect do not suppress full resync or later legacy events',async()=>{
 const controller=new AbortController(),events=[];let opens=0;
 await followStateStream({signal:controller.signal,open:async()=>{
  opens++;
  const same='event: signal\ndata: {}\nid: '+eventId(1)+'\n\n';
  return new Response(same+same+(opens===2?'data: {}\n\n':''),{headers:{'content-type':'text/event-stream'}});
 },invalidate:type=>events.push(type),wait:async()=>{if(opens===2)controller.abort();}});
 assert.deepEqual(events,['resync','signal','disconnect','resync','message','disconnect']);
});


// Exercise the actual production fast-read implementation, not a parallel copy.
const {runInNewContext:runFastSource}=await import('node:vm');
const fastSourceFile=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
const fastSource=fastSourceFile.slice(fastSourceFile.indexOf('function cancelFastRead(){'),fastSourceFile.indexOf('\nfunction logout('));
assert.ok(fastSource.startsWith('function cancelFastRead(){')&&fastSource.includes('async function refreshAutomatically()'));
function fastFixture(){
 const calls=[],reads=[],notified=[];let resolve,reject;
 const promise=new Promise((a,b)=>{resolve=a;reject=b;});
 const s={role:'edit',document:{visibilityState:'visible'},route:{view:'opportunities',sub:'auction'},online:true,refreshQueue:{pending:false,busy:false},state:{marketClock:{trading:true}},drawer:{isOpen:()=>false},lastRead:1,lastReadMonotonic:0,fastReadMonotonic:-Infinity,fastRequest:null,fastFrame:null,routeController:new AbortController(),sessionController:new AbortController(),performance:{now:()=>100},Date,AbortController,Number,fastMoveListeners:new Set(),reportReadFailure:()=>()=>{},publishReadListeners:(set,args,{active})=>{if(active())notified.push('published');},api:(path,options)=>{calls.push({path,signal:options.signal});return promise;},refresh:()=>{reads.push('full');return true;}};
 const api=runFastSource(fastSource+'\n({refreshAutomatically,cancelFastRead})',s);return {s,api,work:{resolve,reject},calls,reads,notified};
}
for(const [name,change] of [['hidden',s=>s.document.visibilityState='hidden'],['logged out',s=>s.role=null],['full read busy',s=>s.refreshQueue.busy=true],['throttled',s=>s.fastReadMonotonic=99]])test(name+' skips fast read',async()=>{const f=fastFixture();change(f.s);await f.api.refreshAutomatically();assert.equal(f.calls.length,0);assert.equal(f.reads.length,0);});
for(const [name,change] of [['offline',s=>s.online=false],['queued full read',s=>s.refreshQueue.pending=true],['closed market',s=>s.state.marketClock.trading=false],['different route',s=>s.route.view='pulse'],['drawer open',s=>s.drawer.isOpen=()=>true],['no snapshot',s=>s.lastRead=0],['stale snapshot',s=>s.lastReadMonotonic=-10000]])test(name+' uses full read',async()=>{const f=fastFixture();change(f.s);await f.api.refreshAutomatically();assert.equal(f.calls.length,0);assert.equal(f.reads.length,1);});
test('valid fast frame publishes once',async()=>{const f=fastFixture(),p=f.api.refreshAutomatically();f.work.resolve({schemaVersion:1,servedAt:1});await p;assert.equal(f.s.fastFrame.servedAt,1);assert.equal(f.notified.length,1);assert.equal(f.s.fastRequest,null);});
test('a second fast tick is skipped',async()=>{const f=fastFixture(),p=f.api.refreshAutomatically();await f.api.refreshAutomatically();assert.equal(f.calls.length,1);f.work.resolve({schemaVersion:1,servedAt:1});await p;});
for(const name of ['full read cancellation','route abort','session abort','new session identity','new route identity'])test(name+' rejects late fast result',async()=>{const f=fastFixture(),p=f.api.refreshAutomatically();switch(name){case 'full read cancellation':f.api.cancelFastRead();break;case 'route abort':f.s.routeController.abort();break;case 'session abort':f.s.sessionController.abort();break;case 'new session identity':f.s.sessionController=new AbortController();break;case 'new route identity':f.s.routeController=new AbortController();break;}if(name.endsWith('abort')||name==='full read cancellation')assert.equal(f.calls[0].signal.aborted,true);f.work.resolve({schemaVersion:1,servedAt:1});await p;assert.equal(f.s.fastFrame,null);assert.equal(f.notified.length,0);assert.equal(f.reads.length,0);});
test('invalid fast schema safely falls back',async()=>{const f=fastFixture(),p=f.api.refreshAutomatically();f.work.resolve({schemaVersion:2});await p;assert.equal(f.reads.length,1);assert.equal(f.s.fastRequest,null);assert.equal(f.s.fastFrame,null);});
test('network failure falls back but cancellation does not',async()=>{const f=fastFixture(),p=f.api.refreshAutomatically();f.work.reject(Error('network'));await p;assert.equal(f.reads.length,1);const g=fastFixture(),q=g.api.refreshAutomatically();g.api.cancelFastRead();g.work.reject(Error('cancel'));await q;assert.equal(g.reads.length,0);});


// Test actual restoration code using controlled pending requests, not a second
// implementation of the application's session lifecycle.
const restoreFile=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
const restoreStart=restoreFile.indexOf('async function restoreSession(){');
const restoreEnd=restoreFile.indexOf('\n}',restoreStart)+2;
assert.ok(restoreStart>=0&&restoreEnd>restoreStart);
test('the entry installs one viewport observer before its initial session restoration',()=>{
 assert.equal(restoreFile.match(/^attachMobileViewport\(\);$/gm)?.length,1);
 assert.match(restoreFile.slice(restoreEnd),/^\s*attachMobileViewport\(\);\s*void restoreSession\(\);/);
});
function restoreFixture(){
 const work=deferred(),calls=[];let requests=0,token='fixture-session';
 const ctx={restoreController:null,role:null,gateActionBusy:false,gateGeneration:1,authInfo:null,AbortController,getSession:()=>token,
 api:(_path,options)=>{requests++;calls.push(options.signal);return work.promise;},
 enter:async role=>{calls.push(role);ctx.role=role;},showGate:message=>calls.push(message||'gate'),
 logout:()=>{token='';calls.push('logout');}};
 const restore=runFastSource(restoreFile.slice(restoreStart,restoreEnd)+'\nrestoreSession',ctx);
 return {ctx,restore,work,calls,requests:()=>requests,setToken:t=>{token=t;}};
}
test('duplicate automatic restore requests are coalesced',async()=>{
 const f=restoreFixture(),a=f.restore();await f.restore();assert.equal(f.requests(),1);
 f.work.resolve({role:'edit'});await a;assert.equal(f.ctx.role,'edit');assert.equal(f.ctx.restoreController,null);
});
test('manual login or a newer gate supersedes old restore even if transport returns late',async()=>{
 for(const change of [f=>{f.ctx.gateActionBusy=true;},f=>{f.ctx.gateGeneration++;},f=>{f.setToken('replacement-session');},f=>{f.ctx.restoreController.abort();},f=>{f.ctx.role='view';}]){
  const f=restoreFixture(),a=f.restore();change(f);f.work.resolve({role:'edit'});await a;
  assert.ok(!f.calls.includes('edit'));assert.equal(f.ctx.authInfo,null);
 }
});
test('unknown server role cannot fall through to editor',async()=>{
 const f=restoreFixture(),a=f.restore();f.work.resolve({role:'unexpected',local:true});await a;assert.ok(f.calls.includes('logout'));assert.equal(f.ctx.getSession(),'');assert.equal(f.ctx.role,null);
});
test('network recovery cannot interrupt a manual authentication action',async()=>{
 const f=restoreFixture();f.ctx.gateActionBusy=true;await f.restore();assert.equal(f.requests(),0);
});


test('revision hint triggers read only, debounces repeated differences and retries after cooldown',async()=>{
 const {createRevisionHintGate}=await import('data:text/javascript;base64,'+readFileSync(new URL('../public/nova/client.js',import.meta.url)).toString('base64'));
 let t=0;const gate=createRevisionHintGate({now:()=>t});
 for(const hint of [undefined,null,-1,1.5,'2',2])assert.equal(gate.shouldRead(hint,2),false);
 assert.equal(gate.shouldRead(3,2),true);assert.equal(gate.shouldRead(3,2),false);
 t=14999;assert.equal(gate.shouldRead(3,2),false);
 t=15000;assert.equal(gate.shouldRead(3,2),true);
 assert.equal(gate.shouldRead(4,2),true);assert.equal(gate.shouldRead(4,4),false);
 assert.equal(gate.shouldRead(1,4),true,'rollback hint requests verification, does not accept the revision');
 assert.equal(gate.shouldRead(null,4,{force:true}),true);gate.reset();assert.equal(gate.shouldRead(1,4),true);
});
test('background config persistence broadcasts only after original durable success',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../server.js',import.meta.url),'utf8'),start=source.indexOf('const saveCfg = () => {'),end=source.indexOf('\n};',start)+3;
 assert.ok(start>=0&&end>start);
 let failed=false,revision=3;const events=[],S={config:{pushRole:'primary',userSettingsRevision:2}};
 const save=runInNewContext(source.slice(start,end)+'\nsaveCfg',{S,userConfigStore:{persist(){if(failed)throw Error('disk');return revision;}},sseSendEdit:(type,data)=>events.push([type,JSON.stringify(data)]),_diskFail:()=>false});
 assert.equal(save(),true);assert.equal(S.config.userSettingsRevision,3);assert.deepEqual(events,[['config','{"revision":3}']]);
 failed=true;assert.equal(save(),false);assert.equal(events.length,1);assert.equal(S.config.userSettingsRevision,3);
});

// Exercise the actual settings reader with a deterministic minimal DOM boundary;
// the real settings browser regression remains required for the full workflow.
async function settingsReadFixture(){
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/nova/operations.js',import.meta.url),'utf8');
 const start=source.indexOf('function settingsRead('),end=source.indexOf('function settingForm(',start);
 assert.ok(start>=0&&end>start);
 const handlers=new Map(),reads=[],painted=[],warnings=[];let config,state,now=0,blocked=false;
 const controller=new AbortController();
 const box={querySelector(q){return q==='[data-config-sync-status]'?null:blocked?{}:null;},contains(){return false;},prepend(node){warnings.push(node);},replaceChildren(value){painted.push(value);},addEventListener(type,fn){const list=handlers.get(type)||[];list.push(fn);handlers.set(type,list);}};
 const ctx={signal:controller.signal,onConfigChange(fn){config=fn;},onState(fn){state=fn;}};
 const read=()=>{const d=deferred();reads.push(d);return d.promise;};
 const mount=runInNewContext(source.slice(start,end)+String.fromCharCode(10)+'settingsRead',{editor:()=>true,el:()=>box,notice:()=>({textContent:'',setAttribute(){}}),document:{activeElement:null},performance:{now:()=>now},queueMicrotask,failure:()=>{throw Error('unexpected initial failure');}});
 mount(ctx,read,value=>value,true);reads[0].resolve('initial');await turn();
 return {reads,painted,warnings,config,state,controller,block:value=>{blocked=value;},advance:ms=>{now+=ms;},event:type=>{for(const fn of handlers.get(type)||[])fn();}};
}
test('a new configuration invalidation supersedes an older automatic read',async()=>{
 const f=await settingsReadFixture();f.config();f.config();assert.equal(f.reads.length,2);
 f.reads[1].resolve('obsolete');await turn();assert.deepEqual(f.painted,['initial']);assert.equal(f.reads.length,3);
 f.reads[2].resolve('current');await turn();assert.deepEqual(f.painted,['initial','current']);
});
test('a completed local receipt prevents an earlier automatic read overwriting a clean form',async()=>{
 const f=await settingsReadFixture();f.config();f.event('fayo-settings-receipt');f.event('fayo-settings-unlocked');
 f.reads[1].resolve('obsolete');await turn();assert.deepEqual(f.painted,['initial']);assert.equal(f.reads.length,3);
 f.reads[2].resolve('current');await turn();assert.deepEqual(f.painted,['initial','current']);
});
test('draft changes during a read remain pending until the form is clean',async()=>{
 const f=await settingsReadFixture();f.config();f.block(true);f.event('input');f.reads[1].resolve('obsolete');await turn();
 assert.deepEqual(f.painted,['initial']);assert.equal(f.reads.length,2);assert.ok(f.warnings.length);
 f.block(false);f.event('reset');await turn();assert.equal(f.reads.length,3);f.reads[2].resolve('current');await turn();assert.deepEqual(f.painted,['initial','current']);
});
test('configuration read completion after route abort cannot repaint or restart',async()=>{
 const f=await settingsReadFixture();f.config();f.config();f.controller.abort();f.reads[1].resolve('late');await turn();
 assert.deepEqual(f.painted,['initial']);assert.equal(f.reads.length,2);
});

test('failed automatic settings read retains previous view and cannot bypass cooldown via repeated invalidations',async()=>{
 const f=await settingsReadFixture();f.config();f.reads[1].reject(Error('fixture'));await turn();
 assert.deepEqual(f.painted,['initial']);assert.ok(f.warnings.length);assert.equal(f.reads.length,2);
 f.config();f.config();f.advance(14999);f.state();await turn();assert.equal(f.reads.length,2);
 f.advance(1);f.state();await turn();assert.equal(f.reads.length,3);
 f.reads[2].resolve('current');await turn();assert.deepEqual(f.painted,['initial','current']);
});
test('local form edits alone do not create extra settings requests',async()=>{
 const f=await settingsReadFixture();f.event('input');f.event('change');f.event('reset');await turn();assert.equal(f.reads.length,1);
});
test('an invalidation while the form is blocked resumes after focus leaves',async()=>{
 const f=await settingsReadFixture();f.block(true);f.config();await turn();assert.equal(f.reads.length,1);assert.ok(f.warnings.length);
 f.block(false);f.event('focusout');await turn();assert.equal(f.reads.length,2);
 f.reads[1].resolve('current');await turn();assert.deepEqual(f.painted,['initial','current']);
});

async function securityFixture({role='edit',readOnlyPreview=false,initial={},receipt={},readback={},statusAfter={}}={}){
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/nova/operations.js',import.meta.url),'utf8');
 const start=source.indexOf('function recoveryReadout('),end=source.indexOf('function sourceTools(',start);
 assert.ok(start>=0&&end>start);
 const reads=[],writes=[],forms=[],challenges=[],nodes=[];
 const previous={ok:true,bound:true,masked:'155******01',ownershipVerified:false};
 const updated={ok:true,bound:true,masked:'155******02',ownershipVerified:false};
 const node=(tag,props={},...children)=>({tag,props,children,dataset:{},append(...items){children.push(...items);},addEventListener(){},setAttribute(key,value){props[key]=value;}});
 const security=runInNewContext(source.slice(start,end)+'\nsecurity',{
  window:{addEventListener(){}},editor:ctx=>ctx.role==='edit',privateView:()=>null,
  settingsRead:async(_ctx,read,render)=>render(await read()),el:node,notice:text=>node('notice',{},text),
  metric(label,value,hint){const strong={textContent:value};const metricNode={...node('metric',{},label,hint),querySelector:()=>strong,strong};nodes.push(metricNode);return metricNode;},
  field:node,input:node,confirmPassword:node,select:(name,values,value)=>({...node('select',{name}),value,options:values.map(([,textContent])=>({textContent}))}),
  settingForm(_ctx,form){const formNode={...node('form'),form};forms.push(formNode);return formNode;},
  challengeFor(_ctx,purpose){challenges.push(purpose);return {element:node('otp'),take:()=> 'fixture-grant',clear(){}};},
  panel:node,action:node,
  async request(_ctx,path){
   reads.push(path);
   if(path==='/api/lock/status')return {role:'edit',hasPassword:true,hasViewPassword:true,hasBoundPhone:true,boundPhone:writes.length?updated.masked:previous.masked,...(writes.length?statusAfter:{})};
   return writes.length?{...updated,...readback}:{...previous,...initial};
  },
  async mutation(_ctx,path,body){writes.push({path,body});return {...updated,...receipt};}
 });
 await security({role,readOnlyPreview,state:{feishuSecReady:true}});
 return {reads,writes,forms,challenges,masked:nodes.find(n=>n.children[0]==='找回标识'),
  save:()=>forms.find(n=>n.form.title==='找回手机号').form.save(new Map([['action','bind'],['phone','15500000002'],['password','fixture-password']]))};
}
test('security preview exposes only a masked status to the editor and no private reads to the viewer',async()=>{
 const editor=await securityFixture({readOnlyPreview:true});
 assert.equal(editor.masked.strong.textContent,'155******01');
 assert.deepEqual(editor.reads,['/api/lock/status','/api/lock/phone']);
 assert.equal(editor.forms.length,0);assert.deepEqual(editor.challenges,[]);assert.deepEqual(editor.writes,[]);
 assert.equal(editor.masked.props['data-recovery-phone-status'],'true');
 const viewer=await securityFixture({readOnlyPreview:true,role:'view'});
 assert.deepEqual(viewer.reads,[]);assert.deepEqual(viewer.writes,[]);
});
test('security binding reports success only for matching masked receipts with explicit unverified ownership',async()=>{
 const valid=await securityFixture();
 assert.equal(await valid.save(),'已读回脱敏找回标识。');
 assert.equal(valid.writes[0].path,'/api/lock/bind-phone');
 assert.equal(valid.writes[0].body.otpToken,'fixture-grant');
 assert.equal(valid.reads.at(-1),'/api/lock/phone');
 assert.equal(valid.masked.strong.textContent,'155******02');
 for(const scenario of [{receipt:{ownershipVerified:true}},{readback:{ownershipVerified:undefined}},
   {statusAfter:{role:'view'}},{statusAfter:{boundPhone:'155******01'}},{receipt:{bound:false}},{readback:{masked:'155******03'}}]){
  const invalid=await securityFixture(scenario);
  await assert.rejects(invalid.save(),/读回不一致/);
  assert.equal(invalid.masked.strong.textContent,'155******01');
  assert.equal(invalid.writes.length,1);
 }
 const invalid=await securityFixture({initial:{ownershipVerified:true}});
 assert.equal(invalid.masked.strong.textContent,'找回标识待核对');
 assert.ok(!invalid.forms.some(n=>n.form.title==='找回手机号'));
 assert.equal(valid.forms.find(n=>n.form.title==='找回手机号').props.id,'recoveryPhoneForm');
});


// Exercise actual channelCard source with a deterministic minimal DOM boundary.
async function channelCardFixture(kind='private',initialReceipt='previous receipt'){
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/nova/operations.js',import.meta.url),'utf8');
 const start=source.indexOf('function channelCard('),end=source.indexOf('function channels(',start);
 assert.ok(start>=0&&end>start);
 let busy=false,editable=true;const signal={aborted:false},reads=[],writes=[],notifications=[];
 const node=(tag,props={},...children)=>{
  const listeners=new Map(),attrs=new Map();
  return {tag,props,children,isConnected:true,disabled:false,value:'',textContent:'',
   addEventListener(type,fn){const list=listeners.get(type)||[];list.push(fn);listeners.set(type,list);},
   dispatchEvent(event){for(const fn of listeners.get(event.type)||[])fn(event);},
   querySelector(){return busy?{}:null;},replaceChildren(...next){this.children=next;},
   setAttribute(key,value){attrs.set(key,value);},removeAttribute(key){attrs.delete(key);},getAttribute(key){return attrs.get(key)??null;}
  };
 };
 const d=(list)=>{const value=deferred();list.push(value);return value.promise;};
 const snapshot=(revision=1,pending=true)=>({ok:true,revision,public:{configured:true,masked:'public-'+revision},private:{configured:true,masked:'private-'+revision},pending:pending?{ticket:'synthetic',masked:'candidate',expiresAt:1}:null});
 const receipts=new Map(initialReceipt?[[kind,initialReceipt]]:[]);
 const ctx={signal,notify:(message,type)=>notifications.push([message,type])};
 const mount=runInNewContext(source.slice(start,end)+String.fromCharCode(10)+'channelCard',{
  editor:()=>editable,el:node,notice:text=>({...node('notice'),textContent:text}),select:()=>node('select'),input:()=>node('input'),
  field:()=>node('field'),confirmPassword:()=>node('password'),challengeFor:()=>({element:node('otp'),take(){},clear(){}}),
  date:String,settingForm:(_ctx,options)=>({...node('form'),options}),action:(label,run)=>({...node('button'),label,run}),
  request:()=>d(reads),mutation:()=>d(writes),Event
 });
 const card=mount(ctx,kind,snapshot(),receipts);
 const reload=()=>card.children.find(child=>child.label==='放弃草稿并重新读取');
 const confirm=()=>card.children.find(child=>child.options?.title==='确认新的私密接收通道').options.save(new Map([['candidateCode','111111']]));
 const rejectWrongCode=()=>writes.at(-1).reject(Object.assign(Error('候选通道确认码错误。'),{body:{ok:false,code:'FEISHU_CONFIRMATION_FAILED'}}));
 return {card,reads,writes,notifications,receipts,signal,snapshot,reload,confirm,rejectWrongCode,block:value=>{busy=value;},revoke:()=>{editable=false;},event:type=>card.dispatchEvent(new Event(type)),state:()=>card.children[0].textContent};
}
test('manual channel reload clears the prior receipt only after a current successful readback',async()=>{
 const f=await channelCardFixture(),a=f.reload().run();assert.equal(f.card.getAttribute('data-setting-read'),'true');
 f.reads[0].resolve(f.snapshot(2));await a;assert.ok(f.state().includes('private-2'));assert.equal(f.receipts.has('private'),false);assert.equal(f.card.getAttribute('data-setting-read'),null);
});
test('manual channel reload coalesces repeated clicks',async()=>{
 const f=await channelCardFixture(),a=f.reload().run();await f.reload().run();assert.equal(f.reads.length,1);assert.equal(f.reload().disabled,true);
 f.reads[0].resolve(f.snapshot(2));await a;assert.equal(f.reload().disabled,false);
});
test('manual channel reload cannot start while a form action or confirmation is active',async()=>{
 const f=await channelCardFixture();f.block(true);await f.reload().run();assert.equal(f.reads.length,0);assert.equal(f.receipts.get('private'),'previous receipt');
});
for(const event of ['input','change','submit','reset','fayo-settings-receipt','fayo-settings-unlocked'])test('manual channel reload cannot erase newer '+event,async()=>{
 const f=await channelCardFixture(),a=f.reload().run();f.event(event);f.reads[0].resolve(f.snapshot(2));await a;
 assert.ok(f.state().includes('private-1'));assert.equal(f.receipts.get('private'),'previous receipt');assert.ok(f.notifications.length);assert.equal(f.card.getAttribute('data-setting-read'),null);
});
test('manual channel reload cannot replace a form locked during readback',async()=>{
 const f=await channelCardFixture(),a=f.reload().run();f.block(true);f.reads[0].resolve(f.snapshot(2));await a;assert.ok(f.state().includes('private-1'));assert.equal(f.receipts.get('private'),'previous receipt');
});
test('failed manual channel readback leaves the prior view and explicit receipt intact',async()=>{
 const f=await channelCardFixture(),a=f.reload().run();f.reads[0].reject(Error('offline'));await a;
 assert.ok(f.state().includes('private-1'));assert.equal(f.receipts.get('private'),'previous receipt');assert.equal(f.notifications.length,1);assert.equal(f.card.getAttribute('data-setting-read'),null);
});
for(const cause of ['abort','detach','revoke'])test('manual channel readback is ignored after '+cause,async()=>{
 const f=await channelCardFixture(),a=f.reload().run();
 if(cause==='abort')f.signal.aborted=true;else if(cause==='detach')f.card.isConnected=false;else f.revoke();
 f.reads[0].resolve(f.snapshot(2));await a;assert.ok(f.state().includes('private-1'));assert.equal(f.receipts.get('private'),'previous receipt');assert.equal(f.notifications.length,0);
});
test('wrong candidate code retains a separate receipt if follow-up read fails',async()=>{
 const f=await channelCardFixture(),a=f.confirm().catch(error=>error);f.rejectWrongCode();await turn();assert.equal(f.reads.length,1);
 f.reads[0].reject(Error('offline'));assert.equal((await a).message,'候选通道确认码错误。');assert.equal(f.receipts.get('private'),'候选通道确认码错误。');assert.ok(f.state().includes('private-1'));assert.ok(f.notifications.length);
});
test('wrong candidate code readback after card removal cannot replace the prior visible state',async()=>{
 const f=await channelCardFixture(),a=f.confirm().catch(error=>error);f.rejectWrongCode();await turn();f.card.isConnected=false;f.reads[0].resolve(f.snapshot(2));await a;assert.ok(f.state().includes('private-1'));
});
test('wrong candidate code with successful readback retains the explicit rejection',async()=>{
 const f=await channelCardFixture(),a=f.confirm().catch(error=>error);f.rejectWrongCode();await turn();f.reads[0].resolve(f.snapshot(2));await a;assert.ok(f.state().includes('private-2'));assert.equal(f.receipts.get('private'),'候选通道确认码错误。');assert.equal(f.receipts.has('public'),false);
});
test('a manual channel reload releases its local lock after a malformed reply',async()=>{
 const f=await channelCardFixture(),a=f.reload().run();f.reads[0].resolve({ok:true});await a;assert.equal(f.card.getAttribute('data-setting-read'),null);assert.ok(f.state().includes('private-1'));assert.equal(f.receipts.get('private'),'previous receipt');
});
test('a detached channel does not start manual reload',async()=>{
 const f=await channelCardFixture();f.card.isConnected=false;await f.reload().run();assert.equal(f.reads.length,0);
});
test('newly authorized public channel readback does not discard a private action receipt',async()=>{
 const f=await channelCardFixture('public');f.receipts.set('private','private receipt');const a=f.reload().run();f.reads[0].resolve(f.snapshot(2));await a;assert.ok(f.state().includes('public-2'));assert.equal(f.receipts.get('private'),'private receipt');assert.equal(f.receipts.has('public'),false);
});

test('first stream resync shares initial authority read, later events remain independent',async()=>{
 const controller=new AbortController(),c=clock(),reads=[];
 let event;
 const done=initialSnapshot({...c,signal:controller.signal,subscribe:fn=>{event=fn;},read:full=>{reads.push(full);return true;}});
 assert.deepEqual(reads,[]);
 assert.equal(event('resync'),true);
 assert.equal(await done,true);
 assert.equal(event('resync'),false);
 assert.equal(event('evidence-revoked'),false);
 c.advance(500);
 assert.deepEqual(reads,[true]);
 assert.equal(c.timers.size,0);
});
test('offline or slow stream does not prevent startup and a closed session cannot read',async()=>{
 for(const scenario of ['offline','timeout','abort']){
  const controller=new AbortController(),c=clock(),reads=[];
  let event;
  const done=initialSnapshot({...c,signal:controller.signal,online:scenario!=='offline',
   subscribe:fn=>{event=fn;},read:full=>{reads.push(full);return true;}});
  if(scenario==='abort')controller.abort();
  assert.deepEqual(reads,scenario==='offline'?[false]:[]);
  c.advance(250);
  assert.equal(await done,scenario!=='abort');
  assert.equal(event('resync'),false);
  assert.deepEqual(reads,scenario==='abort'?[]:[false]);
  assert.equal(c.timers.size,0);
 }
});

test('late fast replies cannot replace newer sampler rounds or full reads',async()=>{
 for(const [servedAt,checkedAt] of [[999,999],[1003,998],[1003,1004],[1003,999.5]]){
  const f=fastFixture();
  const prior={servedAt:1001,fastStockMoves:{checkedAt:999}};
  f.s.fastFrame=prior;f.s.state.now=1002;f.s.state.fastStockMoves={checkedAt:1000};
  const pending=f.api.refreshAutomatically();
  f.work.resolve({schemaVersion:1,servedAt,fastStockMoves:{checkedAt}});
  await pending;
  assert.equal(f.s.fastFrame,prior);
  assert.equal(f.notified.length,0);
  assert.deepEqual(f.reads,['full']);
 }
});
