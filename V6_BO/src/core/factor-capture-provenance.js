'use strict';
// Validate original daily research inputs before the adapter discards fields and before
// writing any artifact. This does not certify the source or change strategy rules.
const {observedTime}=require('./research-calendar-source');
const {researchBoundary}=require('./factor-research-boundary');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
// Examine explicit provenance on the input, its feed and individual
// securities before conversion strips those fields. Never infer a feed
// identity from a provider name, free text or a numerical score.
// Match validateImport's distinction between completed daily evidence and
// an exchange quote clock. An earlier last trade or unknown quote time is legal.
const dailyClocks=['knownAt','firstKnownAt','firstObservedAt','receivedAt','availableAt','observedAt',
 'recordedAt','retrievedAt'];
const quoteClocks=['sourceTimestamp','quoteAt'];
const clocks=[...dailyClocks,...quoteClocks,'timestamp','publishedAt','revisedAt',
 'priceKnownAt','amountKnownAt','factorsPublishedAt'];
function contradictory(row,cutoff,symbol,dailyDate){
 if(!row||typeof row!=='object'||Array.isArray(row))return false;
 if(!researchBoundary(row)||symbol&&['symbol','code'].some(k=>Object.hasOwn(row,k)&&String(row[k])!==symbol))return true;
 if(dailyDate&&(marketEvidenceAdverse(row,{historical:true})||
   Object.hasOwn(row,'priceBasis')&&row.priceBasis!=='unadjusted'))return true;
 const close=dailyDate?Date.parse(dailyDate+'T15:00:00+08:00'):null;
 for(const k of clocks){
  if(!Object.hasOwn(row,k))continue;
  const value=row[k];
  if(value===null&&quoteClocks.includes(k))continue;
  const at=observedTime(value);
  if(!Number.isFinite(at)||at>cutoff||typeof value==='string'&&/\.\d{4,}/.test(value))return true;
  if(dailyDate&&dailyClocks.includes(k)&&at<close)return true;
 }
 return Object.hasOwn(row,'receivedAt')&&Object.hasOwn(row,'recordedAt')&&
   observedTime(row.receivedAt)>observedTime(row.recordedAt);
}
// Check the actual capture fields against their own snapshot, before the
// market adapter and hit/factor projections can omit those declarations.
// Nested diagnostics and exchange eligibility are not execution permissions.
function datasetMismatch(row,feed){
 return row?.feed?.datasetId!==undefined&&row.feed.datasetId!==feed?.datasetId;
}
function sourceMismatch(root,kind){
 const cutoff=kind==='historyFile'?root.observedAt:root.asOf;
 const marketDay=kind==='historyFile'?root.asOf:null;
 if(contradictory(root,cutoff,undefined,marketDay)||contradictory(root.feed,cutoff))return true;
 const list=rows=>Array.isArray(rows)?rows:[];
 if(kind==='historyFile')return list(root.stocks).some(stock=>{
  const symbol=String(stock?.symbol??stock?.code??'');
  return contradictory(stock,cutoff,symbol,marketDay)||
   list(stock?.bars).some(b=>contradictory(b,cutoff,symbol,b?.date));
 });
 if(kind==='picksFile')return list(root.items).some(item=>
  contradictory(item,cutoff,item?.code)||list(item?.hit).some(hit=>contradictory(hit,cutoff,item?.code)));
 return list(root.rows).some(row=>{
  const symbol=String(row?.code??row?.symbol??'');
  if(datasetMismatch(row,root.feed))return true;
  return [row,row?.feed,row?.industryEvidence,...Object.values(row?.factorEvidence??{})]
   .some(proof=>contradictory(proof,cutoff,symbol));
 });
}
function adverseDeclaration(row){
 return !Array.isArray(row)&&(marketEvidenceAdverse(row)||
    Object.hasOwn(row,'isMock')&&row.isMock!==false||
    Object.hasOwn(row,'stale')&&row.stale!==false||
    [row.status,row.feedStatus].some(v=>typeof v==='string'&&
      /^(?:stale|retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|simulat(?:ed|ion)|synthetic|fixture|mock)$/i.test(v.trim()))||
    [row.source,row.mode].some(v=>typeof v==='string'&&/^(?:simulated|simulation|synthetic|fixture|mock|demo)$/i.test(v.trim())));
}
function adverse(root,kind){
 if(sourceMismatch(root,kind))return true;
 // Direct callers can pass an object graph, unlike file-backed JSON.
 // Reject cycles without treating two references to one feed as a conflict.
 const pending=[root],active=new WeakSet(),seen=new WeakSet(),end=Symbol();
 while(pending.length){
  const row=pending.pop();
  if(row===end){active.delete(pending.pop());continue;}
  if(!row||typeof row!=='object')continue;
  if(active.has(row))return true;
  if(seen.has(row))continue;
  seen.add(row);active.add(row);pending.push(row,end);
  if(adverseDeclaration(row))return true;
  for(const key of Object.keys(row)){
   const value=row[key];
   if(value&&typeof value==='object')pending.push(value);
  }
 }
 return false;
}
module.exports={adverse,contradictory,adverseDeclaration,datasetMismatch};
