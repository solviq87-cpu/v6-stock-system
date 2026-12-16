'use strict';
// Isolated integration tests. Ephemeral keys, disposable ledger, loopback only.
// Never run in the service tree. This file is NOT a production adapter.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {fork,execFileSync}=require('node:child_process');
const {once}=require('node:events'), assert=require('node:assert/strict'), test=require('node:test');
const join=path.join, base=path.resolve(__dirname,'..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function canonical(v) {
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return JSON.stringify(v);
}
const digest=v=>sha(canonical(v));
const read=p=>fs.readFileSync(p,'utf8');
const json=p=>JSON.parse(read(p));
const ensure=p=>fs.mkdirSync(p,{recursive:true});
function write(p,v){ensure(path.dirname(p));fs.writeFileSync(p,typeof v==='string'?v:JSON.stringify(v));}
const stamp=pid=>read('/proc/'+pid+'/stat').split(') ')[1].split(' ')[19];
const env={PATH:process.env.PATH,LANG:'C.UTF-8'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function app(){
  const APP_VER = 'VERSION',version=APP_VER; // api/deploy-gw (isolated marker only)
  const fs=require('fs'),crypto=require('crypto');
  const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
  const port=Number(process.env.ISOLATED_TEST_PORT);
  const fence=require(process.env.FENCE_PATH).createWriterFence({id:'fixture-only',flush(){
    if(process.env.FIXTURE==='flushFail')throw Error('flush');
    const fd=fs.openSync('config.json','r+');
    try{fs.fsyncSync(fd);return hash(fs.readFileSync(fd));}finally{fs.closeSync(fd);}
  }});
  const api=require('http').createServer((req,res)=>{
    res.setHeader('Content-Type','application/json');
    if(req.url==='/'||req.url==='/m'){
      res.setHeader('Content-Type','text/html');
      return res.end(req.url==='/m' && version==='20261102ab' && process.env.FIXTURE==='wrongPage' ?
        '<html>previous entry</html>':fs.readFileSync('public/nova/tianshu.html'));
    }
    if(req.url==='/api/lock/status'){
      const mode=version==='20261102ab'?process.env.FIXTURE:'';
      if(mode==='locked')return res.end(JSON.stringify({locked:true,needPassword:true}));
      if(mode==='badJSON')return res.end('<html>200</html>');
      return res.end(JSON.stringify({appVer:mode==='staleVersion'?'20261001aa':version,
        hasPassword:true,pushRole:'primary',pid:process.pid}));
    }
    res.writeHead(404);res.end();
  });
  api.listen(port,'127.0.0.1',()=>process.send('ready'));
  process.on('message',async ({challenge,ids,add,prepare})=>{
    if(prepare){
      try{
        const op=fence.run(async()=>{
          await new Promise(r=>setTimeout(r,12));
          fs.writeFileSync('config.json',fs.readFileSync('config.json'));
        });
        const done=fence.prepare(prepare);
        let denied=false;
        try{fence.run(()=>fs.writeFileSync('late','invalid'));}catch(e){denied=e.code==='WRITE_ADMISSION_CLOSED';}
        if(!denied)throw Error('late admission');
        await op;
        return process.send(await done);
      }catch(e){return process.send({error:e.message});}
    }
    const ledger={};
    for(const id of ids){
      const file='data/isolation/'+id+'.json';
      const records=JSON.parse(fs.readFileSync(file));
      if(!Array.isArray(records))throw Error('fixture data shape');
      if(add && id==='notification-ledger') {
        if(port!==0)throw Error('write to non-trial app');
        records.push(hash(JSON.stringify([challenge,id])));
        fs.writeFileSync(file,JSON.stringify(records));
      }
      ledger[id]=records;
    }
    process.send({challenge,ledger,version,pid:process.pid,
      serverSha256:hash('('+app.toString()+')();\n')});
  });
  process.on('disconnect',()=>api.close());
}
const source=v=>'('+app.toString().replace('VERSION',v)+')();\n';
const hook='function handle(req,res,u,body) {';
const mountBlock='  // ===== 部署网关挂载（2026-12-04 负责人授权：完全开放 · 双方同权）=====\n  // api/deploy-gw\n  // ===== 部署网关挂载结束 =====';
function withMount(bytes) {return bytes.replace(hook,hook+'\n'+mountBlock+'\n');}
const version='20261102ab';
const ids='program settings two-notification-settings manual-holdings paper-authority paper-companion watchlists workspace model-forecasts shortline adaptive original-freezes close-review notification-ledger risk-and-evidence model-and-learning research-source-history platform-records'.split(' ');
async function ask(child,challenge,add=false){
  const answer=once(child,'message',{signal:AbortSignal.timeout(4000)});
  child.send({challenge,ids,add});
  const [reply]=await answer;assert.equal(reply.challenge,challenge);return reply;
}
async function stop(p){
  if(!p||p.exitCode!==null||p.signalCode)return;
  const done=once(p,'exit',{signal:AbortSignal.timeout(4000)});
  if(p.connected)p.disconnect();await done;
}
const descriptor=b=>({exists:true,bytes:Buffer.byteLength(b),sha256:sha(b)});

async function scenario(mode) {
  const mk=v=>mode==='mount'?source(v).replace('// api/deploy-gw (isolated marker only)',hook+'\n  }'):source(v);
  let next=mk('20261102ab');
  let old=mode==='mount'?withMount(mk('20261101aa')):mk('20261101aa');
  const effective=mode==='mount'?withMount(next):next;
  let targetSha=crypto.createHash('sha1').update(next).digest('hex');
  const space=fs.mkdtempSync(join(base,'validation','run-'));
  const target=join(space,'v6-fayo'),gw=join(target,'deploy-gateway');
  const live=join(target,'server.js'),children=[];
  let running, committed=0, starts=0, reads=0, stampBefore;
  async function start(dir,port=0) {
    const p=fork('server.js',[],{cwd:dir,execArgv:[],env:{...env,FENCE_PATH:join(gw,"release-tx.js"),FIXTURE:mode,ISOLATED_TEST_PORT:String(port)},stdio:['ignore','ignore','inherit','ipc']});
    children.push(p);
    const [msg]=await once(p,'message',{signal:AbortSignal.timeout(5000)});
    assert.equal(msg,'ready');return p;
  }
  try{
    ensure(gw);
    for(const folder of ['deps','candidate'])fs.cpSync(join(base,folder),gw,{recursive:true});
    const g=n=>require(join(gw,n));
    write(join(target,'fixture-marker'),space);write(live,old);write(join(target,'package.json'),{name:'offline'});
    for(const f of ['config','access','paper','review','learn_history','sentinel_log','learnall','pushlog','durable/pushlog'])
      write(join(target,f+'.json'),[{id:1}]);
    write(join(target,'config.json.guard'),'isolated');
    for(const id of ids)write(join(target,'data/isolation',id+'.json'),[id]);
    write(join(target,'src/server/user-config-store.js'),'exports.openUserConfigStore=p=>({verify:()=>JSON.parse(require("fs").readFileSync(p)).length})');
    write(join(target,'src/server/access-settings.js'),'exports.readPersistedPrincipalIdentity=p=>JSON.parse(require("fs").readFileSync(p))[0].id');
    write(join(target,'src/server/feishu-settings.js'),'exports.routeDiagnostics=(c,e,k)=>({channel:k,configured:false})');
    if(mode==='noReader')fs.unlinkSync(join(gw,'business-acceptance.js'));
    const sessions=g('sessions'), ops=g('ops-extended').create(target,space,{});
    const declaration={path:'server.js',size:Buffer.byteLength(next),sha256:sha(next)};
    const entry='public/nova/tianshu.html', html='<html>formal isolated fixture</html>';
    write(join(target,entry),html);
    const files=[declaration,{path:entry,size:Buffer.byteLength(html),sha256:sha(html)}];
    if(mode==='scale')for(let n=0;n<1706;n++){
      const path='public/fixture-'+String(n).padStart(4,'0')+'.txt';
      const body='isolated-'+n;
      write(join(target,path),body);
      files.push({path,size:body.length,sha256:sha(body)});
    }
    files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
    const programDigest=dir=>digest(files.map(f=>[f.path,descriptor(read(join(dir,f.path)))]));
    let manifestDigest=digest(files.map(f=>[f.path,f.size,f.sha256]));
    let sessionVersion=mode==='revision'?'tianshu-release-1':version;
    let {sessionId}=sessions.begin(space,{files,version:sessionVersion,targetSha},target);
    assert.ok(sessionId);
    assert.ok(sessions.chunk(space,{sessionId,path:'server.js',offset:0,b64:Buffer.from(next).toString('base64')}).ok);
    let previous=await start(target);
    let oldPid=previous.pid,oldStartTicks=stamp(oldPid);
    const managed=!['unbound','auth','noConfirm','brokenAudit','absent'].includes(mode);
    if(!managed)await stop(previous);
    let heldSince=Date.now()-5, lease=crypto.randomUUID();
    const exclusive=join(space,'exclusive');
    fs.writeFileSync(exclusive,lease,{flag:'wx'});
    const b=managed?{}:await ops.createBackup({confirm:true,label:'fixture'});
    if(!managed)assert.ok(b.ok,JSON.stringify(b).slice(0,400));
    const args={confirm:true,targetSha,sessionId};
    if(!managed)Object.assign(args,{backupName:b.backup,backupSha256:b.sha256});
    let trial=join(space,'trial'),copy=join(trial,'v6-fayo');
    let projection;
    let sealed;
    const host={
      async activate({phase}){
        starts++;
        if(mode==='restartDenied'&&phase!=='restore')return {ok:false};
        if(mode==='wrongHash'&&phase!=='restore')write(join(target,'pushlog.json'),[{id:1},{id:2}]);
        running=await start(target,3000);
        if(mode==='leaseAfter')write(exclusive,crypto.randomUUID());
        return {ok:true};
      },
      async drain({phase,challenge}){
        if(phase==='before-backup'){
          const frozen=gates.tx.freezeStatus();
          assert.ok(frozen.active&&frozen.owner.startsWith('release:'));
          if(mode!=='captureBusy')await stop(previous);
          if(mode==='drainDenied')return {ok:false};
          if(mode==='newWriter')await start(target);
          return {ok:true,challenge};
        }
        if(mode==='drainFailure')throw Error('not quiet');
        await stop(running);return {ok:true,challenge};
      },
      inspect(binding){
        if(managed&&binding.backupName){
          b.backup=binding.backupName;b.sha256=binding.backupSha256;
        }
        reads++;
        const active=previous.exitCode===null?previous:running&&running.exitCode===null?running:null;
        return {sessionId,targetSha,lease:read(exclusive),heldSince,validUntil:heldSince+120000,
          admission:'closed',inFlight:mode==='busy'?1:0,outstandingWrites:0,executorPid:process.pid,
          scope:'all-authoritative-writers',writers:[{id:'fixture-only',pid:active?.pid,startTicks:active?stamp(active.pid):null,pending:mode==='pending'?1:0,
            state:!active?'stopped':active===previous&&sealed!==active?'running':'drained-and-fenced'}],
          oldPid,oldStartTicks,version:sessionVersion,backupSha256:b.sha256,
          manifestDigest};
      },
      async exercise(r,isolatedRoot){
        ensure(trial);
        const archive=join(space,b.backup);
        assert.equal(sha(fs.readFileSync(archive)),b.sha256);
        fs.cpSync(isolatedRoot,copy,{recursive:true});
        const before=programDigest(copy),oldCopy=await start(copy);
        const original=await ask(oldCopy,r.challenge);await stop(oldCopy);
        const src=join(copy,'server.js');
        fs.copyFileSync(join(space,'.deploy-session-'+sessionId,'files/server.js'),src);
        if(mode==='mount')write(src,withMount(read(src)));
        const after=programDigest(copy),candidate=await start(copy);
        const installed=await ask(candidate,r.challenge);
        const added=await ask(candidate,r.challenge,true);
        await stop(candidate);
        execFileSync('tar',['-xzf',archive,'-C',trial,'v6-fayo/server.js']);
        const rolled=programDigest(copy),reverted=await start(copy);
        const check=await ask(reverted,r.challenge);await stop(reverted);
        projection=r.roots.map(root=>{
          const id=root.id;
          return {id,rootDigest:digest(root),readerDigest:sha(old),
            live:digest(json(join(target,'data/isolation',id+'.json'))),
            restored:digest(original.ledger[id]),candidate:digest(installed.ledger[id]),
            withAddition:digest(added.ledger[id]),rollback:digest(check.ledger[id]),
            probeDigest:id==='notification-ledger'?check.ledger[id].at(-1):null,environmentDigest:digest(env),restoredEnvironmentDigest:digest(env)};
        });
        const prog=projection.find(row=>row.id==='program');
        Object.assign(prog,{live:programDigest(target),restored:before,candidate:after,
          withAddition:after,rollback:rolled});
        if(mode==='oldProgram')prog.candidate=before;
        if(mode==='missing')projection.pop();
        if(mode==='loss')projection.find(r=>r.id==='notification-ledger').rollback=sha('changed');
        if(mode==='changed')write(join(target,'access.json'),[{id:2}]);
        if(mode==='lease')write(exclusive,crypto.randomUUID());
        if(mode==='stage')write(join(space,'.deploy-session-'+sessionId,'files/server.js'),old);
        return {challenge:mode==='stale'?'prior':r.challenge,bindingDigest:r.bindingDigest,
          backupSha256:sha(fs.readFileSync(archive)),restoredManifest:r.restoredManifest,
          beforeLoaded:original.serverSha256,afterLoaded:installed.serverSha256,
          rollbackLoaded:check.serverSha256,programBefore:before,programAfter:after,
          programRolledBack:rolled,readings:projection};
      },
      async observe(r){
        const reply=await ask(running,r.challenge);
        const api=await (await fetch('http://127.0.0.1:3000/api/lock/status')).json();
        const readings=projection.map(({id,rootDigest,environmentDigest})=>({
          id,rootDigest,environmentDigest,digest:id==='program'?programDigest(target):digest(reply.ledger[id])}));
        if((mode==='postLoss'||mode==='drainFailure')&&r.phase!=='restore')readings[0].digest=sha('lost');
        return {challenge:reply.challenge,bindingDigest:r.bindingDigest,pid:reply.pid,startTicks:stamp(reply.pid),
          httpOwnerPid:mode==='oldResponse'&&r.phase!=='restore'?oldPid:api.pid,serverSha256:mode==='badRestore'?sha('bad'):mode==='wrongHash'&&r.phase!=='restore'?sha(old):reply.serverSha256,targetSha,
          loadedVersion:reply.version,readings};
      }
    };
    if(mode!=='missingPrepare')host.drain.prepare=async req=>{
      const child=req.phase==='before-backup'?previous:running;
      const response=once(child,'message',{signal:AbortSignal.timeout(5000)});
      child.send({prepare:{...req,id:'fixture-only'}});
      const [ack]=await response;
      if(ack.error)throw Error(ack.error);
      assert.equal(ack.initial,1);
      assert.equal(ack.flushed,sha(fs.readFileSync(join(target,'config.json'))));
      assert.equal(fs.existsSync(join(target,'late')),false);
      sealed=child;
      if(mode==='lostOwner')write(exclusive,crypto.randomUUID());
      if(mode==='ackAbsent')return [];
      if(mode==='staleAck')ack.challenge='stale';
      if(mode==='wrongPid')ack.pid++;
      return [ack];
    };
    const audit=g('audit').createAudit({logFile:join(space,'test-audit.jsonl'),keyHex:crypto.randomBytes(32).toString('hex')});
    const deps={audit};
    const append=audit.append;
    audit.append=entry=>{
      const rec=append(entry);
      if(entry.action==='deploy.success'){
        committed++;
        if(mode==='feishuDrift')write(join(target,'config.json'),{revision:2});
      }
      return rec;
    };
    const gates=g('release-gates').create(target,space,deps);
    if(mode==='mismatch')args.backupSha256='0'.repeat(64);
    if(mode==='absent')Object.assign(args,{full18DomainRecoveryCertified:true,authoritativeWriterQuiescenceCertified:true,oldRuntimeNoLossRollbackCertified:true,releaseWindow:host});
    if(mode==='baseline')write(join(target,'access.json'),[{id:3}]);

    const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
    const token=crypto.randomBytes(32).toString('hex');
    const gateway=g('gateway').createGateway({targetDir:target,
      publicKeyPem:publicKey.export({format:'pem',type:'spki'}),token,audit,gateCheck:g('gate').gateCheck});
    const opts={gateway,targetDir:target,workspaceDir:space,
      audit,tokenOK:req=>req.gwToken===token,
      privateKeyPem:privateKey.export({format:'pem',type:'pkcs8'})};
    if(mode==='missingPrepare'){
      assert.throws(()=>g('release-gates').createWorkBuddyMcp(opts,host),/MAINTENANCE_BINDING_UNAVAILABLE/);
      assert.equal(previous.exitCode,null);
      assert.equal(gates.tx.freezeStatus().active,false);
      assert.equal(gates.tx.listTasks().count,0);
      assert.equal(committed,0);assert.equal(read(live),old);
      gateway.stop();return;
    }
    const mcp=mode==='absent'?g('mcp').createMcp(opts):g('release-gates').createWorkBuddyMcp(opts,host);
    async function rpc(name,params,client=mcp,credential=token) {
      const res={writeHead(code){this.code=code},end(body){this.body=body}};
      await client.handle({method:'POST',url:'/mcp',headers:{},gwToken:credential},res,
        JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:params}}));
      if(res.code===401)return {ok:false,status:401};
      assert.equal(res.code,200);
      return JSON.parse(res.body).result.structuredContent;
    }
    if (mode==='auth') {
      assert.equal((await rpc('release_commit',args,mcp,'')).status,401);
      assert.equal(gates.tx.listTasks().count,0);
      assert.equal(committed,0);assert.equal(read(live),old);
      gateway.stop();return;
    }
    if(['resumeCapture','valid','scale','managed','mount','revision','secondRelease'].includes(mode)){
      const plain=g('mcp').createMcp(opts);
      assert.equal((await rpc('release_commit',args,plain)).error,'INDEPENDENT_WINDOW_UNAVAILABLE');
    }
    if(mode==='noConfirm')args.confirm=false;
    if(mode==='brokenAudit')write(join(space,'test-audit.jsonl'),'invalid\n');
    if(['resumeCapture','tamperCapture'].includes(mode)){
      // Simulate loss of the independent executor after persisting capture,
      // before the first mutation. Recreate the native binding from disk.
      const tx=g('release-tx').create(target,space,{audit,releaseWindow:host});
      const task=tx.newTask({targetSha,sessionId}).task;
      assert.equal(tx.freezeWrite({active:true,owner:'release:'+task.id}).ok,true);
      const captured=await tx.captureInWindow(task.id);
      Object.assign(args,{taskId:task.id,backupName:captured.backup,backupSha256:captured.sha256});
      const rejected=await rpc('release_commit',{...args,backupSha256:sha('foreign')});
      assert.equal(rejected.error,'CAPTURE_NOT_BOUND');
      assert.equal(read(live),old);assert.equal(tx.freezeStatus().active,true);
      if(mode==='tamperCapture')fs.appendFileSync(join(space,captured.backup),'tamper');
    }
    const result=await rpc('release_commit',args);
    if(mode!=='secondRelease')gateway.stop();
    const outcome={mode,fileCount:files.length,state:result.state,success:result.ok,gate:result.recoveryReady?.reason||result.gateReason,
      err:result.error,plan:result.plan?.error,acceptance:result.acceptance?.reason,committed,starts};
    const check=JSON.stringify(outcome);
    console.log(check);
    if(['ackAbsent','pending','missingPrepare','staleAck','flushFail','lostOwner','wrongPid','unbound'].includes(mode)){
      assert.equal(result.ok,false);assert.equal(committed,0);assert.equal(read(live),old);
      if(mode!=='unbound'){
        assert.equal(previous.exitCode,null);
        assert.equal(fs.readdirSync(space).filter(x=>x.endsWith('.tar.gz')).length,0);
      }else assert.equal(result.error,'CAPTURE_NOT_BOUND');
      return;
    }
    if(mode==='brokenAudit'){
      assert.equal(result.error,'AUDIT_CHAIN_INVALID');assert.equal(committed,0);return;
    }
    assert.ok(audit.verifyChain().ok);
    if(['resumeCapture','valid','scale','managed','mount','revision','secondRelease'].includes(mode)){
      assert.equal(result.ok,true,check);
      assert.equal(fs.readdirSync(space).filter(x=>x.endsWith('.tar.gz')).length,1);
      assert.ok(result.steps.some(s=>s.step===(mode==='resumeCapture'?'reuse_bound_capture':'capture_in_window')&&s.ok));
      assert.equal(committed,1);assert.equal(starts,1);
      assert.equal(gates.tx.freezeStatus().active,false);
      assert.equal(result.acceptance.loadedProgramIdentityCertified,true);
      assert.equal(result.acceptance.checks.authenticatedReadback.ok,true);
      assert.equal(result.acceptance.checks.apiHealth.version,version);
      assert.equal(result.acceptance.checks.pc.sha256,sha(html));
      assert.equal(result.acceptance.checks.mobile.sha256,sha(html));
      assert.equal((await fetch('http://127.0.0.1:3000/api/health')).status,404);
      assert.equal(read(live),effective);
      assert.ok(!fs.existsSync(join(space,'.deploy-session-'+sessionId)));
      const replay=await rpc('release_commit',{...args,taskId:result.taskId});
      assert.equal(replay.ok,false);
      assert.equal(committed,1);
      assert.equal(gates.tx.getTask({id:result.taskId}).task.state,'PUBLISHED');
      const passive=await rpc('postdeploy_acceptance',{baseline:gates.tx.baselineFingerprint(),
        full18DomainRecoveryCertified:true,loadedProgramIdentityCertified:true});
      assert.equal(passive.ok,false);
      assert.equal(passive.limitedChecksPassed,true);
      if(mode==='secondRelease'){
        // Reuse the installed gateway. A second commit receives a new task,
        // session, maintenance lease and backup without re-installing it.
        previous=running;oldPid=previous.pid;oldStartTicks=stamp(oldPid);
        old=next;next=mk('20261103ac');
        targetSha=crypto.createHash('sha1').update(next).digest('hex');
        declaration.sha256=sha(next);declaration.size=Buffer.byteLength(next);
        manifestDigest=digest(files.map(f=>[f.path,f.size,f.sha256]));
        sessionVersion='second-release';
        ({sessionId}=sessions.begin(space,{files,version:sessionVersion,targetSha},target));
        assert.ok(sessionId && sessionId!==args.sessionId);
        assert.ok(sessions.chunk(space,{sessionId,path:'server.js',offset:0,b64:Buffer.from(next).toString('base64')}).ok);
        trial=join(space,'second-trial');copy=join(trial,'v6-fayo');
        heldSince=Date.now();lease=crypto.randomUUID();write(exclusive,lease);
        const second=await rpc('release_commit',{confirm:true,targetSha,sessionId});
        gateway.stop();
        assert.equal(second.ok,true,JSON.stringify({error:second.error,gate:second.gateReason,reason:second.recoveryReady?.reason,plan:second.plan?.error,acceptance:second.acceptance?.reason}));
        assert.notEqual(result.taskId,second.taskId);assert.notEqual(result.backup.name,second.backup.name);
        assert.equal(second.acceptance.checks.apiHealth.version,'20261103ac');
        assert.equal(read(live),next);assert.equal(committed,2);assert.equal(starts,2);
        assert.equal(gates.tx.freezeStatus().active,false);assert.ok(audit.verifyChain().ok);
        console.log('Second release verified, separate task, session, lease and backup.');
      }
    }else if(['leaseAfter','drainFailure'].includes(mode)) {
      assert.equal(result.ok,false);assert.equal(result.state,'RECOVERY_REQUIRED',check);
      assert.equal(gates.tx.freezeStatus().active,true);assert.equal(read(live),effective);
    }else if(['badRestore','wrongHash','postLoss','oldResponse','feishuDrift','restartDenied','wrongPage','badJSON','locked','staleVersion','noReader'].includes(mode)){
      assert.equal(result.ok,false);assert.equal(committed,1,check);
      if(['badJSON','locked','staleVersion'].includes(mode))assert.equal(outcome.acceptance,'RUNTIME_STATUS_MISMATCH',check);
      if(mode==='wrongPage')assert.equal(outcome.acceptance,'FORMAL_ENTRY_MISMATCH',check);
      if(mode==='noReader')assert.equal(outcome.acceptance,'AUTHENTICATED_READBACK_FAILED',check);
      assert.equal(result.programRestored,true,JSON.stringify(result.autoFullRollback));
      const valid=!['badRestore','noReader'].includes(mode);
      assert.equal(result.freezeRetained,!valid,JSON.stringify({why:result.rollbackReason,state:result.state}));
      assert.equal(result.rollbackRuntimeValidated,valid);
      assert.equal(result.state,valid?'ROLLED_BACK':'PROGRAM_RESTORED_PENDING_RUNTIME_VALIDATION');
      assert.equal(gates.tx.freezeStatus().active,!valid);assert.equal(read(live),old);
      if(mode==='wrongHash')assert.deepEqual(json(join(target,'pushlog.json')),[{id:1},{id:2}]);
      const restored=running;
      if(valid){
        assert.equal(result.rollbackRuntime.pid,restored.pid);
        assert.equal((await (await fetch('http://127.0.0.1:3000/api/lock/status')).json()).appVer,'20261101aa');
      }
      const back=await ask(restored,crypto.randomUUID());
      assert.equal(back.serverSha256,sha(old));
      assert.deepEqual(back.ledger, Object.fromEntries(ids.map(id=>[id,[id]])));
      await stop(restored);
    }else{
      assert.equal(result.ok,false,check);assert.equal(committed,0);assert.equal(starts,0);
      assert.equal(read(live),old);
      const drained=!['absent','noConfirm'].includes(mode);
      assert.equal(gates.tx.freezeStatus().active,drained);
      if(drained)assert.equal(result.originalRuntimeCheckPending,true);
      if(['newWriter','drainDenied'].includes(mode)){
        assert.equal(outcome.gate,mode==='drainDenied'?'STOP_NOT_VERIFIED':'WRITERS_NOT_DRAINED',check);
        assert.equal(fs.readdirSync(space).filter(x=>x.endsWith('.tar.gz')).length,0);
      }
      const expected={oldProgram:'PROGRAM_TRIAL_MISMATCH',busy:'WRITERS_NOT_DRAINED',missing:'DOMAIN_SET_INCOMPLETE',
        loss:'CONSUMER_OR_PRESERVATION_FAILED',changed:'AUTHORITY_CHANGED',lease:'WINDOW_CHANGED',
        stale:'ROLLBACK_TRIAL_UNBOUND',stage:'STAGED_BYTES_CHANGED'};
      if(expected[mode])assert.equal(outcome.gate,expected[mode],check);
      if(mode==='captureBusy'){
        assert.equal(outcome.gate,'STOP_NOT_VERIFIED');
        assert.equal(fs.readdirSync(space).filter(x=>x.endsWith('.tar.gz')).length,0);
        assert.equal(previous.exitCode,null);
      }
      if(mode==='absent')assert.equal(result.error,'INDEPENDENT_WINDOW_UNAVAILABLE');
      if(mode==='baseline')assert.equal(outcome.plan,'PLAN_BACKUP_AUTHORITY_MISMATCH');
      if(['tamperCapture','mismatch'].includes(mode))assert.equal(result.bind.error,'BACKUP_EXPECTED_SHA_MISMATCH');
    }
  }finally{
    for(const p of children)await stop(p);
    for(const name of fs.readdirSync('/tmp').filter(n=>/^fayo-drill-any-[a-zA-Z0-9]+$/.test(n))) {
      const marker=join('/tmp',name,'v6-fayo','fixture-marker');
      if(fs.existsSync(marker)&&read(marker)===space)fs.rmSync(path.dirname(path.dirname(marker)),{recursive:true,force:true});
    }
    fs.rmSync(space,{recursive:true,force:true});
  }
}
for(const mode of ['tamperCapture','resumeCapture','badRestore','wrongHash','postLoss','restartDenied','unbound','pending','missingPrepare','lostOwner','ackAbsent','staleAck','flushFail','wrongPid','missing','loss','busy','changed','stale','stage','noConfirm','brokenAudit','absent','oldProgram','secondRelease','managed','revision','mount','valid','captureBusy','newWriter','drainDenied','lease','locked','wrongPage','staleVersion','badJSON','noReader','oldResponse','drainFailure','auth','leaseAfter']){
  test(mode,{timeout:60000},()=>scenario(mode));
}
