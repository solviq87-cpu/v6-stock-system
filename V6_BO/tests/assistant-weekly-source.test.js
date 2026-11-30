'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createAssistantWeeklySource}=require('../src/server/assistant-weekly-source');
const {createTradingCalendar}=require('../src/core/trading-calendar');
const {assistantSchedule,readAssistantPreferences,assistantSubscription}=require('../src/core/investment-assistant-preferences');
const {buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const now=Date.parse('2026-11-29T21:00:00+08:00'),createdAt='2026-11-27T08:00:00.000Z';
const hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
function calendar(source='isolated-explicit-sessions',to='2026-12-06'){
  const sessions=[];
  for(let date=new Date('2026-11-23T00:00:00Z');date.toISOString().slice(0,10)<=to;date.setUTCDate(date.getUTCDate()+1))
    sessions.push({date:date.toISOString().slice(0,10),open:![0,6].includes(date.getUTCDay())});
  return createTradingCalendar({schemaVersion:1,exchange:'SSE',source,from:'2026-11-23',to,sessions});
}
function review(patch={}){
  return {id:'original-review-1',date:'2026-11-27',period:'day',kind:'brief',sampleSetFilter:'research',qualityFilter:'standard',
    createdAt,text:'# 日复盘 · 简短复盘\n\n2026-11-27\n\n## 盘面与指数\n\n- 原归档市场观察与主线变化。\n\n## 个人交易复盘\n\n- 不可复制的私人交易明细。',...patch};
}
function plan(patch={}){
  return {id:'original-plan-1',code:'000001',name:'原观察股',sampleSet:'real',frozenAt:'2026-11-29T12:00:00.000Z',
    intendedDate:'2026-11-30',entryMax:10,stop:9,target:12,logic:'等原量价条件，另有600000待复核',...patch};
}
function fixture(t,patch={}){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-weekly-source-'));fs.chmodSync(root,0o700);
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'research.json');
  const state={scope:'live',revision:1,schemaVersion:1,researchOnly:true,canTrade:false,canNotify:false,
    ...Object.fromEntries(['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','bars','corrections','checkins'].map(key=>[key,[]])),
    notes:[review()],plans:[plan()],...patch};
  const write=()=>fs.writeFileSync(file,JSON.stringify({digest:hash(state),state}),{mode:0o600});write();
  let cal=calendar(),clock=now;
  const reader=createAssistantWeeklySource({root,readCalendar:()=>cal,now:()=>clock});
  return {root,file,state,reader,write,setCalendar:value=>{cal=value;},setClock:value=>{clock=value;}};
}
function report(receipt,patch={}){
  const preferences=readAssistantPreferences({enabled:true,schedule:{weekendSummary:true},...patch});
  const session={day:'2026-11-29',minute:1260,openDay:false,calendarKnown:true};
  const scheduled=assistantSchedule(preferences,{now,session}).reports[0];
  const built=buildAssistantScheduledReport(scheduled,{now,session,preferences,weekly:receipt.weekly,
    subscriptionHoldings:[{code:'000001'}],subscriptionWatchlist:[{code:'000001'}]});
  return {built,preferences};
}

test('weekly capture uses the real readonly archive reader and retains original record clocks without writes',async t=>{
  const f=fixture(t),before=fs.readFileSync(f.file,'utf8'),r=await f.reader.capture(now);
  assert.equal(r.status,'available');assert.match(r.evidenceId,/^[a-f0-9]{64}$/);
  assert.equal(fs.readFileSync(f.file,'utf8'),before);assert.equal(r.revision,1);
  assert.equal(r.weekly.coverage.completeWeekCertified,false);
  assert.deepEqual(r.weekly.coverage.coveredOpenDays,['2026-11-27']);
  assert.equal(r.weekly.entries[0].sourceRefs[0].sourceAt,Date.parse(createdAt));
  assert.equal(r.weekly.entries[0].sourceRefs[0].receivedAt,now);
  assert.equal(r.weekly.performance.matureWinRate,null);
  assert.equal(f.reader.recheck(r.evidenceId,now,r.weekly),true);
  const changed=structuredClone(r.weekly);changed.entries[0].line='替换正文';
  assert.equal(f.reader.recheck(r.evidenceId,now,changed),false);
  assert.doesNotMatch(JSON.stringify(r.weekly),/不可复制的私人交易明细/);
  const {built,preferences}=report(r,{categories:{research:false}});
  assert.equal(built.ready,true);assert.equal(built.event.center,'market');
  assert.equal(assistantSubscription(preferences,{...built.event,authorization:{authorized:true,allowHoldings:true}}).matches,true);
  assert.match(built.text,/原归档市场观察/);assert.doesNotMatch(built.text,/另有600000/);
});

test('the native byte receipt is opt-in, readonly and absent from the original state and default response',async t=>{
  const f=fixture(t),before=fs.readFileSync(f.file),{shortlineJob}=await import('../src/research/shortline/store.mjs');
  const normal=await shortlineJob({root:f.root,replica:true});
  assert.equal(Object.hasOwn(normal,'readReceipt'),false);assert.equal(Object.hasOwn(normal.state,'readReceipt'),false);
  const captured=await shortlineJob({root:f.root,replica:true,includeReadReceipt:true});
  assert.deepEqual(captured.state,normal.state);
  assert.deepEqual(captured.readReceipt,{schemaVersion:1,sha256:hash(before.toString('utf8')),bytes:before.length,revision:1});
  assert.equal(Object.isFrozen(captured.readReceipt),true);
  assert.equal(JSON.stringify(captured.readReceipt).includes(f.root),false);
  for(const extra of [{view:'model'},{view:'home'},{input:{revision:1,action:'review:generate',payload:{}}}])
    await assert.rejects(shortlineJob({root:f.root,includeReadReceipt:true,...extra}),error=>error.httpStatus===400);
  assert.deepEqual(fs.readFileSync(f.file),before);
});

test('an A to B to A replacement cannot bind B prose to the unchanged A archive receipt',async t=>{
  const f=fixture(t,{plans:[]}),original=fs.readFileSync(f.file,'utf8'),other=structuredClone(f.state);
  other.revision=2;other.notes[0].text='# 日复盘\n\n## 盘面与指数\n\n- 不应通过的中途 B 档案。';
  const replacement=JSON.stringify({digest:hash(other),state:other});
  const nativeOpen=fs.openSync,nativeClose=fs.closeSync,opened=new Map();let archiveReads=0;
  const replace=raw=>{const temp=path.join(f.root,'replacement');fs.writeFileSync(temp,raw,{mode:0o600});fs.renameSync(temp,f.file);};
  fs.openSync=function(file,...args){const fd=nativeOpen.call(this,file,...args);if(file===f.file)opened.set(fd,++archiveReads);return fd;};
  fs.closeSync=function(fd){
    const order=opened.get(fd);opened.delete(fd);const result=nativeClose.call(this,fd);
    if(order===1)replace(replacement);if(order===2)replace(original);return result;
  };
  let receipt;
  try{receipt=await f.reader.capture(now);}finally{fs.openSync=nativeOpen;fs.closeSync=nativeClose;}
  assert.ok(archiveReads>=2);assert.equal(fs.readFileSync(f.file,'utf8'),original);
  assert.equal(receipt.status,'unavailable');assert.equal(receipt.weekly,null);assert.equal(receipt.evidenceId,null);
  assert.equal(f.reader.recheck(receipt.evidenceId,now),false);
});

test('current archive bytes, day and calendar revision must still match at dispatch',async t=>{
  for(const change of ['archive','calendar','day']){
    const f=fixture(t),r=await f.reader.capture(now);assert.equal(r.status,'available');
    if(change==='archive'){f.state.notes[0].text+='\n原更正';f.state.revision++;f.write();}
    if(change==='calendar')f.setCalendar(calendar('changed-original-calendar'));
    if(change==='day')f.setClock(now+86400000);
    assert.equal(f.reader.recheck(r.evidenceId),false,change);
  }
});

test('a source replacement during asynchronous capture is rejected after the original read',async t=>{
  const f=fixture(t);let calls=0;
  const reader=createAssistantWeeklySource({root:f.root,now:()=>now,readCalendar:()=>{
    if(++calls===2){f.state.revision++;f.state.plans[0].logic='已变更的原计划';f.write();}
    return calendar();
  }});
  const r=await reader.capture(now);assert.equal(r.status,'unavailable');assert.equal(r.evidenceId,null);
});

test('missing, corrupted and linked original archives create no substitute state or receipt',async t=>{
  for(const failure of ['missing','corrupt','link']){
    const f=fixture(t);
    if(failure==='missing')fs.unlinkSync(f.file);
    if(failure==='corrupt')fs.writeFileSync(f.file,'{"digest":"wrong","state":{}}');
    if(failure==='link'){const target=path.join(f.root,'original.json');fs.renameSync(f.file,target);fs.symlinkSync(target,f.file);}
    const before=fs.readdirSync(f.root),r=await f.reader.capture(now);
    assert.equal(r.status,'unavailable',failure);assert.equal(r.evidenceId,null);
    assert.deepEqual(fs.readdirSync(f.root),before);
    assert.equal(f.reader.recheck('a'.repeat(64),now),false);
  }
});

test('future, test, mixed-sample and invalid-clock records never supply weekly prose or plans',async t=>{
  const f=fixture(t,{notes:[review({createdAt:'2026-12-01T00:00:00Z'}),review({id:'mixed',sampleSetFilter:'all'}),
    review({id:'test',sampleSet:'test'}),review({id:'unknown',createdAt:'unknown'})],
    plans:[plan({sampleSet:'test'}),plan({id:'future',frozenAt:'2026-11-30T08:00:00Z'})]});
  const r=await f.reader.capture(now);assert.equal(r.status,'available');assert.deepEqual(r.weekly.entries,[]);
  assert.deepEqual(r.weekly.coverage.coveredOpenDays,[]);assert.equal(r.weekly.nextWeek.eligiblePlanCount,0);
  assert.equal(report(r).built.ready,false);
});

test('an unknown-clock duplicate cannot disappear before original identity conflict checks',async t=>{
  const f=fixture(t,{notes:[review(),review({createdAt:'unknown',text:'冲突内容'})],plans:[]});
  const r=await f.reader.capture(now);assert.equal(r.status,'available');
  assert.deepEqual(r.weekly.entries,[]);assert.deepEqual(r.weekly.coverage.coveredOpenDays,[]);
});

test('conflicting original plans for the same security and intended day stay withheld',async t=>{
  const f=fixture(t,{plans:[plan(),plan({id:'other-original-plan',entryMax:11})]});
  const r=await f.reader.capture(now);assert.equal(r.status,'available');
  assert.equal(r.weekly.nextWeek.planConflicts,1);assert.equal(r.weekly.nextWeek.eligiblePlanCount,0);
  assert.ok(r.weekly.entries.every(entry=>entry.center!=='stock'));
});

test('unscoped archived prose and plan logic cannot acquire current holdings or watchlist membership',async t=>{
  const f=fixture(t),r=await f.reader.capture(now);
  for(const mode of ['holdings-only','watchlist-only','industries-only'])
    assert.equal(report(r,{mode,industries:['银行']}).built.ready,false,mode);
  const {built}=report(r);assert.equal(built.ready,true);
  assert.equal(built.event.researchOnly,true);assert.equal(built.canTrade,false);
});

test('next-week plan selection requires an explicit original intended date in the covered exchange calendar',async t=>{
  const f=fixture(t,{plans:[plan({intendedDate:null}),plan({id:'closed',intendedDate:'2026-12-05'}),
    plan({id:'earlier',intendedDate:'2026-11-27'}),plan({id:'valid'})]});
  const r=await f.reader.capture(now);assert.equal(r.weekly.nextWeek.eligiblePlanCount,1);
  f.setCalendar(calendar('original-limited-calendar','2026-11-29'));
  const limited=await f.reader.capture(now);assert.equal(limited.status,'available');
  assert.equal(limited.weekly.nextWeek.calendarKnown,false);assert.equal(limited.weekly.nextWeek.eligiblePlanCount,0);
});

test('a caller cannot reinterpret an original future plan as its selected strategy holding period',async t=>{
  const f=fixture(t);Object.assign(f.state.plans[0],{horizon:'long',investmentHorizon:'long',horizonDays:60});f.write();
  const r=await f.reader.capture(now);
  for(const investmentHorizon of ['intraday','short','medium','long']){
    const {built}=report(r,{investmentHorizon});assert.equal(built.ready,true);
    assert.doesNotMatch(built.text,/原冻结计划|另有600000/);assert.deepEqual(built.event.codes,[]);
  }
});

test('a plan-only final report does not inherit removed market review coverage or source identity',async t=>{
  const f=fixture(t),r=await f.reader.capture(now),{built,preferences}=report(r,{categories:{market:false,sector:false}});
  assert.equal(built.ready,true);assert.equal(built.event.weeklyEvidenceUsed,true);
  assert.equal(built.event.center,'stock');assert.deepEqual(built.event.contentCategories,['stock','research']);
  assert.equal(assistantSubscription(preferences,{...built.event,authorization:{authorized:true}}).matches,true);
  assert.match(built.text,/下周原冻结计划/);assert.match(built.text,/资料覆盖未完整核验/);
  assert.doesNotMatch(built.text,/原归档市场观察|覆盖\s*1\s*\/\s*5/);
  assert.deepEqual(built.event.sourceRefs.map(ref=>ref.sourceAt),[Date.parse(f.state.plans[0].frozenAt)]);
  assert.equal(built.event.sourceAt,Date.parse(f.state.plans[0].frozenAt));
});

test('filtered or budget-omitted archive content leaves a true news fallback without archive-derived conditions',async t=>{
  const f=fixture(t),r=await f.reader.capture(now);
  for(const excluded of ['preferences','budget']){
    const preferences=readAssistantPreferences({enabled:true,schedule:{weekendSummary:true},
      ...(excluded==='preferences'?{categories:{market:false,sector:false,stock:false,research:false}}:{})});
    const session={day:'2026-11-29',minute:1260,openDay:false,calendarKnown:true};
    const news=Array.from({length:excluded==='budget'?4:1},(_,index)=>({title:'可核对的新闻 '+index+' '+(excluded==='budget'?'研究资料'.repeat(35):''),
      publishedAt:now-1000,receivedAt:now,source:'isolated-original-news',evidenceId:String(index+1).repeat(64)}));
    const built=buildAssistantScheduledReport(assistantSchedule(preferences,{now,session}).reports[0],
      {now,session,preferences,weekly:r.weekly,news:{neutral:news}});
    assert.equal(built.ready,true,excluded);assert.equal(built.event.weeklyEvidenceUsed,false,excluded);
    assert.deepEqual(built.event.contentCategories,['news']);assert.ok(built.event.sourceRefs.every(ref=>ref.kind==='news'));
    assert.doesNotMatch(built.text,/原归档市场观察|下周原冻结计划|首个已知交易日/);
    assert.match(built.text,/下周交易日历待核实/);
  }
});
