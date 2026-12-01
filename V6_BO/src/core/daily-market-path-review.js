'use strict';
// Research projection of original archived daily bars, not a second archive,
// price feed, execution model or strategy promotion path.
const {createHash}=require('node:crypto');
const {createTradingCalendar}=require('./trading-calendar');
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const symbol=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
const sourceOK=x=>typeof x==='string'&&x.trim().length>0&&x.length<=160&&!/(?:^|[-_:/\.\s])(?:test|mock|fixture|synthetic|simulated|demo)(?:$|[-_:/\.\s])/i.test(x);
const bad=x=>!x||['synthetic','simulated','fixture','mock','testSample','sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','expired'].some(k=>x[k]===true)||['conflict','retracted','withdrawn','revoked','expired','invalid'].some(s=>[x.status,x.evidenceStatus,x.quoteStatus].includes(s))||['test','demo','synthetic','fixture','mock','simulated'].includes(x.sampleSet);
const close=d=>Date.parse(d+'T15:00:00+08:00');
const decision=d=>close(d)+600000;
const open=d=>Date.parse(d+'T09:30:00+08:00');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const mean=xs=>xs.length?xs.reduce((s,x)=>s+x/xs.length,0):null;
const round=x=>finite(x)?+x.toFixed(8):null;
const ret=(a,b)=>{if(!positive(a)||!positive(b))return null;const r=100*(b/a-1);return finite(r)?r:null;};
const flags={researchOnly:true,canTrade:false,canNotify:false,canApprove:false,autoPromotion:false,productionWeightsChanged:false,causalInferenceVerified:false,independentValueVerified:false};
const horizons=[1,5,20,60],patterns=['gap-up-intraday-down','gap-down-intraday-up','gap-up-intraday-up','gap-down-intraday-down','flat-or-mixed'];
const exchange=s=>/^(4|8|92)/.test(s)?'BSE':/^[569]/.test(s)?'SSE':/^[023]/.test(s)?'SZSE':null;
function available(b){
 if(!time(b?.knownAt))return null;
 let known=b.knownAt;
 for(const k of ['receivedAt','recordedAt'])if(Object.hasOwn(b,k)){
  if(!time(b[k])||b[k]<known)return null;known=b[k];
 }
 return known;
}
const evidenceAt=b=>Math.max(available(b)??0,time(b?.corporateActionKnownAt)?b.corporateActionKnownAt:0);
function validBar(b,{date,provider,code,cutoff,strictBefore=false,kind='stock'}){
 const at=available(b);
 if(bad(b)||b.date!==date||b.source!==provider||!time(at)||b.knownAt<close(date)||at>cutoff||strictBefore&&at===cutoff||b.suspended===true||b.tradable===false||b.tradingStatus==='停牌'||!positive(b.open)||!positive(b.close))return false;
 if(kind==='index'&&(!time(b.receivedAt)||b.receivedAt<b.knownAt))return false;
 if(kind==='stock'){
  const corporateAt=b.corporateActionKnownAt===undefined?b.knownAt:b.corporateActionKnownAt;
  if(b.code!==code||b.role!==undefined&&b.role!=='stock'||b.period!==undefined&&!['日K','1d'].includes(b.period)||b.priceBasis!=='unadjusted'||b.corporateAction!==false||!time(corporateAt)||corporateAt>cutoff||strictBefore&&corporateAt===cutoff)return false;
  if(b.volume!==undefined&&(!finite(b.volume)||b.volume<=0))return false;
 }
 if(b.high!==undefined||b.low!==undefined){if(!positive(b.high)||!positive(b.low)||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close))return false;}
 return true;
}
function classifyPair(a,b){
 const gap=ret(a.close,b.open),intraday=ret(b.open,b.close),daily=ret(a.close,b.close);
 if([gap,intraday,daily].some(x=>x===null))return null;
 const pattern=gap>0&&intraday<0?patterns[0]:gap<0&&intraday>0?patterns[1]:gap>0&&intraday>0?patterns[2]:gap<0&&intraday<0?patterns[3]:patterns[4];
 const range=positive(b.high)&&positive(b.low)&&b.high>=b.low?b.high-b.low:null;
 return {previousDate:a.date,date:b.date,previousClose:a.close,open:b.open,close:b.close,overnightGapPct:round(gap),intradayReturnPct:round(intraday),closeToClosePct:round(daily),pattern,
  amplitudePct:range===null?null:round(100*range/a.close),closeLocation:range>0?round((b.close-b.low)/range):null,flatObservedRange:range===null?null:range===0,
  highLowOrderingKnown:false,executionPriceVerified:false,executableExitPrice:null,knownAt:Math.max(evidenceAt(a),evidenceAt(b)),...flags};
}
function dailyPathFromReader({dates,readBar,source,code=null,kind='stock',cutoff,calendarKnownAt,calendarHash,strictBefore=false}={}){
 const result={mode:'same-source-completed-daily-path-v1',status:'unknown',reason:null,asOf:time(cutoff)?cutoff:null,source:source??null,symbol:code,calendarHash:null,latestDate:null,path:null,horizons:horizons.map(sessions=>({sessions,status:'unknown',returnPct:null})),directionalTransition:null,volatilityTransition:null,trendRelation:'unknown',referenceHash:null,missing:[],...flags};
 if(!time(cutoff)||!time(calendarKnownAt)||calendarKnownAt>cutoff||strictBefore&&calendarKnownAt===cutoff||!seal(calendarHash)||!sourceOK(source)||!['stock','index'].includes(kind)||kind==='stock'&&!symbol(code)||typeof readBar!=='function'||!Array.isArray(dates)||dates.length>10000||!Array.from(dates).every((d,i)=>day(d)&&(!i||d>dates[i-1])))return {...result,reason:'original-calendar-source-or-cutoff-unavailable'};
 const selected=dates.filter(d=>strictBefore?close(d)<cutoff:close(d)<=cutoff).slice(-61);
 if(!selected.length)return {...result,reason:'no-completed-session'};
 result.calendarHash=calendarHash;result.latestDate=selected.at(-1);
 const rows=selected.map(date=>{const b=readBar(date,cutoff);return validBar(b,{date,provider:source,code,kind,cutoff,strictBefore})?b:null;});
 const series=n=>{if(rows.length<n+1)return null;const rr=rows.slice(-n-1);return rr.every(Boolean)?rr:null;};
 const last=series(1);if(last)result.path=classifyPair(...last);
 result.horizons=horizons.map(sessions=>{const rr=series(sessions),r=rr?ret(rr[0].close,rr.at(-1).close):null;return {sessions,status:r===null?'unknown':'observed-unverified',from:rr?.[0].date??null,to:rr?.at(-1).date??null,returnPct:round(r)};});
 result.missing=selected.filter((_,i)=>!rows[i]);
 const m=new Map(horizons.map(n=>{const r=series(n);return [n,r?ret(r[0].close,r.at(-1).close):null];})),sign5=Math.sign(m.get(5)),sign20=Math.sign(m.get(20));
 if(m.get(5)!==null&&m.get(20)!==null)result.trendRelation=sign5>0&&sign20>0?'short-medium-upward':sign5<0&&sign20<0?'short-medium-downward':sign5>0&&sign20<0?'short-repair-medium-downward':sign5<0&&sign20>0?'short-weak-medium-upward':'flat-or-mixed';
 const ten=series(10);
 if(ten){const a=ret(ten[0].close,ten[5].close),b=ret(ten[5].close,ten[10].close);if(a!==null&&b!==null){const state=a>0&&b>0?'upward-continuation':a<0&&b<0?'downward-continuation':a>0&&b<0?'upward-to-downward':a<0&&b>0?'downward-to-upward':'flat-or-mixed';result.directionalTransition={state,previousFiveSessionReturnPct:round(a),currentFiveSessionReturnPct:round(b),definition:'two adjacent five-session close-to-close windows; descriptive, not a reversal prediction'};}}
 const vol=series(25);
 if(vol){const returns=vol.slice(1).map((b,i)=>ret(vol[i].close,b.close));if(returns.every(finite)){const sd=x=>{const m=mean(x);return Math.sqrt(mean(x.map(y=>(y-m)**2)));};const previous=sd(returns.slice(0,20)),current=sd(returns.slice(20)),ratio=previous>0?current/previous:null;if([previous,current].every(finite))result.volatilityTransition={prior20DailyStdPct:round(previous),recent5DailyStdPct:round(current),ratio:round(ratio),pattern:ratio===null?'zero-reference-volatility':ratio>=2?'volatility-expansion-observation':ratio<=.5?'volatility-contraction-observation':'no-fixed-ratio-observation',changePointCertified:false,thresholdBasis:'fixed exploratory 2x / 0.5x; not fitted or calibrated'};}}
 if(result.path||result.horizons.some(h=>h.returnPct!==null)){result.status='descriptive-unverified';result.referenceHash=digest([source,code,calendarHash,cutoff,selected.map((d,i)=>[d,rows[i]?{open:rows[i].open,high:rows[i].high??null,low:rows[i].low??null,close:rows[i].close,knownAt:rows[i].knownAt,availableAt:available(rows[i]),corporateActionKnownAt:rows[i].corporateActionKnownAt??null}:null])]);}else result.reason='required-original-bars-unavailable';
 return result;
}
function calendarEvidence(c,asOf){
 try{
  if(c?.status!=='available'||!sourceOK(c.metadata?.source)||!seal(c.metadata.sha256)||!Array.isArray(c.metadata.supportedExchanges)||!Array.isArray(c.tradeDates)||c.tradeDates.length>10000)return null;
  const known=Date.parse(c.metadata.knowledgeAvailableAt??'');if(!time(known)||known>asOf||typeof c.metadata.knowledgeAvailableAt!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(c.metadata.knowledgeAvailableAt))return null;
  createTradingCalendar(c.calendar);
  const days=c.calendar.sessions.filter(r=>r.open).map(r=>r.date).sort();
  if(c.calendar.source!==c.metadata.source||JSON.stringify(days)!==JSON.stringify(c.tradeDates))return null;
  return {days,known,hash:c.metadata.sha256,exchanges:c.metadata.supportedExchanges};
 }catch{return null;}
}
// Original archive revisions are selected at the requested cutoff, not the
// latest current version. Same-time conflicts and visible tombstones fail closed.
function indexArchive(archive,asOf){
 if(bad(archive)||archive.scope==='demo'||!Array.isArray(archive.bars)||archive.bars.length>100000)return null;
 const groups=new Map();let invalidIdentity=0,future=0;
 for(const b of archive.bars){
  if(b?.role!=='stock'||!symbol(b.code)||!sourceOK(b.source)||!day(b.date)||!['1d','日K'].includes(b.period)){invalidIdentity++;continue;}
  const at=available(b);if(at!==null&&at>asOf){future++;continue;}
  const key=b.code+'|'+b.source;
  if(!groups.has(key))groups.set(key,{code:b.code,source:b.source,byDate:new Map()});
  const g=groups.get(key),arr=g.byDate.get(b.date)||[];
  // Excessive revisions are unavailable instead of truncating to a favorable copy.
  if(arr.length<33)arr.push({at,bar:b});g.byDate.set(b.date,arr);
 }
 return {groups,invalidIdentity,future};
}
function atCutoff(g,date,cutoff){
 const arr=g.byDate.get(date)||[];
 if(arr.length>32||arr.some(x=>x.at===null))return null;
 const visible=arr.filter(x=>x.at<=cutoff);if(!visible.length)return null;
 const latest=Math.max(...visible.map(x=>x.at)),same=visible.filter(x=>x.at===latest);
 // Compare full consumed record, including correction/withdrawal flags.
 const canonical=b=>JSON.stringify(Object.fromEntries(Object.keys(b).sort().map(k=>[k,b[k]])));
 if(same.some(x=>canonical(x.bar)!==canonical(same[0].bar)))return null;
 return same[0].bar;
}
function historicalContrast(g,cal,asOf){
 // A fixed stride reserves non-overlapping one-session targets. Keep all
 // missing attempts, and evaluate all predeclared patterns, never just winners.
 const ds=cal.days.filter(d=>close(d)<=asOf).slice(-181),attempts=[];
 for(let i=1;i<ds.length-1;i+=2){
  const date=ds[i],cut=decision(date),targetDate=ds[i+1],targetOpen=open(targetDate),labelCutoff=Math.min(asOf,decision(targetDate));
  const reject=reason=>attempts.push({date,targetDate,status:'unknown',reason});
  if(cal.known>cut||cut>=targetOpen||cut>asOf||decision(targetDate)>asOf){reject('calendar-or-decision-cutoff-unavailable');continue;}
  const prior=atCutoff(g,ds[i-1],cut),current=atCutoff(g,date,cut);
  if(!validBar(prior,{date:ds[i-1],provider:g.source,code:g.code,cutoff:cut})||!validBar(current,{date,provider:g.source,code:g.code,cutoff:cut})){reject('signal-bars-not-known-at-frozen-cutoff');continue;}
  const path=classifyPair(prior,current),target=atCutoff(g,targetDate,labelCutoff);
  if(!path||!validBar(target,{date:targetDate,provider:g.source,code:g.code,cutoff:labelCutoff})||evidenceAt(target)<=cut){reject('forward-target-not-mature-at-fixed-label-cutoff');continue;}
  const value=ret(current.close,target.close);if(value===null){reject('invalid-forward-return');continue;}
  attempts.push({date,targetDate,status:'observed-unverified',pattern:path.pattern,signalKnownAt:path.knownAt,signalCutoff:cut,labelKnownAt:evidenceAt(target),nextCloseReturnPct:value});
 }
 const mid=Math.floor(attempts.length/2),folds=[attempts.slice(0,mid),attempts.slice(mid)].map((rows,i)=>{
  const valid=rows.filter(r=>r.status==='observed-unverified');
  return {name:i?'later-fixed-half':'earlier-fixed-half',attempted:rows.length,observed:valid.length,missing:rows.length-valid.length,coverage:rows.length?valid.length/rows.length:null,patterns:patterns.map(pattern=>{const same=valid.filter(r=>r.pattern===pattern),other=valid.filter(r=>r.pattern!==pattern),enough=rows.length>0&&valid.length/rows.length>=.8&&same.length>=10&&other.length>=10;return {pattern,matched:same.length,controls:other.length,matchedMeanPct:enough?round(mean(same.map(r=>r.nextCloseReturnPct))):null,controlMeanPct:enough?round(mean(other.map(r=>r.nextCloseReturnPct))):null,deltaPct:enough?round(mean(same.map(r=>r.nextCloseReturnPct))-mean(other.map(r=>r.nextCloseReturnPct))):null,negativeAndZeroOutcomes:same.filter(r=>r.nextCloseReturnPct<=0).length};})};
 });
 const comparablePatterns=patterns.filter(p=>folds.every(f=>f.patterns.some(r=>r.pattern===p&&r.deltaPct!==null)));
 const researchProposals=comparablePatterns.map(pattern=>{const f=folds.map(x=>x.patterns.find(p=>p.pattern===pattern)),sameDirection=Math.sign(f[0].deltaPct)===Math.sign(f[1].deltaPct);return {pattern,status:'unregistered-research-hypothesis',hypothesis:sameDirection?'repeatable-associated-price-path':'environment-dependent-or-noisy-association',supportAndCounterevidence:f.map((r,i)=>({fold:folds[i].name,matched:r.matched,controls:r.controls,deltaPct:r.deltaPct,negativeAndZeroOutcomes:r.negativeAndZeroOutcomes})),alternativeExplanations:['market-state-and-volatility-differences','issuer-events-and-unobserved-risk','sample-selection-or-source-changes'],validationRequired:['independent-future-samples','fixed-controls-and-multiple-testing-adjustment','real-cost-and-execution-evidence'],invalidation:'association disappears or reverses on independent matched samples',registered:false,approved:false,canTrade:false,canNotify:false};});
 return {mode:'fixed-stride-daily-pattern-controls-v1',status:comparablePatterns.length?'descriptive-chronological-comparison':'insufficient-comparable-history',attempts,folds,comparablePatterns,researchProposals,referenceHash:attempts.length?digest([g.code,g.source,cal.hash,attempts]):null,registered:false,multipleTestingControlled:false,netExecutionReturn:false,probability:null,...flags};
}
function reviewArchivedDailyPaths({archive,calendar,asOf}={}){
 const base={mode:'original-archive-daily-mechanisms-v1',status:'unknown',reason:null,asOf:time(asOf)?asOf:null,rows:[],sourceSeries:null,omittedSeries:null,calendarHash:null,archiveWrite:false,...flags};
 if(!time(asOf))return {...base,reason:'invalid-decision-clock'};
 const cal=calendarEvidence(calendar,asOf),indexed=indexArchive(archive,asOf);
 if(!cal||!indexed)return {...base,reason:'original-archive-or-calendar-unavailable'};
 const all=[...indexed.groups.values()].sort((a,b)=>a.code.localeCompare(b.code)||a.source.localeCompare(b.source));
 // Bounded read-only work. Never conceal series omitted by the resource cap.
 const rows=all.slice(0,20).map(g=>{
  if(!cal.exchanges.includes(exchange(g.code)))return {symbol:g.code,source:g.source,status:'unknown',reason:'exchange-calendar-unavailable',...flags};
  const path=dailyPathFromReader({dates:cal.days,readBar:(date,cutoff)=>atCutoff(g,date,cutoff),source:g.source,code:g.code,cutoff:asOf,calendarKnownAt:cal.known,calendarHash:cal.hash});
  return {symbol:g.code,source:g.source,status:path.status,path,contrast:historicalContrast(g,cal,asOf),...flags};
 });
 return {...base,status:rows.some(r=>r.status==='descriptive-unverified')?'descriptive-unverified':'unknown',calendarHash:cal.hash,sourceSeries:all.length,omittedSeries:Math.max(0,all.length-rows.length),invalidIdentityRows:indexed.invalidIdentity,futureRows:indexed.future,rows,reason:rows.length?null:'no-qualified-daily-series',note:'1/5/20/60 trading sessions are not native weekly/monthly bars; historical association and gross price labels are not executable returns or a certified leading signal'};
}
module.exports={dailyPathFromReader,reviewArchivedDailyPaths};
