'use strict';

const {readObservedStock,retainStockObservation}=require('../core/stock-observation-store');
const {buildWorkspaceDecision}=require('../core/research-workspace-decision');
const {readResearchCalendar}=require('../core/research-calendar-source');
const {fetchResearchHistory}=require('./public-history-fallback');
const {readResearchEvidenceBundle}=require('../core/research-evidence-bundle');
const {publicContextView}=require('../core/linked-market-intelligence');
const {workspaceView}=require('../core/research-workspace');
const {compileObservation}=require('../strategy/research36-observation');
const {createHash}=require('node:crypto');

const codeOK=code=>typeof code==='string'&&/^(?:60|68|00|30|43|83|87|88|92)\d{4}$/.test(code);
const closeAt=date=>Date.parse(date+'T15:10:00+08:00');
const dayEnd=date=>Date.parse(date+'T23:59:59.999+08:00');
const timeOK=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
const dayOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const providers=['eastmoney','tencent','sina'];
// Preserve explicit source rejection before the observation store can normalize
// the input. Historical suspension is not itself an invalid price observation.
function invalidHistoryDeclaration(row,identity){
 if(!row||typeof row!=='object'||Array.isArray(row))return false;
 const flags=['simulated','synthetic','mock','fixture','testSample','retracted','withdrawn','revoked','invalidated','superseded','sourceConflict','quoteSourceConflict','conflict','expired'];
 const negative=value=>typeof value==='string'&&/^(?:simulation|simulated|synthetic|mock|fixture|retracted|withdrawn|revoked|invalidated|superseded|conflict(?:ing)?|expired|unavailable|unknown)$/i.test(value.trim());
 for(const entry of [row,row.quality,row.feed,row.provenance]){
  if(!entry||typeof entry!=='object'||Array.isArray(entry))continue;
  if(flags.some(k=>Object.hasOwn(entry,k)&&entry[k]!==false)||
   ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt'].some(k=>entry[k]!=null)||
   ['status','evidenceStatus','quoteStatus','mode'].some(k=>negative(entry[k]))||
   entry.usable===false||entry.complete===false||entry.final===false||entry.closed===false||entry.isClosed===false||
   ['symbol','code'].some(k=>entry[k]!=null&&entry[k]!==identity.symbol)||
   ['provider','source','priceBasis','currency'].some(k=>entry[k]!=null&&identity[k]!=null&&entry[k]!==identity[k]))return true;
 }
 return row.tradeDate!=null&&row.date!=null&&row.tradeDate!==row.date;
}
function archivedNonstandard(record,day){
 return Array.isArray(record?.sampleClassification?.rows)&&record.sampleClassification.rows.some(r=>r?.status==='nonstandard'&&dayOK(r.date)&&r.date<=day&&record.stock?.bars.some(b=>b.date===r.date));
}
function stockMatches(stock,symbol,provider){
 return stock?.symbol===symbol&&stock.provider===provider&&providers.includes(provider)&&stock.priceBasis==='unadjusted'&&
  (stock.code==null||stock.code===symbol)&&(stock.source==null||stock.source===provider)&&Array.isArray(stock.bars)&&stock.bars.length>0&&stock.bars.length<=500&&
  Array.from(stock.bars).every((b,i)=>dayOK(b?.date)&&(!i||b.date>stock.bars[i-1].date));
}
function invalidHistoryStock(stock,symbol,provider){
 const identity={symbol,provider,source:provider,priceBasis:'unadjusted',currency:'CNY'};
 return invalidHistoryDeclaration(stock,identity)||stock.bars.some(b=>invalidHistoryDeclaration(b,identity));
}
function assertArchivedEvidence(record,day,symbol){
 if(archivedNonstandard(record,day))throw Error('原归档含非标准样本，不能作为当前研究证据');
 if(record?.stock&&invalidHistoryStock(record.stock,symbol,record.stock.provider))
  throw Error('收盘记录存在冲突或未完成证据');
}
function usableBar(b){
 return b&&['open','high','low','close'].every(k=>typeof b[k]==='number'&&Number.isFinite(b[k])&&b[k]>0)&&
  b.high>=Math.max(b.open,b.low,b.close)&&b.low<=Math.min(b.open,b.close)&&typeof b.volume==='number'&&Number.isFinite(b.volume)&&b.volume>=0&&
  ['closed','isClosed','complete','final'].every(k=>!Object.hasOwn(b,k)||b[k]===true)&&
  ['sourceConflict','conflict','simulated','synthetic','mock','fixture','retracted','withdrawn'].every(k=>!Object.hasOwn(b,k)||b[k]===false);
}
function immutableResult(value){
 const detached=structuredClone(value),seen=new WeakSet();
 function freeze(v){if(v&&typeof v==='object'&&!seen.has(v)){seen.add(v);for(const x of Object.values(v))freeze(x);Object.freeze(v);}}
 freeze(detached);return detached;
}

// The workspace reader already verifies the original knowledge journal and
// revalidates its sources at the requested cutoff. Preserve only its original
// versions, references and typed counts; these are context, never score inputs.
function workspaceKnowledge(workspace,{symbol,provider,date,asOf}){
 const version=workspace?.selectedRun,index=workspace?.knowledgeIndex;
 const base={mode:'original-workspace-knowledge-context-v1',symbol,provider,priceBasis:'unadjusted',decisionAt:null,runId:null,
  status:'unavailable',rows:[],available:0,excludedAfterDecision:0,unavailableKnownVersions:0,
  researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionWeightsChanged:false,
  originalDecisionPreserved:true,sourceAuthenticityVerified:false};
 if(version?.symbol!==symbol||version.provider!==provider||version.priceBasis!=='unadjusted'||version.tradeDate!==date||
  !timeOK(version.asOf)||!timeOK(version.recordedAt)||version.asOf>version.recordedAt||version.recordedAt>asOf||
  workspace?.readCompatibility?.selected?.numericalEvaluation&&workspace.readCompatibility.selected.numericalEvaluation!=='available')
  return {...base,reason:'original-decision-unavailable'};
 base.decisionAt=version.asOf;base.runId=version.id??null;
 if(index?.mode!=='research-knowledge-v1'||index.status!=='available'||index.asOf!==asOf||!Array.isArray(index.rows)||index.rows.length>500)
  return {...base,reason:'original-knowledge-index-unavailable'};
 const matching=row=>row?.priceBasis==='unadjusted'&&(row?.type==='conclusion'?row.summary?.symbol===symbol&&row.summary.provider===provider:
  row?.type==='counterexample'&&Array.isArray(row.summary?.errors)&&row.summary.errors.length>0&&
   row.summary.errors.every(error=>error.symbol===symbol&&error.provider===provider));
 const records=index.rows.filter(matching),known=records.filter(row=>timeOK(row.recordedAt)&&row.recordedAt<=version.asOf);
 const eligible=known.filter(row=>row.status==='current-research'&&row.usableForResearch===true&&row.currentVersion===true&&
  timeOK(row.validUntil)&&row.validUntil>asOf&&timeOK(row.sourceAsOf)&&row.sourceAsOf<=row.recordedAt&&
  timeOK(row.sourceRecordedAt)&&row.sourceRecordedAt<=row.recordedAt);
 const rows=eligible.map(row=>({recordId:row.recordId,version:row.version,type:row.type,priceBasis:row.priceBasis,sourceId:row.sourceId,
  sourceFingerprint:row.sourceFingerprint,knownAt:row.recordedAt,validUntil:row.validUntil,
  references:row.references.map(({kind,id,inputHash,source,receivedAt})=>({kind,id,...(inputHash?{inputHash}:{}),...(source?{source}:{}),...(receivedAt?{receivedAt}:{})})),
  oppositionCount:row.type==='conclusion'?row.summary.opposition.length:null,
  counterexampleCount:row.type==='counterexample'?row.summary.errors.length:null}));
 // Do not include the advancing query clock in the reuse identity. The
 // original reader changes status when an actual expiry/withdrawal occurs.
 const states=records.map(row=>({recordId:row.recordId,version:row.version,sourceFingerprint:row.sourceFingerprint,
  recordedAt:row.recordedAt,validUntil:row.validUntil,status:row.status}));
 return {...base,status:'available',rows,available:rows.length,
  excludedAfterDecision:records.filter(row=>row.recordedAt>version.asOf).length,unavailableKnownVersions:known.length-rows.length,
  fingerprint:createHash('sha256').update(JSON.stringify({symbol,provider,priceBasis:'unadjusted',decisionAt:version.asOf,states,rows})).digest('hex')};
}

// A late first receipt may explain today's formation. It never becomes an
// earlier trading signal. Keep an uninterrupted calendar segment for replay.
function causalHistory(stock,tradeDates,audit={}){
 Object.assign(audit,{total:stock.bars.length,onTime:0,late:0,unverified:0,replay:0});
 const dates=new Map(tradeDates.map((date,index)=>[date,index]));
 let segment=[],best=[];
 for(const bar of stock.bars){
  const last=dayEnd(bar.date),known=bar.priceKnownAt===undefined?bar.knownAt:bar.priceKnownAt;
  // A later amount revision can leave an earlier, independently archived price intact.
  const first=bar.firstObservedAt;
  const validFirst=first===undefined||timeOK(first)&&first===bar.knownAt&&known<=first;
  if(!dates.has(bar.date)||!usableBar(bar)||!validFirst||!timeOK(known)||known<closeAt(bar.date)){
   audit.unverified++;segment=[];continue;
  }
  if(known>last){
   audit.late++;
   segment=[];continue;
  }
  audit.onTime++;
  if(segment.length&&dates.get(bar.date)!==dates.get(segment.at(-1).date)+1)segment=[];
  const visible={date:bar.date,knownAt:known,open:bar.open,high:bar.high,low:bar.low,close:bar.close,volume:bar.volume};
  for(const [time,fields] of [
   ['amountKnownAt',['amount']],['statusKnownAt',['suspended','tradable','isST','market','ipoNoLimit']],
   ['corporateActionKnownAt',['corporateAction']],['limitKnownAt',['limitUpPrice','limitDownPrice','upperLimit','lowerLimit','limitReferencePrice','noPriceLimit','limitPct']]
  ]){
   if(!timeOK(bar[time])||bar[time]>last){
    // Withhold late values, but do not turn a known gap into permission
    // to infer an ordinary session from yesterday's close.
    if((time==='limitKnownAt'||time==='corporateActionKnownAt')&&fields.some(k=>bar[k]!==undefined))
     visible[time]=null;
    continue;
   }
   for(const field of fields)if(bar[field]!==undefined)visible[field]=bar[field];
   visible[time]=bar[time];
  }
  segment.push(visible);
  if(segment.length>=32&&(!best.length||segment.at(-1).date>=best.at(-1).date))best=segment.slice();
 }
 audit.replay=best.length;
 return best.length?{source:'imported',origin:'v6-observation',provider:stock.provider,asOf:best.at(-1).date,
   priceBasis:'unadjusted',tradingDates:best.map(b=>b.date),strictHistoricalStatus:true,
   stocks:[{symbol:stock.symbol,name:stock.name,provider:stock.provider,priceBasis:'unadjusted',feed:{source:'imported',timestamp:best.at(-1).knownAt},bars:best}]}:null;
}
function currentMeasures(stock){
 const bars=stock.bars,last=bars.at(-1),values=[{name:'收盘价',value:last.close,unit:'元'}];
 if(bars.length>=2)values.push({name:'相对上一根收盘涨跌',value:+(100*(last.close/bars.at(-2).close-1)).toFixed(2),unit:'%'});
 if(bars.length>=6){
  const prior=bars.slice(-6,-1).reduce((sum,b)=>sum+b.volume,0)/5;
  if(prior>0)values.push({name:'较前五根日均量',value:+(last.volume/prior).toFixed(2),unit:'倍'});
 }
 if(bars.length>=20)values.push({name:'最近20根收盘均价',value:+(bars.slice(-20).reduce((s,b)=>s+b.close,0)/20).toFixed(2),unit:'元'});
 return values;
}
// Preserve both sets of native verdicts. A family representative is chosen by
// research36 itself, never re-ranked or added to the four-system assessment.
function automaticSynthesis(decision,research36,features,requestedDay){
 const {symbol,tradeDate,asOf,provider,priceBasis,systems,decisionAssessment:assessment,evidence}=decision;
 const {families,evaluations,inputHash,configHash,pipeline,labClose}=research36;
 const last=decision.bars.at(-1);
 if(research36.code!==symbol||research36.asOf!==asOf||last?.date!==tradeDate||
    assessment.canTrade!==false||research36.canTrade!==false||research36.canNotify!==false||
    priceBasis!=='unadjusted'||!timeOK(last.knownAt)||last.knownAt>asOf)return null;
 const labels=require('../../strategies/research36.json').families;
 const representatives=families.filter(f=>f.selected).map(f=>{
  const selected=evaluations.find(r=>r.id===f.selected&&r.family===f.family&&r.status==='research_candidate');
  return {family:f.family,label:labels[f.family],id:selected.id,name:selected.name,
   invalidation:selected.invalidation,redundant:f.redundant,checks:selected.checks};
 });
 const describe=ids=>systems.filter(s=>ids.includes(s.id)).map(s=>s.label);
 const basis=labClose?.code===symbol&&labClose.day===tradeDate&&labClose.asOf===asOf&&
  labClose.source===provider&&labClose.observationHash===pipeline.observationHash&&labClose.close===last.close&&
  timeOK(labClose.knownAt)&&labClose.knownAt<=asOf?labClose:null;
 // Report observations by period, even when stale for a specific rule. The
 // rule's original missing/staleness gate is the only authority for a match.
 const disclosures=[];
 for(const [field,label,unit] of [['revenueGrowthPct','单季营收同比','%'],['earningsGrowthPct','单季归母净利润同比','%'],
    ['operatingCashPerShare','每股经营现金流','元'],['debtAssetsPct','资产负债率','%'],['roePct','加权净资产收益率','%']]){
  const v=features[field];
  if(v?.code===symbol&&v.source==='eastmoney-financials'&&Number.isFinite(v.value)&&
    dayOK(v.publicationDate)&&v.publicationDate<=tradeDate&&dayOK(v.updatedDate)&&v.updatedDate<=tradeDate&&
    timeOK(v.recordedAt)&&v.recordedAt<=asOf)disclosures.push({field,label,displayUnit:unit,...v});
 }
 return {scope:'automatic-close-evidence',symbol,tradeDate,requestedDay,asOf,provider,priceBasis,
  close:last.close,knownAt:last.knownAt,basis,disclosures,representatives,assessment,
  support:describe(assessment.support),opposition:describe(assessment.opposition),unresolved:describe(assessment.unresolved),
  // These are unmet predicates, not sell signals. Preserve rule IDs so the
  // reader can locate the original numeric comparison and source timestamp.
  unmet:evaluations.filter(r=>r.status==='not_matched').map(({id,name})=>({id,name})),
  insufficient:evaluations.filter(r=>r.status==='insufficient_data').map(({id,name})=>({id,name})),
  evidence,observationHash:pipeline.observationHash,inputHash,configHash,
  researchOnly:true,canTrade:false,canNotify:false,canTrain:false,verifiedLive:false};
}
function createAutomaticResearch({paths,getDay,defaultSymbol,closeInputs,closeMember,publicReview,canPersist=()=>true,clock=Date.now,fetchHistory=fetchResearchHistory,
 readStored=readObservedStock,retain=retainStockObservation,calendar=readResearchCalendar,
 readBundle=readResearchEvidenceBundle,readWorkspace=workspaceView}){
 const cache=new Map(),pending=new Map();
 const reuse={requests:0,cacheHits:0,inFlightJoins:0,loads:0,historyAdapterCalls:0,loadFailures:0,
  evidenceRevisionChecks:0,evidenceRevisionFailures:0,evidenceReaderCalls:0,observationReaderCalls:0,calendarReaderCalls:0,workspaceReaderCalls:0,closeMemberReaderCalls:0,inputValidationFailures:0,decisionComputations:0,patternComputations:0};
 // Read through the original bounded integrity validators, rather than treating
 // a directory name, mtime or an old cache entry as proof of unchanged evidence.
 function captureInputs(symbol,day,options,asOf,extraDates=[]){
  reuse.evidenceRevisionChecks++;
  try{
  const errors=new Map();
  const records=providers.map(provider=>{
   reuse.observationReaderCalls++;
   return {provider,record:readStored(options.observationRoot,symbol,{provider,priceBasis:'unadjusted',asOf})??null};
  });
  const bundles=providers.map(provider=>{
   reuse.evidenceReaderCalls++;
   try{return {provider,bundle:readBundle(options.evidenceRoot,{symbol,provider,asOf})??null};}
   catch(error){reuse.evidenceRevisionFailures++;errors.set('bundle/'+provider,error);return {provider,invalidEvidence:true};}
  });
  reuse.calendarReaderCalls++;
  const cal=calendar({asOf,symbol,calendarFile:options.calendarFile});
  const current=records.filter(x=>stockMatches(x.record?.stock,symbol,x.provider)&&x.record.stock.bars.at(-1).date===day)
   .sort((a,b)=>b.record.stock.bars.length-a.record.stock.bars.length)[0];
  const workspaceProviders=current?[current.provider]:providers;
  const workspaces=workspaceProviders.map(provider=>{
   reuse.workspaceReaderCalls++;
   try{const w=readWorkspace(options.workspaceRoot,{symbol,provider,asOf,limit:1}),date=records.find(x=>x.provider===provider)?.record?.stock?.bars?.at(-1)?.date??day;
    return {provider,selectedRun:w?.selectedRun??null,compatibility:w?.readCompatibility?.selected??null,
     knowledge:workspaceKnowledge(w,{symbol,provider,date,asOf})};}
   catch(error){errors.set('workspace/'+provider,error);return {provider,invalidWorkspace:true};}
  });
  const dates=[...new Set([day,...records.map(x=>x.record?.stock?.bars?.at(-1)?.date),...extraDates].filter(dayOK))].sort();
  const members=dates.map(date=>{if(closeMember)reuse.closeMemberReaderCalls++;return {date,value:closeMember?.(symbol,date)??null};});
  // Include the exact retained generation in the reuse key. An in-flight
  // refresh or loss of the batch must invalidate the prior calculation.
  const retained=closeInputs?.(symbol,day,asOf)??null;
  const data=immutableResult({records,bundles,workspaces,members,retained,calendar:{tradeDates:cal?.tradeDates??[],metadata:cal?.metadata??null,status:cal?.status??null}});
  return {data,errors,capturedAt:asOf,revision:createHash('sha256').update(JSON.stringify(data)).digest('hex')};
  }catch(error){reuse.inputValidationFailures++;throw error;}
 }
 // A reused result is scoped to the same original evidence stores, not just the ticker.
 function scopedKey(symbol,day,options){
  if(!options||typeof options!=='object'||Array.isArray(options))throw Error('研究档案范围无效');
  const scope=['observationRoot','evidenceRoot','workspaceRoot','calendarFile'].map(k=>options[k]??null);
  if(scope.some(v=>v!==null&&typeof v!=='string'))throw Error('研究档案范围无效');
  return JSON.stringify([day,symbol,...scope]);
 }
 async function load(symbol,day,options,start,snapshot){
  if(!timeOK(start)||!dayOK(day))throw Error('研究时点无效');
  const saved=snapshot.data.records
   .filter(({provider,record})=>stockMatches(record?.stock,symbol,provider)).map(({record})=>record)
   .sort((a,b)=>b.stock.bars.at(-1).date.localeCompare(a.stock.bars.at(-1).date)||b.stock.bars.length-a.stock.bars.length);
  let record=saved.find(r=>r.stock.bars.at(-1)?.date===day),stock=record?.stock,source='V6 行情档案';
  assertArchivedEvidence(record,day,symbol);
  if(!stock){
   reuse.historyAdapterCalls++;
   const fresh=await fetchHistory({symbol,historyDays:120,provider:'auto'}).catch(()=>null);
   const received=clock();
   if(!timeOK(received)||received<start)throw Error('研究时钟发生倒退');
   if(stockMatches(fresh?.stock,symbol,fresh?.stock?.provider)&&fresh.status==='observed-unverified'&&fresh.units?.volume==='shares'&&fresh.priceBasis==='unadjusted'&&
    timeOK(fresh.retrievedAt)&&fresh.retrievedAt<=received){
    const identity={symbol,provider:fresh.stock.provider,source:fresh.stock.provider,priceBasis:'unadjusted',currency:'CNY'};
    const previous=saved.find(r=>r.stock.provider===fresh.stock.provider);
    if(invalidHistoryDeclaration(fresh,identity)||invalidHistoryStock(fresh.stock,symbol,fresh.stock.provider)||
      archivedNonstandard(previous,day)||previous&&invalidHistoryStock(previous.stock,symbol,fresh.stock.provider))
     throw Error('原行情或同源归档有无效研究证据，拒绝封存');
    stock={...fresh.stock,name:fresh.stock.name||snapshot.data.members.find(x=>x.date===day)?.value?.name||symbol};source='公开行情补采';
    // Keep the earliest proven receipt for unchanged price bars across sessions.
    if(canPersist()){
     const context={sourceEvidence:fresh.provenance,units:fresh.units};
     if(stock.provider==='sina'&&fresh.rawEvidence){
      if(fresh.rawEvidence.sha256!==fresh.provenance?.rawHash)throw Error('日线原始响应与来源不符');
      context.rawEvidence=require('../core/stock-observation-research').archiveRawEvidence(options.observationRoot,fresh.rawEvidence);
     }
     record=retain(options.observationRoot,{stock,observedAt:fresh.retrievedAt,context});
    }else record={stock,observationHash:fresh.rawHash};
    if(record.stock){if(!stockMatches(record.stock,symbol,stock.provider))throw Error('封存研究证券身份不一致');stock=record.stock;}
   }else{record=saved[0];stock=record?.stock;}
   const capturedAt=clock();if(!timeOK(capturedAt)||capturedAt<received)throw Error('研究时钟发生倒退');
   snapshot=captureInputs(symbol,day,options,capturedAt,[stock?.bars?.at(-1)?.date]);
   // Our own first retention is part of the newly used input, not a reason to
   // compute the same report again. Concurrent visible revisions use that same snapshot.
   const latest=snapshot.data.records.filter(x=>stockMatches(x.record?.stock,symbol,x.provider)&&x.record.stock.bars.at(-1).date===day)
    .sort((a,b)=>b.record.stock.bars.length-a.record.stock.bars.length)[0]?.record??snapshot.data.records.find(x=>x.provider===stock?.provider)?.record;
   if(latest?.stock){if(latest.stock.provider!==stock?.provider)source='V6 行情档案';record=latest;stock=latest.stock;}
  }
  const asOf=clock();
  if(!timeOK(asOf)||asOf<start)throw Error('研究时钟发生倒退');
  if(!stock)throw Error('行情源暂未返回 '+symbol+' 的收盘记录，联网后自动重试');
  assertArchivedEvidence(record,day,symbol);
  if(!timeOK(stock.observedAt)||stock.observedAt>asOf)throw Error('收盘记录观察时点无效');
  const bars=stock.bars.filter(b=>b.date<=day&&timeOK(b.knownAt)&&b.knownAt>=closeAt(b.date)&&b.knownAt<=asOf);
  // A rejected observed bar is not a missing session. Preserve the original
  // archive and refuse evaluation instead of silently deleting bad evidence.
  if(bars.some(b=>!usableBar(b)))throw Error('收盘记录存在冲突或未完成证据');
  if(!bars.length)throw Error(symbol+' 的可核对收盘记录正在同步');
  stock={...stock,bars};const date=bars.at(-1).date;
  const tradeDates=snapshot.data.calendar.tradeDates;
  const historyAudit={},history=causalHistory(stock,tradeDates,historyAudit),member=snapshot.data.members.find(x=>x.date===date)?.value;
  if(snapshot.errors.has('bundle/'+stock.provider))throw snapshot.errors.get('bundle/'+stock.provider);
  const candidateBundle=snapshot.data.bundles.find(x=>x.provider===stock.provider)?.bundle;
  // The archive's visible decision clock and exact identity travel together.
  const bundle=candidateBundle?.symbol===symbol&&candidateBundle.provider===stock.provider&&candidateBundle.priceBasis==='unadjusted'&&
   timeOK(candidateBundle.decisionAt)&&candidateBundle.decisionAt<=asOf&&
   (candidateBundle.recordedAt==null||timeOK(candidateBundle.recordedAt)&&candidateBundle.recordedAt>=candidateBundle.decisionAt&&candidateBundle.recordedAt<=asOf)?candidateBundle:null;
  const publicContext=bundle?.marketContext?.source==='eastmoney'&&bundle.marketContext.tradeDate===date?bundle.marketContext:undefined;
  let marketContext=bundle?.marketContext?.tradeDate===date?bundle.marketContext:publicContextView(publicContext,asOf);
  const retained=snapshot.data.retained;
  const paired=retained&&date===day&&retained.day===day&&retained.code===symbol&&
    timeOK(retained.knownAt)&&retained.knownAt<=snapshot.capturedAt&&retained.knownAt<=asOf&&
    /^[a-f0-9]{24}$/.test(retained.snapshotId)&&retained.close===bars.at(-1).close&&
    stock.priceBasis==='unadjusted'&&retained.canTrade===false&&retained.canNotify===false;
  let statements;
  if(paired&&!marketContext?.financials&&!marketContext?.cash&&retained.financials){
   const fields=require('../core/public-stock-financials').financialFeatures(retained.financials,{code:symbol,asOf:retained.knownAt});
   const cf=retained.cash,op=fields.operatingCashToProfit;
   if(Object.keys(fields).length){
    const cash=op&&cf?.code===symbol&&cf.reportDate===op.reportDate&&cf.publicationDate===op.publicationDate&&
      cf.source==='eastmoney-cashflow'&&cf.unit==='CNY'&&Number.isFinite(cf.value)&&
      timeOK(cf.availableAt)&&cf.availableAt<=retained.knownAt&&cf.recordedAt===cf.availableAt&&
      cf.evidenceId===cf.rawHash+':'+retained.financials.datasets.period.rawHash+':'+cf.reportDate+':freeCashflow'?cf:null;
    marketContext={...marketContext,financials:retained.financials,...(cash?{cash}:{})};
    statements={symbol,day,snapshotId:retained.snapshotId,knownAt:retained.knownAt,
     fields:{...fields,...(cash?{freeCashflow:cash}:{})},researchOnly:true,canTrade:false,canNotify:false};
   }
  }
  if(snapshot.errors.has('workspace/'+stock.provider))throw snapshot.errors.get('workspace/'+stock.provider);
  const workspace=snapshot.data.workspaces.find(x=>x.provider===stock.provider),version=workspace?.selectedRun;
  const inputs={};
  if(version?.symbol===symbol&&version.provider===stock.provider&&version.tradeDate===date&&timeOK(version.recordedAt)&&version.recordedAt<=asOf&&
    (version.asOf==null||timeOK(version.asOf)&&version.asOf<=version.recordedAt)&&
    (workspace?.compatibility?.numericalEvaluation==null||workspace.compatibility.numericalEvaluation==='available')){
   for(const [key,id] of [['fourteenEvidence','fourteen'],['gptEvidence','gpt'],['pythonEvidence','python']]){
    const e=version.nativeInputs?.[id];if(e&&e.symbol===symbol&&e.date===date&&timeOK(e.knownAt)&&e.knownAt<=Math.min(version.asOf??version.recordedAt,version.recordedAt))inputs[key]=e;
   }
  }
  if(!inputs.fourteenEvidence&&member&&Number.isSafeInteger(member.knownAt)&&member.knownAt<=asOf){
   const fields=Object.fromEntries([['limitUpCount',member.level],['breakCount',member.breakCount],['sealAmount',member.sealAmount],['amount',member.amount]].filter(([,v])=>Number.isFinite(v)));
   if(Object.keys(fields).length)inputs.fourteenEvidence={symbol,date,knownAt:member.knownAt,source:'v6.close-watch',stock:fields};
  }
  reuse.decisionComputations++;
  const observationHash=record?.observationHash||record?.observations?.at(-1)?.observationHash;
  const decision=buildWorkspaceDecision({stock,asOf,marketContext,observation:{observationHash},
   evidenceBundle:bundle?.observationHash===observationHash?bundle:null},inputs,{publicHistory:true,includePatternReadout:true});
  reuse.patternComputations++;
  const {result:research36,input}=compileObservation({stock,asOf,marketContext,observation:{observationHash}},{tradingDates:tradeDates,publicHistory:true,
   closeIndex:paired&&!marketContext?.indices?retained.benchmark:null});
  if(statements)research36.pipeline.statements=statements;
  const synthesis=automaticSynthesis(decision,research36,input.stock.features,day);
  return {revision:snapshot.revision,observationHash,raw:{observationHash,synthesis,symbol,name:stock.name||symbol,source,provider:stock.provider,tradeDate:date,requestedDay:day,asOf,stock,
   observations:currentMeasures(stock),publicReview:publicReview?.(symbol,date,clock())||null,history,historyAudit,tradeDates,publicContext,systems:decision.systems,patternReadout:decision.patternReadout,research36,
   knowledgeContext:{...(workspace?.knowledge??workspaceKnowledge(null,{symbol,provider:stock.provider,date,asOf})),asOf:snapshot.capturedAt,scope:'original-index-known-at-original-decision-and-valid-at-snapshot-cutoff'},canTrade:false}};
 }
 async function automatic(symbol){
  if(symbol!=null&&symbol!==''&&!codeOK(symbol))throw Error('研究标的代码无效');
  const day=getDay();if(!dayOK(day)||!timeOK(clock()))throw Error('研究时点无效');symbol=symbol||await defaultSymbol(day);
  if(!codeOK(symbol))throw Error('最近交易日的候选池正在同步');
  const supplied=paths(),scope=scopedKey(symbol,day,supplied),options={...supplied},at=clock();
  if(!timeOK(at))throw Error('研究时点无效');
  reuse.requests++;
  const snapshot=captureInputs(symbol,day,options,at),key=JSON.stringify([scope,snapshot.revision]),hit=cache.get(key);
  if(hit&&hit.value.asOf<=at&&hit.completedAt<=at&&hit.until>at){
   reuse.cacheHits++;
   if(!publicReview)return hit.value;
   const latest=publicReview(symbol,hit.value.tradeDate,at)||null;
   return Object.freeze({...hit.value,publicReview:immutableResult(latest)});
  }
  const flight=pending.get(key);
  if(flight){
   if(at<flight.startedAt)throw Error('研究时钟发生倒退');
   if(flight.superseded){
    // Drain a pre-capture load before re-reading its archived inputs.
    // Earlier readers still receive the original failure. The new generation
    // waits for settlement only, then revalidates the clock and all inputs.
    await flight.work.catch(()=>undefined);
    const resumed=clock();
    if(!timeOK(resumed)||resumed<at)throw Error('研究时钟发生倒退');
    return automatic(symbol);
   }
   reuse.inFlightJoins++;
   const result=await flight.work,observed=clock();
   if(!timeOK(observed)||observed<result.asOf)throw Error('研究时钟发生倒退');
   return result;
  }
  if(pending.size>=6)throw Error('已有研究数据正在同步，请稍候');
  reuse.loads++;
  // Publish a shared flight before the load starts, even if an injected reader throws.
  const job={startedAt:at,symbol};
  const work=Promise.resolve().then(()=>load(symbol,day,options,at,snapshot)).then(({raw,revision,observationHash})=>{
   const completedAt=clock();if(!timeOK(completedAt)||completedAt<raw.asOf)throw Error('研究时钟发生倒退');
   const value=immutableResult(raw);
   // Bind reuse to the exact snapshot consumed by the local computations.
   if(!job.superseded)cache.set(JSON.stringify([scope,revision]),{value,observationHash,completedAt,until:completedAt+(value.tradeDate===day?300000:30000)});
   if(cache.size>48)cache.delete(cache.keys().next().value);
   return value;
  }).catch(error=>{reuse.loadFailures++;throw error;}).finally(()=>pending.delete(key));
  job.work=work;pending.set(key,job);return work;
 }
 // Reuse only a warm, explicitly requested research result. No fetch,
 // chart publication, TTL extension or fallback to a different revision.
 automatic.cachedDaily=symbol=>{
  try{
   if(!codeOK(symbol)||!cache.size)return null;
   const now=clock(),day=getDay(),options=paths(),scope=scopedKey(symbol,day,options);
   if(!timeOK(now)||!dayOK(day))return null;
   const hit=Array.from(cache.entries()).reverse().find(([key,entry])=>
    entry.value.symbol===symbol&&entry.value.tradeDate===day&&JSON.parse(key)[0]===scope)?.[1];
   if(!hit?.observationHash||hit.completedAt>now||hit.until<=now)return null;
   // The admitted worker rechecks these rows against retained source bytes.
   const stock=hit.value.stock;
   const src={eastmoney:'em',tencent:'tx',sina:'sina'}[stock.provider];
   if(!src||stock.priceBasis!=='unadjusted'||stock.bars.at(-1)?.date!==day)return null;
   return {originalArchive:true,cachedAt:hit.completedAt,observationHash:hit.observationHash,volumeUnit:'shares',
    code:symbol,name:stock.name,src,provider:stock.provider,frequency:'1d',receivedAt:stock.observedAt,
    priceBasis:stock.priceBasis,rows:stock.bars};
  }catch{return null;}
 };
 // A newly archived supplier report may post-date a cached analysis. Never
 // move the old decision clock forward or mutate a result being reviewed.
 automatic.afterPublicCapture=report=>{
  const at=report?.retrievedAt,symbol=report?.stockFlow?.symbol;
  if(report?.source!=='eastmoney'||!dayOK(report.tradeDate)||!timeOK(at)||at>clock()||
     report.researchOnly!==true||report.canTrade!==false||report.canNotify!==false||
     symbol!=null&&!codeOK(symbol))return;
  for(const [key,{value}] of cache)
   if((!symbol||symbol===value.symbol)&&value.asOf<at)cache.delete(key);
  for(const job of pending.values())
   if((!symbol||symbol===job.symbol)&&job.startedAt<at)job.superseded=true;
 };
 // Counts reflect this existing runtime's real calls, not estimated network traffic.
 Object.defineProperty(automatic,'reuseStats',{value:()=>Object.freeze({...reuse,activeLoads:pending.size,cachedResults:cache.size,scope:'automatic-evidence-process-local'}),enumerable:false});
 return automatic;
}
module.exports={createAutomaticResearch,causalHistory};

// Dated measurements and rule coverage have separate denominators from
// knowledge retrieval. Keep insufficient evaluations visible and unscored.
function closeMeasurements(result,symbol,day,now=Date.now()){
 const stock=result?.stock,r=result?.research36,provider=result?.provider;
 if(!codeOK(symbol)||!dayOK(day)||!result||result.symbol!==symbol||result.tradeDate!==day||
    result.requestedDay!==day||result.canTrade!==false||!timeOK(result.asOf)||result.asOf>now||
    !stockMatches(stock,symbol,provider)||invalidHistoryStock(stock,symbol,provider)||
    !timeOK(stock.observedAt)||stock.observedAt<closeAt(day)||stock.observedAt>result.asOf||
    stock.bars.length<20||stock.bars.at(-1).date!==day||
    stock.bars.some(b=>!timeOK(b.knownAt)||b.knownAt>result.asOf||b.knownAt<closeAt(b.date)||
      !Number.isFinite(b.close)||b.close<=0||!Number.isFinite(b.volume)||b.volume<0)||
    r?.code!==symbol||r.asOf!==result.asOf||r.researchOnly!==true||r.canTrade!==false||
    r.canNotify!==false||r.productionWeightsChanged!==false||!Array.isArray(r.evaluations)||r.evaluations.length!==36||
    ![r.inputHash,r.configHash].every(hash=>/^[a-f0-9]{64}$/.test(hash)))return null;
 const byRule={matched:[],research_candidate:[],not_matched:[],insufficient_data:[]},seen=new Set();
 for(const rule of r.evaluations){
  if(!Object.hasOwn(byRule,rule?.status)||rule.productionEnabled!==false||rule.canTrade!==false||
    typeof rule.id!=='string'||!rule.id||seen.has(rule.id))return null;
  seen.add(rule.id);
  byRule[rule.status].push(rule.id);
 }
 return {symbol,day,asOf:r.asOf,provider,priceBasis:stock.priceBasis,barCount:stock.bars.length,
  through:stock.bars.at(-1).date,observedAt:stock.observedAt,observations:currentMeasures(stock),
  byRule,...(r.pipeline?.statements?{statements:r.pipeline.statements}:{}),inputHash:r.inputHash,configHash:r.configHash,knowledgeIncluded:false,
  scope:'closing-measurements',researchOnly:true,canTrade:false,canNotify:false,canTrain:false};
}
module.exports.closeMeasurements=closeMeasurements;
