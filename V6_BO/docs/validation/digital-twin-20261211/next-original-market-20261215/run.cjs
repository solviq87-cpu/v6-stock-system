'use strict';
// Offline, fixed-input review. stdout is the only output. No live collectors.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {createMarketRecovery} = require('../../../../src/research/market-recovery');
const {stockFacts} = require('../../../../src/research/dabanke-review');
const {summarizePromotion} = require('../../../../src/core/close-review-evidence');
const {fetchReviewLimitPool} = require('../../../../src/core/public-market-context');
const {projectExtremeSessions} = require('../../../../src/core/market-mechanism-risk');
const {projectIndexBreadthDivergence} = require('../../../../src/core/market-regime');
const {classifyObservedMarket} = require('../../../../src/core/observed-market-regime');
const {projectIntradayResponseChain} = require('../../../../src/core/observed-market-timing');
const calendar = require('../../../../config/research-calendar-2026.json');

const asOf = Date.parse('2026-12-15T16:02:00+08:00');
const first='2026-12-01', a='2026-12-07', b='2026-12-10', c='2026-12-14', d='2026-12-15';
const sessions = calendar.sessions.filter(x=>x.open && x.date>=first && x.date<=d).map(x=>x.date);
const inputs = [];
function read(file, sha256) {
  const location=path.join(process.argv[2],file);
  assert(fs.lstatSync(location).isFile());
  const bytes=fs.readFileSync(location);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256);
  inputs.push({file,sha256,bytes:bytes.length});
  return JSON.parse(bytes);
}
function checkClock(date, t) {
  assert(sessions.includes(date) && Number.isSafeInteger(t) && t>=Date.parse(date+'T15:00:00+08:00') && t<=asOf);
}
const sum=xs=>xs.reduce((x,y)=>x+y,0);
const count=(xs,p)=>xs.filter(p).length;
const pct=(x,y)=>+(100*x/y).toFixed(6);
const equal=(x,y)=>assert.deepEqual(x,y);

function indexReview(series) {
  const days=sessions.slice(0,-1);
  return series.map(({name,source,knownAt,day,bars})=>{
    equal(day,c);
    checkClock(day,knownAt);
    const window=bars.filter(([date])=>date>='2026-11-30');
    equal(window.map(([date])=>date),['2026-11-30',...days]);
    assert(window.every(([,price])=>Number.isFinite(price)&&price>0));
    const returns=Object.fromEntries(days.map((date,i)=>[date,pct(window[i+1][1]-window[i][1],window[i][1])]));
    return {name,source,knownAt,returns,up:count(Object.values(returns),x=>x>0),
      down:count(Object.values(returns),x=>x<0),windowChangePct:pct(window.at(-1)[1]-window[0][1],window[0][1])};
  });
}
function flowCheck(watch) {
  equal(watch.day,c); checkClock(c,watch.knownAt);
  assert(watch.complete && watch.source==='东方财富收盘封板池' && watch.scope==='东方财富涨停专题统计池');
  const rows=watch.items;
  equal(new Set(rows.map(x=>x.code)).size,rows.length);
  for (const x of rows) {
    checkClock(c,x.flowKnownAt);
    checkClock(c,x.detailKnownAt);
    assert(/^\d{6}$/.test(x.code)&&x.detailSource==='eastmoney'&&Number.isFinite(x.mainInflow));
    equal(x.flowSource,'新浪主力净流入（超大单口径）');
  }
  const amounts=rows.map(x=>Math.round(x.mainInflow*100));
  assert(amounts.every((n,i)=>Number.isSafeInteger(n)&&n/100===rows[i].mainInflow));
  return {date:c,source:rows[0].flowSource,scope:watch.scope,poolKnownAt:watch.knownAt,
    flowKnownAtRange:[Math.min(...rows.map(x=>x.flowKnownAt)),Math.max(...rows.map(x=>x.flowKnownAt))],
    observed:rows.length,positive:count(amounts,n=>n>0),negative:count(amounts,n=>n<0),zero:count(amounts,n=>n===0),
    netCents:sum(amounts),positiveCents:sum(amounts.filter(n=>n>0)),negativeCents:sum(amounts.filter(n=>n<0))};
}
function disclosureCheck(disclosures) {
  const {day,source,knownAt,publishedAt,rows,single,multi,stocks}=disclosures;
  equal(day,a);checkClock(day,publishedAt);checkClock(day,knownAt);assert(publishedAt<=knownAt);
  equal(rows.length,single+multi);equal(new Set(rows.map(x=>x.code)).size,stocks);
  const daily=rows.filter(x=>x.span.multi===false);
  equal(daily.length,single);
  const byStock=new Map();
  for(const row of daily){
    equal([row.span.start,row.span.end],[day,day]);
    const fields=[row.buy,row.sell,row.net].map(n=>Math.round(n*100));
    assert(fields.every(Number.isSafeInteger));
    if(byStock.has(row.code))equal(byStock.get(row.code),fields);
    byStock.set(row.code,fields);
  }
  const unique=[...byStock.values()];
  return {day,source,knownAt,publishedAt,single,multiExcluded:multi,uniqueSingle:unique.length,
    repeatedReasons:single-unique.length,positive:count(unique,x=>x[2]>0),negative:count(unique,x=>x[2]<0),
    zero:count(unique,x=>x[2]===0),reportedNetCents:sum(unique.map(x=>x[2])),
    buyLessSellCents:sum(unique.map(x=>x[0]-x[1])),notExact:count(unique,x=>x[0]-x[1]!==x[2]),
    oppositeSigns:count(unique,x=>Math.sign(x[0]-x[1])!==Math.sign(x[2]))};
}
function themes(history,pocket) {
  const rows=history.filter(x=>x.date>=first);
  equal(rows.map(x=>x.date),sessions.slice(0,-1));
  const days=rows.map(({date,previousDay,metrics},i)=>{
    if(i)equal(previousDay,rows[i-1].date);
    const {theme,height}=metrics;
    for(const v of [theme,height].filter(Boolean)){equal(v.date,date); checkClock(date,v.knownAt);}
    if(theme)equal(theme.source,'V6 多源收盘观测');
    if(height)equal(height.source,'东方财富涨停池');
    return {date,theme:theme?.value??null,themeKnownAt:theme?.knownAt??null,height:height?.value??null,heightKnownAt:height?.knownAt??null};
  });
  const pairs=days.slice(1).map((x,i)=>[days[i],x]).filter(([p,q])=>p.theme&&q.theme);
  const briefs=pocket.briefs.filter(x=>['hotwords','rotation'].includes(x.key));
  equal(briefs.length,2);
  assert(briefs.every(x=>x.day===a&&x.meta[0].includes('12-04')));
  return {days,adjacentPairs:pairs.length,changed:count(pairs,([p,q])=>p.theme!==q.theme),
    pocketSource:pocket.source,pocketKnownAt:pocket.knownAt,briefs};
}
function tierCheck(report) {
  const facts=stockFacts(report,asOf);
  const tiers=report.index.tiers.flatMap(x=>x.members);
  equal(new Set(tiers.map(x=>x.code)).size,tiers.length);
  const touched=tiers.filter(x=>['封住','炸板'].includes(x.status));
  equal(touched.length,report.index.ecology.find(x=>x.label==='当日封板').total);
  const times=report.pocket.briefs.find(x=>x.key==='times'&&x.day===a).entries;
  const records=times.map(x=>x.value.match(/\d+/g).map(Number));
  assert(records.every(([n,w,l])=>w+l===n));
  equal(sum(records.map(x=>x[0])),touched.length);
  equal(sum(records.map(x=>x[1])),count(touched,x=>x.status==='封住'));
  const signals=report.index.signals;
  checkClock(a,signals.quoteAt);
  const all=signals.groups.flatMap(g=>g.members);
  equal([all.length,new Set(all.map(x=>x.code)).size],[signals.appearances,signals.stocks]);
  return {tiers:tiers.length,touched:touched.length,byTime:times,signalQuoteAt:signals.quoteAt,
    sealed:count(touched,x=>x.status==='封住'),broken:count(touched,x=>x.status==='炸板'),
    brokenNegativeClose:count(touched,x=>x.status==='炸板'&&x.change<0),
    firstSealMissing:count(touched,x=>!x.firstSeal),
    providerPatterns:signals.groups.map(g=>{
      const members=g.members.map(x=>facts[x.code]);
      assert(members.every(x=>x[g.negative?'risks':'patterns'].includes(g.name)));
      return {name:g.name,total:members.length,broken:count(members,x=>x.status==='炸板'),
        sealed:count(members,x=>x.status==='封住'),negativeClose:count(g.members,x=>x.change<0)};
    })};
}
// Fix roles from the first pool before examining the second. A failed
// promotion is only lack of next-day board continuation, not a realised loss.
async function leaders(previous,today){
  const {createShortlineV6Reader}=require('../../../../src/research/shortline-v6-data');
  async function snapshot(pool){
    const reader=createShortlineV6Reader({
      getState:()=>({}),clock:()=>asOf,
      readCloseReviewEvidence:day=>({day,sealed:pool}),
      fetchPreviousPool:()=>null,fetchHistory:()=>null
    });
    const {rows}=await reader.readMarket(pool.tradeDate);
    const result=rows.find(x=>x.date===pool.tradeDate);
    equal(sum(result.themes.map(x=>x.count)),pool.records.length);
    assert(result.themes.every(x=>x.classification==='东财行业归类'));
    return result;
  }
  const before=await snapshot(previous);
  const groups=before.themes.filter(x=>x.leader&&x.assists>0);
  const after=await snapshot(today);
  const next=new Map(today.records.map(x=>[x.symbol,x.consecutiveLimits]));
  const promoted=x=>next.get(x.code)===x.level+1;
  return {beforeTheme:before.theme,afterTheme:after.theme,
    priorBoardHeight:before.height,currentBoardHeight:after.height,
    priorThemeCount:before.themes[0].count,afterThemeCount:after.themes[0].count,
    multiMemberGroups:count(before.themes,x=>x.count>=2),
    priorLeaderGroups:groups.map(g=>{
      const leaders=g.members.filter(x=>x.name===g.leader);
      equal(leaders.length,1);
      const peers=g.members.filter(x=>x.name!==g.leader);
      return {industry:g.name,leaderLevel:leaders[0].level,leaderPromoted:promoted(leaders[0]),
        assists:peers.length,assistsPromoted:count(peers,promoted),
        nextSealedCount:after.themes.find(x=>x.name===g.name)?.count??null};
    })};
}
function sealReview(pool){
  const rows=pool.records;
  assert(pool.complete&&pool.records.length===pool.totalCount);
  const atAuction=rows.filter(x=>x.firstSealTime.startsWith('0925'));
  const reopened=rows.filter(x=>x.breakCount>0);
  const seconds=t=>3600*Number(t.slice(0,2))+60*Number(t.slice(2,4))+Number(t.slice(4,6));
  const elapsed=reopened.map(x=>seconds(x.lastSealTime)-seconds(x.firstSealTime));
  assert(rows.every(x=>[x.firstSealTime,x.lastSealTime].every(t=>/^\d{6}$/.test(t))&&
    x.firstSealTime<=x.lastSealTime&&Number.isSafeInteger(x.breakCount)&&x.breakCount>=0));
  // Only the first and last observations have times. No invented intermediate
  // event times, no inferred signal changes or notification receipt.
  const projected=projectIntradayResponseChain(rows.map(x=>({
    eventId:pool.tradeDate+'/'+x.symbol+'/first-seal',
    eventAt:Date.parse(pool.tradeDate+'T'+x.firstSealTime.match(/../g).join(':')+'+08:00')
  })),{asOf});
  assert(projected.events.every(x=>x.status==='partial-chain-unknown-segments'));
  return {day:pool.tradeDate,observed:rows.length,height:Math.max(...rows.map(x=>x.consecutiveLimits)),
    firstSeal0925:atAuction.length,reopenedFrom0925:count(atAuction,x=>x.breakCount>0),
    reopened:reopened.length,breaks:sum(rows.map(x=>x.breakCount)),
    firstLastWallSecondsRange:[Math.min(...elapsed),Math.max(...elapsed)],
    firstSealEvents:projected.events.length,completeChains:count(projected.events,x=>x.complete),
    segments:projected.segmentSummary};
}
async function run(){
  const {decisionWeather}=await import('../../../../src/core/decision-model.mjs');
  const recoveryFile='market-recovery-public.json';
  const {state}=read(recoveryFile,'9e556db5b841633fa50a5439aec86ee1eff4079e58036a8c135cad6f43305122');
  const report=read('dabanke-20261207.json','c4d140e08058027661c6f753493c6d1009766f11e7f85f1fad4560940115f415');
  const meta=read('original-factor/sealed.meta.json','bc4db45a4d31f76ca1635201dbb0ac3563943ebd43f5b0c322eeed00871d427f');
  const json=read('original-factor/sealed.raw','347cf769d0cf18a0521fb3f954033b94ad009e56f5a333becd787508bffe84a0');
  equal(meta.sha256,inputs.at(-1).sha256);checkClock(d,meta.receivedAt);
  equal([meta.requested,meta.kind,meta.status],[d,'sealed',200]);
  const today=await fetchReviewLimitPool(d,'sealed',async()=>({json}));
  const recovery=createMarketRecovery({file:path.join(process.argv[2],recoveryFile),clock:()=>asOf,getDay:()=>c,isReplica:()=>true});
  const {coverage,indexSeries,closeWatch}=recovery.display();
  equal(closeWatch,state.closeWatch);
  const flow=flowCheck(closeWatch);
  equal(state.history.at(-1).metrics.upLimit.value,flow.observed);
  const previous={source:'eastmoney',tradeDate:c,complete:closeWatch.complete,totalCount:flow.observed,
    records:closeWatch.items.map(x=>({symbol:x.code,industry:x.sector,amountCny:x.amount,consecutiveLimits:x.level,breakCount:x.breakCount,
      firstSealTime:x.firstSeal.replaceAll(':',''),lastSealTime:x.lastSeal.replaceAll(':','')}))};
  equal(sessions.slice(-2),[c,d]);
  const promotion=summarizePromotion(today,previous);
  assert(promotion);
  const sealed=[previous,today].map(sealReview);
  const indices=indexReview(indexSeries);
  const {index,pocket,disclosures}=report;
  const {distribution,market}=index;
  for(const x of [report,index,pocket,distribution,disclosures]){
    equal(x.day,a);checkClock(a,x.knownAt);assert(x.knownAt<=report.knownAt);
  }
  equal([report.mode,index.mode],['收盘','收盘']);
  for(const t of [market.quoteAt,distribution.quoteAt]){checkClock(a,t);assert(t<=index.knownAt);}
  const legu=coverage.find(x=>x.day===b&&x.kind==='breadth'&&x.complete);
  const repeated=coverage.find(x=>x.day===a&&x.kind==='market-distribution');
  equal({...repeated,knownAt:distribution.knownAt},distribution);
  checkClock(a,repeated.knownAt);
  const sessionsByScope=[distribution,legu].map(x=>{
    const {day,source,scope,observed,total,adv,dec,flat,knownAt,quoteAt}=x;
    checkClock(day,knownAt);checkClock(day,quoteAt);
    equal(adv+dec+flat,observed);assert(observed<=total&&knownAt>=quoteAt);
    const data={date:day,universeCount:observed,advancers:adv,decliners:dec,flat};
    if(day===a)Object.assign(data,{limitDown:x.downLimit,limitUp:x.upLimit,turnover:market.amount});
    const extreme=projectExtremeSessions([data]);
    const changes=day===a?market.indices:indices.map(y=>({name:y.name,change:y.returns[b]}));
    const divergence=changes.map(({name,change})=>{
      const result=projectIndexBreadthDivergence([{...data,indexReturnPct:change}]);
      equal(result.knownSessions,1);
      return {name,...result.sessions[0],riskFacts:result.riskFacts,earningEffect:result.earningEffect};
    });
    return {day,source,scope,observed,total,quoteAt,knownAt,missing:total-observed,
      declinerPct:pct(dec,observed),data,extreme,divergence};
  });
  const weather=decisionWeather({marketDistribution:distribution,dabanke:index},{day:a,now:asOf});
  equal(weather.status,'red');
  equal(weather.metrics.breadth,Math.round(10000*distribution.adv/distribution.observed)/100);
  const broader=classifyObservedMarket(distribution,{asOf});
  const emotion=await recovery.emotionForDay(a);
  return {asOf,inputs,sessions,retrospective:true,trading:false,independentHistoricalKnowledgeCertified:false,
    indices,sessionsByScope,marketQuoteAt:market.quoteAt,amountLabel:market.amountLabel,comparisons:market.comparisons,
    weather:{day:a,status:weather.status,metrics:weather.metrics,basis:weather.basis},
    separateModels:{fiveScoreRegime:broader.regime,reason:broader.reason,emotion:emotion.stage,missing:emotion.missing},
    flow,disclosure:disclosureCheck(disclosures),themes:themes(state.history,pocket),tiers:tierCheck(report),
    leaders:await leaders(previous,today),sealed,receivedAt15:meta.receivedAt,stages:promotion.stages,notPromotedFromTwoOrHigher:promotion.failed.length};
}
run().then(out=>console.log(JSON.stringify(out,null,2))).catch(err=>{console.error(err);process.exitCode=1;});
