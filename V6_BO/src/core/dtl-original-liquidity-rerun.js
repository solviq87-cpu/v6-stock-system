'use strict';

// The common dispatcher binds the complete private envelope and owns the
// rerun journal. Keep the capture writer's three files in their original key
// order (their integrity seals use JSON.stringify) plus the PIT liquidity file.
const {createHash}=require('node:crypto');
const {canonical}=require('./research-workspace-store');
const {capacityScenarios}=require('./advanced-portfolio-evidence');
const {qualified,settingsFor,reservation,METHOD,TYPE}=require('./dtl40-capacity-intake');
const names=['cohort','features','receipt','liquidity'];
const sha=text=>createHash('sha256').update(text).digest('hex');
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const adverse=x=>!object(x)||['fixture','synthetic','simulated','mock','conflict','sourceConflict','quoteSourceConflict',
 'retracted','withdrawn','revoked'].some(k=>x[k]===true)||
 ['invalid','conflict','retracted','withdrawn','revoked'].includes(x.status);

function readInputs(files){
 if(!object(files)||Object.keys(files).length!==names.length)return null;
 const inputs={};
 for(const name of names){
  const file=files[name];
  if(adverse(file)||typeof file.text!=='string'||!hash(file.sha256))return null;
  const bytes=Buffer.byteLength(file.text);
  if(!bytes||bytes>30*1024*1024||sha(file.text)!==file.sha256||Buffer.from(file.text).toString('utf8')!==file.text)return null;
  const data=JSON.parse(file.text);
  if(adverse(data))return null;
  canonical(data); // validate finite, bounded data without reordering the original
  inputs[name]={identity:{bytes,sha256:file.sha256},data};
 }
 return inputs;
}

function projectLiquidityRerun(payload,receipt,asOf){
 try{
  if(adverse(payload)||adverse(receipt)||receipt.unit!=='CNY'||receipt.scope!==receipt.datasetId||
   ![asOf,receipt.knownAt,receipt.recordedAt].every(t=>Number.isSafeInteger(t)&&t>0)||
   receipt.knownAt>receipt.recordedAt||receipt.recordedAt>asOf)return null;
  const inputs=readInputs(payload.inputs);
  if(!inputs||receipt.receiptHash!==inputs.liquidity.identity.sha256||
   inputs.receipt.data.schemaVersion!==1||!hash(inputs.receipt.data.inputFingerprint))return null;
  const config=settingsFor(payload.settings);
  const {reasons,joined,episode,partition}=qualified(inputs,receipt.knownAt);
  if(reasons.length||!joined.length||joined.length!==receipt.observedCount||joined.length!==receipt.denominator||
   joined.length*config.capitalLevels.length>1000||receipt.source!==episode.feed.provider||
   receipt.datasetId!==episode.feed.datasetId||receipt.coverageEnd!==episode.signalDay||
   joined.some(({prior})=>prior.date!==receipt.coverageStart||adverse(prior))||
   inputs.liquidity.data.rows.some(adverse)||adverse(inputs.liquidity.data.calendar))return null;
  const base={type:TYPE,method:METHOD,signalDay:episode.signalDay,config,
   inputs:Object.fromEntries(names.map(k=>[k,inputs[k].identity])),
   originalModelConsumesSize:false,sizeGrouping:'out-of-model-original-complete-cohort-partition',
   interpretation:'observational-noncausal-size-effect-not-identifiable',
   researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,productionWeightsChanged:false};
  // Bound a single projection with the original conservative row, capital
  // and copied-metadata budgets. There is no private standalone journal here.
  if(!reservation({eventCount:0,storedBytes:0,base,joined,partition,config}).ok)return null;
  const rows=[];
  for(const {feature,size,prior} of joined){
   const originalInput={...config,prior,asOf:feature.signalAt,price:feature.baselineClose};
   const output=capacityScenarios(originalInput);
   const group=partition.groups.find(g=>g.members.some(m=>m.symbol===feature.symbol));
   if(!group||output.status!=='estimated-unverified'||output.canTrade!==false||output.writesAccount!==false)return null;
   rows.push({symbol:feature.symbol,signalId:feature.signalId,signalAt:feature.signalAt,
    sizeEvidence:size,group:group.id,originalInput,output});
  }
  const projection={...base,state:'completed-observational-unverified',capacityModelCalls:rows.length,partition,rows};
  canonical(projection);
  return {projection,count:rows.length};
 }catch{return null;}
}
module.exports={projectLiquidityRerun};
