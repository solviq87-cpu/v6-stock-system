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
 return {status:'observed',asOf,ageMs:clock-asOf,version:sourceVersion,instanceRole:raw.instanceRole,components,dependencies,gaps,trace,resources,requirementMapping,localWorkflowReceipts};
}
