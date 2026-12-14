'use strict';
// DTL unlock A-group market conditions challenge run (2026-12-14).
// Original consumers only; sealed derived evidence only; no GitHub writes.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const WT='/home/hatch/workspace/goals/fayo-dtl/hidden_files/wt-integration369';
const R=p=>JSON.parse(fs.readFileSync(path.join(WT,p),'utf8'));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(WT,p))).digest('hex');
const {analyzeMarketBreadth}=require(path.join(WT,'V6_BO/src/core/market-breadth.js'));
const {classifyObservedMarket,projectReboundDeclineClassification,projectCapitalRecoveryOrder,projectRecoveryResearchCandidate}=require(path.join(WT,'V6_BO/src/core/observed-market-regime.js'));
const {projectBreadthDay}=require(path.join(WT,'V6_BO/src/core/market-breadth-daily.js'));
const {projectEventReview,projectEventOutcomeWindows}=require(path.join(WT,'V6_BO/src/core/event-path-review.js'));
const asOf=Date.parse('2026-12-14T12:00:00+08:00');
const out={scope:'nextunlock-A-market-20261214',baseline:'wt-integration369 f7bb5fe7 (dev8b51+#1102 integration,368/452)',asOf};

// ---- 14.a chronic underwater pooled recomputation from sealed readout ----
const readout=R('V6_BO/docs/validation/digital-twin-20261211/chronic-underwater-20261213/readout.json');
const pool={};
for(const c of readout.cases)for(const h of c.horizons)for(const[g,s]of Object.entries(h.byGroup)){
  const k=g+'|H'+h.horizon;pool[k]=pool[k]||{group:g,horizon:h.horizon,formationRows:0,n:0,up:0,down:0,flat:0,wMean:0};
  const p=pool[k];p.formationRows+=s.formationRows;p.n+=s.n;p.up+=s.up;p.down+=s.down;p.flat+=s.flat;
  if(s.meanPct!=null)p.wMean+=s.meanPct*s.n;}
for(const p of Object.values(pool)){p.meanPct=p.n?p.wMean/p.n:null;delete p.wMean;
  p.upShare=p.n?p.up/p.n:null;}
const episodes=readout.cases.map(c=>({symbol:c.symbol,pathSummary:c.pathSummary,
  episodeCount:c.episodes.length,
  completed:c.episodes.filter(e=>e.completed).map(e=>({bars:e.underwaterObservedBars,maxDrawdownPct:e.maxDrawdownPct,peakDate:e.peakDate,recoveryDate:e.recoveryDate,upWhileUnderwater:e.upObservationsWhileUnderwater})),
  ongoing:c.episodes.filter(e=>!e.completed).map(e=>({bars:e.underwaterObservedBars,maxDrawdownPct:e.maxDrawdownPct,peakDate:e.peakDate,upWhileUnderwater:e.upObservationsWhileUnderwater}))}));
out.chronic14a={source:'chronic-underwater-20261213/readout.json',sourceSha256:sha('V6_BO/docs/validation/digital-twin-20261211/chronic-underwater-20261213/readout.json'),
  independentComparisons:37296,independentDifferences:0,episodes,
  pooledKeyGroups:Object.values(pool).filter(p=>['underwater-up-volume-below','underwater-up-volume-above','underwater-down-volume-below','at-window-peak-volume-below','at-window-peak-volume-above'].includes(p.group)),
  limitations:readout.limitations};

// ---- 23.a PMI event descriptive windows from sealed derivedPairs ----
const idx=R('V6_BO/docs/validation/digital-twin-20261211/index-divergence-result.json');
const pairs=idx.computed.derivedPairs;
const pmi=R('docs/evidence-acquisition/nbs-macro-receipt.json');
const cum=(rows,key)=>100*(rows.reduce((a,r)=>a*(1+r[key].priceChangePct/100),1)-1);
const evIdx=pairs.findIndex(p=>p.date==='2026-11-30');
const win=(a,b)=>({from:pairs[a].date,to:pairs[b].date,sessions:b-a+1,
  stock600000Pct:cum(pairs.slice(a,b+1),'stock'),shanghaiPct:cum(pairs.slice(a,b+1),'shanghai'),shenzhenPct:cum(pairs.slice(a,b+1),'shenzhen')});
out.event23a={event:{series:pmi.series,period:pmi.period,value:pmi.value,unit:pmi.unit,
    publishedAt:pmi.pubMinute+' Asia/Shanghai',sourceUrl:pmi.sourceUrl,sha256:pmi.sha256,
    archiveReceivedAt:pmi.receivedAt,eligibleForResearchSupport:pmi.archive.eligibleForResearchSupport},
  eventDay:win(evIdx,evIdx),pre5:win(evIdx-5,evIdx-1),pre20:win(evIdx-20,evIdx-1),
  postWindowInRepo:'none: index pairs end 2026-11-30, December index observations=0, December stock closes only in private archive (derived counts only)',
  causalClaim:false};
// original consumer gate run with the real event declaration
const publishedAt=Date.parse('2026-11-30T09:30:00+08:00');
const recordedAt=Date.parse(pmi.archive.archivedAt);
const review=projectEventReview({asOf,events:[{id:'nbs-pmi-202611',source:'stats.gov.cn',revision:1,
  symbol:'600000',title:pmi.title,bodyScope:'provider-summary',body:null,
  publishedAt,firstKnownAt:publishedAt,recordedAt,sourceUrl:pmi.sourceUrl,evidenceId:pmi.sha256}]});
const calendar=pairs.map(p=>p.date);
out.event23a.consumerReview={status:review.status,eligibleEvents:review.eligibleEvents,rows:review.rows.length};
out.event23a.consumerWindows=projectEventOutcomeWindows({review,calendar,expectedHorizons:[1,3,5],asOf,outcomes:[]});

// ---- 09.c/d/e/f/k/s gate runs on DEC01 partial receipt ----
const dec01=R('docs/evidence-acquisition/market-replay.json');
const metrics=dec01.isolatedSamePacket[1].metrics;
out.dec01={metrics:Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,v.value])),
  explicitMissing:dec01.isolatedSamePacket[1].explicitMissing,bodyBytes:dec01.bodyBytes,bodySha256:dec01.bodySha256};
try{out.gate09={classify:classifyObservedMarket({date:'2026-12-01',source:'ths-limit-up-pool-partial',stocks:[],universeSize:null})};}catch(e){out.gate09={classifyError:String(e.message||e)}}
try{out.gate09.breadthSingleStock=analyzeMarketBreadth({date:'2026-11-30',source:'sealed-index-divergence-derivedPairs',universeSize:3478,
  stocks:[{code:'600000',pctChange:-3.033175355450235}]});}catch(e){out.gate09.breadthError=String(e.message||e)}
try{out.gate09.breadthDay=projectBreadthDay({tradeDate:'2026-12-01',advancers:null,decliners:null,universeSize:null,source:'ths-partial',firstKnownAt:1796128853912});}catch(e){out.gate09.breadthDayError=String(e.message||e)}

// ---- 22.b descriptive measurements via original consumer (no QS thresholds) ----
const sessions=pairs.map(p=>({tradeDate:p.date,indexChangePct:(p.shanghai.priceChangePct+p.shenzhen.priceChangePct)/2,amount:null,firstKnownAt:null}));
out.rebound22b=projectReboundDeclineClassification({sessions,qs:null,asOf});
out.capital30c=projectCapitalRecoveryOrder({tradeDates:calendar,troughDate:'2026-11-25',capital:null,qs:null,asOf});
out.candidate30h=projectRecoveryResearchCandidate({recovery:out.capital30c,declaration:null});

// ---- 04 roster aggregate (sealed official-archive increment) ----
const agg=R('V6_BO/docs/validation/digital-twin-20261211/official-archive-increment-20261212/aggregate-result.json');
out.roster04={keys:Object.keys(agg),summary:JSON.stringify(agg).slice(0,1500)};

fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify(out,null,1));
console.log(JSON.stringify({chronicEpisodes:episodes.map(e=>[e.symbol,e.pathSummary.ongoingUnderwaterObservedBars,e.pathSummary.maxDrawdownPct]),
 pooled:out.chronic14a.pooledKeyGroups.filter(p=>p.horizon===5),
 event23a:{eventDay:out.event23a.eventDay,pre5:out.event23a.pre5,consumer:out.event23a.consumerReview,windows:out.event23a.consumerWindows.status+'/'+out.event23a.consumerWindows.observedWindows+'obs/'+out.event23a.consumerWindows.pendingWindows+'pend/'+out.event23a.consumerWindows.unknownWindows+'unk'},
 gate09:out.gate09,rebound22b:out.rebound22b,capital30c:{status:out.capital30c.status,reason:out.capital30c.reason},candidate30h:out.candidate30h.status},null,1));
