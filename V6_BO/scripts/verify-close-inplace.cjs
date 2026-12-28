'use strict';
// Replay only on private copies. Never modify a retained market receipt.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const {setTimeout:sleep}=require('node:timers/promises');
const {createCloseScanRuntime,page}=require('../src/server/close-scan-runtime');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function until(read){
 for(let n=0;n<600;n++){
  const value=read();if(value)return value;
  await sleep(50);
 }
 throw Error('收盘计算未按预期切换');
}
async function replay(root,output){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'close-revision-'));
 const day='2026-12-21',code='600797',warnings=[];
 const directory=path.join(root,'fayo-history');
 let runtime;
 try{
  const histories=['ths-close','tx','tx-paging'].map(name=>{
   const dir=path.join(tmp,name);fs.mkdirSync(dir,{mode:0o700});
   for(const file of fs.readdirSync(path.join(root,name)).filter(f=>/^\d{6}\.json$/.test(f))){
    fs.writeFileSync(path.join(dir,file),fs.readFileSync(path.join(root,name,file)),{mode:0o600});
   }
   return dir;
  });
  const copies=histories.map(dir=>{
   const file=path.join(dir,code+'.json');
   return {file,bytes:fs.readFileSync(file),stamp:fs.statSync(dir,{bigint:true}).ctimeNs};
  });
  runtime=createCloseScanRuntime({directory,histories,dayOf:()=>day,priorDayOf:()=>'2026-12-18',warn:w=>warnings.push(w)});
  const before=await until(runtime.read);
  const kinds=['scores','matches','quant'];
  const original=kinds.map(kind=>page(before,kind,100));
  const cursors=kinds.map(kind=>page(before,kind,1).nextCursor);
  assert(original.every(p=>p.ok&&p.items.some(x=>x.code===code)&&!p.canTrade&&!p.canNotify));
  assert(cursors.every(Boolean));
  assert(runtime.chart(code,day,before.snapshotId));
  for(const x of copies)fs.truncateSync(x.file);
  await until(()=>!runtime.read());
  assert.throws(()=>runtime.chart(code,day,before.snapshotId));
  const after=await until(runtime.read);
  assert.notEqual(after.snapshotId,before.snapshotId);
  assert.equal(after.counts.evaluated,before.counts.evaluated-1);
  const checks=kinds.map((kind,i)=>{
   const blocked=page(after,kind,1,cursors[i]),current=page(after,kind,100);
   assert(!blocked.ok&&blocked.error.includes('快照'));
   assert(current.ok&&!current.items.some(x=>x.code===code));
   return {kind,prior:original[i].count,current:current.count,rejected:blocked.error};
  });
  for(const x of copies){
   fs.writeFileSync(x.file,x.bytes);
   assert.equal(fs.statSync(path.dirname(x.file),{bigint:true}).ctimeNs,x.stamp);
  }
  const restored=await until(()=>{const s=runtime.read();return s?.snapshotId===before.snapshotId&&s;});
  kinds.forEach((kind,i)=>assert.deepEqual(page(restored,kind,100),original[i]));
  assert(runtime.chart(code,day,restored.snapshotId));
  assert.deepEqual(warnings,[]);
  fs.writeFileSync(output,JSON.stringify({day,code,market:hash(fs.readFileSync(path.join(directory,day+'.json'))),
   histories:copies.map(x=>hash(x.bytes)),before:before.snapshotId,invalidated:after.snapshotId,
   recovered:restored.snapshotId,counts:before.counts,checks,unchangedDirectoryClocks:true,
   scope:'收盘六条件与评分运行时，隔离副本故障注入。未验证跨日全策略。'},null,2)+'\n');
 }finally{runtime?.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
replay(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
