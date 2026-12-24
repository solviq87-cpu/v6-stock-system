'use strict';
/**
 * Optional STRICT prospective candidate commitment.
 * A candidate must be committed BEFORE the earliest new frozen signal being
 * used to test it. Merely hashing an already evaluated candidate is NOT a
 * preregistration.
 */
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const factorPack=require('../../strategies/extended-factor-pack.json');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const SEED_MODE='v6-shadow-candidate-seed-prereg-v1';
const SEED_POLICY='pack-order-alternating-two-percent-v1';
const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
 Number.isFinite(Date.parse(s+'T00:00:00Z'))&&
 new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
// 冻结正文与采集时点必须同时核对；本地指纹不能替代真实的事前封存。
const timestamp=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const validCapture=(day,t)=>date(day)&&timestamp(t)&&new Date(t+28800000).toISOString().slice(0,10)===day;
function sealedFeature(f){
 if(!plain(f)||!seal(f.fingerprint)||!validCapture(f.signalDay,f.capturedAt))return false;
 const {fingerprint,...payload}=f;
 try{return hash(payload)===fingerprint;}catch{return false;}
}
function bodyMatches(row,reg,after){
 const body=row.features;
 if(!plain(body)||body.signalDay!==row.day||body.capturedAt!==row.featureCapturedAt||body.packFingerprint!==reg.packFingerprint||
    !declaredDefinitions(body.factors,reg.factorIds))return false;
 if(body.mode==='frozen-factor-feature-episode'||Object.hasOwn(body,'features')||Object.hasOwn(body,'originalCohortFrozenAt')){
  const frozen=body.originalCohortFrozenAt;
  if(!validCapture(row.day,frozen)||frozen>body.capturedAt||!Array.isArray(body.features)||!body.features.length||
     body.features.some(s=>!validCapture(row.day,s?.signalAt)||s.signalAt<=after||s.signalAt>frozen))return false;
 }
 const defs=body.factors.map(d=>({id:d.id,baseWeight:d.baseWeight}));
 const declared=reg.factorDefinitions?.map(d=>({id:d.id,baseWeight:d.baseWeight}));
 if(declared&&hash(defs)!==hash(declared))return false;
 try{return hash(body)===row.featureFingerprint;}catch{return false;}
}
// The model receipt binds the exact research proposal, not merely the model name.
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const validIds=ids=>Array.isArray(ids)&&ids.length>=2&&ids.length<=100&&new Set(ids).size===ids.length&&
 Array.from(ids).every(id=>typeof id==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_-]{0,79}$/.test(id)&&!Object.hasOwn(Object.prototype,id)&&id!=='prototype');
const plain=record;
const ownData=(row,key)=>{const d=Object.getOwnPropertyDescriptor(row,key);return !!d&&d.enumerable&&Object.hasOwn(d,'value');};
const weightMap=(w,ids)=>record(w)&&Reflect.ownKeys(w).length===ids.length&&ids.every(id=>ownData(w,id)&&Number.isFinite(w[id])&&w[id]>0);
// Preserve the original factor-pack absolute envelope alongside the model receipt.
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
function declaredDefinitions(defs,ids){
 if(!Array.isArray(defs)||defs.length!==ids.length||!validIds(ids)||
    Array.from(defs).some((d,i)=>!record(d)||!ownData(d,'id')||!ownData(d,'baseWeight')||d.id!==ids[i]||!positive(d.baseWeight)))return null;
 return defs;
}
function canonicalDefinitions(ids,packFingerprint){
 if(packFingerprint!==hash(factorPack))return null;
 return ids.map(id=>{const f=factorPack.factors.find(x=>x.id===id);
  return f?{id,baseWeight:f.weight}:null;});
}
function weightsValid(candidate,accepted,ids,definitions=null){
 if(!validIds(ids)||!weightMap(candidate,ids)||!weightMap(accepted,ids)||
    definitions!==null&&!declaredDefinitions(definitions,ids))return false;
 if(![candidate,accepted].every(w=>Number.isFinite(ids.reduce((sum,id)=>sum+w[id],0)))||
    definitions!==null&&!Number.isFinite(definitions.reduce((sum,d)=>sum+d.baseWeight,0)))return false;
 return ids.every((id,i)=>{
  const c=candidate[id],a=accepted[id],base=definitions?.[i].baseWeight;
  if(c<a*.92-1e-7||c>a*1.08+1e-7)return false;
  if(base!==undefined&&(!positive(base*.5)||!positive(base*1.5)||
     a<base*.5||a>base*1.5||c<base*.5||c>base*1.5))return false;
  return true;
 });
}
function modelCandidateBinding({autoSourceFingerprint,packFingerprint,latestFrozenSignalDay,factorDefinitionsFingerprint,factorIds,acceptedWeights,candidateWeights}){
 return hash({autoSourceFingerprint,packFingerprint,latestFrozenSignalDay,factorDefinitionsFingerprint,factorIds,
  acceptedWeights:factorIds.map(id=>acceptedWeights[id]),candidateWeights:factorIds.map(id=>candidateWeights[id])});
}
function verifyModelCandidateProvenance(reg){
 const p=reg?.modelProvenance,ids=reg?.factorIds,review=p?.outputReview;
 const code=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'local-model-learning-proposer.js'))).digest('hex');
 if(!record(p)||p.method!=='ollama-native-structured'||typeof p.modelName!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(p.modelName)||
    p.algorithmFingerprint!==code||!['digest','requestFingerprint','responseFingerprint','candidateBindingFingerprint'].every(k=>seal(p[k]))||
    !record(p.hypothesis)||p.hypothesis.label!=='model-hypothesis'||typeof p.hypothesis.rationale!=='string'||p.hypothesis.rationale.length>120||
    Object.hasOwn(p,'dictionaryVersion')!==Object.hasOwn(p,'dictionaryFingerprint')||
    (Object.hasOwn(p,'dictionaryVersion')&&(typeof p.dictionaryVersion!=='string'||!p.dictionaryVersion||p.dictionaryVersion.length>160||!seal(p.dictionaryFingerprint)))||
    !record(review)||!['structured-reference-interval','legacy-envelope-only'].includes(review.policy)||
    !['rationaleVerified','sourceAuthenticated','trainingEligible','autoPromotion'].every(k=>review[k]===false)||
    !seal(reg.autoSourceFingerprint)||!seal(reg.packFingerprint)||!date(reg.latestFrozenSignalDay)||!seal(reg.factorDefinitionsFingerprint)||
    !validIds(ids)||!weightMap(reg.acceptedWeights,ids)||!weightMap(reg.candidateWeights,ids)||
    p.candidateBindingFingerprint!==modelCandidateBinding(reg))
  throw Error('本地模型候选来源、权重绑定或代码指纹无效');
 return true;
}
function verifyUnchangedModelReview(receipt,{cacheKey,sourceFingerprint,sourceLastObservationDay,latestFrozenSignalDay,packFingerprint,factorDefinitionsFingerprint,factorIds,acceptedWeights,modelName,digest,now=Date.now()}={}){
 const {fingerprint,...body}=receipt||{};
 if(!record(receipt)||!seal(fingerprint)||fingerprint!==hash(body)||receipt.schemaVersion!==1||
    receipt.mode!=='v6-local-model-review-v1'||receipt.cacheKey!==cacheKey||receipt.sourceFingerprint!==sourceFingerprint||
    receipt.status!=='model-retained-unchanged'||receipt.canTrade!==false||receipt.productionWeightsChanged!==false||
    !date(receipt.latestFrozenSignalDay)||!date(sourceLastObservationDay)||!date(latestFrozenSignalDay)||
    receipt.latestFrozenSignalDay<sourceLastObservationDay||receipt.latestFrozenSignalDay>latestFrozenSignalDay||
    !Number.isSafeInteger(now)||!Number.isSafeInteger(receipt.reviewedAt)||receipt.reviewedAt<=0||receipt.reviewedAt>now||
    receipt.reviewedAt<Date.parse(receipt.latestFrozenSignalDay+'T00:00:00+08:00')||
    receipt.modelProvenance?.modelName!==modelName||receipt.modelProvenance?.digest!==digest)
  throw Error('本地模型复核档案完整性无效');
 return verifyModelCandidateProvenance({autoSourceFingerprint:sourceFingerprint,packFingerprint,
  latestFrozenSignalDay:receipt.latestFrozenSignalDay,factorDefinitionsFingerprint,factorIds,acceptedWeights,
  candidateWeights:acceptedWeights,modelProvenance:receipt.modelProvenance});
}
const policyFiles=[
 'factor-shadow-evolution.js','factor-learning-reliability.js',
 'factor-redundancy.js','factor-marginal-contribution.js',
 'factor-model-comparison.js', 'factor-size-style-evidence.js','fayo-model-evidence-audit.js','fayo-final-model-review.js','factor-global-trial-budget.js',
 'factor-candidate-prereg.js','factor-evidence-capture.js','factor-shadow-candidate-proposer.js','local-model-learning-proposer.js',
 'factor-maturity-manifest.js','factor-daily-research-cycle.js',
 '../../scripts/factor-shadow-worker.js'
];
function currentResearchCodeFingerprint(){
 return hash(policyFiles.map(file=>[file,
  crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,file))).digest('hex')]));
}
// This policy is deliberately fixed before any result exists. Its direction
// follows pack order, never a ranking, feature score, or historical return.
function seedDefinition(config){
 if(!plain(config)||Reflect.ownKeys(config).some(k=>typeof k!=='string'||!ownData(config,k))||config.schemaVersion!==1||config.mode!=='v6-fixed-shadow-seed-config-v1'||
    config.researchOnly!==true||config.canTrade!==false||config.seedPolicy!==SEED_POLICY||
    Object.keys(config).some(k=>!['schemaVersion','mode','researchOnly','canTrade','seedPolicy','factorIds'].includes(k))||
    !validIds(config.factorIds)||
    config.factorIds.some(id=>!factorPack.factors.some(f=>f.id===id)))
  throw Error('固定种子配置协议无效，禁止外部权重或结果选择');
 const definitions=factorPack.factors.filter(f=>config.factorIds.includes(f.id))
  .map(f=>({id:f.id,field:f.field,baseWeight:f.weight,group:f.group}));
 const acceptedWeights=Object.fromEntries(definitions.map(f=>[f.id,f.baseWeight]));
 const candidateWeights=Object.fromEntries(definitions.map((f,i)=>
  [f.id,+(f.baseWeight*(i%2===0?1.02:.98)).toFixed(8)]));
 return {definitions,acceptedWeights,candidateWeights};
}
function verifySeedRegistrationMetadata(reg){
 const {fingerprint,...payload}=reg||{};
 const definition=seedDefinition(reg?.seedConfig);
 const prefix=reg.frozenPrefixFingerprints;
 if(reg.mode!==SEED_MODE||reg.schemaVersion!==1||fingerprint!==hash(payload)||Object.hasOwn(reg,'modelProvenance')||
    reg.candidateOrigin!=='fixed-pack-seed-v1'||reg.seedPolicy!==SEED_POLICY||
    reg.seedConfigFingerprint!==hash(reg.seedConfig)||reg.packFingerprint!==hash(factorPack)||
    !seal(reg.algorithmFingerprint)||
    !timestamp(reg.registeredAt)||!timestamp(reg.recordedAt)||reg.recordedAt<reg.registeredAt||
    reg.recordedAt>reg.registeredAt+60000||
    reg.parentAcceptedFingerprint!==null||reg.parentTrialFingerprint!==null||
    reg.canTrade!==false||reg.productionWeightsChanged!==false||reg.sealedBeforeFutureSignals!==true||
    hash(reg.factorDefinitions)!==hash(definition.definitions)||
    hash(reg.factorIds)!==hash(definition.definitions.map(f=>f.id))||
    hash(reg.acceptedWeights)!==hash(definition.acceptedWeights)||
    hash(reg.candidateWeights)!==hash(definition.candidateWeights)||
    !Array.isArray(prefix)||prefix.length>400||prefix.some(fp=>!seal(fp))||
    new Set(prefix).size!==prefix.length||
    (prefix.length===0?(reg.latestFrozenSignalDay!==null||reg.lastFrozenCapturedAt!==null):
     (!validCapture(reg.latestFrozenSignalDay,reg.lastFrozenCapturedAt)||reg.registeredAt<reg.lastFrozenCapturedAt)))
  throw Error('固定种子预注册元信息或完整性无效');
 return definition;
}
function preregisterSeedCandidate({features=[],seedConfig,registeredAt}={}){
 const definition=seedDefinition(seedConfig),packFingerprint=hash(factorPack),recordedAt=Date.now();
 if(!Array.isArray(features)||features.length>400||
    !timestamp(registeredAt)||!timestamp(recordedAt)||recordedAt<registeredAt||recordedAt>registeredAt+60000)
  throw Error('固定种子预注册输入协议无效');
 const ordered=[...features].sort((a,b)=>String(a?.signalDay).localeCompare(String(b?.signalDay)));
 if(new Set(ordered.map(f=>f?.fingerprint)).size!==ordered.length||ordered.some((f,i)=>!sealedFeature(f)||
    f.packFingerprint!==packFingerprint||hash(f.factors)!==hash(definition.definitions)||
    !Number.isSafeInteger(f.capturedAt)||f.capturedAt<=0||f.capturedAt>registeredAt||
    (i>0&&ordered[i-1].signalDay===f.signalDay)))
  throw Error('固定种子真实冻结前缀或因子定义无效');
 const latest=ordered.at(-1),payload={schemaVersion:1,mode:SEED_MODE,
  candidateOrigin:'fixed-pack-seed-v1',seedPolicy:SEED_POLICY,seedConfig:{...seedConfig,factorIds:[...seedConfig.factorIds]},
  seedConfigFingerprint:hash(seedConfig),registeredAt,recordedAt,
  latestFrozenSignalDay:latest?.signalDay??null,lastFrozenCapturedAt:latest?.capturedAt??null,
  frozenPrefixFingerprints:ordered.map(f=>f.fingerprint),
  factorDefinitions:definition.definitions,factorIds:definition.definitions.map(f=>f.id),
  packFingerprint,algorithmFingerprint:currentResearchCodeFingerprint(),
  acceptedWeights:definition.acceptedWeights,candidateWeights:definition.candidateWeights,
  parentAcceptedFingerprint:null,parentTrialFingerprint:null,sealedBeforeFutureSignals:true,
  canTrade:false,productionWeightsChanged:false};
 const entry={...payload,fingerprint:hash(payload)};
 verifySeedRegistrationMetadata(entry);
 return entry;
}
// The same frozen prefix and actual capture receipts must support every
// tested day, not merely the first supplied holdout row. A valid SHA seals
// the registration's contents; it does not establish that a caller's
// independently supplied sample list matches those frozen observations.
function matchesFrozenWindows(reg,sorted,freshTest,sealedAt,pending=false){
 const prefix=reg.frozenPrefixFingerprints;
 if(!Array.isArray(prefix)||!Array.isArray(sorted)||!Array.isArray(freshTest)||
    !Number.isSafeInteger(sealedAt)||sealedAt<=0||sorted.length>400||
    prefix.length>sorted.length||(!pending&&(prefix.length===sorted.length||!freshTest.length))||freshTest.length>sorted.length)
  return false;
 const seen=new Set(),byDay=new Map(),native=sorted.some(row=>row&&Object.hasOwn(row,'features'));
 for(let i=0;i<sorted.length;i++){
  const row=sorted[i];
  if(!validCapture(row?.day,row?.featureCapturedAt)||!seal(row.featureFingerprint)||seen.has(row.featureFingerprint)||
     (i>0&&sorted[i-1].day>=row.day)||native&&!bodyMatches(row,reg,i<prefix.length?0:sealedAt)||(i<prefix.length?
      row.featureFingerprint!==prefix[i]||row.featureCapturedAt>reg.registeredAt:
      row.featureCapturedAt<=sealedAt))return false;
  seen.add(row.featureFingerprint);byDay.set(row.day,{row,index:i});
 }
 const edge=sorted[prefix.length-1];
 if(reg.latestFrozenSignalDay!==(edge?.day??null)||
    reg.lastFrozenCapturedAt!==(edge?.featureCapturedAt??null))return false;
 let previousDay=null;
 for(const sample of freshTest){
  const match=byDay.get(sample?.day);
  if(!match||match.index<prefix.length||
     sample.featureCapturedAt!==match.row.featureCapturedAt||
     (Object.hasOwn(sample,'featureFingerprint')&&sample.featureFingerprint!==match.row.featureFingerprint)||
     (previousDay!==null&&sample.day<=previousDay))return false;
  previousDay=sample.day;
 }
 return true;
}
function verifySeedCandidate(reg,{sorted,ids,packFingerprint,oldWeights,
 previousFingerprint,previousTrialFingerprint,freshTest}={},pending=false){
 verifySeedRegistrationMetadata(reg);
 const prefix=reg.frozenPrefixFingerprints,first=freshTest[0],
  sealedAt=Math.max(reg.registeredAt,reg.recordedAt);
 if(reg.algorithmFingerprint!==currentResearchCodeFingerprint()||
    reg.packFingerprint!==packFingerprint||previousFingerprint||previousTrialFingerprint||
    hash(reg.factorIds)!==hash(ids)||hash(reg.acceptedWeights)!==hash(oldWeights)||
    !matchesFrozenWindows(reg,sorted,freshTest,sealedAt,pending))
  throw Error('固定种子预注册时点、冻结前缀或模型血缘不一致');
 if(pending)return {status:'candidate-waiting-verified',registrationFingerprint:reg.fingerprint,
  registeredAt:reg.registeredAt,frozenPrefixDays:prefix.length,canTrade:false,productionWeightsChanged:false};
 return {status:'candidate-committed-before-new-signal',registrationFingerprint:reg.fingerprint,
  registeredAt:reg.registeredAt,recordedAt:reg.recordedAt,frozenPrefixDays:prefix.length,holdoutFirstDay:first.day,
  candidateOrigin:reg.candidateOrigin,registrationClockEvidence:'recorded-wall-clock',
  featureBodyEvidence:sorted.some(row=>Object.hasOwn(row,'features'))?'matched-frozen-body':'fingerprint-references-only',
  canTrade:false,productionWeightsChanged:false};
}
// Generate only a bounded, falsifiable reweighting hypothesis from the
// original frozen prefix. No generated code, invented training evidence or
// authority to approve a model. The exact object is sealed by preregistration.
function registrationHypothesis(reg){
 const canonical=reg.packFingerprint===hash(factorPack);
 const changes=reg.factorIds.filter(id=>reg.candidateWeights[id]!==reg.acceptedWeights[id]).map(id=>{
  const f=canonical?factorPack.factors.find(x=>x.id===id):null;
  return {factorId:id,field:f?.field??null,group:f?.group??null,oldWeight:reg.acceptedWeights[id],proposedWeight:reg.candidateWeights[id]};
 });
 return {mode:'bounded-frozen-reweight-hypothesis-v1',status:changes.length?'falsifiable-research-only':'no-weight-change',operator:'bounded-reweight-only',changes,
  economicRationale:'Relative factor contribution may change with market participation; redundant signals may overcount the same information. This is a hypothesis, not a causal finding.',
  sourceFingerprint:reg.autoSourceFingerprint??null,frozenPrefixFingerprint:hash(reg.frozenPrefixFingerprints),frozenPrefixDays:reg.frozenPrefixFingerprints.length,availableThrough:reg.lastFrozenCapturedAt,registeredAt:reg.registeredAt,
  testMetric:'original paired daily rank IC versus immutable baseline',counterexamples:['mean uplift <= 0.002','positive paired uplift on fewer than 60% of days','either half mean uplift < -0.001','missing, overlapping or insufficient mature held-out evidence'],
  generatedCodeAllowed:false,independentDataCertified:false,canTrade:false,canApprove:false};
}
function preregisterCandidate({features,candidateWeights,acceptedWeights,
 registeredAt,parentAcceptedFingerprint=null,parentTrialFingerprint=null,
 packFingerprint,autoSourceFingerprint=null,modelProvenance}={}){
 if(!Array.isArray(features)||features.length<36||features.length>400||
    !Number.isSafeInteger(registeredAt)||registeredAt<=0||
    !/^[0-9a-f]{64}$/.test(packFingerprint||'')||
    !record(candidateWeights)||!record(acceptedWeights)||
    (autoSourceFingerprint!==null&&(!seal(autoSourceFingerprint)||autoSourceFingerprint!==(parentTrialFingerprint??parentAcceptedFingerprint)))||
    (modelProvenance!==undefined&&autoSourceFingerprint===null))
  throw Error('候选预注册输入协议无效');
 const ordered=[...features];
 if(ordered.some(x=>!date(x?.signalDay)))
  throw Error('候选预注册存在无效冻结信号日期');
 ordered.sort((a,b)=>a.signalDay.localeCompare(b.signalDay));
 const latest=ordered.at(-1);
 const defs=ordered[0]?.factors;
 const ids=Array.isArray(defs)?defs.map(x=>x?.id):null;
 const canonical=validIds(ids)?canonicalDefinitions(ids,packFingerprint):null;
 if(!validIds(ids)||!declaredDefinitions(defs,ids)||
    !weightsValid(candidateWeights,acceptedWeights,ids,defs)||
    (canonical!==null&&(!weightsValid(candidateWeights,acceptedWeights,ids,canonical)||
      defs.some((d,i)=>d.baseWeight!==canonical[i]?.baseWeight)))||
    new Set(ordered.map(f=>f.fingerprint)).size!==ordered.length||
    ordered.some((f,i)=>!date(f?.signalDay)||
     (i>0&&ordered[i-1].signalDay===f.signalDay)||
     !sealedFeature(f)||
     f.packFingerprint!==packFingerprint||
     hash(f.factors)!==hash(defs)||
     !Number.isSafeInteger(f.capturedAt)||f.capturedAt<=0||f.capturedAt>registeredAt))
  throw Error('候选预注册冻结样本、权重边界或完整性无效');
 const payload={schemaVersion:1,mode:'v6-shadow-candidate-prereg-v1',
  registeredAt,latestFrozenSignalDay:latest.signalDay,
  lastFrozenCapturedAt:latest.capturedAt,
  frozenPrefixFingerprints:ordered.map(x=>x.fingerprint),
  factorIds:ids,packFingerprint,algorithmFingerprint:currentResearchCodeFingerprint(),
  factorDefinitions:defs.map(d=>({id:d.id,baseWeight:d.baseWeight})),
  acceptedWeights:{...acceptedWeights},candidateWeights:{...candidateWeights},
  parentAcceptedFingerprint,parentTrialFingerprint,
  ...(autoSourceFingerprint===null?{}:{
   candidateOrigin:'sealed-historical-training-reliability-v1',
   autoSourceFingerprint}),
  ...(modelProvenance===undefined?{}:{factorDefinitionsFingerprint:hash(defs),modelProvenance}),
  sealedBeforeFutureSignals:true,
  canTrade:false,productionWeightsChanged:false};
 if(modelProvenance!==undefined)verifyModelCandidateProvenance(payload);
 if(autoSourceFingerprint!==null)payload.hypothesis=registrationHypothesis(payload);
 return structuredClone({...payload,fingerprint:hash(payload)});
}
function verifyRegistrationWindow(reg,{sorted,ids,packFingerprint,
 oldWeights,previousFingerprint,previousTrialFingerprint,freshTest,definitions}={},pending=false){
 if(!reg||typeof reg!=='object'||!Array.isArray(sorted)||
    !validIds(ids)||!Array.isArray(freshTest))
  throw Error('缺少不可变候选预注册，拒绝事后试验');
 if(reg.mode===SEED_MODE)return verifySeedCandidate(reg,{
  sorted,ids,packFingerprint,oldWeights,previousFingerprint,previousTrialFingerprint,freshTest},pending);
 const {fingerprint,...payload}=reg;
 const first=freshTest[0],prefix=reg.frozenPrefixFingerprints;
 const canonical=canonicalDefinitions(ids,packFingerprint);
 const sealedDefinitions=Object.hasOwn(reg,'factorDefinitions')?declaredDefinitions(reg.factorDefinitions,ids):null;
 const envelope=canonical??sealedDefinitions;
 if(fingerprint!==hash(payload)||reg.mode!=='v6-shadow-candidate-prereg-v1'||
    reg.schemaVersion!==1||reg.canTrade!==false||
    reg.productionWeightsChanged!==false||
    reg.sealedBeforeFutureSignals!==true||
    reg.packFingerprint!==packFingerprint||
    reg.algorithmFingerprint!==currentResearchCodeFingerprint()||
    reg.parentAcceptedFingerprint!==(previousFingerprint||null)||
    reg.parentTrialFingerprint!==(previousTrialFingerprint||null)||
    (Object.hasOwn(reg,'candidateOrigin')!==Object.hasOwn(reg,'autoSourceFingerprint'))||
    (reg.candidateOrigin!==undefined&&(
     reg.candidateOrigin!=='sealed-historical-training-reliability-v1'||
     !seal(reg.autoSourceFingerprint)||reg.autoSourceFingerprint!==(previousTrialFingerprint??previousFingerprint)))||
    hash(reg.factorIds)!==hash(ids)||hash(reg.acceptedWeights)!==hash(oldWeights)||
    !Array.isArray(prefix)||prefix.length<36||
    !matchesFrozenWindows(reg,sorted,freshTest,reg.registeredAt,pending)||
    (Object.hasOwn(reg,'factorDefinitions')&&!sealedDefinitions)||
    (canonical!==null&&sealedDefinitions!==null&&hash(canonical)!==hash(sealedDefinitions))||
    !weightsValid(reg.candidateWeights,reg.acceptedWeights,ids,envelope)||
    !weightMap(oldWeights,ids)||
    Object.hasOwn(reg,'modelProvenance')!==Object.hasOwn(reg,'factorDefinitionsFingerprint'))
  throw Error('候选预注册时点、冻结前缀或模型血缘不一致，拒绝样本外验证');
 if(definitions!==undefined){
  if(!declaredDefinitions(definitions,ids)||
     (envelope!==null&&hash(definitions.map(d=>({id:d.id,baseWeight:d.baseWeight})))!==hash(envelope))||
     (Object.hasOwn(reg,'modelProvenance')&&hash(definitions)!==reg.factorDefinitionsFingerprint))
   throw Error('候选预注册与实际冻结因子定义不一致');
 }
 if(Object.hasOwn(reg,'modelProvenance'))verifyModelCandidateProvenance(reg);
 if(reg.autoSourceFingerprint!==undefined&&(!record(reg.hypothesis)||hash(reg.hypothesis)!==hash(registrationHypothesis(reg)))||reg.autoSourceFingerprint===undefined&&Object.hasOwn(reg,'hypothesis'))
  throw Error('候选预注册假设与原冻结前缀或权重不一致');
 if(pending)return {status:'candidate-waiting-verified',registrationFingerprint:reg.fingerprint,
  registeredAt:reg.registeredAt,frozenPrefixDays:prefix.length,canTrade:false,productionWeightsChanged:false};
 return {status:'candidate-committed-before-new-signal',
  registrationFingerprint:fingerprint,registeredAt:reg.registeredAt,
  frozenPrefixDays:prefix.length,holdoutFirstDay:first.day,registrationClockEvidence:'declared-registration-time',
  featureBodyEvidence:sorted.some(row=>Object.hasOwn(row,'features'))?'matched-frozen-body':'fingerprint-references-only',
  canTrade:false,productionWeightsChanged:false};
}
// Waiting is not a holdout inspection. Reuse the exact same archive/weight
// and capture-window checks, without inventing a fresh sample or certifying it.
function verifyPendingCandidateRegistration(reg,context={}){
 return verifyRegistrationWindow(reg,{...context,freshTest:[]},true);
}
function verifyPreregisteredCandidate(reg,context={}){
 return verifyRegistrationWindow(reg,context,false);
}
module.exports={preregisterCandidate,verifyPreregisteredCandidate,verifyPendingCandidateRegistration,currentResearchCodeFingerprint,
 preregisterSeedCandidate,verifySeedRegistrationMetadata,SEED_MODE,SEED_POLICY,
 modelCandidateBinding,verifyModelCandidateProvenance,verifyUnchangedModelReview};
