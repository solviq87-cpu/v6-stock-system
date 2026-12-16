'use strict';
// Run once against a pinned V6_BO tree, with no server or network.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bo = path.resolve(process.argv[2] || path.join(__dirname,'../../../..'));
const market = 'docs/validation/digital-twin-20261211/next-original-market-20261215/';
const pins = {};
function load(name, expected) {
  const raw = fs.readFileSync(name === 'PLAN.md' ? path.join(__dirname,name) : path.join(bo,name));
  const sha = crypto.createHash('sha256').update(raw).digest('hex');
  assert.equal(sha, expected, name);
  pins[name] = sha;
  if (name.endsWith('.json')) return JSON.parse(raw);
}
load('PLAN.md','09de4ffa5f6e2d91a2b82ce6b2363bcb7d3b96a46032b473e040e46ea7ca40d7');
const source = load(market+'index-10-inputs.json','644f1b2e0e8127c14cecdd49af77d25aa917bc9b04d0ded0318c2fe562c70bf7');
const weather = load(market+'next-extreme/result.json','96051342659bb2071c338dfcc4170372e345b110ee273f490fe4230fea5dfe67');
const capital = load(market+'next-capital/result.json','f1d5bd1625dfb484c7e0ee205d0f0f329a7126d942a5db645aa6f802092a718d');
const calendar = load('config/research-calendar-2026.json','013dbddcd5b60175000d82c18051ccaebcf7476c72a13d9a6da7c48942d8e00f');
load('src/core/decision-model.mjs','a5dddc81326d84640aa8c116b55ad731a285bdd5c795c6465bcb985cd2068e65');
assert.equal(weather.methods['core/decision-model.mjs'],pins['src/core/decision-model.mjs']);
load('src/core/observed-market-regime.js','1278ac4c3f0c4de9f7e18aaea787027726126ffaa7f789b23b51cbbe052455ca');
const {projectRegimeTransitions,projectRecoveryOrder}=require(path.join(bo,'src/core/observed-market-regime.js'));
const dates = calendar.sessions.filter(x=>x.open&&x.date>='2026-11-20'&&x.date<='2026-12-07').map(x=>x.date);
assert.equal(dates.length,12);
assert.deepEqual(dates,source.map(x=>x.day));
assert.deepEqual(dates,capital.days.map(x=>x.day));
assert.deepEqual(dates,weather.days.map(x=>x.date));
const asOf = '2026-12-15';
const cutoff = Date.parse(asOf+'T21:37:00+08:00');
const ordinal = {red:'risk_off',yellow:'neutral',green:'risk_on',unknown:null};
const colour = code=>Object.keys(ordinal).find(x=>ordinal[x]===code);
const rows = weather.days.map((d,i)=>{
  const raw=source[i], a=raw.distribution, b=capital.days[i];
  assert.equal(a.scope,'沪深京 A 股（含 ST）');
  assert.equal(a.source,'打板客收盘涨跌分布');
  assert.deepEqual([a.day,a.adv,a.dec,a.flat,a.observed,a.total],
    [d.date,d.advancers,d.decliners,d.flat,d.universeCount,d.total]);
  assert.equal(a.observed,a.adv+a.dec+a.flat);
  const gap=a.total-a.observed;
  assert(gap>=0&&d.unobserved===gap&&d.touched>0);
  assert(Object.hasOwn(ordinal,d.weather));
  assert.equal(b.status,'observed');
  assert([b.reportedNetCents,b.buyLessSellCents].every(Number.isSafeInteger));
  const closing=Date.parse(d.date+'T15:00:00+08:00');
  assert(closing<=a.quoteAt&&a.quoteAt<=a.knownAt&&a.knownAt<=cutoff);
  assert(closing<=b.publishedAt&&b.publishedAt<=b.knownAt&&b.knownAt<=cutoff);
  // Stress only the unobserved names. Keep the independent non-ST seal pool fixed.
  const fullColour = upwards=>{
    const up=d.limitUp+(upwards?gap:0),down=d.limitDown+(upwards?0:gap),adv=a.adv+(upwards?gap:0);
    if(100*adv<35*a.total||down>up||2*d.sealed<d.touched) return 'red';
    if(100*adv>=55*a.total&&up>0&&2*up>=3*down&&10*d.sealed>=7*d.touched)return 'green';
    return 'yellow';
  };
  return {date:d.date,archiveSha256:raw.sha256,revision:raw.revision,
    quoteAt:a.quoteAt,breadthKnownAt:a.knownAt,disclosureKnownAt:b.knownAt,
    up:a.adv,down:a.dec,flat:a.flat,total:a.total,missing:gap,
    limitUp:d.limitUp,limitDown:d.limitDown,sealed:d.sealed,touched:d.touched,
    weather:d.weather,allMissingLimitDown:fullColour(false),allMissingLimitUp:fullColour(true),
    netBreadthLower:a.adv-a.dec-gap,reportedNetCents:b.reportedNetCents,buyLessSellCents:b.buyLessSellCents};
});
const mapped=rows.map(x=>({date:x.date,regime:ordinal[x.weather],knownAt:asOf}));
const projection=projectRegimeTransitions(mapped,{tradeDates:dates,asOf});
assert.equal(projection.status,'observed-descriptive');
const pairs=projection.transitions.map(x=>{
  const i=dates.indexOf(x.date);
  return {fromDate:dates[i-1],date:x.date,from:colour(x.from),to:colour(x.to),
    retainedNext:!rows[i+1]||rows[i+1].weather==='unknown'?null:rows[i+1].weather===colour(x.to)};
});
const colours=Object.keys(ordinal).filter(x=>x!=='unknown');
const matrix=Object.fromEntries(colours.map(start=>[start,Object.fromEntries(colours.map(end=>[end,
   rows.slice(1).filter((v,i)=>v.weather===end&&rows[i].weather===start).length]))]));
const runs=[];
for(const r of rows){
  let run=runs.at(-1);
  if(!run||run.weather!==r.weather||r.weather==='unknown'){
    run={weather:r.weather,start:r.date,sessions:0,leftCensored:r.date===dates[0]};
    runs.push(run);
  }
  run.end=r.date;run.sessions++;run.rightCensored=r.date===dates.at(-1);
}
const adverse=rows.filter(r=>r.allMissingLimitDown!==r.weather||r.allMissingLimitUp!==r.weather).map(r=>r.date);
const research26a={scope:'decisionWeather-only',fiveScoreModelObserved:null,unknownSessions:projection.unknownSessions,
  pairs,matrix,runs,missingSensitivityDates:adverse};

function confirmation(daily,field){
  const k=daily.findIndex((r,i)=>r[field]&&daily[i+1]?.[field]);
  return {firstHit:daily.find(r=>r[field])?.date??null,crossing:k<0?null:daily[k].date,
    confirmation:k<0?null:daily[k+1].date,
    failedAfterConfirmation:k<0?[]:daily.slice(k+2).filter(r=>!r[field]).map(r=>r.date),
    lastUnconfirmed:k<0&&daily.at(-1)?.[field]?daily.at(-1).date:null};
}
function exits(numerator,denominator) {
  const states=rows.map(r=>denominator*r.down>=numerator*r.total?'extreme':
    denominator*(r.down+r.missing)<numerator*r.total?'outside':'unknown');
  const episodes=[];
  for(let i=0;i<states.length;i++){
    if(states[i]!=='extreme'||states[i+1]==='extreme')continue;
    const daily=[];
    for(let j=i+1;states[j]==='outside';j++){
      const r=rows[j],breadth=r.netBreadthLower>=0;
      daily.push({date:r.date,breadth,weather:r.weather,joint:breadth&&r.reportedNetCents>=0,
        jointSensitivity:breadth&&r.buyLessSellCents>=0});
    }
    const slice=rows.slice(i,i+1+daily.length),next=i+1+daily.length;
    const projection=projectRecoveryOrder({tradeDates:dates.slice(0,next),troughDate:dates[i],asOf,
      dimensions:{breadth:slice.map(r=>({date:r.date,knownAt:asOf,value:r.netBreadthLower,
        source:source[i].distribution.source,scope:source[i].distribution.scope,unit:'issues',
        version:r.revision,receiptHash:r.archiveSha256}))},
      thresholds:{breadth:{value:0,direction:'at-or-above'}}});
    const episode={lastExtreme:dates[i],leftCensored:i===0,exit:daily[0]?.date??null,
      nextBoundary:dates[next]??null,boundary:states[next]??'end-of-observation',
      daily,breadth:confirmation(daily,'breadth'),joint:confirmation(daily,'joint'),
      jointSensitivity:confirmation(daily,'jointSensitivity'),projection:projection.dimensions.breadth};
    assert.equal(episode.projection?.recoveredDate,episode.breadth.crossing);
    assert.match(episode.projection?.seriesFingerprint,/^[a-f0-9]{64}$/);
    episodes.push(episode);
  }
  return {numerator,denominator,states,episodes};
}
const research30a = [exits(9,10),exits(4,5)];
console.log(JSON.stringify({pins,asOf,canTrade:false,canNotify:false,acceptanceRegistered:false,
  historicalKnowledgeCertified:false,scope:source[0].distribution.scope,capitalScope:capital.scope,
  rows,research26a,research30a}, null,2));
