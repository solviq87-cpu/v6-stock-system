'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {reducePaperOrderEvents}=require('../src/core/paper-order-state-machine');
const {createPaperOrderStore}=require('../src/core/paper-order-store');
const {reconcilePaperLedger}=require('../src/core/paper-ledger-reconciliation');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fills=()=>Array.from({length:12},(_,i)=>({eventId:'average-'+i,sequence:i+1,type:'fill',quantity:i===1?200:100,price:i===0?10:i===1?10.01:10.02,date:'2026-11-16'}));
const order={orderId:'average-order',symbol:'600000',side:'buy',quantity:1400};
// Independent integer-cent notional; only the displayed price is rounded to
// four decimals. No implementation helper or running rounded average is used.
function exactAverage(events){
 let amount=0n,quantity=0n;
 for(const event of events){amount+=BigInt(event.quantity)*BigInt(Math.round(event.price*100));quantity+=BigInt(event.quantity);}
 return Number((amount*200n+quantity)/(quantity*2n))/10000;
}
test('G02 weighted fill price rounds once and does not depend on partial-fill partition',()=>{
 const events=fills(),state=reducePaperOrderEvents(order,events);
 assert.equal(exactAverage(events),10.0169);
 assert.equal(state.averageFillPrice,exactAverage(events));
 assert.equal(state.averagePriceVersion,2);
 const reverse=events.slice().reverse().map((event,i)=>({...event,sequence:i+1}));
 assert.equal(reducePaperOrderEvents(order,reverse).averageFillPrice,state.averageFillPrice);
});
test('G02 legacy arithmetic remains explicit and an unrecognized arithmetic version is rejected',()=>{
 const state=reducePaperOrderEvents(order,fills(),{averagePriceVersion:1});
 assert.equal(state.averageFillPrice,10.017);
 assert.equal(Object.hasOwn(state,'averagePriceVersion'),false);
 assert.throws(()=>reducePaperOrderEvents(order,fills(),{averagePriceVersion:3}),/均价.*版本/);
});
test('G02 old persisted order is verified without migration; a later fill uses the new arithmetic',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-average-legacy-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const events=fills(),state=reducePaperOrderEvents(order,events,{averagePriceVersion:1});
 const record={schemaVersion:1,order,events,state,journalHash:hash(events)},file=path.join(dir,order.orderId+'.order.json');
 fs.writeFileSync(file,JSON.stringify(record)+'\n');const before=fs.readFileSync(file),store=createPaperOrderStore(dir);
 assert.deepEqual(store.get(order.orderId).state,state);
 assert.deepEqual(fs.readFileSync(file),before,'a read cannot rewrite an original order or fingerprint');
 const last={eventId:'average-last',sequence:13,type:'fill',quantity:100,price:10.02,date:'2026-11-16'};
 const next=store.append(order.orderId,last);
 assert.equal(next.averageFillPrice,exactAverage([...events,last]));assert.equal(next.averagePriceVersion,2);
 assert.deepEqual(createPaperOrderStore(dir).get(order.orderId).state,next);
 const invalid=JSON.parse(fs.readFileSync(file));invalid.state.averagePriceVersion=3;delete invalid.state.fingerprint;invalid.state.fingerprint=hash(invalid.state);fs.writeFileSync(file,JSON.stringify(invalid));
 assert.throws(()=>store.get(order.orderId),/均价.*版本/);
});
test('G02 read-only order/ledger reconciliation accepts strictly verified historical arithmetic',()=>{
 const events=fills(),state=reducePaperOrderEvents(order,events,{averagePriceVersion:1});
 const ledgerEvents=events.map(e=>({eventId:e.eventId,orderId:order.orderId,symbol:order.symbol,side:order.side,quantity:e.quantity,price:e.price,fee:0,tradeDate:e.date}));
 const account={schemaVersion:1,cash:100000,positions:{},events:ledgerEvents};
 account.fingerprint=hash({cash:account.cash,positions:account.positions,events:account.events});
 const record={schemaVersion:1,order,events,state,journalHash:hash(events)};
 assert.equal(reconcilePaperLedger([record],account).ok,true);
 const tampered=structuredClone(record);tampered.state.averageFillPrice=10;delete tampered.state.fingerprint;tampered.state.fingerprint=hash(tampered.state);
 assert.throws(()=>reconcilePaperLedger([tampered],account),/订单状态/);
});
