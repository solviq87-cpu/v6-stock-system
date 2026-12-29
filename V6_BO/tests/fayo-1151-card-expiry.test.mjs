import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {projectCardPrices,cardQuoteExpiry} from '../public/nova/market-evidence.js';
import {independentCardBaseQuote,independentCardQuote} from '../public/nova/market.js';
const require=createRequire(import.meta.url);
const {dashboardView,projectMarketCardQuotes,projectDashboardFocus}=require('../src/core/dashboard-view');
const day='2026-12-29',now=Date.parse(day+'T10:02:00+08:00'),code='600000';
const version='a'.repeat(64),session=d=>d===day;
const quote={code,tradeDate:day,quoteSource:'tencent',price:10,priceBasis:'unadjusted',
 priceBasisNote:'unit test',canTrade:true,canNotify:true,priceStatus:'reported',volume:20,volumeUnit:'lots',
 quoteAt:now-1000,receivedAt:now-200};
function project(rows,readAt=now){
 const state={stocks:rows,stocksAt:now,stocksVersion:version,candidatePool:[{...quote,focused:true}],measureSession:session};
 const dashboard={...dashboardView(state,null,readAt,{measureSession:session}),trading:true};
 const screen={marketClock:{day,trading:true},dashboard};
 return {state,dashboard,screen,card:dashboard.rows[0],read:kind=>projectMarketCardQuotes(kind,{items:[{code}]},state,readAt).items[0]};
}
test('MD36 FD182 FD191 FD200 FD209 FD229 FD238 keep the earliest supplier deadline on identical copies',()=>{
 const bounded={...quote,feed:{quality:{validUntil:now+50}},expiresAt:now+200};
 const newerReceipt={...quote,receivedAt:now-100};
 for(const stocks of [[bounded,newerReceipt],[newerReceipt,bounded]]){
  const {card,read,screen}=project(stocks);
  assert.equal(card.currentQuote.validUntil,now+50);
  assert.equal(card.baseQuote.validUntil,now+50);
  for(const kind of ['quant','auction','intraday']){
   const item=read(kind);
   for(const key of ['quote','baseQuote']){
    const q=item.currentCardObservation[key];
    assert.equal(q.validUntil,now+50);
    assert.equal(q.canNotify,false);assert.equal(q.canTrade,false);assert.equal(q.verifiedLive,false);
    assert.equal(q.quoteAt,quote.quoteAt);assert.equal(q.receivedAt,newerReceipt.receivedAt);
    assert.equal(q.feed,undefined);
   }
   const current=independentCardQuote(screen,item,now);
   assert.equal(projectCardPrices(item,current,now+50).current.price,10);
   assert.equal(projectCardPrices(item,current,now+51).current,null);
   assert.equal(independentCardBaseQuote(screen,item,now+50).expiresAt,now+51);
   assert.equal(independentCardBaseQuote(screen,item,now+51),null);
  }
  const late=project(stocks,now+51);
  assert.equal(late.card.currentQuote,null);
  assert.equal(late.card.baseQuote,null);
  assert.equal(late.card.price,10);
  assert.equal(stocks.find(r=>r.feed).feed.quality.validUntil,now+50);
 }
});
test('MD36 no new quote can retroactively belong to an earlier stock publication',()=>{
 for(const patch of [{availableAt:now+1},{sourceReceipt:{quality:{knownAt:now+1}}}]){
  const {card,read}=project([{...quote,...patch}],now+5);
  assert.equal(card.currentQuote,null);assert.equal(card.baseQuote,null);
  assert.equal(read('quant').currentCardObservation.quote,null);
 }
});
test('MD36 display-only quotes reject malformed deadlines, retain records and never extend either age window',()=>{
 const {card,read,screen}=project([{...quote,validUntil:now+900000}]);
 assert.equal(projectCardPrices(card,card.currentQuote,now+14000).current.price,10);
 assert.equal(projectCardPrices(card,card.currentQuote,now+14001).current,null);
 assert.equal(independentCardBaseQuote(screen,read('auction'),now+599000).expiresAt,now+599001);
 assert.equal(independentCardBaseQuote(screen,read('auction'),now+599001),null);
 for(const value of [0,false,now-1,'pending',Number.MAX_SAFE_INTEGER]){
  const q={...card.currentQuote,validUntil:value};
  const {current,record}=projectCardPrices(card,q,now);
  assert.equal(record.price,10);assert.equal(current,null);
  const local=structuredClone(screen);
  local.dashboard.rows[0].baseQuote.validUntil=value;
  assert.equal(independentCardBaseQuote(local,{code},now),null);
 }
});
test('MD36 a focus tick carries a short deadline through the actual price cache and display projection',()=>{
 const server=require.resolve('../server.js'),source=readFileSync(server,'utf8');
 const {state,dashboard}=project([quote]);state.lastPx=new Map();
 const t=now+2500;
 const ctx={S:state,require:createRequire(server),Date:class extends Date{static now(){return t;}}};
 const i=source.indexOf('function ingestPx(rows)'),j=source.indexOf('function paperPrices()',i);
 assert(i>0&&j>i);
 vm.runInNewContext(source.slice(i,j),ctx);
 const fast={...quote,quoteAt:t-100,receivedAt:t-20,price:11,sourceReceipt:{quality:{expiresAt:t+200}}};
 ctx.ingestPx([fast]);
 assert.equal(state.lastPx.get(code).wireQuote.validUntil,t+200);
 const view=at=>projectDashboardFocus(dashboard,state,at,session).rows[0];
 const current=view(t).currentQuote;
 assert.equal(current.price,11);assert.equal(current.validUntil,t+200);
 assert.equal(projectCardPrices({code},current,t+200).current.price,11);
 assert.equal(projectCardPrices({code},current,t+201).current,null);
 assert.equal(view(t+201).currentQuote,null);
 assert.equal(view(t+201).baseQuote.price,10);
 assert.equal(view(t+201).price,10);
});
test('MD36 a shortened receipt on the same tick bounds both display slots without repainting an old price as current',()=>{
 const {state,dashboard}=project([quote]);
 const wire={...quote,validUntil:now+200};
 state.lastPx=new Map([[code,{p:wire.price,t:now,quoteAt:wire.quoteAt,receivedAt:wire.receivedAt,
   quoteSource:wire.quoteSource,wireQuote:wire,canNotify:true}]]);
 const at=t=>projectDashboardFocus(dashboard,state,t,session).rows[0];
 for(const key of ['currentQuote','baseQuote']){
  assert.equal(at(now+200)[key].validUntil,now+200);
  assert.equal(at(now+201)[key],null);
 }
 assert.equal(at(now+201).price,10);
 assert.equal(dashboard.rows[0].currentQuote.validUntil,undefined);
});
test('MD36 offline current slots retire at lunch and close, keeping the record and closing auction',()=>{
 const at=h=>Date.parse(day+'T'+h+'+08:00');
 for(const end of ['11:30:00','15:00:00']){
  const boundary=at(end),tick=boundary-3000;
  const q={...quote,quoteAt:tick,receivedAt:tick+10,quoteStatus:'recent-unverified'};
  for(const base of [true,false])assert.equal(cardQuoteExpiry(q,base),boundary);
  assert.equal(projectCardPrices(q,q,boundary-1).current.price,10);
  for(const readAt of [boundary,boundary+1]){
   const r=projectCardPrices(q,q,readAt);
   assert.equal(r.current,null);assert.equal(r.record.price,10);
  }
 }
 for(const time of ['13:00:00','14:57:00']){
  const tick=at(time);
  const q={...quote,quoteAt:tick,receivedAt:tick+10,quoteStatus:'recent-unverified'};
  assert.equal(projectCardPrices(q,q,tick+15000).current.price,10);
  assert.equal(projectCardPrices(q,q,tick+15001).current,null);
 }
});

test('MD36 no off-session print becomes a current quote across a trading boundary',()=>{
 for(const [tick,read]of [['09:14:59','09:15:00'],['11:30:00','11:30:01'],
   ['12:59:59','13:00:00'],['15:00:00','15:00:01']]){
  const t=h=>Date.parse(day+'T'+h+'+08:00');
  const q={...quote,quoteAt:t(tick),receivedAt:t(tick)+10,quoteStatus:'recent-unverified'};
  for(const base of [true,false])assert.equal(cardQuoteExpiry(q,base),null);
  const result=projectCardPrices(q,q,t(read));
  assert.equal(result.record.price,10);
  assert.equal(result.current,null);
 }
});
