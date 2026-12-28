'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {reducePaperOrderEvents}=require('../src/core/paper-order-state-machine');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function setup(t,id){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-account-http-')),clockFile=path.join(root,'clock'),accounts=path.join(root,'accounts');
 fs.writeFileSync(clockFile,String(Date.parse('2026-11-16T10:00:00+08:00')));
 const previous=process.env.V6_ORDER_ACCOUNTS_DIR;let fixture;
 try{process.env.V6_ORDER_ACCOUNTS_DIR=accounts;fixture=await createFixture({count:1,clockFile});}
 finally{if(previous===undefined)delete process.env.V6_ORDER_ACCOUNTS_DIR;else process.env.V6_ORDER_ACCOUNTS_DIR=previous;}
 t.after(async()=>{await fixture.close();fs.rmSync(root,{recursive:true,force:true});});
 const file=path.join(accounts,id+'.json'),now=()=>Number(fs.readFileSync(clockFile,'utf8')),day=()=>new Date(now()+8*3600000).toISOString().slice(0,10);
 const request=(action,extra={},token=fixture.token)=>fixture.request('/api/research/order-account','POST',{accountId:id,action,...extra},token);
 const call=async(action,extra={})=>{const r=await request(action,extra);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.ok,true,JSON.stringify(r.body));assert.equal(r.body.paperOnly,true);assert.equal(r.body.brokerConnected,false);return r.body.result;};
 const unchanged=async(action,extra,pattern)=>{const before=fs.readFileSync(file),r=await request(action,extra);assert.equal(r.body.ok,false);if(pattern)assert.match(r.body.error,pattern);assert.deepEqual(fs.readFileSync(file),before,'rejected '+action+' cannot change the authority snapshot');};
 const order=(orderId,side,quantity,limitPrice=side==='buy'?11:9)=>({orderId,symbol:'600000',side,quantity,limitPrice,tradeDate:day()});
 const quote=(price,volume,extra={})=>({symbol:'600000',tradeDate:day(),timestamp:now(),source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume,price,lowerLimit:8,upperLimit:13,...extra});
 const advance=async(date,time='10:00:00')=>{
  fs.writeFileSync(clockFile,String(Date.parse(date+'T'+time+'+08:00')));
  // A cross-day clock correctly expires the existing editor session. Renew
  // through the original password route rather than extending/bypassing auth.
  const login=await fixture.relogin('studio-fixture-admin','fixture-admin');
  assert.equal(login.body?.ok,true,JSON.stringify(login.body));fixture.token=login.body.token;
 };
 await call('initialize',{initialCash:100000});
 return {...fixture,file,clockFile,now,day,request,call,unchanged,order,quote,advance};
}
test('G01/G02 actual HTTP order-to-ledger consumer preserves partial-fill evidence and exact weighted price across legacy reads',{timeout:45000},async t=>{
 const f=await setup(t,'stage4_average'),order=f.order('weighted','buy',1400);await f.call('submit',{order});
 let book,filled=0,lastQuote;
 for(let i=0;i<12;i++){
  const quantity=i===1?200:100;filled+=quantity;lastQuote=f.quote(i===0?10:i===1?10.01:10.02,filled*100);
  book=await f.call('fill',{orderId:order.orderId,eventId:'weighted-'+i,quote:lastQuote});
 }
 assert.equal(book.orders.weighted.state.status,'partial');assert.equal(book.orders.weighted.state.remainingQuantity,100);
 assert.equal(book.orders.weighted.state.averageFillPrice,10.0169);assert.equal(book.orders.weighted.state.averagePriceVersion,2);
 assert.equal(book.account.cash,86918);assert.equal(book.account.positions['600000'].lots.reduce((n,l)=>n+Math.round(l.cost*100),0),1308200);
 const before=fs.readFileSync(f.file);await f.call('fill',{orderId:order.orderId,eventId:'weighted-11',quote:lastQuote});assert.deepEqual(fs.readFileSync(f.file),before);
 await f.unchanged('fill',{orderId:order.orderId,eventId:'weighted-11',quote:{...lastQuote,price:10.03}},/冲突/);
 // Convert only this disposable test snapshot into a historically serialized
 // V1 state. Original trade/cash/lot bytes remain unchanged by the reader.
 const legacy=JSON.parse(before);legacy.orders.weighted.state=reducePaperOrderEvents(order,legacy.orders.weighted.events,{averagePriceVersion:1});delete legacy.fingerprint;legacy.fingerprint=hash(legacy);fs.writeFileSync(f.file,JSON.stringify(legacy)+'\n');
 const oldBytes=fs.readFileSync(f.file),read=await f.call('read');assert.equal(read.orders.weighted.state.averageFillPrice,10.017);assert.deepEqual(fs.readFileSync(f.file),oldBytes);
 book=await f.call('fill',{orderId:order.orderId,eventId:'weighted-12',quote:f.quote(10.02,140000)});
 assert.equal(book.orders.weighted.state.status,'filled');assert.equal(book.orders.weighted.state.averageFillPrice,10.0171);
 assert.equal(book.account.cash,85911);assert.equal(book.account.events.length,13);
 assert.equal((await f.call('reconcile')).internallyConsistent,true);
});
test('B01/B08 original HTTP reconciliation carries dated public-rule references without private/account writes or rule approval',{timeout:45000},async t=>{
 const f=await setup(t,'stage4_rule_reference');await f.advance('2026-12-03','20:00:00');
 const before=fs.readFileSync(f.file),book=await f.call('read'),report=await f.call('reconcile'),rules=report.ruleExplanation;
 assert.equal(rules.asOf,f.day());assert.equal(rules.checkedAt,f.now());assert.equal(rules.scope,'exchange-rule-shadow-reference');
 assert.equal(rules.canTrade,false);assert.equal(rules.ruleApprovalGranted,false);assert.equal(rules.originalExecutionGatesUnchanged,true);
 assert.equal(rules.availability.priceCage,'input-not-certified');assert.equal(rules.availability.listingStage,'input-not-certified');
 const official=require('../../docs/validation/fayo-stage4-20261203/rules-2026.json').officialSources;
 for(const item of rules.evidence){const source=official.find(row=>row.url===item.sourceUrl);assert.ok(source,item.sourceUrl);assert.equal(item.sourceSha256,source.sha256);assert.equal(item.status,'bounded-official-text-inspected');}
 assert.equal(report.accountRevision,book.revision);assert.deepEqual(fs.readFileSync(f.file),before);
 for(const token of ['',f.viewerToken])assert.notEqual((await f.request('reconcile',{},token)).body?.ok,true);
 assert.deepEqual(fs.readFileSync(f.file),before);
});
test('B07/G01/G02/G03/G04/G08 actual HTTP multiday partial fills conserve fees, FIFO basis, reservations, rights and odd-lot exits',{timeout:45000},async t=>{
 const f=await setup(t,'stage4_multiday');
 const schedules=[{version:'stage4-fees-v1',effectiveFrom:'2026-01-01',feeBps:3,minFee:5,sellTaxBps:5,transferBps:1,commissionScope:'order-day'},
  {version:'stage4-fees-v2',effectiveFrom:'2026-11-18',knownAt:'2026-11-17T16:00:00+08:00',feeBps:3,minFee:5,sellTaxBps:2,transferBps:1,commissionScope:'order-day'}];
 await f.call('configure',{configuration:{expectedRevision:1,feeSchedules:schedules}});
 await f.call('submit',{order:f.order('buy-a','buy',300)});
 let book=await f.call('fill',{orderId:'buy-a',eventId:'buy-a1',quote:f.quote(10,10000)});
 assert.equal(book.orders['buy-a'].state.remainingQuantity,200);assert.equal(book.account.events.at(-1).fee,5.1);
 const afterFirst=fs.readFileSync(f.file);for(const token of ['',f.viewerToken])assert.notEqual((await f.request('read',{},token)).body?.ok,true);assert.deepEqual(fs.readFileSync(f.file),afterFirst);
 for(const q of [f.quote(10,30000,{suspended:true}),f.quote(13,30000),f.quote(10,30000,{volumeUnit:'lots'}),f.quote(10,30000,{timestamp:f.now()-180001}),f.quote(10,30000,{symbol:'600001'})])await f.unchanged('fill',{orderId:'buy-a',eventId:'invalid-fill',quote:q});
 book=await f.call('fill',{orderId:'buy-a',eventId:'buy-a2',quote:f.quote(10.5,30000)});
 assert.equal(book.account.cash,96894.69);assert.deepEqual(book.account.events.map(e=>e.fee),[5.1,.21]);
 await f.unchanged('submit',{order:f.order('same-day-sell','sell',100)},/T\+1/);
 await f.advance('2026-11-17');
 const readBytes=fs.readFileSync(f.file),readout=(await f.call('reconcile')).positionReadout;
 assert.equal(readout.positions[0].recordedSellableQuantity,0);assert.equal(readout.positions[0].sellableQuantity,300);assert.equal(readout.positions[0].remainingCost,3105.31);assert.deepEqual(fs.readFileSync(f.file),readBytes);
 await f.call('submit',{order:f.order('buy-b','buy',200,12)});
 book=await f.call('fill',{orderId:'buy-b',eventId:'buy-b1',quote:f.quote(11,20000)});
 assert.equal(book.account.cash,94689.47);
 await f.unchanged('submit',{order:f.order('too-many','sell',400)},/可卖数量不足/);
 await f.call('submit',{order:f.order('sell-a','sell',300)});
 await f.unchanged('submit',{order:f.order('reserved-too-many','sell',100)},/可卖数量不足/);
 assert.equal((await f.call('reconcile')).positionReadout.positions[0].availableQuantity,0);
 book=await f.call('fill',{orderId:'sell-a',eventId:'sell-a1',quote:f.quote(12,30000)});
 assert.equal(book.orders['sell-a'].state.remainingQuantity,200);assert.equal(book.account.events.at(-1).costBasis,1005.1);assert.equal(book.account.events.at(-1).realizedPnl,189.18);
 await f.call('cancel',{orderId:'sell-a',eventId:'sell-a-cancel'});
 await f.unchanged('fill',{orderId:'sell-a',eventId:'after-cancel',quote:f.quote(12,50000)},/终态/);
 await f.call('submit',{order:f.order('sell-b','sell',200)});
 book=await f.call('fill',{orderId:'sell-b',eventId:'sell-b1',quote:f.quote(12,50000)});
 assert.equal(book.account.events.at(-1).costBasis,2100.21);assert.equal(book.account.cash,98277.31);assert.equal(book.account.positions['600000'].lots[0].cost,2205.22);
 // Independent process reopens the real original service file; no mocked
 // ledger or reconstructed substitute is used for the recovery read.
 const worker=spawnSync(process.execPath,['-e',`const s=require(process.argv[1]).createPaperApplicationService({file:process.argv[2],readOnly:true,clock:()=>Number(process.argv[3])});const b=s.read();process.stdout.write(JSON.stringify({revision:b.revision,fingerprint:b.fingerprint,cash:b.account.cash,quantity:b.account.positions['600000'].quantity}));`,require.resolve('../src/core/paper-application-service'),f.file,String(f.now())],{encoding:'utf8'});
 assert.equal(worker.status,0,worker.stderr);assert.deepEqual(JSON.parse(worker.stdout),{revision:book.revision,fingerprint:book.fingerprint,cash:98277.31,quantity:200});
 await f.advance('2026-11-18');
 const settlement={eventId:'rights-effective',actionId:'stage4-rights',symbol:'600000',kind:'rights-subscription',source:'imported',provider:'isolated-test-not-official',sourceRecordId:'rights-record',effectiveDate:f.day(),publishedAt:'2026-11-17T16:00:00+08:00',expectedQuantity:200,expectedCostBasis:2205.22,cashDelta:-40,shareDelta:5,basisDelta:40};
 book=await f.call('settle',{settlement,expectedRevision:book.revision});assert.equal(book.account.cash,98237.31);
 const settled=fs.readFileSync(f.file);await f.call('settle',{settlement,expectedRevision:1});assert.deepEqual(fs.readFileSync(f.file),settled);
 await f.unchanged('settle',{settlement:{...settlement,cashDelta:-41,basisDelta:41},expectedRevision:book.revision},/冲突/);
 const projection=(await f.call('reconcile')).positionReadout.positions[0];assert.equal(projection.remainingCost,2245.22);assert.equal(projection.availableQuantity,205);
 await f.unchanged('submit',{order:{...f.order('wrong-odd','sell',5),liquidateOddLot:true}},/全部剩余/);
 await f.call('submit',{order:{...f.order('odd-exit','sell',205),liquidateOddLot:true}});
 book=await f.call('fill',{orderId:'odd-exit',eventId:'odd-200',quote:f.quote(12,20000)});
 assert.equal(book.orders['odd-exit'].state.remainingQuantity,5);assert.equal(book.account.positions['600000'].lots[0].cost,40);assert.equal(book.account.events.at(-1).fee,5.72);
 book=await f.call('fill',{orderId:'odd-exit',eventId:'odd-5',quote:f.quote(12,20500)});
 assert.equal(book.orders['odd-exit'].state.status,'filled');assert.equal(book.account.cash,100691.57);assert.equal(book.account.positions['600000'].quantity,0);
 assert.deepEqual(book.account.events.slice(-2).map(e=>[e.quantity,e.costBasis,e.fee,e.feeEvidence.version]),[[200,2205.22,5.72,'stage4-fees-v2'],[5,40,.02,'stage4-fees-v2']]);
 const realizedCents=book.account.events.filter(e=>e.side==='sell').reduce((n,e)=>n+Math.round(e.realizedPnl*100),0);assert.equal(realizedCents,69157);assert.equal(book.account.cash*100,10000000+realizedCents);
 assert.equal((await f.call('reconcile')).internallyConsistent,true);
});

test('RT078 rejected sessions and malformed account actions preserve the exact book and allow editor recovery',async t=>{
 const f=await setup(t,'rt078_recovery');
 const before=fs.readFileSync(f.file),original=await f.call('read');
 for(const token of ['',f.viewerToken]){
  const denied=await f.request('configure',{expectedRevision:original.revision,config:{maxSectorPct:25}},token);
  assert.equal(denied.body.locked,true);assert.notEqual(denied.body.ok,true);
  assert.equal(denied.body.result,undefined);
 }
 await f.unchanged('read',{token:f.viewerToken},/会话/);
 await f.unchanged('unrecognized',{},/未知账户操作/);
 await f.unchanged('risk-evidence-status',{query:{symbol:2045,tradeDate:f.day()}},/证券/);
 assert.deepEqual(await f.call('read'),original);
 assert.deepEqual(fs.readFileSync(f.file),before);
});

test('C27 ambiguous order IDs cannot cancel another pending order or release its cash',{timeout:45000},async t=>{
 const f=await setup(t,'typed_cancel');
 for(const [id,ambiguous] of [['buy-a',['buy-a']],['null',null],['false',false],['undefined',undefined]]){
  await f.call('submit',{order:f.order(id,'buy',100)});
  const before=await f.call('reconcile');
  await f.unchanged('cancel',{orderId:ambiguous,eventId:'cancel-'+id},/订单/);
  assert.equal((await f.call('reconcile')).reservedCash,before.reservedCash);
  const valid={orderId:id,eventId:'cancel-'+id};
  const cancelled=await f.call('cancel',valid);
  assert.equal(cancelled.orders[id].state.status,'canceled');
  assert.equal((await f.call('cancel',valid)).revision,cancelled.revision);
  assert.equal((await f.call('reconcile')).reservedCash,0);
 }
});
