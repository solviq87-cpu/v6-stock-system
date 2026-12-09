'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createStockPoolFixture}=require('./helpers/stock-observation-pool-fixture.cjs');

test('L23 original no-push strategy-card publication reaches the private observation queue through HTTP',{timeout:30000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'stock-pool-publication-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const f=await createStockPoolFixture(root);t.after(()=>f.close());
 const now=Date.now(),tradeDate=new Date(now+28800000).toISOString().slice(0,10);
 const row={code:'600000',name:'隔离发布观察',price:10.4,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now,
  researchEvidence:{tradeDate,source:'tencent',receivedAt:now}};
 const before=await f.request('/api/research/stock-observation-status');assert.equal(before.status,200);assert.equal(before.body.queue.counts.total,0);
 const publication=await f.request('/__isolated-stock-pool-publication','POST',{tradeDate,rows:[row]});
 assert.equal(publication.status,200);assert.equal(publication.body.changed,1);assert.equal(publication.body.rows[0].code,row.code);
 const after=await f.request('/api/research/stock-observation-status');assert.equal(after.status,200);
 t.diagnostic(JSON.stringify({originalProducer:'refreshStrategyCards',published:publication.body.rows.length,queueBefore:before.body.queue.counts.total,
  queueAfter:after.body.queue.counts.total,pushInvoked:false,transport:'isolated-supplier-row',production:false}));
 assert.equal(after.body.queue.counts.total,1,'a published original pool must not depend on attempting a message');
});

test('L23 repeated and cross-pool HTTP publications reuse one original-day task without editing user picks',{timeout:30000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'stock-pool-repeat-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const f=await createStockPoolFixture(root);t.after(()=>f.close());
 const tradeDate='2026-11-30',rows=[{code:'600000',name:'原日观察',price:10.4}];
 const watch=await f.request('/api/fast-stock-moves/watch');assert.equal(watch.body.ok,true);
 const control=async pool=>{
  const result=await f.request('/__isolated-stock-pool-publication','POST',{tradeDate,rows,pool});
  assert.equal(result.status,200);assert.equal(result.body.changed,1);assert.equal(result.body.watchUnchanged,true);
 };
 await control('yier');await control('yier');await control('lianban');
 const after=await f.request('/api/research/stock-observation-status');assert.equal(after.body.queue.counts.total,1);
 const records=fs.readdirSync(path.join(root,'queue','intents')).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(fs.readFileSync(path.join(root,'queue','intents',n))));
 assert.equal(records.length,1);assert.equal(records[0].intent.trigger,'stock-pool-publication');
 assert.deepEqual(records[0].intent.publication,{pool:'yier',tradeDate});
 assert.equal(records[0].canNotify,false);assert.equal(records[0].canTrade,false);assert.equal(records[0].intent.messageHash,undefined);
 assert.deepEqual((await f.request('/api/fast-stock-moves/watch')).body,watch.body);
});

test('L23 viewer cannot publish a pool; disabled, replica and unknown-date publications keep the queue empty',{timeout:30000},async t=>{
 for(const mode of ['disabled','replica','unknown-date']){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'stock-pool-block-')),f=await createStockPoolFixture(root,{enabled:mode!=='disabled'});
  try{
   const input={tradeDate:mode==='unknown-date'?'':'2026-11-30',rows:[{code:'600000'}],...(mode==='replica'?{role:'replica'}:{})};
   const denied=await f.request('/__isolated-stock-pool-publication','POST',input,f.viewerToken);assert.equal(denied.body.ok,false);assert.match(denied.body.error,/权限|编辑|只读|观看|验证|访问/);
   const result=await f.request('/__isolated-stock-pool-publication','POST',input);assert.equal(result.status,200);assert.equal(result.body.changed,1);
   const status=await f.request('/api/research/stock-observation-status');assert.equal(status.status,200);assert.equal(status.body.queue.counts.total,0,mode);
   assert.equal(result.body.watchUnchanged,true);
  }finally{await f.close();fs.rmSync(root,{recursive:true,force:true});}
 }
});

const queue=require('../src/core/stock-observation-queue');
function nativePublisher(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'stock-pool-native-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=fs.readFileSync(require.resolve('../server'),'utf8'),begin=source.indexOf('async function queuePublishedStockObservations('),end=source.indexOf('\n}\n',begin)+2;
 assert.ok(begin>=0&&end>begin);
 const state={config:{pushRole:'primary'}},calls={start:0,wake:0},realRequire=require('node:module').createRequire(require.resolve('../server'));
 const ctx=require('node:vm').createContext({_stockPoolObservationIntake:null,_stockPoolPublicationContext:{getStore:()=>null},inManualPush:()=>false,S:state,process:{env:{V6_AUTO_STOCK_OBSERVATIONS:'1',V6_STOCK_OBSERVATION_QUEUE_DIR:root}},
  isReplica:()=>false,getStockObservationMonitor:()=>({start:()=>calls.start++,wake:()=>calls.wake++}),
  require:realRequire,path,__dirname:'/isolated-server',setImmediate,console:{error(){}}});
 const authBegin=source.indexOf('function stockPoolObservationAuthority('),authEnd=source.indexOf('\n}\n',authBegin)+2;
 require('node:vm').runInContext(source.slice(authBegin,authEnd)+'\n'+source.slice(begin,end),ctx);
 return {root,state,calls,publish:(...args)=>ctx.queuePublishedStockObservations(...args)};
}

test('L23 native publisher yields before private I/O, freezes symbols and deduplicates all four shared pools',async t=>{
 const f=nativePublisher(t),rows=[{code:'600000'},{code:'600000'},{code:'nonsense'}];
 const run=f.publish('candidate-pool',rows,'20261130');
 assert.equal(fs.readdirSync(f.root).length,0,'publication must not wait for durable queue scanning');rows[0].code='600001';
 await run;
 for(const pool of ['trend-pool','yier','lianban'])await f.publish(pool,[{code:'600000'}],'2026-11-30');
 assert.equal(queue.readStockObservationQueue(f.root).counts.total,1);
 assert.equal(queue.readStockObservationQueue(f.root).pending[0].symbol,'600000');
 assert.equal(queue.readStockObservationQueue(f.root).pending[0].publication.tradeDate,'2026-11-30');
 await f.publish('yier',[{code:'600000'}],'2026-12-01');assert.equal(queue.readStockObservationQueue(f.root).counts.total,2);
 assert.equal(f.calls.start,5);assert.equal(f.calls.wake,5);
});

test('L23 native publication loses authority on demotion or role ABA before deferred intake',async t=>{
 for(const mode of ['replica','aba']){
  const f=nativePublisher(t),run=f.publish('yier',[{code:'600000'}],'2026-11-30');
  if(mode==='replica')f.state.config.pushRole='replica';
  else require('../src/research/shortline-notice-scheduler').revokeNoticeAuthority();
  await run;assert.equal(queue.readStockObservationQueue(f.root).counts.total,0);assert.equal(f.calls.start,0);
 }
});

test('L23 durable pool intents reject guessed/future dates and unknown publishers; original push intents stay distinct',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'stock-pool-contract-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const base={symbol:'600000',decisionAt:Date.parse('2026-12-01T10:00:00+08:00'),trigger:'stock-pool-publication',publication:{pool:'yier',tradeDate:'2026-11-30'}};
 for(const publication of [undefined,{pool:'whatever',tradeDate:'2026-11-30'},{pool:'yier',tradeDate:'2026-02-30'},
  {pool:'yier',tradeDate:'2026-12-02'},{pool:'yier',tradeDate:'2026-11-30',trusted:true}]){
  assert.throws(()=>queue.enqueueStockObservation(root,{...base,publication}),/校验/);
 }
 const original=queue.enqueueStockObservation(root,base);
 const later=queue.enqueueStockObservation(root,{...base,decisionAt:base.decisionAt+1000,publication:{pool:'trend-pool',tradeDate:'2026-11-30'}});
 assert.equal(later.id,original.id);assert.equal(later.reuseBasis,'security-source-day');
 const old=queue.enqueueStockObservation(root,{symbol:'600000',decisionAt:base.decisionAt,trigger:'push-attempt'});
 assert.notEqual(old.id,original.id);assert.equal(queue.readStockObservationQueue(root).counts.total,2);
 delete require.cache[require.resolve('../src/core/stock-observation-queue')];
 const restarted=require('../src/core/stock-observation-queue');assert.equal(restarted.enqueueStockObservation(root,base).id,original.id);
 const stored=JSON.parse(fs.readFileSync(path.join(root,'intents','000001.json')));stored.intent.publication.tradeDate='2026-11-29';
 fs.writeFileSync(path.join(root,'intents','000001.json'),JSON.stringify(stored));assert.throws(()=>restarted.readStockObservationQueue(root),/校验/);
});

test('L23 shared intake coalesces concurrent pools before disk scans and bounds pending work at the original 1000 intents',async()=>{
 let writes=0,yields=0,wakes=0;const errors=[];
 const intake=queue.createStockPoolObservationIntake('/isolated-intake',{enqueue:()=>{writes++;return {queued:true};},
  yieldControl:async()=>{yields++;},onError:reason=>errors.push(reason)});
 const intents=Array.from({length:1001},(_,i)=>({symbol:String(600000+i),decisionAt:Date.parse('2026-12-01T10:00:00+08:00'),
  trigger:'stock-pool-publication',publication:{pool:'candidate-pool',tradeDate:'2026-11-30'}}));
 const options={authorize:()=>true,onAccepted:()=>wakes++};
 const first=intake.enqueue(intents,options);
 const duplicate=intake.enqueue(intents.slice(0,1000).map(x=>({...x,publication:{...x.publication,pool:'trend-pool'}})),options);
 assert.equal(first.accepted,1000);assert.equal(first.rejected,1);assert.equal(duplicate.reused,1000);
 assert.deepEqual(intake.status(),{pending:1000,running:true,capacity:1000});assert.equal(writes,0);
 await Promise.all([first.completion,duplicate.completion]);
 assert.equal(writes,1000);assert.equal(yields,1000);assert.equal(wakes,1000);assert.deepEqual(errors,['POOL_PENDING_CAPACITY']);
 assert.deepEqual(intake.status(),{pending:0,running:false,capacity:1000});
});

test('L23 concurrent native publications use one durable intake and a storage capacity failure does not scan every pending row',async t=>{
 const f=nativePublisher(t),rows=Array.from({length:20},(_,i)=>({code:String(600000+i)}));
 await Promise.all(['candidate-pool','trend-pool','yier','lianban'].map(pool=>f.publish(pool,rows,'2026-11-30')));
 assert.equal(queue.readStockObservationQueue(f.root).counts.total,20);assert.equal(f.calls.start,1);
 let writes=0;const errors=[];
 const intake=queue.createStockPoolObservationIntake('/isolated-capacity',{enqueue:()=>{writes++;return {queued:false,reason:'QUEUE_CAPACITY'};},yieldControl:async()=>{},onError:reason=>errors.push(reason)});
 const batch=intake.enqueue(rows.map(row=>({symbol:row.code,decisionAt:Date.parse('2026-12-01T10:00:00+08:00'),trigger:'stock-pool-publication',publication:{pool:'yier',tradeDate:'2026-11-30'}})),{authorize:()=>true});
 await batch.completion;assert.equal(writes,1);assert.equal(intake.status().pending,0);assert.deepEqual(errors,['QUEUE_CAPACITY']);
});

test('L23 original monitor labels a retained pool day separately from the actual current capture time',async t=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'stock-pool-origin-'));t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const root=path.join(parent,'queue');
 const decisionAt=Date.now(),publication={pool:'yier',tradeDate:'2026-11-30'};
 queue.enqueueStockObservation(root,{symbol:'600000',decisionAt,trigger:'stock-pool-publication',publication});
 const modulePath=require.resolve('../src/core/stock-observation-monitor'),source=fs.readFileSync(modulePath,'utf8'),load=require('node:module').createRequire(modulePath);
 let seen,capturedAt,frozen;const mod={exports:{}};
 // The queue permits only intents/attempts under its private root. Keep the
 // actual research evidence archive as a separate sibling, as in production.
 const bundleRoot=path.join(parent,'bundle'),evidence=require('../src/core/research-evidence-bundle');
 require('node:vm').runInNewContext(source,{module:mod,setTimeout,clearTimeout,require:name=>name==='../server/stock-observation-job'?{
  runStockObservationJob:async payload=>{seen=payload;capturedAt=Date.now();
   // Only the external supplier/worker transport is substituted. The original
   // monitor origin must pass the actual downstream durable bundle contract.
   frozen=evidence.freezeResearchEvidenceBundle(bundleRoot,{symbol:payload.symbol,provider:'tencent',
    priceBasis:'unadjusted',decisionAt:capturedAt,observationHash:'a'.repeat(64),
    history:{provider:'tencent',observedAt:capturedAt},sourceRefs:[],trigger:JSON.parse(JSON.stringify(payload.origin))});
   return {ok:true,result:{status:'captured',
   stock:{symbol:'600000',provider:'tencent',source:'tencent',priceBasis:'unadjusted'},
   observation:{revision:1,observationHash:'a'.repeat(64)},history:{provider:'tencent',rawHash:'b'.repeat(64),observedAt:capturedAt}}};}
 }:load(name)});
 const monitor=mod.exports.createStockObservationMonitor({queueRoot:root});
 const result=await monitor.runOnce();assert.equal(result.processed,1);assert.equal(result.results[0].status,'completed');
 assert.equal(seen.trigger,'stock-pool-observation');assert.equal(seen.origin.kind,'stock-pool-publication');
 assert.deepEqual(seen.origin.publication,publication);assert.equal(seen.origin.publishedAt,decisionAt);assert.equal(seen.origin.pushDecisionAt,undefined);
 assert.equal(result.results[0].result.history.observedAt,capturedAt);assert.equal(result.results[0].publication.tradeDate,publication.tradeDate);
 const saved=evidence.readResearchEvidenceBundle(bundleRoot,{symbol:'600000',provider:'tencent',hash:frozen.hash});
 assert.equal(saved.trigger.publishedAt,decisionAt);assert.deepEqual(saved.trigger.publication,publication);
 assert.equal(saved.trigger.intentId,result.results[0].id);assert.equal(saved.trigger.pushDecisionAt,undefined);
 assert.equal(saved.decisionAt,capturedAt);assert.equal(saved.canTrade,false);assert.equal(saved.canNotify,false);
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
});


test('L23 independent original scanners publish only their own dated K-line observations',async()=>{
 const source=fs.readFileSync(require.resolve('../server'),'utf8');
 for(const [scanner,pool,slot] of [
  ['scanTrendUniverse','trendScan','trendScan'],['scanSteadyUp','steadyUp','steadyUp'],['scanZtPre','ztPre','ztPre']
 ]){
  const start=source.indexOf('async function '+scanner+'('),end=source.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start,scanner+' must retain its original function');
  const body=source.slice(start,end),assign=body.indexOf('S.'+slot+' ='),publication=body.indexOf("publishIndependentScanObservations('"+pool+"',");
  assert.ok(assign>=0&&publication>assign,scanner+' must publish after the original immutable result');
  assert.ok(body.indexOf('const scanObservationAuthority=stockPoolObservationAuthority(true)')>=0,scanner+' must capture original request authority before yielding');
 }
 const begin=source.indexOf('function publishIndependentScanObservations('),end=source.indexOf('\n}\n',begin)+2;
 assert.ok(begin>=0&&end>begin);
 const sent=[],publish=(...args)=>{sent.push(args);return Promise.resolve();};
 const helper=require('node:vm').runInNewContext('('+source.slice(begin,end)+')',{queuePublishedStockObservations:publish,console:{error(){}}});
 const auth=()=>true,rows=[
  {code:'600000',researchEvidence:{tradeDate:'2026-11-30'}},
  {code:'600001',researchEvidence:{tradeDate:'2026-11-27'}},
  {code:'600002',researchEvidence:{}},
  {code:'600003',researchEvidence:{tradeDate:'2026-11-30garbage'}},
  {code:'600004',researchEvidence:{tradeDate:'2999-01-01'}},
  {code:'600005',researchEvidence:{tradeDate:'2026-02-30'}},
  {code:'600006',researchEvidence:{tradeDate:'20261130'}},
  {code:'600007',researchEvidence:{tradeDate:'2026-11-30'}},
  {code:'600007',researchEvidence:{tradeDate:'2026-11-27'}}
 ];
 for(const pool of ['ztPre','trendScan','steadyUp'])helper(pool,rows,{day:'2026-11-30'},auth);
 assert.equal(sent.length,6);
 for(let i=0;i<3;i++){
  const [current,older]=sent.slice(i*2,i*2+2);
  assert.equal(current[0],['ztPre','trendScan','steadyUp'][i]);assert.equal(older[0],current[0]);
  assert.equal(current[2],'2026-11-30');assert.equal(older[2],'2026-11-27');
  assert.equal(current[3],auth);assert.equal(older[3],auth);
  assert.equal(current[1].map(r=>r.code).join(','),'600000,600006');
  assert.equal(older[1].map(r=>r.code).join(','),'600001');
 }
 for(const day of ['', '2026-02-30','2999-01-01'])helper('ztPre',rows,{day},auth);
 assert.equal(sent.length,6,'unknown, impossible and future basis cannot publish');
 helper('ztPre',rows,{day:'20261130'},auth);
 assert.equal(sent.length,8,'compact source date stays compatible without re-dating older rows');
 helper('ztPre',rows,{day:'2026-12-01'},auth);
 assert.equal(sent.length,10,'population mode is not the original day of every selected row');
});

test('L23 three independent scan pools reuse original durable single-day research while disabling trade and notify',async t=>{
 const f=nativePublisher(t);
 for(const pool of ['ztPre','trendScan','steadyUp'])await f.publish(pool,[{code:'600000'}],'2026-11-30');
 const day=queue.readStockObservationQueue(f.root);
 assert.equal(day.counts.total,1);
 assert.equal(day.pending[0].publication.pool,'ztPre');
 assert.equal(day.pending[0].publication.tradeDate,'2026-11-30');
 assert.equal(day.pending[0].trigger,'stock-pool-publication');
 assert.equal(day.canTrade,false);assert.equal(day.canNotify,false);
 await f.publish('steadyUp',[{code:'600000'}],'2026-12-01');
 assert.equal(queue.readStockObservationQueue(f.root).counts.total,2);
 const demoted=nativePublisher(t),running=demoted.publish('trendScan',[{code:'600001'}],'2026-11-30');
 demoted.state.config.pushRole='replica';await running;
 assert.equal(queue.readStockObservationQueue(demoted.root).counts.total,0);
});


test('L23 original manual scanner requests bind editor and primary epoch across ingestion and deferred publication',()=>{
 const source=fs.readFileSync(require.resolve('../server'),'utf8');
 assert.ok(source.includes('withIndependentScanRequest(req,tsTok,()=>scanTrendUniverse(tsN || 30))'));
 assert.ok(source.includes('withIndependentScanRequest(req,suTok,()=>scanSteadyUp(suN || 12))'));
 assert.ok(source.includes('withIndependentScanRequest(req,zpTok,async () => {'));
 const begin=source.indexOf('function stockPoolObservationAuthority('),end=source.indexOf('function stockObservationOptions(',begin);
 assert.ok(begin>=0&&end>begin);
 let store=null,manual=true,editor=true,epoch=0,replica=false;
 const state={config:{pushRole:'primary'}},env={V6_AUTO_STOCK_OBSERVATIONS:'1'};
 const context={getStore:()=>store,run:(next,work)=>{const old=store;store=next;try{return work();}finally{store=old;}}};
 const vm=require('node:vm'),ctx=vm.createContext({_stockPoolPublicationContext:context,inManualPush:()=>manual,
  require:name=>{assert.equal(name,'./src/research/shortline-notice-scheduler');return {noticeAuthorityVersion:()=>epoch};},
  isEditorReq:(req,token)=>editor&&req.token===token,S:state,process:{env},isReplica:()=>replica});
 vm.runInContext(source.slice(begin,end),ctx);
 const capture=()=>ctx.stockPoolObservationAuthority(true);
 const request=()=>ctx.withIndependentScanRequest({token:'editor-test'},'editor-test',capture);
 assert.equal(capture()(),false,'HTTP path without bound editor fails closed');
 const admitted=request();assert.equal(admitted(),true);
 editor=false;assert.equal(admitted(),false,'editor revoked before publish');assert.equal(request()(),false);
 editor=true;const beforeEpoch=request();epoch++;assert.equal(beforeEpoch(),false,'primary ABA cannot revive an admitted scan');
 const beforeIngest=ctx.withIndependentScanRequest({token:'editor-test'},'editor-test',()=>{epoch++;return capture();});
 assert.equal(beforeIngest(),false,'ztpre ingestion cannot cross the original request epoch');
 assert.equal(request()(),true,'a fresh authorized request remains eligible');
 manual=false;const scheduled=capture();assert.equal(scheduled(),true);epoch++;assert.equal(scheduled(),false);
 replica=true;const startedReplica=capture();replica=false;assert.equal(startedReplica(),false,'replica admission cannot be revived');
 env.V6_AUTO_STOCK_OBSERVATIONS='0';const disabled=capture();env.V6_AUTO_STOCK_OBSERVATIONS='1';assert.equal(disabled(),false);
 const later=capture();state.config.pushRole='replica';assert.equal(later(),false);
});
