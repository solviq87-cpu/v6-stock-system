'use strict';
// Private append-only research history. It never owns accounts or production settings.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {withAccountLock,isLockRecoveryArtifact}=require('./account-process-lock');
const {spawnSync}=require('node:child_process');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const FLAGS={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
const MAX_EVENTS=2000,MAX_EVENT=2*1024*1024,MAX_TOTAL=128*1024*1024;
// Additive research projections share the original private hash chain and lock.
// They never write the account ledger or alter the old preference contract.
const EVENT_KINDS=['analysis','screen','preferences','preset','diagnostic','manual-loop','evolution-preferences','candidate-lifecycle'];
function canonical(value,depth=0){
 if(depth>32)throw Error('研究记录嵌套超限');
 if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number'&&Number.isFinite(value))return value;
 if(Array.isArray(value)){if(value.length>10000)throw Error('研究记录数组超限');return value.map(v=>canonical(v,depth+1));}
 if(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value))){
  const out={};for(const k of Object.keys(value).sort()){
   if(['__proto__','prototype','constructor'].includes(k))throw Error('研究字段无效');
   if(value[k]!==undefined)out[k]=canonical(value[k],depth+1);
  }return out;
 }throw Error('研究记录必须为有限JSON数据');
}
const encode=value=>JSON.stringify(canonical(value));
const digestCanonical=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digest=value=>digestCanonical(canonical(value));
function privateRoot(root,create=false){
 if(typeof root!=='string'||!path.isAbsolute(root)||root.includes('\0'))throw Error('研究存储需要私有绝对路径');
 const full=path.resolve(root);if(full===path.parse(full).root||full.split(path.sep).some(p=>p.toLowerCase()==='public'))throw Error('禁止公开研究存储');
 let at=path.parse(full).root;
 for(const p of full.slice(at.length).split(path.sep).filter(Boolean)){
  at=path.join(at,p);try{const s=fs.lstatSync(at);if(s.isSymbolicLink()||!s.isDirectory())throw Error('研究路径禁止符号链接');}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 if(create)fs.mkdirSync(full,{recursive:true,mode:0o700});
 if(fs.existsSync(full)&&fs.statSync(full).mode&0o077)throw Error('研究目录须为0700');
 return full;
}
const STAT={bigint:true};
const fileIdentity=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
const dirIdentity=s=>[s.dev,s.ino,s.mode].join(':');
function committedNames(dir){
 const names=fs.readdirSync(dir).filter(n=>n!=='workspace.guard'&&!isLockRecoveryArtifact('workspace',n)&&!/^\.stage-[a-f0-9]{24}$/.test(n)).sort();
 if(names.length>MAX_EVENTS||names.some(n=>!/^\d{6}\.json$/.test(n)))throw Error('研究历史目录损坏或超限');
 return names;
}
function checkedFile(file,maxBytes){
 if(maxBytes<=0)throw Error('研究文件权限或容量无效');
 const receipt=readBoundedJsonEvidence(file,{maxBytes,minBytes:1,rejectPublic:true,invalidJsonMessage:'研究记录JSON无效，完整性校验失败'});
 if((receipt.stat.mode&0o077n)!==0n)throw Error('研究文件权限或容量无效');
 return receipt;
}
class WorkspaceSnapshotChanged extends Error{
 constructor(){super('研究历史读取期间证据变化');this.code='WORKSPACE_SNAPSHOT_CHANGED';this.retryable=true;}
}
function readVerifiedEventsOnce(root,{asOf,includeReceipt},cost){
 if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now())throw Error('研究查询时点无效');
 const dir=privateRoot(root);if(!fs.existsSync(dir))return {rows:[],bytes:0,...(includeReceipt?{availability:'not-present',asOf,observedAt:Date.now(),records:[]}:{} )};
 const before=fs.lstatSync(dir,STAT);
 if(!before.isDirectory()||(before.mode&0o077n)!==0n)throw Error('研究目录须为0700');
 const names=committedNames(dir),identities=[],requests=new Set(),revisions=new Map(),presets=new Map();
 let previous=null,bytes=0;const out=[],records=includeReceipt?[]:null;
 for(const [i,name]of names.entries()){
  if(name!==String(i+1).padStart(6,'0')+'.json')throw Error('研究历史链缺失');
  const file=path.join(dir,name),receipt=checkedFile(file,Math.min(MAX_EVENT,MAX_TOTAL-bytes)),e=receipt.data;
  cost.completeBufferReads++;cost.completeBufferBytes+=receipt.raw.length;
  bytes+=receipt.raw.length;identities.push([file,fileIdentity(receipt.stat)]);
  if(!e||typeof e!=='object'||Array.isArray(e))throw Error('研究历史完整性校验失败');
  const {hash,...body}=e,revisionMap=e.kind==='preset'?presets:revisions,revisionKey=e.kind==='preset'?e.data?.name:e.kind;
  const nextRevision=(revisionMap.get(revisionKey)||0)+1;
  // Both original digests cover the same nested payload at the same depth.
  // Normalize it once per read. Keep both hashes and the on-disk format.
  const normalized=canonical(body);
  if(e.schemaVersion!==1||e.sequence!==i+1||e.previousHash!==(previous?.hash??null)||digestCanonical(normalized)!==hash||
    !EVENT_KINDS.includes(e.kind)||!Object.hasOwn(e,'data')||typeof e.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(e.requestId)||requests.has(e.requestId)||
    e.inputHash!==digestCanonical({data:normalized.data,kind:normalized.kind})||e.revision!==nextRevision||
    !Number.isSafeInteger(e.recordedAt)||e.recordedAt<=0||e.recordedAt>Date.now()||previous&&e.recordedAt<previous.recordedAt||
    Number.isSafeInteger(e.data?.asOf)&&e.data.asOf>e.recordedAt||
    Object.keys(FLAGS).some(k=>e[k]!==FLAGS[k]))throw Error('研究历史完整性校验失败');
  requests.add(e.requestId);revisionMap.set(revisionKey,nextRevision);
  if(records)records.push({hash:e.hash,sequence:e.sequence,kind:e.kind,recordedAt:e.recordedAt,bytes:receipt.raw.length});
  previous=e;if(e.recordedAt<=asOf)out.push(e);
 }
 // An active writer may stage files, but cannot change the committed prefix
 // during a successful read. Check earlier files too, not just the last one.
 for(const [file,id] of identities)if(fileIdentity(fs.lstatSync(file,STAT))!==id)throw Error('研究历史读取期间证据变化');
 const after=fs.lstatSync(dir,STAT),endNames=committedNames(dir);
 if(dirIdentity(before)!==dirIdentity(after))throw Error('研究历史读取期间证据变化');
 if(endNames.length!==names.length||endNames.some((name,i)=>name!==names[i])){
  // Only a strict extension of the already verified names can be a concurrent
  // append. Removal, reordering, changed files or invalid new records stay errors.
  if(endNames.length>names.length&&names.every((name,i)=>endNames[i]===name))throw new WorkspaceSnapshotChanged();
  throw Error('研究历史读取期间证据变化');
 }
 return {rows:out,bytes,...(includeReceipt?{availability:'verified',asOf,observedAt:Date.now(),records}:{} )};
}
function readVerifiedEvents(root,{asOf=Date.now(),includeReceipt=false}={}){
 // Freeze the original cutoff once. Retrying never promotes a later receipt
 // into historical visibility and never skips any original integrity check.
 const cost={completeBufferReads:0,completeBufferBytes:0};
 for(let attempt=1;attempt<=3;attempt++){
  try{const result=readVerifiedEventsOnce(root,{asOf,includeReceipt},cost);
   return includeReceipt?{...result,readCost:{attempts:attempt,...cost}}:result;
  }catch(error){
   if(!(error instanceof WorkspaceSnapshotChanged))throw error;
   if(attempt===3)throw Object.assign(error,{attempts:attempt,readCost:{attempts:attempt,...cost}});
  }
 }
}
function readEvents(root,options){return readVerifiedEvents(root,options).rows;}
// Read-only receipt from the same strict chain pass, not a second directory scan.
// Current physical byte counts include records after the requested historical cutoff.
function readEventReceipt(root,options){return readVerifiedEvents(root,{...options,includeReceipt:true});}
// For command readers that race the original publisher. The underlying strict reader is unchanged.
function readEventsWithGuard(root) {
  const dir = privateRoot(root), guard = path.join(dir, 'workspace.guard');
  const openGuard = () => fs.openSync(guard, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  let fd;
  try { fd = openGuard(); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    let entries;
    try { entries = fs.readdirSync(dir); } catch (failure) {
      if (failure.code === 'ENOENT') return [];
      throw failure;
    }
    if (!entries.length) return [];
    if (!entries.includes('workspace.guard')) {
      // Some imported histories have no permanent guard. Preserve the strict
      // reader and all its errors. Recheck if a current writer introduced one.
      const legacy = readEvents(dir);
      try { fd = openGuard(); } catch (failure) {
        if (failure.code !== 'ENOENT') throw failure;
        return legacy;
      }
    } else fd = openGuard();
  }
  try {
    const stat = {bigint:true}, original = fs.fstatSync(fd, stat);
    function checkGuard() {
      const named = fs.lstatSync(guard, stat), opened = fs.fstatSync(fd, stat);
      if (!original.isFile() || original.nlink !== 1n || original.size !== 0n || (original.mode & 0o077n) !== 0n ||
          ['dev','ino','mode','nlink','size','mtimeNs','ctimeNs'].some(k => original[k] !== named[k] || original[k] !== opened[k]))
        throw Error('研究档案读锁身份无效');
    }
    checkGuard();
    // Share the writer's permanent kernel guard only while reading. This
    // covers link publication and stage cleanup without retrying evidence errors.
    const lock = spawnSync('flock', ['-s', '-w', '0.15', '-E', '75', '3'], {stdio:['ignore','ignore','ignore',fd], timeout:500});
    if (!lock.error && lock.status === 75) {
      checkGuard();
      throw Object.assign(Error('研究档案读锁暂忙'), {lockCode:'ACCOUNT_BUSY'});
    }
    if (lock.error || lock.status !== 0) throw Error('研究档案读锁无法确认');
    checkGuard();
    const events = readEvents(dir);
    checkGuard();
    return events;
  } finally { fs.closeSync(fd); }
}
function confirmEventFile(file,event){
 const receipt=checkedFile(file,MAX_EVENT);
 if(encode(receipt.data)!==encode(event))throw Error('研究保存读回不一致');
 const id=fileIdentity(receipt.stat),fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  if(fileIdentity(fs.fstatSync(fd,STAT))!==id||fileIdentity(fs.lstatSync(file,STAT))!==id)throw Error('研究保存读回不一致');
  fs.fsyncSync(fd);
  if(fileIdentity(fs.fstatSync(fd,STAT))!==id||fileIdentity(fs.lstatSync(file,STAT))!==id)throw Error('研究保存读回不一致');
 }finally{fs.closeSync(fd);}
}
function confirmCommit(dir,event){
 // A previous attempt may have published the inode but failed its directory
 // sync. Exact replays must confirm that commit, not merely find its request ID.
 const file=path.join(dir,String(event.sequence).padStart(6,'0')+'.json');
 confirmEventFile(file,event);
 const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
function appendEvent(root,kind,data,{requestId,expectedRevision,now=Date.now(),beforeCommit,beforeCommitLocked,waitForReaders=false}={}){
 if(!EVENT_KINDS.includes(kind)||!Number.isSafeInteger(now)||now<=0||now>Date.now())throw Error('研究记录类型或时点无效');
 if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(requestId))throw Error('需要有效的研究请求ID');
 const clean=canonical(data),inputHash=digest({kind,data:clean});
 if(Number.isSafeInteger(clean.asOf)&&clean.asOf>now)throw Error('禁止保存未来研究');
 const deny=()=>{throw Object.assign(Error('编辑授权或主实例角色已变化，研究写入取消'),{code:'WORKSPACE_AUTHORIZATION',httpStatus:403});};
 const authorized=context=>{
  if(beforeCommit!==undefined&&(typeof beforeCommit!=='function'||beforeCommit()!==true))deny();
  if(context!==undefined&&beforeCommitLocked!==undefined&&(typeof beforeCommitLocked!=='function'||beforeCommitLocked(context)!==true))deny();
 };
 if(beforeCommitLocked!==undefined&&typeof beforeCommitLocked!=='function')deny();
 authorized();
 const dir=privateRoot(root,true);
 return withAccountLock(path.join(dir,'workspace'),()=>{
  const {rows:events,bytes}=readVerifiedEvents(dir),old=events.find(e=>e.requestId===requestId);
  if(old){if(old.inputHash!==inputHash)throw Object.assign(Error('同请求ID内容冲突'),{workspaceConflict:'request'});authorized({events,now,reused:true,existing:old});confirmCommit(dir,old);return {...old,reused:true};}
  const revision=events.filter(e=>e.kind===kind&&(kind!=='preset'||e.data.name===clean.name)).length;
  if(expectedRevision!==undefined&&expectedRevision!==revision)throw Object.assign(Error('研究设置版本冲突，请重新读取'),{workspaceConflict:'revision'});
  if(events.length>=MAX_EVENTS)throw Error('研究档案达到容量，请归档后继续');
  const previous=events.at(-1);if(previous&&now<previous.recordedAt)throw Error('研究记录时钟回退，未改写历史');
  const executionReceipt=require('./research-job-metadata').createExecutionReceipt({kind,data:clean,inputHash});
  const body={schemaVersion:1,sequence:events.length+1,previousHash:previous?.hash,
   kind,requestId,inputHash,recordedAt:now,revision:revision+1,...FLAGS,data:clean,...(executionReceipt?{executionReceipt}:{})};
  // Absence is represented consistently as null in the first record.
  body.previousHash=previous?.hash??null;
  const event={...body,hash:digest(body)},raw=encode(event);
  if(Buffer.byteLength(raw)>MAX_EVENT)throw Error('单次研究记录超过2MiB');
  if(bytes+Buffer.byteLength(raw)>MAX_TOTAL)throw Error('研究档案超过128MiB');
  const context={events,now,reused:false,existing:null};
  authorized(context);
  const temp=path.join(dir,'.stage-'+crypto.randomBytes(12).toString('hex')),target=path.join(dir,String(event.sequence).padStart(6,'0')+'.json');let fd;
  try{fd=fs.openSync(temp,'wx',0o600);fs.writeFileSync(fd,raw);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
   confirmEventFile(temp,event);
   // Recheck after disk I/O, immediately before publishing the immutable event.
   authorized(context);fs.linkSync(temp,target);
   confirmCommit(dir,event);
  }finally{
   if(fd!==undefined)fs.closeSync(fd);
   // A leftover private stage is already excluded by the original reader.
   // Cleanup cannot turn a confirmed commit into failure or hide its real error.
   try{fs.unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')console.warn('[研究保存] 暂存文件清理失败，请在私有目录核验');}
  }
  return {...event,reused:false};
 },{waitForReaders});
}
function preferenceInput(value){
 if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).some(k=>!['objective','horizonDays','maxPositionPct','avoidSectors','excludedSymbols','unresolved'].includes(k)))throw Error('研究约束字段无效');
 const text=(s,max)=>typeof s==='string'&&s.length<=max&&!/(?:https?:\/\/|webhook|sharecode|api[_ -]?key|password|bearer\s|token\s*[:=])/i.test(s);
 if(!text(value.objective??'',500)||![1,5,20,60].includes(value.horizonDays??5)||value.maxPositionPct!==undefined&&value.maxPositionPct!==null&&
  (typeof value.maxPositionPct!=='number'||!Number.isFinite(value.maxPositionPct)||value.maxPositionPct<=0||value.maxPositionPct>100))throw Error('研究目标、周期或仓位约束无效');
 for(const key of ['avoidSectors','excludedSymbols','unresolved'])if(value[key]!==undefined&&(!Array.isArray(value[key])||value[key].length>50||value[key].some(s=>!text(s,200))))throw Error('研究约束列表无效，禁止存放凭据或URL');
 if(value.excludedSymbols?.some(s=>!/^\d{6}$/.test(s)))throw Error('排除股票须为六位代码');
 return {objective:value.objective??'',horizonDays:value.horizonDays??5,maxPositionPct:value.maxPositionPct??null,
  avoidSectors:value.avoidSectors??[],excludedSymbols:value.excludedSymbols??[],unresolved:value.unresolved??[],scope:'research-preferences-only'};
}
module.exports={FLAGS,digest,canonical,privateRoot,readEvents,readEventReceipt,readEventsWithGuard,appendEvent,preferenceInput};
