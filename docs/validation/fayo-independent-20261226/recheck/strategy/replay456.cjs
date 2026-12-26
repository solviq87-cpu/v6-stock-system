'use strict';
// Read only. Use the original ledger, independently recompute prices from integer fen and the whole exchange calendar.
// Quantities are descriptive only. No assignment of a new clock, no recording or promotion.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const L=req('./src/core/wb129-learning-ledger.cjs'),F=req('./src/core/forward-signal-observer.js');
const read=p=>fs.readFileSync(path.resolve('..',p)),digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const hist='docs/validation/fayo-unified-20261226/proof/forward-60/historical/replay.json';
const A=JSON.parse(read(hist));
for(const [p,h] of Object.entries(A.sha256))assert.equal(digest(read(p)),h,p);
const X=JSON.parse(read('docs/validation/fayo-wb122-real-market-input-20261225.json'));
const days=X.tradeDates.slice(X.splitDay);
const head=days[0],end=days.at(-1);
const C=[2026,2027].flatMap(y=>req('./config/research-calendar-'+y+'.json').sessions.filter(r=>r.open&&r.date>=head).map(r=>r.date));
assert.deepEqual(C.slice(0,109),days);
const sums=a=>a.reduce((s,b)=>s+b,0),mean=a=>a.length?sums(a)/a.length:null;
const stats=(a)=>({observed:a.length,positive:a.filter(x=>x>0).length,zero:a.filter(x=>x===0).length,negative:a.filter(x=>x<0).length,meanGrossPct:mean(a)});
const H=[1,5,20,60],codes=X.stocks.map(s=>s.symbol),B=new Map();
const cents=x=>{const v=Math.round(x*100);assert.ok(Math.abs(v/100-x)<1e-10);return v};
for(const s of X.stocks){
 const b=new Map(s.bars.map(r=>[r.date,r]));
 assert.equal(b.size,s.bars.length);
 for(const d of days){const r=b.get(d);assert.ok(r.priceBasis==='unadjusted'&&r.closed&&r.volume>0);assert.equal(r.knownAt,d+'T15:00:00+08:00');assert.equal(r.knownAt,r.observedAt);assert.ok(!Object.hasOwn(r,'corporateAction'));B.set(s.symbol+'@'+d,cents(r.close));}
}
const queue=days.filter((_,i)=>i%6===0).flatMap(d=>codes.map(symbol=>({d,symbol,id:'WB129-'+d+'-'+symbol})));
const ctx=L.loadContext('..'),q=L.frozenSignalQueue(ctx);
assert.deepEqual(q.signals.map(s=>s.signalId),queue.map(s=>s.id));
const count=(o,k)=>o[k]=(o[k]||0)+1;
let n=0,lateFreeze=0,daily=[],last,final={};
const matured=Object.fromEntries(H.map(h=>[h,new Set()]));
for(const [i,d] of days.entries()){
 const row=A.daily[i],expected=queue.filter(s=>s.d<=d);
 const view=L.forwardForDay(ctx,q,d);
 assert.equal(view.asOf,d);assert.equal(row.asOf,d);assert.equal(view.records.length,expected.length);
 assert.equal(row.records,expected.length);assert.equal(row.version,ctx.reports[i].version.versionId);
 assert.equal(row.returnSha256,digest(JSON.stringify(view)));assert.equal(row.cohortFingerprint,view.cohortFingerprint);assert.equal(row.marketFingerprint,view.marketFingerprint);
 assert.ok(!view.canTrade&&!view.verifiedLive&&!view.executionSimulated&&!view.prospectiveCertified);
 const today={asOf:d};
 for(const [j,h]of H.entries()){
  const statuses={},rets=[];let added=0;
  for(const [k,x]of expected.entries()){
    const r=view.records[k],w=r.windows[j];
    assert.equal(r.signalId,x.id);assert.equal(r.symbol,x.symbol);assert.equal(r.signalDate,x.d);
    assert.equal(r.forwardRegistration.protocolHash,F.FORWARD_PROTOCOL_HASH);
    assert.equal(r.forwardRegistration.frozenAt,view.observedAt+1000);
    const b=B.get(x.symbol+'@'+x.d),t=C[C.indexOf(x.d)+h];assert.ok(t);
    assert.equal(cents(r.baselineClose),b);assert.equal(w.tradingDays,h);assert.equal(w.targetDate,t<=end?t:null);
    const status=t>end?'calendar-incomplete':t>d?'pending':'observed';assert.equal(w.status,status);count(statuses,status);n++;
    if(status==='observed'){
      assert.ok(r.forwardRegistration.frozenAt>Date.parse(t+'T15:00:00+08:00'));lateFreeze++;
      const e=B.get(x.symbol+'@'+t),v=(e-b)*100/b;
      assert.ok(Math.abs(v-w.priceReturnPct)<1e-10);rets.push(v);
      if(!matured[h].has(x.id)){assert.equal(t,d);matured[h].add(x.id);added++}
    }else assert.equal(w.priceReturnPct,null);
    if(h===60&&d===end){
     const a=A.rows[k];assert.deepEqual([a.signalId,a.signalDate,a.symbol,a.status,a.targetDate,a.priceReturnPct,a.postHocCalendarTargetOnly],[x.id,x.d,x.symbol,status,w.targetDate,w.priceReturnPct,t]);
     assert.equal(a.endClose,t<=end?B.get(x.symbol+'@'+t)/100:null);assert.equal(a.baselineClose,b/100);
    }
  }
  const m=view.groups[0].windows[j];
  assert.equal(m.observedCount,rets.length);assert.equal(m.unobservedCount,expected.length-rets.length);
  assert.equal(matured[h].size,rets.length);
  if(rets.length)assert.ok(Math.abs(m.meanPriceReturnPct-mean(rets))<1e-10);else assert.equal(m.meanPriceReturnPct,null);
  if(h===60){assert.deepEqual(row.statuses,statuses);assert.equal(row.newlyMatured,added)}
  if(d===end)final[h]={...stats(rets),days:matured[h].size/24,incomplete:expected.length-rets.length,notYetDueOnLaterCalendar:expected.filter(s=>C[C.indexOf(s.d)+h]>end).length};
  today[h]=added;
 }
 daily.push(today);last=view;
}
const lines=['asOf,h1_added,h5_added,h20_added,h60_added',...daily.map(o=>[o.asOf,...H.map(h=>o[h])].join(','))];
const summary={source:hist,sha256:digest(read(hist)),compared:A.pinned,head:'362a0802b64468a437e8b1f29bafefee45adb5f1',sourceChecks:Object.keys(A.sha256).length,first:head,end,versions:new Set(A.daily.map(q=>q.version)).size,days:days.length,queue:queue.length,stocks:codes.length,windowsCheckedAcrossReports:n,afterTargetFreezeObservationsIncludingRepeat:lateFreeze,declaredAtClose:B.size,declaredCorporateAction:0,posthocCalendar2027:req('./config/research-calendar-2027.json').firstObservedAt,posthocOnlyNewestTargets:Object.fromEntries(H.map(h=>[h,C[C.indexOf(end)+h]])),final,certifiedForwardCount:0,canTrade:false,promoted:false,warning:'Gross unadjusted close changes. No archived company-action coverage. Frozen after each observed close in retrospective replay. Ex-date sensitivity is in actions.json.'};
const O=process.argv[2];fs.writeFileSync(path.join(O,'replay456.json'),JSON.stringify(summary,null,2)+'\n');
fs.writeFileSync(path.join(O,'replay456-additions.csv'),lines.join('\n')+'\n');
console.log(summary)
