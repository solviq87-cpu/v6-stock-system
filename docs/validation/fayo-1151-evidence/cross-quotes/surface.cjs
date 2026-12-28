'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=process.cwd(),{createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const now=Date.parse('2026-12-28T10:03:00+08:00'),day='2026-12-28',code='600000',name='隔离样本';
const q={code,name,tradeDate:day,preClose:10,price:9,pct:-10,volume:150,volumeUnit:'lots',amount:135000,amountUnit:'CNY',amountMethod:'reported',turnover:1.3,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:now-1000,receivedAt:now-100,canTrade:true,canNotify:true};
const base={...q,price:10.1,pct:1,volume:100,amount:101000,turnover:1.1,quoteAt:now-11000,receivedAt:now-10000};
const book={capital:100000,items:[{code,name,cost:10,shares:1000}]};
const src=fs.readFileSync('server.js','utf8'),anchor='const HD = createHoldings(';
const instrument=`
fs.writeFileSync(path.join(__dirname,'holdings.json'),JSON.stringify(${JSON.stringify(book)}));
fs.writeFileSync(path.join(__dirname,'.holdings_push.json'),JSON.stringify({rep:{},once:[]}));
const mockCounters={snapshot:0};
em.fetchKline=async()=>null;em.fetchThsActiveBatch=async()=>[];em.fetchBatchSnapshot=async()=>{mockCounters.snapshot++;return []};
let sequence=0;
setInterval(async()=>{
 const f=path.join(__dirname,'sample');
 if(!fs.existsSync(f))return;
 const s=JSON.parse(fs.readFileSync(f));
 if(s.n<=sequence)return;
 sequence=s.n;
 try{
   const code='600000';
   if(s.base){
    S.stocks=[s.base];S.stocksAt=s.base.receivedAt;S.stocksVersion=String(s.n%10).repeat(64);
    S.candidatePool=[{...s.base,focused:true}];S.lastPx.clear(); ingestPx([s.base]);
   }
   let rows=s.independent?s.rows:await HD.collectFocus([code],[],async()=>s.rows);
   const rejected=new Map(),conflicts=s.conflicts||[];
   if(!s.independent)rows=require('./src/core/quote-publication-order').guardFocus(S.lastPx,rows,Date.now(),rejected,conflicts);
   ingestPx(rows);
   const last=S.lastPx.get(code),pm=paperPrices();
   const value={n:s.n,role:isReplica()?'replica':'owner',continuous:isContinuousTrading(),accepted:rows.length,rejected:rejected.get(code),lastPrice:last?.p,lastAt:last?.quoteAt,blocked:last?.priceConflict===true,paperMark:pm.get(code)??null,paperAt:pm.valuationObservations.get(code)?.row?.quoteAt??null,calls:mockCounters.snapshot};
   fs.writeFileSync(path.join(__dirname,'ack'),JSON.stringify(value));
 }catch(e){fs.writeFileSync(path.join(__dirname,'ack'),JSON.stringify({n:s.n,error:e.message}));}
},15).unref();
`;
const getTime=v=>Number.isSafeInteger(v)?v-now:null;
const summarize=(row)=>({price:row?.price??null,at:getTime(row?.quoteAt),pct:row?.pct??null,status:row?.quoteStatus??null,volume:row?.volumeShares??null,amount:row?.amountYuan??null,focus:row?.focus??false,notify:row?.canNotify??null,trade:row?.canTrade??null});
(async()=>{
 const clockFile=path.join(process.env.TMPDIR,'cross-clock-'+process.pid);fs.writeFileSync(clockFile,String(now));
 const x=await createFixture({count:1,barEndAtLatestSession:true,serverSource:src.replace(anchor,()=>instrument+anchor),clockFile});
 const out={scope:'Synthetic offline owner via original login. HTTP state, mobile digest, declared holdings, search, analysis and individual chart. Paper is the original in-memory valuation projection with zero orders.',results:{}};
 let token=x.token;const get=async url=>{const r=await x.request(url,"GET",null,token);assert.equal(r.status,200,url);return r.body};
 let n=0,clock=now;
 const vm=require('node:vm'),html=fs.readFileSync('public/nova/tianshu.html','utf8');
 const nativeMarket=await import(path.resolve('public/nova/market.js')),marketEvidence=await import(path.resolve('public/nova/market-evidence.js'));
 const client=()=>vm.runInNewContext(html.slice(html.indexOf('var LIVE_STOCKS='),html.indexOf('function liveStockArrays(){'))+
  html.slice(html.indexOf('  API.focusClock='),html.indexOf('  API.poolObservation='))+
  ';({add:regStock,rows:LIVE_STOCKS,clock:API.focusClock})',{CFG:{endpoints:{}},API:{},nativeMarket,marketEvidence,Date:class extends Date{static now(){return clock}}});
 let desktop,handheld;
 function inspect(client,view,search,first){
  const m={raw:view,trading:view.marketClock?.trading};
  const key=client.add(first?search.items?.find(r=>r.code===code):view.dashboard.rows.find(r=>r.code===code),'搜索'.replace('搜索',first?'搜索':'机会池重点股'));
  const card=client.rows[key];
  return {price:card?.price??null,at:getTime(card?.quoteAt),current:client.clock(card,m,clock)!=null,conflict:card?.quoteConflict,amount:card?.amount??null,volume:card?.volume??null};
 }

 async function test(label,time,rows,b,independent=false){
  fs.writeFileSync(clockFile,String(time));
  const file=path.join(x.tmp,'sample'),ack=path.join(x.tmp,'ack');fs.rmSync(ack,{force:true});
  fs.writeFileSync(file+'-tmp',JSON.stringify({n:++n,rows,base:b,independent}));fs.renameSync(file+'-tmp',file);
  for(let i=0;i<150&&!fs.existsSync(ack);i++)await new Promise(r=>setTimeout(r,20));
  const cache=JSON.parse(fs.readFileSync(ack));if(cache.error)throw Error(cache.error);
  if(label==='nextDay'){const renewed=await x.relogin();assert.ok(renewed.body.token);token=renewed.body.token;}
  const state=await get('/api/state'),mobile=await get('/api/mobile-digest'),hold=await get('/api/holdings?view=declared'),search=await get('/api/search?q='+code),analysis=await get('/api/analyze?code='+code),chart=await get('/api/kline?code='+code);
  let authorization=null;
  if(label==='fresh'){
   const checks=await Promise.all(['/api/search?q='+code,'/api/analyze?code='+code,'/api/state','/api/mobile-digest'].map(url=>x.request(url,'GET',null,x.viewerToken)));
   authorization=checks.map(r=>({status:r.status,focus:!!(r.body?.items?.[0]?.currentQuote?.focus||r.body?.currentQuote?.focus||r.body?.dashboard?.rows?.[0]?.currentQuote?.focus)}));
  }
  const dash=d=>{const row=d.dashboard?.rows.find(r=>r.code===code);return {...summarize(row?.currentQuote),review:row?.quoteReview?.status||null,base:row?.baseQuote?.price??null}};
  const r=hold.items?.find(v=>v.code===code);
  if(b){desktop=client();handheld=client()}
  clock=time;
  const ui={
   searchFirst:inspect(desktop,state,search,true),
   desktop:inspect(desktop,state,search,false),
   mobile:inspect(handheld,mobile,search,false),
  }
  const result={ui,authorization,cache,desktop:dash(state),mobile:dash(mobile),hold:{price:r?.price??null,at:getTime(r?.quoteQuality?.quoteAt),eligible:r?.quoteQuality?.canNotify??false,stop:r?.acts?.some(a=>a.type==='止损')??false},search:summarize(search.items?.find(r=>r.code===code)?.currentQuote),analysis:summarize(analysis.currentQuote),chart:summarize(chart.currentQuote)};
  out.results[label]=result;
  console.error(label,JSON.stringify(ui));console.error(label,JSON.stringify([cache.lastPrice,cache.blocked,cache.paperMark,...['desktop','mobile','hold','search','analysis','chart'].map(k=>[result[k].price,result[k].status??result[k].eligible])]));
 }
 try{
  await test('fresh',now,[q],base);
  await test('publishedVeto',now+500,[{...q,receivedAt:now+400,withdrawn:true}],null,true);
  await test('freshAgain',now+600,[q],base);
  await test('rollback',now+1000,[{...q,price:10.4,pct:4,quoteAt:now-3000,receivedAt:now+1000}]);
  await test('sameConflict',now+2000,[{...q,price:10.5,pct:5,receivedAt:now+1500}]);
  await test('recover',now+3000,[{...q,price:10.2,pct:2,quoteAt:now+2500,receivedAt:now+2900}]);
  await test('withdrawn',now+3500,[{...q,quoteAt:now+2500,receivedAt:now+3200,feedStatus:'withdrawn'}]);
  await test('sparse',now+4000,[{...q,quoteAt:now+3800,receivedAt:now+3900,price:10.3,pct:null,volume:undefined,amount:undefined,turnover:undefined}]);
  await test('stale',now+22000,[]);
  await test('nextDay',now+86400000,[]);
  console.log(JSON.stringify(out,null,2));
 }finally{await x.close();fs.rmSync(clockFile,{force:true})}
})().catch(e=>{console.error(e.stack?.split('\n').slice(0,5).join('\n'));process.exitCode=1});
