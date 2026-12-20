'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {review}=require('../src/server/shortline-close');
const day='2026-12-18',priorDay='2026-12-17',now=Date.parse(day+'T19:00:00+08:00');
function input(){
 const records=[];
 for(let t=Date.parse(day);records.length<21;t-=86400000){
  const d=new Date(t);
  if(d.getUTCDay()%6)records.unshift({tradeDate:d.toISOString().slice(0,10),shanghaiClose:3000});
 }
 const benchmark={records,source:'tencent-index',symbol:'sh000001',rawHash:'a'.repeat(64),retrievedAt:now};
 const market=[priorDay,day].map((date,i)=>({date,structurePools:[{
   date,previousDay:i?priorDay:'2026-12-16',provider:'ths-backfill',knownAt:now,source:'同花顺涨停聚焦',
   scope:'同花顺沪深主板、创业板和科创板池',complete:true,totalCount:1,sealed:[{code:'60000'+i}]
 }]}));
 return [{day,priorDay,snapshotId:'a'.repeat(24),knownAt:now,benchmark},
  {ok:true,readReceipt:{sha256:'b'.repeat(64),revision:2},state:{revision:2,scope:'live',market}},now];
}
test('a verified zero overlap and a flat moving average do not imply a missing sample',()=>{
 const result=review(...input());
 assert.equal(result.strongPositiveRate,0);
 assert.equal(result.timing.pass,false);
 assert.equal(result.cycle.stage,'冰点期');
 assert.equal(result.canTrade,false);
 assert.equal(result.snapshotRetained,false);
 assert.equal(result.candidates,undefined);
});
test('different scopes, incomplete or conflicting pools and missing index days fail closed',()=>{
 for(const alter of [
   (p)=>p.source='东方财富',(p)=>p.provider='eastmoney',(p)=>p.complete=false,(p)=>p.scope='其他范围',
   (p)=>p.totalCount=2,(p)=>p.knownAt++,(p)=>{p.sealed.push(p.sealed[0]);p.totalCount++;},
   (p,s)=>s.benchmark.records.splice(5,1),(p,s)=>s.benchmark.records[4].shanghaiClose=null,
   (p,s)=>s.benchmark.records[5].tradeDate='2026-12-05',(p,s)=>s.priorDay='2026-12-16',
   (p,s,a)=>a.state.scope='demo',(p,s,a)=>a.readReceipt.revision++,
   (p,s,a)=>a.state.market[1].structurePools.push(p)
 ]){
   const [s,a]=input();
   alter(a.state.market[1].structurePools[0],s,a);
   assert.equal(review(s,a,now),null,String(alter));
 }
});
