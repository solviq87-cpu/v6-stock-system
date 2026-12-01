'use strict';
/**
 * Persistent, single-writer, research-only forward signal observations.
 * The authoritative signal producer must have frozen the cohort before outcomes.
 * This module cannot infer past signals from the present selection list.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {evaluateForward}=require('./forward-signal-observer');
const {auditForwardRules,validateStoredForwardAudit}=require('./forward-rule-audit');
const {acquireProcessLock,releaseProcessLock}=require('./process-file-lock');
const {isAShareCalendarDate}=require('./a-share-calendar');
const {readBoundedEvidenceBytes,readBoundedJsonEvidence}=require('./bounded-evidence-json');
const MAX_BYTES=4*1024*1024;
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function localPath(file){
 if(typeof file!=='string'||!path.isAbsolute(file)||file.includes('\0'))
  throw Error('追踪归档必须位于显式绝对路径');
 const target=path.resolve(file);let cursor=path.parse(target).root;
 for(const piece of target.slice(cursor.length).split(path.sep).filter(Boolean)){
  cursor=path.join(cursor,piece);
  try{if(fs.lstatSync(cursor).isSymbolicLink())throw Error('追踪归档路径禁止符号链接');}
  catch(error){if(error.code!=='ENOENT')throw error;}
 }
 if(target.split(path.sep).some(part=>part.toLowerCase()==='public'))throw Error('追踪归档不能放在静态公开目录');
 return target;
}
const readOptions={maxBytes:MAX_BYTES,rejectPublic:true,limitName:'4MiB',invalidJsonMessage:'追踪归档JSON格式无效'};
function readJson(file){return readBoundedJsonEvidence(localPath(file),readOptions).data;}
function seal(record){return {...record,integrity:digest(record)};}
function validateSnapshot(data){
 if(!data||data.schemaVersion!==1||data.mode!=='v6-forward-tracking-snapshot'||
  !Number.isSafeInteger(data.revision)||data.revision<1||
  !Number.isFinite(data.observedAt)||data.observedAt<=0||
  !data.report||data.report.mode!=='forward-signal-price-observation'||
  data.report.canTrade!==false||data.report.verifiedLive!==false||
  data.report.prospectiveCertified!==false||data.report.executionSimulated!==false||
  data.report.feed?.source!=='imported'||typeof data.integrity!=='string')
  throw Error('追踪归档证据协议无效');
 const {integrity,...unsealed}=data;
 if(integrity!==digest(unsealed))throw Error('追踪归档完整性校验失败');
 if(data.report.observedAt!==data.observedAt)throw Error('观察时间不一致');
 // Recompute the descriptive audit; never trust unvalidated saved aggregates.
 // Preserve the stored version and original integrity for pinned history.
 // v1 aggregates are historical evidence, not the current sample-readiness rule.
 validateStoredForwardAudit(data.report,data.audit);
 return data;
}
function exists(file){
 try{fs.lstatSync(file);return true;}catch(error){if(error.code==='ENOENT')return false;throw error;}
}
function readCurrent(file){
 file=localPath(file);
 if(!exists(file))return null;
 return validateSnapshot(readJson(file));
}
// The same marker covers the current state and immutable history consumers.
function markerFor(file){
 const dir=path.dirname(file);
 return localPath(path.join(path.basename(dir)==='forward-tracking-history'?path.dirname(dir):dir,'forward-tracking-history.pending'));
}
function readSnapshot(file){
 file=localPath(file);
 const marker=markerFor(file);
 if(exists(marker))throw Error('追踪归档发布事务尚未完成，禁止读取');
 const current=readCurrent(file);
 if(exists(marker))throw Error('追踪归档发布事务尚未完成，禁止读取');
 return current;
}
function writeAtomic(file,raw){
 file=localPath(file);const tmp=file+'.tmp-'+process.pid+'-'+crypto.randomBytes(6).toString('hex');
 const bytes=Buffer.from(raw);
 if(bytes.length>MAX_BYTES)throw Error('追踪归档过大');
 let fd;
 try{
  fd=fs.openSync(tmp,'wx',0o600);
  fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=null;
  fs.renameSync(tmp,file);
  const parent=fs.openSync(path.dirname(file),'r');
  try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
 }finally{
  if(fd!==null&&fd!==undefined)fs.closeSync(fd);
  try{fs.unlinkSync(tmp);}catch{}
 }
}
function writeImmutable(file,raw){
 file=localPath(file);
 const bytes=Buffer.from(raw);
 if(bytes.length===0||bytes.length>MAX_BYTES)throw Error('追踪归档过大或为空');
 if(exists(file)){
  if(!readBoundedEvidenceBytes(file,readOptions).raw.equals(bytes))throw Error('已存在不同的不可变历史快照');
  return;
 }
 const tmp=file+'.tmp-'+process.pid+'-'+crypto.randomBytes(6).toString('hex');
 let fd;
 try{
  fd=fs.openSync(tmp,'wx',0o600);
  fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=null;
  fs.linkSync(tmp,file);
  const parent=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
 }finally{if(fd!==null&&fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch{}}
}
function syncParent(file){
 const fd=fs.openSync(path.dirname(file),'r');
 try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
function archiveName(record){
 if(!Number.isSafeInteger(record.revision)||record.revision<1||!isAShareCalendarDate(record.report?.asOf))
  throw Error('追踪归档代次或日期无效');
 return String(record.revision).padStart(8,'0')+'-'+record.report.asOf+'.json';
}
function checkHistorySlot(history,record,raw){
 const name=archiveName(record),archived=localPath(path.join(history,name));
 // Legacy orphan archives lack a transaction marker. Do not choose another
 // date at the same revision or overwrite a newer revision. Exact replay only.
 const dir=fs.opendirSync(history);
 try{
  for(let entry;(entry=dir.readSync())!==null;){
   const match=/^(\d{8,})-\d{4}-\d{2}-\d{2}\.json$/.exec(entry.name);
   if(match&&Number(match[1])>=record.revision&&entry.name!==name)
    throw Error('追踪历史存在冲突或未完成旧代次，需独立对账');
  }
 }finally{dir.closeSync();}
 if(exists(archived)){
  const evidence=readBoundedJsonEvidence(archived,readOptions);
  const prior=validateSnapshot(evidence.data);
  if(prior.integrity!==record.integrity||!evidence.raw.equals(Buffer.from(raw)))
   throw Error('已存在不同的不可变历史快照，需独立对账');
 }
 return archived;
}
function pendingRecord(marker,stateFile){
 const pending=readJson(marker);
 if(!pending||pending.schemaVersion!==1||pending.mode!=='forward-publication-pending'||
    pending.stateName!==path.basename(stateFile)||!Number.isSafeInteger(pending.previousRevision)||
    pending.previousRevision<0||pending.previousRevision===0&&pending.previousIntegrity!==null||
    pending.previousRevision>0&&!/^[a-f0-9]{64}$/.test(pending.previousIntegrity||''))
  throw Error('追踪待恢复事务归属或结构无效');
 const {integrity,...payload}=pending;
 if(integrity!==digest(payload))throw Error('追踪待恢复事务完整性无效');
 const record=validateSnapshot(pending.record);
 if(record.revision!==pending.previousRevision+1)throw Error('追踪待恢复事务代次无效');
 return {pending,record};
}
function completePending(stateFile,history,marker){
 const {pending,record}=pendingRecord(marker,stateFile);
 const current=readCurrent(stateFile);
 const before=(current?.revision||0)===pending.previousRevision&&
  (current?.integrity??null)===pending.previousIntegrity;
 const committed=current?.revision===record.revision&&current?.integrity===record.integrity;
 if(!before&&!committed)throw Error('追踪当前状态与待恢复事务冲突');
 const raw=JSON.stringify(record)+'\n';
 const archived=checkHistorySlot(history,record,raw);
 writeImmutable(archived,raw);
 if(!committed)writeAtomic(stateFile,raw);
 fs.unlinkSync(marker);syncParent(marker);
 return record;
}
// Reuse the original kernel guard and legacy .lock marker contract. A second
// guard covers the shared history directory. Old writers must be stopped first.
function withForwardPublication(stateFile,operation){
 stateFile=localPath(stateFile);
 const dir=path.dirname(stateFile),history=localPath(path.join(dir,'forward-tracking-history'));
 if(path.basename(dir)==='forward-tracking-history'||stateFile===history||
    stateFile===markerFor(stateFile)||stateFile===history+'.lock'||stateFile===history+'.guard')
  throw Error('追踪当前状态不能使用保留归档路径');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 localPath(stateFile);localPath(history);
 const stateLock=localPath(stateFile+'.lock'),historyLock=localPath(history+'.lock');
 let first,second;
 try{
  try{
   first=acquireProcessLock(stateLock,'已有追踪归档锁，禁止并发写入');
   second=acquireProcessLock(historyLock,'已有追踪历史锁，禁止并发写入');
  }catch(error){throw Object.assign(Error('追踪归档锁未取得，禁止并发写入；'+error.message),{lockCode:error.lockCode});}
  fs.mkdirSync(history,{recursive:true,mode:0o700});localPath(history);
  const marker=markerFor(stateFile);
  if(exists(marker))completePending(stateFile,history,marker);
  const old=readCurrent(stateFile);
  let published=false;
  const publish=record=>{
   if(published)throw Error('同一追踪事务不得重复提交');
   const sealed=validateSnapshot(seal(record));
   if(sealed.revision!==(old?.revision||0)+1)throw Error('追踪归档代次不连续');
   const raw=JSON.stringify(sealed)+'\n';
   const pending=seal({schemaVersion:1,mode:'forward-publication-pending',
    stateName:path.basename(stateFile),previousRevision:old?.revision||0,
    previousIntegrity:old?.integrity??null,record:sealed});
   const pendingRaw=JSON.stringify(pending)+'\n';
   if(Buffer.byteLength(raw)>MAX_BYTES||Buffer.byteLength(pendingRaw)>MAX_BYTES)throw Error('追踪归档事务过大');
   checkHistorySlot(history,sealed,raw);
   writeAtomic(marker,pendingRaw);
   published=true;
   return completePending(stateFile,history,marker);
  };
  return operation(old,publish);
 }finally{
  try{if(second)releaseProcessLock(second,historyLock);}
  finally{if(first)releaseProcessLock(first,stateLock);}
 }
}
function noObservedRegression(previous,next){
 if(previous.report.cohortFingerprint!==next.cohortFingerprint||
  JSON.stringify(previous.report.feed)!==JSON.stringify(next.feed))
  throw Error('冻结信号指纹或同源数据发生变化，拒绝覆盖既有观察');
 if(next.asOf<previous.report.asOf||next.observedAt<previous.observedAt)
  throw Error('更旧的行情不能覆盖较新追踪证据');
 const former=new Map(previous.report.records.map(x=>[x.signalId,x]));
 const latest=new Map(next.records.map(x=>[x.signalId,x]));
 if(former.size!==latest.size)throw Error('冻结信号数量改变，拒绝覆盖');
 for(const [id,a] of former){
  const b=latest.get(id);
  if(!b||a.symbol!==b.symbol||a.signalDate!==b.signalDate||
    a.baselineClose!==b.baselineClose||a.system!==b.system||a.cohort!==b.cohort)
   throw Error('冻结信号被替换或篡改');
  for(let i=0;i<a.windows.length;i++){
   const old=a.windows[i],fresh=b.windows[i];
   if(a.forwardRegistration&&old.targetDate&&fresh.targetDate!==old.targetDate)throw Error('预登记观察的目标交易日发生变更，需独立对账');
   if(old.status==='observed'&&
     (fresh.status!=='observed'||fresh.targetDate!==old.targetDate||
      fresh.priceReturnPct!==old.priceReturnPct))
    throw Error('已经成熟的观察发生倒退或改价，需独立对账');
  }
 }
}
function runOnce({cohort,market,stateFile,now=Date.now()}){
 stateFile=localPath(stateFile);
 if(!cohort||!market||cohort.feed?.source!=='imported'||market.feed?.source!=='imported')
  throw Error('自动归档仅接受明确导入的冻结信号与同源行情，模拟数据不得发布');
 if(!Number.isFinite(now)||now<=0)throw Error('评估时间非法');
 return withForwardPublication(stateFile,(old,publish)=>{
  const report=evaluateForward(cohort,market,{now});
  if(old)noObservedRegression(old,report);
  if(old&&old.audit.schemaVersion===2&&old.report.marketFingerprint===report.marketFingerprint&&
    old.report.cohortFingerprint===report.cohortFingerprint&&
    old.report.asOf===report.asOf)
   return {ok:true,changed:false,revision:old.revision,asOf:old.report.asOf,signalCount:report.records.length};
  const record={
   schemaVersion:1,mode:'v6-forward-tracking-snapshot',revision:(old?.revision||0)+1,
   observedAt:report.observedAt,report,audit:auditForwardRules(report)
  };
  publish(record);
  return {ok:true,changed:true,revision:record.revision,asOf:report.asOf,
   observedAt:report.observedAt,signalCount:report.records.length,
   auditedGroups:record.audit.groups.length,canTrade:false,canNotify:false};
 });
}
module.exports={runOnce,readSnapshot,readJson,localPath,writeImmutable,writeAtomic,seal,withForwardPublication};
