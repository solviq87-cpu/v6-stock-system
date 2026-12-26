import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {stockCardFieldLines} from '../public/nova/market.js';
import {evaluateSelectionCommand} from '../public/nova/command-selection.mjs';
const require=createRequire(import.meta.url);
const {createMarketDisplaySnapshot}=require('../src/core/market-display-snapshot');
const {scanCoverage,reconcileScanCoverage,buildScanEvidence}=require('../src/core/candidate-scan-coverage');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const day='2026-11-25',now=Date.parse(day+'T14:00:00+08:00');
const live={openDay:true,trading:true};
const row=(mktcap,code='600001')=>({code,price:10,pct:1,tradeDate:day,quoteAt:now-3000,receivedAt:now-2000,
  priceBasis:'unadjusted',quoteMode:'public-live-unverified',quoteSource:'eastmoney',floatCap:20e8,mktcap});
function batch(){
 const stocks=[29e8,50e8,150e8,200e8,300e8,350.5e8,null,0].map((v,i)=>row(v,String(600001+i)));
 stocks[5].quoteSource='tencent';
 const candidatePool=stocks.map(({mktcap,...s},i)=>({...s,score:90-i}));
 const n=stocks.length,stocksAt=now-1000,stocksVersion=snapshotVersionOf({at:stocksAt,rows:stocks});
 const stages=new Map(),coverage=scanCoverage({universe:stocks,prescreened:stocks.map(s=>s.code),scored:candidatePool},stages);
 reconcileScanCoverage(coverage,stages,{published:candidatePool});
 const scanEvidence=buildScanEvidence({coverage,prescreened:n,published:n,day});
 return {stocks,candidatePool,stocksAt,stocksVersion,candidateScanReceipt:{receivedAt:stocksAt,day,snapshotVersion:stocksVersion,
   observed:n,scored:n,prescreened:n,published:n,finishedAt:now-500,scanEvidence}};
}
const select=(state,session=live,at=now)=>createMarketDisplaySnapshot({clock:()=>at}).select(state,session).state.candidatePool;
const rank=(pool,q='评分前10')=>evaluateSelectionCommand(q,{day,now,state:{pool}});
test('current display carries original total caps in yuan without changing rank, float cap, risk or frozen state',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-display-cap-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'snapshot.json'),store=createMarketDisplaySnapshot({clock:()=>now,file});
 const state=batch(),before=structuredClone(state),pool=store.select(state,live).state.candidatePool;
 assert.deepEqual(state,before);
 assert.deepEqual(pool.map(x=>x.mktcap),[29e8,50e8,150e8,200e8,300e8,350.5e8,undefined,undefined]);
 assert.deepEqual(pool.map(({mktcap,mktcapUnit,...original})=>original),state.candidatePool);
 assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(file)).fields.candidatePool[0],'mktcap'),false);
 assert.equal(Object.hasOwn(store.select(state,{openDay:true,trading:false}).state.candidatePool[0],'mktcap'),false);
 assert.deepEqual(rank(pool).items.map(x=>[x.code,x.score]),rank(before.candidatePool).items.map(x=>[x.code,x.score]));
 assert.deepEqual(rank(pool,'评分前10且总市值低于50亿').items.map(x=>x.code),['600001']);
 assert.deepEqual(rank(pool,'评分前10且总市值超过300亿').items.map(x=>x.code),['600006']);
 const explicit=rank(pool,'评分前10且总市值不低于50亿且总市值不高于300亿');
 assert.deepEqual(explicit.items.map(x=>x.mktcap),[50e8,150e8,200e8,300e8]);assert.equal(explicit.coverage.missing,2);
 assert.equal(rank([{...pool[0],riskBlocked:true}]).items.length,0);
 assert.match(stockCardFieldLines(pool[5],now).join(' '),/总市值 350\.50 亿 元 · 流通市值 20\.00 亿 元/);
 assert.doesNotMatch(stockCardFieldLines(pool[6],now).join(' '),/总市值/);
});
test('unrelated source, stamp, generation, auction or withdrawn publication never supplies cap evidence',()=>{
 for(const change of [
  s=>s.stocksVersion='c'.repeat(64),s=>s.stocksAt--,s=>delete s.candidateScanReceipt,
  s=>s.candidateScanReceipt.finishedAt=now+1,s=>s.candidateScanReceipt.withdrawn=true,
  s=>s.candidateScanReceipt.scanEvidence.stageTotal++,s=>s.stocks.push({...s.stocks[0]}),
  s=>s.candidatePool[0].quoteAt--,s=>s.stocks[0].receivedAt++,s=>s.stocks[0].quoteSource='tencent',
  s=>s.stocks[0].tradeDate='2026-11-24',s=>s.stocks[0].price++,s=>s.stocks[0].floatCap++,
  s=>s.stocks[0].sourceConflict=true,s=>s.stocks[0].mktcapUnit='亿元',s=>s.stocks[0].mktcap=10e8,
  s=>s.stocks[0].quoteMode='auction',s=>s.candidatePool[0].synthetic=true
 ]){
  const s=batch();change(s);
  assert.equal(select(s)[0]?.mktcap,undefined,String(change));
 }
 assert.equal(select(batch(),live,now+600001)[0].mktcap,undefined);
});
test('explicit total-cap queries reject zero and contradictory same-clock duplicates in either order only when needed',()=>{
 const low={...row(29e8),score:88},high={...low,mktcap:350e8},q='评分前10且总市值低于50亿';
 for(const mktcap of [null,0,-1,'2000000000',1e8,NaN,Infinity]){
   assert.equal(rank([{...low,mktcap}],q).status,'data-missing',String(mktcap));
 }
 for(const pool of [[low,high],[high,low],[low,high,low]]){
   assert.equal(rank(pool,q).status,'evidence-conflict');assert.equal(rank(pool).items.length,1);
 }
 assert.equal(rank([low,{...low}],q).items.length,1);
 assert.equal(rank([high,{...low,quoteAt:now-2500}],q).items.length,1);
 assert.equal(rank([{...low,amount:0}],'评分前10且成交额等于0元').items.length,1);
});

test('Phoenix dashboard retains only the observed candidate total cap and cannot borrow a newer price',async()=>{
 const {dashboardView}=require('../src/core/dashboard-view');
 const {candidateCapCny}=await import('../public/nova/market.js');
 const {capSummary}=await import('../public/nova/close-review.js');
 const state=batch(),pool=select(state);
 const display=candidatePool=>dashboardView({...state,candidatePool},null,now,{}).rows;
 const rows=display(pool);
 assert.deepEqual(rows.map(x=>candidateCapCny(x,now)),[29e8,50e8,150e8,200e8,300e8,350.5e8,null,null]);
 assert.deepEqual(rows.map(x=>x.score),state.candidatePool.map(x=>x.score));
 const labels=rows.map(row=>capSummary({code:row.code,totalCap:candidateCapCny(row,now)}));
 assert.match(labels[0],/29.00 亿.*区间外.*不排除/);
 assert.ok(labels.slice(1,5).every(v=>/在偏好区间内/.test(v)));
 assert.match(labels[5],/350.50 亿.*区间外/);
 assert.deepEqual(labels.slice(6),['','']);
 assert.equal(candidateCapCny(rows[0],now-5000),null);
 assert.equal(candidateCapCny({...rows[0],withdrawn:true},now),null);
 assert.equal(candidateCapCny({...rows[0],tradeDate:'2026-11-24'},now),null);
 for(const patch of [{mktcapUnit:'万元'},{mktcapConflict:true},{sourceConflict:true},{mktcap:0},
                     {floatCap:31e8},{totalCap:100e8},{currentSourceConfirmed:false}])
   assert.equal(display([{...pool[0],...patch}])[0].mktcap,undefined,JSON.stringify(patch));
});

test('凤凰证据面区分单位、零成交、估算与实报，换手率无涨跌符号',async()=>{
 const {candidateMeasures:read}=await import('../public/nova/market.js');
 const reported={amount:200000000,amountUnit:'CNY',amountMethod:'reported',volume:200000,volumeUnit:'lots',volumeShares:20000000,turnover:2};
 assert.equal(read(reported),'成交量 200000手 · 成交额 2.00 亿元 · 换手 2.00%');
 assert.match(read({...reported,amountMethod:'market-cap-times-turnover-estimate'}),/估算 2.00 亿元/);
 assert.match(read({...reported,amount:0,volumeShares:0,volume:0,turnover:0}),/0手 · 成交额 0.00元 · 换手 0.00%/);
 for(const patch of [{amountUnit:null},{amount:0},{amount:Infinity},{amount:-1},
   {amountMethod:null},{amountYuan:1},{amountStatus:'conflict'}])
  assert.match(read({...reported,...patch}),/成交额 待核/);
 assert.match(read({...reported,volumeUnitConflict:true}),/成交量 待核/);
 assert.match(read({volume:0.05,volumeUnit:'万股'}),/成交量 0.05万股/);
});
