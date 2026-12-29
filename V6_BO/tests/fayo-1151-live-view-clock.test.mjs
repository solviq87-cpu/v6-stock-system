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
 test('MD36 '+source+' a dated close can show an archive time without validating the index',async tc=>{
  const {read,api}=await init(tc),v=setup(),prior='2026-12-28',at=Date.parse(prior+'T15:00:01+08:00');
  const row={code:'1.000001',name:'上证',quoteSource:'tencent-index',mode:'index-observation',
   tradeDate:prior,quoteAt:at,receivedAt:at,price:3210.55,pct:0,quoteStatus:'unknown',missingReason:'observation-only-source'};
  const closed={snapshotSchemaVersion:1,trading:false,snapshotDay:'20261228',closeSession:{day:prior},
   marketClock:{trading:false,day,openDay:true,nextOpenAt:null}};
  async function check(rows,patch,expected){
   const state={...v.read(now),...closed,...patch};
   state.dashboard.indices=rows;
   const env=await read(now,state,source),m=env.data;
   assert.equal(m.archivedIndexAt,expected);
   assert.equal(m.quoteAt,null);
   assert.equal(m.partial,true);
   assert.equal(m.indices[0].quoteStatus,'unknown');
   assert.ok(m.indices[0].reason);
   if(expected!==null)assert.notEqual(api.indexSession(state,now),'盘中');
  }
  await check([row],{},at);
  await check([row],{dashboard:{snapshotDay:''}},at);
  await check([row],{dashboard:{snapshotDay:day}},null);
  await check([{...row,quoteSource:'sina-index',quoteAt:at-10},row],{},at-10);
  for(const bad of [{receivedAt:null},{receivedAt:at-1},{receivedAt:now+1},{tradeDate:day},{revoked:true},
    {sourceConflict:true},{validUntil:at-1},{canNotify:true},{quoteSource:'unknown'},{price:0},{mode:'delayed'},
    {quoteMode:'delayed'},{evidenceStatus:'invalidated'},{source:'different'}]){
   await check([row,{...row,...bad}],{},null);
  }
  await check([row],{closeSession:null},null);
  await check([row],{snapshotDay:'20261229'},null);
  await check([row],{snapshotDay:'20261228-bad'},null);
  await check([row],{marketClock:{day,openDay:true,trading:true,nextOpenAt:null},trading:true},null);
 });
}
for(const source of ['direct','digest']){
 for(const [action,patch] of Object.entries({control:{},shortTTL:{validUntil:now+200},revoked:{revoked:true},missing:{receivedAt:null}})){
  test('MD36 '+source+' index '+action,async tc=>{
   const {read,api}=await init(tc),v=setup();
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
      if(action==='shortTTL'){
       assert.equal(i.validUntil,now+200);
       assert.equal(m.indexValidUntil,now+200);
       assert.equal(api.indexExpired(m,now+200),false);
       assert.equal(api.indexExpired(m,now+201),true);
      }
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

const {latestIndexObservations}=require('./src/core/closing-card-snapshot');
const idx={code:'1.000001',name:'上证',price:3099,pct:1,quoteAt:now-100,receivedAt:now,tradeDate:day,
 quoteSource:'tencent-index',quoteMode:'index-observation'};
const indexSession={trading:true,day:'20261229',openDay:true};
const shorter={...idx,quality:{expiresAt:now+7000}};
for(const patch of [{revoked:true},{quoteSourceConflict:true},{quoteMode:'delayed'},{quality:{revoked:true}}]){
 test('MD36 a duplicate cannot mask '+JSON.stringify(patch)+' or veto an independent source',()=>{
  const bad={...idx,...patch},peer={...idx,quoteSource:'sina-index'};
  for(const rows of [[idx,bad],[bad,idx]]){
   assert.equal(dashboardView({idxRt:{items:rows}},null,now).indices[0].quoteStatus,'unknown');
   assert.deepEqual(latestIndexObservations([rows[0]],[rows[1]],now),[]);
   const [other]=latestIndexObservations(rows,[peer],now);
   assert.equal(other.quoteSource,'sina-index');
   assert.equal(other.quoteStatus,'recent-unverified');
   assert.equal(latestIndexObservations(rows,[{...idx,quoteAt:now}],now)[0].quoteAt,now);
  }
 });
}
test('MD36 a shorter deadline cannot suppress the existing fallback at the next legal interval',async()=>{
 let t=now,pulls=0;
 const rows=['1.000001','0.399001','0.399006','1.000688'].map(code=>({...shorter,code}));
 const feed=createSessionIndexFeed({primary:async()=>rows.map(row=>({...row,receivedAt:t})),backup:async()=>{pulls++;return []},clock:()=>t});
 for(const [offset,expected] of [[0,1],[5000,1],[7000,1],[7001,2],[7002,2]]){
  t=now+offset;feed.read(indexSession);
  await new Promise(r=>setImmediate(r));
  assert.equal(pulls,expected);
 }
});
for(const reversed of [false,true]){
 test('MD36 same index instant keeps earlier supplier expiry through restore and close, reverse='+reversed,async()=>{
  const rows=[idx,shorter];
  if(reversed)rows.reverse();
  const feed=createSessionIndexFeed({primary:async()=>rows,backup:async()=>[],clock:()=>now});
  feed.read(indexSession);
  await new Promise(r=>setImmediate(r));
  const quote=feed.read(indexSession).indices[0];
  assert.equal(quote.validUntil,now+7000);
  const restored=dashboardView({idxRt:{items:rows}},null,now).indices;
  assert.equal(restored.length,1);
  assert.equal(restored[0].validUntil,now+7000);
  assert.equal(restored[0].quality,undefined);
  const [saved]=latestIndexObservations([rows[0]],[{...rows[1],receivedAt:now+100}],now+7001);
  assert.equal(saved.validUntil,now+7000);
  assert.equal(saved.quoteStatus,'unknown');
  assert.equal(saved.canTrade,false);assert.equal(saved.canNotify,false);assert.equal(saved.verifiedLive,false);
  assert.equal(idx.validUntil,undefined);
  assert.equal(shorter.validUntil,undefined);
 });
}
test('MD36 repeated supplier pull shortens but cannot extend or redate an existing tick',async()=>{
 let t=now,row=idx;
 const updates=[];
 const feed=createSessionIndexFeed({primary:async()=>[row],backup:async()=>[],clock:()=>t,onUpdate:v=>updates.push(v)});
 const pull=async r=>{row=r;t=r.receivedAt;feed.read(indexSession);await new Promise(ok=>setImmediate(ok));return feed.read(indexSession).indices[0]};
 await pull(idx);
 const changed=await pull({...shorter,receivedAt:now+5000});
 assert.equal(changed.receivedAt,now);
 assert.equal(changed.validUntil,now+7000);
 assert.equal(updates.length,2);
 assert.equal(updates.at(-1).items[0].validUntil,now+7000);
 const repeat=await pull({...idx,receivedAt:now+10000,validUntil:now+20000});
 assert.equal(repeat.quoteStatus,'unknown');
 assert.equal(repeat.validUntil,now+7000);
 assert.equal(updates.length,2);
 const current=await pull({...idx,quoteAt:now+14990,receivedAt:now+15000});
 assert.equal(current.quoteStatus,'recent-unverified');
 assert.equal(current.validUntil,undefined);assert.equal(updates.length,3);
});
for(const source of ['direct','digest']){
 test('MD36 '+source+' device uses earliest index limit without an additional read',async tc=>{
  const {read,api,requests}=await init(tc),v=setup();
  v.state.idxRt={items:[{...idx,validUntil:now+900},{...shorter,code:'0.399001',name:'深成',quality:{feed:{expiresAt:now+700}}}]};
  const packet={...v.read(now),snapshotSchemaVersion:1};
  const m=(await read(now,packet,source)).data;
  assert.equal(m.partial,false);
  assert.equal(m.indexValidUntil,now+700);
  assert.equal(api.indexExpired(m,now+700),false);
  assert.equal(api.indexExpired(m,now+701),true);
  assert.equal(requests.length,source==='digest'?2:1);
  for(const validUntil of [now-1,'bad',now+0.5]){
   packet.dashboard.indices[0].validUntil=validUntil;
   const bad=(await read(now,packet,source)).data;
   assert.equal(bad.partial,true);
   assert.ok(bad.indices[0].reason);
  }
 });
}

// C03 / POOL01 / POOL10. Exercise the real market modules and the original
// ingestPx -> authenticated dashboard -> /m registry. Synthetic rows only.
const uiMarket=await import(pathToFileURL(path.join(root,'public/nova/market.js')));
const uiPrices=await import(pathToFileURL(path.join(root,'public/nova/market-evidence.js')));
const fieldsById={f3:'pct',f5:'volume',f6:'amount',f8:'turnover',f21:'floatCap'};
const selected={...quote,price:10.4,pct:4,volume:30,amount:31200,amountUnit:'CNY',
 amountMethod:'reported',turnover:.03,floatCap:13e8,focused:true};
const disputed=(key,kind)=>kind==='wire'?{fieldIssues:{[key]:'invalid'}}:
 kind==='conflict'?{[fieldsById[key]+'Conflict']:true}:{[fieldsById[key]+'Status']:'invalid'};
const heldOrValue=(text,label,allowed,value)=>{
 if(allowed)assert.ok(text.includes(label+' '+value),text);
 else assert.doesNotMatch(text,new RegExp(label+'\\s*(?:估算\\s*)?[0-9]'));
};
for(const kind of ['wire','conflict','status'])for(const key of Object.keys(fieldsById)){
 test('C03 POOL01 invalid '+kind+' '+key+' only retires its displayed measure',()=>{
  const issue=disputed(key,kind),row={...selected,...issue,totalCap:200e8};
  const before=structuredClone(row);
  const compact=uiMarket.candidateMeasures(row);
  for(const [id,label,val] of [['f5','成交量','30手'],['f6','成交额','3.12 万元'],['f8','换手','0.03%']])
   assert.ok(compact.includes(label+' '+(id===key?'待核':val)),compact);
  const lines=uiMarket.stockCardFieldLines(row,now).join(' ');
  heldOrValue(lines,'成交额',key!=='f6','3.12 万');
  heldOrValue(lines,'换手率',key!=='f8','0.03%');
  heldOrValue(lines,'流通市值',key!=='f21','13.00 亿');
  heldOrValue(lines,'总市值',true,'200.00 亿');
  const q={...row,quoteStatus:'recent-unverified',publishedAt:now};
  const prices=uiPrices.projectCardPrices(row,q,now);
  for(const slot of [prices.record,prices.current]){
   assert.equal(slot.price,row.price);
   assert.equal(slot.pct,key==='f3'?null:4);
  }
  assert.deepEqual(row,before);
 });
}
test('C03 POOL01 valid zero, estimate and original total caps keep their own meanings',()=>{
 const zero={...selected,volume:0,volumeShares:0,amount:0,turnover:0,pct:0};
 assert.match(uiMarket.candidateMeasures(zero),/0手 · 成交额 0\.00元 · 换手 0\.00%/);
 assert.equal(uiPrices.projectCardPrices(zero,null,now).record.pct,0);
 const est={...selected,amountMethod:'market-cap-times-turnover-estimate'};
 assert.match(uiMarket.candidateMeasures(est),/估算 3\.12 万元/);
 for(const n of [29,200,500]){
  const line=uiMarket.stockCardFieldLines({...selected,totalCap:n*1e8},now).join(' ');
  heldOrValue(line,'总市值',true,n+'.00 亿');
  heldOrValue(line,'流通市值',true,'13.00 亿');
 }
});

for(const source of ['direct','digest'])for(const kind of ['control','wire','conflict','status']){
 test('C03 POOL10 '+source+' '+kind+' focus and selection fields remain independent',async tc=>{
  const {api,read,requests}=await init(tc),v=setup();
  const clean=kind==='control';
  const mixed=clean?{...selected}:{...selected,...disputed('f3',kind),turnoverStatus:'invalid',volumeStatus:'invalid',amountStatus:'invalid'};
  v.state.stocks=[mixed];v.state.candidatePool=[mixed];
  const original=structuredClone(mixed);
  const sample=async(t)=>{
   const packet={...v.read(t),snapshotSchemaVersion:1};
   const row=packet.dashboard.rows[0];
   packet.dashboard.indices=[{code:'1.000001',name:'上证',quoteAt:t-100,receivedAt:t-50,
    price:3000,pct:1,tradeDate:day,quoteSource:'tencent-index',quoteStatus:'recent-unverified'}];
   const env=await read(t,packet,source);
   assert.equal(env.status,source==='direct'?'ok':'stale');
   if(source==='digest')assert.equal(env.error.code,'PARTIAL');
   env.data.acceptStocks();
   const st=api.registry().stocks[env.data.home[0]];
   assert.equal(st.code,code);
   assert.equal(st.pickMeasures,clean?'成交量 30手 · 成交额 3.12 万元 · 换手 0.03%':'成交量 待核 · 成交额 待核 · 换手 待核');
   assert.equal(row.price,10.4);
   assert.equal(row.baseQuote.price,10.4);assert.equal(row.baseQuote.pct,clean?4:null);
   assert.deepEqual(mixed,original);
   return {row,st,market:env.data};
  };
  const first=await sample(now);
  assert.equal(first.st.price,10.4);assert.equal(first.st.pct,clean?4:null);
  const ids=clean?[null]:['f3','f5','f6','f8',null];
  for(const [i,id] of ids.entries()){
   const t=now+500*(i+1);
   const fast={...selected,price:10.5,pct:5,volume:50,amount:52500,turnover:.05,
    quoteAt:t-200,receivedAt:t-20,...(id?disputed(id,kind):{})};
   const saved=structuredClone(fast);
   v.ingest(t,fast);
   const {row,st,market}=await sample(t);
   assert.deepEqual(fast,saved);
   const q=row.currentQuote;
   assert.equal(q.focus,true);assert.equal(q.quoteAt,fast.quoteAt);
   assert.deepEqual([q.canTrade,q.canNotify,q.verifiedLive],[false,false,false]);
   assert.equal(api.focusClock(st,market,t),fast.quoteAt);
   const values=[10.5,id==='f3'?null:5,id==='f5'?null:5000,id==='f6'?null:52500,id==='f8'?null:.05];
   assert.deepEqual([q.price,q.pct,q.volumeShares,q.amountYuan,q.turnover],values,String(id));
   assert.deepEqual([st.price,st.pct,st.volume,st.amount,st.turnover],values,String(id));
  }
  const routes=source==='direct'?['/api/state']:['/api/state','/api/mobile-digest'];
  assert.deepEqual(requests,Array.from({length:ids.length+1},()=>routes).flat());
 });
}

// No accepted index. Only the focus publication may move the original owner card.
const uiVolume=await import(pathToFileURL(path.join(root,'public/nova/stock-close-binding.mjs')));
for(const source of ['direct','digest']){
 test('C03 POOL10 '+source+' no-index ignores one invalid focus measurement and restores it on a new print',async tc=>{
  const {api,read,requests}=await init(tc),v=setup();
  v.state.stocks=[selected];v.state.candidatePool=[selected];
  let market;
  const ids=[null,'f3','f5','f6','f8',null];
  for(const [i,id] of ids.entries()){
   const t=now+500*(i+1);
   const fast={...selected,price:10.5,pct:5,volume:50,amount:52500,turnover:.05,
     quoteAt:t-200,receivedAt:t-20,...(id?disputed(id,'wire'):{})};
   v.ingest(t,fast);
   const packet={...v.read(t),snapshotSchemaVersion:1};
   assert.equal(packet.dashboard.indices.length,0);
   const env=await read(t,packet,source);
   assert.equal(env.status,'error');
   assert.ok(env.stateReceipt);
   if(!market)market=api.focusHome(env.stateReceipt,t);
   else api.acceptFocusPrices(env.stateReceipt,market,t);
   const st=api.registry().stocks[market.home[0]];
   assert.equal(st.code,code);
   assert.equal(st.pickMeasures,'成交量 30手 · 成交额 3.12 万元 · 换手 0.03%');
   assert.equal(api.focusClock(st,market,t),fast.quoteAt);
   assert.deepEqual([st.price,st.pct,st.volume,st.amount,st.turnover],
    [10.5,id==='f3'?null:5,id==='f5'?null:5000,id==='f6'?null:52500,id==='f8'?null:.05],String(id));
   const text=uiVolume.stockVolumeText(st,t);
   if(id==='f5')assert.doesNotMatch(text,/5000 股/);
   else{
    assert.match(text,/成交量 5000 股/);
    if(id==='f8')assert.doesNotMatch(text,/0\.05%/);
    else assert.match(text,/换手率 0\.05%/);
   }
   assert.equal(packet.dashboard.rows[0].price,10.4);
   assert.equal(packet.dashboard.rows[0].pct,4);
  }
  const routes=source==='direct'?['/api/state']:['/api/state','/api/mobile-digest'];
  assert.deepEqual(requests,Array.from({length:ids.length},()=>routes).flat());
 });
}
