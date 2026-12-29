// Run from V6_BO. No servers, network, credentials or original business data.
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),require=createRequire(path.join(root,'server.js'));
const {dashboardView,projectDashboardFocus}=require('./src/core/dashboard-view');
const day='2026-12-29',now=Date.parse(day+'T10:02:00+08:00'),code='600000';
const version='a'.repeat(64),session=d=>d===day;
const quote={code,tradeDate:day,quoteSource:'tencent',price:10,priceBasis:'unadjusted',canTrade:true,canNotify:true,priceStatus:'reported',pct:0,preClose:10,volume:20,volumeUnit:'lots',quoteAt:now-1000,receivedAt:now-200};
const source=readFileSync(path.resolve(root,'server.js'),'utf8'),html=readFileSync(path.resolve(root,'public/nova/tianshu.html'),'utf8');
const extract=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i);return s.slice(i,j)};
const setup=()=>{
 let clock=now;
 const DateMock=class extends Date{static now(){return clock;}};
 const state={stocks:[quote],stocksAt:now,stocksVersion:version,candidatePool:[{...quote,focused:true}],measureSession:session,lastPx:new Map()};
 const writer=vm.createContext({S:state,require,Date:DateMock});
 vm.runInContext(extract(source,'function ingestPx(rows)','function paperPrices()'),writer);
 const read=t=>{
  clock=t;
  const d={...dashboardView(state,null,t,{measureSession:session}),trading:true};
  return {now:t,authenticated:true,sessionRole:'edit',trading:true,marketClock:{day,trading:true,openDay:true,nextOpenAt:null},dashboard:projectDashboardFocus(d,state,t,session)};
 };
 const ingest=(t,...rows)=>{clock=t;writer.ingestPx(rows)};
 return {read,ingest,state};
};
const apiScript=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)][0][1].replaceAll('import("/nova/','__localImport("');
const init=async test=>{
 const saved=['location','document','window','localStorage','fetch'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
 test.after(()=>{for(const [k,d]of saved)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];});
 let t=now;
 class MockDate extends Date{static now(){return t}constructor(...args){super(...(args.length?args:[t]))}}
 const placeholders=new Map([['qd_device','synthetic-device-mock'],['qd_role','edit']]);
 const requests=[],dummy='prior owner view';
 globalThis.location={origin:'https://offline.invalid',href:'https://offline.invalid/m',search:'',pathname:'/m',replace:()=>assert.fail('unexpected session exit')};
 globalThis.document={body:{textContent:dummy,append(){}},createElement(){return {}}};
 globalThis.localStorage={getItem:k=>placeholders.get(k)||null,setItem:(k,v)=>placeholders.set(k,v),removeItem:k=>placeholders.delete(k)};
 globalThis.window={addEventListener(){},localStorage};
 const imports=name=>import(pathToFileURL(path.resolve(root,'public/nova',name)));
 const ctx={location,document,localStorage,console,setTimeout,clearTimeout,URLSearchParams,URL,AbortController,Date:MockDate,__localImport:imports};
 ctx.window=ctx;
 vm.createContext(ctx);vm.runInContext(apiScript,ctx,{timeout:1000});
 const api=ctx.TianShuAPI;
 await api.prepareMarket();
 async function read(at,packet,source){
  t=at;
  globalThis.fetch=async url=>{
   requests.push(url.pathname);
   if(source==='digest'&&url.pathname==='/api/state')return {ok:false,status:503,json:async()=>({ok:false,error:'service temporarily unavailable'})};
   assert.equal(url.pathname,source==='digest'?'/api/mobile-digest':'/api/state');
   return {ok:true,status:200,json:async()=>packet};
  };
  return api.refresh('focus');
 }
 return {api,read,requests};
}
for(const source of ['direct','digest']){
 for(const withIndex of [false,true]){
  for(const action of ['late-deadline','late-base','on-time','withdrawal','no-change']){
  test('MD36 C03 '+[source,withIndex?'with index':'no index',action].join(' '),async tc=>{
   const {api,read,requests}=await init(tc),t=now+2500;
   const base=setup(),fast={...quote,price:10.1,pct:1,quoteAt:t-100,receivedAt:t-20},sent=action==='late-base'?quote:fast;
   base.ingest(t,sent);
   const packet=x=>{
    const b={...base.read(x),snapshotSchemaVersion:1};
    b.dashboard.indices=withIndex?[{code:'1.000001',name:'上证',quoteAt:x-100,receivedAt:x-50,price:3000,pct:1,tradeDate:day,quoteSource:'tencent-index',quoteStatus:'recent-unverified'}]:[];
    return b;
   };
   const apply=(env,m,x)=>{
    if(env.status==='error'){
     if(!env.stateReceipt)throw Error(JSON.stringify(env.error));
     if(!m)return api.focusHome(env.stateReceipt,x);
     api.acceptFocusPrices(env.stateReceipt,m,x);
     return m;
    }
    env.data.acceptStocks();
    return env.data;
   };
   const first=packet(t);
   const initial=await read(t,first,source);
   const prior=apply(initial,null,t);
   const stock=api.registry().stocks[prior.home[0]],start=api.focusClock(stock,prior,t);
   if(action!=='no-change')base.ingest(t+100,{...sent,receivedAt:t+80,...(action==='withdrawal'?{revoked:true}:{sourceReceipt:{quality:{expiresAt:t+200}}})});
   if(action==='on-time')apply(await read(t+150,packet(t+150),source),prior,t+150);
   assert.equal(start,sent.quoteAt);
   const next=packet(t+300);
   const end=await read(t+300,next,source),m=apply(end,prior,t+300);
   const current=next.dashboard.rows[0].currentQuote;
   if(action==='no-change')assert.equal(current.quoteAt,sent.quoteAt);else assert.equal(current,null);
   assert.equal(api.focusClock(stock,m,t+300),action==='no-change'?sent.quoteAt:null);
   assert.equal(next.dashboard.rows[0].price,quote.price);
   assert.equal(stock.price,action==='withdrawal'?null:sent.price);
   if(action==='late-base')assert.equal(next.dashboard.rows[0].baseQuote,null);
   if(action==='late-base'||action==='late-deadline'){
    const replay=apply(await read(t+320,first,source),m,t+320);
    assert.equal(api.focusClock(stock,replay,t+320),null);
   }
   const fresh={...fast,price:10.2,pct:2,quoteAt:t+350,receivedAt:t+375};
   base.ingest(t+400,fresh);
   const after=packet(t+450),latest=apply(await read(t+450,after,source),m,t+450);
   assert.equal(api.focusClock(stock,latest,t+450),fresh.quoteAt);
   assert.equal(stock.price,10.2);
   assert.equal(after.dashboard.rows[0].price,10);
   // A reply from before the new print must not withdraw that print.
   const replay=apply(await read(t+500,next,source),latest,t+500);
   assert.equal(api.focusClock(stock,replay,t+500),fresh.quoteAt);
   assert.equal(stock.price,10.2);
   const count=action==='on-time'||action.startsWith('late-')?5:4;
   assert.equal(requests.filter(x=>x==='/api/state').length,count);
   assert.equal(requests.filter(x=>x==='/api/mobile-digest').length,source==='digest'?count:0);
  });
  }
 }
}
const {createSessionIndexFeed}=require('./src/core/session-index-feed');
for(const source of ['direct','digest']){
 for(const [action,patch] of Object.entries({control:{},shortTTL:{validUntil:now+200},revoked:{revoked:true},missing:{receivedAt:null}})){
  test('MD36 '+source+' index '+action,async tc=>{
   const {read}=await init(tc),v=setup();
   let t=now;
   const row={quoteSource:'tencent-index',quoteMode:'index-observation',tradeDate:day,price:3000,pct:1,name:'上证',code:'1.000001',quoteAt:t-200,receivedAt:t,canTrade:false,canNotify:false,verifiedLive:false,...patch};
   const feed=createSessionIndexFeed({primary:async()=>[row],backup:async()=>[],clock:()=>t,onUpdate:r=>v.state.idxRt=r});
   const session={trading:true,day:'20261229',openDay:true};
   feed.read(session);
   await new Promise(r=>setImmediate(r));
   for (const offset of [100,300]) {
     t=now+offset;
     const raw=feed.read(session);
     const packet={...v.read(t),snapshotSchemaVersion:1},i=packet.dashboard.indices[0];
     const env=await read(t,packet,source),m=env.data;
     const usable=action==='control'||action==='shortTTL'&&offset===100;
     assert.equal(!!m?.quoteAt,usable);
     if(usable){
      assert.equal(m.quoteAt,row.quoteAt);
      assert.equal(m.partial,false);
      assert.equal(m.indices[0].reason,null);
      if(action==='control')assert.doesNotMatch(m.dashboard.statusRows[0].join(' '),/重点行情拉取中/);
     }else if(action==='shortTTL'){
      assert.equal(raw.indices[0].quoteStatus,'unknown');
      assert.equal(i.quoteStatus,'unknown');
      assert.equal(m.partial,true);assert(m.indices[0].reason);
     }
   }
  });
 }
}
