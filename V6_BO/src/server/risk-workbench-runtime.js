'use strict';
const path=require('node:path');
const crypto=require('node:crypto');
const {buildRiskWorkbench,filterRiskWorkbench,riskForPlanAlert}=require('../core/risk-workbench');
const {buildEffectiveRiskEvidence,freshMark}=require('../core/effective-risk-evidence');
const {QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-observation-view');
const {buildRiskActionEvidence}=require('../core/risk-action-evidence');
const {buildAccountSafetyRiskEvidence}=require('../core/account-safety-risk-evidence');
const {buildAdversePathEvidence,buildPlanOddsEvidence}=require('../core/portfolio-adverse-path-evidence');
const {createRiskAlertLifecycle,normalizeRiskReceipt,normalizeRisk}=require('../core/risk-alert-lifecycle');
const {digest}=require('../core/research-workspace-store');
const planObserver=require('../core/paper-plan-observer');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const dedupAudit=require('../core/notification-dedup-audit');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const list=value=>Array.isArray(value)?value:[];
// The reserved-dedup diagnostic is a read-only projection of the SAME lifecycle
// view and the SAME clock sample already taken by read(). It grants no new
// authority, request, read or reserved-key source. Any missing/forged contract
// becomes one unknown block with a verifiable reason: no zero-filled coverage,
// no verified-cooldown claim and no notification or trade entry.
const DEDUP_LIFECYCLE=new Set(['first-seen','escalated','resolved','reopened']);
const DEDUP_KINDS=new Set(['ordinary','enhanced','risk','correction']);
const DEDUP_VERDICTS=new Set(['unknown','reservation-observed']);
const DEDUP_HYPOTHETICAL=new Set(['eligible','duplicate','independent-eligible']);
const DEDUP_COOLDOWN=new Set(['unknown']);
const DEDUP_STATUS=new Set(['unknown']);
const DEDUP_REPORT_FIELDS=['schemaVersion','kind','diagnosticOnly','canTrade','canNotify','cooldownCoverage','summary','rows'];
const DEDUP_SUMMARY_FIELDS=['inputEvents','events','invalid','reservedKeys','reservationObserved','unknown'];
const DEDUP_LIFECYCLE_FIELDS=['index','kind','verdict'];
const DEDUP_HYPOTHETICAL_FIELDS=['index','key','kind','verdict','hypotheticalVerdict'];
const dedupClock=value=>Number.isSafeInteger(value)&&value>0&&value<8e15;
const dedupHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const dedupShape=(value,fields)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===fields.length&&fields.every(key=>Object.hasOwn(value,key));
const dedupUnknown=reason=>({schemaVersion:1,kind:'notification-dedup-audit',status:'unknown',reason,
  diagnosticOnly:true,canNotify:false,canTrade:false,cooldownCoverage:'unknown',verdict:'unknown',
  summary:null,rows:null});
function dedupContractFailure(report,events,now){
  const shape=dedupShape(report,DEDUP_REPORT_FIELDS)||
    dedupShape(report,[...DEDUP_REPORT_FIELDS,'status'])&&DEDUP_STATUS.has(report.status);
  if(!shape||report.schemaVersion!==1||report.kind!=='notification-dedup-audit'||
    (report.status!==undefined&&!DEDUP_STATUS.has(report.status))||report.diagnosticOnly!==true||
    report.canNotify!==false||report.canTrade!==false||!DEDUP_COOLDOWN.has(report.cooldownCoverage))
    return 'NOTIFICATION_DEDUP_AUDIT_CONTRACT_INVALID';
  const summary=report.summary,rows=report.rows;
  if(!dedupShape(summary,DEDUP_SUMMARY_FIELDS)||!Array.isArray(rows)||
    !dedupShape(summary.reservedKeys,['supplied','invalid','duplicate'])||
    summary.reservedKeys.supplied!==null||summary.reservedKeys.invalid!==0||summary.reservedKeys.duplicate!==0||
    summary.inputEvents!==events.length||summary.events!==rows.length||
    !Number.isSafeInteger(summary.invalid)||summary.invalid<0||summary.invalid+rows.length!==events.length||
    !Number.isSafeInteger(summary.reservationObserved)||summary.reservationObserved<0||
    summary.unknown!==rows.length-summary.reservationObserved)
    return 'NOTIFICATION_DEDUP_AUDIT_SUMMARY_INVALID';
  const seen=new Set();let observed=0;
  for(const row of rows){
    if(!Number.isSafeInteger(row?.index)||row.index<0||row.index>=events.length||seen.has(row.index))
      return 'NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID';
    seen.add(row.index);
    const event=events[row.index],hypothetical=dedupShape(row,DEDUP_HYPOTHETICAL_FIELDS);
    if((!hypothetical&&!dedupShape(row,DEDUP_LIFECYCLE_FIELDS))||!DEDUP_VERDICTS.has(row.verdict)||
      (!DEDUP_LIFECYCLE.has(row.kind)&&!DEDUP_KINDS.has(row.kind))||row.kind!==event?.kind)
      return 'NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID';
    if(hypothetical){
      if(row.verdict!=='unknown'||DEDUP_LIFECYCLE.has(row.kind)||typeof row.key!=='string'||
        row.key!==dedupAudit.dedupKeyOf(event)||!DEDUP_HYPOTHETICAL.has(row.hypotheticalVerdict))return 'NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID';
      continue;
    }
    // A lifecycle verdict is only observed when the SAME view carries its real
    // private-queue binding; absent reservation fields remain unknown.
    if(!DEDUP_LIFECYCLE.has(row.kind)||!dedupHash(event?.eventId)||!dedupClock(event.eventRecordedAt)||
      event.eventRecordedAt>now)return 'NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID';
    if(row.verdict==='unknown')continue;
    observed++;
    if(!dedupClock(event.reservedAt)||event.reservedAt<event.eventRecordedAt||event.reservedAt>now||
      event.deliveryId!==digest([event.eventId,'private-original-queue']))return 'NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID';
  }
  if(observed!==summary.reservationObserved)return 'NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID';
  return null;
}
function notificationDedupAuditReadout(alertView,now){
  if(!alertView||!Array.isArray(alertView.groups)||!dedupClock(now))
    return dedupUnknown('NOTIFICATION_DEDUP_AUDIT_VIEW_UNAVAILABLE');
  const events=[];
  for(const group of alertView.groups){
    const rows=group?.notificationReview?.rows;
    if(!Array.isArray(rows))return dedupUnknown('NOTIFICATION_DEDUP_AUDIT_ROWS_UNAVAILABLE');
    events.push(...rows);
  }
  let report;
  try{report=dedupAudit.auditNotificationDedup({events,now});}
  catch{return dedupUnknown('NOTIFICATION_DEDUP_AUDIT_UNAVAILABLE');}
  let failure;
  try{failure=dedupContractFailure(report,events,now);}
  catch{return dedupUnknown('NOTIFICATION_DEDUP_AUDIT_UNAVAILABLE');}
  return failure?dedupUnknown(failure):report;
}
// A timestamp from an unusable row cannot advance recovery for another symbol.
function latestUsableMarkAt(quotes,now){
 let latest=null;
 for(const symbol of Object.keys(quotes||{})){
  const row=quotes[symbol];
  if(Number.isSafeInteger(row?.quoteAt)&&(row.quoteAt>now||now-row.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS||
     (latest!==null&&row.quoteAt<=latest)))continue;
  const mark=freshMark(row,symbol,now);
  if(mark.usable&&Number.isSafeInteger(mark.quoteAt)&&mark.quoteAt>0&&mark.quoteAt<=now&&
     (latest===null||mark.quoteAt>latest))latest=mark.quoteAt;
 }
 return latest;
}
// A queued payload must still describe the exact retained risk version.
function queuedRiskEvidenceMatches(latest,reservation,expectedFingerprint){
 return !!latest&&!latest.muted&&!latest.observationGap&&latest.notificationEventId===reservation.eventId&&
  Array.isArray(latest.risks)&&digest(latest.risks)===expectedFingerprint;
}

// Read adapters have no order-mutation capability. Only tick/notification state
// writes derived files, under the same primary-instance condition as the host.
function createRiskWorkbenchRuntime({root,clock=Date.now,isPrimary,readBook,readQuotes,readResearch,readPlans,
  readObservations,readAutomaticPolicy,readOriginalExitChecks,readMarket=()=>({}),readHistoricalQuotes=()=>[],readSystem=()=>({}),
  readStrategy=()=>null,session,calendar,privateReady=()=>false,readDeliveryIdentity,sendPrivate=()=>false,planEnabled=()=>false}={}) {
  const {buildAccountEquityEvidence,createAccountEquityEvidenceStore}=require('../core/account-equity-evidence');
  const {buildPortfolioStressEvidence}=require('../core/portfolio-stress-evidence');
  const equityStore=createAccountEquityEvidenceStore({root:path.join(root,'equity'),clock,canWrite:isPrimary});
  const notifications=createRiskAlertLifecycle({root:path.join(root,'notifications'),clock,canWrite:isPrimary});
  let plans=[],plansAt=0,plansError='冻结计划尚未读取',planLoad=null,observedDay='',observationAt=0,planGeneration=0;
  let observations=[],planAlerts=[],observationError=null,busy=false;
  let observationGeneration=0,observationsCachedGeneration=-1,observationRevision=null;
  const status={lastObservedAt:null,lastAttemptAt:null,running:false,attemptSequence:0,completedSequence:null,lastError:null,accountErrors:{pool:null,pre:null},
    accountChecks:{pool:null,pre:null},privateChannel:'unconfigured',readOnly:true};
  const samples=new Map();
  const snapshotStatus=()=>({...status,accountErrors:{...status.accountErrors},accountChecks:{...status.accountChecks}});

  function cacheCommittedObservations(value,day,at,generation) {
    if(!value||!Array.isArray(value.records)||!Array.isArray(value.alerts)||value.day!=null&&value.day!==day)
      throw Error('原持久观察回包无效');
    if(day!==aShareCalendarDate(clock()))return;
    const revision=Number.isSafeInteger(value.revision)?value.revision:null;
    if(observedDay===day&&revision!==null&&observationRevision!==null&&revision<observationRevision)return;
    const latest=new Map();
    for(const row of value.records)if(!latest.has(row.planId)||latest.get(row.planId).observedAt<row.observedAt)latest.set(row.planId,row);
    observations=[...latest.values()];planAlerts=value.alerts;observationAt=at;observedDay=day;
    observationRevision=revision;observationsCachedGeneration=generation;observationError=null;
  }

  async function refreshEvidence() {
    const now=clock(),day=aShareCalendarDate(now);
    if(planLoad)return planLoad;
    const plansDue=!plansAt||now<plansAt||now-plansAt>=60000;
    const observationsDue=observedDay!==day||!observationAt||now<observationAt||now-observationAt>=60000||
      observationsCachedGeneration!==observationGeneration;
    if(!plansDue&&!observationsDue)return;
    const generation=observationGeneration,requestedPlanGeneration=planGeneration;
    planLoad=(async()=>{
      if(plansDue)try{
        const archive=await readPlans();
        if(requestedPlanGeneration!==planGeneration)throw Error('计划读取期间已失效');
        if(!archive?.ok||!Array.isArray(archive.state?.plans))throw Error('原冻结计划档案不可用');
        plans=archive.state.plans.filter(p=>p?.decisionAuthority==='fayo-decision-center');
        plansAt=clock();plansError=null;
      }catch{plansError='原冻结计划档案不可读；计划观察与执行覆盖未知';}
      if(observationsDue)try{
        const value=await readObservations({day,now:clock()});
        cacheCommittedObservations(value,day,clock(),generation);
      }catch{observationError='原计划观察档不可读，不能确认缺档期间是否触发条件';}
    })().finally(()=>{planLoad=null;});
    return planLoad;
  }

  function classifications(market,equity) {
    const source=market?.classificationSnapshot;
    if(!source||!source.day||!Number.isSafeInteger(source.knownAt))return [];
    const day=String(source.day).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    return list(equity?.positions).flatMap(position=>{
      const fact=source.facts?.[position.symbol],themes=list(fact?.themes).filter(x=>typeof x==='string'&&x.trim());
      if(!themes.length)return [];
      return [{symbol:position.symbol,themes,source:'dabanke',sourceRecordId:day+'/'+position.symbol,
        version:hash([day,source.knownAt,position.symbol,themes]),day,knownAt:source.knownAt}];
    });
  }

  async function read({accountId='pool',code=null,actor=null}={}) {
    if(!['pool','pre'].includes(accountId))throw Error('未知原账户');
    await refreshEvidence();
    const missing=[],authorityChecks=[];
    let book=null,quotes={},equity=null,history=null,rules=null,actions=null,stress=null,research=null,market={},bookRead=false;
    try{if(!isPrimary())throw Error('副本');book=readBook(accountId);bookRead=true;
    }catch{missing.push('未取得该实例的原权威账户；副本估值不冒充主账本');
      if(isPrimary())authorityChecks.push({kind:'authority-unavailable',source:'original-paper-account-service',checkedAt:clock(),success:false});}
    let quotesRead=false;
    try{quotes=readQuotes();quotesRead=true;}catch{missing.push('原逐票报价不可用');
      authorityChecks.push({kind:'quote-reader-failed',source:'original-quote-reader',checkedAt:clock(),success:false});}
    const now=clock(),current=session(now);
    try{equity=buildAccountEquityEvidence({book,accountId,quotes,now});}catch{missing.push('权威账户权益证据无法核验');}
    if(bookRead)authorityChecks.push({kind:'authority-unavailable',source:'original-paper-account-service',checkedAt:now,success:true,
      recoveryConfirmed:Boolean(equity?.accountEpoch)&&equity?.cashMovements?.status==='reconciled'});
    if(quotesRead){
      const dataAt=latestUsableMarkAt(quotes,now);
      authorityChecks.push({kind:'quote-reader-failed',source:'original-quote-reader',checkedAt:now,success:true,
        dataAt,recoveryConfirmed:equity?.status==='complete'&&dataAt!==null});
    }
    if(equity?.accountEpoch)try{history=equityStore.read({accountId,accountEpoch:equity.accountEpoch,now,limit:500});}
    catch{missing.push('权益观察档缺失或损坏；禁止静默修复或从已结算曲线补造回撤');}
    try{rules=buildEffectiveRiskEvidence({book,quotes,now,calendar,accountId,automaticPolicy:readAutomaticPolicy(accountId)});}
    catch{missing.push('实际生效规则或风险占用证据不可核验');}
    try{
      const accountPlans=accountId==='pool'?plans:[];
      actions=buildRiskActionEvidence({book,plans:accountPlans,observations:accountId==='pool'?observations:[],quotes,now,calendar,
        continuous:current.continuous,originalExitChecks:readOriginalExitChecks(accountId,accountPlans,book,quotes,now),accountId});
      if(plansError&&accountId==='pool'){
        // Retain the original cached references for diagnosis, but a failed
        // authoritative plan read cannot authorize a new condition judgment.
        actions.missing=[...new Set([...actions.missing,plansError])];
        actions.items=actions.items.map(item=>!item.planId?item:{...item,status:'pending-reconciliation',
          condition:{status:'unknown',kind:null,price:null,source:null,quoteAt:null,observedAt:null},
          execution:{allowed:null,reason:plansError,evidenceStatus:'missing',checkedAt:now},
          missing:[...new Set([...item.missing,plansError])]});
      }
    }catch{missing.push('原风险动作和执行限制证据不可核验');}
    const holdingSymbols=equity?.accountEpoch?list(equity.positions)
      .filter(p=>Number.isSafeInteger(p.quantity)&&p.quantity>0).map(p=>p.symbol):[];
    try{research=readResearch(now,holdingSymbols);}catch{missing.push('原研究风险证据不可用');}
    try{market=readMarket(now);}catch{missing.push('原市场及分类回执不可用');}
    const classification=classifications(market,equity);
    try{stress=buildPortfolioStressEvidence({equity,classifications:classification,now});}
    catch{missing.push('组合压力测试缺少可核验的权益或分类输入');}
    // Extend the existing read-only report, not the original effective gate or
    // alert-clearance state. A failed optional projection cannot erase base stress.
    if(stress){
      try{stress.adversePaths=buildAdversePathEvidence({equity,rules,stress,now});}
      catch{stress.adversePaths={status:'unknown',reason:'ADVERSE_PATH_EVIDENCE_UNAVAILABLE',paths:[],canTrade:false};}
      try{stress.planOdds=buildPlanOddsEvidence({equity,actions,plans:accountId==='pool'&&!plansError?plans:[],now});}
      catch{stress.planOdds={status:'unknown',rows:[],canTrade:false};}
    }
    let alertView=null;
    if(equity?.accountEpoch)try{alertView=notifications.read({accountId,accountEpoch:equity.accountEpoch,actor});}
    catch{missing.push('原风险提醒记录不可核验，保留去重且不自动重发');}
    if(plansError&&accountId==='pool')missing.push(plansError);
    if(observationError&&accountId==='pool')missing.push(observationError);
    let system={},strategy=null;
    try{system=readSystem()||{};}catch{missing.push('原系统状态不可读取');}
    try{strategy=readStrategy();}catch{missing.push('上游策略风险结论不可读取，尚未取得校准或衰减证据');}
    if(status.lastError&&!Object.values(status.accountErrors).some(Boolean))missing.push(status.lastError);
    // Use exactly the original book read above; never fetch a second snapshot.
    const accountSafety=buildAccountSafetyRiskEvidence({book,accountId,now});
    let historicalQuoteCoverage=null;
    if(actor&&isPrimary()){
      try{historicalQuoteCoverage=require('../core/risk-workbench-close-coverage').riskWorkbenchCloseCoverage(readHistoricalQuotes(now),now);}
      catch{ /* The optional historical source leaves original risk evidence intact. */ }
    }
    const report=buildRiskWorkbench({accountId,now,equity,equityHistory:history,rules,actions,stress,research,market,accountSafety,
      includeOriginalReadFacts:Boolean(actor),historicalQuoteCoverage,
      classifications:classification,strategy,alerts:alertView,
      planAlerts:accountId==='pool'&&!plansError&&!observationError?planAlerts:[],system:{...system,replica:!isPrimary(),authorityChecks,missing:[...list(system.missing),...missing],
        observationHealth:['pool','pre'].filter(id=>status.accountChecks[id]!==null).map(id=>({accountId:id,
          error:status.accountErrors[id],checkedAt:status.accountChecks[id],summary:status.lastError}))}});
    report.runtime={...status,accountErrors:{...status.accountErrors},accountChecks:{...status.accountChecks},
      plansObservedAt:plansAt||null,observationsReadAt:observationAt||null,
      privateChannel:privateReady()?'configured':'unconfigured',notificationSource:'original-private-push-queue',
      notificationDedupAudit:notificationDedupAuditReadout(alertView,now)};
    return filterRiskWorkbench(report,code);
  }

  function observePlans(result) {
    const records=list(result?.records);if(!records.length)return;
    // This callback runs before the original store append. It can invalidate
    // the persisted view, but cannot turn a preview into stored trigger history.
    observationGeneration++;
  }
  function receipt(key,deliveryId,result) {
    try{notifications.recordReceipt({...key,deliveryId,...normalizeRiskReceipt(result)});}
    catch{status.lastError='投递回执尚未持久确认，原预留保留且不自动重发';}
  }
  // Capture before asynchronous evidence reads. Rechecking only the current
  // channel at enqueue time could redirect a prior event after a handover.
  function recipientKey(judgedAt) {
    if(typeof readDeliveryIdentity!=='function')return null;
    try{
      const epoch=noticeAuthorityVersion(),now=clock(),event={judgedAt};
      if(!Number.isSafeInteger(now)||!Number.isSafeInteger(judgedAt)||judgedAt>now)return null;
      const {deliveryIdentitySnapshot}=require('./assistant-catalog-rule-adapter');
      const identity=deliveryIdentitySnapshot(readDeliveryIdentity(event,{now}),event,now);
      return identity&&epoch===noticeAuthorityVersion()?digest([epoch,identity]):null;
    }catch{return null;}
  }
  function dispatch(report,risk,{planAlert=false,originalAlert=null,recipient}={}) {
    const {alertIdentityMatches,queuedPlanMatches}=require('../core/fayo-queued-plan-evidence');
    const queuedGeneration=planGeneration;
    const queuedAuthority=noticeAuthorityVersion();
    if(!recipient||!report.accountEpoch||!isPrimary()||!privateReady())return false;
    // The aggregate valuation row stays visible in the station. Per-security
    // quote causes and actual rule rows own their existing private reminders;
    // a second summary clearance must not consume their ordinary cooldown.
    if(risk.rootCauseId==='account/valuation')return false;
    const isPlanRisk=Boolean(risk.references?.planId)||risk.rootCauseId.startsWith('plan/');
    if(isPlanRisk&&(planEnabled()!==true||plansError||observationError||!plansAt||planLoad))return false;
    if(planAlert&&!alertIdentityMatches(risk,originalAlert,plans.find(p=>p.id===risk.references?.planId),planObserver.planVersion))return false;
    // The original plan observer remains the single owner of active condition
    // alerts. Its callback runs only after its trigger ID has been committed.
    if(isPlanRisk&&risk.status!=='resolved'&&!planAlert)return false;
    const now=clock();
    // These notifications report facts; unknown/stale data never generates a
    // fresh stop/exit signal. The old transport applies all its own gates too.
    if(!['available','conflict'].includes(risk.evidenceStatus)||risk.status==='unknown')return false;
    if(!Number.isSafeInteger(now)||now<=0||now>=8e15)return false;
    if(risk.priceDependent&&(!Number.isSafeInteger(risk.sourceAt)||risk.sourceAt<=0||now<risk.sourceAt||now-risk.sourceAt>15000||!session(now).continuous))return false;
    if(!planAlert&&risk.status!=='resolved'&&!['warning','critical'].includes(risk.severity))return false;
    const key={accountId:report.account.id,accountEpoch:report.accountEpoch};
    const group=notifications.read(key).groups.find(row=>row.rootCauseId===risk.rootCauseId);
    if(!group||group.observationGap||group.status!==risk.status||
      !group.risks.some(row=>digest(row)===digest(normalizeRisk(risk,now))))return false;
    const eventAt=planAlert?originalAlert.observedAt:group.events.at(-1)?.at;
    const sameOwner=()=>recipientKey(eventAt)===recipient;
    if(!sameOwner())return false;
    const expectedRiskFingerprint=digest(group.risks);
    const reservation=notifications.reserveDelivery({...key,rootCauseId:risk.rootCauseId,eventId:group.notificationEventId,
      expectedRiskFingerprint});
    if(!reservation.reserved)return false;
    const beforeSend=()=>{
      const at=clock();if(!Number.isSafeInteger(at)||at<now||at>=8e15)return {ok:false,why:'风险通知时钟无效或倒退'};
      if(noticeAuthorityVersion()!==queuedAuthority||!isPrimary()||!privateReady()||!sameOwner())return {ok:false,why:'原主实例或私密通道授权已变化'};
      if(isPlanRisk&&(planEnabled()!==true||plansError||observationError||!plansAt||planLoad||queuedGeneration!==planGeneration))return {ok:false,why:'原计划观察已停用、版本失效或档案证据不可读'};
      try{
        const view=notifications.read(key),latest=view.groups.find(row=>row.rootCauseId===risk.rootCauseId);
        if(!queuedRiskEvidenceMatches(latest,reservation,expectedRiskFingerprint)||latest.status!==risk.status)
          return {ok:false,why:'风险已更新、静音或观察缺档，原排队消息不再外发'};
        const book=readBook(key.accountId);let quotes={},quoteReadFailed=false;
        try{quotes=readQuotes();}catch{quoteReadFailed=true;}
        const current=buildAccountEquityEvidence({book,accountId:key.accountId,quotes,now:at});
        if(current.accountEpoch!==key.accountEpoch)return {ok:false,why:'原账户期间已变化'};
        if(['account/reconciliation','account/defensive-control'].includes(risk.rootCauseId)){
          const fresh=buildAccountSafetyRiskEvidence({book,accountId:key.accountId,now:at}).risks.find(row=>row.rootCauseId===risk.rootCauseId);
          if(!fresh||fresh.status!==risk.status||fresh.evidenceStatus!=='available'||
             fresh.authorityEvidence?.exceeded!==risk.authorityEvidence?.exceeded)
            return {ok:false,why:'原账户对账或防御状态已变化，旧提醒不再外发'};
          if(risk.rootCauseId==='account/defensive-control'){
            if(!risk.references?.defensiveReceipt||fresh.references.defensiveReceipt!==risk.references.defensiveReceipt||
               risk.status==='resolved'&&fresh.recoveryEvidence?.confirmed!==true)
              return {ok:false,why:'原防御事件或批准解除回执已经变化'};
          }else if(fresh.references.inputVersion!==risk.references?.inputVersion)
            return {ok:false,why:'原对账的权威账本快照已变化，须重新核验'};
        }
        // An actual reader exception can be reported without consuming its
        // nonexistent price. Recheck that same exception and the original
        // account period; this grants no trading or holding-risk exemption.
        if(risk.authorityEvidence?.kind==='quote-reader-failed'){
          if(risk.status==='active'&&!quoteReadFailed)return {ok:false,why:'原报价读取故障已变化，旧故障通知暂停'};
          if(risk.status==='resolved'&&(quoteReadFailed||current.status!=='complete'||
            !Number.isSafeInteger(risk.riskContract?.dataAt)||risk.riskContract.dataAt<=0||
            (latestUsableMarkAt(quotes,at)??0)<risk.riskContract.dataAt))
            return {ok:false,why:'原报价链尚无完整有效恢复证据'};
        }else if(quoteReadFailed)return {ok:false,why:'原报价读取失败，不能复核旧价格通知'};
        if(risk.rootCauseId.startsWith('rule/')){
          const effective=buildEffectiveRiskEvidence({book,quotes,now:at,calendar,accountId:key.accountId,
            automaticPolicy:readAutomaticPolicy(key.accountId)});
          const rule=effective.rules.find(row=>row.id===risk.references?.ruleId);
          if(!rule||effective.policyVersion!==risk.references?.policyVersion||rule.enabled!==true||
            rule.configurationStatus!=='active'||rule.evidenceStatus!=='available'||
            !Number.isFinite(rule.used)||(risk.status==='active'?rule.exceeded!==true:rule.exceeded!==false))
            return {ok:false,why:'原生效规则或占用已变化，旧超限或解除提示不再外发'};
        }
        if(risk.status==='resolved'&&!risk.priceDependent&&risk.rootCauseId.startsWith('quote/')&&risk.references?.kind==='position-valuation'){
          const code=risk.object.id,quote=quotes[code];
          const effective=buildEffectiveRiskEvidence({book,quotes,now:at,calendar,accountId:key.accountId,
            automaticPolicy:readAutomaticPolicy(key.accountId)});
          const activeSymbols=effective.occupancy.activeOrderSymbols;
          if(current.positions.some(position=>position.symbol===code&&position.quantity>0)||
            !Array.isArray(activeSymbols)||activeSymbols.includes(code))
            return {ok:false,why:'原账户已重新出现该票持仓或未完成委托，旧估值适用性解除不再外发'};
          if(quote?.sourceConflict===true||quote?.conflict===true||
            list(readMarket(at)?.conflicts).some(row=>row?.code===code&&/conflict|ambiguous/.test(row.status||'')))
            return {ok:false,why:'该票仍有独立来源冲突，持仓变化不解除市场证据风险'};
        }
        if(risk.status==='resolved'&&risk.rootCauseId.startsWith('theme/')){
          const market=readMarket(at),freshStress=buildPortfolioStressEvidence({equity:current,
            classifications:classifications(market,current),now:at}),theme=risk.rootCauseId.slice('theme/'.length);
          if(freshStress.current!==true||freshStress.asOf!==at||freshStress.status!=='observed'||
            freshStress.classificationCoverage.classified!==freshStress.classificationCoverage.positions||
            freshStress.classifications.some(row=>row.status!=='available')||freshStress.missing.length||
            freshStress.groups.some(group=>group.theme===theme&&group.positionCount>=2))
            return {ok:false,why:'当前题材分类或持仓重新出现重叠或证据缺口，旧解除提示暂停'};
        }
        if(isPlanRisk&&risk.priceDependent){
          const plan=plans.find(row=>row.id===risk.references?.planId),kind=risk.references?.kind;
          if(!plan||!['entry','stop','target'].includes(kind))return {ok:false,why:'原冻结计划或条件引用缺失'};
          const day=aShareCalendarDate(at),quote=quotes[plan.code];
          if(quote?.sourceConflict===true||quote?.conflict===true)return {ok:false,why:'原计划报价来源已出现冲突，暂停依赖该价格的通知'};
          planObserver.quoteEvidence(quote,plan.code,day,at);
          if(!require('../core/fayo-queued-plan-evidence').planNoticeCurrent(quote,at))
            return {ok:false,why:'原计划报价已过期或禁止通知'};
          const context=planObserver.planLedgerContext(book,plan,at);
          if(context.ambiguous||!context.current||quote.quoteAt<Date.parse(plan.frozenAt))return {ok:false,why:'原计划持仓批次或报价尚未核对'};
          if(planAlert&&!queuedPlanMatches({risk,alert:originalAlert,plan,context,quote,versionOf:planObserver.planVersion,queuedGeneration,currentGeneration:planGeneration,now:at}))return {ok:false,why:'原触发、冻结版本、成交批次或报价已变化'};
          if(planAlert&&kind!=='entry')planObserver.assertPostEntryQuote(context,quote.quoteAt);
          const stillTriggered=kind==='entry'?context.entry===null&&day===plan.intendedDate&&quote.price>=plan.entryMin&&quote.price<=plan.entryMax:
            context.entry!==null&&context.remaining>0&&(kind==='stop'?quote.price<=plan.stop:quote.price>=plan.target);
          if(risk.status==='active'&&!stillTriggered||risk.status==='resolved'&&stillTriggered)
            return {ok:false,why:'原计划已有更新报价或持仓，旧触发或解除条件不再成立'};
        }else if(isPlanRisk&&risk.status==='resolved'){
          const plan=plans.find(row=>row.id===risk.references?.planId);
          if(!plan)return {ok:false,why:'原已退出计划引用不可核对'};
          const context=planObserver.planLedgerContext(book,plan,at);
          if(context.ambiguous||!context.entry||context.entry.eventId!==risk.references?.entryEventId||
            context.remaining!==0||!Number.isSafeInteger(context.closedAt)||context.closedAt!==risk.sourceAt)
            return {ok:false,why:'原计划退出证据已出现关联缺口，旧完成提示不再外发'};
        }else if(risk.priceDependent){
          if(risk.status==='resolved'&&risk.references?.kind==='source-consensus'){
            const diagnostic=list(readMarket(at)?.conflicts).find(row=>row?.code===risk.object.id);
            const gate=require('../core/intelligence-research').decisionCrosscheckGate(diagnostic,
              {code:risk.object.id,day:aShareCalendarDate(at),now:at});
            const checkedAt=typeof diagnostic?.checkedAt==='number'?diagnostic.checkedAt:Date.parse(diagnostic?.checkedAt||'');
            if(diagnostic?.status!=='sources-agree-unverified'||gate.status!=='observed-agreement'||gate.canAdmit!==true||
              !Number.isSafeInteger(checkedAt)||checkedAt<risk.sourceAt||checkedAt>at||at-checkedAt>15000)
              return {ok:false,why:'原多源一致性回执缺失、失效或再次分歧，单源报价不解除此前来源冲突'};
          }else if(risk.evidenceStatus==='conflict'){
            // A conflict warning reports the conflict itself. Recheck that
            // diagnostic instead of requiring its unusable price to pass.
            const conflict=list(readMarket(at)?.conflicts).find(row=>row?.code===risk.object.id&&/conflict|ambiguous/.test(row.status||''));
            const checkedAt=typeof conflict?.checkedAt==='number'?conflict.checkedAt:Date.parse(conflict?.checkedAt||'');
            if(!Number.isSafeInteger(checkedAt)||checkedAt>at||at-checkedAt>15000||checkedAt<risk.sourceAt)
              return {ok:false,why:'原来源冲突回执已更新、缺失或过期，旧通知暂停'};
          }else if(risk.object.type==='account'){
            if(current.status!=='complete')return {ok:false,why:'当前账户估值重新出现覆盖缺口，不能发送旧解除提示'};
          }else if(risk.object.type==='security'){
            const quote=quotes[risk.object.id];
            if(quote?.sourceConflict===true||quote?.conflict===true)return {ok:false,why:'当前报价来源冲突，旧价格通知暂停'};
            const fresh=planObserver.quoteEvidence(quote,risk.object.id,aShareCalendarDate(at),at);
            if(fresh.canNotify===false)return {ok:false,why:'当前报价禁止通知'};
            if(fresh.quoteAt<risk.sourceAt)return {ok:false,why:'当前报价早于原风险观察，不能复核旧通知'};
          }else return {ok:false,why:'该价格风险缺少可复核的原报价对象'};
        }
      }catch{return {ok:false,why:'原账户证据无法核验'};}
      if(risk.priceDependent&&(!session(at).continuous||at<risk.sourceAt||at-risk.sourceAt>15000))return {ok:false,why:'风险观察原始报价或时段已失效'};
      if(noticeAuthorityVersion()!==queuedAuthority||!isPrimary()||!privateReady()||!sameOwner())return {ok:false,why:'原风险消息复核期间授权已变化'};
      return {ok:true};
    };
    // Keep the original plan observer's quota classification and trigger IDs.
    // Only a verified active plan alert with its original buy event qualifies
    // as holding risk; a generic risk card must not acquire that exemption.
    const originalPlanAlert=planAlert&&risk.status==='active'&&risk.references?.alertId&&
      ['entry','stop','target'].includes(risk.references?.kind);
    const holdingRisk=originalPlanAlert&&risk.references.kind!=='entry'&&Boolean(risk.references.entryEventId);
    const title=originalPlanAlert?(holdingRisk?'持仓风控·计划条件观察':'计划条件观察'):
      `风险工作台 · ${risk.status==='resolved'?'解除观察':risk.severity==='critical'?'关键风险':'风险观察'}`;
    const message=`═══ ${title} ═══\n`+
      `${report.account.label} · ${risk.object.label||risk.object.id}\n${risk.facts.join('\n')}\n`+
      `影响：${risk.impact}\n当前限制：${risk.restrictions.join('；')||'未附加新限制，沿用原门禁'}\n`+
      `检查：${risk.checks.join('；')}\n解除条件：${risk.releaseConditions.join('；')}\n`+
      `来源：${risk.source} · ${risk.sourceAt?new Date(risk.sourceAt).toISOString():'时点未知'}\n条件观察、订单提交及实际成交分别核对，成交以原账本为准。`;
    try{
      const accepted=sendPrivate(message,{private:true,sseEdit:true,beforeSend,
        ...(originalPlanAlert?{planNotice:{accountEpoch:key.accountEpoch,deliveryId:reservation.deliveryId,
          observationId:risk.references.observationId,alertId:risk.references.alertId,code:risk.object.id,
          kind:risk.references.kind,quoteAt:risk.sourceAt}}:{}),
        onReceipt:result=>receipt(key,reservation.deliveryId,result),
        signalRefs:typeof risk.object.id==='string'&&/^\d{6}$/.test(risk.object.id)?[{code:risk.object.id,
          type:originalPlanAlert?'plan-'+risk.references.kind:'risk-'+risk.category,ts:risk.sourceAt,
          signalId:originalPlanAlert?risk.references.alertId:hash([key,risk.rootCauseId,reservation.eventId])}]:[]});
      if(accepted===false)receipt(key,reservation.deliveryId,{blocked:true});
      else if(accepted!==true)receipt(key,reservation.deliveryId,{status:'unknown'});
      return accepted===true;
    }catch{receipt(key,reservation.deliveryId,{status:'unknown'});return false;}
  }

  async function sendPlanAlert(alert) {
    if(!isPrimary()||planEnabled()!==true)return false;
    try{
      if(!alert||alert.day!==aShareCalendarDate(clock()))return false;
      // The observation callback also feeds the display cache before the
      // original append has committed. Only the persisted original record and
      // trigger authorize a notification reservation; the cache is not proof.
      const generation=observationGeneration,recipient=recipientKey(alert.observedAt);
      const persisted=await readObservations({day:alert.day,now:clock()});
      const committedRecord=list(persisted?.records).find(row=>row.fingerprint===alert.observationId);
      if(!committedRecord||!list(persisted?.alerts).some(row=>digest(row)===digest(alert)))return false;
      cacheCommittedObservations(persisted,alert.day,clock(),generation);
      const report=await read({accountId:'pool'}),now=clock();
      if(!report.accountEpoch||!isPrimary()||planEnabled()!==true||plansError||observationError||!alert||alert.day!==aShareCalendarDate(now)||
          !require('../core/fayo-queued-plan-evidence').planNoticeCurrent(alert,now))return false;
      const plan=plans.find(row=>row.id===alert.planId),record=observations.find(row=>row.fingerprint===alert.observationId);
      if(!plan||!record)return false;
      if(digest(record)!==digest(committedRecord))return false;
      planObserver.validateObservation(record,{now,plan,day:alert.day});
      if(!planObserver.alertsForRecord(record).some(row=>digest(row)===digest(alert)))return false;
      const derived=riskForPlanAlert(alert),risk=report.risks.find(r=>r.rootCauseId===derived.rootCauseId)||derived;
      if(risk.status!=='active'||!require('../core/fayo-queued-plan-evidence').alertIdentityMatches(risk,alert,plan,planObserver.planVersion))return false;
      notifications.observe({accountId:'pool',accountEpoch:report.accountEpoch,risks:[risk],observedAt:now,complete:false});
      return dispatch(report,risk,{planAlert:true,originalAlert:{...alert},recipient});
    }catch{status.lastError='计划风险提醒证据无法核验，原观察保留且不补发未知条件';return false;}
  }
  async function tick() {
    if(busy||!isPrimary())return snapshotStatus();busy=true;status.running=true;
    status.lastAttemptAt=clock();const attempt=++status.attemptSequence,completed=new Set();
    try{
      status.privateChannel=privateReady()?'configured':'unconfigured';
      const recipient=status.privateChannel==='configured'?recipientKey(status.lastAttemptAt):null;
      for(const accountId of ['pool','pre']){
        if(!isPrimary())break;
        try{
        const report=await read({accountId});
        if(!isPrimary())break;
        if(!report.accountEpoch)throw Error('原账户期间无法核验');
        // Sampling retains an explicit cadence; reads and page refreshes never
        // create observations or earn continuity that was not observed.
        const last=samples.get(accountId);
        if(!last||clock()-last.at>=15000||last.revision!==report.accountRevision||last.epoch!==report.accountEpoch){
          equityStore.append({evidence:report.equity});samples.set(accountId,{at:clock(),revision:report.accountRevision,epoch:report.accountEpoch});
        }
        const view=notifications.observe({accountId,accountEpoch:report.accountEpoch,risks:report.risks,observedAt:clock(),complete:true});
        const candidates=new Set(list(view.notificationCandidates).map(g=>g.rootCauseId));
        for(const risk of report.risks)if(candidates.has(risk.rootCauseId))dispatch(report,risk,{recipient});
        status.accountErrors[accountId]=null;completed.add(accountId);
        }catch{status.accountErrors[accountId]=accountId+' 派生风险观察未完成；保留原账户、原门禁和已预留通知记录';}
        status.accountChecks[accountId]=clock();
      }
      status.lastError=Object.values(status.accountErrors).filter(Boolean).join('；')||null;
      const finishedAt=clock();
      if(!status.lastError&&isPrimary()&&completed.size===2&&Number.isSafeInteger(status.lastAttemptAt)&&
         Number.isSafeInteger(finishedAt)&&finishedAt>=status.lastAttemptAt&&['pool','pre'].every(id=>
           Number.isSafeInteger(status.accountChecks[id])&&status.accountChecks[id]>=status.lastAttemptAt&&status.accountChecks[id]<=finishedAt)){
        status.lastObservedAt=finishedAt;status.completedSequence=attempt;
      }
    }catch{status.lastError='原风险观察状态暂不可用';}
    finally{busy=false;status.running=false;}
    return snapshotStatus();
  }
  async function update(input,{actor,authorized=()=>false}={}) {
    const permitted=()=>{if(typeof authorized!=='function'||authorized()!==true)throw Error('当前编辑授权已失效，提醒状态未修改');};
    permitted();
    if(!isPrimary())throw Error('副本只读，提醒状态须由原主实例更新');
    if(!input||!['view','mute'].includes(input.action)||!['pool','pre'].includes(input.accountId))throw Error('提醒操作无效');
    const report=await read({accountId:input.accountId,actor});
    permitted();
    if(!report.accountEpoch||input.accountEpoch!==report.accountEpoch)throw Error('账户期间已变化，请重新读取');
    const common={accountId:input.accountId,accountEpoch:report.accountEpoch,actor,expectedRevision:input.expectedRevision};
    permitted();
    if(input.action==='view')return notifications.markViewed({...common,rootCauseId:input.rootCauseId});
    return notifications.setMuted({...common,rootCauseId:input.rootCauseId,classification:input.classification,mutedUntil:input.mutedUntil});
  }
  function originalObservations(accountId) {
    if(!['pool','pre'].includes(accountId)||!isPrimary())throw Error('原主实例账户观察不可用');
    const authority=noticeAuthorityVersion(),book=readBook(accountId);
    const {accountEpochOf}=require('../core/account-equity-evidence');
    const accountEpoch=accountEpochOf(book,accountId);
    // This is the original validated lifecycle reader, not read(), refresh,
    // tick or a new valuation. A page read cannot create a risk observation.
    const view=notifications.read({accountId,accountEpoch});
    const current=readBook(accountId);
    if(!isPrimary()||noticeAuthorityVersion()!==authority||accountEpochOf(current,accountId)!==accountEpoch||
      current.fingerprint!==book.fingerprint)throw Error('读取期间原账户或主实例授权已变化');
    const positionCodes=Object.entries(book.account.positions).filter(([code,row])=>/^\d{6}$/.test(code)&&
      Number.isSafeInteger(row?.quantity)&&row.quantity>0).map(([code])=>code);
    return {accountKind:'paper',accountId,accountEpoch,accountRevision:book.revision,positionCodes,
      updatedAt:view.updatedAt,groups:view.groups,authorizesDelivery:false,canTrade:false};
  }
  return {read,tick,update,observePlans,sendPlanAlert,originalObservations,
    invalidate:()=>{plansAt=0;planGeneration++;plansError='原冻结计划已失效，须重新读取';},status:snapshotStatus};
}
module.exports={createRiskWorkbenchRuntime};
