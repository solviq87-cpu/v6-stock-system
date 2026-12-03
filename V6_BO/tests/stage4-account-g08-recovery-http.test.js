'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');

// Drive the unchanged complete server, with only disposable accounts and its
// original test clock. The existing fixture denies all external network sends.
async function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-g08-http-'));
 const accounts=path.join(root,'accounts'),file=path.join(accounts,'g08_recovery.json'),clockFile=path.join(root,'clock');
 fs.writeFileSync(clockFile,String(Date.parse('2026-11-16T10:00:00+08:00')));
 let fixture;
 const start=async()=>{
  const previous=process.env.V6_ORDER_ACCOUNTS_DIR;
  try{process.env.V6_ORDER_ACCOUNTS_DIR=accounts;return await createFixture({count:1,clockFile});}
  finally{if(previous===undefined)delete process.env.V6_ORDER_ACCOUNTS_DIR;else process.env.V6_ORDER_ACCOUNTS_DIR=previous;}
 };
 t.after(async()=>{try{if(fixture)await fixture.close();}finally{fs.rmSync(root,{recursive:true,force:true});}});
 fixture=await start();
 const now=()=>Number(fs.readFileSync(clockFile,'utf8'));
 const day=()=>new Date(now()+8*3600000).toISOString().slice(0,10);
 const request=(action,extra={},token=fixture.token)=>fixture.request('/api/research/order-account','POST',{accountId:'g08_recovery',action,...extra},token);
 const call=async(action,extra={})=>{
  const r=await request(action,extra);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.ok,true,JSON.stringify(r.body));
  assert.equal(r.body.paperOnly,true);assert.equal(r.body.verifiedLive,false);assert.equal(r.body.brokerConnected,false);return r.body.result;
 };
 const unchanged=async(action,extra,pattern)=>{
  const before=fs.readFileSync(file),r=await request(action,extra);assert.equal(r.body.ok,false,JSON.stringify(r.body));
  if(pattern)assert.match(r.body.error,pattern);assert.deepEqual(fs.readFileSync(file),before);
 };
 const quote=(price,volume,extra={})=>({symbol:'600000',tradeDate:day(),timestamp:now(),source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume,price,lowerLimit:8,upperLimit:13,...extra});
 const advance=async(date)=>{
  fs.writeFileSync(clockFile,String(Date.parse(date+'T10:00:00+08:00')));
  const r=await fixture.request('/api/lock/unlock','POST',{role:'edit',password:fixture.password,fp:'studio-fixture-admin',name:'fixture-admin'},'');
  assert.equal(r.body?.ok,true,JSON.stringify(r.body));fixture.token=r.body.token;
 };
 const restart=async()=>{
  const before=fs.readFileSync(file),old=fixture;await old.close();fixture=null;
  assert.equal(fs.existsSync(old.tmp),false,'the first complete server fixture has been stopped and removed');
  await assert.rejects(old.request('/api/lock/status'),'the old HTTP listener is no longer running');
  fixture=await start();assert.notEqual(fixture.tmp,old.tmp);assert.deepEqual(fs.readFileSync(file),before,'restart must not rewrite the authority snapshot');
 };
 const privateOnly=async()=>{
  const before=fs.readFileSync(file);
  for(const token of ['',fixture.viewerToken])assert.notEqual((await request('read',{},token)).body?.ok,true);
  assert.deepEqual(fs.readFileSync(file),before);
 };
 await call('initialize',{initialCash:100000});
 return {file,now,day,request,call,unchanged,quote,advance,restart,privateOnly};
}

test('G08 original HTTP restart retains partial fills, dated fee versions and only settled cash/share rights',{timeout:90000},async t=>{
 const f=await setup(t),v1={version:'g08-v1',effectiveFrom:'2026-01-01',feeBps:3,minFee:5,sellTaxBps:5,commissionScope:'order-day'};
 await f.call('configure',{configuration:{expectedRevision:1,feeSchedules:[v1]}});
 await f.call('submit',{order:{orderId:'g08-buy',symbol:'600000',side:'buy',quantity:400,limitPrice:11,tradeDate:f.day()}});
 const firstQuote=f.quote(10,10000);
 let book=await f.call('fill',{orderId:'g08-buy',eventId:'g08-fill-1',quote:firstQuote});
 assert.equal(book.account.cash,98995);assert.equal(book.orders['g08-buy'].state.status,'partial');
 const firstEvent=JSON.stringify(book.account.events[0]),firstOrderEvent=JSON.stringify(book.orders['g08-buy'].events[0]);
 const pending={eventId:'g08-cash',actionId:'g08-action',sourceRecordId:'g08-announcement-row',symbol:'600000',kind:'cash-dividend',source:'imported',provider:'isolated-not-certified',effectiveDate:'2026-11-18',publishedAt:'2026-11-16T09:00:00+08:00',expectedQuantity:100,expectedCostBasis:1005,cashDelta:10,shareDelta:0,basisDelta:0};
 await f.unchanged('settle',{settlement:pending,expectedRevision:book.revision},/当前日期/);
 assert.equal((await f.call('read')).corporateEvents,undefined,'an unreceived right is not a posted cash or stock balance');
 assert.equal((await f.call('reconcile')).positionReadout.positions[0].sellableQuantity,0);
 await f.privateOnly();await f.restart();
 const restartedBytes=fs.readFileSync(f.file);book=await f.call('read');
 assert.equal(book.account.cash,98995);assert.equal(book.orders['g08-buy'].state.remainingQuantity,300);
 await f.call('fill',{orderId:'g08-buy',eventId:'g08-fill-1',quote:firstQuote});assert.deepEqual(fs.readFileSync(f.file),restartedBytes);
 await f.unchanged('fill',{orderId:'g08-buy',eventId:'g08-fill-1',quote:{...firstQuote,price:10.01}},/冲突/);
 await f.advance('2026-11-17');
 assert.equal((await f.call('reconcile')).reservedCash,3305,'yesterday\'s commission credit is not reused for today\'s pending remainder');
 await f.unchanged('fill',{orderId:'g08-buy',eventId:'g08-suspended',quote:f.quote(11,20000,{suspended:true})},/限制/);
 const v2={...v1,version:'g08-v2',effectiveFrom:'2026-11-17',knownAt:'2026-11-16T16:00:00+08:00',minFee:3};
 book=await f.call('configure',{configuration:{expectedRevision:book.revision,feeSchedules:[v1,v2]}});
 assert.equal(JSON.stringify(book.account.events[0]),firstEvent);assert.equal(JSON.stringify(book.orders['g08-buy'].events[0]),firstOrderEvent);
 await f.unchanged('configure',{configuration:{expectedRevision:book.revision,feeSchedules:[{...v1,minFee:4},v2]}},/不同内容/);
 const secondQuote=f.quote(11,20000);
 book=await f.call('fill',{orderId:'g08-buy',eventId:'g08-fill-2',quote:secondQuote});
 assert.equal(book.account.cash,96792);assert.equal(book.orders['g08-buy'].state.remainingQuantity,100);
 assert.deepEqual(book.account.events.map(e=>[e.quantity,e.fee,e.feeEvidence.version]),[[100,5,'g08-v1'],[200,3,'g08-v2']]);
 await f.restart();const secondBytes=fs.readFileSync(f.file);
 book=await f.call('fill',{orderId:'g08-buy',eventId:'g08-fill-2',quote:secondQuote});assert.deepEqual(fs.readFileSync(f.file),secondBytes);
 book=await f.call('fill',{orderId:'g08-buy',eventId:'g08-fill-3',quote:f.quote(10,30000)});
 assert.equal(book.orders['g08-buy'].state.status,'filled');assert.equal(book.account.cash,95792);
 assert.deepEqual(book.account.events.map(e=>[e.quantity,e.fee,e.feeEvidence.version]),[[100,5,'g08-v1'],[200,3,'g08-v2'],[100,0,'g08-v2']]);
 assert.equal(JSON.stringify(book.account.events[0]),firstEvent);assert.equal(JSON.stringify(book.orders['g08-buy'].events[0]),firstOrderEvent);
 await f.advance('2026-11-18');
 const cash={...pending,expectedQuantity:400,expectedCostBasis:4208};
 book=await f.call('settle',{settlement:cash,expectedRevision:book.revision});assert.equal(book.account.cash,95802);
 const shares={...cash,eventId:'g08-shares',kind:'share-distribution',cashDelta:0,shareDelta:20};
 book=await f.call('settle',{settlement:shares,expectedRevision:book.revision});
 assert.equal(book.account.cash,95802);assert.equal(book.account.positions['600000'].quantity,420);
 assert.equal(book.corporateEvents.length,2);assert.equal(book.corporateEvents.every(e=>e.verifiedExternal===false),true);
 assert.deepEqual(book.corporateEvents.map(e=>[e.kind,e.sourceRecordId]),[['cash-dividend','g08-announcement-row'],['share-distribution','g08-announcement-row']]);
 await f.restart();const settled=fs.readFileSync(f.file);
 await f.call('settle',{settlement:cash,expectedRevision:1});await f.call('settle',{settlement:shares,expectedRevision:1});assert.deepEqual(fs.readFileSync(f.file),settled);
 await f.unchanged('settle',{settlement:{...cash,cashDelta:11},expectedRevision:book.revision},/冲突/);
 const report=await f.call('reconcile');assert.equal(report.internallyConsistent,true);assert.equal(report.quantityFlowVerified,true);assert.equal(report.completeExternalReconciliation,false);
 const position=report.positionReadout.positions[0];assert.equal(position.sellableQuantity,420);assert.equal(position.remainingCost,4208);
 const buyCents=book.account.events.reduce((n,e)=>n+Math.round(e.gross*100)+Math.round(e.fee*100),0);
 assert.equal(buyCents,420800);assert.equal(book.account.cash*100,10000000-buyCents+1000);
 await f.privateOnly();
});
