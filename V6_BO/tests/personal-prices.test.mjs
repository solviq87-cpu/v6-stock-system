import test from 'node:test';
import assert from 'node:assert/strict';
import {priceIndex,priceReadout} from '../public/nova/selection-prices.js';
import {priceBook,entryPrice} from '../src/selection/prices.js';
import {security} from '../src/server/personal-daily-store.js';
import {directory} from '../src/selection/directory.js';
const day='2026-12-25',code='600007',name=security(code).name;
const at=(time,date=day)=>Date.parse(date+'T'+time+'+08:00');
const tick=at('10:00:00'),now=tick+2000;
const raw=(quoteAt=tick)=>({code,name,tradeDate:day,priceBasis:'unadjusted',quoteSource:'tencent',quoteAt,
 receivedAt:quoteAt+1000,price:10.4,pct:4,preClose:10});
const book=(stocks=[raw()],t=now,marks=[])=>priceBook({day,stocks,stocksAt:stocks[0].receivedAt},t,marks);
const row={code,name,day,selectedAt:tick-10000,entry:entryPrice({...raw(tick-12000),price:10.2,pct:2},tick-12000,false)};
test('the same immutable price book serves every pool, current move and distinct entry change',()=>{
 const index=priceIndex(book(),day,now);
 assert.equal(directory.length,22);
 for(const pool of directory){
  const p=priceReadout({...row,label:pool.label},index,now);
  assert.equal(p.price,10.4);assert.equal(p.changePct,4);assert.equal(p.change,.4);
  assert.equal(p.entry.price,10.2);assert.equal(p.entry.changePct,2);
  assert.equal(+p.after.toFixed(4),1.9608);
 }
 assert.equal(priceReadout({...row,selectedAt:tick+1},index,now).after,null);
 assert.equal(priceReadout({...row,name:'错股'},index,now).price,undefined);
 assert.equal(priceReadout(row,index,tick+600001).state,'expired');
 assert.equal(priceReadout(row,index,tick+16000).state,'base');
});
test('neutral and down are real values; missing, disputes and stale ticks cannot fill them',()=>{
 const q=raw();
 for(const [price,pct] of [[10,0],[9,-10]]){
  const result=book([{...q,price,pct}])[0];assert.equal(result.change,price-10);assert.equal(result.changePct,pct);
 }
 assert.equal(book([{...q,preClose:null}])[0].changePct,null);
 assert.equal(book([{...q,pct:-1}])[0].status,'conflict');
 assert.equal(book([q,{...q,price:10,pct:0}])[0].status,'conflict');
 assert.equal(book([q],now,[[code,{quoteAt:tick,conflict:true}]])[0].status,'conflict');
 assert.equal(book([q],now+600000)[0].status,'expired');
 for(const extra of [{name:'错股'},{tradeDate:'2026-12-24'},{receivedAt:now+1},{priceBasis:'qfq'}])
  assert.deepEqual(book([{...q,...extra}]),[]);
 assert.equal(priceReadout({name,code,price:21.24,changePct:1.1429},new Map(),now).price,undefined);
});
test('only verified closing publication carries through weekend and pre-open, never to continuous trading',()=>{
 const close=at('15:10:01'),prices=book([raw(close)],at('18:00:00'));
 assert.equal(prices[0].status,'close');
 for(const [d,t] of [['2026-12-26','11:00:00'],['2026-12-27','09:00:00'],['2026-12-28','09:00:00']])
  assert.deepEqual(priceBook({day:d},at(t,d),[],{day,prices}),prices);
 const d='2026-12-28';
 assert.deepEqual(priceBook({day:d},at('09:30:00',d),[],{day,prices}),[]);
 assert.equal(book([raw(at('11:30:00'))],at('12:30:00'))[0].status,'lunch');
 assert.notEqual(book([raw(at('14:56:00'))],at('17:00:00'))[0].status,'close');
});
