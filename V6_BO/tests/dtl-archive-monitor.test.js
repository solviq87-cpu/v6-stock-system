'use strict';
// Synthetic receipts only. Run in a kernel network namespace; no saved market
// input or old strategy/pattern experiment is read by this suite.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createArchiveMonitor,POLL_MS,validateMonitorSource}=require('../docs/validation/digital-twin-20261211/archive-monitor.cjs');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {runHistoryTick,readHistoryStatus}=require('../src/strategy/history-receipt-backfill');
const {consumeHistory}=require('../src/core/history-receipt-projection');
const {readEvents}=require('../src/core/research-workspace-store');
const {POLICY}=require('../src/strategy/history-backfill-budget');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const sourceCommit='e'.repeat(40);
const save=(file,value)=>fs.writeFileSync(file,JSON.stringify(value),{mode:0o600});
async function setup(t,{projected=true,realOps=false,recent=false,sourceAt,knowledge=false,knowledgeSymbols}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-synthetic-archive-monitor-'));
 const archiveRoot=path.join(root,'archive'),monitorRoot=path.join(root,'monitor');
 fs.mkdirSync(archiveRoot,{mode:0o700});
 let now=Date.parse('2026-12-11T18:15:00+08:00');t.mock.method(Date,'now',()=>now);
 const sessions=[];
 for(let x=Date.parse('2026-08-01');x<=Date.parse('2026-12-31');x+=86400000){
  const day=new Date(x);sessions.push({date:day.toISOString().slice(0,10),open:day.getUTCDay()>0&&day.getUTCDay()<6});
 }
 const dates=(recent?sessions.filter(x=>x.open&&x.date<='2026-12-11').slice(-40):
  sessions.filter(x=>x.open).slice(0,40)).map(x=>x.date);
 const calendar={schemaVersion:1,exchange:'SSE',source:'synthetic-weekday-calendar-not-official',
  from:sessions[0].date,to:sessions.at(-1).date,sessions,firstObservedAt:'2026-07-01T00:00:00Z',researchOnly:true,sourceAuthenticated:false};
 save(path.join(archiveRoot,'SSE-calendar.json'),calendar);
 const raw=JSON.stringify({code:0,data:{sh600000:{day:dates.map(date=>[date,'10','10','11','9','100'])}}});
 const receipt=await fetchPublicStockHistory({symbol:'600000',provider:'tencent',historyDays:40},
  {now:()=>sourceAt??now,requestJson:async()=>({raw})});
 assert.equal(receipt.status,'observed-unverified');
 const bytes=Buffer.from(JSON.stringify(receipt)),receiptHash=sha(bytes),incoming=path.join(archiveRoot,receiptHash+'.json');
 fs.writeFileSync(incoming,bytes,{mode:0o600});
 const plan={schemaVersion:1,paused:false,provider:'tencent',dailyLimit:2,from:dates[0],to:dates.at(-1),tasks:[{symbol:'600000',receiptHash}]};
 save(path.join(archiveRoot,'plan.json'),plan);
 if(projected){
  assert.equal((await runHistoryTick(archiveRoot)).status,'cold-start-or-batch-cooldown');
  now+=POLICY.bootstrapDelayMs;
  assert.equal((await runHistoryTick(archiveRoot)).status,'archived');
 }
 let calls=0;
 const makeOperations=({historyPath})=>({runOnce:()=>{calls++;return {updated:true,datasetHash:sha(fs.readFileSync(historyPath))};},status:()=>({successfulRuns:calls})});
 const fixtureObserver=()=>({fingerprint:'c'.repeat(64)});
 const config={archiveRoot,monitorRoot,sourceCommit,knowledge,knowledgeSymbols,sourceGuard:()=>{},
  dependencies:{sourceObservation:fixtureObserver,...(realOps?{}:{makeOperations})}};
 let monitor;
 const create=(dependencies={})=>{
  monitor=createArchiveMonitor({...config,dependencies:{...config.dependencies,...dependencies}});return monitor;
 };
 t.after(async()=>{await monitor?.close();fs.rmSync(root,{recursive:true,force:true});});
 return {root,archiveRoot,monitorRoot,incoming,bytes,plan,create,calls:()=>calls,advance:ms=>now+=ms};
}
// Node 22's recursive cp may create destination directories using the process
// umask instead of the source private mode. Model a valid private restore
// explicitly; the production readers must continue to reject public trees.
function copyPrivateObservationTree(source,destination){
 const stat=fs.lstatSync(source);assert.equal(stat.isSymbolicLink(),false);
 if(stat.isDirectory()){
  assert.equal(stat.mode&0o777,0o700);fs.mkdirSync(destination,{mode:0o700});
  for(const name of fs.readdirSync(source))copyPrivateObservationTree(path.join(source,name),path.join(destination,name));
  assert.equal(fs.statSync(destination).mode&0o777,0o700);
 }else{
  assert.equal(stat.isFile(),true);assert.equal(stat.mode&0o777,0o600);
  fs.copyFileSync(source,destination);assert.equal(fs.statSync(destination).mode&0o777,0o600);
 }
}
async function once(monitor){assert.equal(monitor.runOnce().reason,'started');return monitor.drain();}
async function addSyntheticSecurity(x,{symbol='600519',differentDates=false,deliver=true,sourceAt}={}){
 const first=JSON.parse(x.bytes),originalDates=first.stock.bars.map(b=>b.date);
 let dates=originalDates;
 if(differentDates){
  const calendar=JSON.parse(fs.readFileSync(path.join(x.archiveRoot,'SSE-calendar.json')));
  calendar.exchange='SZSE';calendar.source='synthetic-SZSE-inconsistent-date-vector-not-official';
  const added=calendar.sessions.find(s=>s.date>originalDates[0]&&s.date<originalDates.at(-1)&&!s.open);
  calendar.sessions.find(s=>s.date===originalDates[0]).open=false;added.open=true;
  save(path.join(x.archiveRoot,'SZSE-calendar.json'),calendar);
  dates=originalDates.slice(1).concat(added.date).sort();
 }
 const key=(symbol.startsWith('6')?'sh':'sz')+symbol;
 const raw=JSON.stringify({code:0,data:{[key]:{day:dates.map(date=>[date,'12','12','13','11','100'])}}});
 const receipt=await fetchPublicStockHistory({symbol,provider:'tencent',historyDays:40},
  {now:()=>sourceAt??Date.now(),requestJson:async()=>({raw})});
 assert.equal(receipt.status,'observed-unverified');
 const bytes=Buffer.from(JSON.stringify(receipt)),receiptHash=sha(bytes),file=path.join(x.archiveRoot,receiptHash+'.json');
 if(deliver)fs.writeFileSync(file,bytes,{mode:0o600});
 x.plan.tasks.unshift({symbol,receiptHash});save(path.join(x.archiveRoot,'plan.json'),x.plan);
 return {file,bytes,symbol,dates};
}
test('synthetic archive integrates original consumer and ops; canonical identity and old files remain stable',async t=>{
 const x=await setup(t,{realOps:true}),monitor=x.create();
 const receiptFile=path.join(x.archiveRoot,'receipts/000001.json'),projectionFile=path.join(x.archiveRoot,'projections/000001.json');
 const originalHashes=[x.incoming,receiptFile,projectionFile].map(p=>sha(fs.readFileSync(p)));
 const first=await once(monitor);assert.equal(first.updated,true);assert.equal(first.research.summary.replayed,true);
 assert.equal(first.research.summary.gate.eligible,false);
 const bytes=fs.readFileSync(monitor.paths.current),data=JSON.parse(bytes);
 assert.equal(data.schemaVersion,1);
 assert.equal(data.pointInTimeCertified,false);assert.equal(data.training,false);assert.equal(data.canTrade,false);
 assert.equal(data.stocks[0].bars.length,40);assert.equal(data.archiveMonitor.securities[0].missingAmount.length,40);
 assert.ok(data.stocks[0].bars.every(b=>!Object.hasOwn(b,'amount')&&b.knownAt===b.retrievedAt&&
  !Object.hasOwn(b,'availableAt')&&!Object.hasOwn(b,'recordedAt')&&b.archiveLineage.availableAt===b.archiveLineage.recordedAt));
 assert.equal(data.archiveMonitor.securities[0].unknownMembership.length,40);
 assert.ok(data.stocks.every(stock=>!Object.hasOwn(stock,'corporateActions')&&stock.bars.every(bar=>!Object.hasOwn(bar,'suspended'))));
 assert.ok(!Object.hasOwn(data,'picks')&&!Object.hasOwn(data,'factors'));
 assert.throws(()=>require('../src/core/factor-authorized-market-bridge').adaptAuthorizedHistory(data,{now:Date.now()}),/同日16点/);
 const firstRun=first.research.summary.runId;
 x.advance(300000);const again=await once(monitor);
 assert.equal(again.reused,true);assert.equal(again.datasetHash,first.datasetHash);
 assert.equal(again.research.reason,'unchanged');assert.equal(again.research.summary.runId,firstRun);
 assert.deepEqual(fs.readFileSync(monitor.paths.current),bytes);
 assert.equal(fs.readdirSync(monitor.paths.versions).length,1);
 assert.deepEqual([x.incoming,receiptFile,projectionFile].map(p=>sha(fs.readFileSync(p))),originalHashes);
 assert.equal(readEvents(path.join(x.archiveRoot,'receipts')).length,1);
 assert.equal(fs.statSync(monitor.paths.current).mode&0o777,0o600);
 assert.equal(fs.statSync(monitor.paths.versions).mode&0o777,0o700);
 await monitor.close();
 const restart=x.create();const resumed=await once(restart);
 assert.equal(resumed.reused,true);assert.equal(resumed.research.summary.runId,firstRun);
});
test('pending projection remains unpublished; original fifteen minute cold start and daily cap are preserved',async t=>{
 const x=await setup(t,{projected:false}),monitor=x.create();
 const first=await once(monitor);
 assert.equal(first.reason,'awaiting-current-projection');assert.equal(first.tickStatus,'cold-start-or-batch-cooldown');
 assert.equal(x.calls(),0);assert.equal(fs.existsSync(monitor.paths.current),false);
 const budget=JSON.parse(fs.readFileSync(path.join(x.archiveRoot,'offline-budget.json')));
 assert.equal(budget.dailyLimit,undefined);assert.equal(budget.attempted,0);
 assert.equal(budget.nextBatchAt-Date.now(),POLICY.bootstrapDelayMs);
 x.advance(POLICY.bootstrapDelayMs);const next=await once(monitor);assert.equal(next.updated,true);
 assert.equal(JSON.parse(fs.readFileSync(path.join(x.archiveRoot,'offline-budget.json'))).attempted,1);
 assert.equal(x.calls(),1);
});
test('the durable projection remains authoritative after the mutable delivery file is replaced',async t=>{
 const x=await setup(t);fs.writeFileSync(x.incoming,'{"synthetic":"untrusted replacement"}',{mode:0o600});
 const monitor=x.create(),result=await once(monitor);assert.equal(result.updated,true);
 const dataset=JSON.parse(fs.readFileSync(monitor.paths.current));
 assert.equal(dataset.stocks[0].bars.length,40);assert.equal(dataset.stocks[0].bars[0].close,10);
 assert.equal(readEvents(path.join(x.archiveRoot,'receipts')).length,1);
 assert.equal(x.calls(),1);
});
test('busy returns synchronously and asynchronous failures are handled without unhandled rejection',async t=>{
 const x=await setup(t),unhandled=[];let reject;
 const listener=e=>unhandled.push(e);process.on('unhandledRejection',listener);t.after(()=>process.off('unhandledRejection',listener));
 const monitor=x.create({runHistoryTick:()=>new Promise((_,r)=>{reject=r;})});
 assert.equal(monitor.runOnce().reason,'started');assert.equal(monitor.runOnce().reason,'busy');
 const pending=monitor.drain();await Promise.resolve();reject(Error('synthetic controlled failure'));
 assert.ok((await pending).error);await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(unhandled,[]);assert.equal(monitor.status().archiveMonitor.running,false);
 assert.ok(monitor.status().lastError);
 assert.equal(x.calls(),0);assert.equal(fs.existsSync(monitor.paths.current),false);
});
test('close stops the sole original server before draining the active slot and prevents restart',async t=>{
 const x=await setup(t);let release,closed=false,finished=false,serverOperations;
 const monitor=x.create({runHistoryTick:()=>new Promise(resolve=>{release=()=>{finished=true;resolve({status:'idle'});};}),
  createResearchOpsServer:({operations})=>{
   serverOperations=operations;
   return {listen:async()=>{operations.runOnce();return {port:12345};},close:()=>{closed=true;return Promise.resolve();}};
  }});
 await monitor.listen({token:'synthetic-token-never-used'});
 assert.equal(serverOperations.pollMs,300000);assert.equal(POLL_MS,300000);
 let resolved=false;const closing=monitor.close().then(()=>{resolved=true;});
 assert.equal(closed,true);assert.equal(finished,false);assert.equal(monitor.runOnce().reason,'stopped');
 await Promise.resolve();assert.equal(resolved,false);release();await closing;
 assert.equal(finished,true);assert.equal(resolved,true);assert.equal(monitor.status().archiveMonitor.running,false);
});
test('the actual original server owns exactly one five minute timer and drains its startup slot',async t=>{
 const x=await setup(t),monitor=x.create(),intervals=[],original=setInterval;
 t.mock.method(global,'setInterval',(fn,ms,...args)=>{intervals.push(ms);return original(fn,ms,...args);});
 const address=await monitor.listen({token:'synthetic-local-access-token-32-characters',port:0});
 assert.ok(address.port>0);assert.deepEqual(intervals,[POLL_MS]);
 assert.equal((await monitor.drain()).updated,true);assert.equal(x.calls(),1);
 await monitor.close();assert.equal(monitor.runOnce().reason,'stopped');
});
test('server close failure still drains before releasing the single writer',async t=>{
 const x=await setup(t);let release;
 const monitor=x.create({runHistoryTick:()=>new Promise(resolve=>{release=()=>resolve({status:'idle'});}),
  createResearchOpsServer:({operations})=>({listen:async()=>{operations.runOnce();return {port:1};},
   close:()=>Promise.reject(Error('synthetic close failure'))})});
 await monitor.listen({});const closing=monitor.close();
 const rejected=assert.rejects(closing,/synthetic close failure/);
 assert.throws(()=>createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit,sourceGuard:()=>{}}),{lockCode:'ACCOUNT_BUSY'});
 release();await rejected;
 // This close is deliberately rejected; replace the fixture cleanup handle.
 const replacement=x.create();await replacement.close();
});
test('forged bar lineage does not publish a dataset or call the original research ops',async t=>{
 const x=await setup(t),monitor=x.create({consumeHistory:scope=>{
  const result=consumeHistory(scope);result.history.lineage[0].rawHash='f'.repeat(64);return result;
 }});
 const failure=await once(monitor);assert.equal(failure.code,'DTL_MONITOR_PROJECTION_FAILED');assert.equal(x.calls(),0);
 assert.equal(fs.existsSync(monitor.paths.current),false);assert.equal(fs.readdirSync(monitor.paths.versions).length,0);
});
test('a changed current projection before publication rejects the old pin',async t=>{
 const x=await setup(t);let reads=0;
 const monitor=x.create({readHistoryStatus:root=>{
  const result=readHistoryStatus(root);if(++reads>1)result.rows[0].status='pending';return result;
 }});
 assert.ok((await once(monitor)).error);assert.equal(x.calls(),0);assert.equal(fs.existsSync(monitor.paths.current),false);
});
test('projection changes during staged publication preserve the previous current dataset',async t=>{
 const x=await setup(t);let reads=0,change=false;
 const monitor=x.create({readHistoryStatus:root=>{
  const result=readHistoryStatus(root);if(change&&++reads>=3)result.rows[0].status='pending';return result;
 }});
 const first=await once(monitor);assert.equal(first.updated,true);const original=fs.readFileSync(monitor.paths.current);
 // A changed namespace payload forces the original atomic writer to stage;
 // its beforeRename callback must see the newer current-projection state.
 const data=JSON.parse(original);data.archiveMonitor.syntheticAlteration=true;
 save(monitor.paths.current,data);const previous=fs.readFileSync(monitor.paths.current);
 change=true;
 const failure=await once(monitor);assert.equal(failure.code,'DTL_MONITOR_PUBLICATION_FAILED');
 assert.deepEqual(fs.readFileSync(monitor.paths.current),previous);
 assert.equal(x.calls(),1);
});
test('source guard failure prevents even the original backfill slot from starting',async t=>{
 const x=await setup(t);let ticks=0,guards=0;
 const monitor=createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit,
  sourceGuard:()=>{if(++guards>1)throw Error('synthetic source mismatch');},
  dependencies:{runHistoryTick:async()=>{ticks++;return {status:'idle'};}}});
 try{assert.equal((await once(monitor)).code,'DTL_MONITOR_SOURCE_FAILED');assert.equal(ticks,0);assert.equal(fs.existsSync(monitor.paths.current),false);}
 finally{await monitor.close();}
});
test('unprovided sessions cannot be silently removed from the dataset',async t=>{
 const x=await setup(t),monitor=x.create({consumeHistory:scope=>{
  const result=consumeHistory(scope);result.history.sessions[0].status='unknown-membership';return result;
 }});
 assert.ok((await once(monitor)).error);assert.equal(x.calls(),0);assert.equal(fs.existsSync(monitor.paths.current),false);
});
test('explicit unique stocks, private paths, no overlap, and single monitor writer are enforced',async t=>{
 const x=await setup(t),monitor=x.create();
 assert.throws(()=>createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit,sourceGuard:()=>{}}),{lockCode:'ACCOUNT_BUSY'});
 assert.throws(()=>createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:path.join(x.archiveRoot,'new'),sourceCommit,sourceGuard:()=>{}}),/独立/);
 const link=path.join(x.root,'alias');fs.symlinkSync(x.monitorRoot,link);
 assert.throws(()=>createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:link,sourceCommit,sourceGuard:()=>{}}),/符号链接/);
 const publicRoot=path.join(x.root,'public','monitor');
 assert.throws(()=>createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:publicRoot,sourceCommit,sourceGuard:()=>{}}),/公开/);
 x.plan.tasks.push({...x.plan.tasks[0]});save(path.join(x.archiveRoot,'plan.json'),x.plan);
 assert.ok((await once(monitor)).error);assert.equal(fs.existsSync(monitor.paths.current),false);
});
test('source guard rejects a missing or abbreviated commit before starting any monitor',()=>{
 assert.throws(()=>validateMonitorSource('e1e85c13'),/完整Git对象/);
});
test('same-process reuse skips only consumeHistory; current bytes, plans and restart invalidate the cache',async t=>{
 const x=await setup(t);let consumes=0,statusReads=0;
 const dependencies={consumeHistory:scope=>{consumes++;return consumeHistory(scope);},
  readHistoryStatus:root=>{statusReads++;return readHistoryStatus(root);}};
 const monitor=x.create(dependencies);
 assert.equal((await once(monitor)).consumerReused,false);assert.equal(consumes,1);
 const original=fs.readFileSync(monitor.paths.current),initialReads=statusReads;
 x.advance(300000);assert.equal((await once(monitor)).consumerReused,true);
 assert.equal(consumes,1);assert.ok(statusReads>initialReads);
 const altered=JSON.parse(original);altered.archiveMonitor.syntheticChange=true;save(monitor.paths.current,altered);
 assert.equal((await once(monitor)).consumerReused,false);assert.equal(consumes,2);
 assert.deepEqual(fs.readFileSync(monitor.paths.current),original);
 x.plan.dailyLimit=1;save(path.join(x.archiveRoot,'plan.json'),x.plan);
 assert.equal((await once(monitor)).consumerReused,false);assert.equal(consumes,3);
 await monitor.close();
 const restart=x.create(dependencies);assert.equal((await once(restart)).consumerReused,false);assert.equal(consumes,4);
});
test('paused plan prevents derivation and research, while off-hours permits a verified stable reuse',async t=>{
 const x=await setup(t);let consumes=0;
 const monitor=x.create({consumeHistory:scope=>{consumes++;return consumeHistory(scope);}});
 assert.equal((await once(monitor)).updated,true);const current=fs.readFileSync(monitor.paths.current);
 x.advance(16*3600000);const outside=await once(monitor);
 assert.equal(outside.tickStatus,'paused');assert.equal(outside.consumerReused,true);assert.equal(consumes,1);
 const researchCalls=x.calls();x.plan.paused=true;save(path.join(x.archiveRoot,'plan.json'),x.plan);
 assert.equal((await once(monitor)).reason,'paused-by-plan');assert.equal(consumes,1);assert.equal(x.calls(),researchCalls);
 assert.deepEqual(fs.readFileSync(monitor.paths.current),current);
 await monitor.close();const fresh=x.create({consumeHistory:()=>{throw Error('must not derive while paused');}});
 assert.equal((await once(fresh)).reason,'paused-by-plan');assert.equal(x.calls(),researchCalls);
});
test('a damaged durable chain cannot use an already successful cached dataset',async t=>{
 const x=await setup(t);let consumes=0;
 const monitor=x.create({runHistoryTick:async()=>({status:'idle'}),consumeHistory:scope=>{consumes++;return consumeHistory(scope);}});
 assert.equal((await once(monitor)).updated,true);assert.equal(consumes,1);
 const calls=x.calls(),bytes=fs.readFileSync(monitor.paths.current);
 const file=path.join(x.archiveRoot,'receipts/000001.json'),event=JSON.parse(fs.readFileSync(file));event.data.rawHash='f'.repeat(64);save(file,event);
 const result=await once(monitor);assert.equal(result.stage,'projection');assert.equal(result.code,'DTL_MONITOR_PROJECTION_FAILED');
 assert.equal(consumes,1);assert.equal(x.calls(),calls);assert.deepEqual(fs.readFileSync(monitor.paths.current),bytes);
});
test('calendar-byte changes cannot reuse the previous consumer cache',async t=>{
 const x=await setup(t);let consumes=0;
 const monitor=x.create({consumeHistory:scope=>{consumes++;return consumeHistory(scope);}});
 assert.equal((await once(monitor)).updated,true);
 const file=path.join(x.archiveRoot,'SSE-calendar.json'),calendar=JSON.parse(fs.readFileSync(file));calendar.source+='-revision';save(file,calendar);
 const result=await once(monitor);assert.equal(result.reason,'awaiting-current-projection');assert.equal(consumes,1);
 assert.equal(x.calls(),1);
});
test('public failures expose fixed stage and code; only owner-private diagnostics retain a redacted bounded cause',async t=>{
 const x=await setup(t);
 const secret='synthetic-confidential-credential';
 const monitor=x.create({runHistoryTick:async()=>{throw Error('Synthetic transport failure Bearer '+secret+' /private/secret/file https://example.invalid/a?token='+secret);}});
 const result=await once(monitor);assert.equal(result.stage,'backfill');assert.equal(result.code,'DTL_MONITOR_BACKFILL_FAILED');
 const publicJson=JSON.stringify({result,status:monitor.status()});
 assert.ok(!publicJson.includes(secret));assert.ok(!publicJson.includes('/private/secret'));assert.ok(!publicJson.includes('Synthetic transport failure'));
 const names=fs.readdirSync(monitor.paths.diagnostics);assert.equal(names.length,1);
 const file=path.join(monitor.paths.diagnostics,names[0]),d=JSON.parse(fs.readFileSync(file));
 assert.match(d.message,/Synthetic transport failure/);assert.ok(!d.message.includes(secret));assert.ok(!d.message.includes('/private/secret'));
 assert.ok(d.message.length<=1024);assert.equal(fs.statSync(file).mode&0o777,0o600);assert.equal(fs.statSync(monitor.paths.diagnostics).mode&0o777,0o700);
});
test('research failures have a separate safe code and never authorize a consumer cache',async t=>{
 const x=await setup(t);let consumes=0,research=0;
 const monitor=x.create({consumeHistory:scope=>{consumes++;return consumeHistory(scope);},
  makeOperations:()=>({status:()=>({lastError:'synthetic private underlying error'}),
   runOnce:()=>{research++;return {error:'synthetic private underlying error'};}})});
 assert.equal((await once(monitor)).code,'DTL_MONITOR_RESEARCH_FAILED');
 assert.equal((await once(monitor)).code,'DTL_MONITOR_RESEARCH_FAILED');assert.equal(consumes,2);assert.equal(research,2);
 assert.ok(!JSON.stringify(monitor.status()).includes('synthetic private underlying error'));
});
test('a source change cannot use a successful cached dataset and restoration must revalidate the consumer',async t=>{
 const x=await setup(t);let valid=true,consumes=0,calls=0;
 const monitor=createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit,
  sourceGuard:()=>{if(!valid)throw Error('synthetic changed source');},
  dependencies:{consumeHistory:scope=>{consumes++;return consumeHistory(scope);},
   makeOperations:()=>({status:()=>({}),runOnce:()=>{calls++;return {updated:false,reused:true};}})}});
 try{
  assert.equal((await once(monitor)).updated,true);assert.equal(consumes,1);
  const previous=fs.readFileSync(monitor.paths.current);valid=false;
  assert.equal((await once(monitor)).code,'DTL_MONITOR_SOURCE_FAILED');assert.equal(consumes,1);assert.equal(calls,1);
  assert.deepEqual(fs.readFileSync(monitor.paths.current),previous);
  valid=true;assert.equal((await once(monitor)).consumerReused,false);assert.equal(consumes,2);
 }finally{await monitor.close();}
});
test('default exported API validates the actual commit before creating files or starting a backfill slot',async t=>{
 const x=await setup(t);let ticks=0;
 assert.throws(()=>createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit,
  dependencies:{runHistoryTick:async()=>{ticks++;return {status:'idle'};}}}),/不存在或驱动字节不匹配/);
 assert.equal(ticks,0);assert.equal(fs.existsSync(x.monitorRoot),false);
});
test('two explicit stocks publish in symbol order with separate provenance; plan reordering retains stable dataset and then reuses all consumers',async t=>{
 const x=await setup(t,{realOps:true});await addSyntheticSecurity(x);x.advance(POLICY.minIntervalMs);
 const consumed=[];
 const monitor=x.create({consumeHistory:scope=>{consumed.push(scope.symbol);return consumeHistory(scope);}});
 const first=await once(monitor);assert.equal(first.updated,true);
 assert.equal(first.research.summary.replayed,true);assert.equal(first.research.summary.gate.eligible,false);
 assert.deepEqual(consumed,['600000','600519']);
 const bytes=fs.readFileSync(monitor.paths.current),dataset=JSON.parse(bytes);
 assert.deepEqual(dataset.stocks.map(s=>s.symbol),['600000','600519']);
 assert.deepEqual(dataset.archiveMonitor.securities.map(s=>s.symbol),['600000','600519']);
 assert.ok(dataset.archiveMonitor.securities.every(s=>s.missingAmount.length===40&&s.unknownMembership.length===40));
 assert.notEqual(dataset.archiveMonitor.securities[0].seriesHead,dataset.archiveMonitor.securities[1].seriesHead);
 assert.ok(dataset.stocks.every(stock=>stock.bars.every(bar=>bar.knownAt===bar.archiveLineage.retrievedAt)));
 assert.equal(JSON.parse(fs.readFileSync(path.join(x.archiveRoot,'offline-budget.json'))).attempted,2);
 x.advance(POLL_MS);const stable=await once(monitor);
 assert.equal(stable.consumerReused,true);assert.equal(stable.research.reason,'unchanged');assert.equal(consumed.length,2);
 x.plan.tasks.reverse();save(path.join(x.archiveRoot,'plan.json'),x.plan);
 const reordered=await once(monitor);assert.equal(reordered.consumerReused,false);assert.equal(reordered.datasetHash,first.datasetHash);
 assert.deepEqual(fs.readFileSync(monitor.paths.current),bytes);assert.equal(fs.readdirSync(monitor.paths.versions).length,1);
 assert.equal((await once(monitor)).consumerReused,true);assert.equal(consumed.length,4);
});
test('one missing stock projection waits for the entire group; the original single slot admits just the missing member',async t=>{
 const x=await setup(t),second=await addSyntheticSecurity(x,{deliver:false});let consumes=0;
 const monitor=x.create({consumeHistory:scope=>{consumes++;return consumeHistory(scope);}});
 const waiting=await once(monitor);assert.equal(waiting.reason,'awaiting-current-projection');
 assert.equal(consumes,0);assert.equal(x.calls(),0);assert.equal(fs.existsSync(monitor.paths.current),false);
 assert.equal(waiting.projectionStatus.length,2);
 fs.writeFileSync(second.file,second.bytes,{mode:0o600});x.advance(POLICY.minIntervalMs);
 assert.equal((await once(monitor)).updated,true);assert.equal(consumes,2);assert.equal(x.calls(),1);
 assert.equal(readEvents(path.join(x.archiveRoot,'receipts')).length,2);
 assert.equal(readEvents(path.join(x.archiveRoot,'projections')).length,2);
});
test('equal-length but different synthetic exchange date vectors fail original importer without dropping or intersecting rows',async t=>{
 const x=await setup(t);await addSyntheticSecurity(x,{symbol:'000001',differentDates:true});x.advance(POLICY.minIntervalMs);
 const monitor=x.create(),failure=await once(monitor);
 assert.equal(failure.code,'DTL_MONITOR_PROJECTION_FAILED');assert.equal(x.calls(),0);
 assert.equal(fs.existsSync(monitor.paths.current),false);assert.equal(fs.readdirSync(monitor.paths.versions).length,0);
 const diagnostic=JSON.parse(fs.readFileSync(path.join(monitor.paths.diagnostics,fs.readdirSync(monitor.paths.diagnostics)[0])));
 assert.match(diagnostic.message,/交易日期不一致/);
 assert.equal(readHistoryStatus(x.archiveRoot).rows.every(r=>r.status==='projected'),true);
});
test('new receipt and projection retain logical dataset ID but change exact dataset bytes and preserve the old version',async t=>{
 const x=await setup(t),monitor=x.create(),first=await once(monitor);
 const previous=fs.readFileSync(monitor.paths.current),old=JSON.parse(previous);
 x.advance(POLICY.minIntervalMs);
 const dates=old.stocks[0].bars.map(b=>b.date);
 const raw=JSON.stringify({code:0,data:{sh600000:{day:dates.map(date=>[date,'10','10.25','11','9','100'])}}});
 const receipt=await fetchPublicStockHistory({symbol:'600000',provider:'tencent',historyDays:40},
  {now:Date.now,requestJson:async()=>({raw})});
 assert.equal(receipt.status,'observed-unverified');
 const bytes=Buffer.from(JSON.stringify(receipt)),receiptHash=sha(bytes);
 fs.writeFileSync(path.join(x.archiveRoot,receiptHash+'.json'),bytes,{mode:0o600});
 x.plan.tasks[0].receiptHash=receiptHash;save(path.join(x.archiveRoot,'plan.json'),x.plan);
 const second=await once(monitor),next=JSON.parse(fs.readFileSync(monitor.paths.current));
 assert.equal(second.updated,true);assert.equal(next.datasetId,old.datasetId);
 assert.notEqual(second.datasetHash,first.datasetHash);
 assert.notEqual(next.archiveMonitor.securities[0].seriesHead,old.archiveMonitor.securities[0].seriesHead);
 assert.notEqual(next.archiveMonitor.securities[0].projectionHash,old.archiveMonitor.securities[0].projectionHash);
 assert.deepEqual(fs.readFileSync(path.join(monitor.paths.versions,first.datasetHash+'.json')),previous);
 assert.equal(fs.readdirSync(monitor.paths.versions).length,2);
});
test('different symbol sets have distinct logical dataset IDs while metadata records the complete exact group',async t=>{
 const x=await setup(t),monitor=x.create();await once(monitor);
 const single=JSON.parse(fs.readFileSync(monitor.paths.current));
 await addSyntheticSecurity(x);x.advance(POLICY.minIntervalMs);assert.equal((await once(monitor)).updated,true);
 const group=JSON.parse(fs.readFileSync(monitor.paths.current));
 assert.notEqual(group.datasetId,single.datasetId);
 assert.deepEqual(group.archiveMonitor.collectionIdentity.symbols,['600000','600519']);
 assert.deepEqual(group.archiveMonitor.securities.map(s=>s.symbol),['600000','600519']);
});
test('caller source identity remains exact metadata without renaming the logical dataset',async t=>{
 const x=await setup(t),monitor=x.create();const first=await once(monitor);
 const prior=JSON.parse(fs.readFileSync(monitor.paths.current));await monitor.close();
 const nextSource='f'.repeat(40);
 const next=createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit:nextSource,sourceGuard:()=>{},
  dependencies:{makeOperations:()=>({status:()=>({}),runOnce:()=>({updated:true})})}});
 try{
  const result=await once(next),data=JSON.parse(fs.readFileSync(next.paths.current));
  assert.equal(data.datasetId,prior.datasetId);assert.equal(result.datasetHash,first.datasetHash);
  assert.equal(data.archiveMonitor.sourceCommit,sourceCommit);assert.equal(result.runtimeAudit.sourceCommit,nextSource);
  assert.equal(data.archiveMonitor.collectionIdentity.from,x.plan.from);
  assert.ok(!Object.hasOwn(data.archiveMonitor.collectionIdentity,'sourceCommit'));
 }finally{await next.close();}
});
test('a 15:20 source archived after 18:00 retains its source clock and is rejected by the original 16:00 factor gate',async t=>{
 const sourceAt=Date.parse('2026-12-11T15:20:00+08:00');
 const x=await setup(t,{recent:true,sourceAt}),monitor=x.create();
 const originalBytes=fs.readFileSync(x.incoming);assert.equal((await once(monitor)).updated,true);
 const dataset=JSON.parse(fs.readFileSync(monitor.paths.current)),stock=dataset.stocks[0];
 assert.equal(dataset.asOf,'2026-12-11');assert.equal(dataset.observedAt,sourceAt);assert.equal(stock.observedAt,sourceAt);
 assert.ok(dataset.archiveMonitor.availableAt>=Date.parse('2026-12-11T18:00:00+08:00'));
 assert.ok(dataset.archiveMonitor.securities[0].projectionAsOf>=dataset.archiveMonitor.availableAt);
 assert.ok(stock.bars.every(bar=>bar.knownAt===sourceAt&&bar.retrievedAt===sourceAt&&
  bar.archiveLineage.recordedAt>sourceAt&&bar.archiveLineage.availableAt===bar.archiveLineage.recordedAt&&
  !Object.hasOwn(bar,'recordedAt')&&!Object.hasOwn(bar,'availableAt')));
 assert.throws(()=>require('../src/core/factor-authorized-market-bridge').adaptAuthorizedHistory(dataset,{now:Date.now()}),/同日16点/);
 assert.deepEqual(fs.readFileSync(x.incoming),originalBytes);
});
test('a fresh stock cannot refresh an older member clock, while local archive availability remains explicit',async t=>{
 const oldAt=Date.parse('2026-12-11T15:20:00+08:00'),newAt=Date.parse('2026-12-11T18:00:00+08:00');
 const x=await setup(t,{recent:true,sourceAt:oldAt});await addSyntheticSecurity(x,{sourceAt:newAt});
 x.advance(POLICY.minIntervalMs);const monitor=x.create();assert.equal((await once(monitor)).updated,true);
 const dataset=JSON.parse(fs.readFileSync(monitor.paths.current));
 assert.deepEqual(dataset.stocks.map(stock=>stock.observedAt),[oldAt,newAt]);
 assert.equal(dataset.observedAt,oldAt);
 assert.ok(dataset.archiveMonitor.availableAt>newAt);
 assert.deepEqual(dataset.archiveMonitor.securities.map(s=>s.observedAt),[oldAt,newAt]);
 assert.ok(dataset.archiveMonitor.securities.every(s=>s.availableAt>newAt&&s.projectionAsOf>=s.availableAt));
 assert.ok(dataset.stocks.every(stock=>stock.bars.every(bar=>bar.retrievedAt===stock.observedAt&&
  bar.archiveLineage.retrievedAt===bar.retrievedAt&&bar.archiveLineage.recordedAt>bar.retrievedAt)));
});
test('explicit knowledge retains unknown original research with true post-receipt clocks and reuses both stores across instances',async t=>{
 const x=await setup(t,{knowledge:true}),W=require('../src/core/research-workspace'),K=require('../src/core/research-knowledge-index');
 let analyses=0,retained=0;
 const dependencies={saveObservation:(...args)=>{analyses++;return W.saveObservation(...args);},
  retainStockObservation:(...args)=>{retained++;return require('../src/core/stock-observation-store').retainStockObservation(...args);}};
 const monitor=x.create(dependencies),first=await once(monitor);
 assert.equal(first.knowledge.status,'completed');assert.equal(first.knowledge.processed,1);
 const events=readEvents(monitor.paths.workspaceRoot),analysis=events.find(e=>e.kind==='analysis');
 const index=K.readKnowledgeIndex(monitor.paths.workspaceRoot);
 assert.equal(index.total,1);assert.equal(index.rows[0].summary.assessment,'insufficient-evidence');
 assert.ok(index.rows[0].summary.systems.every(s=>s.verdict==='unknown'));
 assert.equal(index.rows[0].canTrain,false);assert.equal(index.rows[0].canTrade,false);
 assert.equal(index.rows[0].validUntil-analysis.recordedAt,24*3600000);
 const dataset=JSON.parse(fs.readFileSync(monitor.paths.current));
 const observed=require('../src/core/stock-observation-store').readObservedStock(
  path.join(monitor.paths.observationRoot,first.knowledge.rows[0].caseId),'600000',{provider:'tencent',priceBasis:'unadjusted'});
 assert.ok(observed.stock.bars.every(b=>b.knownAt>=b.provenance.retrievedAt&&b.provenance.knownAt===dataset.stocks[0].bars[0].knownAt));
 assert.equal(analysis.data.asOf,Date.now());assert.ok(analysis.recordedAt>=analysis.data.asOf);
 x.advance(300000);const second=await once(monitor);
 assert.equal(second.consumerReused,true);assert.equal(second.knowledge.reused,1);assert.equal(second.knowledge.skippedExistingCoverage,1);
 assert.equal(analyses,1);assert.equal(retained,1);assert.equal(readEvents(monitor.paths.workspaceRoot).length,events.length);
 await monitor.close();const restarted=x.create(dependencies);
 assert.equal((await once(restarted)).knowledge.reused,1);assert.equal(analyses,1);assert.equal(retained,1);
 assert.equal(K.readKnowledgeIndex(restarted.paths.workspaceRoot).rows[0].recordId,index.rows[0].recordId);
});
test('an analysis-only verified prefix resumes only knowledge, preserving original source history and analysis bytes',async t=>{
 const x=await setup(t,{knowledge:true}),monitor=x.create(),first=await once(monitor);
 assert.equal(first.knowledge.processed,1);
 const events=readEvents(monitor.paths.workspaceRoot),analysis=events.find(e=>e.kind==='analysis');
 const recoveryRoot=path.join(x.root,'recovery-monitor');await monitor.close();
 const recovery=createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:recoveryRoot,sourceCommit,sourceGuard:()=>{},knowledge:true,
  dependencies:{sourceObservation:()=>({fingerprint:'c'.repeat(64)}),makeOperations:()=>({status:()=>({}),runOnce:()=>({updated:true})}),
   saveObservation:()=>{throw Error('analysis must not run again');},retainStockObservation:()=>{throw Error('observation must not run again');}}});
 try{
  copyPrivateObservationTree(monitor.paths.observationRoot,recovery.paths.observationRoot);
  fs.mkdirSync(recovery.paths.workspaceRoot,{mode:0o700});
  for(const e of events.filter(e=>e.sequence<=analysis.sequence)){
   const name=String(e.sequence).padStart(6,'0')+'.json';
   fs.copyFileSync(path.join(monitor.paths.workspaceRoot,name),path.join(recovery.paths.workspaceRoot,name));
  }
  const prior=fs.readFileSync(path.join(recovery.paths.workspaceRoot,String(analysis.sequence).padStart(6,'0')+'.json'));
  const result=await once(recovery);assert.equal(result.datasetHash,first.datasetHash);assert.equal(result.knowledge.processed,1);
  assert.equal(readEvents(recovery.paths.workspaceRoot).filter(e=>e.kind==='analysis').length,1);
  assert.deepEqual(fs.readFileSync(path.join(recovery.paths.workspaceRoot,String(analysis.sequence).padStart(6,'0')+'.json')),prior);
 }finally{await recovery.close();}
});
test('knowledge failures are durable and isolated from valid ops, with no repeated analysis or knowledge attempt',async t=>{
 const x=await setup(t,{knowledge:true});let attempts=0;
 const monitor=x.create({saveKnowledge:()=>{attempts++;throw Error('synthetic original knowledge refusal');}});
 const first=await once(monitor);assert.equal(first.updated,true);assert.ok(first.research);assert.equal(first.error,undefined);
 assert.equal(first.knowledge.status,'partial-or-blocked');assert.equal(first.knowledge.rows[0].code,'DTL_MONITOR_KNOWLEDGE_FAILED');
 const events=readEvents(monitor.paths.workspaceRoot),original=fs.readFileSync(monitor.paths.current);
 const second=await once(monitor);assert.equal(second.knowledge.rows[0].status,'blocked-needs-new-input');
 assert.equal(attempts,1);assert.equal(readEvents(monitor.paths.workspaceRoot).length,events.length);
 assert.deepEqual(fs.readFileSync(monitor.paths.current),original);
 await monitor.close();const restarted=x.create({saveKnowledge:()=>{throw Error('durable block must prevent a retry');},
  saveObservation:()=>{throw Error('durable block must prevent another analysis');}});
 assert.equal((await once(restarted)).knowledge.rows[0].status,'blocked-needs-new-input');
});
test('explicit knowledge subset is stable and does not analyze securities excluded by source coverage',async t=>{
 const x=await setup(t,{knowledge:true,knowledgeSymbols:['600519','600519']});
 // The monitor is created only after this predeclared member is present.
 await addSyntheticSecurity(x);x.advance(POLICY.minIntervalMs);
 const monitor=x.create(),result=await once(monitor);
 assert.equal(result.knowledge.processed,1);assert.equal(result.knowledge.skippedByScope,1);
 assert.equal(result.knowledge.skippedExistingCoverage,0);
 assert.deepEqual(result.knowledge.scope.symbols,['600519']);
 assert.deepEqual(readEvents(monitor.paths.workspaceRoot).filter(e=>e.kind==='analysis').map(e=>e.data.symbol),['600519']);
});
test('an authorization refusal that cannot save its failure stops optional knowledge without affecting ops',async t=>{
 const x=await setup(t,{knowledge:true});let attempts=0;
 const monitor=x.create({retainStockObservation:(root,input,guard)=>{
  if(++attempts===1){x.plan.paused=true;save(path.join(x.archiveRoot,'plan.json'),x.plan);}
  return require('../src/core/stock-observation-store').retainStockObservation(root,input,guard);
 }});
 const first=await once(monitor);assert.equal(first.knowledge.status,'stopped-after-unrecorded-failure');
 assert.equal(readEvents(monitor.paths.workspaceRoot).filter(e=>e.kind==='analysis').length,0);
 x.plan.paused=false;save(path.join(x.archiveRoot,'plan.json'),x.plan);
 const again=await once(monitor);assert.equal(again.knowledge.status,'stopped-after-unrecorded-failure');
 assert.equal(readEvents(monitor.paths.workspaceRoot).filter(e=>e.kind==='analysis').length,0);
});
test('verified uncommitted start, analysis and knowledge reservations automatically resume the missing atomic phase',async t=>{
 const x=await setup(t,{knowledge:true}),monitor=x.create(),first=await once(monitor);
 assert.equal(first.knowledge.processed,1);
 const original=readEvents(monitor.paths.workspaceRoot);await monitor.close();
 for(const phase of ['start','analysisAttempt','knowledgeAttempt']){
  const end=original.find(e=>e.data.phase===phase).sequence;let analyses=0,confirmations=0;
  const recovery=createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:path.join(x.root,'resume-'+phase),
   sourceCommit,sourceGuard:()=>{},knowledge:true,dependencies:{sourceObservation:()=>({fingerprint:'c'.repeat(64)}),
    makeOperations:()=>({status:()=>({}),runOnce:()=>({updated:true})}),
    appendEvent:(...args)=>{if(args[3]?.beforeCommitLocked)confirmations++;return require('../src/core/research-workspace-store').appendEvent(...args);},
    retainStockObservation:()=>{throw Error('existing original observation must be reused');},
    saveObservation:(...args)=>{analyses++;return require('../src/core/research-workspace').saveObservation(...args);}}});
  try{
   copyPrivateObservationTree(monitor.paths.observationRoot,recovery.paths.observationRoot);
   fs.mkdirSync(recovery.paths.workspaceRoot,{mode:0o700});
   for(const event of original.filter(e=>e.sequence<=end)){
    const name=String(event.sequence).padStart(6,'0')+'.json';
    fs.copyFileSync(path.join(monitor.paths.workspaceRoot,name),path.join(recovery.paths.workspaceRoot,name));
   }
   const result=await once(recovery);assert.equal(result.knowledge.processed,1,phase);
   assert.equal(analyses,phase==='knowledgeAttempt'?0:1,phase);
   assert.ok(confirmations>0,phase);
   assert.equal(readEvents(recovery.paths.workspaceRoot).filter(e=>e.kind==='analysis').length,1);
  }finally{await recovery.close();}
 }
});
test('refreshing one security changes only its knowledge case and preserves the unchanged member coverage',async t=>{
 const x=await setup(t,{knowledge:true});await addSyntheticSecurity(x);x.advance(POLICY.minIntervalMs);
 const calls=[],W=require('../src/core/research-workspace');
 const monitor=x.create({saveObservation:(result,...args)=>{calls.push(result.stock.symbol);return W.saveObservation(result,...args);}});
 const first=await once(monitor);assert.equal(first.knowledge.processed,2);
 const oldOther=first.knowledge.rows.find(r=>r.symbol==='600519').caseId;
 x.advance(POLICY.minIntervalMs);
 const dates=JSON.parse(x.bytes).stock.bars.map(b=>b.date);
 const raw=JSON.stringify({code:0,data:{sh600000:{day:dates.map(date=>[date,'10','10.25','11','9','100'])}}});
 const receipt=await fetchPublicStockHistory({symbol:'600000',provider:'tencent',historyDays:40},{now:Date.now,requestJson:async()=>({raw})});
 const bytes=Buffer.from(JSON.stringify(receipt)),hash=sha(bytes);
 fs.writeFileSync(path.join(x.archiveRoot,hash+'.json'),bytes,{mode:0o600});
 x.plan.dailyLimit=3;x.plan.tasks.find(s=>s.symbol==='600000').receiptHash=hash;save(path.join(x.archiveRoot,'plan.json'),x.plan);
 const next=await once(monitor);assert.notEqual(next.datasetHash,first.datasetHash);
 assert.equal(next.knowledge.processed,1);assert.equal(next.knowledge.reused,1);
 assert.equal(next.knowledge.rows.find(r=>r.symbol==='600519').caseId,oldOther);
 assert.deepEqual(calls,['600000','600519','600000']);
});
test('documentation-only source declarations reuse knowledge while full public corpus changes create a new real-version case',async t=>{
 const x=await setup(t,{knowledge:true});let fingerprint='c'.repeat(64);
 const monitor=x.create({sourceObservation:()=>({fingerprint})}),first=await once(monitor);await monitor.close();
 const later=createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit:'f'.repeat(40),knowledge:true,
  sourceGuard:()=>{},dependencies:{sourceObservation:()=>({fingerprint}),makeOperations:()=>({status:()=>({}),runOnce:()=>({updated:true})})}});
 try{
  const docs=await once(later);assert.equal(docs.datasetHash,first.datasetHash);assert.equal(docs.knowledge.reused,1);
  assert.equal(docs.knowledge.rows[0].caseId,first.knowledge.rows[0].caseId);
  fingerprint='d'.repeat(64);
  const code=await once(later);assert.equal(code.datasetHash,docs.datasetHash);assert.equal(code.knowledge.processed,1);
  assert.notEqual(code.knowledge.rows[0].caseId,docs.knowledge.rows[0].caseId);
 }finally{await later.close();}
});
test('stale V6_SOURCE_COMMIT is rejected by the default entry before output or knowledge can be created',async t=>{
 const x=await setup(t),previous=process.env.V6_SOURCE_COMMIT;
 try{
  process.env.V6_SOURCE_COMMIT='f'.repeat(40);
  assert.throws(()=>createArchiveMonitor({archiveRoot:x.archiveRoot,monitorRoot:x.monitorRoot,sourceCommit,knowledge:true}),/V6_SOURCE_COMMIT/);
  assert.equal(fs.existsSync(x.monitorRoot),false);
 }finally{if(previous===undefined)delete process.env.V6_SOURCE_COMMIT;else process.env.V6_SOURCE_COMMIT=previous;}
});
test('a damaged original observation chain cannot be bypassed by an already committed knowledge ID',async t=>{
 const x=await setup(t,{knowledge:true}),monitor=x.create(),first=await once(monitor);
 const symbolRoot=path.join(monitor.paths.observationRoot,first.knowledge.rows[0].caseId,'600000');
 const file=path.join(symbolRoot,fs.readdirSync(symbolRoot)[0],'000001.json');
 const event=JSON.parse(fs.readFileSync(file));event.stock.bars[0].close+=0.01;save(file,event);
 const result=await once(monitor);assert.equal(result.knowledge.status,'partial-or-blocked');
 assert.equal(result.knowledge.reused,0);assert.equal(readEvents(monitor.paths.workspaceRoot).filter(e=>e.kind==='analysis').length,1);
 assert.equal(result.error,undefined);
});
test('1995 actual verified workspace events backpressure a seven-slot knowledge case before any O/W/K business call',async t=>{
 const x=await setup(t,{knowledge:true});let calls=0;
 const monitor=x.create({retainStockObservation:()=>{calls++;throw Error('capacity must prevent observation');},
  saveObservation:()=>{calls++;throw Error('capacity must prevent analysis');},
  saveKnowledge:()=>{calls++;throw Error('capacity must prevent knowledge');}});
 const S=require('../src/core/research-workspace-store');fs.mkdirSync(monitor.paths.workspaceRoot,{mode:0o700});
 let previousHash=null;
 // Synthetic original-format chain built once, then independently accepted
 // by the original strict receipt reader; no quadratic append benchmark.
 for(let i=1;i<=1995;i++){
  const data={mode:'synthetic-capacity-control',asOf:Date.now(),i},kind='diagnostic';
  const body={schemaVersion:1,sequence:i,previousHash,kind,requestId:'capacity_'+String(i).padStart(6,'0'),
   inputHash:S.digest({kind,data}),recordedAt:Date.now(),revision:i,...S.FLAGS,data};
  const event={...body,hash:S.digest(body)};previousHash=event.hash;
  fs.writeFileSync(path.join(monitor.paths.workspaceRoot,String(i).padStart(6,'0')+'.json'),JSON.stringify(event),{mode:0o600});
 }
 assert.equal(S.readEventReceipt(monitor.paths.workspaceRoot).records.length,1995);
 const first=await once(monitor);assert.equal(first.knowledge.status,'capacity-backpressure');assert.equal(calls,0);
 assert.equal(first.knowledge.rows[0].capacity.requiredEvents,7);assert.equal(first.knowledge.rows[0].capacity.availableEvents,5);
 assert.equal((await once(monitor)).knowledge.status,'capacity-backpressure');assert.equal(calls,0);
 assert.equal(S.readEventReceipt(monitor.paths.workspaceRoot).records.length,1995);
});
test('a bounded original-receipt byte high-water control prevents knowledge before allocation or business calls',async t=>{
 const x=await setup(t,{knowledge:true});let calls=0;
 const monitor=x.create({readEventReceipt:root=>({...require('../src/core/research-workspace-store').readEventReceipt(root),
   bytes:128*1024*1024-1024*1024}),retainStockObservation:()=>{calls++;throw Error('byte capacity must prevent observation');},
  saveKnowledge:()=>{calls++;throw Error('byte capacity must prevent knowledge');}});
 const first=await once(monitor);assert.equal(first.knowledge.status,'capacity-backpressure');
 assert.equal(first.knowledge.rows[0].capacity.availableBytes,1024*1024);assert.equal(calls,0);
 assert.equal(readEvents(monitor.paths.workspaceRoot).length,0);
});
test('existing knowledge requires original file and directory fsync confirmation; failure is never returned as reuse',async t=>{
 const x=await setup(t,{knowledge:true}),monitor=x.create();assert.equal((await once(monitor)).knowledge.processed,1);
 const current=fs.readFileSync(monitor.paths.current),sync=fs.fsyncSync;let armed=true,hits=0;
 t.mock.method(fs,'fsyncSync',fd=>{
  if(armed&&fs.fstatSync(fd).isDirectory()&&fs.readlinkSync('/proc/self/fd/'+fd)===monitor.paths.workspaceRoot){
   hits++;throw Object.assign(Error('synthetic workspace directory fsync failure'),{code:'EIO'});
  }
  return sync(fd);
 });
 const failed=await once(monitor);armed=false;
 assert.ok(hits>0);assert.equal(failed.knowledge.reused,0);assert.equal(failed.knowledge.status,'stopped-after-unrecorded-failure');
 assert.equal(failed.error,undefined);assert.deepEqual(fs.readFileSync(monitor.paths.current),current);
 const before=hits;await monitor.close();const restarted=x.create();
 assert.equal((await once(restarted)).knowledge.status,'stopped-after-unrecorded-failure');assert.equal(hits,before);
 assert.equal(fs.statSync(path.join(restarted.paths.diagnostics,'knowledge-halt.json')).mode&0o777,0o600);
});
test('original quality audit consumes derived adjustment provenance without certifying corporate actions or source eligibility',async t=>{
 const x=await setup(t),monitor=x.create();assert.equal((await once(monitor)).updated,true);
 const dataset=JSON.parse(fs.readFileSync(monitor.paths.current));
 const {auditMarketData}=require('../src/core/market-data-quality');
 const missing=structuredClone(dataset);delete missing.priceAdjustment.provider;
 const negative=auditMarketData(missing);
 assert.ok(negative.issues.some(i=>i.code==='ADJUSTMENT_UNVERIFIED'));
 // These original receipt gates are unchanged by a descriptive output field.
 const {verifyHistoryReceipt}=require('../src/core/history-receipt-projection');
 for(const basis of ['qfq','hfq']){
  const receipt=JSON.parse(x.bytes);receipt.priceBasis=basis;receipt.stock.priceBasis=basis;
  await assert.rejects(verifyHistoryReceipt(Buffer.from(JSON.stringify(receipt))),/身份、状态或时间无效/);
 }
 const conflict=JSON.parse(x.bytes);conflict.provider='eastmoney';
 await assert.rejects(verifyHistoryReceipt(Buffer.from(JSON.stringify(conflict))),/身份、状态或时间无效/);
 const actual=auditMarketData(dataset);
 assert.equal(actual.issues.some(i=>i.code==='ADJUSTMENT_UNVERIFIED'),false);
 assert.deepEqual(actual.issues,negative.issues.filter(i=>i.code!=='ADJUSTMENT_UNVERIFIED'));
 assert.equal(dataset.priceAdjustment.provider,dataset.provider);
 assert.equal(actual.reviewReady,false);assert.equal(actual.verifiedExternal,false);assert.equal(actual.releaseReady,false);
 assert.equal(actual.canTrade,false);assert.equal(dataset.training,false);assert.equal(dataset.canTrade,false);
 assert.ok(actual.bySymbol.every(s=>s.flags.includes('公司行为尚未逐股票验证')));
 assert.ok(dataset.stocks.every(s=>s.corporateActionsVerified!==true));
});
