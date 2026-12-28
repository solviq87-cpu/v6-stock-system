'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {validateSettlement,applySettlement,inspectSettlementAmounts}=require('../src/core/corporate-settlements');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const now=Date.parse('2026-11-17T10:00:00+08:00');
const event=extra=>({eventId:'money-event',actionId:'money-action',sourceRecordId:'money-record',symbol:'600000',kind:'cash-dividend',source:'imported',provider:'isolated-not-certified',effectiveDate:'2026-11-17',publishedAt:'2026-11-16T16:00:00+08:00',expectedQuantity:0,expectedCostBasis:0,cashDelta:0,shareDelta:0,basisDelta:0,...extra});
test('new money contract preserves explicit zero and canonical cent numbers including binary 0.29',()=>{
 for(const cashDelta of [0,.01,.29,1e12])assert.equal(validateSettlement(event({cashDelta}),{now}).cashDelta,cashDelta);
 const account={cash:.3,positions:{}};const result=applySettlement(account,event({cashDelta:.29}),{now});
 assert.equal(result.account.cash,.59);assert.equal(result.record.cashDelta,.29);assert.equal(result.record.amountContractVersion,1);assert.equal(account.cash,.3);
 const free=applySettlement({cash:0,positions:{}},event({kind:'share-distribution',shareDelta:1}),{now});
 assert.equal(free.account.cash,0);assert.equal(free.account.positions['600000'].lots[0].cost,0);
});
test('new money contract rejects explicit fractions of cents, unsafe cents and unsupported versions',()=>{
 for(const field of ['cashDelta','basisDelta','expectedCostBasis']){
  for(const value of [.005,.001,1e14,'0.01',null])assert.throws(()=>validateSettlement(event({[field]:value}),{now}),/金额|成本/);
 }
 for(const version of [null,0,2,'1'])assert.throws(()=>validateSettlement(event({amountContractVersion:version}),{now}),/版本/);
});
test('rights and delisting equations compare integer cents without one-cent tolerance',()=>{
 const rights=event({kind:'rights-subscription',cashDelta:-.29,basisDelta:.29,shareDelta:1});assert.doesNotThrow(()=>validateSettlement(rights,{now}));
 for(const basisDelta of [.28,.30])assert.throws(()=>validateSettlement({...rights,basisDelta},{now}),/配股/);
 const delist=event({kind:'delisting-cash',expectedQuantity:1,expectedCostBasis:.29,cashDelta:0,basisDelta:-.29,shareDelta:-1});assert.doesNotThrow(()=>validateSettlement(delist,{now}));
 for(const basisDelta of [-.28,-.30])assert.throws(()=>validateSettlement({...delist,basisDelta},{now}),/退市/);
});
test('the original holding basis sums lot cents before matching and tolerates only derived binary representation',()=>{
 const account={cash:100,positions:{'600000':{quantity:100,lots:[{quantity:40,cost:400.01,price:10,buyDate:'2026-11-16'},{quantity:60,cost:600.02,price:10,buyDate:'2026-11-16'}]}}};
 const e=event({expectedQuantity:100,expectedCostBasis:1000.03,cashDelta:.29}),original=JSON.stringify(account);
 assert.equal(applySettlement(account,e,{now}).account.cash,100.29);assert.equal(JSON.stringify(account),original);
 assert.throws(()=>applySettlement(account,{...e,expectedCostBasis:1000.04},{now}),/期初/);
 const legacy={cash:100,positions:{'600000':{quantity:100,lots:[{quantity:100,price:10.03,buyDate:'2026-11-16'}]}}};
 assert.notEqual(10.03*100,1003);assert.doesNotThrow(()=>applySettlement(legacy,{...e,expectedCostBasis:1003},{now}));
 assert.throws(()=>applySettlement({cash:100,positions:{'600000':{quantity:100,lots:[{quantity:100,cost:1003.005,price:10.03}]}}},{...e,expectedCostBasis:1003},{now}),/整数分/);
});
test('stored money inspection preserves legacy unknowns, detects only supported facts and never certifies external payments',()=>{
 const old=event({kind:'rights-subscription',cashDelta:-40,basisDelta:40,shareDelta:10,expectedQuantity:100,expectedCostBasis:1005});
 const before=JSON.stringify(old),legacy=inspectSettlementAmounts([old]);assert.equal(JSON.stringify(old),before);
 assert.equal(legacy.status,'legacy-unversioned-amounts-only');assert.equal(legacy.requiresProtection,false);assert.equal(legacy.externalVerified,false);
 const missing=inspectSettlementAmounts([{eventId:'legacy-minimal',symbol:'600000',cashDelta:0,shareDelta:0,effectiveDate:'2026-11-17'}]);assert.equal(missing.status,'unknown');assert.equal(missing.requiresProtection,false);
 const bad=inspectSettlementAmounts([{...old,basisDelta:40.01}]);assert.equal(bad.status,'conflict');assert.equal(bad.requiresProtection,true);assert.equal(bad.diagnostics[0].reason,'RIGHTS_CASH_BASIS_CENT_MISMATCH');
 const partial={...old,basisDelta:40.01};delete partial.expectedCostBasis;assert.equal(inspectSettlementAmounts([partial]).contradictions,1,'cash and basis alone prove this contradiction');
 assert.equal(inspectSettlementAmounts([{...old,amountContractVersion:1}]).status,'strict-v1-amounts-only');
 assert.equal(inspectSettlementAmounts([{...old,amountContractVersion:2}]).requiresProtection,true);
 const missingStrict={...old,amountContractVersion:1};delete missingStrict.expectedCostBasis;assert.equal(inspectSettlementAmounts([missingStrict]).requiresProtection,true);
 const many=inspectSettlementAmounts(Array.from({length:30},(_,i)=>({...old,eventId:'bad-'+i,basisDelta:40.01})));assert.equal(many.contradictions,30);assert.equal(many.diagnostics.length,25);assert.equal(many.diagnosticsTruncated,true);
});
test('stored opening cash inspection separates proved half-cent amounts from unknown legacy binary representation',()=>{
 const {inspectOpeningAmount}=require('../src/core/account-safety-state');
 for(const initialCash of [0,.01,.29,100000,1e12]){const e=inspectOpeningAmount({initialCash});assert.equal(e.status,'safe-integer-cents');assert.equal(e.requiresProtection,false);}
 for(const initialCash of [.005,100000.005,1e12-.005]){const e=inspectOpeningAmount({initialCash});assert.equal(e.status,'non-cent-opening-cash');assert.equal(e.requiresProtection,true);}
 assert.equal(inspectOpeningAmount({initialCash:1e14}).status,'unsafe-opening-cash');
 assert.equal(inspectOpeningAmount({initialCash:.1+.2}).status,'legacy-representation-unknown');assert.equal(inspectOpeningAmount({initialCash:.1+.2}).requiresProtection,false);
 for(const initialCash of [undefined,null,'100000',NaN])assert.equal(inspectOpeningAmount({initialCash}).requiresProtection,false,'unknown legacy input is not guessed into a proved monetary contradiction');
 const old={initialCash:100000.005},before=JSON.stringify(old);inspectOpeningAmount(old);assert.equal(JSON.stringify(old),before);
});

function isolatedAccount(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-account-cent-boundary-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'account.json');
 return {app:createPaperApplicationService({file,clock:()=>now}),bytes:()=>fs.readFileSync(file)};
}

test('settlement refuses an unrepresentable final cent before publishing the authority snapshot',t=>{
 const {app,bytes}=isolatedAccount(t);
 let book=app.initialize(1e12);
 function pay(cashDelta){
  book=app.settle(event({eventId:'dividend-'+book.revision,sourceRecordId:'receipt-'+book.revision,cashDelta}),book.revision);
 }
 const boundary=2**46;
 while(book.account.cash<boundary)pay(Math.min(1e12,boundary-book.account.cash));
 pay(0);
 assert.equal(book.account.cash,boundary);
 const original=bytes();
 assert.throws(()=>pay(.01),/整数分/);
 assert.deepEqual(bytes(),original);
 assert.equal(app.read().account.cash,boundary);
 pay(.02);
 assert.equal(Math.round(app.read().account.cash*100),boundary*100+2);
});

for(const action of ['reset','setInitial'])test(action+' rejects a new half-cent opening before archiving a valid legacy account',t=>{
 const {app,bytes}=isolatedAccount(t);
 const legacy={initial:100000.005,cash:100000,positions:{},trades:[],realized:0,enabled:true};
 const opening=app.adoptLegacy(legacy),original=bytes();
 assert.equal(opening.legacy.initial,legacy.initial);
 assert.throws(()=>app.saveLegacy({...legacy,cash:legacy.initial},opening.revision,{action}),/初始资金|整数分/);
 assert.deepEqual(bytes(),original);
 assert.equal(app.read().revision,opening.revision);
 const valid=app.saveLegacy({...legacy,initial:100000.29,cash:100000.29},opening.revision,{action});
 assert.equal(valid.archives.length,1);
 assert.equal(valid.archives[0].legacy.initial,legacy.initial);
 assert.equal(app.read().account.cash,100000.29);
});

test('a renamed entitlement cannot be used to build the cent boundary or change a prior amount', t=>{
 const {app,bytes}=isolatedAccount(t);
 let book=app.initialize(100000);
 const original=event({cashDelta:10});
 book=app.settle(original,book.revision);
 const snapshot=bytes();
 assert.equal(app.settle(original,book.revision).account.cash,100010);
 for(const cashDelta of [10,11]){
  assert.throws(()=>app.settle({...original,eventId:'renamed',cashDelta},book.revision),/来源权益/);
  assert.deepEqual(bytes(),snapshot);
 }
 assert.equal(app.read().account.cash,100010);
 const another=app.settle({...original,eventId:'installment',sourceRecordId:'record-two'},book.revision);
 assert.equal(another.account.cash,100020);
});
