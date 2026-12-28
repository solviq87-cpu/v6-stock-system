'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-app-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'book.json');let now=Date.parse('2026-11-05T02:00:00Z');const make=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>['2026-11-05','2026-11-06'].includes(d)}});const app=make();app.initialize(100000);const order={orderId:'buy1',symbol:'600000',side:'buy',quantity:200,limitPrice:11,tradeDate:'2026-11-05'};const quote=()=>({symbol:'600000',tradeDate:new Date(now+8*3600000).toISOString().slice(0,10),timestamp:now,source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume:10000,price:10,lowerLimit:9,upperLimit:11});return {app,order,quote,file,make,advance:()=>{now+=86400000;}};}
test('atomic service commits partial order and ledger together; duplicate fills survive restart',t=>{const x=setup(t);x.app.submit(x.order);const q=x.quote(),a=x.app.fill('buy1','fill1',q);assert.equal(a.orders.buy1.state.status,'partial');assert.equal(a.account.cash,98995);const b=x.make().fill('buy1','fill1',q);assert.equal(b.revision,a.revision);assert.equal(b.account.events.length,1);assert.throws(()=>x.app.fill('buy1','fill1',{...q,price:10.1}),/冲突/);assert.throws(()=>x.app.fill('buy1','fill2',q),/参与率/);});
test('cancel releases pending cash reservation and does not change filled cash',t=>{const x=setup(t);x.app.submit({...x.order,quantity:9000});assert.throws(()=>x.app.submit({...x.order,orderId:'buy2',quantity:2000}),/资金/);const before=x.app.read().account.cash;x.app.cancel('buy1','cancel1');x.app.submit({...x.order,orderId:'buy2',quantity:2000});assert.equal(x.app.read().account.cash,before);});
test('T+1 rejection leaves the combined snapshot unchanged; next day sale reconciles',t=>{const x=setup(t);x.app.submit({...x.order,quantity:100});x.app.fill('buy1','bfill',x.quote());const before=fs.readFileSync(x.file);assert.throws(()=>x.app.submit({...x.order,orderId:'sell1',side:'sell',quantity:100,limitPrice:9}),/T\+1/);assert.deepEqual(fs.readFileSync(x.file),before);x.advance();x.app.submit({...x.order,orderId:'sell1',side:'sell',quantity:100,limitPrice:9,tradeDate:'2026-11-06'});const a=x.app.fill('sell1','sfill',x.quote());assert.equal(a.orders.sell1.state.status,'filled');assert.equal(a.account.positions['600000'].quantity,0);assert.equal(a.account.cash,99989.5);});
test('unknown calendar, stale data and writer lock fail without writing',t=>{const x=setup(t);x.app.submit(x.order);const before=fs.readFileSync(x.file);assert.throws(()=>createPaperApplicationService({file:x.file}).fill('buy1','bad',x.quote()),/日历/);assert.throws(()=>x.app.fill('buy1','bad',{...x.quote(),timestamp:0}));fs.writeFileSync(x.file+'.lock','busy');assert.throws(()=>x.app.cancel('buy1','cancel'),/其他请求/);fs.unlinkSync(x.file+'.lock');assert.deepEqual(fs.readFileSync(x.file),before);});
test('kernel writer lock rejects another process and releases after abnormal exit',async t=>{const x=setup(t);const {spawn}=require('node:child_process');const helper=require.resolve('../src/core/account-process-lock');const child=spawn(process.execPath,['-e',`require(${JSON.stringify(helper)}).withAccountLock(process.argv[1],()=>{console.log('locked');setTimeout(()=>{},60000);require('node:child_process').spawnSync('sleep',['60']);});`,x.file],{stdio:['ignore','pipe','pipe']});t.after(()=>child.kill('SIGKILL'));await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('lock child timeout')),5000);child.stdout.once('data',()=>{clearTimeout(timer);resolve();});child.once('error',reject);});assert.throws(()=>x.app.submit(x.order),/其他请求/);child.kill('SIGKILL');await new Promise(resolve=>child.once('close',resolve));let submitted;for(let attempt=0;attempt<30;attempt++){try{submitted=x.app.submit(x.order);break;}catch(e){if(!/账户正在处理其他请求/.test(String(e.message)))throw e;await new Promise(resolve=>setTimeout(resolve,50));}}assert.ok(submitted,'writer lock should be released within 1.5 seconds after child exit');assert.equal(submitted.orders.buy1.state.status,'pending');});

test('crossed buy and sell limits leave both A/B application ledgers intact after restart',t=>{
 const a=setup(t),b=setup(t);
 for(const x of [a,b]){
  const unchanged=(action,reason)=>{
   const before=fs.readFileSync(x.file);assert.throws(action,reason);assert.deepEqual(fs.readFileSync(x.file),before);
  };
  x.app.submit({...x.order,quantity:100,limitPrice:10});
  unchanged(()=>x.make().fill('buy1','wrong',{...x.quote(),price:10.01}),/价格超出委托保护/);
  x.make().fill('buy1','right',x.quote());x.advance();
  const sell={...x.order,quantity:100,side:'sell',tradeDate:'2026-11-06',orderId:'sell1',limitPrice:10};

  x.make().submit(sell);
  unchanged(()=>x.make().fill('sell1','wrong-sell',{...x.quote(),price:9.99}),/价格超出委托保护/);
  assert.equal(x.make().fill('sell1','right-sell',x.quote()).orders.sell1.state.status,'filled');
 }
});

test('a one-cent cash contradiction with valid snapshot fingerprints cannot pass restart or authorize a write',t=>{
 const x=setup(t),snapshot=x.app.read();
 const hash=v=>require('node:crypto').createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const account=snapshot.account;
 account.cash-=.01;
 const {cash,positions,events}=account;
 account.fingerprint=hash({cash,positions,events});
 delete snapshot.fingerprint;
 snapshot.fingerprint=hash(snapshot);
 fs.writeFileSync(x.file,JSON.stringify(snapshot));
 const before=fs.readFileSync(x.file);
 assert.throws(()=>x.make().read(),/资金与初始现金及成交流水不符/);
 assert.throws(()=>x.app.submit(x.order),/资金与初始现金及成交流水不符/);
 assert.deepEqual(fs.readFileSync(x.file),before);
});

test('ordinary DAY orders respect quote ticks, time of day and exact expiry with no mutation on rejection',t=>{
 const x=setup(t), order={...x.order,timeInForce:'DAY'};
 function unchanged(action,re){
   const before=fs.readFileSync(x.file);
   assert.throws(action,re);
   assert.deepEqual(fs.readFileSync(x.file),before);
 }
 unchanged(()=>x.app.submit({...order,priceBasis:"unadjusted",limitPrice:10.001}),/最小报价单位/);
 unchanged(()=>x.app.submit({...order,expiresAt:x.quote().timestamp}),/到期/);
 x.app.submit(order);
 unchanged(()=>x.make().fill('buy1','invalid-price',{...x.quote(),priceBasis:'unadjusted',price:10.001}),/整数分/);
 for(const time of ['11:30:00','12:00:00','14:57:00','15:00:00']){
   const now=Date.parse(order.tradeDate+'T'+time+'+08:00');
   const market=createPaperApplicationService({file:x.file,clock:()=>now,calendar:{isOpen:d=>d===order.tradeDate}});
   unchanged(()=>market.fill('buy1','closed',{...x.quote(),timestamp:now}),/连续竞价/);
 }
 x.advance();
 unchanged(()=>x.make().fill('buy1','tomorrow',x.quote()),/已过期/);
});
