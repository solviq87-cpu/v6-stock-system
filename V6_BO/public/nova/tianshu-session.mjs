import {readableSection} from './access-state.mjs';
import {ApiError,createClient,createNetworkStream,createStateRefreshQueue,deviceId,followStateStream,getSession,saveSession} from './client.js';

export const TIANSHU_AUTH_ENTRY='/nova/index.html?fayoReturn=tianshu';
export const TIANSHU_LIVE_ENTRY='/nova/tianshu.html?live=1';

function deniedOwner(value){
 return value?.authenticated===false||value?.sessionRole!=null&&value.sessionRole!=='edit'||
   ['readOnly','denied','locked','hidden','needPassword','needAuth','invalid'].some(k=>value?.[k]===true);
}
function ownerReceipt(value){
 return readableSection(value)&&value.sessionRole==='edit'&&value.authenticated===true&&
   ['readOnly','needAuth','invalid'].every(k=>!Object.hasOwn(value,k)||value[k]===false);
}

// Keep the original same-origin token, revocation and in-flight identity guards.
export function createTianshuSession({onExpired, ...options}={}){
 let client,retired=false,changes=null,ownerReadAt=-Infinity;
 const expire=()=>{
  if(retired)return;
  retired=true;
  changes?.abort();
  client?.invalidate();
  saveSession('','');
  if(onExpired){onExpired();return;}
  // Remove private DOM before leaving; authentication uses the existing shell.
  if(typeof document!=='undefined'&&document.body)document.body.textContent='登录状态已结束，正在打开安全验证…';
  location.replace(TIANSHU_AUTH_ENTRY);
 };
 const retire=()=>{
  if(retired)return;
  retired=true;
  changes?.abort();
  client.invalidate();
  // Preserve the new session. Require a fresh bootstrap, without replaying
  // a pending write or looping reloads on conflicting authority snapshots.
  if(typeof document!=='undefined'&&document.body){
   document.body.textContent='当前权限已变化，请重新读取。';
   const retry=document.createElement('button');
   retry.type='button';retry.textContent='重新读取';
   retry.onclick=()=>location.reload();
   document.body.append(retry);
  }
 };
 client=createClient({onReplacement:retire,...options,onUnauthorized:expire});
 // Refreshes may return an authoritative role even when price evidence
 // cannot be accepted. Retire the entire old view before any projection.
 async function api(path,options){
  if(retired)throw new DOMException('原会话已结束','AbortError');
  const url=new URL(path,location.origin),route=url.pathname;
  const digest=route==='/api/mobile-digest',authority=route==='/api/state'||digest;
  let result;
  try{result=await client.api(path,options);}
  catch(error){
   // The client rejects HTTP errors and ok:false before normal projection.
   // A failed connection or a refusal of a single feature is not a logout.
   if(!retired&&!client.changed()&&authority&&error instanceof ApiError&&
      (error.status===403||error.status===200)&&deniedOwner(error.body))expire();
   throw error;
  }
  if(retired||client.changed())throw new DOMException('原会话已结束','AbortError');
  // The dated close endpoint has no authenticated field. It must never
  // authorize a regular digest or promote its data to a live observation.
  const dated=digest&&url.searchParams.get('scope')==='close'&&
    result?.source==='dated-close-digest'&&result.historicalOnly===true&&
    result.sessionRole==='edit'&&readableSection(result)&&!deniedOwner(result);
  if(authority&&!dated&&!ownerReceipt(result)||
     route==='/api/lock/status'&&(!readableSection(result)||result.role!=='edit'||result.local!==false||result.hasPassword!==true)){
   if(!digest||deniedOwner(result))expire();
   throw new DOMException('所有者身份未确认','AbortError');
  }
  if(authority&&!dated&&ownerReceipt(result))ownerReadAt=performance.now();
  return result;
 }
 // Use the same authenticated transport, duplicate gate and read queue as
 // Nova. A frame can request a read, never supply quotes or permission.
 function observeMarket({read,visible,preview,readPersonal}){
  changes?.abort();
  if(retired||client.changed())return;
  const owner=changes=new AbortController(),signal=owner.signal;
  const active=()=>!retired&&!signal.aborted&&!client.changed()&&visible();
  const queue=createStateRefreshQueue({signal,visible:active,interval:250,
   read:()=>active()?read():false});
  const reload=()=>queue.request({invalidate:true,showSuccess:false}).catch(()=>{});
  createNetworkStream({signal,localReady:()=>performance.now()-ownerReadAt<15000,
   run:streamSignal=>followStateStream({
   signal:streamSignal,
   open:async pending=>{
    const token=getSession();
    if(retired||client.changed(token)||!token)throw new DOMException('身份已更新','AbortError');
    if(!/^[A-Za-z0-9._~-]{8,256}$/.test(token)){expire();throw new DOMException('授权需重读','AbortError');}
    const query=new URLSearchParams({dev:deviceId(),dname:'绯曜设备'});
    const response=await fetch('/api/stream?'+query,{signal:pending,credentials:'same-origin',cache:'no-store',
     headers:{Accept:'text/event-stream',Authorization:'Bearer '+token,'X-QD-Token':token}});
    if(!pending.aborted&&!retired&&!client.changed()&&response.status===401)expire();
    return response;
   },
   invalidate:(type,partial)=>{
    if(streamSignal.aborted||!active())return;
    if(type==='watch'){readPersonal?.(type);return;}
    if(partial&&type==='market'&&preview?.()===true)return;
    if(['market','close-snapshot','auction','resync','disconnect'].includes(type))void reload();
   }
  })});
  return ()=>owner.abort();
 }
 return {api,end:expire,observeMarket,active:()=>!retired&&!client.changed()};
}

// Only the original shell's accepted authority snapshot can complete this handoff.
export function returnToTianshu({url,snapshot,replace=path=>location.replace(path)}){
 const entry=new URL(url);
 if(entry.pathname!=='/nova/index.html'||entry.searchParams.get('fayoReturn')!=='tianshu'||
    !ownerReceipt(snapshot))return false;
 replace(TIANSHU_LIVE_ENTRY);
 return true;
}
