'use strict';
// Repository-external research driver for the frozen original30.b plan.
// Reads only the twelve mainline-supplied existing archive copies. No fetch,
// production, notifications, accounts, formal configuration or ledger writes.
const fs=require('node:fs'),crypto=require('node:crypto');
const root='/workspace/rerun-consumers',out='/workspace/recovery-evidence/dat-breadth-review';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const planPath=out+'/RECOVERY_30B_PLAN.json',planRaw=fs.readFileSync(planPath),plan=JSON.parse(planRaw);
if(sha(planRaw)!=='a2b92d1cb94fb86daea37a096de39cee4b73880ada3994bfbc47d36e18e63bf7')throw Error('Frozen plan identity mismatch');
const mappingPath='/workspace/recovery-evidence/dabanke-existing-originals-readout.json',mappingRaw=fs.readFileSync(mappingPath),mapping=JSON.parse(mappingRaw);
const sourcePath=root+'/V6_BO/src/core/observed-market-regime.js',sourceRaw=fs.readFileSync(sourcePath);
const {projectRecoveryOrder,projectRecoveryResearchCandidate}=require(sourcePath);
const calendar=plan.sourceWindow.tradeDates,asOf='2026-12-15',asOfMs=Date.parse('2026-12-15T07:30:00Z');
const cnDay=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<=asOfMs;
const records=[];
for(const day of calendar){
 const file=mapping.find(r=>r.path.endsWith('/dabanke-'+day+'.json')||r.path.endsWith('/dabanke-'+day.replaceAll('-','')+'.json'));
 if(!file)throw Error('Mainline original mapping missing '+day);
 const raw=fs.readFileSync(file.path);if(raw.length!==file.size||sha(raw)!==file.sha256)throw Error('Original bytes mismatch '+day);
 const d=JSON.parse(raw),i=d.index,r=i?.distribution,issues=[];
 const expectedUrl='https://www.dabanke.com/index-'+day.replaceAll('-','')+'.html';
 const revision=sha(Buffer.from(JSON.stringify([d.day,d.mode,d.index,d.pocket,d.disclosures],(k,v)=>k==='knownAt'?undefined:v))).slice(0,16);
 if(d.version!==1||d.day!==day||d.mode!=='收盘')issues.push('archive-day-version-or-mode');
 if(revision!==d.revision)issues.push('collector-revision-mismatch');
 if(i?.day!==day||i?.mode!=='收盘'||i?.url!==expectedUrl||i?.source!=='打板客连板复盘')issues.push('index-identity');
 if(!r||r.day!==day||r.kind!=='market-distribution'||r.scope!==plan.sourceIdentity.expectedScope||r.source!==plan.sourceIdentity.source)issues.push('distribution-identity');
 const close=Date.parse(day+'T15:00:00+08:00');
 if(!stamp(i?.knownAt)||i.knownAt<close||!stamp(r?.knownAt)||r.knownAt!==i?.knownAt||!stamp(r?.quoteAt)||r.quoteAt<close||cnDay(r.quoteAt)!==day||r.knownAt<r.quoteAt||!stamp(d.knownAt)||d.knownAt<i.knownAt)issues.push('original-clock');
 const keys=['observed','total','adv','dec','flat','upLimit','downLimit'];
 if(!r||!keys.every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||r.observed<1||r.total<r.observed||r.adv+r.dec+r.flat!==r.observed)issues.push('count-partition');
 const bins=r?.buckets||{},upKeys=['limit_up','over_7','up_5_7','up_3_5','up_0_3'],downKeys=['limit_down','below_7','down_5_7','down_3_5','down_0_3'];
 const sum=ks=>ks.reduce((n,k)=>n+bins[k],0);
 if(Object.keys(bins).length!==11||![...upKeys,...downKeys,'flat'].every(k=>Number.isSafeInteger(bins[k])&&bins[k]>=0)||sum(upKeys)!==r?.adv||sum(downKeys)!==r?.dec||bins.flat!==r?.flat||bins.limit_up!==r?.upLimit||bins.limit_down!==r?.downLimit)issues.push('buckets');
 const valid=!issues.length,n=valid?r.observed:null,m=valid?r.total-n:null,net=valid?r.adv-r.dec:null;
 records.push({day,path:file.path,bytes:raw.length,sha256:sha(raw),collectorRevision:d.revision,recomputedRevision:revision,topKnownAt:d.knownAt,indexKnownAt:i?.knownAt,originalUrl:expectedUrl,distribution:r,valid,issues,
  derived:valid?{netAdvancers:net,observedNetBreadth:net/n,unobserved:m,reportedCoverage:n/r.total,declaredFullNetInterval:[(net-m)/r.total,(net+m)/r.total],observedSign:Math.sign(net),wholeDeclaredSignRobust:net>m?'positive':net< -m?'negative':'unresolved'}:null,_archive:d});
}
const makeRow=(rec,value,scope,unit)=>({date:rec.day,value,knownAt:cnDay(rec.indexKnownAt),originalKnownAtMs:rec.indexKnownAt,source:'打板客收盘涨跌分布',version:'original-file-sha256:'+rec.sha256,scope,unit,receiptHash:rec.sha256});
const breadthRows=records.filter(r=>r.valid).map(r=>makeRow(r,r.derived.observedNetBreadth,plan.sourceIdentity.expectedScope+' · 来源每日有效观察统计（非固定逐股成员认证）','net-advancers-per-observed-security'));
const breadthAnchor=records.find(r=>r.valid&&r.derived.observedNetBreadth<0)?.day??null;
const breadth=breadthAnchor?projectRecoveryOrder({tradeDates:calendar,troughDate:breadthAnchor,dimensions:{breadth:breadthRows},thresholds:{breadth:plan['30b'].threshold},asOf}):{status:'unknown',reason:'no-observed-negative-breadth-anchor',canTrade:false};
const first=records[0],firstThemes=Array.isArray(first._archive.index?.themes)?first._archive.index.themes:[];
const themes=firstThemes.map(t=>{
 const identity={source:'打板客连板复盘',name:t.name,originalStableId:t.code??t.id??null,identityStatus:t.code||t.id?'provider-declared-id':'provider-exact-name-only',baselineActive:t.active,baselineTotal:t.total};
 const threshold=t.total>0?t.active/t.total:null,points=[],issues=[];
 for(const rec of records){
  const candidates=(rec._archive.index?.themes||[]).filter(x=>x.name===t.name);
  if(!rec.valid||candidates.length!==1){issues.push({day:rec.day,reason:!rec.valid?'archive-invalid':candidates.length?'duplicate-theme-identity':'theme-absent-not-zero'});continue;}
  const x=candidates[0];if(!Number.isSafeInteger(x.active)||!Number.isSafeInteger(x.total)||x.total<1||x.active<0||x.active>x.total||!Array.isArray(x.members)||x.members.length!==x.active){issues.push({day:rec.day,reason:'theme-counts-or-members-invalid'});continue;}
  points.push({...makeRow(rec,x.active/x.total,'打板客原同名主题 '+t.name+' · 活跃占来源当日声明成员','active-fraction-of-declared-theme-members'),rawActive:x.active,rawTotal:x.total,displayActivePct:x.activePct,members:x.members.map(m=>m.code)});
 }
 const anchor=points.find(p=>p.value<threshold)?.date??null;
 const result=anchor?projectRecoveryOrder({tradeDates:calendar,troughDate:anchor,dimensions:{sector:points},thresholds:{sector:{value:threshold,direction:'at-or-above'}},asOf}):{status:'unknown',reason:'no-observed-below-first-day-theme-baseline-anchor',canTrade:false};
 return {identity,threshold,points,issues,anchor,result,formalConditionCandidate:false,limit:'Exact-name provider activity proxy only; stable taxonomy/version and unchanged membership not independently established; absence never zero. Any missing session remains unknown.'};
});
const tiers=first._archive.index?.tiers||[],rank=t=>{const m=/^(\d+)进(\d+)$/.exec(t.name);return m?Number(m[2]):t.name==='首板'?1:null;};
const validRanks=tiers.map(rank).filter(Number.isFinite),highest=validRanks.length?Math.max(...validRanks):null;
const cohort=tiers.filter(t=>rank(t)===highest).flatMap(t=>t.members.map(m=>({code:m.code,name:m.name,originalTier:t.name,originalStatus:m.status})));
const corePoints=[],coreIssues=[];
for(const rec of records){
 const idx=rec._archive.index||{},quotes=[...(idx.tiers||[]).flatMap(t=>t.members||[]),...(idx.themes||[]).flatMap(t=>t.members||[]),...(idx.signals?.groups||[]).flatMap(g=>g.members||[])];
 const observations=[];
 for(const member of cohort){
  const rows=quotes.filter(q=>q.code===member.code&&typeof q.change==='number'&&Number.isFinite(q.change));const changes=[...new Set(rows.map(q=>q.change))];
  if(changes.length!==1)coreIssues.push({day:rec.day,code:member.code,reason:changes.length?'conflicting-source-index-changes':'same-code-quote-absent-not-zero',changes});
  else observations.push({code:member.code,change:changes[0]});
 }
 if(rec.valid&&observations.length===cohort.length&&cohort.length)corePoints.push({...makeRow(rec,observations.reduce((a,b)=>a+b.change,0)/cohort.length,'首日最高晋级梯队固定'+cohort.map(x=>x.code).join(',')+' · 原指数页面同证券报价变化','percent-quoted-daily-change'),observations});
}
const coreAnchor=corePoints.find(p=>p.value<0)?.date??null;
const core=coreAnchor?projectRecoveryOrder({tradeDates:calendar,troughDate:coreAnchor,dimensions:{coreStocks:corePoints},thresholds:{coreStocks:{value:0,direction:'at-or-above'}},asOf}):{status:'unknown',reason:'no-complete-fixed-cohort-negative-session-anchor',canTrade:false};
const declaration={hypothesis:plan['30h'].frozenHypothesis,target:plan['30h'].target,refutation:plan['30h'].refutation,budget:plan['30h'].budget,dimensions:['breadth']};
const formed=projectRecoveryResearchCandidate({recovery:breadth,declaration});
let outcome={status:'not-evaluable',reason:'no-confirmed-breadth-event'};
const crossing=breadth.dimensions?.breadth?.recoveredDate;
if(crossing){const at=calendar.indexOf(crossing),confirmation=calendar[at+1],evaluation=calendar[at+2];const e=records.find(r=>r.day===evaluation);
 outcome={status:e?.valid?(e.derived.observedNetBreadth>=0?'supported-in-this-one-observation':'refuted-in-this-one-observation'):'not-evaluable',crossingDate:crossing,confirmationDate:confirmation,evaluationDate:evaluation??null,nextSessionNetBreadth:e?.valid?e.derived.observedNetBreadth:null,nextSessionNetAdvancers:e?.valid?e.derived.netAdvancers:null,reason:!evaluation?'next-session-outside-fixed-window':!e?.valid?'next-session-invalid-or-missing':null,independentSampleCount:0,oneOverlappingHistoricalObservation:e?.valid?1:0,notProspectiveOrOOS:true};}
const strippedRecords=records.map(({_archive,...r})=>r);
const result={kind:'one-actual-original-consumer-study-of-held-original30b-related-evidence',plan:{path:planPath,sha256:sha(planRaw)},mapping:{path:mappingPath,sha256:sha(mappingRaw)},source:{path:sourcePath,bytes:sourceRaw.length,sha256:sha(sourceRaw)},asOf,actualReads:records.length,sourceBytes:records.reduce((n,r)=>n+r.bytes,0),originalIds:['30.b','30.d','30.f','30.h'],records:strippedRecords,
 comparability:{declaredSourceAndScopeConsistent:records.every(r=>r.valid),dailyObservedAndTotalCounts:records.map(r=>({day:r.day,observed:r.distribution?.observed,total:r.distribution?.total})),fixedPerSecurityPopulationCertified:false,providerTaxonomyVersionCertified:false,sourceAuthenticityCertified:false,declaredHistoricalClockIndependentlyCertified:false,interpretation:'Source-reported normalized daily effective breadth, with changing declared population/coverage disclosed; no stable-universe or whole-market certification.'},
 breadth:{anchor:breadthAnchor,anchorMeaning:'first observed negative net breadth within fixed window; not actual trough or extreme-ended date',rows:breadthRows,result:breadth},themes:{frozenFirstDayIdentities:themes.length,rows:themes},coreStocks:{highestOriginalProgressionTier:highest,frozenCohort:cohort,rows:corePoints,issues:coreIssues,anchor:coreAnchor,result:core,formalCoreStockIdentityCertified:false},candidate30h:{declaration,originalConsumerResult:formed,oneHistoricalOutcome:outcome,validationClaimed:false,adoptionClaimed:false},
 original30aExtremeEndedClaim:false,formalAcceptanceChanged:false,canTrade:false,canNotify:false,productionCalls:0,externalRequests:0,old57IndexStudyRepeated:false};
fs.writeFileSync(out+'/recovery30b-held-originals-result.json',JSON.stringify(result,null,2)+'\n');
process.stdout.write(JSON.stringify({actualReads:result.actualReads,sourceBytes:result.sourceBytes,invalidArchives:records.filter(r=>!r.valid).map(r=>({day:r.day,issues:r.issues})),breadth:breadth.dimensions?.breadth??breadth,themeResults:themes.map(t=>({name:t.identity.name,observed:t.points.length,anchor:t.anchor,result:t.result.dimensions?.sector??t.result})),core:{cohort,observed:corePoints.length,issues:coreIssues.length,result:core.dimensions?.coreStocks??core},candidate:formed.status,outcome},null,2)+'\n');
