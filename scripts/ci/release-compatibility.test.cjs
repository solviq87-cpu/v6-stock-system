'use strict';
// Linux/Node 22. No platform credentials, production adapters or outbound requests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const {fork, execFileSync} = require('node:child_process');
const {once} = require('node:events');
const {impact} = require('./release-compatibility.cjs');
const root = path.resolve(__dirname, '../..');
const ops = path.join(root, 'docs/operations');
const r2 = path.join(ops, 'fayo-gateway-168-baseline-20261216');
const gate = path.join(ops, 'fayo-release-gates-20261216');
const read = f => fs.readFileSync(f, 'utf8');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const nonce = () => crypto.randomBytes(32).toString('hex');
const hash = obj => sha(JSON.stringify(obj));
const patch = read(path.join(gate, 'next-release.patch'));
const additions = patch.split('\n').filter(s => s.startsWith('+') && !s.startsWith('+++'))
  .map(s => s.slice(1)).join('\n');
function block(from, to) {
  const start = additions.indexOf(from), end = additions.indexOf(to, start + 1);
  assert.ok(start >= 0 && end > start && additions.lastIndexOf(from) === start, from);
  return additions.slice(start, end);
}
function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-compat-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return dir;
}
// Execute the added functions from the actual two-file delta, without
// distributing the private gateway. Only existing host facilities are fixtures.
function moduleFor(dir) {
  const file = path.join(dir, 'gates.cjs');
  const fence = block('function createWriterFence(', '\n}\n') + '\n}';
  const producer = block('  const windowHost = deps', '  async function fullAcceptance(');
  const body = [
    "'use strict';",
    "const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');",
    fence,
    'exports.createWriterFence=createWriterFence;',
    'exports.bind=function({deps,audit,targetDir,workspaceDir,transition,now,canonical,sha256,',
    '  getTask,freezeStatus,baselineDigest,verifyBoundRollbackPlan,f03Identity,BASELINE_FILES,',
    '  f03FileDigest,f03Inside,observedProgram,baselineFingerprint,compareBaseline,fullAcceptance}){',
    producer,
    'return {domains,drainWriters,inspectWindow,verifyTrial,prewriteRecoveryReadiness,',
    '  recheckWindow,certifyRestart,recoverOldRuntime};};'
  ];
  fs.writeFileSync(file, body.join('\n'));
  return require(file);
}
test('all three entry points inherit one contract and the canonical CI runs it before reuse', () => {
  const docs = ['AGENTS.md','V6_BO/AGENTS.md','DEPLOYMENT.md'].map(f => read(path.join(root,f)));
  const blocks = docs.map(d => d.match(/<!-- FAYO-RELEASE-COMPAT -->[\s\S]*?<!-- \/FAYO-RELEASE-COMPAT -->/g));
  assert.ok(blocks.every(b => b?.length === 1 && b[0] === blocks[0][0]));
  assert.equal(blocks[0][0].match(/^\d+\. /gm).length, 10);
  const runner = read(path.join(__dirname,'runner.cjs'));
  assert.match(runner, /if\(cmd==='key'&&suite==='backend'\)require\('\.\/release-compatibility\.cjs'\)\.verify\(root,p\)/);
  assert.ok(runner.indexOf('.verify(root,p)') < runner.indexOf("if(cmd==='key'){"));
  const workflow = read(path.join(root,'.github/workflows/v6-ci.yml'));
  assert.match(workflow,/runner\.cjs key backend[\s\S]+runner\.cjs reuse backend/);
  assert.deepEqual(impact(['auth.js','deploy-gateway','backup','server.js']),Object.keys({
    identity:1,management:1,recovery:1,lifecycle:1,release:1
  }));
  assert.deepEqual(impact(['unclassified.cjs']),['shared dependencies']);
});
test('producer is connected before mutation and rollback cannot end at byte restoration', () => {
  assert.equal(sha(patch), '1c34a4a4e6a73d59830ac570a8ad440b6087ebc68a83b1d1f4e444e9a6a6a41b');
  const order = entries => {
    let i = -1;
    for (const entry of entries) {
      i = additions.indexOf(entry, i+1);
      assert.notEqual(i,-1,entry);
    }
  };
  order(['tx.captureInWindow(', 'tx.prewriteRecoveryReadiness({', 'tx.recheckWindow(recoveryReady,',
    "state:'COMMIT_ATTEMPTED'", "tx.fullAcceptance(", "state:'VALIDATED_PENDING_UNFREEZE'", "state:'PUBLISHED'"]);
  order(['tx.drainWriters(', 'tx.rollbackProgram(', 'tx.recoverOldRuntime(', "state:'ROLLBACK_VALIDATED_PENDING_UNFREEZE'",
    'tx.freezeWrite({active:false', "state='ROLLED_BACK'"]);
  assert.match(additions,/supportsWindow, requireStopped,[^\n]+prewriteRecoveryReadiness/);
  assert.match(additions,/await certifyRestart\(/);
});
test('signed pair survives two updates, an authorized executor change and an exact rollback', async t => {
  const dir = sandbox(t);
  const original = require(path.join(r2,'reference/self-upgrade.js'));
  const repaired = require(path.join(r2,'payload/self-upgrade.js'));
  const key = crypto.generateKeyPairSync('ed25519');
  const keys = {publicKeyPem:key.publicKey.export({type:'spki',format:'pem'}),
    privateKeyPem:key.privateKey.export({type:'pkcs8',format:'pem'})};
  const verifier = original.create(dir, {publicKeyPem:keys.publicKeyPem});
  const files = ['release-tx.js','release-gates.js'];
  const bytes = (v,name) => Buffer.from('module.exports='+JSON.stringify([name,v])+';\n');
  fs.writeFileSync(path.join(dir,'tx/self-upgrade-state.json'),JSON.stringify({version:'1.6.7',applied:[]}));
  files.forEach(f => fs.writeFileSync(path.join(dir,f),bytes('1.6.7',f)));
  const facts = path.join(dir,'facts');
  fs.writeFileSync(facts,'account\nhistory\n');
  for (const v of ['1.6.8','1.6.9']) {
    const producer = repaired.create(dir, {...keys});
    const entries = files.map(f => ({path:f,sha256:sha(bytes(v,f)),size:bytes(v,f).length}));
    const args = {targetVersion:v,files:entries};
    assert.deepEqual(producer.ALLOW_FILES,verifier.ALLOW_FILES);
    if (v==='1.6.9') assert.match(verifier.begin(args).error,/不在可升级基线/);
    const s = producer.begin(args);
    assert.equal(s.ok,true,s.error);
    const sessionId = s.sessionId;
    for(const f of entries) assert.equal(producer.chunk({sessionId,path:f.path,offset:0,
      base64:bytes(v,f.path).toString('base64'),chunkSha256:f.sha256}).ok,true);
    assert.equal(producer.preview({sessionId}).ok,true);
    const foreign = crypto.generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'});
    assert.equal(original.create(dir,{publicKeyPem:foreign}).verifyAuth(sessionId).ok,false);
    assert.equal(verifier.verifyAuth(sessionId).ok,true);
    assert.equal((await verifier.commit({sessionId,confirm:false})).ok,false);
    const receipt = await verifier.commit({sessionId,confirm:true});
    assert.equal(receipt.ok,true,receipt.error);
    assert.equal(verifier.version().currentVersion,v);
    assert.equal(producer.begin(args).ok,false);
    assert.equal(verifier.verifyAuth(sessionId).ok,false);
    for(const f of files)assert.deepEqual(fs.readFileSync(path.join(dir,f)),bytes(v,f));
    if(v==='1.6.9'){
      fs.appendFileSync(facts,'new record\n');
      assert.equal((await verifier.rollback({backup:receipt.backup,confirm:true})).ok,true);
      assert.equal(verifier.version().currentVersion,'1.6.8');
      for(const f of files)assert.deepEqual(fs.readFileSync(path.join(dir,f)),bytes('1.6.8',f));
      assert.equal(read(facts),'account\nhistory\nnew record\n');
    }
  }
});
test('drain closes admission synchronously, awaits pending writes and permits only owner resumption', async t => {
  const dir=sandbox(t), log=path.join(dir,'ledger');
  const {createWriterFence}=moduleFor(dir);
  const fence=createWriterFence({id:'one',flush:()=>sha(read(log))});
  let complete;
  const op=fence.run(()=>new Promise(resolve=>{complete=()=>{fs.writeFileSync(log,'saved',{flush:true});resolve();};}));
  const req={id:'one',challenge:nonce(),binding:nonce(),deadline:Date.now()+5000};
  const result=fence.prepare(req);
  assert.equal(fence.closed,true);
  assert.throws(()=>fence.run(()=>{}),/ADMISSION_CLOSED/);
  await assert.rejects(fence.resume(req),/DENIED/);
  complete();await op;
  const ack=await result;
  assert.deepEqual([ack.initial,ack.pending,ack.completed,ack.flushed],[1,0,1,sha('saved')]);
  await assert.rejects(fence.resume({...req,challenge:nonce()}),/DENIED/);
  await fence.resume(req);
  await fence.run(()=>fs.appendFileSync(log,' again'));
  assert.equal(read(log),'saved again');
});
test('a failed write or flush cannot produce quiescence',async t=>{
  const {createWriterFence}=moduleFor(sandbox(t));
  for(const fail of ['write','flush']){
    const writer=createWriterFence({id:'one',flush:()=>null});
    const op=writer.run(()=>{if(fail==='write')throw Error('disk error');});
    const ack=writer.prepare({id:'one',challenge:nonce(),binding:nonce(),deadline:Date.now()+5000});
    await Promise.allSettled([op]);
    await assert.rejects(ack,fail==='write'?/WRITES_NOT_FINISHED/:/FLUSH_NOT_VERIFIED/);
    assert.equal(writer.closed,true);
  }
});
const tick=pid=>read('/proc/'+pid+'/stat').split(') ')[1].split(' ')[19];
async function scenario(t, fault) {
  const dir=sandbox(t), tree=path.join(dir,'v6-fayo');
  const {bind}=moduleFor(dir);
  fs.mkdirSync(path.join(tree,'public/nova'),{recursive:true});
  const local=name=>path.join(tree,name);
  const program=version=>[
    "const fs=require('node:fs'),crypto=require('node:crypto');",
    "const hash=b=>crypto.createHash('sha256').update(b).digest('hex');",
    "const version="+JSON.stringify(version)+";",
    "const entry=fs.readFileSync('public/nova/tianshu.html');",
    "const serverSha256=hash(fs.readFileSync('server.js'));",
    "const fence=require('../gates.cjs').createWriterFence({id:'app',flush:()=>hash(fs.readFileSync('pushlog.json'))});",
    "const http=require('node:http').createServer((req,res)=>res.end(req.url==='/api/lock/status'?",
    "  JSON.stringify({pid:process.pid,version,serverSha256}):entry));",
    "http.listen(0,'127.0.0.1',()=>process.send(http.address().port));",
    "process.on('message',async r=>{",
    " const op=fence.run(async()=>{await new Promise(resolve=>setTimeout(resolve,10));",
    "   fs.appendFileSync('pushlog.json','pending record\\n',{flush:true});});",
    " const proof=fence.prepare({...r,id:'app'});await op;process.send(await proof);",
    "});process.on('disconnect',()=>http.close());"
  ].join('\n');
  const entry='public/nova/tianshu.html';
  const accounts=['config.json','access.json','learnall.json','pushlog.json'];
  const names=['server.js',entry];
  const descriptor=bytes=>({exists:true,bytes:Buffer.byteLength(bytes),sha256:sha(bytes)});
  const file=name=>descriptor(fs.readFileSync(local(name)));
  for(const name of accounts)fs.writeFileSync(local(name),'original '+name+'\n');
  const before=[program('one'),'old entry'], after=[program('two'),'new entry'];
  names.forEach((name,i)=>fs.writeFileSync(local(name),before[i]));
  const files=names.map((name,i)=>({path:name,before:file(name),expectedAfter:descriptor(after[i])}));
  const sessionId=nonce(),targetSha=sha(after[0]).slice(0,40),taskId=nonce();
  const binding={sessionId,targetSha,taskId};
  const plan={binding,files};
  const archive='backup.tar', archivePath=path.join(dir,archive);
  const manifestDigest=hash(files.map(f=>[f.path,f.expectedAfter.bytes,f.expectedAfter.sha256]));
  const lease=nonce(),heldSince=Date.now(), validUntil=heldSince+60000;
  let child, port, state, stopped=0, activeChallenge;
  async function start(){
    child=fork('server.js',[],{cwd:tree,env:{PATH:process.env.PATH},execArgv:[],silent:true});
    [port]=await once(child,'message',{signal:AbortSignal.timeout(8000)});
    state='drained-and-fenced';
  }
  async function stop(){
    if(!child?.connected)return;
    const exit=once(child,'exit',{signal:AbortSignal.timeout(8000)});
    child.disconnect();await exit;state='stopped';stopped++;
  }
  t.after(stop);
  await start();
  const oldPid=child.pid,oldStartTicks=tick(oldPid);
  state='running';
  const audit=require(path.join(r2,'reference/audit.js')).createAudit({
    logFile:path.join(dir,'audit.jsonl'),keyHex:nonce()
  });
  const task={id:taskId,sessionId,targetSha,state:'CREATED'};
  const baselineFingerprint=()=>{
    const files=Object.fromEntries(accounts.map(f=>[f,file(f)]));
    return {files,digest:hash(files),history:read(local('pushlog.json'))};
  };
  const business=async()=>({ok:true,readOnly:true,view:'consistency',lockStatus:{locked:false,isLockPage:false},
    sources:{consistency:{accountFingerprint:{files:accounts.map(source=>({source,present:true,...file(source)}))}}}});
  const http=async name=>{
    const response=await fetch('http://127.0.0.1:'+port+name,{signal:AbortSignal.timeout(5000)});
    assert.equal(response.status,200);return response.text();
  };
  const identity=async()=>JSON.parse(await http('/api/lock/status'));
  async function inspectRuntime(){
    const live=await identity(), pc=descriptor(await http('/')),mobile=descriptor(await http('/m'));
    return {limitedChecksPassed:live.pid===child.pid&&live.serverSha256===file('server.js').sha256,
      checks:{identity:live,pc:{http:200,...pc},mobile:{http:200,...mobile},
        apiHealth:{http:200,valid:true,version:live.version},continuity:{noDataLoss:baselineFingerprint().digest===task.baseline.digest},
        process:{observations:[{pid:child.pid,startTicks:tick(child.pid)}]}}};
  }
  const manifest=where=>hash(names.map(name=>[name,descriptor(fs.readFileSync(path.join(where,name)))]));
  const readings=where=>gateApi.domains.map(id=>({id,digest:id==='program'?manifest(where):sha(read(path.join(where,id)))}));
  let projection;
  const host={
    inspect:()=>({sessionId,targetSha,manifestDigest,version:'two',executorPid:process.pid,
      lease,heldSince,validUntil,scope:'all-authoritative-writers',admission:'closed',
      inFlight:0,outstandingWrites:0,oldPid,oldStartTicks,
      writers:[{id:'app',state,pending:0,pid:child.pid,startTicks:state==='stopped'?null:tick(child.pid)}]}),
    async drain(req){assert.equal(req.challenge,activeChallenge);await stop();return {ok:true,challenge:req.challenge};},
    async activate(){await start();return {ok:true};},
    async exercise(req,copy){
      const restored=readings(copy),live=readings(tree);
      const beforeLoaded=sha(read(path.join(copy,'server.js')));
      names.forEach((f,i)=>fs.writeFileSync(path.join(copy,f),after[i]));
      const installed=readings(copy),afterLoaded=sha(read(path.join(copy,'server.js')));
      const probe=hash([req.challenge,'notification-ledger']);
      fs.appendFileSync(path.join(copy,'notification-ledger'),probe);
      const added=readings(copy);
      execFileSync('tar',['-xf',archivePath,'-C',path.dirname(copy),...names.map(n=>'v6-fayo/'+n)]);
      const reverted=readings(copy);
      projection=req.roots.map((row,i)=>({id:row.id,rootDigest:hash(row),readerDigest:beforeLoaded,
        live:live[i].digest,restored:restored[i].digest,candidate:installed[i].digest,
        withAddition:added[i].digest,rollback:reverted[i].digest,
        probeDigest:row.id==='notification-ledger'?probe:null,environmentDigest:sha('fixture'),
        restoredEnvironmentDigest:sha('fixture')}));
      if(fault==='stale program')projection[0].candidate=projection[0].live;
      if(fault==='loss')projection.find(r=>r.probeDigest).rollback=sha('lost');
      return {...req,beforeLoaded,afterLoaded,rollbackLoaded:sha(read(path.join(copy,'server.js'))),
        programBefore:restored[0].digest,programAfter:installed[0].digest,programRolledBack:reverted[0].digest,
        readings:projection};
    },
    async observe(r){
      const live=await identity();
      return {...r,pid:child.pid,startTicks:tick(child.pid),targetSha,httpOwnerPid:live.pid,
        loadedVersion:live.version,serverSha256:live.serverSha256,
        readings:readings(tree).map((reading,i)=>({...reading,rootDigest:projection[i].rootDigest,
          environmentDigest:projection[i].environmentDigest}))};
    }
  };
  host.drain.prepare=async request=>{
    activeChallenge=request.challenge;
    const answer=once(child,'message',{signal:AbortSignal.timeout(5000)});
    child.send(request);
    const [ack]=await answer;
    state='drained-and-fenced';
    assert.equal(ack.flushed,file('pushlog.json').sha256);
    if(fault==='replay')ack.challenge=nonce();
    return [ack];
  };
  const deps={releaseWindow:host};
  const gateApi=bind({deps,audit,targetDir:tree,workspaceDir:dir,
    transition:(id,patch)=>{assert.equal(id,taskId);return Object.assign(task,patch);},
    now:()=>Date.now(),canonical:JSON.stringify,sha256:sha,getTask:()=>({task}),
    freezeStatus:()=>({valid:true,active:true,owner:'release:'+taskId}),baselineDigest:hash,
    verifyBoundRollbackPlan:t=>t.rollbackPlan.canonicalPlan,f03Identity:st=>String(st.ino),
    BASELINE_FILES:accounts,f03FileDigest:name=>descriptor(fs.readFileSync(name)),
    f03Inside:(parent,f)=>f.startsWith(parent+'/'),observedProgram:name=>({path:name,...file(name)}),
    baselineFingerprint,compareBaseline:(a,b)=>({noDataLoss:b.history.startsWith(a.history)&&
      accounts.slice(0,-1).every(name=>a.files[name].sha256===b.files[name].sha256)}),fullAcceptance:inspectRuntime});
  assert.equal(gateApi.domains.length,18);
  for(const domain of gateApi.domains.slice(1))fs.writeFileSync(local(domain),domain+' record');
  const drain=gateApi.drainWriters(binding,'before-backup',()=>true);
  if(fault==='replay'){
    await assert.rejects(drain,/DRAIN_UNBOUND/);
    assert.equal(stopped,0);assert.equal(fs.existsSync(archivePath),false);return;
  }
  const captured=await drain;
  assert.equal(stopped,1);
  assert.match(read(local('pushlog.json')),/pending record/);
  execFileSync('tar',['-cf',archivePath,'-C',dir,'v6-fayo']);
  const stat=fs.statSync(archivePath);
  const count=execFileSync('tar',['-tf',archivePath],{encoding:'utf8'}).trim().split('\n').length;
  Object.assign(task,{state:'ROLLBACK_PLAN_BOUND',baseline:baselineFingerprint(),backupName:archive,
    backupSha256:sha(fs.readFileSync(archivePath)),backupBytes:stat.size,backupMtime:stat.mtime.toISOString(),
    rollbackPlan:{digest:hash(plan),canonicalPlan:plan,backupProgramCheck:{archiveIdentity:String(stat.ino),archiveMembers:count}}});
  const ref={taskId,planDigest:hash(plan),baseline:task.baseline,
    capture:{backup:archive,sha256:task.backupSha256,evidence:captured.evidence,seal:captured.seal}};
  // Original archive API shape on disposable local data. No flags from the caller.
  fs.writeFileSync(path.join(dir,'ops-extended.js'),"exports.create=(a,b,deps)=>deps.archive;");
  const archiveApi={
    verifyAny(){
      const buf=fs.readFileSync(archivePath);
      const members=execFileSync('tar',['-tf',archivePath],{encoding:'utf8'}).trim().split('\n');
      return {ok:true,sha256:sha(buf),tarIntegrity:members.length===count,bytes:buf.length,fileCount:members.length};
    },
    restoreAny(){
      const drillDir=fs.mkdtempSync(path.join(dir,'copy-'));
      execFileSync('tar',['-xf',archivePath,'-C',drillDir]);
      const copy=path.join(drillDir,'v6-fayo');
      const all=fs.readdirSync(copy,{recursive:true,withFileTypes:true});
      const dirs=all.filter(x=>x.isDirectory()).length;
      const complete=all.length+1===count;
      const domainRoots=gateApi.domains.map(id=>{
        const file=path.join(copy,id==='program'?'server.js':id);
        const valid=fs.statSync(file).isFile()&&file===fs.realpathSync(file);
        return {id,roots:[{valid,insideTarget:true,exists:valid,pathIsPhysical:valid,physicalInsideTarget:true,
          completeDirectorySelection:complete,archiveMemberCount:1,restoredMemberCount:1,pathSha256:sha(file)}]};
      });
      return {ok:complete,drillDir,domainRoots,backup:archive,archive:{sha256:sha(fs.readFileSync(archivePath)),members:count},
        directories:{'.':{complete}},restoredManifest:{complete,files:all.length-dirs,sha256:manifest(copy)},
        restoredDirectoryManifest:{complete,directories:dirs+1},originalReaders:{rejectedReaders:0}};
    }
  };
  deps.archive=archiveApi;
  const ticket=await gateApi.prewriteRecoveryReadiness(ref);
  if(fault){
    assert.equal(ticket.ok,false);
    assert.equal(ticket.reason, fault==='loss'?'CONSUMER_OR_PRESERVATION_FAILED':'PROGRAM_TRIAL_MISMATCH');
    assert.equal(read(local('server.js')),before[0]);return;
  }
  assert.equal(ticket.ok,true,ticket.reason);
  assert.throws(()=>gateApi.recheckWindow({...ticket},'ROLLBACK_PLAN_BOUND'),/NO_INTERNAL_PROOF/);
  task.prewriteEvidence=ticket.evidenceDigest;
  task.state='RESTART_REQUESTED';
  names.forEach((f,i)=>fs.writeFileSync(local(f),after[i]));
  await start();
  const {checks,limitedChecksPassed}=await inspectRuntime();
  await assert.rejects(gateApi.certifyRestart(ticket,{...checks,mobile:{...checks.mobile,sha256:sha('old')}},
    limitedChecksPassed,business),/FORMAL_ENTRY_MISMATCH/);
  const accepted=await gateApi.certifyRestart(ticket,checks,limitedChecksPassed,business);
  assert.equal(accepted.loadedProgramIdentityCertified,true);
  assert.equal(accepted.ok,true);assert.equal(audit.verifyChain().ok,true);
  // Exercise a rejected activation via a fresh stop, program-only restore
  // and a new listener. A record completed during the stop must survive.
  await gateApi.drainWriters(binding,'rollback',()=>true,captured.seal);
  const stoppedBaseline=baselineFingerprint();
  assert.equal(stoppedBaseline.history,task.baseline.history+'pending record\n');
  execFileSync('tar',['-xf',archivePath,'-C',dir,...names.map(n=>'v6-fayo/'+n)]);
  task.rollback={backupSha256:task.backupSha256,
    programDiskRestored:names.every((n,i)=>file(n).sha256===files[i].before.sha256)};
  task.state='PROGRAM_RESTORED_PENDING_RUNTIME_VALIDATION';
  const restored=await gateApi.recoverOldRuntime(ticket,stoppedBaseline,business);
  assert.equal(restored.pid,child.pid);
  assert.equal(restored.version,'one');
  assert.equal(read(local('pushlog.json')),stoppedBaseline.history);
  assert.equal(audit.verifyChain().ok,true);
  await stop();
}
for(const fault of ['replay','stale program','loss',null])
  test('candidate transaction '+(fault||'reaches acceptance with distinct programs'),{timeout:30000}, t=>scenario(t,fault));

// WorkBuddy keeps the original adapter private. Pin the exact handoff before
// loading either side of its isolated writer-selection change. No app port.
function adapterHandoff() {
  const zip = path.join(gate, 'FAYO-1136-isolated.zip');
  assert.equal(sha(fs.readFileSync(zip)), 'c84ca91469091639178971a66a46b98426130f6ec6cb38df1bc56b6abfdb7b1f');
  const member = name => execFileSync('unzip', ['-p',zip,name], {maxBuffer:128*1024});
  const receipt = JSON.parse(member('results.json'));
  const delta = member('isolated-only.patch');
  assert.equal(sha(delta),'d826ae25744303965aa8d3023b5ceef1bc2dfab4c4faa69ef12eaa3e9e547007');
  assert.equal(receipt.hashes['isolated-only.patch'],sha(delta));
  assert.equal(receipt.hashes['wb-adapter-1136.cjs'],'2c98cc0623e3914d86359ec6637179a2b9482d7ac91e96e956ebecd06ccef898');
  assert.equal(receipt.hashes['isolated-fixed.cjs'],'e47e1bdb88fedf7e226f4231cab476f2fb45067e7109418c1c8995ca920c022c');
  assert.equal(receipt.hashes['release.patch'],sha(patch));
  return {member,receipt,lines:delta.toString('utf8').split('\n')};
}
test('WorkBuddy handoff preserves the failure and four distinct isolated outcomes',()=>{
  const {member,receipt}=adapterHandoff();
  function loadLog(name){
    const content=member(name);
    assert.equal(sha(content),receipt.hashes[name]);
    return JSON.parse(content);
  }
  const original=loadLog('original-badpage.result.json').badPage;
  assert.equal(original.error,'WINDOW_OR_PROOF_LOST');
  assert.equal(original.freezeActiveAfter,true);
  const baseline=loadLog('isolated-original.result.json');
  assert.equal(baseline.valid.ok,true);
  assert.equal(baseline.restartDenied.state,'ROLLED_BACK');
  const {valid,badPage,restartDenied,replayedAck}=loadLog('isolated-fixed.result.json');
  assert.equal(valid.taskState,'PUBLISHED');
  assert.equal(valid.ok,true);
  assert.equal(valid.resumed,true);
  assert.equal(badPage.acceptanceReason,'FORMAL_ENTRY_MISMATCH');
  assert.equal(badPage.mainWriterOps.prepareCalls,2);
  assert.equal(restartDenied.mainWriterOps.prepareCalls,1);
  for(const result of [badPage,restartDenied]){
    assert.equal(result.ok,false);
    assert.equal(result.taskState,'ROLLED_BACK');
    assert.equal(result.rollbackRuntimeValidated,true);
    assert.equal(result.freezeActiveAfter,false);
    assert.equal(result.resumed,true);
  }
  assert.equal(replayedAck.gate,'DRAIN_UNBOUND');
  assert.equal(replayedAck.mainWriterOps.activations,0);
  assert.equal(replayedAck.freezeActiveAfter,true);
});
test('a stopped writer cannot hide a live replacement or authorize its writes',{timeout:20000},async t=>{
  const {lines}=adapterHandoff(), dir=sandbox(t);
  const first=lines.findIndex(l=>l.trim()==='inspect(binding){');
  const last=lines.findIndex((l,i)=>i>first&&l.startsWith('+        __diag.push('));
  assert.ok(first>0&&last>first);
  function selector(sign,name){
    const body=lines.slice(first,last+1).filter(l=>l.startsWith(sign)).map(l=>l.slice(1)).join('\n');
    assert.match(body,/const wState=/);
    const source=path.join(dir,name+'.cjs');
    fs.writeFileSync(source,[
      "'use strict';",
      'module.exports=({previous,running,sealed,held,ticks})=>{',
      'const __diag=[],reads=1;',body,
      'return {writerPid,wState};','};'
    ].join('\n'));
    return require(source);
  }
  const old=selector('-','previous'), fixed=selector('+','corrected');
  const entry=path.join(dir,'child.cjs');
  fs.writeFileSync(entry,"process.on('message',()=>{});process.send('ready');");
  const children=[];
  async function stop(child){
    if(child.exitCode!==null||child.signalCode)return;
    const done=once(child,'exit',{signal:AbortSignal.timeout(4000)});
    if(child.connected)child.disconnect();
    await done;
  }
  t.after(async()=>{for(const child of children)await stop(child);});
  async function start(){
    const child=fork(entry,[],{cwd:dir,execArgv:[],env:{PATH:process.env.PATH},silent:true});
    children.push(child);
    const [message,handle]=await once(child,'message',{signal:AbortSignal.timeout(4000)});
    assert.equal(message,'ready');
    assert.equal(handle,undefined);
    return child;
  }
  const previous=await start();
  const sealed={child:previous,pid:previous.pid,startTicks:tick(previous.pid)};
  const running=await start();
  const ctx={previous,running,sealed,held:new Map(),ticks:tick};
  assert.throws(()=>fixed(ctx),/MULTIPLE_LIVE_WRITERS/);
  await stop(previous);
  assert.equal(old(ctx).wState,'stopped');
  assert.deepEqual(fixed(ctx),{writerPid:running.pid,wState:'running'});
  ctx.held.set(running,{pid:running.pid,startTicks:'mismatch'});
  assert.equal(fixed(ctx).wState,'running');
  ctx.held.set(running,{pid:running.pid,startTicks:tick(running.pid)});
  assert.deepEqual(fixed(ctx),{writerPid:running.pid,wState:'drained-and-fenced'});
  await stop(running);
  assert.deepEqual(fixed(ctx),{writerPid:null,wState:'stopped'});
});
