import {validateLayout} from './workbench-layout.mjs';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// The server owns permissions, CAS and durability. The client never retries a
// write, hides a conflicting layout, or claims unsupported local storage synced.
export function createWorkbenchSync({api,role,signal,getLayout,applyLayout,markSaved,hasDraft=()=>false,onChange=()=>{},onError=()=>{}}){
 let state={status:'loading',revision:null,supported:false,writable:false,remote:null},readTurn=0,readJob=null,writing=false,initialized=false,conflict=false;
 const live=()=>!signal?.aborted&&role()==='edit';
 const publish=patch=>{state={...state,...patch};try{onChange({...state,remote:state.remote?structuredClone(state.remote):null});}catch(error){try{onError(error);}catch{/* rendering cannot change a persistence receipt */}}};
 function accept(reply,{apply=false,initial=false}={}){
  if(reply?.ok!==true||!Number.isSafeInteger(reply.revision)||reply.revision<0||typeof reply.writable!=='boolean')throw Error('布局配置版本或写入权限待核验');
  if(state.revision!==null&&reply.revision<state.revision)throw Error('云端布局版本回退，未覆盖当前布局');
  if(!Object.hasOwn(reply,'workbenchLayout')){publish({status:'unsupported',revision:reply.revision,supported:false,writable:false,remote:null,error:null});initialized=true;return false;}
  const remote=reply.workbenchLayout===null?null:validateLayout(reply.workbenchLayout);
  if(reply.workbenchLayout!==null&&!remote)throw Error('云端布局格式无法核对，未覆盖当前布局');
  if(state.supported&&reply.revision===state.revision&&!same(remote,state.remote))throw Error('同一配置版本返回不同布局，当前布局仍保留');
  const changed=initialized&&!same(state.remote,remote),local=validateLayout(getLayout());
  if(apply){if(remote)applyLayout(remote);else if(hasDraft())throw Error('云端尚无布局，当前草稿仍保留');conflict=false;}
  else if((initial||changed)&&!hasDraft()&&remote){applyLayout(remote);conflict=false;}
  else if((changed||initial&&hasDraft())&&remote&&!same(local,remote))conflict=true;
  if(remote&&same(getLayout(),remote)){markSaved(remote);conflict=false;}
  initialized=true;publish({revision:reply.revision,supported:true,writable:reply.writable,remote,error:null,
   status:conflict?'conflict':remote&&same(getLayout(),remote)?'synced':remote?'draft':'unconfigured'});return true;
 }
 async function read({apply=false,initial=false,force=false}={}){
  if(!live()){publish({status:'readonly',writable:false});return false;}
  if(writing)return false;
  if(readJob&&!force&&!apply)return readJob;
  const id=++readTurn;
  const job=Promise.resolve().then(async()=>{try{
   const reply=await api('/api/config',{signal});if(!live()||id!==readTurn)return false;
   return accept(reply,{apply,initial});
  }catch(error){if(live()&&id===readTurn)publish({status:'error',writable:false,error:error.message});return false;}
  finally{if(readJob===job)readJob=null;}});readJob=job;return job;
 }
 async function save(){
  if(!live()||writing||!state.supported||!state.writable||state.revision===null||conflict)return false;
  const layout=validateLayout(getLayout());if(!layout)return false;
  const expected=state.revision;writing=true;readTurn++;publish({status:'saving'});
  try{
   const receipt=await api('/api/config',{method:'POST',body:{workbenchLayout:layout,expectedRevision:expected},signal});
   if(!live())return false;
   if(receipt?.ok!==true||typeof receipt.writable!=='boolean'||receipt.revision!==expected+1||!same(validateLayout(receipt.workbenchLayout),layout))throw Error('保存回执不完整，当前修改仍保留');
   // Explicit post-write readback is independent of every earlier GET.
   const reply=await api('/api/config',{signal});if(!live())return false;
   if(reply?.ok!==true||typeof reply.writable!=='boolean'||reply.revision!==receipt.revision||!same(validateLayout(reply.workbenchLayout),layout))throw Error('保存后的云端布局已变化或未确认，当前修改仍保留');
   conflict=false;state={...state,remote:layout,revision:reply.revision,supported:true,writable:reply.writable===true};
   const clean=same(getLayout(),layout);if(clean)markSaved(layout);
   publish({status:clean?'synced':'draft',error:null});return true;
  }catch(error){
   if(live()){conflict=true;publish({status:'conflict',error:error.message||'保存结果未确认，未自动重试'});}
   return false;
  }finally{writing=false;}
 }
 signal?.addEventListener('abort',()=>{readTurn++;readJob=null;writing=false;state={status:'readonly',revision:null,supported:false,writable:false,remote:null};},{once:true});
 return {read,save,get state(){return {...state,remote:state.remote?structuredClone(state.remote):null};}};
}
