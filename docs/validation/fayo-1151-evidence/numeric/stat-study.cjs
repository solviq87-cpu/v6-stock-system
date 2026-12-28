// 42.b. Run under Node 22 at a repository containing both pinned commits.
// The WB122 cross-section, split, 1-day labels, costs and 3-day ledger come
// from the native archive and modules. No live requests or order submission.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync:exec}=require('node:child_process'), {createHash}=require('node:crypto');
const sha=b=>createHash('sha256').update(b).digest('hex');
const run=(cmd,args,extra={})=>exec(cmd,args,{maxBuffer:240*1024*1024,env:{...process.env,GIT_NO_LAZY_FETCH:'1'},...extra});
const current='7b30a02ad046ec3361b21680e548c22ad793abe3';
const independent='c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52';
const cited={};
const raw=(ref,f)=>{const b=run('git',['show',ref+':'+f]);cited[ref+':'+f]=sha(b);return b};
const historic=f=>JSON.parse(raw(independent,'docs/validation/fayo-independent-20261226/recheck/strategy/'+f));
const action=historic('action-source.json'), alignment=historic('raa52/alignment.json');
const affected=new Set(action.events.map(e=>e.day));
const arch=run('git',['archive',current,'V6_BO/src','V6_BO/config','V6_BO/strategies','V6_BO/scripts',':(glob)V6_BO/*.js','V6_BO/package.json','docs/validation/fayo-wb12*json']);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-42b-'));
const avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const npos=xs=>xs.filter(x=>x>0).length;
const rounded=x=>x==null?null:Number(x.toFixed(6));
const clean=x=>JSON.parse(JSON.stringify(x,(k,v)=>typeof v==='number'?rounded(v):v));
try {
 run('tar',['-xf','-','-C',root],{input:arch});
 const get=n=>{const f='V6_BO/src/core/'+n;assert(fs.readFileSync(path.join(root,f)).equals(raw(current,f)));return require(path.join(root,f))};
 const E=get('wb129-research-evidence.cjs'),C=get('total-taskbook-closure-runtime.cjs');
 const R=get('factor-redundancy.js'), S=get('research-stats-validity.js');
 const A=E.loadEvidenceArchives(root), defs=E.factorFormulaRegistry(A), frame=E.buildFrozenPanels(A,defs);
 const ids=defs.definitions.map(d=>d.id),ic=E.dailyCrossSectionRankIC(frame,ids);
 const fit=E.fitTrainingOnly(ic,ids,1,frame.split,A.files.wb122.sha256);
 const factors=fit.retainedFactorIds, days=frame.panels.slice(frame.split), symbols=A.wb122.stocks.map(s=>s.symbol);
 const business=C.businessLoop(root), ledger=business.fixedHorizon;
 const arm=E.ablationNetGain(frame,fit,factors,1,business).variants.withCandidateFactor;
 assert.equal(A.files.wb122.sha256,alignment.archive);
 assert.equal(days.length,109);assert.equal(symbols.length,24);assert.equal(factors.length,4);
 assert(Object.values(fit.fitDays).flat().every(day=>frame.dates[frame.dates.indexOf(day)+1]<days[0].day));
 const bps=arm.costRatePerRebalance*10000;
 assert.equal(rounded(bps),ledger.candidate.feeBps*2+ledger.candidate.sellTaxBps);
 // Freeze every list using contemporaneous feature values only. Verify against
 // the independent exact-integer membership digest, including the last unpriced day.
 const rank=days.map(p=>{
   const r=E.syntheticScores(p.rows,factors,fit.orientation,fit.weights);
   const {weights,tiedBoundary}=R.frozenTopKSelection(r.scores,3);
   assert.equal(tiedBoundary,false);assert.equal(r.rows.length,symbols.length);
   assert.deepEqual(r.rows.map(x=>x.symbol),symbols);
   const members=r.rows.flatMap((x,i)=>weights[i]>0?[{symbol:x.symbol,w:weights[i]}]:[]);
   assert.equal(members.length,3);return members;
 });
 const membership=sha(JSON.stringify(rank));assert.equal(membership,alignment.membership.withCandidateFactor.sha);
 const panels=[];
 for(let j=0;j<days.length;j++){
   const p=days[j],target=p.targetDates[1],codes=new Set(rank[j].map(x=>x.symbol));
   if(!target){assert.equal(j,days.length-1);assert(p.rows.every(r=>r.labels[1]===null));continue;}
   assert.equal(target,days[j+1].day);
   const records=p.rows.map(r=>{
     assert.equal(r.targetDates[1],target);assert(Number.isFinite(r.labels[1]));
     const bars=frame.bySym.get(r.symbol), a=bars.get(p.day), b=bars.get(target);
     assert.equal(r.labels[1],b.close/a.close-1);
     return {code:r.symbol,selected:codes.has(r.symbol),net:10000*r.labels[1]-bps,volume:a.volume,proxyAmount:a.close*a.volume,board:r.board};
   });
   const top=records.filter(x=>x.selected), ctrl=records.filter(x=>!x.selected);
   const topNet=avg(top.map(x=>x.net)), rest=avg(ctrl.map(x=>x.net)), equal=avg(records.map(x=>x.net));
   assert.equal(arm.days[j].day,p.day);assert.equal(arm.days[j].grossReturnPct,rounded((topNet+bps)/100));
   assert(Math.abs(equal+bps-days[j+1].marketProxyReturn*10000)<1e-7);
   // Liquidity sensitivity (turnover proxy = volume * close). Matched only
   // among same-day unselected names on the same board. Missing matches stay null.
   const matched=top.map(x=>{
     const pool=ctrl.filter(y=>y.board===x.board&&y.proxyAmount>0);
     if(!pool.length||x.proxyAmount<=0)return null;
     const dist=y=>Math.abs(Math.log(y.proxyAmount/x.proxyAmount));
     const y=[...pool].sort((a,b)=>dist(a)-dist(b)||a.code.localeCompare(b.code))[0];
     return {treated:x.code,peer:y.code,delta:x.net-y.net};
   });
   panels.push({day:p.day,target,selected:[...codes],topNet,equal,rest,vsMarket:topNet-equal,vsRest:topNet-rest,
     positiveN:npos(top.map(x=>x.net)),positiveButNoExcess:top.filter(x=>x.net>0&&x.net<=equal).length,
     flaggedAction:affected.has(target),matched,records});
 }
 assert.equal(arm.days.length,panels.length);
 function paired(a){
   const interval=S.pairedClusterInterval(a),nw=S.neweyWest(a.map(r=>r.delta));
   if(interval.status==='ok'&&nw.status==='ok'&&interval.rows===interval.clusters)
     assert(Math.abs(nw.mean-interval.meanDelta)<1e-6);
   return {cluster:interval,hac:nw.status==='ok'?{mean:nw.mean,lags:nw.lags,se:nw.hacSE,
      approx95:[nw.mean-1.96*nw.hacSE,nw.mean+1.96*nw.hacSE]}:nw};
 }
 function summarize(xs){
   assert(xs.length);
   const topPositive=xs.filter(p=>p.topNet>0);
   const m=key=>avg(xs.map(p=>p[key]));
   const peers=xs.map(p=>({day:p.day,pairs:p.matched.filter(Boolean)})).filter(r=>r.pairs.length);
   return {first:xs[0].day,last:xs.at(-1).day,n:xs.length,netTop3Bp:m('topNet'),netEqual24Bp:m('equal'),netUnselected21Bp:m('rest'),
     individualPositive:xs.reduce((n,p)=>n+p.positiveN,0),individualPositiveNoExcess:xs.reduce((n,p)=>n+p.positiveButNoExcess,0),
     top3PositiveDays:topPositive.length,positiveWhenBasketRose:topPositive.filter(p=>p.equal>0).length,
     positiveButDidNotBeatBasket:topPositive.filter(p=>p.vsMarket<=0).length,
     pairedVsEqual24:paired(xs.map(p=>({day:p.day,delta:p.vsMarket}))),
     pairedVsUnselected21:paired(xs.map(p=>({day:p.day,delta:p.vsRest}))),
     liquiditySameBoard:{pairs:peers.reduce((n,r)=>n+r.pairs.length,0),unmatched:3*xs.length-peers.reduce((n,r)=>n+r.pairs.length,0),
       paired:paired(peers.map(r=>({day:r.day,delta:avg(r.pairs.map(p=>p.delta))})))}
    };
 }
 const permRows=panels.flatMap(p=>p.records.map(x=>({stratum:p.day,group:x.selected?'treat':'control',value:x.net})));
 const perm=S.conditionalPermutation(permRows,{perms:1000,seed:168});
 assert.equal(perm.status,'ok');assert(Math.abs(perm.observed-avg(panels.map(p=>p.vsRest)))<1e-7);
 const split=days[Math.floor(days.length/2)].day;
 const check=panels.filter(p=>p.target<split), holdout=panels.filter(p=>p.day>=split);
 assert.equal(check.length+holdout.length+1,panels.length);
 // In addition to the same-basket control, align the independent published
 // Shenzhen Composite return series by target day, not signal day. No raw
 // quote receipts, constituent rows or product credentials are exported.
 const external=raw(independent,'docs/validation/fayo-independent-20261226/recheck/market/style-daily.csv').toString().trim().split(/\r?\n/);
 const names=external.shift().split(',');
 const index399106=names.indexOf('399106');assert(index399106>0&&names[0]==='day');
 const szse=new Map(external.map(line=>{
   const cells=line.split(',');assert(cells.length===names.length&&cells[index399106].length&&Number.isFinite(+cells[index399106]));
   return [cells[0],+cells[index399106]*100];
 }));
 assert.equal(szse.size,84);assert.equal(szse.size,external.length);
 const onExchange=panels.filter(p=>szse.has(p.target));assert.equal(onExchange.length,szse.size);
 const againstSzse=xs=>{
   const positives=xs.filter(p=>p.topNet>0);
   const aligns=xs.map(p=>({day:p.day,delta:p.topNet-(szse.get(p.target)-bps)}));
   return {startTarget:xs[0].target,endTarget:xs.at(-1).target,n:xs.length,topNetPositive:positives.length,
    netPositiveAndSZSEUp:positives.filter(p=>szse.get(p.target)>0).length,
    netPositiveButLaggedEqualCostSZSE:positives.filter(p=>p.topNet<=szse.get(p.target)-bps).length,excess:paired(aligns)};
 };
 const exchangeGauge={scope:'Same target dates, same 21 bp charge on both arms. 399106 is a Shenzhen index, a sensitivity check only for the mixed Shanghai-Shenzhen stock set. Not a traded index fund.',
   allMatched:againstSzse(onExchange),later:againstSzse(onExchange.filter(p=>p.day>=split))};
 const archiveScope=d=>({fees:[d.feeBps,d.sellTaxBps],horizon:d.holdDays,closed:d.closedTrades,early:d.earlyExitCount,
   netPositive:d.closedTradeDetails.filter(t=>t.netPnl>0).length,netProfit:d.realizedPnl,initial:d.initialCash,
   finalEquity:d.finalEquity,open:d.openPositionsAtEnd,feesTotal:d.feeTotal,denied:d.constraintCount,dayCount:d.sampleDays});
 const ca=ledger.candidate,cb=ledger.baseline;
 assert(!ledger.canTrade&&!ledger.productionWeightsChanged&&!ledger.performanceCertified);
 const index=new Map(frame.dates.map((d,i)=>[d,i]));
 function trades(d){
  assert(d.auditOk&&d.executionMode==='paper-simulated'&&!d.fillsAreRealTrades&&!d.earlyExitCount&&d.holdDays===3);
  assert.equal(d.feeBps,ca.feeBps);assert.equal(d.sellTaxBps,ca.sellTaxBps);
  assert.equal(d.initialCash,ca.initialCash);
  const t=d.closedTradeDetails.map(r=>{
   const i=index.get(r.buyDay),j=index.get(r.sellDay);
   assert.equal(j-i,r.holdDays);assert(r.holdDays>=3);
   const bars=frame.bySym.get(r.code);
   assert.equal(r.buyPrice,bars.get(r.buyDay).open);assert.equal(r.sellPrice,bars.get(r.sellDay).open);
   const cents=x=>Math.round(100*x);
   const initial=cents(r.buyPrice*r.shares),sale=cents(r.sellPrice*r.shares);
   const bf=Math.round(initial*d.feeBps/10000),sf=Math.round(sale*d.feeBps/10000)+Math.round(sale*d.sellTaxBps/10000);
   assert.equal(bf,cents(r.buyFee));assert.equal(sf,cents(r.sellFee));
   assert.equal(sale-initial-bf-sf,cents(r.netPnl));
   return {code:r.code,day:r.buyDay,end:r.sellDay,netBp:10000*(sale-initial-bf-sf)/(initial+bf),netCents:cents(r.netPnl)};
  });
  assert.equal(t.length,d.closedTrades);assert.equal(t.reduce((s,r)=>s+r.netCents,0),Math.round(d.realizedPnl*100));return t;
 }
 const tradesA=trades(ca),tradesB=trades(cb);
 const daily=days.map((p,i)=>{
   const pnl=d=>{const y=d.equityCurve[i];assert.equal(y.day,p.day);assert(Number.isFinite(y.equity));
    return 10000*(y.equity/(i?d.equityCurve[i-1].equity:d.initialCash)-1)};
   const a=pnl(ca),b=pnl(cb);return {day:p.day,signalNetBp:a,rotationNetBp:b,delta:a-b};
 });
 const matched=tradesA.flatMap(a=>{
   const cs=tradesB.filter(b=>b.day===a.day&&b.end===a.end);
   if(!cs.length)return [];
   const base=avg(cs.map(b=>b.netBp));
   return [{day:a.day,end:a.end,code:a.code,netBp:a.netBp,benchmarkBp:base,delta:a.netBp-base}];
 });
 const groupDays=Array.from(new Set(matched.map(x=>x.day))).map(day=>({day,delta:avg(matched.filter(x=>x.day===day).map(x=>x.delta))}));
 const output={condition:'42.b',current,independent,cited,scope:{
  basis:'WB122 original historical cross-section; unadjusted daily prices. All monetary returns below are in basis points unless explicitly money or cents. Frequency is one day. No blind prospective sample, no full-market coverage or live execution.',
  selection:'Use original split and native H1 fit/holdout. 3 frozen top ranks vs contemporary 24-name equal-weight universe and 21 unselected. Same modeled two-way cost. Count successful selections descriptively and estimate unconditional paired excess, not just winners.',
  stress:'No post-outcome re-ranking. Half split uses existing native mid-point and purges one cross-boundary label. For previously identified corporate actions omit entire affected target sessions separately. Liquidity match is same board and nearest turnover proxy, with replacement, not proof of matched firms or exposure.',
  tests:'Calendar day is the unit. Student intervals do not prove independence; paired Newey-West limits are asymptotic. Permutation conditional on calendar day assumes exchangeability, not checked. Sensitivity checks are descriptive, no claim of a positive edge or strategy change.',
  ledger:'Independent secondary check on the native three-session paper ledger: different strategy, real archived prices, simulated fills with integer cent fee audit. Starts rotated instead of market benchmark. Open positions only valued. Equity deltas include idle days, unlike exact entry-exit matched closed trades.',
  cautions:'The WB122 sample and the held-out windows had previously been inspected. The source declaration does not recover contemporaneous receipt clocks. No transfer to central frozen picks or the 12/18 relay analysis.'},
  fit:{raw:A.files.wb122.sha256,factors,fitDays:fit.fitDayCounts,trainedThrough:frame.dates[frame.split-2],lastTrainingTarget:frame.dates[frame.split-1],start:days[0].day,split,periods:days.length,
  membership,unobserved:days.at(-1).day,feeBp:bps,neverRebalancedLive:true},
  exchangeGauge,all:summarize(panels),validation:summarize(check),later:summarize(holdout),
  actionDaysExcluded:summarize(panels.filter(p=>!p.flaggedAction)),omittedActions:panels.filter(p=>p.flaggedAction).map(p=>p.target),permutation:perm,
  threeDayPaper:{candidate:archiveScope(ca),control:archiveScope(cb),equityDailyDelta:paired(daily),matchedEntries:matched.length,
   unmatched:tradesA.length-matched.length,successfulMatched:matched.filter(x=>x.netBp>0).length,
   positiveButDidNotBeatControl:matched.filter(x=>x.netBp>0&&x.delta<=0).length,exactMatchedDaily:paired(groupDays),closedA:tradesA,closedB:tradesB,daily,matched},
  panels:panels.map(({records,...x})=>x)};
 console.log(JSON.stringify(clean(output),null,2));
} finally {fs.rmSync(root,{recursive:true,force:true});}
