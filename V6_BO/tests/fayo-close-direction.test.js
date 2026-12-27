'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const {auditClose,localCloseBreadth,localReviewContext,observeCloseRegime}=require('../src/core/local-close-breadth');
test('closed session distinguishes a one-cent move from an unchanged price despite rounded feed return',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'close-direction-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const day='2025-03-03',q=Date.parse(day+'T15:05:00+08:00');
 // Controlled prices and denominator. Includes the 300750 reference/close case.
 const entries=Array.from({length:4000},(_,i)=>({code:i===0?'300750':String(600000+i)}));
 const roster={entries,rosterComplete:true,source:'sina-hs_a',fetchedAt:q+90000,coverage:{expectedTotal:entries.length}};
 const quotes=entries.map(({code},i)=>({code,priceBasis:'unadjusted',amountUnit:'CNY',quoteSource:'tencent',
  amount:50000,volume:1000,tradeDate:day,quoteAt:q,receivedAt:q+1000,pct:0,
  price:i===0?206.40:i===1?206.42:206.41,preClose:206.41}));
 const report={...auditClose(roster,quotes,day),roster};
 a.equal(report.summary.flat,4000);
 const file=path.join(dir,day+'.json');
 fs.writeFileSync(file,JSON.stringify(report));
 const state={closeSession:{day,archiveOnlyRead:true},marketClock:{trading:false}};
 const b=localCloseBreadth(state,dir);
 a.deepEqual([b.adv,b.dec,b.flat],[1,1,3998]);
 const ctx=localReviewContext(state,dir);
 a.equal(ctx.observations().next().value.pctChange,0);
 const keys=['day','quoteAt','knownAt','total','observed','adv','dec','flat'];
 const closeReceipt=Object.fromEntries(keys.map(k=>[k,b[k]]));
 const reply=observeCloseRegime(state,dir,{closeReceipt});
 a.equal(reply.analysis.breadth.down,1);
 a.equal(reply.analysis.breadth.up,1);
 a.equal(reply.analysis.breadth.flat,3998);
 a.equal(reply.analysis.usable,false);
 a.equal(reply.canTrade,false);
 a.equal(reply.canNotify,false);
 a.equal(observeCloseRegime(state,dir,{closeReceipt:{...closeReceipt,adv:0,dec:0,flat:4000}}),null);
 report.summary.flat=3998;
 fs.writeFileSync(file,JSON.stringify(report));
 a.equal(localCloseBreadth(state,dir),null);
});
