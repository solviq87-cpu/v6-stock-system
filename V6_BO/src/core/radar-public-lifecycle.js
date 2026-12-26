'use strict';
const {isPublicDiscovery}=require('./intraday-discoveries');
// Original public archive revision review. No calendar inference from weekdays,
// new signal, outcome write, trade, or joining unrelated daily-pick records.
const instant=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(Date.parse(v+'T00:00:00Z')).toISOString().slice(0,10)===v;
const chinaDay=v=>instant(v)?new Date(v+28800000).toISOString().slice(0,10):null;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const name=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160;
const states=new Set(['observed','waiting','unknown','invalid','conflict']);
const eventKinds=new Set(['near','confirmed','strengthened','weakened','risk','invalidated']);
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
function reviewDue(day,until,calendar){
 const base={horizon:1,targetDay:null,calendarHash:null,status:'calendar-unknown',returnPct:null,win:null,
  basis:'original-public-intraday-root',linkedOutcomeId:null,canTrade:false};
 const dates=calendar?.tradeDates;
 if(calendar?.status!=='available'||!hash(calendar.metadata?.sha256)||!Array.isArray(dates)||dates.length>1000||
    !dates.every((d,i)=>date(d)&&(!i||d>dates[i-1])))return base;
 const i=dates.indexOf(day),target=i>=0?dates[i+1]:null;
 if(!target)return base;
 const closeAt=Date.parse(target+'T15:10:00+08:00');
 return {...base,targetDay:target,calendarHash:calendar.metadata.sha256,
  status:until<closeAt?'pending-close':'awaiting-root-bound-outcome'};
}
function projectPublicLifecycle(records,{day,code,until,calendar}={}){
 const base={schemaVersion:1,scope:'original-public-radar-revisions',day:date(day)?day:null,code:/^\d{6}$/.test(code||'')?code:null,
  status:'unavailable',roots:[],rootCount:null,reviewCoverage:null,verifiedLive:false,canTrade:false};
 if(!base.day||!base.code||!instant(until)||day>chinaDay(until)||!Array.isArray(records)||records.length>2000)return base;
 const byRoot=new Map(),issues=new Set(),ids=new Set();
 for(const record of records){
  const e=record?.evidence,s=e?.inputs?.metrics?.opportunityRadar;
  if(!isPublicDiscovery(s))continue;
  const times=[record.recordedAt,e.capturedAt,s.observedAt];
  if(times.some(t=>!instant(t))){issues.add('invalid-clock');continue;}
  const knownAt=Math.max(...times);
  if(knownAt>until)continue;
  if(s.code!==code||chinaDay(s.observedAt)!==day||!hash(s.rootSignalId)||!hash(e.signalId)||
     !Number.isSafeInteger(s.revision)||s.revision<1||!states.has(s.kind)){issues.add('invalid-record-identity');continue;}
  if(ids.has(e.signalId)){issues.add('duplicate-archive-id');continue;}
  ids.add(e.signalId);
  const group=byRoot.get(s.rootSignalId)||[];group.push({state:s,signalId:e.signalId,knownAt});byRoot.set(s.rootSignalId,group);
 }
 const roots=[];
 for(const [rootSignalId,rows]of byRoot){
  rows.sort((a,b)=>a.state.revision-b.state.revision||a.knownAt-b.knownAt);
  const first=rows[0].state,last=rows.at(-1),seen=new Set(),problems=new Set();
  const anchor=s=>[s.firstDiscoveredAt,s.firstQuoteAt,s.firstPrice,s.firstSource];
  const identity=JSON.stringify(anchor(first));
  const anchorValid=instant(first.firstDiscoveredAt)&&instant(first.firstQuoteAt)&&first.firstQuoteAt<=first.firstDiscoveredAt&&
   first.firstDiscoveredAt<=first.observedAt&&chinaDay(first.firstDiscoveredAt)===day&&chinaDay(first.firstQuoteAt)===day&&
   positive(first.firstPrice)&&name(first.firstSource);
  if(!anchorValid)problems.add('invalid-first-discovery');
  let previous=null;
  const transitions={discovery:0,near:0,confirmed:0,strengthened:0,weakened:0,risk:0,invalidated:0};
  const timeline=[];
  for(const row of rows){
   const s=row.state;
   if(seen.has(s.revision))problems.add('duplicate-revision');seen.add(s.revision);
   if(JSON.stringify(anchor(s))!==identity)problems.add('first-discovery-changed');
   if(previous&&(row.knownAt<previous.knownAt||s.observedAt<previous.state.observedAt))problems.add('revision-clock-reversed');
   if(s.revision!==(previous?.state.revision??0)+1)problems.add('revision-gap');
   const events=new Set(s.revision===1?['discovery']:[]);
   if(!Array.isArray(s.eventTypes)||s.eventTypes.some(t=>!eventKinds.has(t)))problems.add('event-types-unknown');
   else for(const t of s.eventTypes)events.add(t);
   for(const t of events)transitions[t]++;
   timeline.push({revision:s.revision,knownAt:row.knownAt,observedAt:s.observedAt,archiveId:row.signalId,
    state:s.kind,eventTypes:[...events]});
   previous=row;
  }
  const complete=problems.size===0,review=complete?reviewDue(day,until,calendar):{...reviewDue(day,until,null),status:'archive-incomplete'};
  roots.push({rootSignalId,complete,issues:[...problems].sort(),firstDiscovery:complete?{at:first.firstDiscoveredAt,
   quoteAt:first.firstQuoteAt,price:first.firstPrice,source:first.firstSource}:null,
   lastArchivedState:complete?last.state.kind:null,lastRevision:complete?last.state.revision:null,
   lastKnownAt:last.knownAt,transitionCounts:complete?transitions:null,timeline:complete?timeline:[],
   nextSessionReview:review,liveStateCertified:false});
 }
 roots.sort((a,b)=>a.rootSignalId.localeCompare(b.rootSignalId));
 const incomplete=issues.size>0||roots.some(r=>!r.complete);
 return {...base,status:incomplete?'partial':roots.length?'available':'no-public-records',roots,rootCount:roots.length,
  issues:[...issues].sort(),reviewCoverage:{roots:roots.length,pending:roots.filter(r=>r.nextSessionReview.status==='pending-close').length,
   awaitingBoundOutcome:roots.filter(r=>r.nextSessionReview.status==='awaiting-root-bound-outcome').length,
   unknown:roots.filter(r=>!['pending-close','awaiting-root-bound-outcome'].includes(r.nextSessionReview.status)).length,
   observedReturns:0,averageReturnPct:null,winRate:null}};
}
module.exports={projectPublicLifecycle};
