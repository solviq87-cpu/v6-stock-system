'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const load=()=>import('data:text/javascript;base64,'+fs.readFileSync(path.resolve(__dirname,'../public/nova/client.js')).toString('base64'));
const quoteAt=Date.parse('2026-11-13T07:00:00Z');
const oldState=()=>({trading:false,isSnapshot:true,snapshotDay:'20261113',news:{items:[{title:'旧公告'}]},dashboard:{rows:[{code:'600101',price:12.3,quoteAt,quoteSource:'fixture-friday'}],indices:[{code:'1.000001',price:3210,quoteAt}],counts:{candidates:1},mood:{label:'周五观察'}},pool:[{code:'600101',price:12.3,quoteAt}],sectors:[{name:'真实已存板块'}]});

test('weekend display retention preserves original quotes while keeping current news and does not mutate either response',async()=>{
 const {retainMarket}=await load(),previous=oldState();
 const incoming={trading:false,isSnapshot:true,snapshotDay:'20261113',dashboard:previous.dashboard,pool:previous.pool,sectors:previous.sectors,news:{items:[{title:'周末新公告'}]}};
 const beforePrevious=JSON.stringify(previous),beforeIncoming=JSON.stringify(incoming);
 const recovered=retainMarket(previous,incoming);
 assert.equal(recovered.dashboard.rows[0].quoteAt,quoteAt,'Sunday refresh must not replace original Friday quote time');
 assert.equal(recovered.dashboard.rows[0].quoteSource,'fixture-friday');
 assert.equal(recovered.dashboard.rows[0].price,12.3);
 assert.equal(recovered.dashboard.indices[0].quoteAt,quoteAt);
 assert.deepEqual(recovered.news.items,[{title:'周末新公告'}],'news continues to update independently');
 assert.equal(JSON.stringify(previous),beforePrevious);
 assert.equal(JSON.stringify(incoming),beforeIncoming);
});

test('an explicitly live weekday response is not silently replaced with a prior Friday pool',async()=>{
 const {retainMarket}=await load(),incoming={trading:true,isSnapshot:false,dashboard:{rows:[],indices:[]},pool:[]};
 const current=retainMarket(oldState(),incoming);
 assert.deepEqual(current.dashboard.rows,[]);
 assert.deepEqual(current.pool,[]);
});

test('server market fields keep their original dates while an explicit new empty scope stays empty',async()=>{
 const {retainMarket}=await load(),previous={...oldState(),snapshotFieldDays:{pool:'20261112',sectors:'20261113'}};
 const incoming={trading:false,isSnapshot:true,snapshotDay:'20261115',pool:previous.pool,sectors:previous.sectors,snapshotFieldDays:{pool:'20261112',sectors:'20261113',dashboard:'20261113'}};
 const result=retainMarket(previous,incoming);
 assert.equal(result.snapshotFieldDays.pool,'20261112');assert.equal(result.snapshotFieldDays.sectors,'20261113');assert.equal(result.snapshotFieldDays.dashboard,'20261113');
 assert.equal(incoming.snapshotFieldDays.pool,'20261112','caller metadata is immutable');
 const fresh=retainMarket(previous,{...incoming,pool:[{code:'600102'}],snapshotFieldDays:{pool:'20261115'}});
 assert.equal(fresh.snapshotFieldDays.pool,'20261115');
 const unknown=retainMarket({pool:[{code:'600101'}]},{trading:false,pool:[],snapshotDay:'20261115'});
 assert.deepEqual(unknown.pool,[]);assert.equal(unknown.snapshotFieldDays,undefined,'the browser cannot fabricate source metadata');
});

test('retention never fabricates a Friday history when no actual prior snapshot exists',async()=>{
 const {retainMarket}=await load(),incoming={trading:false,isSnapshot:true,dashboard:{rows:[],indices:[]},pool:[]};
 assert.deepEqual(retainMarket(null,incoming),incoming);
 assert.throws(()=>retainMarket(oldState(),null),/状态/);
});

test('revoked authorization aborts concurrent requests and late private responses cannot return to the caller',async()=>{
 const {createClient}=await load(),originalLocation=global.location,originalFetch=global.fetch;
 global.location={origin:'http://fayo.test'};
 let release,aborted=false,denials=0;
 global.fetch=(url,options)=>{
  const pathname=new URL(url).pathname;
  if(pathname==='/api/slow')return new Promise(resolve=>{
   options.signal.addEventListener('abort',()=>{aborted=true;},{once:true});
   release=()=>resolve({ok:true,status:200,json:async()=>({ok:true,private:'must-not-return'})});
  });
  assert.equal(options.headers.Authorization,'Bearer fixture-token');
  assert.equal(options.headers['X-QD-Token'],'fixture-token');
  assert.equal(options.cache,'no-store');
  return Promise.resolve({ok:true,status:200,json:async()=>({locked:true,needAuth:true,error:'revoked'})});
 };
 try{
  const client=createClient({onUnauthorized:()=>denials++,getToken:()=> 'fixture-token'});
  const delayed=client.api('/api/slow');
  await assert.rejects(client.api('/api/state'),/revoked/);
  assert.equal(denials,1);
  assert.equal(aborted,true);
  release();
  await assert.rejects(delayed,error=>error.name==='AbortError');
 }finally{global.location=originalLocation;global.fetch=originalFetch;}
});

test('the new transport refuses external services and URL credentials before making any request',async()=>{
 const {createClient}=await load(),originalLocation=global.location,originalFetch=global.fetch;
 global.location={origin:'http://fayo.test'};
 let calls=0;global.fetch=async()=>{calls++;throw Error('must not fetch');};
 try{
  const client=createClient({getToken:()=> 'fixture-token'});
  await assert.rejects(client.api('https://example.invalid/api/state'),/当前服务/);
  await assert.rejects(client.api('/api/state?token=private'),/凭据/);
  assert.equal(calls,0);
 }finally{global.location=originalLocation;global.fetch=originalFetch;}
});
test('the native client mirrors one bounded session to both headers and cannot reuse caller-supplied credentials',async()=>{
 const {createClient}=await load(),originalLocation=global.location,originalFetch=global.fetch;
 global.location={origin:'http://fayo.test'};
 const calls=[];
 global.fetch=async(url,options)=>{calls.push({url,options});return {ok:true,status:200,json:async()=>({ok:true})};};
 try{
  const client=createClient({getToken:()=> 'fixture-current-session'});
  await client.api('/api/state',{headers:{authorization:'Bearer stale-fixture', 'x-QD-token':'stale-fixture','X-Request-Id':'fixture-request'}});
  assert.equal(calls[0].url.origin,'http://fayo.test');
  assert.equal(calls[0].options.credentials,'same-origin');
  assert.equal(calls[0].options.redirect,'error');
  assert.equal(calls[0].options.headers.Authorization,'Bearer fixture-current-session');
  assert.equal(calls[0].options.headers['X-QD-Token'],'fixture-current-session');
  assert.equal(calls[0].options.headers['X-Request-Id'],'fixture-request');
  assert.equal(Object.keys(calls[0].options.headers).filter(key=>/^(authorization|x-qd-token)$/i.test(key)).length,2);
  await createClient({getToken:()=>''}).api('/api/lock/status',{headers:{Authorization:'Bearer stale-fixture','x-qd-token':'stale-fixture'}});
  assert.equal(Object.keys(calls[1].options.headers).some(key=>/^(authorization|x-qd-token)$/i.test(key)),false);
  let denials=0;
  for(const token of ['short','x'.repeat(257),'has whitespace',{}]){
   await assert.rejects(createClient({getToken:()=>token,onUnauthorized:()=>denials++}).api('/api/state'),/授权格式/);
  }
  assert.equal(denials,4);assert.equal(calls.length,2,'invalid credentials never reach fetch');
 }finally{global.location=originalLocation;global.fetch=originalFetch;}
});

test('retained Friday cards keep their matching counts rather than presenting a false zero pool',async()=>{
 const {retainMarket}=await load();
 const result=retainMarket(oldState(),{trading:false,isSnapshot:true,snapshotDay:'20261113',dashboard:{...oldState().dashboard,snapshotRetained:true}});
 assert.equal(result.dashboard.rows.length,1);
 assert.equal(result.dashboard.counts.candidates,1);
 assert.equal(result.dashboard.snapshotRetained,true);
});

test('server-owned closed-session relay and movement data preserves each original result and its own source day atomically',async()=>{
 const {retainMarket}=await load();
 const previous={...oldState(),role:'edit',yierList:[{code:'600101',price:12.3,quoteAt}],yierAsOf:'20261112',lianbanList:[{code:'600102',price:20,quoteAt}],lianbanAsOf:'20261113',abMove:{items:[{code:'600103',gain:19,status:'near',quoteAt}],count:1,total:1,asOf:quoteAt},snapshotFieldDays:{abMove:'20261113'}};
 const incoming={trading:false,isSnapshot:true,role:'edit',snapshotDay:'20261115',snapshotFieldDays:{yierList:previous.yierAsOf,lianbanList:previous.lianbanAsOf,abMove:'20261113'},yier:null,lianban:null,yierList:previous.yierList,yierAsOf:previous.yierAsOf,lianbanList:previous.lianbanList,lianbanAsOf:previous.lianbanAsOf,abMove:previous.abMove,news:{items:[{title:'周日公告'}]}};
 const beforePrevious=JSON.stringify(previous),beforeIncoming=JSON.stringify(incoming),result=retainMarket(previous,incoming);
 assert.deepEqual(result.yierList,previous.yierList);assert.equal(result.yierAsOf,'20261112');assert.equal(result.snapshotFieldDays.yierList,'20261112');
 assert.deepEqual(result.lianbanList,previous.lianbanList);assert.equal(result.lianbanAsOf,'20261113');assert.equal(result.snapshotFieldDays.lianbanList,'20261113');
 assert.deepEqual(result.abMove,previous.abMove,'count, metadata and rows belong to the same retained run');assert.equal(result.snapshotFieldDays.abMove,'20261113');
 assert.deepEqual(result.news,incoming.news);assert.equal(JSON.stringify(previous),beforePrevious);assert.equal(JSON.stringify(incoming),beforeIncoming);
 const newer={...incoming,yierList:[{code:'600104'}],yierAsOf:'20261113',lianbanList:[{code:'600105'}],lianbanAsOf:'20261113',abMove:{items:[{code:'600106'}],count:1}};
 const read=retainMarket(previous,newer);assert.deepEqual(read.yierList,newer.yierList);assert.equal(read.yierAsOf,newer.yierAsOf);assert.deepEqual(read.abMove,newer.abMove);
 const live=retainMarket(previous,{...incoming,trading:true,isSnapshot:false,yierList:[],lianbanList:[]});assert.deepEqual(live.yierList,[]);assert.deepEqual(live.lianbanList,[]);assert.deepEqual(live.abMove,incoming.abMove);
});

test('closed-session retention never resurrects private relay rows after explicit viewer or hidden projections',async()=>{
 const {retainMarket}=await load(),previous={...oldState(),yierList:[{code:'600101'}],yierAsOf:'20261113',lianbanList:[{code:'600102'}],lianbanAsOf:'20261113'};
 for(const projection of [{role:'view'},{readOnly:true},{yier:{hidden:true}},{lianban:{hidden:true}},{paper:{hidden:true}}]){
  const incoming={trading:false,isSnapshot:true,yierList:[],lianbanList:[],yierAsOf:'',lianbanAsOf:'',...projection};
  const result=retainMarket(previous,incoming);assert.deepEqual(result.yierList,[],JSON.stringify(projection));assert.deepEqual(result.lianbanList,[],JSON.stringify(projection));assert.equal(result.yierAsOf,'');assert.equal(result.lianbanAsOf,'');
 }
 assert.deepEqual(retainMarket(null,{trading:false,yierList:[],lianbanList:[]}).yierList,[],'no browser history is fabricated');
});

test('a semantic read-only denial does not revoke an otherwise valid reader session',async()=>{
 const {createClient}=await load(),originalLocation=global.location,originalFetch=global.fetch;
 global.location={origin:'http://fayo.test'};
 let denials=0;
 global.fetch=async url=>new URL(url).pathname==='/api/private-tool'
  ?{ok:false,status:403,json:async()=>({ok:false,readOnly:true,locked:true,error:'需要编辑权限'})}
  :{ok:true,status:200,json:async()=>({ok:true,rows:[{code:'600101'}]})};
 try{
  const client=createClient({onUnauthorized:()=>denials++,getToken:()=> 'fixture-reader'});
  await assert.rejects(client.api('/api/private-tool'),/编辑权限/);
  assert.equal(denials,0,'permission denial is distinct from session revocation');
  assert.equal((await client.api('/api/state')).rows[0].code,'600101');
 }finally{global.location=originalLocation;global.fetch=originalFetch;}
});
test('readonly review rows and metadata remain one server-owned pair across closed-session failures and new dates',async()=>{
 const {retainMarket}=await load(),previous={...oldState(),role:'edit',ztReviewPool:[{code:'600101',tradeDate:'2026-11-13'}],ztReviewPoolMeta:{tradeDate:'2026-11-13',status:'ready'}};
 const retained={trading:false,ztReviewPool:previous.ztReviewPool,ztReviewPoolMeta:{...previous.ztReviewPoolMeta,status:'retained',lastAttempt:{requestedDate:'2026-11-16'}}};
 assert.deepEqual(retainMarket(previous,retained).ztReviewPoolMeta,retained.ztReviewPoolMeta);
 const empty={trading:false,ztReviewPool:[],ztReviewPoolMeta:{tradeDate:'2026-11-16',status:'unavailable'}};
 const result=retainMarket(previous,empty);assert.deepEqual(result.ztReviewPool,[]);assert.equal(result.ztReviewPoolMeta.tradeDate,'2026-11-16','never attach old rows to fresh metadata');
 for(const partial of [{ztReviewPool:[]},{ztReviewPoolMeta:{tradeDate:'2026-11-16'}},{}]){const response={trading:false,...partial},next=retainMarket(previous,response);assert.equal(next.ztReviewPool,response.ztReviewPool);assert.equal(next.ztReviewPoolMeta,response.ztReviewPoolMeta,'missing server pair fields are not independently restored');}
});
test('closed snapshots never restore previous identity data after auth failure or explicit role change',async()=>{
 const {retainMarket}=await load(),previous={...oldState(),role:'edit',ztReviewPool:[{code:'600101'}],ztReviewPoolMeta:{tradeDate:'2026-11-13'}};
 for(const denial of [{needAuth:true},{locked:true},{invalid:true},{ok:false},{role:'view'}]){const response={trading:false,...denial},result=retainMarket(previous,response);assert.equal(result.ztReviewPool,undefined);assert.equal(result.ztReviewPoolMeta,undefined);assert.equal(result.pool,undefined,'no prior snapshot is resurrected after identity denial/change');}
});

test('logout and credential rotation in another tab invalidate reads without clearing the new identity',async t=>{
 const {createClient}=await load();
 const values=new Map([['qd_device','original-session']]);
 const store={getItem:key=>values.get(key)||null};
 const events=new EventTarget();
 let cleared=0,reloaded=0,deliver;
 t.mock.method(globalThis,'fetch',()=>new Promise(resolve=>{deliver=resolve;}));
 const originals=['window','localStorage','location'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
 t.after(()=>{for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}});
 const location={origin:'http://localhost',reload:()=>reloaded++};
 Object.defineProperties(globalThis,{
  window:{value:Object.assign(events,{localStorage:store,location}),configurable:true},
  localStorage:{value:store,configurable:true},location:{value:location,configurable:true}
 });
 const client=createClient({onUnauthorized:()=>cleared++});
 const slow=client.api('/api/state');
 const notify=(key,storageArea=store)=>events.dispatchEvent(Object.assign(new Event('storage'),{key,storageArea}));
 notify('fayo.device');notify('qd_device',{});notify('qd_token');
 assert.equal(reloaded,0);
 values.set('qd_device','replacement-session');
 notify('qd_device');
 assert.equal(reloaded,1);assert.equal(cleared,0);
 deliver({ok:true,status:200,json:async()=>({private:'earlier identity'})});
 await assert.rejects(slow,{name:'AbortError'});
 assert.equal(store.getItem('qd_device'),'replacement-session');
 values.clear();notify(null);
 assert.equal(cleared,1);
});


test('versioned authority envelope rejects unsupported version, malformed clock and private viewer projection',async()=>{
 const {assertAuthoritySnapshot}=await load();
 const good={snapshotSchemaVersion:1,sessionRole:'edit',authenticated:true,dashboard:{rows:[]},marketClock:{day:'2026-12-01',trading:false}};
 assert.equal(assertAuthoritySnapshot(good),good);
 for(const patch of [{snapshotSchemaVersion:2},{authenticated:false},{authenticated:undefined},{sessionRole:'view'},{sessionRole:'unknown'},{dashboard:null},{marketClock:{day:'2026-02-30',trading:false}},{marketClock:{day:'2026-12-01',trading:null}},{sessionRole:'view',systemReadiness:{}}])
  assert.throws(()=>assertAuthoritySnapshot({...good,...patch}),/状态/);
 assert.throws(()=>assertAuthoritySnapshot({}),/状态/);
 assert.doesNotThrow(()=>assertAuthoritySnapshot({dashboard:{rows:[]}}),'legacy nonempty payload remains readable');
});
test('permission projection changes cannot revive previous private state',async()=>{
 const {retainMarket}=await load();
 const previous={...oldState(),sessionRole:'edit',yierList:[{code:'600101'}]};
 const denied={sessionRole:'view',trading:false,dashboard:{rows:[]}};
 assert.equal(retainMarket(previous,denied),denied);
 const older={...previous,sessionRole:'view',dashboard:{...previous.dashboard,pushes:{private:'old'}}};
 const next=retainMarket(older,denied);
 assert.equal(next.dashboard.pushes,undefined);
 assert.equal(next.yierList,undefined);
 assert.deepEqual(next.dashboard.rows,[],'a permission-projected empty result remains authoritative');
 assert.equal(previous.dashboard.rows[0].quoteAt,quoteAt,'source history is not mutated');
});

test('rapid archive switches preserve busy backoff without holding prices, exports, writes or abandoned reads',async()=>{
 const {createWorkspaceReader}=await load();
 const busy=Object.assign(Error('busy'),{status:503,body:{code:'WORKSPACE_BUSY'}});
 const calls=[],controller=new AbortController(),later=new AbortController();
 const read=createWorkspaceReader(async path=>{calls.push(path);if(calls.length===1)throw busy;return path;});
 const url='/api/research/workspace';
 await assert.rejects(read(url,{retryWorkspaceBusy:false},controller.signal),e=>e===busy);
 const pending=read(url,{},later.signal);
 assert.equal(await read('/api/state',{},controller.signal),'/api/state');
 later.abort();await assert.rejects(pending,{name:'AbortError'});
 assert.deepEqual(calls,[url,'/api/state']);
 for(const [path,opts] of [[url+'?export=1',{}],[url,{method:'POST'}],[url,{body:'{}'}]]){
  let n=0;
  const deny=createWorkspaceReader(async()=>{n++;throw busy;});
  await assert.rejects(deny(path,opts,controller.signal),e=>e===busy);
  assert.equal(n,1);
 }
});

test('workspace adapter retries only explicit congestion, never a denied, malformed or failed read',async()=>{
 const {createWorkspaceReader}=await load();
 const signal=new AbortController().signal;
 for(const [status,code] of [[403,'WORKSPACE_BUSY'],[503,'ARCHIVE_UNAVAILABLE'],[422,'WORKSPACE_BUSY'],[500,undefined]]){
  let attempts=0;
  const failure=Object.assign(Error('not retryable'),{status,body:{code}});
  const read=createWorkspaceReader(async()=>{attempts++;throw failure;});
  await assert.rejects(read('/api/research/workspace',{},signal),e=>e===failure);
  assert.equal(attempts,1);
 }
 let attempts=0;
 const retry=createWorkspaceReader(async()=>{
  if(!attempts++)throw Object.assign(Error('occupied'),{status:422,body:{code:'WORKSPACE_BUSY'}});
  return {ok:true};
 });
 assert.equal((await retry('/api/research/stock-observations',{},signal)).ok,true);
 assert.equal(attempts,2);
});

test('manual sample tab retries refused reads only, never journal submissions',async()=>{
 const {createWorkspaceReader}=await load();
 const url='/api/research/manual-loop',signal=new AbortController().signal;
 for(const method of ['GET','POST']){
  let attempts=0;
  const failure=Object.assign(Error('busy'),{status:503,body:{code:'WORKSPACE_BUSY'}});
  const read=createWorkspaceReader(async()=>{if(!attempts++)throw failure;return {ok:true};});
  if(method==='GET')assert.equal((await read(url,{method},signal)).ok,true);
  else await assert.rejects(read(url,{method,body:{action:'fill'}},signal),e=>e===failure);
  assert.equal(attempts,method==='GET'?2:1);
 }
});

test('local session rotation before the storage event cancels a stale write before dispatch',async t=>{
 const {createClient}=await load();
 let current='session-one',switches=0;
 const store={getItem:key=>key==='qd_device'?current:null};
 const events=new EventTarget();
 const originals=['window','localStorage','location'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
 t.after(()=>{for(const [key,d] of originals){if(d)Object.defineProperty(globalThis,key,d);else delete globalThis[key];}});
 Object.defineProperties(globalThis,{
  window:{value:Object.assign(events,{localStorage:store}),configurable:true},
  localStorage:{value:store,configurable:true},location:{value:{origin:'http://localhost'},configurable:true}
 });
 const dispatch=t.mock.method(globalThis,'fetch',async()=>({status:200,ok:true,json:async()=>({ok:true})}));
 const client=createClient({onReplacement:()=>{switches++;client.bindSession();}});
 current='session-two';
 await assert.rejects(client.api('/api/research/workspace',{method:'POST',body:{}}),{name:'AbortError'});
 assert.equal(dispatch.mock.callCount(),0);assert.equal(switches,1);
 events.dispatchEvent(Object.assign(new Event('storage'),{key:'qd_device',storageArea:store}));
 await client.api('/api/lock/status');
 assert.equal(switches,1);assert.equal(dispatch.mock.callCount(),1);
 current='session-three';
 events.dispatchEvent(new Event('pageshow'));
 assert.equal(switches,2);
});
