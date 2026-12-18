'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('old primary success falls through per symbol to a fresh secondary quote',async()=>{
 const source=fs.readFileSync(require.resolve('../em.js'),'utf8'),start=source.indexOf('async function fetchBatchSnapshot(codes)'),end=source.indexOf('async function fetchBatchSnapshotEM',start);
 const now=Date.parse('2026-11-13T10:00:00+08:00');class Clock extends Date{static now(){return now;}}
 const row=(code,quoteAt,quoteSource)=>({code,price:10,quoteAt,quoteSource,receivedAt:now,quoteFreshness:now-quoteAt>15000?'stale':'recent-unverified',canTrade:now-quoteAt<=15000});
 const calls=[];const c={Date:Clock,_srcWarn(){},fetchBatchSnapshotEM:async()=>[row('600519',now-60000,'eastmoney'),row('000001',now-1000,'eastmoney')],fetchBatchSnapshotTx:async codes=>{calls.push(codes);return [row('600519',now-1000,'tencent')]},require:()=>({photoQuoteFallback:()=>[]})};c.require=c.require||require('node:module').createRequire(require.resolve('../server.js'));vm.createContext(c);vm.runInContext(source.slice(start,end),c);
 const rows=await c.fetchBatchSnapshot(['600519','000001']);assert.deepEqual(Array.from(rows,r=>r.code),['600519','000001']);assert.deepEqual(Array.from(calls[0]),['600519']);
});
test('Eastmoney batch rows reject unknown or old original timestamps',async()=>{
 const source=fs.readFileSync(require.resolve('../em.js'),'utf8'),start=source.indexOf('async function fetchBatchSnapshotEM(codes)'),end=source.indexOf('// 个股资金流历史',start),now=Date.now();
 const c={EM:'https://example.test',get:async()=>({data:{diff:[{f12:'600519',f2:10,f124:Math.floor((now-60000)/1000)}]}}),Date,require:require('node:module').createRequire(require.resolve('../server.js'))};
 vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('const _inflight = new Map();'),source.indexOf('const EM = '))+source.slice(source.indexOf('function eastmoneyQuoteMarketId('),source.indexOf('function observedFlowCount('))+
   source.slice(source.indexOf('function batchQuoteAtPublication('),source.indexOf('function batchQuoteWarn('))+
   source.slice(source.indexOf('function txMarket('),source.indexOf('function txRaw('))+source.slice(start,end),c);
 let rows=await c.fetchBatchSnapshotEM(['600519']);assert.equal(rows[0].quoteFreshness,'stale');assert.equal(rows[0].canTrade,false);
 c.get=async()=>({data:{diff:[{f12:'600519',f2:10}]}});rows=await c.fetchBatchSnapshotEM(['600519']);assert.equal(rows[0].quoteFreshness,'unknown');assert.equal(rows[0].canTrade,false);
 const ts=Math.floor(now/1000);
 c.get=async()=>({data:{diff:[{f12:'600519',f2:10,f124:[ts]}]}});
 rows=await c.fetchBatchSnapshotEM(['600519']);
 assert.equal(rows[0].canTrade,false);assert.equal(rows[0].quoteAt,null);
 c.get=async()=>({data:{diff:[null,{f12:'600519',f2:10,f124:ts,f6:{value:2},f8:0}]}});
 rows=await c.fetchBatchSnapshotEM(['600519']);
 assert.equal(rows.length,1);assert.equal(rows[0].canTrade,true);assert.equal(rows[0].turnover,0);
 assert.equal(rows[0].amount,null);assert.equal(rows[0].fieldIssues.f6,'object');

});
test('provider old, missing and future clocks never write or remain readable as fresh account prices',()=>{
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8'),start=source.indexOf('function ingestPx(rows)'),end=source.indexOf('// ⛔ 2026-10-28 补（用户「买卖都按正常 A 股逻辑」',start);
 let now=100000;const c={S:{lastPx:new Map(),stocks:[],trendPool:[],candidatePool:[]},Date:{now:()=>now},Map};c.require=c.require||require('node:module').createRequire(require.resolve('../server.js'));vm.createContext(c);vm.runInContext(source.slice(start,end),c);
 c.ingestPx([{code:'600519',price:10,quoteSource:'tencent',quoteAt:now-60000},{code:'000001',price:11,quoteSource:'eastmoney'},{code:'600000',price:12,quoteSource:'tencent',quoteAt:now+1}]);assert.equal(c.S.lastPx.size,0);
 c.ingestPx([{code:'600519',price:10,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now,canTrade:true}]);assert.equal(c.paperPrices().get('600519'),10);
 now+=16000;assert.equal(c.paperPrices().has('600519'),false);
});

test('the original Eastmoney spot adapter preserves the first public radar review anchor',t=>{
 const path=require('node:path'),os=require('node:os');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-em-radar-anchor-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const source=fs.readFileSync(require.resolve('../em.js'),'utf8');
 const c={Date,require:require('node:module').createRequire(require.resolve('../em.js'))};
 vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('function eastmoneyQuoteMarketId('),source.indexOf('function observedFlowCount('))+
  source.slice(source.indexOf('function batchQuoteAtPublication('),source.indexOf('function batchQuoteWarn(')),c);
 const day='2026-11-20',code='600519',now=Date.parse(day+'T10:10:00+08:00'),quoteAt=now-1000;
 const quote=c.normalizeStock({f12:code,f14:'样本股份',f2:10,f3:0,f5:100,f6:10000,f124:quoteAt/1000},{receivedAt:now});
 assert.equal(quote.quoteAt,quoteAt);assert.equal(quote.receivedAt,now);
 const root=path.join(dir,'signal'),workspaceRoot=path.join(dir,'research');
 const radar=require('../src/server/opportunity-radar').createOpportunityRadar({root,clock:()=>now,canWrite:()=>true});
 const signal={...quote,ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:'e'.repeat(64),
  evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件',strategyVersion:'v1',
  matchedStrategies:[{id:'radar/a',label:'A',family:'trend'}]};
 radar.observe({signals:[signal],quotes:[quote]});
 const result=require('../src/core/radar-next-session-review').readRadarNextSessionReview({root,workspaceRoot,day,code,now});
 assert.equal(result.rows.length,1);
 assert.equal(result.rows[0].status,'pending-close','a freshly parsed original spot quote must retain its explicit unadjusted anchor');
 assert.equal(result.rows[0].anchor.priceBasis,'unadjusted');
 assert.equal(result.rows[0].anchor.source,'eastmoney');
 assert.equal(result.rows[0].anchor.price,10);
 assert.equal(result.observedCount,0);assert.equal(result.rows[0].changePct,null);
 assert.equal(result.canTrade,false);assert.equal(result.netReturn,null);
});
