'use strict';
// Aggregate-only 42.b. No server, network, raw learning records or strategy changes.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const bo=path.resolve(process.argv[2]);
const dt=path.join(bo,'docs/validation/digital-twin-20261211');
const inputs={};
function read(base,name,hash){
  const b=fs.readFileSync(path.join(base,name));
  assert.equal(createHash('sha256').update(b).digest('hex'),hash,name);
  inputs[name]=hash;
  return name.endsWith('.json')?JSON.parse(b):b;
}
read(__dirname,'42b-plan.md','644b3abdd0a96e17d40a7b43e4e4fb3882a29674fee8aab7fe7e20c8aa593410');
const relay=read(dt,'next-original-relay-20261215/result.json','25b59644c1c76852d7a8e170fd5288b54826d30fa1deed7b3daf4a14b4207378');
const market=read(dt,'next-original-market-20261215/next-extreme/result.json','96051342659bb2071c338dfcc4170372e345b110ee273f490fe4230fea5dfe67');
const calendar=read(bo,'config/research-calendar-2026.json','013dbddcd5b60175000d82c18051ccaebcf7476c72a13d9a6da7c48942d8e00f');
assert.equal(relay.calendar,inputs['config/research-calendar-2026.json']);
const stats='src/core/research-stats-validity.js';
read(bo,stats,'234125a66e2f0345ed871d8a8387e6a7595e773081023faf9f101c19d82e1703');
const {pairedClusterInterval}=require(path.join(bo,stats));
const base=relay.byType.yier, eligible=base.base.sealed;
assert.equal(eligible.registered,eligible.nextValid);
const sessions=calendar.sessions.filter(r=>r.open).map(r=>r.date);
const days=new Map(market.days.map(day=>[day.date,day]));
assert.equal(days.size,market.days.length);
const rows=[],unpaired=[],excluded=[];
const total=(xs,k)=>xs.reduce((s,x)=>s+x[k],0);
const mean=(xs,k)=>total(xs,k)/xs.length;
for(const [date,groups] of Object.entries(base.daily)){
  const i=sessions.indexOf(date),next=sessions[i+1];
  assert(i>=0 && next);
  for(const [version,r] of Object.entries(groups)){
    assert(r.maturity===r.registered || r.confirmedBase===0);
    assert(r.confirmedNextSealed<=r.confirmedBase);
    if(r.confirmedBase<r.registered) excluded.push({date,next,version,count:r.registered-r.confirmedBase,immature:r.registered-r.maturity});
    if(!r.confirmedBase) continue;
    const day=days.get(next),prior=days.get(date);
    const row={date,next,version,n:r.confirmedBase,k:r.confirmedNextSealed};
    if(!day || !prior) {unpaired.push({...row,missingPrior:!prior,missingNext:!day});continue;}
    assert(day.robustEvenWithMissing && day.total===day.universeCount+day.unobserved);
    assert(day.limitUp<=day.advancers && prior.limitUp>0);
    rows.push({...row,regime:day.majority,observed:day.universeCount,limitUp:day.limitUp,gap:day.unobserved,
      priorLimitUp:prior.limitUp,market:day.limitUp/day.universeCount,marketMax:(day.limitUp+day.unobserved)/day.total,
      consecutiveMax:Math.min(1,(day.limitUp+day.unobserved)/prior.limitUp)});
  }
}
assert.equal(total(rows,'n')+total(unpaired,'n'),eligible.nextValid);
assert.equal(total(rows,'k')+total(unpaired,'k'),eligible.nextSealed);
assert.equal(total(excluded,'count')+eligible.nextValid,base.all.registered);
const byDay=rs=>[...Map.groupBy(rs,x=>x.next)].map(([day,xs])=>{
  const {regime,market,marketMax,consecutiveMax}=xs[0];
  const n=total(xs,'n'),k=total(xs,'k'),rate=k/n;
  return {day,n,k,rate,regime,market,delta:rate-market,deltaAtMarketMax:rate-marketMax,
    consecutiveDeltaLow:rate-consecutiveMax,consecutiveDeltaHigh:rate};
});
const summary=rs=>{
  const a=byDay(rs);
  return {n:total(a,'n'),k:total(a,'k'),clusters:a.length,meanRate:mean(a,'rate'),meanMarket:mean(a,'market'),
    meanDelta:mean(a,'delta'),meanDeltaAtMarketMax:mean(a,'deltaAtMarketMax'),
    conservativeConsecutiveDeltaBounds:[mean(a,'consecutiveDeltaLow'),mean(a,'consecutiveDeltaHigh')],
    F05:pairedClusterInterval(a.map(({day,delta})=>({day,delta})))};
};
function signFlip(rs){
  const a=byDay(rs),g=a.length;
  assert(g>0&&g<=16);
  const observed=Math.abs(total(a,'delta'));
  let tails=0;
  for(let m=0;m<2**g;m++){
    const simulated=a.reduce((s,x,i)=>s+((m>>i)&1?x.delta:-x.delta),0);
    if(Math.abs(simulated)>=observed) tails++;
  }
  return {tails,possible:2**g,twoSided:tails/(2**g),independentSymmetricSignsVerified:false};
}
const group=k=>Object.fromEntries([...Map.groupBy(rows,r=>r[k])].map(([key,rs])=>[key,summary(rs)]));
console.log(JSON.stringify({id:'42.b',inputs,eligible,all:base.all,rows,unpaired,excluded,byDay:byDay(rows),combined:summary(rows),
  signFlip:signFlip(rows),byMarketMajority:group('regime'),byVersion:group('version'),
  sameTierBenchmarkObserved:false,independentHoldout:false,statisticalEdge:'unknown',acceptanceChanged:false},null,2));
