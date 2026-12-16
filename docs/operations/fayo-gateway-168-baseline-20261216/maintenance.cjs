'use strict';
// Reviewed independent management-baseline repair. Never starts a service,
// signals a process, edits version state or changes a deployment whitelist.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const BEFORE='458163ce34e87fc763e1653fbc5a693bd28583dba989b94399385c177e60c125';
const AFTER='e4f42cf7ef7f57531f824fd20100aafe6891e0869e4b6a25bd1f2456fdf9ad7d';
const AUDIT_SOURCE='10bdc990ab9717622b41a1f731df6aad4eb4ac869d22eaacadbe1de4af833b39';
const ORIGINAL_PUB='bf82395a2f775e7a51d9e037942c47073f6e7a35fcdda3a5d2ca1a7a9c9d6316';
const PURPOSE='fayo-management-baseline-168-r2',TTL=1800000;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function fail(code){throw Object.assign(Error(code),{code});}
const idOf=s=>[s.dev,s.ino,s.size,s.mode,s.uid,s.gid,s.mtimeNs,s.ctimeNs].map(String).join(':');
const stableId=s=>[s.dev,s.ino,s.size,s.mode,s.uid,s.gid,s.mtimeNs].map(String).join(':');
const dirId=s=>[s.dev,s.ino,s.mode,s.uid,s.gid].map(String).join(':');
function operator(pid=process.pid){const s=fs.readFileSync('/proc/'+pid+'/stat','utf8');return {pid,startTicks:s.slice(s.lastIndexOf(')')+2).trim().split(/\s+/)[19],host:sha(fs.readFileSync('/proc/sys/kernel/random/boot_id')),namespace:sha(fs.readlinkSync('/proc/self/ns/pid'))};}
function read(file,max=1024*1024,maxLinks=1){let fd;try{
 fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);const a=fs.fstatSync(fd,{bigint:true});
 if(!a.isFile()||(a.nlink<1n||a.nlink>BigInt(maxLinks))||a.size>BigInt(max))fail('REGULAR_SINGLE_LINK_FILE_REQUIRED');
 const bytes=fs.readFileSync(fd),b=fs.fstatSync(fd,{bigint:true});if(idOf(a)!==idOf(b)||idOf(b)!==idOf(fs.lstatSync(file,{bigint:true})))fail('FILE_IDENTITY_CHANGED');
 return {bytes,stat:b,sha256:sha(bytes)};
}finally{if(fd!==undefined)fs.closeSync(fd);}}
function privateDir(dir,create=false){if(create)fs.mkdirSync(dir,{recursive:true,mode:0o700});const s=fs.lstatSync(dir);if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077)!==0||fs.realpathSync(dir)!==dir)fail('PRIVATE_DIRECTORY_REQUIRED');}
function syncDir(dir){const fd=fs.openSync(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function durable(file,bytes,exclusive=false){const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_NOFOLLOW|(exclusive?fs.constants.O_EXCL:fs.constants.O_TRUNC),0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}syncDir(path.dirname(file));}
function atomicJSON(file,data){const tmp=file+'.'+crypto.randomBytes(8).toString('hex');durable(tmp,Buffer.from(JSON.stringify(data,null,2)+'\n'),true);fs.renameSync(tmp,file);syncDir(path.dirname(file));}
function fresh(file){delete require.cache[require.resolve(file)];return require(file);}
function packageInfo(file,recoveryOnly=false){
 const raw=read(file).bytes,r=JSON.parse(raw),base=path.dirname(file);
 if(r.id!==PURPOSE||r.target!=='deploy-gateway/self-upgrade.js'||r.beforeSha256!==BEFORE||r.afterSha256!==AFTER)fail('REVIEWED_PACKAGE_REQUIRED');
 if(read(__filename).sha256!==r.executorSha256||read(path.join(base,'workbuddy-run.sh')).sha256!==r.runnerSha256||read(path.join(base,'reference','audit.js')).sha256!==AUDIT_SOURCE)fail('EXECUTABLE_PACKAGE_CHANGED');
 const payload=recoveryOnly?null:read(path.join(base,'payload','self-upgrade.js'));
 if(payload&&payload.sha256!==AFTER)fail('PAYLOAD_CHANGED');
 return {raw,r,base,payload,sha256:sha(raw)};
}
function create({root,evidence,releaseFile,publicKeyPem,privateKeyPem,audit,recoveryOnly=false,recoveryContext=null,now=()=>Date.now(),fault=()=>{},progress=()=>{}}){
 root=fs.realpathSync(root);evidence=path.resolve(evidence);if(evidence===root||evidence.startsWith(root+path.sep))fail('EVIDENCE_MUST_BE_OUTSIDE_PRODUCTION');
 const pkg=packageInfo(releaseFile,recoveryOnly),releaseSha=pkg.sha256,gw=path.join(root,'deploy-gateway'),target=path.join(gw,'self-upgrade.js'),state=path.join(gw,'tx','self-upgrade-state.json'),auditLog=path.join(gw,'logs','audit.jsonl');
 const pub=crypto.createPublicKey(publicKeyPem),pubSha=sha(pub.export({type:'spki',format:'der'}));
 if(pub.asymmetricKeyType!=='ed25519'||pubSha!==pkg.r.originalPublicKeyDerSha256)fail('ORIGINAL_PUBLIC_KEY_REQUIRED');
 function bindings(){const out={};for(const p of [root,gw,path.join(gw,'tx'),path.join(gw,'tx','su-auth')]){const s=fs.lstatSync(p,{bigint:true});if(!s.isDirectory()||s.isSymbolicLink()||fs.realpathSync(p)!==p)fail('ORIGINAL_DIRECTORIES_REQUIRED');out[path.relative(root,p)||'.']=dirId(s);}return out;}
 function observe(expected){const dirs=bindings(),program=read(target),registry=read(state,65536),v=JSON.parse(registry.bytes);if(v.version!=='1.6.8'||!Array.isArray(v.applied))fail('REAL_168_REGISTRY_REQUIRED');if(program.stat.uid!==BigInt(process.getuid()))fail('ORIGINAL_FILE_OWNER_REQUIRED');if(expected&&(registry.sha256!==expected.registrySha256||JSON.stringify(dirs)!==JSON.stringify(expected.directories)))fail('REGISTRY_OR_DIRECTORY_CHANGED');return {program,registry,directories:dirs};}
 function auditSnapshot(anchor){
  const data=read(auditLog,64*1024*1024),rows=data.bytes.toString('utf8').split('\n').filter(Boolean).map(JSON.parse),v=audit?.verifyChain();
  if(!v?.ok||!rows.length||v.count!==rows.length||audit.lastHash()!==rows.at(-1).hash||read(auditLog,64*1024*1024).sha256!==data.sha256)fail('AUDIT_CHAIN_OR_SNAPSHOT_INVALID');
  if(anchor&&(rows.length<anchor.count||rows[anchor.count-1]?.hash!==anchor.lastHash))fail('TRUSTED_AUDIT_ANCHOR_LOST');
  return {count:rows.length,lastHash:rows.at(-1).hash,rows};
 }
 const cursor=s=>({count:s.count,lastHash:s.lastHash});
 function auditExact(expected,anchor=expected){const s=auditSnapshot(anchor);if(s.count!==expected.count||s.lastHash!==expected.lastHash)fail('AUDIT_EXCLUSIVE_WINDOW_CHANGED');return s;}
 function event(action,detail,expected,anchor){
  const before=auditExact(expected,anchor),record=audit.append({actor:'workbuddy-baseline',action,ok:true,detail});
  const auditFd=fs.openSync(auditLog,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{fs.fsyncSync(auditFd);}finally{fs.closeSync(auditFd);}const after=auditSnapshot(anchor),last=after.rows.at(-1);
  if(after.count!==before.count+1||last.hash!==record?.hash||last.prev!==before.lastHash||last.actor!=='workbuddy-baseline'||last.action!==action||JSON.stringify(last.detail)!==JSON.stringify(detail))fail('AUDIT_EVENT_NOT_CONTIGUOUS');
  return cursor(after);
 }
 function approval(value){if(!value||value.releaseSha256!==releaseSha||!/^\w[\w .:/#-]{2,160}$/.test(value.userAuthorizationRef||'')||!/^[a-f0-9]{40}$/.test(value.commitSha||'')||!/^[a-f0-9]{64}$/.test(value.zipSha256||''))fail('EXTERNAL_FIXED_RELEASE_APPROVAL_REQUIRED');return value;}
 function windowProof(w,a){
  if(!w||w.releaseSha256!==releaseSha||w.commitSha!==a.commitSha||w.zipSha256!==a.zipSha256||w.userAuthorizationRef!==a.userAuthorizationRef||w.originalPublisherIdle!==true||w.otherManagementWritesPaused!==true||w.exclusiveWindowConfirmedByOriginalOwner!==true||w.owner!=='WorkBuddy-independent')fail('ORIGINAL_OWNER_EXCLUSIVE_WINDOW_REQUIRED');
  if(!Number.isSafeInteger(w.observedAt)||!Number.isSafeInteger(w.expiresAt)||w.observedAt>now()+30000||w.expiresAt<now()||w.expiresAt<=w.observedAt||w.expiresAt-w.observedAt>TTL)fail('MAINTENANCE_WINDOW_EXPIRED');
  if(w.evidenceRetentionVerified!==true||w.independentRecoveryContextVerified!==true||!/^\w[\w .:/#-]{2,160}$/.test(w.retentionEvidenceRef||'')||!/^[a-f0-9]{64}$/.test(w.retentionEvidenceSha256||'')||!Number.isSafeInteger(w.evidenceRetainedUntil)||w.evidenceRetainedUntil<w.expiresAt)fail('ORIGINAL_RECOVERY_RETENTION_EVIDENCE_REQUIRED');
  if(!Number.isSafeInteger(w.auditAnchor?.count)||w.auditAnchor.count<1||!/^[a-f0-9]{64}$/.test(w.auditAnchor.lastHash||''))fail('EXTERNAL_AUDIT_ANCHOR_REQUIRED');
  return w;
 }
 function privatePath(id){if(!/^baseline-[0-9]+-[a-f0-9]{16}$/.test(id))fail('CAPSULE_ID_INVALID');const dir=path.join(evidence,id);privateDir(dir);return dir;}
 function sign(file,data,priv){const raw=Buffer.from(JSON.stringify(data));durable(file,raw,true);fault('signedBodyPersisted',{name:path.basename(file)});durable(file+'.sig',crypto.sign(null,raw,priv),true);fault('signedSignaturePersisted',{name:path.basename(file)});}
 function signed(file){const raw=read(file).bytes;if(!crypto.verify(null,raw,pub,read(file+'.sig',256).bytes))fail('SIGNATURE_INVALID');return JSON.parse(raw);}
 function intent(id){const dir=privatePath(id),v=signed(path.join(dir,'intent.json'));if(v.purpose!==PURPOSE+'-prepare'||v.id!==id||v.releaseSha256!==releaseSha||v.publicKeySha256!==pubSha)fail('PREPARATION_INTENT_INVALID');return {dir,intent:v};}
 function validateRetention(dir){
  const base=path.join(dir,'recovery');for(const [name,expected] of [['maintenance.cjs',pkg.r.executorSha256],['workbuddy-run.sh',pkg.r.runnerSha256],['release.json',releaseSha],['reference/audit.js',AUDIT_SOURCE]])if(read(path.join(base,name)).sha256!==expected)fail('RETAINED_RECOVERY_PACKAGE_CHANGED');
  const retained=crypto.createPublicKey(read(path.join(dir,'original-public.pem')).bytes);if(sha(retained.export({type:'spki',format:'der'}))!==pubSha)fail('RETAINED_ORIGINAL_PUBLIC_KEY_CHANGED');
 }
 function capsule(id,expiredAllowed=false){const i=intent(id);validateRetention(i.dir);const a=signed(path.join(i.dir,'authorization.json'));
  if(a.purpose!==PURPOSE||a.id!==id||a.releaseSha256!==releaseSha||a.beforeSha256!==BEFORE||a.afterSha256!==AFTER||a.publicKeySha256!==pubSha||a.executorSha256!==pkg.r.executorSha256||a.runnerSha256!==pkg.r.runnerSha256)fail('CAPSULE_SCOPE_INVALID');
  if(!expiredAllowed&&(a.createdAt>now()+30000||now()>a.expiresAt||a.expiresAt!==Math.min(a.createdAt+TTL,i.intent.window.expiresAt)))fail('AUTHORIZATION_EXPIRED');
  const backup=read(path.join(i.dir,'original-self-upgrade.js'));if(backup.sha256!==BEFORE||read(path.join(i.dir,'registry.json')).sha256!==a.registrySha256)fail('BACKUP_INTEGRITY_FAILED');
  return {...i,auth:a,backup};
 }
 function locked(id,fn,recover=false){
  privateDir(evidence,true);const lock=path.join(evidence,'.baseline.lock');
  function lockRead(){const old=read(lock,4096,2),v=JSON.parse(old.bytes);
   if(!/^\.baseline-lock-baseline-[0-9]+-[a-f0-9]{16}-[a-f0-9]{16}\.json$/.test(v.publishedFrom||''))fail('LOCK_PUBLICATION_INVALID');
   const stage=path.join(evidence,v.publishedFrom);if(old.stat.nlink===2n){const copy=read(stage,4096,2);if(copy.stat.dev!==old.stat.dev||copy.stat.ino!==old.stat.ino||copy.sha256!==old.sha256)fail('LOCK_PUBLICATION_CHANGED');}
   return {old,v,stage};
  }
  if(recover&&fs.existsSync(lock)){const {old,v,stage}=lockRead(),self=operator();
   if(v.purpose!==PURPOSE||v.id!==id||v.releaseSha256!==releaseSha||v.host!==self.host||v.namespace!==self.namespace||!Number.isSafeInteger(v.pid)||v.pid<=1||!/^\d+$/.test(v.startTicks||''))fail('RECOVERY_LOCK_SCOPE_CHANGED');
   let current;try{current=operator(v.pid);}catch(e){if(!['ENOENT','ESRCH'].includes(e.code))throw e;}
   if(current?.startTicks===v.startTicks)fail('ORIGINAL_OPERATOR_STILL_ACTIVE');if(idOf(fs.lstatSync(lock,{bigint:true}))!==idOf(old.stat))fail('RECOVERY_LOCK_CHANGED');
   fs.unlinkSync(lock);if(fs.existsSync(stage)){const s=fs.lstatSync(stage,{bigint:true});if(s.dev!==old.stat.dev||s.ino!==old.stat.ino)fail('LOCK_PUBLICATION_CHANGED');fs.unlinkSync(stage);}syncDir(evidence);
  }
  // Publish only a complete, fsynced record. A crash between link/unlink is
  // recoverable solely when BOTH names prove the same private original inode.
  const name='.baseline-lock-'+id+'-'+crypto.randomBytes(8).toString('hex')+'.json',stage=path.join(evidence,name);
  durable(stage,Buffer.from(JSON.stringify({...operator(),purpose:PURPOSE,id,releaseSha256:releaseSha,publishedFrom:name})),true);
  const own=fs.lstatSync(stage,{bigint:true});let acquired=false;
  try{fs.linkSync(stage,lock);acquired=true;syncDir(evidence);fault('lockPublished');fs.unlinkSync(stage);syncDir(evidence);return fn();}
  finally{if(acquired&&fs.existsSync(lock)){const s=fs.lstatSync(lock,{bigint:true});if(s.dev===own.dev&&s.ino===own.ino){fs.unlinkSync(lock);syncDir(evidence);}}if(fs.existsSync(stage)){const s=fs.lstatSync(stage,{bigint:true});if(s.dev===own.dev&&s.ino===own.ino){fs.unlinkSync(stage);syncDir(evidence);}}}
 }
 const jread=dir=>JSON.parse(read(path.join(dir,'journal.json')).bytes),jwrite=(dir,v)=>atomicJSON(path.join(dir,'journal.json'),v);
 function moduleProbe(dir,bytes,registry){
  if(sha(bytes)!==AFTER)fail('INSTALLED_ENGINE_BYTES_CHANGED');
  const probe=path.join(dir,'module-probe');privateDir(probe,true);privateDir(path.join(probe,'tx'),true);durable(path.join(probe,'tx','self-upgrade-state.json'),registry);
  const file=path.join(probe,'verified-engine.cjs');durable(file,bytes);const v=fresh(file).create(probe,{publicKeyPem}).version();
  if(v.currentVersion!=='1.6.8'||!v.supportedFrom.includes('1.6.8'))fail('ENGINE_PROBE_FAILED');
  return {supports168:true,registeredVersion:v.currentVersion,verificationContext:'isolated-copy-of-installed-bytes-and-observed-registry',onlineMcpCacheVerified:false};
 }
 function temporaryGuard(allowed=[]){for(const name of fs.readdirSync(gw))if(name.startsWith('self-upgrade.js.baseline-')&&!allowed.includes(name))fail('UNTRACKED_BASELINE_TEMP_REQUIRES_RECONCILIATION');}
 function replace(c,bytes,expected,phase,auditCursor){
  const previousTemp=jread(c.dir).operation?.temporaryName;temporaryGuard(previousTemp?[previousTemp]:[]);
  const fd=fs.openSync(gw,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW),parent=fs.fstatSync(fd,{bigint:true});
  const name='self-upgrade.js.baseline-'+crypto.randomBytes(8).toString('hex'),base='/proc/self/fd/'+fd,tmp=path.join(base,name),dest=path.join(base,'self-upgrade.js');let output,renamed=false;
  try{
   const first=observe(c.auth);if(first.program.sha256!==expected.sha256||idOf(first.program.stat)!==expected.identity)fail('SOURCE_IDENTITY_CHANGED');
   output=fs.openSync(tmp,fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,Number(first.program.stat.mode&0o777n));
   fs.writeFileSync(output,bytes);fs.fchmodSync(output,Number(first.program.stat.mode&0o777n));const s=fs.fstatSync(output,{bigint:true});if(s.uid!==first.program.stat.uid||s.gid!==first.program.stat.gid)fs.fchownSync(output,Number(first.program.stat.uid),Number(first.program.stat.gid));fs.fsyncSync(output);
   const verify=Buffer.alloc(bytes.length);if(fs.readSync(output,verify,0,verify.length,0)!==bytes.length||sha(verify)!==sha(bytes))fail('TEMP_PAYLOAD_INVALID');
   const operation={phase,expectedSha256:expected.sha256,expectedIdentity:expected.identity,stagedSha256:sha(bytes),stagedIdentity:stableId(fs.fstatSync(output,{bigint:true})),temporaryName:name};
   fault('tempDurable',operation);jwrite(c.dir,{...jread(c.dir),phase,operation,auditCursor});fault('beforeRename',operation);
   // Journal persistence and test/adapter callbacks run before this LAST guard.
   windowProof(c.window,c.auth.approval);auditExact(auditCursor,c.auth.auditAnchor);const final=observe(c.auth);
   if(final.program.sha256!==expected.sha256||idOf(final.program.stat)!==expected.identity||dirId(parent)!==c.auth.directories['deploy-gateway']||dirId(fs.lstatSync(gw,{bigint:true}))!==dirId(parent))fail('SOURCE_IDENTITY_CHANGED');
   capsule(c.auth.id,true);temporaryGuard([name,previousTemp].filter(Boolean));const stagedFd=fs.fstatSync(output,{bigint:true}),named=read(tmp);
   if(stagedFd.nlink!==1n||stableId(stagedFd)!==operation.stagedIdentity||stableId(named.stat)!==operation.stagedIdentity||named.sha256!==operation.stagedSha256)fail('TEMP_IDENTITY_CHANGED');
   fs.renameSync(tmp,dest);renamed=true;fs.fsyncSync(fd);fault('afterRename',operation);
   const after=observe(c.auth);if(after.program.sha256!==operation.stagedSha256||stableId(after.program.stat)!==operation.stagedIdentity)fail('POSTWRITE_OWNERSHIP_NOT_PROVEN');
   return after;
  }finally{if(output!==undefined)fs.closeSync(output);if(!renamed){try{const s=fs.lstatSync(tmp,{bigint:true});if(jread(c.dir).operation?.stagedIdentity===stableId(s))fs.unlinkSync(tmp);}catch{}}fs.closeSync(fd);}
 }
 function preflight(){temporaryGuard();const s=observe(),a=auditSnapshot();if(s.program.sha256!==BEFORE)fail('SOURCE_BASELINE_CHANGED');
  if(!privateKeyPem)fail('SIGNING_KEY_PROBE_UNAVAILABLE');const key=crypto.createPrivateKey(privateKeyPem);if(sha(crypto.createPublicKey(key).export({type:'spki',format:'der'}))!==pubSha)fail('SIGNER_DOES_NOT_MATCH_ORIGINAL_PUBLIC_KEY');
  const challenge=Buffer.from(PURPOSE+'-PREFLIGHT-NOT-A-DEPLOYMENT-AUTHORIZATION|'+crypto.randomBytes(32).toString('hex'));
  if(!crypto.verify(null,challenge,pub,crypto.sign(null,challenge,key)))fail('SIGNING_PROBE_FAILED');
  const temp=fs.mkdtempSync(path.join(path.dirname(evidence),'.fayo-baseline-preflight-'));fs.chmodSync(temp,0o700);
  try{const probe=path.join(temp,'original-engine.cjs');durable(probe,s.program.bytes,true);cp.execFileSync(process.execPath,['--check',probe],{stdio:'pipe',timeout:10000});if(read(probe).sha256!==BEFORE)fail('RECOVERY_FILESYSTEM_PROBE_FAILED');}finally{fs.rmSync(temp,{recursive:true,force:true});}
  const final=observe({registrySha256:s.registry.sha256,directories:s.directories});if(idOf(final.program.stat)!==idOf(s.program.stat))fail('PREFLIGHT_SOURCE_CHANGED');auditExact(cursor(a));
  return {ok:true,preflightOnly:true,productionProgramWrites:0,independentProgramRestoreReadinessProbe:true,platformPersistenceVerified:null,deploymentAuthorizationCreated:false,releaseSha256:releaseSha,executorSha256:pkg.r.executorSha256,runnerSha256:pkg.r.runnerSha256,originalPublicKeyDerSha256:pubSha,originalKeyChallengeVerified:true,auditAnchor:cursor(a),registrySha256:s.registry.sha256,directories:s.directories,exclusiveWindowStillRequiresOriginalOwnerAttestation:true};
 }
 function retainRecovery(dir){
  const recovery=path.join(dir,'recovery');privateDir(recovery,true);privateDir(path.join(recovery,'reference'),true);
  for(const [src,dst] of [[__filename,'maintenance.cjs'],[releaseFile,'release.json'],[path.join(pkg.base,'workbuddy-run.sh'),'workbuddy-run.sh'],[path.join(pkg.base,'reference','audit.js'),'reference/audit.js']])durable(path.join(recovery,dst),read(src).bytes,true);
  durable(path.join(dir,'original-public.pem'),Buffer.from(publicKeyPem),true);validateRetention(dir);
 }
 function prepare(value,w){temporaryGuard();const a=approval(value);windowProof(w,a);const before=observe();if(before.program.sha256!==BEFORE)fail('SOURCE_BASELINE_CHANGED');auditExact(w.auditAnchor);
  if(!privateKeyPem)fail('ORIGINAL_SIGNING_KEY_REQUIRED');const key=crypto.createPrivateKey(privateKeyPem);if(sha(crypto.createPublicKey(key).export({type:'spki',format:'der'}))!==pubSha)fail('SIGNER_DOES_NOT_MATCH_ORIGINAL_PUBLIC_KEY');
  const id='baseline-'+now()+'-'+crypto.randomBytes(8).toString('hex');privateDir(evidence,true);const dir=path.join(evidence,id);privateDir(dir,true);
  const start={purpose:PURPOSE+'-prepare',id,releaseSha256:releaseSha,publicKeySha256:pubSha,approval:a,window:w,registrySha256:before.registry.sha256,directories:before.directories,beforeIdentity:idOf(before.program.stat),operator:operator(),recoveryContext,createdAt:now()};
  sign(path.join(dir,'intent.json'),start,key);retainRecovery(dir);jwrite(dir,{phase:'preparing',id});progress({phase:'preparing',id,evidenceDirectory:dir});
  return locked(id,()=>{fault('prepareLocked');
   durable(path.join(dir,'original-self-upgrade.js'),before.program.bytes,true);durable(path.join(dir,'registry.json'),before.registry.bytes,true);
   const restore=path.join(dir,'restore-probe');privateDir(restore,true);const old=path.join(restore,'self-upgrade.js');durable(old,read(path.join(dir,'original-self-upgrade.js')).bytes,true);if(read(old).sha256!==BEFORE)fail('ISOLATED_RESTORE_FAILED');cp.execFileSync(process.execPath,['--check',old],{stdio:'pipe',timeout:10000});
   if(!pkg.payload)fail('PAYLOAD_REQUIRED_FOR_INSTALL');moduleProbe(dir,pkg.payload.bytes,before.registry.bytes);
   const s=observe(start);if(idOf(s.program.stat)!==start.beforeIdentity)fail('SOURCE_IDENTITY_CHANGED');
   windowProof(w,a);const preparedAudit=event('baseline.prepared',{id,releaseSha256:releaseSha,registrySha256:before.registry.sha256,backupSha256:BEFORE},w.auditAnchor,w.auditAnchor);
   const at=now(),auth={purpose:PURPOSE,id,releaseSha256:releaseSha,publicKeySha256:pubSha,executorSha256:pkg.r.executorSha256,runnerSha256:pkg.r.runnerSha256,approval:a,windowHash:sha(Buffer.from(JSON.stringify(w))),createdAt:at,expiresAt:Math.min(at+TTL,w.expiresAt),beforeSha256:BEFORE,afterSha256:AFTER,beforeIdentity:start.beforeIdentity,registrySha256:start.registrySha256,directories:start.directories,auditAnchor:w.auditAnchor,preparedAudit,recoveryContext};
   sign(path.join(dir,'authorization.json'),auth,key);
   jwrite(dir,{phase:'prepared',id,auditCursor:preparedAudit});fault('prepared');const checked=capsule(id);if(checked.auth.id!==id||checked.intent.id!==id)fail('PREPARED_SIGNATURE_READBACK_FAILED');
   return {ok:true,status:'prepared_only',id,releaseSha256:releaseSha,zipSha256:a.zipSha256,commitSha:a.commitSha,originalPublicKeyDerSha256:pubSha,signatureVerified:true,programBackupSha256:BEFORE,isolatedProgramRestore:true,wholeBusinessBackupCertified:false,registryBeforeSha256:start.registrySha256,auditAnchor:w.auditAnchor,auditAfterPrepare:preparedAudit,independentRecoveryRetained:true,productionProgramChanged:false};
  });
 }
 function apply(id,value,w){const a=approval(value);windowProof(w,a);return locked(id,()=>{const c={...capsule(id),window:w},j=jread(c.dir);if(JSON.stringify(c.auth.approval)!==JSON.stringify(a)||sha(Buffer.from(JSON.stringify(w)))!==c.auth.windowHash)fail('APPROVAL_OR_WINDOW_CHANGED');if(j.phase!=='prepared'||fs.existsSync(path.join(c.dir,'attempt.json')))fail('AUTHORIZATION_ALREADY_CONSUMED');
  const before=observe(c.auth);if(before.program.sha256!==BEFORE||idOf(before.program.stat)!==c.auth.beforeIdentity)fail('SOURCE_IDENTITY_CHANGED');
  if(!pkg.payload)fail('PAYLOAD_REQUIRED_FOR_INSTALL');
  let auditCursor=event('baseline.apply.begin',{id,releaseSha256:releaseSha},c.auth.preparedAudit,c.auth.auditAnchor);
  durable(path.join(c.dir,'attempt.json'),Buffer.from(JSON.stringify({id,at:now()})),true);jwrite(c.dir,{phase:'applying',id,auditCursor});
  try{const after=replace(c,pkg.payload.bytes,{sha256:BEFORE,identity:c.auth.beforeIdentity},'applying',auditCursor);fault('beforeInstalledProbe');const probe=moduleProbe(c.dir,after.program.bytes,after.registry.bytes);const final=observe(c.auth);if(idOf(final.program.stat)!==idOf(after.program.stat))fail('POST_PROBE_IDENTITY_CHANGED');
   auditCursor=event('baseline.apply.verified',{id,releaseSha256:releaseSha,afterSha256:AFTER,installedIdentity:idOf(after.program.stat),registrySha256:after.registry.sha256},auditCursor,c.auth.auditAnchor);
   const receipt={ok:true,status:'program_installed',id,releaseSha256:releaseSha,zipSha256:a.zipSha256,commitSha:a.commitSha,afterSha256:AFTER,installedIdentity:idOf(after.program.stat),registryBeforeSha256:c.auth.registrySha256,registryAfterSha256:after.registry.sha256,auditVerified:true,auditAfterApply:auditCursor,...probe,businessRestartRequested:false,guardianReloadRequested:false};
   jwrite(c.dir,{...jread(c.dir),phase:'committed',receipt,auditCursor});return receipt;
  }catch(e){let restored=false,conflict=false;try{auditExact(auditCursor,c.auth.auditAnchor);windowProof(w,a);const current=observe(c.auth),operation=jread(c.dir).operation;
    if(current.program.sha256===AFTER&&operation?.stagedSha256===AFTER&&stableId(current.program.stat)===operation.stagedIdentity){replace(c,c.backup.bytes,{sha256:AFTER,identity:idOf(current.program.stat)},'auto_restoring',auditCursor);restored=true;}
    else if(current.program.sha256===BEFORE&&idOf(current.program.stat)===c.auth.beforeIdentity)restored=true;else conflict=true;
   }catch{conflict=true;}
   jwrite(c.dir,{...jread(c.dir),phase:restored?'failed_restored':'failed_requires_reconciliation',failure:e.code||'APPLY_FAILED',restored,conflict});
   return {ok:false,status:restored?'failed_restored':'failed_requires_reconciliation',code:e.code||'APPLY_FAILED',id,originalProgramRestored:restored,conflictPreserved:conflict};}
 });}
 function verify(id){temporaryGuard();const c=capsule(id,true),j=jread(c.dir),s=observe(c.auth);if(j.phase!=='committed'||s.program.sha256!==AFTER||idOf(s.program.stat)!==j.receipt?.installedIdentity)fail('FINAL_INSTALL_STATE_NOT_VERIFIED');
  const snap=auditExact(j.auditCursor,c.auth.auditAnchor),last=snap.rows.at(-1);if(last.action!=='baseline.apply.verified'||last.detail?.id!==id||last.detail.releaseSha256!==releaseSha||last.detail.installedIdentity!==idOf(s.program.stat)||snap.count!==c.auth.preparedAudit.count+2)fail('FINAL_AUDIT_EVENT_MISSING');
  return {ok:true,status:'installation_verified',id,releaseSha256:releaseSha,zipSha256:c.auth.approval.zipSha256,commitSha:c.auth.approval.commitSha,sourceSha256:AFTER,installedIdentity:idOf(s.program.stat),registryBeforeSha256:c.auth.registrySha256,registryAfterSha256:s.registry.sha256,signatureVerified:true,auditVerified:true,auditAnchor:c.auth.auditAnchor,auditAfterVerify:cursor(snap),onlineMcpCacheVerified:false};
 }
 function restore(id,value,w,recover=false){const a=approval(value);windowProof(w,a);const i=intent(id),initialJournal=jread(i.dir),preparingOnly=recover&&initialJournal.phase==='preparing'&&!fs.existsSync(path.join(i.dir,'attempt.json')),hasAuth=fs.existsSync(path.join(i.dir,'authorization.json')),c=hasAuth&&!preparingOnly?{...capsule(id,true),window:w}:null;validateRetention(i.dir);
  if(JSON.stringify(i.intent.approval)!==JSON.stringify(a))fail('APPROVAL_CHANGED');
  return locked(id,()=>{const j=jread(i.dir),expected=c?.auth||i.intent,s=observe(expected);auditExact(w.auditAnchor,c?.auth.auditAnchor||i.intent.window.auditAnchor);
   if(!c){temporaryGuard();if(!recover||j.phase!=='preparing'||s.program.sha256!==BEFORE||idOf(s.program.stat)!==i.intent.beforeIdentity||fs.existsSync(path.join(i.dir,'attempt.json')))fail('PREPARATION_RECOVERY_SCOPE_INVALID');const abandonedAudit=event('baseline.prepare.abandoned',{id,releaseSha256:releaseSha},w.auditAnchor,i.intent.window.auditAnchor);jwrite(i.dir,{...j,phase:'preparation_abandoned',auditCursor:abandonedAudit});return {ok:true,status:'preparation_abandoned_no_program_write',id,auditVerified:true,registryBeforeSha256:i.intent.registrySha256,registryAfterSha256:s.registry.sha256};}
   if(!recover&&(j.phase!=='committed'||s.program.sha256!==AFTER||idOf(s.program.stat)!==j.receipt?.installedIdentity))fail('ROLLBACK_STATE_OR_SOURCE_CHANGED');
   if(recover&&!['applying','auto_restoring','rolling_back','recovering','failed_requires_reconciliation','committed','prepared'].includes(j.phase))fail('RECOVERY_JOURNAL_STATE_INVALID');
   const op=j.operation;temporaryGuard(op?.temporaryName?[op.temporaryName]:[]);let own=false;
   if(j.phase==='committed')own=idOf(s.program.stat)===j.receipt.installedIdentity&&s.program.sha256===AFTER;
   else if(j.phase==='prepared')own=s.program.sha256===BEFORE&&idOf(s.program.stat)===c.auth.beforeIdentity;
   else if(!op)own=s.program.sha256===BEFORE&&idOf(s.program.stat)===c.auth.beforeIdentity;
   else if(op)own=(s.program.sha256===op.expectedSha256&&idOf(s.program.stat)===op.expectedIdentity)||(s.program.sha256===op.stagedSha256&&stableId(s.program.stat)===op.stagedIdentity);
   if(!own)fail('RECOVERY_SOURCE_IDENTITY_CHANGED');
   let auditCursor=event(recover?'baseline.recover.begin':'baseline.rollback.begin',{id,releaseSha256:releaseSha},w.auditAnchor,c.auth.auditAnchor);
   if(s.program.sha256===AFTER)replace(c,c.backup.bytes,{sha256:AFTER,identity:idOf(s.program.stat)},recover?'recovering':'rolling_back',auditCursor);
   const latestOperation=jread(c.dir).operation;
   for(const operation of [op,latestOperation].filter(Boolean)){
    if(!/^self-upgrade\.js\.baseline-[a-f0-9]{16}$/.test(operation.temporaryName||''))fail('RECOVERY_TEMP_NAME_INVALID');
    const temp=path.join(gw,operation.temporaryName);if(fs.existsSync(temp)){const actual=read(temp);if(actual.sha256!==operation.stagedSha256||stableId(actual.stat)!==operation.stagedIdentity)fail('RECOVERY_TEMP_IDENTITY_CHANGED');fs.unlinkSync(temp);syncDir(gw);}
   }
   temporaryGuard();const restored=observe(c.auth);if(restored.program.sha256!==BEFORE)fail('RESTORE_NOT_VERIFIED');
   auditCursor=event('baseline.restore.verified',{id,releaseSha256:releaseSha,restoredSha256:BEFORE},auditCursor,c.auth.auditAnchor);
   jwrite(c.dir,{...jread(c.dir),phase:'rolled_back',auditCursor,restoredIdentity:idOf(restored.program.stat)});
   return {ok:true,status:'rolled_back',id,restoredSha256:BEFORE,registryBeforeSha256:c.auth.registrySha256,registryAfterSha256:restored.registry.sha256,auditVerified:true,registryRestored:false,privateDataRestored:false,auditAfterRestore:auditCursor};
  },recover);
 }
 return {prepare,apply,verify,rollback:(id,a,w)=>restore(id,a,w,false),recover:(id,a,w)=>restore(id,a,w,true),preflight,releaseSha256:releaseSha};
}
function cli(){
 const [action,id,approvalFile,windowFile]=process.argv.slice(2);if(!['preflight','prepare','apply','rollback','recover','verify'].includes(action))fail('FIXED_ACTION_REQUIRED');if((action==='preflight'&&process.argv.length!==3)||(action==='verify'&&process.argv.length!==4)||(!['preflight','verify'].includes(action)&&process.argv.length!==6))fail('UNEXPECTED_ARGUMENTS');if(process.version!=='v22.13.1')fail('REVIEWED_NODE_22131_REQUIRED');
 const isRecovery=['rollback','recover','verify'].includes(action),root='/workspace/v6-fayo',gw=path.join(root,'deploy-gateway'),evidence='/workspace/fayo-gateway-baseline-evidence',releaseFile=path.join(__dirname,'release.json');
 const pkg=packageInfo(releaseFile,isRecovery),pubFile=path.join(gw,'deploy_public.pem');let publicKeyPem;
 try{publicKeyPem=read(pubFile).bytes;}catch(e){if(!isRecovery||e.code!=='ENOENT'||!/^baseline-[0-9]+-[a-f0-9]{16}$/.test(id||''))throw e;publicKeyPem=read(path.join(evidence,id,'original-public.pem')).bytes;}
 const pubHash=sha(crypto.createPublicKey(publicKeyPem).export({type:'spki',format:'der'}));if(pubHash!==ORIGINAL_PUB||pkg.r.originalPublicKeyDerSha256!==ORIGINAL_PUB)fail('OUT_OF_BAND_ORIGINAL_PUBLIC_KEY_CHANGED');
 let priv,auditModule;
 if(isRecovery){if(!/^baseline-[0-9]+-[a-f0-9]{16}$/.test(id||''))fail('CAPSULE_ID_INVALID');const dir=path.join(evidence,id);privateDir(dir);
  // The fully signed pre-lock intent survives partial authorization writes.
  const file='intent.json';
  const raw=read(path.join(dir,file)).bytes;if(!crypto.verify(null,raw,publicKeyPem,read(path.join(dir,file+'.sig')).bytes))fail('SIGNATURE_INVALID');const a=JSON.parse(raw);
  if(![PURPOSE,PURPOSE+'-prepare'].includes(a.purpose)||a.id!==id||a.releaseSha256!==pkg.sha256)fail('RECOVERY_CONTEXT_INVALID');
  priv=a.recoveryContext?.privateDirectory;
  auditModule=path.join(dir,'recovery','reference','audit.js');if(read(auditModule).sha256!==AUDIT_SOURCE)fail('RECOVERY_AUDIT_MODULE_CHANGED');
 }else{
  const guardian=read(path.join(gw,'guardian.js'));if(guardian.sha256!=='966c5375fad98ea862c13a7344e1b35f9ff5796a87c930840cac53eb1e0fc75f')fail('ORIGINAL_GUARDIAN_CHANGED');const m=guardian.bytes.toString().match(/const A = '([^'\n]+)';/);if(!m)fail('ORIGINAL_PRIVATE_LOCATION_REQUIRED');priv=path.join(m[1],'deploy-gateway-poc','private');auditModule=path.join(gw,'audit.js');if(read(auditModule).sha256!==AUDIT_SOURCE)fail('ORIGINAL_AUDIT_CHANGED');
 }
 if(!path.isAbsolute(priv||''))fail('ORIGINAL_PRIVATE_LOCATION_REQUIRED');
 // Original createAudit recursively mkdir's its log directory. Prove it already
 // exists canonically, and the log exists, before invoking that original API.
 const logDirectory=path.join(gw,'logs'),logStat=fs.lstatSync(logDirectory);if(!logStat.isDirectory()||logStat.isSymbolicLink()||fs.realpathSync(logDirectory)!==logDirectory)fail('ORIGINAL_AUDIT_DIRECTORY_REQUIRED');read(path.join(logDirectory,'audit.jsonl'),64*1024*1024);
 const audit=fresh(auditModule).createAudit({logFile:path.join(logDirectory,'audit.jsonl'),keyHex:read(path.join(priv,'prod_audit.key')).bytes.toString().trim()});
 const api=create({root,evidence,releaseFile,publicKeyPem,privateKeyPem:['preflight','prepare'].includes(action)?read(path.join(priv,'prod_deploy_private.pem')).bytes:undefined,audit,recoveryOnly:isRecovery,recoveryContext:{privateDirectory:priv},progress:x=>console.error(JSON.stringify(x))});
 let result;
 if(action==='preflight')result=api.preflight();
 else if(action==='verify')result=api.verify(id);
 else{const a=JSON.parse(read(approvalFile).bytes),w=JSON.parse(read(windowFile).bytes);result=action==='prepare'?api.prepare(a,w):api[action](id,a,w);}
 console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
}
module.exports={create,read,sha,BEFORE,AFTER,packageInfo};
if(require.main===module){try{cli();}catch(e){console.error(JSON.stringify({ok:false,phase:'operation_failed',code:/^[A-Z0-9_]+$/.test(e.code||'')?e.code:'BASELINE_OPERATION_FAILED'}));process.exitCode=1;}}
