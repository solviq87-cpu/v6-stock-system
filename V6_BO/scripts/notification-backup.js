'use strict';
// Archive member names stay flat in the encrypted envelope. Only the
// scheduled settings layout may map them to these two runtime directories.
const path=require('node:path'),fs=require('node:fs');
const {entry,noSymlinkAncestors,directoryHandle}=require('../src/core/private-output-directory');
const settings=['access.json','config.json','pushgov.json','pushlog.json'];
const original='pushlog-original-audit.json',segments=original+'.segments';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function layout(manifest){
 const files=manifest.files.map(f=>f.name);
 if(!Object.hasOwn(manifest,'notificationArchive')){
  if(manifest.scheduledArtifact&&!same(files,settings))throw Error('备份范围不符');
  return null;
 }
 const meta=manifest.notificationArchive;
 if(!manifest.scheduledArtifact||!same(files.slice(0,5),[...settings,original])||
    files.slice(5).some(n=>!/^\d+-\d+-[a-f0-9]{64}\.json$/.test(n))||
    !Number.isSafeInteger(meta?.total)||meta.total<0||
    (meta.total===0?meta.head!==null:!(/^[a-f0-9]{64}$/.test(meta.head))))throw Error('通知原件清单无效');
 return {meta,parts:files.slice(5)};
}
function scan(root){
 const file=path.join(root,'durable',original);
 noSymlinkAncestors(file);noSymlinkAncestors(file+'.segments');
 return require('../src/server/pushlog-original-archive').createPushLogArchive(file).scanRecords(()=>{});
}
function capture(root,prior,collect){
 const file=path.join(root,'durable',original);
 noSymlinkAncestors(file);
 const bundle=()=>{
  const {files,total,head}=scan(root);
  if(prior&&(!files.length||total<prior.total||total===prior.total&&head!==prior.head))
   throw Error('通知原件缺失或回退，保留原备份');
  // More events do not prove continuity: a replacement archive can be
  // longer while omitting the original reservations.
  if(prior?.total&&total>prior.total){
   const archive=require('../src/server/pushlog-original-archive').createPushLogArchive(file);
   const previous=archive.read({afterSequence:prior.total-1,limit:1}).events[0];
   if(previous?.fingerprint!==prior.head)throw Error('通知原件历史已分叉，保留原备份');
  }
  const result=collect([...settings.map(n=>path.join(root,n)),...files]);
  if(files.length)result.notificationArchive={total,head};
  else if(entry(file))throw Error('通知原件已变化');
  return result;
 };
 if(!entry(file))return bundle();
 const {withAccountLock}=require('../src/core/account-process-lock');
 return withAccountLock(file+'.capture',()=>withAccountLock(file,bundle,{oldLockRecovery:false}),{oldLockRecovery:false});
}
function writeArchive(directory,logical,plan,write){
 function child(parent,base,name,fill){
  parent.check();
  const dir=parent.path(name),location=path.join(base,name);
  fs.mkdirSync(dir,{mode:0o700});
  const handle=directoryHandle(dir,location);
  try{fill(handle,location);handle.check();handle.sync();}finally{handle.close();}
 }
 child(directory,logical,'durable',(durable,base)=>{
  write(durable,original);
  if(plan.parts.length)child(durable,base,segments,parts=>{
   for(const name of plan.parts)write(parts,name);
  });
 });
}
function checkArchive(root,plan,check){
 const base=path.join(root,'durable');
 noSymlinkAncestors(base);
 if(!same(fs.readdirSync(base).sort(),plan.parts.length?[original,segments]:[original]))throw Error('通知原件目录已变化');
 check(base,original);
 if(plan.parts.length){
  const dir=path.join(base,segments);noSymlinkAncestors(dir);
  if(!same(fs.readdirSync(dir).sort(),[...plan.parts].sort()))throw Error('通知原件分段已变化');
  for(const part of plan.parts)check(dir,part);
 }
 const {files,total,head}=scan(root);
 if(total!==plan.meta.total||head!==plan.meta.head||!same(files.map(f=>path.basename(f)),[original,...plan.parts]))
  throw Error('通知原件链与备份不一致');
}
module.exports={settings,layout,capture,writeArchive,checkArchive};
