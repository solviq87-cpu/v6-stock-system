'use strict';
// f70ee237 server.js 32–47, 359–408 and 1498–1525. The caller supplies a
// single evaluation clock to every step in the batch.
const OvernightGapRisk=require('../core/overnight-gap-risk-evaluation');
const SignalEvidence=require('../core/signal-evidence-chain');
function overnightGapRiskOf(z,flags,state,historical,auctionGapPct,explicitDay,now=Date.now()){
 const day=explicitDay??flags?.sigDate??z?.researchEvidence?.tradeDate??(historical?state?.ztDay:null);
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const phase=auctionGapPct===undefined?'pre-close':'auction-0925';
 // Only the source can establish the receipt time and independent previous close.
 const at=z?.receivedAt,prevClose=z?.preClose;
 if(!Number.isSafeInteger(at)||at>now)
  return OvernightGapRisk.evaluateOvernightGapRisk({code:z?.code,tradeDate:day,phase});
 return OvernightGapRisk.evaluateOvernightGapRisk({code:z?.code,tradeDate:day,asOf:at,phase,
  prevClose,auctionEvidence:phase==='auction-0925'?z:undefined,
  openGapPct:auctionGapPct===undefined?undefined:auctionGapPct,
  openGapUnit:auctionGapPct===undefined?undefined:'percent',knownAt:at,
  factors:{firstSealTime:z?.firstSeal??null,lastSealTime:z?.lastSealTime??null,
   breakCount:z?.breakCount??null,turnoverPct:z?.turnover??null,
   sectorLinkage:Number.isFinite(z?.sectorZT)?z.sectorZT:null}});
}
function fundsNumber(value) { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function researchFundsFields(row, now = Date.now(), researchDay = null) {
  const out = {mainInflow:fundsNumber(row?.mainInflow),mainPct:fundsNumber(row?.mainPct)};
  const keys=['fundsSource','fundsMethod','fundsUnit','fundsRetrievedAt','fundsSourceTimestamp','fundsTradeDate',
    'fundsConflict','fundsSourceConflict','fundsSynthetic','fundsMode','fundsEvidenceStatus','fundsStatus','fundsFreshness'];
  for (const key of keys) if (row && Object.hasOwn(row,key)) out[key]=row[key];
  const declarations=row?.fundsEvidence&&typeof row.fundsEvidence==='object'&&!Array.isArray(row.fundsEvidence)?row.fundsEvidence:row;
  const raw={};
  for (const key of [...keys,'mainInflow','mainPct','code','symbol','source','quoteSource','upstream','unit',
    'mainInflowYuan','netInflowYuan','sourceTimestamp','retrievedAt','simulated','mock','fixture','synthetic','imported']) {
    if (declarations && Object.hasOwn(declarations,key)) raw[key]=declarations[key];
  }
  for (const key of ['simulated','mock','fixture','synthetic','imported']) if (row && Object.hasOwn(row,key)) out[key]=row[key];
  for (const prefix of ['', 'funds']) for (const suffix of ['Retracted','Withdrawn','Revoked','Invalidated','Superseded','Expired']) {
    const key=prefix?prefix+suffix:suffix[0].toLowerCase()+suffix.slice(1);
    for (const field of [key,key+'At']) {
      if (row && Object.hasOwn(row,field)) out[field]=row[field];
      if (declarations && Object.hasOwn(declarations,field)) raw[field]=declarations[field];
    }
  }
  if (row?.code!=null&&row?.symbol!=null&&row.code!==row.symbol) out.fundsConflict=true;
  if (declarations!==row) {
    for (const field of ['mainInflow','mainPct']) {
      if (Object.hasOwn(raw,field)&&fundsNumber(raw[field])!==out[field]) out.fundsConflict=true;
    }
    const identities=[row?.code,row?.symbol,raw.code,raw.symbol].filter(value=>value!=null);
    if (identities.some(value=>value!==identities[0])) out.fundsConflict=true;
  }
  const verdict=require('../core/quote-observation-view').fundsObservationView(raw,now);
  if (verdict.missingReason==='conflicting-funds-evidence') out.fundsConflict=true;
  if (verdict.missingReason==='invalidated-funds-evidence') out.fundsInvalidated=true;
  if (['future-original-time','invalid-reception-time'].includes(verdict.missingReason)) out.fundsFreshness='invalid';
  if (verdict.freshness==='stale') out.fundsFreshness='stale';
  if (!verdict.analysisEligible&&!verdict.reportedEstimateEligible&&!verdict.receiptAnalysisEligible) out.fundsFreshness='unknown';
  out.fundsEvidence=raw;
  const canonical=require('../core/quote-observation-view').fundsObservationView(out,now);
  const day=typeof researchDay==='string'&&/^\d{8}$/.test(researchDay)?researchDay.slice(0,4)+'-'+researchDay.slice(4,6)+'-'+researchDay.slice(6):
    typeof researchDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(researchDay)?researchDay:null;
  // This is the existing dated research use, not the live monitor's weaker
  // receipt-only permission and not a new fifteen-second historical gate.
  out.fundsScoreEligible=day!==null&&verdict.reportedEstimateEligible&&canonical.reportedEstimateEligible&&
    verdict.tradeDate===day&&canonical.tradeDate===day;
  out.fundsScoreMissingReason=out.fundsScoreEligible?null:day===null?'missing-research-trade-date':
    verdict.missingReason||canonical.missingReason||'funds-not-qualified-for-research-date';
  return out;
}
function annotateSignalConditions(row,producer,rules,missing=[],inputs={},now=Date.now()) {
  if(!row||typeof row!=='object')return row;
  const at=now,previous=Array.isArray(row.conditionEvidence)?row.conditionEvidence:[];
  const additions=(Array.isArray(rules)?rules:[]).map(([id,label,value,threshold,operator])=>({
    id:producer+':'+id,label,value:typeof value==='number'&&Number.isFinite(value)?value:null,
    threshold:typeof threshold==='number'&&Number.isFinite(threshold)?threshold:null,operator,
    source:'server.js#'+producer,updatedAt:at}));
  const merged=new Map(previous.map(condition=>[condition.id,condition]));
  for(const condition of additions)merged.set(condition.id,condition);
  const gaps=[...(row.conditionCoverage?.missing||[]),...missing.map(id=>({id,source:'server.js#'+producer})),
    {id:'SHARED_GOVERNANCE_AND_DELIVERY_NOT_EXPANDED',source:'server.js#'+producer}];
  const uniqueGaps=[...new Map(gaps.map(gap=>[gap.id+'|'+gap.source,gap])).values()];
  let values=null;
  try{const raw=JSON.stringify(inputs);if(Buffer.byteLength(raw)>64*1024)throw Error('size');values=JSON.parse(raw);}
  catch{uniqueGaps.push({id:'CONDITION_INPUT_SNAPSHOT_UNAVAILABLE',source:'server.js#'+producer});}
  const conditions=[...merged.values()];
  if(conditions.length>128)uniqueGaps.push({id:'CONDITION_COUNT_EXCEEDS_128',source:'server.js#'+producer});
  const allStages=[...(row.conditionInputs||[]),{producer,evaluatedAt:at,values}];
  if(allStages.length>12)uniqueGaps.push({id:'CONDITION_STAGE_COUNT_EXCEEDS_12',source:'server.js#'+producer});
  const stages=allStages.slice(-12);
  try{
    const frozen=SignalEvidence.immutableSnapshot({conditionEvidence:conditions.slice(0,128),conditionCoverage:{schemaVersion:1,
      status:'partial',scope:'producer-local-conditions',producers:[...new Set([...(row.conditionCoverage?.producers||[]),producer])],
      covered:conditions.slice(0,128).map(condition=>condition.id),missing:uniqueGaps},conditionInputs:stages});
    Object.assign(row,frozen);
  }catch{row.conditionCoverage={schemaVersion:1,status:'partial',scope:'producer-local-conditions',missing:[{id:'CONDITION_METADATA_SNAPSHOT_FAILED',source:'server.js#'+producer}]};}
  return row;
}
module.exports={overnightGapRiskOf,annotateSignalConditions,researchFundsFields,fundsNumber};
