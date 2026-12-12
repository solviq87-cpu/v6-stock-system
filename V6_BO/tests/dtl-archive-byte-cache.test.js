'use strict';
// Reuses the original monitor/receipt/backfill/ops fixture contract, with 40
// synthetic bars. No saved market/pattern experiment or provider is invoked.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const bundles=require('../src/core/integrated-run-bundle'),originalVerify=bundles.verifyBundle;
const verifications=[];
bundles.verifyBundle=(dir,options)=>{verifications.push({dir,options});return originalVerify(dir,options);};
const {createArchiveMonitor,observeMonitorImplementation}=require('../docs/validation/digital-twin-20261211/archive-monitor.cjs');
const {digest}=require('../src/core/research-workspace-store');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {runHistoryTick}=require('../src/strategy/history-receipt-backfill');
const {POLICY}=require('../src/strategy/history-backfill-budget');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const save=(file,value)=>fs.writeFileSync(file,JSON.stringify(value),{mode:0o600});
const FIRST='a'.repeat(40),DOCS='b'.repeat(40);
async function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-byte-cache-')),
  archiveRoot=path.join(root,'archive'),monitorRoot=path.join(root,'monitor'),monitors=[];
 fs.mkdirSync(archiveRoot,{mode:0o700});let now=Date.parse('2026-12-11T18:15:00+08:00');
 t.mock.method(Date,'now',()=>now);
 const sessions=[];
 for(let time=Date.parse('2026-08-01');time<=Date.parse('2026-12-31');time+=86400000){
  const date=new Date(time);sessions.push({date:date.toISOString().slice(0,10),open:![0,6].includes(date.getUTCDay())});
 }
 const dates=sessions.filter(s=>s.open).slice(0,40).map(s=>s.date);
 const calendar={schemaVersion:1,exchange:'SSE',source:'synthetic-calendar-not-official',from:sessions[0].date,
  to:sessions.at(-1).date,sessions,firstObservedAt:'2026-07-01T00:00:00Z',researchOnly:true,sourceAuthenticated:false};
 save(path.join(archiveRoot,'SSE-calendar.json'),calendar);
 const plan={schemaVersion:1,paused:false,provider:'tencent',dailyLimit:5,from:dates[0],to:dates.at(-1),tasks:[]};
 const deliver=async(provider='tencent',close='10')=>{
  const body=provider==='tencent'?{code:0,data:{sh600000:{day:dates.map(date=>[date,'10',close,'11','9','100'])}}}:
   {rc:0,data:{code:'600000',market:1,name:'synthetic',klines:dates.map(date=>[date,'10',close,'11','9','100','100000','0','0','0','0'].join(','))}};
  const receipt=await fetchPublicStockHistory({symbol:'600000',provider,historyDays:40},{now:()=>now,requestJson:async()=>({raw:JSON.stringify(body)})});
  assert.equal(receipt.status,'observed-unverified');const bytes=Buffer.from(JSON.stringify(receipt)),receiptHash=sha(bytes);
  fs.writeFileSync(path.join(archiveRoot,receiptHash+'.json'),bytes,{mode:0o600});
  plan.provider=provider;plan.tasks=[{symbol:'600000',receiptHash}];save(path.join(archiveRoot,'plan.json'),plan);
 };
 await deliver();assert.equal((await runHistoryTick(archiveRoot)).status,'cold-start-or-batch-cooldown');
 now+=POLICY.bootstrapDelayMs;assert.equal((await runHistoryTick(archiveRoot)).status,'archived');
 const create=(sourceCommit=FIRST,dependencies={},sourceGuard=()=>{})=>{
  const monitor=createArchiveMonitor({archiveRoot,monitorRoot,sourceCommit,sourceGuard,dependencies});monitors.push(monitor);return monitor;
 };
 t.after(async()=>{for(const monitor of monitors)await monitor.close();fs.rmSync(root,{force:true,recursive:true});});
 return {root,archiveRoot,monitorRoot,plan,calendar,dates,deliver,create,advance:ms=>now+=ms};
}
async function once(monitor){assert.equal(monitor.runOnce().reason,'started');return monitor.drain();}
test('documentation-only audit HEAD restart reuses exact dataset bytes after the original bundle replay',async t=>{
 const x=await fixture(t),firstMonitor=x.create(),first=await once(firstMonitor);
 assert.equal(first.updated,true);const bytes=fs.readFileSync(firstMonitor.paths.current),data=JSON.parse(bytes),runId=first.research.summary.runId;
 await firstMonitor.close();const before=verifications.length,restarted=x.create(DOCS);
 assert.ok(verifications.length>before);assert.equal(verifications.at(-1).options.replay,true);
 const result=await once(restarted);
 assert.equal(result.datasetHash,first.datasetHash);assert.deepEqual(fs.readFileSync(restarted.paths.current),bytes);
 assert.equal(result.reused,true);assert.equal(result.consumerReused,false);assert.equal(result.research.reason,'unchanged');
 assert.equal(result.research.summary.runId,runId);assert.equal(data.archiveMonitor.sourceCommit,FIRST);
 assert.equal(result.runtimeAudit.sourceCommit,DOCS);assert.equal(result.runtimeAudit.datasetSourceCommit,FIRST);
 assert.equal(result.runtimeAudit.datasetHash,first.datasetHash);
 assert.equal(fs.readdirSync(restarted.paths.versions).length,1);
 assert.ok(data.archiveMonitor.implementation.publicCorpus.modules.length>500);
 assert.ok(data.archiveMonitor.implementation.helpers.some(m=>m.path.endsWith('/archive-monitor.cjs')));
 assert.ok(data.archiveMonitor.implementation.helpers.some(m=>m.path.endsWith('/daily-archive-study.cjs')));
});
test('a changed complete implementation identity creates a version and preserves the previous immutable bytes',async t=>{
 const x=await fixture(t),initial=x.create(),first=await once(initial),bytes=fs.readFileSync(initial.paths.current);
 const base=observeMonitorImplementation(),{fingerprint,...body}=structuredClone(base);
 body.helpers.find(m=>m.path.endsWith('/archive-monitor.cjs')).sha256='f'.repeat(64);
 const changed={...body,fingerprint:digest(body)};await initial.close();
 const next=x.create(DOCS,{implementationObservation:()=>changed}),result=await once(next);
 assert.equal(result.updated,true);assert.notEqual(result.datasetHash,first.datasetHash);
 assert.deepEqual(fs.readFileSync(path.join(next.paths.versions,first.datasetHash+'.json')),bytes);
 assert.equal(JSON.parse(fs.readFileSync(next.paths.current)).archiveMonitor.implementation.fingerprint,changed.fingerprint);
 assert.equal(fs.readdirSync(next.paths.versions).length,2);
});
test('a legitimate new receipt or provider cannot be hidden behind a documentation-only HEAD cache',async t=>{
 const x=await fixture(t),monitor=x.create(),first=await once(monitor),original=fs.readFileSync(monitor.paths.current);
 x.advance(20*60000);await x.deliver('tencent','10.25');const corrected=await once(monitor);
 assert.equal(corrected.updated,true);assert.notEqual(corrected.datasetHash,first.datasetHash);
 assert.deepEqual(fs.readFileSync(path.join(monitor.paths.versions,first.datasetHash+'.json')),original);
 await monitor.close();x.advance(20*60000);await x.deliver('eastmoney','10.25');
 const provider=x.create(DOCS),changed=await once(provider);
 assert.equal(changed.updated,true);assert.notEqual(changed.datasetHash,corrected.datasetHash);
 assert.equal(JSON.parse(fs.readFileSync(provider.paths.current)).provider,'eastmoney');
 assert.equal(fs.readdirSync(provider.paths.versions).length,3);
});
test('calendar changes wait for their new exact projection and preserve the last verified dataset',async t=>{
 const x=await fixture(t),monitor=x.create(),first=await once(monitor),bytes=fs.readFileSync(monitor.paths.current);
 x.calendar.source+='-changed';save(path.join(x.archiveRoot,'SSE-calendar.json'),x.calendar);
 const result=await once(monitor);assert.equal(result.reason,'awaiting-current-projection');assert.notEqual(result.reused,true);
 assert.deepEqual(fs.readFileSync(monitor.paths.current),bytes);assert.equal(fs.readdirSync(monitor.paths.versions).length,1);
 assert.equal(sha(bytes),first.datasetHash);
});
test('legacy datasets without implementation evidence migrate once without modifying their old immutable version',async t=>{
 const x=await fixture(t),monitor=x.create();await once(monitor);
 const legacy=JSON.parse(fs.readFileSync(monitor.paths.current));delete legacy.archiveMonitor.implementation;
 const bytes=Buffer.from(JSON.stringify(legacy,null,2)+'\n'),legacyHash=sha(bytes);
 fs.writeFileSync(path.join(monitor.paths.versions,legacyHash+'.json'),bytes,{mode:0o600});fs.writeFileSync(monitor.paths.current,bytes);
 await monitor.close();const upgraded=x.create(DOCS),version=await once(upgraded);
 assert.equal(version.updated,true);assert.notEqual(version.datasetHash,legacyHash);
 assert.deepEqual(fs.readFileSync(path.join(upgraded.paths.versions,legacyHash+'.json')),bytes);
 const migrated=fs.readFileSync(upgraded.paths.current);await upgraded.close();
 const restarted=x.create('c'.repeat(40)),result=await once(restarted);
 assert.equal(result.reused,true);assert.equal(result.datasetHash,version.datasetHash);
 assert.deepEqual(fs.readFileSync(restarted.paths.current),migrated);
});
test('bad current bytes are reconstructed from original consumers; damaged immutable bytes are rejected and preserved',async t=>{
 const x=await fixture(t),monitor=x.create(),first=await once(monitor),bytes=fs.readFileSync(monitor.paths.current);
 const altered=JSON.parse(bytes);altered.archiveMonitor.extraUntrustedClaim=true;save(monitor.paths.current,altered);
 const restored=await once(monitor);assert.equal(restored.updated,true);assert.equal(restored.reused,false);
 assert.deepEqual(fs.readFileSync(monitor.paths.current),bytes);
 const version=path.join(monitor.paths.versions,first.datasetHash+'.json');fs.writeFileSync(version,'damaged immutable evidence');
 const failure=await once(monitor);assert.ok(failure.error);assert.notEqual(failure.reused,true);
 assert.equal(fs.readFileSync(version,'utf8'),'damaged immutable evidence');assert.deepEqual(fs.readFileSync(monitor.paths.current),bytes);
});
test('source guard failure still rejects a documentation-only restart before any backfill slot',async t=>{
 const x=await fixture(t),monitor=x.create();await once(monitor);const bytes=fs.readFileSync(monitor.paths.current);await monitor.close();
 let ticks=0,calls=0;
 const next=x.create(DOCS,{runHistoryTick:async()=>{ticks++;return {status:'idle'};}},()=>{if(++calls>1)throw Error('controlled current HEAD guard rejection');});
 const failure=await once(next);assert.equal(failure.code,'DTL_MONITOR_SOURCE_FAILED');assert.equal(ticks,0);
 assert.deepEqual(fs.readFileSync(next.paths.current),bytes);
});
