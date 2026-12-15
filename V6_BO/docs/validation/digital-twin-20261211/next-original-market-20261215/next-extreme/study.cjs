'use strict';
// One offline read of the fixed, already reviewed input set. No server startup.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const base='../../../../../src/';
const methods={
 'core/market-mechanism-risk.js':'76032355abd768072c39f621d05f836834322c802a6b595dc91d6389d730ae60',
 'core/decision-model.mjs':'a5dddc81326d84640aa8c116b55ad731a285bdd5c795c6465bcb985cd2068e65',
 'research/dabanke-review.js':'3408de2706007955ab7cd503033c4a80d93e7117c7850a9dafa8dcf11914326f'
};
for(const [file,hash] of Object.entries(methods))assert.equal(sha(fs.readFileSync(path.join(__dirname,base,file))),hash);
const {decisionWeather}=require(base+'core/decision-model.mjs');
const {projectExtremeSessions,projectStrategyExtremeExposure}=require(base+'core/market-mechanism-risk.js');
const {stockFacts}=require(base+'research/dabanke-review');
const asOf=Date.parse('2026-12-15T16:45:00+08:00');
const plan=sha(fs.readFileSync(path.join(__dirname,'PLAN.md')));
assert.equal(plan,'83bcca926629847373c70546a35d08a47aad1d61af54f3970e76a30cef20a7c4');
const inherited=fs.readFileSync(process.argv[3]);
assert.equal(sha(inherited),'f54d783f8c56df01f51484710c394b7e6aedeae05e803183ebc315dbdd76ea5d');
const scope=JSON.parse(inherited).records;
const bindings=require('../index-10-inputs.json');
assert.deepEqual(scope.map(r=>r.sha256),bindings.map(r=>r.sha256));
const dates=scope.map(r=>r.day);
const rules=['放量突破','烂板回封'];
const count=(rows,p)=>rows.filter(p).length;
const ratio=(n,total)=>total?+(n/total).toFixed(6):null;
const sum=xs=>xs.reduce((total,n)=>total+n,0);
const missing=r=>r.total-r.observed;
const match=(r,code)=>r.get(code);
function load(rec){
 const raw=fs.readFileSync(path.join(process.argv[2],path.basename(rec.path)));
 assert(rec.valid&&sha(raw)===rec.sha256);
 const doc=JSON.parse(raw),{index:i,day}=doc;
 assert.equal(day,rec.day);assert.deepEqual(i.distribution,rec.distribution);
 const close=Date.parse(day+'T15:00:00+08:00');
 assert(i.knownAt>=close&&i.knownAt<=doc.knownAt&&doc.knownAt<=asOf);
 assert(i.signals.quoteAt>=close&&i.signals.quoteAt<=i.knownAt);
 const facts=stockFacts(doc,i.knownAt);
 const levels=new Map();
 for(const tier of i.tiers){
  const level=tier.name==='首板'?1:Number(tier.name.split('进')[1]);
  assert(Number.isSafeInteger(level)&&level>0);
  for(const x of tier.members){
   assert(!levels.has(x.code)&&facts[x.code].tier===tier.name);
   levels.set(x.code,{...x,level,tier:tier.name});
  }
 }
 const signalled=label=>{
  const group=i.signals.groups.find(g=>g.name===label);
  assert(group&&!group.negative);
  const codes=group.members.map(x=>x.code);
  assert.equal(new Set(codes).size,codes.length);
  return codes;
 };
 const oneWord=new Set(signalled('一字板'));
 const marked=rules.map(label=>signalled(label).filter(code=>facts[code].status==='封住'));
 const union=new Set(marked.flat());
 const {status:weather}=day==='2026-12-07'?require('../result.json').weather:
  decisionWeather({marketDistribution:i.distribution,dabanke:i},{day,now:i.knownAt});
 const market=i.market;
 const turnover=market.amountLabel==='沪深北成交额'&&market.quoteAt>=close&&
  market.quoteAt<=i.knownAt&&Number.isFinite(market.amount)?market.amount:null;
 const themes=i.themes;
 assert.equal(new Set(themes.map(x=>x.name)).size,themes.length);
 const ecology=i.ecology.find(x=>x.label==='当日封板');
 return {day,rec,levels,weather,marked,union,oneWord,turnover,themes,disclosures:doc.disclosures,
  sealed:ecology?.success??null,touched:ecology?.total??null};
}
const datesets=scope.map(load);
const days=datesets.map((x,i)=>{
 const {adv,dec,flat,total,observed,buckets,downLimit,upLimit}=x.rec.distribution;
 const gap=total-observed;
 const lowerNegative=buckets.below_7+buckets.limit_down;
 const majority=2*dec>observed?'down':2*adv>observed?'up':'neither';
 const prior=i?scope[i-1].distribution:null;
 const nextOpen=i+1<dates.length?Date.parse(dates[i+1]+'T09:30:00+08:00'):null;
 const plusOneCollateral=i?Math.min(prior.downLimit+missing(prior),downLimit+gap):null;
 return {date:x.day,advancers:adv,decliners:dec,flat,total,universeCount:observed,unobserved:gap,
  majority,robustEvenWithMissing:majority==='down'?2*dec>total:majority==='up'?2*adv>total:null,
  declineShare:ratio(dec,observed),lowerNegative,lowerNegativeShare:ratio(lowerNegative,observed),
  limitDown:downLimit,limitUp:upLimit,turnover:x.turnover,
  couldReachThousandDown:downLimit+gap>=1000,couldReachThousandUp:upLimit+gap>=1000,
  adjacentConsecutiveDownUpper:plusOneCollateral,weather:x.weather,
  inputKnownByNextOpen:nextOpen?x.rec.indexKnownAt<=nextOpen:null,
  sealed:x.sealed,touched:x.touched,oneWord:x.oneWord.size,
  marked:x.marked.map(m=>m.length),unique:x.union.size,overlap:sum(x.marked.map(m=>m.length))-x.union.size};
});
const projection=projectExtremeSessions(days);
const universe=[];
const later=[];
for(const [i,x] of datesets.entries()){
 const next=datesets[i+1];
 for(const [j,codes] of x.marked.entries())for(const code of codes){
  const row={strategyId:rules[j],symbol:code,signalDate:x.day};
  if(!next){later.push(row);continue;}
  const prior=match(x.levels,code);
  const observed=match(next.levels,code);
  const reason=!observed?'missing-code':observed.name!==prior.name?'name-conflict':
   observed.tier!==prior.level+'进'+(prior.level+1)?'tier-mismatch':
   observed.status==='停牌'?'suspended':!Number.isFinite(observed.change)||observed.change<-100?'no-change':null;
  const visible=days[i].inputKnownByNextOpen;
  universe.push({...row,date:next.day,selected:visible&&['yellow','green'].includes(x.weather),
   filteredOut:visible&&x.weather==='red',maturedReturnPct:reason?null:observed.change,reason,
   nextOneWord:!reason&&next.oneWord.has(code),firstSeal:reason?null:observed.firstSeal??null});
 }
}
const exposure=dates=>{
 const rows=universe.filter(r=>dates.includes(r.date));
 const r=projectStrategyExtremeExposure(rows,dates);
 return {dates,status:r.status,strategies:r.strategies.map(s=>{
  const all=rows.filter(x=>x.strategyId===s.strategyId),mature=all.filter(x=>x.maturedReturnPct!==null);
  const negative=count(mature,x=>x.maturedReturnPct<0);
  return {...s,unfiltered:{count:all.length,distinctSymbols:new Set(all.map(x=>x.symbol)).size,
   mature:mature.length,negative,flat:count(mature,x=>x.maturedReturnPct===0),positive:count(mature,x=>x.maturedReturnPct>0),
   errorRate:ratio(negative,mature.length),meanQuoteChangePct:ratio(sum(mature.map(x=>x.maturedReturnPct)),mature.length),
   nextOneWord:count(all,x=>x.nextOneWord),firstSeal0925:count(all,x=>x.nextOneWord&&x.firstSeal?.startsWith('09:25:'))}};
 })};
};
const daily=days.slice(1).map((d,i)=>{
 const rows=universe.filter(r=>r.date===d.date);
 const signs=rules.map(rule=>{
  const values=rows.filter(x=>x.strategyId===rule&&x.maturedReturnPct!==null).map(x=>x.maturedReturnPct);
  return {n:values.length,meanQuoteChangePct:ratio(sum(values),values.length)};
 });
 return {date:d.date,priorWeather:days[i].weather,majority:d.majority,signs,
  bothNegative:signs.every(x=>x.n>0)?signs.every(x=>x.meanQuoteChangePct<0):null,
  uniqueNextOneWord:new Set(rows.filter(x=>x.nextOneWord).map(x=>x.symbol)).size};
});
function themeLag(){
 const labels=datesets.map(x=>new Set(x.themes.map(t=>t.name)));
 function portion(xs){
  let pairs=0,stillThere=0;
  for(let i=1;i<xs.length;i++)for(const name of xs[i-1]){
   pairs++;if(xs[i].has(name))stillThere++;
  }
  return {pairs,stillThere,share:ratio(stillThere,pairs)};
 }
 const seen=new Set(),delays=[];
 for(const [i,names] of labels.entries())for(const name of names){
  if(seen.has(name))continue;
  seen.add(name);if(i===0)continue;
  for(const [j,rule] of rules.entries()){
   let delay=null,gap=false;
   for(let k=i;k<labels.length;k++){
    if(!labels[k].has(name)){gap=true;break;}
    const group=datesets[k].themes.find(t=>t.name===name);
    if(group.members.some(x=>datesets[k].marked[j].includes(x.code))){delay=k-i;break;}
   }
   delays.push({rule,delay,gap});
  }
 }
 return {firstHalf:portion(labels.slice(0,6)),secondHalf:portion(labels.slice(6)),bridge:portion(labels.slice(5,7)),
  leftCensored:labels[0].size,distinct:seen.size,perRule:rules.map(rule=>{
   const xs=delays.filter(x=>x.rule===rule);
   return {rule,sameDay:count(xs,x=>x.delay===0),later:count(xs,x=>x.delay>0),
    delayedSessions:xs.filter(x=>x.delay>0).map(x=>x.delay),interrupted:count(xs,x=>x.delay===null&&x.gap),
    rightCensored:count(xs,x=>x.delay===null&&!x.gap)};
  })};
}
function themeNet({day,disclosures:p,themes}){
 if(!p||p.day!==day||!(p.publishedAt<=p.knownAt&&p.knownAt<=asOf))return null;
 const single=p.rows.filter(x=>x.span.multi===false&&x.span.start===day&&x.span.end===day);
 if(single.length!==p.single)return null;
 const bySymbol=new Map();
 for(const x of single){
  const old=bySymbol.get(x.code);
  if(!Number.isFinite(x.net)||old===null||old&&['buy','sell','net','theme'].some(k=>old[k]!==x[k]))bySymbol.set(x.code,null);
  else bySymbol.set(x.code,x);
 }
 const unambiguous=[...bySymbol.values()].filter(x=>x&&themes.some(t=>t.name===x.theme&&t.members.some(m=>m.code===x.code)));
 return {day,single:single.length,multiExcluded:p.multi,unique:bySymbol.size,conflict:count([...bySymbol.values()],v=>!v),
  exactLabelAndMember:unambiguous.length,groups:themes.flatMap(t=>{
   const xs=unambiguous.filter(x=>x.theme===t.name);
   return xs.length?[{name:t.name,count:xs.length,reportedNetCents:sum(xs.map(x=>Math.round(x.net*100)))}]:[];
  })};
}
const reasons=Object.fromEntries([...new Set(universe.map(x=>x.reason).filter(Boolean))].map(k=>[k,count(universe,x=>x.reason===k)]));
const result={plan,methods,asOf,rules,days,extreme:{status:projection.status,
 exitability:projection.exitability,queueFill:projection.queueFill,streak:projection.limitStreaks,
 limitShares:projection.sessions.map(s=>[s.date,s.limitUpShare,s.limitDownShare]),labelledSessions:projection.labelledSessions},
 all:exposure(dates.slice(1)),majorityDown:exposure(daily.filter(x=>x.majority==='down').map(x=>x.date)),
 other:exposure(daily.filter(x=>x.majority!=='down').map(x=>x.date)),daily,reasonCounts:reasons,
 terminalUnknown:rules.map(rule=>count(later,x=>x.strategyId===rule)),themeLag:themeLag(),
 themeNet:datesets.map(themeNet),historicalInputsCertified:false,officialStrategyEvaluated:false,canTrade:false};
console.log(JSON.stringify(result,null,2));
