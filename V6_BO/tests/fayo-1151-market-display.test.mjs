// Synthetic source receipts only. Never ask a quote adapter or a live device.
import test from 'node:test';
import assert from 'node:assert/strict';
import {displaySession,progressOf,projectDisplayBatch,combineDisplay,visibleObservation,createDisplayReader} from '../public/nova/market-display.mjs';
import {projectSearchResults,searchObservation} from '../public/nova/search-evidence.mjs';
import {createTianshuSession} from '../public/nova/tianshu-session.mjs';

const day='2026-12-29',time=s=>Date.parse(day+'T'+s+'+08:00'),at=time('13:30:00'),code='600000';
const off={canNotify:false,canTrade:false,verifiedLive:false};
function packet({read=at,stamp=at-2000,symbol=code,price=10}={}){
 const quote={...off,code:symbol,price,pct:0,priceBasis:'unadjusted',quoteAt:stamp,receivedAt:read-20,
   quoteSource:'eastmoney',source:'eastmoney',mode:'public-live-unverified',tradeDate:day,quoteRecordId:'b'.repeat(64),
   quoteStatus:'recent-unverified',freshness:'recent-unverified',missingReason:null,measuredAt:read,quoteAgeMs:read-stamp,
   publishedAt:read,validUntil:stamp+15000,incremental:true,quoteUse:'display-only'};
 return {ok:true,authenticated:true,sessionRole:'edit',now:read,marketClock:{day,openDay:true,trading:true},
   marketPreview:{...off,day,startedAt:read-100,receivedAt:read-20,publishedAt:read,revision:1,status:'collecting',
     observed:1,expected:5584,completeForScope:false},
   items:[{code:symbol,name:'隔离样本',currentQuote:quote,baseQuote:{...quote,quoteStatus:'base-observation',
     freshness:'base-observation',validUntil:stamp+600000}}]};
}
const first=(data,now=data.now)=>projectDisplayBatch(data,[code],now)?.[0];
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('C02 a partial page has an owner, its own clock and coverage, never a selection count',()=>{
 const b=packet();
 assert.equal(progressOf(b,at).expected,5584);
 assert.equal(progressOf(b,at).at,at-20);
 for(const delta of [{observed:null},{observed:5585},{revision:0},{day:'2026-12-28'},{startedAt:at+1},
  {status:'complete'},{receivedAt:at+1},{...off,canTrade:true},{completeForScope:true}])
  assert.equal(progressOf({...b,marketPreview:{...b.marketPreview,...delta}},at),null);
 for(const delta of [{authenticated:false},{sessionRole:'view'},{locked:true},{now:at+1},{trading:false},
    {marketClock:{...b.marketClock,trading:false}},{marketClock:{...b.marketClock,openDay:false}}]){
  assert.equal(displaySession({...b,...delta},at),null);
  assert.equal(projectDisplayBatch({...b,...delta},[code],at),null);
 }
});
test('C02 MD36 independently expire the original 15 s quote, 10 min base, and session',()=>{
 const row=first(packet());
 assert.equal(visibleObservation(row,at).pct,0);
 assert.equal(visibleObservation(row,at+13000).base,false);
 assert.equal(visibleObservation(row,at+13001).base,true);
 assert.equal(visibleObservation(row,at+598000).base,true);
 assert.equal(visibleObservation(row,at+598001).historical,true);
 assert.equal(visibleObservation(row,time('14:57:00')),null);
 const b=packet({read:time('11:25:00'),stamp:time('11:24:50')});
 b.items[0].baseQuote.validUntil=time('11:30:00')-1;
 const morning=first(b);
 assert.ok(visibleObservation(morning,time('11:29:59')).base);
 for(const clock of [time('11:30:00'),time('12:59:59'),time('13:00:00')]){
  assert.equal(visibleObservation(morning,clock),null);
  assert.equal(projectDisplayBatch(b,[code],clock),null);
 }
});
test('MD36 a later independent base at the focus tick neither extends focus nor revives withdrawals',()=>{
 const focus=packet();
 focus.items[0].currentQuote.focus=true;
 delete focus.items[0].baseQuote;
 const initial=first(focus);
 const next=packet({read:at+5000});
 const combined=combineDisplay(initial,first(next));
 assert.equal(combined.current.until,initial.current.until);
 assert.equal(visibleObservation(combined,at+13000).base,false);
 assert.equal(visibleObservation(combined,at+13001).base,true);
 assert.equal(visibleObservation(combined,at+598001).historical,true);
 const other=structuredClone(next);
 Object.assign(other.items[0].baseQuote,{source:'tencent',quoteSource:'tencent'});
 assert.equal(combineDisplay(initial,first(other)).base,null);
 assert.equal(combineDisplay(initial,first(packet({read:at+5000,price:11}))).blocked,true);
 const missing=packet({read:at+6000});
 missing.items[0].currentQuote.focus=true;
 delete missing.items[0].baseQuote;
 const withdrawn=combineDisplay(combined,first(missing));
 assert.equal(withdrawn.base,null);
 assert.equal(combineDisplay(withdrawn,first(packet({read:at+7000}))).base,null);
});
test('C03 no unsolicited codes, stale grants, provisional strategy rights or future ticks',()=>{
 const b=packet();
 assert.equal(projectDisplayBatch(b,['000001'],at),null);
 assert.equal(projectDisplayBatch(b,[code,code],at),null);
 assert.equal(projectDisplayBatch({...b,ok:false},[code],at),null);
 for(const changes of [{quoteSource:'sina',source:'sina'},{focus:true,canTrade:true},{priceBasis:'qfq'},
  {code:'000001'},{quoteUse:'order'},{canNotify:true},{validUntil:at+600000},{quoteAt:at+10},
  {receivedAt:at-3000},{quoteAgeMs:0},{measuredAt:at-1},{publishedAt:at+1},{verifiedLive:true},
  {price:null},{delayed:true},{sourceConflict:true},{tradeDate:'2026-12-28'},{mode:'cached'},{quoteRecordId:null}]){
  const invalid=packet();
  Object.assign(invalid.items[0].currentQuote,changes);
  const checked=first(invalid);
  assert.equal(checked.current,null,JSON.stringify(changes));
  assert.equal(checked.base?.base,true,'independent valid base');
 }
 const later=packet({symbol:'600001'});
 const multi={...b,items:[...b.items,...later.items]};
 multi.items[0].baseQuote.focus=true;
 multi.items[0].currentQuote=null;
 const [a,c]=projectDisplayBatch(multi,[code,'600001'],at);
 assert.equal(a.current,null);assert.equal(a.base,null);assert.equal(c.current?.code,'600001');
});
test('C05 an explicitly missing refresh may show one unexpired prior focus receipt without renewing it',()=>{
 const prior=packet();
 Object.assign(prior.items[0].currentQuote,{priorObservation:true,focus:true,incremental:false});
 prior.items[0].baseQuote=null;
 const row=first(prior);
 assert.equal(visibleObservation(row,at+13000).prior,true);
 assert.equal(visibleObservation(row,at+13001).historical,true);
 for(const patch of [{incremental:true},{focus:false},{validUntil:at+13001}]){
  const copy=structuredClone(prior);
  Object.assign(copy.items[0].currentQuote,patch);
  assert.equal(first(copy).current,null);
 }
});
test('C05 unverified public page requires the recorded source, publication and stable identity',()=>{
 const q=packet().items[0].currentQuote;
 const result=patch=>projectSearchResults({ok:true,items:[{code,name:'样本',price:q.price,pct:q.pct,currentQuote:{...q,...patch}}]},code,{now:at}).items[0];
 assert.equal(searchObservation(result({}),at).current.price,10);
 for(const patch of [{source:'other',quoteSource:'other'},{quoteUse:'unknown'},{quoteRecordId:'x'},{publishedAt:at+1}]){
  assert.equal(searchObservation(result(patch),at).current,null);
 }
});
test('MD36 replay never changes the price backwards, extends a deadline, or revives a conflict',()=>{
 const start=packet(),at0=start.items[0].currentQuote.quoteAt;
 start.items[0].currentQuote.validUntil=at+500;
 const row=first(start),copy=first(packet({read:at+100}));
 const bound=combineDisplay(row,copy);
 assert.equal(bound.current.until,at+501);
 const later=first(packet({read:at+500,stamp:at-1000,price:11}));
 assert.equal(combineDisplay(later,row),later);
 const older=first(packet({read:at+800,stamp:at0-10,price:8}));
 const retained=visibleObservation(combineDisplay(later,older),at+800);
 assert.equal(retained.price,11);assert.equal(retained.historical,true);
 const conflict=combineDisplay(row,first(packet({price:13})));
 assert.equal(visibleObservation(conflict,at).blocked,true);
 assert.equal(visibleObservation(combineDisplay(conflict,copy),at+100).blocked,true);
 assert.equal(combineDisplay(conflict,later).current.price,11);
 const withdrawal=packet({read:at+100});
 withdrawal.items[0].quoteReview={code,quoteAt:at0,status:'conflict'};
 assert.equal(visibleObservation(combineDisplay(row,first(withdrawal)),at+101).blocked,true);
});
test('C05 one read for matching cards, independent windows, cancellation, A → B → A and no page polling',async()=>{
 const calls=[],session=new AbortController(),paints=[];
 let codes=[code,code],visible=true;
 const view=createDisplayReader({signal:session.signal,now:()=>at,visible:()=>visible,
  targets:()=>codes.map(code=>({code,paint:q=>{if(q)paints.push([code,q.price]);}})),
  api:(url,{signal})=>new Promise(resolve=>calls.push({url,signal,resolve}))});
 view.request();view.request();await turn();
 assert.deepEqual(calls.map(v=>v.url),['/api/search?codes=600000']);
 codes=['600002'];view.request();await turn();assert.equal(calls[0].signal.aborted,true);
 codes=[code];view.request();await turn();assert.equal(calls[1].signal.aborted,true);
 calls[0].resolve(packet({price:30}));calls[1].resolve(packet({symbol:'600002'}));await turn();
 assert.deepEqual(paints,[]);
 calls[2].resolve(packet());await turn();assert.deepEqual(paints,[[code,10]]);
 view.request();await turn();assert.equal(calls.length,3,'immediate redraw shares the receipt');
 view.request(true);await turn();view.request(true);view.request(true);await turn();
 assert.equal(calls.length,4);calls[3].resolve(packet());await turn();assert.equal(calls.length,5);
 visible=false;view.request();await turn();assert.ok(calls[4].signal.aborted);
 calls[4].resolve(packet());await turn();session.abort();view.request(true);await turn();assert.equal(calls.length,5);
});
test('MD36 a stalled code batch never blocks a ready visible group',async()=>{
 const rows=Array.from({length:52},(_,i)=>String(600000+i)),shown=[],calls=[];
 const reader=createDisplayReader({now:()=>at,visible:()=>true,
  targets:()=>rows.map(code=>({code,paint:q=>{if(q)shown.push(code)}})),api:async url=>{
   const list=url.split('=')[1].split(',');calls.push(list.length);
   if(list.length===50)return new Promise(()=>{});
   return {...packet(),items:list.map(symbol=>packet({symbol}).items[0])};
  }});
 reader.request();await turn();assert.deepEqual(calls,[50,2]);
 assert.deepEqual(shown,rows.slice(-2));reader.stop();
});


function simulatedDevice(t,handle){
 const prev=['window','localStorage','fetch'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]);
 t.after(()=>{for(const [key,d]of prev)d?Object.defineProperty(globalThis,key,d):delete globalThis[key]});
 const values=new Map([['qd_device','synthetic-delivery-device'],['qd_role','edit']]);
 globalThis.localStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 globalThis.window=Object.assign(new EventTarget(),{localStorage,navigator:{onLine:true}});
 globalThis.fetch=handle;
 return values;
}
test('C01 authenticated SSE wakes one existing reader, never projects the frame and ends on revocation',async t=>{
 let send,signal,reads=0,revoked=0,visible=true;
 const calls=[];
 const store=simulatedDevice(t,async(url,options)=>{
   calls.push({url,options});signal=options.signal;
   return new Response(new ReadableStream({start(ctrl){send=text=>ctrl.enqueue(new TextEncoder().encode(text))}}),
     {headers:{'Content-Type':'text/event-stream'}});
 });
 const client=createTianshuSession({onExpired:()=>revoked++});
 const stop=client.observeMarket({visible:()=>visible,read:(...args)=>{assert.deepEqual(args,[]);reads++}});
 t.after(stop);await turn();
 assert.equal(calls.length,1);assert.match(calls[0].url,/^\/api\/stream\?dev=/);
 assert.ok(!calls[0].url.includes(store.get('qd_device')));
 assert.equal(calls[0].options.headers.Authorization,'Bearer '+store.get('qd_device'));
 assert.equal(calls[0].options.cache,'no-store');
 assert.equal(reads,1,'resync after connecting closes the first read gap');
 // IDs are transport-only. The body cannot set a clock, price or privilege.
 const hint='id: fayo1-12345678-1234-4321-8123-123456789abc\nevent: market\ndata: {"price":99,"verifiedLive":true}\n\n';
 send(hint+hint);await new Promise(resolve=>setTimeout(resolve,340));
 assert.equal(reads,2);
 visible=false;send('event: market\ndata: x\n\n');await turn();assert.equal(reads,2);
 visible=true;client.end();assert.equal(signal.aborted,true);assert.equal(revoked,1);
 assert.equal(store.has('qd_device'),false);assert.equal(client.observeMarket({visible:()=>true,read:()=>{reads++}}),undefined);
 await turn();assert.equal(reads,2);
});
test('C01 a late prior-session rejection cannot expire a replacement login',async t=>{
 let finish,revoked=0;
 const store=simulatedDevice(t,()=>new Promise(resolve=>finish=resolve));
 const client=createTianshuSession({onExpired:()=>revoked++});
 const stop=client.observeMarket({visible:()=>true,read:()=>assert.fail('old listener')});
 t.after(stop);await turn();store.set('qd_device','other-synthetic-device');
 finish(new Response('',{status:401}));await turn();
 assert.equal(revoked,0);assert.equal(store.get('qd_device'),'other-synthetic-device');
});
test('C01 an offline hint defers the stream, a rejected active device ends the session',async t=>{
 let attempts=0,revoked=0;
 const store=simulatedDevice(t,async()=>{attempts++;return new Response('',{status:401})});
 window.navigator.onLine=false;
 const client=createTianshuSession({onExpired:()=>revoked++});
 const stop=client.observeMarket({visible:()=>true,read:()=>assert.fail('must not read after a 401')});
 t.after(stop);await turn();assert.equal(attempts,0);
 window.navigator.onLine=true;window.dispatchEvent(new Event('online'));await turn();
 assert.equal(attempts,1);assert.equal(revoked,1);assert.equal(store.has('qd_device'),false);
 window.dispatchEvent(new Event('online'));await turn();assert.equal(attempts,1);
});
