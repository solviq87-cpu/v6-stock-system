'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const createHoldings=require('../holdings');
const code='000001';
function fixture(){
 const state={now:Date.parse('2026-12-23T14:05:00+08:00'),fetches:0,secondary:0,quotes:[],stocks:[]};
 const quote=(patch={})=>({code,name:'隔离样本',price:10,pct:0,mainInflow:0,mainPct:0,
  quoteAt:state.now,receivedAt:state.now,quoteSource:'eastmoney',quoteMode:'public-live-unverified',
  canNotify:true,canTrade:true,...patch});
 const book={capital:100000,items:[{code,name:'隔离样本',cost:10,shares:1000}]};
 const fs={readFileSync:file=>file.endsWith('holdings.json')?JSON.stringify(book):'{}',existsSync:()=>false};
 const svc=createHoldings({fs,path,dir:'/synthetic-holding-only',nowDate:()=>new Date(state.now),
  isReplica:()=>false,isContinuousTrading:()=>true,
  S:{stocks:state.stocks,klines:new Map([[code,{rows:Array.from({length:5},()=>({close:10,high:10}))}]])},
  em:{fetchBatchSnapshot:async()=>{state.fetches++;return state.quotes;},fetchThsActiveBatch:async()=>{state.secondary++;return [];}},
  sseSend(){},sseSendEdit(){},pushAll(){assert.fail('display read sent a notification');}});
 const focus=rows=>svc.collectFocus([],svc.reserveFocus(new Set(),1),async()=>rows);
 return {state,svc,quote,focus,read:()=>svc.readForDisplay({waitForValuation:true})};
}
function unknown(book){
 assert.equal(book.valuationStatus,'incomplete');
 assert.equal(book.summary.positionPct,null);
 assert.equal(book.items[0].price,null);
 assert.equal(book.items[0].quoteQuality.canNotify,false);
 assert.ok(!book.items[0].acts.some(a=>a.urgent));
}

test('a private focus update replaces both cached safety and a cached stop without changing the declaration',async()=>{
 const {state,svc,quote,focus,read}=fixture(),revision=svc.declarationRevision();
 for(const price of [10,9,10]){
  assert.deepEqual(await focus([quote({price})]),[]);
  const [a,b]=await Promise.all([read(),read()]);
  for(const x of [a,b]){
   assert.equal(x.items[0].price,price);
   assert.equal(x.items[0].acts.some(a=>a.type==='止损'),price===9);
   assert.equal(x.items[0].quoteQuality.quoteAgeMs,0);
  }
  assert.equal(svc.declarationRevision(),revision);
  state.now+=5000;
 }
 assert.equal(state.fetches,0);
});

for(const gap of ['missing','duplicate','conflict','withdrawn','expired']){
 test('a new focus receipt invalidates a cached mark despite a usable base tick: '+gap,async()=>{
  const {state,quote,focus,read}=fixture();
  await focus([quote()]);
  assert.equal((await read()).valuationStatus,'valued');
  state.now+=5000;
  state.stocks.push(quote());
  const patch={conflict:{sourceConflict:true},withdrawn:{withdrawnAt:state.now},
   expired:{quoteAt:state.now-15001}}[gap];
  await focus(gap==='missing'?[]:gap==='duplicate'?[quote(),quote({price:9})]:[quote(patch)]);
  unknown(await read());
  state.now+=5000;
  await focus([quote({price:9})]);
  assert.equal((await read()).items[0].price,9);
  assert.equal(state.fetches,0);
 });
}

test('an older pending calculation cannot publish its result after a new receipt',async()=>{
 const {state,svc,quote,focus,read}=fixture();
 const first=Promise.withResolvers();
 const oldTick=quote({price:9});
 const oldBatch=focus(first.promise),oldRead=svc.compute(true);
 await Promise.resolve();
 state.now+=5000;
 await focus([]);
 first.resolve([oldTick]);
 await oldBatch;
 assert.equal((await oldRead).valuationStatus,'pending');
 unknown(await read());
 assert.equal(state.fetches,0);
});

test('full-market cadence does not extend the age of a live risk decision',async()=>{
 const {state,quote,read}=fixture();
 state.stocks.push(quote({price:9}));
 assert.ok((await read()).items[0].acts.some(a=>a.type==='止损'));
 state.now+=15000;
 assert.equal((await read()).items[0].quoteQuality.canNotify,true);
 state.now++;
 const late=await read();
 assert.equal(late.summary.positionPct,null);
 assert.equal(late.items[0].quoteQuality.canNotify,false);
 assert.deepEqual(late.items[0].acts,[]);
 assert.equal(state.fetches,1);
});

for(const source of ['base','snapshot']){
 test('a late '+source+' fallback cannot reinstate a superseded or disputed tick',async()=>{
  for(const kind of ['withdrawal','conflict','duplicates','missing','newPrice']){
   const {state,quote,focus,read}=fixture();
   const old=quote({price:9});
   state.stocks.push(old);
   await focus([old]);
   assert.ok((await read()).items[0].acts.some(a=>a.type==='止损'));
   state.now+=5000;
   const rows={withdrawal:[quote({withdrawn:true})],conflict:[quote({sourceConflict:true})],
    duplicates:[quote(),quote({price:9})],missing:[],newPrice:[quote()]}[kind];
   await focus(rows);
   // The 5 s sharing window closed. The old base mark is still under 15 s.
   state.now+=5000;
   if(source==='snapshot')state.quotes.push({...old,receivedAt:state.now});
   unknown(await read());
   assert.equal(state.fetches,1);
  }
 });
}

test('a genuinely newer observation can recover after a failed focus request',async()=>{
 for(const source of ['base','snapshot']){
  const {state,quote,focus,read}=fixture();
  await focus([quote({withdrawn:true})]);
  state.now+=5000;
  (source==='base'?state.stocks:state.quotes).push(quote({price:9}));
  const book=await read();
  assert.equal(book.items[0].price,9);
  assert.ok(book.items[0].acts.some(a=>a.type==='止损'));
 }
});

test('a withdrawal at or beyond the completion clock bars the same tick after retries',async()=>{
 for(const lag of [0,1000]){
  const {state,quote,focus,read}=fixture();
  const deferred=Promise.withResolvers(),request=focus(deferred.promise);
  await Promise.resolve();
  state.now+=600;
  const quoteAt=state.now+lag;
  deferred.resolve([quote({quoteAt,receivedAt:quoteAt,withdrawn:true})]);
  await request;
  state.now+=5000;
  state.quotes.push(quote({quoteAt}));
  state.stocks.push(quote({quoteAt}));
  unknown(await read());
 }
});

test('a new receipt while a regular request is pending cancels old publication and secondary lookups',async()=>{
 const {state,quote,focus,read,svc}=fixture();
 const pending=Promise.withResolvers();
 state.quotes=pending.promise;
 const older=quote({price:9,mainInflow:null,mainPct:null});
 const slow=svc.compute(true);
 assert.equal(state.fetches,1);
 state.now+=5000;
 await focus([quote({withdrawn:true})]);
 pending.resolve([older]);
 assert.equal((await slow).valuationStatus,'pending');
 unknown(await read());
 assert.equal(state.secondary,0);
});

test('a long-running focus request cannot be overtaken by a cached missing valuation',async()=>{
 const {state,quote,focus,read}=fixture();
 const pending=Promise.withResolvers(),request=focus(pending.promise);
 state.now+=5000;
 const reading=read();
 await new Promise(resolve=>setImmediate(resolve));
 state.now+=500;
 pending.resolve([quote({price:9})]);
 await request;
 for(const book of [await reading,await read()]){
  assert.equal(book.items[0].price,9);
  assert.ok(book.items[0].acts.some(a=>a.type==='止损'));
 }
 assert.equal(state.fetches,0);
 assert.equal(state.secondary,0);
});
