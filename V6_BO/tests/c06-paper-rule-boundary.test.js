'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {paperBuyLotSize}=require('../src/core/trading-fees');
const previousSnapshots=require('./fixtures/c06-legacy-boundary-snapshots.json');
const now=Date.parse('2026-11-16T10:00:00+08:00'),day='2026-11-16';

async function setup(t,id){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c06-http-')),clockFile=path.join(root,'clock'),accounts=path.join(root,'accounts');
 fs.writeFileSync(clockFile,String(now));
 const previous=process.env.V6_ORDER_ACCOUNTS_DIR;let fixture;
 try{process.env.V6_ORDER_ACCOUNTS_DIR=accounts;fixture=await createFixture({count:1,clockFile});}
 finally{if(previous===undefined)delete process.env.V6_ORDER_ACCOUNTS_DIR;else process.env.V6_ORDER_ACCOUNTS_DIR=previous;}
 t.after(async()=>{await fixture.close();fs.rmSync(root,{recursive:true,force:true});});
 const file=path.join(accounts,id+'.json');
 const request=(action,extra={},token=fixture.token)=>fixture.request('/api/research/order-account','POST',{accountId:id,action,...extra},token);
 const call=async(action,extra={})=>{const r=await request(action,extra);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.ok,true,JSON.stringify(r.body));assert.equal(r.body.paperOnly,true);assert.equal(r.body.brokerConnected,false);return r.body.result;};
 const reject=async(action,extra,pattern)=>{const before=fs.readFileSync(file),r=await request(action,extra);assert.equal(r.body.ok,false,JSON.stringify(r.body));assert.match(r.body.error,pattern);assert.deepEqual(fs.readFileSync(file),before,'rejected '+action+' must preserve the original account bytes');};
 await call('initialize',{initialCash:100000});return {...fixture,file,request,call,reject};
}
const order=(id,symbol,quantity,limitPrice=11)=>({orderId:id,symbol,side:'buy',quantity,limitPrice,tradeDate:day});
const quote=(symbol,extra={})=>({symbol,tradeDate:day,timestamp:now,source:'imported',provider:'isolated-c06-fixture-not-real-market',suspended:false,tradable:true,volumeUnit:'shares',volume:100000,price:10,lowerLimit:8,upperLimit:12,priceBasis:'unadjusted',...extra});

test('C06 original HTTP rejects a new STAR buy below 200 shares while retaining 300 and valid partial fills',{timeout:45000},async t=>{
 const f=await setup(t,'c06_quantities');
 assert.equal(paperBuyLotSize('688001'),200,'the existing conservative automatic sizing contract stays 200');
 await f.reject('submit',{order:order('star-small','688001',100)},/最小|200|数量/);
 await f.call('submit',{order:order('star-200','688001',200)});
 let book=await f.call('fill',{orderId:'star-200',eventId:'part-100',quote:quote('688001',{volume:10000})});
 assert.equal(book.account.positions['688001'].quantity,100);assert.equal(book.orders['star-200'].state.remainingQuantity,100);
 book=await f.call('fill',{orderId:'star-200',eventId:'part-next-100',quote:quote('688001',{volume:20000})});
 assert.equal(book.orders['star-200'].state.status,'filled');
 await f.call('submit',{order:order('star-300','688001',300)});
 book=await f.call('fill',{orderId:'star-300',eventId:'whole-300',quote:quote('688001')});
 assert.equal(book.account.positions['688001'].quantity,500);assert.equal(book.account.cash,94985);
 await f.call('submit',{order:order('main-100','600000',100)});
 book=await f.call('fill',{orderId:'main-100',eventId:'main-fill',quote:quote('600000')});
 assert.equal(book.account.positions['600000'].quantity,100);
 const before=fs.readFileSync(f.file);
 for(const token of ['',f.viewerToken])assert.notEqual((await f.request('submit',{order:order('unauthorized','688001',200)},token)).body?.ok,true);
 assert.deepEqual(fs.readFileSync(f.file),before);
});

test('C06 original HTTP refuses declared unadjusted A-share sub-cent evidence without applying the rule to ETF or legacy research input',{timeout:45000},async t=>{
 const f=await setup(t,'c06_price_ticks');
 await f.call('submit',{order:order('raw-main','600000',100)});
 for(const declaration of ['priceBasis','adjustment','adjust','priceAdjustment']){
  for(const field of ['price','upperLimit','lowerLimit']){
   const q=quote('600000',{[field]:field==='price'?10.001:field==='upperLimit'?12.001:8.001});delete q.priceBasis;q[declaration]='unadjusted';
   await f.reject('fill',{orderId:'raw-main',eventId:'reject-'+declaration+'-'+field,quote:q},/未复权|整数分|最小变动单位/);
  }
 }
 await f.call('submit',{order:order('subcent-limit','600000',100,10.001)});
 await f.reject('fill',{orderId:'subcent-limit',eventId:'reject-limit',quote:quote('600000')},/未复权|整数分|最小变动单位/);
 const valid=quote('600000',{price:10.01});
 let book=await f.call('fill',{orderId:'raw-main',eventId:'valid-cent',quote:valid});
 assert.equal(book.account.events[0].price,10.01);assert.equal(book.account.events[0].fillEvidence.verifiedLive,false);
 const validBytes=fs.readFileSync(f.file);await f.call('fill',{orderId:'raw-main',eventId:'valid-cent',quote:valid});assert.deepEqual(fs.readFileSync(f.file),validBytes);
 // Existing ETF/other identities are outside boardOf's A-share classification.
 // Their legitimate 0.001 unit must not inherit a blanket stock-cent guard.
 await f.call('submit',{order:order('etf-milli','510300',100,2)});
 book=await f.call('fill',{orderId:'etf-milli',eventId:'etf-fill',quote:quote('510300',{price:1.001,lowerLimit:.901,upperLimit:1.101})});
 assert.equal(book.account.events.at(-1).price,1.001);
 await f.call('submit',{order:order('legacy-math','600001',100)});
 const legacy=quote('600001',{price:10.001});delete legacy.priceBasis;
 book=await f.call('fill',{orderId:'legacy-math',eventId:'legacy-fill',quote:legacy});
 assert.equal(book.account.events.at(-1).price,10.001);assert.equal(book.account.events.at(-1).fillEvidence.verifiedLive,false);
 const raw=fs.readFileSync(f.file);
 const reopened=spawnSync(process.execPath,['-e',`const app=require(process.argv[1]).createPaperApplicationService({file:process.argv[2],readOnly:true,clock:()=>Number(process.argv[3])});const b=app.read();process.stdout.write(JSON.stringify({revision:b.revision,prices:b.account.events.map(e=>e.price),cash:b.account.cash}));`,require.resolve('../src/core/paper-application-service'),f.file,String(now)],{encoding:'utf8'});
 assert.equal(reopened.status,0,reopened.stderr);assert.deepEqual(JSON.parse(reopened.stdout),{revision:book.revision,prices:[10.01,1.001,10.001],cash:book.account.cash});assert.deepEqual(fs.readFileSync(f.file),raw);
});

test('C06 actual pre-fix synthetic snapshots remain byte-preserving readable and idempotent after restart',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c06-legacy-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const sample of previousSnapshots.cases){
  const file=path.join(root,sample.id+'.json');fs.writeFileSync(file,JSON.stringify(sample.snapshot)+'\n');
  const before=fs.readFileSync(file),make=()=>createPaperApplicationService({file,clock:()=>previousSnapshots.clock,calendar:{isOpen:d=>d===day}});
  const app=make();assert.equal(app.read().account.events.length,1);
  assert.equal(app.submit(sample.order).revision,sample.snapshot.revision);
  assert.equal(make().fill(sample.order.orderId,sample.eventId,sample.quote).revision,sample.snapshot.revision);
  assert.deepEqual(fs.readFileSync(file),before,'existing original request/record identity cannot be rewritten or rejected as a new order');
 }
});
