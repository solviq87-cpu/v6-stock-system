import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import zlib from 'node:zlib';
import {chartAlgorithmMarks} from '../public/nova/stock-close-binding.mjs';
import {extractEV06} from '../public/nova/muse-p1a-closeout.mjs';
import analysis from '../analysis.js';
import score from '../src/core/kline-score-rows.js';

const server=fs.readFileSync(new URL('../server.js',import.meta.url),'utf8');
const section=(a,b)=>{
 const start=server.indexOf(a),stop=server.indexOf(b,start);
 assert.ok(start>=0&&stop>start);
 return server.slice(start,stop);
};

test('EV06 compares only overlapping positions once, in either direction',()=>{
 const baseline=Array.from({length:82},(_,i)=>i+1);
 for(const [left,right] of [[baseline,baseline.slice(1)],[baseline.slice(1),baseline],[baseline,baseline.slice(0,-1)],[baseline.slice(0,-1),baseline]]){
  const result=extractEV06({conclusionDay:'2026-12-21',chartValues:left,rawValues:right});
  assert.equal(result.compared,81);
  assert.equal(result.mismatches,left[0]===right[0]?1:82);
  assert.equal(result.state,'conflict');
 }
});

test('EV06 rejects raw sub-4% and invalid candles even when displayed amplitude matches',()=>{
 const code='600000';
 const show=(high,low,close)=>{
  const bar={date:'2026-12-21',open:close,high,low,close};
  const chart={ok:true,code,rows:[bar],dataQuality:{source:'ths',securityIdentity:'matched',priceBasis:'qfq',receivedAt:1234}};
  const marks={ok:true,code,historySource:'ths',priceBasis:'qfq',historyReceivedAt:1234,asOf:bar.date,focusBar:bar,
   algo:{buy:[],lock:[],t:[{date:'20261221',high,low,amp:+((high-low)/close*100).toFixed(1)}]}};
  return chartAlgorithmMarks(chart,marks,code).size;
 };
 assert.equal(show(101.99,98,100),0);
 assert.equal(show(102,98,100),1);
 assert.equal(show(102.01,98,100),1);
 assert.equal(show(99,94,100),0);
 assert.equal(show(106,101,100),0);
 assert.equal(show(101,0,100),0);
});

test('C38 publishes scan finish, preserves input time, refuses reversed time and future cache',async()=>{
 let now=10000,delta=350,calls=0;
 class Clock extends Date{static now(){return now}}
 const context={Date:Clock,S:{stocks:[{code:'600000',name:'样本',price:10}],stocksAt:9000,klineRevision:1},
  setImmediate,console,A:analysis,capTooSmall:()=>false,ABMOVE_CACHE_MS:60000,_abMoveCache:{ts:0,data:null,busy:false},
  klineRows:async(code,n,{scanAudit})=>{
   calls++;now+=delta;scanAudit.layer='source';scanAudit.receivedAt=now;
   return [10,10.1,10.2,10.3].map((close,i)=>({close,date:'2026-12-'+(21+i)}));
  }};
 const {scan,mobile}=vm.runInNewContext(section('function abMoveThreshold(','function abnormalMoveView(')+'\n({scan:scanAbnormalMove,mobile:mobileAbnormalMove})',context);
 const initial=await scan();
 assert.equal(initial.status,'ok');
 for(const entry of [initial,mobile(initial)]){
  assert.equal(entry.startedAt,10000);assert.equal(entry.asOf,10350);
 }
 assert.equal(initial.stockSnapshotAt,9000);
 assert.equal((await scan()).asOf,10350);assert.equal(calls,1);
 now=10100;delta=-100;
 const reversed=await scan();
 assert.equal(calls,2);
 assert.equal(reversed.status,'computing');assert.equal(reversed.total,null);
 assert.equal(reversed.items.length,0);
 now=10500;delta=10;
 assert.equal((await scan({force:true})).asOf,10510);
});

test('C37 retains private on compressed and identity responses through the original JSON writer',async t=>{
 const send=vm.runInNewContext('('+section('function json(res, obj, req) {','\n}\n')+'\n})',{_gzipOn:true,zlib,Buffer});
 const payload={data:'k'.repeat(2048)};
 const service=http.createServer((req,res)=>{
  if(req.url==='/private')res.setHeader('Cache-Control','Private, No-Store');
  send(res,payload,req);
 });
 await new Promise(resolve=>service.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>service.close(resolve)));
 for(const privacy of ['private','plain'])for(const encoding of ['gzip','identity']){
  const response=await fetch('http://127.0.0.1:'+service.address().port+'/'+privacy,{headers:{'accept-encoding':encoding}});
  assert.deepEqual(await response.json(),payload);
  assert.equal(/private/i.test(response.headers.get('cache-control')||''),privacy==='private');
  assert.equal(response.headers.get('content-encoding'),encoding==='gzip'?'gzip':null);
 }
});

test('trend V reversal uses reported yuan and a complete five-day denominator, not share volume or zero-filled missing values',()=>{
 const rows=Array.from({length:60},(_,i)=>({date:new Date(2026,8,i+1).toISOString().slice(0,10),open:10,high:10.1,low:9.9,close:10,pct:0,amount:100,volume:1000}));
 Object.assign(rows.at(-1),{open:10,high:10.7,close:10.6,pct:6,amount:150,volume:1});
 const run=bars=>analysis.trendPoolCheck({rows:bars,price:10.6,code:'600000',name:'样本',floatCap:1e10});
 const positive=run(rows);
 assert.equal(positive.volRatio,1.5);assert.equal(positive.volRatioBasis,'amount');assert.equal(positive.vReversal,true);
 const less=structuredClone(rows);less.at(-1).amount=149;less.at(-1).volume=5000;
 assert.equal(run(less).vReversal,false);assert.equal(run(less).volRatio,1.49);
 for(const fault of [{amount:null,amt:100},{amount:NaN},{amountUnit:'万元'},{amountMethod:'close-times-volume-estimate'}]){
  const bad=structuredClone(rows);
  Object.assign(bad.at(-5),fault);
  const r=run(bad);assert.equal(r.vReversal,false);assert.equal(r.volRatio,null);
  assert.ok(r.vReversalWhy.some(v=>v.includes('成交额')&&v.includes('待核')));
  assert.equal(r.proxy,positive.proxy,'the independent two-bar proxy must not depend on day -5');
 }
 const noPrevious=structuredClone(rows);noPrevious.at(-2).amount=null;
 assert.equal(run(noPrevious).proxy,false);assert.equal(run(noPrevious).volRatio,null);
 const zero=structuredClone(rows);zero.at(-1).amount=0;
 assert.equal(run(zero).volRatio,0);assert.equal(run(zero).vReversal,false);
 const noToday=structuredClone(rows);noToday.at(-1).amount=null;
 assert.equal(run(noToday).volRatio,null);
 const aliased=rows.map(r=>({...r,amt:r.amount}));
 assert.equal(run(score.reportedAmountRows(aliased,{src:'tx'},2)).volRatio,null);
});
