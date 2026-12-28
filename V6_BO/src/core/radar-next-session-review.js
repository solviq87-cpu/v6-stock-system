'use strict';
const {isPublicDiscovery}=require('./intraday-discoveries');
// A descriptive price observation bound to the original public discovery.
// Neither another selection ledger nor a fill/return is used as its anchor.
const {projectPublicLifecycle}=require('./radar-public-lifecycle');
const time=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const dayOf=v=>time(v)?new Date(v+28800000).toISOString().slice(0,10):null;
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const codeOk=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const stateOf=r=>r?.evidence?.inputs?.metrics?.opportunityRadar;
const same=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k]);
const boundary=day=>Date.parse(day+'T15:10:00+08:00');
function freezeReviewAnchor(state,quote,{eligible=false}={}){
 if(eligible!==true||!isPublicDiscovery(state)||state.revision!==1||state.kind!=='observed'||
  !codeOk(state.code)||!hash(state.rootSignalId)||quote?.code!==state.code||quote.priceBasis!=='unadjusted'||
  !positive(state.firstPrice)||quote.price!==state.firstPrice||!text(state.firstSource)||quote.quoteSource!==state.firstSource||
  quote.quoteAt!==state.firstQuoteAt||![state.firstQuoteAt,quote.receivedAt,state.firstDiscoveredAt,state.observedAt].every(time)||
  state.firstQuoteAt>quote.receivedAt||quote.receivedAt>state.firstDiscoveredAt||state.firstDiscoveredAt>state.observedAt||
  state.observedAt-state.firstQuoteAt>15000||dayOf(state.firstQuoteAt)!==dayOf(state.observedAt))return null;
 return {schemaVersion:1,scope:'public-first-confirmed-discovery',rootSignalId:state.rootSignalId,code:state.code,
  day:dayOf(state.firstDiscoveredAt),discoveredAt:state.firstDiscoveredAt,quoteAt:state.firstQuoteAt,receivedAt:quote.receivedAt,
  price:state.firstPrice,source:state.firstSource,priceBasis:'unadjusted'};
}
function originalBinding(root,records,day,code){
 const entries=records.filter(r=>{const s=stateOf(r);return isPublicDiscovery(s)&&s.rootSignalId===root.rootSignalId&&
  root.timeline.some(t=>t.archiveId===r.evidence?.signalId&&t.revision===s.revision);});
 const first=entries.find(r=>stateOf(r).revision===1),s=stateOf(first),a=s?.firstReviewAnchor,e=first?.evidence,q=e?.quote;
 // The archived quote is the original narrow envelope; priceBasis must have
 // been explicitly preserved in the first state, never supplied by a later bar.
 if(!a||!e||!q||e.code!==code||e.supersedes!==root.rootSignalId||e.triggerAt!==s.observedAt||
  ![e.triggerAt,e.capturedAt,first.recordedAt].every(time)||e.triggerAt>e.capturedAt||e.capturedAt>first.recordedAt||
  q.negativeEvidence!==undefined&&(!Array.isArray(q.negativeEvidence)||q.negativeEvidence.length)||
  !same(a,freezeReviewAnchor(s,{...q,code,priceBasis:a.priceBasis},{eligible:true}))||a.day!==day||
  !entries.every(r=>same(stateOf(r).firstReviewAnchor,a)))return null;
 const raw=s.strategyEvidence,version=s.strategyVersion;
 let rules=null;
 if(text(version)&&Array.isArray(raw)&&raw.length<=24&&raw.every(h=>text(h?.id)&&h.version===version&&
  h.source===a.source&&h.quoteAt===a.quoteAt&&h.firstSeenAt===a.discoveredAt&&
  // Legacy journals omit price. A declared rule price cannot contradict
  // the first public confirmation or be repaired using the target close.
  (!Object.hasOwn(h,'price')||h.price===a.price)&&
  (!Object.hasOwn(h,'code')||h.code===code)&&(!Object.hasOwn(h,'symbol')||h.symbol===code))){
  rules=[...new Set(raw.map(h=>h.id))].sort().map(id=>({id,version}));
 }
 return {anchor:a,archiveId:e.signalId,rules};
}
const unavailableStatuses=new Set(['calendar-unknown','pending-close','missing-bar','awaiting-review','invalid-bar','conflict',
 'suspended-or-no-volume','basis-unknown','volume-unknown','corporate-action-present','corporate-action-unknown','invalid-return']);
// Retain the very same validated, unadjusted target-session bar. The range
// extrema are descriptive relative to the frozen discovery price; they do
// not establish an intraday path, executable fill or portfolio drawdown.
function originalSessionPrices(ohlc){
 if(!['open','high','low','close'].every(k=>positive(ohlc?.[k]))||
  ohlc.high<Math.max(ohlc.open,ohlc.close,ohlc.low)||ohlc.low>Math.min(ohlc.open,ohlc.close))return null;
 const {open,high,low,close}=ohlc;
 return {open,high,low,close};
}
function originalSessionRange(ohlc,anchorPrice){
 const prices=originalSessionPrices(ohlc);if(!prices||!positive(anchorPrice))return null;
 const {open,high,low}=prices;
 const openChangePct=(open/anchorPrice-1)*100,highChangePct=(high/anchorPrice-1)*100,lowChangePct=(low/anchorPrice-1)*100;
 if(![openChangePct,highChangePct,lowChangePct].every(Number.isFinite))return null;
 return {ohlc:prices,sessionRange:{openChangePct,highChangePct,lowChangePct,
  favorableExcursionPct:Math.max(0,highChangePct),adverseExcursionPct:Math.max(0,-lowChangePct)}};
}
function priceWindow(binding,due,events,until,reviewWindow){
 const blank={status:'awaiting-root-bound-outcome',changePct:null,close:null,ohlc:null,sessionRange:null,binding:null,priceObservation:null};
 if(typeof reviewWindow!=='function'||!Array.isArray(events))return {...blank,status:'outcome-archive-unavailable'};
 const a=binding.anchor,target=due.targetDay;let w;
 try{w=reviewWindow({code:a.code,source:a.source,price:a.price,priceBasis:a.priceBasis},[target],1,events,until);}
 catch{return {...blank,status:'outcome-archive-unavailable'};}
 if(!w||w.days!==1||w.target!==target)return {...blank,status:'invalid-outcome'};
 if(w.status!=='observed'){
  const result={...blank,status:unavailableStatuses.has(w.status)?w.status:'invalid-outcome'},prices=originalSessionPrices(w.ohlc);
  // The original window gate already checked this target bar's identity,
  // clocks and conflicting receipts. Missing attribution evidence must keep
  // performance unknown without hiding the prices actually in that archive.
  if(['volume-unknown','corporate-action-present','corporate-action-unknown'].includes(w.status)&&w.changePct===null&&prices&&
   w.source===a.source&&time(w.receivedAt)&&w.receivedAt>=boundary(target)&&w.receivedAt<=until&&
   hash(w.archiveHash)&&hash(w.observationHash))result.priceObservation={
    scope:'original-target-session-ohlc',code:a.code,targetDay:target,source:w.source,priceBasis:'unadjusted',
    receivedAt:w.receivedAt,ohlc:prices,binding:{rootSignalId:a.rootSignalId,anchorArchiveId:binding.archiveId,
     calendarHash:due.calendarHash,targetBarArchiveHash:w.archiveHash,observationHash:w.observationHash}};
  return result;
 }
 const range=originalSessionRange(w.ohlc,a.price),close=w.ohlc?.close,change=positive(close)?(close/a.price-1)*100:NaN;
 if(!range||!Number.isFinite(change)||typeof w.changePct!=='number'||!Number.isFinite(w.changePct)||Math.abs(change-w.changePct)>1e-8||
  w.source!==a.source||!time(w.receivedAt)||w.receivedAt<boundary(target)||w.receivedAt>until||
  !hash(w.archiveHash)||!hash(w.observationHash)||w.windowEvidenceVersion!=='complete-original-window-v1'||
  !Array.isArray(w.windowEvidenceDates)||w.windowEvidenceDates.length!==1||w.windowEvidenceDates[0]!==target)return {...blank,status:'invalid-outcome'};
 return {status:'observed-price-change',changePct:change,close,...range,receivedAt:w.receivedAt,
  binding:{rootSignalId:a.rootSignalId,anchorArchiveId:binding.archiveId,calendarHash:due.calendarHash,
   targetBarArchiveHash:w.archiveHash,observationHash:w.observationHash}};
}
function summarize(rows){
 const seen=new Set(),groups=new Map();let unattributedRoots=0;
 for(const row of rows){
  if(seen.has(row.rootSignalId))continue;seen.add(row.rootSignalId);
  if(!row.rules?.length){unattributedRoots++;continue;}
  for(const rule of row.rules){
   const key=JSON.stringify([rule.id,rule.version]);
   const g=groups.get(key)||{...rule,samples:0,observed:0,pending:0,unknown:0,positive:0,negative:0,flat:0,sum:0};
   g.samples++;
   if(row.status==='observed-price-change'){
    g.observed++;g.sum+=row.changePct;g[row.changePct>0?'positive':row.changePct<0?'negative':'flat']++;
   }else if(row.status==='pending-close')g.pending++;else g.unknown++;
   groups.set(key,g);
  }
 }
 return {scope:'requested-code-day-original-first-discovery-rules',unattributedRoots,independentEvidenceCount:null,
  strategies:[...groups.values()].map(({sum,...g})=>({...g,averagePriceChangePct:g.observed?sum/g.observed:null,
   positiveRatePct:g.observed?100*g.positive/g.observed:null})).sort((a,b)=>a.id.localeCompare(b.id)||a.version.localeCompare(b.version)),
  realizedProfit:null,winRate:null,performanceCertified:false};
}
function projectRadarNextSession(records,{day,code,until,calendar,readEvents,reviewWindow}={}){
 const lifecycle=projectPublicLifecycle(records,{day,code,until,calendar});
 let events,attempted=false;
 const rows=lifecycle.roots.map(root=>{
  const due=root.nextSessionReview,blank={rootSignalId:root.rootSignalId,targetDay:due.targetDay,calendarHash:due.calendarHash,
   lastArchivedState:root.lastArchivedState,anchor:null,rules:null,status:'archive-incomplete',changePct:null,close:null,ohlc:null,sessionRange:null,binding:null,priceObservation:null};
  if(lifecycle.status!=='available'||!root.complete)return blank;
  const original=originalBinding(root,records,day,code);
  if(!original)return {...blank,status:'original-anchor-unknown'};
  const row={...blank,anchor:original.anchor,rules:original.rules,status:due.status};
  if(due.status!=='awaiting-root-bound-outcome')return row;
  if(!attempted){attempted=true;try{events=typeof readEvents==='function'?readEvents():null;}catch{events=null;}}
  return {...row,...priceWindow(original,due,events,until,reviewWindow)};
 });
 return {schemaVersion:1,scope:'editor-original-radar-next-session',day:lifecycle.day,code:lifecycle.code,asOf:until,
  status:lifecycle.status,rows,rootCount:lifecycle.rootCount,observedCount:rows.filter(r=>r.status==='observed-price-change').length,
  attribution:summarize(rows),basis:'first-discovery-to-next-session-close-gross-price-change',
  returnPct:null,netReturn:null,realizedProfit:null,verifiedLive:false,canTrade:false,rankingModified:false};
}
function readRadarRevisionRecords(root,day,code,scopeBudget){
 return require('./production-signal-journal').readRadarHistory(root,day,code,scopeBudget).map(record=>{
  const s=stateOf(record);
  return {...record,evidence:{...record.evidence,inputs:{metrics:{opportunityRadar:{...s,eventTypes:s.history?.at(-1)?.eventTypes}}}}};
 });
}
function readRadarNextSessionReview({root,workspaceRoot,day,code,now=Date.now(),calendarFile}={}){
 const {isAShareCalendarDate}=require('./a-share-calendar'),{readResearchCalendar,symbolExchange}=require('./research-calendar-source');
 if(!codeOk(code)||!isAShareCalendarDate(day)||!time(now)||now>Date.now()||day>dayOf(now)||!symbolExchange(code))
  throw Error('原雷达复盘范围无效');
 const records=readRadarRevisionRecords(root,day,code);
 const calendar=readResearchCalendar({asOf:now,symbol:code,calendarFile});
 return projectRadarNextSession(records,{day,code,until:now,calendar,
  readEvents:()=>require('./research-workspace-store').readEvents(workspaceRoot,{asOf:now}),
  reviewWindow:require('./daily-pick-review').reviewOriginalPriceWindow});
}
module.exports={freezeReviewAnchor,projectRadarNextSession,readRadarNextSessionReview,readRadarRevisionRecords};
