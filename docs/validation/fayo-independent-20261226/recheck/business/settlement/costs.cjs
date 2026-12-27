'use strict';
// A full simulated-closure calculation, not a backfilled broker account.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {get,hash,data,cent}=require('./book.cjs');
const {tradingFees}=get('src/core/trading-fees'),policy={version:'local8',feeBps:8,minFee:0,sellTaxBps:5};
const bp=(n,b)=>Math.floor((n*b+5000)/10000);
const split=(n,sell)=>bp(n,8)+(sell?bp(n,5):0);
const out={scope:'Unadjusted raw opening marks, no real executions. Corporate cash before tax is an after-the-fact sensitivity on record-date quantities. Adverse ticks are rounded away from the reference open, fees recalculated per side, with no invented market depth, allocation or zero-return dropouts.',
 sourceFiles:Object.fromEntries(['src/core/total-taskbook-closure-runtime.cjs','src/core/paper-order-lifecycle.js','src/core/trading-fees.js','src/core/a-share-price-limit.js'].map(x=>[x,hash(fs.readFileSync(x))]))};
for(const fixed of [false,true]){
 const {run,events,byDay,bounds,dates,source}=data(...process.argv.slice(2,4),fixed);
 const tag=fixed?'fixed':'legacy';out[tag]={source};
 for(const arm of ['candidate','baseline']){
  const a=run[arm],legs=new Map(a.fillsDetail.map(f=>[f.tradeId,f])),used=new Set(),pairs=[];
  const tally={fills:0,matchedOpen:0,observedDayVolumeBound:0,insideReferenceBand:0,wholeLots:0,T1:0,shorterThanThree:0,exReference:0};
  assert.equal(legs.size,a.fillsDetail.length);
  const dayCounts=new Map(),changes=[];
  for (const f of legs.values()){
   const code=f.code,day=f.tradingDay,sell=f.side==='SELL',val=cent(f.price)*f.quantity;
   const b=byDay(code,day),ref=bounds(code,day);assert.equal(val,cent(f.amount));
   const cashFee=split(val,sell);
   assert.equal(cashFee,cent(f.fee));assert.equal(cent(f.price),cent(b.open));
   const fee=tradingFees({quantity:f.quantity,price:cent(f.price)/100,side:f.side.toLowerCase(),tradeDate:day,policy});
   const applied=cent(fee.total);assert.equal(cent(fee.commission)+cent(fee.tax),cashFee);
   assert.equal(applied,bp(val,sell?13:8));assert.equal(applied-cashFee,cent(fee.roundingAdjustment)+0);
   if(applied!==cashFee)changes.push({code,day,side:f.side,original:cashFee/100,service:applied/100,cents:applied-cashFee});
   const key=code+'/'+day;dayCounts.set(key,(dayCounts.get(key)||0)+f.quantity);
   tally.fills++;tally.matchedOpen+=Number(cent(f.price)===cent(b.open));
   tally.observedDayVolumeBound+=Number(dayCounts.get(key)*100<=b.volume);
   tally.insideReferenceBand+=Number(f.price>ref.lowerLimit&&f.price<ref.upperLimit);
   tally.wholeLots+=Number(Number.isInteger(f.quantity)&&f.quantity%100===0&&(!/^68[89]/.test(code)||f.quantity>=200));
   tally.exReference+=Number(ref.ex);
  }
  for (const t of a.closedTradeDetails){
   const buy=legs.get(t.buyTradeId),sale=legs.get(t.sellTradeId);
   assert.ok(buy&&sale&&!used.has(t.buyTradeId)&&!used.has(t.sellTradeId));used.add(t.buyTradeId);used.add(t.sellTradeId);
   assert.equal(buy.side,'BUY');assert.equal(sale.side,'SELL');
   assert.equal(buy.code,sale.code);assert.equal(buy.code,t.code);
   assert.equal(buy.quantity,t.shares);assert.equal(sale.quantity,t.shares);
   const n=dates.indexOf(t.sellDay)-dates.indexOf(t.buyDay);assert.ok(n>=1);tally.T1++;
   if(n<3)tally.shorterThanThree++;
   const gross=(cent(sale.price)-cent(buy.price))*t.shares,fees=cent(buy.fee)+cent(sale.fee);
   assert.equal(gross-fees,cent(t.netPnl));
   const div=events[arm].filter(e=>e.code===t.code&&e.buy===t.buyDay&&e.sell===t.sellDay).reduce((s,e)=>s+e.recordedCashCents,0);
   pairs.push({buy,sale,gross,fees,net:gross-fees,div});
  }
  const sum=k=>pairs.reduce((s,r)=>s+r[k],0),wins=fn=>pairs.filter(fn).length;
  assert.equal(sum('net'),cent(a.realizedPnl));if(fixed)assert.equal(tally.shorterThanThree,0);
  const slip=[];
  for(const shift of ['none','one-tick','5bp','10bp','20bp']){
   let gross=0,fees=0,win=0,flat=0,outside=0,above=0,below=0,limit=0,valid=0,eligible=0;
   for(const p of pairs){
    let grossRow=0,charges=0,feasible=true;
    for(const f of [p.buy,p.sale]){
     const sell=f.side==='SELL',px=cent(f.price);
     const change=shift==='none'?0:shift==='one-tick'?1:Math.ceil(px*parseInt(shift)/10000);
     const next=px+(sell?-1:1)*change,b=byDay(f.code,f.tradingDay),ref=bounds(f.code,f.tradingDay);
     const x=next>cent(b.high),y=next<cent(b.low),z=next>=cent(ref.upperLimit)||next<=cent(ref.lowerLimit);
     above+=Number(x);below+=Number(y);limit+=Number(z);
     if(x||y||z){outside++;feasible=false}
     const value=next*f.quantity;
     grossRow+=(sell?1:-1)*value;charges+=split(value,sell);
    }
    gross+=grossRow;fees+=charges;win+=Number(grossRow>charges);flat+=Number(grossRow===charges);
    if(feasible){eligible++;valid+=grossRow-charges}
   }
   slip.push({shift,closed:pairs.length,net:(gross-fees)/100,recomputedFees:fees/100,wins:win,losses:pairs.length-win-flat,flat,
    adverseNotionalChange:(sum('gross')-gross)/100,outOfBandOrDailyRangeLegs:outside,aboveHigh:above,belowLow:below,atOrBeyondReferenceLimit:limit,
    insideBandAndDailyRangePairs:eligible,partialInsideNet:valid/100});
  }
  assert.equal(slip[0].net,a.realizedPnl);
  out[tag][arm]={tally,closed:pairs.length,openBuys:legs.size-used.size,digestOriginalFills:hash(JSON.stringify(a.fillsDetail)),digestClosed:hash(JSON.stringify(a.closedTradeDetails)),
   gross:sum('gross')/100,fees:sum('fees')/100,net:sum('net')/100,wins:wins(r=>r.net>0),feesAll:a.feeTotal,
   hypotheticalCreditBeforeTax:sum('div')/100,withGrossCredit:(sum('net')+sum('div'))/100,withCreditWins:wins(r=>r.net+r.div>0),
   linkedCredits:events[arm].map(e=>({symbol:e.code,notice:e.filing,held:e.held,record:e.record,ex:e.ex,beforeTax:e.recordedCashCents/100})),
   identicalRatesRounding:{changed:changes.length,netServiceFeeDeltaCents:changes.reduce((s,r)=>s+r.cents,0),rangeCents:[Math.min(...changes.map(v=>v.cents)),Math.max(...changes.map(v=>v.cents))],first:changes[0]},
   slippage:slip};
 }
}
console.log(JSON.stringify(out,null,2));
