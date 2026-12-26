'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
const extract=n=>src.match(new RegExp('(?:async )?function '+n+'\\([^\\n]+?\\{[\\s\\S]*?\\n\\}'))[0];
const parse=s=>Date.parse(s+'+08:00');
function setup(time){
 const ctx={now:parse(time),calls:0,bar:'2026-12-17',pool:null,require:require('node:module').createRequire(require.resolve('../server.js'))};
 ctx.Date=class extends Date {static now(){return ctx.now;} constructor(...a){super(...(a.length?a:[ctx.now]));}};
 ctx.isTradeDay=d=>![0,6].includes(d.getUTCDay())&&d.toISOString().slice(0,10)!=='2026-10-01';
 ctx.em={fetchKline:async()=>{ctx.calls++;return {rows:[{date:ctx.bar}]};},fetchZTPoolLatestDay:async()=>ctx.pool};
 vm.runInNewContext([extract('marketDisplaySession'),extract('prevTradeDay'),extract('lastTradeDay'),src.slice(src.indexOf('let _dataDay ='),src.indexOf('\n}',src.indexOf('async function dataTradeDay()'))+2),'this.ok=()=>_dataDayOk;'].join('\n'),ctx);
 return ctx;
}
test('midnight, auction, opening, lunch, resumption and close require a new clock probe',async()=>{
 for(const [before,after] of [['2026-12-17T23:59','2026-12-18T00:01'],...['09:15','09:25','09:30','11:30','13:00','15:00'].map(t=>{const s='2026-12-18T'+t;return [new Date(Date.parse(s+'Z')-60000).toISOString().slice(0,16),s]})]){
  const c=setup(before);await c.dataTradeDay();await c.dataTradeDay();assert.equal(c.calls,1);
  c.now=parse(after);await c.dataTradeDay();assert.equal(c.calls,2,after);
 }
});
test('failed or implausible provider dates cannot certify a weekend, holiday, future or pre-open day',async()=>{
 for(const [time,bad,previous] of [['2026-12-19T10:00','20261219','2026-12-18'],['2026-10-01T10:00','20261001','2026-09-30'],['2026-12-18T08:59','20261218','2026-12-17'],['2026-12-18T10:00','20261221','2026-12-18']]){
  const c=setup(time);c.bar='2026-02-30';c.pool=bad;
  assert.equal(await c.dataTradeDay(),previous);assert.equal(c.ok(),false);
 }
});
test('concurrent day reads join one pair of providers and a clock rollback cannot hit cache',async()=>{
 const c=setup('2026-12-18T10:03');c.pool='20261218';
 assert.deepEqual(await Promise.all(Array.from({length:8},()=>c.dataTradeDay())),Array(8).fill('2026-12-18'));
 assert.equal(c.calls,1);c.now-=1000;c.pool=null;await c.dataTradeDay();assert.equal(c.calls,2);
});
test('late previous session cannot overwrite an opening publication',async()=>{
 const c=setup('2026-12-18T09:24');let resolve;
 c.em.fetchKline=()=>new Promise(r=>{resolve=r});
 const old=c.dataTradeDay();c.now=parse('2026-12-18T09:30');
 c.em.fetchKline=async()=>({rows:[{date:'2026-12-18'}]});
 assert.equal(await c.dataTradeDay(),'2026-12-18');
 resolve({rows:[{date:'2026-12-17'}]});await assert.rejects(old,/时段/);
 assert.equal(await c.dataTradeDay(),'2026-12-18');assert.equal(c.ok(),true);
});
test('lagging source date recovers on existing sector cadence, normal cache remains shared',async()=>{
 const c=setup('2026-12-18T09:31');
 const ttl=require('../src/core/refresh-cadence').SOURCE_CADENCE_MS['industry-flow'];
 assert.equal(await c.dataTradeDay(),'2026-12-17');
 c.pool='20261218';c.now+=ttl-1;assert.equal(await c.dataTradeDay(),'2026-12-17');
 c.now++;assert.equal(await c.dataTradeDay(),'2026-12-18');
 c.now+=2*ttl;await c.dataTradeDay();assert.equal(c.calls,2);
});
