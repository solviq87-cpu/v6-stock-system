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
 const cases=[x=>x.bars[0].simulated=true,x=>x.feed.timestamp=now+1,x=>x.bars.at(-1).date='2026-11-21',x=>delete x.bars[0].date,x=>x.close=[]];
 for(const change of cases){const input=feed();change(input);const expected=backendFeed.validateFeed(input,{now,requireReal:true});assert.equal(expected.usable,false);assert.deepEqual(browserFeed.validateFeed(input,{now,requireReal:true}),expected);}
 for(const clock of [NaN,now+.5,now])assert.deepEqual(browserFeed.validateFeed(feed(),{now:clock,requireReal:true}),backendFeed.validateFeed(feed(),{now:clock,requireReal:true}));
 assert.equal(browserFeed.validateFeed(feed(),{now,requireReal:true}).usable,true);
 assert.equal(read(path.join(webRoot,'src/vendor/feed-quality.js')),read(path.join(appRoot,'src/strategy/feed-quality.js')));
});
