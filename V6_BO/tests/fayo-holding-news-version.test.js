'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const now=Date.parse('2026-12-28T10:03:00+08:00'),code='600000';
const item={code,name:'隔离样本',cost:10,shares:1000};
const quote={code,price:9.5,preClose:9.5,pct:0,quoteSource:'tencent',priceBasis:'unadjusted',
 quoteAt:now-1000,receivedAt:now-500,canTrade:true,canNotify:true};
const negative=(id,patch={})=>({code:id,title:'公司收到监管函',summary:'隔离样本',
 showTime:new Date(now-10000).toISOString(),stockList:['1.600000'],...patch});

test('original stock and declared HTTP reads apply current evidence within a single quote window',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'holding-news-')),clockFile=path.join(dir,'clock');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const clock=n=>fs.writeFileSync(clockFile,String(now+n));
 clock(0);
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const setup='const HD = createHoldings(',read="if (p === '/api/stock-news-risk' && req.method === 'GET') {";
 // Only the isolated boot copy receives synthetic quotes and provider pages.
 // Use the normal journal, refresh, owner login and both original GET routes.
 const serverSource=source.replace(setup,()=>`
 fs.writeFileSync(path.join(__dirname,'holdings.json'),JSON.stringify(${JSON.stringify({capital:100000,items:[item]})}));
 let sample,reads=0;
 em.fetchBatchSnapshot=async()=>{fs.writeFileSync(path.join(__dirname,'reads'),String(++reads));return [${JSON.stringify(quote)}]};
 em.fetchKline=async()=>null;em.fetchThsActiveBatch=async()=>[];
 fetchNewsPage=async col=>({success:!(col===104&&sample.partial),data:{fastNewsList:col===101?sample.rows:[]}});
 ensureSectorStocks=async()=>{};
 pushAll=()=>{fs.writeFileSync(path.join(__dirname,'unexpected-send'),'blocked')};
 `+setup).replace(read,()=>read+`
 return (async()=>{
 sample=JSON.parse(fs.readFileSync(path.join(__dirname,'sample')));
 if(sample.rows)await refreshNews();
 if(sample.force)await HD.compute(true);
 fs.writeFileSync(path.join(__dirname,'decision'),String(newsWarnsCode("600000")));
 `).replace("  }\n  if (p === '/api/quote-cross-check')",s=>" })().catch(()=>{res.writeHead(500);res.end()});\n"+s)
 .replace('const NEWS_EVIDENCE_ROOT=process.env.V6_NEWS_EVIDENCE_DIR||',"const NEWS_EVIDENCE_ROOT=");
 const x=await createFixture({count:0,serverSource,clockFile});
 t.after(()=>x.close());
 const inspect=async (offset,changes={})=>{
  clock(offset);
  fs.writeFileSync(path.join(x.tmp,'sample'),JSON.stringify(changes));
  const stock=await x.request('/api/stock-news-risk?code='+code),read=await x.request('/api/holdings?view=declared');
  assert.equal(stock.status,200);assert.equal(read.status,200);
  const row=read.body.items[0];
  assert.equal(row.price,quote.price);assert.equal(row.quoteQuality.canNotify,true);
  assert.equal(fs.existsSync(path.join(x.tmp,'unexpected-send')),false);
  return [stock.body.status,row.newsStatus,row.badNews,row.acts.some(a=>a.type==='减仓'&&a.urgent)];
 };
 const veto=['blocked','available',true,true],clear=['available','available',false,false],gap=['unknown','unknown',false,false];
 const first=negative('first'),next=negative('next'),withdraw=a=>({...a,title:'已撤稿',retracted:true});
 assert.deepEqual(await inspect(0,{rows:[first]}),veto);
 await t.test('withdrawal invalidates a warm reduction without refreshing market data',async()=>{
  assert.deepEqual(await inspect(100,{rows:[withdraw(first)]}),clear);
  assert.equal(fs.readFileSync(path.join(x.tmp,'reads'),'utf8'),'1');
 });
 await t.test('a new direct negative cannot leave the previous clean result cached',async()=>{
  await inspect(150,{force:true});assert.deepEqual(await inspect(300,{rows:[next]}),veto);
 });
 await t.test('a warm journal cannot supply a future first observation, even on a fresh calculation',async()=>{
  assert.deepEqual(await inspect(250,{force:true}),gap);
 });
 await t.test('the original decision consumer cannot promote a not-yet-recorded event either',async()=>{
  const decision=()=>fs.readFileSync(path.join(x.tmp,'decision'),'utf8');
  const future=decision();
  const restored=await inspect(310);
  assert.deepEqual([future,decision(),restored],['false','true',veto]);
 });
 await t.test('independent current negative survives a partial provider outage',async()=>{
  assert.deepEqual(await inspect(400,{rows:[],partial:true,force:true}),['unknown','unknown',true,true]);
 });
 await t.test('missing local evidence is unknown on the first read and on recomputation',async()=>{
  assert.deepEqual(await inspect(500,{rows:[],force:true}),veto);
  const archive=path.join(x.tmp,'data','news-evidence');
  fs.renameSync(archive,archive+'-aside');
  try{
   const warm=await inspect(510),forced=await inspect(520,{force:true});
   assert.deepEqual([warm,forced],[gap,gap]);
  }finally{fs.renameSync(archive+'-aside',archive);}
 });
 await t.test('unknown source clock is security-specific and never cancels separate valid evidence',async()=>{
  const other=negative('elsewhere',{stockList:['1.600001'],showTime:null});
  assert.deepEqual(await inspect(550,{rows:[withdraw(next),other],force:true}),clear);
  assert.deepEqual(await inspect(600,{rows:[negative('missing-time',{showTime:null})],force:true}),gap);
  assert.deepEqual(await inspect(650,{rows:[negative('independent')],force:true}),['unknown','unknown',true,true]);
 });
});

// Exercise both production notice builders. The sink stays inside the test.
function beforeDelivery(t,{price=9.5,pct=0,add=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'holding-news-sink-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'holdings.json'),JSON.stringify({capital:100000,items:[item]}));
 const persisted=path.join(dir,'.holdings_push.json');
 fs.writeFileSync(persisted,JSON.stringify({rep:{},once:[]}));
 const sink=[];
 let negative=!add,change=true;
 const snap={...quote,price,pct,preClose:price/(1+pct/100)};
 if(add)Object.assign(snap,{mainInflow:1000000,mainPct:2,fundsSource:'tencent',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:now,fundsRetrievedAt:now});
 const rows=Array.from({length:10},()=>({close:8,high:price}));
 const h=require('../holdings')({fs,path,dir,nowDate:()=>new Date(now),dataWindow:()=>true,
  S:{stocks:[],klines:new Map([[code,{rows}]])},
  newsContext:()=>({evidenceStatus:'available',goodAll:[],goodCodes:new Set(),badCodes:new Set(negative?[code]:[]),
   badAll:negative?[{id:'first',type:'bad',codes:[code],newsEvidence:{eventHash:'a'.repeat(64)}}]:[]}),
  em:{fetchBatchSnapshot:async()=>[snap],fetchThsActiveBatch:async()=>[]},
  sseSend(){},sseSendEdit(){},privReady(){if(change)negative=add;return true;},
  pushAll(message){sink.push(message);}});
 return {h,sink,state:()=>JSON.parse(fs.readFileSync(persisted)),restore:()=>{change=false;negative=!add;}};
}
test('retraction after formatting suppresses news-only actions and releases their dedupe key',async t=>{
 const x=beforeDelivery(t);
 await x.h.watch();
 assert.deepEqual(x.state().rep,{});assert.equal(x.sink.length,0);
 assert.equal((await x.h.checkNow()).fired,0);assert.equal(x.sink.length,0);
 x.restore();await x.h.watch();
 assert.equal(x.sink.length,1);assert.match(x.sink[0],/【减仓】/);
});
test('a veto arriving before handoff prevents add advice without consuming the once key',async t=>{
 const x=beforeDelivery(t,{add:true,price:10.2,pct:2});
 await x.h.watch();assert.deepEqual(x.state().once,[]);assert.equal(x.sink.length,0);
 x.restore();await x.h.watch();assert.equal(x.sink.length,1);assert.match(x.sink[0],/【加仓】/);
});
test('same-price independent evidence survives a retraction without repeating the invalid reason',async t=>{
 for(const [data,expected] of [[{pct:-4},/【减仓】/],[{price:9},/【止损】/]]){
  const x=beforeDelivery(t,data);
  await x.h.watch();
  assert.equal(x.sink.length,1);assert.match(x.sink[0],expected);assert.doesNotMatch(x.sink[0],/有利空消息/);
 }
});
