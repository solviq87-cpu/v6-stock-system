'use strict';
const {normalizeDay}=require('./limit-reason-evidence');
const validCode=row=>!!row&&typeof row==='object'&&!Array.isArray(row)&&typeof row.code==='string'&&/^\d{6}$/.test(row.code);
function duplicateCodes(rows){
 const seen=new Set(),duplicate=new Set();
 for(const row of rows)if(validCode(row)){if(seen.has(row.code))duplicate.add(row.code);seen.add(row.code);}
 return duplicate;
}
function auditLimitPoolRows(rows,{totalCount,source='eastmoney',tradeDate,receivedAt}={}){
 const input=Array.isArray(rows)?rows:[],seen=new Set();let invalidCount=0,duplicateCount=0;
 for(const row of input){if(!validCode(row)){invalidCount++;continue;}if(seen.has(row.code))duplicateCount++;else seen.add(row.code);}
 const declared=typeof totalCount==='number'?totalCount:typeof totalCount==='string'&&/^\d+$/.test(totalCount)?Number(totalCount):null;
 const total=Number.isSafeInteger(declared)&&declared>=0?declared:null;
 return {source,tradeDate:normalizeDay(tradeDate),receivedAt:receivedAt??null,totalCount:total,fetchedCount:input.length,
  uniqueCount:seen.size,duplicateCount,invalidCount,providerComplete:Array.isArray(rows)&&total!==null&&total===input.length&&invalidCount===0&&duplicateCount===0,
  completenessScope:'provider-response-only',wholeMarketCertified:false};
}
function buildLimitReviewPool(input,{providerMeta,tradeDate,isStrategyExcluded=()=>false,isRecommendationExcluded=()=>false}={}){
 const all=Array.isArray(input)?input:[],providerRows=all.filter(row=>row?.src==='em'),seen=new Set(),rows=[];
 for(const row of all){if(!validCode(row)||seen.has(row.code))continue;seen.add(row.code);
  const strategyExcluded=!!isStrategyExcluded(row),recommendationExcluded=!!isRecommendationExcluded(row);
  rows.push({...row,canTrade:false,canNotify:false,strategyExcluded,recommendationExcluded,
   strategyExclusionReason:strategyExcluded?'existing-limit-tally-policy':null,
   recommendationExclusionReason:recommendationExcluded?'existing-name-policy':null});
 }
 const meta=auditLimitPoolRows(providerRows,{totalCount:providerMeta?.totalCount,tradeDate,receivedAt:providerMeta?.receivedAt});
 return {rows,meta:{...meta,status:rows.length?'ready':'unavailable',rowCount:rows.length,
  derivedCount:rows.filter(row=>row.src==='derive').length,source:providerRows.length?'eastmoney':'dated-stock-reconstruction',
  readOnly:true,canTrade:false,canNotify:false}};
}
// A union has no single supplier total. Bind date, count and timestamp
// to one EM receipt, including when the other supplier could not respond.
function eastmoneyPoolReceipt(meta,day,now){
 const {dailyEvidenceAvailable}=require('./kline-source-continuity');
 if(!day||normalizeDay(meta?.tradeDate)!==day||!dailyEvidenceAvailable(meta,now)||
    meta.sources!=null&&!Array.isArray(meta.sources))return null;
 const providers=meta.sources?.filter(s=>s?.source==='eastmoney')||[];
 const source=meta.sources?.length?(providers.length===1?providers[0]:null):meta.source==='eastmoney'?meta:null;
 if(!source||source.providerComplete!==true||normalizeDay(source.tradeDate)!==day||
    source.status!=null&&!['available','retained','ready'].includes(source.status)||
    !Number.isSafeInteger(source.totalCount)||source.totalCount<1||
    !Number.isSafeInteger(source.receivedAt)||source.receivedAt>Date.parse(day+'T23:59:59.999+08:00')||
    source.receivedAt<Date.parse(day+'T15:00:00+08:00')||source.receivedAt>now||
    !dailyEvidenceAvailable(source,now))return null;
 if(source!==meta&&(['invalidCount','duplicateCount'].some(k=>source[k]!=null&&source[k]!==0)||
    ['uniqueCount','fetchedCount'].some(k=>source[k]!=null&&source[k]!==source.totalCount)))return null;
 return source;
}
module.exports={auditLimitPoolRows,buildLimitReviewPool,eastmoneyPoolReceipt};

// A merged display row is not an original supplier observation. Rebuild
// only the held channel before joining this round's independent responses.
function heldEastmoney(row){
 const copy={...row,sources:['eastmoney']};
 if(row.sources.includes('cls')){
  delete copy.clsObservation;
  delete copy.plates;
  delete copy.isST;
  if(copy.reasonSource==='cls')for(const key of Object.keys(copy))if(key.startsWith('reason'))delete copy[key];
 }
 return copy;
}
function heldCls(row,day){
 const obs=row.clsObservation;
 if(row.src==='cls'&&!obs)return row;
 if(!obs||obs.source!=='cls'||normalizeDay(obs.tradeDate)!==day||obs.code!=null&&obs.code!==row.code)return null;
 const plates=Array.isArray(row.plates)?row.plates:[];
 const own=row.src==='cls';
 return {...obs,code:row.code,name:obs.name||(own?row.name:null)||row.code,src:'cls',sources:['cls'],
  sourceTradeDate:day,sourceDateStatus:'matched',quoteAt:null,quoteMode:'dated-limit-up-pool',
  sector:obs.sector??plates[0]?.name??'',plates,sectorTags:obs.sectorTags??plates.map(p=>p.name),
  limitUpCount:obs.limitUpCount??(own?row.limitUpCount:null),isST:obs.isST??(own?row.isST:null),
  ...(row.reasonSource==='cls'?{reason:row.reason,reasonSource:'cls',reasonTradeDate:row.reasonTradeDate,
    reasonDateStatus:row.reasonDateStatus}:{})};
}
function mergeLimitReviewPools({eastmoneyRows=[],eastmoneyMeta,cls,previousRows=[],previousMeta,tradeDate,
 isStrategyExcluded,isRecommendationExcluded}={}){
 const day=normalizeDay(tradeDate);
 let emRows=day&&Array.isArray(eastmoneyRows)?eastmoneyRows.filter(row=>row&&normalizeDay(row.tradeDate)===day&&
  (row.src==='derive'||normalizeDay(row.sourceTradeDate)===day)):[];
 const rawEm=emRows.filter(row=>row.src==='em');
 const currentEmAudit=auditLimitPoolRows(rawEm,{totalCount:eastmoneyMeta?.totalCount,tradeDate:day,receivedAt:eastmoneyMeta?.receivedAt});
 if(!day||!Array.isArray(eastmoneyRows)||eastmoneyMeta?.providerComplete===false)currentEmAudit.providerComplete=false;
 const emDuplicates=duplicateCodes(rawEm);
 // An invalid or conflicting supplier copy cannot become a new confirmed row
 // simply because the union keeps the first copy. Other valid rows survive.
 emRows=emRows.filter(row=>validCode(row)&&!emDuplicates.has(row.code)&&(row.src==='em'||row.src==='derive'));
 const clsAudit=auditLimitPoolRows(cls?.items,{totalCount:cls?.totalCount,tradeDate:day,source:'cls'});
 const clsAccepted=!!day&&cls?.status==='available'&&cls.complete===true&&
  (cls.source===undefined||cls.source==='cls')&&normalizeDay(cls.tradeDate)===day&&
  Array.isArray(cls.items)&&cls.items.length>0&&clsAudit.providerComplete&&
  Number.isSafeInteger(cls.totalCount)&&cls.fetchedCount===cls.items.length&&cls.uniqueCount===cls.items.length&&
  cls.items.every(row=>validCode(row)&&normalizeDay(row.tradeDate)===day&&normalizeDay(row.sourceTradeDate)===day&&
   (row.src===undefined||row.src==='cls')&&(row.source===undefined||row.source==='cls'));
 const rejectedClsStatus=cls?.status==='available'?'invalid':cls?.status||'unavailable';
 const attemptedSources=[{...currentEmAudit,status:emRows.some(row=>row.src==='em')?(currentEmAudit.providerComplete?'available':'partial'):'unavailable',includesST:'provider-defined'},
  {source:'cls',tradeDate:normalizeDay(cls?.tradeDate),totalCount:cls?.totalCount??null,fetchedCount:cls?.fetchedCount??0,
   uniqueCount:cls?.uniqueCount??0,receivedAt:cls?.receivedAt??null,providerComplete:clsAccepted,completenessScope:cls?.scope||'provider-up-pool-including-st',
   includesST:true,status:clsAccepted?'available':!day?'unavailable':rejectedClsStatus}];
 if(!emRows.length&&!clsAccepted&&previousRows.length){
  const retainedSources=(previousMeta?.sources||[]).filter(source=>source.providerComplete).map(source=>source.source);
  return {rows:previousRows.map(row=>({...row,heldRecord:true,heldSources:row.sources||[],currentSourceConfirmed:false,recordStatus:'held-source-observation',
    sourceStatuses:Object.fromEntries((row.sources||[]).map(source=>[source,'retained'])),reasonSourceStatus:'retained'})),
   meta:{...previousMeta,status:'retained',partial:true,retainedSources,heldRecordCount:previousRows.length,
    sources:(previousMeta?.sources||[]).map(source=>({...source,status:source.providerComplete?'retained':source.status,
      lastAttempt:attemptedSources.find(attempt=>attempt.source===source.source)})),lastAttempt:{requestedDate:day,sources:attemptedSources}}};
 }
 const oldSource=name=>day&&normalizeDay(previousMeta?.tradeDate)===day?(previousMeta.sources||[]).find(source=>source.source===name&&normalizeDay(source.tradeDate)===day&&
  (source.providerComplete||name==='eastmoney'&&previousRows.some(row=>(row.sources||[]).includes('eastmoney')&&normalizeDay(row.tradeDate)===day))):null;
 const oldEm=oldSource('eastmoney'),oldCls=oldSource('cls');
 const currentEmCodes=new Set(emRows.filter(row=>row.src==='em'&&validCode(row)).map(row=>row.code)),heldEmCodes=new Set();
 if(!currentEmAudit.providerComplete&&oldEm){
  const missing=previousRows.filter(row=>row.src==='em'&&(row.sources||[]).includes('eastmoney')&&normalizeDay(row.tradeDate)===day&&normalizeDay(row.sourceTradeDate)===day&&!currentEmCodes.has(row.code));
  for(const row of missing)heldEmCodes.add(row.code);
  emRows=[...emRows,...missing.map(heldEastmoney)];
 }
 const emAudit=oldEm&&!currentEmAudit.providerComplete&&!currentEmCodes.size
  ?{...oldEm,status:'retained',lastAttempt:attemptedSources[0]}
  :{...attemptedSources[0],retainedRecordCount:heldEmCodes.size};
 const clsRows=clsAccepted?cls.items:oldCls?previousRows.filter(row=>validCode(row)&&(row.sources||[]).includes('cls')&&
  normalizeDay(row.tradeDate)===day&&normalizeDay(row.sourceTradeDate)===day).map(row=>heldCls(row,day)).filter(Boolean):[];
 const clsMeta=oldCls&&!clsAccepted?{...oldCls,status:'retained',lastAttempt:attemptedSources[1]}:attemptedSources[1];
 const sources=[emAudit,clsMeta],union=new Map();
 for(const row of [...emRows.filter(row=>row.src==='em'),...emRows.filter(row=>row.src==='derive')]){if(!validCode(row)||union.has(row.code))continue;
  union.set(row.code,{...row,sources:[row.src==='em'?'eastmoney':row.src||'unknown'],sectorTags:row.sector?[row.sector]:[]});}
 for(const row of clsRows){
  const old=union.get(row.code),tags=[...(old?.sectorTags||[]),...(row.sectorTags||[]).map(tag=>typeof tag==='string'?tag:tag?.name).filter(Boolean),...(row.sector?[row.sector]:[])];
  const reason=row.reasonDateStatus==='matched'&&row.reasonTradeDate===day&&row.reasonSource==='cls'&&row.reason;
  union.set(row.code,{...(old||row),sources:[...new Set([...(old?.sources||[]),'cls'])],sectorTags:[...new Set(tags)],plates:row.plates||[],
   clsObservation:{source:'cls',code:row.code,name:row.name,sector:row.sector,isST:row.isST,
    sectorTags:(row.sectorTags||[]).map(tag=>typeof tag==='string'?tag:tag?.name).filter(Boolean),
    limitUpCount:row.limitUpCount,tradeDate:row.tradeDate,price:row.price,pct:row.pct,sourceEventAt:row.sourceEventAt,rawEventTime:row.rawEventTime,receivedAt:row.receivedAt},
   ...(reason?{reason:row.reason,reasonTradeDate:row.reasonTradeDate,reasonSource:'cls',reasonDateStatus:'matched',
     reasonDateBasis:'provider-pool-event-time',reasonSourceTimestamp:row.sourceEventAt,reasonReceivedAt:row.receivedAt}:{}),
   isST:old?.isST??row.isST??null,reasonSourceStatus:clsMeta.status});
 }
 const retainedSources=[...new Set([...sources.filter(source=>source.status==='retained').map(source=>source.source),...(heldEmCodes.size?['eastmoney']:[])])];
 for(const row of union.values()){
  row.sourceStatuses=Object.fromEntries(sources.filter(source=>row.sources.includes(source.source)).map(source=>[source.source,source.status]));
  if(heldEmCodes.has(row.code))row.sourceStatuses.eastmoney='retained';
  row.heldSources=row.sources.filter(source=>row.sourceStatuses[source]==='retained');
  // Confirmation of membership on another channel cannot refresh a held
  // primary price, seal time, classification or consecutive-limit count.
  const primary=row.src==='em'?'eastmoney':row.src;
  row.currentSourceConfirmed=['available','partial'].includes(row.sourceStatuses[primary]);
  row.heldRecord=row.heldSources.length>0&&!row.currentSourceConfirmed;
  if(row.heldRecord&&row.reasonSource!=='cls')row.reasonSourceStatus='retained';
  row.recordStatus=row.heldRecord?'held-source-observation':row.currentSourceConfirmed?'observed-provider-record':'dated-stock-reconstruction';
 }
 const full=buildLimitReviewPool([...union.values()],{providerMeta:eastmoneyMeta,tradeDate:day,isStrategyExcluded,isRecommendationExcluded});
 const emCodes=new Set(emRows.filter(row=>row.src==='em'&&validCode(row)).map(row=>row.code)),clsCodes=new Set(clsRows.map(row=>row.code));
 const intersectionCount=[...emCodes].filter(code=>clsCodes.has(code)).length;
 const activeSources=sources.filter(source=>['available','partial','retained'].includes(source.status));
 return {rows:full.rows,meta:{...full.meta,tradeDate:day,source:activeSources.map(source=>source.source).join('+')||full.meta.source,sources,
  totalCount:null,fetchedCount:sources.reduce((sum,source)=>sum+(source.fetchedCount||0),0),fetchedCountBasis:'sum-of-provider-records',
  uniqueCount:full.rows.length,intersectionCount,eastmoneyOnlyCount:emCodes.size-intersectionCount,clsOnlyCount:clsCodes.size-intersectionCount,
  eastmoneyOnlyCodes:[...emCodes].filter(code=>!clsCodes.has(code)),clsOnlyCodes:[...clsCodes].filter(code=>!emCodes.has(code)),
  missingReasonCount:full.rows.filter(row=>!require('./limit-reason-evidence').reasonMatchesDay(row,day)).length,
  observedSTCount:full.rows.filter(row=>row.isST===true||/^\*?ST/i.test(row.name||'')).length,
  retainedSources,heldRecordCount:full.rows.filter(row=>row.heldRecord).length,
  heldSourceRecordCount:full.rows.filter(row=>row.heldSources?.length).length,
  confirmationSemantics:'source-response-for-recorded-date-not-live-price',
  partial:!currentEmAudit.providerComplete||!clsAccepted,providerComplete:emAudit.providerComplete&&clsMeta.providerComplete,
  completenessScope:'observed-provider-union',wholeMarketCertified:false}};
}
function selectLimitReviewDisplay(current,display){
 const meta=current?.ztReviewPoolMeta,day=normalizeDay(meta?.tradeDate),old=normalizeDay(display?.ztReviewPoolMeta?.tradeDate);
 if(day&&(!old||day>=old)&&Array.isArray(current.ztReviewPool)&&current.ztReviewPool.length&&
  current.ztReviewPool.every(row=>normalizeDay(row.tradeDate)===day)){
  return {...display,ztReviewPool:current.ztReviewPool,ztReviewPoolMeta:meta};
 }
 return display;
}
module.exports.mergeLimitReviewPools=mergeLimitReviewPools;
module.exports.selectLimitReviewDisplay=selectLimitReviewDisplay;

// A retained pool is an observation. Its file write time is not the EM receipt.
function limitMapReceipt(state,now=Date.now()){
 const rows=state?.ztPool,date=normalizeDay(state?.ztDay);
 if(!Array.isArray(rows)||!rows.length||!date)return null;
 const batch=rows[0]?.poolEvidence,at=batch?.receivedAt;
 const {retainedPoolRow,usableBoardReceipt}=require('./live-fourteen-evidence');
 const excluded=state.ztExcluded;
 const removed=normalizeDay(excluded?.day)===date&&Array.isArray(excluded.items)&&
    excluded.items.length===excluded.count?excluded.items:[];
 const tally=auditLimitPoolRows(rows.concat(removed),{totalCount:batch?.reportedCount,tradeDate:date,receivedAt:at});
 if(!tally.providerComplete||excluded?.count&&removed.length!==excluded.count)return null;
 // A code-only exclusion cannot establish membership of the supplier batch.
 for(const r of rows.concat(removed)){
   const p=r.poolEvidence;
   if(!retainedPoolRow(r,date,now)||r.receivedAt!==at||p?.source!=='em'||p.scope!=='eastmoney-limit-up-pool'||
     p.receivedAt!==at||normalizeDay(p.requestedDay)!==date||normalizeDay(p.tradeDate)!==date||
     p.reportedCount!==tally.totalCount||p.uniqueCount!==tally.uniqueCount||p.returnedCount!==tally.fetchedCount||
     !usableBoardReceipt(r,now)||!usableBoardReceipt(p,now))return null;
 }
 return {tradeDate:date,source:'eastmoney',receivedAt:at,reported:tally.totalCount,selected:rows.length,
   excluded:removed.map(r=>r.code),sourceDayProbed:state.ztDayProbed===true,
   wholeMarketCertified:false,canTrade:false,canNotify:false};
}
module.exports.limitMapReceipt=limitMapReceipt;
