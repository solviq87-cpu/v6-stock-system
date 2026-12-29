'use strict';
// MD13 / MD36. In-memory transports and an isolated deterministic clock.
// No external HTTP requests, credentials, notifications or account writes.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {beginPublicFocus}=require('../src/server/public-focus-preview');
const {QuotePriceCache,retainNoticeLimit}=require('../src/core/quote-publication-order');
const file=require.resolve('./em-request-budget.test.js'),source=fs.readFileSync(file,'utf8');
const load=createRequire(file);
// The VM's isolated global needs the same structured copy API as Node 22.
const fixtureRequire=Object.assign(id=>id==='node:vm'?{...vm,createContext:o=>vm.createContext({structuredClone,...o})}:load(id),{resolve:load.resolve});
const {fixture,epoch}=Function('require','__dirname',source.slice(0,source.indexOf('\ntest('))+
 '\nreturn {fixture,epoch};')(fixtureRequire,path.dirname(file));
const codes=Array.from({length:124},(_,i)=>String(i+1).padStart(6,'0'));
const em=(f12,patch={})=>({f12,f13:0,f14:'SAMPLE',f2:10.1,f3:1,f5:300000,f6:3e8,f8:3,
 f15:10.4,f16:9.6,f17:10,f18:10,f20:2e10,f21:1e10,f22:1,f10:1,f11:0,f124:epoch/1000,...patch});
const packet=diff=>({body:JSON.stringify({rc:0,data:{total:diff.length,diff}})});
const tx=code=>{
 const f=Array(46).fill('');
 Object.assign(f,{1:'SAMPLE',2:code,3:'10.2',4:'10',5:'10',6:'300000',30:'20261113100000',32:'2',33:'10.4',34:'9.6',37:'30000',38:'3',44:'100',45:'200'});
 return 'v_sz'+code+'="'+f.join('~')+'";';
};
function monitor(h,ids,receive,options={}){
 return h.api.fetchBatchSnapshot(ids,{monitor:true,dispatches:new WeakMap(),conflictTicks:[],rejected:new Map(),
  focusDisplay:{codes:ids,receive},...options});
}
test('MD36 only current public originals appear before a delayed backup, and a failing display cannot change settlement',async()=>{
 const ids=codes.slice(0,3),seen=[];
 const h=fixture({respond:(_,n)=>n===1?packet([em(ids[0]),em(ids[2])]):{body:tx(ids[1])}});
 const work=monitor(h,ids,(rows,meta)=>{
  seen.push({count:h.starts.length,rows:structuredClone(rows),meta});
  rows[0].price=99;meta.requestedCodes.length=0;
  throw Error('display consumer failed');
 },{privateOnly:[ids[2]]});
 await h.advance(1000);
 const all=await work;
 assert.deepEqual(Array.from(all,r=>r.price),[10.1,10.2,10.1]);
 assert.equal(h.starts.length,2);
 assert.equal(seen.length,1);
 assert.equal(seen[0].count,1);
 const original=seen[0].rows[0];
 assert.equal(original.quoteAt,epoch);assert.equal(original.receivedAt,epoch);
 assert.equal(seen[0].rows.length,1);assert.equal(original.code,ids[0]);
 assert(!JSON.stringify(seen).includes('"'+ids[2]+'"'));
});
test('MD36 invalid originals and contradicted ticks are withdrawn, never copied to an optimistic display',async()=>{
 const ids=codes.slice(0,5),seen=[];
 const h=fixture({respond:(_,n)=>n===1?packet([em(ids[0]),em(ids[1]),em(ids[1],{f2:10.3}),
  em(ids[2],{sourceReceipt:{quality:{withdrawn:true}}}),em(ids[3],{f124:epoch/1000-20}),em(ids[4],{canNotify:false})]):{body:' '}});
 const work=monitor(h,ids,(rows,meta)=>seen.push({rows,meta}),{privateOnly:[ids[4]]});
 await h.advance(1000);await work;
 assert(seen.length>0);
 assert.deepEqual(seen.flatMap(s=>Array.from(s.rows,r=>r.code)),[ids[0]]);
 assert(!JSON.stringify(seen).includes('"'+ids[4]+'"'));
 for(const code of [ids[1],ids[2]])assert(seen.some(s=>s.meta.withdrawn.some(t=>t.code===code&&t.quoteAt===epoch)));
});
test('MD36 an older single flight and non-monitor reads are not new public dispatches',async()=>{
 const ids=codes.slice(0,2),seen=[];
 const h=fixture({respond:(_,n)=>n%2?packet([em(ids[0])]):{body:tx(ids[1])}});
 const shared=h.api.fixture.fetchBatchSnapshotEM(ids,{monitor:true});
 assert.equal(h.starts.length,1);
 const work=monitor(h,ids,rows=>seen.push(rows));
 await h.advance(2500);await shared;
 assert.equal((await work).length,2);
 assert.equal(h.starts.length,2);
 assert.equal(seen.length,0);
 const plain=monitor(h,ids,rows=>seen.push(rows),{monitor:false});
 await h.advance(3000);
 assert.equal((await plain).length,2);
 assert.equal(seen.length,0);
});
test('MD36 sparse Tencent monitor repairs release verified chunks before later 60-code blocks',async()=>{
 const seen=[];
 const h=fixture({respond:(url,n)=>{
  if(n===1)return packet([]);
  const first=new URL(url).pathname.slice(5,11);
  return {body:tx(first)};
 }});
 const work=monitor(h,codes,(rows,meta)=>seen.push({requests:h.starts.length,ids:Array.from(rows,q=>q.code),provider:meta.provider}));
 await h.advance(5500);
 const final=await work;
 assert.deepEqual(seen.map(s=>s.requests),[2,3,4]);
 assert.deepEqual(seen.flatMap(s=>s.ids),[codes[0],codes[1],codes[61]]);
 assert(seen.every(s=>s.provider==='tencent'));
 assert.equal(h.starts.length,5);
 assert.deepEqual(Array.from(final,r=>r.code),[codes[0],codes[1],codes[61],codes[121]]);
});
const day='2026-11-13';
const sample=(code,patch={})=>({code,quoteSource:'eastmoney',price:10.1,pct:1,volume:300000,preClose:10,
 volumeUnit:'lots',quoteMode:'public-live-unverified',tradeDate:day,priceBasis:'unadjusted',baseAnalysisAllowed:true,
 canNotify:true,canTrade:true,quoteAt:epoch,receivedAt:epoch+5,quoteFreshness:'recent-unverified',...patch});
function bridge(patch={}){
 const list=codes.slice(0,6),plan={codes:list.slice(0,5),marketCodes:[list[0],list[1],list[4]],discoveryNominations:new Map([[list[4],{}]])};
 const state={lastPx:new QuotePriceCache()},dispatches=new WeakMap(),observed=[],settled=[];
 let allowed=null,now=epoch+50;
 const preview={beginFocus(roster,at,scope){
  allowed=scope;
  const receive=(rows,meta)=>observed.push({rows,meta});
  receive.finish=rows=>settled.push(rows);
  return receive;
 }};
 const roster={identity:{verifiedMembership:true},codes:new Set(list),day,receivedAt:epoch-1000};
 const handle=beginPublicFocus({plan,roster,preview,state,clock:()=>now,startedAt:epoch,dispatches,...patch});
 const meta={provider:'eastmoney',requestedCodes:list,startedAt:epoch,attemptEndedAt:epoch+10,withdrawn:[]};
 function admit(row,sent=epoch){
  dispatches.set(row,sent);
  state.lastPx.set(row.code,{quoteAt:row.quoteAt,receivedAt:row.receivedAt,quoteSource:row.quoteSource,p:row.price,wireQuote:{...row}});
 }
 return {list,allowed,state,handle,meta,admit,observed,settled,set:t=>{now=t;}};
}
test('MD13 the bridge excludes private holdings, watch-only and unconfirmed discovery codes from every path',()=>{
 const b=bridge(),rows=b.list.map(code=>sample(code));
 assert.deepEqual(b.allowed,b.list.slice(0,2));
 b.handle.receive(rows,{...b.meta,withdrawn:b.list.slice(2).map(code=>({code,quoteAt:epoch})),extraPrivate:b.list[5]});
 for(const row of rows)b.admit(row);
 b.handle.finish(rows);
 b.handle.receive(rows,b.meta);b.handle.finish();
 assert.equal(b.observed.length,1);assert.equal(b.settled.length,1);
 assert.deepEqual(b.observed[0].meta.requestedCodes,b.allowed);
 assert.deepEqual(b.settled[0].map(q=>q.code),b.allowed);
 assert.deepEqual(b.observed[0].rows.map(q=>q.code),b.allowed);
 assert.deepEqual(b.observed[0].meta.withdrawn,[]);
 assert.equal(b.observed[0].meta.extraPrivate,undefined);
 b.settled[0][0].price=99;assert.equal(rows[0].price,10.1);
});
test('MD36 cache conflicts and old or revoked observations are withheld without touching execution inputs',()=>{
 const b=bridge(),[a,c]=b.list;
 const prior=sample(a,{price:10.2});b.admit(prior);
 const blocked=sample(c);
 retainNoticeLimit(b.state.lastPx,blocked,{canNotify:false},epoch+10);
 const original=structuredClone([...b.state.lastPx]);
 b.handle.receive([sample(a),blocked],b.meta);
 assert.equal(b.observed.length,1);
 assert.equal(b.observed[0].rows.length,0);
 assert.deepEqual(b.observed[0].meta.withdrawn.map(t=>t.code),[a,c]);
 assert.deepEqual([...b.state.lastPx],original);
 b.handle.finish([prior,blocked]);assert.deepEqual(b.settled[0],[prior]);
 const old=bridge(),row=sample(a);
 old.admit(row,epoch-1);old.handle.finish([row]);
 assert.deepEqual(old.settled,[[]]);
});
test('MD36 respect the exact source deadline, no future tick, no lunch carry and seal failed rounds',()=>{
 for(const patch of [{validUntil:epoch+49},{receivedAt:epoch-1},{quoteAt:epoch+6},{canTrade:false},{canNotify:false},
    {priceBasis:'qfq'},{sourceReceipt:{quality:{withdrawn:true}}},{quoteSource:'research'},{tradeDate:'2026-11-12'}]){
  const b=bridge(),row=sample(codes[0],patch);
  b.handle.receive([row],b.meta);assert.equal(b.observed.length,0,JSON.stringify(patch));
 }
 const f=bridge();f.handle.receive([sample(codes[0],{validUntil:epoch+50})],f.meta);assert.equal(f.observed.length,1);
 const g=bridge();g.set(Date.parse(day+'T13:01:00+08:00'));
 g.handle.receive([sample(codes[0])],g.meta);g.handle.finish();g.handle.finish([sample(codes[0])]);
 assert.equal(g.observed.length,0);assert.deepEqual(g.settled,[undefined]);
 for(const patch of [{roster:null},{roster:{identity:{verifiedMembership:false}}},{startedAt:Date.parse(day+'T12:30:00+08:00')}])
   assert.equal(bridge(patch).handle,undefined);
});
