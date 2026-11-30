'use strict';

const path = require('node:path');
const {digest} = require('../core/research-workspace-store');
const {createParticipationMonitorStore,evaluatePosition,planOfRecord} = require('../core/participation-monitor');
const {createRiskAlertLifecycle,normalizeRiskReceipt} = require('../core/risk-alert-lifecycle');
const {quoteUseEligibility} = require('../core/quote-observation-view');
const list = x => Array.isArray(x) ? x : [];
const clone = x => structuredClone(x);
const time = x => typeof x === 'string' ? Date.parse(x) : x;
const KEY = Object.freeze({accountId:'user-confirmed-manual', accountEpoch:'original-manual-journal-v1'});

function riskFromAlert(alert, position, manualRevision) {
  const sourceAt=alert.sourceAt, name=position?.name||alert.symbol||'计划';
  return {id:alert.id,rootCauseId:'actual/'+(alert.positionId||alert.planId)+'/'+alert.kind,
    category:alert.positionId?'confirmed-position':'participation-plan',
    object:{type:alert.positionId?'actual-position':'participation-plan',id:alert.positionId||alert.planId,label:name},
    severity:alert.level||'info',evidenceStatus:'available',status:'active',
    executionStatus:alert.restrictions?.length?'restricted-or-unconfirmed':'user-action-unconfirmed',
    sourceAt,source:alert.source||'frozen-participation-plan',priceDependent:alert.priceDependent===true,
    facts:[alert.description,...(alert.price!==null&&alert.price!==undefined?['首次触发记录价 '+alert.price]:[]),
      ...(alert.firstSourceAt?['原始触发报价时间 '+new Date(alert.firstSourceAt).toISOString()]:[]),
      ...(alert.threshold!==null&&alert.threshold!==undefined?['冻结条件线 '+alert.threshold]:[])],
    impact:'研究及风险提醒。触发、通知和用户实际成交分别记录；不保证成交价或收益。',
    restrictions:list(alert.restrictions),checks:['核对原计划版本与最新实际成交','以用户实际确认成交更新持仓'],
    releaseConditions:['风险事实保留，实际退出须有用户确认的卖出成交'],
    firstKnowableAt:alert.at||sourceAt,dataAt:sourceAt,
    sources:[{source:'original-condition-trigger',sourceAt:alert.firstSourceAt||sourceAt},
      ...(alert.currentConditionConfirmedAt?[{source:'current-original-quote-recheck',sourceAt:alert.currentConditionConfirmedAt}]:[])],
    references:{planId:alert.planIds?.[0]||alert.planId||'',policyVersion:alert.planVersions?.join(',')||String(alert.planVersion||1),
      kind:alert.kind,inputVersion:digest([alert.id,alert.at,position?.evidenceRevision??null,alert.price,alert.threshold,alert.currentThreshold??null])},
    canTrade:false};
}

function createParticipationLifecycleRuntime({root,clock=Date.now,isPrimary=()=>false,readManual,readManualHead,readCandidates=()=>[],
  readQuotes=()=>({}),readSignals=()=>[],readRiskFacts=()=>[],readLegacyPreferences=()=>[],calendar,
  session=()=>({continuous:false}),privateReady=()=>false,notificationAllowed=()=>({ok:false,reason:'未配置原私密授权'}),
  sendPrivate=()=>false,authorityVersion=()=>0,store,notifications}={}) {
  const stateStore=store||createParticipationMonitorStore({root:path.join(root,'monitor'),clock,canWrite:isPrimary});
  const notices=notifications||createRiskAlertLifecycle({root:path.join(root,'alerts'),clock,canWrite:isPrimary});
  let running=null,latest=null,lastError=null,readFailure=null;
  function safeCandidates() {
    const rows=readCandidates();
    if(!Array.isArray(rows)||rows.length>1000)throw Error('候选计划范围无法核验');
    const stored=Object.values(stateStore.read().candidatePlans||{}),unique=new Map();
    for(const p of [...stored,...rows])if(!unique.has(p.planId)||unique.get(p.planId).planVersion<p.planVersion)unique.set(p.planId,p);
    const saved=stateStore.read(),signals=signalMap(saved);
    return [...unique.values()].map(p=>{
      const observed=saved.planStates[p.planId+':'+p.planVersion];
      return {...clone(p),...(observed?{state:observed.state,stateLabel:observed.stateLabel,stateReason:observed.reason,
        canParticipate:false,...(observed.gapAboveLimit?{gapAboveLimit:true}:{})}:{}),
        ...(['withdrawn','invalid','superseded'].includes(signals[p.signalId]?.status)?{state:'invalid',stateLabel:'计划失效',
          stateReason:signals[p.signalId].reason,canParticipate:false}:{}),candidateKey:digest([p.planId,p.planVersion,p.signalId,p.dataAt])};
    });
  }
  async function manualView() {
    const value=await readManual();
    if(!value||!Array.isArray(value.plans)||!Array.isArray(value.positions)||!Number.isSafeInteger(value.revision))throw Error('原人工执行档案或持仓投影不可用');
    return value;
  }
  function visible(state, manual, candidates) {
    const view=notices.read(KEY), positions=Object.values(state.positions).map(p=>{
      const actual=manual.positions.find(row=>row.positionId===p.positionId),stale=p.quantity>0&&
        (!Number.isSafeInteger(p.currentQuoteAt)||clock()-p.currentQuoteAt>15000||clock()<p.currentQuoteAt||actual?.quantity!==p.quantity||actual?.lastFillAt>p.currentQuoteAt);
      return {...p,...(stale?{quoteStatus:'degraded',currentPrice:null,unrealizedPnlCents:null,valuationKind:'last-observation-not-current'}:{}),
        ...preferences(actual||{positionId:p.positionId,symbol:p.symbol},state)};
    });
    const groups=view.groups.map(group=>{
      const n=group.notification,admission=state.deliveryAdmissions?.[n?.deliveryId];
      if(!n?.deliveryId)return group;
      const noAdmission=n.status==='queued'&&!admission?.queuedAt;
      return {...group,notification:{...n,...(noAdmission?{status:'reserved'}:{}),
        ...(admission?.status==='not-queued'?{status:'not-queued'}:{}),
        queueAdmittedAt:admission?.queuedAt??null,queueStatus:admission?.status??'unconfirmed',
        reservedAt:n.queuedAt,queuedAt:admission?.queuedAt??null}};
    });
    const deliveries=groups.flatMap(group=>{
      const n=group.notification;if(!n?.deliveryId)return [];
      return [{...n,id:n.deliveryId,eventId:group.notificationEventId,positionId:group.risks[0]?.object?.type==='actual-position'?group.risks[0].object.id:null,
        label:group.risks[0]?.facts?.[0]||'',rootCauseId:group.rootCauseId}];
    });
    return {candidates,manual,monitor:{revision:state.revision,status:lastError?'degraded':latest?'observed':'not-yet-observed',
      lastError,observedAt:latest?.observedAt||null,positions,plans:Object.values(state.planStates),
      alerts:groups,deliveries,preferences:state.preferences,settings:state.settings,settingsHistory:state.settingsHistory,
      signalUpdates:state.signalUpdates,signalUpdateHistory:state.signalUpdateHistory||[],
      notificationSource:'original-private-push-queue',privateChannel:privateReady()?'configured':'unavailable',
      brokerVerified:false,canTrade:false,preferenceMeaning:{muted:'暂停本持仓期私密外发，风险事实与站内记录继续保留',
        locked:'只提醒，不产生操作；锁仓不会消除已触发风险或放宽保护线'}}};
  }
  async function read() {
    const manual=await manualView(),state=stateStore.read(),candidates=safeCandidates();
    return visible(state,manual,candidates);
  }
  function signalMap(state) {
    const out={...state.signalUpdates};
    for(const signal of list(readSignals())) {
      if(!signal||typeof signal.signalId!=='string'||!Number.isSafeInteger(time(signal.knownAt))||time(signal.knownAt)>clock())continue;
      if(!out[signal.signalId]||time(out[signal.signalId].knownAt)<time(signal.knownAt))out[signal.signalId]=signal;
    }
    return out;
  }
  function currentSignal(plan,signals) {
    const next=signals[plan.signalId];
    return next?{...plan.signal,...next,signalVersion:next.signalVersion??next.version??plan.signalVersion,
      ...(next.status==='invalid'?{invalidated:true}:{})}:plan.signal;
  }
  function preferences(position,state) {
    const legacy=list(readLegacyPreferences()).find(row=>row.code===position.symbol)||{};
    // A saved lifecycle override changes only this actual holding period. Old
    // preferences remain untouched and are inherited until explicitly edited.
    return {muted:legacy.muted===true||legacy.mute===true,locked:legacy.locked===true,...state.preferences[position.positionId]};
  }
  function allRisks(state,manual) {
    const byId=new Map(manual.positions.map(p=>[p.positionId,p])),risks=[];
    for(const observed of Object.values(state.positions)) {
      const position=byId.get(observed.positionId);if(!position||position.quantity<=0)continue;
      for(const alert of observed.alerts||[])risks.push(riskFromAlert(alert,position,manual.revision));
    }
    const heldPlans=new Set(manual.positions.filter(p=>p.quantity>0).flatMap(p=>list(p.planRefs).map(ref=>ref.planId)));
    for(const item of Object.values(state.planStates))if(!heldPlans.has(item.planId))for(const alert of list(item.alerts))risks.push(riskFromAlert(alert,null,manual.revision));
    return risks;
  }
  function receipt(deliveryId,result) {
    try {
      const normalized=normalizeRiskReceipt(result);
      if(result?.notSent===true||normalized.status==='gateway-rejected')stateStore.update(state=>{
        const admission=state.deliveryAdmissions?.[deliveryId];
        if(admission&&!admission.queuedAt){admission.status='not-queued';admission.updatedAt=clock();}
      });
      notices.recordReceipt({...KEY,deliveryId,...normalized});
    }
    catch { lastError='投递回执未能持久确认，保留预留并停止自动重发'; }
  }
  function dispatch(risk,manual,state) {
    if(!isPrimary()||!privateReady()||risk.evidenceStatus!=='available')return;
    const isPosition=risk.object.type==='actual-position',position=manual.positions.find(p=>p.positionId===risk.object.id);
    const observation=isPosition?state.positions[risk.object.id]:null;
    if(isPosition&&(!position||position.quantity<=0||preferences(position,state).muted))return;
    const permission=notificationAllowed({risk,position,manual,state});
    if(permission?.ok!==true)return;
    const group=notices.read(KEY).groups.find(g=>g.rootCauseId===risk.rootCauseId);
    if(!group||group.muted||group.observationGap)return;
    const now=clock();
    if(risk.priceDependent&&(!session(now).continuous||now<risk.sourceAt||now-risk.sourceAt>15000))return;
    const authority=authorityVersion(),journalHead=manual.headHash;
    const beforeSend=()=>{
      try {
        if(!isPrimary()||authority!==authorityVersion()||!privateReady())return {ok:false,why:'主实例或私密通道授权已变化'};
        // The source journal may have changed while this message waited. Its
        // synchronous source fingerprint is provided by the adapter, or the
        // most recent completed monitor view must still match exactly.
        if(!latest||latest.manualHead!==journalHead||readFailure||
          typeof readManualHead!=='function'||readManualHead()!==journalHead)return {ok:false,why:'原成交档案已有变化或无法核验'};
        const current=stateStore.read();
        const currentPosition=latest.manual.positions.find(p=>p.positionId===risk.object.id);
        if(isPosition&&(!currentPosition||currentPosition.quantity<=0||preferences(currentPosition,current).muted))return {ok:false,why:'持仓已退出、变更或静音'};
        if(notificationAllowed({risk,position:currentPosition,manual:latest.manual,state:current})?.ok!==true)return {ok:false,why:'当前订阅或私密偏好不允许发送'};
        if(isPosition&&current.positions[risk.object.id]?.priceAdjustmentRevision!==observation?.priceAdjustmentRevision)
          return {ok:false,why:'持仓价格基准已调整，暂停旧基准通知'};
        const active=notices.read(KEY).groups.find(g=>g.rootCauseId===risk.rootCauseId);
        if(!active||active.notificationEventId!==group.notificationEventId||active.muted||active.observationGap)return {ok:false,why:'原提醒已更新或观察中断'};
        if(risk.references.kind.startsWith('event-')){
          const id=risk.references.kind.slice(6),fact=list(readRiskFacts(clock(),latest.manual)).find(f=>f.id===id&&
            (f.code===currentPosition?.symbol||f.symbol===currentPosition?.symbol||list(f.codes).includes(currentPosition?.symbol)||f.scope==='market'));
          if(!fact||!list(fact.evidence).length||time(fact.knownAt)>clock()||fact.expiresAt&&time(fact.expiresAt)<clock()||
            risk.facts[0]!==fact.description)return {ok:false,why:'原公司、板块或市场事件已撤回、替换或过期'};
        }
        if(risk.references.kind.startsWith('signal-')){
          const next=evaluatePosition(currentPosition,latest.manual.plans,current.positions[risk.object.id],{
            quote:readQuotes()[currentPosition.symbol],now:clock(),calendar,continuous:session(clock()).continuous===true,
            preference:preferences(currentPosition,current),riskFacts:readRiskFacts(clock(),latest.manual),signals:signalMap(current)});
          if(!next.alerts.some(a=>a.kind===risk.references.kind&&a.description===risk.facts[0]))
            return {ok:false,why:'原信号撤回或替换结论已有变化，暂停旧通知'};
        }
        if(risk.priceDependent) {
          const q=readQuotes()[position?.symbol||risk.object.label],at=clock();
          const identities=[q?.code,q?.symbol].filter(x=>x!==undefined&&x!==null),symbol=position?.symbol||risk.object.label;
          if(!session(at).continuous||!identities.length||identities.some(x=>x!==symbol)||
            !quoteUseEligibility(q,at).canNotify||q.quoteAt<risk.sourceAt)return {ok:false,why:'出队时原报价标的错误、已过期或来源不可靠'};
          const stored=(observation?.alerts||[]).find(a=>a.id===risk.id);
          if(stored) {
            if(['stop','profit-protection','approaching-risk'].includes(stored.kind)&&q.price>(stored.currentThreshold??stored.threshold))return {ok:false,why:'当前报价已离开原触发条件，原事实保留'};
            if(stored.kind.startsWith('target-')&&q.price<stored.threshold)return {ok:false,why:'当前报价已回落，暂停旧目标到达提示'};
          }
          if(!isPosition) {
            const plan=[...safeCandidates(),...latest.manual.plans.map(planOfRecord).filter(Boolean)].find(p=>p.planId===risk.references.planId&&String(p.planVersion)===risk.references.policyVersion);
            if(!plan)return {ok:false,why:'原参与计划已替换或无法取得'};
            const evaluated=require('../core/participation-plan').evaluateParticipationPlan(plan,{quote:q,now:at,
              signal:currentSignal(plan,signalMap(current)),riskFacts:readRiskFacts(at,latest.manual),
              confirmations:list(readSignals()).find(s=>s?.signalId===plan.signalId)?.confirmations});
            if('plan-'+evaluated.state!==risk.references.kind)return {ok:false,why:'当前计划条件已变化，暂停旧参与提示'};
          }
        }
        return {ok:true};
      } catch {return {ok:false,why:'出队前无法核验原计划、成交或风险状态'};}
    };
    if(!beforeSend().ok)return;
    const reservation=notices.reserveDelivery({...KEY,rootCauseId:risk.rootCauseId,eventId:group.notificationEventId});
    if(!reservation.reserved)return;
    stateStore.update(state=>{
      state.deliveryAdmissions||={};
      state.deliveryAdmissions[reservation.deliveryId]={deliveryId:reservation.deliveryId,riskId:risk.id,rootCauseId:risk.rootCauseId,
        severity:risk.severity,reservedAt:clock(),updatedAt:clock(),queuedAt:null,status:'reserved'};
    });
    const message=['═══ '+(risk.severity==='critical'?'持仓风控警报':'参与计划与持仓提醒')+' ═══',
      (position?.name||risk.object.label)+(position?.symbol?'('+position.symbol+')':''),...risk.facts,
      ...risk.restrictions,'触发条件不代表已成交；实际买卖请在人工执行入口确认。'].join('\n');
    let called=false;
    const onReceipt=result=>{called=true;receipt(reservation.deliveryId,result);};
    try {
      const result=sendPrivate(message,{private:true,public:false,priority:risk.severity==='critical'?'P0':risk.severity==='warning'?'P1':'P2',
        beforeSend,onReceipt,onQueued:()=>{
          if(!beforeSend().ok)return false;
          stateStore.update(state=>{const admission=state.deliveryAdmissions?.[reservation.deliveryId];if(!admission)throw Error('缺少本次通知预留');
            admission.queuedAt=clock();admission.updatedAt=clock();admission.status='queued';});
          return true;
        },participationNotice:{deliveryId:reservation.deliveryId,eventId:reservation.eventId,
          positionId:position?.positionId||null,planId:risk.references.planId,kind:risk.references.kind},
        signalRefs:[]});
      if(result?.then)result.then(r=>{if(!called)onReceipt(r);},()=>{if(!called)onReceipt({status:'unknown'});});
      else if(result===false&&!called)onReceipt({status:'rejected',notSent:true});
      // The original boolean true means "this attempt ended", not admission.
      // Without a queue callback the durable reservation becomes unconfirmed.
    } catch {onReceipt({status:'unknown'});}
  }
  async function tick() {
    if(running)return running;
    if(!isPrimary())return {status:'replica-readonly'};
    running=(async()=>{
      try {
        const manual=await manualView(),candidates=safeCandidates(),now=clock(),quotes=readQuotes(),riskFacts=readRiskFacts(now,manual),period=session(now);
        if(!isPrimary())return {status:'role-changed'};
        const {state}=stateStore.update(state=>{
          const signals=signalMap(state);
          for(const position of manual.positions) {
            if(!position.userConfirmed||!position.positionId)continue;
            state.positions[position.positionId]=evaluatePosition(position,manual.plans,state.positions[position.positionId],
              {quote:quotes[position.symbol],now,calendar,continuous:period.continuous===true,
                preference:preferences(position,state),riskFacts,signals});
          }
          // Saved plans remain frozen when the market price changes. Only an
          // explicit versioned revision can replace their conditions.
          const plans=[...candidates,...manual.plans.map(planOfRecord).filter(Boolean)];
          const unique=new Map(plans.map(p=>[p.planId+':'+p.planVersion,p]));
          for(const [key,plan] of unique) {
            const old=state.planStates[key];
            const frozen={...plan,...(old?.gapAboveLimit?{gapAboveLimit:true}:{}),...(old?.state==='invalid'?{state:'invalid',stateReason:old.reason}:{})};
            const result=require('../core/participation-plan').evaluateParticipationPlan(frozen,{quote:quotes[plan.code],now,
              signal:currentSignal(plan,signals),confirmations:list(readSignals()).find(s=>s?.signalId===plan.signalId)?.confirmations,riskFacts});
            if(period.continuous!==true&&['ready','wait-pullback','wait-breakout'].includes(result.state))Object.assign(result,{state:'observe',stateLabel:'仅观察',stateReason:'当前不在已核实连续交易时段'});
            const next={planId:plan.planId,planVersion:plan.planVersion,code:plan.code,gapAboveLimit:result.gapAboveLimit===true,
              evaluatedAt:now,quoteQuality:result.quoteQuality,confirmation:result.confirmation,
              state:result.state,stateLabel:result.stateLabel,reason:result.stateReason||result.missing||[],alerts:[]};
            const noteworthy=['ready','over-limit','invalid'].includes(result.state);
            if(noteworthy) {
              const unchanged=old?.state===result.state;
              const sourceAt=result.state==='invalid'?now:quotes[plan.code]?.quoteAt;
              if(Number.isSafeInteger(sourceAt))next.alerts=[{id:digest([key,result.state]),kind:'plan-'+result.state,
                at:unchanged?old.alerts?.[0]?.at||now:now,sourceAt,
                firstSourceAt:unchanged?old.alerts?.[0]?.firstSourceAt||old.alerts?.[0]?.sourceAt||sourceAt:sourceAt,
                currentConditionConfirmedAt:result.state==='invalid'?null:sourceAt,
                level:result.state==='invalid'?'warning':'info',price:result.state==='invalid'?null:unchanged?old.alerts?.[0]?.price??quotes[plan.code]?.price:quotes[plan.code]?.price,
                threshold:result.state==='over-limit'?plan.entry?.noChase:null,priceDependent:result.state!=='invalid',
                description:({ready:'冻结计划的重要确认条件满足，仍须自行确认成交', 'over-limit':'超过计划不追高上限，原参与提示停止',invalid:'原参与计划失效或信号结论更新，停止旧参与提示'})[result.state],
                planId:plan.planId,planVersion:plan.planVersion,symbol:plan.code,restrictions:['条件满足不代表可以买或已买；原交易限制继续适用'] }];
            }
            state.planStates[key]=next;
          }
          for(const key of Object.keys(state.planStates))if(!unique.has(key)){
            const prior=state.planStates[key];
            state.planStates[key]={...prior,...(prior.state==='invalid'?{}:{state:'observe',stateLabel:'仅观察',reason:'当前候选来源已变化或缺失，停止使用旧参与结论'}),alerts:[]};
          }
        });
        readFailure=null;lastError=null;latest={observedAt:now,manualHead:manual.headHash,manual};
        const risks=allRisks(state,manual);
        if(risks.length||notices.read(KEY).groups.length)notices.observe({...KEY,risks,complete:true,observedAt:now});
        // Critical facts are considered first; ordinary observations cannot
        // occupy their existing independent risk classification reservation.
        const rank={critical:0,warning:1,info:2,unknown:3};
        for(const risk of risks.sort((a,b)=>rank[a.severity]-rank[b.severity]))dispatch(risk,manual,state);
        return visible(stateStore.read(),manual,candidates);
      } catch {readFailure=true;lastError='原计划、成交、行情或监测档案核验失败；监测降级，原风险基准保留';return {status:'degraded',error:lastError};}
    })().finally(()=>{running=null;});
    return running;
  }
  function invalidate() {latest=null;readFailure=true;}
  function registerCandidates(plans) {
    if(!isPrimary())return {changed:false};
    const {verifyPlanIntegrity}=require('../core/participation-plan');
    return stateStore.update(state=>{
      state.candidatePlans||={};
      for(const plan of plans) {
        if(!verifyPlanIntegrity(plan))throw Error('不能保存未经完整性核验的参与计划');
        const key=plan.planId+':'+plan.planVersion,old=state.candidatePlans[key];
        if(old&&old.termsHash!==plan.termsHash)throw Error('相同计划版本内容发生变化，必须生成新版本');
        if(!old)state.candidatePlans[key]=clone(plan);
      }
    });
  }
  function setPreferences(input,authorize) {const result=stateStore.preferences(input,authorize);invalidate();return result;}
  function confirmReceived(input,authorize) {
    if(!isPrimary()||authorize?.()!==true)throw Object.assign(Error('接收确认需要当前编辑身份'),{httpStatus:403});
    const receivedAt=time(input.receivedAt);
    if(input.confirmed!==true||typeof input.receiptId!=='string'||!Number.isSafeInteger(receivedAt)||receivedAt>clock())throw Error('须明确确认实际收到并提供接收时间');
    const group=notices.read(KEY).groups.find(g=>g.notification.deliveryId===input.deliveryId);
    if(!group||!['gateway-accepted','unconfirmed','receiver-confirmed'].includes(group.notification.status))throw Error('该通知没有可核对的外发或未知记录');
    return notices.recordReceipt({...KEY,deliveryId:input.deliveryId,status:'receiver-confirmed',reason:'已登录用户明确确认同条通知实际收到',
      evidence:{receiptId:input.receiptId,source:'authenticated-user-explicit-confirmation',receivedAt,trustedReceiver:true}});
  }
  return {read,tick,invalidate,setPreferences,confirmReceived,registerCandidates,candidates:safeCandidates,
    currentSignals:()=>signalMap(stateStore.read()),
    setSettings:(input,authorize)=>stateStore.settings(input,authorize),
    withdraw:(input,candidate,authorize)=>{const result=stateStore.withdraw(input,candidate,authorize);invalidate();return result;},
    acceptSignalUpdate:(signal,authorize)=>{const value=stateStore.signalUpdate(signal,authorize);invalidate();return value;},
    stateStore,notifications:notices};
}

module.exports={createParticipationLifecycleRuntime,riskFromAlert,KEY};
