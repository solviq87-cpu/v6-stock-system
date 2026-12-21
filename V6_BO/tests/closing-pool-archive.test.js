'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createClosingPoolArchive,closingPoolDetails}=require('../src/core/closing-pool-archive');
const {emUrl}=require('../src/research/shortline-market-backfill');
const day='2026-12-18',prior='2026-12-17',at=Date.parse(day+'T15:45:00+08:00');
const down={n:'甲',c:'600001',p:9000,zdp:-10,days:2,oc:1,lbt:150000};
const yesterday={n:'乙',c:'600002',p:11000,ztp:11000,zdp:10,ylbc:1};
function packet(kind,row=kind==='down'?down:yesterday){
 return {url:emUrl(day,kind),knownAt:at,j:{rc:0,data:{qdate:20261218,pool:[row],tc:1}}};
}
function fixture(t,options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pool-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const open=()=>createClosingPoolArchive(dir,{clock:()=>at,canPersist:()=>true,...options});
 return {open,dir,a:open()};
}
test('one physical request per pool, durable receipt and no overwriting an earlier observation',async t=>{
 let n=0;
 const {a,open,dir}=fixture(t,{request:async()=>{n++;return {raw:Buffer.from(JSON.stringify(packet('down').j))};}});
 await Promise.all(Array.from({length:12},()=>a.collect(day,'down')));
 const b=open();
 assert.deepEqual(await b.collect(day,'down'),packet('down'));
 assert.equal(n,1);
 assert.deepEqual(b.store(day,'down',packet('down',{...down,days:5})),packet('down'));
 const file=path.join(dir,day+'.down.json');
 fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('"days":2','"days":3'));
 assert.throws(()=>b.load(day,'down'),/校验失败/);
});
test('reject wrong dates, duplicate identities, conflicting evidence and future snapshots',t=>{
 const {a}=fixture(t);
 for(const change of [p=>p.j.data.qdate=20261217,p=>p.j.data.pool.push(down)&&p.j.data.tc++,
   p=>p.j.data.pool[0]={...down,conflict:true},p=>p.knownAt++,p=>p.url=emUrl(day,'yesterday')]){
  const p=packet('down');change(p);assert.throws(()=>a.store(day,'down',p));
 }
 assert.equal(a.load(day,'down'),null);
});
test('one damaged pool cannot erase another or turn absent inputs into zero',async t=>{
 const {checkedSupplement}=await import('../public/nova/review-pool-contract.mjs');
 const {a}=fixture(t);
 a.store(day,'down',packet('down'));a.store(day,'yesterday',packet('yesterday'));
 const report={down:1,sealed:{tradeDate:day,totalCount:1,complete:true,source:'eastmoney',records:[{symbol:yesterday.c,consecutiveLimits:2}]}};
 const rows=[down,yesterday].map(r=>({name:r.n,code:r.c,price:r.p/1000,pct:r.zdp,quoteSource:'tencent',tradeDate:day,
   quoteAt:at,receivedAt:at,canTrade:false,canNotify:false}));
 const pair={day,knownAt:at,items:[{code:yesterday.c,limitUp:true,limitUpDays:2}]};
 const read=()=>closingPoolDetails(a,report,{observations:()=>rows},prior,pair);
 pair.supplement=read();
 assert.equal(checkedSupplement(pair,'down').count,1);
 assert.equal(checkedSupplement(pair,'yesterday').promotion.stages[0].promoted,1);
 const late=structuredClone(pair);
 const extra=late.supplement.down;
 extra.receivedAt=extra.knownAt=at+5000;
 assert.equal(checkedSupplement(late,'down').count,1);
 extra.items[0].receivedAt=at+1;
 assert.ok(checkedSupplement(late,'down').issue);
 assert.equal(checkedSupplement(late,'yesterday').count,1);
 late.knownAt=extra.knownAt=extra.items[0].receivedAt=extra.items[0].quoteAt=Date.parse('2026-12-19T00:00:00+08:00');
 assert.ok(checkedSupplement(late,'down').issue);
 pair.supplement.yesterday.promotion.stages[0].promoted=0;
 assert.ok(checkedSupplement(pair,'yesterday').issue);
 rows[0].price++;
 pair.supplement=read();
 assert.ok(checkedSupplement(pair,'down').issue);
 assert.equal(checkedSupplement(pair,'yesterday').count,1);
});
