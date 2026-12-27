'use strict';
// Boundaries for the ordinary manual paper route, not the separately gated conditional orders.
const {get,hash}=require('./book.cjs'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createFixture}=get('tests/helpers/v6-studio-fixture');
assert.ok(!Object.keys(process.env).some(k=>/TOKEN|PASSWORD|WEBHOOK|SECRET|FEISHU|QD_|V6_/.test(k)));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'stub-fills-')),clockFile=path.join(root,'clock'),accounts=path.join(root,'accounts'),day='2026-11-18';
const pin='19739e0ab5c7fef6c40ec41002877c2fe1c30e89';assert.equal(process.env.AUDIT_SHA,pin);
const api='/api/research/order-account',at=(t,d=day)=>Date.parse(d+'T'+t+'+08:00'),clock=t=>fs.writeFileSync(clockFile,String(t));
const e={sha:pin,node:process.version,scope:'Offline ordinary manual paper endpoint. Synthetic orders, prices, quote clocks, participation and sessions. No natural market, conditional-order exercise, broker, delivery or real user data.',
 sourceFiles:Object.fromEntries(['server.js','src/core/paper-application-service.js','src/core/paper-fill-evidence.js','src/core/paper-plan-observer.js','tests/helpers/v6-studio-fixture.js'].map(n=>[n,hash(fs.readFileSync(n))])),cases:[]};
let f,token;
async function experiment(label,time='10:00:00',extra={},quoteChange={},d=day){
 const accountId='trial_'+e.cases.length,t=at(time,d),s=d===day?t-1:at(time);
 const call=(action,body)=>f.request(api,'POST',{accountId,action,...body},token);
 const digest=()=>hash(fs.readFileSync(path.join(accounts,accountId+'.json')));
 clock(s);assert.equal((await call('initialize',{initialCash:100000})).body.ok,true);
 const order={orderId:'buy',symbol:'600009',side:'buy',quantity:100,limitPrice:24.95,tradeDate:day,timeInForce:'DAY',...extra};
 const prior=digest(),start=await call('submit',{order});
 const row={label,submitted:start.body.ok,accepted:false,status:start.status};e.cases.push(row);
 if(!row.submitted){row.unchanged=digest()===prior;assert.ok(row.unchanged);return}
 const quote={symbol:order.symbol,source:'simulated',tradeDate:d,timestamp:t,volumeUnit:'shares',volume:10000,price:24.95,upperLimit:27.40,lowerLimit:22.4,suspended:false,tradable:true,...quoteChange};
 clock(t);
 const payload={orderId:order.orderId,eventId:'test',quote},pre=digest(),result=await call('fill',payload);
 row.accepted=result.body.ok;row.status=result.status;
 if(!row.accepted){row.unchanged=digest()===pre;assert.ok(row.unchanged);return}
 assert.ok(result.body.paperOnly&&!result.body.brokerConnected&&!result.body.verifiedLive);
 const a=result.body.result.account;row.shares=a.positions[order.symbol].quantity;row.cash=a.cash;assert.equal(row.shares,100);
 const after=digest();clock(t+100);
 assert.ok((await call('submit',{order})).body.ok);assert.ok((await call('fill',payload)).body.ok);
 row.duplicateStable=after===digest();assert.ok(row.duplicateStable);
}
(async()=>{
 try{
  clock(at('09:00:00'));process.env.V6_ORDER_ACCOUNTS_DIR=accounts;
  f=await createFixture({count:1,clockFile,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
  const r=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'fixture-local',name:'temporary'},'');
  token=r.body.deviceToken;assert.ok(token);
  const am='10:00:00',base=at(am);
  for(const delta of [-1,0,1])await experiment('expiry-minus-now-'+delta,am,{expiresAt:base+delta});
  for(const age of [179999,180000,180001])await experiment('manual-age-'+age,am,{},{timestamp:base-age});
  for(const t of ['09:20:00','09:30:00','11:29:59.999','11:30:00','12:00:00','13:00:00','14:56:59.999','14:57:00'])await experiment(t,t);
  await experiment('lunch-quote-at-open','13:00:00',{},{timestamp:at('12:59:59.999')});
  await experiment('indicative-still-young','09:30:00',{},{timestamp:at('09:29:59.999'),auctionEvidenceKind:'indicative'});
  await experiment('suspended',am,{},{suspended:true});
  await experiment('halt-unknown',am,{},{suspended:null});
  await experiment('untradable',am,{},{tradable:false});
  await experiment('conflict',am,{},{quoteStatus:'conflict'});
  await experiment('sub-cent-limit',am,{limitPrice:24.951});
  await experiment('sub-cent-quote',am,{limitPrice:24.96},{price:24.951});
  await experiment('next-day',am,{},{} ,'2026-11-19');
  e.completed=true;
 }catch(x){e.failure={kind:x.name,line:x.stack?.match(/manual\.cjs:(\d+)/)?.[1]};process.exitCode=1}
 finally{if(f)await f.close();fs.rmSync(root,{recursive:true,force:true});console.log(JSON.stringify(e,null,2))}
})();
