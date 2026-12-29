'use strict';
// A branch of the owner scheduler, not a second timer. Watchers only mark
// input changes. Reads serve a published, immutable generation.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {writePrivateSettings}=require('./settings-paths');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {empty}=require('../selection/directory');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const options={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:32*1024*1024};
function rootOf(file){
 const dir=path.dirname(file);
 return path.basename(dir)==='data'?path.dirname(dir):dir;
}
function slot(now){
 const minute=Math.floor(now/60000+480)%1440;
 return [555,560,565,570,690,780,900,950].filter(x=>x<=minute).length;
}
function fingerprint(root,names,deep){
 const hash=createHash('sha256');
 function add(full){
  try{
   const st=fs.lstatSync(full,{bigint:true});
   if(fs.realpathSync(full)!==full||(!st.isFile()&&!st.isDirectory()))throw Error('数据路径无效');
   hash.update(JSON.stringify([path.relative(root,full),...[st.dev,st.ino,st.size,st.ctimeNs,st.mtimeNs].map(String)]));
   return st.isDirectory();
  }catch(e){if(e.code!=='ENOENT')throw e;return false;}
 }
 for(const name of names){
  const dir=path.join(root,name);
  if(add(dir)&&deep){
   const entries=fs.readdirSync(dir).sort();
   if(entries.length>16000)throw Error('目录超出可核验范围');
   for(const f of entries)add(path.join(dir,f));
  }
 }
 return hash.digest('hex');
}
function createPools({file,engine,read,consume,onChange=()=>{},clock=Date.now}){
 const root=rootOf(file),watchers=new Map();
 let result=null,signature=null,closed=false,working=false,revision=0,failed=false;
 const target=path.join(path.dirname(file),'personal-pools.json');
 const paths=now=>[...require('../selection/scan').files,'data/exchange-roster/'+aShareCalendarDate(now)];
 function watch(names,changed){
  const interests=new Map();
  for(const name of names){
   const full=path.join(root,name),dir=path.dirname(full);
   if(!interests.has(dir))interests.set(dir,new Set());
   interests.get(dir).add(path.basename(full));
   try{if(fs.lstatSync(full).isDirectory())interests.set(full,null);}catch{}
  }
  for(const [dir,entry] of watchers)if(!interests.has(dir)){entry.w.close();watchers.delete(dir);}
  for(const [dir,filter] of interests){
   if(watchers.has(dir)){watchers.get(dir).filter=filter;continue;}
   try{
    if(fs.realpathSync(dir)!==dir||!fs.lstatSync(dir).isDirectory())continue;
    const entry={filter};
    const w=fs.watch(dir,{persistent:false},(_,fileName)=>{
     if(closed||fileName&&entry.filter&&!entry.filter.has(fileName))return;
     revision++;void changed();
    });
    w.on('error',()=>{w.close();watchers.delete(dir);revision++;});
    entry.w=w;watchers.set(dir,entry);
   }catch{ /* The scheduler reconciles missing watcher paths. */ }
  }
 }
 const mark=(now,names)=>digest([aShareCalendarDate(now),slot(now),revision,fingerprint(root,names,false)]);
 const usable=(view,now)=>view?.day===aShareCalendarDate(now)&&view.completedAt<=now&&
  view.canNotify===false&&view.canRecommend===false&&view.pools?.length===22&&
  view.pools.every(p=>p.validUntil==null||p.validUntil>now);
 function restore(version,now){
  if(!fs.existsSync(target))return null;
  const {view,sha256}=readBoundedJson(target,options);
  if(!view||sha256!==digest(view))throw Error('选股批次校验失败');
  return view.version===version&&usable(view,now)?view:null;
 }
 async function poll(primary,changed){
  if(closed||!primary()||working)return;
  try{
   const now=clock(),day=aShareCalendarDate(now),names=paths(now);
   watch(names,changed);
   const expected=mark(now,names);
   if(expected===signature&&usable(result,now))return;
   working=true;
   const versionAt=()=>digest([engine,day,slot(now),fingerprint(root,names,true)]);
   const version=versionAt();
   const valid=()=>!closed&&primary()&&clock()>=now&&mark(clock(),names)===expected;
   let next=restore(version,now),batch;
   if(!next){
    const reply=await read({operation:'pools',now,version});
    if(reply.status!==200)throw Error('选股未完成');
    batch=reply.result;
    next={...batch.view,version,completedAt:clock()};
    const bytes=JSON.stringify({view:next,sha256:digest(next)});
    if(!usable(next,clock())||Buffer.byteLength(bytes)>options.maxBytes)throw Error('选股依据过期');
    if(!valid()||versionAt()!==version){void changed();return;}
    writePrivateSettings(target,bytes,{beforeRename(){if(!valid())throw Error('输入已更新');}});
   }
   if(!valid())return;
   const update=result?.completedAt!==next.completedAt||result?.version!==version;
   result=next;signature=expected;failed=false;
   if(update)onChange();
   if(batch&&next.pools.some(p=>p.items.length)){
    // No channel or approval comes from a source file. Only the original
    // closed, fully verified steady observation may reach the dated gate.
    const steadyUp=batch.steadyUp;
    const pool=next.pools.find(p=>p.id==='steady');
    const eligible=pool.status==='complete'&&pool.items.length>0&&
     pool.items.every((r,i)=>r.signalId===steadyUp.items[i].signalId&&r.newsStatus==='available');
    await consume?.({...next,kind:eligible?'provider':'observation',steadyUp:eligible?steadyUp:null});
   }
  }catch{
   if(result)onChange();
   result=null;signature=null;failed=true;
  }finally{working=false;}
 }
 function view(primary){
  const now=clock(),day=aShareCalendarDate(now);
  if(closed||!primary())return empty(day);
  if(working)return empty(day,'running');
  if(failed)return empty(day,'error');
  if(!result)return empty(day);
  try{if(usable(result,now)&&mark(now,paths(now))===signature)return result;}catch{}
  return empty(day,'expired');
 }
 function close(){closed=true;for(const {w} of watchers.values())w.close();watchers.clear();}
 return {poll,view,close};
}
module.exports={createPools,rootOf};
