'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const serverFile=require.resolve('../server.js'),source=fs.readFileSync(serverFile,'utf8');

function originalFunction(name){
 const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start)+2;
 assert.ok(start>=0&&end>start);return source.slice(start,end);
}
test('actual auction acquisition consumes the smallest committed universe instead of its prior local snapshot',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cloud-market-consumer-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 // Match the original local-session clock; the calendar is an explicit open-day fixture.
 const now=new Date(2026,10,30,9,25).getTime();
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const previous=Array.from({length:101},(_,i)=>({code:String(600000+i),price:9,open:9,preClose:8,
  quoteAt:now-60000,receivedAt:now-59000,quoteSource:'fixture',canTrade:false}));
 const fresh=previous.slice(0,100).map(row=>({...row,price:10,open:10,quoteAt:now-1000,receivedAt:now}));
 const S={stocks:previous,stocksAt:now-60000,lastPx:new Map()},delays=[];
 const ctx={S,Map,Date:Clock,STOCKS_SNAP_FILE:path.join(root,'stocks.json'),_stocksSnapshotRuntime:null,
  exchangeRoster:require('../src/server/exchange-roster').createExchangeRoster(root),supplementMarketListings:require('../src/server/exchange-roster').createListingSupplement(),
  require:createRequire(serverFile),em:{fetchAllStocks:async()=>fresh},ingestPx(){},_diskFail:()=>assert.fail('unexpected save failure'),
  isTradeDay:()=>true,quoteDayOf:()=> '20261130',todayStr:()=> '20261130',EM_BACKOFF:{fail:0,until:0},
  console:{log(){},error(){}},setTimeout:(fn,ms)=>{delays.push(ms);fn();return 0;}};
 const entry=source.indexOf('function setAllStocks('),entryEnd=source.indexOf('// 涨跌幅符号',entry);
 const capture=source.indexOf('async function captureAuction(force)'),consumer=source.indexOf('  snaps = snaps || [];',capture);
 assert.ok(entry>=0&&entryEnd>entry&&capture>=0&&consumer>capture);
 // Keep every original market-hours, freeze, backoff, completeness and retry
 // condition. Observe the selected array exactly at the downstream consumer boundary.
 vm.runInNewContext(source.slice(entry,entryEnd)+'\n'+originalFunction('auctionPhase')+'\n'+
  originalFunction('auctionCaptureAllowed')+'\n'+source.slice(capture,consumer)+'return snaps;\n}',ctx);
 const used=await ctx.captureAuction(true),saved=JSON.parse(fs.readFileSync(ctx.STOCKS_SNAP_FILE,'utf8'));
 assert.equal(saved.rows.length,100);assert.equal(S.stocks.length,100);
 assert.ok(used===S.stocks,'auction must consume the generation committed by its own source call');
 assert.equal(used[0].price,10);assert.equal(used[0].quoteAt,now-1000);
 assert.deepEqual(saved.rows,fresh);assert.equal(saved.snapshotVersion,S.stocksVersion);
 assert.equal(ctx.marketSnapshotRuntime().status().consumerVersion,S.stocksVersion);
 assert.deepEqual(delays,[3000],'the existing bounded retry remains in place');
});
