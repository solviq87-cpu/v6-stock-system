'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {shares,compareVolumes}=require('../src/core/volume-consistency');
const {latestQuote}=require('../src/core/stock-measurements');
const {matchingVolume}=require('../src/core/local-close-review');
const code='600000',day='2026-12-21',at=Date.parse(day+'T15:00:00+08:00');
const left=Object.freeze({code,day,period:'1d',scope:'session-total',basis:'raw',source:'tencent',value:20003,unit:'lots',trusted:true});
const right=Object.freeze({...left,source:'ths',unit:'shares',value:2000000});
test('3 lots inclusive, trusted shares win without averaging or mutating',()=>{
 for(const pair of [[left,right],[right,left]]){
  const proof=compareVolumes(...pair);
  assert.equal(proof.delta,300);assert.equal(proof.selected,2000000);assert.equal(proof.source,'ths');
 }
 assert.equal(compareVolumes(left,{...right,trusted:false}).selected,2000300);
 assert.equal(shares(1.23,'手'),123);assert.equal(shares(20003,'lots'),2000300);assert.equal(shares(20003,'lots',10),null);
 assert.equal(shares(Number.MAX_SAFE_INTEGER,'lots'),null);
 assert.equal(compareVolumes(left,{...right,value:1999999}).reason,'conflict');
 assert.equal(compareVolumes({...left,value:153},{...right,value:15000}).reason,'relative-conflict');
 assert.equal(compareVolumes({...left,value:101},{...right,value:10000}).accepted,true);
 assert.equal(compareVolumes({...left,value:101},{...right,value:9999}).reason,'relative-conflict');
 assert.equal(compareVolumes({...left,value:1001},{...right,value:100000}).accepted,true);
 assert.equal(compareVolumes({...left,value:1},{...right,value:0}).accepted,false);
 assert.equal(compareVolumes({...left,value:1000},{...right,value:100000}).reason,'exact');
});
test('identity, unknown units, adverse flags, low liquidity and decision gates',()=>{
 for(const change of [{code:'600001'},{day:'2026-12-22'},{scope:'interval'},{period:'5m'},{basis:'qfq'},
  {at},{source:'tencent'},{upstream:'tencent'},{unit:null},{value:1.2},{suspended:true},{sensitive:true},{disputed:true}])
  assert.equal(compareVolumes(left,{...right,...change}).accepted,false,JSON.stringify(change));
 for(const instant of [at,at+86400000,null])
  assert.equal(compareVolumes({...left,period:'tick',at:instant},{...right,period:'tick',at:instant}).accepted,instant===at);
 for(const ok of [true,false])assert.equal(compareVolumes(left,right,{sensitive:true,unchanged:(a,b)=>ok&&a===2000300&&b===2000000}).accepted,ok);
});
test('same-instant witness selection keeps the original receipt and isolates conflicting ticks',()=>{
 const a={code,price:10,quoteAt:at,tradeDate:day,receivedAt:at+5,priceBasis:'unadjusted',quoteSource:'tencent',
  volume:20003,volumeUnit:'lots',canTrade:false,canNotify:false};
 const b={...a,receivedAt:at+1,volume:2000000,volumeUnit:'shares',quoteSource:'sina'};
 const pick=(...rows)=>latestQuote(rows,code,at+10);
 for(const rows of [[a,b],[b,a]])assert.equal(pick(...rows)?.quoteSource,'sina');
 for(const change of [{volume:1999999},{price:10.01},{canTrade:true},{canNotify:true},{volumeSensitive:true}])
  assert.equal(pick(a,{...b,...change}),null);
 assert.equal(pick({...a,volume:20002},b,{...b,quoteSource:'ths',volume:2000301}),null);
 assert.equal(pick({...a,quoteAt:at+1},b)?.quoteSource,'tencent');
});
test('scan checks both endpoints against shrink signal, price and amount',()=>{
 const q={code,tradeDate:day,price:10,open:10,high:11,low:9,preClose:10,quoteSource:'tencent',priceBasis:'unadjusted',
  amount:20000000,amountUnit:'CNY',amountMethod:'reported',volume:20003,volumeUnit:'lots',pct:1,turnover:1};
 const last={date:day,open:10,high:11,low:9,close:10,amount:q.amount,volume:20000,reportedVolumeShares:2000000};
 const k={code,frequency:'1d',adjust:'qfq',volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',amountMethod:'reported',
  src:'ths',rows:[...Array.from({length:30},()=>({...last,volume:12000,reportedVolumeShares:1200000})),last]};
 assert.equal(matchingVolume(q,k,last),true);
 for(const change of [{amount:q.amount+1},{open:10.01},{volume:20004},{amountStatus:'missing'}])
  assert.equal(matchingVolume({...q,...change},k,last),false);
 k.rows.at(-2).volume=20002;
 assert.equal(matchingVolume(q,k,last),false);
});
test('Sina archive rejects mismatched securities, adverse receipts and bypassing the verified reader',()=>{
 const {archivedSinaRows}=require('../src/research/public-history-fallback');
 const {readStockObservationResearch}=require('../src/core/stock-observation-research');
 const read=patch=>{
  const raw=Buffer.from(JSON.stringify({result:{status:{code:0},data:[{day,open:10,high:11,low:9,close:10,volume:15000,...patch}]}}));
  return archivedSinaRows(code,{requestUrl:'https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData?symbol=sh600000&scale=240&ma=no&datalen=1',
   retrievedAt:at+3600000,rawHash:require('node:crypto').createHash('sha256').update(raw).digest('hex')},raw);
 };
 assert.equal(read({}).get(day).volume,15000);
 for(const patch of [{symbol:'600001'},{synthetic:true}])assert.throws(()=>read(patch),/不一致/);
 assert.throws(()=>readStockObservationResearch({symbol:code,provider:'sina'},{barsOnly:true}),/明确股票与来源/);
});
test('precision applies only to matched, non-decision receipts and is never transitive',()=>{
 const {withinReportedPrecision:fits}=require('../src/core/market-field-precision');
 const a={code,price:10,quoteAt:at,tradeDate:day,receivedAt:at+5,priceBasis:'unadjusted',quoteSource:'tencent',
  volume:10000,volumeUnit:'lots',canTrade:false,canNotify:false,decisionUsable:false,tickSize:.01,
  amountUnit:'CNY',amountMethod:'reported',turnoverUnit:'percent',turnoverBasis:'free-float',
  mktcapUnit:'CNY',valuationBasis:'ttm',reportDate:day};
 const b={...a,quoteSource:'sina',price:10.01,volume:1000100,volumeUnit:'shares'};
 const pick=(...rows)=>latestQuote(rows,code,at+10);
 assert.equal(pick(a,b)?.price,10.01);
 assert.equal(pick({...a,peTtm:10},{...b,peTtm:10.1})?.peTtm,10.1);
 assert.equal(pick({...a,peTtm:10},{...b,peTtm:10.11}),null);
 assert.equal(pick(a,{...b,riskSensitive:true}),null);
 assert.equal(pick(a,b,{...a,price:9.99,quoteSource:'ths'}),null);
 for(const patch of [{tickSize:null},{price:10.02},{decisionUsable:true},{canTrade:true}])
  assert.equal(pick(a,{...b,...patch}),null);
 for(const [key,delta] of [['pct',.05],['turnover',.05],['amountYuan',.1],['mktcap',.5],['pe',1]]){
  assert.equal(fits(key,100,100+delta,a,b),true,key);
  assert.equal(fits(key,100,100+delta+.001,a,b),false,key);
 }
 assert.ok(!fits('pe',100,101,a,{...b,valuationBasis:'static'}));
 assert.ok(!fits('turnover',5,5.01,a,{...b,turnoverBasis:'total'}));
});
