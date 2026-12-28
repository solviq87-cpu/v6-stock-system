'use strict';
// #168 C03 MD12 MD13 STR08. Isolate the actual production scanners with
// their existing controlled quote, K and funds fixtures. No notifications.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
function fromSuite(name,end,names){
 const file=require.resolve('./'+name+'.test.js'),src=fs.readFileSync(file,'utf8');
 const to=src.indexOf(end);assert.ok(to>0);
 return Function('require',src.slice(0,to)+'\nreturn {'+names+'}')(require('node:module').createRequire(file));
}
const sim=fromSuite('signal-condition-producers','async function pair(','sandbox,stock,now');
const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
const layer=(row,path)=>path?path.split('.').reduce((v,k)=>v[k]??={},row):row;
const caps=[29,200,500];
function similarity(){
 const {c,rows,run,setNow}=sim.sandbox(),at=sim.now;
 for(const name of ['findSimilarStocks','similarPublicationCurrent','scanSimilarPush'])run(name);
 const stocks=[sim.stock({code:'000008',pct:8,receivedAt:at-100}),
  ...caps.map((cap,i)=>sim.stock({code:'00000'+(i+1),pct:2,receivedAt:at-100,floatCap:26e8,totalCap:cap*1e8}))];
 Object.assign(c.S,{stocks,stocksVersion:'a'.repeat(64),stocksAt:at-50,simPushed:new Map()});
 let hook=()=>{},score=90;
 Object.assign(c,{_similarPublished:null,outN:()=>0,outWhy:()=>'',taskSet:()=>{},modDayTake:()=>false,pushLog(){},
  _simScore:()=>score,_simRows:async(code,r)=>{
   const snapshot=c.S.klines.get(code);
   if(r)r.meta={snapshot:{...snapshot,rows:undefined},cacheLayer:'memory'};
   hook(code);return snapshot.rows;
  }});
 for(const row of stocks)c.S.klines.set(row.code,{code:row.code,receivedAt:at-500,adjust:'qfq',src:'tx',rows:structuredClone(rows)});
 return {stocks,at,c,setNow,change:f=>{hook=f;},setScore:v=>{score=v;},
  async read(){await c.scanSimilarPush();return c.similarPublicationCurrent()?Array.from(c.S.similar.items,x=>x.code):[];},
  current:()=>c.similarPublicationCurrent()};
}
function big(){
 const {c,run,setNow}=sim.sandbox(),at=sim.now;
 run('applyObservedFunds');run('scanBigMoneyInner');
 const stocks=caps.map((cap,i)=>sim.stock({code:'00000'+(i+1),receivedAt:at-100,
  totalCap:cap*1e8,floatCap:26e8,fundsSourceTimestamp:at-1000,fundsRetrievedAt:at-100,
  fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY'}));
 c.A.limitUpProbability=()=>.80;
 Object.assign(c.S,{stocks,stocksAt:at-50,stocksVersion:'f'.repeat(64)});
 const cache={rows:stocks,at:c.S.stocksAt,version:c.S.stocksVersion};
 Object.assign(c,{_bmPublished:cache,_similarPublished:null});
 for(const name of ['screeningDisplay','similarPublicationCurrent','outNState'])run(name);
 return {stocks,at,c,change:f=>{c.enrichHigh20=async()=>f();},setNow,current:()=>c.bigMoneyBatchCurrent(cache),
  async read(){try{return Array.from(await c.scanBigMoneyInner(cache),x=>x.code);}
   catch(e){if(/BIGMONEY_MARKET_PUBLICATION_CHANGED/.test(e.message))return [];throw e;}}};
}
const all=['000001','000002','000003'];
for(const [kind,make] of [['bigmoney',big],['similar',similarity]]){
 test(kind+' binds initial risk, supplier clocks and security identity before ranking',async t=>{
  const failures=[];let probes=0;
  for(const field of ['isST','excluded','riskWarning','quoteScreeningVeto','suspended','sourceConflict','symbol','duplicate','tradeStatus','tradable']){
   const h=make(),row=h.stocks.at(-1);
   if(field==='duplicate')h.stocks.push({...row});
   else row[field]=({symbol:'600000',tradeStatus:'halted',tradable:false})[field]??true;
   ++probes;if((await h.read()).join()!==all.slice(0,2).join())failures.push(field);
  }
  for(const path of layers)for(const field of ['firstKnownAt','publishedAt','withdrawn','validUntil']){
   const h=make(),source=layer(h.stocks.at(-1),path);
   source[field]=field==='withdrawn'?true:h.at-(field==='validUntil'?1:49);
   ++probes;if((await h.read()).join()!==all.slice(0,2).join())failures.push([path,field]);
  }
  t.diagnostic(JSON.stringify({probes,errors:failures.length}));assert.deepEqual(failures,[]);
 });
 test(kind+' invalidates in-place corrections during selection and after publication',async t=>{
  const failures=[];let probes=0;
  for(const phase of ['during','cached'])for(const path of layers){
   const h=make(),row=h.stocks.at(-1),source=layer(row,path);
   source.revoked=false;
   const change=()=>{source.revoked=true;};
   if(phase==='during')h.change(change);
   const codes=await h.read();
   if(phase==='cached'){assert.deepEqual(codes,all);assert.equal(h.current(),true);change();}
   ++probes;if(phase==='during'?codes.length:h.current())failures.push([phase,path]);
  }
  t.diagnostic(JSON.stringify({probes,errors:failures.length}));assert.deepEqual(failures,[]);
 });
 test(kind+' honors the original inclusive expiry, source publication and 10-minute limit',async()=>{
  for(const path of layers){
   const h=make();Object.assign(layer(h.stocks.at(-1),path),{publishedAt:h.at-50,validUntil:h.at+1});
   assert.deepEqual(await h.read(),all);h.setNow(h.at+1);assert.equal(h.current(),true);
   h.setNow(h.at+2);assert.equal(h.current(),false);
  }
  const h=make();assert.deepEqual(await h.read(),all);h.setNow(h.at+599000);
  assert.equal(h.current(),true);h.setNow(h.at+599001);assert.equal(h.current(),false);
 });
}
test('similarity does not borrow an ineligible reference or a withdrawn/late K series',async t=>{
 const errors=[];let probes=0;
 for(const code of ['000008','000003'])for(const stage of ['stock','snapshot','bar'])for(const path of layers){
  const h=similarity(),snapshot=h.c.S.klines.get(code);
  const row=stage==='stock'?h.stocks.find(x=>x.code===code):stage==='bar'?snapshot.rows.at(-1):snapshot;
  layer(row,path).publishedAt=(stage==='stock'?h.c.S.stocksAt:snapshot.receivedAt)+1;
  ++probes;
  if((await h.read()).join()!==(code==='000008'?'':all.slice(0,2).join()))errors.push([code,stage,path]);
 }
 t.diagnostic(JSON.stringify({probes,errors:errors.length}));assert.deepEqual(errors,[]);
});
test('similarity retires cached K changes, deduplicates references and preserves the original float exception',async()=>{
 for(const type of ['snapshot','row','replace']){
  const h=similarity(),k=h.c.S.klines.get('000008');assert.deepEqual(await h.read(),all);
  if(type==='replace')h.c.S.klines.set(k.code,{...k});else (type==='snapshot'?k:k.rows.at(-1)).revoked=true;
  assert.equal(h.current(),false);
 }
 const h=similarity();
 h.stocks.unshift({...h.stocks[0],code:'000009'});h.c.S.klines.set('000009',{...h.c.S.klines.get('000008'),code:'000009'});
 assert.deepEqual(await h.read(),all);
 h.setScore(89);assert.deepEqual(await h.read(),[]);
 h.stocks.at(-1).floatCap=35e8;assert.deepEqual(await h.read(),['000003']);
});

test('big-money retains the 35-yi float rule and its original 80-point exception across total caps',async()=>{
 const h=big();assert.deepEqual(await h.read(),all);
 h.c.A.limitUpProbability=()=>.79;assert.deepEqual(await h.read(),[]);
 h.stocks.at(-1).floatCap=35e8;assert.deepEqual(await h.read(),['000003']);
});

test('a real zero and missing similar-history evidence are different cache outcomes',async()=>{
 const h=similarity();h.setScore(89);
 assert.deepEqual(await h.read(),[]);assert.equal(h.current(),true);
 const old=h.c.S.similar;
 h.c._simRows=async()=>[];
 assert.deepEqual(await h.read(),[]);assert.equal(h.current(),false);
 assert.equal(h.c.S.similar,old);
});
test('the state view preserves the frozen card and the original scan count while hiding held live items',async()=>{
 const h=big(),{c}=h;
 assert.deepEqual(await h.read(),all);
 const original=c.S.bigMoney;
 Object.assign(c,{OUT_N:{bigmoney:{label:'order size'},similar:{label:'similar'}},outN:()=>3,outNShown:()=>3,
   _similarPublished:{...c._bmPublished},S:{...c.S,similar:{time:original.time,items:original.items}}});
 const view=(frozen=false)=>c.screeningDisplay(original,frozen,h.at);
 const first=view();assert.equal(first.bigMoney,original);
 for(const k of ['bigmoney','similar'])assert.equal(c.outNState(first)[k].shown,3);
 h.stocks[0].sourceReceipt={quality:{revoked:true}};
 const held=view();assert.equal(held.bigMoney.items.length,0);assert.equal(held.bigMoney.freshness,'held');
 for(const k of ['bigmoney','similar']){
  const result=c.outNState(held)[k];
  assert.equal(result.n,3);assert.equal(result.shown,0);assert.equal(result.freshness,'held');
 }
 assert.equal(view(true).bigMoney,original);assert.equal(original.items.length,3);
});
test('a missing previous volume does not create an apparent increase when the mean condition fails',async()=>{
 const h=similarity();
 for(const row of h.stocks.slice(1)){
  row.price=8;
  delete h.c.S.klines.get(row.code).rows.at(-2).volume;
 }
 assert.deepEqual(await h.read(),[]);assert.equal(h.current(),true);
 h.c.S.klines.get('000002').rows.at(-2).volume=5;
 assert.deepEqual(await h.read(),['000002']);
});
