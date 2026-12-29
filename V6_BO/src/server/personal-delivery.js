'use strict';
// Offline consumer only. No URL, access token, recipient or transport is
// accepted from HTTP or from the scan. Production supplies no simulator.
const fs=require('node:fs');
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

// Each phase must become durable before advancing the original FSQ job.
// An incomplete reservation is held across crashes. Only a proven veto
// before transport can release this day's module slot.
function persist(file,entry,record,onDuplicate){
 return withAccountLock(file,()=>{
  let events=[];
  try{
   const saved=readBoundedJson(file,limits);
   if(saved.version!==1||!Array.isArray(saved.events)||saved.sha256!==digest(saved.events))return false;
   events=saved.events;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  const meta=record.extra.deliveryReservation;
  if(meta.phase==='queued'){
   for(const prior of events){
    if(prior.day!==entry.day&&!prior.signals.some(s=>entry.signals.some(t=>s.signalId===t.signalId)))continue;
    const state=readArchivedFeishuAdmission(prior.records,prior.id);
    if(!state.ok||state.incomplete||state.status!=='rejected'||state.gatewayStatus!==null||prior.requestStartedAt!=null){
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

function createPersonalDelivery({file,scheduler,authority,review,reserve,transport,clock=Date.now}={}){
 async function consume(publication){
  try{
   if(publication?.kind!=='provider')return result('blocked',{reason:'observation-only'});
   if(!file||!scheduler?.schedule||!authority||!review||!reserve||
     transport?.offline!==true||typeof transport.simulate!=='function')return result('blocked',{reason:'unavailable'});
   const original=digest(publication),{day,completedAt,steadyUp:scan}=structuredClone(publication);
   if(!tradeDay(day)||scan?.day!==day||scan.status!=='complete'||scan.modelReady!==true||scan.unjudged!==0||
      !Number.isSafeInteger(scan.count)||scan.count<1||!Array.isArray(scan.items)||scan.items.length!==Math.min(scan.count,12)||
      !instant(completedAt)||aShareCalendarDate(completedAt)!==day)return result('blocked',{reason:'unconfirmed'});
   const rows=scan.items.slice(0,6),signalIds=rows.map(r=>r.signalId),codes=rows.map(r=>r.code);
   const labels=a=>Array.isArray(a)&&a.length>0&&a.every(s=>typeof s==='string'&&s.trim());
   const all=scan.items;
   const slate={daily:all,dailyBasis:{...scan,publication:{tradeDate:day,scannedAt:completedAt}}};
   if(new Set(all.map(r=>r.signalId)).size!==all.length||new Set(all.map(r=>r.code)).size!==all.length||all.some(r=>
    r.type!==kind||r.day!==day||!r.strategyVersion||r.canRecommend!==false||r.canNotify!==false||conflictsWithObservation(r)||
    !Number.isFinite(r.price)||r.price<=0||
    typeof r.signalId!=='string'||!/^[a-f0-9]{64}$/.test(r.signalId)||typeof r.name!=='string'||security(r.code)?.name!==r.name||
    !instant(r.sourceAt)||r.sourceAt<closeAt(day)||!instant(r.receivedAt)||r.sourceAt>r.receivedAt||r.receivedAt>completedAt||
    r.researchEvidence?.tradeDate!==day||r.researchEvidence.code!==r.code||r.researchEvidence.receivedAt!==r.receivedAt||
    ![r.reasons,r.risks,r.invalidation].every(labels)))return result('blocked',{reason:'invalid-evidence'});
   const text='连续收涨 · '+day+' 收盘观察（非即时推荐）\n生成于北京时间 '+
    new Date(completedAt+28800000).toISOString().slice(11,19)+'\n'+rows.map(r=>
     r.name+' '+r.code+' · 收盘 '+r.price+' 元\n'+r.reasons.join('，')+
     '\n风险 · '+r.risks.join('，')+'\n失效 · '+r.invalidation.join('，')).join('\n');
   let expected,settings,guard,held,duplicate=false,finished=false,deadline=closeAt(day)+9*3600000;
   const entry={day,offline:true,completedAt,signals:rows.map(({signalId,code,sourceAt,receivedAt})=>({signalId,code,sourceAt,receivedAt})),
    ownerReceivedAt:null,requestStartedAt:null,gatewayReceiptAt:null,records:[]};
   function check(){
    const now=clock();
    if(!instant(now)||now<(entry.recheckedAt??completedAt)||now>=deadline||now<closeAt(day)+50*60000||
       transport.offline!==true||digest(publication)!==original)return false;
    if(!readDailyPublication(slate,'daily',now).ok||
       !all.every(row=>reviewRecommendationEvidence(row,{now,purpose:'dated-observation'}).canObserve))return false;
    const a=authority({now,eventAt:completedAt}),route=a?.route;
    if(a?.primary!==true||a.modelReady!==true||a.quiet!==false||!Number.isSafeInteger(route?.configRevision)||
       route.configRevision<0||!verifyPrivateChannelOwnerBinding(route.binding,route.identity,{
        channelId:route.channel?.id,channelRevision:route.channel?.revision,now,eventAt:completedAt}).ok)return false;
    const version=digest([route.binding,route.configRevision,route.channel.secret,noticeAuthorityVersion()]);
    if(expected&&expected!==version)return false;
    expected=version;settings=a;
    for(const row of rows){
     const v=review(structuredClone(row),now),news=v?.news;
     if(v?.signalId!==row.signalId||v.current!==true||v.riskPassed!==true||!instant(v.expiresAt)||v.expiresAt<=now||
        news?.code!==row.code||news.status!=='available'||news.canRecommend!==true||news.checkedAt!==now||
        !Array.isArray(news.matches)||news.matches.length)return false;
     deadline=Math.min(deadline,v.expiresAt,row.researchEvidence.validUntil??Infinity);
    }
    guard??=createStockProducerGuard({delivery:{ok:true,kind,canRecommend:false,newsRows:rows},text,bodyCodes:codes,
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
    held=reserve({day,rows:structuredClone(rows),now:clock()});
    return held?.ok===true&&typeof held.settle==='function'&&held.valid(clock())===true&&check();
   }});
   return new Promise(resolve=>{
    const queue=createQueue((body,done)=>{
     const start=clock();
     if(!instant(start)||start<entry.recheckedAt||!(start<deadline)||!archive.transportStarting())return done(false,'未派发');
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
     resolve(result(status,{signalIds}));
    },options);
   });
  }catch{return result('blocked',{reason:'unavailable'});}
 }
 return {consume};
}
module.exports={createPersonalDelivery};
