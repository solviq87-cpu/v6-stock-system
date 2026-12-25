// Read-only projection of the existing private systemReadiness response.
// No provider calls, new polling, recovery dispatch, or account writes.
const states=['normal','missing-data','unconfigured','failed','historical-snapshot','unverified'];
const kinds=['evidence-needed','verification-needed','recovery-needed','configuration-required','historical-only','conflict','not-owner','external-acceptance'];
const actions=['MATCH_EXISTING_EVIDENCE','VERIFY_ORIGINAL_RECEIPT','INSPECT_EXISTING_RECOVERY','CHECK_ORIGINAL_CONFIGURATION','WAIT_ORIGINAL_SESSION','REVIEW_CONFLICT_WITHOUT_OVERRIDE','READ_PRIMARY_RECEIPT_ONLY','OBTAIN_EXTERNAL_ACCEPTANCE'];
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_./-]{0,127}$/.test(v);
const reason=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,95}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000?v:null;
const version=v=>typeof v==='string'&&/^[A-Za-z0-9._-]{1,80}$/.test(v)?v:null;
const empty=status=>({status,asOf:null,ageMs:null,version:null,instanceRole:null,components:[],dependencies:[],gaps:null,trace:null,resources:null});
// Summarize only accepted projection components, not production acceptance.
export function summarizeReadinessDisplay(projection){
 const keys=['normal','missing-data','unconfigured','failed','historical-snapshot','unverified'];
 if(projection?.status!=='observed'||!Array.isArray(projection.components)||projection.components.some(row=>!keys.includes(row?.status)))return {total:null,counts:null};
 const counts=Object.fromEntries(keys.map(key=>[key,0]));
 for(const row of projection.components)counts[row.status]++;
 return {total:projection.components.length,counts};
}

export function projectReadinessDiagnostics(raw,{now=Date.now(),expectedVersion=null}={}){
 if(raw==null)return empty('not-observed');
 if(raw.protocol!=='fayo-system-readiness-v1'||raw.schemaVersion!==1||raw.readOnly!==true||raw.canTrade!==false||raw.canNotify!==false||raw.writesAccount!==false)return empty('unsupported-contract');
 const asOf=stamp(raw.asOf),clock=stamp(now);
 if(!asOf||!clock||asOf>clock)return empty('clock-unverified');
 const sourceVersion=version(raw.version),expected=version(expectedVersion);
 if(sourceVersion&&expected&&sourceVersion!==expected)return empty('version-mismatch');
 if(!['primary','replica'].includes(raw.instanceRole)||!Array.isArray(raw.components)||raw.components.length>128||!Array.isArray(raw.dependencies)||raw.dependencies.length>128)return empty('invalid-evidence');
 const ids=new Set(),components=[],dependencies=[];
 const time=v=>v===null?null:stamp(v)&&v<=asOf?v:null;
 for(const row of raw.components){
  if(!id(row?.id)||ids.has('component:'+row.id)||!states.includes(row.status))return empty('invalid-evidence');
  ids.add('component:'+row.id);
  components.push({id:row.id,status:row.status,lastAttemptAt:time(row.lastAttemptAt),lastSuccessAt:time(row.lastSuccessAt)});
 }
 for(const row of raw.dependencies){
  if(!id(row?.id)||ids.has('dependency:'+row.id)||typeof row.ready!=='boolean')return empty('invalid-evidence');
  ids.add('dependency:'+row.id);dependencies.push({id:row.id,ready:row.ready});
 }
 const ledger=raw.evidenceGapLedger;let gaps=null;
 if(ledger?.schemaVersion===1&&ledger.scope==='existing-system-readiness-receipts'&&ledger.asOf===asOf&&ledger.instanceRole===raw.instanceRole&&ledger.actualDispatch===false&&ledger.canTrade===false&&ledger.canNotify===false&&ledger.productionCertified===false&&Array.isArray(ledger.rows)&&ledger.rows.length<=4224&&ledger.gapCount===ledger.rows.length&&ledger.componentCount===components.length&&ledger.dependencyCount===dependencies.length){
  const seen=new Set(),rows=[],byKind=Object.fromEntries(kinds.map(k=>[k,0]));
  let valid=ledger.observedNormal===components.filter(r=>r.status==='normal').length&&ledger.externalReady===dependencies.filter(r=>r.ready).length;
  const nonReady=new Set([...components.filter(r=>r.status!=='normal').map(r=>'component:'+r.id),...dependencies.filter(r=>!r.ready).map(r=>'dependency:'+r.id)]);
  const covered=new Set();
  for(const row of ledger.rows){
   const key=row?.scope+':'+row?.componentId,gapId=key+':'+row?.reasonCode;
   if(!nonReady.has(key)||seen.has(gapId)||row.gapId!==gapId||!reason(row.reasonCode)||!kinds.includes(row.kind)||!actions.includes(row.nextActionCode)||row.dispatchAllowed!==false){valid=false;break;}
   const component=components.find(r=>row.scope==='component'&&r.id===row.componentId);
   if(row.lastAttemptAt!==null&&!time(row.lastAttemptAt)||row.lastSuccessAt!==null&&!time(row.lastSuccessAt)||
    (component&&(row.lastAttemptAt!==component.lastAttemptAt||row.lastSuccessAt!==component.lastSuccessAt))||
    (!component&&(row.lastAttemptAt!==null||row.lastSuccessAt!==null))){valid=false;break;}
   seen.add(gapId);covered.add(key);byKind[row.kind]++;
   rows.push({id:row.componentId,scope:row.scope,reason:row.reasonCode,kind:row.kind,action:row.nextActionCode});
  }
  if(valid&&covered.size===nonReady.size&&kinds.every(k=>ledger.counts?.[k]===byKind[k]))gaps={rows,counts:byKind};
 }
 const t=raw.runtimeTrace;
 const trace=t?.scope==='this-process-observed-stages'?{active:count(t.active),dropped:count(t.dropped),evicted:count(t.evicted),issueStatus:['observed','not-observed','invalid-evidence'].includes(t.diagnosticIssues?.status)?t.diagnosticIssues.status:null,timingStatus:['observed','not-observed','invalid-evidence'].includes(t.timingBreakdown?.status)?t.timingBreakdown.status:null}:null;
 const w=raw.components.find(r=>r.id==='worker-budget'),lanes=w?.lanes;
 const lane=(v,max,mem)=>v?.maxWorkers===max&&v.maxOldGenerationSizeMb===mem&&count(v.active)!==null&&v.active<=max&&count(v.declaredOldGenerationSizeMb)!==null&&v.declaredOldGenerationSizeMb<=mem?{active:v.active,max,declaredMb:v.declaredOldGenerationSizeMb,maxMb:mem}:null;
 const resources=w?.scope==='declared-worker-v8-old-generation-only'?{background:lane(lanes?.background,2,768),risk:lane(lanes?.risk,1,128)}:null;
 const mapping=raw.requirementMapping;let requirementMapping=null;
 if(mapping?.schemaVersion===1&&mapping.scope==='static-v3-requirements-not-acceptance'&&mapping.source==='existing-system-governance-registry'&&mapping.moduleCount===32&&mapping.effectiveTaskDenominator===null&&mapping.completionRate===null&&mapping.originalManagementDenominatorChanged===false&&mapping.productionCertified===false&&Array.isArray(mapping.rows)&&mapping.rows.length===32){
  const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
  const rows=[];let valid=true;
  for(const [i,row] of mapping.rows.entries()){
   if(row?.id!==`V3-M${String(i+1).padStart(2,'0')}`||row.status!=='ACCEPTANCE_NOT_ESTABLISHED'||!text(row.title,80)||!text(row.chapter,80)||!text(row.requiredEvidence,512)||!Array.isArray(row.governanceIds)||!row.governanceIds.length||row.governanceIds.length>50||new Set(row.governanceIds).size!==row.governanceIds.length||row.governanceIds.some(id=>!Number.isInteger(id)||id<1||id>50)||!Array.isArray(row.linkageIds)||row.linkageIds.length>40||new Set(row.linkageIds).size!==row.linkageIds.length||row.linkageIds.some(id=>!/^L(?:0[1-9]|[1-3][0-9]|40)$/.test(id))){valid=false;break;}
   rows.push({id:row.id,title:row.title,chapter:row.chapter,requiredEvidence:row.requiredEvidence,governanceIds:[...row.governanceIds],linkageIds:[...row.linkageIds],status:'unverified'});
  }
  if(valid)requirementMapping={rows,completionRate:null,effectiveTaskDenominator:null};
 }
 const receipt=raw.localWorkflowReceipts;let localWorkflowReceipts=null;
 if(receipt?.schemaVersion===1&&receipt.scope==='local-workflow-file-receipts-not-acceptance'&&stamp(receipt.observedAt)&&receipt.observedAt<=asOf&&
  ['complete','currentTreeTested','productionCertified'].every(k=>receipt[k]===false)&&
  ['recordedGroups','matchingGroups','pendingGroups'].every(k=>count(receipt[k])!==null&&receipt[k]<=51)&&
  receipt.matchingGroups<=receipt.recordedGroups&&receipt.pendingGroups===receipt.recordedGroups-receipt.matchingGroups&&
  Array.isArray(receipt.pendingCandidateNumbers)&&receipt.pendingCandidateNumbers.length===receipt.pendingGroups&&
  Array.from(receipt.pendingCandidateNumbers).every((n,i,a)=>Number.isInteger(n)&&n>=1&&n<=51&&(!i||n>a[i-1]))){
  localWorkflowReceipts={observedAt:receipt.observedAt,recordedGroups:receipt.recordedGroups,matchingGroups:receipt.matchingGroups,
   pendingGroups:receipt.pendingGroups,pendingCandidateNumbers:[...receipt.pendingCandidateNumbers]};
 }
 // DTL read-only receipts: allowlisted, fail-closed projection of the three
 // fields already on buildSystemReadiness. A forged enum, a missing or extra
 // field, broken arithmetic or any non-finite/non-integer count stays unknown;
 // nothing is zero-filled and unregistered consumers never read as accepted.
 // WB-99: the original registry's per-key gaps are projected row by row with
 // the same strict seven-field allowlist as the backend summary.
 const reg=raw.dtlRerunConsumerRegistry;let dtlRerunConsumerRegistry=null;
 const regKeys=['schemaVersion','scope','registryValid','totalKeys','registeredConsume','registeredWithdraw','fullyRegistered','gapCount','acceptanceClaimed','canTrade','researchOnly','gaps'];
 const regGapKeys=['key','conditionIds','owner','kind','missingActions','gap','resolution'];
 const regText=v=>typeof v==='string'&&v.length>0&&v.length<=200&&
  !/[\x00-\x1f\x7f]/.test(v)&&!/^[a-f0-9]{64}$/.test(v);
 const regGapRows=rows=>{
  if(!Array.isArray(rows)||rows.length>128)return null;
  const seen=new Set(),out=[];
  for(const row of rows){
   if(!row||typeof row!=='object'||Array.isArray(row)||
    Object.keys(row).length!==regGapKeys.length||!regGapKeys.every(k=>Object.hasOwn(row,k))||
    !regText(row.key)||seen.has(row.key)||
    !Array.isArray(row.conditionIds)||row.conditionIds.length<1||row.conditionIds.length>32||
    !row.conditionIds.every(regText)||new Set(row.conditionIds).size!==row.conditionIds.length||
    !regText(row.owner)||!regText(row.kind)||
    !Array.isArray(row.missingActions)||row.missingActions.length<1||row.missingActions.length>2||
    !row.missingActions.every(a=>a==='consume'||a==='withdraw')||
    new Set(row.missingActions).size!==row.missingActions.length||
    row.gap!=='no-original-consumer-in-repo'||
    row.resolution!=='catalog owner registers consume/withdraw in code review')return null;
   seen.add(row.key);
   out.push({key:row.key,conditionIds:[...row.conditionIds],owner:row.owner,kind:row.kind,
    missingActions:[...row.missingActions],gap:row.gap,resolution:row.resolution});
  }
  return out;
 };
 const gapRows=regGapRows(reg?.gaps);
 if(reg&&typeof reg==='object'&&!Array.isArray(reg)&&Object.keys(reg).length===regKeys.length&&regKeys.every(k=>Object.hasOwn(reg,k))&&
  reg.schemaVersion===1&&reg.scope==='dtl-rerun-consumer-registry-report'&&reg.registryValid===true&&
  reg.acceptanceClaimed===false&&reg.canTrade===false&&reg.researchOnly===true&&
  ['totalKeys','registeredConsume','registeredWithdraw','fullyRegistered','gapCount'].every(k=>count(reg[k])!==null)&&
  gapRows&&gapRows.length===reg.gapCount&&
  reg.fullyRegistered+gapRows.length===reg.totalKeys&&reg.registeredConsume<=reg.totalKeys&&
  reg.registeredWithdraw<=reg.totalKeys&&reg.fullyRegistered<=reg.registeredConsume&&
  reg.fullyRegistered<=reg.registeredWithdraw){
  dtlRerunConsumerRegistry={schemaVersion:1,scope:reg.scope,registryValid:true,
   totalKeys:reg.totalKeys,registeredConsume:reg.registeredConsume,
   registeredWithdraw:reg.registeredWithdraw,fullyRegistered:reg.fullyRegistered,
   gapCount:reg.gapCount,acceptanceClaimed:false,canTrade:false,researchOnly:true,
   gaps:gapRows};
 }
 // WB-100 C2: the eight worker-admission receipts are already shaped on the
 // private readiness response. Project them read-only under resources with one
 // strict allowlist; a forged scope, enum, arithmetic relation, flag or extra
 // key fails the whole block closed instead of zero-filling an admission claim.
 const WA_COMPONENT_KEYS=['id','label','status','reasonCodes','missing','affects','lastAttemptAt','lastSuccessAt','nextAction'];
 const WA_EXTRA_KEYS=['scope','lanes','declaredAdmissionPressure','admissionPressure','adaptiveAdmission','optionalAdmission','runtimeOptionalAdmission','admissionPressureBasis','processRssCertified','productionLoadCertified'];
 const WA_KINDS=['research','adaptive-research','research-workspace','public-factor','linked-intelligence','learning-runtime'];
 const WA_A_KEYS=['scope','status','enabled','mode','backgroundLimit','backgroundState','localObservation','hostCapacityCertified','riskReservationChanged','currentResourceSampleCertified'];
 const WA_LO_KEYS=['status','logicalCpus','availableBytes','cooldownMs','sampleBasis'];
 const WA_O_KEYS=['status','pausedKinds','scope','riskReservationChanged','restartRequiredToChange'];
 const WA_R_KEYS=['status','scope','pausedKinds','existingLeasesCancelled','riskReservationChanged'];
 const WA_LANE_KEYS=['maxWorkers','maxOldGenerationSizeMb','active','declaredOldGenerationSizeMb'];
 const waKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const waKinds=v=>Array.isArray(v)&&v.length<=WA_KINDS.length&&v.every(k=>WA_KINDS.includes(k))&&new Set(v).size===v.length;
 const waPressureOf=(active,max)=>active===max?'full':'slots-available';
 const waLane=(v,max,mem)=>{
  if(!waKeys(v,WA_LANE_KEYS)||v.maxWorkers!==max||v.maxOldGenerationSizeMb!==mem)return null;
  const active=v.active,declared=v.declaredOldGenerationSizeMb;
  if(count(active)===null||active>max||count(declared)===null||declared>mem)return null;
  if(max===1?declared!==128*active:(active===0?declared!==0:declared<96*active||declared>384*active))return null;
  return {active,max,declaredMb:declared,maxMb:mem};
 };
 let workerAdmission=null;
 const waTop=w&&typeof w==='object'&&!Array.isArray(w)&&w.scope==='declared-worker-v8-old-generation-only'&&
  WA_EXTRA_KEYS.every(k=>Object.hasOwn(w,k))&&
  Object.keys(w).filter(k=>!WA_COMPONENT_KEYS.includes(k)).length===WA_EXTRA_KEYS.length&&
  w.processRssCertified===false&&w.productionLoadCertified===false&&waKeys(lanes,['background','risk']);
 if(waTop){
  const bg=waLane(lanes.background,2,768),risk=waLane(lanes.risk,1,128);
  const a=w.adaptiveAdmission,o=w.optionalAdmission,r=w.runtimeOptionalAdmission,lo=a?.localObservation,limit=a?.backgroundLimit;
  const dap=w.declaredAdmissionPressure,ap=w.admissionPressure;
  const aScope=a?.scope==='declared-shared-worker-admission-only';
  const aFlags=a?.hostCapacityCertified===false&&a?.riskReservationChanged===false&&a?.currentResourceSampleCertified===false;
  const aStatus=['disabled','observed-shared-limit','not-observed','invalid-evidence'].includes(a?.status);
  const aState=['at-limit','slots-available','draining',null].includes(a?.backgroundState);
  const aUnavailable=['not-observed','invalid-evidence'].includes(a?.status)&&a?.enabled===null&&a?.mode===null&&
   limit===null&&a?.backgroundState===null&&lo===null;
  const aDisabled=a?.status==='disabled'&&a?.enabled===false&&a?.mode==='fixed'&&limit===2&&
   a?.backgroundState===(bg?.active===2?'at-limit':'slots-available')&&lo===null;
  // maxNewBackgroundWorkers is 2 (normal) or 1 (limited); the projected
  // localObservation has no mode, so mode equality is re-checked through the
  // mode/limit binding, the fixed sample basis and the normal-mode thresholds.
  const aObserved=a?.status==='observed-shared-limit'&&a?.enabled===true&&
   ['normal','limited'].includes(a?.mode)&&limit===(a?.mode==='limited'?1:2)&&
   a?.backgroundState===(bg?.active>limit?'draining':bg?.active===limit?'at-limit':'slots-available');
  const loOk=lo===null||(a?.status==='observed-shared-limit'&&waKeys(lo,WA_LO_KEYS)&&
   ['observed','not-observed','clock-unverified'].includes(lo.status)&&lo.cooldownMs===60000&&
   lo.sampleBasis==='last-admission-observation-not-current-host-load'&&
   (lo.status==='observed'?count(lo.logicalCpus)!==null&&lo.logicalCpus>=1&&count(lo.availableBytes)!==null&&
    (a.mode!=='normal'||(lo.logicalCpus>=2&&lo.availableBytes>=512*1024*1024)):
    lo.logicalCpus===null&&lo.availableBytes===null));
  const oOk=waKeys(o,WA_O_KEYS)&&
   ['default','paused','invalid-configuration','not-observed','invalid-evidence'].includes(o.status)&&
   o.scope==='process-start-optional-research-admission-only'&&
   o.riskReservationChanged===false&&o.restartRequiredToChange===true&&waKinds(o.pausedKinds)&&
   (o.status==='default'?o.pausedKinds.length===0:
    o.status==='invalid-configuration'?o.pausedKinds.length===WA_KINDS.length&&WA_KINDS.every(k=>o.pausedKinds.includes(k)):
    o.status==='paused'?o.pausedKinds.length>0:o.pausedKinds.length===0);
  const rOk=waKeys(r,WA_R_KEYS)&&
   ['default','paused','not-observed','invalid-evidence'].includes(r.status)&&
   r.scope==='live-process-optional-research-admission-only'&&
   r.existingLeasesCancelled===false&&r.riskReservationChanged===false&&waKinds(r.pausedKinds)&&
   (r.status==='paused'?r.pausedKinds.length>0:r.pausedKinds.length===0);
  const dapOk=bg&&risk&&waKeys(dap,['background','risk'])&&
   dap.background===waPressureOf(bg.active,2)&&dap.risk===waPressureOf(risk.active,1);
  const apExpected=a?.status==='invalid-evidence'?null:
   limit===null?dap:{background:a?.backgroundState==='slots-available'?'slots-available':'full',risk:dap?.risk};
  const apOk=apExpected===null?ap===null:
   waKeys(ap,['background','risk'])&&ap.background===apExpected.background&&ap.risk===apExpected.risk;
  const basisOk=w.admissionPressureBasis===(limit===null?'fixed-declared-lanes-or-unverified':'observed-shared-admission-limit');
  const statusOk=w.status===(a?.status!=='invalid-evidence'&&o?.status!=='invalid-evidence'&&
   o?.status!=='invalid-configuration'&&r?.status!=='invalid-evidence'?'normal':'unverified');
  if(bg&&risk&&waKeys(a,WA_A_KEYS)&&aScope&&aFlags&&aStatus&&aState&&loOk&&
   (aUnavailable||aDisabled||aObserved)&&oOk&&rOk&&dapOk&&apOk&&basisOk&&statusOk){
   workerAdmission={scope:w.scope,
    declaredAdmissionPressure:{...dap},admissionPressure:ap===null?null:{...ap},
    admissionPressureBasis:w.admissionPressureBasis,
    adaptiveAdmission:{scope:a.scope,status:a.status,enabled:a.enabled,mode:a.mode,backgroundLimit:limit,
     backgroundState:a.backgroundState,localObservation:lo===null?null:{...lo},
     hostCapacityCertified:a.hostCapacityCertified,riskReservationChanged:a.riskReservationChanged,
     currentResourceSampleCertified:a.currentResourceSampleCertified},
    optionalAdmission:{status:o.status,pausedKinds:[...o.pausedKinds],scope:o.scope,
     riskReservationChanged:o.riskReservationChanged,restartRequiredToChange:o.restartRequiredToChange},
    runtimeOptionalAdmission:{status:r.status,scope:r.scope,pausedKinds:[...r.pausedKinds],
     existingLeasesCancelled:r.existingLeasesCancelled,riskReservationChanged:r.riskReservationChanged}};
  }
 }
 if(resources&&resources.background&&resources.risk&&workerAdmission)resources.workerAdmission=workerAdmission;
 const dtl=raw.dtlDataReceiptReadiness;let dtlDataReceiptReadiness=null;
 const dtlKeys=['schemaVersion','scope','asOf','conditionCount','checkCount','counts','rows','fingerprint','unknownEvidenceKeyCount','acceptanceClaimed','completeCoverage','actualDispatch','researchOnly','canTrade','canNotify','canTrain','productionCertified'];
 const dtlStatuses=['waiting-receipt','waiting-data','ready-to-consume','invalid-receipt'];
 if(dtl&&typeof dtl==='object'&&!Array.isArray(dtl)&&Object.keys(dtl).length===dtlKeys.length&&dtlKeys.every(k=>Object.hasOwn(dtl,k))&&
  dtl.schemaVersion===1&&dtl.scope==='dtl-data27-receipt14-preparation-only'&&dtl.asOf===asOf&&
  ['conditionCount','checkCount','unknownEvidenceKeyCount'].every(k=>count(dtl[k])!==null)&&
  Array.isArray(dtl.rows)&&dtl.rows.length===dtl.checkCount&&dtl.rows.length<=128&&
  dtl.rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&dtlStatuses.includes(row.status))&&
  typeof dtl.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(dtl.fingerprint)&&
  dtl.acceptanceClaimed===false&&dtl.completeCoverage===false&&dtl.actualDispatch===false&&
  dtl.researchOnly===true&&dtl.canTrade===false&&dtl.canNotify===false&&
  dtl.canTrain===false&&dtl.productionCertified===false&&
  dtl.counts&&typeof dtl.counts==='object'&&!Array.isArray(dtl.counts)&&
  Object.keys(dtl.counts).every(key=>dtlStatuses.includes(key))&&
  Object.values(dtl.counts).every(value=>count(value)!==null)&&
  Object.values(dtl.counts).reduce((a,b)=>a+b,0)===dtl.checkCount&&
  dtlStatuses.every(status=>(dtl.counts[status]??0)===dtl.rows.filter(row=>row.status===status).length)){
  dtlDataReceiptReadiness={schemaVersion:1,scope:dtl.scope,asOf:dtl.asOf,
   conditionCount:dtl.conditionCount,checkCount:dtl.checkCount,
   counts:Object.fromEntries(Object.entries(dtl.counts)),fingerprint:dtl.fingerprint,
   unknownEvidenceKeyCount:dtl.unknownEvidenceKeyCount,
   acceptanceClaimed:false,completeCoverage:false,actualDispatch:false,
   researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionCertified:false};
 }
 const dtlEvidenceStatus=['evidence-unconfigured','evidence-missing','evidence-invalid','evidence-loaded'].includes(raw.dtlEvidenceStatus)?raw.dtlEvidenceStatus:null;
 return {status:'observed',asOf,ageMs:clock-asOf,version:sourceVersion,instanceRole:raw.instanceRole,components,dependencies,gaps,trace,resources,requirementMapping,localWorkflowReceipts,dtlDataReceiptReadiness,dtlRerunConsumerRegistry,dtlEvidenceStatus};
}

// C12 reads the transport receipt independently from business quote coverage.
export function marketTransportMetrics(s){
 const m=s?.measurement,r=m?.recent,w=m?.starts;
 const valid=x=>count(x)!==null;
 if(!m||m.provider!==s.provider||m.scope!=='this-governor-instance-since-start'||
    !r||!valid(r.count)||r.count>128||!valid(r.completed)||r.completed>r.count||
    !valid(r.consecutiveFailures)||(r.completed>0?r.consecutiveFailures>r.count-r.completed:
      r.count===128?r.consecutiveFailures<128:r.consecutiveFailures!==r.count)||
    (r.count===0?r.completionPct!==null:r.completionPct!==Math.round(r.completed*10000/r.count)/100))return null;
 const starts=w?.complete===true&&valid(w.durationMs)&&w.durationMs<=60000&&valid(w.count)&&w.count<=128;
 const timed=r.count>0&&valid(r.queueP95Ms)&&valid(r.transportP95Ms);
 const transfer=timed&&r.transferSamples===r.count&&valid(r.transferP95Ms)&&r.transferP95Ms<=r.transportP95Ms;
 const show=(value,unit='')=>Number.isFinite(value)?value+unit:'未知';
 return [
  ['近期发起观察时长',show(starts?w.durationMs:null,' 毫秒')],
  ['窗口内实际发起',show(starts?w.count:null,' 次')],['近期传输样本（最多128）',show(r.count)],
  ['近期完成任务',show(r.completed)],['传输任务完成率',show(r.completionPct,'%')],
  ['连续传输任务失败',show(r.count?r.consecutiveFailures:null)],['提交至发起 P95',show(timed?r.queueP95Ms:null,' 毫秒')],
  ['发起至传输回调 P95',show(transfer?r.transferP95Ms:null,' 毫秒')],
  ['发起至结束 P95',show(timed?r.transportP95Ms:null,' 毫秒')],
  ['当前排队',show(count(s.queued))],['冷却剩余',show(s.stateUnavailable===false?count(s.cooldownLeftMs):null,' 毫秒')],
  ...(s.sharedStartWaitMs>0?[['共享限频等待剩余',show(count(s.sharedStartWaitMs),' 毫秒')]]:[]),
  ['共享限频锁等待超时',show(count(m.ownerTimeouts),' 次')],['中断后重新计时',show(count(m.rearmedStarts),' 次')],
  ['来源受限拦截',show(count(m.cooldownRejected))],['供应商整体熔断次数',show(count(m.circuit?.openings))]
 ];
}
