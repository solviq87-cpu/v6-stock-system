'use strict';
// Original quote/ledger adapters with a fixed Shanghai session and no provider access.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),os=require('node:os');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {validateInputProvenance}=require('../src/core/paper-input-provenance');
const server=require.resolve('../server'),source=fs.readFileSync(server,'utf8');
const day='2026-11-06',now=Date.parse(day+'T10:00:00+08:00'),symbol='600000';
const row=(patch={})=>({code:symbol,name:'隔离样本',price:10,preClose:10,volume:100000,volumeUnit:'shares',
  quoteAt:now-1000,receivedAt:now-500,quoteSource:'tencent',canTrade:true,...patch});
function section(begin,end){
 const a=source.indexOf(begin),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);
}
const runtime=new vm.Script([
 section('function paperAuthorityQuotes(){','refreshPaperAuthority();'),
 section('function ingestPx(rows)','function paperPrices()'),
 section('function paperPxFresh(code)','function paperEquity(key, pm)'),
 section('function limitPctOfCode(code, name)','function preCloseOf(code)')
].join('\n'));
function harness(layer,input){
 const c={S:{stocksAt:now,stocks:[],lastPx:new Map()},Date:{now:()=>now},require:require('node:module').createRequire(server)};
 runtime.runInNewContext(c);
 if(layer==='cache')c.ingestPx([input]);else c.S.stocks=[input];
 return c;
}
const layers=['stocks','cache'];
test('SYS29 automatic limits round the same raw row in cents, preserving historic calculations',t=>{
 for(const layer of layers){
  const q=harness(layer,row({price:2.40,preClose:'2.65'})).paperAuthorityQuotes()[symbol];
  const {limits}=q.inputProvenance;
  t.diagnostic(JSON.stringify({layer,previous:limits.preClose.rawValue,upper:q.upperLimit,lower:q.lowerLimit,calculation:limits.calculation}));
  assert.equal(q.lowerLimit,2.39);assert.equal(limits.lowerLimit,q.lowerLimit);
  assert.equal(q.upperLimit,2.92);assert.equal(limits.upperLimit,q.upperLimit);
  const up=harness(layer,row({price:1.26,preClose:1.15})).paperAuthorityQuotes()[symbol];
  assert.equal(up.upperLimit,1.27);assert.equal(up.lowerLimit,1.04);
  const legacy=structuredClone(q.inputProvenance);
  legacy.limits.calculation='Math.round(preClose * (1 +/- limitPct) * 100) / 100';
  legacy.limits.lowerLimit=2.38;assert.equal(validateInputProvenance(legacy),legacy);
  const altered=structuredClone(q.inputProvenance);altered.limits.lowerLimit=2.38;
  assert.throws(()=>validateInputProvenance(altered),/来源/);
 }
});
test('C10 SYS29 automatic fill at the rounded limit cannot alter money or block a valid adjacent tick',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paper-wire-fills-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const layer of layers){
  const file=path.join(dir,layer+'.json');
  const make=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>d===day}});
  const app=make();
  app.adoptLegacy({initial:10000,cash:10000,realized:0,enabled:true,positions:{},trades:[]});
  const attempt=price=>{
   const q=harness(layer,row({preClose:2.65,price})).paperAuthorityQuotes();
   const amount=price*100,trade={t:now,side:'买入',code:symbol,price,shares:100,amount,fee:5,pnl:null,reason:'隔离核验'};
   return app.saveLegacy({...app.legacy(),cash:10000-amount-5,positions:{
    [symbol]:{code:symbol,shares:100,buyTs:now,buyPrice:price,basis:amount+5}},trades:[trade]},app.read().revision,{quotes:q});
  };
  const before=fs.readFileSync(file);
  assert.throws(()=>attempt(2.39),/限制/);assert.deepEqual(fs.readFileSync(file),before);
  const filled=attempt(2.40),persisted=fs.readFileSync(file),book=make().read();
  assert.equal(book.account.events[0].fillEvidence.lowerLimit,2.39);assert.equal(book.account.cash,9755);
  assert.equal(filled.fingerprint,book.fingerprint);assert.deepEqual(fs.readFileSync(file),persisted);
 }
});
test('C10 MD12 automated execution and risk keep original adverse status, independently of quote layer',t=>{
 const failed=[];
 for(const layer of layers)for(const patch of [
  {feedStatus:'withdrawn'},{feedStatus:'suspended'},{status:'delayed'},{quoteMissingReason:'stale'},
  {currentPrice:9},{sourceAt:now-1001},{currentQuoteAt:now-1001},
  {status:'suspended'},{quoteStatus:'halted'},{complete:false},{atUpperLimit:true},{atLowerLimit:true},
  {upperLimit:10.5},{limitUpPrice:10},{lowerLimit:9.1},{limitDownPrice:10},
  {price:10.001,priceBasis:'unadjusted'},{price:10.001,adjustment:'unadjusted'},
  {price:10.001,adjust:'unadjusted'},{price:10.001,priceAdjustment:'unadjusted'},
  {quoteAt:now-15001},{quoteAt:now-600000}
 ]){
  const c=harness(layer,row(patch));c.S.stocks.push(row({code:'600001'}));
  const quotes=c.paperAuthorityQuotes(),fresh=c.paperPxFresh(symbol);
  if(quotes[symbol]||fresh||quotes['600001'].riskContext.marks[symbol])failed.push({layer,patch});
 }
 t.diagnostic(JSON.stringify({unsafe:failed}));assert.deepEqual(failed,[]);
 for(const layer of layers){
  const c=harness(layer,row({priceBasis:'unadjusted',quoteAt:now-15000,limitUpPrice:11,limitDownPrice:9,
   atUpperLimit:false,complete:true,feedStatus:'available'}));
  assert.equal(c.paperPxFresh(symbol),10);assert.equal(c.paperAuthorityQuotes()[symbol].price,10);
 }
});

test('MD07 MD12 adverse publication revokes only matching evidence, regardless of retry order',()=>{
 const good=row(),symbol=good.code;
 for(const denial of [{feedStatus:'withdrawn'},{feedStatus:'suspended',canTrade:false},{status:'delayed'},
  {state:'delayed'},{quoteMode:'delayed'},{mode:'delayed'},
  {quoteMissingReason:'stale'},{quoteStatus:'withdrawn'},{quoteWithdrawnAt:now},{withdrawn:true},{halt:true},{suspended:true}]){
  const veto={...good,volume:undefined,...denial};
  for(const order of [[good,veto],[veto,good]]){
   const c=harness('stocks',good);
   c.ingestPx(order);c.ingestPx([good]);
   assert.equal(c.paperPxFresh(symbol),0,JSON.stringify(denial));
   assert.equal(c.paperAuthorityQuotes()[symbol],undefined);
   c.ingestPx([row({quoteAt:now-1,receivedAt:now})]);
   assert.equal(c.paperAuthorityQuotes()[symbol].price,10);
  }
  const split=harness('cache',good);split.S.stocks=[veto];
  assert.equal(split.paperAuthorityQuotes()[symbol],undefined);
 }
 for(const patch of [{quoteMode:'historical'},{mode:'historical-delayed'},{mock:true},{simulated:true},
  {quoteSource:'unrelated-feed'},{quoteAt:good.quoteAt-1},{quoteAt:now-1,receivedAt:now}]){
  const c=harness('cache',good);
  c.ingestPx([row({state:'delayed',...patch})]);
  assert.equal(c.paperAuthorityQuotes()[symbol]?.price,10,JSON.stringify(patch));
 }
 for(const patch of [{readOnlyBackup:true},{imported:true},{mock:true},{receivedAt:now+1},{receivedAt:now-2000},
  {quoteAt:good.quoteAt-1},{code:'000001'},{quoteSource:'unrelated-feed'},{quoteMode:'historical'}]){
  const c=harness('cache',good);
  c.ingestPx([row({withdrawn:true,canTrade:false,...patch})]);
  assert.equal(c.paperAuthorityQuotes()[symbol]?.price,10,JSON.stringify(patch));
 }
});

test('MD07 MD12 a complete conflicting original blocks its own price without evicting unrelated ticks',t=>{
 const good=row(),unsafe=[];
 for(const patch of [{quoteConflict:true},{sourceConflict:true},{quoteStatus:'conflict'},{quoteMissingReason:'conflicting-quote-evidence'},
  {volumeUnitConflict:true},{volumeShares:10},{quoteSourceConflict:true},{evidenceStatus:'conflict'}]){
  const bad=row(patch),split=harness('cache',good);split.S.stocks=[bad];
  if(split.paperAuthorityQuotes()[symbol]||split.paperPxFresh(symbol))unsafe.push({patch,layer:'split'});
  for(const [i,order] of [[good,bad],[bad,good]].entries()){
   const c=harness('stocks',good);
   c.ingestPx(order);c.ingestPx([good]);
   if(c.paperPxFresh(symbol)||c.paperAuthorityQuotes()[symbol])unsafe.push({patch,order:i});
   c.ingestPx([row({quoteAt:now-1,receivedAt:now})]);
   assert.equal(c.paperAuthorityQuotes()[symbol].price,10);
  }
 }
 for(const patch of [{symbol:'000001'},{quoteProvider:'sina'},{vendorQuoteAt:now-2000},{quoteTimestamp:now-2000},
  {source:'sina'},{quoteSource:'sina'},{quoteAt:now-1001},{simulated:true},{mode:'historical'}]){
  const c=harness('cache',good);
  c.ingestPx([row({quoteConflict:true,withdrawn:true,...patch})]);
  assert.equal(c.paperAuthorityQuotes()[symbol]?.price,10,JSON.stringify(patch));
 }
 t.diagnostic(JSON.stringify({unsafe}));assert.deepEqual(unsafe,[]);
});
