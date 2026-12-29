'use strict';
// A branch of the owner scheduler, not a second timer. Watchers only mark
// input changes. Reads serve a published, immutable generation.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {targetFor,savedView,digest,options}=require('../selection/checkpoint');
const {writePrivateSettings}=require('./settings-paths');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {empty}=require('../selection/directory');
function rootOf(file){
 const dir=path.dirname(file);
 return path.basename(dir)==='data'?path.dirname(dir):dir;
}
function slot(now){
 const minute=Math.floor(now/60000+480)%1440;
 return [555,560,565,570,690,780,900,910,930,945,950,955].filter(x=>x<=minute).length;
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
function createPools({file,engine,read,consume,activeDigest=()=>null,index=()=>null,onChange=()=>{},clock=Date.now}){
 const root=rootOf(file),watchers=new Map();
 let result=null,signature=null,closed=false,working=false,revision=0,failed=false;
 const dir=path.dirname(file);
 const paths=now=>{
  const day=aShareCalendarDate(now);
  const prior=require('../selection/prices').lastSession(day);
  const names=[...require('../selection/scan').files,'data/exchange-roster/'+day];
  if(prior)names.push(path.relative(root,targetFor(dir,prior)));
  return names;
 };
 function watch(names,changed){
  const interests=new Map();
  for(const name of names){
   const full=path.join(root,name),dir=path.dirname(full);
   if(!interests.has(dir))interests.set(dir,new Set());
   interests.get(dir)?.add(path.basename(full));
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
 const mark=(now,names)=>digest([aShareCalendarDate(now),slot(now),revision,activeDigest(),index(),fingerprint(root,names,false)]);
 const expired=(p,now)=>p.validUntil!=null&&p.validUntil<=now;
 function current(view,now){
  if(!view||view.day!==aShareCalendarDate(now)||view.completedAt>now)return null;
  if(view.marketRisk?.expiresAt!=null&&view.marketRisk.expiresAt<=now){
   view={...view,marketRisk:{level:'unknown',day:view.day,expiresAt:null,checkedAt:now,
    reasons:[],missing:['同日大盘风险依据已过期'],impact:'等待同批行情复核',triggered:false}};
  }
  const plans=view.plans&&[...view.plans.main,...view.plans.relay].some(p=>expired(p,now))?null:view.plans;
  if(!view.pools.some(p=>expired(p,now))&&plans===view.plans)return view;
  const pools=view.pools.map(p=>expired(p,now)?{...p,status:'expired',validUntil:null,items:[],count:null,
   missing:['本池证据过期，等待新批次']}:p);
  return {...view,pools,plans,status:pools.some(p=>['complete','partial'].includes(p.status))?'partial':'expired'};
 }
 function restore(version,now){
  const view=savedView(dir,aShareCalendarDate(now));
  return view?.version===version&&view.deliveryReview!=='pending'&&current(view,now)===view?view:null;
 }
 async function poll(primary,changed){
  if(closed||!primary()||working)return;
  try{
   const now=clock(),day=aShareCalendarDate(now),names=paths(now);
   watch(names,changed);
   const expected=mark(now,names);
   if(result&&expected===signature&&current(result,now)===result)return;
   working=true;
   const versionAt=()=>digest([engine,day,slot(now),activeDigest(),index(),fingerprint(root,names,true)]);
   const version=versionAt();
   const valid=()=>!closed&&primary()&&clock()>=now&&mark(clock(),names)===expected;
   let next=restore(version,now),batch;
   if(!next){
    const reply=await read({operation:'pools',now,version,activeDigest:activeDigest(),indices:index()});
    if(reply.status!==200)throw Error('选股未完成');
    batch=reply.result;
    const target=targetFor(dir,day);
    fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
    if(!fs.lstatSync(path.dirname(target)).isDirectory())throw Error('选股记录目录无效');
    next=current({...batch.view,version,completedAt:clock()},clock());
    if(!next)throw Error('批次时点无效');
    const pool=next.pools.find(p=>p.id==='steady');
    const steadyEligible=pool?.status==='complete'&&pool.items.length>0&&
     pool.items.every((r,i)=>r.signalId===batch.steadyUp?.items[i]?.signalId&&r.newsStatus==='available');
    if(!steadyEligible)batch.steadyUp=null;
    batch.eligible=steadyEligible||batch.admission?.length>0||batch.alerts?.length>0;
    next.deliveryReview=batch.eligible?'pending':'blocked';
    if(!valid()||versionAt()!==version){void changed();return;}
    batch.persist=view=>{
     const data={view,quotes:batch.quotes};
     const bytes=JSON.stringify({...data,sha256:digest(data)});
     if(Buffer.byteLength(bytes)>options.maxBytes)throw Error('选股批次过大');
     writePrivateSettings(target,bytes,{beforeRename(){if(!valid())throw Error('输入已更新');}});
    };
    try{if(batch.learning)require('./personal-review').saveLearning(root,batch.learning,valid);}
    catch{next.learningUnavailable=true;}
    batch.persist(next);
    try{require('./personal-evidence').record(root,next,activeDigest(),valid);}
    catch{console.error('[selection] 本轮时点凭证未保存');}
   }
   if(!valid())return;
   const update=result?.completedAt!==next.completedAt||result?.version!==version;
   result=next;signature=expected;failed=false;
   if(update)onChange();
   if(batch&&(batch.eligible||next.pools.some(p=>p.items.length))){
    // Private admission proofs stay out of both the view and checkpoint.
    let outcome;
    try{
     outcome=await consume?.({...structuredClone(next),kind:batch.eligible?'provider':'observation',
      steadyUp:batch.steadyUp,admission:batch.admission,alerts:batch.alerts});
    }catch{console.error('[selection] 通知审核异常，保留原观察，不自动重发');}
    // Only a pending *review* is recomputed on restart. The original
    // delivery ledger independently vetoes any uncertain reservation.
    if(batch.eligible&&valid()){
     const settled={...next,deliveryReview:['blocked','accepted','rejected','duplicate'].includes(outcome?.status)?
       outcome.status:'unknown'};
     batch.persist(settled);
     result=settled;
    }
   }
  }catch{
   if(result)onChange();
   result=null;signature=null;failed=true;
  }finally{working=false;}
 }
 function view(primary){
  const now=clock(),day=aShareCalendarDate(now);
  if(closed||!primary())return empty(day);
  if(working&&!result)return empty(day,'running');
  if(failed)return empty(day,'error');
  if(!result)return empty(day);
  try{
   if(mark(now,paths(now))===signature)return current(result,now)??empty(day,'expired');
  }catch{}
  if(working)return empty(day,'running');
  return empty(day,'expired');
 }
 function close(){closed=true;for(const {w} of watchers.values())w.close();watchers.clear();}
 function focus(){
  const currentView=current(result,clock());
  if(!currentView)return [];
  const list=currentView.pools.filter(p=>['partial','complete'].includes(p.status));
  const monitors=currentView.riskMonitors??[];
  return [...new Set([
   ...list.filter(p=>p.id==='movement').flatMap(p=>p.items.map(r=>r.code)),
   ...monitors.filter(r=>r.poolId==='registered'||r.triggered).map(r=>r.code),
   ...list.filter(p=>['auction','focused','preseal','shortline','ranked'].includes(p.id)).flatMap(p=>p.items.map(r=>r.code)),
   ...monitors.map(r=>r.code)
  ])];
 }
 return {poll,view,close,focus};
}
module.exports={createPools,rootOf};
