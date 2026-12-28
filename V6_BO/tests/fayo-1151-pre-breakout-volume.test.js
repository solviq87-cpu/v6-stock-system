'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {preBreakoutVolume}=require('../src/core/pre-breakout-volume');
const code='600001',day='2026-11-26',now=Date.parse(day+'T10:00:00+08:00');
function previousTradeDay(date){
 const d=new Date(date);
 do{d.setUTCDate(d.getUTCDate()-1);}while([0,6].includes(d.getUTCDay()));
 return d.toISOString().slice(0,10);
}
function input(){
 const rows=[{date:day,volume:1,amount:1,complete:false}];
 for(let i=0;i<20;i++)rows.unshift({date:previousTradeDay(rows[0].date+'T12:00:00+08:00'),
   volume:i<5?100:200,amount:1e7,close:10,open:10,high:11,low:9,complete:true});
 const snapshot={code,src:'em',receivedAt:now-1000,frequency:'1d',volumeUnit:'lots',sharesPerLot:100,
   amountUnit:'CNY',amountMethod:'reported'};
 return {stock:{code,amount:1.5e7,amountUnit:'CNY',amountMethod:'reported'},rows,
   meta:{snapshot,cacheLayer:'memory'},previousTradeDay,now};
}
test('POOL17 reported daily amounts and prior twenty completed share volumes are independent',()=>{
 const data=input(),v=preBreakoutVolume(data);
 assert.equal(v.volRatio,1.5);
 assert.equal(v.contraction.contracted,true);
 assert.equal(v.contraction.recent5Shares,50000);
 assert.equal(v.contraction.prior15Shares,300000);
 assert.equal(v.contraction.end,'2026-11-25');
 data.rows.pop();
 assert.deepEqual(preBreakoutVolume(data),v);
 data.rows.at(-1).volume=600;
 assert.equal(preBreakoutVolume(data).contraction.contracted,false);
 assert.equal(preBreakoutVolume(data).volRatio,1.5);
 data.rows.at(-1).volume=100;
 data.meta.snapshot.amountMethod='close-times-volume-estimate';
 assert.equal(preBreakoutVolume(data).volRatio,null);
 assert.equal(preBreakoutVolume(data).contraction.contracted,true);
});
test('POOL17 invalid measurement, gap, wrong stock and future clock cannot prove contraction',()=>{
 for(const mutate of [x=>x.rows.splice(4,1),x=>x.rows[2].date=x.rows[1].date,x=>x.rows[2].volume=0,
   x=>x.rows[10].code='600003',x=>x.rows[12].firstKnownAt=now+1,x=>x.rows[13].receivedAt=now+1,
   x=>x.rows[1].volumeStatus='estimated',x=>x.rows[1].volumeUnit='shares',x=>x.rows[15].withdrawn=true,
   x=>x.rows[16].complete=false,x=>x.rows[16].suspended=true,x=>x.meta.snapshot.volumeUnit='unknown',
   x=>x.meta.snapshot.receivedAt=now+1,x=>x.meta.snapshot.volumeStatus='invalid',x=>x.previousTradeDay=null]){
  const data=input();mutate(data);
  const detail=preBreakoutVolume(data).contraction;
  assert.equal(detail.status,'unavailable',String(mutate));assert.equal(detail.contracted,null);
 }
 for(const patch of [{amountStatus:'estimated'},{amountStatus:'conflict'},{amountUnit:'USD'},{amountConflict:true}]){
  const data=input();Object.assign(data.stock,patch);
  assert.equal(preBreakoutVolume(data).volRatio,null);
  assert.equal(preBreakoutVolume(data).contraction.status,'observed');
 }
});

test('POOL17 card distinguishes an amount multiple from decreasing share volume and rechecks identity',async()=>{
 const {stockCardFieldLines}=await import('../public/nova/market.js');
 const {volRatio,contraction}=preBreakoutVolume(input());
 const row={code,volRatio,volRatioBasis:'reported-amount',contraction,quoteAt:now-300};
 const display=patch=>stockCardFieldLines({...row,...patch},now).join(' ');
 assert.match(display({}),/成交额 \/ 前5日均额 1\.50 倍/);
 assert.doesNotMatch(display({}),/量比/);
 assert.match(display({}),/近5日共 50000 股，前15日共 300000 股 · 近5日均量缩小/);
 for(const patch of [{code:'600002'},{receivedAt:now+1},{end:day},{recent5Shares:0},
    {contracted:false},{status:'unavailable'}]){
  const view=display({contraction:{...contraction,...patch}});
  assert.match(view,/缩量未判定/);assert.doesNotMatch(view,/均量缩小/);
 }
});
