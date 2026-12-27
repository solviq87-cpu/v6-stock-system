'use strict';
// Captured simulated price and quantity replay only. Every server file lives in this process's own temporary tree.
const {get,hash,cent,data}=require('./book.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {createFixture}=get('tests/helpers/v6-studio-fixture');
const {run,dates,events,byDay,bounds,source}=data(...process.argv.slice(2,4),process.argv[5]==='fixed');
const mode=process.argv[4]||'candidate';assert.ok(['candidate','baseline'].includes(mode));
const original=run[mode],id='trial_'+mode,chosen=original.fillsDetail;
const root=fs.mkdtempSync(path.join(os.tmpdir(),'settle-only-')),clockFile=path.join(root,'clock'),accounts=path.join(root,'accounts');
const file=path.join(accounts,id+'.json'),api='/api/research/order-account';
const report={...source,mode,scope:'Isolated paper-only. Actual simulated fill sizes, original raw opening marks, hypothetical pricing, taxable cash before any tax and a temporary owner profile. Artificial intraday clock, availability, fee schedule and entitlement records. No broker, production, external transport, real holdings or actual credits.',
 sourceFiles:Object.fromEntries(['server.js','src/core/paper-application-service.js','src/core/corporate-settlements.js','src/core/trading-fees.js','src/core/paper-order-lifecycle.js','src/core/total-taskbook-closure-runtime.cjs','src/core/a-share-price-limit.js','public/nova/account-readout.mjs','tests/helpers/v6-studio-fixture.js'].map(n=>[n,hash(fs.readFileSync(n))])),
 starts:0,gets:0,posts:0,settlements:[],controls:[],discrepancies:[],firstDay:chosen[0].tradingDay,phase:'init',filled:0};
let f,day,now,owner,checkedSettlement,bookCash=cent(original.initialCash),fees=0,dl=0;
const local=()=>JSON.parse(fs.readFileSync(file,'utf8')),digest=()=>hash(fs.readFileSync(file));
function advance(d,t='10:00:00.000'){day=d;now=Date.parse(d+'T'+t+'+08:00');fs.writeFileSync(clockFile,String(now))}
async function boot(){
 if(f){await f.close();f=null}
 process.env.V6_ORDER_ACCOUNTS_DIR=accounts;
 f=await createFixture({count:1,clockFile,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
 report.starts++;
 const r=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'fixture-local',name:'temporary'},'');
 assert.equal(r.body.ok,true);owner=r.body.deviceToken;assert.ok(owner);
}
async function call(action,body={},expected=true){
 const view=['pool','pre'].includes(id)&&['read','reconcile'].includes(action);if(view)report.gets++;else report.posts++;
 const url=view?api+'?accountId='+id+'&view='+action:api;
 const response=await f.request(url,view?'GET':'POST',view?null:{accountId:id,action,...body},owner);
 if(response.body.ok!==expected||response.status!==(expected?200:400)){
   report.failure={day,action,status:response.status,reason:String(response.body.error||'unexpected success').replace(/[a-z0-9._-]{12,}/gi,'[id]').slice(0,85)};
   throw Error('response');
 }
 if(!expected)return response.body;
 assert.ok(response.body.paperOnly===true&&response.body.brokerConnected===false&&response.body.verifiedLive===false);
 return response.body.result;
}
async function noEffect(label,action,body,ok=false){
 const before=digest(),r=await call(action,body,ok),same=digest()===before;assert.ok(same);
 report.controls.push({label,status:ok?200:400,unchanged:same,revision:local().revision,cash:local().account.cash,reason:ok?'idempotent':String(r.error).slice(0,75)});
}
async function apply(e,part,delta,test){
 const before=local(),p=before.account.positions[e.code];assert.equal(p.quantity,e.held);
 const sourceRecordId='installment-'+e.filing+'-'+part;
 const event={eventId:'evt-'+e.filing+'-'+part,actionId:'event-'+e.filing,sourceRecordId,
  symbol:e.code,kind:'cash-dividend',source:'imported',provider:'simulation-only',effectiveDate:day,publishedAt:day+'T09:15:00+08:00',
  expectedQuantity:p.quantity,expectedCostBasis:p.lots.reduce((s,l)=>s+cent(l.cost),0)/100,cashDelta:delta/100,shareDelta:0,basisDelta:0};
 const payload={settlement:event,expectedRevision:before.revision};
 if(test){
  await noEffect('stale-revision','settle',{...payload,expectedRevision:before.revision-1});
  await noEffect('future-publication','settle',{...payload,settlement:{...event,publishedAt:day+'T12:00:00+08:00'}});
  await noEffect('opening-quantity-mismatch','settle',{...payload,settlement:{...event,expectedQuantity:p.quantity-100}});
 }
 const s=await call('settle',payload);const readback=await call('read');
 const row=checkedSettlement(readback,event,null);assert.equal(row.accountRevision,s.revision);
 const cashBefore=bookCash;bookCash+=delta;dl+=delta;assert.equal(cent(readback.account.cash),bookCash);
 report.settlements.push({symbol:e.code,notice:e.filing,record:e.record,assumedCashDate:day,part,held:p.quantity,
  before:cashBefore/100,amount:delta/100,after:bookCash/100,readbackMatches:true,verifiedExternal:row.verifiedExternal,revision:s.revision});
 await noEffect('exact-repeat-'+e.code+'-'+part,'settle',payload,true);
 if(test){
  const revise=(label,fields)=>noEffect(label,'settle',{settlement:{...event,...fields},expectedRevision:s.revision});
  await revise('same-id-different-amount',{cashDelta:event.cashDelta+1});
  await revise('local-id-changed',{eventId:'second'});
  await revise('local-id-amount-changed',{eventId:'correction',cashDelta:event.cashDelta+1});
  await revise('negative-not-a-credit',{eventId:'credit-reverse',sourceRecordId:'other-adjustment',cashDelta:-1});
  await revise('fraction-of-cent',{eventId:'fraction-invalid',sourceRecordId:'fraction-amount',cashDelta:.001});
 }
 return payload;
}
async function execute(t,i){
 const symbol=t.code,price=cent(t.price)/100,side=t.side.toLowerCase(),orderId='paper'+i;
 const bar=byDay(symbol,day),lim=bounds(symbol,day);assert.equal(price,bar.open);assert(t.quantity<=bar.volume*.01);
 assert(price>lim.lowerLimit&&price<lim.upperLimit);
 const order={orderId,symbol,side,quantity:t.quantity,limitPrice:price,tradeDate:day,timeInForce:'DAY'};
 const quote={symbol,source:'simulated',tradeDate:day,timestamp:now,volumeUnit:'shares',volume:100000000,
   price,upperLimit:lim.upperLimit,lowerLimit:lim.lowerLimit,suspended:false,tradable:true};
 const paid={eventId:'fill'+i,orderId,quote};
 await call('submit',{order});
 if(i===0){
   for(const [label,change] of [['halted',{suspended:true}],['not-tradable',{tradable:false}],['unknown-status',{suspended:null}],
     ['at-upper-limit',{price:quote.upperLimit}],['at-lower-limit',{price:quote.lowerLimit}],['quote-180001ms',{timestamp:now-180001}],
     ['no-lot-capacity',{volume:9999}],['wrong-volume-unit',{volumeUnit:'lots'}]]){
    await noEffect(label,'fill',{orderId,eventId:'case'+report.controls.length,quote:{...quote,...change}});
   }
 }
 const written=await call('fill',paid);
 if(i===0){
   await noEffect('same-fill','fill',paid,true);
   await noEffect('T0-sell','submit',{order:{...order,orderId:'early',side:'sell',quantity:100}});
 }
 const last=written.account.events.at(-1);assert(last&&last.eventId===paid.eventId&&last.quantity===t.quantity&&last.price===price);
 const value=cent(price)*last.quantity,fee=cent(last.fee);const expected=Math.floor((value*(side==='buy'?8:13)+5000)/10000);
 const split=Math.floor((value*8+5000)/10000)+(side==='sell'?Math.floor((value*5+5000)/10000):0);
 assert.equal(cent(t.fee),split);assert.equal(fee,expected);assert.equal(last.feeEvidence.rounding,'total-once');
 assert.equal(cent(last.feeEvidence.roundingAdjustment),fee-split);
 if(fee!==split)report.discrepancies.push({sequence:i+1,code:symbol,tradeDate:day,side,sourceFee:split/100,applied:fee/100,differenceCents:fee-split});
 fees+=fee;bookCash+=(side==='buy'?-value:value)-fee;assert.equal(cent(written.account.cash),bookCash);
 report.filled++;
}
(async()=>{
 try{
  checkedSettlement=(await import(pathToFileURL(path.resolve('public/nova/account-readout.mjs')).href)).checkedSettlement;
  assert.ok(!Object.keys(process.env).some(k=>/TOKEN|PASSWORD|WEBHOOK|SECRET|FEISHU|QD_|V6_/.test(k)));
  fs.mkdirSync(accounts);advance(chosen[0].tradingDay);
  await boot();await call('initialize',{initialCash:original.initialCash});
  const first=await call('read');assert.equal(first.account.cash,original.initialCash);
  const tariff={version:'local8',effectiveFrom:'2026-01-01',feeBps:8,minFee:0,sellTaxBps:5};
  await call('configure',{configuration:{expectedRevision:first.revision,feeSchedules:[tariff]}});
  let index=0,firstEvent;
  report.phase='replay';
  for(const date of dates.filter(x=>x>=chosen[0].tradingDay)){
   advance(date);
   for(const e of events[mode].filter(x=>x.ex===date)){
    const parts=mode==='candidate'&&e.code==='601899'?[42000,e.recordedCashCents-42000]:[e.recordedCashCents];
    for(let p=0;p<parts.length;p++){const event=await apply(e,p+1,parts[p],!firstEvent);firstEvent??=event}
   }
   while(index<chosen.length&&chosen[index].tradingDay===date){await execute(chosen[index],index);index++}
  }
  assert.equal(index,chosen.length);report.phase='cold-check';
  const prior=digest(),before=await call('read'),totals=await call('reconcile');assert.equal(totals.internallyConsistent,true);
  await boot();const after=await call('read');assert.equal(digest(),prior);assert.equal(after.revision,before.revision);
  await noEffect('oldest-original-after-restart','settle',firstEvent,true);
  const recon=await call('reconcile');assert.equal(recon.internallyConsistent,true);assert.equal(recon.quantityFlowVerified,true);
  assert.equal(recon.completeExternalReconciliation,false);
  assert.equal(after.account.events.length,chosen.length);assert.equal(after.corporateEvents.length,report.settlements.length);
  assert.equal(cent(after.account.cash),bookCash);assert.ok(recon.cashReconciled);
  const sold=after.account.events.filter(e=>e.side==='sell');
  assert.equal(sold.length,original.closedTradeDetails.length);
  report.result={coldReadSame:true,revision:after.revision,actualFills:after.account.events.length,closed:sold.length,
   feesAllFills:fees/100,unadjustedRealizedPnl:sold.reduce((s,e)=>s+cent(e.realizedPnl),0)/100,assumedGrossCredits:dl/100,cash:bookCash/100,
   reconciliation:recon.status,quantityFlowVerified:recon.quantityFlowVerified,external:recon.completeExternalReconciliation,
   originalFeesAllFills:original.feeTotal,originalNet:original.realizedPnl,feeDeltaCents:fees-cent(original.feeTotal)};
  report.phase='done';
 }catch(err){report.problem={kind:err.name,code:err.code,line:String(err.stack||'').match(/replay[.]cjs:(\d+)/)?.[1]};process.exitCode=1}
 finally{if(f)await f.close();fs.rmSync(root,{recursive:true,force:true});console.log(JSON.stringify(report,null,2))}
})();
