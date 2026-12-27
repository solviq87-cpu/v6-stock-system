import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSearchResults,searchObservation} from '../public/nova/search-evidence.mjs';
import {projectStateRead} from '../public/nova/market-read-scope.mjs';
import {payloadRejection} from '../public/nova/muse-wiring-state.mjs';
import {quoteObservationView} from '../src/core/quote-observation-view.js';

const day='2026-12-25',t=Date.parse(day+'T13:59:00+08:00');
function security(age,code='000063'){
 const quote={code,tradeDate:day,price:12,pct:0,priceBasis:'unadjusted',quoteSource:'tencent',quoteAt:t,receivedAt:t+500};
 const currentQuote={...quote,...quoteObservationView(quote,t+age),measuredAt:t+age};
 return {code,name:'样本科技',price:12,pct:0,currentQuote};
}
const read=(items,keyword='科技',now=t+15000)=>projectSearchResults({ok:true,items},keyword,{now}).items;
test('C05 selectable identity survives expired or unknown quotes without changing business rejection',()=>{
 const young=security(15000),old=security(15001,'600000');
 const original=structuredClone(old);
 const rows=read([young,old,{code:'000001',name:'科技',currentQuote:null}]);
 assert.equal(rows.length,3);
 assert.equal(searchObservation(rows[0],t+15000).current.pct,0);
 assert.equal(searchObservation(rows[0],t+15001).current,null);
 assert.equal(searchObservation(rows[1],t+15001).current,null);
 assert.equal(searchObservation(rows[2]).current,null);
 assert.deepEqual(old,original);
 assert.equal(payloadRejection({ok:true,items:[old]}),'stale');
 assert.equal(read([old],'600000')[0].code,old.code);
});
test('C05 no mixed stock, malformed envelope, nested denial, simulation or inherited identity',()=>{
 const stock=security(3000);
 for(const patch of [{ok:false},{ok:undefined},{error:'bad'},{locked:true},{stale:true},{sessionRole:'view'}])
  assert.throws(()=>projectSearchResults({ok:true,items:[stock],...patch},stock.code));
 for(const patch of [{code:'600000'},{canNotify:true},{canTrade:true},{verifiedLive:true},{quoteStatus:'locked'},
  {freshness:'stale'},{mock:true},{sourceFields:{authenticated:false}},{role:'view'},
  {sourceFields:{identityChanged:true}},{sourceFields:{sessionChanged:true}},{sourceFields:{sessionRole:'view'}},
  {nested:{denied:true}},{nested:{locked:true}},{nested:{error:'unavailable'}}])
  assert.throws(()=>read([{...stock,currentQuote:{...stock.currentQuote,...patch}}]),JSON.stringify(patch));
 assert.throws(()=>read([stock],'000064'));
 assert.throws(()=>read([stock,stock]));
 assert.throws(()=>read([{...stock,code:'00063'}]));
 assert.throws(()=>read(Array.from({length:16},(_,i)=>security(3000,String(600000+i)))));
 assert.throws(()=>projectSearchResults({items:[stock]},stock.code,{legacy:true}));
});
test('C05 future receipts cannot become current during a repaint and an unbound source never provides prices',()=>{
 const row=security(3000);
 const [future]=read([row],row.code,t+2000);
 assert.equal(searchObservation(future,t+4000).current,null);
 for(const patch of [{source:'other'},{priceBasis:null},{mode:'fallback'},{quoteProvider:'different'},{price:15},{pct:1},{quoteAgeMs:101}])
  assert.equal(searchObservation({...row,currentQuote:{...row.currentQuote,...patch}},t+4000).current,null);
});
test('new owner: idle disabled paper accounts cannot veto market reads or mask a real discrepancy',()=>{
 const ledger=key=>({accountId:key,enabled:false,initial:100,cash:100,equity:100,availableCash:null,reservedCash:null,
  positions:[],trades:[],realizedSeries:[],tradesTotal:0,tradesShown:0,marketValue:0,realized:0,totalPnl:0,totalPct:0,
  cashEvidence:{status:'unknown'},valuationCoverage:{complete:true,priced:0,positions:0},
  audit:{key,ok:true,incomplete:false,truncated:false,cash:100,cashCalc:100,trades:0,settlementCount:0,tradesDropped:0,dCash:0,dRealized:0,dPos:0}});
 const raw={snapshotSchemaVersion:1,authenticated:true,sessionRole:'edit',marketClock:{day,trading:false},dashboard:{},paper:{pool:ledger('pool'),pre:ledger('pre')}};
 const before=structuredClone(raw);
 assert.ok(payloadRejection(raw));
 assert.equal(payloadRejection(projectStateRead(raw).state),null);
 assert.deepEqual(raw,before);
 assert.throws(()=>projectStateRead({...raw,authenticated:false}));
 for(const change of [{cash:-1},{availableCash:5},{reservedCash:1},{tradesShown:1},{positions:[{}]},
  {accountId:'pre'},{audit:{...raw.paper.pool.audit,incomplete:true}},{detail:{locked:true}},{denied:true}]){
  const output=projectStateRead({...raw,paper:{...raw.paper,pool:{...raw.paper.pool,...change}}});
  assert.ok(payloadRejection(output.state),JSON.stringify(change));
 }
});

test('local close lookup supplies identity only, preserves provider precedence and the shared 15-row limit',async()=>{
 const {readFileSync}=await import('node:fs');
 const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
 const start=server.indexOf("if (p === '/api/search' && req.method === 'GET') {");
 const end=server.indexOf('function chartFocus(',start);
 assert.ok(start>0&&end>start);
 const search=new Function('u','closeScanRuntime','S','process','detailQuote',
  "const res={setHeader(){}},req={method:'GET'},p=u.pathname,json=(_,body)=>body;"+server.slice(start,end));
 const symbols=Array.from({length:20},(_,i)=>({code:String(i).padStart(6,'0'),name:'历史样本'+i}));
 const runtime={read:()=>({reportedBars:new Map()}),localSymbols:()=>symbols};
 const find=q=>search(new URL('http://localhost/api/search?q='+encodeURIComponent(q)),runtime,
  {stocks:[{code:'000001',name:'最新样本'}]},{env:{}},()=>null);
 const rows=find('样本').items;
 assert.equal(rows.length,15);
 assert.equal(new Set(rows.map(row=>row.code)).size,15);
 assert.equal(rows[0].name,'最新样本');
 assert.deepEqual(find('000003').items,[{...symbols[3],price:null,pct:null,currentQuote:null}]);
 assert.equal(find('历史样本3').items[0].code,'000003');
});

test('analysis and daily marks reject ambiguous dates before any archive, market, or account lookup',async()=>{
 const {readFileSync}=await import('node:fs');
 const {createRequire}=await import('node:module');
 const file=new URL('../server.js',import.meta.url),source=readFileSync(file,'utf8');
 for(const path of ['/api/analyze','/api/kline-marks']){
  const start=source.indexOf("if (p === '"+path+"' && req.method === 'GET') {");
  const end=source.indexOf('\n  }',start);
  assert.ok(start>0&&end>start);
  let reads=0;
  const controller=new Function('u','p','req','res','json','require','closeScanRuntime','process',
    source.slice(start,end+4));
  const runtime={localHistory(){reads++},chart(){reads++}};
  const queries=['day=2026-12-24&day=2026-12-25','day=2026-12-25&day=2026-12-24'];
  if(path.endsWith('marks'))queries.push('prefer=reported&prefer=other','prefer=other&prefer=reported');
  for(const query of queries){
   const url=new URL('http://localhost'+path+'?code=000837&'+query);
   const reply=await new Promise(resolve=>controller(url,path,{method:'GET'},{},(_,value)=>resolve(value),
    createRequire(file),runtime,{env:{V6_LOCAL_READONLY_MARKET:'1'}}));
   assert.equal(reply.ok,false);
   assert.match(reply.error,/唯一/);
   assert.equal(reads,0);
  }
 }
});
