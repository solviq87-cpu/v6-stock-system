'use strict';
// Read the original public radar cohort at one fixed as-of time. No new
// signal ledger, selection, weighting, prediction, collection or trade.
const {aShareCalendarDate:dayOf,isAShareCalendarDate:dayOK,MAX_MARKET_INSTANT}=require('./a-share-calendar');
// Support real retained multi-day scopes without multiplying the old per-cell
// I/O ceiling by the larger cell count. Both shared journal budgets are hard.
const MAX_DAYS=31,MAX_CELLS=512,MAX_ROOTS=1024,MAX_GROUPS=512,DAY=86400000;
const MAX_JOURNAL_BYTES=32*1024*1024,MAX_JOURNAL_RECORDS=8192;
const time=v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_MARKET_INSTANT;
const codeOK=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const label=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160;
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const epoch=d=>Date.parse(d+'T00:00:00Z');
const date=t=>new Date(t).toISOString().slice(0,10);
const statuses=new Set(['pending-close','calendar-unknown','archive-incomplete','original-anchor-unknown','awaiting-root-bound-outcome','outcome-archive-unavailable','missing-bar','awaiting-review','invalid-bar','conflict','suspended-or-no-volume','basis-unknown','volume-unknown','corporate-action-present','corporate-action-unknown','invalid-return','invalid-outcome','observed-price-change']);
const policy=()=>({minObservedPerWindow:8,minObservedDaysPerWindow:3,minObservedCoverage:0.8,scope:'descriptive-review-heuristic-v1',calibrated:false});
function validScope({fromDay,day,code=null,now}={}){
 return time(now)&&dayOK(fromDay)&&dayOK(day)&&fromDay<=day&&day<=dayOf(now)&&(epoch(day)-epoch(fromDay))/DAY<MAX_DAYS&&(code===null||codeOK(code));
}
function makeBase({fromDay,day,code=null,now}){
 return {schemaVersion:1,scope:'editor-public-radar-strategy-cohort-v1',fromDay,day,code,asOf:now,
  basis:'first-discovery-to-next-session-close-gross-price-change',splitDay:date(epoch(fromDay)+Math.floor((epoch(day)-epoch(fromDay))/DAY/2)*DAY),
  limits:{calendarDays:MAX_DAYS,securityDayCells:MAX_CELLS,roots:MAX_ROOTS,ruleVersions:MAX_GROUPS,journalBytes:MAX_JOURNAL_BYTES,journalRecords:MAX_JOURNAL_RECORDS},
  status:'archive-unavailable',retainedCells:null,readCells:null,unavailableCells:null,scopeComplete:false,counts:null,strategies:[],daily:null,
  assessmentPolicy:policy(),fullMarketCertified:false,historyCompletenessCertified:false,performanceCertified:false,independentEvidenceCount:null,
  probability:null,winRate:null,realizedProfit:null,rankingModified:false,canTrade:false};
}
function normalizeRules(raw){
 if(raw===null)return null;
 if(!Array.isArray(raw)||raw.length>24)return false;
 const ids=new Map();
 for(const r of raw){
  if(!label(r?.id)||!label(r.version)||ids.has(r.id)&&ids.get(r.id)!==r.version)return false;
  ids.set(r.id,r.version);
 }
 return [...ids].map(([id,version])=>({id,version}));
}
function validateRow(x,d,c,now){
 if(!hash(x?.rootSignalId)||!statuses.has(x.status)||x.targetDay!==null&&(!dayOK(x.targetDay)||x.targetDay<=d))return null;
 const a=x.anchor,rules=normalizeRules(x.rules);
 if(rules===false)return null;
 if(a!==null&&(a?.rootSignalId!==x.rootSignalId||a.code!==c||a.day!==d||a.priceBasis!=='unadjusted'||!positive(a.price)||!label(a.source)))return null;
 if(rules?.length&&a===null)return null;
 if(x.status==='observed-price-change'){
  const b=x.binding;
  if(!a||!dayOK(x.targetDay)||!positive(x.close)||!finite(x.changePct)||!finite((x.close/a.price-1)*100)||Math.abs((x.close/a.price-1)*100-x.changePct)>1e-8||
   !time(x.receivedAt)||x.receivedAt<Date.parse(x.targetDay+'T15:10:00+08:00')||x.receivedAt>now||
   b?.rootSignalId!==x.rootSignalId||!['anchorArchiveId','targetBarArchiveHash','observationHash','calendarHash'].every(k=>hash(b[k]))||b.calendarHash!==x.calendarHash)return null;
 }else{
  if(x.changePct!==null||x.close!==null||x.binding!==null)return null;
  if(x.status==='pending-close'&&(!dayOK(x.targetDay)||now>=Date.parse(x.targetDay+'T15:10:00+08:00')))return null;
 }
 return {id:x.rootSignalId,day:d,code:c,rules:rules||[],provider:a?.source??null,status:x.status,changePct:x.changePct};
}
function newStats(){return {samples:0,observed:0,pending:0,unknown:0,positive:0,negative:0,flat:0,mean:0,observedDays:new Set(),unknownByReason:{}};}
function add(s,row){
 s.samples++;
 if(row.status==='observed-price-change'){
  s.observed++;s.observedDays.add(row.day);
  s.mean+=(row.changePct-s.mean)/s.observed;
  s[row.changePct>0?'positive':row.changePct<0?'negative':'flat']++;
 }else if(row.status==='pending-close')s.pending++;
 else{
  s.unknown++;
  s.unknownByReason[row.status]=(s.unknownByReason[row.status]||0)+1;
 }
}
function finish(s){
 const {mean,observedDays,...counts}=s;
 return {...counts,observedDays:observedDays.size,coverage:s.samples?s.observed/s.samples:null,averagePriceChangePct:s.observed&&finite(mean)?mean:null,positiveRatePct:s.observed?100*s.positive/s.observed:null};
}
function assessment(early,late,complete){
 const nulls={averageDeltaPct:null,positiveRateDeltaPoints:null,decayCertified:false};
 if(!complete)return {status:'cohort-incomplete',...nulls};
 const ok=x=>x.observed>=8&&x.observedDays>=3&&x.coverage>=.8&&finite(x.averagePriceChangePct)&&finite(x.positiveRatePct);
 if(!ok(early)||!ok(late))return {status:'insufficient-coverage',...nulls};
 const mean=late.averagePriceChangePct-early.averagePriceChangePct,rate=late.positiveRatePct-early.positiveRatePct;
 if(!finite(mean)||!finite(rate))return {status:'insufficient-coverage',...nulls};
 return {status:mean<0&&rate<0?'descriptive-decline':mean>0&&rate>0?'descriptive-improvement':'descriptive-mixed-or-flat',
  averageDeltaPct:mean,positiveRateDeltaPoints:rate,decayCertified:false};
}
function projectRadarStrategyCohort({fromDay,day,code=null,now,listCells,review}={}){
 if(!validScope({fromDay,day,code,now}))throw Error('雷达跨日研究范围无效');
 const base=makeBase({fromDay,day,code,now});
 if(typeof listCells!=='function'||typeof review!=='function')return base;
 let cells;try{cells=listCells();}catch{return base;}
 if(!Array.isArray(cells))return base;
 if(cells.length>MAX_CELLS)return {...base,status:'range-too-broad',retainedCells:cells.length};
 const cellKeys=new Set();
 for(const c of cells){
  if(!dayOK(c?.day)||c.day<fromDay||c.day>day||!codeOK(c.code)||code!==null&&c.code!==code)return base;
  const key=c.day+'/'+c.code;if(cellKeys.has(key))return base;cellKeys.add(key);
 }
 let readCells=0,unavailableCells=0,allRows=[];
 const daily=new Map();
 for(const c of cells){
  if(!daily.has(c.day))daily.set(c.day,{retainedCells:0,readCells:0,unavailableCells:0,discardedDuplicateOccurrences:0,unattributedRoots:0,stats:newStats()});
  daily.get(c.day).retainedCells++;
 }
 for(const c of cells){
  let r;try{r=review(c.day,c.code);}catch(e){
   if(e?.code==='SIGNAL_SCOPE_BUDGET')return {...base,status:'range-too-broad',retainedCells:cells.length};
   r=null;
  }
  if(r?.scope!=='editor-original-radar-next-session'||r.day!==c.day||r.code!==c.code||r.asOf!==now||r.canTrade!==false||
   !['available','no-public-records'].includes(r.status)||!count(r.rootCount)||!Array.isArray(r.rows)||r.rows.length!==r.rootCount||
   r.status==='no-public-records'&&r.rootCount!==0||!count(r.observedCount)){unavailableCells++;daily.get(c.day).unavailableCells++;continue;}
  if(r.rows.length+allRows.length>MAX_ROOTS)return {...base,status:'range-too-broad',retainedCells:cells.length};
  const rows=r.rows.map(x=>validateRow(x,c.day,c.code,now));
  if(rows.some(x=>!x)||rows.filter(x=>x.status==='observed-price-change').length!==r.observedCount){unavailableCells++;daily.get(c.day).unavailableCells++;continue;}
  readCells++;daily.get(c.day).readCells++;allRows.push(...rows);
 }
 const duplicates=new Map();
 for(const r of allRows)duplicates.set(r.id,(duplicates.get(r.id)||0)+1);
 const ambiguousRoots=[...duplicates.values()].filter(n=>n>1).length;
 const roots=allRows.filter(r=>duplicates.get(r.id)===1);
 for(const row of allRows)if(duplicates.get(row.id)>1)daily.get(row.day).discardedDuplicateOccurrences++;
 const total=newStats(),groups=new Map();let unattributedRoots=0;
 for(const row of roots){
  add(total,row);
  const d=daily.get(row.day);add(d.stats,row);
  if(!row.rules.length){unattributedRoots++;d.unattributedRoots++;}
  for(const rule of row.rules){
   const key=JSON.stringify([rule.id,rule.version]);
   if(!groups.has(key)){
    if(groups.size>=MAX_GROUPS)return {...base,status:'range-too-broad',retainedCells:cells.length};
    groups.set(key,{...rule,total:newStats(),early:newStats(),late:newStats(),providers:new Map()});
   }
   const g=groups.get(key),early=row.day<=base.splitDay;add(g.total,row);add(early?g.early:g.late,row);
   // Equal raw-price conventions do not prove equal provider histories.
   // Preserve the overall descriptive totals but assess time changes within
   // one declared source rather than treating a provider mix as decay.
   if(!g.providers.has(row.provider))g.providers.set(row.provider,{total:newStats(),early:newStats(),late:newStats()});
   const pg=g.providers.get(row.provider);add(pg.total,row);add(early?pg.early:pg.late,row);
  }
 }
 const complete=unavailableCells===0&&ambiguousRoots===0;
 const attributionComplete=complete&&unattributedRoots===0;
 const strategies=[...groups.values()].map(g=>{
  const totals=finish(g.total),early=finish(g.early),late=finish(g.late);
  const providers=[...g.providers.entries()].map(([provider,p])=>{const pe=finish(p.early),pl=finish(p.late);
   return {provider,...finish(p.total),early:pe,late:pl,assessment:assessment(pe,pl,attributionComplete)};
  }).sort((a,b)=>a.provider.localeCompare(b.provider));
  const mixed=providers.length>1,combined=assessment(early,late,attributionComplete);
  return {id:g.id,version:g.version,...totals,early,late,providerScope:mixed?'mixed-original-providers':'single-original-provider',providers,
   assessment:!attributionComplete||!mixed?combined:{status:'mixed-provider-cohort',averageDeltaPct:null,positiveRateDeltaPoints:null,decayCertified:false}};
 }).sort((a,b)=>a.id.localeCompare(b.id)||a.version.localeCompare(b.version));
 return {...base,status:complete?(roots.length?'available':'no-public-records'):'partial',
  retainedCells:cells.length,readCells,unavailableCells,scopeComplete:complete,
  counts:{...finish(total),ambiguousRoots,unattributedRoots,discardedDuplicateOccurrences:allRows.length-roots.length},strategies,
  daily:[...daily.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([day,{stats,...cells}])=>({day,...cells,...finish(stats)}))};
}
function readRadarStrategyCohort({root,workspaceRoot,calendarFile,fromDay,day,code=null,now=Date.now()}={}){
 const fs=require('node:fs'),path=require('node:path');
 const {privateRoot,readEvents}=require('./research-workspace-store');
 const {readResearchCalendar,symbolExchange}=require('./research-calendar-source');
 const {readRadarRevisionRecords,projectRadarNextSession}=require('./radar-next-session-review');
 const {reviewOriginalPriceWindow}=require('./daily-pick-review');
 if(!validScope({fromDay,day,code,now})||now>Date.now()||code!==null&&!symbolExchange(code))throw Error('雷达跨日研究范围无效');
 let rootDir;const calendars=new Map(),scopeBudget={remainingBytes:MAX_JOURNAL_BYTES,remainingRecords:MAX_JOURNAL_RECORDS};let attempted=false,events=null;
 function originalEvents(symbol){
  if(!attempted){attempted=true;const rows=readEvents(workspaceRoot,{asOf:now});
   if(Array.isArray(rows)){events=new Map();for(const e of rows){if(e.kind!=='analysis'||!codeOK(e.data?.symbol))continue;
    const list=events.get(e.data.symbol)||[];list.push(e);events.set(e.data.symbol,list);}}
  }
  if(!events)throw Error('original outcome archive unavailable');
  return events.get(symbol)||[];
 }
 function listCells(){
  rootDir=privateRoot(root);if(!fs.existsSync(rootDir))throw Error('no archive');
  const cells=[];
  for(let t=epoch(fromDay);t<=epoch(day);t+=DAY){
   const d=date(t),dir=privateRoot(path.join(rootDir,d));if(!fs.existsSync(dir))continue;
   let names;
   if(code!==null){const child=privateRoot(path.join(dir,code));names=fs.existsSync(child)?[code]:[];}
   else{
    const entries=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>codeOK(e.name));
    if(entries.length>6000||entries.some(e=>!e.isDirectory()||e.isSymbolicLink()))throw Error('original radar directory unavailable');
    names=entries.map(e=>e.name).sort();
   }
   for(const c of names)cells.push({day:d,code:c});
   if(cells.length>MAX_CELLS)break; // lower bound only; never return partial performance as whole range
  }
  return cells;
 }
 return projectRadarStrategyCohort({fromDay,day,code,now,listCells,review:(d,c)=>{
  const exchange=symbolExchange(c);if(!exchange)return null;
  if(!calendars.has(exchange))calendars.set(exchange,readResearchCalendar({asOf:now,symbol:c,calendarFile}));
  return projectRadarNextSession(readRadarRevisionRecords(rootDir,d,c,scopeBudget),{day:d,code:c,until:now,calendar:calendars.get(exchange),
   readEvents:()=>originalEvents(c),reviewWindow:reviewOriginalPriceWindow});
 }});
}
module.exports={validScope,projectRadarStrategyCohort,readRadarStrategyCohort};
