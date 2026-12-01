'use strict';

const crypto=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {MAX_MARKET_INSTANT,aShareCalendarDate}=require('../core/a-share-calendar');
const {normalizeCloseReviewDraft,publicCloseReviewDraft}=require('./assistant-close-review-draft');
const {assistantSchedule,assistantSubscription,assistantPrioritySubscription,ASSISTANT_REPORTS}=require('../core/investment-assistant-preferences');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const safeCode=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:/-]{1,180}$/.test(value);
const deliveryChanges=new Set(['first','update','escalated','resolved','correction','retraction','reopened']);
const deliveryScopeFields=['schemaVersion','userId','accountId','eventVersion','change'];
const sourceKinds=new Set(['market','sector','stock','portfolio','research','operations','auction','news']);
const uncertain=/结果未知|未确认|超时|timeout|timed?\s*out|ETIMEDOUT|socket|ECONN|EPIPE|ENOTFOUND|EAI_AGAIN|EHOST|ENET|网络异常|请求失败|aborted|断连|回执.*矛盾|HTTP\s+(?:408|5\d\d)\b/i;
function frozen(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))frozen(child);
    Object.freeze(value);
  }
  return value;
}

function authorityValue(value){
  if(value?.primary!==true||value.privateReady!==true||
      !Number.isSafeInteger(value.revision)||value.revision<0||
      !Number.isSafeInteger(value.epoch)||value.epoch<0)return null;
  return {primary:true,privateReady:true,revision:value.revision,epoch:value.epoch};
}
function sameAuthority(a,b){return !!a&&!!b&&a.revision===b.revision&&a.epoch===b.epoch;}
function sourcePolicy(value,parent,now){
  if(!value||value.schemaVersion!==1||!digest(value.messageId)||value.eventId!==parent.eventId||
      typeof value.category!=='string'||!new RegExp('^'+parent.category+'\\d{2}$').test(value.category)||
      value.priority!==parent.priority||value.privateChannel!==true||!stamp(value.generatedAt)||value.generatedAt>now||
      value.expiresAt!==parent.expiresAt||typeof value.urgent!=='boolean'||typeof value.bypassOrdinaryQuota!=='boolean'||
      !['info','warning','critical'].includes(value.severity)||!safeCode(value.phase)||!safeCode(value.purpose)||
      !safeCode(value.sensitiveKind)||!(value.eventVersion===null||safeCode(value.eventVersion)||
        Number.isSafeInteger(value.eventVersion)&&value.eventVersion>=0))return null;
  // Preserve only the original producer's documented scalar contract. Never
  // copy an opaque extension, payload, webhook or diagnostic text into logs.
  return Object.fromEntries(['schemaVersion','messageId','category','priority','generatedAt','expiresAt','eventId',
    'eventVersion','phase','severity','privateChannel','sensitiveKind','bypassOrdinaryQuota','urgent','purpose'].map(key=>[key,value[key]]));
}
function normalizeAssistantDeliveryScope(value,original){
  if(!value||typeof value!=='object'||Array.isArray(value)||
      ![Object.prototype,null].includes(Object.getPrototypeOf(value))||
      Reflect.ownKeys(value).length!==deliveryScopeFields.length||
      deliveryScopeFields.some(key=>{
        const descriptor=Object.getOwnPropertyDescriptor(value,key);
        return !descriptor||!Object.hasOwn(descriptor,'value')||!descriptor.enumerable;
      })||value.schemaVersion!==1||!safeCode(value.userId)||
      !(value.accountId===null||safeCode(value.accountId))||
      !Number.isSafeInteger(value.eventVersion)||value.eventVersion<1||
      !deliveryChanges.has(value.change)||!original||
      value.eventVersion!==original.eventVersion||value.change!==original.phase)return null;
  return frozen(Object.fromEntries(deliveryScopeFields.map(key=>[key,value[key]])));
}
function safePolicy(value,eventId,now){
  if(!value||typeof value!=='object'||Array.isArray(value)||
      value.diagnosticOnly===true||
      !['allow','deny','unknown'].includes(value.decision)||!safeCode(value.ruleVersion)||
      value.eventId!==eventId||!['A','B','C'].includes(value.category)||
      !['P0','P1','P2','P3'].includes(value.priority)||!stamp(value.expiresAt)||
      value.expiresAt<=now||!['private','public'].includes(value.privacy)||
      !Array.isArray(value.reasonCodes)||value.reasonCodes.length>32||value.reasonCodes.some(code=>!safeCode(code)))return null;
  let original;
  if(value.sourcePolicy!==undefined){original=sourcePolicy(value.sourcePolicy,value,now);if(!original)return null;}
  let deliveryScope;
  if(value.deliveryScope!==undefined){
    deliveryScope=normalizeAssistantDeliveryScope(value.deliveryScope,original);
    if(!deliveryScope)return null;
  }
  // A catalog-approved message carries the same owner/account throughout the
  // journal and dispatch. Older unscoped records remain readable for duplicate
  // protection, but cannot be projected into the catalog as trusted history.
  if(value.sourceKind==='repository-rule-catalog'&&!deliveryScope)return null;
  if(value.reviewDigest!==undefined&&!digest(value.reviewDigest))return null;
  if(value.ruleSetVersion!==undefined&&!safeCode(value.ruleSetVersion))return null;
  return frozen({decision:value.decision,ruleVersion:value.ruleVersion,eventId,category:value.category,
    priority:value.priority,expiresAt:value.expiresAt,privacy:value.privacy,reasonCodes:value.reasonCodes.slice(),
    ...(original?{sourcePolicy:original,sourceMessageId:original.messageId,categoryCode:original.category}:{}),
    ...(deliveryScope?{deliveryScope}:{}),
    ...(value.reviewDigest!==undefined?{reviewDigest:value.reviewDigest}:{}),
    ...(value.ruleSetVersion!==undefined?{ruleSetVersion:value.ruleSetVersion}:{}),
    ...(safeCode(value.sourceKind)?{sourceKind:value.sourceKind}:{})});
}
function normalizeAssistantDispatchSourceRefs(raw,at){
  if(!stamp(at)||!Array.isArray(raw)||raw.length>64)return null;
  const output=[];
  for(const item of raw){
    if(typeof item==='string'){
      if(!item.trim()||item.length>1024)return null;
      output.push(digest(item)?item:hash(item));continue;
    }
    if(!item||typeof item!=='object'||Array.isArray(item)||
        ![Object.prototype,null].includes(Object.getPrototypeOf(item)))return null;
    const original=Object.hasOwn(item,'source');
    const keys=['kind',original?'source':'sourceId','sourceAt','receivedAt','tradeDate'];
    if(Object.keys(item).length!==keys.length||Object.keys(item).some(key=>!keys.includes(key))||
        !sourceKinds.has(item.kind)||!stamp(item.sourceAt)||!stamp(item.receivedAt)||
        item.sourceAt>item.receivedAt||item.receivedAt>at||item.tradeDate!==aShareCalendarDate(item.sourceAt))return null;
    if(original?(typeof item.source!=='string'||!item.source.trim()||item.source.length>160):!digest(item.sourceId))return null;
    output.push({kind:item.kind,sourceId:original?hash(item.source.trim()):item.sourceId,
      sourceAt:item.sourceAt,receivedAt:item.receivedAt,tradeDate:item.tradeDate});
  }
  return frozen(output);
}
function maySend(policy){return policy?.decision==='allow'&&policy.category!=='C'&&policy.privacy==='private';}
function receiptStage(value,{expiresAt,lastBlock,at,eventId,messageId}={}){
  if((value?.eventId!==undefined&&value.eventId!==eventId)||(value?.messageId!==undefined&&value.messageId!==messageId)||
      (value?.ok===true&&(lastBlock||value.notSent===true||value.gatewayAccepted===false))||
      (value?.ok===false&&value.gatewayAccepted===true))return 'unknown';
  if(value?.localReview&&value.localReview.ok!==true){
    if(value.ok!==false||value.localReview.why==='assistant-clock-unverified')return 'unknown';
    if(value.localReview.why==='assistant-message-expired')
      return lastBlock?.reason==='assistant-message-expired'&&stamp(lastBlock.at)&&
        lastBlock.at>=expiresAt&&stamp(at)&&at>=lastBlock.at?'expired':'unknown';
    return 'revoked';
  }
  const msg=value?.msg;
  if(msg!==undefined&&(typeof msg!=='string'||uncertain.test(msg)))return 'unknown';
  const successMessage=typeof msg==='string'&&/^(ok|success)$/i.test(msg.trim());
  if(value?.ok===true&&(value.status==='accepted'&&(msg===undefined||successMessage)||value.status===undefined&&successMessage))return 'gateway-accepted';
  if(value?.ok===false&&value.status==='rejected')return 'failed';
  return 'unknown';
}

/**
 * Adapts existing in-memory reports, policy decisions and the original push log.
 * It owns no timer, collector, sender, account, queue, filesystem or strategy.
 * appendLog must synchronously durably append the metadata and return true.
 */
// The original runtime alone registers the live send closure. Its continuation
// is consumed once by the original send authority, never by a client option.
const assistantReservationContinuations=new WeakMap();
function takeAssistantReservationContinuation(beforeSend){
  const entry=assistantReservationContinuations.get(beforeSend);
  if(!entry)return null;
  if(entry.claimed)return false;
  entry.claimed=true;
  return entry.verify;
}

function createInvestmentAssistantRuntime(deps){
  const now=deps.now||Date.now;
  const required=['preferences','session','authority','buildReport','readLog','appendLog','send'];
  if(required.some(key=>typeof deps[key]!=='function'))throw TypeError('投资助理运行依赖缺失');
  let pending=false,lastError=null;
  const reserved=new Map(),inFlight=new Set(),reviewDrafts=new Map();
  const totals={queued:0,dispatched:0,duplicates:0,blocked:0};

  function readAuthority(){try{return authorityValue(deps.authority());}catch{return null;}}
  function getSchedule(at){return assistantSchedule(deps.preferences(),{now:at,session:deps.session(at)});}
  function readPolicy(event,text,at,report,verifyReservationContinuation,draftSink){
    if(typeof deps.review!=='function')return null;
    try{
      const verdict=deps.review(event,{text,now:at,eventId:event.eventId,report,verifyReservationContinuation});
      if(verdict&&typeof verdict.then==='function'){Promise.resolve(verdict).catch(()=>{});return null;}
      if(draftSink&&verdict?.decision==='unknown')
        draftSink.value=normalizeCloseReviewDraft(verdict.reviewDraft,{event,report,text,now:at,ruleVersion:verdict.ruleVersion});
      const policy=safePolicy(verdict,event.eventId,at);
      if(policy)return policy;
      // NEW recovery repair: preserve bounded denial diagnostics from the
      // actual adapter without treating an incomplete verdict as a policy.
      // safePolicy remains the strict journal/dispatch schema validator.
      if(verdict&&['deny','unknown'].includes(verdict.decision)&&verdict.eventId===event.eventId&&
          digest(verdict.eventId)&&Array.isArray(verdict.reasonCodes)&&verdict.reasonCodes.length>0&&
          verdict.reasonCodes.length<=32&&Array.from(verdict.reasonCodes).every(code=>
            typeof code==='string'&&/^[A-Z][A-Z0-9_.:-]{0,159}$/.test(code)))
        return frozen({decision:verdict.decision,eventId:verdict.eventId,
          reasonCodes:verdict.reasonCodes.slice(),diagnosticOnly:true,
          ...(safeCode(verdict.ruleVersion)?{ruleVersion:verdict.ruleVersion}:{}),
          ...(['A','B','C'].includes(verdict.category)?{category:verdict.category}:{}),
          ...(['P0','P1','P2','P3'].includes(verdict.priority)?{priority:verdict.priority}:{}),
          ...(Array.isArray(verdict.matchedRules)&&verdict.matchedRules.length<=100&&
            Array.from(verdict.matchedRules).every(id=>typeof id==='string'&&/^[ABC]\d{2}\.\d{2}$/.test(id))
            ?{matchedRules:verdict.matchedRules.slice()}:{} )});
      return null;
    }catch{return null;}
  }
  function checkSubscription(event,policy){
    try{
      const preferences=deps.preferences(),selected=assistantSubscription(preferences,event);
      return selected.matches===true?assistantPrioritySubscription(preferences,policy):selected;
    }catch{return {matches:false,reason:'settings-unavailable'};}
  }
  function append(record){
    try{
      const result=deps.appendLog(structuredClone(record));
      if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw Error('asynchronous write');}
      if(result!==true&&result?.ok!==true)throw Error('unconfirmed write');
      reserved.set(record.eventId,record);return true;
    }catch{lastError='storage-unavailable';return false;}
  }
  function history(day,eventId){
    const rows=deps.readLog({day,eventId});
    if(!Array.isArray(rows)||rows.length>64)throw Error('history-unavailable');
    const matches=rows.filter(row=>row?.eventId===eventId);
    const cached=reserved.get(eventId);
    if(cached)matches.push(cached);
    const {normalizeRecord,nextRecord}=require('./assistant-dispatch-index');
    const records=matches.map(normalizeRecord);
    if(records.some(row=>!row||row.day!==day))throw Error('history-invalid');
    records.sort((a,b)=>a.sequence-b.sequence);
    let latest=null;
    for(const row of records){
      if(latest&&!(latest.sequence===row.sequence?isDeepStrictEqual(latest,row):nextRecord(latest,row)))
        throw Error('history-conflict');
      latest=row;
    }
    return latest;
  }
  function eventIdFor(report){return hash(report.dedupeKey);}
  async function prepare(report,at,{retainDraft=false,authority}={}){
    const eventId=eventIdFor(report);
    let built,cached=reviewDrafts.get(eventId);
    // A preview never creates or modifies a pending snapshot. Only the actual
    // scheduler captures one, within its original enabled window and owner.
    if(cached&&(!sameAuthority(cached.authority,authority)||!sameAuthority(authority,readAuthority())||
        !isDeepStrictEqual(cached.report,report)||at<cached.draft.generatedAt||at>=cached.draft.expiresAt)){
      if(retainDraft)reviewDrafts.delete(eventId);
      cached=null;
    }
    try{built=cached?cached.built:await deps.buildReport(report,at);}catch{return {eventId,status:'unavailable',reason:'report-unavailable'};}
    if(built?.ready!==true||typeof built.text!=='string'||!built.text.trim()||built.text.length>12000||
        !built.event||typeof built.event!=='object'||Array.isArray(built.event))
      return {eventId,status:'unavailable',reason:'report-unavailable'};
    let event;
    try{
      if(built.event.eventId!==undefined&&built.event.eventId!==eventId)return {eventId,status:'blocked',reason:'event-identity-conflict'};
      event=frozen(structuredClone({...built.event,eventId,judgedAt:built.event.judgedAt??at}));
    }catch{return {eventId,status:'blocked',reason:'event-invalid'};}
    const checkedAt=now();
    if(!stamp(checkedAt)||checkedAt<at||checkedAt>=report.expiresAt)return {eventId,status:'expired',reason:'report-expired'};
    const sourceRefs=normalizeAssistantDispatchSourceRefs(event.sourceRefs??[],checkedAt);
    if(!sourceRefs)return {eventId,status:'blocked',reason:'source-references-invalid'};
    const draftSink={},policy=readPolicy(event,built.text,checkedAt,report,undefined,draftSink);
    if(!maySend(policy)){
      const draft=draftSink.value;
      const current=policy?.decision==='unknown'&&draft&&sameAuthority(authority,readAuthority())&&
        (!cached||isDeepStrictEqual(draft,cached.draft));
      if(retainDraft){
        if(current&&!cached){
          // Bounded memory only. The full original event remains private;
          // no new journal, sender, approval record or disk write is created.
          try{
            const copy=frozen(structuredClone({ready:true,text:built.text,event}));
            if(Buffer.byteLength(JSON.stringify(copy),'utf8')<=262144&&reviewDrafts.size<ASSISTANT_REPORTS.length)
              reviewDrafts.set(eventId,frozen({built:copy,report:structuredClone(report),draft,authority:{...authority}}));
          }catch{/* An unrepresentable draft never becomes a cached candidate. */}
        }else if(!current)reviewDrafts.delete(eventId);
      }
      return {eventId,status:'blocked',reason:policy?'policy-denied':'policy-unavailable',policy,
        ...(current&&cached?{reviewDraft:publicCloseReviewDraft(draft,built.text)}:{})};
    }
    // If a future independent reviewer approves a retained draft, the
    // original rule decision still has to bind that same immutable payload.
    if(cached&&(policy.sourceMessageId!==cached.draft.messageId||policy.reviewDigest!==cached.draft.payloadDigest||
        policy.ruleVersion!==cached.draft.ruleVersion||policy.sourcePolicy?.generatedAt!==cached.draft.generatedAt)){
      if(retainDraft)reviewDrafts.delete(eventId);
      return {eventId,status:'blocked',reason:'review-draft-binding-changed'};
    }
    if(retainDraft)reviewDrafts.delete(eventId);
    const subscription=checkSubscription(event,policy);
    if(subscription.matches!==true)return {eventId,status:'blocked',
      reason:subscription.reason==='priority-filter'?'priority-preference-denied':'preference-denied',policy};
    return {eventId,status:'approved',text:built.text,event,policy,checkedAt,sourceRefs};
  }

  async function preview(){
    const at=now(),initial=readAuthority();let schedule;
    try{schedule=getSchedule(at);}catch{return {readOnly:true,requiresDispatchReview:true,authorityReady:false,canTrade:false,status:'unavailable',reason:'settings-or-calendar-unavailable',reports:[]};}
    const reports=[];
    for(const report of schedule.reports){
      const eventId=eventIdFor(report);
      let prior,candidate;
      try{prior=history(report.day,eventId);}catch{reports.push({reportKey:report.key,eventId,status:'blocked',reason:'history-unavailable'});continue;}
      if(!prior){
        candidate=await prepare(report,at,{authority:initial});
        // The scheduler can reserve or settle this event while report generation awaits IO.
        try{prior=history(report.day,eventId);}catch{reports.push({reportKey:report.key,eventId,status:'blocked',reason:'history-unavailable'});continue;}
      }
      if(prior){
        // The durable index contains identity and outcome, not the archived text. Rebuilding
        // a different edition of today's report would attach that text to the old receipt.
        const status=['queued','sending'].includes(prior.status)&&!inFlight.has(eventId)?'unknown':prior.status;
        reports.push({reportKey:report.key,eventId,messageId:prior.messageId,status,reason:'existing-message',
          policy:null,policyApproved:false,dispatchEligible:false,gatewayAccepted:prior.gatewayAccepted,receiverConfirmed:false});
        continue;
      }
      reports.push({reportKey:report.key,eventId,status:candidate.status,
        reason:candidate.reason||'reviewed',policy:candidate.policy||null,
        policyApproved:candidate.status==='approved',dispatchEligible:candidate.status==='approved'&&sameAuthority(initial,readAuthority()),
        ...(candidate.status==='approved'?{text:candidate.text}:{}),
        ...(candidate.status==='blocked'&&candidate.reviewDraft&&sameAuthority(initial,readAuthority())?
          {reviewDraft:candidate.reviewDraft}:{}),receiverConfirmed:false});
    }
    return {readOnly:true,requiresDispatchReview:true,authorityReady:sameAuthority(initial,readAuthority()),canTrade:false,status:'ready',schedule,reports};
  }

  async function tick(){
    if(pending)return {pending:true,queued:0,dispatched:0,reports:[]};
    pending=true;
    const result={pending:false,queued:0,dispatched:0,reports:[]};
    try{
      const at=now(),initial=readAuthority();
      if(!stamp(at)||!initial){result.reason='authority-unavailable';return result;}
      let schedule;
      try{schedule=getSchedule(at);}catch{result.reason='settings-or-calendar-unavailable';return result;}
      for(const [id,entry] of reserved)if(entry.day!==schedule.day&&!inFlight.has(id))reserved.delete(id);
      for(const [id,entry] of reviewDrafts)
        if(at>=entry.draft.expiresAt||!schedule.reports.some(report=>eventIdFor(report)===id))reviewDrafts.delete(id);
      for(const report of schedule.reports){
        const eventId=eventIdFor(report);
        let prior;
        try{prior=history(report.day,eventId);}catch{totals.blocked++;result.reports.push({eventId,reportKey:report.key,status:'blocked',reason:'history-unavailable'});continue;}
        if(prior){
          reviewDrafts.delete(eventId);
          if(['queued','sending'].includes(prior.status)&&!inFlight.has(eventId)){
            const time=now();
            if(stamp(time)&&time>=prior.at)append({...prior,sequence:prior.sequence+1,at:time,status:'unknown',reason:'restart-unconfirmed',gatewayAccepted:null,receiverConfirmed:false});
          }
          totals.duplicates++;
          result.reports.push({eventId,reportKey:report.key,status:'deduplicated',reason:'existing-message'});continue;
        }
        // Only the original scheduler may prepare a durable coverage
        // checkpoint. Preview is read-only; an old reservation is handled
        // above even if the new capture range is unavailable.
        if(deps.prepareHistory!==undefined){
          let ready=false;
          try{
            const prepared=typeof deps.prepareHistory==='function'&&sameAuthority(initial,readAuthority())?
              deps.prepareHistory(report,eventId,now()):false;
            if(prepared&&typeof prepared.then==='function')Promise.resolve(prepared).catch(()=>{});
            else ready=prepared===true;
          }catch{}
          if(!ready){totals.blocked++;result.reports.push({eventId,reportKey:report.key,status:'blocked',
            reason:'rule-history-coverage-unavailable'});continue;}
        }
        const candidate=await prepare(report,at,{retainDraft:true,authority:initial});
        if(candidate.status!=='approved'){
          totals.blocked++;
          result.reports.push({eventId,reportKey:report.key,status:candidate.status,reason:candidate.reason,policy:candidate.policy||null});continue;
        }
        // Awaiting the report may allow another original scheduler invocation
        // or process to reserve the same event. Re-read before the first write.
        try{prior=history(report.day,eventId);}catch{totals.blocked++;result.reports.push({eventId,reportKey:report.key,status:'blocked',reason:'history-unavailable'});continue;}
        if(prior){totals.duplicates++;result.reports.push({eventId,reportKey:report.key,status:'deduplicated',reason:'existing-message'});continue;}
        let settled=false,lastCheckedAt=candidate.checkedAt,lastBlock=null,sequence=0;
        const expiresAt=Math.min(report.expiresAt,candidate.policy.expiresAt);
        const base={schemaVersion:1,eventId,messageId:candidate.policy.sourceMessageId||hash(eventId+':'+hash(candidate.text)),reportKey:report.key,day:report.day,
          createdAt:candidate.checkedAt,expiresAt,sourceRefs:candidate.sourceRefs,
          policy:candidate.policy,gatewayAccepted:null,receiverConfirmed:false};
        const persist=(status,reason,gatewayAccepted=null)=>{
          const time=now();
          if(!stamp(time)||time<base.createdAt||status==='expired'&&time<expiresAt){lastError='clock-invalid';return false;}
          return append({...base,sequence:++sequence,at:time,status,reason,gatewayAccepted});
        };
        const verifyReservationContinuation=proof=>{
          // 证明只存在于本次发送闭包；重启后不能为旧占位重建授权。
          const scope=base.policy.deliveryScope,time=now();
          if(settled||lastBlock||sequence<1||!scope||!digest(base.policy.reviewDigest)||!safeCode(base.policy.ruleSetVersion)||
              !stamp(time)||proof?.schemaVersion!==1||!stamp(proof.now)||proof.now<lastCheckedAt||
              proof.now>time||time>=expiresAt||
              !sameAuthority(initial,readAuthority())||proof.messageId!==base.messageId||
              proof.eventId!==eventId||proof.eventVersion!==scope.eventVersion||
              proof.userId!==scope.userId||proof.accountId!==scope.accountId||
              proof.payloadDigest!==base.policy.reviewDigest)return false;
          if(proof.ruleSetVersion!==base.policy.ruleSetVersion)return false;
          try{
            // 不以进程缓存掩盖落盘丢失、未知回执或另一实例的状态变化。
            const rows=deps.readLog({day:report.day,eventId});
            const index=require('./assistant-dispatch-index');
            if(!Array.isArray(rows)||rows.length>64||!rows.length)return false;
            const canonical=rows.map(index.normalizeRecord);
            if(canonical.some(row=>!row)||!index.projectRuleDeliveryHistory(canonical).ok)return false;
            const matching=canonical.filter(row=>row.eventId===eventId).sort((a,b)=>b.sequence-a.sequence);
            const current=matching[0],local=reserved.get(eventId);
            if(!current||current.sequence!==sequence||!['queued','sending'].includes(current.status)||
                current.messageId!==base.messageId||current.expiresAt!==base.expiresAt||
                JSON.stringify(current.policy)!==JSON.stringify(base.policy)||
                JSON.stringify(current.sourceRefs)!==JSON.stringify(base.sourceRefs)||
                !isDeepStrictEqual(current,local))return false;
            const checkedAt=now();
            return !settled&&stamp(checkedAt)&&checkedAt>=time&&checkedAt<expiresAt&&
              sameAuthority(initial,readAuthority())&&
              proof.reservedStatus===(current.status==='queued'?'queued':'unknown');
          }catch{return false;}
        };
        const requiresContinuation=!!(base.policy.deliveryScope&&digest(base.policy.reviewDigest)&&safeCode(base.policy.ruleSetVersion));
        const beforeSend=()=>{
          const time=now();
          const deny=(reason,at=time)=>{lastBlock={reason,at};return {ok:false,why:reason};};
          if(lastBlock)return {ok:false,why:lastBlock.reason};
          if(settled)return deny('assistant-message-settled');
          if(!stamp(time)||time<lastCheckedAt)return deny('assistant-clock-unverified');
          lastCheckedAt=time;
          if(time>=expiresAt)return deny('assistant-message-expired');
          if(!sameAuthority(initial,readAuthority()))return deny('assistant-authority-revoked');
          let active;
          try{active=getSchedule(time);}catch{return deny('assistant-settings-unavailable');}
          if(!active.reports.some(item=>item.key===report.key&&item.day===report.day&&item.dueAt===report.dueAt&&item.expiresAt===report.expiresAt&&
              item.mode===report.mode&&item.researchOnly===report.researchOnly))
            return deny('assistant-schedule-revoked');
          if(checkSubscription(candidate.event,base.policy).matches!==true)return deny('assistant-preference-revoked');
          let continuationVerified=false;
          const review=readPolicy(candidate.event,candidate.text,time,report,proof=>{
            const accepted=verifyReservationContinuation(proof);
            if(accepted===true)continuationVerified=true;
            return accepted;
          });
          if(!maySend(review)||review.ruleVersion!==base.policy.ruleVersion||review.eventId!==eventId||
              review.category!==base.policy.category||review.priority!==base.policy.priority||review.privacy!==base.policy.privacy||
              review.reviewDigest!==base.policy.reviewDigest||
              review.ruleSetVersion!==base.policy.ruleSetVersion||
              JSON.stringify(review.sourcePolicy)!==JSON.stringify(base.policy.sourcePolicy)||
              JSON.stringify(review.deliveryScope)!==JSON.stringify(base.policy.deliveryScope))
            return deny('assistant-policy-revoked');
          // An initial verdict needs no reservation, but after persistence the
          // current catalog must actually recognize and revalidate that row.
          // A missing/filtered history must not silently fall back to first-send.
          if(sequence>0&&requiresContinuation&&!continuationVerified)
            return deny('assistant-reservation-recheck-missing');
          const finishedAt=now();
          if(!stamp(finishedAt)||finishedAt<time)return deny('assistant-clock-unverified',finishedAt);
          lastCheckedAt=finishedAt;
          if(finishedAt>=expiresAt)return deny('assistant-message-expired',finishedAt);
          if(finishedAt>=review.expiresAt)return deny('assistant-policy-revoked',finishedAt);
          if(!sameAuthority(initial,readAuthority()))return deny('assistant-authority-revoked',finishedAt);
          return {ok:true};
        };
        const onReceipt=value=>{
          if(settled)return;
          settled=true;inFlight.delete(eventId);
          // Expiry is only definitive when the original queue confirms that
          // this exact dispatch was stopped by our expiry guard. A pending
          // transport without a receipt remains unknown after its deadline.
          const stage=receiptStage(value,{expiresAt,lastBlock,at:now(),eventId,messageId:base.messageId});
          persist(stage,stage==='gateway-accepted'?'gateway-accepted':stage==='failed'?'gateway-rejected':
            stage==='expired'?'dispatch-expired-before-send':stage==='revoked'?'dispatch-recheck-blocked':
              value?.localReview?.why==='assistant-clock-unverified'?'dispatch-clock-unverified':'transport-unknown',
            stage==='gateway-accepted'?true:['failed','revoked','expired'].includes(stage)?false:null);
        };
        if(!beforeSend().ok){totals.blocked++;result.reports.push({eventId,reportKey:report.key,status:'blocked',reason:'dispatch-recheck-blocked'});continue;}
        // Reserve even if a storage implementation cannot confirm a write. A
        // retry in this process must not assume a partial write never happened.
        reserved.set(eventId,{...base,sequence:1,at:base.createdAt,status:'queued',reason:'queued'});
        if(!persist('queued','queued')){result.reports.push({eventId,reportKey:report.key,status:'blocked',reason:'storage-unavailable'});continue;}
        result.queued++;totals.queued++;
        const recheck=beforeSend();
        if(!recheck.ok){onReceipt({ok:false,localReview:recheck});result.reports.push({eventId,reportKey:report.key,status:reserved.get(eventId)?.status||'unknown',reason:'dispatch-recheck-blocked'});continue;}
        if(!persist('sending','dispatch-persisted')){result.reports.push({eventId,reportKey:report.key,status:'blocked',reason:'storage-unavailable'});continue;}
        const dispatchReview=beforeSend();
        if(!dispatchReview.ok){onReceipt({ok:false,localReview:dispatchReview});result.reports.push({eventId,reportKey:report.key,status:reserved.get(eventId)?.status||'unknown',reason:'dispatch-recheck-blocked'});continue;}
        inFlight.add(eventId);
        if(requiresContinuation){
          assistantReservationContinuations.set(beforeSend,{verify:verifyReservationContinuation,claimed:false});
        }
        const opts={private:true,eventId,assistantEventId:eventId,assistantEvent:candidate.event,assistantPolicy:base.policy,
          assistantReport:frozen(structuredClone(report)),expiresAt,beforeSend,onReceipt};
        try{
          const sent=deps.send(candidate.text,opts);
          result.dispatched++;totals.dispatched++;
          if(sent===false)onReceipt({ok:false,status:'rejected'});
          else if(sent&&typeof sent.then==='function')Promise.resolve(sent).then(value=>{
            if(value===false)onReceipt({ok:false,status:'rejected'});
            else if(value&&typeof value==='object')onReceipt(value);
          },()=>onReceipt({ok:false,status:'unknown'}));
        }catch{onReceipt({ok:false,status:'unknown'});}
        result.reports.push({eventId,reportKey:report.key,status:reserved.get(eventId)?.status||'unknown',reason:'original-sender-invoked'});
      }
      return result;
    }finally{pending=false;}
  }
  return {tick,preview,status:()=>({pending,inFlight:inFlight.size,...totals,lastError,canTrade:false,receiverConfirmed:false})};
}

module.exports={createInvestmentAssistantRuntime,normalizeAssistantDispatchPolicy:safePolicy,
  normalizeAssistantDispatchSourceRefs,normalizeAssistantDeliveryScope,takeAssistantReservationContinuation};
