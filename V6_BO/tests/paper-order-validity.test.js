'use strict';
// Real owner-gated order route, isolated account and controlled Shanghai clock.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createPaperApplicationService}=require('../src/core/paper-application-service');

test('C10 SYS29 invalid explicit time in force cannot become an overnight reservation',{timeout:45000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paper-validity-'));
 const accounts=path.join(dir,'accounts'),clockFile=path.join(dir,'clock');
 const today='2026-11-05',next='2026-11-06',at=d=>Date.parse(d+'T10:00:00+08:00');
 fs.writeFileSync(clockFile,String(at(today)));
 const previous=process.env.V6_ORDER_ACCOUNTS_DIR;
 let f;
 t.after(async()=>{await f?.close();fs.rmSync(dir,{recursive:true,force:true});});
 try{
  process.env.V6_ORDER_ACCOUNTS_DIR=accounts;
  f=await createFixture({count:1,clockFile});
 }finally{
  if(previous===undefined)delete process.env.V6_ORDER_ACCOUNTS_DIR;
  else process.env.V6_ORDER_ACCOUNTS_DIR=previous;
 }
 const invalid=[];
 for(const [i,timeInForce] of [['DAY'],{value:'DAY'},null,42,'DAY ','DAY','GTC',undefined].entries()){
  const accountId='term'+i,file=path.join(accounts,accountId+'.json');
  const request=(action,payload)=>f.request('/api/research/order-account','POST',{accountId,action,...payload},f.token);
  assert.equal((await request('initialize',{initialCash:2005})).status,200);
  const order={orderId:'buy',symbol:'600000',side:'buy',tradeDate:today,quantity:100,limitPrice:10,timeInForce};
  const before=fs.readFileSync(file),response=await request('submit',{order});
  const reopened=createPaperApplicationService({file,clock:()=>at(next),calendar:{isOpen:d=>[today,next].includes(d)}});
  const reserved=reopened.reconcile().reservedCash,unchanged=before.equals(fs.readFileSync(file));
  const record={timeInForce,http:response.status,reserved,unchanged};t.diagnostic(JSON.stringify(record));
  if(['DAY','GTC',undefined].includes(timeInForce)){
   assert.equal(response.status,200);assert.equal(reserved,timeInForce==='DAY'?0:1005);
   assert.equal(reopened.submit(order).revision,response.body.result.revision);
  }else if(response.status!==400||reserved!==0||!unchanged)invalid.push(record);
 }
 assert.deepEqual(invalid,[]);
});
