'use strict';

// Read-only intake from the archived DTL40 cap-size consumer (original
// qualified, settingsFor and reservation). Keep the archive intact so
// previously sealed standalone runs continue to identify their source.
// Runtime dispatch needs only these deployed core dependencies.
const crypto=require('node:crypto');
const S=require('./research-workspace-store');
const {verifyEpisode}=require('./factor-shadow-evolution');
const {freezeCohort}=require('./forward-signal-observer');
const {normalizeSizeEvidence,buildSizePartition,sizeReferenceDays}=require('./factor-size-style-evidence');
const {dailyModelClock}=require('../strategy/model-evidence-clock');

const METHOD='dtl40-pit-size-capacity-consumer/non-adopted-v3';
const TYPE='dtl40-capacity-consumer-v1';
const DEFAULT_SETTINGS=Object.freeze({lotSize:100,capitalLevels:[1000000],targetWeight:1,maxParticipationPct:1,feeBps:5,impactBpsAtLimit:50});
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const originalHash=x=>hash(JSON.stringify(x));
const finite=x=>typeof x==='number'&&Number.isFinite(x),stamp=x=>Number.isSafeInteger(x)&&x>0;
const adverse=x=>!!(x&&['synthetic','simulated','fixture','mock','retracted','revoked','sourceConflict'].some(k=>x[k]===true));
const key=(symbol,signalId)=>symbol+':'+signalId;
const STORE_LIMITS=Object.freeze({events:2000,eventBytes:2*1024*1024,totalBytes:128*1024*1024});

function reservation({eventCount,storedBytes,base,joined,partition,config,registered=false}){
 // Conservative upper bound: original finite JSON inputs + original output fixed fields,
 // 2048 bytes per capital row and 2048 per original result envelope, plus event/receipt headroom.
 try{
  const bytes=x=>Buffer.byteLength(JSON.stringify(S.canonical(x)));
  const rows=joined.map(({feature,size,prior})=>({signalId:feature.signalId,symbol:feature.symbol,signalAt:feature.signalAt,sizeEvidence:size,
   group:partition.groups.find(g=>g.members.some(m=>m.symbol===feature.symbol))?.id??null,
   originalInput:{...config,prior,asOf:feature.signalAt,price:feature.baselineClose},output:null}));
  const registrationBytes=bytes({...base,state:'registered-before-capacity-call'})+16384;
  // Original capacity report copies this prior metadata in addition to originalInput.prior.
  // turnoverBasis is not length-limited on the original unadjusted-price branch.
  const copiedMetadataBytes=joined.reduce((n,{prior})=>n+bytes({source:prior.source,dataVersion:prior.dataVersion,observedDate:prior.date,availableAt:prior.availableAt,
   priceBasis:prior.priceBasis,turnoverBasis:prior.turnoverBasis||'original-turnover'}),0);
  const resultBytes=bytes({...base,state:'completed-observational-unverified',registrationHash:'0'.repeat(64),capacityModelCalls:joined.length,partition,rows,limits:[]})+
   joined.length*(2048+2048*config.capitalLevels.length)+copiedMetadataBytes+16384;
  const failureBytes=resultBytes+4096,requiredEvents=registered?2:3;
  const requiredBytes=(registered?0:registrationBytes)+resultBytes+failureBytes;
  const reason=!Number.isSafeInteger(eventCount)||!Number.isSafeInteger(storedBytes)||eventCount<0||storedBytes<0?'INVALID_STORE_RECEIPT':
   [registrationBytes,resultBytes,failureBytes].some(n=>n>STORE_LIMITS.eventBytes)?'SINGLE_EVENT_RESERVE_EXCEEDED':
   eventCount+requiredEvents>STORE_LIMITS.events?'EVENT_COUNT_RESERVE_UNAVAILABLE':storedBytes+requiredBytes>STORE_LIMITS.totalBytes?'TOTAL_BYTES_RESERVE_UNAVAILABLE':null;
  return {ok:reason===null,reason,requiredEvents,requiredBytes,registrationBytes,copiedMetadataBytes,resultBytes,failureBytes,eventCount,storedBytes,limits:STORE_LIMITS};
 }catch{return {ok:false,reason:'OUTPUT_NOT_FINITE_BOUNDED_JSON',limits:STORE_LIMITS};}
}

function settingsFor(settings={}){
 if(!settings||typeof settings!=='object'||Array.isArray(settings)||Object.keys(settings).some(k=>!Object.hasOwn(DEFAULT_SETTINGS,k)))throw Error('容量研究配置字段无效');
 const v={...DEFAULT_SETTINGS,...settings};
 if(!Number.isSafeInteger(v.lotSize)||v.lotSize<1||v.lotSize>10000||!Array.isArray(v.capitalLevels)||v.capitalLevels.length<1||v.capitalLevels.length>50||!v.capitalLevels.every(x=>finite(x)&&x>0&&x<=1e12)||
  !finite(v.targetWeight)||v.targetWeight<=0||v.targetWeight>1||!finite(v.maxParticipationPct)||v.maxParticipationPct<=0||v.maxParticipationPct>100||
  ![v.feeBps,v.impactBpsAtLimit].every(x=>finite(x)&&x>=0&&x<=10000))throw Error('容量研究配置超出原API合同');
 return S.canonical(v);
}

function qualified(inputs,now){
 const reasons=[],missing=(code,object=null)=>reasons.push({code,...(object?{object}:{})});
 for(const [name,x]of Object.entries(inputs))if(x.missing)missing('MISSING_'+name.toUpperCase());
 if(reasons.length)return {reasons};
 const cohort=inputs.cohort.data,episode=inputs.features.data,receipt=inputs.receipt.data,liquidity=inputs.liquidity.data;
 let e;
 try{e=verifyEpisode(episode,now);}catch{missing('ORIGINAL_FEATURE_EPISODE_REJECTED');return {reasons};}
 try{
  const {integrity,...body}=receipt;
  if(integrity!==originalHash(body)||receipt.mode!=='causal-factor-eod-capture-receipt'||receipt.canTrade!==false||receipt.signalDay!==e.signalDay||!stamp(receipt.createdAt)||receipt.createdAt>now||
   receipt.createdAt!==e.capturedAt||!stamp(cohort.frozenAt)||cohort.frozenAt>now||
   new Date(cohort.frozenAt+28800000).toISOString().slice(0,10)!==e.signalDay||e.originalCohortFrozenAt!==cohort.frozenAt||
   S.digest(cohort.feed)!==S.digest(e.priceFeed)||receipt.featureFingerprint!==episode.fingerprint||receipt.cohortFingerprint!==cohort.fingerprint||e.cohortFingerprint!==cohort.fingerprint||
   originalHash(freezeCohort({schemaVersion:1,feed:cohort.feed,signals:cohort.signals},{now:cohort.frozenAt}))!==originalHash(cohort))throw Error();
  if(cohort.signals.length!==e.features.length||!e.features.every(row=>cohort.signals.some(s=>s.signalId===row.signalId&&s.symbol===row.symbol&&s.signalDate===row.signalDate&&s.signalAt===row.signalAt&&s.baselineClose===row.baselineClose)))throw Error();
 }catch{missing('ORIGINAL_CAPTURE_RECEIPT_OR_COHORT_REJECTED');return {reasons};}
 if(adverse(cohort)||adverse(episode)||adverse(receipt)||adverse(liquidity)||[cohort.feed,e.feed,e.priceFeed,liquidity.feed].some(adverse)||
  cohort.signals.some(s=>adverse(s)||/synthetic|simulated|fixture|mock/i.test(String(s.provenance||''))))missing('EXPLICIT_ARTIFICIAL_OR_ADVERSE_INPUT');
 if(liquidity.schemaVersion!==1||liquidity.mode!=='dtl-capacity-point-in-time-input'||liquidity.featureFingerprint!==episode.fingerprint||liquidity.signalDay!==e.signalDay||
  liquidity.feed?.source!=='imported'||liquidity.feed.provider!==e.feed.provider||liquidity.feed.datasetId!==e.feed.datasetId||
  e.priceFeed.provider!==e.feed.provider||e.priceFeed.datasetId!==e.feed.datasetId)missing('SAME_SOURCE_DAY_EPISODE_JOIN_UNAVAILABLE');
 const rows=liquidity.rows;
 if(!Array.isArray(rows)||rows.length!==e.features.length||rows.length>500){missing('INCOMPLETE_ORIGINAL_LIQUIDITY_COHORT');return {reasons};}
 const lookup=new Map();for(const r of rows){const k=key(r?.symbol,r?.signalId);if(lookup.has(k))missing('DUPLICATE_LIQUIDITY_IDENTITY');lookup.set(k,r);}
 const joined=[];
 for(const f of e.features){
  const object=f.symbol+':'+f.signalId,size=normalizeSizeEvidence(f.sizeEvidence,{symbol:f.symbol,tradeDate:f.signalDate,signalAt:f.signalAt,provider:e.feed.provider,datasetId:e.feed.datasetId});
  if(!size)missing('QUALIFIED_PIT_TOTAL_MARKET_CAP_MISSING',object);
  const row=lookup.get(key(f.symbol,f.signalId)),p=row?.prior;
  if(!p){missing('PRIOR_VOLUME_AMOUNT_MISSING',object);continue;}
  const priorDays=sizeReferenceDays(liquidity.calendar,f.signalAt),expectedPrior=priorDays.length===2?priorDays[1]:null;
  if(adverse(row)||adverse(p)||adverse(p.quality))missing('ARTIFICIAL_OR_ADVERSE_PRIOR',object);
  if(!expectedPrior||liquidity.calendar?.source!==e.feed.provider||p.date!==expectedPrior||p.symbol!==f.symbol||p.source!==e.feed.provider||p.datasetId!==e.feed.datasetId||
   typeof p.dataVersion!=='string'||!p.dataVersion||typeof p.evidenceId!=='string'||!p.evidenceId)missing('PRIOR_SOURCE_DAY_VERSION_UNAVAILABLE',object);
  if(!Number.isSafeInteger(p.volume)||p.volume<=0||p.volumeUnit!=='shares'||!finite(p.amount)||p.amount<=0||p.amountUnit!=='CNY'||p.priceBasis!=='unadjusted'||p.evidenceKind!=='historical')missing('PRIOR_VOLUME_AMOUNT_UNITS_UNAVAILABLE',object);
  const visible=dailyModelClock(p);
  if(!stamp(p.knownAt)||!stamp(p.availableAt)||!stamp(p.firstKnownAt)||p.firstKnownAt>p.knownAt||p.knownAt>f.signalAt||p.availableAt>f.signalAt||!finite(visible)||visible>f.signalAt)missing('PRIOR_POINT_IN_TIME_UNAVAILABLE',object);
  joined.push({feature:f,size,prior:p});
 }
 const partition=buildSizePartition(e.features,{provider:e.feed.provider,datasetId:e.feed.datasetId,signalDay:e.signalDay});
 if(partition.status!=='declared-point-in-time-partition')missing('ORIGINAL_COMPLETE_SIZE_PARTITION_UNAVAILABLE');
 return {reasons,episode:e,joined,partition};
}

module.exports={qualified,settingsFor,reservation,STORE_LIMITS,METHOD,TYPE};
