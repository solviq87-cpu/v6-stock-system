'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {dashboardView,projectMarketCardQuotes}=require('../src/core/dashboard-view');
const {createPublishedMarketFixture}=require('./helpers/published-market-fixture');
const now=Date.parse('2026-11-16T14:00:01+08:00'),publishedAt=now-50,stock='600001';
const mode={observedAt:publishedAt,snapshotVersion:'a'.repeat(64),rows:[]};
const original={code:stock,price:8.25,pct:1,quoteAt:now-60000,priceBasis:'qfq',quoteSource:'tencent'};
const approved={code:stock,price:12,pct:0,quoteAt:now-800,receivedAt:now-500,tradeDate:'2026-11-16',
 quoteSource:'tencent',priceBasis:'unadjusted',canTrade:true,canNotify:true};
const payload={items:[original],status:'ready',count:1};
const batch=rows=>({stocksAt:publishedAt,stocksVersion:mode.snapshotVersion,stocks:rows});
const overlay=(rows,value=payload,kind='quant')=>projectMarketCardQuotes(kind,value,batch(rows),now);
const byCode=value=>value.items[0].currentCardObservation?.quote;
const ui=Promise.all([import('../public/nova/market.js'),import('../public/nova/market-evidence.js')]);

test('public research quotes reuse the candidate projector without disclosing the universe or altering the scan',()=>{
 const unrelated={...approved,code:'600002',price:84,internalHolding:'not sent'};
 const row={...approved,rawEvidence:'not part of the card quote'};
 const research=overlay([unrelated,row]),q=byCode(research);
 assert.deepEqual([q.price,q.pct,q.quoteAt,q.receivedAt,q.tradeDate,q.quoteSource,q.priceBasis],
  [12,0,row.quoteAt,row.receivedAt,'2026-11-16','tencent','unadjusted']);
 assert.deepEqual([q.canTrade,q.canNotify,q.verifiedLive],[false,false,false]);
 assert.deepEqual(q,dashboardView({...batch([unrelated,row]),candidatePool:[original]},null,now).rows[0].currentQuote);
 const {currentCardObservation,...rest}=research.items[0];
 assert.deepEqual(rest,original);assert.equal(research.count,1);
 assert.equal(currentCardObservation.baseQuote.quoteRecordId,q.quoteRecordId);
 assert.equal(payload.items[0].currentCardObservation,undefined);
 assert.doesNotMatch(JSON.stringify(research),/600002|internalHolding|not sent|rawEvidence/);
});

test('reject old, future, invalid, conflicted and uncommitted source receipts; keep private and closed payloads unchanged',()=>{
 for(const patch of [{quoteAt:now-15001},{quoteAt:now+1},{receivedAt:now-10},{sourceConflict:true},
  {withdrawn:true},{quoteStatus:'stale'},{fixture:true},{canTrade:false,canNotify:false},{quoteMode:'delayed'},{delayed:true},{isDelayed:true},
  {price:null},{priceBasis:'qfq'},{tradeDate:'2026-11-13'},{vendorQuoteAt:now-801}]){
  assert.equal(byCode(overlay([{...approved,...patch}])),null,JSON.stringify(patch));
 }
 for(const other of [{...approved,price:13},{...approved,pct:1},{...approved,receivedAt:now-10},{...approved,withdrawn:true}]){
  assert.equal(byCode(overlay([approved,other])),null);assert.equal(byCode(overlay([other,approved])),null);
 }
 assert.equal(byCode(overlay([{...approved,pct:null},approved,{...approved,pct:1}])),null);
 // A future/staged observation cannot replace the last publication.
 assert.equal(byCode(overlay([approved,{...approved,price:99,quoteAt:now-5,receivedAt:now-3}])).price,12);
 for(const k of ['wash','shortline','preseal','other'])assert.equal(overlay([approved],payload,k),payload);
 for(const patch of [{locked:true},{marketFrozen:true},{snapshotRetained:true},{needAuth:true},{status:'computing'},{items:Array(51).fill(original)}]){
  const value={...payload,...patch};assert.equal(overlay([approved],value),value);
 }
 assert.equal(projectMarketCardQuotes('quant',payload,{...batch([approved]),stocksVersion:null},now),payload);
});

test('dashboard and research cards show an original ten-minute basic quote without restoring realtime or rewriting a record',()=>{
 const row={...approved,quoteAt:now-600000,receivedAt:now-599000,canTrade:false,canNotify:false};
 const d=dashboardView({...batch([row]),candidatePool:[original]},null,now);
 const published=overlay([row]).items[0].currentCardObservation;
 const q=published.baseQuote;
 assert.deepEqual(d.rows[0].baseQuote,q);
 assert.deepEqual([q.code,q.price,q.pct,q.quoteAt,q.receivedAt,q.publishedAt,q.tradeDate,q.quoteSource,q.quoteAgeMs],
  [stock,12,0,row.quoteAt,row.receivedAt,publishedAt,row.tradeDate,row.quoteSource,600000]);
 assert.deepEqual([q.quoteStatus,q.quoteUse,q.canTrade,q.canNotify,q.verifiedLive],
  ['base-observation','display-only',false,false,false]);
 assert.match(q.quoteRecordId,/^[a-f0-9]{64}$/);
 assert.equal(q.volumeStats,undefined);
 assert.equal(published.quote,null);
 assert.equal(d.rows[0].currentQuote,null);
 assert.deepEqual([d.rows[0].price,d.rows[0].quoteAt,d.rows[0].priceBasis],[original.price,original.quoteAt,'qfq']);
 assert.equal(d.pushes.items[0].price,original.price);
 assert.equal(projectMarketCardQuotes('quant',payload,batch([row]),now+1).items[0].currentCardObservation.baseQuote,null);
});

test('basic quotes reject clocks outside the published session, contradictions and unsupported sources',()=>{
 const quoteAt=now-300000;
 const row={...approved,quoteAt,receivedAt:quoteAt+1000};
 const read=rows=>overlay(rows).items[0].currentCardObservation.baseQuote;
 assert.equal(read([row]).quoteAt,quoteAt);
 for(const patch of [{receivedAt:now-10},{sourceConflict:true},{withdrawn:true},{fixture:true},{delayed:true},
  {priceBasis:'qfq'},{tradeDate:'2026-11-13'},{vendorQuoteAt:quoteAt-1}]){
  assert.equal(read([{...row,...patch}]),null,JSON.stringify(patch));
 }
 for(const other of [{...row,price:13},{...row,pct:1},{...row,withdrawn:true}]){
  assert.equal(read([row,other]),null);
  assert.equal(read([other,row]),null);
 }
 const reopen=Date.parse('2026-11-16T13:00:10+08:00');
 const lunchtime={...approved,quoteAt:reopen-20000,receivedAt:reopen-19000};
 assert.equal(projectMarketCardQuotes('quant',payload,{...batch([lunchtime]),stocksAt:reopen-1},reopen).items[0].currentCardObservation.baseQuote,null);
 const closedCalendar=day=>{assert.equal(day,row.tradeDate);return false;};
 assert.equal(projectMarketCardQuotes('quant',payload,{...batch([row]),measureSession:closedCalendar},now).items[0].currentCardObservation.baseQuote,null);
});

test('card refuses superseded, contradictory or expired observations without overwriting historical prices',async()=>{
 const [{independentCardQuote},{projectCardPrices}]=await ui,card=overlay([approved]).items[0];
 const state={dashboard:mode,marketClock:{trading:true}};
 const read=(s=state,r=card,ts=now)=>projectCardPrices(r,independentCardQuote(s,r,ts),ts);
 const observed=read();
 assert.equal(observed.current.price,12);assert.equal(observed.current.pct,0);assert.equal(observed.record.price,8.25);
 assert.equal(observed.record.priceBasis,'qfq');assert.match(observed.record.status,/非当前行情/);
 assert.equal(read(state,card,approved.quoteAt+15000).current.price,12);
 assert.equal(read(state,card,approved.quoteAt+15001).current,null);
 assert.equal(read({...state,dashboard:{...mode,observedAt:publishedAt+1}}).current,null);
 assert.equal(read({...state,dashboard:{...mode,snapshotVersion:'b'.repeat(64)}}).current,null);
 assert.equal(read({...state,marketClock:{trading:false}}).current,null);
 assert.equal(read(state,{...card,code:'600099'}).current,null);
 assert.equal(read(state,{...card,quoteAt:now-100}).current,null);
 assert.equal(read(state,{...card,price:10,quoteAt:approved.quoteAt,priceBasis:'unadjusted'}).current,null);
 assert.equal(read({...state,dashboard:{...mode,rows:[{code:stock,currentQuote:{...byCode(overlay([approved])),price:14}}]}}).current,null);
 const newerAt=publishedAt+25;
 const publish=value=>byCode(projectMarketCardQuotes('quant',payload,{...batch([value]),stocksAt:newerAt},now));
 const contradictory=publish({...approved,price:13});
 assert.equal(read({...state,dashboard:{...mode,observedAt:newerAt,rows:[{code:stock,currentQuote:contradictory}]}}).current,null);
 const succeed=publish({...approved,price:13,quoteAt:approved.quoteAt+25,receivedAt:approved.receivedAt+25});
 assert.equal(read({...state,dashboard:{...mode,observedAt:newerAt,rows:[{code:stock,currentQuote:succeed}]}}).current.price,13);
});

test('original durable publisher reaches the existing authenticated public research APIs and Nova card readout',async t=>{
 const f=await createPublishedMarketFixture({researchCards:true});
 t.after(()=>f.close());
 const [{stockPriceReadout,rowsFrom}]=await ui;
 const routes=['quant-picks','auction-resonance','intraday-strong'];
 const priceIn=(row,state)=>{
  class LocalNode {
   constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];}
   append(...children){this.children.push(...children);}
   setAttribute(key,value){this.attrs[key]=value;}
   get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
  }
  const previous={Node:globalThis.Node,document:globalThis.document,now:Date.now};
  Object.assign(globalThis,{Node:LocalNode,document:{createElement:t=>new LocalNode(t),createTextNode:s=>new LocalNode('#text',s)}});
  Date.now=()=>f.now;
  try{
   const node=stockPriceReadout(row,{state});
   return ['current','record'].map(role=>node.children.find(n=>n.attrs['data-price-role']===role).textContent);
  }finally{
   for(const k of ['Node','document'])if(previous[k]===undefined)delete globalThis[k];else globalThis[k]=previous[k];
   Date.now=previous.now;
  }
 };
 assert.equal((await f.request('/api/mobile-digest','GET',null,f.viewerToken)).status,403);
 async function read(route,token=f.deviceToken){const r=await f.request('/api/'+route+'?board=all&max=20','GET',null,token);assert.equal(r.status,200);return r.body;}
 const initial=f.commit();
 assert.equal(initial.rows.find(r=>r.code===stock).price,14.56);
 assert.equal(initial.rows.find(r=>r.code===stock).pct,0);
 for(const [idx,route] of routes.entries()){
  const mobile=await read('mobile-digest'),desktop=await read('state',f.token);
  for(const frame of [mobile,desktop]){
   assert.equal(frame.dashboard.snapshotVersion,initial.snapshotVersion);
   assert.ok(!frame.dashboard.rows.some(r=>r.code===stock));
  }
  const result=await read(route),[row]=rowsFrom(result.items);
  assert.equal(result.count,1);assert.equal(row.code,stock);
  assert.equal(row.currentCardObservation?.snapshotVersion,initial.snapshotVersion);
  assert.equal(row.currentCardObservation?.quote?.quoteAt,initial.rows.find(r=>r.code===stock).quoteAt);
  assert.deepEqual(priceIn(row,mobile),priceIn(row,desktop));
  const [live,hist]=priceIn(row,mobile);
  assert.match(live,/14\.56.*0(?:\.00)?%/);assert.match(hist,new RegExp(['8\\.25','8\\.50','8\\.75'][idx]));
  assert.doesNotMatch(JSON.stringify(result.items),/600000|600002/);
 }
 assert.equal((await f.request('/api/wash-trend?board=all&max=20','GET',null,f.viewerToken)).status,403);
 const oldRow=rowsFrom((await read(routes[0])).items)[0];
 await f.publish({price:99,failWrite:true});
 assert.equal(f.receipt().saved,false);
 assert.equal((await read(routes[0])).items[0].currentCardObservation.snapshotVersion,initial.snapshotVersion);
 await f.publish({price:15.67});
 const nowState=await read('state');
 assert.notEqual(nowState.dashboard.snapshotVersion,initial.snapshotVersion);
 assert.match(priceIn(oldRow,nowState)[0],/待核验/);
 assert.match(priceIn((await read(routes[0])).items[0],nowState)[0],/15\.67/);
 f.advance(16000);
 const afterRealtimeWindow=(await read(routes[0])).items[0];
 assert.equal(afterRealtimeWindow.currentCardObservation.quote,null);
 assert.equal(afterRealtimeWindow.currentCardObservation.baseQuote.price,15.67);
 assert.equal(afterRealtimeWindow.currentCardObservation.baseQuote.quoteUse,'display-only');
 assert.equal(afterRealtimeWindow.price,oldRow.price);
 for(const mode of ['withdrawn','future','missing']){
  await f.publish({mode});
  const value=await read(routes[0]),state=await read('state');
  assert.equal(value.items[0].currentCardObservation.quote,null);
  assert.match(priceIn(value.items[0],state)[0],/待核验/);
  assert.match(priceIn(value.items[0],state)[1],/8\.25/);
 }
 f.advance(3600000);
 const frozen=await read(routes[0]);assert.equal(frozen.marketFrozen,true);
 assert.ok(frozen.items.every(item=>!Object.hasOwn(item,'currentCardObservation')));
});

test('card, detail and batch evaluator refer to the same original receipt without extending freshness',async()=>{
 const {quoteRecordId}=require('../src/core/quote-observation-view');
 const {stockMeasurements,latestQuote}=require('../src/core/stock-measurements');
 const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
 const row={...approved,turnover:3,amount:3e8,floatCap:9e9};
 const work=createMarketBatchEvidence({clock:()=>now,active:()=>true,readHistory:()=>new Map(),readFunds:()=>null,candidates:()=>[],prior:()=>null});
 await work.onBatch([row]);await work.finish();
 const ref=quoteRecordId(row);assert.match(ref,/^[a-f0-9]{64}$/);
 assert.equal(byCode(overlay([row])).quoteRecordId,ref);
 assert.equal(stockMeasurements(latestQuote([row],stock,now),null,{now}).quoteRecordId,ref);
 assert.equal(work.commit([row],mode.snapshotVersion,now).prepared.get(stock).quoteRecordId,ref);
 assert.notEqual(quoteRecordId({...row,receivedAt:row.receivedAt+1}),ref);
 assert.equal(quoteRecordId({...row,sourceConflict:true}),null);
 assert.equal(byCode(projectMarketCardQuotes('quant',payload,batch([row]),row.quoteAt+15001)),null);
});

test('arrival order cannot revive older stock prices across card and dashboard publications',async()=>{
 const [{independentCardQuote},{projectCardPrices}]=await ui;
 const quote=byCode(overlay([approved]));
 const make=(delta,age,price=11,quoteSource='tencent')=>({...quote,publishedAt:publishedAt+delta,quoteAt:approved.quoteAt-age,price,quoteSource});
 const read=(shared,local)=>{
  const state={dashboard:{observedAt:shared.publishedAt,rows:[{code:stock,currentQuote:shared}]},marketClock:{trading:true}};
  const card={...original,currentCardObservation:{publishedAt:local.publishedAt,snapshotVersion:mode.snapshotVersion,quote:local}};
  return projectCardPrices(card,independentCardQuote(state,card,now),now);
 };
 const late=make(20,1000);
 for(const x of [read(quote,late),read(late,quote)]){
  assert.notEqual(x.current?.price,11);
  assert.equal(x.record.price,8.25);
 }
 assert.equal(read(quote,late).current?.price,12);
 assert.equal(read(late,quote).current,null);
 for(const q of [make(20,0,11,'sina'),make(-20,0,11,'sina')]){
  const x=read(quote,q);
  assert.equal(x.current,null);assert.match(x.reason,/冲突/);
 }
 assert.equal(read({...quote,quoteRecordId:'f'.repeat(64)},quote).current,null);
});

test('a partial tick cannot hide two conflicting measurements at one source instant',()=>{
 const {latestQuote}=require('../src/core/stock-measurements');
 const a={...approved,turnover:0},partial={...approved,receivedAt:now-400},b={...approved,turnover:3,receivedAt:now-300};
 for(const rows of [[a,partial,b],[b,a,partial],[partial,b,a],[a,b,partial],[b,partial,a],[partial,a,b]]){
  const review={};
  assert.equal(latestQuote(rows,stock,now,review),null);
  assert.equal(byCode(overlay(rows)),null);
  assert.deepEqual(review.conflictFields,['turnover']);
  assert.deepEqual(review.observations.map(x=>x.turnover).sort(),[0,3]);
 }
 const newer={...partial,quoteAt:now-250,receivedAt:now-150};
 assert.equal(latestQuote([a,partial,b,newer],stock,now),newer);
 assert.equal(byCode(overlay([a,partial,b,newer])).turnover,null);
});
