import {createClient,saveSession} from './client.js';

export const TIANSHU_AUTH_ENTRY='/nova/index.html?fayoReturn=tianshu';
export const TIANSHU_LIVE_ENTRY='/nova/tianshu.html?live=1';

// Keep the original same-origin token, revocation and in-flight identity guards.
export function createTianshuSession({onExpired, ...options}={}){
 let client,role,retired=false;
 const expire=()=>{
  retired=true;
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
  const result=await client.api(path,options);
  if(retired)throw new DOMException('原会话已结束','AbortError');
  const route=new URL(path,location.origin).pathname;
  const next=route==='/api/state'?result?.sessionRole:route==='/api/lock/status'?result?.role:null;
  if(next==='edit'||next==='view'){
   if(role&&role!==next){
    retire();
    throw new DOMException('当前权限已变化','AbortError');
   }
   role=next;
  }
  return result;
 }
 return {api,end:expire};
}

// Only the original shell's accepted authority snapshot can complete this handoff.
export function returnToTianshu({url,snapshot,replace=path=>location.replace(path)}){
 const entry=new URL(url);
 if(entry.pathname!=='/nova/index.html'||entry.searchParams.get('fayoReturn')!=='tianshu'||
    !['edit','view'].includes(snapshot?.sessionRole))return false;
 replace(TIANSHU_LIVE_ENTRY);
 return true;
}
