// UI-only read receipts. Never authorize a trade, a notification mutation or a
// risk release; the existing server must recheck its own epoch and revision.
export const RISK_VIEW_MAX_AGE_MS=15000;
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const elapsed=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const account=x=>x==='pool'||x==='pre';
export function validateRiskRead(reply,accountId,selectedCode=null){
 const r=reply?.result;
 if(!account(accountId)||selectedCode!=null&&!code(selectedCode)||reply?.ok!==true||r?.protocol!=='fayo-risk-workbench-v1'||
    r.account?.id!==accountId||!time(r.generatedAt)||!Array.isArray(r.risks)||!r.summary||
    (selectedCode==null?r.selectedCode!=null:r.selectedCode!==selectedCode))
  throw Error('未取得同一账户、标的与观察时点的完整风险回执');
 if(selectedCode){
  const s=r.securitySummary;
  const expected=[];
  for(const row of r.risks){
   if(typeof row?.rootCauseId!=='string'||!row.object)throw Error('风险回执缺少原对象');
   if(row.rootCauseId.startsWith('news/holding/')){
    if(!Array.isArray(row.references?.holdingSymbols)||!row.references.holdingSymbols.includes(selectedCode))throw Error('持仓新闻标的不一致');
   }else{
    if(!['security','manual-security'].includes(row.object.type)||row.object.id==='all')continue;
    if(row.object.id!==selectedCode)throw Error('风险回执包含其他标的');
   }
   expected.push(row.rootCauseId);
  }
  if(!r.accountSummary||s?.code!==selectedCode||!Array.isArray(s.roots)||s.roots.length!==expected.length||
     expected.some((root,i)=>s.roots[i]!==root)||(expected.length?!s.counts:s.counts!==null))
    throw Error('个股与账户风险范围未分清');
 }
 return r;
}
// Compute the time of this action separately from the quote's own source clock.
// An unplanned holding may have an observed price without a stop/target condition.
// Never substitute an order, historical fill or the report clock for that price.
export function boundRiskAction(report,row){
 const actions=report?.actions,e=report?.equity,at=report?.generatedAt;
 if(!account(report?.account?.id)||!time(at)||!hash(report.accountEpoch)||!Number.isSafeInteger(report.accountRevision)||
    report.accountRevision<1||!code(row?.code)||report.selectedCode!=null&&row.code!==report.selectedCode||
    e?.accountId!==report.account.id||e.accountEpoch!==report.accountEpoch||e.observedAt!==at||
    e.source?.accountRevision!==report.accountRevision||!hash(e.source?.snapshotFingerprint)||
    actions?.schemaVersion!==1||actions.authorityStatus!=='verified'||actions.readOnly!==true||actions.canTrade!==false||
    actions.accountId!==report.account.id||actions.accountEpoch!==report.accountEpoch||actions.accountRevision!==report.accountRevision||
    actions.authoritySnapshotFingerprint!==e.source.snapshotFingerprint||actions.generatedAt!==at||
    row.execution?.checkedAt!==at)return null;
 const q=row.constraints?.price,c=row.condition;
 const known=q?.code===row.code&&Number.isFinite(q.current)&&q.current>0&&
   typeof q.source==='string'&&q.source.trim()&&q.source.length<=80&&time(q.quoteAt)&&
   time(q.receivedAt)&&q.quoteAt<=q.receivedAt&&q.receivedAt<=at&&at-q.quoteAt<=RISK_VIEW_MAX_AGE_MS&&
   (!Object.hasOwn(q,'validUntil')||time(q.validUntil)&&q.validUntil>=at)&&
   (!['triggered','not-triggered'].includes(c?.status)||
      c.observedAt===at&&c.source===q.source&&c.quoteAt===q.quoteAt&&c.price===q.current);
 return {checkedAt:at,price:known?q:null};
}
// Subtract the age already consumed by current price-dependent source rows.
// Server-generated time and original observation time are in the same clock
// domain; local elapsed time only makes this budget smaller, never larger.
function originalAgeBudget(report){
 let budget=RISK_VIEW_MAX_AGE_MS;
 const apply=at=>{budget=Math.min(budget,time(at)&&at<=report.generatedAt?RISK_VIEW_MAX_AGE_MS-(report.generatedAt-at):0);};
 for(const r of Array.isArray(report.risks)?report.risks:[])
  if(r?.priceDependent===true&&r.dataState==='valid')apply(Object.hasOwn(r.riskContract||{},'dataAt')?r.riskContract.dataAt:r.sourceAt);
 for(const p of Array.isArray(report.equity?.positions)?report.equity.positions:[])
  if(p?.evidenceStatus==='available')apply(p.quote?.quoteAt);
 for(const q of Array.isArray(report.rules?.quoteEvidence)?report.rules.quoteEvidence:[])
  if(q?.usable===true)apply(q.quoteAt);
 for(const a of Array.isArray(report.actions?.items)?report.actions.items:[]){
  if(['triggered','not-triggered'].includes(a?.condition?.status))apply(a.condition.quoteAt);
  const q=a?.constraints?.price;
  if(q?.current!=null){
   apply(q.quoteAt);
   if(Object.hasOwn(q,'validUntil'))budget=Math.min(budget,time(q.validUntil)?q.validUntil-report.generatedAt:0);
  }
 }
 const odds=boundRiskResearch(report,'planOdds');
 for(const row of Array.isArray(odds?.rows)?odds.rows:[])
  if(['price-geometry-only','stop-reached','target-reached','entry-range-expired'].includes(row?.status))apply(row.quoteAt);
 return Math.max(0,budget);
}
export function createRiskViewReceipt({report,accountId,selectedCode=null,startedAt,receivedAt}={}){
 if(!report||report.account?.id!==accountId||!time(report.generatedAt)||
    (selectedCode==null?report.selectedCode!=null:report.selectedCode!==selectedCode)||
    !elapsed(startedAt)||!elapsed(receivedAt)||receivedAt<startedAt)return null;
 const budget=originalAgeBudget(report);
 if(receivedAt-startedAt>=budget)return null;
 return Object.freeze({report,accountId,selectedCode,startedAt,receivedAt,expiresAt:startedAt+budget});
}
export function remainingRiskViewMs(receipt,now){
 if(!receipt||!elapsed(now)||now<receipt.receivedAt||now>=receipt.expiresAt)return 0;
 return receipt.expiresAt-now;
}
export function riskViewMatches(receipt,{report,accountId,selectedCode=null,now,available,editable,aborted=false}={}){
 return !!(receipt&&receipt.report===report&&receipt.accountId===accountId&&receipt.selectedCode===selectedCode&&
  remainingRiskViewMs(receipt,now)>0&&available===true&&editable===true&&aborted===false);
}
// A scope belongs to the selected security, not merely to its in-flight fetch.
// Changing scopes detaches the former signal; a later abort of the old scope
// cannot invalidate the new one. Disposal removes its listener as well.
export function createRiskScope(onAbort){
 let signal=null,handler=null,valid=true;
 function detach(){if(signal&&handler)signal.removeEventListener('abort',handler);signal=handler=null;}
 function set(next){
  if(next===signal)return valid&&!signal?.aborted;
  detach();signal=next||null;valid=true;
  if(!signal)return true;
  if(signal.aborted){detach();valid=false;onAbort();return false;}
  const current=signal;
  handler=()=>{if(signal!==current)return;detach();valid=false;onAbort();};
  signal.addEventListener('abort',handler,{once:true});return true;
 }
 return {set,detach,active:()=>valid&&!signal?.aborted};
}
// The optional C research sections are subordinate to the SAME original risk
// report. A wrong account/epoch/snapshot/clock is not current evidence. Keep
// the original workbench report and fail only the optional section closed.
export function boundRiskResearch(report,key){
 const stress=report?.stress,e=report?.equity,x=stress?.[key];
 const expected=key==='adversePaths'?'fayo-adverse-path-research-v1':key==='planOdds'?'fayo-frozen-plan-odds-research-v1':null;
 if(!expected||!x||x.protocol!==expected||x.researchOnly!==true||x.canTrade!==false||x.canNotify!==false||
    x.writesAccount!==false||x.accountMutated!==false||x.executionGuaranteed!==false||x.maximumLossGuarantee!==false||
    !account(report.account?.id)||!hash(report.accountEpoch)||!Number.isSafeInteger(report.accountRevision)||report.accountRevision<1||
    !time(report.generatedAt)||e?.accountId!==report.account.id||e.accountEpoch!==report.accountEpoch||
    e.source?.accountRevision!==report.accountRevision||e.observedAt!==report.generatedAt||!hash(e.fingerprint)||!hash(e.source?.snapshotFingerprint)||
    stress.accountId!==report.account.id||stress.accountEpoch!==report.accountEpoch||stress.asOf!==report.generatedAt||
    stress.generatedAt!==report.generatedAt||stress.equityEvidenceId!==e.fingerprint||stress.authoritySnapshotFingerprint!==e.source.snapshotFingerprint||
    x.accountId!==report.account.id||x.accountEpoch!==report.accountEpoch||x.accountRevision!==report.accountRevision||
    x.equityEvidenceId!==e.fingerprint||x.authoritySnapshotFingerprint!==e.source.snapshotFingerprint||x.asOf!==report.generatedAt)return null;
 return x;
}

// A replay of the same server generation cannot renew its presentation clock.
// Keep only two account clocks, never cached private report contents.
export function createRiskReceiptTracker(){
 const clocks=new Map();
 return {accept(input={}){
  const {report,accountId,selectedCode=null,startedAt,receivedAt}=input;
  try{validateRiskRead({ok:true,result:report},accountId,selectedCode);}catch{return null;}
  if(!elapsed(startedAt)||!elapsed(receivedAt)||receivedAt<startedAt)return null;
  const old=clocks.get(accountId),at=report.generatedAt;
  if(old&&(at<old.at||receivedAt<old.receivedAt))return null;
  const first=old?.at===at?Math.min(old.first,startedAt):startedAt;
  // A narrower report or a replay with fewer current price rows may only
  // shorten this generation's lifetime; it cannot erase a prior short budget.
  const expiresAt=Math.min(first+originalAgeBudget(report),old?.at===at?old.expiresAt:Infinity);
  clocks.set(accountId,{at,first,receivedAt,expiresAt});
  if(receivedAt>=expiresAt)return null;
  const next=createRiskViewReceipt({...input,startedAt:first});
  return next?Object.freeze({...next,expiresAt}):null;
 }};
}
// A backgrounded document is not a current private risk display. Observe the
// document itself, not a window event that mobile browsers need not deliver.
export function watchRiskVisibility(doc,{signal,onHidden,onVisible}={}){
 // A partial document adapter must not crash the parent page, or count
 // unknown visibility as permission to retain private current evidence.
 let listening=false,disposed=false,previous=false;
 const visible=()=>listening&&!disposed&&signal?.aborted!==true&&doc.visibilityState==='visible';
 function change(){
  if(disposed||signal?.aborted||!listening)return;
  const next=visible();if(next===previous)return;previous=next;
  if(next)onVisible?.();else onHidden?.();
 }
 if(!signal?.aborted&&typeof doc?.addEventListener==='function'&&typeof doc?.removeEventListener==='function'){
  try{doc.addEventListener('visibilitychange',change,{signal});listening=true;previous=visible();}
  catch{listening=false;}
 }
 function dispose(){
  if(disposed)return;
  disposed=true;
  if(listening){listening=false;doc.removeEventListener('visibilitychange',change);}
 }
 return {visible,dispose};
}
// Notification state is a separate original receipt. Missing or wrong epoch
// never becomes a mutable empty archive. Zero is a valid initial revision.
export function boundRiskAlerts(report){
 const a=report?.alerts;
 if(!account(report?.account?.id)||!hash(report.accountEpoch)||a?.schemaVersion!==1||
  a.accountId!==report.account.id||a.accountEpoch!==report.accountEpoch||
  !Number.isSafeInteger(a.revision)||a.revision<0||a.canTrade!==false||a.ledgerOwned!==false||
  !Array.isArray(a.groups)||!a.preferences||typeof a.preferences!=='object'||Array.isArray(a.preferences))return null;
 const ids=a.groups.map(g=>g?.rootCauseId);
 if(ids.some(id=>typeof id!=='string'||!id.trim()||id.length>240)||new Set(ids).size!==ids.length)return null;
 return a;
}
export function buildRiskAlertMutation(report,{action,rootCauseId,classification,mutedUntil}={}){
 const a=boundRiskAlerts(report);if(!a)return null;
 const root=typeof rootCauseId==='string'&&a.groups.some(g=>g.rootCauseId===rootCauseId);
 const category=['general','critical'].includes(classification);
 if(action==='view'){if(!root||classification!=null||mutedUntil!==undefined)return null;}
 else if(action==='mute'){
  if(root===category||rootCauseId!=null&&!root||classification!=null&&!category||!(mutedUntil===null||time(mutedUntil)))return null;
 }else return null;
 return {action,accountId:a.accountId,accountEpoch:a.accountEpoch,expectedRevision:a.revision,
  ...(root?{rootCauseId}:{}),...(category?{classification}:{}),...(action==='mute'?{mutedUntil}:{})};
}
export function createRiskMutationGate(){
 let current=null;
 return {available:()=>current===null,begin(){
  if(current!==null)return null;current=Object.freeze({});return current;
 },end(token){if(!token||current!==token)return false;current=null;return true;}};
}

// Historical notification projection from the existing account archive.
// Optional C18 fields are never current action/clearance evidence.
const historyKinds=new Set(['first-seen','escalated','resolved','reopened']);
const historyStatuses=new Set(['not-queued','queued','gateway-accepted','gateway-rejected','unconfirmed','receiver-confirmed']);
const historyTime=(v,lo,hi)=>time(v)&&v>=lo&&v<=hi;
function checkedHistoryRow(row,event,archiveAt){
 if(!row||!hash(row.eventId)||row.eventId!==event.id||!historyKinds.has(row.kind)||row.kind!==event.kind||
    row.eventRecordedAt!==event.at||!historyTime(event.at,1,archiveAt)||!historyStatuses.has(row.status)||
    typeof row.conflictingGatewayReceipts!=='boolean'||row.actualUserActionAt!==null||row.actualExecutableExitAt!==null||row.actualAvoidedLoss!==null)return null;
 const {reservedAt,deliveryId,firstReceiptRecordedAt:first,lastReceiptRecordedAt:last,gatewayAcceptedReceiptAt:accepted,
  receiverReceivedAt:received,receiverReceiptRecordedAt:recorded}=row;
 if(row.status==='not-queued'){
  if([reservedAt,deliveryId,row.reservationDelayMs,first,last,accepted,received,recorded,row.receiverObservationDelayMs].some(x=>x!==null)||row.conflictingGatewayReceipts)return null;
 }else{
  if(!hash(deliveryId)||!historyTime(reservedAt,event.at,archiveAt)||row.reservationDelayMs!==reservedAt-event.at||
     (first===null)!==(last===null)||first!==null&&(!historyTime(first,reservedAt,archiveAt)||!historyTime(last,first,archiveAt)))return null;
  if(accepted!==null&&(first===null||!historyTime(accepted,first,last))||row.conflictingGatewayReceipts&&(accepted!==null||first===null))return null;
  if(row.status==='queued'&&(first!==null||row.conflictingGatewayReceipts)||row.status==='unconfirmed'&&accepted!==null||row.status==='gateway-accepted'&&(accepted===null||row.conflictingGatewayReceipts)||
     row.status==='gateway-rejected'&&(first===null||accepted!==null||row.conflictingGatewayReceipts))return null;
  if(row.status==='receiver-confirmed'){
   if(first===null||!historyTime(recorded,first,last)||!historyTime(received,reservedAt,recorded)||row.receiverObservationDelayMs!==received-event.at)return null;
  }else if(received!==null||recorded!==null||row.receiverObservationDelayMs!==null)return null;
 }
 // Explicit allowlist: no arbitrary provider strings or executable flags.
 return {eventId:row.eventId,kind:row.kind,eventRecordedAt:event.at,status:row.status,deliveryId,reservedAt,
  reservationDelayMs:row.reservationDelayMs,firstReceiptRecordedAt:first,lastReceiptRecordedAt:last,
  gatewayAcceptedReceiptAt:accepted,conflictingGatewayReceipts:row.conflictingGatewayReceipts,
  receiverReceivedAt:received,receiverReceiptRecordedAt:recorded,receiverObservationDelayMs:row.receiverObservationDelayMs,
  actualUserActionAt:null,actualExecutableExitAt:null,actualAvoidedLoss:null};
}
function checkedHistoryGroup(group,archiveAt){
 const v=group.notificationReview,events=group.events;
 if(!v||v.canTrade!==false||v.receiverConfirmationSupported!==false||v.actualWarningEffectCertified!==false||
    !Array.isArray(events)||!events.length||events.length>20000||!Array.isArray(v.rows)||
    v.totalEvents!==events.length||v.shownEvents!==Math.min(16,events.length)||v.rows.length!==v.shownEvents||v.omittedEvents!==events.length-v.rows.length)return null;
 const ids=new Set();let prior=0;
 for(const e of events){
  if(!e||!hash(e.id)||ids.has(e.id)||!historyKinds.has(e.kind)||!historyTime(e.at,Math.max(1,prior),archiveAt))return null;
  ids.add(e.id);prior=e.at;
 }
 const tail=events.slice(-16),rows=v.rows.map((row,i)=>checkedHistoryRow(row,tail[i],archiveAt));
 if(rows.some(x=>!x)||group.notificationEventId!==tail.at(-1).id)return null;
 const deliveries=rows.map(r=>r.deliveryId).filter(x=>x!==null);
 if(new Set(deliveries).size!==deliveries.length)return null;
 const n=group.notification,last=rows.at(-1);
 if(n?.status!==last.status||n.deliveryId!==last.deliveryId||typeof n.receiverConfirmed!=='boolean'||
    n.receiverConfirmed!==(last.status==='receiver-confirmed')||typeof n.gatewayAccepted!=='boolean'||
    n.gatewayAccepted!==['gateway-accepted','receiver-confirmed'].includes(last.status)||
    last.deliveryId!==null&&(n.eventId!==last.eventId||n.rootCauseId!==group.rootCauseId||n.queuedAt!==last.reservedAt))return null;
 return {rootCauseId:group.rootCauseId,totalEvents:v.totalEvents,shownEvents:v.shownEvents,omittedEvents:v.omittedEvents,rows};
}
export function projectRiskNotificationHistory(report){
 const unknown={status:'unknown',totalGroups:null,omittedGroups:null,groups:[],actualWarningEffectCertified:false,canTrade:false};
 // The full account archive is not a security-specific history endpoint.
 if(report?.protocol!=='fayo-risk-workbench-v1'||report.selectedCode!=null||!time(report.generatedAt))return unknown;
 const archive=boundRiskAlerts(report);
 if(!archive||archive.receiverConfirmationSupported!==false||archive.groups.length>2000||
    archive.groups.length&&(!time(archive.updatedAt)||archive.updatedAt>report.generatedAt)||
    !archive.groups.length&&archive.updatedAt!==null&&!historyTime(archive.updatedAt,1,report.generatedAt))return unknown;
 const groups=archive.groups.slice(0,20).map(g=>checkedHistoryGroup(g,archive.updatedAt));
 // A replay copied into two roots must not count as two deliveries. Retain
 // independently valid roots, but hide every root involved in the collision.
 const seenEvents=new Map(),seenDeliveries=new Map(),conflict=new Set();
 groups.forEach((g,i)=>{if(!g)return;for(const row of g.rows){
  for(const [map,id] of [[seenEvents,row.eventId],[seenDeliveries,row.deliveryId]]){
   if(id===null)continue;
   if(map.has(id)&&map.get(id)!==i){conflict.add(i);conflict.add(map.get(id));}else map.set(id,i);
  }
 }});
 const result=groups.flatMap((g,i)=>g&&!conflict.has(i)?[g]:[{rootCauseId:archive.groups[i].rootCauseId,status:'unknown',rows:[]}]);
 return {status:result.some(g=>g.status==='unknown')?'partial':'historical-only',totalGroups:archive.groups.length,
  omittedGroups:archive.groups.length-result.length,groups:result,actualWarningEffectCertified:false,canTrade:false};
}

// Evidence availability is independent of the risk outcome. Missing legacy
// contract fields are unknown, not an empty verified list of required inputs.
export function riskMissingFields(contract){
 const values=contract?.missing;
 return Array.isArray(values)&&values.every(v=>typeof v==='string'&&v.trim())?values:null;
}
export function riskSummaryCount(value){return Number.isSafeInteger(value)&&value>=0?String(value):'未知';}

// Never accept a successful write for a different account, epoch or mute scope.
export function matchesRiskUpdate(report,input,response){
 const previous=boundRiskAlerts(report);
 if(!previous||!input||!buildRiskAlertMutation(report,input)||response?.ok!==true||input?.expectedRevision!==previous.revision||
    input.accountId!==previous.accountId||input.accountEpoch!==previous.accountEpoch)return false;
 const next=boundRiskAlerts({...report,alerts:response.result});
 if(!next)return false;
 const group=next.groups.find(row=>row.rootCauseId===input.rootCauseId);
 if(input.action==='view')return group?.viewed===true&&
   (next.revision===previous.revision+1||next.revision===previous.revision&&
     previous.groups.some(row=>row.rootCauseId===input.rootCauseId&&row.viewed===true));
 if(input.action!=='mute'||next.revision!==previous.revision+1)return false;
 if(input.rootCauseId)return group?.rootMutedUntil===input.mutedUntil;
 return ['general','critical'].includes(input.classification)&&
   next.preferences[input.classification+'MutedUntil']===input.mutedUntil;
}
