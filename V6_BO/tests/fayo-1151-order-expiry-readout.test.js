'use strict';
// ACT15. Controlled Shanghai time, disposable original books and no live requests.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {paperOrderExpiry}=require('../src/core/paper-account-readout');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {createFixture}=require('./helpers/v6-studio-fixture');
const day='2026-12-21',next='2026-12-22',at=(day,time='10:00:00')=>Date.parse(day+'T'+time+'+08:00');
const symbol='600000',order={orderId:'intent',tradeDate:day,symbol,quantity:300,priceBasis:'unadjusted',limitPrice:10.10,side:'buy'};
const quote=(tradeDate,now,price,volume)=>({symbol,tradeDate,timestamp:now,quoteAt:now,receivedAt:now,source:'simulated',
 quoteSource:'isolated-fixture',priceBasis:'unadjusted',suspended:false,tradable:true,volumeUnit:'shares',volume,price,lowerLimit:9,upperLimit:11});
function directory(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'act15-expiry-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 return dir;
}
test('ACT15 exact DAY and explicit deadlines retain original status, never extend a term or infer an unobserved expiry',async()=>{
 const {paperOrderStatus}=await import('../public/nova/execution-evidence.mjs');
 const close=at(day,'15:00:00');
 for(const status of ['pending','partial']){
  const state={status,orderId:order.orderId,terminal:false};
  for(const [terms,deadline] of [[{timeInForce:'DAY'},close],[{timeInForce:'DAY',expiresAt:close+1},close],
   [{timeInForce:'DAY',expiresAt:close-1},close-1],[{expiresAt:close-2},close-2],[{timeInForce:'GTC',expiresAt:close+1},close+1]]){
   for(const checkedAt of [deadline-1,deadline,deadline+1]){
    const term=paperOrderExpiry({...order,...terms},state,checkedAt);
    assert.deepEqual(term,{orderId:'intent',status,checkedAt,expired:checkedAt>=deadline});
    const label=paperOrderStatus('intent',status,term,checkedAt,close+2);
    assert.ok(label.includes(status));
    assert.equal(label.includes('到期'),checkedAt>=deadline);
    if(checkedAt<deadline)assert.match(label,/核于 2026-12-21 (14|15):/);
   }
  }
  for(const terms of [{},{timeInForce:'GTC'}])assert.equal(paperOrderExpiry({...order,...terms},state,close+1).expired,false);
  for(const bad of [{tradeDate:'2026-12-32'},{expiresAt:'bad'},{expiresAt:0},{timeInForce:'GTC '},{orderId:'other'}])
   assert.equal(paperOrderExpiry({...order,...bad},state,close),null);
  for(const bad of [null,'1',false,NaN,0,Number.MAX_SAFE_INTEGER])
   assert.equal(paperOrderExpiry(order,state,bad),null);
  const receipt=paperOrderExpiry({...order,timeInForce:'DAY'},state,close);
  for(const bad of [undefined,null,{...receipt,checkedAt:close-1},{...receipt,status:'filled'},{...receipt,orderId:'other'},{...receipt,expired:1}])
   assert.match(paperOrderStatus('intent',status,bad,close,close),/期限待核/);
  assert.match(paperOrderStatus('intent',status,receipt,close,close-1),/期限待核/);
 }
 for(const status of ['filled','canceled','rejected']){
  assert.equal(paperOrderExpiry({...order,timeInForce:'DAY'},{status,terminal:true,orderId:'intent'},close),null);
  assert.equal(paperOrderStatus('intent',status,null,close,close),status);
 }
});

test('ACT15 partial DAY sale expires after restart, releases only the remainder and preserves every recorded event',t=>{
 const file=path.join(directory(t),'ledger.json'),end=at(next,'15:00:00');
 const open=now=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>[day,next].includes(d)}});
 const first=open(at(day));first.initialize(100000);first.submit(order);
 first.fill('intent','entry',quote(day,at(day),10,30000));
 const sale={...order,orderId:'sale',side:'sell',tradeDate:next,timeInForce:'DAY',limitPrice:10.15};
 const second=open(at(next));second.submit(sale);
 assert.throws(()=>second.fill('sale','low',quote(next,at(next),10.14,10000)),/委托保护/);
 const snapshot=second.fill('sale','part',quote(next,at(next),10.15,10000));
 assert.equal(snapshot.orders.sale.state.filledQuantity,100);
 const original=fs.readFileSync(file);
 for(const checkedAt of [end-1,end,end+1]){
  const reopened=open(checkedAt),receipt=reopened.reconcile().positionReadout;
  assert.equal(receipt.snapshotFingerprint,snapshot.fingerprint);
  assert.deepEqual(receipt.orderTerms,{sale:{status:'partial',orderId:'sale',checkedAt,expired:checkedAt>=end}});
  const pos=receipt.positions[0];
  assert.equal(pos.pendingSellQuantity,checkedAt<end?200:0);
  assert.equal(pos.availableQuantity,checkedAt<end?0:200);
  assert.deepEqual(reopened.read().orders.sale,snapshot.orders.sale);
  assert.deepEqual(fs.readFileSync(file),original);
 }
});

test('ACT15 same order ID in A/B with different terms matches each account on both HTTP reads',{timeout:45000},async t=>{
 const dir=directory(t),clockFile=path.join(dir,'now'),start=at(day),deadline=start+1000;
 fs.writeFileSync(clockFile,String(start));
 const fixture=await createFixture({count:1,clockFile});
 t.after(()=>fixture.close());
 const endpoint='/api/paper/execution-score?date='+day,route='/api/research/order-account';
 const post=async(accountId,action,body={})=>{
  const r=await fixture.request(route,'POST',{action,accountId,...body});
  assert.equal(r.status,200,r.body?.error);
  assert.equal(r.body.accountId,accountId);assert.equal(r.body.paperOnly,true);assert.equal(r.body.brokerConnected,false);
  return r.body.result;
 };
 const snapshots=new Map();
 for(const key of ['pool','pre']){
  const expiresAt=key==='pool'?deadline:deadline+1;
  await post(key,'submit',{order:{...order,expiresAt}});
  const snapshot=await post(key,'fill',{orderId:'intent',eventId:'part',quote:quote(day,start,10,10000)});
  const file=path.join(fixture.tmp,'data/order-accounts',key+'.json');
  snapshots.set(key,{snapshot,expiresAt,file,original:fs.readFileSync(file)});
 }
 for(const token of ['',fixture.viewerToken]){
  const r=await fixture.request(endpoint,'GET',null,token);
  assert.equal(r.body?.evidence,undefined);assert.notEqual(r.body?.ok,true);
 }
 for(const checkedAt of [deadline-1,deadline,deadline+1]){
  fs.writeFileSync(clockFile,String(checkedAt));
  const r=await fixture.request(endpoint);
  assert.equal(r.status,200);assert.equal(r.body.ok,true,r.body.error);
  assert.match(r.headers['cache-control'],/no-store/);
  for(const [key,{snapshot,expiresAt,file,original}] of snapshots){
   const e=r.body.evidence[key],row=e.orderRows[0],expired=checkedAt>=expiresAt;
   assert.equal(e.fingerprint,snapshot.fingerprint);assert.equal(e.checkedAt,checkedAt);
   assert.equal(row.limitPrice,10.10);assert.equal(row.status,'partial');
   assert.deepEqual(row.term,{orderId:'intent',status:'partial',checkedAt,expired});
   const recon=await post(key,'reconcile');
   assert.equal(recon.positionReadout.snapshotFingerprint,snapshot.fingerprint);
   assert.deepEqual(recon.positionReadout.orderTerms.intent,row.term);
   assert.equal(recon.reservedCash===0,expired);
   assert.deepEqual(fs.readFileSync(file),original);
  }
 }
});
