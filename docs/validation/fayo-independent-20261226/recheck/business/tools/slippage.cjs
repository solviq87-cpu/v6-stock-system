'use strict';
// Runs original closed-trade replays only. Holds fills and original fees fixed.
const req=require('node:module').createRequire(require('path').resolve('server.js'));
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const p=req('./src/core/total-taskbook-closure-runtime.cjs').businessLoop(require('path').resolve('..'));
const cents=x=>Math.round(x*100);
let out={sha:process.env.AUDIT_SHA,node:process.version,scope:'Closed simulated round trips only. Fixed original fill quantity, price and fees, plus a separate symmetric adverse economic charge per side rounded half-up to CNY 0.01. Not a repriced trading run. No claim of fill feasibility, realized slippage, adjusted fills or broker costs.'};
for (const arm of ['candidate','baseline']){
 const a=p[arm],closed=a.closedTradeDetails;
 const fills=new Map(a.fillsDetail.map(f=>[f.tradeId,f]));
 assert.equal(fills.size,a.fillsDetail.length);
 const used=new Set(),rows=[];
 for (const r of closed){
  assert.ok(r.buyDay<r.sellDay&&r.simulated);
  const legs=[r.buyTradeId,r.sellTradeId].map((id,i)=>{
   assert.ok(!used.has(id));used.add(id);const f=fills.get(id);
   assert.equal(f.quantity,r.shares);assert.equal(f.code,r.code);assert.equal(f.side,i===0?'BUY':'SELL');assert.equal(f.tradingDay,i===0?r.buyDay:r.sellDay);
   const amount=cents(f.price)*f.quantity;
   assert.equal(amount,cents(f.amount));assert.equal(cents(f.fee),cents(i===0?r.buyFee:r.sellFee));assert.ok(f.simulated);
   return {amount,fee:cents(f.fee)};
  });
  const [b,s]=legs,gross=s.amount-b.amount,fees=b.fee+s.fee;
  assert.equal(gross-fees,cents(r.netPnl));
  rows.push({code:r.code,buyDay:r.buyDay,sellDay:r.sellDay,quantity:r.shares,legs,gross,fees,net:gross-fees});
 }
 const sum=col=>rows.reduce((t,r)=>t+r[col],0);
 assert.equal(sum('net'),cents(a.realizedPnl));
 const stress=[0,5,10,20].map(bps=>{
  const charges=rows.map(r=>r.legs.reduce((s,l)=>s+Math.floor((l.amount*bps+5000)/10000),0));
  const total=charges.reduce((s,v)=>s+v,0),pnl=rows.map((r,i)=>r.net-charges[i]);
  return {bps,charge:total/100,net:(sum('net')-total)/100,wins:pnl.filter(x=>x>0).length,zero:pnl.filter(x=>x===0).length,losses:pnl.filter(x=>x<0).length};
 });
 const counter=rows.find(r=>r.code==='600009'&&r.buyDay==='2026-11-18');
 if(arm==='candidate')assert.equal(counter.net,-12968);
 out[arm]={count:rows.length,closedLegs:used.size,otherLegs:fills.size-used.size,sha256:crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex'),net:sum('net')/100,gross:sum('gross')/100,fees:sum('fees')/100,stress,counterCents:counter};
}
console.log(JSON.stringify(out,null,2));
