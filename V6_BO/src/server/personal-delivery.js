'use strict';
// Offline consumer only. No URL, access token, recipient or transport is
// accepted from HTTP or from the scan. Production supplies no simulator.
const path=require('node:path');
const {directory}=require('../selection/directory');
const {reviewPacket,adverse}=require('../selection/admission');
const {QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-evidence');
const {reviewLive}=require('../selection/admission-live');
const {reviewPushContent}=require('../core/push-rules/content-safety');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {createHash}=require('node:crypto');
const {createQueue}=require('../../feishuq');
const {withAccountLock}=require('../core/account-process-lock');
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {writePrivateSettings}=require('./settings-paths');
const {createFeishuArchiveAdmission,readArchivedFeishuAdmission}=require('./feishu-archive-admission');
const {createStockProducerGuard}=require('./assistant-stock-producer');
const {verifyPrivateChannelOwnerBinding}=require('./assistant-principal-identity');
const {noticeAuthorityVersion}=require('../core/notice-authority');
const {classifyFeishuReceipt}=require('../core/feishu-receipt');
const {reviewRecommendationEvidence,readDailyPublication}=require('../core/recommendation-evidence-review');
const {conflictsWithObservation}=require('./personal-risk');
const {security,closeAt}=require('./personal-daily-store');
const {tradeDay}=require('../core/learning-outcome-integrity');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const instant=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const result=(status,more={})=>({status,offline:true,receiverConfirmed:false,ownerReceivedAt:null,...more});
const kind='dated-stock-observation';
const limits={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:8*1024*1024};

const allowedPools=new Set([...directory.map(d=>d.id),'plan']);
const preferencesError=code=>Object.assign(Error('通知偏好无效或已变更'),{code});
function preferences(input){
 const {paused,pausedPools,revision}=input??{};
 if(typeof paused!=='boolean'||!Number.isSafeInteger(revision)||revision<0||
  !Array.isArray(pausedPools)||pausedPools.length>allowedPools.size||
  pausedPools.some(id=>!allowedPools.has(id))||new Set(pausedPools).size!==pausedPools.length||
  Object.keys(input).some(k=>!['paused','pausedPools','revision'].includes(k)))throw preferencesError('INVALID');
 return {paused,pausedPools:[...pausedPools].sort(),revision};
}
function readPreferences(file){
 try{
  const raw=readBoundedJson(file,{...limits,maxBytes:4096});
  const value=preferences(raw.value);
  if(raw.version!==1||raw.sha256!==digest(value)||value.revision===0)throw preferencesError('INVALID');
  return value;
 }catch(error){
  if(error.code!=='ENOENT')throw error;
  return {paused:false,pausedPools:[],revision:0};
 }
}
function savePreferences(file,input,authorized=()=>true){
 const value=preferences(input);
 const verify=()=>{if(authorized()!==true)throw preferencesError('REVOKED');};
 return withAccountLock(file,()=>{
  verify();
  if(readPreferences(file).revision!==value.revision)throw preferencesError('CONFLICT');
  if(!Number.isSafeInteger(++value.revision))throw preferencesError('INVALID');
  writePrivateSettings(file,JSON.stringify({version:1,value,sha256:digest(value)}),{beforeRename:verify});
  return value;
 },{oldLockRecovery:false});
}
function paused(prefs,id,ids,pools){
 const blocked=new Set(prefs.pausedPools);
 return prefs.paused||blocked.has(id)||pools?.some(p=>blocked.has(p.id)&&
  p.items.some(r=>ids.includes(r.signalId)));
}
function readEvents(file){
 try{
  const saved=readBoundedJson(file,limits);
  if(saved.version!==1||!Array.isArray(saved.events)||saved.sha256!==digest(saved.events))
   throw Error('私密通知记录校验失败');
  return saved.events;
 }catch(error){if(error.code!=='ENOENT')throw error;return [];}
}
function readDeliveryHistory(file){
 return readEvents(file).slice(-50).reverse().map(e=>{
  const status=readArchivedFeishuAdmission(e.records,e.id);
  const {day,poolId='steady',completedAt,queuedAt,requestStartedAt,gatewayReceiptAt}=e;
  if(!status.ok||!allowedPools.has(poolId)||e.offline!==true||!tradeDay(day)||!instant(completedAt)||
    !instant(queuedAt)||[requestStartedAt,gatewayReceiptAt].some(t=>t!=null&&!instant(t))||
    !e.signals?.length||e.signals.some(s=>typeof s.code!=='string'||typeof s.signalId!=='string'||!/^\d{6}$/.test(s.code)||!/^[a-f0-9]{64}$/.test(s.signalId))||
    e.records.some(r=>r.extra.deliveryReservation.recipientClass!=='private'))throw Error('私密回执无效');
  return {day,poolId,status:status.incomplete?'unknown':requestStartedAt==null?'blocked':status.status,
   offline:true,completedAt,queuedAt,requestStartedAt,gatewayReceiptAt,ownerReceivedAt:null,
   signals:e.signals.map(({code,signalId})=>({code,signalId}))};
 });
}

// Each phase must become durable before advancing the original FSQ job.
// An incomplete reservation is held across crashes. Only a proven veto
// before transport can release this day's module slot.
function persist(file,entry,record,onDuplicate){
 return withAccountLock(file,()=>{
  const events=readEvents(file);
  const meta=record.extra.deliveryReservation;
  if(meta.phase==='queued'){
   for(const prior of events){
    const state=readArchivedFeishuAdmission(prior.records,prior.id);
    if(!state.ok)return false;
    if(!state.incomplete&&state.status==='rejected'&&state.gatewayStatus===null&&prior.requestStartedAt==null)continue;
    const sameDay=prior.day===entry.day,samePool=(prior.poolId??'steady')===entry.poolId;
    const elapsed=meta.at-prior.queuedAt;
    const clash=prior.signals.some(s=>entry.signals.some(t=>s.signalId===t.signalId||
     sameDay&&s.code===t.code&&(state.incomplete||state.status==='unknown'||elapsed<60*60000||
      samePool&&(entry.poolId==='wash'||entry.poolId==='pre'&&elapsed<120*60000))));
    if(clash||sameDay&&samePool&&(entry.live!==true||entry.poolId==='auction'||entry.poolId==='buzhang'&&elapsed<30*60000)){
     onDuplicate();return false;
    }
   }
   entry.id=meta.eventId;
   entry.queuedAt=meta.at;
   events.push(entry);
  }else{
   const index=events.findIndex(e=>e.id===entry.id);
   if(index<0||digest(events[index].records)!==digest(entry.records))return false;
   events[index]=entry;
  }
  entry.records.push(record);
  if(!readArchivedFeishuAdmission(entry.records,entry.id).ok)return false;
  const text=JSON.stringify({version:1,events,sha256:digest(events)});
  if(Buffer.byteLength(text)>limits.maxBytes)return false;
  writePrivateSettings(file,text);
  return true;
 },{oldLockRecovery:false});
}

function steadyBatch({day,completedAt,steadyUp:scan,pools},now){
 if(!tradeDay(day)||scan?.day!==day||scan.status!=='complete'||scan.modelReady!==true||scan.unjudged!==0||
    !Number.isSafeInteger(scan.count)||scan.count<1||!Array.isArray(scan.items)||scan.items.length!==Math.min(scan.count,12)||
    !instant(completedAt)||aShareCalendarDate(completedAt)!==day)return null;
 const rows=scan.items.slice(0,6);
 const labels=a=>Array.isArray(a)&&a.length>0&&a.every(s=>typeof s==='string'&&s.trim());
 const all=scan.items;
 const slate={daily:all,dailyBasis:{...scan,publication:{tradeDate:day,scannedAt:completedAt}}};
 if(new Set(all.map(r=>r.signalId)).size!==all.length||new Set(all.map(r=>r.code)).size!==all.length||all.some(r=>
  r.type!==kind||r.day!==day||!r.strategyVersion||r.canRecommend!==false||r.canNotify!==false||conflictsWithObservation(r)||
  adverse(r)||adverse(r.researchEvidence)||!Number.isFinite(r.price)||r.price<=0||
  typeof r.signalId!=='string'||!/^[a-f0-9]{64}$/.test(r.signalId)||typeof r.name!=='string'||security(r.code)?.name!==r.name||
  !instant(r.sourceAt)||r.sourceAt<closeAt(day)||!instant(r.receivedAt)||r.sourceAt>r.receivedAt||r.receivedAt>completedAt||
  r.researchEvidence?.tradeDate!==day||r.researchEvidence.code!==r.code||r.researchEvidence.receivedAt!==r.receivedAt||
  ![r.reasons,r.risks,r.invalidation].every(labels)))return null;
 if(now<closeAt(day)+50*60000||!readDailyPublication(slate,'daily',now).ok||
    !all.every(row=>reviewRecommendationEvidence(row,{now,purpose:'dated-observation'}).canObserve))return null;
 if(pools){
  const shown=pools.find(p=>p.id==='steady');
  if(shown?.status!=='complete'||shown.day!==day||shown.items.length!==all.length||
    shown.items.some((r,i)=>r.signalId!==all[i].signalId||r.code!==all[i].code||r.newsStatus!=='available'))return null;
 }
 return {id:'steady',module:'steadyup',title:'连续收涨',kind,rows};
}
const beijing=t=>new Date(t+28800000).toISOString().slice(11,19);
function message({title,rows,live},day,completedAt){
 return title+' · '+day+(live?' 盘中信号观察':' 收盘观察')+'（非即时推荐）\n生成于北京时间 '+
  beijing(completedAt)+'\n'+rows.map(r=>
   (r.highRisk?'高风险接力 · ':'')+r.name+' '+r.code+(live?' · 入选价 ':' · 收盘 ')+r.price+' 元\n'+
   r.reasons.join('，')+'\n风险 · '+r.risks.join('，')+'\n失效 · '+r.invalidation.join('，')+
   (instant(r.selectedAt)?'\n信号时间 · '+beijing(r.selectedAt):'')+
   (r.sourceAt==null?'\n源端报价时刻缺失，仅有日期凭证':'')).join('\n');
}
function createPersonalDelivery({file,scheduler,authority,review,reserve,transport,clock=Date.now}={}){
 async function consume(publication){
  try{
   if(publication?.kind!=='provider'||adverse(publication))
    return result('blocked',{reason:'observation-only'});
   const original=digest(publication),copy=structuredClone(publication);
   if(!instant(copy.completedAt)||!tradeDay(copy.day)||aShareCalendarDate(copy.completedAt)!==copy.day)
    return result('blocked',{reason:'unconfirmed'});
   const outcomes=[];
   if(copy.steadyUp)outcomes.push(await dispatch(copy,now=>steadyBatch(copy,now),publication,original));
   for(const packet of copy.admission??[]){
    outcomes.push(await dispatch(copy,now=>reviewPacket(copy,packet,now),publication,original));
   }
   if(!outcomes.length)return result('blocked',{reason:'observation-only'});
   if(outcomes.length===1)return outcomes[0];
   const status=['unknown','accepted','rejected','duplicate','blocked'].find(s=>outcomes.some(o=>o.status===s));
   return result(status,{outcomes});
  }catch{return result('blocked',{reason:'unavailable'});}
 }
 async function dispatch({day,completedAt,pools},prepare,publication,original){
  try{
   const batch=prepare(clock());
   if(!batch)return result('blocked',{reason:'invalid-evidence'});
   if(!file||!scheduler?.schedule||!authority||!review||!reserve||
     transport?.offline!==true||typeof transport.simulate!=='function')return result('blocked',{reason:'unavailable'});
   const {id:poolId,rows,module,kind:purpose}=batch;
   const live=batch.live===true,signalIds=rows.map(r=>r.signalId),codes=rows.map(r=>r.code);
   const text=message(batch,day,completedAt);
   // Original extractStockCodes, also applied to reasons and risk notes.
   const bodyCodes=text.match(/(?<![A-Za-z0-9])[03689]\d{5}(?![A-Za-z0-9])/g)??[];
   if(bodyCodes.some(code=>!codes.includes(code))||codes.some(code=>!bodyCodes.includes(code))||
     !reviewPushContent(text,{privateChannel:true,sensitiveKind:'private'}).ok)return result('blocked',{reason:'content'});
   const preferenceFile=path.join(path.dirname(file),'personal-push-preferences.json');
   let expected,settings,guard,held,duplicate=false,finished=false,deadline=closeAt(day)+9*3600000;
   const entry={day,poolId,live,kind:purpose,offline:true,completedAt,signals:rows.map(({signalId,code,sourceAt,receivedAt,selectedAt})=>({signalId,code,sourceAt,receivedAt,selectedAt})),
    ownerReceivedAt:null,requestStartedAt:null,gatewayReceiptAt:null,records:[]};
   function check(){
    const now=clock();
    if(!instant(now)||now<(entry.recheckedAt??completedAt)||now>=deadline||
       transport.offline!==true||digest(publication)!==original)return false;
    const preferences=readPreferences(preferenceFile);
    if(paused(preferences,poolId,signalIds,pools)||digest(prepare(now))!==digest(batch))return false;
    const a=authority({now,eventAt:completedAt,poolId,module,live,kind:purpose}),route=a?.route;
    if(a?.primary!==true||a.modelReady!==true||a.quiet!==false||!Number.isSafeInteger(route?.configRevision)||
       route.configRevision<0||!verifyPrivateChannelOwnerBinding(route.binding,route.identity,{
        channelId:route.channel?.id,channelRevision:route.channel?.revision,now,eventAt:completedAt}).ok)return false;
    const version=digest([preferences,route.binding,route.configRevision,route.channel.secret,noticeAuthorityVersion()]);
    if(expected&&expected!==version)return false;
    expected=version;settings=a;
    for(const row of rows){
     const v=review(structuredClone(row),now,{poolId,module,live,kind:purpose}),news=v?.news;
     if(v?.signalId!==row.signalId||v.current!==true||v.riskPassed!==true||!instant(v.expiresAt)||v.expiresAt<=now||
        news?.code!==row.code||news.status!=='available'||news.canRecommend!==true||news.checkedAt!==now||
        !Array.isArray(news.matches)||news.matches.length||news.coverageStatus!=null&&news.coverageStatus!=='available'||
        marketEvidenceAdverse(v)||marketEvidenceAdverse(news)||v.riskWarning||v.riskBlocked||
        ['context-review-required','limited','unavailable'].includes(news.issuerDisclosureReview?.status)||
        live&&!reviewLive(poolId,row,v,now))return false;
     deadline=Math.min(deadline,v.expiresAt,row.researchEvidence?.validUntil??Infinity,row.validUntil??Infinity,
      live?row.quoteAt+QUOTE_NOTIFY_MAX_AGE_MS+1:Infinity);
    }
    guard??=createStockProducerGuard({delivery:{ok:true,kind:purpose,canRecommend:false,newsRows:rows},text,bodyCodes:codes,
      readConfiguration:()=>settings.configuration,readWatchlist:()=>settings.watchlist,personalAllowed:()=>true});
    if(guard?.beforeSend()?.ok!==true)return false;
    entry.riskReviewedAt??=now;
    entry.recheckedAt=now;
    return true;
   }
   if(!check())return result('blocked',{reason:'review'});
   const {channel,configRevision}=settings.route;
   const archive=createFeishuArchiveAdmission({text,clock,
    binding:{recipientClass:'private',capturedAt:entry.riskReviewedAt,channelRevision:channel.revision,
     authorityRevision:configRevision,authorityEpoch:noticeAuthorityVersion()},
    capture:([record])=>persist(file,entry,record,()=>{duplicate=true;})});
   const options=archive.wrapOptions({beforeSend(){
    if(!check())return false;
    held=reserve({day,poolId,module,live,kind:purpose,rows:structuredClone(rows),now:clock()});
    return held?.ok===true&&(!live||held.module===module&&Array.isArray(held.governedIds)&&
     digest(held.governedIds)===digest(signalIds))&&typeof held.settle==='function'&&held.valid(clock())===true&&check();
   }});
   return new Promise(resolve=>{
    const queue=createQueue((body,done)=>{
     const start=clock();
     if(!instant(start)||start<entry.recheckedAt||!(start<deadline)||
        digest(prepare(start))!==digest(batch)||!archive.transportStarting())return done(false,'未派发');
     entry.requestStartedAt=start;
     Promise.resolve(transport.simulate({text:body,signalIds:[...signalIds]})).then(reply=>{
      if(finished)return;
      const verdict=classifyFeishuReceipt(reply?.statusCode,reply?.payload);
      if(Number.isInteger(reply?.statusCode))entry.gatewayReceiptAt=clock();
      const receipt=archive.attemptResult(verdict.ok,verdict.msg);
      done(receipt.ok,receipt.msg);
     }).catch(()=>done(false,'结果未知'));
    },{now:clock,scheduleAttempt:(_,job)=>scheduler.schedule({...job,key:channel.id})});
    queue.send(text,(ok,msg)=>{
     finished=true;
     const final=archive.settle(ok,msg);
     let status=duplicate?'duplicate':entry.requestStartedAt==null?'blocked':
      final.ok?'accepted':final.msg.includes('未知')?'unknown':'rejected';
     try{if(held?.ok===true)held.settle(status);}catch{status='unknown';}
     resolve(result(status,{poolId,signalIds}));
    },options);
   });
  }catch{return result('blocked',{reason:'unavailable'});}
 }
 return {consume};
}
module.exports={createPersonalDelivery,readPreferences,savePreferences,readDeliveryHistory};
