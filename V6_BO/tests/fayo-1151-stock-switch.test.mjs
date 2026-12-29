import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as closeStock from '../public/nova/stock-close-binding.mjs';
import * as chartPeriods from '../public/nova/stock-chart-periods.mjs';
import * as marketEvidence from '../public/nova/market-evidence.js';
import * as nativeMarket from '../public/nova/market.js';
import {receiptOk} from '../public/nova/muse-wiring-state.mjs';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
function section(start,end){
 const i=html.indexOf(start),j=html.indexOf(end,i+1);
 assert.ok(i>=0&&j>i,start);
 return html.slice(i,j);
}
const code='600001',day='2025-12-29',at=Date.parse(day+'T15:05:00+08:00');
const endpoints={stock:'/api/analyze',kline:'/api/kline',klineMarks:'/api/kline-marks',stockNewsRisk:'/api/stock-news-risk'};
const state={sessionRole:'edit',marketClock:{trading:false},localCloseBreadth:{day},
 closeScan:{day,snapshotId:'a'.repeat(24),historicalOnly:true,decisionUsable:false,canTrade:false,canNotify:false}};
const next=()=>new Promise(done=>setImmediate(done));

test('C05 C23 a stock reply cannot displace the local search command between press and release',async()=>{
 const children=[],list={
   replaceChildren(...nodes){children.splice(0,children.length,...nodes)},
   append(node){children.push(node)},
   get childElementCount(){return children.length},
   querySelectorAll:()=>[]
 };
 let reply;
 const pending=new Promise(resolve=>{reply=resolve});
 const ui={isLive:()=>true,AbortController,WeakMap,esc:String,setTimeout:done=>done(),viewQuotes:null,
   FEATURES:[['学习日报','research','card-C23','']],$:()=>list,
   TianShuAPI:{search:()=>pending},
   document:{createElement:()=>({dataset:{},childNodes:[],
     remove(){const i=children.indexOf(this);if(i>=0)children.splice(i,1)},
     replaceWith(...nodes){const i=children.indexOf(this);if(i>=0)children.splice(i,1,...nodes)}
   })}};
 runInNewContext(section('var searchSeq=0,','$("#searchInput").addEventListener("input"'),ui);
 const done=ui.renderSearch('学习日报');
 await next();
 assert.equal(children.length,2);
 const pressed=children[0];
 assert.equal(pressed.dataset.anchor,'card-C23');
 assert.equal(children[1].textContent,'正在搜索股票…');
 reply({status:'ok',data:{hits:[]}});
 await done;
 assert.equal(children.length,1);
 assert.equal(children[0],pressed);
});
const bar={code,date:day,open:10,high:12,low:9,close:11,volumeShares:40,period:'day'};
const chart={ok:true,code,rows:[bar],dataQuality:{source:'isolated',securityIdentity:'matched',tradeDate:day,receivedAt:at,priceBasis:'qfq'}};
const marks={ok:true,code,asOf:day,historySource:'isolated',historyReceivedAt:at,focusBar:bar,priceBasis:'qfq',algo:{buy:[],t:[],lock:[]}};
const detail={ok:true,code,name:'隔离样本',asOf:day,currentQuote:null};
function api(sessionRequest,raw=structuredClone(state)){
 // Use the application transport, validation and registry. Supply only the session's HTTP result.
 const source=section('function nowISO()','function delay(')+
   section('function requestFailure(','/* live 写请求')+
   section('var LIVE_STOCKS=','function liveStockArrays(){')+
   section('function normalizeResearchDay(','function researchContext(')+
   '({liveGet,'+section('stock: async function(code,','search: function(')+'})';
 return runInNewContext(source,{CFG:{mode:'live',endpoints},sessionRequest,chartPeriods,closeStock,marketEvidence,nativeMarket,
   readSelection:()=>({market:{raw},stateRole:raw.sessionRole}),receiptOk,URLSearchParams,DOMException,
   setTimeout,clearTimeout,window:{AbortController},AbortController});
}
test('abandoning a selected stock retires its shared read before an immediate A B A reselect',async()=>{
 const calls=[];
 const {liveGet}=api((path,{signal})=>new Promise(done=>calls.push({done,signal})));
 const read=owner=>liveGet('/api/analyze?code='+code,'analysis',undefined,false,undefined,owner.signal);
 const first=new AbortController(),again=new AbortController();
 const a=read(first),same=read(first);
 first.abort();
 const b=read(again);
 const retired=calls[0].signal.aborted;
 calls[0].done({ok:true,code,version:1});
 await next();
 const joined=read(again);
 for(const call of calls.slice(1))call.done({ok:true,code,version:2});
 const replies=await Promise.all([a,same,b,joined]);
 assert.equal(retired,true);
 assert.equal(calls.length,2);
 assert.deepEqual(replies.slice(2).map(x=>x.data.version),[2,2]);
});
test('leaving one card never cancels a simultaneous reader on another card',async()=>{
 for(const unscoped of [false,true]){
  const calls=[];
  const {liveGet}=api((path,{signal})=>new Promise(done=>calls.push({done,signal})));
  const a=new AbortController(),b=new AbortController();
  const read=owner=>liveGet('/api/kline?code='+code,'chart',undefined,false,undefined,owner);
  const first=read(a.signal),second=read(unscoped?undefined:b.signal);
  a.abort();
  assert.equal(calls.length,1);
  assert.equal(calls[0].signal.aborted,false);
  calls[0].done(chart);
  assert.equal((await second).data.code,code);
  await first;
 }
});
test('live analysis and marks do not wait for news, a mismatched supplement is independently retried',async()=>{
 const calls=[],parts=[];
 let news,done;
 const service=api(async path=>{
  calls.push(path.split('?')[0]);
  if(path.startsWith(endpoints.stockNewsRisk))return new Promise(resolve=>{news=resolve});
  if(path.startsWith(endpoints.klineMarks))return calls.filter(p=>p===endpoints.klineMarks).length===1?{...marks,code:'600002'}:marks;
  return detail;
 });
 const open=service.stock(code,null,()=>true,(kind,value,retry)=>parts.push({kind,value,retry})).then(reply=>{done=reply});
 await next();
 const early=done?.data?.stock?.code,earlyParts=parts.map(p=>[p.kind,p.value]);
 news({ok:true,code});await open;await next();
 assert.equal(early,code);
 assert.deepEqual(earlyParts,[['marks',null]]);
 assert.equal(parts[1].value.code,code);
 await parts[0].retry();
 assert.equal(parts[2].value.code,code);
 assert.deepEqual(calls,[endpoints.stock,endpoints.klineMarks,endpoints.stockNewsRisk,endpoints.klineMarks]);
});
test('only primary analysis is retried and a previous selection cannot publish delayed parts',async()=>{
 const calls=[],parts=[];
 let current=true;
 const service=api(async path=>{calls.push(path);return detail});
 await service.stock(code,null,()=>current,(...args)=>parts.push(args),undefined,true);
 assert.deepEqual(calls,[endpoints.stock+'?code='+code]);
 const open=service.stock(code,null,()=>current,(...args)=>parts.push(args));
 current=false;
 assert.equal((await open).status,'empty');
 await next();assert.equal(parts.length,0);
});
test('a historical selection waits for its immutable marks and rejects a changed close snapshot',async()=>{
 const raw=structuredClone(state),calls=[],parts=[];
 let finish,finished=false;
 const bound={historicalOnly:true,canTrade:false,canNotify:false,closeSnapshotId:raw.closeScan.snapshotId};
 const member={...bound,code,closeDay:day};
 const quote={code,tradeDate:day,price:11,quoteAt:at-2000,quoteRecordId:'b'.repeat(64),receivedAt:at};
 const service=api(async path=>{
  calls.push(path);
  if(path.startsWith(endpoints.klineMarks))return new Promise(done=>{finish=done});
  return {...detail,...quote,...bound,currentQuote:quote};
 },raw);
 const open=service.stock(code,member,()=>true,(...args)=>parts.push(args)).then(result=>{finished=true;return result});
 await next();assert.equal(finished,false);
 raw.closeScan.snapshotId='b'.repeat(24);
 finish({...marks,...bound});
 const result=await open;
 assert.equal(result.error.code,'IDENTITY');
 assert.equal(calls.length,2);
 assert.ok(calls.every(p=>p.includes('snapshot='+bound.closeSnapshotId)&&p.includes('day='+day)));
 assert.deepEqual(parts,[]);
});
test('daily chart reuse never promotes invalid rows or a mark from a different series',async()=>{
 let calls=0;
 const service=api(async()=>++calls===1?{...chart,rows:[{...bar,code:'600002'}]}:chart);
 const page={code,marks:{...marks,historySource:'other'}};
 const read=period=>service.kline(code,period,null,null,null,page);
 assert.equal((await read('day')).status,'error');
 assert.equal(page.daily,undefined);
 for(const period of ['day','week','month','year']){
  const {data}=await read(period);
  assert.equal(data.code,code);
  assert.equal(data.period,period);
  assert.equal(data.marks,null);
  assert.equal(data.candles[0].volume,40);
 }
 page.marks=marks;
 assert.equal((await read('day')).data.marks.length,0);
 assert.equal(calls,2);
});
test('a valid five minute page cannot trap a missing group when the user retries that period',async()=>{
 const bars=['09:35','09:40','09:45'].map(stamp=>({
  date:day+' '+stamp,code,role:'stock',priceBasis:'unadjusted',period:'5m',source:'isolated',
  volumeUnit:'shares',volume:100,open:10,low:9,high:11,close:10,knownAt:at
 }));
 for(const older of [false,true]){
  let calls=0;
  const page={code},service=api(async()=>({
   ok:true,day,code,status:'observed',minuteBars:++calls===1?bars.slice(0,1):
    older&&calls===2?bars.map(x=>({...x,knownAt:at-100})):bars
  }));
  const read=period=>service.kline(code,period,null,null,day,page);
  assert.equal((await read('5m')).data.candles.length,1);
  assert.equal((await read('15m')).status,'error');
  assert.equal((await read('5m')).data.candles.length,1);
  assert.equal(calls,1);
  if(older){
   assert.equal((await read('15m')).status,'error');
   assert.equal((await read('5m')).data.candles.length,1);
   assert.equal(calls,2);
  }
  const retry=await read('15m');
  assert.equal(calls,older?3:2);
  assert.equal(retry.data.candles.length,1);
  assert.equal(retry.data.candles[0].volume,300);
  assert.equal((await read('5m')).data.candles.length,3);
  assert.equal(calls,older?3:2);
 }
});
test('denied and rate limited supplements never authorize a retry or populate a private field',async()=>{
 for(const status of [401,403,429]){
  const parts=[];
  const service=api(async path=>{
   if(path.startsWith(endpoints.stock+'?'))return detail;
   throw Object.assign(Error('isolated refusal'),{status,body:{ok:false}});
  });
  await service.stock(code,null,()=>true,(field,value,retry)=>parts.push({field,value,retry}));
  await next();
  assert.equal(parts.length,2);
  for(const part of parts){assert.equal(part.value,null);assert.equal(part.retry,null)}
 }
});
test('entering a stock directly displays its daily series while the checked marks are still in flight',async()=>{
 let release,ready=0,calls=0,first,second;
 const page={code,marksReady(){ready++}};
 const service=api(async path=>{
  calls++;
  if(path.startsWith(endpoints.klineMarks))return new Promise(done=>{release=done});
  return chart;
 });
 const read=period=>service.kline(code,period,null,undefined,null,page);
 const daily=read('day').then(result=>{first=result});
 await next();
 const weekly=read('week').then(result=>{second=result});
 await next();
 const before=[first?.data?.period,second?.data?.period,ready];
 release(marks);await Promise.all([daily,weekly]);await next();
 assert.deepEqual(before,['day','week',0]);
 assert.equal(ready,1);
 assert.equal((await read('week')).data.marks.length,0);
 assert.equal(calls,2);
});
