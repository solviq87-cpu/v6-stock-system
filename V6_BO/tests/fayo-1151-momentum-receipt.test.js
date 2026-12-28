'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {supplementQuoteFields,baseProviderQuoteEvidence,nativeSpeedEvidence}=require('../src/core/quote-observation-view');
const sourceFile=require.resolve('../server.js'),source=fs.readFileSync(sourceFile,'utf8');
const day='2026-11-26',now=Date.parse(day+'T10:00:00+08:00'),publishedAt=now-500;
function tick(code,extra={}){
 return {code,name:'样本',price:10,pct:4,turnover:3,amount:4e8,floatCap:1e10,
  tradeDate:day,priceBasis:'unadjusted',quoteAt:now-1500,receivedAt:now-1000,quoteSource:'eastmoney',
  speed:0.345,speedStatus:'reported',canTrade:true,canNotify:true,...extra};
}
function join(code='600001'){
 return supplementQuoteFields(tick(code,{quoteSource:'tencent',speed:null,speedStatus:'no-verified-field'}),
  tick(code,{receivedAt:publishedAt}),now);
}
function scanner(stocks,during=()=>{}){
 const roster={day,codes:new Set(stocks.map(r=>r.code)),receivedAt:now-2000,sha256:'b'.repeat(64)};
 class Clock extends Date{static now(){return now;}}
 const S={stocks,stocksAt:publishedAt,stocksVersion:'d'.repeat(64),candidatePool:[]};
 const c=vm.createContext({Date:Clock,S,require:createRequire(sourceFile),exchangeRoster:{forDay:()=>roster},
  marketDisplaySession:()=>({day:'20261126',trading:true}),A:{isJunkName:()=>false,limitUpProbability:()=>.5},
  reviewSnapshotFields:require('../src/core/recommendation-evidence-review').reviewQuoteSnapshotFields,
  sectorOfStock:()=>'',sectorHeat:()=>null,numGapRaw:()=>5,numNeutral:(_,x)=>x??0,
  scoreSmoothOf:(_,score)=>({score,rawScore:score,trend:'flat',trendText:''}),calibratedProb:x=>x,klineRows:async()=>{during();return [];}});
 const block=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 vm.runInContext(block('function fundsNumber(','function fundsWindowSum(')+
   block('const INTRADAY_STRONG_CACHE_MS','// ── 洗盘趋势扫描'),c);
 return async(force=false)=>{
  const d=await c.intradayStrongScan({board:'all',force});
  return structuredClone({...d,snapshotDay:'20261126',marketFrozen:false,freezeUnavailable:false,snapshotRetained:false,boardFallback:false});
 };
}
const archive={day,state:'live'};
test('FD225/234 native f22 supplemental evidence cannot erase an explicit adverse declaration',()=>{
 const failed=[];
 for(const patch of [{withdrawn:true},{revoked:true},{retractedAt:now-1200},{delayed:true},{stale:true},
   {conflict:true},{synthetic:true},{status:'invalid'},{sourceConflict:true},{status:'unavailable'},
   {tradeDate:'2026-11-25'},{symbol:'600002'},{knownAt:publishedAt+1},{windowMs:300000},
   {quality:{withdrawn:true}},{feed:{conflict:true}},{fieldIssues:{f22:'invalid'}}]){
  const row=join();Object.assign(row.speedEvidence,patch);
  if(nativeSpeedEvidence(row,now,publishedAt)||baseProviderQuoteEvidence(row,'speed',now,publishedAt))failed.push(patch);
 }
 assert.deepEqual(failed,[]);
});
test('FD225/234 a missing native speed may be supplemented, a rejected or invalid one may not',()=>{
 for(const status of ['invalid','withdrawn','conflict','derived','stale']){
  const row=tick('600001',{quoteSource:'tencent',speed:null,speedStatus:status});
  assert.equal(supplementQuoteFields(row,tick('600001'),now).speed,null,status);
  assert.equal(nativeSpeedEvidence({...join(),speedStatus:status},now,publishedAt),null,status);
 }
 assert.equal(nativeSpeedEvidence(join(),now,publishedAt).value,.345);
});
test('FD225/226/234/235 real scan and recompute isolate a withdrawn input from remaining qualified securities',async()=>{
 const row=join();row.speedEvidence.revoked=true;
 const scan=scanner([row,tick('600002',{speed:0})]);
 for(const force of [false,true]){
  const d=await scan(force);
  assert.deepEqual(d.items.map(r=>r.code),['600002']);assert.equal(d.count,1);assert.equal(d.total,1);
  assert.equal(d.momentumScope.missingSpeed,1);assert.equal(d.momentumScope.pendingInputs[0].code,'600001');
 }
});
test('FD225/226/234/235 readout validates both original record identities, observed speed and declared scope',async()=>{
 const {momentumSpeedLine,momentumDiagnostic,poolReportedCount}=await import('../public/nova/market.js');
 const scan=scanner([join(),tick('600002',{speed:null,speedStatus:'missing'})]);
 for(const force of [false,true]){
  const d=await scan(force),row=d.items[0];
  assert.equal(poolReportedCount(d,'intraday',archive),1);
  assert.equal(momentumDiagnostic(d,'all',now),d.momentumScope);
  assert.match(momentumSpeedLine(row),/原生涨速 0.345%/);
  for(const change of [p=>p.revoked=true,p=>p.sourceConflict=true,p=>p.status='unavailable',p=>p.receivedAt++,
    p=>p.priceRecordId='1'.repeat(64),p=>p.recordId='1'.repeat(64),p=>p.field='f11',
    p=>p.windowMs=300000,p=>p.supplemented='true',p=>p.quality={synthetic:true}]){
   const bad=structuredClone(d);change(bad.items[0].speedObservation);
   assert.match(momentumSpeedLine(bad.items[0]),/待核对/,change.toString());
   assert.equal(momentumDiagnostic(bad,'all',now),null);
   assert.equal(poolReportedCount(bad,'intraday',archive),null);
  }
  for(const change of [x=>delete x.items[0].speedObservation,x=>x.items[0].speed=x.items[0].pct,
   x=>x.stockSnapshotAt--,x=>x.total++,x=>x.momentumScope.inScope++,x=>x.momentumScope.qualified++,
   x=>x.momentumScope.invalidQuote++,x=>x.momentumScope.pendingInputs[0].code=x.items[0].code,
   x=>x.momentumScope.excludedBy.speed++,x=>x.momentumScope.day='2026-11-25']){
   const bad=structuredClone(d);change(bad);
   assert.equal(poolReportedCount(bad,'intraday',archive),null,change.toString());
  }
 }
});

test('FD225/234 in-place withdrawal during enrichment or before cache reuse cannot publish the old hit',async()=>{
 const original=join(),during=scanner([original],()=>{original.speedEvidence.revoked=true;});
 const first=await during();
 assert.equal(first.count,null);assert.deepEqual(first.items,[]);
 const current=join(),read=scanner([current]);
 assert.equal((await read()).count,1);
 current.speedEvidence.withdrawn=true;
 const cached=await read();assert.equal(cached.count,null);assert.deepEqual(cached.items,[]);
});

test('FD225/234 an explicit issue on an enforced measurement suspends only that input, ignoring total cap',async()=>{
 const rows=[tick('600001',{amountStatus:'estimated'}),tick('600002',{turnoverConflict:true}),
  tick('600003',{floatCapUnit:'万元'}),tick('600004',{fieldIssues:{f3:'invalid'}}),
  tick('600005',{floatCapStatus:'conflict'}),tick('600006',{turnoverStatus:'invalid'}),
  tick('600007',{amountMethod:'close-times-volume-estimate'}),tick('600008',{fieldIssues:{f8:'invalid'}}),
  tick('600009',{amountConflict:true}),tick('600010',{floatCap:34e8,mktcap:500e8}),
  tick('600014',{floatCap:28e8,mktcap:29e8}),
  ...[49,200,500].map((yi,i)=>tick('60001'+(i+1),{floatCap:40e8,mktcap:yi*1e8}))];
 const scan=scanner(rows),initial=await scan();
 assert.deepEqual(initial.items.map(x=>x.code).sort(),['600011','600012','600013']);
 assert.deepEqual(initial.momentumScope.pendingInputs.map(r=>r.missing),[['amount'],['turnover'],['floatCap'],
   ['pct'],['floatCap'],['turnover'],['amount'],['turnover'],['amount']]);
 assert.equal(initial.momentumScope.excludedBy.floatCap,2);
 rows.at(-1).turnoverStatus='withdrawn';
 assert.equal((await scan()).count,2);
});
test('FD226/235 nominal positive counts still need a consistent scope, times and pending receipts',async()=>{
 const {poolReportedCount}=await import('../public/nova/market.js');
 const d=await scanner([join(),tick('600002',{speed:null,speedStatus:'missing'})])();
 assert.equal(poolReportedCount(d,'intraday',archive),1);
 for(const change of [c=>c.expectedListed=0,c=>c.listedWithoutSource++,c=>c.outsideListing++,
   c=>c.validUntil=publishedAt-1,c=>c.pendingInputs[0].receivedAt=now,
   c=>c.pendingInputs[0].quoteAt=now,c=>c.pendingInputs[0].withdrawn=true,c=>c.rosterHash='invalid']){
  const bad=structuredClone(d);change(bad.momentumScope);
  assert.equal(poolReportedCount(bad,'intraday',archive),null,change.toString());
 }
});

test('FD225/234 a legacy Tencent null labeled reported needs a different, matching native f22 receipt',()=>{
 const base=tick('600001',{quoteSource:'tencent',speed:null});
 const donor=tick('600001',{receivedAt:publishedAt});
 assert.equal(nativeSpeedEvidence(base,now),null);
 const row=supplementQuoteFields(base,donor,now);
 assert.equal(row.speedStatus,'supplemented');
 assert.equal(nativeSpeedEvidence(row,now).value,donor.speed);
 assert.notEqual(row.speedEvidence.priceRecordId,row.speedEvidence.recordId);
 for(const change of [{speedEvidence:{withdrawn:true}},{fieldIssues:{f22:'invalid'}},{speedStatus:'withdrawn'},
   {speedStatus:'conflict'},{speedStatus:'estimated'},{quoteSource:'eastmoney'}])
  assert.equal(supplementQuoteFields({...base,...change},donor,now).speed,null);
 for(const change of [{code:'600002'},{quoteAt:now-2000},{price:11},{speedStatus:'invalid'},{speed:null}])
  assert.equal(supplementQuoteFields(base,{...donor,...change},now).speed,null);
});
