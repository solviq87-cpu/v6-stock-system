'use strict';
// node clock.cjs /checkout /private/raw >clock.json. Only invokes pure methods.
process.env.TZ='Asia/Shanghai';
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const repo=path.resolve(process.argv[2]), raw=path.resolve(process.argv[3]);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const inputs={};
function read(p,root=repo){
 const file=fs.readFileSync(path.join(root,p));
 inputs[p]=hash(file);return file.toString()
}
const z='V6_BO/';
const code=read(z+'server.js');
const by=(begin,end)=>{
 const i=code.indexOf(begin),j=code.indexOf(end,i+begin.length);
 assert(i>=0&&j>i,begin+'..'+end);
 return code.slice(i,j)
};
const scripts=[by('const MARKET_HOLIDAYS =','// 存量迁移执行点'),by('function nextTradeDay(from)', 'function reviewDataDay()')+by('function reviewDataDay()', '\n}')+'\n}',by('const isTradingTime = () =>','const isDataWindow = () =>')+by('const isDataWindow = () =>','\n};')+'\n};'];
const timebox={console,process:{env:{}}},stamp=d=>Date.parse(d+'T12:00:00+08:00');
let fixed=Date.now();
class Clock extends Date{constructor(...args){super(...(args.length?args:[fixed]))}static now(){return fixed}}
timebox.Date=Clock;
const clock=vm.runInNewContext(scripts.join('\n')+'\n;({isTradeDay,nextTradeDay,prevTradeDay,reviewDataDay,isTradingTime,isContinuousTrading,isDataWindow})',timebox);
const ctl=[2026,2027].map(y=>JSON.parse(read(z+'config/research-calendar-'+y+'.json')));
const receipt={ids:['SYS01','SYS02','MD30','MD13','MD36','C12','MD06'],serverFragments:scripts.map(hash),calendar:{},base:[],instant:[],sourceComparisons:[],inputs};
for(const entry of ctl[1].sourceEvidence){
 const html=read(entry.key+'.html',raw),meta=JSON.parse(fs.readFileSync(path.join(raw,entry.key+'.html.meta')));
 assert.equal('sha256:'+hash(html),entry.rawHash);
 assert.equal(meta.url,entry.sourceUrl);
 const plain=html.replace(/<[^>]+>|\s|&nbsp;/g,'');
 for(const row of ctl[1].holidayRanges){
  for(const date of [row.from,row.to]){
   const [,month,day]=date.split('-').map(Number);
   assert(plain.includes(month+'月'+day+'日'),date)
  }
 }
 receipt.sourceComparisons.push({id:entry.documentId,url:meta.url,knownAt:meta.knownAt,sha:meta.sha256,covers:ctl[1].holidayRanges.length});
}
const annual=ctl.flatMap(x=>x.sessions);
const trading=annual.filter(x=>x.open).map(x=>x.date);
const {readResearchCalendar}=require(repo+'/V6_BO/src/core/research-calendar-source');
const first=Date.parse(ctl[1].firstObservedAt);
const known=readResearchCalendar({symbol:'000001',asOf:first+1});
const unknown=readResearchCalendar({symbol:'000001',asOf:first-1});
assert.deepEqual(known.tradeDates,trading);
assert.deepEqual(unknown.tradeDates,trading.filter(x=>x.startsWith('2026-')));
assert.deepEqual(readResearchCalendar({symbol:'600000',asOf:first+1}).tradeDates,trading);
receipt.before2027Known=unknown.tradeDates.length;receipt.after2027Known=known.tradeDates.length;
const clockCases=[554,555,565,569,570,589,600,689,690,691,779,780,896,897,899,900,901,940,941];
for(const y of [2026,2027]){
 const seen={open:0,closed:0,probes:0,next:0,prev:0,review:0,mayExamples:[]};
 for(const {date,open} of annual.filter(x=>x.date.startsWith(String(y)))){
  const noon=new Date(stamp(date));
  const expectedNext=trading.find(x=>x>date),expectedPrev=trading.findLast(x=>x<date);
  assert.equal(clock.isTradeDay(noon),open,date);
  seen[open?'open':'closed']++;
  if(expectedNext){assert.equal(clock.nextTradeDay(noon),expectedNext,date);seen.next++}
  if(expectedPrev){assert.equal(clock.prevTradeDay(noon),expectedPrev,date);seen.prev++}
  for(const minute of clockCases){
   fixed=stamp(date)+(minute-720)*60000;
   const cont=clock.isContinuousTrading(),broad=clock.isTradingTime(),capture=clock.isDataWindow();
   assert.equal(cont,open&&(minute>=570&&minute<690||minute>=780&&minute<897),date);
   assert.equal(broad,open&&(minute>=555&&minute<=690||minute>=780&&minute<=900),date);
   assert.equal(capture,open&&minute>=555&&minute<=940,date);
   if(expectedPrev){assert.equal(clock.reviewDataDay(),(open&&minute>=900?date:expectedPrev).replaceAll('-',''));seen.review++}
   if(date.match(/^2027-05-0[3456]$/)&&minute===600)seen.mayExamples.push({date,open,cont,broad,capture,review:clock.reviewDataDay(),next:clock.nextTradeDay(noon)});
   seen.probes++
  }
 }
 receipt.calendar[y]=seen
}
const Q=require(repo+'/V6_BO/src/core/quote-observation-view');
assert.equal(Q.BASE_QUOTE_MAX_AGE_MS,600000);assert.equal(Q.QUOTE_NOTIFY_MAX_AGE_MS,15000);
const folder='docs/validation/fayo-1151-browser/review-79330c88/';
const audit=JSON.parse(read(folder+'quotes/checks.json'));
const observed=JSON.parse(read(folder+'schedule/observed.json'));
const live=JSON.parse(read(folder+'schedule/live.json'));
receipt.equalSourceHashes=Object.entries(audit.baseChecks).filter(([p])=>!p.includes(' ')).map(([p,sha])=>{read(z+p);return {p,equal:inputs[z+p]===sha}});
receipt.rankSource=hash(read(audit.rankPrior.path))===audit.rankPrior.sha256;
const matchedPublish=new Map;
receipt.batches=observed.windows.map(win=>{
 const source=audit.sessions.find(s=>s.name===win.part),reference=live.find(s=>s.session===win.part);
 assert.equal(win.hash,source.reportHash);
 assert.equal(reference.reportHash,source.reportHash);
 assert.equal(reference.sourceHash,source.sourceHash);
 assert.equal(win.seen.length,source.base.checked);
 assert.equal(win.seen.length+source.omitted.length,win.versioned);
 assert.equal(new Set(win.seen.map(x=>x.snapshotVersion)).size,win.seen.length);
 const gaps=[],ticks=[],durations=[];
 let last;
 for(const x of win.seen){
   assert(x.startedAt<=x.collectedAt&&x.collectedAt<=x.stockSnapshotAt&&x.stockSnapshotAt<=x.savedAt&&x.savedAt<=x.publishedAt&&x.publishedAt<=x.observedAt);
   assert.equal(x.accepted,5584);
   if(last){gaps.push(x.publishedAt-last.publishedAt);ticks.push(x.startedAt-last.startedAt)}
   durations.push(x.publishedAt-x.startedAt);
   matchedPublish.set(x.snapshotVersion,x);last=x;
 }
 for(const item of source.base.examples){
   const pub=matchedPublish.get(item.snapshotVersion);
   assert.equal(pub.publishedAt,item.publishedAt);
   assert.equal(pub.hash,item.sha256);
   const c=item.sample;
   const close=Date.parse(audit.day+(win.part==='am'?'T11:30:00+08:00':'T14:57:00+08:00'))-1;
   assert.equal(c.until,Math.min(close,c.quoteAt+600000));
   // The base evidence carries clocks, no price. Use a positive test scalar only for the original clock guard.
   const value={code:c.code,price:1,quoteAt:c.quoteAt,receivedAt:c.receivedAt,quoteSource:'tencent'};
   const at=Q.baseQuoteEligibility(value,c.until),late=Q.baseQuoteEligibility(value,c.until+1);
   assert(at.screeningEligible&&!at.canTrade&&!at.canNotify&&!late.eligible);
   assert.equal(late.missingReason,c.afterOneMs);
   receipt.base.push({code:c.code,quoteAt:c.quoteAt,observed:c.receivedAt,until:c.until,publication:item.publishedAt,reason:late.missingReason,controlPriceOnly:true})
 }
 for(const screen of reference.screens){
  const t=screen.providers.tencent,stat=t.timing;
  assert.equal(stat.eligible,stat.receivedGapMs.count+stat.withoutPrevious+stat.abnormalOrder);
  assert.equal(stat.receivedGapMs.count,stat.sourceAdvanceMs.count+stat.sourceRepeated);
  receipt.instant.push({window:win.part,width:screen.width,asOf:t.asOf,readAt:t.readAt,latest:t.latest,sameSourceAdjacent:stat.receivedGapMs,advanced:stat.sourceAdvanceMs,received5To10:stat.received5To10,advancedReceived5To10:stat.advancedReceived5To10,repeatedSource:stat.sourceRepeated,receivedOver10:stat.receivedOver10,notPaired:stat.withoutPrevious,abnormalOrder:stat.abnormalOrder})
 }
 return {window:win.part,distinct:win.seen.length,omitted:source.omitted.length,rankRows:win.seen.reduce((a,b)=>a+b.accepted,0),publicationGapsMs:gaps,startGapsMs:ticks,processingMs:durations,collectionToSnapshotMs:win.seen.map(x=>x.stockSnapshotAt-x.collectedAt),gapsOver10Minutes:gaps.filter(n=>n>600000).length,fromSourceAggregate:source.focus}
});
receipt.focus=audit.matchedSignals.map(x=>{
 const pub=matchedPublish.get(x.snapshotVersion);
 assert.equal(pub.publishedAt,x.publishedAt);
 assert(x.earlierQuoteAt<=x.publishedAt&&x.publishedAt<x.quoteAt&&x.quoteAt<=x.receivedAt&&x.receivedAt<=x.at&&x.at<=x.journalAt&&x.journalAt<=x.radarAt&&x.radarAt<=x.radarReadAt);
 assert.equal(x.quoteToStateReadMs,x.radarReadAt-x.quoteAt);
 assert.equal(x.radarAge,x.radarAt-x.quoteAt);
 const row={code:x.code,quoteSource:x.source,price:x.price,quoteAt:x.quoteAt,receivedAt:x.receivedAt};
 const at=Q.quoteObservationView(row,x.quoteAt+15000),late=Q.quoteObservationView(row,x.quoteAt+15001);
 assert.equal(at.quoteStatus,'recent-unverified');assert.equal(late.quoteStatus,'stale');assert(!at.canTrade);
 const older={...row,quoteAt:x.earlierQuoteAt};
 assert(!Q.quoteUseEligibility(older,x.at).canNotify);
 return {name:x.name,code:x.code,signalId:x.signalId,price:x.price,quoteToTriggerMs:x.at-x.quoteAt,quoteToRadarMs:x.radarAge,quoteToReadMs:x.quoteToStateReadMs,age15sec:at.quoteStatus,age15secPlus1:late.quoteStatus}
});
receipt.scope='23 versioned public summaries, 4 base clock samples and 2 signal-level original time chains. 141 links and 10 matching state reads are prior aggregates only. No production, SSE or device read inference. Overlapping windows kept separate.';
console.log(JSON.stringify(receipt,null,2));
