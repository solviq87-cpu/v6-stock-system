'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');

// Exercise the authenticated order route with a disposable clock and two
// independent paper accounts. Never import a private ledger or live quote.
test('C10 STR06 imported and simulated fills keep source, session, T+1, capacity and fees across restart',
 {timeout:45000},async t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-paper-receipt-'));
 const accounts=path.join(tmp,'accounts'),clockFile=path.join(tmp,'clock'),symbol='600000';
 const route='/api/research/order-account',file=id=>path.join(accounts,id+'.json');
 const open=()=>createFixture({count:1,clockFile,extraGuard:'process.env.V6_ORDER_ACCOUNTS_DIR='+JSON.stringify(accounts)+';'});
 const instant=(day,time='10:00:00')=>Date.parse(day+'T'+time+'+08:00');
 let day='2026-11-16',now=instant(day),fixture;
 fs.writeFileSync(clockFile,String(now));
 t.after(async()=>{await fixture?.close();fs.rmSync(tmp,{recursive:true,force:true});});
 fixture=await open();
 const request=(id,action,data={})=>fixture.request(route,'POST',{accountId:id,action,...data},fixture.token);
 const ok=async(id,action,data)=>{
  const response=await request(id,action,data);
  assert.equal(response.status,200,response.body.error);assert.equal(response.body.brokerConnected,false);
  assert.equal(response.body.paperOnly,true);return response.body.result;
 };
 const refused=async(action,data,pattern)=>{
  const before=fs.readFileSync(file('receipt')),response=await request('receipt',action,data);
  assert.equal(response.status,400);assert.match(response.body.error,pattern);
  assert.deepEqual(fs.readFileSync(file('receipt')),before);
 };
 const order=side=>({order:{orderId:side,side,symbol,tradeDate:day,quantity:100,limitPrice:10}});
 const fill=(side,source,quality={},patch={})=>({orderId:side,eventId:'event-'+side,
  quote:{symbol,tradeDate:day,price:10,preClose:10,upperLimit:11,lowerLimit:9,volume:10000,volumeUnit:'shares',
   tradable:true,suspended:false,source,timestamp:now-180000,sourceReceipt:{quality},...patch}});
 for(const id of ['receipt','independent'])await ok(id,'initialize',{initialCash:2005});
 const other=fs.readFileSync(file('independent'));
 await ok('receipt','submit',order('buy'));
 for(const source of ['imported','simulated']){
  for(const denial of [{atUpperLimit:true},{price:10.01},{volume:9999},{status:'rejected'},
   {sourceObservedAt:now+1},{adjust:'hfq'},{pending:true},{tradeStatus:'halted'}]){
   await refused('fill',fill('buy',source,denial),/冲突|限制/);
  }
  await refused('fill',fill('buy',source,{},{volume:9999}),/参与|流动性|成交量|容量/);
 }
 const matching={volume:100,volumeUnit:'lots',sharesPerLot:100,preClose:'10.00',price:10,canNotify:false};
 const buy=fill('buy','imported',matching);
 const posted=await ok('receipt','fill',buy);
 assert.equal(posted.account.cash,1000);assert.equal(posted.account.events[0].fee,5);
 await refused('submit',order('sell'),/T\+1/);
 const saved=fs.readFileSync(file('receipt'));
 await fixture.close();fixture=null;
 day='2026-11-17';now=instant(day,'13:00:00');fs.writeFileSync(clockFile,String(now));
 fixture=await open();
 assert.equal((await ok('receipt','fill',buy)).fingerprint,posted.fingerprint);
 assert.deepEqual(fs.readFileSync(file('receipt')),saved);
 await ok('receipt','submit',order('sell'));
 await refused('fill',fill('sell','simulated',matching,{timestamp:now-1}),/连续竞价/);
 const sell=fill('sell','simulated',matching,{timestamp:now});
 const result=await ok('receipt','fill',sell);
 assert.equal(result.account.cash,1994.5);
 assert.deepEqual(result.account.events.map(e=>[e.tradeDate,e.fee,e.fillEvidence.mode]),
  [['2026-11-16',5,'imported'],['2026-11-17',5.5,'simulated']]);
 assert.equal((await ok('receipt','reconcile')).internallyConsistent,true);
 assert.deepEqual(fs.readFileSync(file('independent')),other);
});
