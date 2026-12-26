'use strict';
const test=require('node:test'),assert=require('node:assert/strict')
const {inputs,calendar}=require('./replay.cjs')
const {ctx,queue,ledger,calendarPaths}=inputs()
const {readResearchCalendar}=require(process.cwd()+'/V6_BO/src/core/research-calendar-source')
const one=queue.signals[0],single={signals:[one]},last=ctx.days.at(-1)
function h60(day,context=ctx,signals=single){
 const v=ledger.forwardForDay(context,signals,day)
 return v?.records[0]?.windows.find(w=>w.tradingDays===60)
}
function variant(day,override){
 const bySym=new Map(ctx.bySym),bars=new Map(bySym.get(one.symbol))
 bySym.set(one.symbol,bars)
 if(override===null)bars.delete(day)
 else bars.set(day,{...bars.get(day),...override})
 return {...ctx,bySym}
}
test('60 trading sessions use a closed target without filling the prior session or counting weekends',()=>{
 assert.equal(one.signalDate,'2026-07-20')
 assert.equal(h60('2026-10-19').status,'pending')
 assert.equal(h60('2026-10-19').priceReturnPct,null)
 const completed=h60('2026-10-20')
 assert.equal(completed.status,'observed')
 assert.equal(completed.targetDate,'2026-10-20')
 assert.ok(Math.abs(completed.priceReturnPct-(976-914)/914*100)<1e-10)
 assert.deepEqual(completed,h60(last))
})
test('missing or late evidence never shifts the target to a later close',()=>{
 for(const [day,override,reason] of [
  ['2026-10-20',null,'missing-or-suspended'],
  ['2026-10-20',{halt:true},'missing-or-suspended'],
  ['2026-10-20',{observedAt:'2026-10-20T16:00:00.001+08:00'},'missing-or-suspended'],
  ['2026-10-19',{knownAt:'2026-10-19T15:00:01+08:00'},'unavailable-archive-window'],
  ['2026-10-19',{corporateAction:true},'corporate-action-unresolved'],
  ['2026-10-19',null,'unavailable-archive-window']
 ]){
  const row=h60(last,variant(day,override))
  assert.equal(row.targetDate,'2026-10-20')
  assert.equal(row.status,reason)
  assert.equal(row.priceReturnPct,null)
 }
 assert.equal(h60(last).status,'observed')
})
test('a missing baseline or a late baseline cannot be silently frozen',()=>{
 for(const override of [null,{closed:false},{observedAt:'2026-07-20T16:00:00.001+08:00'}]){
  const q=ledger.frozenSignalQueue(variant(one.signalDate,override))
  assert.equal(q.signals.length,queue.signals.length-1)
  assert.equal(q.signals.some(x=>x.signalId===one.signalId),false)
 }
})
test('original calendar cutoff is not retroactively filled using the newer research calendar',()=>{
 const s=queue.signals.find(s=>s.signalDate==='2026-10-12')
 assert.deepEqual(h60(last,ctx,{signals:[s]}),{tradingDays:60,targetDate:null,status:'calendar-incomplete',priceReturnPct:null})
 const proof=calendar(ctx,calendarPaths)
 assert.equal(proof.proof.firstObservedAfterLastReport,true)
 assert.equal(proof.days[proof.days.indexOf(s.signalDate)+60],'2027-01-05')
 assert.equal(proof.days[proof.days.indexOf(last)+60],'2027-03-30')
 for(const symbol of ['600000','002594']){
  const before=readResearchCalendar({asOf:'2026-12-25T16:00:03+08:00',symbol})
  assert.equal(before.status,'available')
  assert.equal(before.tradeDates.at(-1),'2026-12-31')
  assert.equal(readResearchCalendar({asOf:'2026-07-20T16:00:03+08:00',symbol}).status,'unavailable')
 }
})
test('cross-check rejects a skipped open session even if the remaining dates are ordered',()=>{
 const days=ctx.days.filter(d=>d!=='2026-10-09')
 assert.throws(()=>calendar({...ctx,days},calendarPaths),/缺少交易日/)
})
