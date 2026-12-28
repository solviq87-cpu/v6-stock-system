'use strict';
// Read-only historical audit. Run from the repository root. No feed or archive writes.
const assert=require('node:assert/strict'), path=require('node:path'), fs=require('node:fs')
const crypto=require('node:crypto'), cp=require('node:child_process')
const root=process.cwd(), core=n=>require(path.join(root,'V6_BO/src/core',n))
const git=(...args)=>cp.execFileSync('git',args,{encoding:'utf8'}).trim()
const hash=data=>crypto.createHash('sha256').update(data).digest('hex')
const digest=v=>hash(JSON.stringify(v)), iso=at=>new Date(at).toISOString()
const t=d=>Date.parse(d+'T16:00:00+08:00')
const pinned='40186199c07e7bcc1f327a894e38e01da410d8e5'
function inputs(){
 const modules=['wb129-learning-ledger.cjs','forward-signal-observer.js','research-calendar-source.js','trading-calendar.js','learning-outcome-integrity.js']
 const calendarPaths=['2026','2027'].map(y=>'V6_BO/config/research-calendar-'+y+'.json')
 const docs=['fayo-wb122-real-market-input-20261225','fayo-wb122-real-market-effect-20261225','fayo-wb128-real-verification-20261226','fayo-c22-six-strategy-backtest-20261220'].map(f=>'docs/validation/'+f+'.json')
 const files=[...modules.map(n=>'V6_BO/src/core/'+n),...calendarPaths,...docs]
 const sha256=Object.fromEntries(files.map(f=>[f,hash(fs.readFileSync(f))]))
 // Check the actual loaded originals. Changes to other screens cannot change the replay.
 assert.equal(git('rev-parse','HEAD'),pinned)
 git('diff','--exit-code','HEAD','--','V6_BO/src','V6_BO/config','V6_BO/strategies','V6_BO/docs/validation','docs/validation')
 const acquisition=JSON.parse(fs.readFileSync(docs[1])).dataAcquisition
 assert.equal(sha256[docs[0]],acquisition.inputSha256)
 assert.equal(acquisition.inputSha256,'0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6')
 const ledger=core('wb129-learning-ledger.cjs'),ctx=ledger.loadContext(ledger.resolveRoot(root)),queue=ledger.frozenSignalQueue(ctx)
 assert.equal(ctx.root,root);assert.deepEqual(ctx.days,ctx.dates.slice(ctx.input.splitDay))
 return {sha256,calendarPaths,docs,ctx,queue,ledger}
}
function calendar(ctx,calendarPaths){
 // Verification date is later than both calendar vintages. Never inject later dates into the original ledger.
 const checkedAsOf='2026-12-26T00:00:00+08:00'
 const {readResearchCalendar,symbolExchange}=core('research-calendar-source.js')
 const {createTradingCalendar}=core('trading-calendar.js')
 const versions=calendarPaths.map(file=>{
  const {firstObservedAt,source,from,to}=JSON.parse(fs.readFileSync(file))
  return {file,source,firstObservedAt,from,to}
 })
 const result={}
 for(const symbol of ctx.syms){
  const x=symbolExchange(symbol);assert.ok(['SSE','SZSE'].includes(x))
  if(!result[x]){
   const cal=readResearchCalendar({symbol,asOf:checkedAsOf})
   assert.equal(cal.status,'available',cal.reason);assert.equal(cal.calendar.exchange,x)
   const checked=createTradingCalendar(cal.calendar).assertDates(ctx.days)
   assert.equal(checked.sessions,ctx.days.length)
   const days=cal.tradeDates.slice(cal.tradeDates.indexOf(ctx.days[0]))
   assert.deepEqual(days.slice(0,ctx.days.length),ctx.days)
   result[x]={days,symbols:[],checked,verifiedExternal:cal.metadata.verifiedExternal}
  }
  result[x].symbols.push(symbol)
 }
 assert.deepEqual(result.SSE.days,result.SZSE.days)
 const {days}=result.SSE
 return {days,proof:{checkedAsOf,versions,firstObservedAfterLastReport:Date.parse(versions[1].firstObservedAt)>t(ctx.days.at(-1))+3000,
  validatedOnReportDays:ctx.days,exchanges:Object.fromEntries(Object.entries(result).map(([x,{symbols,checked}])=>[x,{symbols,checked}]))}}
}
function calculate(){
 const {ctx,queue,sha256,calendarPaths,ledger}=inputs()
 const {days,proof}=calendar(ctx,calendarPaths), original=ledger.buildLearningDailyLedger(root)
 const {FORWARD_PROTOCOL_HASH}=core('forward-signal-observer.js')
 const first=ctx.days[0],last=ctx.days.at(-1),H=60
 assert.equal(ctx.days.length,109);assert.equal(ctx.syms.length,24)
 assert.equal(original.inherited.versionChainIntact,true)
 assert.equal(original.inherited.distinctVersionIds,109)
 assert.deepEqual(queue.days,ctx.days.filter((_,i)=>i%6===0))
 assert.equal(queue.signals.length,queue.days.length*ctx.syms.length)
 const signalIds=new Set(queue.signals.map(s=>s.signalId))
 assert.equal(signalIds.size,queue.signals.length)
 const bars=ctx.input.stocks.flatMap(s=>s.bars.filter(b=>ctx.days.includes(b.date)))
 assert.equal(bars.length,ctx.days.length*ctx.syms.length)
 const quality={reportPeriodBars:bars.length,declaredCorporateActionField:bars.filter(b=>Object.hasOwn(b,'corporateAction')).length,
  identicalCloseAndKnowledgeClocks:bars.filter(b=>b.knownAt===b.observedAt&&b.observedAt===b.date+'T15:00:00+08:00').length}
 const rows=[],daily=[],observedIds=new Set()
 let final
 for(const [index,asOf] of ctx.days.entries()){
  const gaps=new Map(),result=ledger.forwardForDay(ctx,queue,asOf,gaps),report=original.dailyReports[index]
  assert.equal(result.asOf,asOf);assert.equal(report.day,asOf)
  assert.equal(result.observedAt,t(asOf)+1000)
  assert.equal(result.records.length,queue.signals.filter(s=>s.signalDate<=asOf).length)
  assert.equal(result.canTrade,false);assert.equal(result.prospectiveCertified,false)
  assert.equal(report.reportBasis,'historical-replay-only')
  assert.equal(report.actualLearningCompletedAt,null)
  assert.equal(report.archive.versionId,ctx.reports[index].version.versionId)
  const statuses={},fresh=[]
  for(const r of result.records){
   const w=r.windows.find(w=>w.tradingDays===H)
   assert.ok(signalIds.has(r.signalId)&&r.signalDate<=asOf)
   assert.equal(r.forwardRegistration.protocolHash,FORWARD_PROTOCOL_HASH)
   assert.equal(r.forwardRegistration.frozenAt,t(asOf)+2000)
   assert.equal(r.signalAt,t(r.signalDate))
   const index0=days.indexOf(r.signalDate),target=days[index0+H]
   assert.ok(target&&index0>=0)
   const base=ctx.bySym.get(r.symbol).get(r.signalDate)
   assert.equal(r.baselineClose,base.close)
   const expected=target>last?'calendar-incomplete':target>asOf?'pending':'observed'
   assert.equal(w.status,expected)
   assert.equal(w.targetDate,target>last?null:target)
   statuses[w.status]=(statuses[w.status]||0)+1
   let end=null
   if(w.status==='observed'){
    end=ctx.bySym.get(r.symbol).get(w.targetDate)
    assert.ok(end&&end.volume>0&&end.closed===true&&Date.parse(end.observedAt)<=t(w.targetDate))
    const raw=100*(end.close-base.close)/base.close
    assert.ok(Math.abs(raw-w.priceReturnPct)<1e-10)
    if(target===asOf){
     assert.ok(!observedIds.has(r.signalId))
     observedIds.add(r.signalId);fresh.push(r.signalId)
    }else assert.ok(observedIds.has(r.signalId))
   }else assert.equal(w.priceReturnPct,null)
   if(asOf===last)rows.push({signalId:r.signalId,symbol:r.symbol,signalDate:r.signalDate,baselineClose:r.baselineClose,
      status:w.status,targetDate:w.targetDate,endClose:end?.close??null,priceReturnPct:w.priceReturnPct,
      postHocCalendarTargetOnly:target,elapsedSessionsAsOfCutoff:index-index0})
  }
  const view=report.maturityLabels.research[H]
  assert.equal(view.observed,observedIds.size)
  assert.equal(view.observed,statuses.observed||0);assert.equal(view.pending,statuses.pending||0)
  assert.equal(view.unavailable,statuses['calendar-incomplete']||0)
  assert.equal(view.newToday,fresh.length)
  assert.equal(gaps.size,0)
  daily.push({asOf,version:report.archive.versionId,records:result.records.length,statuses,newlyMatured:fresh.length,
    cohortFingerprint:result.cohortFingerprint,marketFingerprint:result.marketFingerprint,returnSha256:digest(result)})
  final=result
 }
 const groups=queue.days.map(signalDate=>{
  const batch=rows.filter(r=>r.signalDate===signalDate),first=batch[0],count=batch.length
  assert.equal(count,ctx.syms.length);assert.equal(new Set(batch.map(x=>x.symbol)).size,count)
  assert.ok(batch.every(r=>r.status===first.status&&r.postHocCalendarTargetOnly===first.postHocCalendarTargetOnly))
  return {signalDate,count,status:first.status,targetDate:first.targetDate,postHocCalendarTargetOnly:first.postHocCalendarTargetOnly,
   elapsedSessionsAsOfCutoff:first.elapsedSessionsAsOfCutoff}
 })
 const obs=rows.filter(r=>r.status==='observed'),raw=final.groups[0].windows.find(w=>w.tradingDays===H)
 assert.equal(raw.observedCount,obs.length);assert.equal(raw.observedCount,observedIds.size)
 const mean=obs.reduce((s,r)=>s+r.priceReturnPct,0)/obs.length
 assert.ok(Math.abs(mean-raw.meanPriceReturnPct)<1e-10)
 const examples=[obs[0],obs.at(-1)].map(row=>{
  const get=day=>{
   const b=ctx.bySym.get(row.symbol).get(day)
   const v=ctx.reports[ctx.days.indexOf(day)].version
   return {day,close:b.close,knownAt:b.knownAt,observedAt:b.observedAt,versionId:v.versionId}
  }
  const i=ctx.days.indexOf(row.signalDate)
  return {...row,start:get(row.signalDate),end:get(row.targetDate),
   sessionsAfterStart:ctx.days.slice(i+1,i+1+H)}
 })
 const unripe=rows.filter(r=>r.postHocCalendarTargetOnly>last).length
 return {request:'SYS46',schemaVersion:1,kind:'historical-replay-only',pinned,sha256,
  source:{feed:ctx.feed,archivedBars:ctx.input.stocks.reduce((n,s)=>n+s.bars.length,0),commonDates:ctx.dates.length,
   splitDay:ctx.input.splitDay,reportDays:ctx.days.length,first,last,quality,cohortRule:'WB129 every sixth report, all archived symbols',
   signals:queue.signals.length,signalDays:queue.days.length,symbols:ctx.syms.length,protocolHash:FORWARD_PROTOCOL_HASH},
  clocks:{signalCutoff:'16:00:00 Asia/Shanghai',finalMarketClock:iso(final.observedAt),
   finalCohortReconstructedAt:iso(final.records[0].forwardRegistration.frozenAt),finalReportClock:original.dailyReports.at(-1).reportAsOf,
   actualPointInTimeCaptureVerified:false},calendar:proof,originalLastReport:original.dailyReports.at(-1).maturityLabels.research[H],
  originalLastView:raw,independentCheck:{sumOfDailyFirstMaturities:daily.reduce((n,x)=>n+x.newlyMatured,0),uniqueObservations:obs.length,
   observedBatches:groups.filter(g=>g.status==='observed').length,notYetDueByLaterCalendar:unripe,
   dueButUnobserved:rows.length-unripe-obs.length,archiveGapsByFinalDay:0,descriptiveMeanRawPriceChangePct:mean},
  bounds:{canTrade:final.canTrade,prospectiveCertified:final.prospectiveCertified,verifiedLive:final.verifiedLive,
   executionSimulated:final.executionSimulated,returnBasis:final.returnBasis,certifiedForwardDaysAdded:0,
   promotion:false,ownerAcceptance:false,independentCorporateActionClearance:false,warning:final.warning},
  examples,groups,daily,rows}
}
if(require.main===module)process.stdout.write(JSON.stringify(calculate(),null,2)+'\n')
module.exports={inputs,calendar,calculate}
