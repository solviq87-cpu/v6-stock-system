'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=process.cwd();
const {createPaperApplicationService}=require(path.join(src,'src/core/paper-application-service'));
const dir=path.join(process.env.P,'data','precision');
const file=path.join(dir,'pool.json');
const now=Date.parse('2026-11-05T10:00:00+08:00');
const make=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:day=>day==='2026-11-05'},maxParticipationPct:1});
const app=make();app.adoptLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
const order={orderId:'research-order',symbol:'600000',side:'buy',quantity:100,limitPrice:10.004,tradeDate:'2026-11-05'};
const q={symbol:'600000',tradeDate:'2026-11-05',timestamp:now-30000,quoteAt:now-30000,receivedAt:now-1000,
  source:'simulated',quoteSource:'fixture-provider',suspended:false,tradable:true,volumeUnit:'shares',volume:10000,price:10.002,lowerLimit:9,upperLimit:11};
app.submit(order);
const b=app.fill(order.orderId,'fill-one',q);
const read=make().read(),event=read.account.events[0];
assert.equal(read.orders[order.orderId].order.limitPrice,order.limitPrice);
console.log(JSON.stringify({offlineControlled:true,limit:read.orders[order.orderId].order.limitPrice,price:event.price,fee:event.fee,gross:event.gross,executionKind:event.fillEvidence?.executionKind}));
