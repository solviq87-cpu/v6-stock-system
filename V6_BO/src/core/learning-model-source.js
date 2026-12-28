'use strict';
const fs=require('node:fs');
const {readBoundedEvidenceBytes}=require('./bounded-evidence-json');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const limit=64*1024*1024;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const count=(n,total)=>Number.isSafeInteger(n)&&n>=0&&n<=total;
const statsKey=/^(?:S:\d+:\d+|P:\d+:\d+:\d+:\d+)$/;

const {marketEvidenceAdverse}=require('./market-evidence-quality');

function invalid(){
 throw Error('学习库版本或统计异常，已停写并保留原档');
}
function positiveSource(row){
 return record(row)&&row.valid!==false&&row.currentSourceConfirmed!==false&&row.ok!==false&&
  !marketEvidenceAdverse(row,{historical:true})&&
  !['status','state','feedStatus','evidenceStatus'].some(k=>/^(?:conflict(?:ing)?|partial|incomplete|unavailable|stale|invalid(?:ated)?|retracted|withdrawn|revoked|simulated|mock|superseded|expired)$/i.test(String(row[k]??'').trim()))&&
  ['partial','stale','invalid','unavailable'].every(k=>!Object.hasOwn(row,k)||row[k]===false);
}
const equal=(left,right)=>left.every((value,i)=>value===right[i]);
function add(map,key,values){
 const sum=map.get(key)??[0,0,0];
 for(let i=0;i<3;i++){
  sum[i]+=values[i];
  if(!Number.isSafeInteger(sum[i]))invalid();
 }
 map.set(key,sum);
}
// Check all three marginals. An individual cell can be in range even
// when a sample is missing, duplicated, or assigned to an impossible bin.
function validateCube(model,dims,totals,shape){
 const singles=new Map(),pairs=new Map(),rows=new Map();
 for(const [key,values]of Object.entries(model.stat)){
  const [kind,a,i,b,j]=key.split(':');
  const pair=kind==='P';
  const validBin=(d,k)=>count(+d,dims.length-1)&&count(+k,dims[d].bins.length-1);
  if(!statsKey.test(key)||/\b0\d/.test(key)||!validBin(a,i)||pair&&(!validBin(b,j)||+a>=+b)||
     !Array.isArray(values)||values.length!==3||!values[0]||!count(values[0],model.n)||
     !count(values[1],values[0])||!count(values[2],values[0])||
     values.some((n,i)=>n>totals[i]))invalid();
  if(!pair){add(singles,+a,values);continue;}
  add(pairs,a+':'+b,values);
  add(rows,'S:'+a+':'+i+':'+b,values);
  add(rows,'S:'+b+':'+j+':'+a,values);
 }
 const zero=[0,0,0];
 // Early version 1 shape models counted singles only. A legacy prefix
 // may lack pairs, but every dimension pair must cover the same suffix.
 const covered=shape?pairs.get('0:1')??zero:totals;
 if(covered.some((n,i)=>n>totals[i]||totals[i]-n>totals[0]-covered[0]))invalid();
 for(let a=0;a<dims.length;a++){
  if(!equal(singles.get(a)??zero,totals))invalid();
  for(let b=a+1;b<dims.length;b++){
   if(!equal(pairs.get(a+':'+b)??zero,covered))invalid();
  }
 }
 const prefix=new Map();
 for(const [key,values]of rows){
  const single=key.slice(0,key.lastIndexOf(':')),parent=model.stat[single];
  if(!parent||values.some((n,i)=>n>parent[i]||parent[i]-n>parent[0]-values[0]))invalid();
  const previous=prefix.get(single);
  if(previous&&!equal(previous,values))invalid();
  prefix.set(single,values);
 }
 // Equal totals alone cannot disprove a partial pair moved to another bin.
 for(const [key,values]of prefix){
  const a=+key.split(':')[1];
  for(let b=0;b<dims.length;b++)if(a!==b&&!equal(rows.get(key+':'+b)??zero,values))invalid();
 }
}

function shapeRules(model,dims){
 if(model.rules==null)return;
 if(!Array.isArray(model.rules)||model.rules.length>40)invalid();
 const seen=new Set(),quota={S:20,P:20};
 for(const rule of model.rules){
  if(!modelEvidence(rule,model.updatedAt)||typeof rule.key!=='string'||!statsKey.test(rule.key)||seen.has(rule.key))invalid();
  const c=model.stat[rule.key];
  const [kind,a,i,b,j]=rule.key.split(':'),pair=kind==='P';
  if(!c||--quota[kind]<0||rule.n!==c[0]||rule.n<(pair?200:60))invalid();
  seen.add(rule.key);
  const rate=c[1]/c[0]*100,base=model.baseZt*100;
  const first=dims[a],second=dims[b],name=pair?first.name+'×'+second.name:first.name;
  const bin=first.bins[i][2]+(pair?' × '+second.bins[j][2]:'');
  if(rate<=base||rule.rate!==+rate.toFixed(2)||rule.hitRate!==+(c[2]/c[0]*100).toFixed(2)||
     rule.lift!==+(rate-base).toFixed(2)||rule.dim!==(pair?'pair':first.key)||rule.name!==name||rule.bin!==bin)invalid();
 }
}
function marketRules(model,dims,names){
 if(model.rules==null)return;
 if(!positiveSource(model.rules)||Object.keys(model.rules).some(key=>!['up3','zt'].includes(key)))invalid();
 for(const [key,index,hits]of [['up3',1,model.hits],['zt',2,model.hitsZt]]){
  const rules=model.rules[key];
  if(rules===undefined)continue; // old files can lack the derived cache
  if(!hits){if(rules!==null)invalid();continue;}
  const base=hits/model.n;
  if(!modelEvidence(rules,model.updatedAt)||rules.target!==key||rules.name!==names[key]||
     rules.base!==+base.toFixed(4)||rules.minN!==150||rules.minPairN!==80||
     !count(rules.minedAt,model.updatedAt))invalid();
  for(const pair of [false,true]){
   const entries=pair?rules.pair:rules.single,seen=new Set();
   if(!Array.isArray(entries)||entries.length>(pair?40:16))invalid();
   let last=Infinity;
   for(const e of entries){
    if(!modelEvidence(e,rules.minedAt))invalid();
    const indices=pair?[e.a,e.ia,e.b,e.ib]:[e.d,e.i];
    const k=(pair?'P:':'S:')+indices.join(':'),c=model.stat[k];
    if(!indices.every(Number.isSafeInteger)||!c||seen.has(k)||e.n!==c[0]||e.hits!==c[index]||
       e.n<(pair?rules.minPairN:rules.minN))invalid();
    seen.add(k);
    const rate=c[index]/c[0],lift=+(rate/base).toFixed(2);
    const text=pair?dims[e.a].bins[e.ia][2]+' × '+dims[e.b].bins[e.ib][2]:dims[e.d].bins[e.i][2];
    if(e.txt!==text||e.rate!==+(rate*100).toFixed(1)||e.lift!==lift||lift<(pair?1.25:1.15)||
       e.score!==+(Math.log(lift)*(e.n/(e.n+(pair?800:400)))).toFixed(4)||e.score>last)invalid();
    last=e.score;
   }
  }
 }
}

// The day histogram counts at most one example per security/day. A market
// cursor names its last feature day; a shape cursor names the later outcome.
// Sweep once in reverse to bound each day even after a process restart.
function checkCalendar(model,shape){
 const dates=Object.keys(model.days).sort().reverse();
 const ends=Object.values(shape?model.throughDay??{}:model.prog).sort().reverse();
 const legacy=shape?Object.keys(model.prog).length-ends.length:0;
 let used=0;
 for(const day of dates){
  const previous=used;
  while(used<ends.length&&(shape?ends[used]>day:ends[used]>=day))used++;
  if(model.days[day]>used+legacy||!shape&&used-previous>model.days[day])invalid();
 }
 if(used!==ends.length)invalid();
 // Old databases have no per-code receipt. Keep them read-only if the
 // outcome day is missing. Their original numeric index is not a date.
 if(model.cursorReceipt!==undefined){
  const receipt=model.cursorReceipt,expected=cursorReceipt(model);
  if(!modelEvidence(receipt,model.updatedAt)||receipt.version!==1||receipt.days!==expected.days||
     model.throughDay!==undefined&&receipt.through!==expected.through)invalid();
 }
}
// A consistency checksum detects single-cursor damage even where a sparse
// multi-stock histogram could accommodate either value. Not an authenticity
// claim. Write this only as part of a successful model commit.
function cursorReceipt(model){
 const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
 const sorted=row=>Object.keys(row).sort().map(k=>[k,row[k]]);
 return {version:1,days:hash([model.ver,model.n,sorted(model.days),sorted(model.prog)]),
  ...(model.throughDay!==undefined?{through:hash(sorted(model.throughDay))}:{})};
}
function checkSourceClocks(row,updatedAt){
 const {researchInstant}=require('./observed-market-timing');
 for(const key of ['firstKnownAt','knownAt','availableAt','recordedAt','receivedAt','capturedAt','revisedAt','retrievedAt',
  'asOf','publishedAt','observedAt','firstObservedAt']){
  if(row[key]==null)continue;
  const at=researchInstant(row[key]);
  if(at===null||at>updatedAt)invalid();
 }
 if(row.firstKnownAt!=null&&row.knownAt!=null&&researchInstant(row.firstKnownAt)>researchInstant(row.knownAt))invalid();
 for(const key of ['expiresAt','validUntil'])if(row[key]!=null){
  const end=researchInstant(row[key]);
  if(end===null||end<updatedAt)invalid();
 }
}
// Keep the model's version time on reload. Fresh filesystem metadata or a
// later training attempt cannot rescue evidence unavailable at publication.
function modelEvidence(record,updatedAt){
 if(!positiveSource(record))return false;
 const layers=[record];
 for(const k of ['quality','feed','sourceReceipt','provenance']){
  if(!Object.hasOwn(record,k))continue;
  const item=record[k];
  if(!positiveSource(item))return false;
  layers.push(item);
  if(k!=='quality'&&Object.hasOwn(item,'quality')){
   if(!positiveSource(item.quality))return false;
   layers.push(item.quality);
  }
 }
 for(const row of layers)checkSourceClocks(row,updatedAt);
 return true;
}

function createModelValidator(dims,{targetNames,computeBuckets}={}){
 return function validateModel(model,version,targets){
  if(!modelEvidence(model,model?.updatedAt)||
     model.ver!==version||!record(model.stat)||!record(model.days)||!record(model.prog)||
     !count(model.n,Number.MAX_SAFE_INTEGER)||targets.some(key=>!count(model[key],model.n))||
     !count(model.updatedAt,Date.now()))invalid();
  const shape=targets[0]==='zt',asOf=aShareCalendarDate(model.updatedAt);
  const known=day=>isAShareCalendarDate(day)&&day<=asOf;
  let total=0;
  for(const [date,n]of Object.entries(model.days)){
   if(!known(date)||date===asOf||!n||!count(n,model.n))invalid();
   total+=n;
  }
  const codes=Object.keys(model.prog);
  // A legacy ztpre offset with no throughDay is quarantined by ingest().
  // It does not prove that this stock contributed even one sample.
  if(total!==model.n||!shape&&codes.length>model.n||model.n>0&&!codes.length)invalid();
  for(const [code,cursor]of Object.entries(model.prog)){
   if(!/^\d{6}$/.test(code)||!(shape?count(cursor,Number.MAX_SAFE_INTEGER)&&cursor>0:known(cursor)&&Object.hasOwn(model.days,cursor)))invalid();
  }
  validateCube(model,dims,[model.n,...targets.map(k=>model[k])],shape);
  if(shape){
   if(model.throughDay!==undefined&&(!record(model.throughDay)||Object.keys(model.throughDay).length>model.n||Object.entries(model.throughDay)
      .some(([code,day])=>!Object.hasOwn(model.prog,code)||!known(day))))invalid();
   if(model.baseZt!==(model.n?model.zt/model.n:0)||model.baseHit!==(model.n?model.hit/model.n:0))invalid();
   shapeRules(model,dims);
  }else{
   for(const [rate,hits]of [['base','hits'],['baseZt','hitsZt']]){
    const expected=model.n?+(model[hits]/model.n).toFixed(6):0;
    if(model[rate]!==expected&&!(model.n===0&&model[rate]===undefined))invalid();
   }
   if(model.buckets!=null){
    if(!record(model.buckets))invalid();
    const expected=computeBuckets(model);
    if(model.n||Object.keys(model.buckets).length){
     if(Object.keys(model.buckets).length!==Object.keys(expected).length)invalid();
     for(const [k,b]of Object.entries(expected)){
      const actual=model.buckets[k];
      if(!modelEvidence(actual,model.updatedAt)||['n','hits','rate'].some(field=>b[field]!==actual[field]))invalid();
     }
    }
   }
   marketRules(model,dims,targetNames);
  }
  checkCalendar(model,shape);
  return model;
 };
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
module.exports={createModelValidator,createModelSource,cursorReceipt};
