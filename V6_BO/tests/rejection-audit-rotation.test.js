'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {createRejectionAudit}=require('../src/core/rejection-audit');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {backupAccountWithAudit,restoreAccountWithAudit}=require('../src/core/authority-audit-backup');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-audit-rotate-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'account.json'),auditFile=file+'.audit.json';const app=createPaperApplicationService({file});app.initialize(100000);return {dir,file,auditFile,app};}
const rejection=i=>({action:'submit',input:{orderId:'o'+i,symbol:'600000',side:'buy',quantity:100,limitPrice:10,tradeDate:'2026-11-05'},reasonCodes:['EXAMPLE_TEST_REJECTION'],revision:1,at:Date.parse('2026-11-05T02:00:00Z')+i});
test('legacy audit rotation keeps exact event hashes, pagination and global sequence after restart',t=>{const x=setup(t),a=createRejectionAudit(x.auditFile);for(let i=0;i<3;i++)a.append(rejection(i));const before=a.read();const r=a.rotate();assert.equal(r.rotated,true);assert.equal(JSON.parse(fs.readFileSync(x.auditFile)).schemaVersion,2);assert.deepEqual(createRejectionAudit(x.auditFile).read(),before);const next=a.append(rejection(3));assert.equal(next.sequence,4);assert.equal(next.previousHash,before.events[2].fingerprint);assert.deepEqual(a.read({afterSequence:2}).events.map(e=>e.sequence),[3,4]);});
test('automatic threshold rotation retains all records and immutable archive contents',t=>{const x=setup(t),a=createRejectionAudit(x.auditFile,{maxBytes:2048});for(let i=0;i<12;i++)a.append(rejection(i));const d=a.read();assert.equal(d.total,12);assert.deepEqual(d.events.map(e=>e.sequence),Array.from({length:12},(_,i)=>i+1));assert.ok(a.storageFiles().files.length>1);const archive=a.storageFiles().files[1],bytes=fs.readFileSync(archive);a.rotate();assert.deepEqual(fs.readFileSync(archive),bytes);});
for(const mode of ['during-archive-write','after-archive-publish','before-index-switch','after-index-switch'])test('SIGKILL '+mode+' recovers old-or-new index without audit loss or duplicate events',t=>{const x=setup(t),a=createRejectionAudit(x.auditFile);for(let i=0;i<3;i++)a.append(rejection(i));const expected=a.read();const script=`const a=require(${JSON.stringify(require.resolve('../src/core/rejection-audit'))}).createRejectionAudit(process.argv[1],{faultInjector:stage=>{if(stage===process.argv[2])process.kill(process.pid,'SIGKILL');}});a.rotate();`;const child=spawnSync(process.execPath,['-e',script,x.auditFile,mode],{encoding:'utf8',timeout:10000});assert.equal(child.signal,'SIGKILL',child.stderr);const recovered=createRejectionAudit(x.auditFile);assert.deepEqual(recovered.read(),expected);recovered.rotate();assert.deepEqual(recovered.read(),expected);assert.equal(recovered.append(rejection(4)).sequence,4);});
test('missing index, changed or missing archives refuse financial mutation instead of resetting history',t=>{const x=setup(t),a=createRejectionAudit(x.auditFile);a.append(rejection(0));a.rotate();const before=fs.readFileSync(x.file),archive=a.storageFiles().files[1];fs.appendFileSync(archive,'tamper');assert.throws(()=>a.read(),/指纹/);assert.throws(()=>x.app.configure({expectedRevision:1,riskPolicy:{version:'r1',maxPositionPct:20}}),/指纹/);assert.deepEqual(fs.readFileSync(x.file),before);fs.unlinkSync(x.auditFile);assert.throws(()=>a.read(),/主索引缺失/);});
test('account and all referenced audit segments backup and restore as one verified snapshot',t=>{const x=setup(t),a=createRejectionAudit(x.auditFile);a.append(rejection(0));a.rotate();a.append(rejection(1));const before=x.app.read(),audit=a.read();const backup=path.join(x.dir,'backup'),target=path.join(x.dir,'restored');const result=backupAccountWithAudit(x.file,backup);assert.equal(result.auditEvents,2);assert.equal(restoreAccountWithAudit(backup,target).restored,false);assert.equal(fs.existsSync(target),false);assert.equal(restoreAccountWithAudit(backup,target,{apply:true}).restored,true);const restored=path.join(target,'account.json');assert.deepEqual(createPaperApplicationService({file:restored}).read(),before);assert.deepEqual(createRejectionAudit(restored+'.audit.json').read(),audit);assert.throws(()=>restoreAccountWithAudit(backup,target,{apply:true}),/空目录/);});
test('tampered audit backup is not published and symlinked archive directories are rejected',t=>{const x=setup(t),a=createRejectionAudit(x.auditFile);a.append(rejection(0));a.rotate();const backup=path.join(x.dir,'backup');backupAccountWithAudit(x.file,backup);fs.appendFileSync(path.join(backup,'account.json.audit.json'),'bad');const target=path.join(x.dir,'bad-restore');assert.throws(()=>restoreAccountWithAudit(backup,target,{apply:true}),/integrity/);assert.equal(fs.existsSync(target),false);fs.renameSync(x.auditFile+'.segments',x.auditFile+'.saved');fs.symlinkSync(x.auditFile+'.saved',x.auditFile+'.segments');assert.throws(()=>a.read(),/目录无效/);});
test('concurrent append and rotation serialize with no lost or renumbered rejection records',{timeout:15000},async t=>{const x=setup(t),{spawn}=require('node:child_process'),moduleFile=require.resolve('../src/core/rejection-audit');const children=[];t.after(()=>children.forEach(c=>{if(c.exitCode===null)c.kill('SIGKILL');}));
 const make=kind=>{const code=`const a=require(${JSON.stringify(moduleFile)}).createRejectionAudit(process.argv[1],{maxBytes:2048});process.send({ready:true});process.once('message',async()=>{for(let i=0;i<20;i++){let done=false;for(let retry=0;retry<200;retry++){try{if(process.argv[2]==='append')a.append({action:'submit',input:{orderId:'order'+i},at:i,reasonCodes:['TEST']});else a.rotate();done=true;break;}catch(e){if(!/其他请求/.test(e.message))throw e;await new Promise(r=>setTimeout(r,2));}}if(!done)throw Error('audit lock retry exhausted');await new Promise(r=>setTimeout(r,1));}process.send({done:true});process.disconnect();});`;const child=spawn(process.execPath,['-e',code,x.auditFile,kind],{stdio:['ignore','pipe','pipe','ipc']});children.push(child);return child;};
 const ready=children=>Promise.all(children.map(c=>new Promise((resolve,reject)=>{c.once('message',resolve);c.once('error',reject);c.once('exit',n=>{if(n)reject(Error('audit worker early exit '+n));});})));const workers=[make('append'),make('rotate')];await ready(workers);const results=workers.map(c=>new Promise((resolve,reject)=>{let stderr='';c.stderr.on('data',s=>stderr+=s);c.once('message',resolve);c.once('error',reject);c.once('exit',n=>{if(n)reject(Error(stderr));});}));workers.forEach(c=>c.send('start'));assert.ok((await Promise.all(results)).every(r=>r.done));const a=createRejectionAudit(x.auditFile),s=a.read();assert.equal(s.total,20);assert.equal(new Set(s.events.map(e=>e.request.orderId)).size,20);assert.deepEqual(s.events.map(e=>e.sequence),Array.from({length:20},(_,i)=>i+1));});
test('backup refuses an active audit writer lock without publishing a partial bundle',{timeout:10000},async t=>{const x=setup(t),{spawn}=require('node:child_process');const code=`require(${JSON.stringify(require.resolve('../src/core/account-process-lock'))}).withAccountLock(process.argv[1],()=>{require('node:fs').writeSync(1,'locked');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,30000);});`;const child=spawn(process.execPath,['-e',code,x.auditFile],{stdio:['ignore','pipe','pipe']});t.after(()=>child.kill('SIGKILL'));await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);});const destination=path.join(x.dir,'locked-backup');assert.throws(()=>backupAccountWithAudit(x.file,destination),/其他请求/);assert.equal(fs.existsSync(destination),false);const exited=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGKILL');await exited;assert.equal(backupAccountWithAudit(x.file,destination).verified,true);});
test('dangling audit symlink and dangling archive directory never become a blank history',t=>{const x=setup(t);fs.symlinkSync(path.join(x.dir,'missing'),x.auditFile);assert.throws(()=>createRejectionAudit(x.auditFile).read());fs.unlinkSync(x.auditFile);fs.symlinkSync(path.join(x.dir,'missing-dir'),x.auditFile+'.segments');assert.throws(()=>createRejectionAudit(x.auditFile).read(),/目录无效/);});
test('operational CLI verifies a real account, rotates and previews restore without pretending missing accounts exist',t=>{const x=setup(t),{execute}=require('../scripts/rejection-audit');const a=createRejectionAudit(x.auditFile);a.append(rejection(0));assert.equal(execute(['verify',x.file]).accountRevision,1);assert.equal(execute(['rotate',x.file]).rotated,true);const backup=path.join(x.dir,'cli-backup'),target=path.join(x.dir,'cli-restore');assert.equal(execute(['backup',x.file,backup]).verified,true);assert.equal(execute(['restore',backup,target]).restored,false);assert.equal(fs.existsSync(target),false);assert.equal(execute(['restore',backup,target,'--apply']).restored,true);assert.throws(()=>execute(['verify',path.join(x.dir,'missing.json')]));assert.throws(()=>execute(['rotate',path.join(x.dir,'missing.json')]));});

test('F37 original audit review groups multi-label rejection evidence without calling losses mistakes',t=>{
 const x=setup(t),a=createRejectionAudit(x.auditFile),first={...rejection(0),policyVersion:'r1',reasonCodes:['RISK_A','RISK_A','RISK_B']};
 a.append(first);a.append({...first,at:first.at+1});a.rotate();a.append({...rejection(1),policyVersion:'r1',reasonCodes:['RISK_A']});
 const before=a.read(),r=a.review(),group=r.groups.find(g=>g.reasonCode==='RISK_A');
 assert.equal(r.completeArchive,true);assert.equal(r.coveredEvents,3);
 assert.equal(group.events,3);assert.equal(group.distinctRequests,2);assert.equal(group.repeatedForResearch,true);
 assert.equal(group.confirmedError,false);assert.equal(r.missedOpportunityCost,null);assert.equal(r.automaticWeightsChanged,false);
 const page=a.review({afterSequence:1,limit:1});assert.equal(page.completeArchive,false);assert.equal(page.coveredEvents,1);
 const cli=require('../scripts/rejection-audit').execute(['review',x.file]);assert.deepEqual(cli,r);assert.deepEqual(a.read(),before);
});

test('day projection scans rotated records by original request date without guessing missing dates',t=>{
 const x=setup(t),a=createRejectionAudit(x.auditFile);
 a.append(rejection(1));
 a.rotate();
 const late=rejection(2),missing=rejection(3);
 late.input.tradeDate='2026-11-04';
 delete missing.input.tradeDate;
 a.append(late);
 a.append(missing);
 const r=x.app.rejectionsForDay('2026-11-05');
 assert.equal(r.total,3);
 assert.equal(r.undated,1);
 assert.equal(r.count,1);
 assert.deepEqual(r.rows.map(row=>row.orderId),['o1']);
 assert.equal(r.head,a.read().head);
 assert.equal(a.forTradeDay('2026-11-04').rows[0].orderId,'o2');
});

test('storage faults remain in the verified chain without becoming policy rejections or training leads',t=>{
 const x=setup(t),a=createRejectionAudit(x.auditFile);
 a.append(rejection(0));a.rotate();
 for(const i of [1,2,3])a.append({...rejection(i),reasonCodes:[i===1?'PAPER_WRITE_FAILED':'PAPER_WRITE_UNCERTAIN'],policyVersion:'r1'});
 const page=a.read(),result=a.review(),day=a.forTradeDay('2026-11-05');
 assert.equal(page.total,4);assert.equal(page.verified,true);
 assert.equal(result.coveredEvents,4);assert.equal(result.storageFaults,3);
 assert.equal(result.distinctRequests,1);
 assert.deepEqual(result.groups.map(g=>g.reasonCode),['EXAMPLE_TEST_REJECTION']);
 assert.equal(day.total,4);assert.equal(day.storageFaults,3);assert.equal(day.count,1);
 assert.equal(day.head,page.head);assert.equal(day.undated,0);
});
