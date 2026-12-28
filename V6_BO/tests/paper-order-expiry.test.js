'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {buildEffectiveRiskEvidence}=require('../src/core/effective-risk-evidence');
const {reservedBuyCents}=require('../src/core/account-safety-state');
const {positionAvailability}=require('../src/core/account-equity-evidence');
const {buildRiskActionEvidence}=require('../src/core/risk-action-evidence');
const {orderExpired}=require('../src/core/paper-order-expiry');
const day='2026-11-05',next='2026-11-06';
const at=(date,time='10:00:00')=>Date.parse(date+'T'+time+'+08:00');
const order={orderId:'a',symbol:'600000',side:'buy',tradeDate:day,timeInForce:'DAY',limitPrice:10,quantity:9000};
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paper-expiry-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'book.json');
 const app=now=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>[day,next].includes(d)}});
 app(at(day)).initialize(100000);
 return {app,raw:()=>fs.readFileSync(file),risk:now=>buildEffectiveRiskEvidence({book:app(now).read(),now}).occupancy};
}
const quote=tradeDate=>({symbol:order.symbol,tradeDate,timestamp:at(tradeDate),source:'simulated',suspended:false,
 tradable:true,volumeUnit:'shares',volume:10000,price:10,upperLimit:11,lowerLimit:9});

test('partial DAY releases remaining cash at close without rewriting fills, replacing IDs or bypassing T+1',t=>{
 const {app,raw,risk}=setup(t),a=app(at(day)),close=at(day,'15:00:00');
 a.submit(order);
 const filled=a.fill('a','f1',quote(day)),before=raw();
 assert.equal(filled.orders.a.state.status,'partial');
 assert.equal(a.reconcile().positionReadout.positions[0].availableQuantity,0);
 const replacement={...order,orderId:'b',tradeDate:next};
 assert.throws(()=>a.submit(replacement),/资金/);
 assert.ok(app(close-1).reconcile().reservedCash>88000);
 assert.deepEqual(risk(close-1).pendingOrderIds,['a']);
 assert.deepEqual(risk(close).pendingOrderIds,[]);
 assert.equal(risk(close).availableCash,filled.account.cash);
 assert.equal(app(close).reconcile().reservedCash,0);
 assert.throws(()=>app(close).submit({...order,orderId:'c'}),/已过期/);
 const b=app(at(next));
 assert.equal(b.submit(order).revision,filled.revision);
 assert.equal(b.fill('a','f1',quote(day)).revision,filled.revision);
 assert.throws(()=>b.fill('a','f2',quote(next)),/已过期/);
 assert.equal(reservedBuyCents(b.read(),next),0);
 assert.deepEqual(raw(),before);
 const placed=b.submit(replacement);
 assert.deepEqual(placed.orders.a,filled.orders.a);
 assert.deepEqual(placed.account,filled.account);
 assert.equal(app(at(next)).reconcile().reservedCash,90027);
});
test('expired sell releases exactly the remaining quantity across readouts, effective risk and replacement',t=>{
 const {app,risk}=setup(t),a=app(at(day)),b=app(at(next)),close=at(next,'15:00:00');
 a.submit({...order,quantity:100});a.fill('a','buy',quote(day));
 const sell={...order,orderId:'sell',side:'sell',quantity:100,tradeDate:next};
 const book=b.submit(sell);
 const replacement={...sell,orderId:'replacement',timeInForce:'GTC'};
 assert.throws(()=>b.submit(replacement),/可卖数量不足/);
 for(const [now,frozen] of [[close-1,100],[close,0]]){
  const pos=app(now).reconcile().positionReadout.positions[0];
  assert.equal(pos.pendingSellQuantity,frozen);
  assert.equal(pos.availableQuantity,100-frozen);
  assert.equal(risk(now).activeSellRemainingQuantity,frozen);
  const action=buildRiskActionEvidence({book,now}).items[0];
  assert.equal(action.orders[0].expired,now===close);
  assert.equal(action.status==='submitted',now<close);
  assert.equal(positionAvailability(book.account.positions[order.symbol],order.symbol,book.orders,next,now).sellableQuantity,100-frozen);
 }
 assert.deepEqual(app(close).submit(replacement).orders.sell,book.orders.sell);
 assert.equal(app(close).reconcile().positionReadout.positions[0].availableQuantity,0);
});
test('explicit intraday expiration releases concentration risk, preserving original risk limits',t=>{
 const {app,risk}=setup(t),start=at(day),expiresAt=start+1000,a=app(start);
 a.configure({expectedRevision:1,riskPolicy:{version:'fixture',maxPositionPct:15}});
 a.submit({...order,quantity:1000,expiresAt});
 const second={...order,orderId:'b',quantity:600};
 assert.throws(()=>app(expiresAt-1).submit(second),/SINGLE_POSITION_LIMIT/);
 assert.equal(risk(expiresAt).pendingBuyValue,0);
 assert.throws(()=>app(expiresAt).fill('a','bad',quote(day)),/已过期/);
 app(expiresAt).submit(second);
 assert.throws(()=>app(expiresAt).submit({...order,orderId:'c',quantity:1000}),/SINGLE_POSITION_LIMIT/);
});
test('unknown clock, corrupt expiry, legacy perpetual orders and optimistic dates never free funds',()=>{
 assert.equal(orderExpired(order,null,null),false);
 assert.equal(orderExpired({...order,expiresAt:'bad'},next),false);
 assert.equal(orderExpired({...order,timeInForce:undefined},next),false);
 assert.equal(orderExpired(order,next,at(day)),false);
 assert.equal(orderExpired(order,next),true);
});
