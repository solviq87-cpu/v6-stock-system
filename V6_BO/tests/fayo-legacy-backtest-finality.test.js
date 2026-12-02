'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSettledDailyResearchFilter}=require('../src/core/kline-source-continuity');
const {assessDailyBarFinality}=require('../src/core/a-share-calendar');
const at=time=>Date.parse('2026-12-01T'+time+':00+08:00');
const dates=['2026-11-29','2026-11-30','2026-12-01','2026-12-02'];
test('legacy research cutoff equals original daily finality gate across receipt and clock boundaries',()=>{
 for(const now of [at('00:01'),at('10:30'),at('15:09'),at('15:10'),at('16:00')]){
  for(const receivedAt of [undefined,null,0,false,'bad',at('10:30'),at('15:09'),at('15:10'),at('15:30'),at('16:01'),at('10:30')-86400000]){
   const rows=dates.map(date=>({date,pct:8}));
   const got=createSettledDailyResearchFilter(now)({rows,receivedAt});
   assert.deepEqual(got,rows.filter(row=>assessDailyBarFinality(row.date,{observedAt:receivedAt,now}).usable),JSON.stringify({now,receivedAt}));
  }
 }
});
test('legacy research rejects malformed ordering, invalid calendar labels and declared incompatible bars',()=>{
 const filter=createSettledDailyResearchFilter(at('16:00'));
 for(const rows of [[{date:'2026-02-30'}],[{date:'2026-11-30'},{date:'2026-11-30'}],[{date:'2026-12-01'},{date:'2026-11-30'}]])assert.deepEqual(filter({rows}),[]);
 assert.deepEqual(filter({rows:[{date:'2026-11-30'}],frequency:'1m'}),[]);
});
test('legacy research never upgrades unfinished row evidence or changes input rows and pct fields',()=>{
 const filter=createSettledDailyResearchFilter(at('16:00'));
 const prior={date:'2026-11-30',pct:0},last={date:'2026-12-01',pct:8,receivedAt:at('10:30')};
 const rows=[prior,last];assert.deepEqual(filter({receivedAt:at('15:30'),rows}),[prior]);assert.equal(rows.length,2);assert.equal(last.pct,8);
 assert.deepEqual(filter({receivedAt:at('15:30'),rows:[prior,{...last,receivedAt:at('15:30'),finalized:false}]}),[prior]);
 assert.deepEqual(filter({receivedAt:at('15:30'),rows:[prior,{...last,receivedAt:at('15:30')}]}),[prior,{...last,receivedAt:at('15:30')}]);
 assert.deepEqual(filter({receivedAt:at('15:30'),observedAt:at('10:30'),rows:[prior,{...last,receivedAt:at('15:30')}]}),[prior]);
 assert.deepEqual(filter({receivedAt:at('15:30'),complete:false,rows:[prior,{date:'2026-12-01',pct:8}]}),[prior]);
 assert.deepEqual(filter({receivedAt:at('15:30'),rows:[{...prior,finalized:false},{date:'2026-12-01',pct:8}]}),[]);
});
