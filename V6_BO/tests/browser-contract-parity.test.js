'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const backend=require('../src/core/historical-universe');
const browser=require('../../V6_WEB/src/vendor/historical-universe');
const backendFeed=require('../src/strategy/feed-quality');
const browserFeed=require('../../V6_WEB/src/vendor/feed-quality');
const appRoot=path.resolve(__dirname,'..');
const webRoot=path.resolve(appRoot,'../V6_WEB');
const read=p=>fs.readFileSync(p,'utf8');
const day='2026-11-20',now=Date.parse(day+'T15:00:00+08:00');
const master={source:'fixture',dataVersion:'v1',knownAt:'2026-11-19T09:00:00+08:00',availableAt:'2026-11-19T10:00:00+08:00',listedOn:'2020-01-01',delistedOn:null,board:'main',isST:false,suspended:false,limitPct:10,priceBasis:'unadjusted',corporateActionStatus:'none',actionIds:[],feeVersion:'fixture',evidenceHash:'a'.repeat(64)};
function membership(extra={}){return {symbol:'600000',from:'2026-11-01',through:'2026-11-30',source:'fixture',knownAt:'2026-11-01T09:00:00+08:00',eligible:true,...extra};}
function feed(){return {code:'600000',feed:{source:'eastmoney',timestamp:now},close:10,bars:Array.from({length:27},(_,i)=>({date:new Date(Date.parse(day+'T00:00:00Z')-(26-i)*86400000).toISOString().slice(0,10),open:10,high:10.2,low:9.8,close:10,volume:1000}))};}
test('standalone browser membership projection mirrors the pure backend contract, not the server-only full coverage checker',()=>{
 const source=read(path.join(appRoot,'src/core/historical-universe.js'));
 const boundary=source.indexOf('/** Validate a declared complete PIT dataset');assert.ok(boundary>0);
 const mirror=source.slice(0,boundary)+'module.exports={validateUniverseHistory,universeObservation};\n';
 assert.equal(read(path.join(webRoot,'src/vendor/historical-universe.js')),mirror);
 assert.equal(browser.historicalUniverseCoverage,undefined);
});
test('browser rejects late-known and ambiguous membership and never exposes future security master data',()=>{
 const future=membership({securityMaster:{...master,availableAt:'2026-11-20T15:01:00+08:00'}});
 const cases=[[future],[membership(),membership({eligible:false})],[membership({knownAt:'2026-11-20T15:01:00+08:00'})]];
 for(const rows of cases){const got=browser.universeObservation(rows,'600000',day);assert.deepEqual(got,backend.universeObservation(rows,'600000',day));assert.equal(got.eligible,false);assert.equal(got.securityMaster,undefined);}
 assert.equal(browser.universeObservation([future],'600000',day).reason,'SECURITY_MASTER_NOT_AVAILABLE');
});
test('browser validates typed securities, impossible civil timestamps, master coverage and original legacy behavior',()=>{
 for(const rows of [[membership({symbol:600000})],[membership({knownAt:'2026-02-30T09:00:00+08:00'})],[membership({securityMaster:master}),membership({symbol:'600001'})]]){
  assert.throws(()=>browser.validateUniverseHistory(rows));assert.throws(()=>backend.validateUniverseHistory(rows));
 }
 for(const rows of [null,[membership()],[membership({securityMaster:master})],[membership({securityMaster:{...master,suspended:true}})],[membership({securityMaster:{...master,isST:true}})]]){
  browser.validateUniverseHistory(rows);assert.deepEqual(browser.universeObservation(rows,'600000',day),backend.universeObservation(rows,'600000',day));
 }
 assert.equal(browser.universeObservation([membership({securityMaster:{...master,suspended:true}})],'600000',day).eligible,false);
});
test('standalone browser feed quality mirrors the backend source and rejects false live, future and invalid clocks',()=>{
 const cases=[x=>x.bars[0].simulated=true,x=>x.feed.timestamp=now+1,x=>x.bars.at(-1).date='2026-11-21',x=>delete x.bars[0].date,x=>x.close=[],x=>x.bars[0].sourceConflict=true,x=>x.feed.quoteSourceConflict='false',x=>x.bars.at(-1).quoteStatus='conflict'];
 for(const change of cases){const input=feed();change(input);const expected=backendFeed.validateFeed(input,{now,requireReal:true});assert.equal(expected.usable,false);assert.deepEqual(browserFeed.validateFeed(input,{now,requireReal:true}),expected);}
 for(const clock of [NaN,now+.5,now])assert.deepEqual(browserFeed.validateFeed(feed(),{now:clock,requireReal:true}),backendFeed.validateFeed(feed(),{now:clock,requireReal:true}));
 assert.equal(browserFeed.validateFeed(feed(),{now,requireReal:true}).usable,true);
 for(const [source,mirror] of [
  ['src/strategy/feed-quality.js','src/vendor/feed-quality.js'],
  ['src/strategy/model-evidence-clock.js','src/vendor/model-evidence-clock.js'],
  ['src/strategy/research-context-evidence.js','src/vendor/research-context-evidence.js'],
  ['src/core/observed-market-timing.js','src/core/observed-market-timing.js'],
  ['src/core/a-share-calendar.js','src/core/a-share-calendar.js']
 ])assert.equal(read(path.join(webRoot,mirror)),read(path.join(appRoot,source)),source);
});

test('standalone browser preserves the late-final visible-prefix gate only for an otherwise fresh feed',()=>{
 const cutoff=Date.parse(day+'T15:00:00+08:00'),input=feed();
 Object.assign(input.bars.at(-1),{closed:true,knownAt:cutoff+1});input.feed.timestamp=cutoff;
 const options={now:cutoff,maxAgeMs:0,requireReal:true,barEvidenceAsOf:cutoff};
 const fresh=backendFeed.validateFeed(input,options);assert.equal(fresh.usable,false);assert.equal(fresh.visiblePrefixResearchEligible,true);
 assert.deepEqual(browserFeed.validateFeed(input,options),fresh);
 input.feed.timestamp=cutoff-1;
 const stale=backendFeed.validateFeed(input,options);assert.equal(stale.visiblePrefixResearchEligible,false);
 assert.deepEqual(browserFeed.validateFeed(input,options),stale);
});

test('stock-tagged history binds every declared code and exchange before indicators, on server and browser',()=>{
 const opts={now,requireReal:true,maxAgeMs:15000};
 assert.equal(read(path.join(webRoot,'src/vendor/kline-bar-validation.js')),read(path.join(appRoot,'src/strategy/kline-bar-validation.js')));
 const testFeed=(patch,outer={})=>{
  const row={...feed(),code:'600001',...outer};
  row.bars[0]={...row.bars[0],...patch};
  const actual=backendFeed.validateFeed(row,opts);
  assert.deepEqual(browserFeed.validateFeed(row,opts),actual);
  return [actual.usable,actual.fresh,actual.indicatorReady];
 };
 for(const [patch,outer] of [
  [{}, {code:'600000',market:'SZSE'}], [{}, {code:'SZ600000'}],
  [{}, {code:undefined,market:'SZ',exchange:'SH'}], [{}, {code:'000001',exchange:'SSE'}],
  [{code:'000001',name:'同名银行'}], [{symbol:'000001.SH'}], [{code:'600001',symbol:'000001'}],
  [{symbol:'sz600001'}], [{code:'600001',market:'SZSE'}], [{code:'600001',exchange:'HK'}],
  [{code:'600001',market:['SSE']}], [{code:1}], [{code:'600001'},{symbol:'000001'}], [{symbol:'600001'},{market:'HK'}],
  [{symbol:'600001',market:'SZSE'},{market:'SSE'}],
  [{code:'600001'},{code:undefined,name:'同名银行'}]
 ]){
  assert.deepEqual(testFeed(patch,outer),[false,false,false],JSON.stringify({patch,outer}));
 }
 for(const [patch,outer] of [
  [{}, {code:'600000',market:'SH'}], [{}, {code:'000001',market:'main'}],
  [{}, {code:undefined,symbol:undefined}], [{name:'旧名称但未声明证券身份'}], [{code:'600001',market:'main'},{market:'main'}],
  [{symbol:'sh.600001',market:'SSE'},{code:'600001.SH'}],
  [{code:'000001',symbol:'sz000001',market:'SZ'},{code:'000001',market:'main'}],
  [{symbol:'BJ920001',exchange:'BSE'},{code:'920001'}],
  [{symbol:'600001'},{code:undefined,symbol:'600001'}]
 ]){
  assert.deepEqual(testFeed(patch,outer),[true,true,true],JSON.stringify({patch,outer}));
 }
});

test('browser and backend strict historical quality and duplicate identity gates agree',()=>{
 for(const [key,value] of [['sourceConflict',true],['quoteSourceConflict',null],['conflict','false'],['quoteStatus','conflict']]){
  const input=feed();input.bars[0][key]=value;
  assert.deepEqual(browserFeed.validateHistoricalBars(input.bars,{requireDates:true}),backendFeed.validateHistoricalBars(input.bars,{requireDates:true}));
  assert.equal(browserFeed.validateHistoricalBars(input.bars,{requireDates:true}).usable,false);
  assert.equal(browserFeed.validateHistoricalBarStructure(input.bars,{requireDates:true}).usable,true);
 }
 for(const mod of [browserFeed,backendFeed]){
  const counts=mod.scanSymbolCounts([{symbol:'600000'},{symbol:'SH600000'},{symbol:'600001'}]);
  for(const symbol of ['600000','SH600000','600001','']){
   const result=mod.applyScanIdentityGate({usable:true,fresh:true,errors:[]},symbol,counts);
   assert.equal(result.usable,symbol==='600001');assert.equal(result.fresh,symbol==='600001');
  }
 }
});
