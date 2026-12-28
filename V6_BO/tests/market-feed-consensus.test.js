'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Readable}=require('node:stream');
const {compareMarketFeeds}=require('../src/core/market-feed-consensus');
const {createMarketDataCenter}=require('../src/core/market-data-center');
const dates=Array.from({length:39},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const feed=(provider)=>({source:'imported',provider,datasetId:'dataset-101',asOf:dates.at(-1),priceAdjustment:{mode:'qfq',provider},stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]});
const response=x=>({ok:true,status:200,headers:{get:()=>null},body:Readable.from([Buffer.from(JSON.stringify(x))])});
test('不同供应商相同日期、价格、成交量及复权口径通过独立一致性核对，但不误称已真实认证',()=>{
 const r=compareMarketFeeds(feed('provider-A'),feed('provider-B'));
 assert.equal(r.consensus,true);assert.equal(r.comparedBars,39);assert.equal(r.releaseReady,false);assert.equal(r.verifiedExternal,false);
 assert.equal(r.asOf,dates.at(-1),'consensus preserves declared data date, not local receipt time');
});
test('来源不是独立供应商、复权不一致或交易日不同直接拒绝',()=>{
 assert.throws(()=>compareMarketFeeds(feed('provider-A'),feed('provider-A')),/不同供应商/);
 const b=feed('provider-B');b.priceAdjustment.mode='hfq';assert.throws(()=>compareMarketFeeds(feed('provider-A'),b),/复权/);
 const c=feed('provider-B');c.stocks[0].bars[5].date='2020-01-01';assert.throws(()=>compareMarketFeeds(feed('provider-A'),c),/日期/);
});
test('多源发现价格和成交量偏差，逐项保留供审计的差异与来源指纹',()=>{
 const b=feed('provider-B');b.stocks[0].bars[10].close+=.2;b.stocks[0].bars[20].volume=9000;
 const r=compareMarketFeeds(feed('provider-A'),b);assert.equal(r.consensus,false);assert.equal(r.discrepancies,2);
 assert.ok(r.displayedDiscrepancies.some(x=>x.field==='close'));
 assert.ok(r.displayedDiscrepancies.some(x=>x.field==='volume'));
});
test('导入时可选多源核对，异常不覆盖已保存数据',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-consensus-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const outputFile=path.join(dir,'history.json'),secondaryFile=path.join(dir,'independent.json');
 const primary=amountFeed('eastmoney-public-history'),other=amountFeed('baostock');
 primary.observedAt=other.observedAt=Date.parse('2025-02-10T08:00:00Z');
 fs.writeFileSync(secondaryFile,JSON.stringify(other));
 const center=createMarketDataCenter({url:'https://data.example.org/history',outputFile,provider:'eastmoney-public-history',datasetId:'dataset-101',secondaryFile,fetchImpl:async()=>response(primary)});
 assert.equal((await center.sync()).consensus.matched,true);
 const saved=fs.readFileSync(outputFile,'utf8');other.stocks[0].bars[10].close+=.2;fs.writeFileSync(secondaryFile,JSON.stringify(other));
 assert.match((await center.sync()).error,/不一致/);assert.equal(fs.readFileSync(outputFile,'utf8'),saved);
});

test('双源观察时钟一致性：时间差过大或只有一方带时间戳均拒绝',()=>{
 const a=feed('provider-A'),b=feed('provider-B');
 a.observedAt=Date.parse('2025-02-08T07:00:00Z');
 assert.throws(()=>compareMarketFeeds(a,b),/时间戳缺失/);
 b.observedAt=a.observedAt+300001;
 assert.throws(()=>compareMarketFeeds(a,b),/超过五分钟/);
 b.observedAt=a.observedAt+300000;
 const r=compareMarketFeeds(a,b);
 assert.equal(r.timestampComparable,true);
 assert.equal(r.observationSkewMs,300000);
 assert.equal(r.releaseReady,false);
});
test('双源未提供观察时间时不能误报时间已核对',()=>{
 const r=compareMarketFeeds(feed('provider-A'),feed('provider-B'));
 assert.equal(r.timestampComparable,false);
 assert.equal(r.observationSkewMs,null);
});


function amountFeed(provider){
 const d=feed(provider);
 d.volumeUnit='shares';
 d.amountUnit='CNY';
 d.amountBasis='actual-unadjusted-turnover';
 for(const bar of d.stocks[0].bars){bar.amount=bar.volume*bar.close;bar.suspended=false;}
 return d;
}
test('独立历史数据按股和人民币元核对价格、数量及实际成交额',()=>{
 const a=amountFeed('provider-A'),b=amountFeed('provider-B');
 const r=compareMarketFeeds(a,b);
 assert.equal(r.consensus,true);
 assert.equal(r.volumeUnitVerified,true);
 assert.equal(r.amountUnitVerified,true);
 assert.equal(r.amountComparedBars,39);
 assert.equal(r.amountCoverageGapBars,0);
 assert.equal(r.maximumAmountDifferencePct,0);
 assert.equal(r.releaseReady,false);
});
test('成交价和股数相同但成交额不同不得伪报多源一致',()=>{
 const a=amountFeed('provider-A'),b=amountFeed('provider-B');
 b.stocks[0].bars[5].amount*=1000; // e.g. a provider mislabeled its thousands as yuan
 const r=compareMarketFeeds(a,b);
 assert.equal(r.consensus,false);
 assert.equal(r.discrepancies,1);
 assert.equal(r.displayedDiscrepancies[0].field,'amount');
 assert.ok(r.maximumAmountDifferencePct>90);
});
test('单边成交额缺失须显示覆盖缺口，不能视为核对通过',()=>{
 const a=amountFeed('provider-A'),b=amountFeed('provider-B');
 delete b.stocks[0].bars[5].amount;
 const r=compareMarketFeeds(a,b);
 assert.equal(r.consensus,false);
 assert.equal(r.amountComparedBars,38);
 assert.equal(r.amountCoverageGapBars,1);
 assert.equal(r.displayedDiscrepancies[0].field,'amount-coverage');
 assert.equal(r.displayedDiscrepancies[0].secondary,null);
});
test('成交量与成交额缺少共同单位声明必须显式拒绝',()=>{
 const a=amountFeed('provider-A'),b=amountFeed('provider-B');
 delete b.volumeUnit;
 assert.throws(()=>compareMarketFeeds(a,b),/成交量单位/);
 b.volumeUnit='shares';delete b.amountUnit;
 assert.throws(()=>compareMarketFeeds(a,b),/成交额必须都标明/);
 b.amountUnit='CNY';b.amountBasis='adjusted-turnover';
 assert.throws(()=>compareMarketFeeds(a,b),/实际成交口径|原始成交口径/);
 const c=feed('provider-C'),d=feed('provider-D');
 c.volumeUnit='shares';d.volumeUnit='lots';
 assert.throws(()=>compareMarketFeeds(c,d),/成交量单位/);
});
test('金额容差可配置但受限，仍不提供实盘放行',()=>{
 const a=amountFeed('provider-A'),b=amountFeed('provider-B');
 b.stocks[0].bars[0].amount*=1.06;
 assert.equal(compareMarketFeeds(a,b,{amountTolerancePct:10}).consensus,true);
 assert.equal(compareMarketFeeds(a,b,{amountTolerancePct:5}).consensus,false);
 assert.throws(()=>compareMarketFeeds(a,b,{amountTolerancePct:101}),/参数无效/);
});
test('源记录成交额不一致时，历史导入不得覆盖已有文件',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-amount-consensus-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const outputFile=path.join(dir,'history.json'),secondaryFile=path.join(dir,'independent.json');
 const primary=amountFeed('eastmoney-public-history'),secondary=amountFeed('baostock');
 primary.observedAt=secondary.observedAt=Date.parse('2025-02-10T08:00:00Z');
 fs.writeFileSync(secondaryFile,JSON.stringify(secondary));
 const center=createMarketDataCenter({url:'https://data.example.org/history',outputFile,
  provider:'eastmoney-public-history',datasetId:'dataset-101',secondaryFile,fetchImpl:async()=>response(primary)});
 assert.equal((await center.sync()).updated,true);
 const saved=fs.readFileSync(outputFile,'utf8');
 secondary.stocks[0].bars[3].amount*=1000;
 fs.writeFileSync(secondaryFile,JSON.stringify(secondary));
 assert.match((await center.sync()).error,/不一致/);
 assert.equal(fs.readFileSync(outputFile,'utf8'),saved);
});

test('advertised CNY turnover with no actual amount columns cannot count as consensus',()=>{
 const a=feed('provider-A'),b=feed('provider-B');
 for(const d of [a,b]){
  d.volumeUnit='shares';d.amountUnit='CNY';
  d.amountBasis='actual-unadjusted-turnover';
 }
 const r=compareMarketFeeds(a,b);
 assert.equal(r.consensus,false);
 assert.equal(r.amountComparedBars,0);
 assert.equal(r.amountCoverageGapBars,39);
 assert.equal(r.displayedDiscrepancies[0].field,'amount-coverage');
});
test('matching impossible amount-volume pairs cannot manufacture independent agreement',()=>{
 const a=amountFeed('provider-A'),b=amountFeed('provider-B');
 a.stocks[0].bars[0].amount=0;b.stocks[0].bars[0].amount=0;
 a.stocks[0].bars[1].volume=0;b.stocks[0].bars[1].volume=0;
 const r=compareMarketFeeds(a,b);
 assert.equal(r.consensus,false);
 assert.equal(r.amountCoverageGapBars,0);
 assert.equal(r.displayedDiscrepancies.length,2);
 assert.ok(r.displayedDiscrepancies.every(x=>x.field==='amount-volume-integrity'));
});

test('historical source comparison rejects an overlap between declared and canonical publisher names',()=>{
 const a=amountFeed('eastmoney'),b=amountFeed('tencent');
 a.upstreamGroup='tencent';b.upstreamGroup='sina';
 assert.throws(()=>compareMarketFeeds(a,b),/同一原始上游/);
});
test('a registered multi-provider route with an operator-declared group is not a catalogue publisher',()=>{
 const a=amountFeed('ashare'),b=amountFeed('baostock');
 a.upstreamGroup='operator-claims-independent';
 a.observedAt=b.observedAt=Date.parse('2025-02-10T08:00:00Z');
 const r=compareMarketFeeds(a,b);
 assert.equal(r.consensus,true);
 assert.equal(r.upstreamIdentityCatalogued,false);
 assert.equal(r.evidenceQuality.status,'incomplete-evidence');
 assert.ok(r.evidenceQuality.findings.includes('UPSTREAM_IDENTITY_NOT_CATALOGUED'));
 assert.equal(r.releaseReady,false);
});
test('native publisher override cannot satisfy the history admission completeness gate',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-publisher-admission-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const outputFile=path.join(dir,'history.json'),secondaryFile=path.join(dir,'independent.json');
 const primary=amountFeed('eastmoney'),secondary=amountFeed('baostock');
 primary.observedAt=secondary.observedAt=Date.parse('2025-02-10T08:00:00Z');
 fs.writeFileSync(secondaryFile,JSON.stringify(secondary));
 const center=createMarketDataCenter({url:'https://data.example.org/history',outputFile,
  provider:'eastmoney',datasetId:'dataset-101',secondaryFile,fetchImpl:async()=>response(primary)});
 assert.equal((await center.sync()).updated,true);
 const saved=fs.readFileSync(outputFile,'utf8');
 primary.upstreamGroup='unproven-alias';
 const r=compareMarketFeeds(primary,secondary);
 assert.equal(r.consensus,true);assert.equal(r.upstreamIdentityCatalogued,false);
 const result=await center.sync();
 assert.match(result.error,/证据不足/);
 assert.equal(fs.readFileSync(outputFile,'utf8'),saved);
});

test('matching independent feeds cannot launder adverse declarations at any original level',()=>{
 for(const patch of [{withdrawnAt:Date.parse('2025-02-10T08:00:00Z')},{expired:true},{quoteSourceConflict:'false'},{synthetic:true},{evidenceStatus:'WITHDRAWN'},{final:false},{complete:'true'}]){
  for(const level of [0,1,2]){
   const a=feed('provider-A'),b=feed('provider-B');
   for(const data of [a,b])Object.assign([data,data.stocks[0],data.stocks[0].bars[2]][level],patch);
   assert.throws(()=>compareMarketFeeds(a,b),/冲突、失效或未闭合/);
  }
 }
 const a=feed('provider-A'),b=feed('provider-B');
 Object.assign(a.stocks[0].bars[2],{sourceConflict:false,withdrawn:false,final:true});
 assert.equal(compareMarketFeeds(a,b).consensus,true);
});
test('original history importer preserves admitted bytes when a matching comparison feed is withdrawn',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-consensus-withdrawn-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const outputFile=path.join(dir,'history.json'),secondaryFile=path.join(dir,'independent.json');
 const primary=amountFeed('eastmoney-public-history'),other=amountFeed('baostock');
 primary.observedAt=other.observedAt=Date.parse('2025-02-10T08:00:00Z');
 fs.writeFileSync(secondaryFile,JSON.stringify(other));
 const center=createMarketDataCenter({url:'https://data.example.org/history',outputFile,provider:primary.provider,datasetId:primary.datasetId,secondaryFile,fetchImpl:async()=>response(primary)});
 assert.equal((await center.sync()).updated,true);
 const saved=fs.readFileSync(outputFile,'utf8');
 other.stocks[0].bars[2].withdrawnAt=other.observedAt;
 fs.writeFileSync(secondaryFile,JSON.stringify(other));
 const refused=await center.sync();
 assert.match(refused.error,/冲突、失效或未闭合/);
 assert.equal(refused.evidence.status,'quarantined');
 assert.equal(fs.readFileSync(outputFile,'utf8'),saved);
});

test('原141 B02/B03/B06/B07：双源数值相同不能洗白根、证券或任一日K的负面证据',()=>{
 for(const patch of [{sourceConflict:'false'},{quoteSourceConflict:true},{withdrawnAt:1790000000000},{quoteExpiredAt:1790000000000},{expired:true},{evidenceStatus:'WITHDRAWN'},{fixture:'false'}]){
  for(const select of [x=>x,x=>x.stocks[0],x=>x.stocks[0].bars[0]]){
   const a=feed('provider-A'),b=feed('provider-B');Object.assign(select(b),patch);
   const before=JSON.stringify(b);
   assert.throws(()=>compareMarketFeeds(a,b),/证据冲突或失效/);assert.equal(JSON.stringify(b),before);
  }
 }
 const a=feed('provider-A'),b=feed('provider-B');b.stocks[0].bars[0].sourceConflict=false;
 assert.equal(compareMarketFeeds(a,b).consensus,true);
});

test('small daily totals accept 300 shares inclusive, not 301 or a disputed decision',()=>{
 const a=amountFeed('provider-A'),b=amountFeed('provider-B'),bar=b.stocks[0].bars[0];
 a.stocks[0].bars[0].volume=30000;bar.volume=30300;
 assert.equal(compareMarketFeeds(a,b).consensus,true);
 bar.volumeSensitive=true;
 assert.equal(compareMarketFeeds(a,b).consensus,false);
 delete bar.volumeSensitive;
 bar.volume++;
 assert.equal(compareMarketFeeds(a,b,{volumeTolerancePct:100}).consensus,false);
});
