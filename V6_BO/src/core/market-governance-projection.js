'use strict';
// Read-only bridge from the original committed market publication to the
// lineage/normalization extensions. It never fetches, schedules, repairs or
// stores quotes. The original publication clock is reused on every read.
const {quoteObservationView,quoteMeasureFields,amountReadout}=require('./quote-observation-view');
const {auditQuoteCoverage}=require('./source-coverage-audit');
const {batchConsistency}=require('./normalized-quote-view');
const HASH=/^[a-f0-9]{64}$/;
const validTime=value=>Number.isSafeInteger(value)&&value>0&&value<=8e15;
const iso=value=>validTime(value)?new Date(value).toISOString():null;
function unavailable(reason){
 return {schemaVersion:1,status:'unavailable',reason,complete:false,imputed:false,
  verifiedIndependent:false,canTrade:false,canNotify:false};
}
function boundRoster(roster,acquisition){
 const listing=acquisition?.listings;
 return !!(roster&&listing&&roster.codes instanceof Set&&roster.codes.size>0&&
  [...roster.codes].every(code=>typeof code==='string'&&/^\d{6}$/.test(code))&&
  HASH.test(roster.sha256)&&HASH.test(acquisition.rosterSha256)&&
  roster.sha256===acquisition.rosterSha256&&roster.day===listing.day&&
  roster.receivedAt===listing.receivedAt&&roster.codes.size===listing.expected&&
  listing.covered+listing.missing===listing.expected);
}
function primaryDispatch(acquisition){
 if(['transport-circuit','not-dispatched'].includes(acquisition.primarySkipped))
  return {known:true,status:acquisition.primarySkipped,log:[]};
 const comparison=acquisition.sourceComparison;
 if(comparison&&['failed','returned','restricted','invalid','empty','no-winner'].includes(comparison.outcome))
  return {known:true,status:comparison.outcome,log:[{sourceId:'eastmoney',status:comparison.outcome==='failed'?'failed':'ok'}]};
 return {known:false,status:'unknown',log:[]};
}
function marketQuoteGovernance({rows,roster,acquisition}={}){
 const version=acquisition?.snapshotVersion,publishedAt=acquisition?.publishedAt;
 if(!HASH.test(version||'')||!validTime(publishedAt))return unavailable('INVALID_PUBLICATION_IDENTITY');
 try{
  const list=Array.isArray(rows)?rows:[],bound=boundRoster(roster,acquisition);
  const scoped=bound?list.filter(row=>roster.codes.has(row?.code)):[];
  const canonical=[],observationStates={},seen=new Set();
  let duplicateRows=0;
  for(const row of scoped){
   if(seen.has(row.code))duplicateRows++;else seen.add(row.code);
   const observed=quoteObservationView(row,publishedAt);
   const state=observed.quoteStatus==='recent-unverified'&&observed.missingReason===null?'observed':
    observed.quoteStatus==='stale'?'stale':'unknown';
   observationStates[state]=(observationStates[state]||0)+1;
   const measured=quoteMeasureFields(row);
   const amount=amountReadout(row,measured.volumeShares,measured.amountUnit,measured.amountMethod);
   const normalized={symbol:row.code,sourceId:observed.quoteSource,
    originClock:iso(observed.quoteAt),receivedAt:iso(observed.receivedAt),
    // This is the first-known clock of this committed publication projection,
    // not a claim about when an upstream or another process first saw it.
    firstKnownAt:iso(publishedAt),tradingDay:observed.tradeDate,batchId:version,
    unit:'CNY/share/ratio',adjust:row.priceBasis,state};
   if(state==='observed')Object.assign(normalized,{
    price:row.price,volume:measured.volumeShares,
    turnover:amount.amountStatus==='reported'?amount.amountYuan:null,
    upRatio:Number.isFinite(row.pct)?row.pct/100:null,
    speed:Number.isFinite(row.speed)?row.speed:null,
    auctionIndicative:row.auctionIndicative===true,
    finalVolumeCertified:row.finalVolumeCertified===true,
    volumeStatus:measured.volumeShares!==null&&!measured.volumeUnitConflict?'reported':row.volumeStatus
   });
   canonical.push(normalized);
  }
  const consistency=batchConsistency(canonical),dispatch=primaryDispatch(acquisition);
  const audited=auditQuoteCoverage({denominator:bound?roster.codes.size:undefined,rows:canonical,
   primarySourceId:dispatch.known?'eastmoney':null,dispatchLog:dispatch.log});
  const {conflicts,...coverage}=audited,conflictReasons={};
  for(const conflict of conflicts)conflictReasons[conflict.reason]=(conflictReasons[conflict.reason]||0)+1;
  const inconsistentBatches=consistency.batches.filter(batch=>!batch.consistent).length;
  const complete=bound&&dispatch.known&&audited.complete&&duplicateRows===0&&consistency.invalid===0&&
   consistency.unresolvedUpstream===0&&inconsistentBatches===0;
  return {schemaVersion:1,status:'projected',snapshotVersion:version,
   rosterSha256:acquisition.rosterSha256??null,publishedAt,
   firstKnownBasis:'original-market-publication',rosterBound:bound,
   receivedRows:list.length,scopedRows:scoped.length,outsideRows:bound?list.length-scoped.length:null,
   duplicateRows,observationStates,dispatchStatus:dispatch.status,
   coverage:{...coverage,conflictCount:conflicts.length,conflictReasons},
   normalized:{invalid:consistency.invalid,missingFields:consistency.missingFields,
    unresolvedUpstream:consistency.unresolvedUpstream},
   consistency:{batches:consistency.batches,inconsistentBatches},complete,
   imputed:false,verifiedIndependent:false,canTrade:false,canNotify:false};
 }catch{return unavailable('PROJECTION_REJECTED');}
}
module.exports={marketQuoteGovernance};
