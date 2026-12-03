'use strict';
// Uncertified, isolated research candidate; NO production or CI consumer.
// Only our fixed parser child. No supplied files, commands, mounts or flags.
// The accepted original runtime preflight remains the functional evidence.
const fs=require('node:fs'),crypto=require('node:crypto'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const appRoot=path.resolve(__dirname,'../../../../V6_BO');
const {sandboxArgs,decodePdfOutput}=require(path.join(appRoot,'src/core/fayo-e3-pdf-pages'));
const fixture=require(path.join(appRoot,'tests/helpers/financial-pdf-fixture'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),LIMIT=2*1024*1024;
const marker='明确合成 PDF 子进程隔离证明',raw=fixture(marker+'\n单位：元\n净利润    1    0\f');
const at=Date.parse('2026-12-03T10:00:00+08:00'),metadata={sourceUrl:'https://static.cninfo.com.cn/finalpage/2026-12-03/1234.PDF',rawSha256:sha(raw),receivedAt:at,knownAt:at,asOf:at};
const read=file=>fs.readFileSync(file,'utf8').trim();
function system(){
 let ubuntu=false,restriction=null;
 try{ubuntu=/^ID=ubuntu$/m.test(read('/etc/os-release'));}catch{}
 try{const value=read('/proc/sys/kernel/apparmor_restrict_unprivileged_userns');restriction=/^[01]$/.test(value)?Number(value):null;}catch{}
 return {ubuntu,userNamespaceRestriction:restriction,restrictedProfileRequired:ubuntu};
}
function status(pid){
 const text=read('/proc/'+pid+'/status'),out={};
 for(const key of ['PPid','CapEff','CapPrm','CapInh','CapBnd','NoNewPrivs']){
  const m=new RegExp('^'+key+':\\s+([0-9a-f]+)$','m').exec(text);if(m)out[key]=m[1];
 }
 return out;
}
function ownDescendant(root,pid){
 try{for(let n=0;n<6;n++){if(pid===root)return Number(status(root).PPid)===process.pid;pid=Number(status(pid).PPid);if(!Number.isSafeInteger(pid)||pid<=1)return false;}}catch{}
 return false;
}
function descendants(root){
 const out=[],queue=[{pid:root,depth:0}];
 while(queue.length&&out.length<12){const item=queue.shift();if(!ownDescendant(root,item.pid))continue;out.push(item);
  if(item.depth>=4)continue;
  try{const children=read('/proc/'+item.pid+'/task/'+item.pid+'/children');for(const p of children.split(/\s+/)){const pid=Number(p);if(Number.isSafeInteger(pid)&&pid>1)queue.push({pid,depth:item.depth+1});}}catch{}
 }
 return out;
}
function observe(root){
 for(const {pid,depth} of descendants(root)){
  try{
   if(fs.readlinkSync('/proc/'+pid+'/exe')!=='/usr/bin/pdftotext'||!ownDescendant(root,pid))continue;
   const s=status(pid),capabilities=Object.fromEntries(['CapEff','CapPrm','CapInh','CapBnd'].map(key=>[key,/^[0-9a-f]{16}$/.test(s[key]||'')?s[key]:null]));
   let profileMatched=null;
   try{profileMatched=read('/proc/'+pid+'/attr/current')==='bwrap//&unpriv_bwrap (enforce)';}catch{}
   const separateNetworkNamespace=fs.readlinkSync('/proc/'+pid+'/ns/net')!==fs.readlinkSync('/proc/self/ns/net');
   if(!ownDescendant(root,pid))continue;
   return {observedOwnParserChild:true,depth,capabilities,noNewPrivs:s.NoNewPrivs==='1',restrictedChildProfileMatched:profileMatched,
    separateNetworkNamespace,effectivePermittedInheritableZero:['CapEff','CapPrm','CapInh'].every(key=>capabilities[key]!==null&&/^0+$/.test(capabilities[key]))};
  }catch{}
 }
 return null;
}
async function main(){
 if(process.argv.length!==2){console.log(JSON.stringify({ok:false,code:'PDF_CHILD_PROOF_ACCEPTS_NO_ARGUMENTS'}));return 1;}
 const environment=system(),args=sandboxArgs(),started=performance.now(),fds=new Set(),stdout=[],stderr=[];
 let child,dir,fifo,dirIdentity,fifoIdentity,bytes=0,errorCode=null,closed=null,proof=null,sent=false,timedOut=false,cleanupComplete=false;
 const identity=stat=>stat.dev+':'+stat.ino,close=fd=>{if(fds.delete(fd))try{fs.closeSync(fd);}catch{}};
 const terminate=()=>{if(!child||closed)return;
  if(child.pid)for(const {pid} of descendants(child.pid).reverse())if(ownDescendant(child.pid,pid))try{process.kill(pid,'SIGKILL');}catch{}
  child.kill('SIGKILL');
 };
 try{
  if(raw.length>4096)throw Error('FIXED_PDF_PIPE_BUDGET');
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pdf-child-'));fs.chmodSync(dir,0o700);dirIdentity=identity(fs.lstatSync(dir));fifo=path.join(dir,'input');
  const mk=spawnSync('/usr/bin/mkfifo',['-m','600','--',fifo],{timeout:500,maxBuffer:1024,stdio:'ignore',env:{PATH:'/usr/bin',LANG:'C.UTF-8'}});
  if(mk.error||mk.status!==0||mk.signal)throw Error('FIXED_FIFO_UNAVAILABLE');
  const st=fs.lstatSync(fifo);if(!st.isFIFO()||(st.mode&0o777)!==0o600)throw Error('FIXED_FIFO_IDENTITY_INVALID');fifoIdentity=identity(st);
  // Bootstrap our own FIFO without a blocking open; then give the original
  // parser a BLOCKING read fd, avoiding Node async socket-stdio's empty read.
  const bootstrap=fs.openSync(fifo,fs.constants.O_RDWR|fs.constants.O_NONBLOCK);fds.add(bootstrap);
  const reader=fs.openSync(fifo,fs.constants.O_RDONLY);fds.add(reader);
  const writer=fs.openSync(fifo,fs.constants.O_WRONLY);fds.add(writer);close(bootstrap);
  child=spawn('/usr/bin/bwrap',args,{env:{PATH:'/usr/bin',LANG:'C.UTF-8'},stdio:[reader,'pipe','pipe']});close(reader);
  child.on('error',e=>{errorCode=/^[A-Z_0-9]+$/.test(e.code||'')?e.code:'SPAWN_FAILED';});
  const collect=target=>chunk=>{bytes+=chunk.length;if(bytes<=LIMIT)target.push(chunk);else errorCode='OUTPUT_LIMIT';};
  child.stdout.on('data',collect(stdout));child.stderr.on('data',collect(stderr));child.on('close',(code,signal)=>{closed={exit:code,signal};});
  while(!closed){
   if(child.pid&&!proof)proof=observe(child.pid);
   if(proof&&!sent){
    if(identity(fs.fstatSync(writer))!==fifoIdentity)throw Error('FIXED_FIFO_IDENTITY_INVALID');
    sent=true;if(fs.writeSync(writer,raw)!==raw.length)throw Error('FIXED_FIFO_PARTIAL_WRITE');close(writer);
   }
   if(errorCode||performance.now()-started>=2000){timedOut=!errorCode;terminate();break;}
   await new Promise(resolve=>setTimeout(resolve,10));
  }
 }catch(e){errorCode=/^[A-Z_0-9]+$/.test(e.message||'')?e.message:'PDF_CHILD_PROOF_UNAVAILABLE';}
 finally{
  for(const fd of [...fds])close(fd);terminate();
  // Remove only the exact private FIFO/directory we created, never recursively
  // clear an unknown replacement or another process's temporary files.
  try{if(dir&&identity(fs.lstatSync(dir))===dirIdentity&&!fs.lstatSync(dir).isSymbolicLink()){
   const names=fs.readdirSync(dir);
   if(names.length===1&&names[0]==='input'&&identity(fs.lstatSync(fifo))===fifoIdentity&&fs.lstatSync(fifo).isFIFO())fs.unlinkSync(fifo);
   if(fs.readdirSync(dir).length===0){fs.rmdirSync(dir);cleanupComplete=true;}
  }}catch{}
 }
 const output=Buffer.concat(stdout),warnings=Buffer.concat(stderr);let parsed=null;
 if(closed?.exit===0&&!closed.signal&&!errorCode&&!timedOut)try{parsed=decodePdfOutput(raw,output,metadata,{warnings:warnings.length!==0});}catch{}
 const parserPassed=parsed?.status==='text-extracted-review'&&parsed.parserWarnings===false&&parsed.limited===false&&parsed.pages.length===1&&parsed.pages[0].text.includes(marker);
 const profilePassed=!environment.ubuntu||environment.userNamespaceRestriction===1&&proof?.restrictedChildProfileMatched===true;
 const ok=!!proof&&proof.effectivePermittedInheritableZero&&proof.noNewPrivs&&proof.separateNetworkNamespace&&profilePassed&&parserPassed&&!timedOut&&!errorCode&&cleanupComplete;
 console.log(JSON.stringify({schemaVersion:1,mode:'own-fixed-pdf-parser-child-proof',ok,node:process.versions.node,environment,
  profileProofApplicability:environment.ubuntu?'Ubuntu restriction1 and exact distribution child profile required':'Non-Ubuntu: distribution profile not certified here',proof,
  execution:{...closed,errno:errorCode,timedOut,deadlineMs:2000,stderrBytes:warnings.length,stderrSha256:sha(warnings),rawStderrWithheld:true,privateFifoCleanupComplete:cleanupComplete,
   limitation:!proof?'own-parser-child-not-observable-within-budget':null},
  actualParser:{status:parsed?.status||null,parserWarnings:parsed?.parserWarnings??null,markerPresent:!!parserPassed},
  syntheticInputSha256:sha(raw),sandboxArgumentsSha256:sha(JSON.stringify(args)),originalSandboxArgumentsUnchanged:true,arbitraryInputAccepted:false,
  externalRequests:0,productionWrites:0},null,2));return ok?0:1;
}
main().then(code=>{process.exitCode=code;}).catch(()=>{console.log(JSON.stringify({ok:false,code:'PDF_CHILD_PROOF_UNAVAILABLE'}));process.exitCode=1;});
