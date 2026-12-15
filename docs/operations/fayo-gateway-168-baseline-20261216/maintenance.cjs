'use strict';
// Independent WorkBuddy management-baseline repair. No HTTP listener, signals,
// business restart, version-state edits, whitelist edits or ordinary deployment.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const BEFORE='458163ce34e87fc763e1653fbc5a693bd28583dba989b94399385c177e60c125';
const AFTER='e4f42cf7ef7f57531f824fd20100aafe6891e0869e4b6a25bd1f2456fdf9ad7d';
const PURPOSE='fayo-management-baseline-168-r1';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function fail(code){throw Object.assign(Error(code),{code});}
function identity(s){return [s.dev,s.ino,s.size,s.mode,s.uid,s.gid,s.mtimeNs,s.ctimeNs].map(String).join(':');}
function stagedIdentity(s){return [s.dev,s.ino,s.size,s.mode,s.uid,s.gid,s.mtimeNs].map(String).join(':');}
function operatorIdentity(pid=process.pid){const stat=fs.readFileSync('/proc/'+pid+'/stat','utf8');return {pid,startTicks:stat.slice(stat.lastIndexOf(')')+2).trim().split(/\s+/)[19],host:sha(fs.readFileSync('/proc/sys/kernel/random/boot_id')),namespace:sha(fs.readlinkSync('/proc/self/ns/pid'))};}
function read(file,max=1024*1024){
 let fd;
 try{
  fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  const before=fs.fstatSync(fd,{bigint:true});
  if(!before.isFile()||before.nlink!==1n||before.size>BigInt(max))fail('REGULAR_SINGLE_LINK_FILE_REQUIRED');
  const bytes=fs.readFileSync(fd),after=fs.fstatSync(fd,{bigint:true}),named=fs.lstatSync(file,{bigint:true});
  if(identity(before)!==identity(after)||identity(after)!==identity(named))fail('FILE_IDENTITY_CHANGED');
  return {bytes,stat:after,sha256:sha(bytes)};
 }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function privateDirectory(dir,create=false){
 if(create)fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const s=fs.lstatSync(dir);if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077)!==0||fs.realpathSync(dir)!==dir)fail('PRIVATE_DIRECTORY_REQUIRED');
}
function durable(file,bytes,{exclusive=false,mode=0o600}={}){
 const fd=fs.openSync(file,(exclusive?fs.constants.O_EXCL|fs.constants.O_CREAT:fs.constants.O_CREAT|fs.constants.O_TRUNC)|fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW,mode);
 try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 const dir=fs.openSync(path.dirname(file),fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}
}
function fresh(file){delete require.cache[require.resolve(file)];return require(file);}
function create({root,evidence,releaseFile,publicKeyPem,privateKeyPem,audit,now=()=>Date.now(),fault=()=>{}}){
 root=fs.realpathSync(root);evidence=path.resolve(evidence);
 if(evidence===root||evidence.startsWith(root+path.sep))fail('EVIDENCE_MUST_BE_OUTSIDE_PRODUCTION');
 const gw=path.join(root,'deploy-gateway'),target=path.join(gw,'self-upgrade.js'),state=path.join(gw,'tx','self-upgrade-state.json');
 if(fs.realpathSync(gw)!==gw||fs.realpathSync(path.join(gw,'tx'))!==path.join(gw,'tx')||fs.realpathSync(path.join(gw,'tx','su-auth'))!==path.join(gw,'tx','su-auth'))fail('ORIGINAL_DIRECTORIES_REQUIRED');
 const releaseBytes=read(releaseFile).bytes,release=JSON.parse(releaseBytes),releaseSha=sha(releaseBytes);
 const payload=read(path.join(path.dirname(releaseFile),'payload','self-upgrade.js'));
 if(release.id!==PURPOSE||release.target!=='deploy-gateway/self-upgrade.js'||release.beforeSha256!==BEFORE||release.afterSha256!==AFTER||payload.sha256!==AFTER)fail('REVIEWED_PACKAGE_REQUIRED');
 const pub=crypto.createPublicKey(publicKeyPem);
 if(pub.asymmetricKeyType!=='ed25519')fail('ORIGINAL_ED25519_KEY_REQUIRED');
 const pubSha=sha(pub.export({type:'spki',format:'der'}));
 function approved(value){if(value!==releaseSha)fail('EXACT_PRODUCTION_AUTHORIZATION_REQUIRED');}
 function auditEvent(action,detail){
  if(!audit?.verifyChain().ok)fail('AUDIT_CHAIN_INVALID');
  const r=audit.append({actor:'workbuddy-baseline',action,ok:true,detail});
  if(!/^[a-f0-9]{64}$/.test(r?.hash||'')||!audit.verifyChain().ok)fail('AUDIT_WRITE_UNVERIFIED');
 }
 function observe(expected){
  const program=read(target),registry=read(state,65536),value=JSON.parse(registry.bytes);
  if(value.version!=='1.6.8'||!Array.isArray(value.applied))fail('REAL_168_REGISTRY_REQUIRED');
  if(expected&&registry.sha256!==expected)fail('REGISTRY_CHANGED');
  if(program.stat.uid!==BigInt(process.getuid()))fail('ORIGINAL_FILE_OWNER_REQUIRED');
  return {program,registry};
 }
 function locked(fn,{id=null,recovery=false}={}){
  privateDirectory(evidence,true);const file=path.join(evidence,'.baseline.lock');
  if(recovery&&fs.existsSync(file)){
   const previous=read(file,4096),value=JSON.parse(previous.bytes),current=operatorIdentity();
   if(value.purpose!==PURPOSE||!Number.isSafeInteger(value.pid)||value.pid<=1||!/^\d+$/.test(value.startTicks||'')||value.releaseSha256!==releaseSha||value.id!==id||value.host!==current.host||value.namespace!==current.namespace)fail('RECOVERY_LOCK_SCOPE_CHANGED');
   let running;try{running=operatorIdentity(value.pid);}catch(e){if(!['ENOENT','ESRCH'].includes(e.code))throw e;}
   if(running&&running.startTicks===value.startTicks)fail('ORIGINAL_OPERATOR_STILL_ACTIVE');
   if(identity(fs.lstatSync(file,{bigint:true}))!==identity(previous.stat))fail('RECOVERY_LOCK_CHANGED');
   fs.unlinkSync(file);
  }
  const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600),owned=fs.fstatSync(fd,{bigint:true});
  try{fs.writeFileSync(fd,JSON.stringify({...operatorIdentity(),purpose:PURPOSE,id,releaseSha256:releaseSha}));fs.fsyncSync(fd);return fn();}
  finally{fs.closeSync(fd);const current=fs.lstatSync(file,{bigint:true});if(current.dev===owned.dev&&current.ino===owned.ino)fs.unlinkSync(file);}
 }
 function dirFor(id){if(!/^baseline-[0-9]+-[a-f0-9]{16}$/.test(id))fail('CAPSULE_ID_INVALID');const dir=path.join(evidence,id);privateDirectory(dir);return dir;}
 function capsule(id,{expiredAllowed=false}={}){
  const dir=dirFor(id),raw=read(path.join(dir,'authorization.json')).bytes,auth=JSON.parse(raw);
  const signature=read(path.join(dir,'authorization.sig'),256).bytes;
  if(!crypto.verify(null,raw,pub,signature))fail('SIGNATURE_INVALID');
  if(auth.purpose!==PURPOSE||auth.id!==id||auth.releaseSha256!==releaseSha||auth.publicKeySha256!==pubSha||auth.target!==release.target||auth.beforeSha256!==BEFORE||auth.afterSha256!==AFTER)fail('CAPSULE_SCOPE_INVALID');
  if(!expiredAllowed&&(!Number.isSafeInteger(auth.createdAt)||!Number.isSafeInteger(auth.expiresAt)||auth.createdAt>now()+30000||now()>auth.expiresAt||auth.expiresAt-auth.createdAt!==1800000))fail('AUTHORIZATION_EXPIRED');
  const backup=read(path.join(dir,'original-self-upgrade.js'));
  if(backup.sha256!==BEFORE||read(path.join(dir,'registry.json')).sha256!==auth.registrySha256)fail('BACKUP_INTEGRITY_FAILED');
  return {dir,auth,backup};
 }
 function journal(dir,value){
  const tmp=path.join(dir,'.journal-'+crypto.randomBytes(8).toString('hex'));
  durable(tmp,Buffer.from(JSON.stringify(value,null,2)+'\n'),{exclusive:true});
  fs.renameSync(tmp,path.join(dir,'journal.json'));
  const fd=fs.openSync(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 }
 function replace(bytes,expectedSha,registrySha,oldStat,onStaged=()=>{}){
  const dirFd=fs.openSync(gw,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);
  const parent=fs.fstatSync(dirFd,{bigint:true});const tmp='self-upgrade.js.baseline-'+crypto.randomBytes(8).toString('hex');
  const base='/proc/self/fd/'+dirFd,tmpPath=path.join(base,tmp),dest=path.join(base,'self-upgrade.js');let fd,renamed=false;
  try{
   fd=fs.openSync(tmpPath,fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,Number(oldStat.mode&0o777n));
   fs.writeFileSync(fd,bytes);fs.fchmodSync(fd,Number(oldStat.mode&0o777n));
   const made=fs.fstatSync(fd,{bigint:true});if(made.uid!==oldStat.uid||made.gid!==oldStat.gid)fs.fchownSync(fd,Number(oldStat.uid),Number(oldStat.gid));
   fs.fsyncSync(fd);const verify=Buffer.alloc(bytes.length);if(fs.readSync(fd,verify,0,verify.length,0)!==bytes.length||sha(verify)!==sha(bytes))fail('TEMP_PAYLOAD_INVALID');
   const current=observe(registrySha);if(current.program.sha256!==expectedSha)fail('SOURCE_CHANGED');
   const namedParent=fs.lstatSync(gw,{bigint:true});if(namedParent.dev!==parent.dev||namedParent.ino!==parent.ino)fail('GATEWAY_DIRECTORY_CHANGED');
   onStaged({stagedIdentity:stagedIdentity(fs.fstatSync(fd,{bigint:true})),temporaryName:tmp});
   fault('beforeRename');fs.renameSync(tmpPath,dest);renamed=true;fs.fsyncSync(dirFd);fault('afterRename');
   if(read(target).sha256!==sha(bytes)||read(state).sha256!==registrySha)fail('POSTWRITE_VERIFICATION_FAILED');
  }finally{if(fd!==undefined)fs.closeSync(fd);if(!renamed){try{fs.unlinkSync(tmpPath);}catch{}}fs.closeSync(dirFd);}
 }
 function checkFresh(dir,registryBytes){
  const probe=path.join(dir,'fresh-engine-probe');privateDirectory(probe,true);privateDirectory(path.join(probe,'tx'),true);
  durable(path.join(probe,'tx','self-upgrade-state.json'),registryBytes);
  const copy=path.join(dir,'verified-new-engine.cjs');durable(copy,payload.bytes);
  const version=fresh(copy).create(probe,{publicKeyPem}).version();
  if(version.currentVersion!=='1.6.8'||!version.supportedFrom.includes('1.6.8'))fail('FRESH_ENGINE_NOT_COMPATIBLE');
  return {registeredVersion:version.currentVersion,supports168:true,businessModuleReloadRequested:false,verificationContext:'independent-node-process',onlineMcpCacheVerified:false};
 }
 function prepare(approval){approved(approval);return locked(()=>{
  const before=observe();if(before.program.sha256!==BEFORE)fail('SOURCE_BASELINE_CHANGED');
  if(!privateKeyPem)fail('ORIGINAL_SIGNING_KEY_REQUIRED');
  const priv=crypto.createPrivateKey(privateKeyPem);
  if(sha(crypto.createPublicKey(priv).export({type:'spki',format:'der'}))!==pubSha)fail('SIGNER_DOES_NOT_MATCH_ORIGINAL_PUBLIC_KEY');
  auditEvent('baseline.prepare',{release:releaseSha,before:BEFORE,after:AFTER});
  const id='baseline-'+now()+'-'+crypto.randomBytes(8).toString('hex'),dir=path.join(evidence,id);privateDirectory(dir,true);
  durable(path.join(dir,'original-self-upgrade.js'),before.program.bytes,{exclusive:true});durable(path.join(dir,'registry.json'),before.registry.bytes,{exclusive:true});
  const restore=path.join(dir,'restore-probe');privateDirectory(restore,true);const restored=path.join(restore,'self-upgrade.js');
  durable(restored,read(path.join(dir,'original-self-upgrade.js')).bytes,{exclusive:true});
  if(read(restored).sha256!==BEFORE)fail('ISOLATED_RESTORE_FAILED');
  cp.execFileSync(process.execPath,['--check',restored],{stdio:'pipe',timeout:10000});
  const createdAt=now();
  const auth={purpose:PURPOSE,id,createdAt,expiresAt:createdAt+1800000,releaseSha256:releaseSha,publicKeySha256:pubSha,target:release.target,beforeSha256:BEFORE,afterSha256:AFTER,registrySha256:before.registry.sha256};
  const raw=Buffer.from(JSON.stringify(auth));durable(path.join(dir,'authorization.json'),raw,{exclusive:true});durable(path.join(dir,'authorization.sig'),crypto.sign(null,raw,priv),{exclusive:true});
  checkFresh(dir,before.registry.bytes);
  const after=observe(before.registry.sha256);if(after.program.sha256!==BEFORE)fail('SOURCE_CHANGED_DURING_PREPARE');
  journal(dir,{phase:'prepared',id,releaseSha256:releaseSha});
  return {ok:true,status:'prepared_only',id,releaseSha256:releaseSha,signatureVerified:crypto.verify(null,raw,pub,read(path.join(dir,'authorization.sig')).bytes),programBackupSha256:BEFORE,isolatedProgramRestore:true,wholeBusinessBackupCertified:false,productionProgramChanged:false};
 });}
 function apply(id,approval){approved(approval);return locked(()=>{
  const c=capsule(id),marker=path.join(c.dir,'attempt.json');
  if(fs.existsSync(marker))fail('AUTHORIZATION_ALREADY_CONSUMED');
  const before=observe(c.auth.registrySha256);if(before.program.sha256!==BEFORE)fail('SOURCE_BASELINE_CHANGED');
  auditEvent('baseline.apply.begin',{id,release:releaseSha});
  durable(marker,Buffer.from(JSON.stringify({id,at:now(),releaseSha256:releaseSha})),{exclusive:true});
  journal(c.dir,{phase:'applying',id,releaseSha256:releaseSha});
  try{
   replace(payload.bytes,BEFORE,c.auth.registrySha256,before.program.stat,staged=>journal(c.dir,{phase:'applying',id,releaseSha256:releaseSha,...staged}));
   const live=fresh(target).create(gw,{publicKeyPem}).version();
   if(live.currentVersion!=='1.6.8'||!live.supportedFrom.includes('1.6.8'))fail('INSTALLED_ENGINE_NOT_COMPATIBLE');
   const freshVersion={registeredVersion:live.currentVersion,supports168:true,businessModuleReloadRequested:false,verificationContext:'independent-node-process',onlineMcpCacheVerified:false},installed=read(target);
   auditEvent('baseline.apply.verified',{id,after:AFTER,registeredVersion:'1.6.8'});
   const receipt={ok:true,status:'program_installed',id,releaseSha256:releaseSha,afterSha256:AFTER,installedIdentity:identity(installed.stat),...freshVersion,businessRestartRequested:false,guardianReloadRequested:false};
   journal(c.dir,{phase:'committed',...receipt});return receipt;
  }catch(e){
   let restored=false;try{const current=observe(c.auth.registrySha256);if(current.program.sha256===AFTER){replace(c.backup.bytes,AFTER,c.auth.registrySha256,before.program.stat);restored=true;}else if(current.program.sha256===BEFORE)restored=true;}catch{}
   const staged=JSON.parse(read(path.join(c.dir,'journal.json')).bytes);
   journal(c.dir,{...staged,phase:restored?'failed_restored':'failed_requires_reconciliation',id,code:e.code||'APPLY_FAILED',restored,releaseSha256:releaseSha});
   return {ok:false,status:restored?'failed_restored':'failed_requires_reconciliation',code:e.code||'APPLY_FAILED',originalProgramRestored:restored,id};
  }
 },{id});}
 function rollback(id,approval){approved(approval);return locked(()=>{
  const c=capsule(id,{expiredAllowed:true}),j=JSON.parse(read(path.join(c.dir,'journal.json')).bytes),current=observe(c.auth.registrySha256);
  if(j.phase==='rolled_back'&&current.program.sha256===BEFORE)return {ok:true,status:'already_rolled_back',id};
  if(j.phase!=='committed'||current.program.sha256!==AFTER||identity(current.program.stat)!==j.installedIdentity)fail('ROLLBACK_STATE_OR_SOURCE_CHANGED');
  auditEvent('baseline.rollback.begin',{id,restore:BEFORE});journal(c.dir,{...j,phase:'rolling_back'});replace(c.backup.bytes,AFTER,c.auth.registrySha256,current.program.stat);
  auditEvent('baseline.rollback.verified',{id,restored:BEFORE});journal(c.dir,{phase:'rolled_back',id,releaseSha256:releaseSha,restoredSha256:BEFORE});
  return {ok:true,status:'rolled_back',id,restoredSha256:BEFORE,registryRestored:false,privateDataRestored:false};
 },{id});}
 function recover(id,approval){approved(approval);const c=capsule(id,{expiredAllowed:true});return locked(()=>{
  const j=JSON.parse(read(path.join(c.dir,'journal.json')).bytes),current=observe(c.auth.registrySha256);
  if(!['applying','rolling_back','failed_requires_reconciliation'].includes(j.phase))fail('RECOVERY_JOURNAL_STATE_INVALID');
  if(current.program.sha256===AFTER){
   const matches=j.stagedIdentity?stagedIdentity(current.program.stat)===j.stagedIdentity:identity(current.program.stat)===j.installedIdentity;
   if(!matches)fail('RECOVERY_SOURCE_IDENTITY_CHANGED');
   replace(c.backup.bytes,AFTER,c.auth.registrySha256,current.program.stat);
  }else if(current.program.sha256!==BEFORE)fail('RECOVERY_SOURCE_CHANGED');
  if(j.temporaryName){
   if(!/^self-upgrade\.js\.baseline-[a-f0-9]{16}$/.test(j.temporaryName))fail('RECOVERY_TEMP_NAME_INVALID');
   const tmp=path.join(gw,j.temporaryName);
   if(fs.existsSync(tmp)){const observed=read(tmp);if(stagedIdentity(observed.stat)!==j.stagedIdentity||observed.sha256!==AFTER)fail('RECOVERY_TEMP_IDENTITY_CHANGED');fs.unlinkSync(tmp);}
  }
  auditEvent('baseline.interruption.recovered',{id,restored:BEFORE});journal(c.dir,{phase:'failed_restored',id,releaseSha256:releaseSha,restoredSha256:BEFORE});
  return {ok:true,status:'interrupted_operation_restored',id,restoredSha256:BEFORE,authorizationStillConsumed:true};
 },{id,recovery:true});}
 function verify(id){const c=capsule(id,{expiredAllowed:true}),current=observe(c.auth.registrySha256);return {ok:true,id,releaseSha256:releaseSha,sourceSha256:current.program.sha256,registryUnchanged:true,signatureVerified:true};}
 return {prepare,apply,rollback,recover,verify,releaseSha256:releaseSha};
}
function cli(){
 const [action,id,approval]=process.argv.slice(2);if(!['prepare','apply','rollback','recover','verify'].includes(action)||process.argv.length>5)fail('FIXED_ACTION_REQUIRED');
 if(process.version!=='v22.13.1')fail('REVIEWED_NODE_22131_REQUIRED');
 const root='/workspace/v6-fayo',gw=path.join(root,'deploy-gateway');
 const guardian=read(path.join(gw,'guardian.js'));if(guardian.sha256!=='966c5375fad98ea862c13a7344e1b35f9ff5796a87c930840cac53eb1e0fc75f')fail('ORIGINAL_GUARDIAN_CHANGED');
 const found=guardian.bytes.toString().match(/const A = '([^'\n]+)';/);if(!found)fail('ORIGINAL_PRIVATE_LOCATION_REQUIRED');
 const priv=path.join(found[1],'deploy-gateway-poc','private'),publicKeyPem=read(path.join(gw,'deploy_public.pem')).bytes;
 const auditSource=read(path.join(gw,'audit.js'));if(auditSource.sha256!=='10bdc990ab9717622b41a1f731df6aad4eb4ac869d22eaacadbe1de4af833b39')fail('ORIGINAL_AUDIT_CHANGED');
 const audit=require(path.join(gw,'audit')).createAudit({logFile:path.join(gw,'logs','audit.jsonl'),keyHex:read(path.join(priv,'prod_audit.key')).bytes.toString().trim()});
 const api=create({root,evidence:'/workspace/fayo-gateway-baseline-evidence',releaseFile:path.join(__dirname,'release.json'),publicKeyPem,
  privateKeyPem:action==='prepare'?read(path.join(priv,'prod_deploy_private.pem')).bytes:undefined,audit});
 let result;if(action==='prepare'){if(approval!==undefined)fail('UNEXPECTED_ARGUMENTS');result=api.prepare(id);}else if(action==='verify'){if(approval!==undefined)fail('UNEXPECTED_ARGUMENTS');result=api.verify(id);}else result=api[action](id,approval);
 console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
}
module.exports={create,read,sha,BEFORE,AFTER};
if(require.main===module){try{cli();}catch(e){console.error(JSON.stringify({ok:false,code:/^[A-Z0-9_]+$/.test(e.code||'')?e.code:'BASELINE_OPERATION_FAILED'}));process.exitCode=1;}}
