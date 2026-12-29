'use strict';
// Controlled original-wire adapter and display projections. No real quotes,
// orders, credentials, notifications or provider traffic.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseDisplayCodes,createMarketPreview,displayBatch}=require('../src/server/market-preview');
const {quoteRecordId}=require('../src/core/quote-observation-view');
const {QuotePriceCache,retainNoticeLimit}=require('../src/core/quote-publication-order');
const day='2026-12-29',at=Date.parse(day+'T13:30:00+08:00');
const a='600000',b='600001',c='600002';
const row=(code=a,age=2000,extra={})=>({code,price:11,pct:0,tradeDate:day,quoteSource:'eastmoney',
 quoteAt:at-age,receivedAt:at,priceBasis:'unadjusted',quoteMode:'public-live-unverified',
 baseAnalysisAllowed:true,quoteFreshness:age>15000?'stale':'recent-unverified',
 quoteMissingReason:age>15000?'stale':null,canTrade:age<=15000,canNotify:age<=15000,...extra});
function control(start=at){
 const codes=new Set([a,b,c]);
 const roster={day,receivedAt:start-120000,sha256:'a'.repeat(64),identity:{verifiedMembership:true},
  codes,names:new Map([[a,'甲'],[b,'乙'],[c,'丙']])};
 const m={state:{lastPx:new QuotePriceCache()},roster,now:start,active:true,hints:0};
 const api=m.api=createMarketPreview({active:()=>m.active,clock:()=>m.now,notify:()=>m.hints++,priceCache:()=>m.state.lastPx});
 m.begin=()=>api.begin(m.roster,m.now);
 m.focus=scope=>api.beginFocus(m.roster,m.now,scope);
 m.send=(sink,rows,meta={})=>sink(rows,{provider:'eastmoney',outcome:'returned',
  startedAt:start,attemptEndedAt:m.now,requestedCodes:[a,b,c],...meta});
 m.read=(requested=[a,b,c],clock={day,openDay:true,trading:true})=>displayBatch({
  state:m.state,roster:m.roster,now:m.now,codes:requested,marketClock:clock,preview:api.read(m.roster,m.now)});
 m.commit=(stocks,stocksAt=at)=>Object.assign(m.state,{stocks,stocksAt,stocksVersion:'e'.repeat(64)});
 m.tick=q=>m.state.lastPx.set(q.code,{p:q.price,t:m.now,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
  quoteSource:q.quoteSource,wireQuote:q,canNotify:true});
 return m;
}
test('one ordered owner lookup rejects duplicate, ambiguous and oversized batches',()=>{
 const parse=q=>parseDisplayCodes(new URLSearchParams(q));
 const list=Array.from({length:50},(_,i)=>String(600000+i));
 assert.deepEqual(parse('codes='+list.join(',')),list);
 for(const q of ['codes=','codes=600000,','codes=600000,600000','codes=600000&codes=600001',
  'codes=600000&q=600000','codes=600000&snapshot=1','codes=60000','codes=SZ600000',
  'codes=60000%0A','codes='+list.join(',')+',600050'])assert.equal(parse(q),null);
});
test('first page and requested spare appear before publication, with independent original age limits',()=>{
 const m=control(),receive=m.begin(),quote=row(a,15000,{person:'private-field',quality:{detail:'not public'}});
 const one=row(b,600000);
 m.send(receive,[quote,one]);
 const result=m.read([c,b,a]),[missing,slow,current]=result.items;
 assert.deepEqual(result.items.map(r=>r.code),[c,b,a]);
 assert.equal(missing.currentQuote,null);assert.equal(missing.baseQuote,null);
 assert.equal(slow.currentQuote,null);assert.equal(slow.baseQuote.quoteAt,at-600000);
 assert.equal(current.currentQuote.quoteRecordId,quoteRecordId(quote));
 assert.equal(current.currentQuote.pct,0);assert.equal(current.currentQuote.validUntil,at);
 assert.equal(current.baseQuote.quoteAt,current.currentQuote.quoteAt);
 assert.equal(current.baseQuote.receivedAt,at);assert.equal(current.baseQuote.publishedAt,at);
 for(const q of [current.currentQuote,current.baseQuote,slow.baseQuote,result.marketPreview]){
  assert.equal(q.canTrade,false);assert.equal(q.canNotify,false);assert.equal(q.verifiedLive,false);
 }
 assert.equal(result.marketPreview.observed,2);assert.equal(result.marketPreview.expected,3);
 assert.equal(result.marketPreview.completeForScope,false);
 assert.equal(JSON.stringify(result).includes('private-field'),false);
 assert.equal(JSON.stringify(result).includes('not public'),false);
 quote.price=37;
 m.now++;
 const tx=row(c,30000,{receivedAt:m.now,quoteSource:'tencent'});
 m.send(receive,[tx],{provider:'tencent',requestedCodes:[a]});
 assert.equal(m.hints,1);
 m.send(receive,[tx],{provider:'tencent',requestedCodes:[c]});
 const [fast,expired,spare]=m.read().items;
 assert.equal(fast.currentQuote,null);assert.equal(fast.baseQuote.price,11);
 assert.equal(expired.baseQuote,null);assert.equal(spare.baseQuote.quoteSource,'tencent');
 assert.equal(m.hints,2);assert.equal(m.read().marketPreview.completeForScope,false);
 assert.equal(m.state.stocks,undefined);assert.equal(m.state.lastPx.size,0);
 m.api.committed();m.send(receive,[row(c)]);assert.equal(m.read().marketPreview,null);
});
test('no admission for unknown roster, source, receipt or session, and no revival after a new run',()=>{
 const m=control(),roster=m.roster;
 for(const patch of [{day:'2026-12-28'},{identity:{}},{changes:{status:'differences-pending'}},
  {receivedAt:at+1},{sha256:null}])assert.equal(m.api.begin({...roster,...patch},at),null);
 const receive=m.begin();
 for(const patch of [{price:null},{code:'600003'},{sourceConflict:false,delayed:true},
  {quoteMode:'mock'},{quoteAt:at+1},{receivedAt:at+1},{receivedAt:at-1},{priceBasis:'qfq'},
  {tradeDate:null},{baseAnalysisAllowed:false},{canNotify:false},{feed:{authorized:false}},
  {quality:{expiresAt:at-1}},{quoteSource:'unapproved'},{quoteAt:at-600001}]){
  m.send(receive,[row(a,2000,patch)]);
  assert.equal(m.read().marketPreview,null,JSON.stringify(patch));
 }
 for(const meta of [{provider:'unapproved'},{provider:'tencent',requestedCodes:[]},{attemptEndedAt:at+1},
  {startedAt:at-1},{outcome:'restricted'},{notDispatched:true}])m.send(receive,[row()],meta);
 assert.equal(m.hints,0);
 m.send(receive,[row()]);assert.equal(m.hints,1);
 m.active=false;assert.equal(m.read().marketPreview,null);
 m.active=true;m.roster={...roster,sha256:'f'.repeat(64)};assert.equal(m.read().marketPreview,null);
 m.roster=roster;m.now--;assert.equal(m.read().marketPreview,null);
 m.now=at+1;const replacement=m.begin();m.send(receive,[row()]);assert.equal(m.read().marketPreview,null);
 replacement.finish();m.send(replacement,[row(a,1,{receivedAt:m.now})],{startedAt:m.now});
 assert.equal(m.read().marketPreview,null);
 const t=Date.parse(day+'T11:29:58+08:00'),lunch=control(t),r=lunch.begin();
 lunch.send(r,[row(a,1,{quoteAt:t-1000,receivedAt:t})]);
 assert.equal(lunch.read().items[0].baseQuote.validUntil,t+1999);
 lunch.now=t+2000;assert.equal(lunch.read().items[0].baseQuote,null);
 lunch.now=Date.parse(day+'T13:00:00+08:00');assert.equal(lunch.read().marketPreview,null);
 const afternoon=lunch.begin();
 lunch.send(afternoon,[row(a,1,{quoteAt:lunch.now,receivedAt:lunch.now})],{startedAt:lunch.now});
 assert.equal(lunch.read().items[0].currentQuote.quoteAt,lunch.now);
});
test('source order, competing same ticks, shortened supplier limits and withdrawals survive reads',()=>{
 const m=control(),receive=m.begin();
 const original=row(a,2000,{price:13});m.commit([original]);
 m.send(receive,[row(a,3000)]);
 assert.equal(m.read().items[0].baseQuote.price,13);
 m.send(receive,[row()]);
 const first=m.read().items[0];
 assert.equal(first.quoteReview.status,'conflict');assert.equal(first.baseQuote,null);
 m.send(receive,[row(a,1000),row(b,3000,{quality:{validUntil:at+1}}),row(c)]);
 m.send(receive,[row(a,4000,{price:17}),row(b,3000),row(c,2000,{price:13})]);
 assert.equal(m.read().items[0].currentQuote.quoteAt,at-1000);
 assert.equal(m.read().items[1].baseQuote.validUntil,at+1);
 assert.equal(m.read().items[2].quoteReview.status,'conflict');
 m.now+=2;
 m.send(receive,[],{outcome:'invalid',withdrawn:[{code:a,quoteAt:at-1000}]});
 m.send(receive,[row(a,1000)]);
 assert.equal(m.read().items[0].baseQuote,null);assert.equal(m.read().items[1].baseQuote,null);
 m.send(receive,[row(a,500)]);
 assert.equal(m.read().items[0].currentQuote.quoteAt,at-500);
 assert.deepEqual(m.state.stocks,[original]);
});
test('focus uses only public codes and exact committed wire, never renews base and coalesces duplicate hints',()=>{
 const m=control(),base=m.begin(),focus=m.focus([a,b]);
 m.send(base,[row(a,36000),row(c,36000)]);
 const early=row(a,1000,{price:14}),other=row(b,3000),privateRow=row(c);
 m.send(focus,[early,other,privateRow]);
 assert.equal(m.hints,2);
 const first=m.read().items;
 assert.equal(first[0].currentQuote.focus,true);assert.equal(first[0].currentQuote.price,14);
 assert.equal(first[0].baseQuote.price,11);assert.equal(first[1].baseQuote,null);
 assert.equal(first[2].currentQuote,null);
 assert.equal(m.read().marketPreview.observed,2);
 m.api.committed();assert.equal(m.read().items[0].currentQuote.price,14);
 for(const q of [early,other,privateRow])m.tick(q);
 focus.finish([early,other,privateRow]);focus.finish();
 assert.equal(m.hints,2);
 const final=m.read().items;
 assert.equal(final[0].currentQuote.incremental,false);assert.equal(final[2].currentQuote,null);
 m.tick({...other,receivedAt:at-1});assert.equal(m.read().items[1].currentQuote,null);
 m.now+=14001;assert.equal(m.read().items[0].currentQuote,null);assert.equal(m.read().items[0].baseQuote,null);
});
test('focus requires instant eligibility and retains conflicts, withdrawals, short limits and cache vetoes',()=>{
 const m=control(),focus=m.focus([a,b,c]);
 m.send(focus,[row(a,15001),row(b,1200,{canNotify:false})]);
 assert.equal(m.hints,0);
 const q=row(a,3000,{feed:{validUntil:at+10}});
 m.send(focus,[q,row(b),row(c)]);
 assert.equal(m.read().items[0].currentQuote.validUntil,at+10);
 m.state.lastPx=retainNoticeLimit(m.state.lastPx,row(b),{canNotify:false},at);
 assert.equal(m.read().items[1].currentQuote,null);
 m.state.lastPx.set(c,{quoteAt:at-2000,t:at,priceConflict:true});
 assert.equal(m.read().items[2].quoteReview.status,'conflict');
 m.now+=11;assert.equal(m.read().items[0].currentQuote,null);
 m.send(focus,[],{outcome:'invalid',withdrawn:[{code:a,quoteAt:q.quoteAt}]});
 assert.equal(m.read().items[0].quoteReview.status,'conflict');
 const n=m.hints;focus.finish();assert.ok(m.hints>n);
 assert.equal(m.read().items[0].currentQuote,null);
});
test('real paginated parser retracts provisional duplicates on a contradictory or denied later page',async()=>{
 const file=require.resolve('../em'),source=fs.readFileSync(file,'utf8');
 for(const patch of [{quality:{revoked:true}},{f2:11}]){
  const m=control(),receive=m.begin(),pages=[];
  const wire={f12:a,f13:1,f14:'CONTROL',f2:10,f3:1,f5:300000,f6:3e8,f18:10,f124:at/1000-2};
  const first=Array.from({length:100},(_,i)=>({...wire,f12:String(600000+i)}));
  const reply=async url=>({data:{total:101,diff:new URL(url).searchParams.get('pn')==='1'?
   first:[{...wire,f12:'600100'},{...wire,...patch}]}});
  const ctx=vm.createContext({Set,Map,URL,Date:class extends Date{static now(){return at;}},Buffer,TextDecoder,
   console:{log(){},warn(){},error(){}},process,setTimeout,clearTimeout,module:{exports:{}},
   __dirname:path.dirname(file),require:require('node:module').createRequire(file),reply});
  vm.runInContext(source+'\ngetPaged=reply;get=reply;',ctx);
  await ctx.module.exports.fetchAllStocksEM({probeFirst:true,scope:m.roster.codes,onBatch(rows,meta){
   receive(rows,meta);pages.push(m.read().items[0]);
   for(const stop of meta.withdrawn||[])assert.deepEqual(Object.keys(stop).sort(),['code','quoteAt']);
  }});
  assert.equal(pages[0].baseQuote.price,10);
  assert.equal(pages.at(-1).quoteReview.status,'conflict');assert.equal(pages.at(-1).baseQuote,null);
 }
});

test('price-only reads detach nested permissions and display exactly the admitted receipt',()=>{
 const m=control(),receive=m.begin();
 const q=row(a,2000,{feed:{quality:{validUntil:at+80}},fieldIssues:{f3:'invalid'}});
 m.send(receive,[q]);delete q.fieldIssues.f3;q.feed.quality.validUntil=at+4000;
 q.price=88;q.tradeDate='2026-12-30';
 const visible=m.read().items[0];
 assert.equal(visible.currentQuote.price,11);assert.equal(visible.currentQuote.pct,null);
 assert.equal(visible.currentQuote.quoteRecordId,visible.baseQuote.quoteRecordId);
 assert.equal(visible.currentQuote.validUntil,at+80);
 m.now+=81;
 assert.equal(m.read().items[0].currentQuote,null);assert.equal(m.read().items[0].baseQuote,null);
});

test('card source day reuse is limited to the same live version, day and still eligible source tick',()=>{
 const file=require.resolve('../server.js'),source=fs.readFileSync(file,'utf8');
 const method=source.slice(source.indexOf('function marketCardContext('),source.indexOf('function marketCardState('));
 const stock=row(a,2000,{quality:{validUntil:at+2000}}),version='d'.repeat(64);
 const state={stocks:[stock],stocksAt:at,stocksVersion:version};
 const session={trading:true,openDay:true,day:'20261229'};
 let now=at,reads=0;
 const ctx={S:state,require:require('node:module').createRequire(file),Date:class extends Date{static now(){return now;}},
  marketDisplaySession:()=>session,marketDisplayState:()=>{reads++;return {meta:{snapshotDay:'original'}};}};
 const load=vm.runInNewContext(method+';marketCardContext',ctx);
 const basis={quoteAt:stock.quoteAt};
 const dashboard={snapshotVersion:version,observedAt:at,snapshotDay:session.day,baseStockObservation:basis};
 const value={now:at,trading:true,isSnapshot:false,snapshotDay:session.day,baseStockObservation:basis,dashboard};
 assert.equal(load(value).sourceDay,session.day);assert.equal(reads,0);
 for(const extra of [{isSnapshot:true},{marketFrozen:true},{snapshotRetained:true},{trading:false},{snapshotDay:'20261228'},
   {now:at+1},{dashboard:{...dashboard,observedAt:at-1}},{dashboard:{...dashboard,snapshotVersion:'d'}},
   {dashboard:{...dashboard,snapshotDay:'20261228'}},{baseStockObservation:{...basis}}])
  assert.equal(load({...value,...extra}).sourceDay,'original');
 assert.equal(load().sourceDay,'original');
 now=at+2001;assert.equal(load(value).sourceDay,'original');
 now=at;session.trading=false;assert.equal(load(value).sourceDay,'original');
 session.trading=true;state.stocksVersion='e'.repeat(64);assert.equal(load(value).sourceDay,'original');
});

test('only a confirmed double omission retains one prior, still public, exact unexpired wire',()=>{
 const m=control(),q=row(a,2000,{validUntil:at+9000});
 m.tick(q);m.focus([a]).finish([q]);
 const prior=m.read().items[0].currentQuote;
 assert.ok(prior.focus);assert.equal(prior.priorObservation,undefined);
 m.now+=5000;
 m.focus([a]).finish([],[a]);
 const restored=m.read().items[0].currentQuote;
 assert.deepEqual(restored,{...prior,priorObservation:true,measuredAt:m.now,quoteAgeMs:7000});
 assert.equal(restored.incremental,false);assert.equal(restored.canTrade,false);assert.equal(restored.canNotify,false);
 assert.equal(m.read().items[0].baseQuote,null);
 assert.equal(m.hints,2);
 m.now=at+9000;assert.equal(m.read().items[0].currentQuote.validUntil,at+9000);
 m.now++;assert.equal(m.read().items[0].currentQuote,null);
});
test('unknown failure, withdrawn scope, changed authority, clock, wire and repeat loss cannot reuse a focus receipt',()=>{
 for(const mode of ['ordinary','failed','scope','notice','price','source','received','published','conflict',
    'withdrawn','expired','repeated','substituted','newer-denied','shortened']){
  const m=control(),q=row();
  m.tick(q);m.focus([a]).finish([q]);m.now+=5000;
  const slot=m.state.lastPx.get(a);
  if(mode==='scope')m.focus([b]).finish([],[a]);
  else{
   if(mode==='notice')m.state.lastPx=retainNoticeLimit(m.state.lastPx,q,{canNotify:false},m.now);
   if(mode==='price')slot.p++;
   if(mode==='source')slot.quoteSource='tencent';
   if(mode==='received')slot.receivedAt++;
   if(mode==='published')slot.t++;
   if(mode==='conflict')slot.priceConflict=true;
   if(mode==='shortened')slot.wireQuote={...q,validUntil:at+1000};
   if(mode==='expired')m.now=at+13001;
   if(mode==='substituted')m.tick({...q,price:22,receivedAt:m.now});
   if(mode==='repeated')m.focus([a]).finish([],[a]);
   const next=m.focus([a]);
   if(mode==='withdrawn')m.send(next,[],{startedAt:m.now,outcome:'invalid',withdrawn:[{code:a,quoteAt:q.quoteAt}]});
   if(mode==='ordinary')next.finish([]);
   else if(mode==='failed')next.finish(undefined,[a]);
   else if(mode==='newer-denied')next.finish([{...q,canNotify:false}],[a]);
   else next.finish([],[a]);
  }
  assert.equal(m.read().items[0].currentQuote,null,mode);
 }
});
test('same-provider expiry crosses focus and base without importing the focus lifetime or changing stored evidence',()=>{
 for(const target of ['same','other-source','other-tick','no-limit']){
  const m=control(),q=row();
  m.commit([q]);const f=m.focus([a]);
  const source=target==='other-source'?'tencent':'eastmoney';
  const tick={...q,quoteSource:source,quoteAt:target==='other-tick'?at-1000:q.quoteAt};
  if(target!=='no-limit')tick.quality={validUntil:at+80};
  m.send(f,[tick],{provider:source});
  const visible=m.read().items[0];
  assert.equal(visible.baseQuote.validUntil,target==='same'?at+80:q.quoteAt+600000,target);
  m.now=at+81;
  assert.equal(m.read().items[0].baseQuote?.price??null,target==='same'?null:q.price,target);
  f.finish([]);
  m.now=at+20000;
  assert.equal(m.read().items[0].currentQuote,null);
  assert.equal(m.read().items[0].baseQuote?.price??null,target==='same'?null:q.price,target);
  assert.ok(!Object.hasOwn(q,'validUntil'));
 }
});
