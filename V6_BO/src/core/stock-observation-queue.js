'use strict';
const {publishObservation,syncJournal}=require('./observation-publication');
// Durable research intake. Cross-process capture is at-least-once, never delivery proof.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const MAX_INTENTS=1000,MAX_INTENT_BYTES=8192,MAX_ATTEMPT_BYTES=2048,MAX_TOTAL_BYTES=16*1024*1024;
const flags={researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false,triggerStatus:'unverified',exactlyOnce:false};
const active=new Set(),hex=/^[a-f0-9]{64}$/;
const stockPools=new Set(['candidate-pool','trend-pool','yier','lianban','trendScan','steadyUp','ztPre']);
const validTime=n=>Number.isSafeInteger(n)&&n>0;
function canonical(x,depth=0){
 if(depth>12)throw Error('invalid JSON');
 if(x===null||typeof x==='string'||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x))return x;
 if(Array.isArray(x))return x.map(v=>canonical(v,depth+1));
 if(x&&typeof x==='object'&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null)){
  const out={};for(const k of Object.keys(x).sort()){if(['__proto__','constructor','prototype'].includes(k))throw Error('invalid key');if(x[k]!==undefined)out[k]=canonical(x[k],depth+1);}return out;
 }
 throw Error('invalid JSON');
}
const encode=x=>JSON.stringify(canonical(x));
const hash=x=>crypto.createHash('sha256').update(encode(x)).digest('hex');
const clock=value=>{const n=typeof value==='function'?value():value;if(!validTime(n))throw Error('invalid clock');return n;};
function privateDir(input,create=false){
 if(typeof input!=='string'||!path.isAbsolute(input)||input.includes('\0'))throw Error('invalid private root');
 const full=path.resolve(input);if(full===path.parse(full).root||full.split(path.sep).some(p=>['public','www','htdocs'].includes(p.toLowerCase())))throw Error('invalid private root');
 let cursor=path.parse(full).root;
 for(const part of full.slice(cursor.length).split(path.sep).filter(Boolean)){
  cursor=path.join(cursor,part);try{const st=fs.lstatSync(cursor);if(st.isSymbolicLink()||!st.isDirectory())throw Error('invalid directory');}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 if(create)fs.mkdirSync(full,{recursive:true,mode:0o700});
 if(fs.existsSync(full)&&(fs.statSync(full).mode&0o777)!==0o700)throw Error('invalid permissions');
 return full;
}
function readFile(file,max){
 const {data,stat}=readBoundedJsonEvidence(file,{maxBytes:max,rejectPublic:true,localOnly:true,requireMode600:true});
 return {record:data,bytes:Number(stat.size)};
}
function names(dir){
 const out=[];out.temporaryBytes=0;if(!fs.existsSync(dir))return out;
 const entries=fs.readdirSync(dir);if(entries.length>MAX_INTENTS*4)throw Error('too many temporary entries');
 for(const name of entries){
  const file=path.join(dir,name),temporary=/^\d{6}\.json\.[a-f0-9]{16}\.tmp$/.test(name);let st;
  // Publishers unlink their stage after atomic linking. Only that exact name
  // may disappear between enumeration and stat; committed/unknown names fail.
  try{st=fs.lstatSync(file);}catch(e){if(temporary&&e.code==='ENOENT')continue;throw e;}
  if(st.isSymbolicLink()||!st.isFile())throw Error('invalid queue entry');
  if(temporary){if((st.mode&0o777)!==0o600||st.size>MAX_INTENT_BYTES)throw Error('invalid temporary file');out.temporaryBytes+=st.size;continue;}
  if(!/^\d{6}\.json$/.test(name))throw Error('invalid queue name');out.push(name);
 }
 return out.sort();
}
// One publication contract for queue intake and the downstream research archive.
function cleanStockPoolPublication(p,decisionAt){
 const day=p?.tradeDate;
 if(!p||typeof p!=='object'||Array.isArray(p)||!validTime(decisionAt)||
    Object.keys(p).some(k=>!['pool','tradeDate'].includes(k))||!stockPools.has(p.pool)||
    typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
    new Date(day).toISOString().slice(0,10)!==day||
    day>new Date(decisionAt+28800000).toISOString().slice(0,10))throw Error('invalid stock pool publication');
 return {pool:p.pool,tradeDate:day};
}
function cleanIntent(input){
 if(!input||!/^\d{6}$/.test(input.symbol||'')||!validTime(input.decisionAt)||!['push-attempt','stock-pool-publication'].includes(input.trigger))throw Error('invalid intent');
 const refs=input.signalRefs===undefined?[]:input.signalRefs;if(!Array.isArray(refs)||refs.length>100)throw Error('invalid refs');
 const signalRefs=refs.map(ref=>{
  if(!ref||typeof ref!=='object'||Array.isArray(ref)||Object.keys(ref).some(k=>!['code','type','ts','id'].includes(k))||!/^\d{6}$/.test(ref.code||'')||typeof ref.type!=='string'||!ref.type.trim()||ref.type.length>80||ref.ts!==undefined&&(!validTime(ref.ts)||ref.ts>input.decisionAt)||ref.id!==undefined&&(typeof ref.id!=='string'||!ref.id||ref.id.length>160))throw Error('invalid ref');
  return canonical(ref);
 }).sort((a,b)=>encode(a).localeCompare(encode(b)));
 const out={symbol:input.symbol,decisionAt:input.decisionAt,trigger:input.trigger,signalRefs:[...new Map(signalRefs.map(r=>[encode(r),r])).values()]};
 if(input.trigger==='stock-pool-publication')out.publication=cleanStockPoolPublication(input.publication,input.decisionAt);
 if(input.messageHash!==undefined){if(!hex.test(input.messageHash))throw Error('invalid message hash');out.messageHash=input.messageHash;}
 if(input.quote!==undefined){
  const quote=input.quote;if(!quote||typeof quote!=='object'||Array.isArray(quote)||Object.keys(quote).some(k=>!['source','quoteSource','quoteAt','receivedAt','sourceTimestamp','firstObservedAt','retrievedAt','price','quoteFreshness','quoteStatus'].includes(k)))throw Error('invalid quote');
  for(const [k,v]of Object.entries(quote)){
   if(v===null||v===undefined)continue;
   if(k==='price'){if(typeof v!=='number'||!Number.isFinite(v)||v<=0)throw Error('invalid quote price');}
   else if(['source','quoteSource','quoteFreshness','quoteStatus'].includes(k)){if(typeof v!=='string'||v.length>100)throw Error('invalid quote source');}
   else if(!validTime(v)&&!(typeof v==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))&&Date.parse(v)>0))throw Error('invalid quote timestamp');
  }
  out.quote=canonical(quote);
 }
 return out;
}
function safeSuccess(result,asOf){
 if(result?.status!=='captured')return null;
 const o=result.observation,h=result.history;
 if(!Number.isSafeInteger(o?.revision)||o.revision<1||o.revision>500||!hex.test(o.observationHash||'')||!hex.test(h?.rawHash||'')||typeof h.provider!=='string'||!h.provider.trim()||h.provider.length>160)return null;
 const history={rawHash:h.rawHash,provider:h.provider};
 if(h.observedAt!==undefined){if(!validTime(h.observedAt)||asOf!==undefined&&h.observedAt>asOf)return null;history.observedAt=h.observedAt;}
 return {status:'captured',observation:{revision:o.revision,observationHash:o.observationHash},history};
}
function readState(root,appendRefreshes=3){
 const base=privateDir(root),intentDir=privateDir(path.join(base,'intents')),attemptRoot=privateDir(path.join(base,'attempts'));
 if(fs.existsSync(base)&&fs.readdirSync(base).some(n=>!['intents','attempts'].includes(n)))throw Error('invalid root entry');
 const intentNames=names(intentDir);if(intentNames.length>MAX_INTENTS)throw Error('too many intents');
 let bytes=0,previous=null;const entries=[],ids=new Set();
 const charge=n=>{if(!Number.isSafeInteger(n)||n<0||n>MAX_TOTAL_BYTES-bytes)throw Error('queue size exceeded');bytes+=n;};
 charge(intentNames.temporaryBytes);
 for(const [i,name]of intentNames.entries()){
  if(name!==String(i+1).padStart(6,'0')+'.json')throw Error('missing intent');
  const loaded=readFile(path.join(intentDir,name),MAX_INTENT_BYTES),event=loaded.record,{recordHash,...payload}=event;charge(loaded.bytes);
  if(event.schemaVersion!==1||event.queueRevision!==i+1||event.previousHash!==(previous?.recordHash||null)||hash(payload)!==recordHash||!hex.test(event.id||'')||!validTime(event.queuedAt)||event.intent?.decisionAt>event.queuedAt||encode(cleanIntent(event.intent))!==encode(event.intent)||hash(event.intent)!==event.id||ids.has(event.id)||Object.keys(flags).some(k=>event[k]!==flags[k]))throw Error('invalid intent chain');
  ids.add(event.id);const dir=privateDir(path.join(attemptRoot,event.id)),attemptNames=names(dir);charge(attemptNames.temporaryBytes);if(attemptNames.length>3)throw Error('too many attempts');let prior=null;const attempts=[];
  for(const [j,attemptName]of attemptNames.entries()){
   if(attemptName!==String(j+1).padStart(6,'0')+'.json')throw Error('missing attempt');
   const loadedAttempt=readFile(path.join(dir,attemptName),MAX_ATTEMPT_BYTES),attempt=loadedAttempt.record,{resultHash,...attemptPayload}=attempt;charge(loadedAttempt.bytes);
   if(attempt.schemaVersion!==1||attempt.id!==event.id||attempt.attempt!==j+1||attempt.previousHash!==(prior?.resultHash||null)||hash(attemptPayload)!==resultHash||!validTime(attempt.startedAt)||attempt.startedAt<event.queuedAt||!validTime(attempt.completedAt)||attempt.completedAt<attempt.startedAt||prior&&(prior.status==='captured'||attempt.startedAt<prior.nextAttemptAt)||Object.keys(flags).some(k=>attempt[k]!==flags[k]))throw Error('invalid attempt chain');
   if(attempt.status==='captured'){if(encode(safeSuccess(attempt.result,attempt.completedAt))!==encode(attempt.result)||attempt.nextAttemptAt!==null||attempt.error!==undefined)throw Error('invalid success');}
   else if(attempt.status!=='unavailable'||!['CAPTURE_UNAVAILABLE','CAPTURE_ERROR','CAPTURE_RESULT_INVALID'].includes(attempt.error)||attempt.result!==undefined||attempt.nextAttemptAt!==(j<2?attempt.completedAt+60000*2**j:null))throw Error('invalid failure');
   attempts.push(attempt);prior=attempt;
  }
  entries.push({event,attempts});previous=event;
 }
 if(fs.existsSync(attemptRoot))for(const name of fs.readdirSync(attemptRoot)){
  if(!hex.test(name))throw Error('orphan attempt');
  if(!ids.has(name)){
   // A writer publishes its intent before creating the attempt directory. A
   // newly visible child can therefore follow our earlier parent snapshot.
   // Retry only after observing an appended parent prefix, then revalidate the
   // entire chain. Unexplained orphans and continuously moving queues fail.
   const latest=names(intentDir);
   if(appendRefreshes>0&&latest.length>intentNames.length&&intentNames.every((n,i)=>latest[i]===n))return readState(root,appendRefreshes-1);
   throw Error('orphan attempt');
  }
  privateDir(path.join(attemptRoot,name));
 }
 if(bytes>MAX_TOTAL_BYTES)throw Error('queue size exceeded');return {base,intentDir,attemptRoot,entries,bytes};
}
function atomicPublish(dir,name,record,max,beforeLink){
 const serialized=encode(record);if(Buffer.byteLength(serialized)>max)throw Error('record size exceeded');
 return publishObservation(path.join(dir,name),serialized,beforeLink);
}
// Only stable IDs from the existing producers qualify for cross-push reuse.
// Unclassified references remain visible as unknown, not guessed from message text.
const marketTypes=new Set(['涨停','后排涨停概率','大单快速流入','趋势票','🔁 持续大单流入']);
function refKind(ref,symbol){
 if(ref.code!==symbol||!hex.test(ref.id||'')||!validTime(ref.ts))return 'unknown';
 return ref.type==='news-evidence-revision'?'news':marketTypes.has(ref.type)?'market':/^risk-|^plan-/.test(ref.type)?'risk':'unknown';
}
function stableTriggerKey(intent){
 // A fresh publication may change scores/quote values or be in several pools.
 // It requests one research observation per original security/source day,
 // never a new capture merely because a card was refreshed or a message sent.
 if(intent.trigger==='stock-pool-publication')return hash([intent.trigger,intent.symbol,intent.publication.tradeDate]);
 const refs=intent.signalRefs;
 if(!refs.length||refs.some(r=>!['news','market'].includes(refKind(r,intent.symbol))))return null;
 return hash([intent.symbol,refs]);
}
function triggerEvidence(intent){
 if(intent.trigger==='stock-pool-publication')return {kind:'stock-pool',references:{news:0,market:0,risk:0,unknown:0},
  stableTriggerKey:stableTriggerKey(intent),sourceCertification:'producer-reference-only'};
 const counts={news:0,market:0,risk:0,unknown:0};
 for(const r of intent.signalRefs)counts[refKind(r,intent.symbol)]++;
 const kinds=Object.keys(counts).filter(k=>counts[k]>0);
 return {kind:kinds.length===1?kinds[0]:kinds.length?'mixed':'unknown',references:counts,stableTriggerKey:stableTriggerKey(intent),sourceCertification:'producer-reference-only'};
}
function summaryEntry({event,attempts}){
 const last=attempts.at(-1),status=last?.status==='captured'?'completed':attempts.length===3?'failed':'pending';
 return {id:event.id,symbol:event.intent.symbol,decisionAt:event.intent.decisionAt,queuedAt:event.queuedAt,trigger:event.intent.trigger,
  ...(event.intent.publication?{publication:event.intent.publication}:{}),triggerStatus:'unverified',triggerEvidence:triggerEvidence(event.intent),status,attempts:attempts.length,nextAttemptAt:status==='pending'?(last?.nextAttemptAt||event.queuedAt):null,...(last?{completedAt:last.completedAt,...(last.error?{error:last.error}:{}),...(last.result?{result:last.result}:{})}:{})};
}
function summarize(state,now,currentStorage=false){
 // Verify the complete chain first, but disclose only records visible at the
 // requested cutoff. A later capture must not rewrite a past pending state.
 const visible=state.entries.filter(e=>e.event.queuedAt<=now).map(e=>({...e,attempts:e.attempts.filter(a=>a.completedAt<=now)}));
 const rows=visible.map(summaryEntry),pending=rows.filter(r=>r.status==='pending'),completed=rows.filter(r=>r.status==='completed'),failed=rows.filter(r=>r.status==='failed');
 const all=visible.flatMap(({event,attempts})=>attempts.map(a=>({id:event.id,symbol:event.intent.symbol,attempt:a.attempt,completedAt:a.completedAt,status:a.status,...(a.error?{error:a.error}:{}),...(a.result?{result:a.result}:{})}))).sort((a,b)=>a.completedAt-b.completedAt||a.id.localeCompare(b.id)||a.attempt-b.attempt);
 return {pending,completed,failed,lastSuccess:all.filter(a=>a.status==='captured').at(-1)||null,lastFailure:all.filter(a=>a.status==='unavailable').at(-1)||null,counts:{total:rows.length,pending:pending.length,completed:completed.length,failed:failed.length,due:pending.filter(r=>r.nextAttemptAt<=now).length,attempts:all.length},bytes:currentStorage?state.bytes:visible.reduce((n,e)=>n+Buffer.byteLength(encode(e.event))+e.attempts.reduce((sum,a)=>sum+Buffer.byteLength(encode(a)),0),0),byteScope:currentStorage?'current-storage-including-temporary-at-read':'committed-records-visible-at-cutoff',asOf:now,...flags};
}
// Keep the historical verifier compatible with sealed records. Apply the
// stronger input contract before either deduplication or the first write.
function intakeIntent(input){
 const intent=cleanIntent(input);
 if(typeof intent.symbol!=='string'||intent.signalRefs.some(ref=>typeof ref.code!=='string')||
    intent.messageHash!==undefined&&typeof intent.messageHash!=='string')throw Error('invalid intake identity');
 if(intent.quote){
  const time=v=>typeof v==='string'?Date.parse(v):v;
  const q=intent.quote;
  for(const key of ['quoteAt','sourceTimestamp','receivedAt','retrievedAt','firstObservedAt']){
   if(q[key]!=null&&time(q[key])>intent.decisionAt)throw Error('quote not yet observable');
  }
  if(q.quoteAt!=null&&q.receivedAt!=null&&time(q.quoteAt)>time(q.receivedAt))throw Error('quote after receipt');
 }
 return intent;
}
function enqueueStockObservation(root,input){
 try{
  const intent=intakeIntent(input),queuedAt=Date.now();if(intent.decisionAt>queuedAt)throw Error('future decision');const id=hash(intent),triggerKey=stableTriggerKey(intent),blocked=reason=>({queued:false,reused:false,blocked:true,reason,id,...flags});
  const base=privateDir(root,true);privateDir(path.join(base,'intents'),true);privateDir(path.join(base,'attempts'),true);
  for(let retry=0;retry<5;retry++){
   const state=readState(root),same=state.entries.find(e=>e.event.id===id)||(triggerKey!==null?state.entries.find(e=>stableTriggerKey(e.event.intent)===triggerKey):null);
   if(same){
    // A previous process may have linked the record but failed its directory flush.
    syncJournal(state.intentDir);
    return {queued:true,id:same.event.id,reused:true,reuseBasis:same.event.id===id?'exact-intent':intent.trigger==='stock-pool-publication'?'security-source-day':'stable-producer-references',blocked:false,...flags};
   }
   if(state.entries.length>=MAX_INTENTS)return blocked('QUEUE_CAPACITY');
   const payload={schemaVersion:1,...flags,id,queueRevision:state.entries.length+1,previousHash:state.entries.at(-1)?.event.recordHash||null,queuedAt,intent},event={...payload,recordHash:hash(payload)},size=Buffer.byteLength(encode(event));
   if(size>MAX_INTENT_BYTES)return blocked('INTENT_TOO_LARGE');if(state.bytes+size>MAX_TOTAL_BYTES)return blocked('QUEUE_BYTES_CAPACITY');
   if(atomicPublish(state.intentDir,String(payload.queueRevision).padStart(6,'0')+'.json',event,MAX_INTENT_BYTES))return {queued:true,id,reused:false,blocked:false,...flags};
  }
  return blocked('QUEUE_PUBLICATION_CONFLICT');
 }catch{throw Error('采集队列参数、私有存储或完整性校验失败');}
}
function readStockObservationQueue(root,{now}={}){
 try{
  const currentStorage=now===undefined,cutoff=currentStorage?null:clock(now);
  const state=readState(root);
  // A default live read may refresh an appended parent/child during traversal.
  // Its cutoff is the completed read, whereas an explicit historical cutoff
  // must never move. Only live storage accounting includes temporary bytes.
  return summarize(state,currentStorage?clock(Date.now()):cutoff,currentStorage);
 }catch{throw Error('采集队列私有存储或完整性校验失败');}
}
async function processStockObservationQueue(root,{capture,now=Date.now,maxJobs=1,authorize}={}){
 const allowed=()=>{try{return authorize===undefined||typeof authorize==='function'&&authorize()===true;}catch{return false;}};
 const paused=(results=[])=>({processed:results.length,results,running:false,status:'paused-authorization',...flags});
 if(!allowed())return paused();
 let key,lastClock;try{key=privateDir(root);if(typeof capture!=='function'||!Number.isSafeInteger(maxJobs)||maxJobs<1||maxJobs>20)throw Error('invalid processor');lastClock=clock(now);}catch{throw Error('采集队列处理参数或私有存储无效');}
 if(active.has(key))return {processed:0,results:[],running:true,...flags};active.add(key);
 try{
  // The initial scan and each post-publication scan verify the entire chain.
  // Between that scan and dispatch there is no asynchronous boundary. Reuse
  // its entries for the next job; after capture always read fresh disk state.
  let current=readState(root);const results=[];
  const readClock=()=>{try{const t=clock(now);if(t<lastClock)return null;lastClock=t;return t;}catch{return null;}};
  const pauseClock=()=>({processed:results.length,results,running:false,status:'paused-clock',...flags});
  const selectionAt=readClock();if(selectionAt===null)return pauseClock();
  const due=current.entries.map(summaryEntry).filter(r=>r.status==='pending'&&r.nextAttemptAt<=selectionAt).sort((a,b)=>a.nextAttemptAt-b.nextAttemptAt||a.id.localeCompare(b.id)).slice(0,maxJobs);
  for(const job of due){
   if(!allowed())return paused(results);
   let entry=current.entries.find(e=>e.event.id===job.id);
   // The other worker may have appended an outcome while we selected work.
   // Validate that change with a fresh full scan before invoking the supplier.
   const attemptsDir=privateDir(path.join(current.attemptRoot,job.id));
   if(names(attemptsDir).length!==entry.attempts.length){
    current=readState(root);
    entry=current.entries.find(e=>e.event.id===job.id);
   }
   const view=summaryEntry(entry),startedAt=readClock();
   if(startedAt===null)return pauseClock();
   if(view.status!=='pending'||view.nextAttemptAt>startedAt)continue;
   let result,error;try{const returned=await capture({...entry.event.intent,id:job.id,...flags});if(!allowed())return paused(results);const capturedAt=readClock();if(capturedAt===null)return pauseClock();result=safeSuccess(returned,capturedAt);if(!result)error=returned?.status==='unavailable'?'CAPTURE_UNAVAILABLE':'CAPTURE_RESULT_INVALID';}catch{error='CAPTURE_ERROR';}
   if(!allowed())return paused(results);
   const completedAt=readClock();if(completedAt===null)return pauseClock();
   const attempt=entry.attempts.length+1,payload={schemaVersion:1,...flags,id:job.id,attempt,previousHash:entry.attempts.at(-1)?.resultHash||null,startedAt,completedAt,status:result?'captured':'unavailable',nextAttemptAt:result||attempt===3?null:completedAt+60000*2**(attempt-1),...(result?{result}:{error})};
   if(!allowed())return paused(results);
   const dir=privateDir(path.join(current.attemptRoot,job.id),true);
   if(!allowed())return paused(results);
   if(readClock()===null)return pauseClock();
   let revoked=false;
   let published;
   try{published=atomicPublish(dir,String(attempt).padStart(6,'0')+'.json',{...payload,resultHash:hash(payload)},MAX_ATTEMPT_BYTES,()=>{
    if(!allowed()){revoked=true;throw Error('观察授权已撤销');}
   });}catch(error){if(revoked)return paused(results);throw error;}
   if(!published)syncJournal(dir);
   current=readState(root);
   const latest=current.entries.find(e=>e.event.id===job.id);results.push({...summaryEntry(latest),published,reused:!published});
  }
  return {processed:results.length,results,running:false,...flags};
 }catch{throw Error('采集队列处理或完整性校验失败');}finally{active.delete(key);}
}
// Four server-owned pool producers share one short-lived intake lane. It only
// yields the existing publication work; it owns no collector or periodic task.
// Pending entries use the durable queue's existing capacity, and repeated
// publications coalesce before any private disk scan is started.
function createStockPoolObservationIntake(root,{enqueue=enqueueStockObservation,yieldControl=()=>new Promise(setImmediate),onError=()=>{}}={}){
 const pending=new Map();let activeRun=null;
 const report=reason=>{try{onError(reason);}catch{}};
 const authorized=job=>{try{return job.authorize()===true;}catch{return false;}};
 async function drain(){
  while(pending.size){
   const key=pending.keys().next().value;
   await yieldControl();
   const job=pending.get(key);if(!job)continue;
   if(!authorized(job)){pending.delete(key);continue;}
   try{
    const receipt=enqueue(root,job.intent);
    if(receipt.queued&&authorized(job))job.onAccepted?.();
    else if(!receipt.queued){report(receipt.reason);if(['QUEUE_CAPACITY','QUEUE_BYTES_CAPACITY'].includes(receipt.reason)){pending.clear();break;}}
   }catch{report('POOL_INTAKE_INVALID');}
   pending.delete(key);
  }
 }
 function run(){
  if(!activeRun)activeRun=Promise.resolve().then(drain).finally(()=>{activeRun=null;if(pending.size)run();});
  return activeRun;
 }
 return {
  enqueue(inputs,{authorize,onAccepted}={}){
   let accepted=0,reused=0,rejected=0;
   if(typeof authorize!=='function')return {accepted,reused,rejected:inputs.length,completion:Promise.resolve()};
   for(const input of inputs){
    let intent;try{intent=intakeIntent(input);if(intent.trigger!=='stock-pool-publication')throw Error('invalid publication');}catch{rejected++;report('POOL_INTAKE_INVALID');continue;}
    const key=stableTriggerKey(intent);
    if(pending.has(key)&&authorized(pending.get(key))){reused++;continue;}
    if(!pending.has(key)&&pending.size>=MAX_INTENTS){rejected++;report('POOL_PENDING_CAPACITY');continue;}
    pending.set(key,{intent,authorize,onAccepted});accepted++;
   }
   return {accepted,reused,rejected,completion:pending.size?run():activeRun||Promise.resolve()};
  },
  status:()=>({pending:pending.size,running:!!activeRun,capacity:MAX_INTENTS})
 };
}
module.exports={enqueueStockObservation,readStockObservationQueue,processStockObservationQueue,createStockPoolObservationIntake,cleanStockPoolPublication};
