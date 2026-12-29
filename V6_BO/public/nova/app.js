import {verifyAccessReceipt,verifyLoginReceipt} from './access-receipts.mjs';
import {h,button,field,formButton,note,privateChallenge} from './ui.js';
import {createClient,getSession,saveSession,deviceId} from './client.js';
import {TIANSHU_AUTH_ENTRY,returnToTianshu} from './tianshu-session.mjs';
import {attachMobileViewport} from './mobile-viewport.mjs';

const root=document.getElementById('fayo-root'),brandMark='/nova/mark.svg';
let gateGeneration=0,gateController=null,restoreController=null,gateActionBusy=false;
let authInfo=null,role=null;
function cancelRestore(){const c=restoreController;restoreController=null;c?.abort();}
const client=createClient({
 onReplacement:()=>{logout('设备授权已更新，正在核验。',true);void restoreSession();},
 onUnauthorized:()=>logout('本次授权已失效，请重新登录。')
});
const verifyAccess=(path,options,data)=>verifyAccessReceipt(path,(options.method||'GET').toUpperCase(),options.body,data);
const api=(path,options={})=>client.api(path,options).then(data=>verifyAccess(path,options,data));

function logout(message='',preserveSession=false) {
 cancelRestore();gateActionBusy=false;
 gateController?.abort();gateGeneration++;role=null;
 authInfo=typeof authInfo?.hasPassword==='boolean'?{hasPassword:authInfo.hasPassword}:null;
 if(!preserveSession)saveSession('','');
 client.bindSession();
 showGate(message);
}
async function enter(nextRole) {
 cancelRestore();gateActionBusy=false;
 if(nextRole!=='edit'||!getSession())return logout('请验证所有者身份。');
 gateController?.abort();gateController=new AbortController();
 const turn=++gateGeneration;
 role=nextRole;
 try{
  const snapshot=await api('/api/state',{signal:gateController.signal});
  if(turn!==gateGeneration||client.changed())return;
  if(!returnToTianshu({url:new URL(TIANSHU_AUTH_ENTRY,location.origin),snapshot}))
    logout('未确认工作台身份。');
 }catch(error){
  if(turn===gateGeneration)showGate(error.message||'工作台连接失败，请重试');
 }
}
function showGate(message='') {
 cancelRestore();gateActionBusy=false;
 const turn=++gateGeneration;role=null;
 gateController?.abort();gateController=new AbortController();
 const signal=gateController.signal,active=()=>!signal.aborted&&turn===gateGeneration;
 const fp=deviceId();
 const settingUp=authInfo?.hasPassword===false;
 const password=h('input',{type:'password',name:'password',autocomplete:settingUp?'new-password':'current-password',required:true,maxlength:200});
 const setupToken=h('input',{type:'password',name:'setupToken',required:true,autocomplete:'off',maxlength:256});
 const name=h('input',{name:'device-name',autocomplete:'off',placeholder:'例如：我的手机',maxlength:80,value:'我的设备'});
 const status=note(message||(settingUp?
  '首次设置请使用安装器显示的本人初始化凭证。也可在本机 Ubuntu 中读取 ~/.tian-shu-local/run/owner-setup-token。':
  '请使用本人访问口令。新设备需要私密飞书验证或本机应急恢复。'));
 const submit=formButton(settingUp?'创建口令并进入绯曜':'进入绯曜');
 const trust=settingUp?null:h('button',{type:'submit',class:'fy-button quiet'},'信任本设备并登录');
 const code=h('input',{type:'password',inputmode:'numeric',autocomplete:'one-time-code',maxlength:6});
 const newPassword=h('input',{type:'password',autocomplete:'new-password',minlength:4,maxlength:200,required:true});
 const repeat=h('input',{type:'password',autocomplete:'new-password',minlength:4,maxlength:200,required:true});
 const deviceOtp=privateChallenge({api,purpose:'new-device',context:()=>({fp,password:password.value,authCode:code.value}),signal});
 deviceOtp.element.hidden=true;
 const resetOtp=privateChallenge({api,purpose:'reset-password',signal});
 const emergencyKey=h('input',{type:'password',autocomplete:'off',maxlength:256});
 const recoveryHelp=note('无法使用原口令及私密飞书时，可使用部署管理员在私有终端签发的一次性找回凭证。');
 const emergency=h('details',{class:'fy-details'},h('summary',{},'应急恢复'),recoveryHelp,
   field('一次性找回凭证',emergencyKey));
 emergency.addEventListener('toggle',()=>{if(!emergency.open)emergencyKey.value='';});
 let busy=false;
 const loginResult=async (result,current=active)=>{
   if(!current())return;
   const receipt=verifyLoginReceipt(result);
   // Keep the candidate out of browser storage until the server confirms its role.
   const candidate=createClient({getToken:()=>receipt.token});
   const auth=verifyAccess('/api/lock/status',{},await candidate.api('/api/lock/status',{signal}));
   if(!current())return;
   if(auth.role!==receipt.role)throw Error('身份尚未确认，请重新登录。');
   saveSession(receipt.token,auth.role);client.bindSession();
   authInfo=auth;await enter(auth.role);
 };
 const withGate=async run=>{
   if(busy||!active())return;
   cancelRestore();gateActionBusy=true;busy=true;submit.disabled=redeem.disabled=reset.disabled=true;if(trust)trust.disabled=true;
   try{await run();}
   catch(error){
     if(active()){
       if(error.body?.code==='OTP_REQUIRED'&&error.body?.purpose==='new-device'){
         deviceOtp.element.hidden=false;
         status.textContent='请完成本设备的私密飞书验证，再次提交登录。';
       }else if(error.body?.code==='OTP_CHANNEL_UNAVAILABLE'&&error.body?.purpose==='new-device'&&
                error.body?.recovery==='windows-local'&&location.protocol==='http:'&&location.hostname==='127.0.0.1'){
         // The desktop still requires its own credential. Never retry the password or request a private message.
         password.value=code.value='';
         resetOtp.clear();resetOtp.element.hidden=true;
         status.textContent='本机副本无法发送私密飞书验证码。请在本机完成应急恢复，重设本机口令并授权当前浏览器。';
         recoveryHelp.replaceChildren('请在安装时使用的 Ubuntu 账户中进入应用目录（默认为 ~/.tian-shu-local/app），在交互终端运行 ',
           h('code',{},'node scripts/issue-owner-recovery.js reset-password'),
           '。一次性凭据只填写在下方，30 分钟内有效。此操作仅恢复本机账户。');
         recovery.open=emergency.open=true;
         emergencyKey.focus();
       }else status.textContent=error.message||'请求失败';
       status.className='fy-note error';
     }
   }finally{busy=false;if(active()){gateActionBusy=false;submit.disabled=redeem.disabled=reset.disabled=false;if(trust)trust.disabled=false;}}
 };
 const form=h('form',{onSubmit:event=>{
   event.preventDefault();
   const path=settingUp?'/api/lock/setup':event.submitter===trust?'/api/lock/trust':'/api/lock/unlock';
   void withGate(async()=>{
     const grant=deviceOtp.take();
     const body={password:password.value,role:'edit',fp,name:name.value||'绯曜设备',
       ...(settingUp?{setupToken:setupToken.value}:grant?{otpToken:grant}:{})};
     status.textContent='正在验证…';
     try{
       const r=await api(path,{method:'POST',body,signal});
       if(!active())return;
       password.value=setupToken.value='';await loginResult(r);
     }catch(error){
       if(!settingUp||!active())throw error;
       // A lost setup response can follow a committed write. Never replay credentials.
       password.value=setupToken.value='';
       let latest;
       try{latest=verifyAccess('/api/lock/status',{},await api('/api/lock/status',{signal}));}
       catch{throw error;}
       if(!active())return;
       if(!latest.hasPassword)throw error;
       authInfo=latest;
       showGate('服务器已有访问口令，请重新登录以核验身份。');
     }
   });
 }},field('访问口令',password),settingUp&&field('私有初始化凭证',setupToken),field('这台设备的名称',name),submit,trust);
 const redeem=button('兑换并登录',()=>withGate(async()=>{
   if(!/^\d{6}$/.test(code.value))throw Error('请输入六位设备授权码');
   const grant=deviceOtp.take();
   const r=await api('/api/auth/redeem',{method:'POST',body:{code:code.value,name:name.value,fp,...(grant?{otpToken:grant}:{})},signal});
   if(!active())return;
   code.value='';await loginResult(r);
 }));
 const codePanel=h('details',{class:'fy-details'},h('summary',{},'使用设备授权码'),field('设备授权码',code),redeem);
 const reset=button('重设口令',()=>withGate(async()=>{
   if(!newPassword.reportValidity()||!repeat.reportValidity())return;
   if(newPassword.value!==repeat.value)throw Error('两次输入的新口令不一致。');
   const recoveryCode=emergency.open?emergencyKey.value.trim():'';
   const resetToken=recoveryCode?'':resetOtp.take();
   if(!resetToken&&!recoveryCode)throw Error(resetOtp.element.hidden?'请在应急恢复中填写一次性找回凭证。':'请先完成找回身份验证');
   emergencyKey.value='';
   const r=await api('/api/lock/reset-pwd',{method:'POST',body:{...(recoveryCode?{recoveryCode}:{resetToken}),newPassword:newPassword.value,fp,name:name.value},signal});
   if(!active())return;
   newPassword.value=repeat.value='';await loginResult(r);
 }));
 const recovery=h('details',{class:'fy-details'},h('summary',{},'找回访问口令'),resetOtp.element,emergency,field('新口令',newPassword),field('再次输入新口令',repeat),reset);
 recovery.addEventListener('toggle',()=>{if(!recovery.open){resetOtp.clear();emergencyKey.value=newPassword.value=repeat.value='';}});
 const content=h('section',{class:'fy-gate-form fy-stack'},h('img',{src:brandMark,width:56,height:56,alt:''}),h('h1',{},'绯曜 · 本人登录'),
   form,status,deviceOtp.element,codePanel,recovery);
 root.replaceChildren(h('main',{class:'fy-gate'},h('div',{class:'fy-gate-art'},h('img',{src:brandMark,width:88,height:88,alt:''}),h('strong',{},'绯曜'),h('span',{},'FAYO'),h('p',{},'看行情 · 选股票 · 跟踪复盘')),content));
}
addEventListener('online',()=>{if(!role&&getSession())void restoreSession();});
async function restoreSession(){
 if(role||gateActionBusy||restoreController)return;
 const controller=new AbortController(),generation=gateGeneration,token=getSession();
 restoreController=controller;
 const active=()=>restoreController===controller&&!controller.signal.aborted&&!gateActionBusy&&!role&&gateGeneration===generation&&getSession()===token;
 let status;
 try{
  status=await api('/api/lock/status',{signal:controller.signal});
  if(!active())return;
  authInfo=status;
 }catch(error){
  if(active())showGate(error.message);return;
 }finally{if(restoreController===controller)restoreController=null;}
 // No async gap between the successful identity check and entering. Manual
 // login, logout or a newer gate aborts the earlier automatic restoration.
 if(token&&status?.role==='edit')await enter(status.role);
 else if(token)logout('本次授权已失效，请重新登录。');
 else showGate();
}
attachMobileViewport();
void restoreSession();
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
