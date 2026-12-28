'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const req=require('node:module').createRequire(path.resolve('V6_BO/server.js'));
const T=req('./src/core/total-taskbook-closure-runtime.cjs'),R=req('./src/core/taskbook-real-verification-runtime.cjs'),L=req('./src/core/wb129-learning-ledger.cjs');
const root=process.cwd(),b=T.businessLoop(root),ctx=L.loadContext(root);
const {dates,bySym,syms}=ctx;
const fill=b.candidate.fillsDetail.find(f=>f.side==='BUY'),sym=fill.code,day=fill.tradingDay,i=dates.indexOf(day);
const next=dates[i+1], h5=dates[i+5], h3=dates[i+3];
const activeSyms=[sym,syms.find(s=>s!==sym)];
const review=(book,stocks=bySym,selection=syms)=>R.nextSessionReview(root,book,dates,stocks,selection);
const all=review(b);
const buys=b.candidate.fillsDetail.filter(f=>f.side==='BUY');
assert.equal(new Set(all.detail.map(r=>r.fillId)).size,buys.length);
let checked=0,unavailable=0,errors=0;
for(const row of all.horizonDetail){
 const m=buys.find(b=>b.id===row.fillId);
 for(const h of [1,3,5,10,20]){
  const target=dates[dates.indexOf(m.tradingDay)+h],w=row.windows[h];
  if(target===undefined){if(w.changePct!==null||w.status==='observed')errors++;unavailable++;continue;}
  const close=bySym.get(m.code).get(target).close;
  const raw=100*(close-m.price)/m.price;
  if(target!==w.targetDay||w.targetClose!==close||w.status!=='observed'||Math.abs(raw-w.changePct)>5.01e-7)errors++;
  checked++;
 }
}
const chain=R.freezeDailyCohorts(dates,activeSyms,bySym,ctx.input.splitDay);
const one=f=>({candidate:{fillsDetail:[f],reviewCount:0}});
const testCases=[];
const action = date => ({corporateAction:{type:'cash-and-shares',source:'isolated',netCashPerShare:0.5,
 shareMultiplier:1,referenceClose:140,publishedAt:date+'T09:00:00+08:00',cashDate:date,sharesAvailableDate:date}});
for(const [id,date,patch] of [
 ['control',next,{}],['suspended',next,{suspended:true}],['action',next,action(next)],
 ['not-final',next,{closed:false}],['adjusted',next,{priceBasis:'qfq'}],
 ['late',next,{knownAt:next+'T19:00:00+08:00',observedAt:next+'T19:00:00+08:00'}],
 ['time-reversed',next,{observedAt:next+'T14:00:00+08:00'}],['missing',next,null],
 ['action-day3',h3,action(h3)],['missing-day3',h3,null],
 ['bad-day',next,{}],['unknown-symbol',next,{}]]){
 const bars=new Map(bySym.get(sym)), data=new Map(bySym);data.set(sym,bars);
 if(patch===null)bars.delete(date);else bars.set(date,{...bars.get(date),...patch});
 const out={id,day:date};
 try{
  const f=id==='bad-day'?{...fill,tradingDay:'2026-07-19'}:id==='unknown-symbol'?{...fill,code:'000000'}:fill;
  const result=review(one(f),data,activeSyms).horizonDetail[0];
  out.windows=[1,3,5,10,20].map(n=>[n,result.windows[n].targetDay,result.windows[n].status,result.windows[n].changePct]);
 }catch(e){out.reviewError=e.message;}
 if(!['bad-day','unknown-symbol'].includes(id)){
  try{
   out.labels=[];
   for(const h of [1,5]){
    const r=R.maturedLabelsForDay(i+h,dates,activeSyms,data,chain);
    out.labels.push(...r.labels.filter(l=>l.symbol===sym&&l.horizon===h).map(l=>[l.horizonKind,h,l.status,l.returnPct]));
   }
  }catch(e){out.labelError=e.message;}
 }
 testCases.push(out);
}
const report={sha:cp.execFileSync('git',['rev-parse','HEAD']).toString().trim(),at:new Date(),node:process.version,
 candidate:true,input:ctx.feed.datasetId,
 scope:'WB122 frozen archive replay, simulated fills. Negative cases modify one cloned input record only. No production operations.',
 aggregate:{n:buys.length,checked,unavailable,errors,observed:all.horizonStats.map(h=>h.observed)},fill,next,h5,cases:testCases};
console.log(JSON.stringify(report,null,1));
assert.deepEqual([checked,unavailable,errors],[614,61,0]);
for(const c of testCases){
 assert.ok(!c.reviewError&&!c.labelError,JSON.stringify(c));
 for(const [n,target,status,value] of [...c.windows,...(c.labels||[]).map(([k,h,status,value])=>[h,k,status,value])]){
  const valid=c.id==='control'||c.id.endsWith('day3')&&n===1;
  assert.equal(status==='observed',valid,JSON.stringify([c.id,n,target,status]));
  assert.equal(value!==null,valid,JSON.stringify([c.id,n,target,value]));
 }
}
