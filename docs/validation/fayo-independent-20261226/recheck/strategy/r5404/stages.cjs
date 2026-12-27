'use strict';
// Historical receipt replays and expressly separated controls. No quote obtained or republished.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const P=p.join(process.env.FAYO_PRIVATE,'relay'),R=p.resolve(process.argv[2]),O=__dirname;
const req=require('node:module').createRequire(p.join(R,'V6_BO/server.js')),risk=req('./src/core/overnight-gap-risk-evaluation'),A=req('./src/core/auction-source-rows'),C=req('./src/core/quote-observation-view');
const get=f=>JSON.parse(fs.readFileSync(f)),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f)),hash=x=>sha(JSON.stringify(x));
const index=get(p.join(O,'inputs.json')),threshold=get(p.join(O,'threshold.json')),pin=index.pin;
const paths=['overnight-gap-risk-evaluation','auction-source-rows','learning-outcome-integrity','quote-observation-view','market-mechanism-risk'].map(n=>'V6_BO/src/core/'+n+'.js');
const src=n=>{const name='fayo-1149-'+n+'.json',f=p.join(R,'docs/validation',name);a.equal(H(f),index.sourceBytes[name]);return get(f)};
const cut=src('opening180'),day=cut.before.day,before=cut.before,after=cut.after,original=src('relay-ranking').strategy;
const at=(d,t)=>Date.parse(d+'T'+t+'+08:00'),quote=at(day,'09:25:00'),asOf=before.end;
const report={pin,readAt:new Date().toISOString(),source:Object.fromEntries(paths.map(f=>[f,H(p.join(R,f))])),input:H(p.join(O,'inputs.json')),thresholds:H(p.join(O,'threshold.json')),tapeStatus:{},receipts:{},controls:{}};
const groups=rows=>rows.reduce((a,k)=>(a[k]=(a[k]||0)+1,a),{});
a.equal(C.QUOTE_NOTIFY_MAX_AGE_MS,15000);a.equal(risk.ELEVATED_LOW_OPEN_PCT,-3);a.equal(risk.SIGNIFICANT_LOW_OPEN_PCT,-5);
function estimate(row,t,extra={}){
 const {code,preClose:prevClose,open}=row;
 return risk.evaluateOvernightGapRisk({code,tradeDate:new Date(t+28800000).toISOString().slice(0,10),phase:'auction-0925',asOf:t,knownAt:t,
 prevClose,openGapPct:(open-prevClose)/prevClose*100,openGapUnit:'percent',auctionEvidence:row,...extra});
}
function expected(pr,op){return op*100<=pr*95?'high':(op*100<=pr*97?'elevated':'low')}
const sealed=new Set(original.decisions.map(d=>d.code)),qfile=p.join(P,'bars.json');a.equal(H(qfile),index.privateBars);const q=get(qfile);
const originalTicks=A.auctionSourceRows(before.results,3,asOf);a.deepEqual(originalTicks.map(v=>v.code).sort(),before.accepted.slice().sort());
const tape=cut.liveCutoff,seen=[];
for(const x of tape.indicative){
 const phase=x.quoteAt<quote-300000?1:2;
 const visible=A.auctionSourceRows([],phase,x.knownAt,{day,indicativeObserved:[x]});
 const earlier=A.auctionSourceRows([],phase,x.knownAt-1,{day,indicativeObserved:[x]});a.equal(earlier.length,0);
 seen.push({code:x.code,phase,inSealed:sealed.has(x.code),registeredAt:x.knownAt,visible:visible.length,originalDelayMs:x.knownAt-x.quoteAt});
}
report.tapeStatus={scope:tape.scope,observed:tape.indicative.length,finalAtCutoff:tape.finalEvidence.length,originallyQualified:tape.qualifiedCandidates,probe:seen,shown:seen.filter(x=>x.visible).length,overlap:seen.filter(x=>x.inSealed).length};
a.equal(tape.finalEvidence.length,0);a.equal(tape.qualifiedCandidates,null);
const actual=[];
for(const r of before.results){
 a.equal(r.price,r.open);a(Math.abs(r.open*100-q[r.code][day].o)<1e-6);
 const s=originalTicks.find(x=>x.code===r.code);
 const res=estimate(s||r,asOf);a.equal(s!=null,res.status==='evaluated',r.code);
 const label=expected(q[r.code][day].p,q[r.code][day].o);
 if(s)a.equal(res.level,label);
 a.equal(res.canTrade,false);a.equal(res.canNotify,false);a.equal(res.probability,null);
 const orig=original.decisions.find(x=>x.code===r.code);
 const gate=risk.gateOpportunity(orig.score??null,res);a.equal(gate.opportunityScore,orig.score??null);
 actual.push({code:r.code,scope:orig.status,quoteAt:r.quoteAt,receivedAt:r.receivedAt,latency:r.receivedAt-r.quoteAt,atEvaluation:asOf-r.quoteAt,historyOnlyLabel:label,originalStatus:r.quoteFreshness,observed:!!s,native:res.level,admission:gate.allowOpportunityUpgrade,scoreUnchanged:true});
}
const validOnly=actual.filter(v=>v.observed),staleOnly=actual.filter(v=>!v.observed);
a.equal(validOnly.length,13);a(staleOnly.every(v=>v.latency>15000&&v.originalStatus==='stale'&&!v.admission));
const receipt={received:before.results.length,startedAt:before.start,stockSnapshotAt:before.end,canTrade:false,canNotify:false};
function declared(rows,t=asOf) {return risk.declaredOpeningRisk({positions:before.codes.map(code=>({code})),rows,now:t,tradeDate:day,receipt:{...receipt,received:rows.length}})}
const unannotated=declared(before.results),annotated=declared(before.results.map(r=>({...r,priceBasis:'unadjusted'})));
a.equal(unannotated.rows.length,0);a.deepEqual(annotated.rows.map(r=>r.code).sort(),before.accepted.slice().sort());
a.equal(declared(before.results,quote+60000),null);
const overlapAfter=after.codes.filter(c=>sealed.has(c));a.equal(overlapAfter.length,0);
report.receipts={testedAt:asOf,observed:validOnly.length,unknown:staleOnly.length,observedRisk:groups(validOnly.map(v=>v.native)),excludedRetrospective:groups(staleOnly.map(v=>v.historyOnlyLabel)),rawBasisDeclarations:before.results.filter(r=>r.priceBasis!=null).length,declaredAccountPathUnderControl:{withoutBasis:unannotated.rows.length,withBasis:annotated.rows.length,assumedHeldUniverseOnly:true},lateSample:{start:after.start,rows:after.rows.length,sameStocks:overlapAfter.length},actual};
const h=p.join(P,'threshold.json');a.equal(H(h),threshold.privateCases);
const test=get(h),rankingControls=[],exact=[],summary=[];let priorUnknown=0,knownPriorUnchanged=0;
function publicFixture(v,step=0,dayOverride=null){
 const d=dayOverride??v.day,code=v.code,preClose=v.ref/100,open=(v.open+step)/100,t=at(d,'09:25:10');
 const z={code,tradeDate:d,quoteSource:'tencent',quoteAt:t-4000,receivedAt:t-1000,preClose,price:open,open,volume:10000,amount:10000*open,priceBasis:'unadjusted'};
 const [row]=A.auctionSourceRows([z],3,t);a(row,v.code);
 return {row,t};
}
for(const v of test){
 const {row,t}=publicFixture(v),res=estimate(row,t),level=expected(v.ref,v.open);
 a.equal(res.level,level,v.code+' '+v.day+' '+res.reason);
 const gate=risk.gateOpportunity(92,res);a.equal(gate.opportunityScore,92);a.equal(gate.allowOpportunityUpgrade,level!=='high');
 const fraction=estimate(row,t,{openGapPct:undefined,openGap:(row.open-row.preClose)/row.preClose,openGapUnit:'fraction'});
 a.equal(fraction.level,level);
 summary.push([v.kind,level,gate.allowOpportunityUpgrade]);
 if(v.eq3||v.eq5){
  const cases=[];
  for(const step of [-1,0,1]){const {row:z,t:now}=publicFixture(v,step);const g=estimate(z,now);
   a.equal(g.level,expected(v.ref,v.open+step));cases.push({fen:step,level:g.level,gapPct:g.openGapPct})}
  exact.push({code:v.code,day:v.day,percent:v.eq3?-3:-5,cases});
 }
}
for(const c of before.codes){
 const v=q[c][day],d=original.day,now=at(d,'15:00:00');
 const beforeClose={code:c,phase:'pre-close',tradeDate:d,asOf:now,knownAt:now,prevClose:v.p/100};
 const base=risk.evaluateOvernightGapRisk(beforeClose),mutated=risk.evaluateOvernightGapRisk({...beforeClose,openPrice:v.o/100,openGapPct:100*(v.o-v.p)/v.p,openGapUnit:'percent'});
 if(base.level==='unknown'&&!risk.gateOpportunity(92,base).allowOpportunityUpgrade)priorUnknown++;
 if(hash(base)===hash(mutated))knownPriorUnchanged++;
}
a.equal(priorUnknown,50);a.equal(knownPriorUnchanged,50);
report.controls={allActiveClocksAndAmountsSyntheticExceptNativeReceipts:true,preCloseUnknown:priorUnknown,priorUnchangedWithFutureGap:knownPriorUnchanged,syntheticClockComparisons:summary.length,percentageAndFractionIdentical:summary.length,summary:groups(summary.map(r=>r[0]+'-'+r[1])),highRiskBlocksUpgrade:summary.filter(v=>!v[2]).length,exact};
const s=originalTicks.find(r=>r.code==='600719'),clock=s.quoteAt;
const sensitivity=[];
for(const [name,t,row,extra] of [
 ['validAtOriginalClock',asOf,s],['at15s',clock+15000,s],['past15s',clock+15001,s],['wrongSymbol',asOf,{...s,symbol:'600000'}],['wrongObservationDay',asOf,{...s,day:'2026-12-18'}],['wrongDeclaredDay',asOf,{...s,tradeDate:'2026-12-18'}],['differentMarket',asOf,{...s,eastmoneyMarketId:0}],['futureSourceAt',asOf,{...s,sourceAt:asOf+1}],['knownInFuture',asOf,{...s,knownAt:asOf+1}],['conflict',asOf,{...s,priceConflict:true}],['futureReceipt',asOf,{...s,receivedAt:asOf+1}],['previousWeek',asOf,{...s,quoteAt:clock-3*86400000}],['inconsistentOpen',asOf,{...s,open:s.price+.01}],['afterWindow',quote+60000,s],['postWithOldInput',at(day,'09:30:02'),s,{phase:'post-open',openPrice:s.open,postOpenEvidence:s,auctionEvidence:undefined}]
 ]){
 const r=estimate(row,t,extra);sensitivity.push({name,selector:A.auctionSourceRows([row],3,t).length,level:r.level,reason:r.reason});
}
report.controls.source=sensitivity;
const valid=s,basepx=valid.open,ct=at(day,'09:45:00');
const post={...valid,source:'tencent',knownAt:ct,quoteAt:ct-1000,receivedAt:ct-500,price:basepx-.01,priceBasis:'unadjusted',tradeDate:day};
const last=estimate(valid,asOf);
const postControl=(extra={})=>risk.evaluateOvernightGapRisk({code:valid.code,tradeDate:day,phase:'post-open',asOf:ct,knownAt:ct,prevClose:valid.preClose,openPrice:basepx,openGapPct:last.openGapPct,openGapUnit:'percent',previous:last,postOpenEvidence:post,...extra});
const validPost=postControl();a.equal(validPost.status,'evaluated',validPost.reason);a.equal(validPost.category,'intraday-adverse');
const postControls=[];
for(const [name,x] of Object.entries({same:{},auctionReused:{auctionEvidence:valid},wrongStock:{previous:{...last,code:'600868'}},changedOpening:{previous:{...last,evidence:{...last.evidence,observedOpen:last.evidence.observedOpen+.01}}},reversed:{previous:validPost},receiptFuture:{postOpenEvidence:{...post,receivedAt:ct+1}},postCutoff:{asOf:at(day,'10:00:01')},incorrectFade:{factors:{maxFadeFromOpenPct:-8}}})){
 const v=postControl(x);a.equal(v.status==='evaluated',name==='same');postControls.push({name,status:v.status,category:v.category,level:v.level,reason:v.reason});
}
report.controls.post=postControls;
report.scope=['13 genuine contemporaneous opening observations are re-evaluated using their old timestamps. They are observations, not forecasts or private account positions. All other quotes stay unknown at that cutoff. The separate 09:27 sample has no overlapping stock.','Direct application of the V6_BO selector, evaluator and score gate only. The original account reader requires explicit basis and an owner declaration, unavailable in these compact rows. Its count is shown only under hypothetical holdings and a controlled price-basis toggle.','Exact price boundaries from separate historical controls. All synthetic receipt clocks, small price perturbations and synthetic post-open ticks remain segregated. No genuine 09:45 observation is inferred.'];
fs.writeFileSync(p.join(O,process.argv[3]??'stages.json'),JSON.stringify(report,null,2)+'\n');console.log(report.controls.summary,sensitivity.map(r=>[r.name,r.selector,r.level]),report.tapeStatus.shown);
