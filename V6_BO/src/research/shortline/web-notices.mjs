import fs from 'node:fs';
import path from 'node:path';
import delivery from '../../core/notification-delivery-view.js';
import workspace from '../../core/research-workspace-store.js';
import locks from '../../core/account-process-lock.js';
import files from '../../core/market-data-center.js';
import {settingsAt} from '../../core/shortline/settings.mjs';
import {buildReview} from '../../core/shortline/review.mjs';
import {learningSnapshot} from '../../core/shortline/learning.mjs';
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const safeDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
const dayClock=t=>new Date(t+8*3600000).toISOString().slice(0,16);
const minuteOK=t=>/^(?:1[5-9]|2[0-3]):[0-5]\d$/.test(t);
const empty=()=>({notices:[],devices:[],checkedDay:''});
const problem=message=>new Error(message);
function read(file,fallback){
  let fd;
  try{fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));}
  catch(e){if(e.code==='ENOENT')return fallback;throw e;}
  try{
    const st=fs.fstatSync(fd);
    if(!st.isFile()||st.mode&0o077||st.size>2*1024*1024)throw problem('通知档案权限或大小无效');
    return JSON.parse(fs.readFileSync(fd,'utf8'));
  }finally{fs.closeSync(fd);}
}
function write(file,data,beforeCommit){
  const raw=JSON.stringify(data);
  // Preserve older receipts. Never replace a readable archive with a file
  // that the bounded reader would refuse on the next restart.
  if(Buffer.byteLength(raw)>2*1024*1024)throw problem('通知档案达到安全上限，原件保留');
  return files.atomicWrite(file,raw,{beforeRename:beforeCommit});
}
const ledger=dir=>path.join(dir,'research-notices-v1.json');
const schedule=dir=>path.join(dir,'research-notices-schedule.json');
const guarded=(dir,f)=>locks.withAccountLock(path.join(dir,'notice-delivery'),f);
const load=dir=>read(ledger(dir),empty());
function gatewayStatus(code){
  if(code>=200&&code<300)return 'accepted';
  if(code>=400&&code<500&&code!==408)return 'rejected';
  return 'unknown';
}
// Join only to notices retained in this book and epoch. Pre-upgrade expired
// receipts can lack a channel, and gateway responses cannot attest delivery.
function attachNoticeAttempts(data,notices,epoch,now){
  if(!notices.length||(data.epoch||0)!==epoch)return;
  const visible=new Map(notices.map(n=>[n.id,n]));
  function attach(receipt,channel,since){
    if(!receipt||!Array.isArray(receipt.noticeIds)||!uuid(receipt.attemptId))return;
    const {attemptId,day,attemptedAt,recordedAt,disposition,status}=receipt;
    const local=disposition==='not-submitted'&&attemptedAt===null&&status===null;
    if(!Number.isSafeInteger(recordedAt)||recordedAt<since||recordedAt>now)return;
    if(!local&&(!Number.isSafeInteger(attemptedAt)||attemptedAt<since||attemptedAt>recordedAt))return;
    const code=disposition==='gateway-response'&&Number.isInteger(status)&&status>=100&&status<=599?status:null;
    for(const id of new Set(receipt.noticeIds)){
      const notice=visible.get(id);
      if(!notice||notice.day!==day||!Number.isSafeInteger(notice.createdAt)||notice.createdAt>(attemptedAt??recordedAt))continue;
      notice.deliveryAttempts.push({attemptId,channel,attemptedAt,recordedAt,gatewayStatus:local?'not-submitted':gatewayStatus(code),
        gatewayStatusCode:code,receiverConfirmed:false,readConfirmed:false});
    }
  }
  for(const device of data.devices){
    if(!Array.isArray(device.gatewayAttempts)||!Number.isSafeInteger(device.enabledAt))continue;
    for(const r of device.gatewayAttempts)attach(r,device.channel==='bark'?'bark':'web-push',Math.max(epoch,device.enabledAt));
  }
  if(Array.isArray(data.expiredDeviceAttempts)){
    for(const r of data.expiredDeviceAttempts)attach(r,['web-push','bark'].includes(r?.channel)?r.channel:null,epoch);
  }
  for(const notice of notices)notice.deliveryAttempts.sort((a,b)=>a.recordedAt-b.recordedAt||(a.attemptedAt??0)-(b.attemptedAt??0));
}
export function noticeView({dir,state,book}){
  if(book==='demo')return {notices:[],devices:0};
  const data=load(workspace.privateRoot(dir)),muted=settingsAt(state).mutedAlertTypes||[];
  const now=Date.now(),epoch=state?.ledgerStartAt||0;
  const deliveryEvidence=data.devices.map(d=>{
    const r=d.lastGatewayReceipt,valid=r&&safeDay(r.day)&&Number.isSafeInteger(r.attemptedAt)&&Number.isSafeInteger(r.recordedAt)&&r.attemptedAt<=r.recordedAt&&r.recordedAt<=Date.now()&&r.recordedAt>=d.enabledAt&&r.recordedAt>=(state?.ledgerStartAt||0);
    const code=valid&&Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:null;
    const localFailure=r?.disposition==='not-submitted'&&safeDay(r.day)&&Number.isSafeInteger(r.recordedAt)&&r.recordedAt<=Date.now()&&r.recordedAt>=d.enabledAt&&r.recordedAt>=(state?.ledgerStartAt||0);
    return {deviceId:uuid(d.id)?d.id:null,...(d.channel==='bark'?{channel:'bark'}:{}),day:valid||localFailure?r.day:null,attemptedAt:valid?r.attemptedAt:null,recordedAt:valid||localFailure?r.recordedAt:null,
      attemptId:(valid||localFailure)&&uuid(r.attemptId)?r.attemptId:null,
      gatewayStatus:localFailure?'not-submitted':gatewayStatus(code),
      gatewayStatusCode:code,receiverConfirmed:false,readConfirmed:false};
  });
  // Project only inbox fields. Historical rows and retired subscriptions may
  // contain private transport metadata. Never copy them into a page response.
  const notices=data.notices.filter(n=>Number.isSafeInteger(n?.createdAt)&&n.createdAt>=epoch).slice(-50).reverse().map(n=>{
    const string=v=>typeof v==='string'?v:'';
    const notice={id:string(n.id),type:string(n.type),title:string(n.title),text:string(n.text),
      day:safeDay(n.day)?n.day:null,createdAt:n.createdAt,muted:muted.includes(n.type),deliveryAttempts:[]};
    if(Object.hasOwn(n,'reviewAuthority')){
      const a=n.reviewAuthority;
      notice.reviewAuthority={allowed:a?.allowed===true,configured:typeof a?.configured==='boolean'?a.configured:null,
        revision:a?.revision===null||Number.isSafeInteger(a?.revision)?a.revision:false};
    }
    return notice;
  });
  attachNoticeAttempts(data,notices,epoch,now);
  return delivery.safeNotificationRecord({devices:0,deviceIds:[],deliveryEvidence,notices});
}
export function syncNoticeSchedule({dir,state,book}){
  if(book==='demo')return;
  const safe=workspace.privateRoot(dir,true),time=settingsAt(state).dailyReviewTime||'';
  return guarded(safe,()=>{
    const previous=read(schedule(safe),{});
    if(previous.time===time)return;
    write(schedule(safe),{time,checkedDay:'',retryAt:0});
  });
}
export function hasDueWebNotices({dir,day,now=Date.now()}){
  if(!Number.isFinite(now)||dayClock(now).slice(0,10)!==day)return false;
  const s=read(schedule(workspace.privateRoot(dir)),null);
  if(!s||!minuteOK(s.time)||dayClock(now).slice(11)<s.time)return false;
  return s.checkedDay!==day;
}
function makeNotices(state,day,now){
  const review=buildReview(state,{date:day,period:'day',depth:'brief',quality:'all',set:'research'});
  const daily={id:'review/'+day,type:'review',day,createdAt:now,title:day+' 收盘复盘',text:review.text.slice(0,1400)};
  const alerts=learningSnapshot(state,{asOf:now}).alerts.slice(0,12).map(a=>({id:a.id,type:'risk',day,createdAt:now,
    title:'因子失效预警',text:a.message+'。'+a.periods.map(p=>p.period+' '+p.n+' 笔，胜率 '+p.winRate+'%，盈亏比 '+p.payoff).join('；')}));
  return delivery.safeNotificationRecord([daily,...alerts]);
}
// A worker creates durable inbox items only. The primary scheduler hands
// newly reserved messages to the existing private Feishu queue exactly once.
export async function tickWebNotices({dir,book,state,day,tradingDay,primary,now=Date.now(),isPrimary=()=>primary,isCurrent=()=>true,
  isReviewAllowed=()=>true,reviewConfigured=false,reviewRevision=null}){
  const idle={generated:0,sent:0};
  if(primary!==true||tradingDay!==true||!isPrimary()||!isCurrent()||book==='demo'||state.scope==='demo'||!Number.isFinite(now)||day!==dayClock(now).slice(0,10))return idle;
  const s=settingsAt(state,now),time=s.dailyReviewTime,muted=s.mutedAlertTypes||[];
  if(!minuteOK(time)||dayClock(now).slice(11)<time)return idle;
  let reviewRevoked=false;
  const reviewAuthority=()=>{
    if(!reviewRevoked)try{
      const allowed=isReviewAllowed();
      if(allowed&&typeof allowed.then==='function')Promise.resolve(allowed).catch(()=>{});
      if(allowed!==true||typeof reviewConfigured!=='boolean'||reviewConfigured&&(!Number.isSafeInteger(reviewRevision)||reviewRevision<0))reviewRevoked=true;
    }catch{reviewRevoked=true;}
    return {allowed:!reviewRevoked,configured:reviewConfigured,revision:reviewConfigured?reviewRevision:null};
  };
  const safe=workspace.privateRoot(dir,true);
  return guarded(safe,()=>{
    if(!isPrimary()||!isCurrent())return idle;
    const data=load(safe),epoch=state.ledgerStartAt||0;
    const alreadyChecked=data.checkedDay===day && (data.epoch||0)===epoch;
    const fresh=alreadyChecked?[]:makeNotices(state,day,now).filter(n=>
      !data.notices.some(p=>p.createdAt>=epoch && p.id===n.id));
    const captured=reviewAuthority();
    for(const n of fresh)if(n.type==='review')n.reviewAuthority={...captured};
    if(!isPrimary()||!isCurrent())return idle;
    if(!alreadyChecked){
      // Never promote an earlier pending device job or erase a historical
      // receipt. The existing epoch cut-off controls the visible inbox.
      data.epoch=epoch;data.checkedDay=day;data.notices.push(...fresh);
      write(ledger(safe),data);
    }
    write(schedule(safe),{time,checkedDay:day,retryAt:0});
    const messages=fresh.filter(n=>!muted.includes(n.type)&&(n.type==='risk'||reviewAuthority().allowed))
      .map(({type,title,text})=>({type,title,text}));
    return {generated:fresh.length,sent:0,...(messages.length?{messages}:{})};
  });
}
