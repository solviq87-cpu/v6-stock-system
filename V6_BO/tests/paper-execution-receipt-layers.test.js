'use strict';
// The supplier envelopes below are temporary controls. No live market,
// external message, broker account or pre-existing ledger is used.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {createFillEvidence,validateFillEvidence}=require('../src/core/paper-fill-evidence');
const {notificationDenied}=require('../src/core/quote-publication-order');
const day='2026-11-16',now=Date.parse(day+'T10:00:00+08:00'),symbol='600000';
const row=(patch={})=>({code:symbol,name:'隔离样本',price:10,preClose:'10.00',volume:10000,volumeUnit:'shares',
 quoteAt:now-1000,receivedAt:now,quoteSource:'tencent',canTrade:true,...patch});
const quote=(age=1000)=>({...row(),symbol,tradeDate:day,quoteAt:now-age,timestamp:now-age,provider:'tencent',
 mode:'public-live-unverified',suspended:false,tradable:true,lowerLimit:9,upperLimit:11});
const adverse={atUpperLimit:true,atLowerLimit:true,limitUpPrice:10,limitDownPrice:10,upperLimit:11.01,
 lowerLimit:8.99,price:9.99,currentPrice:9.99,volume:5000,volumeUnit:'lots',volumeShares:20000,
 volumeUnitConflict:true,volumeConflict:true,volumeStatus:'estimated',preClose:'10.01',tradeStatus:'halted',
 isSuspended:true,halted:true,tradingStatus:'停牌',priceBasis:'hfq',adjust:'qfq',adjustment:'adjusted',priceAdjustment:'qfq',sourceAt:now,
 currentQuoteAt:now,timestamp:now,sourceObservedAt:now+1,sourceTradeDate:'2026-11-13',provider:'sina',
 pending:true,error:'rejected',ok:false,result:'invalid',status:'rejected',ready:false,failed:true};
const layers=[p=>({quality:p}),p=>({feed:p}),p=>({feed:{quality:p}}),p=>({sourceReceipt:p}),
 p=>({sourceReceipt:{quality:p}})];
const proof={status:'ready',ready:true,ok:true,complete:true,priceBasis:'unadjusted',preClose:10,price:10,
 provider:'tencent',limitUpPrice:11,lowerLimit:9,atUpperLimit:false,tradeStatus:'trading',
 volume:100,volumeUnit:'手',sharesPerLot:100,volumeShares:10000,sourceTradeDate:'20261116',
 sourceObservedAt:day+'T10:00:00+08:00',canNotify:false};
test('STR06 receipt layers veto contradictory execution values without replacing the original evidence',()=>{
 for(const mode of ['simulated','imported','automatic-paper']){
  const auto=mode==='automatic-paper',base=quote(auto?15000:180000);
  if(!auto)Object.assign(base,{mode,source:mode});
  const create=patch=>createFillEvidence({...base,...patch},{symbol,tradeDate:day,price:10,executionAt:now,
   executionKind:auto?mode:'research-manual'});
  const expected=create({});
  for(const layer of layers){
   assert.deepEqual(create(layer(proof)),expected);
   for(const [key,value] of Object.entries(adverse)){
    assert.throws(()=>create(layer({[key]:value})),/冲突|限制/,mode+' '+key);
   }
   for(const part of [{volume:100,volumeUnit:'lots',sharesPerLot:1},{sourceObservedAt:now-180001},
    {sourceObservedAt:day+'T09:59:59'},{sourceObservedAt:now,receivedAt:now-1},
    {source:'sina'},{quoteProvider:'sina'}])assert.throws(()=>create(layer(part)),/冲突|限制/);
  }
  assert.equal(validateFillEvidence(expected),expected);
  assert.throws(()=>create({receivedAt:undefined,sourceObservedAt:now+1}),/冲突/);
  assert.throws(()=>create({sourceObservedAt:now,receivedAt:now-1}),/冲突/);
  assert.throws(()=>create({sourceReceipt:{receivedAt:now-1,quality:{sourceObservedAt:now}}}),/冲突/);
  assert.throws(()=>create({tradeStatus:'halted'}),/冲突|限制/);
  assert.throws(()=>create({sourceTradeDate:'2026-11-13'}),/冲突/);
 }
});

const server=require.resolve('../server'),source=fs.readFileSync(server,'utf8');
function section(begin,end){
 const a=source.indexOf(begin),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);
}
const runtime=new vm.Script([
 section('function paperAuthorityQuotes(){','refreshPaperAuthority();'),
 section('function ingestPx(rows)','function paperPrices()'),
 section('function paperPxFresh(code)','function paperEquity(key, pm)'),
 section('function limitPctOfCode(code, name)','function preCloseOf(code)')
].join('\n'));
function market(){
 const c={S:{stocksAt:now,stocks:[row({code:'600001'})],lastPx:new Map()},Date:{now:()=>now},
  require:require('node:module').createRequire(server)};
 runtime.runInNewContext(c);return c;
}
test('C10 STR06 stock, wire and same-time retries retain an execution veto until a newer observation',()=>{
 for(const [key,value] of Object.entries(adverse)){
  const bad=row({sourceReceipt:{quality:{[key]:value}}});
  for(const path of ['stock','first','retry']){
   const c=market();
   if(path==='stock'){c.S.stocks.push(bad);c.ingestPx([row()]);}
   else c.ingestPx(path==='first'?[bad]:[row(),bad]);
   const check=()=>{
    const q=c.paperAuthorityQuotes();
    assert.equal(q[symbol],undefined,path+' '+key);
    assert.equal(c.paperPxFresh(symbol),0);
    assert.equal(q['600001'].riskContext.marks[symbol],undefined);
   };
   check();c.ingestPx([row()]);check();
   c.ingestPx([row({quoteAt:now-1,sourceReceipt:{quality:proof}})]);
   assert.equal(c.paperAuthorityQuotes()[symbol].volume,10000);
   assert.equal(c.paperPxFresh(symbol),10);
  }
 }
});
test('SYS06 execution-only vetoes and notification-only limits remain independent',()=>{
 const first=market(),bad=row({feed:{quality:{atUpperLimit:true}}});
 first.ingestPx([bad]);
 assert.equal(first.paperPxFresh(symbol),0);
 assert.equal(notificationDenied(first.S.lastPx,bad,now),false);
 const second=market(),good=row({quality:proof});
 second.ingestPx([good]);
 const cached=second.S.lastPx.get(symbol).wireQuote;
 assert.equal(second.paperPxFresh(symbol),10);
 assert.equal(notificationDenied(second.S.lastPx,good,now),true);
 assert.equal(cached.canNotify,false);assert.equal(cached.quality,undefined);
 assert.equal(cached.executionEvidenceVeto,undefined);
});
test('STR06 projecting a wire price cannot erase explicit provider or quote-time aliases',()=>{
 for(const patch of [{timestamp:now},{provider:'sina'},{sourceObservedAt:now+1},{tradeStatus:'halted'}]){
  const c=market();
  c.ingestPx([row(patch),row()]);
  assert.equal(c.paperPxFresh(symbol),0);
  c.ingestPx([row({quoteAt:now-1,timestamp:now-1,provider:'tencent',sourceObservedAt:now})]);
  assert.equal(c.paperPxFresh(symbol),10);
 }
});

test('C10 automatic buy and sell preserve the account and original fees through refusal, retry and restart',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-fill-source-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const buy of [true,false]){
  const file=path.join(dir,(buy?'buy':'sell')+'.json');
  const open=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:()=>true}});
  const app=open(),holding=buyTs=>({[symbol]:{code:symbol,shares:100,buyTs,buyPrice:10,basis:1005}});
  app.adoptLegacy({initial:100000,cash:buy?100000:98995,realized:0,enabled:true,
   positions:buy?{}:holding(now-3*86400000),trades:[]});
  const trade={t:now,side:buy?'买入':'卖出',code:symbol,price:10,shares:100,
   amount:1000,fee:buy?5:5.5,pnl:buy?null:-10.5,reason:'隔离核验'};
  const input={...app.legacy(),cash:buy?98995:99989.5,realized:buy?0:-10.5,
   positions:buy?holding(now):{},trades:[trade]};
  const before=fs.readFileSync(file),revision=app.read().revision;
  const fill=part=>app.saveLegacy(input,revision,{quotes:{[symbol]:{...quote(15000),sourceReceipt:{quality:part}}}});
  for(const key of ['atUpperLimit','price','volume','status','sourceObservedAt','adjust','pending','tradeStatus']){
   assert.throws(()=>fill({[key]:adverse[key]}),/冲突|限制/,key);
   assert.deepEqual(fs.readFileSync(file),before);
   assert.equal(open().read().account.events.length,0);
  }
  const committed=fill(proof),saved=fs.readFileSync(file),restored=open().read();
  assert.equal(restored.fingerprint,committed.fingerprint);
  assert.equal(restored.account.events.length,1);
  assert.equal(restored.account.cash,input.cash);
  assert.equal(restored.account.events[0].fillEvidence.quoteAt,now-15000);
  assert.deepEqual(fs.readFileSync(file),saved);
 }
});
