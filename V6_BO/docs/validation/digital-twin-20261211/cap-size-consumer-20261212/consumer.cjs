'use strict';
// DTL40 thin read-only intake, original append-only journal/lock, no scheduler or collector.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../../../../..'),core=n=>require(path.join(ROOT,'V6_BO/src/core',n));
const S=core('research-workspace-store'),{withAccountLock}=core('account-process-lock');
const {readBoundedJsonEvidence}=core('bounded-evidence-json');
const {sourceObservation}=core('native-strategy-experiment');
const {verifyEpisode}=core('factor-shadow-evolution');
const {freezeCohort}=core('forward-signal-observer');
const {normalizeSizeEvidence,buildSizePartition,sizeReferenceDays}=core('factor-size-style-evidence');
const {capacityScenarios}=core('advanced-portfolio-evidence');
const {dailyModelClock}=require(path.join(ROOT,'V6_BO/src/strategy/model-evidence-clock'));
const {filesFor}=require(path.join(ROOT,'V6_BO/scripts/factor-eod-capture'));
const METHOD='dtl40-pit-size-capacity-consumer/non-adopted-v1';
const TYPE='dtl40-capacity-consumer-v1';
const DEFAULT_SETTINGS=Object.freeze({lotSize:100,capitalLevels:[1000000],targetWeight:1,maxParticipationPct:1,feeBps:5,impactBpsAtLimit:50});
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const originalHash=x=>hash(JSON.stringify(x));
const flags={researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,training:false,productionWeightsChanged:false};
const finite=x=>typeof x==='number'&&Number.isFinite(x),stamp=x=>Number.isSafeInteger(x)&&x>0;
const adverse=x=>!!(x&&['synthetic','simulated','fixture','mock','retracted','revoked','sourceConflict'].some(k=>x[k]===true));
const key=(symbol,signalId)=>symbol+':'+signalId;
function implementation(){return {method:METHOD,consumerSha256:hash(fs.readFileSync(__filename)),originalSourceFingerprint:sourceObservation().fingerprint};}
function settingsFor(settings={}){
 if(!settings||typeof settings!=='object'||Array.isArray(settings)||Object.keys(settings).some(k=>!Object.hasOwn(DEFAULT_SETTINGS,k)))throw Error('容量研究配置字段无效');
 const v={...DEFAULT_SETTINGS,...settings};
 if(!Number.isSafeInteger(v.lotSize)||v.lotSize<1||v.lotSize>10000||!Array.isArray(v.capitalLevels)||v.capitalLevels.length<1||v.capitalLevels.length>50||!v.capitalLevels.every(x=>finite(x)&&x>0&&x<=1e12)||
  !finite(v.targetWeight)||v.targetWeight<=0||v.targetWeight>1||!finite(v.maxParticipationPct)||v.maxParticipationPct<=0||v.maxParticipationPct>100||
  ![v.feeBps,v.impactBpsAtLimit].every(x=>finite(x)&&x>=0&&x<=10000))throw Error('容量研究配置超出原API合同');
 return S.canonical(v);
}
function readInput(filename){
 try{const r=readBoundedJsonEvidence(filename,{maxBytes:30*1024*1024,rejectPublic:true,localOnly:true});return {identity:{bytes:r.raw.length,sha256:hash(r.raw)},data:r.data};}
 catch(error){if(error.code==='ENOENT')return {identity:{missing:true},missing:true};throw error;}
}
function load(inputs){return Object.fromEntries(Object.entries(inputs).map(([name,file])=>[name,readInput(file)]));}
function inputIdentity(inputs){return Object.fromEntries(Object.entries(inputs).map(([name,x])=>[name,x.identity]));}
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
   receipt.featureFingerprint!==episode.fingerprint||receipt.cohortFingerprint!==cohort.fingerprint||e.cohortFingerprint!==cohort.fingerprint||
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
function makeCapacityOperations({captureDir,signalDay,liquidityFile,journalRoot,settings={}}={}){
 for(const f of [captureDir,liquidityFile,journalRoot])if(typeof f!=='string'||!path.isAbsolute(f))throw Error('容量消费者需要明确的私有绝对路径');
 const journal=S.privateRoot(journalRoot),protectedRoots=[ROOT,path.join(ROOT,'V6_BO')];
 if(protectedRoots.some(p=>journal===p||journal.startsWith(p+path.sep)))throw Error('容量研究不得写入程序树');
 const files=filesFor(captureDir,signalDay),inputs={cohort:files.cohortFile,features:files.featuresFile,receipt:files.receiptFile,liquidity:liquidityFile};
 const config=settingsFor(settings),fixedImplementation=implementation();
 let last=null,running=false;
 function checkVersion(){if(S.digest(implementation())!==S.digest(fixedImplementation))throw Error('容量研究程序变化，请重启；未复用旧源码状态');}
 function status(){const events=S.readEvents(journal),lastEvent=events.filter(e=>e.kind==='diagnostic'&&e.data.type===TYPE).at(-1);return {mode:'dtl40-capacity-consumer',state:lastEvent?.data.state??'not-run',last:lastEvent?.data??null,...flags};}
 function runOnce({now=Date.now()}={}){
  if(!stamp(now)||now>Date.now())throw Error('容量研究时钟无效');
  if(running)return {updated:false,reason:'busy',...flags};running=true;
  try{
   S.privateRoot(journal,true);
   return withAccountLock(journal+'.dtl40-consumer',()=>{
    checkVersion();const loaded=load(inputs),ids=inputIdentity(loaded),identity=S.digest({method:METHOD,implementation:fixedImplementation,inputs:ids,config});
    const available=qualified(loaded,now),events=S.readEvents(journal);
    if(available.episode&&available.episode.features.length*config.capitalLevels.length>1000)throw Error('容量隔离研究输出预算超限；未调用模型');
    const base={type:TYPE,method:METHOD,identity,implementation:fixedImplementation,inputs:ids,config,signalDay,
     originalModelConsumesSize:false,sizeGrouping:'out-of-model-original-complete-cohort-partition',interpretation:'observational-noncausal-size-effect-not-identifiable',...flags};
    const sameInputs=()=>{checkVersion();if(S.digest(inputIdentity(load(inputs)))!==S.digest(ids))throw Error('容量输入在处理期间变化，拒绝发布成功');};
    if(available.reasons.length){
     const data={...base,state:'needs-data',reasons:available.reasons,capacityModelCalls:0,rows:[]},requestId='dtl40_wait_'+S.digest(data);
     sameInputs();const old=events.find(e=>e.requestId===requestId);
     const event=old||S.appendEvent(journal,'diagnostic',data,{requestId,beforeCommit:()=>{sameInputs();return true;}});
     last=event.data;return {updated:!old,reused:!!old,reason:'needs-data',eventHash:event.hash,result:event.data,...flags};
    }
    const prefix='dtl40_'+identity,registered=events.find(e=>e.requestId===prefix+'_register'),terminal=events.find(e=>e.requestId===prefix+'_result'),failed=events.find(e=>e.requestId===prefix+'_failed');
    if(terminal){if(!registered||terminal.data.registrationHash!==registered.hash||S.digest(terminal.data.inputs)!==S.digest(ids)||terminal.data.state!=='completed-observational-unverified')throw Error('容量旧结果身份无效');sameInputs();last=terminal.data;return {updated:false,reused:true,reason:'unchanged',eventHash:terminal.hash,result:terminal.data,...flags};}
    if(registered||failed)return {updated:false,reason:'interrupted-or-failed-requires-review',identity,capacityModelCalls:0,...flags};
    sameInputs();const registration=S.appendEvent(journal,'diagnostic',{...base,state:'registered-before-capacity-call'},{requestId:prefix+'_register',beforeCommit:()=>{sameInputs();return true;}});
    const rows=[];let calls=0;
    try{
     for(const {feature,size,prior}of available.joined){
      calls++;const output=capacityScenarios({...config,prior,asOf:feature.signalAt,price:feature.baselineClose});
      rows.push({signalId:feature.signalId,symbol:feature.symbol,signalAt:feature.signalAt,sizeEvidence:size,group:available.partition.groups.find(g=>g.members.some(m=>m.symbol===feature.symbol))?.id??null,
       originalInput:{...config,prior,asOf:feature.signalAt,price:feature.baselineClose},output});
      if(output.status!=='estimated-unverified'||output.canTrade!==false||output.writesAccount!==false)throw Error('原容量函数未返回预期研究状态');
     }
     sameInputs();const report={...base,state:'completed-observational-unverified',registrationHash:registration.hash,capacityModelCalls:calls,partition:available.partition,rows,
      limits:['size is an out-of-model grouping variable, not a capacity input','declared PIT/source contract is not independent vendor/license certification','quantity limits/cost estimates are not fills/PnL/size causal effects','cashBufferRequired must be shown; quantity completion is not affordability']};
     const event=S.appendEvent(journal,'diagnostic',report,{requestId:prefix+'_result',beforeCommit:()=>{sameInputs();return true;}});last=event.data;
     return {updated:true,reused:false,eventHash:event.hash,result:event.data,...flags};
    }catch(error){
     // Preserve actual finite partial outputs; no automatic retry for the registered identity.
     try{S.appendEvent(journal,'diagnostic',{...base,state:'failed-preserved',registrationHash:registration.hash,capacityModelCalls:calls,rows,reason:'CAPACITY_CALL_OR_PUBLICATION_NOT_COMPLETED'},{requestId:prefix+'_failed'});}
     catch{if(error&&typeof error==='object')error.failureArchive='unavailable';}
     throw error;
    }
   });
  }finally{running=false;}
 }
 return {runOnce,status,method:METHOD,inputs:{captureDir,signalDay,liquidityFile,journalRoot:journal},automaticWatch:false};
}
function main(args){
 if(args.length!==5||!['once','status'].includes(args[0]))throw Error('用法: consumer.cjs once|status <原capture私有目录> <YYYY-MM-DD> <原量额PIT输入JSON> <隔离journal目录>');
 const [mode,captureDir,signalDay,liquidityFile,journalRoot]=args,ops=makeCapacityOperations({captureDir,signalDay,liquidityFile,journalRoot});
 return mode==='status'?ops.status():ops.runOnce();
}
if(require.main===module){try{console.log(JSON.stringify(main(process.argv.slice(2)),null,2));}catch{console.error(JSON.stringify({ok:false,reason:'容量输入、状态或版本核验失败；完整原因仅供隔离调用方读取'}));process.exitCode=1;}}
module.exports={makeCapacityOperations,qualified,settingsFor,main,METHOD,TYPE};
