import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequire} from 'node:module';
import {independentCardBaseQuote,independentCardQuote} from '../public/nova/market.js';
import {projectCardPrices} from '../public/nova/market-evidence.js';
const require=createRequire(import.meta.url);
const {publicationDenials,deniedTick,notificationDenied}=require('../src/core/quote-publication-order');
const {dashboardView,projectDashboardFocus,projectMarketCardQuotes}=require('../src/core/dashboard-view');
const server=require.resolve('../server.js'),source=readFileSync(server,'utf8');
const now=Date.parse('2026-12-29T13:20:00+08:00'),day='2026-12-29',session=d=>d===day;
const q={code:'600000',name:'隔离样本',price:10.4,pct:4,preClose:10,quoteAt:now-1000,receivedAt:now-500,
 quoteSource:'tencent',tradeDate:day,volume:100000,volumeUnit:'lots',canTrade:true,canNotify:true,priceBasis:'unadjusted'};
const calls=['quant','auction','intraday'];
function fixture(time=now){
 const row={...q,quoteAt:time-1000,receivedAt:time-500};
 const S={stocks:[row],stocksVersion:'a'.repeat(64),stocksAt:row.receivedAt,lastPx:new Map(),candidatePool:[{...row,focused:true}],measureSession:session};
 const start=source.indexOf('function ingestPx(rows)'),end=source.indexOf('function paperPrices()',start);
 assert.ok(start>0&&end>start);
 let at=now;
 const ctx={S,require:createRequire(server),Date:class extends Date{static now(){return at;}}};
 runInNewContext(source.slice(start,end),ctx);
 const ingest=(t,...rows)=>{at=t;ctx.ingestPx(rows);};
 ingest(time,row);
 const screen=t=>{
  const d={...dashboardView(S,null,t,{measureSession:session}),trading:true};
  return {authenticated:true,sessionRole:'edit',marketClock:{day,trading:true},dashboard:projectDashboardFocus(d,S,t,session)};
 };
 const card=(kind,t)=>projectMarketCardQuotes(kind,{items:[{code:row.code,price:row.price,quoteAt:row.quoteAt,
  quoteSource:row.quoteSource,receivedAt:row.receivedAt,priceBasis:'unadjusted',tradeDate:day}]},S,t).items[0];
 return {ingest,screen,card,original:row,S};
}
const read=(s,item,t)=>projectCardPrices(item,independentCardQuote(s,item,t),t);
test('C03 FD182 FD191 a veto quarantines an open pool and every reread, then only a newer authorized focus appears',()=>{
 for(const kind of calls)for(const negative of [{canTrade:false,feedStatus:'withdrawn'},{price:10.5,pct:5},{volume:120000}]){
  const {ingest,screen,card}=fixture(),initial=card(kind,now);
  const active=screen(now);
  assert.equal(read(active,initial,now).current.price,10.4);
  const t=now+1000;
  ingest(t,{...q,...negative,receivedAt:t-1});
  ingest(t,q);
  const s=screen(t),row=s.dashboard.rows[0];
  assert.equal(row.currentQuote,null);assert.equal(row.quoteReview.status,'conflict');
  const second=card(kind,t);
  assert.equal(second.currentCardObservation.quote,null);
  assert.equal(second.currentCardObservation.baseQuote,null);
  for(const item of [initial,second]){
   const r=read(s,item,t);
   assert.equal(r.current,null);assert.equal(r.record.price,10.4);
   assert.equal(independentCardBaseQuote(s,item,t),null);
  }
  const t2=t+1000;
  ingest(t2,{...q,price:10.6,pct:6,quoteAt:t2-100,receivedAt:t2-10});
  const next=screen(t2);
  assert.equal(next.dashboard.rows[0].currentQuote.focus,true);
  for(const item of [initial,second,card(kind,t2)]){
   assert.equal(read(next,item,t2).current?.price,10.6);
   assert.equal(read(next,item,t2).record.price,10.4);
   assert.notEqual(item.currentCardObservation.quote?.price,10.6,'private focus must stay on the owner dashboard');
  }
 }
});
test('C03 FD182 FD191 both display windows obey the shortest limit when a repeated tick arrives after the scan',()=>{
 for(const kind of calls){
  const {ingest,screen,card}=fixture(),initial=card(kind,now);
  const limit=now+700;
  ingest(now+100,{...q,receivedAt:now+90,sourceReceipt:{quality:{expiresAt:limit}}});
  const capped=card(kind,limit),older=screen(now),latest=screen(limit);
  assert.equal(capped.currentCardObservation.quote.validUntil,limit);
  assert.equal(capped.currentCardObservation.baseQuote.validUntil,limit);
  for(const [s,item] of [[latest,initial],[older,capped]]){
   const q2=independentCardQuote(s,item,limit);
   assert.equal(q2.validUntil,limit);
   assert.equal(projectCardPrices(item,q2,limit).current.price,10.4);
   assert.equal(projectCardPrices(item,q2,limit+1).current,null);
   assert.equal(independentCardBaseQuote(s,item,limit).expiresAt,limit+1);
   assert.equal(independentCardBaseQuote(s,item,limit+1),null);
  }
  const after=screen(limit+1),newer=card(kind,limit+1);
  assert.equal(newer.currentCardObservation.quote,null);
  assert.equal(newer.currentCardObservation.baseQuote,null);
  assert.equal(read(after,initial,limit+1).current,null);
  assert.equal(initial.currentCardObservation.quote.validUntil,undefined);
  assert.equal(initial.currentCardObservation.baseQuote.validUntil,undefined);
 }
});
test('C03 same-generation duplicate or missing dashboard evidence cannot override an independent quote',()=>{
 const {screen,card}=fixture(),s=screen(now),item=card('quant',now);
 const peer=s.dashboard.rows[0];
 for(const rows of [[peer,{...peer}],[{...peer,currentQuote:null,baseQuote:null}]]){
  const frame={...s,dashboard:{...s.dashboard,rows}};
  assert.equal(read(frame,item,now).current,null);
  assert.equal(independentCardBaseQuote(frame,item,now),null);
 }
 const absent={...s,dashboard:{...s.dashboard,rows:[]}};
 assert.equal(read(absent,item,now).current.price,10.4,'independent stock, outside the dashboard');
});
for(const [reason,correction] of Object.entries({
 withdrawal:{feedStatus:'withdrawn',canTrade:false},shortened:{validUntil:now+2500},
 volumeConflict:{volume:120000},priceConflict:{price:10.5,pct:5}
}))test('C03 '+reason+' cannot reappear as a 10-minute base after a newer valid focus print',()=>{
 const {ingest,screen,card,S}=fixture(),open=card('quant',now);
 ingest(now+1000,{...q,...correction,receivedAt:now+900});
 const next={...q,quoteAt:now+1900,receivedAt:now+1950,price:10.6,pct:6};
 ingest(now+2000,next);
 assert.equal(deniedTick(S.lastPx,next,now+2000),false);
 assert.equal(notificationDenied(S.lastPx,next,now+2000),false);
 for(const elapsed of [2000,2500,2501,16000,21000,599000]){
  const t=now+elapsed,s=screen(t),r=s.dashboard.rows[0],item=card('quant',t);
  const current=t-next.quoteAt<=15000?10.6:null;
  assert.equal(r.currentQuote?.price??null,current);
  assert.equal(item.currentCardObservation.quote,null);
  assert.equal(read(s,item,t).record.price,10.4);
  if(reason==='shortened'&&elapsed<=2500){
   assert.equal(r.baseQuote?.validUntil,now+2500);
   assert.equal(item.currentCardObservation.baseQuote?.validUntil,now+2500);
  }else{
   assert.equal(r.baseQuote,null);
   assert.equal(item.currentCardObservation.baseQuote,null);
   assert.equal(independentCardBaseQuote(s,open,t),null);
  }
 }
 const t=now+21000;
 assert.equal(deniedTick(S.lastPx,q,t),false);
 assert.equal(notificationDenied(S.lastPx,q,t),false);
 const copy=S.lastPx.clonePriceCache();
 assert.equal(publicationDenials({...S,lastPx:copy},t).has(q.code),true);
 assert.equal(publicationDenials({...S,lastPx:copy},now+599001).size,0);
 copy.clear();
 assert.equal(publicationDenials({...S,lastPx:copy},t).size,0);
 assert.equal(publicationDenials(S,t).size,1);
});
test('C03 closing auction with no base keeps the veto and the shortest current-only receipt',()=>{
 const at=Date.parse(day+'T14:57:03+08:00');
 for(const kind of calls)for(const withdrawn of [true,false]){
  const {ingest,screen,card,original}=fixture(at),initial=card(kind,at);
  assert.equal(initial.currentCardObservation.baseQuote,null);
  assert.equal(read(screen(at),initial,at).current.price,10.4);
  const limit=at+700;
  ingest(at+100,{...original,receivedAt:at+90,...(withdrawn?{feedStatus:'withdrawn',canTrade:false}:{validUntil:limit})});
  const capped=card(kind,limit),view=screen(limit);
  assert.equal(capped.currentCardObservation.baseQuote,null);
  assert.equal(view.dashboard.rows[0].baseQuote,null);
  if(withdrawn){
   assert.equal(capped.currentCardObservation.quote,null);
   assert.equal(view.dashboard.rows[0].currentQuote,null);
  }else{
   assert.equal(capped.currentCardObservation.quote.validUntil,limit);
   assert.equal(view.dashboard.rows[0].currentQuote.validUntil,limit);
  }
  const end=limit+1,s=screen(end),reread=card(kind,end);
  assert.equal(s.dashboard.rows[0].currentQuote,null);
  assert.equal(reread.currentCardObservation.quote,null);
  for(const item of [initial,capped,reread]){
   assert.equal(read(s,item,end).current,null);
   assert.equal(read(s,item,end).record.price,10.4);
   assert.equal(independentCardBaseQuote(s,item,end),null);
  }
 }
});
test('C03 non-dashboard withdrawal invalidates only the matching open receipt, with no price or private fields',()=>{
 for(const at of [now,Date.parse(day+'T14:57:03+08:00')]){
  const {ingest,card,original,S}=fixture(at);
  S.candidatePool=[];
  const open=card('quant',at),other={...original,code:'600001'};
  S.stocks.push(other);
  const control=projectMarketCardQuotes('auction',{items:[other]},S,at).items[0];
  const packet=t=>({...dashboardView(S,null,t,{measureSession:session}),trading:true});
  const show=d=>({authenticated:true,sessionRole:'edit',marketClock:{day,trading:true},dashboard:d});
  const t=at+1000,withdrawn={feedStatus:'withdrawn',canTrade:false,receivedAt:t-1};
  ingest(t,{...original,...withdrawn},{...other,...withdrawn,quoteSource:'other-provider'});
  const src=packet(t),d=projectDashboardFocus(src,S,t,session,true);
  assert.deepEqual(d.withdrawnQuoteRecordIds,[open.currentCardObservation.quote.quoteRecordId]);
  assert.match(d.withdrawnQuoteRecordIds[0],/^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(d).filter(k=>!Object.hasOwn(src,k)),['withdrawnQuoteRecordIds']);
  assert.equal(independentCardQuote(show(d),open,t),null);
  assert.equal(independentCardBaseQuote(show(d),open,t),null);
  assert.equal(read(show(d),control,t).current.price,other.price);
  assert.equal(read(show(d),open,t).record.price,original.price);
  for(const blocked of [
   projectDashboardFocus(d,S,t,session),projectDashboardFocus(d,S,t,session,false),
   projectDashboardFocus(d,S,t,()=>false,true),
   ...[{snapshotVersion:'b'.repeat(64)},{trading:false},{locked:true},{needAuth:true},{isSnapshot:true},
    {snapshotRetained:true},{marketFrozen:true},{ok:false}].map(restriction=>projectDashboardFocus({...d,...restriction},S,t,session,true))
  ])assert.equal(Object.hasOwn(blocked,'withdrawnQuoteRecordIds'),false);
  const later=at+18000,after=projectDashboardFocus(packet(later),S,later,session,true);
  assert.equal(independentCardBaseQuote(show(after),open,later),null,'a later state refresh cannot revive the same open receipt');
  const next={...original,quoteAt:later-100,receivedAt:later-50,price:10.6,pct:6};
  Object.assign(S,{stocks:[next],stocksAt:next.receivedAt,stocksVersion:'c'.repeat(64)});
  ingest(later,next);
  const active=projectDashboardFocus(packet(later),S,later,session,true);
  assert.equal(Object.hasOwn(active,'withdrawnQuoteRecordIds'),false);
  assert.equal(read(show(active),card('quant',later),later).current.price,10.6);
 }
});
