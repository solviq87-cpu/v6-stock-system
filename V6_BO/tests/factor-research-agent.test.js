'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {runAgent,readAgentStatus,validateConfig}=require('../src/core/factor-research-agent');
const {main,parse}=require('../scripts/factor-research-agent');
const {preregisterCandidate,preregisterSeedCandidate,SEED_POLICY}=require('../src/core/factor-candidate-prereg');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const now=Date.parse('2026-09-21T16:04:00+08:00');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'factor-agent-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const cycle={schemaVersion:1,mode:'v6-factor-daily-research-cycle',researchOnly:true,canTrade:false};
 for(const key of ['historyFile','picksFile','factorsFile','marketFile','captureDir','trackingDir','manifestFile','neutralDir','modelDir'])
  cycle[key]=path.join(dir,key+(key.endsWith('File')?'.json':''));
 const days=[];
 for(let n=70;n>=0;n--){const date=new Date(now-n*86400000);if(![0,6].includes(date.getUTCDay()))days.push(date.toISOString().slice(0,10));}
 const stocks=['600001','600002','600003','000001','000002'],day=days.at(-1),stamp=Date.parse(day+'T15:00:00+08:00');
 const history={schemaVersion:1,source:'imported',provider:'unit-research-only',datasetId:'frozen-test-daily',priceBasis:'unadjusted',asOf:day,observedAt:now-60000,
  stocks:stocks.map((symbol,j)=>({symbol,corporateActions:[],bars:days.map((date,i)=>({date,open:10+j+i*.04,high:10.08+j+i*.04,low:9.92+j+i*.04,close:10+j+i*.04,volume:200+i,priceBasis:'unadjusted',suspended:false}))}))};
 const picks={asOf:now-165000,board:'all',totalScanned:3200,count:5,items:stocks.map(code=>({code,hit:[{id:1,text:'unit synthetic probe'}],hitIds:[1]}))};
 const provider='unit-point-in-time';
 const factors={schemaVersion:1,feed:{source:'imported',provider,datasetId:'unit-factor-snapshot'},asOf:now-180000,rows:stocks.map((code,j)=>({code,feed:{source:provider,timestamp:stamp},sectorHeatScore:25+j*10,leaderStrengthScore:80-j*7,industryCode:j<3?'SW_A':'SW_B',industryEvidence:{code,source:provider,timestamp:stamp,classificationVersion:'synthetic-taxonomy-v1'},factorEvidence:{sectorHeatScore:{code,source:provider,timestamp:stamp},leaderStrengthScore:{code,source:provider,timestamp:stamp}}}))};
 for(const [key,value] of Object.entries({historyFile:history,picksFile:picks,factorsFile:factors}))fs.writeFileSync(cycle[key],JSON.stringify(value));
 const config={schemaVersion:1,mode:'v6-factor-research-agent',researchOnly:true,canTrade:false,cycle,outputDir:path.join(dir,'agent')};
 const file=path.join(dir,'agent-settings.json');fs.writeFileSync(file,JSON.stringify(config),{mode:0o600});
 return {dir,config,file};
}
const tree=dir=>fs.readdirSync(dir,{recursive:true}).sort();
const eventNames=dir=>fs.readdirSync(dir).filter(name=>name.startsWith('event-')).sort();
async function heldResearchChild(t,config,kind){
 const script=`const fs=require('node:fs');const config=JSON.parse(process.argv[1]),now=Number(process.argv[2]);
 if(process.argv[3]==='agent'){
  require('./src/core/factor-daily-research-cycle').runDailyCycle=()=>new Promise(()=>{fs.writeSync(1,'held\\n');setInterval(()=>{},1000);});
  require('./src/core/factor-research-agent').runAgent(config,{apply:true,now});
 }else{
  require('./scripts/factor-maturity-link').runOnce=()=>{fs.writeSync(1,'held\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);};
  require('./src/core/factor-daily-research-cycle').runDailyCycle(config.cycle,{mode:'capture',apply:true,now});
 }`;
 const child=spawn(process.execPath,['-e',script,JSON.stringify(config),String(now),kind],
  {cwd:path.resolve(__dirname,'..'),stdio:['ignore','pipe','pipe']});
 let stderr='';child.stderr.on('data',chunk=>{stderr+=chunk;});
 const closed=new Promise(resolve=>child.once('close',(code,signal)=>resolve({code,signal})));
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await closed;});
 await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('isolated child did not reach held stage')),10000);
  child.stdout.on('data',chunk=>{if(String(chunk).includes('held\n')){clearTimeout(timeout);resolve();}});
  child.once('error',error=>{clearTimeout(timeout);reject(error);});
  child.once('close',()=>{clearTimeout(timeout);reject(Error('isolated child exited before held stage: '+stderr));});
 });
 return {child,closed};
}
test('SIGKILL releases the agent kernel guard and reconciles the original pending failure before exact acknowledgment',async t=>{
 const {config}=setup(t),{child,closed}=await heldResearchChild(t,config,'agent');
 const pendingFile=path.join(config.outputDir,'.factor-agent-pending.json'),pendingBytes=fs.readFileSync(pendingFile);
 const pending=JSON.parse(pendingBytes);
 assert.throws(()=>runAgent(config,{apply:true,now:now+1}),/stopped-check-private/);
 assert.throws(()=>runAgent(config,{now:now+1}),/stopped-check-private/);
 assert.deepEqual(fs.readFileSync(pendingFile),pendingBytes);
 child.kill('SIGKILL');assert.deepEqual(await closed,{code:null,signal:'SIGKILL'});
 const recovered=runAgent(config,{apply:true,now:now+1});
 assert.equal(recovered.status,'failed-stop-and-audit-before-retry');assert.equal(recovered.eventFingerprint,pending.fingerprint);
 assert.equal(fs.existsSync(pendingFile),false);assert.equal(fs.existsSync(config.cycle.captureDir),false);
 const originalFile=path.join(config.outputDir,eventNames(config.outputDir)[0]),original=fs.readFileSync(originalFile);
 assert.equal(runAgent(config,{apply:true,now:now+2}).eventFingerprint,pending.fingerprint);
 assert.throws(()=>runAgent(config,{apply:true,now:now+3,ackFailure:'0'.repeat(64)}),/stopped-check-private/);
 assert.equal(eventNames(config.outputDir).length,1);
 const resumed=runAgent(config,{apply:true,now:now+4,ackFailure:pending.fingerprint});
 assert.equal(resumed.status,'research-cycle-completed-not-certified');assert.deepEqual(fs.readFileSync(originalFile),original);
 assert.equal(eventNames(config.outputDir).length,2);assert.equal(fs.existsSync(path.join(config.outputDir,'.factor-agent.lock')),false);
 assert.equal(fs.statSync(path.join(config.outputDir,'.factor-agent-kernel-v1.guard')).size,0);
});
test('SIGKILL releases the cycle kernel guard without losing its already completed immutable capture',async t=>{
 const {config}=setup(t),{child,closed}=await heldResearchChild(t,config,'cycle');
 const {runDailyCycle}=require('../src/core/factor-daily-research-cycle');
 const receiptFile=path.join(config.cycle.captureDir,'receipt-2026-09-21.json');
 const receipt=fs.readFileSync(receiptFile),market=fs.readFileSync(config.cycle.marketFile);
 assert.throws(()=>runDailyCycle(config.cycle,{mode:'capture',apply:true,now}),/尚未结束|正在处理/);
 child.kill('SIGKILL');assert.deepEqual(await closed,{code:null,signal:'SIGKILL'});
 const resumed=runDailyCycle(config.cycle,{mode:'capture',apply:true,now});
 assert.equal(resumed.status,'research-cycle-completed-not-certified');assert.equal(resumed.maturedH5Days,0);
 assert.deepEqual(fs.readFileSync(receiptFile),receipt);assert.deepEqual(fs.readFileSync(config.cycle.marketFile),market);
 assert.equal(fs.existsSync(path.join(path.dirname(config.cycle.manifestFile),'.factor-research-cycle.lock')),false);
 assert.equal(fs.statSync(path.join(path.dirname(config.cycle.manifestFile),'.factor-research-cycle-kernel-v1.guard')).size,0);
});
test('kernel guards reject aliased, nonempty and nonprivate files without dispatching research',t=>{
 for(const kind of ['agent','cycle'])for(const fault of ['symlink','hardlink','nonempty','nonprivate']){
  const {config,dir}=setup(t),isAgent=kind==='agent';
  const guard=isAgent?path.join(config.outputDir,'.factor-agent-kernel-v1.guard'):
   path.join(path.dirname(config.cycle.manifestFile),'.factor-research-cycle-kernel-v1.guard');
  fs.mkdirSync(path.dirname(guard),{recursive:true,mode:0o700});
  const original=path.join(dir,'guard-evidence');fs.writeFileSync(original,'',{mode:0o600});
  if(fault==='symlink')fs.symlinkSync(original,guard);
  else if(fault==='hardlink')fs.linkSync(original,guard);
  else fs.writeFileSync(guard,fault==='nonempty'?'preserved-evidence':'',{mode:fault==='nonprivate'?0o644:0o600});
  if(fault==='nonprivate')fs.chmodSync(guard,0o644); // The deny-network harness deliberately sets umask 077.
  const before=fs.lstatSync(guard),originalBytes=fs.readFileSync(original),guardBytes=fs.readFileSync(guard);
  assert.throws(()=>isAgent?runAgent(config,{apply:true,now}):
   require('../src/core/factor-daily-research-cycle').runDailyCycle(config.cycle,{mode:'capture',apply:true,now}),undefined,kind+'/'+fault);
  assert.equal(fs.lstatSync(guard).ino,before.ino);assert.deepEqual(fs.readFileSync(guard),guardBytes);
  assert.deepEqual(fs.readFileSync(original),originalBytes);assert.equal(fs.existsSync(config.cycle.captureDir),false);
 }
});
test('default agent and CLI preview use real causal source, choose capture and write zero bytes',t=>{
 const {dir,config,file}=setup(t),before=tree(dir);
 const preview=runAgent(config,{now});
 assert.equal(preview.status,'preview-ready');assert.equal(preview.nextAction,'run-capture-research-cycle');
 assert.equal(main(['once',file],{now}).status,'preview-ready');
 assert.deepEqual(tree(dir),before);assert.equal(preview.canTrade,false);
 assert.equal(fs.existsSync(config.outputDir),false);
});
test('perceive, execute, reflect and immutable memory remain idempotent across restart',t=>{
 const {dir,config}=setup(t),first=runAgent(config,{apply:true,now});
 assert.equal(first.status,'research-cycle-completed-not-certified');assert.equal(first.captureDays,1);
 assert.equal(first.shadowStatus,'skipped-insufficient-matured-h5-days');
 assert.equal(first.nextAction,'await-next-source-or-research-lineage');
 const before=tree(dir),status=readAgentStatus(config.outputDir);
 assert.equal(status.eventFingerprint,first.eventFingerprint);
 assert.equal(runAgent(config,{apply:true,now:now+1}).status,'unchanged');
 const key=require.resolve('../src/core/factor-research-agent');delete require.cache[key];
 const restarted=require(key).runAgent(config,{apply:true,now:now+2});
 assert.equal(restarted.eventFingerprint,first.eventFingerprint);assert.deepEqual(tree(dir),before);
 for(const name of fs.readdirSync(config.outputDir))assert.equal(fs.statSync(path.join(config.outputDir,name)).mode&0o777,0o600);
 assert.equal(JSON.stringify(status).includes(dir),false);
});
test('changed sealed preregistration lineage revisits even when source is unchanged',t=>{
 const {config}=setup(t);runAgent(config,{apply:true,now});
 fs.mkdirSync(config.cycle.modelDir);
 const frozen=JSON.parse(fs.readFileSync(path.join(config.cycle.captureDir,'features-2026-09-21.json'),'utf8'));
 const features=Array.from({length:36},(_,i)=>{
  const signalDay=new Date(now-(36-i)*86400000).toISOString().slice(0,10);
  const payload={signalDay,capturedAt:Date.parse(signalDay+'T16:00:00+08:00'),factors:frozen.factors,packFingerprint:frozen.packFingerprint};
  return {...payload,fingerprint:hash(payload)};
 });
 const weights=Object.fromEntries(frozen.factors.map(f=>[f.id,f.baseWeight]));
 const prereg=preregisterCandidate({features,candidateWeights:weights,acceptedWeights:weights,
  registeredAt:now,packFingerprint:frozen.packFingerprint});
 const file=path.join(config.cycle.modelDir,'prereg-'+prereg.fingerprint.slice(0,12)+'.json');
 fs.writeFileSync(file,JSON.stringify(prereg));
 const next=runAgent(config,{apply:true,now:now+1});
 assert.equal(next.status,'research-cycle-completed-not-certified');
 assert.equal(eventNames(config.outputDir).length,2);
 const event=JSON.parse(fs.readFileSync(path.join(config.outputDir,eventNames(config.outputDir)[1]),'utf8'));
 assert.equal(event.sequence,2);assert.equal(event.action,'observe');assert.ok(event.parentMemory);
});
test('H5 payloads are never opened by perception or preview',t=>{
 const {config}=setup(t);runAgent(config,{apply:true,now});
 const archives=path.join(config.cycle.trackingDir,'2026-09-21','forward-tracking-history');
 fs.mkdirSync(archives,{recursive:true});
 fs.writeFileSync(path.join(archives,'00000002-2026-09-21.json'),'INVALID FORWARD RETURN JSON MUST NOT BE READ');
 const result=runAgent(config,{now:now+1});
 assert.equal(result.status,'preview-ready');assert.equal(result.nextAction,'run-observe-research-cycle');
});
test('agent recognizes independently validated empty-prefix seed without opening outcomes or altering failure policy',t=>{
 const {config}=setup(t);
 t.mock.method(Date,'now',()=>now);
 const seedConfig={schemaVersion:1,mode:'v6-fixed-shadow-seed-config-v1',
  researchOnly:true,canTrade:false,seedPolicy:SEED_POLICY,
  factorIds:['sector_heat','leader_strength']};
 const entry=preregisterSeedCandidate({seedConfig,registeredAt:now-60000});
 fs.mkdirSync(config.cycle.modelDir,{mode:0o700});
 const file=path.join(config.cycle.modelDir,'prereg-'+entry.fingerprint.slice(0,12)+'.json');
 fs.writeFileSync(file,JSON.stringify(entry),{mode:0o600});
 assert.equal(runAgent(config,{now}).status,'preview-ready');
 assert.equal(fs.existsSync(config.outputDir),false);
 const changed={...entry,candidateWeights:{...entry.candidateWeights,sector_heat:1.4}};
 const {fingerprint,...body}=changed;changed.fingerprint=hash(body);
 fs.unlinkSync(file);
 fs.writeFileSync(path.join(config.cycle.modelDir,'prereg-'+changed.fingerprint.slice(0,12)+'.json'),JSON.stringify(changed));
 assert.throws(()=>runAgent(config,{now}),/stopped-check-private/);
});
test('missing current-day data gives actionable needs-data status with no provider/path leakage',t=>{
 const {config,dir}=setup(t);fs.unlinkSync(config.cycle.historyFile);
 assert.equal(runAgent(config,{now}).status,'needs-data');
 const result=runAgent(config,{apply:true,now});
 assert.equal(result.nextAction,'provide-current-day-authorized-source');
 assert.equal(JSON.stringify(result).includes(dir),false);assert.equal(fs.existsSync(config.cycle.captureDir),false);
 assert.equal(runAgent(config,{apply:true,now:now+1}).status,'unchanged');
});
test('journal tampering, conflicting lineage, locks, overlap and aliases fail closed',t=>{
 const {config,dir}=setup(t);runAgent(config,{apply:true,now});
 const event=path.join(config.outputDir,eventNames(config.outputDir)[0]);fs.appendFileSync(event,'tamper');
 assert.throws(()=>runAgent(config,{now}),/stopped-check-private/);
 assert.equal(readAgentStatus(config.outputDir).status,'blocked-invalid-agent-journal');
 assert.throws(()=>validateConfig({...config,outputDir:path.join(config.cycle.captureDir,'agent')}),/overlap/);
 assert.throws(()=>validateConfig({...config,outputDir:dir}),/overlap/);
 assert.throws(()=>validateConfig({...config,outputDir:path.join(dir,'config','agent')}),/private-path/);
 const alias=path.join(dir,'alias');fs.symlinkSync(dir,alias);
 assert.throws(()=>validateConfig({...config,outputDir:path.join(alias,'agent2')}),/符号链接/);
});
test('lock and sealed model tampering are rejected before worker execution',t=>{
 const {config}=setup(t);fs.mkdirSync(config.outputDir);
 const lock=path.join(config.outputDir,'.factor-agent.lock');fs.writeFileSync(lock,'existing');
 assert.throws(()=>runAgent(config,{apply:true,now}),/stopped-check-private/);
 assert.equal(fs.readFileSync(lock,'utf8'),'existing');assert.equal(fs.existsSync(path.join(config.outputDir,'.factor-agent-kernel-v1.guard')),false);fs.unlinkSync(lock);
 fs.mkdirSync(config.cycle.modelDir);fs.writeFileSync(path.join(config.cycle.modelDir,'prereg-aaaaaaaaaaaa.json'),JSON.stringify({mode:'v6-shadow-candidate-prereg-v1',fingerprint:'a'.repeat(64)}));
 assert.throws(()=>runAgent(config,{apply:true,now}),/stopped-check-private/);
 assert.equal(fs.existsSync(config.cycle.captureDir),false);
});
test('execution failure is reflected without raw errors and never becomes a cached success',t=>{
 const {config,dir}=setup(t);
 const lock=path.join(dir,'.factor-research-cycle.lock');fs.writeFileSync(lock,'provider payload /secret');
 const result=runAgent(config,{apply:true,now});
 assert.equal(result.status,'failed-stop-and-audit-before-retry');
 assert.equal(result.nextAction,'audit-private-research-artifacts-before-retry');
 assert.equal(JSON.stringify(result).includes('secret'),false);
 assert.equal(readAgentStatus(config.outputDir).status,result.status);
 assert.equal(runAgent(config,{apply:true,now:now+1}).status,result.status);
 assert.equal(fs.readFileSync(lock,'utf8'),'provider payload /secret');
 assert.equal(fs.existsSync(config.cycle.captureDir),false);
});
test('partial writes latch a failure across evidence changes and restart until exact manual acknowledgment',t=>{
 const {config,file}=setup(t);
 // The maturity writer fails after real market and capture archives have
 // been published, exercising an interrupted multi-file cycle.
 fs.mkdirSync(config.cycle.trackingDir);
 const maturityLock=path.join(config.cycle.trackingDir,'.factor-maturity-link.lock');
 fs.writeFileSync(maturityLock,'fixture active maturity writer');
 const failed=runAgent(config,{apply:true,now});
 assert.equal(failed.status,'failed-stop-and-audit-before-retry');
 assert.ok(fs.existsSync(path.join(config.cycle.captureDir,'receipt-2026-09-21.json')));
 assert.ok(fs.existsSync(config.cycle.marketFile));
 const firstFile=path.join(config.outputDir,eventNames(config.outputDir)[0]);
 const firstBytes=fs.readFileSync(firstFile);
 fs.unlinkSync(maturityLock);
 const before=tree(config.outputDir);
 assert.equal(runAgent(config,{apply:true,now:now+1}).status,failed.status);
 // A new source revision/date does not authorize another attempt either.
 const sourceBytes=fs.readFileSync(config.cycle.historyFile);
 const input=JSON.parse(sourceBytes);
 input.observedAt=now-30000;fs.writeFileSync(config.cycle.historyFile,JSON.stringify(input));
 const key=require.resolve('../src/core/factor-research-agent');delete require.cache[key];
 const restarted=require(key).runAgent;
 assert.equal(restarted(config,{apply:true,now:now+86400000}).status,failed.status);
 assert.equal(restarted(config,{now:now+2}).status,failed.status);
 assert.deepEqual(tree(config.outputDir),before);
 assert.equal(fs.existsSync(config.cycle.neutralDir),false);
 assert.throws(()=>main(['once',file,'--apply','--ack-failure','0'.repeat(64)],{now:now+3}),/stopped-check-private/);
 assert.deepEqual(tree(config.outputDir),before);
 fs.writeFileSync(config.cycle.historyFile,sourceBytes);
 const recovered=main(['once',file,'--apply','--ack-failure',failed.eventFingerprint],{now:now+4});
 assert.equal(recovered.status,'research-cycle-completed-not-certified');
 assert.ok(fs.statSync(config.cycle.neutralDir).isDirectory());
 assert.deepEqual(fs.readFileSync(firstFile),firstBytes);
 const files=eventNames(config.outputDir);assert.equal(files.length,2);
 const secondFile=path.join(config.outputDir,files[1]);
 const second=JSON.parse(fs.readFileSync(secondFile,'utf8'));
 assert.equal(second.parentMemory,failed.eventFingerprint);
 assert.equal(second.acknowledgedFailure,failed.eventFingerprint);
 assert.equal(readAgentStatus(config.outputDir).eventFingerprint,recovered.eventFingerprint);
 assert.throws(()=>main(['once',file,'--apply','--ack-failure',failed.eventFingerprint],{now:now+5}),/stopped-check-private/);
 // Rehashing an event cannot erase the required failed-parent acknowledgment.
 second.acknowledgedFailure=null;delete second.fingerprint;second.fingerprint=hash(second);
 const renamed=path.join(config.outputDir,'event-00000002-'+second.fingerprint.slice(0,12)+'.json');
 fs.renameSync(secondFile,renamed);fs.writeFileSync(renamed,JSON.stringify(second));
 assert.equal(readAgentStatus(config.outputDir).status,'blocked-invalid-agent-journal');
});
test('watch stops immediately when execution returns a failed reflection',t=>{
 const {config,file,dir}=setup(t);
 fs.writeFileSync(path.join(dir,'.factor-research-cycle.lock'),'fixture active writer');
 const priorSetTimeout=global.setTimeout,priorNow=Date.now,outputs=[];let scheduled=0;
 global.setTimeout=()=>{scheduled++;return 1;};
 Date.now=()=>now;
 try{
  const watch=main(['watch',file,'--apply'],{emit:value=>outputs.push(value)});
  assert.equal(outputs.length,1);
  assert.equal(outputs[0].status,'failed-stop-and-audit-before-retry');
  assert.equal(scheduled,0);watch.stop();
  assert.equal(fs.existsSync(config.cycle.captureDir),false);
 }finally{global.setTimeout=priorSetTimeout;Date.now=priorNow;}
});
test('watch requires opt-in and bounded interval; aborted watch starts no execution',t=>{
 const {config,file}=setup(t);
 assert.throws(()=>parse(['watch',file]),/explicit-apply/);
 assert.throws(()=>parse(['watch',file,'--apply','--interval','29999']),/minimum/);
 assert.throws(()=>parse(['once',file,'--apply','--interval','30000']),/usage/);
 assert.equal(parse(['watch',file,'--apply']).interval,30000);
 const controller=new AbortController();controller.abort();
 const watch=main(['watch',file,'--apply'],{signal:controller.signal,emit:()=>assert.fail('aborted')});
 watch.stop();assert.equal(fs.existsSync(config.outputDir),false);
 assert.equal(readAgentStatus().status,'unconfigured');
 assert.throws(()=>parse(['watch',file,'--apply','--ack-failure','a'.repeat(64)]),/usage/);
 assert.throws(()=>parse(['once',file,'--ack-failure','a'.repeat(64)]),/requires-explicit-apply/);
 assert.throws(()=>parse(['once',file,'--apply','--ack-failure','invalid']),/ack-rejected/);
 assert.throws(()=>parse(['once',file,'--apply','--ack-failure','a'.repeat(64),'--ack-failure','a'.repeat(64)]),/usage/);
});

test('watch rejects timer-overflow intervals instead of polling every millisecond',()=>{
 assert.throws(()=>parse(['watch','/tmp/agent-config.json','--apply','--interval','2147483648']),/maximum/);
});
test('async cycle keeps agent lock until settled and records failure rather than false success',async t=>{
 const {config}=setup(t),cyclePath=require.resolve('../src/core/factor-daily-research-cycle'),agentPath=require.resolve('../src/core/factor-research-agent');
 const cycle=require(cyclePath),original=cycle.runDailyCycle,cached=require.cache[agentPath];let reject;
 cycle.runDailyCycle=()=>new Promise((resolve,r)=>{reject=r;});delete require.cache[agentPath];const fresh=require(agentPath);
 t.after(()=>{cycle.runDailyCycle=original;require.cache[agentPath]=cached;});
 const pending=fresh.runAgent(config,{apply:true,now});assert.equal(typeof pending.then,'function');assert.equal(fs.existsSync(path.join(config.outputDir,'.factor-agent-kernel-v1.guard')),true);assert.equal(eventNames(config.outputDir).length,0);
 assert.throws(()=>fresh.runAgent(config,{apply:true,now}),/stopped-check-private/);
 reject(Error('model unavailable'));const result=await pending;assert.equal(result.status,'failed-stop-and-audit-before-retry');assert.equal(fs.existsSync(path.join(config.outputDir,'.factor-agent.lock')),false);assert.equal(fresh.readAgentStatus(config.outputDir).status,result.status);
});
test('agent reflection exposes model identity only, excluding private hypothesis',async t=>{
 const {config}=setup(t),cyclePath=require.resolve('../src/core/factor-daily-research-cycle'),agentPath=require.resolve('../src/core/factor-research-agent'),cycle=require(cyclePath),old=cycle.runDailyCycle,cached=require.cache[agentPath];
 cycle.runDailyCycle=()=>Promise.resolve({status:'research-cycle-completed-not-certified',stages:[{stage:'independent-shadow-model',status:'candidate-auto-preregistered',modelName:'qwen3:0.6b',modelDigest:'a'.repeat(64),hypothesis:'private'}]});delete require.cache[agentPath];const fresh=require(agentPath);t.after(()=>{cycle.runDailyCycle=old;require.cache[agentPath]=cached;});
 const value=await fresh.runAgent(config,{apply:true,now});assert.equal(value.modelName,'qwen3:0.6b');assert.equal(value.modelDigest,'a'.repeat(64));assert.equal(JSON.stringify(value).includes('private'),false);assert.equal(fresh.readAgentStatus(config.outputDir).modelName,value.modelName);
});
test('model configuration changes invalidate agent idle memory without exposing config',async t=>{
 const {config}=setup(t),cyclePath=require.resolve('../src/core/factor-daily-research-cycle'),agentPath=require.resolve('../src/core/factor-research-agent'),cycle=require(cyclePath),old=cycle.runDailyCycle,cached=require.cache[agentPath],keys=['V6_LOCAL_LEARNING_MODEL','V6_LOCAL_LEARNING_ENDPOINT','V6_LOCAL_LEARNING_DIGEST'],env=Object.fromEntries(keys.map(k=>[k,process.env[k]]));let calls=0;
 cycle.runDailyCycle=()=>{calls++;return {status:'research-cycle-completed-not-certified',stages:[{stage:'independent-shadow-model',status:'skipped-model-no-change'}]};};delete require.cache[agentPath];const fresh=require(agentPath);t.after(()=>{cycle.runDailyCycle=old;require.cache[agentPath]=cached;for(const k of keys)if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];});
 process.env.V6_LOCAL_LEARNING_MODEL='qwen3:0.6b';process.env.V6_LOCAL_LEARNING_ENDPOINT='http://127.0.0.1:11434';process.env.V6_LOCAL_LEARNING_DIGEST='a'.repeat(64);
 const first=fresh.runAgent(config,{apply:true,now});assert.equal(first.status,'research-cycle-completed-not-certified');assert.equal(fresh.runAgent(config,{apply:true,now}).status,'unchanged');assert.equal(calls,1);
 delete process.env.V6_LOCAL_LEARNING_DIGEST;assert.throws(()=>fresh.runAgent(config,{apply:true,now}),/agent-local-model-digest-required/);process.env.V6_LOCAL_LEARNING_DIGEST='b'.repeat(64);const second=fresh.runAgent(config,{apply:true,now});assert.equal(second.status,'research-cycle-completed-not-certified');assert.equal(calls,2);assert.equal(JSON.stringify(second).includes('127.0.0.1'),false);
});
test('late history needs a timely source before asking for frozen picks',t=>{
 const {config}=setup(t),file=config.cycle.historyFile;
 const history=JSON.parse(fs.readFileSync(file));
 fs.unlinkSync(config.cycle.picksFile);
 assert.equal(runAgent(config,{now}).nextAction,'provide-causal-current-day-picks-and-factor-evidence');
 const later=now+86400000;
 fs.writeFileSync(file,JSON.stringify({...history,observedAt:later-1000}));
 const state=runAgent(config,{apply:true,now:later});
 assert.equal(state.nextAction,'provide-current-day-authorized-source');
 assert.equal(state.sourceDay,null);
 assert.equal(readAgentStatus(config.outputDir).status,'needs-data');
 assert.equal(fs.existsSync(config.cycle.modelDir),false);
});

test('sealed shadow evidence cannot claim production authority or change the agent journal',t=>{
 const {config}=setup(t);
 runAgent(config,{apply:true,now});
 const status=readAgentStatus(config.outputDir),dir=config.cycle.modelDir;
 fs.mkdirSync(dir,{recursive:true});
 for(const flag of ['autoPromotion','eligibleForPromotion','productionStrategyChanged','canNotify',
                    'verifiedLive','shadowOnly','researchOnly']){
  const record={schemaVersion:1,mode:'v6-factor-shadow-evolution-v1',trainingEnd:'2026-09-18',
   canTrade:false,productionWeightsChanged:false,[flag]:!flag.endsWith('Only')};
  const fingerprint=hash(record);
  const file=path.join(dir,'shadow-'+record.trainingEnd+'-'+fingerprint.slice(0,12)+'.json');
  fs.writeFileSync(file,JSON.stringify({...record,fingerprint}),{mode:0o600});
  assert.throws(()=>runAgent(config,{apply:true,now:now+1}),/stopped-check-private/,flag);
  assert.deepEqual(readAgentStatus(config.outputDir),status);
  assert.deepEqual(fs.readdirSync(dir),[path.basename(file)]);
  fs.unlinkSync(file);
 }
 assert.equal(runAgent(config,{apply:true,now:now+2}).eventFingerprint,status.eventFingerprint);
});
