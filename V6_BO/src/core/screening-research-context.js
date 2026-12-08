'use strict';
// A bounded projection inside the existing screen event, not another archive.
// The scanner's original order, eligibility and immutable event identity stay intact.
const {FLAGS}=require('./research-workspace-store');
const {researchInstant}=require('./observed-market-timing');
const {contextVisible,sectorMembershipWindow}=require('../strategy/research-context-evidence');
const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const instant=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const stamp=x=>['number','string'].includes(typeof x)?researchInstant(x):null;
const size=x=>Buffer.byteLength(JSON.stringify(x));
const MAX_CONTEXT=6*1024,MAX_ADDED=768*1024,MAX_SCREEN=2*1024*1024-32768;
const evidenceFlags=['retracted','withdrawn','revoked','superseded','conflict','sourceConflict','quoteSourceConflict','simulated','synthetic','mock','fixture','testSample','stale','expired','invalidated'];
const evidenceClocks=['observedAt','sourceTimestamp','knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt','retractedAt','withdrawnAt','revokedAt','supersededAt','invalidatedAt'];
const declaredTrue=x=>[true,1,'true','1','是'].includes(x);
const unusableStatus=x=>typeof x==='string'&&/^(?:unknown|unavailable|not-requested|partial-evidence|retracted|withdrawn|revoked|superseded|conflict|stale|expired|invalidated|simulation|simulated|synthetic|mock|fixture)$/i.test(x.trim());
function freezeContext(item,screenAsOf){
 const r=object(item?.rationale)?item.rationale:null,symbol=item.symbol||item.code,fields=new Set();
 const mark=key=>fields.add(key.split('.')[0]);
 const clip=(v,key,max=160)=>{if(typeof v!=='string')return null;if(v.length>max)mark(key);return v.slice(0,max);};
 const id=(v,key)=>{if(v==null)return null;if(typeof v!=='string'||!v.trim()||v.length>160){mark(key);return null;}return v;};
 const configHash=v=>{if(v==null)return null;if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v)){mark('strategyConfigHash');return null;}return v;};
 function copy(value,key,depth=0){
  if(value==null)return null;
  if(typeof value==='boolean'||finite(value))return value;
  if(typeof value==='string')return clip(value,key);
  if(depth>=3){mark(key);return null;}
  if(Array.isArray(value)){
   if(value.length>8)mark(key);
   return value.slice(0,8).map((v,i)=>copy(v,key+'.'+i,depth+1));
  }
  if(object(value)){
   const originalKeys=Object.keys(value),keys=originalKeys.filter(k=>k.length<=80&&!['__proto__','prototype','constructor'].includes(k));
   if(keys.length>12||keys.length!==originalKeys.length)mark(key);
   return Object.fromEntries(keys.slice(0,12).map(k=>[k,copy(value[k],key+'.'+k,depth+1)]));
  }
  mark(key);return null;
 }
 const pick=(value,keys,key)=>object(value)?Object.fromEntries(keys.map(k=>[k,copy(value[k],key+'.'+k)])):null;
 const from=(key)=>own(item,key)?item[key]:!reason?r?.[key]:null;
 const descriptor=key=>{const value=copy(from(key),key);if(size(value)>512){mark(key);return null;}return value;};
 const expires=key=>{const value=from(key);if(value==null)return null;if(stamp(value)==null){mark(key);return null;}return value;};
 const sourceAsOf=instant(r?.asOf)?r.asOf:null;
 const reason=!r?'RATIONALE_MISSING':r.symbol!==symbol?'RATIONALE_IDENTITY_MISMATCH':
  sourceAsOf===null?'RATIONALE_CLOCK_UNKNOWN':!instant(screenAsOf)||sourceAsOf>screenAsOf?'RATIONALE_AFTER_SCREEN':null;
 const context={schemaVersion:1,status:reason?'unknown':'recorded',reason,sourceAsOf,
  signalId:id(item.signalId??(!reason?r?.signalId:null),'signalId'),
  rationaleVersion:!reason?id(r?.rationaleVersion,'rationaleVersion'):null,
  strategyVersion:id(item.strategy?.ruleVersion??item.strategy?.version??(!reason?r?.strategyVersion:null),'strategyVersion'),
  strategyConfigHash:configHash(item.strategy?.configHash??(!reason?r?.strategyConfigHash:null)),
  horizon:descriptor('horizon'),holdingPeriod:descriptor('holdingPeriod'),
  expiresAt:expires('expiresAt'),validUntil:expires('validUntil'),
  conditions:null,evidenceReferences:null,...FLAGS};
 if(reason)return context;
 context.selection=pick(r.selection,['status','originalScannerPassed','officialCandidate','watchEligible','ruleCount','independentFamilyCount','explanation'],'selection');
 context.market=pick(r.market,['status','breadthScore','source'],'market');
 context.sector=pick(r.sector,['status','name','relativeStrength','source'],'sector');
 context.price=pick(r.price,['status','date','close','previousClose','changePct','direction','source','observedAt'],'price');
 context.conditions=pick(r.conditions,['satisfied','waiting','invalidation'],'conditions');
 context.reviewPriority=pick(r.reviewPriority,['lane','order','missing','riskReasons','sourceStatus','rankingScope'],'reviewPriority');
 context.evidenceIndependence=pick(r.evidenceIndependence,['independenceCertified','independentConfirmations','matchedFamilyCount','sharedEvidenceGroups','meaning'],'evidenceIndependence');
 context.ruleCoverage=pick(r.ruleCoverage,['providedMatchedRules','displayedMatchedRules','omittedRuleIds','upstreamScope'],'ruleCoverage');
 for(const key of ['facts','risks','limitations','counterEvidence'])context[key]=copy(r[key],key);
 // Keep the exact frozen research decision identity with the original
 // screen event; do not create a separate archive or manufacture a label.
 const early=item.earlyResearch;
 if(early!==undefined){
  const usable=object(early)&&early.symbol===symbol&&instant(early.asOf)&&early.asOf<=sourceAsOf&&early.canTrade===false&&early.canNotify===false&&
   early.status==='observed-unverified'&&typeof early.evidenceFingerprint==='string'&&/^[a-f0-9]{64}$/.test(early.evidenceFingerprint)&&
   typeof early.ruleVersion==='string'&&early.ruleVersion.length>0&&early.ruleVersion.length<=160&&
   instant(early.barKnownAt)&&early.barKnownAt<=early.asOf&&typeof early.source==='string'&&early.source.trim()&&
   ['observe','confirmation-candidate','risk-review','none'].includes(early.stage)&&
   Array.isArray(early.signals)&&Array.isArray(early.riskSignals)&&[...early.signals,...early.riskSignals].every(s=>s&&typeof s.id==='string');
  if(!usable){context.status='partial';context.reason=context.reason||'EARLY_DECISION_IDENTITY_OR_CLOCK_UNAVAILABLE';}
  context.earlyResearch=usable?{
   status:early.status,asOf:early.asOf,tradeDate:clip(early.tradeDate,'earlyResearch',10),ruleVersion:id(early.ruleVersion,'earlyResearch'),
   evidenceFingerprint:early.evidenceFingerprint,stage:clip(early.stage,'earlyResearch',40),source:clip(early.source,'earlyResearch',120),barKnownAt:early.barKnownAt,
   signalIds:copy((Array.isArray(early.signals)?early.signals:[]).map(x=>x.id),'earlyResearch'),
   riskIds:copy((Array.isArray(early.riskSignals)?early.riskSignals:[]).map(x=>x.id),'earlyResearch'),
   effectVerified:false,canTrade:false,canNotify:false
  }:{status:'unknown',reason:'EARLY_DECISION_IDENTITY_OR_CLOCK_UNAVAILABLE'};
 }
 if(Array.isArray(r.evidenceReferences)){
  if(r.evidenceReferences.length>8)mark('evidenceReferences');
  context.evidenceReferences=r.evidenceReferences.slice(0,8).map((ref,i)=>{
   const value=pick(ref,['kind','source','tradeDate','observedAt','availableAt','knownAt','recordedAt','status'],'evidenceReferences.'+i);
   if(!value)return {kind:null,status:'unknown',reason:'INVALID_EVIDENCE_REFERENCE'};
   // Negative evidence must survive projection. Dropping these declarations
   // can otherwise turn a withdrawn source into an apparently usable one.
   for(const key of [...evidenceFlags,...evidenceClocks,'evidenceStatus','mode','closed','isClosed','quality','missingReason','missingReasons'])
    if(own(ref,key)&&!own(value,key))value[key]=copy(ref[key],'evidenceReferences.'+i+'.'+key);
   if(ref.kind==='sector')for(const key of ['effectiveFrom','effectiveTo'])
    if(ref[key]!=null)value[key]=stamp(ref[key])??'invalid';
   const invalidMembership=ref.kind==='sector'&&(ref.effectiveFrom!=null||ref.effectiveTo!=null)&&!sectorMembershipWindow(ref,{asOf:sourceAsOf}).valid;
   if(invalidMembership){
    value.reportedStatus=value.status;value.status='unknown';
    if(context.sector)context.sector={status:'unknown',name:null,relativeStrength:null,source:null};
   }
   const unusable=invalidMembership||!contextVisible(ref,sourceAsOf)||evidenceFlags.some(k=>declaredTrue(value[k]))||unusableStatus(value.status)||unusableStatus(value.evidenceStatus)||
    ['simulation','simulated','synthetic','mock','fixture'].includes(value.mode)||
    typeof value.source==='string'&&['simulated','synthetic','mock','fixture'].includes(value.source.trim().toLowerCase())||
    ['retractedAt','supersededAt','invalidatedAt'].some(k=>value[k]!=null)||
    value.closed===false||value.isClosed===false||value.quality?.usable===false||value.quality?.fresh===false||
    declaredTrue(value.quality?.simulated)||unusableStatus(value.quality)||
    typeof value.missingReason==='string'&&!!value.missingReason.trim()||Array.isArray(value.missingReasons)&&value.missingReasons.length>0;
   if(unusable){context.status='partial';context.reason=context.reason||'EVIDENCE_DECLARED_UNUSABLE';}
   if(typeof value.source!=='string'||!value.source.trim()){context.status='partial';context.reason=context.reason||'EVIDENCE_SOURCE_UNKNOWN';}
   const future=evidenceClocks.some(k=>value[k]!=null&&stamp(value[k])!==null&&stamp(value[k])>sourceAsOf);
   const invalid=evidenceClocks.some(k=>value[k]!=null&&stamp(value[k])===null);
   if(future||invalid){value.reportedStatus=value.status;value.status=future?'not-known-at-signal':'unknown-clock';
    context.status='partial';context.reason=future?'EVIDENCE_CLOCK_AFTER_SIGNAL':'EVIDENCE_CLOCK_INVALID';}
   const observed=stamp(value.observedAt??value.sourceTimestamp),recorded=stamp(value.recordedAt);
   const reversed=observed!==null&&['knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt'].some(k=>stamp(value[k])!==null&&stamp(value[k])<observed)||
    recorded!==null&&['knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt'].some(k=>stamp(value[k])!==null&&stamp(value[k])>recorded)||
    stamp(value.sourceTimestamp)!==null&&stamp(value.observedAt)!==null&&stamp(value.sourceTimestamp)>stamp(value.observedAt);
   if(reversed){context.status='partial';context.reason=context.reason||'EVIDENCE_CLOCK_ORDER_INVALID';}
   return value;
  });
 }
 // An explicit child price clock cannot inherit an earlier parent as-of.
 if(context.price?.observedAt!=null&&(stamp(context.price.observedAt)===null||stamp(context.price.observedAt)>sourceAsOf)){
  context.price.reportedStatus=context.price.status;context.price.status='not-known-at-signal';
  context.status='partial';context.reason='EVIDENCE_CLOCK_AFTER_SIGNAL';
 }
 context.truncation={fields:[...fields]};
 // Keep causal identity, clocks, waiting conditions and review lane before
 // verbose narrative. Every removed field remains visible as a limitation.
 for(const key of ['counterEvidence','facts','limitations','risks','ruleCoverage','evidenceIndependence','selection','price','market','sector','evidenceReferences','conditions','reviewPriority','earlyResearch']){
  if(size(context)<=MAX_CONTEXT)break;
  if(context[key]!=null){context[key]=null;mark(key);context.truncation.fields=[...fields];}
 }
 if(fields.size){context.status='partial';context.reason=context.reason||'CONTEXT_TRUNCATED';}
 // Optional original strategy detail is subordinate to the existing context budget.
 // Ordinary unmet strategy conditions are research observations, not new risk gates.
 if(Array.isArray(r.strategyEvaluations)){
  const all=r.strategyEvaluations;
  const projected=all.slice(0,8).map(row=>{
   const value=pick(row,['strategyIdentity','strategyId','name','family','status','score','adjusted','evidenceStatus','hits','counterEvidence'],'strategyEvaluations');
   if(value&&value.strategyIdentity!==row?.strategyIdentity){value.strategyIdentity=null;mark('strategyEvaluations');}
   if(value&&value.strategyId!==row?.strategyId){value.strategyId=null;mark('strategyEvaluations');}
   return value;
  });
  const clipped=fields.delete('strategyEvaluations')||projected.length!==all.length||projected.some(v=>!v);
  const receipt={total:all.length,retained:0,status:'partial'};
  context.strategyEvaluationCoverage=receipt;
  context.strategyEvaluations=[];
  for(const value of projected){
   if(!value)continue;
   context.strategyEvaluations.push(value);receipt.retained++;
   if(size(context)>MAX_CONTEXT){context.strategyEvaluations.pop();receipt.retained--;break;}
  }
  if(!clipped&&receipt.retained===receipt.total)receipt.status='provided';
  if(size(context)>MAX_CONTEXT){delete context.strategyEvaluations;delete context.strategyEvaluationCoverage;}
 }
 return context;
}
function attachScreenResearchContexts(record,items){
 const coverage={scope:'original-screen-order',rows:record.rows.length,provided:items.filter(x=>object(x?.rationale)).length,
  recorded:0,partial:0,unknown:0,omitted:0,identityOmitted:0,budgetBytes:Math.max(0,Math.min(MAX_ADDED,MAX_SCREEN-size(record)))};
 let remaining=coverage.budgetBytes;
 const omitted={schemaVersion:1,status:'omitted-capacity',reason:'SCREEN_CONTEXT_CAPACITY'},overhead=20,minCost=size(omitted)+overhead;
 const contexts=items.map(item=>freezeContext(item,record.asOf));
 let compact=contexts.map(c=>({...omitted,signalId:c.signalId,sourceAsOf:c.sourceAsOf,strategyVersion:c.strategyVersion,
  strategyConfigHash:c.strategyConfigHash,rationaleVersion:c.rationaleVersion,expiresAt:c.expiresAt,validUntil:c.validUntil,horizon:c.horizon,holdingPeriod:c.holdingPeriod}));
 if(compact.reduce((n,c)=>n+size(c)+overhead,0)>remaining)
  compact=contexts.map(c=>({...omitted,signalId:c.signalId,sourceAsOf:c.sourceAsOf}));
 let reserved=compact.reduce((n,c)=>n+size(c)+overhead,0);
 for(let i=0;i<record.rows.length;i++){
  const context=contexts[i],cost=size(context)+overhead,compactCost=size(compact[i])+overhead;reserved-=compactCost;
  if(cost<=remaining-reserved){record.rows[i].researchContext=context;remaining-=cost;coverage[context.status]++;}
  else{coverage.omitted++;
   if(compactCost<=remaining){record.rows[i].researchContext=compact[i];remaining-=compactCost;}
   else{if(context.signalId!==null)coverage.identityOmitted++;if(minCost<=remaining){record.rows[i].researchContext={...omitted};remaining-=minCost;}}
  }
 }
 coverage.reason=coverage.omitted?'原筛选全部保留；新增研究详情达到容量预算，未保存的上下文须保持未知':null;
 record.researchContextCoverage=coverage;return record;
}
module.exports={attachScreenResearchContexts};
