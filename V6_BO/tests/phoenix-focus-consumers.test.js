'use strict';
// Only the disposable studio server sees synthetic inputs. Drive the original
// owner endpoints and the same order of collection, validation and publication.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createFixture}=require('./helpers/v6-studio-fixture');
const at=Date.parse('2026-12-28T10:03:00+08:00'),code='600000';
const tick={code,name:'隔离样本',tradeDate:'2026-12-28',preClose:10,price:9,pct:-10,
 volume:150,volumeUnit:'lots',amount:135000,amountUnit:'CNY',amountMethod:'reported',turnover:1.3,
 quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:at-1000,receivedAt:at-100,canTrade:true,canNotify:true};
const base={...tick,price:10.1,pct:1,volume:100,amount:101000,turnover:1.1,quoteAt:at-11000,receivedAt:at-10000};
const book={capital:100000,items:[{code,name:tick.name,cost:10,shares:1000}]};
const anchor='const HD = createHoldings(';
const setup=`
fs.writeFileSync(path.join(__dirname,'holdings.json'),JSON.stringify(${JSON.stringify(book)}));
fs.writeFileSync(path.join(__dirname,'.holdings_push.json'),JSON.stringify({rep:{},once:[]}));
em.fetchKline=async()=>null;em.fetchThsActiveBatch=async()=>[];em.fetchBatchSnapshot=async()=>{
 fs.appendFileSync(path.join(__dirname,'test-collections'),'.');return [];
};
let crossRead=0;
setInterval(async()=>{
 const sample=path.join(__dirname,'test-input');
 if(!fs.existsSync(sample))return;
 const {seq,base,row,standalone,selected}=JSON.parse(fs.readFileSync(sample));
 if(seq<=crossRead)return;
 crossRead=seq;
 if(base){
  S.stocks=[base];S.stocksAt=base.receivedAt;S.stocksVersion=String(seq%10).repeat(64);
  S.candidatePool=selected?[{...base,focused:true}]:[];S.lastPx.clear();ingestPx([base]);
 }
 if(standalone)ingestPx([row]);
 else{
  const rows=await HD.collectFocus([row.code],[],async()=>[row]);
  ingestPx(require('./src/core/quote-publication-order').guardFocus(S.lastPx,rows,Date.now(),new Map(),[]));
 }
 const ack=path.join(__dirname,'test-result-'+seq);
 fs.writeFileSync(ack+'.tmp',JSON.stringify({paper:paperPrices().get(row.code)??null}));
 fs.renameSync(ack+'.tmp',ack);
},15).unref();
`;

test('one public focus observation across owner HTTP reads',async t=>{
 const original=fs.readFileSync(require.resolve('../server.js'),'utf8');
 assert.ok(original.includes(anchor));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cross-read-')),clockFile=path.join(dir,'clock');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(clockFile,String(at));
 const fixture=await createFixture({count:1,barEndAtLatestSession:true,clockFile,
  serverSource:original.replace(anchor,()=>setup+anchor)});
 t.after(()=>fixture.close());
 let seq=0;
 async function step(ms,row,options={}){
  fs.writeFileSync(clockFile,String(at+ms));
  const file=path.join(fixture.tmp,'test-input');
  fs.writeFileSync(file+'.tmp',JSON.stringify({seq:++seq,row,selected:true,...options}));
  fs.renameSync(file+'.tmp',file);
  const ack=path.join(fixture.tmp,'test-result-'+seq);
  for(let i=0;i<250&&!fs.existsSync(ack);i++)await new Promise(resolve=>setTimeout(resolve,20));
  return JSON.parse(fs.readFileSync(ack)).paper;
 }
 async function get(route){
  const result=await fixture.request('/api/'+route);
  assert.equal(result.status,200,route);return result.body;
 }
 async function quotes(){
  const result=[];
  for(const route of ['state','mobile-digest']){
   const view=await get(route),card=view.dashboard.rows.find(r=>r.code===code);
   result.push(card?.currentQuote);
  }
  result.push((await get('search?q='+code)).items.find(r=>r.code===code).currentQuote);
  for(const route of ['analyze','kline'])result.push((await get(route+'?code='+code)).currentQuote);
  return result;
 }
 const holding=async()=>(await get('holdings?view=declared')).items[0];
 await t.test('fresh source, unchanged paper mark, no display authority',async()=>{
  assert.equal(await step(0,tick,{base}),9);
  assert.ok((await holding()).acts.some(a=>a.type==='止损'));
  for(const q of await quotes()){
   assert.equal(q.price,9);assert.equal(q.quoteAt,tick.quoteAt);
   assert.equal(q.canTrade,false);assert.equal(q.canNotify,false);
  }
 });
 await t.test('a separate publication revokes a cached stop',async()=>{
  assert.equal(await step(500,{...tick,receivedAt:at+400,withdrawn:true},{standalone:true}),null);
  // Search can reach the stock registry before its next dashboard refresh.
  const hit=(await get('search?q='+code)).items.find(r=>r.code===code);
  assert.equal(hit.currentQuote,null);
  assert.deepEqual(hit.quoteReview,{code,status:'conflict',quoteAt:tick.quoteAt});
  const row=await holding();assert.equal(row.price,null);assert.ok(!row.acts.some(a=>a.urgent));
  for(const q of await quotes())assert.equal(q,null);
 });
 await t.test('rollback never supplies a new private risk decision',async()=>{
  await step(600,tick,{base});
  assert.equal(await step(1000,{...tick,quoteAt:at-3000,receivedAt:at+1000,price:10.4,pct:4}),9);
  assert.equal((await holding()).quoteQuality.canNotify,false);
  for(const q of await quotes())assert.equal(q.price,9);
 });
 await t.test('same-clock conflict cannot restore a still-recent older base',async()=>{
  assert.equal(await step(2000,{...tick,price:10.5,pct:5,receivedAt:at+1500}),null);
  assert.equal((await holding()).price,null);
  for(const q of await quotes())assert.equal(q,null);
 });
 await t.test('fresh recovery, explicit withdrawal and sparse receipt retain separate clocks',async()=>{
  const next={...tick,price:10.2,pct:2,quoteAt:at+2500,receivedAt:at+2900};
  assert.equal(await step(3000,next),10.2);
  for(const q of await quotes())assert.equal(q.price,10.2);
  await step(3500,{...next,receivedAt:at+3200,feedStatus:'withdrawn'});
  for(const q of await quotes())assert.equal(q,null);
  await step(4000,{...tick,price:10.3,pct:null,volume:undefined,amount:undefined,turnover:undefined,quoteAt:at+3800,receivedAt:at+3900});
  for(const q of await quotes()){
   assert.equal(q.price,10.3);
   for(const key of ['volumeShares','amountYuan','pct','turnover'])assert.equal(q[key],null,key);
  }
 });
 await t.test('an admitted current focus avoids a second request for the stale full-market base',async()=>{
  const file=path.join(fixture.tmp,'test-collections');
  const count=()=>fs.existsSync(file)?fs.statSync(file).size:0;
  await step(4050,tick,{base:{...base,quoteAt:at-121000,receivedAt:at-120000}});
  const before=count(),analysis=await get('analyze?code='+code);
  assert.equal(count(),before);
  assert.equal(analysis.currentQuote.price,9);
 });
 await t.test('an unselected symbol does not inherit a private current price',async()=>{
  await step(4100,tick,{base,selected:false});
  for(const q of (await quotes()).slice(2))assert.equal(q.price,base.price);
 });
});
