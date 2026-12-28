'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {validDate,recentCloseDays,archivedDays,selectedClose}=require('../src/core/close-review-history');
const fri='2026-11-20',thu='2026-11-19',wed='2026-11-18';
const days=[fri,thu,wed,'2026-11-17','2026-11-16','2026-11-13'];
const previousDay=day=>days[days.indexOf(day)+1];
const opts={latest:fri,recent:recentCloseDays(fri,previousDay),previousDay,seatsReady:true};

test('recent sessions come from the exchange calendar, disk enumeration ignores future and nonregular files',t=>{
 assert.deepEqual(opts.recent,days.slice(0,5));assert.equal(validDate('2026-02-30'),false);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-close-list-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const d of [wed,fri,'2026-11-21','2026-11-23','2026-11-08','2026-02-30'])fs.writeFileSync(path.join(dir,d+'.json'),'{}');
 fs.symlinkSync(path.join(dir,wed+'.json'),path.join(dir,thu+'.json'));
 assert.deepEqual(archivedDays([dir,dir],fri,d=>days.includes(d)),[fri,wed]);
});
test('independent day requests keep source totals, confirmed zero, corrections and wrong-day responses separate',async()=>{
 let losses=2;const calls=[];
 const readCore=Object.assign(async (day,prior)=>{calls.push([day,prior]);return {day,down:day===fri?losses:0};},{retained:()=>null});
 const readStudy={peek:()=>null,refresh:async day=>({day,index:{day}})};
 const run=d=>selectedClose({...opts,day:d,readCore,readStudy});
 assert.deepEqual((await Promise.all([run(fri),run(thu)])).map(r=>[r.day,r.down,r.dabanke.day]),[[fri,2,fri],[thu,0,thu]]);
 losses=8;assert.equal((await run(fri)).down,8);
 assert.deepEqual(calls.slice(0,2),[[fri,thu],[thu,wed]]);
 const wrong=Object.assign(async()=>({day:fri,down:9}),{retained:()=>({day:fri,down:9})});
 assert.equal(await selectedClose({...opts,day:thu,readCore:wrong,readStudy:{peek:()=>({day:fri}),refresh:async()=>({day:fri})}}),null);
 assert.equal(await run('2026-11-23'),null);assert.equal(await run('../2026-11-20'),null);
});
test('past the backfill window, valid dated receipts survive outages and unknown dates start no requests',async()=>{
 const ancient='2026-09-01';let reads=0;
 const readCore=Object.assign(async()=>{reads++;throw Error('offline');},{retained:d=>d===ancient?{day:d,down:0}:null});
 const readStudy={peek:()=>null,refresh:async()=>{reads++;throw Error('offline');}};
 assert.equal((await selectedClose({...opts,day:ancient,readCore,readStudy})).down,0);
 assert.equal(await selectedClose({...opts,day:'2026-08-31',readCore,readStudy}),null);assert.equal(reads,0);
});
test('observed close conditions change with the actual K line and reject a future receipt',async()=>{
 const {dailyConditions}=await import('../public/nova/tactics-view.js');
 const bars=[{date:wed,close:10,open:10,high:10,low:10},{date:thu,close:10,open:10,high:10,low:10},
   {date:fri,close:11,open:10.7,high:11,low:10}];
 const close=Date.parse(fri+'T15:10:00+08:00');
 assert.equal(dailyConditions(bars,thu,close)[0].hit,false);
 assert.equal(dailyConditions(bars,fri,close)[0].hit,true);
 assert.deepEqual(dailyConditions(bars,fri,close-3600000),[]);
 assert.deepEqual(dailyConditions([...bars.slice(0,-1),{...bars.at(-1),knownAt:close+1}],fri,close),[]);
 assert.deepEqual(dailyConditions(bars,'2026-11-23',close),[]);
});

test('a slow supplementary provider cannot delay a dated receipt or replace it with another day',async()=>{
 let finish;
 const slow=new Promise(resolve=>{finish=resolve;});
 const readCore=Object.assign(()=>slow,{retained:()=>null});
 const readStudy={peek:()=>null,refresh:async day=>({day,index:{day}})};
 const first=await selectedClose({...opts,day:thu,readCore,readStudy,serveAfterMs:5});
 assert.equal(first.refreshPending,true);assert.equal(first.dabanke.day,thu);assert.equal(first.down,undefined);
 finish({day:thu,down:3});
 const next=await selectedClose({...opts,day:thu,readCore,readStudy,serveAfterMs:5});
 assert.equal(next.down,3);assert.equal(next.refreshPending,undefined);
});


test('L20/L21 dated pool rejection survives aggregation and the combined close-review view',async()=>{
 const denial={day:thu,sealed:true,broken:true,previousSealed:true,archiveUnavailable:false};
 let rejected=true;
 const readCore=Object.assign(async()=>rejected?{day:thu,poolRejections:denial}:{
  day:thu,sealed:{tradeDate:thu,complete:true,totalCount:0,records:[]},down:0},
  {retained:()=>null,denials:day=>rejected&&day===thu?denial:null});
 const index={day:thu,mode:'收盘',knownAt:Date.parse(thu+'T19:00:00+08:00'),
  ecology:[{label:'当日封板',success:1,total:2},{label:'连板晋级',success:1,total:2}],
  tiers:[{name:'2进3',success:1,total:2,members:[{code:'600001',name:'a',status:'封住'},{code:'600002',name:'b',status:'炸板'}]}]};
 const study={day:thu,index,knownAt:index.knownAt};
 const readStudy={peek:()=>study,refresh:async()=>study};
 const {retainedClose}=require('../src/core/close-review-history');
 const retained=retainedClose(thu,readCore,readStudy,wed);
 assert.equal(retained.poolRejections.sealed,true);assert.equal(retained.sealed,null);
 const report=await selectedClose({...opts,day:thu,readCore,readStudy});
 assert.equal(report.poolRejections.broken,true);assert.equal(report.sealRate,null);
 assert.equal(report.dabanke,study);
 const {cloudReport}=await import('../public/nova/close-review.js');
 const view=cloudReport({closeSession:{day:thu}},report);
 assert.deepEqual(view.rows,[]);assert.equal(view.broken,null);assert.equal(view.promotion,null);
 assert.ok(view.stats.some(r=>r[0]==='封板率'&&r[1]==='待核验'));
 assert.equal(view.dabanke,study);
 rejected=false;
 const fresh=await selectedClose({...opts,day:thu,readCore,readStudy});
 assert.equal(fresh.sealed.totalCount,0);assert.equal(fresh.poolRejections,undefined);
 const ordinary=cloudReport({closeSession:{day:thu}},{day:thu,dabanke:study});
 assert.equal(ordinary.rows.length,1);assert.equal(ordinary.broken.length,1);
});

test('RT008 a stalled cold read is unavailable until actual dated evidence arrives',{timeout:1000},async()=>{
 let retained=null;
 const readCore=Object.assign(()=>new Promise(()=>{}),{retained:()=>retained});
 const readStudy={peek:()=>null,refresh:()=>new Promise(()=>{})};
 const run=()=>selectedClose({...opts,day:fri,readCore,readStudy,serveAfterMs:3,maxWaitMs:25});
 assert.equal(await run(),null);
 retained={day:fri,down:0};
 assert.deepEqual(await run(),{day:fri,down:0,dabanke:null,refreshPending:true});
});
