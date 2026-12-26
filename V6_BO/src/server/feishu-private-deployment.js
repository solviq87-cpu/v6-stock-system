'use strict';
const path=require('node:path');
const crypto=require('node:crypto');
const {userSettingsFile}=require('./settings-paths');
const {openUserConfigStore}=require('./user-config-store');
const {readPersistedPrincipalIdentity}=require('./access-settings');
const {ownerRoute}=require('./feishu-settings');

// Local reports have no independent recipient. Verify the existing primary
// settings volume, owner and destination before admission and again before I/O.
function deploymentTransport(env,fetchImpl){
 const denied=()=>{throw Error('私密通道或本人绑定未核验，未发送');};
 if(env.V6_REQUIRE_EXISTING_USER_SETTINGS!=='1' || typeof fetchImpl!=='function')denied();
 const root=path.resolve(__dirname,'../..');
 const file=userSettingsFile(root,'config.json',env);
 const accessFile=userSettingsFile(root,'access.json',env);
 const store=openUserConfigStore(file,file);
 const access={identity:readPersistedPrincipalIdentity(accessFile)};
 const read=()=>{
   if(env.V6_REQUIRE_EXISTING_USER_SETTINGS!=='1' || userSettingsFile(root,'access.json',env)!==accessFile)denied();
   return ownerRoute({access,accessFile,store,env});
 };
 const route=read();
 if(!route || store.initial.pushRole!=='primary')denied();
 const {id,secret,revision}=route.channel;
 const webhookUrl=new URL('/open-apis/bot/v2/hook/'+id,'https://open.feishu.cn').href;
 let started=false;
 return {webhookUrl,revision,configRevision:route.configRevision,fetchImpl(url,options){
   if(started)denied();
   started=true;
   const current=read();
   if(url!==webhookUrl || !current || current.configRevision!==route.configRevision ||
      current.channel.id!==id || current.channel.revision!==revision || current.channel.secret!==secret)denied();
   if(secret){
     const timestamp=String(Math.floor(Date.now()/1000));
     const sign=crypto.createHmac('sha256',timestamp+'\n'+secret).update('').digest('base64');
     options={...options,body:JSON.stringify({...JSON.parse(options.body),timestamp,sign})};
   }
   return fetchImpl(url,{...options,redirect:'error'});
 }};
}
const {withAccountLock}=require('../core/account-process-lock');
const {classifyFeishuReceipt}=require('../core/feishu-receipt');
const {createPushLogArchive}=require('./pushlog-original-archive');
const {createFeishuArchiveAdmission,archivedDailyReportHold}=require('./feishu-archive-admission');
const dayOf=at=>new Date(at+28800000).toISOString().slice(0,10);
const title='持仓与模拟盘·每日自检';

// Keep the original once-per-day script, but use the same private archive and
// one-attempt reservation as the server. The report itself remains local.
async function sendDailySelfCheck({root,anyBad,needRepair,holdOk,now=Date.now()},env=process.env,fetchImpl=globalThis.fetch){
 if(![anyBad,needRepair,holdOk].every(value=>typeof value==='boolean') ||
    !Number.isSafeInteger(now)||now<=0||now>Date.now()||dayOf(now)!==dayOf(Date.now()))return 'blocked';
 let transport,admission,text;
 try{
   transport=deploymentTransport(env,fetchImpl);
   const day=dayOf(now);
   text=[title,day,'模拟盘三方对账：'+(anyBad?'不一致':'一致'),
     '持仓修复核对：'+(needRepair?'待处理':'暂不需要'),'持仓两端：'+(holdOk?'一致':'待核对')].join('\n');
   const archive=createPushLogArchive(path.join(root,'durable','pushlog-original-audit.json'));
   const status=withAccountLock(path.join(env.V6_USER_SETTINGS_DIR,'private-selfcheck'),()=>{
     if(archivedDailyReportHold(archive,{day,dayOf,matches:value=>value===title,isOutRecord:()=>false}))return 'duplicate';
     admission=createFeishuArchiveAdmission({capture:archive.capture,text,binding:{capturedAt:now,
       recipientClass:'private',channelRevision:transport.revision,authorityRevision:transport.configRevision}});
     const hooks=admission.wrapOptions({beforeSend:()=>dayOf(Date.now())===day});
     return hooks.onQueued()===true && hooks.beforeSend()===true && admission.transportStarting()?'reserved':'blocked';
   });
   if(status!=='reserved')return status;
 }catch{return 'blocked';}
 let result={ok:false,status:'unknown',msg:'送达结果未知'};
 try{
   const res=await transport.fetchImpl(transport.webhookUrl,{method:'POST',signal:AbortSignal.timeout(8000),
     headers:{'content-type':'application/json'},body:JSON.stringify({msg_type:'text',content:{text}})});
   let payload=null;
   try{payload=await res.json();}catch{}
   result=classifyFeishuReceipt(res.status,payload);
 }catch{}
 try{
   const saved=admission.attemptResult(result.ok,result.msg);
   const settled=admission.settle(saved.ok,saved.msg);
   if(settled.ok!==result.ok || settled.msg!==result.msg)return 'unknown';
   return result.status;
 }catch{return 'unknown';}
}

module.exports={deploymentTransport,sendDailySelfCheck};
