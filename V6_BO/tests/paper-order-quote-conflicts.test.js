'use strict';
// Authenticated, isolated research account. No live feed, broker or notification.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createPaperApplicationService}=require('../src/core/paper-application-service');

test('C10 SYS29 MD21 original fill route preserves cash on conflicting status and share counts', {timeout:45000},async t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'paper-quote-check-'));
 const day='2026-11-16',at=Date.parse(day+'T10:00:00+08:00');
 const clockFile=path.join(tmp,'clock'), accounts=path.join(tmp,'accounts');
 fs.writeFileSync(clockFile,String(at));
 const previous=process.env.V6_ORDER_ACCOUNTS_DIR;
 let f;
 t.after(async()=>{await f?.close();fs.rmSync(tmp,{force:true,recursive:true});});
 try{
  process.env.V6_ORDER_ACCOUNTS_DIR=accounts;
  f=await createFixture({count:1,clockFile});
 }finally{
  if(previous===undefined)delete process.env.V6_ORDER_ACCOUNTS_DIR;
  else process.env.V6_ORDER_ACCOUNTS_DIR=previous;
 }
 const variants=[
  {halt:true},{quoteConflict:true},{quoteMissingReason:'conflicting-quote-evidence'},
  {volumeUnitConflict:true},{volumeShares:20},{isStale:true},{quoteStatus:'delayed'},
  {isDelayed:true},{status:'suspended'},{feedStatus:'withdrawn'},
  {state:'withdrawn'},{state:'suspended'},{feedStatus:'suspended'},{status:'delayed'},{quoteMissingReason:'stale'},
  {quoteMissingReason:'withdrawn'},{quoteMissingReason:'suspended'},{sourceAt:at-1},
  {currentQuoteAt:at-1},{currentPrice:11},{feedStatus:'delayed'},
  {quoteConflict:true,quoteTimestamp:at-180000}
 ];
 const results=[];
 for(const [i,patch] of variants.entries()){
  const accountId='reject'+i,file=path.join(accounts,accountId+'.json');
  const request=(action,data={})=>f.request('/api/research/order-account','POST',{accountId,action,...data},f.token);
  const order={orderId:'buy',symbol:'600000',tradeDate:day,quantity:100,limitPrice:10,side:'buy'};
  const fill=quote=>request('fill',{orderId:order.orderId,eventId:'first',quote});
  const quote={symbol:order.symbol,tradeDate:day,timestamp:at-180000,source:i%2?'simulated':'imported',
    suspended:false,tradable:true,volumeUnit:'shares',volume:10000,price:10,lowerLimit:9,upperLimit:11};
  assert.equal((await request('initialize',{initialCash:2005})).status,200);
  assert.equal((await request('submit',{order})).status,200);
  const before=fs.readFileSync(file),bad=await fill({...quote,...patch});
  const read=await request('read'),book=read.body.result;
  const unchanged=before.equals(fs.readFileSync(file));
  const result={patch,http:bad.status,error:bad.body.error,cash:book.account.cash,events:book.account.events.length,unchanged};
  t.diagnostic(JSON.stringify(result));results.push(result);
  if(!unchanged)continue;
  // The exact 180-second offline boundary is legal. A timestamp-only source
  // may repeat its matching original clock, and the same event ID stays free.
  const valid={...quote,quoteTimestamp:quote.timestamp,volumeShares:quote.volume,halt:false,quoteConflict:false};
  const ok=await fill(valid);
  assert.equal(ok.status,200,ok.body.error);assert.equal(ok.body.brokerConnected,false);
  const saved=fs.readFileSync(file),reopened=createPaperApplicationService({file,clock:()=>at+1,calendar:{isOpen:d=>d===day}});
  const replay=reopened.fill('buy','first',valid);
  assert.equal(replay.account.cash,1000);assert.equal(replay.account.events.length,1);
  assert.deepEqual(fs.readFileSync(file),saved);
 }
 assert.deepEqual(results.filter(r=>r.http!==400||r.cash!==2005||r.events!==0||!r.unchanged),[]);
});
