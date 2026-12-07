'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createFixture}=require('./helpers/v6-studio-fixture');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('A11 original authenticated HTTP approval, emergency pause, cancellation and full-history protection keep their authority',{timeout:45000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-a11-http-')),accounts=path.join(root,'accounts'),clockFile=path.join(root,'clock');
 const now=Date.parse('2026-11-16T10:00:00+08:00'),day='2026-11-16';fs.writeFileSync(clockFile,String(now));
 const prior=process.env.V6_ORDER_ACCOUNTS_DIR;let fixture;
 try{process.env.V6_ORDER_ACCOUNTS_DIR=accounts;fixture=await createFixture({count:1,clockFile});}
 finally{if(prior===undefined)delete process.env.V6_ORDER_ACCOUNTS_DIR;else process.env.V6_ORDER_ACCOUNTS_DIR=prior;}
 t.after(async()=>{await fixture.close();fs.rmSync(root,{recursive:true,force:true});});
 const file=path.join(accounts,'a11.json');
 const request=(action,extra={},token=fixture.token)=>fixture.request('/api/research/order-account','POST',{accountId:'a11',action,...extra},token);
 const call=async(action,extra={})=>{const r=await request(action,extra);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.ok,true);assert.equal(r.body.brokerConnected,false);assert.equal(r.body.paperOnly,true);return r.body.result;};
 const reject=async(action,extra={},pattern)=>{const bytes=fs.readFileSync(file),r=await request(action,extra);assert.equal(r.status,400);assert.equal(r.body.ok,false);if(pattern)assert.match(r.body.error,pattern);assert.deepEqual(fs.readFileSync(file),bytes);};
 const order=orderId=>({orderId,symbol:'600000',side:'buy',quantity:100,limitPrice:10,tradeDate:day});
 let book=await call('initialize',{initialCash:100000});
 const bytes=fs.readFileSync(file);
 for(const token of ['',fixture.viewerToken]){
  const r=await request('set-defense',{expectedRevision:book.revision,state:'restricted',reason:'人工停止'},token);
  assert.notEqual(r.body?.ok,true);assert.deepEqual(fs.readFileSync(file),bytes);
 }
 book=await call('submit',{order:order('pending')});
 book=await call('set-defense',{expectedRevision:book.revision,state:'restricted',reason:'人工停止'});
 assert.equal(book.defensiveControl.state,'restricted');assert.match(book.defensiveControl.events.at(-1).actor,/^editor-[a-f0-9]{20}$/);
 await reject('submit',{order:order('stopped')},/防御状态/);
 await reject('set-defense',{expectedRevision:book.revision,state:'open',reason:'缺少确认'},/明确审批/);
 await reject('set-defense',{expectedRevision:1,state:'open',reason:'旧版本确认',acknowledge:'RELEASE_DEFENSIVE_RESTRICTION'},/版本冲突/);
 await reject('set-defense',{expectedRevision:book.revision,state:'open',reason:'仍有委托',acknowledge:'RELEASE_DEFENSIVE_RESTRICTION'},/撤销/);
 book=await call('cancel',{orderId:'pending',eventId:'cancel'});
 book=await call('set-defense',{expectedRevision:book.revision,state:'open',reason:'已取消并核对',acknowledge:'RELEASE_DEFENSIVE_RESTRICTION'});
 assert.equal(book.defensiveControl.state,'open');assert.equal((await call('reconcile')).newExposureAllowed,true);
 const originalEvents=book.defensiveControl.events;
 for(let i=originalEvents.length;i<1000;i++){
  const state=i%2===0?'restricted':'open',row={state,reason:'旧审批历史',reasonCodes:[state==='open'?'APPROVED_DEFENSIVE_RELEASE':'MANUAL_DEFENSIVE_RESTRICTION'],
   at:now,actor:'authorized-editor',approved:true,accountRevision:book.revision,previousHash:originalEvents.at(-1).hash};
  originalEvents.push({...row,hash:hash(row)});
 }
 book.defensiveControl.state='open';delete book.fingerprint;book.fingerprint=hash(book);fs.writeFileSync(file,JSON.stringify(book)+'\n');
 const full=fs.readFileSync(file),read=await call('read');assert.equal(read.defensiveControl.state,'open');
 assert.equal(read.defensiveControl.events.length,1000);assert.deepEqual(fs.readFileSync(file),full);
 const report=await call('reconcile');assert.equal(report.newExposureAllowed,false);assert.ok(report.reasonCodes.includes('DEFENSIVE_HISTORY_EXHAUSTED'));
 await reject('submit',{order:order('full-history-buy')},/DEFENSIVE_HISTORY/);
 assert.deepEqual(fs.readFileSync(file),full);
});
