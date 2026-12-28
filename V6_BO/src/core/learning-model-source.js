'use strict';
const fs=require('node:fs');
const {readBoundedEvidenceBytes}=require('./bounded-evidence-json');
const {isAShareCalendarDate}=require('./a-share-calendar');
const limit=64*1024*1024;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const count=(n,total)=>Number.isSafeInteger(n)&&n>=0&&n<=total;
const statsKey=/^(?:S:\d+:\d+|P:\d+:\d+:\d+:\d+)$/;

// Both learners retain their own version and target definitions. Only the
// envelope, integer counters and private-file freshness checks are shared.
function validateModel(model,version,targets){
 const invalid=()=>{throw Error('学习库版本或统计异常，已停写并保留原档');};
 if(!record(model)||model.ver!==version||!record(model.stat)||!record(model.days)||!record(model.prog)||
    !count(model.n,Number.MAX_SAFE_INTEGER)||targets.some(key=>!count(model[key],model.n))||
    !count(model.updatedAt,Date.now()))invalid();
 for(const [key,values]of Object.entries(model.stat)){
  if(!statsKey.test(key)||!Array.isArray(values)||values.length!==3||!count(values[0],model.n)||
     !count(values[1],values[0])||!count(values[2],values[0])||
     values[1]>model[targets[0]]||values[2]>model[targets[1]])invalid();
 }
 let total=0;
 for(const [date,n]of Object.entries(model.days)){
  if(!isAShareCalendarDate(date)||!count(n,model.n))invalid();
  total+=n;
 }
 if(total!==model.n||model.n>0&&!Object.keys(model.stat).length)invalid();
 const shape=targets[0]==='zt';
 for(const [code,cursor] of Object.entries(model.prog)){
  if(!/^\d{6}$/.test(code)||!(shape?count(cursor,Number.MAX_SAFE_INTEGER):isAShareCalendarDate(cursor)))invalid();
 }
 if(shape){
  if(model.throughDay!==undefined&&(!record(model.throughDay)||Object.entries(model.throughDay)
     .some(([code,day])=>!Object.hasOwn(model.prog,code)||!isAShareCalendarDate(day))))invalid();
  if(model.rules!=null&&!Array.isArray(model.rules))invalid();
  if(model.baseZt!==(model.n?model.zt/model.n:0)||model.baseHit!==(model.n?model.hit/model.n:0))invalid();
 }else{
  if(model.rules!=null&&!record(model.rules))invalid();
  for(const [rate,hits]of [['base','hits'],['baseZt','hitsZt']]){
   const expected=model.n?+(model[hits]/model.n).toFixed(6):0;
   if(model[rate]!==expected&&!(model.n===0&&model[rate]===undefined))invalid();
  }
 }
 return model;
}
function createModelSource(file){
 const snapshots=new WeakMap();
 let seen=false,highWater=0;
 const key=st=>[st.dev,st.ino,st.mode,st.size,st.nlink,st.ctimeNs,st.mtimeNs].join('/');
 function identity(){
  let st;
  try{st=fs.lstatSync(file,{bigint:true});}catch(e){if(e.code==='ENOENT')return null;throw e;}
  seen=true;
  if(!st.isFile()||st.nlink!==1n||st.size>BigInt(limit))throw Error('学习库原件路径或大小异常');
  return key(st);
 }
 function read(){
  const mark=identity();
  if(mark===null){
   if(seen)throw Error('已加载的学习库被移除，停止读取和写入直至恢复');
   return null;
  }
  const {raw,stat}=readBoundedEvidenceBytes(file,{maxBytes:limit,rejectPublic:true});
  const text=raw.toString('utf8');
  if(key(stat)!==mark||!Buffer.from(text).equals(raw))throw Error('学习库在读取时改变或编码无效');
  return {text,mark};
 }
 function bind(model,entry){
  if(model.n<highWater)throw Error('学习样本数发生回退，保留原档等待核验');
  highWater=model.n;
  snapshots.set(model,entry?.mark??null);
  return model;
 }
 function current(model){
  try{return !!model&&snapshots.get(model)!=null&&identity()===snapshots.get(model);}
  catch{return false;}
 }
 function commit(model,text,write){
  if(Buffer.byteLength(text)>limit)throw Error('学习库超过安全读回上限');
  const original=snapshots.get(model)??null;
  function check(){
   if(identity()!==original||original===null&&seen||model.n<highWater)throw Error('学习库在计算期间已变化，写入已终止');
  }
  check();
  write(check);
  const saved=read();
  if(!saved||saved.text!==text)throw Error('学习库未能原样读回');
  bind(model,saved);
 }
 return {read,bind,current,commit};
}
module.exports={validateModel,createModelSource};
