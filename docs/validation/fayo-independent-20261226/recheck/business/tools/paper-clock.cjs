'use strict';
// BS price-eligibility migration: historical test only, using the current runtime
// in the same minimal application context as tests/paper-original-quote-time.test.js.
const vm=require('node:vm'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const src=fs.readFileSync('server.js','utf8'),a=src.indexOf('function ingestPx(rows)'),b=src.indexOf('function paperEquity(key, pm)',a);
assert.ok(a>=0&&b>a);
const SHA=v=>crypto.createHash('sha256').update(v).digest('hex');
const t=1_800_000_000_000;
const result={sha:process.env.AUDIT_SHA,serverSHA256:SHA(src),blockSHA256:SHA(src.slice(a,b)),line:src.slice(0,a).split('\n').length,
  scope:'Synthetic prices only. Original application functions in the upstream VM harness. This does not grant any trading permission or write a fill.',
  samples:[]};
for(const [label,lag,receive,permitted]of [
 ['legacy-omits-both',1000,false,undefined],['missing-mark',1000,true,undefined],['missing-receipt',1000,false,true],
 ['provider-prohibited',1000,true,false],['fresh',1000,true,true],['edge',15000,true,true],['expired',15001,true,true],['future',-1,true,true]
]){
 const c={S:{lastPx:new Map(),stocks:[],stocksAt:0,candidatePool:[],trendPool:[]},Date:{now:()=>t},Map,
  require:require('node:module').createRequire(path.resolve('server.js'))};
 vm.createContext(c);vm.runInContext(src.slice(a,b),c);
 const row={code:'600519',price:10,quoteAt:t-lag,quoteSource:'tencent'};
 if(receive)row.receivedAt=t;
 if(permitted!==undefined)row.canTrade=permitted;
 c.ingestPx([row]);
 const cache=c.paperPxFresh('600519');c.S.lastPx.clear();c.S.stocksAt=t;c.S.stocks=[row];
 const direct=c.paperPxFresh('600519');
 result.samples.push({label,lag,receipt:receive,permission:permitted??null,cache,direct});
}
if(process.env.AUDIT_SHA.startsWith('3e29ad44')){
 for (const r of result.samples){
  const expected=['fresh','edge'].includes(r.label)?10:0;
  assert.equal(r.cache,expected);assert.equal(r.direct,expected);
 }
}
console.log(JSON.stringify(result,null,2));
