#!/usr/bin/env node
'use strict';
// #168 STR01 C03 C21. Keep the formal China-value comparison independent
// from candidate admission, ranking and the price models. Synthetic CLI.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const test=path.resolve('tests/quant-china-value-availability.test.js'),src=fs.readFileSync(test,'utf8');
const begin=src.indexOf('function fixture()'),end=src.indexOf("\ntest('",begin);
assert.ok(begin>0&&end>begin);
const {fixture,run}=Function('fs','os','path','__dirname','spawnSync','assert',src.slice(begin,end)+'\nreturn {fixture,run}')(
 fs,require('node:os'),path,path.dirname(test),require('node:child_process').spawnSync,assert);
function compare(caps){
 const cleanup=[];
 try{
  const x=fixture();
  for(const [i,stock]of x.stocks.entries())for(const row of stock.bars){
   row.marketCap=caps[i]*1e8;
   row.totalMarketCapCny=row.totalCap=row.marketCap;
   row.floatCap=10e8;
  }
  return run({after:f=>cleanup.push(f)},x);
 }finally{for(const f of cleanup.reverse())f();}
}
const caps=[29,20,40,50,70,100,140,200,310,500];
const a=compare(caps);
const permuted=[500,20,40,50,70,100,140,29,310,200];
const b=compare(permuted);
for(const [result,sizes]of [[a,caps],[b,permuted]]){
 assert.equal(result.trainingRows,260);
 assert.equal(result.latest.length,sizes.length);
 assert.equal(result.autoTrade,false);
 assert.equal(result.verifiedLive,false);
 for(const cap of [29,200,500]){
  const row=result.latest.find(r=>r.symbol===String(600000+sizes.indexOf(cap)));
  assert.ok(row);
  for(const k of ['momentum','lowVol','ridge'])assert.ok(Number.isFinite(row.scores[k]));
  if(cap===29)assert.equal(row.scores.chinaValue,null);
  else assert.equal(row.scores.chinaValue,1e7/(1e8*cap));
 }
}
for(const k of ['momentum','lowVol','ridge','v6Original'])assert.deepEqual(a.summaries[k],b.summaries[k],k);
assert.deepEqual(a.latest.map(r=>[r.symbol,r.scores.momentum,r.scores.lowVol,r.scores.ridge]),
 b.latest.map(r=>[r.symbol,r.scores.momentum,r.scores.lowVol,r.scores.ridge]));
console.log(JSON.stringify({isolated:true,rounds:2,latest:a.latest.length,retained:[29,200,500],
 trainingRows:a.trainingRows,priceModelsAndOriginalUnchanged:true,chinaValueStandalonePercentile:true}));
