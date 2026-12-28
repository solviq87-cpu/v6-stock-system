'use strict';
// #168 STR13. Node 22 from V6_BO. Recompute gross label IC, not a paid
// execution, trading decision, or a confirmation of causal strategy decay.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const digest=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
const req=require('node:module').createRequire(path.resolve('server.js'));
const V=req('./src/core/taskbook-real-verification-runtime.cjs');
const root=path.resolve('..'), bytes=fs.readFileSync(path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json'));
assert.equal(digest(bytes),'0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
const {stocks,tradeDates:dates,splitDay:split}=JSON.parse(bytes);
const factors=V.factorDefinitions(root).defs.map(x=>x.id);
assert.deepEqual(factors,['qlib_cord20','qlib_vsumd20','qlib_wvma20','amihud_illiq20_rmb','qlib_sumd20']);
const names=stocks.map(s=>s.symbol),byName=new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
assert.equal(names.length,24);
assert.equal(byName.size,24);
assert.equal(dates.length-split,109);
for(const stock of stocks){
  assert.deepEqual(stock.bars.map(b=>b.date),dates);
  for(const b of stock.bars.slice(split-80)){
    assert.ok(V.replayBarUsable(b,b.date,stock.symbol));
    assert.equal(b.amount,undefined);
  }
}
const history=V.dailyLearning(root,dates,names,byName,split,factors).dailyReport;
const mean=xs=>xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
const round=n=>Number.isFinite(n)?Number(n.toFixed(6)):null;
const dot=(u,v)=>u.reduce((s,x,i)=>s+x*v[i],0);
function center(values){
  const average=mean(values);
  return values.map(x=>x-average);
}
function correlation(u,v){
  const x=center(u), y=center(v), denom=Math.sqrt(dot(x,x)*dot(y,y));
  return denom ? dot(x,y)/denom : null;
}
function ranks(values){
  const counts=new Map();
  for(const x of values)counts.set(x,(counts.get(x)||0)+1);
  let below=0;
  const r=new Map();
  for(const x of [...counts.keys()].sort((a,b)=>a-b)){
    r.set(x,below+(counts.get(x)+1)/2);
    below+=counts.get(x);
  }
  return values.map(x=>r.get(x));
}
// Price, volume and returns only. Do not replace absent CNY turnover with a proxy.
function features(bars,t){
  const first=bars[t-20],last=bars[t];
  let pricePath=0,volumePath=0;
  const returns=[],activity=[],weighted=[];
  for(let j=t-19;j<=t;j++){
    const a=bars[j-1], b=bars[j], r=b.close/a.close-1;
    pricePath+=Math.abs(b.close-a.close);
    volumePath+=Math.abs(b.volume-a.volume);
    returns.push(r);activity.push(Math.log1p(b.volume/a.volume));
    weighted.push(b.volume*Math.abs(r));
  }
  const deltas=center(weighted);
  return [correlation(returns,activity),volumePath?(last.volume-first.volume)/volumePath:null,
    mean(weighted)>0?Math.sqrt(dot(deltas,deltas)/19)/mean(weighted):null,
    null,pricePath?(last.close-first.close)/pricePath:null];
}
const key='recent-factor-decay-or-sign-reversal';
const prior=factors.map(()=>({observations:[],on:false}));
const counts={dailyCells:0,rankPairs:0,known:0,unknown:0,active:0,starts:0,continuations:0,clears:0,
  paused:0,secondary:0,secondaryAtTrigger:0,matured:0,duplicateObservations:0};
for(let i=0;i<history.length;i++){
  const t=split+i, day=history[i];
  assert.equal(day.day,dates[t]);
  assert.equal(day.noFutureData,true);
  assert.equal(day.version.productionWeightsChanged,false);
  assert.equal(day.version.approval.approvedByOwner,false);
  assert.equal(day.shadowTrial.promoted,0);
  assert.equal(day.strategyEvaluation.netReturnClaimed,false);
  assert.equal(day.version.rollbackPointer,day.version.previousVersionId);
  if(i)assert.equal(day.version.previousVersionId,history[i-1].version.versionId);
  const pairs=[];
  // Original horizons 1,3,5,10,20 and research 1,5,20,60.
  for(const horizon of [1,3,5,10,20,60])for(const s of stocks){
    const signal=t-horizon;
    const y=round(100*(s.bars[t].close/s.bars[signal].close-1));
    pairs.push({x:features(s.bars,signal),y});
  }
  assert.equal(day.newSamples.maturedLabels,pairs.length);
  assert.equal(day.newSamples.repeatedTargets,3*stocks.length);
  assert.equal(day.newSamples.protocolReceipts,pairs.length+3*stocks.length);
  assert.equal(day.dropped.count,0);
  counts.matured+=pairs.length;
  counts.duplicateObservations+=day.newSamples.repeatedTargets;
  for(const [j,id] of factors.entries()){
    const factor=day.factorEffect.find(f=>f.id===id);
    const health=day.health.find(f=>f.factorId===id);
    const state=day.candidateStates.find(f=>f.id===id);
    const rows=pairs.filter(p=>Number.isFinite(p.x[j]));
    const ic=rows.length<5?null:round(correlation(ranks(rows.map(p=>p.x[j])),ranks(rows.map(p=>p.y))));
    assert.equal(rows.length,factor.pairedSamples);
    assert.equal(ic,factor.ic,day.day+' '+id);
    assert.equal(factor.productionWeightsChanged,false);
    assert.equal(factor.canTrade,false);
    counts.rankPairs+=rows.length;
    counts.dailyCells++;
    const series=prior[j].observations;
    if(ic===null)counts.unknown++;
    else{series.push(ic);counts.known++;}
    const cut=Math.floor(series.length/2), early=mean(series.slice(0,cut)), recent=mean(series.slice(cut));
    const decay=series.length>=15 && (early*recent<=0 || recent*Math.sign(mean(series))<.05);
    assert.equal(factor.reasons.includes(key),decay);
    assert.equal(health.reasons.includes(key),decay);
    assert.equal(state.state==='冷却/暂停',decay);
    if(decay){
      counts.active++;
      counts.paused++;
      if(prior[j].on)counts.continuations++;
      else counts.starts++;
      if(state.reason!==key){
        counts.secondary++;
        if(!prior[j].on)counts.secondaryAtTrigger++;
      }
    }else if(prior[j].on)counts.clears++;
    prior[j].on=decay;
  }
}
const activeLast=prior.filter(x=>x.on).length;
assert.equal(counts.starts-counts.clears,activeLast);
assert.equal(counts.starts+counts.continuations,counts.active);
console.log(JSON.stringify({days:history.length,...counts,activeLast,changedWeights:false,
  costScope:'gross close-to-close labels only',productionApproval:false,formalSignoff:false}));
