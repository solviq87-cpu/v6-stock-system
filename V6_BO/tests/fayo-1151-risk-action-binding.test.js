'use strict';
// EV05 / ACT15. Run the original producer, with synthetic quotes only.
// Neither the public research label nor a positive price grants permission.
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/account-equity-fixture');
const {createAutomaticInputProvenance}=require('../src/core/paper-input-provenance');
const {buildRiskActionEvidence}=require('../src/core/risk-action-evidence');
const {buildAccountEquityEvidence}=require('../src/core/account-equity-evidence');
const {buildRiskWorkbench}=require('../src/core/risk-workbench');
const {quoteEvidence}=require('../src/core/paper-plan-observer');
const {aShareCalendarDate}=require('../src/core/a-share-calendar');
const browser=import('../public/nova/risk-workbench-read-scope.mjs');
function setup(t){
 const app=fixture(t),symbol='600000',accountId='pool',book=app.buy(symbol,300,10),now=app.now+60000,tradeDate=aShareCalendarDate(now);
 return {now,report(age,ttl){
  const at=now-age,raw={code:symbol,price:10.1,preClose:10,volume:100000,quoteSource:'tencent',quoteMode:'public-live-unverified',
   quoteAt:at,receivedAt:at,canTrade:true,suspended:false,tradable:true};
  const row={...app.quote(symbol,raw.price),tradeDate,quoteAt:at,timestamp:at,receivedAt:at,volumeUnit:'shares',
   volume:raw.volume*100,upperLimit:11,lowerLimit:9,
   inputProvenance:createAutomaticInputProvenance({stock:raw,observation:raw,stockOrigin:'S.lastPx.wireQuote',
    priceOrigin:'S.lastPx.wireQuote',limitPct:.1})};
  if(ttl!==undefined)row.sourceReceipt={quality:{validUntil:now+ttl}};
  const original=quoteEvidence(row,symbol,tradeDate,now);
  assert.equal(original.validUntil,ttl===undefined?undefined:now+ttl);
  const args={book,accountId,now,quotes:{[symbol]:row},calendar:{isOpen:d=>d===tradeDate},continuous:true};
  const equity=buildAccountEquityEvidence(args),actions=buildRiskActionEvidence(args);
  const result=buildRiskWorkbench({accountId,now,equity,actions});
  assert.equal(result.actions.items[0].condition.status,'unknown');
  assert.equal(result.actions.items[0].constraints.price.current,10.1);
  return result;
 }};
}
const receipt=(report,receivedAt=200)=>({report,accountId:'pool',startedAt:100,receivedAt});
test('EV05 unplanned risk price keeps the supplier deadline through the producer and browser, including replay',async t=>{
 const {now,report}=setup(t),api=await browser;
 const r=report(100,250),price=r.actions.items[0].constraints.price;
 assert.equal(price.quoteAt,now-100);assert.equal(price.validUntil,now+250);
 assert.equal(api.createRiskViewReceipt(receipt(r)).expiresAt,350);
 assert.equal(api.createRiskViewReceipt(receipt(r,350)),null);
 const tracker=api.createRiskReceiptTracker();
 assert.equal(tracker.accept(receipt(r)).expiresAt,350);
 const replay=structuredClone(r);delete replay.actions.items[0].constraints.price.validUntil;
 assert.equal(tracker.accept({...receipt(replay,320),startedAt:300}).expiresAt,350);
 assert.equal(tracker.accept({...receipt(replay,351),startedAt:350}),null);
 assert.equal(api.createRiskViewReceipt(receipt(report(14000,600000))).expiresAt,1100);
 assert.equal(api.createRiskViewReceipt(receipt(report(14000))).expiresAt,1100);
});
test('EV05 a risk price consumes the original age even when all other price rows are unavailable',async t=>{
 const {report}=setup(t),api=await browser;
 const r=report(14980);
 // A failed valuation or missing plan should not make a surviving action quote younger.
 r.equity.positions=[];r.risks=[];
 assert.equal(api.createRiskViewReceipt(receipt(r)),null);
 assert.equal(api.createRiskViewReceipt(receipt(r,115)).expiresAt,120);
});
test('EV05 account, stock, source, receipt and time must match before rendering current risk prices',async t=>{
 const {now,report}=setup(t),api=await browser;
 const r=report(1500,400),a=r.actions.items[0];
 const display=value=>api.boundRiskAction(value,value.actions.items[0]);
 assert.deepEqual(display(r),{checkedAt:now,price:a.constraints.price});
 for(const change of [
  x=>x.actions.accountId='pre',x=>x.actions.generatedAt++,x=>x.actions.accountEpoch='a'.repeat(64),
  x=>x.actions.accountRevision++,x=>x.actions.authoritySnapshotFingerprint='b'.repeat(64),
  x=>x.actions.authorityStatus='unknown',x=>x.actions.items[0].execution.checkedAt--,
  x=>x.selectedCode='000001',x=>x.actions.items[0].code='xyz']){
  const bad=structuredClone(r);change(bad);
  assert.equal(display(bad),null);
 }
 for(const patch of [{code:'000001'},{quoteAt:now+1},{quoteAt:now-15001},{receivedAt:now+1},{receivedAt:now-1600},
   {current:null},{source:null},{source:' '},{validUntil:now-1},{validUntil:'bad'}]){
  const bad=structuredClone(r);Object.assign(bad.actions.items[0].constraints.price,patch);
  assert.deepEqual(display(bad),{checkedAt:now,price:null});
 }
 const contradictory=structuredClone(r);contradictory.actions.items[0].condition={status:'triggered',source:'sina',quoteAt:now-1500,observedAt:now,price:10.1};
 assert.deepEqual(display(contradictory),{checkedAt:now,price:null});
});

test('EV05 an unplanned holding uses only post-entry quotes and independently confirmed execution volume',t=>{
 const app=fixture(t),symbol='600000',accountId='pool',book=app.buy(symbol,300,10),now=app.now+3000,tradeDate=aShareCalendarDate(now);
 const before=structuredClone(book);
 const read=(at,extra={})=>{
  const raw={code:symbol,price:10.1,preClose:10,volume:100000,quoteSource:'tencent',quoteMode:'public-live-unverified',
   quoteAt:at,receivedAt:at,canTrade:true,suspended:false,tradable:true};
  const row={...app.quote(symbol,raw.price),tradeDate,quoteAt:at,timestamp:at,receivedAt:at,volumeUnit:'shares',
   volume:raw.volume*100,upperLimit:11,lowerLimit:9,
   inputProvenance:createAutomaticInputProvenance({stock:raw,observation:raw,stockOrigin:'S.lastPx.wireQuote',
    priceOrigin:'S.lastPx.wireQuote',limitPct:.1}),...extra};
  const args={book,accountId,now,quotes:{[symbol]:row},calendar:{isOpen:d=>d===tradeDate},continuous:true};
  const actions=buildRiskActionEvidence(args),equity=buildAccountEquityEvidence(args);
  return buildRiskWorkbench({accountId,now,actions,equity}).actions.items[0];
 };
 for(const at of [app.now,app.now+1]){
  const row=read(at);
  assert.equal(row.constraints.price.current,10.1);
  assert.equal(row.constraints.liquidity.capacityQuantity,99700);
  assert.equal(row.execution.allowed,false);
 }
 for(const row of [read(app.now-1),read(app.now-6000),read(now-100,{fieldIssues:{f5:'invalid'}}),
   read(now-100,{volumeConflict:true}),read(now-100,{provenance:{price:9}}),read(now-100,{feed:{quality:{volumeConflict:true}}})]){
  assert.equal(row.constraints.price.current,null);
  assert.equal(row.constraints.liquidity.capacityQuantity,null);
  assert.notEqual(row.execution.allowed,true);
 }
 assert.deepEqual(book,before);
});
