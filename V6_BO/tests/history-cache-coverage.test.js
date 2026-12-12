'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {inspectCachedSessions,auditCachePlan}=require('../src/strategy/history-cache-coverage');
const dates=['2026-11-05','2026-11-06','2026-11-09','2026-11-10','2026-11-11','2026-11-12','2026-11-13'];
const symbol='000001',from=dates[0],to=dates.at(-1),asOf=Date.parse(to+'T16:15:00+08:00');
const knownAt='2026-10-01T08:00:00+08:00';
function member(start=from,end=to,patch={}){
 return {symbol,from:start,through:end,eligible:true,source:'test',knownAt,
  securityMaster:{listedOn:'2000-01-01',delistedOn:null,knownAt,availableAt:knownAt,board:'main',isST:false,suspended:false,
   source:'test',dataVersion:'v1',limitPct:10,priceBasis:'unadjusted',corporateActionStatus:'none',actionIds:[],
   feeVersion:'v1',evidenceHash:'c'.repeat(64),...patch}};
}
function fixture(){
 const snapshot={src:'em',adjust:'qfq',frequency:'1d',volumeUnit:'lots',amountMethod:'reported',sharesPerLot:100,
  amountUnit:'CNY',receivedAt:asOf-900000,rows:dates.map(date=>({date,open:10,low:10,high:10,close:10,volume:2,amount:2000}))};
 return {symbol,from,to,asOf,universeHistory:[member()],snapshot};
}

test('a last date and six rows do not prove internal coverage; a fresh mtime never closes a 10:00 row',()=>{
 const x=fixture();
 const complete=inspectCachedSessions(x);
 assert.equal(complete.status,'dates-covered');assert.equal(complete.continuousThrough,to);
 assert.equal(complete.learningEligible,false);assert.equal(complete.adjustmentVersion,null);
 x.snapshot.rows.splice(3,1);
 const gap=inspectCachedSessions(x);
 assert.deepEqual(gap.candidateDates,[dates[3]]);assert.equal(gap.continuousThrough,dates[2]);assert.equal(gap.maxObserved,to);
 x.snapshot.receivedAt=Date.parse(to+'T10:00:00+08:00');
 const partial=inspectCachedSessions(x);
 assert.deepEqual(partial.candidateDates,[dates[3],to]);assert.deepEqual(partial.unsettled,[to]);assert.equal(partial.canRequest,false);
 const late=inspectCachedSessions({...x,universeHistory:[member(from,to,{availableAt:to+'T11:30:00+08:00'})]});
 assert.equal(late.unknown.length,7);assert.deepEqual(late.candidateDates,[]);
});
test('listed including ST, suspended, outside listing, missing file and unknown are distinct',()=>{
 const x=fixture();x.snapshot=null;
 x.universeHistory=[{...member(from,dates[1],{listedOn:dates[2]}),eligible:false},member(dates[2],dates[3],{isST:true}),
  member(dates[4],dates[5],{suspended:true})];
 const r=inspectCachedSessions(x);
 assert.deepEqual(r.missing,dates.slice(2,4));assert.deepEqual(r.suspended,dates.slice(4,6));assert.deepEqual(r.unknown,[to]);
 assert.equal(r.receivedAt,null);assert.equal(r.continuousThrough,dates[1]);
 assert.throws(()=>inspectCachedSessions({...x,snapshot:fixture().snapshot}),/证券身份/);
 assert.throws(()=>inspectCachedSessions({...x,symbol:'920001',universeHistory:[]}),/日历/);
});
test('rebuilt and unverified rows require review; an estimate is never a reported amount',()=>{
 const x=fixture();
 x.snapshot.src='tx';x.snapshot.amountMethod='close-times-volume-estimate';
 x.snapshot.rows[2].rebuilt=true;x.snapshot.dayRowUnverified=true;
 const r=inspectCachedSessions(x);
 assert.equal(r.status,'review');assert.deepEqual(r.review,[dates[2],to]);
 assert.deepEqual(r.candidateDates,[]);assert.deepEqual(r.estimatedAmount,dates);
 const y=fixture();y.snapshot.src='ths';y.snapshot.rows[0].amount=0;
 assert.deepEqual(inspectCachedSessions(y).absentAmount,[from]);
});
test('identity, adverse flags, optional units and calendar contradictions fail closed',()=>{
 for(const mutate of [s=>s.rows[1].date='2026-11-07',s=>s.rows[1].exchange='SSE',s=>s.rows[1].adjust='hfq',
  s=>s.rows[1].amount=-1,s=>s.rows[0].provider='tencent',s=>s.rows[0].turnover='0',s=>s.rows[0].simulated=true,
  s=>s.sourceConflict=true,s=>s.receivedAt=asOf+1,s=>s.receivedAt=undefined,s=>s.frequency='5m',s=>s.code='600000',
  s=>s.src='tx',s=>s.sharesPerLot=1,s=>s.rows[0].volumeUnit='shares',s=>s.rows[0].quoteAt=asOf]){
  const x=fixture();mutate(x.snapshot);assert.throws(()=>inspectCachedSessions(x));
 }
});
test('bounded CLI reads only planned private copies; invalid, absent and unavailable calendar stay separate',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dat-coverage-')),cacheRoot=path.join(root,'cache');
 fs.mkdirSync(cacheRoot,{mode:0o700});t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const x=fixture(),one={symbol,universeHistory:x.universeHistory};
 const plan={schemaVersion:1,from,to,tasks:[one,one,{symbol:'920001'},{symbol:'600001'},{symbol:'600002'},{symbol:'600003'}]};
 const save=()=>fs.writeFileSync(path.join(root,'plan.json'),JSON.stringify(plan),{mode:0o600});
 save();
 const file=path.join(cacheRoot,symbol+'.json');
 x.snapshot.rows.splice(3,1);fs.writeFileSync(file,JSON.stringify(x.snapshot));
 fs.symlinkSync(file,path.join(cacheRoot,'600001.json'));
 fs.writeFileSync(path.join(cacheRoot,'600003.json'),'null');
 const before=fs.statSync(file);
 const actual=spawnSync(process.execPath,[require.resolve('../scripts/audit-kline-cache'),root,cacheRoot],{encoding:'utf8'});
 assert.equal(actual.status,0,actual.stderr);
 const r=JSON.parse(actual.stdout);
 assert.deepEqual(r.rows.map(v=>v.status),['needs-receipt','calendar-unavailable','invalid-cache','unknown-membership','invalid-cache']);
 assert.deepEqual(r.rows[0].candidateDates,[dates[3]]);
 assert.equal(fs.statSync(file).mtimeMs,before.mtimeMs);assert.equal(fs.readdirSync(root).length,2);
 plan.tasks.push({symbol,universeHistory:[]});save();assert.throws(()=>auditCachePlan({root,cacheRoot}),/冲突/);
 plan.tasks=Array(61).fill(one);save();assert.throws(()=>auditCachePlan({root,cacheRoot}),/超限/);
});
test('post-close receipt cannot advance a pre-close bar source or first-known clock to completed',()=>{
 const intraday=Date.parse(to+'T10:20:00+08:00');
 for(const key of ['sourceTimestamp','quoteAt','firstKnownAt','observedAt','receivedAt']){
  const x=fixture();x.snapshot.rows.at(-1)[key]=intraday;
  const report=inspectCachedSessions(x);
  assert.deepEqual(report.unsettled,[to]);assert.equal(report.continuousThrough,dates.at(-2));
 }
 const x=fixture();x.snapshot.rows.at(-1).quoteAt=Date.parse(to+'T15:00:00+08:00');
 assert.equal(inspectCachedSessions(x).status,'dates-covered');
});
test('last-closed is based on exchange sessions, not Saturday, and the maximum batch reads no extra cache',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dat-session-')),cacheRoot=path.join(root,'cache');
 fs.mkdirSync(cacheRoot,{mode:0o700});t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const tasks=Array.from({length:60},(_,i)=>({symbol:String(i+1).padStart(6,'0')}));
 for(const task of tasks){
  const x=fixture();x.snapshot.rows.splice(3,1);
  task.universeHistory=[{...member(),symbol:task.symbol}];
  fs.writeFileSync(path.join(cacheRoot,task.symbol+'.json'),JSON.stringify(x.snapshot));
 }
 fs.writeFileSync(path.join(cacheRoot,'000061.json'),'not-in-plan');
 fs.writeFileSync(path.join(root,'plan.json'),JSON.stringify({schemaVersion:1,from,to:'last-closed',tasks}),{mode:0o600});
 const r=auditCachePlan({root,cacheRoot,asOf:Date.parse('2026-12-12T10:00:00+08:00')});
 assert.equal(r.rows.length,60);
 for(const row of r.rows){
  assert.equal(row.to,'2026-12-11');assert.deepEqual(row.missing,[dates[3]]);
  assert.equal(row.unknown.length,20);assert.equal(row.canRequest,false);
 }
});
