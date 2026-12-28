'use strict';
const {createHash}=require('node:crypto');
const {writeRecoverableMarketSnapshot,assertMarketSnapshotRecoverable}=require('./market-snapshot-commit');

const digest=text=>createHash('sha256').update(text).digest('hex');
const snapshotVersionOf=({at,rows})=>digest(JSON.stringify({at,rows}));
const accepted=rows=>Array.isArray(rows)&&rows.length>=100;
function originalTimes(rows,at){
 let latestOriginalQuoteAt=null,unknownOriginalRows=0;
 for(const row of rows){
  const time=row?.quoteAt;
  if(Number.isSafeInteger(time)&&time>0&&time<=at)latestOriginalQuoteAt=Math.max(latestOriginalQuoteAt||0,time);
  else unknownOriginalRows++;
 }
 return {latestOriginalQuoteAt,unknownOriginalRows};
}

// One existing universe file and one in-process acquisition. No second ledger,
// scheduler, source permission or trade permission is created by this adapter.
function createMarketSnapshotRuntime({file,fetchRows,publish,now=Date.now,
 write=writeRecoverableMarketSnapshot,onWriteFailure=()=>{}}){
 let flight=null;
 const state={status:'unverified',lastAttemptAt:null,lastCollectionSuccessAt:null,
  lastSaveAttemptAt:null,lastSaveSuccessAt:null,lastFailureAt:null,recoveredAt:null,
  consecutiveFailures:0,coalescedRequests:0,persistedVersion:null,consumerVersion:null,
  consumerScope:'stocks-and-price-ingest-publication',consumerKind:null,
  latestOriginalQuoteAt:null,unknownOriginalRows:null,acceptedRows:0,reasonCode:null};
 function fail(status,reasonCode){
  state.status=status;state.reasonCode=reasonCode;state.lastFailureAt=now();
  state.consecutiveFailures=Math.min(Number.MAX_SAFE_INTEGER,state.consecutiveFailures+1);
 }
 function save(rows){
  if(!accepted(rows)){fail('missing-data','MARKET_UNIVERSE_INCOMPLETE');return false;}
  const at=now();state.lastSaveAttemptAt=at;
  let snapshotVersion;
  try{
   const body=JSON.stringify({at,rows});snapshotVersion=digest(body);
   write(file,body.slice(0,-1)+',"snapshotVersion":"'+snapshotVersion+'"}');
  }catch{
   fail('failed','MARKET_SNAPSHOT_SAVE_FAILED');
   try{onWriteFailure();}catch{}
   return false;
  }
  state.lastSaveSuccessAt=now();state.persistedVersion=snapshotVersion;
  Object.assign(state,originalTimes(rows,at),{acceptedRows:rows.length});
  try{publish(rows,at,snapshotVersion);}catch{
   // Saving is already committed. Keep its receipt, and do not claim that a
   // failed consumer publication used the same version or roll back new data.
   fail('failed','MARKET_CONSUMER_PUBLICATION_FAILED');return false;
  }
  if(state.consecutiveFailures)state.recoveredAt=now();
  state.status='normal';state.reasonCode=null;state.consecutiveFailures=0;
  state.consumerVersion=snapshotVersion;state.consumerKind='live-collection';
  return true;
 }
 function refresh(){
  if(flight){state.coalescedRequests=Math.min(Number.MAX_SAFE_INTEGER,state.coalescedRequests+1);return flight;}
  state.lastAttemptAt=now();
  // Defer invocation until flight has been installed, including synchronous
  // supplier failures. All entry points retain the same settlement and retry.
  flight=Promise.resolve().then(fetchRows).then(rows=>{
   if(accepted(rows))state.lastCollectionSuccessAt=now();
   if(!save(rows))throw Error(state.reasonCode);
   return rows;
  },()=>{fail('failed','MARKET_SOURCE_UNAVAILABLE');throw Error('MARKET_SOURCE_UNAVAILABLE');})
   .finally(()=>{flight=null;});
  return flight;
 }
 function observeRecovery(snapshot){
  try{assertMarketSnapshotRecoverable(file);}catch(error){
   fail('failed','MARKET_SNAPSHOT_SAVE_FAILED');throw error;
  }
  if(!accepted(snapshot?.rows))throw Error('MARKET_SNAPSHOT_INVALID');
  const version=snapshotVersionOf(snapshot);
  if(snapshot.snapshotVersion!=null&&snapshot.snapshotVersion!==version)throw Error('MARKET_SNAPSHOT_VERSION_MISMATCH');
  const at=now();
  // A read after restart proves the bytes are available; it does not invent
  // a save-success timestamp for this process or refresh the source clocks.
  Object.assign(state,originalTimes(snapshot.rows,at),{status:'historical-snapshot',
   persistedVersion:version,consumerVersion:version,consumerKind:'historical-recovery',
   acceptedRows:snapshot.rows.length,reasonCode:'RECOVERED_SNAPSHOT_REQUIRES_CURRENT_SOURCE'});
  return version;
 }
 function status(){return {...state,inFlight:flight!==null,pendingFetches:flight?1:0,queuedFetches:0,
  scope:'original-universe-acquisition-save-publication',tradePermissionCertified:false};}
 return {save,refresh,observeRecovery,status};
}
module.exports={createMarketSnapshotRuntime,snapshotVersionOf};
