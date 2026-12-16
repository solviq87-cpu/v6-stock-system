import {createClient,saveSession} from './client.js';

export const TIANSHU_AUTH_ENTRY='/nova/index.html?fayoReturn=tianshu';
export const TIANSHU_LIVE_ENTRY='/nova/tianshu.html?live=1';

// Keep the original same-origin token, revocation and in-flight identity guards.
export function createTianshuSession({onExpired, ...options}={}){
 let client;
 const expire=()=>{
  client?.invalidate();
  saveSession('','');
  if(onExpired){onExpired();return;}
  // Remove private DOM before leaving; authentication uses the existing shell.
  if(typeof document!=='undefined'&&document.body)document.body.textContent='登录状态已结束，正在打开安全验证…';
  location.replace(TIANSHU_AUTH_ENTRY);
 };
 client=createClient({...options,onUnauthorized:expire});
 return {api:client.api,end:expire};
}

// Only the original shell's accepted authority snapshot can complete this handoff.
export function returnToTianshu({url,snapshot,replace=path=>location.replace(path)}){
 const entry=new URL(url);
 if(entry.pathname!=='/nova/index.html'||entry.searchParams.get('fayoReturn')!=='tianshu'||
    !['edit','view'].includes(snapshot?.sessionRole))return false;
 replace(TIANSHU_LIVE_ENTRY);
 return true;
}
