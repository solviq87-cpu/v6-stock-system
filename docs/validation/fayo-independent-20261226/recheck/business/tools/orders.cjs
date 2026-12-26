'use strict';
// Offline HTTP experiment on the upstream disposable fixture. The 600009 prices
// are independent historical references. Size, order times, available liquidity,
// limit levels, executions and fills are controls; they are not historical trades.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'isolated-paper-')),clockFile=path.join(root,'clock'),accounts=path.join(root,'accounts');
const src='../docs/validation/fayo-wb122-real-market-input-20261225.json';
const hash=buf=>crypto.createHash('sha256').update(buf).digest('hex');
const raw=fs.readFileSync(src),bars=JSON.parse(raw).stocks.find(s=>s.symbol==='600009').bars;
const days=['2026-11-18','2026-11-23'],original=days.map(day=>bars.find(b=>b.date===day));
const report={scope:'local synthetic paper fills only. OHLC anchor and amounts as stated; no historical order or quote evidence inferred.',node:process.version,source:src,sha256:hash(raw),symbol:'600009',original,cases:[],controls:[],cold:[]};
let now,day,f;
function at(d,t='10:00:00'){return Date.parse(d+'T'+t+'+08:00');}
async function clock(d,time){
 day=d;now=at(d,time);fs.writeFileSync(clockFile,String(now));
 if(f){
  const login=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'studio-fixture-admin',name:'fixture-admin'},'');
  assert.equal(login.body.ok,true);f.token=login.body.token;
 }
}
async function start(){
 process.env.V6_ORDER_ACCOUNTS_DIR=accounts;
 f=await createFixture({count:1,clockFile,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
}
function read(accountId){return JSON.parse(fs.readFileSync(path.join(accounts,accountId+'.json')));}
async function call(accountId,action,params,viewer=false){
 const r=await f.request('/api/research/order-account','POST',{accountId,action,...params},viewer?f.viewerToken:f.token);
 if(r.body.ok){assert.equal(r.body.paperOnly,true);assert.equal(r.body.brokerConnected,false);}
 return r;
}
function order(orderId,side='buy',quantity=100,limitPrice=24.95,extra={}){return {order:{orderId,symbol:'600009',side,quantity,limitPrice,tradeDate:day,...extra}};}
function fill(orderId,eventId,price=24.95,volume=10000,extra={}){return {orderId,eventId,quote:{symbol:'600009',source:'simulated',tradeDate:day,timestamp:now,volumeUnit:'shares',volume,price,upperLimit:27.40,lowerLimit:22.40,suspended:false,tradable:true,...extra}};}
async function expect(accountId,action,params,ok=true,viewer=false){
 const r=await call(accountId,action,params,viewer);
 const result=r.body.result||{},s=read(accountId);
 const item=params.orderId||params.order?.orderId;
 report.controls.push({accountId,action,day,order:item,event:params.eventId,limit:params.order?.limitPrice,quote:params.quote?.price,status:r.status,ok:r.body.ok,view:viewer,error:r.body.error,state:s.orders[item]?.state?.status,filled:s.orders[item]?.state?.filledQuantity,cash:s.account.cash,shares:s.account.positions['600009']?.quantity||0,revision:s.revision});
 assert.equal(r.body.ok,ok,r.body.error||item);return result;
}
async function testCase(id,time,delta={},overrides={},price=24.95){
 await clock(days[0],time);
 const accountId='case_'+id;
 const init=await call(accountId,'initialize',{initialCash:100000});
 assert.ok(init.body.ok,init.body.error);
 const params=order('probe','buy',100,24.95,delta),input=await call(accountId,'submit',params);
 const before=read(accountId);
 if(id==='dayOrder')await clock(days[1],'10:00:00');
 const q=fill('probe','mark',price,10000,overrides),r=input.body.ok?await call(accountId,'fill',q):input;
 const after=read(accountId);
 report.cases.push({id,params:params.order,quote:q.quote,submitted:input.body.ok,when:new Date(now).toISOString(),status:r.status,filled:r.body.ok&&after.account.events.length===1,error:r.body.error,priorCash:before.account.cash,cash:after.account.cash,priorRevision:before.revision,revision:after.revision,quantity:after.account.positions['600009']?.quantity||0});
}
(async()=>{try{
 await clock(days[0],'10:00:00');await start();
 for(const id of ['auditA','auditB']){
  await expect(id,'initialize',{initialCash:100000});
  await expect(id,'submit',order('buy','buy',300,original[0].open),false,true);
  await expect(id,'submit',order('buy','buy',300,original[0].open));
  await expect(id,'fill',fill('buy','tooHigh',24.96),false);
  await expect(id,'fill',fill('buy','blocked',24.95,10000,{suspended:true}),false);
  await expect(id,'fill',fill('buy','empty',24.95,0),false);
  await expect(id,'fill',fill('buy','open1',original[0].open));
  await expect(id,'fill',fill('buy','open1',original[0].open));
  await expect(id,'submit',order('exit0','sell',100,24.9),false);
  await expect(id,'fill',fill('buy','open2',24.95,30000));
  assert.equal(read(id).account.positions['600009'].quantity,300);
 }
 await clock(days[1],'10:00:00');
 for(const id of ['auditA','auditB']){
  await expect(id,'submit',order('sell','sell',300,original[1].open));
  await expect(id,'fill',fill('sell','tooLow',24.96),false);
  await expect(id,'fill',fill('sell','close1',original[1].open));
  await expect(id,'cancel',{orderId:'sell',eventId:'release'});
  await expect(id,'fill',fill('sell','afterCancel',24.97,30000),false);
  if(id==='auditA'){
   await expect(id,'submit',order('sell2','sell',200,original[1].open));
   await expect(id,'fill',fill('sell2','close2',24.97,30000));
  }
 }
 const signatures=Object.fromEntries(['auditA','auditB'].map(id=>[id,hash(JSON.stringify(read(id)))]));
 await f.close();f=null;await start();
 for(const id of ['auditA','auditB']){
   const book=await expect(id,'read',{});assert.equal(hash(JSON.stringify(read(id))),signatures[id]);
   report.cold.push({id,cash:book.account.cash,remaining:book.account.positions['600009']?.quantity||0,events:book.account.events.length,same:true});
 }
 assert.deepEqual(report.cold.map(x=>x.remaining),[0,200]);
 await testCase('dayOrder','10:00:00',{timeInForce:'DAY'});
 await testCase('expired','10:00:00',{expiresAt:at(days[0],'09:59:59')});
 await testCase('auction','09:20:00',{}, {auctionEvidenceKind:'indicative'});
 await testCase('lunch','12:00:00');
 await testCase('continuousAM','10:00:00');
 await testCase('continuousPM','13:20:00');
 await testCase('stale','10:00:00',{}, {timestamp:at(days[0],'09:56:59')});
 await testCase('explicitConflict','10:00:00',{}, {quoteStatus:'conflict'});
 await testCase('subCent','10:00:00',{limitPrice:24.951},{},24.951);
 await testCase('subCentPriceOnly','10:00:00',{limitPrice:24.96},{},24.951);
 await testCase('exactManualThreshold','10:00:00',{}, {timestamp:at(days[0],'09:57:00')});
 await testCase('lower','10:00:00',{}, {},22.4);
 await testCase('upper','10:00:00',{limitPrice:27.4},{},27.4);
 report.completed=true;
}finally{await f?.close();fs.rmSync(root,{recursive:true,force:true});console.log(JSON.stringify(report,null,2));}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
