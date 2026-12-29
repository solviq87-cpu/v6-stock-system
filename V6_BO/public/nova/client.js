const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export function assertAuthoritySnapshot(value){
 if(!record(value)||!Object.keys(value).length)throw Error('服务端没有返回可用状态');
 if(Object.hasOwn(value,'snapshotSchemaVersion')){
  const day=value.marketClock?.day;
  if(value.snapshotSchemaVersion!==1||value.sessionRole!=='edit'||value.authenticated!==true||!record(value.dashboard)||
   !record(value.marketClock)||typeof value.marketClock.trading!=='boolean'||
   typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
   !Number.isFinite(Date.parse(day+'T00:00:00Z'))||new Date(Date.parse(day+'T00:00:00Z')).toISOString().slice(0,10)!==day)
   throw Error('状态协议版本或必要字段无法核验');
 }
 return value;
}
export function retainMarket(previous,incoming) {
  if(!record(incoming))throw Error('服务端没有返回可用状态');
  // The server owns current results and legal closeSession references alike.
  // Empty, missing, revoked and denied values cannot authorize browser recovery.
  return incoming;
}
export class ApiError extends Error { constructor(message,status=0,body=null){super(message);this.name='ApiError';this.status=status;this.body=body;} }
// Snapshot poll cadence mirrors the server refresh-cadence SSOT focus layer
// (重点 5s; 板块流 60s / 全市场 10min are server source/producer clocks, never
// re-derived in the browser). The browser cannot import the server module, so
// tests/refresh-cadence-ssot.test.js binds these constants to REFRESH_LAYERS:
// changing the SSOT without this file (or vice versa) fails that test instead
// of silently drifting. Closed-session reads slow to twice the focus cadence.
// Polling reads only the existing authenticated cloud snapshot; it does not
// call a market provider, trade or refresh the original quote time, and it is
// not a producer countdown (no countdown is fabricated from a page read).
export const SNAPSHOT_POLL_MS=5000;
export const SNAPSHOT_POLL_CLOSED_MS=SNAPSHOT_POLL_MS*2;
export function createSnapshotPoller({read,resume,signal,page=document,network=globalThis.window,delay=()=>SNAPSHOT_POLL_MS,setInterval:repeat=globalThis.setInterval,clearInterval:cancel=globalThis.clearInterval}) {
 let timer=null,busy=false,stopped=false,cadence=0,resumeFlight=null;
 const visible=()=>page.visibilityState==='visible'&&network?.navigator?.onLine!==false;
 const clear=()=>{if(timer!==null){cancel(timer);timer=null;}};
 function schedule(){
  if(stopped||signal?.aborted||!visible()){clear();return;}
  let requested;try{requested=delay();}catch{requested=null;}
  const ms=typeof requested==='number'&&Number.isFinite(requested)&&requested>0?Math.max(1000,Math.min(2147483647,Math.floor(requested))):SNAPSHOT_POLL_MS;
  if(timer!==null&&cadence===ms)return;
  clear();cadence=ms;timer=repeat(run,ms);
 }
 async function tick(){
  if(stopped||signal?.aborted||!visible()||busy)return;
  busy=true;try{await read();}finally{busy=false;schedule();}
 }
 const run=()=>{void tick().catch(()=>{});};
 function visibility(){clear();if(stopped||signal?.aborted||!visible())return;schedule();if(resume){if(!resumeFlight)resumeFlight=Promise.resolve().then(()=>{if(!stopped&&!signal?.aborted&&visible())return resume();}).catch(()=>{}).finally(()=>{resumeFlight=null;});}else run();}
 function stop(){stopped=true;clear();page.removeEventListener('visibilitychange',visibility);network?.removeEventListener('online',visibility);network?.removeEventListener('offline',clear);signal?.removeEventListener('abort',stop);}
 if(signal?.aborted)return stop;
 page.addEventListener('visibilitychange',visibility);signal?.addEventListener('abort',stop,{once:true});
 network?.addEventListener('online',visibility);network?.addEventListener('offline',clear);schedule();
 return stop;
}

export function getSession(){
 try{
  // Old approval requests and viewer credentials cannot resume a session.
  if(localStorage.getItem('qd_pending_req'))localStorage.removeItem('qd_pending_req');
  if(localStorage.getItem('qd_role')==='view'){saveSession('','');return '';}
  return localStorage.getItem('qd_device')||localStorage.getItem('qd_token')||'';
 }catch{return '';}
}
export function saveSession(token,role){
 if(token&&role!=='edit')throw Error('未确认所有者授权');
 try{
  localStorage.removeItem('qd_pending_req');
  localStorage.removeItem('qd_token');
  if(token){localStorage.setItem('qd_role',role);localStorage.setItem('qd_device',token);}
  else{localStorage.removeItem('qd_device');localStorage.removeItem('qd_role');}
 }catch{}
}
export function deviceId(){try{let id=localStorage.getItem('fayo.device');if(!id){id=crypto.randomUUID();localStorage.setItem('fayo.device',id);}return id;}catch{return 'fayo-'+Math.random().toString(36).slice(2);}}
export function createClient({onUnauthorized=()=>{},onReplacement,getToken=getSession,monitor}={}) {
  let generation=0,identity;
  const pending=new Set();
  function invalidate(){generation++;for(const controller of pending)controller.abort();pending.clear();monitor?.reset();}
  // Storage events can arrive after a click or a page-cache restoration. Never
  // send a request from the previous shell using another tab's credentials.
  const shared=getToken===getSession&&typeof window!=='undefined';
  let bound=shared?getSession():null;
  function bindSession(){invalidate();bound=shared?getSession():null;identity=undefined;}
  function changed(current=getSession()){
    if(!shared||bound===current)return false;
    invalidate();
    if(!current)onUnauthorized();
    else if(onReplacement)onReplacement();
    else window.location.reload();
    return true;
  }
  if(shared){
    window.addEventListener('storage',event=>{
      if(event.storageArea!==window.localStorage||![null,'qd_device','qd_token','qd_role'].includes(event.key))return;
      changed();
    });
    window.addEventListener('pageshow',()=>changed());
  }
  async function api(path,options={}) {
    const url=new URL(path,location.origin);
    if(url.origin!==location.origin||!url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/assets/'))throw new ApiError('只允许读取当前服务的接口');
    if([...url.searchParams.keys()].some(key=>/token|password|sharecode|secret/i.test(key)))throw new ApiError('凭据不能出现在链接中');
    const token=getToken()||'';
    if(changed(token))throw new DOMException('身份已更新','AbortError');
    if(token&&(typeof token!=='string'||!/^[A-Za-z0-9._~-]{8,256}$/.test(token))){invalidate();onUnauthorized();throw new ApiError('访问授权格式无效，请重新登录',401);}
    if(identity!==undefined&&identity!==token)invalidate();
    identity=token;
    const headers={'Accept':'application/json',...options.headers};
    // A caller cannot retain another identity in either authentication header.
    for(const key of Object.keys(headers))if(/^(?:authorization|x-qd-token)$/i.test(key))delete headers[key];
    if(token){headers.Authorization='Bearer '+token;headers['X-QD-Token']=token;}
    const method=(options.method||'GET').toUpperCase();
    const controller=new AbortController(),turn=generation,signal=options.signal;
    const abort=()=>controller.abort(signal?.reason);
    const assertCurrent=()=>{
      if(turn!==generation||(getToken()||'')!==token)throw new DOMException('身份已更新','AbortError');
      if(controller.signal.aborted)throw controller.signal.reason??new DOMException('请求已取消','AbortError');
    };
    pending.add(controller);
    const finish=monitor?.begin(url.pathname,method);let outcome='network',httpStatus=null;
    let timeout;
    try {
      timeout=setTimeout(()=>controller.abort(new DOMException('请求超时','TimeoutError')),options.timeoutMs??(method!=='GET'?60000:15000));
      if(signal){if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});}
      assertCurrent();
      if(options.body!==undefined)headers['Content-Type']='application/json';
      const response=await fetch(url,{method,headers,cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal,...(options.body!==undefined?{body:JSON.stringify(options.body)}:{})});
      httpStatus=response.status;outcome='decode';assertCurrent();
      let data,parseFailed=false;try{data=await response.json();}catch{parseFailed=true;}
      assertCurrent();
      // A 401 revokes this identity even if an intermediary returned HTML or
      // an empty body. Late responses from a superseded identity cannot revoke
      // the new session or repopulate private state.
      if(response.status===401||(data?.locked&&data?.readOnly!==true)||data?.needAuth||data?.needPassword||data?.invalid) {
        outcome='denied';invalidate();onUnauthorized();throw new ApiError(data?.message||data?.error||'访问授权已失效，请重新登录',response.status||401,data??null);
      }
      if(parseFailed)throw new ApiError('服务暂未返回有效数据，请稍后重试',response.status);
      if(!response.ok||data?.ok===false){outcome=response.ok?'business':'http';throw new ApiError(data?.error||data?.message||data?.note||'操作未完成',response.status,data);}
      // All workbenches, including the frozen mobile shell, share this read.
      // Never expose a conflicting model as a valid research-only receipt.
      if(url.pathname==='/api/research/agent-status'){
        const agent=data?.agent;
        if(data?.ok!==true||!record(agent)||agent.researchOnly!==true||
           ['canTrade','canNotify','autoPromotion','eligibleForPromotion','productionWeightsChanged']
             .some(key=>agent[key]!==false)||
           ['productionStrategyChanged','verifiedLive'].some(key=>Object.hasOwn(agent,key)&&agent[key]!==false)||
           Object.hasOwn(agent,'shadowOnly')&&agent.shadowOnly!==true){
          outcome='business';throw new ApiError('研究代理权限声明冲突，已隔离本次结果。',response.status);
        }
      }
      outcome='ok';return data;
    } catch(error){if(controller.signal.reason?.name==='TimeoutError'||error?.name==='TimeoutError')outcome='timeout';else if(controller.signal.aborted||error?.name==='AbortError')outcome='cancelled';throw error;
    } finally {clearTimeout(timeout);signal?.removeEventListener('abort',abort);pending.delete(controller);finish?.(outcome,httpStatus);}
  }
  return {api,invalidate,bindSession,changed};
}


// Session-scoped invalidation queue: at most one authoritative state read at a
// time; events during a read leave a dirty bit, never event payload state.
// Throttle elapsed time is monotonic, independent of quote/business clocks.
export function createStateRefreshQueue({read,signal,visible=()=>true,now=()=>globalThis.performance.now(),interval=1000,schedule=setTimeout,cancel=clearTimeout}) {
 let queued=null,active=false,timer=null,last=-Infinity,stopped=false,revision=0;
 let queuedCompletion=null,activeCompletion=null;
 const clear=()=>{if(timer!==null){cancel(timer);timer=null;}};
 const stop=()=>{
  stopped=true;queued=null;clear();
  queuedCompletion?.resolve(false);activeCompletion?.resolve(false);
  queuedCompletion=null;activeCompletion=null;signal?.removeEventListener('abort',stop);
 };
 const alive=()=>!stopped&&!signal?.aborted;
 async function flush(){
  if(!alive()||active||!queued||(!queued.manual&&!visible()))return;
  const wait=queued.manual?0:Math.max(0,interval-(now()-last));
  if(wait){if(timer===null)timer=schedule(()=>{timer=null;void flush().catch(()=>{});},wait);return;}
  clear();const job=queued,completion=queuedCompletion;queued=null;queuedCompletion=null;
  active=true;activeCompletion=completion;last=now();
  try{
   const startedRevision=revision;
   const result=await read(job,()=>alive()&&revision===startedRevision);completion?.resolve(alive()&&result!==false);
   return result;
  }catch(error){completion?.resolve(false);throw error;}
  finally{active=false;activeCompletion=null;void flush().catch(()=>{});}
 }
 function request({manual=false,showSuccess=true,invalidate=false,config=false,domains}={}){
  if(!alive()||(!manual&&!invalidate&&(active||!visible())))return Promise.resolve(false);
  if(invalidate)revision++;
  const scoped=!manual&&Array.isArray(domains)&&domains.length&&domains.every(d=>DOMAINS.has(d))&&(!queued||Array.isArray(queued.domains));
  const merged=scoped?[...new Set([...(queued?.domains||[]),...domains])]:null;
  queued={manual:manual||!!queued?.manual,showSuccess:(manual&&showSuccess)||!!queued?.showSuccess,...(config||queued?.config?{config:true}:{}),...(invalidate||queued?.invalidate?{invalidate:true}:{}),...(merged?{domains:merged}:{})};
  if(!manual)return flush();
  // Every manual caller in the same queued batch awaits the actual state read,
  // not just the enqueue operation. One deferred per batch bounds bookkeeping.
  if(!queuedCompletion){
   let resolve;const promise=new Promise(done=>{resolve=done;});
   queuedCompletion={promise,resolve};
  }
  const promise=queuedCompletion.promise;void flush().catch(()=>{});return promise;
 }
 if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
 return {request,stop,get pending(){return queued!==null;},get busy(){return active;}};
}

// Only the newest started read may publish a cache entry for its scope.
// Finishing a newer request cannot resurrect an older ticket.
export function createLatestReadGuard(){
 const turns=new Map();
 return {
  begin(key){const token={};turns.set(key,token);return token;},
  current(key,token){return turns.get(key)===token;},
  finish(key,token){if(turns.get(key)===token)turns.delete(key);},
  reset(){turns.clear();}
 };
}

// Scoped notification, not another source of business truth. Listener errors
// cannot abort the remaining subscribers or turn a good HTTP read into offline.
export function subscribeReadListener(set,fn,signal){
 if(signal?.aborted)return ()=>{};
 const wrapped=(...args)=>{if(!signal?.aborted)return fn(...args);};
 const remove=()=>{set.delete(wrapped);signal?.removeEventListener('abort',remove);};
 set.add(wrapped);signal?.addEventListener('abort',remove,{once:true});
 return remove;
}
export function runReadConsumer(fn,args=[],{active=()=>true,report=()=>{}}={}){
 const failed=error=>{
  if(active())try{report(error);}catch{}
 };
 if(!active())return;
 try{
  const result=fn(...args);
  if(result!=null)void Promise.resolve(result).catch(failed);
 }catch(error){failed(error);}
}
export function publishReadListeners(set,args=[],{active=()=>true,report=()=>{}}={}){
 for(const fn of [...set]){
  if(!active())break;
  if(set.has(fn))runReadConsumer(fn,args,{active:()=>active()&&set.has(fn),report});
 }
}

// Parse SSE framing, not business payloads. Heartbeats are not invalidations.
// Partial events are discarded at disconnect; the reconnect reads full state.
const STATE_EVENT_ID=/^fayo1-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
// Optional IDs are scoped to one frame. Legacy or malformed IDs never suppress
// a read. Payloads are not decoded, logged or applied as business state.
export function createStateEventParser(onEvent,maxLength=131072){
 let line='',skipLF=false,hasData=false,size=0,type='message',id=null,hasId=false,preview=false;
 function endLine(){
  if(!line){
   if(hasData)onEvent(type,id,preview&&type==='market'&&id!==null);
   hasData=false;size=0;type='message';id=null;hasId=false;preview=false;
  }else if(line===': fayo-display-only'&&hasData&&id&&type==='market'){
   preview=true;
  }else if(line==='data'||line.startsWith('data:')){hasData=true;preview=false;}
  else if(line.startsWith('event:')){const value=line.slice(6).trim();type=/^[a-z][a-z0-9-]{0,63}$/.test(value)?value:'message';}
  else if(line==='id'||line.startsWith('id:')){
   const value=line.slice(3).replace(/^ /,'');
   id=!hasId&&STATE_EVENT_ID.test(value)?value:null;hasId=true;
  }
  line='';
 }
 return chunk=>{
  for(const ch of chunk){
   if(skipLF){skipLF=false;if(ch==='\n')continue;}
   if(ch==='\n'||ch==='\r'){if(ch==='\r')skipLF=true;endLine();}
   else{if(++size>maxLength)throw Error('SSE frame too large');line+=ch;}
  }
 };
}
// A bounded transport-only dedupe window. No business event replay or
// assumption of contiguous ordering. Unknown and conflicting types are safe
// full-resync hints, never an instruction to mutate data.
export function createStateEventGate(invalidate,limit=256){
 const seen=new Map();
 return (type,id,preview=false)=>{
  const lane=preview?'preview:'+type:type;
  if(id&&STATE_EVENT_ID.test(id)){
   if(seen.has(id)){
    if(seen.get(id)===lane)return;
    seen.delete(id);invalidate('resync');return;
   }
   seen.set(id,lane);
   if(seen.size>limit)seen.delete(seen.keys().next().value);
  }
  if(preview)invalidate(type,true);else invalidate(type);
 };
}
const EVENT_DOMAINS=Object.freeze({
 strategy:['strategy','risk'],market:['market','strategy','risk'],sectors:['market','sector','strategy','risk'],
 signal:['market','strategy','risk'],bigmoney:['market','sector'],pushed:['push'],similar:['research','strategy'],
 alert:['risk','push'], 'close-snapshot':['archive','market','strategy'],auction:['market','strategy'],
 release:['system'],holding:['account','risk'],news:['news','evidence','risk'],announcement:['news','evidence','risk'],
 learning:['model','research'],research:['research','model','risk'],
 evidence:['evidence','research','strategy','risk'],'evidence-revoked':['evidence','research','strategy','risk','push']
});
const DOMAINS=new Set(Object.values(EVENT_DOMAINS).flat());
export function stateEventReadOptions(type){
 const domains=Object.hasOwn(EVENT_DOMAINS,type)?EVENT_DOMAINS[type]:null;
 return domains?{invalidate:true,config:false,domains:[...domains]}:{invalidate:true,config:true};
}
export function stateResearchChanged(previous,incoming){
 if(!previous)return false;
 if(previous.learningRevision!==incoming.learningRevision&&(typeof previous.learningRevision==='string'||typeof incoming.learningRevision==='string'))return true;
 const before=previous.systemReadiness?.components,after=incoming.systemReadiness?.components;
 if(!Array.isArray(before))return false;
 if(!Array.isArray(after))return true;
 if(before.some(row=>!row||typeof row!=='object'||Array.isArray(row)||typeof row.id!=='string')||
    after.some(row=>!row||typeof row!=='object'||Array.isArray(row)||typeof row.id!=='string'))return true;
 return ['history-financial','feedback','model-evidence'].some(id=>{
  const a=before.find(row=>row.id===id),b=after.find(row=>row.id===id);
  return a?.lastSuccessAt!==b?.lastSuccessAt||a?.lastProjectionAt!==b?.lastProjectionAt||a?.status!==b?.status||a?.lastResultAt!==b?.lastResultAt;
 });
}
export function stateEventAffectsRoute(route,domains){
 if(!Array.isArray(domains)||!domains.length||domains.some(d=>!DOMAINS.has(d)))return true;
 let uses;
 if(route.view==='pulse'){
  if(!route.sub||route.sub==='overview')return true;
  uses=['market','sector','strategy','risk','news','evidence','archive'];
 }else if(route.view==='opportunities')uses=['market','sector','strategy','risk','evidence','research','model','archive'];
 else if(route.view==='assets')uses=['account','risk','market','strategy'];
 else if(route.view==='lab')uses=['research','model','evidence','strategy','market','risk','archive'];
 else if(route.view==='inbox')uses=['push','news'];
 else if(route.view==='settings')uses=['system','push'];
 else return true;
 return domains.some(d=>uses.includes(d));
}

function waitStateReconnect(signal,ms=5000){
 return new Promise(resolve=>{
  if(signal.aborted){resolve();return;}
  const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve();};
  const timer=setTimeout(done,ms);signal.addEventListener('abort',done,{once:true});
 });
}

// Existing authenticated fetch-based SSE. Bound headers and heartbeat silence;
// reconnect with bounded backoff. Event contents never become business data.
export async function followStateStream({signal,open,invalidate,observe=()=>{},wait=waitStateReconnect,
 headerMs=15000,idleMs=60000,schedule=setTimeout,cancel=clearTimeout}){
 let retryMs=5000;
 const report=(kind,value)=>{try{observe(kind,value);}catch{}};
 const accept=createStateEventGate(invalidate);
 while(!signal.aborted){
  let response,reader,timer=null,reason='network';report('opening');
  const attempt=new AbortController();
  const clear=()=>{if(timer!==null){cancel(timer);timer=null;}};
  const stop=()=>{attempt.abort();try{void reader?.cancel()?.catch(()=>{});}catch{}};
  const arm=ms=>{clear();timer=schedule(()=>{reason=reader?'idle-timeout':'header-timeout';stop();},ms);};
  signal.addEventListener('abort',stop,{once:true});
  try{
   arm(headerMs);response=await open(attempt.signal);
   if(signal.aborted)break;
   if(attempt.signal.aborted)throw Error('SSE unavailable');
   if(!response.ok){reason=response.status===401||response.status===403?'authorization':'http';throw Error('SSE unavailable');}
   if(!response.headers.get('content-type')?.includes('text/event-stream')){reason='content-type';throw Error('SSE unavailable');}
   if(!response.body){reason='empty-body';throw Error('SSE unavailable');}
   reader=response.body.getReader();report('connected');
   const decoder=new TextDecoder(),parse=createStateEventParser((type,id,preview)=>{if(!signal.aborted&&!attempt.signal.aborted)accept(type,id,preview);});
   invalidate('resync');arm(idleMs);
   while(!signal.aborted&&!attempt.signal.aborted){
    const {value,done}=await reader.read();if(signal.aborted||attempt.signal.aborted)break;if(done){reason='eof';break;}
    if(value?.length){retryMs=5000;arm(idleMs);report('activity',value.byteLength);try{parse(decoder.decode(value,{stream:true}));}catch(error){reason='parse';throw error;}}
   }
  }catch(error){/* authoritative read rechecks authorization */}
  finally{
   clear();signal.removeEventListener('abort',stop);attempt.abort();
   try{const cancelled=reader?reader.cancel():response?.body?.cancel();void cancelled?.catch(()=>{});}catch{}
   try{reader?.releaseLock();}catch{}
  }
  if(signal.aborted)break;
  report('fault',reason);report('retry',retryMs);invalidate('disconnect');await wait(signal,retryMs);retryMs=Math.min(60000,retryMs*2);
 }
 report('stopped');
}


// Session-local, in-flight-only GET sharing. No durable cache, no mutation
// coalescing, no cross-session result reuse. Invalidation precedes new reads.
export function createSessionRead({read,signal}){
 let flight=null,epoch=0,closed=false;
 const aborted=()=>new DOMException('读取已取消','AbortError');
 function invalidate(){epoch++;const old=flight;flight=null;old?.controller.abort();}
 function stop(){closed=true;invalidate();signal?.removeEventListener('abort',stop);}
 if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
 function request(caller){
  if(closed||caller?.aborted)return Promise.reject(aborted());
  if(!flight){
   const entry={controller:new AbortController(),epoch,waiters:0};flight=entry;
   entry.promise=Promise.resolve().then(()=>{
    if(entry.controller.signal.aborted)throw aborted();return read(entry.controller.signal);
   }).finally(()=>{if(flight===entry)flight=null;});
  }
  const entry=flight;entry.waiters++;
  return new Promise((resolve,reject)=>{
   let settled=false;
   const finish=(ok,value)=>{
    if(settled)return;settled=true;caller?.removeEventListener('abort',cancel);entry.controller.signal.removeEventListener('abort',cancel);
    if(--entry.waiters===0&&flight===entry)invalidate();
    if(ok)resolve(value);else reject(value);
   };
   const cancel=()=>finish(false,aborted());
   caller?.addEventListener('abort',cancel,{once:true});entry.controller.signal.addEventListener('abort',cancel,{once:true});
   entry.promise.then(value=>{
    if(closed||entry.epoch!==epoch||caller?.aborted||entry.controller.signal.aborted)cancel();else finish(true,value);
   },error=>finish(false,error));
  });
 }
 return {request,invalidate,stop};
}


// Bounded, session-local transport receipts. Never store URLs, payloads,
// credentials, exception messages or business data. No network or writes.
export function createTransportMonitor({clock=()=>performance.now(),wall=()=>Date.now()}={}){
 const cap=64;let epoch=0,sequence=0,pending=0,rows=[],stream={state:'unknown',active:0,bytes:0,attempts:0,lastReceivedAt:null,reason:null,retryMs:null};
 const validTime=n=>Number.isFinite(n)&&n>=0?n:null;
 const classify=p=>p==='/api/state'?'snapshot':p==='/api/config'||p==='/api/settings/feishu'?'configuration':p==='/api/fast-stock-moves'?'fast-market':p==='/api/kline'?'history':p.startsWith('/api/lock/')?'authorization':p.startsWith('/api/research/')?'research':p.startsWith('/api/')?'other-api':'asset';
 const outcomes=new Set(['ok','network','decode','denied','http','business','cancelled','timeout']);
 const streamReasons=new Set(['network','header-timeout','idle-timeout','http','authorization','content-type','empty-body','eof','parse']);
 function reset(){epoch++;sequence=0;pending=0;rows=[];stream={state:'unknown',active:0,bytes:0,attempts:0,lastReceivedAt:null,reason:null,retryMs:null};}
 function begin(path,method){
  const turn=epoch,id='r'+(++sequence),scope=classify(path),kind=method==='GET'?'read':'operation',start=clock();pending++;let done=false;
  return (outcome,status)=>{
   if(done||turn!==epoch)return;done=true;pending--;
   const elapsed=clock()-start;
   rows.push({id,scope,kind,outcome:outcomes.has(outcome)?outcome:'network',status:Number.isInteger(status)&&status>=100&&status<=599?status:null,ms:validTime(elapsed)===null?null:Math.round(elapsed),receivedAt:validTime(wall())});
   if(rows.length>cap)rows.shift();
  };
 }
 function observe(kind,value){
  if(kind==='opening'){stream.state='connecting';stream.active=0;stream.attempts++;stream.retryMs=null;}
  else if(kind==='connected'){stream.state='connected';stream.active=1;stream.reason=null;}
  else if(kind==='activity'){stream.lastReceivedAt=validTime(wall());if(Number.isSafeInteger(value)&&value>=0)stream.bytes=Math.min(Number.MAX_SAFE_INTEGER,stream.bytes+value);}
  else if(kind==='fault'){stream.active=0;stream.reason=streamReasons.has(value)?value:'network';}
  else if(kind==='retry'){stream.state='retry';stream.active=0;stream.retryMs=Number.isInteger(value)&&value>=0&&value<=60000?value:null;}
  else if(kind==='stopped'){stream.state='stopped';stream.active=0;stream.retryMs=null;}
 }
 function snapshot(){
  const groups={};for(const r of rows){const g=groups[r.scope]||{samples:0,success:0,failed:0,cancelled:0};g.samples++;if(r.outcome==='ok')g.success++;else if(r.outcome==='cancelled')g.cancelled++;else g.failed++;groups[r.scope]=g;}
  const times=rows.filter(r=>r.ms!==null&&r.outcome==='ok'&&r.kind==='read').map(r=>r.ms).sort((a,b)=>a-b);
  return {scope:'current-browser-session',pending,windowSize:rows.length,capacity:cap,p95Ms:times.length?times[Math.ceil(times.length*.95)-1]:null,groups,stream:{...stream},recent:rows.slice(-8).reverse().map(r=>({...r}))};
 }
 return {begin,observe,reset,snapshot};
}


// Start the first authority read after the stream opens when possible.
// A slow/blocked stream must not block the page. After the deadline every
// resync, including a late first connection, remains a full invalidation.
export function initialSnapshot({signal,subscribe,read,online=true,schedule=setTimeout,cancel=clearTimeout}){
 return new Promise((resolve,reject)=>{
  let started=false,timer;
  const abort=()=>{if(!started){started=true;cancel(timer);resolve(false);}};
  if(signal.aborted){resolve(false);return;}
  function start(type){
   if(started)return false;
   started=true;
   signal.removeEventListener('abort',abort);
   cancel(timer);
   try{resolve(read(type!=null));}catch(error){reject(error);}
   return true;
  }
  signal.addEventListener('abort',abort,{once:true});
  timer=schedule(()=>start(),250);
  subscribe(start);
  if(!online)start();
 });
}

// The browser can report no external connection on an offline Windows
// installation even after its authenticated loopback service just replied.
// Never infer the reachability of a remote server from a local credential.
export function localDashboard(){
 return ['127.0.0.1','[::1]','localhost'].includes(globalThis.location?.hostname);
}
export function createNetworkStream({run,signal,network=globalThis.window,onError=()=>{},localReady=()=>false}){
 let current=null,stopped=false,wanted=false;
 const online=()=>network?.navigator?.onLine!==false||localDashboard()&&localReady()===true;
 const active=()=>!stopped&&!signal?.aborted;
 let leaving=null;
 const close=()=>{clearTimeout(leaving);leaving=null;wanted=false;current?.abort();};
 // WebKit can terminate the body before pagehide. Do not start an
 // authorization or config resync from a document being discarded.
 // A cancelled navigation that stays on this page resumes one stream.
 const leave=event=>{
  if(!active()||event.defaultPrevented)return;
  close();
  leaving=setTimeout(()=>{leaving=null;start();},350);
 };
 const start=()=>{
  if(!active()||!online())return;
  if(current){if(current.signal.aborted)wanted=true;return;}
  wanted=true;
  const attempt=new AbortController();current=attempt;wanted=false;
  void Promise.resolve().then(()=>{
   if(!active()||attempt.signal.aborted)return;
   return run(attempt.signal);
  }).catch(error=>{
   if(active()&&!attempt.signal.aborted)try{onError(error);}catch{}
  }).finally(()=>{
   if(current!==attempt)return;
   current=null;
   // Reconnect only after a newly observed online event, not a busy loop
   // when the underlying runner itself unexpectedly terminates.
   if(wanted&&active()&&online())start();
  });
 };
 const restore=event=>{if(event.persisted)start();};
 function stop(){
  if(stopped)return;stopped=true;close();
  signal?.removeEventListener('abort',stop);
  network?.removeEventListener('online',start);network?.removeEventListener('offline',close);
  network?.removeEventListener('beforeunload',leave);
  network?.removeEventListener('pagehide',close);network?.removeEventListener('pageshow',restore);
 }
 if(signal?.aborted){stop();return stop;}
 signal?.addEventListener('abort',stop,{once:true});
 network?.addEventListener('online',start);network?.addEventListener('offline',close);
 network?.addEventListener('beforeunload',leave);
 network?.addEventListener('pagehide',close);network?.addEventListener('pageshow',restore);
 start();return stop;
}


// A hint only schedules an authoritative read. Missing, stale or equal hints
// never establish configuration validity. Bound repeated mismatch recovery.
export function createRevisionHintGate({now=()=>performance.now(),interval=15000}={}){
 let observed=null,last=-Infinity;
 const valid=value=>Number.isSafeInteger(value)&&value>=0;
 return {
  shouldRead(hint,confirmed,{force=false}={}){
   if(!force&&(!valid(hint)||hint===confirmed))return false;
   const at=now();
   if(!Number.isFinite(at))return force;
   if(!force&&hint===observed&&at-last<interval)return false;
   observed=valid(hint)?hint:null;last=at;
   return true;
  },
  reset(){observed=null;last=-Infinity;}
 };
}

// Only the deadline survives a route change. No credentials, results or stock
// data are reused. Price requests and other API routes never wait on research.
export function createWorkspaceReader(api){
 let retryAt=0;
 function wait(ms,signal){
  return new Promise((resolve,reject)=>{
   const cancel=()=>{clearTimeout(timer);reject(new DOMException('已离开工作区','AbortError'));};
   const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
   if(signal.aborted)cancel();
   else signal.addEventListener('abort',cancel,{once:true});
  });
 }
 return async function readWorkspace(path,opts,signal){
  const url=new URL(path,globalThis.location?.href||'http://localhost/');
  const busy422=['/api/research/public-sectors','/api/research/stock-memory','/api/research/stock-observations'].includes(url.pathname);
  const eligible=(opts.method||'GET').toUpperCase()==='GET'&&opts.body==null&&!url.searchParams.has('export')&&
   (busy422||['/api/research/workspace','/api/research/manual-loop','/api/research/shortline','/api/research/evidence-workbench','/api/research/evolution'].includes(url.pathname));
  for(let i=0;;i++){
   const delay=eligible?retryAt-performance.now():0;
   if(delay>0)await wait(Math.ceil(delay),signal);
   if(signal.aborted)throw new DOMException('已离开工作区','AbortError');
   try{return await api(path,{...opts,signal})}
   catch(e){
    if(!eligible||e.body?.code!=='WORKSPACE_BUSY'||!(e.status===503||busy422&&e.status===422))throw e;
    retryAt=Math.max(retryAt,performance.now()+400*2**Math.min(i,3));
    // Shortline owns its own finite retry loop.
    if(opts.retryWorkspaceBusy===false||i>=4)throw e;
   }
  }
 };
}
