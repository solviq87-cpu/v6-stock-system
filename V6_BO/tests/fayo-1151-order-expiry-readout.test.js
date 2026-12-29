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

test('ACT15 original A/B limit declarations still bind partial fills when the later quote omits its basis',{timeout:45000},async t=>{
 const dir=directory(t),clockFile=path.join(dir,'now');
 fs.writeFileSync(clockFile,String(at(day)));
 const f=await createFixture({count:1,clockFile});
 t.after(()=>f.close());
 const route='/api/research/order-account';
 for(const [side,date,aliases,limitPrice] of [
  ['buy',day,['priceBasis','adjustment'],10.10],['sell',next,['adjust','priceAdjustment'],10.15]]){
  if(side==='sell'){
   fs.writeFileSync(clockFile,String(at(next)));
   const login=await f.relogin('studio-fixture-admin','fixture-admin');
   assert.equal(login.status,200);f.token=login.body.token;
  }
  for(const [i,accountId] of ['pool','pre'].entries()){
   const post=(action,body)=>f.request(route,'POST',{action,accountId,...body},f.token);
   const ok=async(action,body)=>{
    const r=await post(action,body);
    assert.equal(r.status,200,r.body?.error);assert.equal(r.body.accountId,accountId);
    assert.equal(r.body.paperOnly,true);assert.equal(r.body.brokerConnected,false);
    return r.body.result;
   };
   const file=path.join(f.tmp,'data/order-accounts',accountId+'.json'),orderId=side+'-limit';
   const intent={orderId,symbol,side,limitPrice,tradeDate:date,quantity:300,timeInForce:'DAY',[aliases[i]]:'unadjusted'};
   await ok('submit',{order:intent});
   const q=quote(date,at(date),limitPrice,10000);delete q.priceBasis;
   const first={orderId,eventId:side+'-part',quote:q};
   const partial=await ok('fill',first),original=fs.readFileSync(file);
   assert.equal(partial.orders[orderId].state.remainingQuantity,200);
   assert.deepEqual(partial.orders[orderId].order,intent);
   for(const [field,value] of [['price',side==='buy'?10.001:10.201],['lowerLimit',9.001],['upperLimit',11.001]]){
    const r=await post('fill',{orderId,eventId:side+'-'+field,quote:{...q,volume:30000,[field]:value}});
    assert.equal(r.status,400,accountId+' '+side+' '+field);
    assert.match(r.body.error,/整数分/);
    assert.deepEqual(fs.readFileSync(file),original);
   }
   assert.equal((await ok('fill',first)).revision,partial.revision);
   assert.deepEqual(fs.readFileSync(file),original);
   const final=await ok('fill',{orderId,eventId:side+'-rest',quote:{...q,volume:30000}});
   assert.equal(final.orders[orderId].state.status,'filled');
   assert.equal(final.account.events.at(-1).price,limitPrice);
   assert.equal(final.account.events.at(-1).fillEvidence.verifiedLive,false);
  }
 }
});

test('ACT15 an explicit ETF order keeps its mill tick when the quote omits its basis',t=>{
 const file=path.join(directory(t),'etf.json'),symbol='510300';
 const app=createPaperApplicationService({file,clock:()=>at(day),calendar:{isOpen:d=>d===day}});
 app.initialize(100000);
 app.submit({...order,symbol,quantity:100,limitPrice:1.002});
 const q={...quote(day,at(day),1.001,10000),symbol,lowerLimit:.901,upperLimit:1.101};delete q.priceBasis;
 const filled=app.fill('intent','etf',q);
 assert.equal(filled.account.events[0].price,1.001);
 assert.equal(filled.account.events[0].fillEvidence.verifiedLive,false);
});

test('ACT15 a rejected GTC fill keeps the verified request day, original input hash and specific denial after restart',t=>{
 const file=path.join(directory(t),'audit.json'),now=at(next);
 const open=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>[day,next].includes(d)}});
 const app=open();app.initialize(100000);app.submit({...order,timeInForce:'GTC'});
 const before=fs.readFileSync(file);
 const q=quote(next,now,10.11,10000);
 assert.throws(()=>app.fill('intent','too-high',q),/委托保护/);
 assert.throws(()=>app.fill('intent','stale',quote(next,now-180001,10,10000)),/行情过期/);
 const invalid=quote(next,now,10.001,10000);delete invalid.priceBasis;
 assert.throws(()=>app.fill('intent','subcent',invalid),/整数分/);
 const audit=open().audit(),r=open().rejectionsForDay(next);
 assert.ok(audit.verified);assert.equal(r.head,audit.head);
 assert.equal(r.count,3);assert.equal(r.undated,0);
 assert.equal(open().rejectionsForDay(day).count,0);
 assert.deepEqual(r.rows.map(row=>row.reasonCodes),[['PAPER_BUY_ABOVE_LIMIT'],['PAPER_QUOTE_EXPIRED'],['PAPER_INVALID_PRICE_TICK']]);
 assert.ok(r.rows.every(row=>row.orderId==='intent'&&row.symbol===symbol&&row.tradeDate===next));
 const hash=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
 assert.equal(audit.events[0].inputFingerprint,hash({orderId:'intent',eventId:'too-high',quote:q}));
 assert.equal(audit.events[0].request.quoteFingerprint,hash(q));
 assert.deepEqual(fs.readFileSync(file),before);
});

test('ACT15 uncertain security or day cannot be guessed from a stored order, quote alias or audit write clock',t=>{
 const file=path.join(directory(t),'unbound.json'),now=at(day);
 const app=createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>[day,next].includes(d)}});
 app.initialize(100000);app.submit(order);
 const q=quote(day,now,10.11,10000);
 const legacy=require('../src/core/rejection-audit').createRejectionAudit(file+'.audit.json');
 legacy.append({at:now,action:'fill',input:{orderId:'intent',eventId:'historic',quote:q},reasonCodes:['BUSINESS_REJECTED']});
 const historical=legacy.read().events[0];
 const before=fs.readFileSync(file);
 const cases=[{tradeDate:next},{quoteAt:now-1},{code:'000001'},{symbol:'000001'},{tradeDate:undefined},
  {sourceReceipt:{sourceTradeDate:next}},{feed:{quality:{timestamp:now-10}}},{timestamp:now+1}];
 for(const [i,patch] of cases.entries())
  assert.throws(()=>app.fill('intent','bad-'+i,{...q,...patch}));
 assert.throws(()=>app.fill('missing','no-order',q),/订单不存在/);
 const audit=app.audit(),dayReport=app.rejectionsForDay(day);
 assert.equal(audit.verified,true);assert.deepEqual(audit.events[0],historical);
 assert.equal(dayReport.total,cases.length+2);assert.equal(dayReport.undated,dayReport.total);
 assert.equal(dayReport.count,0);assert.equal(app.rejectionsForDay(next).count,0);
 assert.ok(audit.events.every(event=>event.request.symbol===null&&event.request.tradeDate===null));
 assert.deepEqual(fs.readFileSync(file),before);
});
