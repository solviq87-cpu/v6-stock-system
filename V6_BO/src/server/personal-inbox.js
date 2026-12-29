'use strict';
// Optional owner grant for a fixed, private directory. No paths, file URLs
// or provider privileges can be supplied by HTTP. Only this installation's
// bound device may enable it; revocation stops future reads.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {readBoundedEvidenceBytes,readBoundedJson}=require('../core/bounded-evidence-json');
const {writePrivateSettings}=require('./settings-paths');
const {mergeBatch,readLocal,check}=require('./personal-daily-store');
const limits={localOnly:true,rejectPublic:true,requireMode600:true};
function createInbox(file,binding){
 const root=path.dirname(file),dir=path.join(root,'personal-inbox'),grant=dir+'.json';
 const seen=new Map();
 let rejected=0,watcher;
 function close(){
  watcher?.close();
  watcher=null;
 }
 function observe(wake){
  if(!wake||watcher)return;
  // Directory events are hints only. Reopen through the same bounded reader
  // under a fresh owner check. Missed events use the scheduler's next sweep.
  try{
   watcher=fs.watch(dir,{persistent:false},(_,name)=>{
    if(!name||/\.(?:csv|day)$/i.test(name))void wake();
   });
   watcher.once('error',close);
  }catch{close();}
 }
 function grantState(){
  if(!binding)return 'disabled';
  try{
   const g=readBoundedJson(grant,{...limits,maxBytes:4096});
   if(g.enabled!==true)return 'disabled';
   return typeof g.key==='string'&&g.key.length===64&&binding(g.device)===g.key?'enabled':'renew';
  }catch(e){return e.code==='ENOENT'?'disabled':'renew';}
 }
 function permitted(){return grantState()==='enabled';}
 function view(){
  const state=grantState();
  return {enabled:state==='enabled',needsRenewal:state==='renew',rejected};
 }
 function ensure(){
  const s=fs.lstatSync(dir);
  check(s.isDirectory()&&s.uid===process.getuid()&&(s.mode&0o777)===0o700,'日线收件目录需为本人私有目录');
 }
 function configure(input,device,authorized){
  const {enabled,confirmed}=input;
  check(authorized()&&typeof enabled==='boolean'&&(!enabled||confirmed===true),'请确认收件目录内日线使用权限');
  const key=enabled&&binding?.(device);
  if(enabled){
   check(!!key,'请在已登记的本人设备上启用');
   fs.mkdirSync(dir,{recursive:true,mode:0o700});ensure();
  }
  writePrivateSettings(grant,JSON.stringify(enabled?{enabled,device,key}:{enabled}),{beforeRename(){
   check(authorized()&&(!enabled||binding(device)===key),'设备或授权已变化');
  }});
  close();seen.clear();rejected=0;
  return {ok:true,enabled};
 }
 function poll(current,wake){
  if(!permitted()){close();return false;}
  ensure();observe(wake);rejected=0;
  const names=fs.readdirSync(dir).filter(n=>/^(?:[\w.-]{1,110}\.csv|(?:sh|sz|bj)\d{6}\.day)$/i.test(n)).sort();
  const active=new Set(names);
  for(const key of seen.keys())if(!active.has(key))seen.delete(key);
  // One accepted file per turn. Yield to the calculation worker before
  // looking at the next batch. A bad file cannot starve its neighbours.
  for(const name of names){
   let stamp;
   try{
    const p=path.join(dir,name),s=fs.lstatSync(p,{bigint:true});
    stamp=[s.dev,s.ino,s.ctimeNs,s.size].join(':');
    if(seen.get(name)?.stamp===stamp){if(seen.get(name).bad)rejected++;continue;}
    const {raw,stat}=readBoundedEvidenceBytes(p,{...limits,maxBytes:5*1024*1024});
    check(stat.nlink===1n&&stat.uid===BigInt(process.getuid()),'文件所有者或链接无效');
    const local=readLocal(file),sha=createHash('sha256').update(raw).digest('hex');
    if(!local.receipts.some(r=>r.sha256===sha&&r.filename===name)){
     const result=mergeBatch(file,{files:[{name,data:raw.toString('base64')}],
      confirmed:true,version:local.version},Date.now(),()=>current()&&permitted());
     seen.set(name,{stamp});
     if(result.added)return true;
    }
    seen.set(name,{stamp});
   }catch{rejected++;if(stamp)seen.set(name,{stamp,bad:true});}
  }
  return false;
 }
 return {configure,poll,view,close};
}
module.exports={createInbox};
