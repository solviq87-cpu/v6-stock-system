'use strict';
// Append-only content-addressed private records. The hash proves consistency,
// not provider authenticity, and missing historical evidence is never rebuilt.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {validateProductionSignalEvidence,reviewProductionSignalEvidence} = require('./signal-evidence-chain');
const MAX_FILE = 600 * 1024, MAX_RECORDS = 2000, MAX_BYTES = 16 * 1024 * 1024;
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const day = at => new Date(at + 8 * 3600000).toISOString().slice(0, 10);
function safePath(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0')) throw Error('信号证据目录必须为私有绝对路径');
  const full = path.resolve(value);
  if (full === path.parse(full).root || full.split(path.sep).some(part => part.toLowerCase() === 'public')) throw Error('禁止公开信号证据目录');
  let current = path.parse(full).root;
  for (const part of full.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current,part);
    try { if (fs.lstatSync(current).isSymbolicLink()) throw Error('信号证据路径禁止符号链接'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return full;
}
function checkQuery(date,code,id) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isFinite(Date.parse(date+'T00:00:00Z')) || new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date || !/^\d{6}$/.test(code || '') || (id !== undefined && !/^[a-f0-9]{64}$/.test(id))) throw Error('信号证据查询身份无效');
}
// Optional internal shared allowance. Charge before descriptor reads, including
// the extra sentinel byte used to detect concurrent growth; no refund after
// a failed read. Public readers do not receive a larger per-cell allowance.
function reserveScope(budget,key,n){
  if(budget===undefined)return;
  if(!budget||!Number.isSafeInteger(budget[key])||budget[key]<0||
     !Number.isSafeInteger(n)||n<0||n>budget[key])
    throw Object.assign(Error('信号跨日读取达到总容量上限'),{code:'SIGNAL_SCOPE_BUDGET'});
  budget[key]-=n;
}
function readFile(file,budget,scopeBudget) {
  const fd = fs.openSync(safePath(file),fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  let raw;try {
    const st=fs.fstatSync(fd);if(!st.isFile()||st.size>MAX_FILE)throw Error('信号证据文件类型或大小无效');
    if(scopeBudget?.privateFiles&&((st.mode&0o077)!==0||st.nlink!==1))throw Error('信号文件权限或链接状态无效');
    if(budget&&st.size>budget.remaining)throw Error('信号证据读取达到容量上限');
    // Bound the actual descriptor read too: a growing file must not allocate
    // beyond its inspected size, even before the payload hash is checked.
    reserveScope(scopeBudget,'remainingBytes',st.size+1);
    const bytes=Buffer.alloc(st.size+1);let offset=0;
    while(offset<bytes.length){const n=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);if(!n)break;offset+=n;}
    const after=fs.fstatSync(fd);
    if(offset!==st.size||after.size!==st.size||after.ctimeMs!==st.ctimeMs||after.mtimeMs!==st.mtimeMs)throw Error('信号证据文件读取期间变化');
    if(budget)budget.remaining-=offset;
    raw=bytes.subarray(0,offset).toString('utf8');
  } finally {fs.closeSync(fd);}
  const event=JSON.parse(raw),{archiveHash,...payload}=event;
  if (archiveHash!==hash(payload)||!validateProductionSignalEvidence(event.evidence).ok) throw Error('信号证据归档完整性校验失败');
  return event;
}
function readEvidence(root,query={}) {
  return readRecords(root,query,200);
}
// The chart must see the earliest retained radar receipt even when later
// evidence exceeds the public HTTP page limit. The journal's per-code hard
// record and on-disk byte limits still govern this internal projection.
function readRadarHistory(root,date,code,scopeBudget) {
  return readRecords(root,{date,code,limit:MAX_RECORDS},MAX_RECORDS,scopeBudget).records
    .filter(record=>record.evidence.inputs?.metrics?.opportunityRadar?.code===code);
}
function readRecords(root,{date,code,id,limit=100},maximum,scopeBudget) {
  checkQuery(date,code,id);
  if(!Number.isSafeInteger(limit)||limit<1||limit>maximum)throw Error('信号证据查询上限无效');
  const privateRoot=safePath(root);
  if(fs.existsSync(privateRoot)){const st=fs.statSync(privateRoot);if(!st.isDirectory()||(st.mode&0o077)!==0)throw Error('信号证据根目录必须为0700');}
  const dir=safePath(path.join(privateRoot,date,code));
  if(id){const event=readFile(path.join(dir,id+'.json'));if(event.evidence.signalId!==id||event.evidence.code!==code||day(event.evidence.triggerAt)!==date)throw Error('信号证据身份不匹配');return {schemaVersion:1,canTrade:false,records:[event],total:1};}
  if(!fs.existsSync(dir))return {schemaVersion:1,canTrade:false,records:[],total:0};
  const names=fs.readdirSync(dir).filter(name=>/^[a-f0-9]{64}\.json$/.test(name));
  if(names.length>MAX_RECORDS)throw Error('信号证据目录超过上限');
  reserveScope(scopeBudget,'remainingRecords',names.length);
  const budget={remaining:MAX_BYTES};
  const events=names.map(name=>{const event=readFile(path.join(dir,name),budget,scopeBudget);if(event.evidence.signalId+'.json'!==name||event.evidence.code!==code||day(event.evidence.triggerAt)!==date)throw Error('信号证据身份不匹配');return event;}).sort((a,b)=>b.evidence.triggerAt-a.evidence.triggerAt||a.evidence.signalId.localeCompare(b.evidence.signalId));
  return {schemaVersion:1,canTrade:false,records:events.slice(0,limit),total:events.length};
}
function appendEvidence(root,evidence,{clock=Date.now}={}) {
  const check=validateProductionSignalEvidence(evidence);if(!check.ok)throw Error(check.reason);
  const recordedAt=clock();if(!Number.isSafeInteger(recordedAt)||recordedAt<evidence.triggerAt)throw Error('信号证据记录时点无效');
  const privateRoot=safePath(root);fs.mkdirSync(privateRoot,{recursive:true,mode:0o700});
  if((fs.statSync(privateRoot).mode&0o077)!==0)throw Error('信号证据根目录必须为0700');
  const date=day(evidence.triggerAt),dir=safePath(path.join(privateRoot,date,evidence.code));
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,evidence.signalId+'.json');
  function reuseExisting(){
    const old=readFile(file).evidence;
    if(old.signalId!==evidence.signalId||old.evidenceFingerprint!==evidence.evidenceFingerprint)
      throw Error('信号证据标识冲突');
    return {signalId:evidence.signalId,reused:true,status:'archived'};
  }
  if(fs.existsSync(file))return reuseExisting();
  // Do not rewrite a historical record. Only new writes are subject to
  // current semantic review, so legitimate partial observations are retained.
  const review=reviewProductionSignalEvidence(evidence);
  if(review.status==='invalid'||review.status==='contradiction'||review.missingReasons.includes('UNSUPPORTED_CALIBRATION_CLAIM'))throw Error('信号证据声明与原始内容不一致');
  const names=fs.readdirSync(dir).filter(name=>/^[a-f0-9]{64}\.json$/.test(name));
  let bytes=0;for(const name of names)bytes+=fs.lstatSync(path.join(dir,name)).size;
  const payload={schemaVersion:1,recordedAt,evidence},event={...payload,archiveHash:hash(payload)},raw=JSON.stringify(event);
  if(names.length>=MAX_RECORDS||bytes+Buffer.byteLength(raw)>MAX_BYTES||Buffer.byteLength(raw)>MAX_FILE)throw Error('信号证据归档达到容量上限');
  const temp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let fd,created=false;
  try{
    fd=fs.openSync(temp,'wx',0o600);created=true;
    fs.writeFileSync(fd,raw);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    try{fs.linkSync(temp,file);}
    catch(error){
      if(error.code!=='EEXIST')throw error;
      // A peer published first. Verify its original before reporting reuse.
      return reuseExisting();
    }
  }finally{
    if(fd!==undefined)fs.closeSync(fd);
    if(created)try{fs.unlinkSync(temp);}catch{}
  }
  const d=fs.openSync(dir,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}
  return {signalId:evidence.signalId,reused:false,status:'archived'};
}
// Editor-only historical projection. Walk one explicit trading date, verify
// the same original journals and reject a changed generation before returning.
// Invoke the callback one instrument at a time, never gather raw account inputs.
function readSignalDay(root,date,asOf,project){
  checkQuery(date,'000001');
  if(!Number.isSafeInteger(asOf)||asOf<=0||day(asOf)<date||asOf>Date.now()||typeof project!=='function')
    throw Error('信号历史截点无效');
  const dir=safePath(path.join(safePath(root),date));
  const scope={remainingRecords:30000,remainingBytes:96*1024*1024,privateFiles:true};
  function identity(name){
    const st=fs.lstatSync(safePath(name),{bigint:true});
    if(!st.isDirectory()||st.mode&0o077n)throw Error('信号分区权限无效');
    return [st.dev,st.ino,st.ctimeNs,st.mtimeNs].join('/');
  }
  if(!fs.existsSync(root))return {available:false,count:0};
  identity(root);
  if(!fs.existsSync(dir))return {available:false,count:0};
  const before=identity(dir),guard=new Map();
  let count=0;
  const codes=fs.readdirSync(dir).sort();
  if(codes.length>10000||codes.some(code=>!/^\d{6}$/.test(code)))throw Error('信号分区不完整或超过上限');
  for(const code of codes){
    const part=path.join(dir,code);
    guard.set(part,identity(part));
    const files=fs.readdirSync(part);
    if(files.length>MAX_RECORDS||files.some(n=>!/^[a-f0-9]{64}\.json$/.test(n)))throw Error('信号目录尚未稳定');
    const batch=readRecords(root,{date,code,limit:MAX_RECORDS},MAX_RECORDS,scope);
    if(batch.total!==files.length)throw Error('信号读取期间数据已更新');
    for(const record of batch.records){
      if(record.schemaVersion!==1||!Number.isSafeInteger(record.recordedAt)||record.recordedAt<record.evidence.triggerAt||
        record.recordedAt>Date.now())throw Error('信号归档时间不可核对');
      if(record.recordedAt<=asOf){project(record);count++;}
    }
  }
  for(const [part,stamp] of guard)if(identity(part)!==stamp)throw Error('信号读取期间数据已更新');
  if(identity(dir)!==before)throw Error('信号分区已更新');
  return {available:true,count};
}
module.exports={appendEvidence,readEvidence,readRadarHistory,readSignalDay};
