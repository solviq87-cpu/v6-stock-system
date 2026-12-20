'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {page,summary,display}=require('../src/server/close-scan-runtime');
const {projectPair,shenzhenRows}=require('../src/core/dated-margin-pair');
const {pairedClosePrices}=require('../src/core/close-review-evidence');
const day='2025-03-03',at=Date.parse(day+'T15:15:00+08:00');
const prior='2025-02-28';
const sz={DIM_DATE:prior+' 00:00:00',XOB_MARKET_0001:'融资融券_深证',SCDM:'001',
 RZYE:1000000000000,RQYE:1000000000,RZRQYE:1001000000000};
const receipt={day,date:prior,sseAt:at,szAt:at,sz:{success:true,code:0,result:{data:[sz]}},
 sse:{pageHelp:{data:[{opDate:'20250228',rzye:sz.RZYE,rqylje:sz.RQYE,rzrqjyzl:sz.RZRQYE}]}}};
test('dated exchange summaries retain the original date, not the latest single exchange',()=>{
 const pair=projectPair(receipt,day,at+900000000);
 assert.equal(pair.totalBalance,2*sz.RZRQYE);
 assert.equal(pair.date,prior);
 assert.equal(pair.sourceQuoteAt,null);
 assert.equal(pair.canTrade,false);
 assert.equal(projectPair({...receipt,szAt:at+2},day,at),null);
 assert.equal(projectPair({...receipt,date:day},day,at),null);
 for(const change of [{RZYE:0},{RZRQYE:sz.RZRQYE+1},{SCDM:'002'},{synthetic:true},{DIM_DATE:'2025-03-04 00:00:00'}])
  assert.deepEqual(shenzhenRows({...receipt.sz,result:{data:[{...sz,...change}]}},day),[]);
 assert.deepEqual(shenzhenRows({...receipt.sz,result:{data:[sz,sz]}},day),[]);
});
test('paired close pools require independent agreement for every stock',()=>{
 const q={tradeDate:day,price:9.87,pct:3.1,quoteAt:at,receivedAt:at,quoteSource:'tencent',canTrade:false,canNotify:false,name:'甲',code:'600000'};
 const ctx={breadth:{day,knownAt:at},observations:()=>[q]};
 const sealed={source:'eastmoney',status:'observed-unverified',unit:'CNY',tradeDate:day,requestedDate:day,
  dateMatched:true,complete:true,partial:false,totalCount:1,records:[{symbol:q.code,name:q.name,price:q.price,changePct:q.pct}]};
 const r={day,source:'东方财富',sealed,broken:{...sealed,totalCount:0,records:[]},sealRate:1,
  poolPair:{compatible:true,originalPairReceivedAt:at,basis:'same-read-batch',canTrade:false}};
 assert.equal(pairedClosePrices(r,ctx,day).sealed,1);
 for(const change of [{broken:sealed},{sealed:{...sealed,partial:true}},{sealRate:0},{poolRejections:{sealed:true}}])
  assert.equal(pairedClosePrices({...r,...change},ctx,day),null);
 assert.equal(pairedClosePrices(r,{...ctx,observations:()=>[{...q,price:10}]},day),null);
});
test('score and match cursors cannot cross scopes or generations',async()=>{
 const {checkedPage,closeUrl}=await import('../public/nova/close-scan-panel.mjs');
 const items=Array.from({length:51},(_,i)=>({code:String(600000+i),rawScore:20,score:50,unknown:[5],hit:[{id:2,text:'缩量上涨'}],
  indicators:[],basis:{avail:84},receivedAt:at,historyReceivedAt:at,historyThrough:day,
  historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false}));
 const scan={items,candidates:items,day,knownAt:at,snapshotId:'a'.repeat(24),counts:{observed:51,roster:51,unobserved:0,
  evaluated:51,scored:51,prescreened:51,matched:51,outsideBoard:0,excludedByPolicy:0,invalidHistory:0,missingHistory:0,missingCapital:0}};
 const meta=summary(scan),path='/api/v6/matches',first=page(scan,'matches');
 assert.equal(checkedPage(path,meta,first).items[0].score,20);
 assert.equal(page(scan,'scores').items[0].score,50);
 assert.equal(page(scan,'scores',50,first.nextCursor).ok,false);
 assert.equal(page({...scan,snapshotId:'b'.repeat(24)},'matches',50,first.nextCursor).ok,false);
 assert.equal(checkedPage(path,meta,page(scan,'matches',50,first.nextCursor),50).items.length,1);
 for(const change of [{liveCertified:true},{asOf:at+1},{nextCursor:null},{items:items.slice(0,3)}])
  assert.throws(()=>checkedPage(path,meta,{...first,...change}));
 const state={closeScan:meta,marketClock:{trading:true},localCloseBreadth:{day}};
 assert.equal(closeUrl(path,state,day),null);
 assert.deepEqual(display(state,{day},scan),{});
});

test('label rollup only pairs real subsequent bars, never counts a terminal close',async()=>{
 const {closeLabels}=require('../src/core/close-labels');
 const {labelFacts}=await import('../public/nova/close-labels.mjs');
 const labels=closeLabels();
 labels.add({code:'600000',name:'甲'},[null,1,3,2,6].map((pct,i)=>({pct,
  date:['2025-02-25','2025-02-26','2025-02-27','2025-02-28',day][i],volume:100})));
 const r={...labels.report(),source:'dated-close-labels',snapshotId:'s',knownAt:at,day,ok:true,historicalOnly:true,canTrade:false,canNotify:false};
 assert.equal(r.hits,2);
 assert.equal(r.n,3);
 const meta={...r,counts:{evaluated:1}};
 assert.match(labelFacts(r,meta)[0],/2\/3/);
 assert.throws(()=>labelFacts({...r,hits:3},meta));
 assert.throws(()=>labelFacts({...r,snapshotId:'another'},meta));
});

test('unclassified boards and missing streaks cannot enter historical industry rank',()=>{
 const {datedMainline}=require('../src/core/close-review-evidence');
 const q={tradeDate:day,price:10,pct:10,quoteAt:at,receivedAt:at,quoteSource:'tencent',canTrade:false,canNotify:false,name:'甲',code:'600000'};
 const context={breadth:{day,knownAt:at},observations:()=>[q]};
 const row={symbol:q.code,name:q.name,price:q.price,changePct:q.pct,consecutiveLimits:2,industry:'电力'};
 const sealed={source:'eastmoney',status:'observed-unverified',unit:'CNY',tradeDate:day,requestedDate:day,
  dateMatched:true,complete:true,partial:false,totalCount:1,records:[row]};
 const r={day,source:'东方财富',sealed,broken:{...sealed,totalCount:0,records:[]},sealRate:1,
  poolPair:{compatible:true,originalPairReceivedAt:at,basis:'same-read-batch',canTrade:false}};
 const compute=({ztPool:[x]})=>({items:[{sector:x.sector,count:1,maxLb:x.limitUpCount,lbSum:x.limitUpCount}]});
 assert.equal(datedMainline(r,context,day,compute).top[0].points,4);
 row.industry='未知';assert.equal(datedMainline(r,context,day,compute),null);
 row.industry='电力';row.consecutiveLimits=null;assert.equal(datedMainline(r,context,day,compute),null);
});
