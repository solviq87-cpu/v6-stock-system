'use strict';
// #168 51.a–d. Run in V6_BO, Node 22. No external trading or notification.
// Freeze the original 60 dates and 61-bar window against the independent
// WB-122 archive. Keep its smaller universe and later availability separate.
// Never treat the Git archive time as the original publication timestamp.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { createHash } = require('node:crypto');
const req = require('node:module').createRequire(path.resolve('server.js'));
const digest = v => createHash('sha256').update(v).digest('hex');
const G = req('./src/core/strategy-registry-coverage.js');
const R = req('./src/strategy/research36.js');
const P = req('./src/strategy/research-playbook-engine.js');
const {replayBarUsable} = req('./src/core/taskbook-real-verification-runtime.cjs');
const input = fs.readFileSync(path.resolve('../docs/validation/fayo-wb122-real-market-input-20261225.json'));
const original = '0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6';
assert.equal(digest(input), original);
// First committed b4fc0f7e2831e9e4dc5f461216f2ddba43f69f6d, %cI.
// The archive establishes the latest possible receipt here. It does not
// demonstrate that the values could be observed on the signal dates.
const archiveAt = Date.parse('2026-12-25T21:28:03+08:00');
const {source, provider, stocks, tradeDates} = JSON.parse(input);
const dates = req('./config/research-calendar-2026.json').sessions
  .filter(x=>x.open && x.date>='2026-07-03' && x.date<='2026-12-25').map(x=>x.date);
assert.equal(dates.length,120);
assert.deepEqual(tradeDates.slice(-dates.length),dates);
assert.equal(dates[60],'2026-09-28');
assert.equal(stocks.length,24);
assert.equal(new Set(stocks.map(x=>x.symbol)).size,stocks.length);
const registry = G.declaredLeaves();
assert.equal(new Set(registry.map(x=>x.declaredKey)).size,54);
const plan = {original, archiveAt, dates, source, provider, prefixBars:61, signalDays:60,
  registry:registry.map(x=>x.declaredKey),symbols:stocks.map(x=>x.symbol), failed:'f',unknown:'?',
  eligible:'All 61 bars replayBarUsable, one common symbol and date. Use no subsequent bars for the signal.',
  complete:'Comparable only when known on every eligible symbol-day. Preserve absent and unpriced rows.',
  formal:'No ranking or execution claim without contemporaneous original receipts and daily status.'};
const planDigest = digest(JSON.stringify(plan));
const folds = [];
let missingStatus=0,late=0;
for(const stock of stocks){
  const code=stock.symbol;
  assert.equal(stock.provider,provider);
  assert.equal(stock.source,source);
  assert.equal(stock.priceBasis,'unadjusted');
  const originals=new Map(stock.bars.map(b=>[b.date,b]));
  assert.equal(originals.size,stock.bars.length);
  const inputs=dates.map(day=>{
    const b=originals.get(day);
    if(!replayBarUsable(b,day,code))return null;
    const observedAt=Date.parse(b.observedAt),knownAt=Date.parse(b.knownAt);
    assert.ok(observedAt<=archiveAt&&knownAt<=archiveAt);
    return Object.freeze({...b, code, symbol:code, source, observedAt, knownAt,
      availableAt:archiveAt, recordedAt:archiveAt, final:b.closed});
  });
  for(let t=60;t<dates.length;t++){
    const bars=inputs.slice(t-60,t+1);
    const day=dates[t];
    assert.equal(bars.length,61);
    const available=bars.every(Boolean);
    if(!originals.get(day)?.statusKnownAt)missingStatus++;
    if(archiveAt>Date.parse(day+'T16:00:00+08:00'))late++;
    folds.push(Object.freeze({code,day,bars:Object.freeze(bars),available}));
  }
}
assert.equal(folds.length,1440);
assert.equal(late,folds.length);
assert.equal(missingStatus,folds.length);
assert.equal(planDigest,'f1444462e08b7b18cc5eb43a18dbbecb5e22e6485be6a9adf6698fa4cf865d63');
const states = {research_candidate:'p',candidate:'p',not_matched:'f',insufficient_data:'?',disabled:'?'};
const keyStates = registry.map(r=>({key:r.declaredKey, p:0,f:0,'?':0}));
const calendar = new Map();
const rows=[];
const missing=new Map();
const originalState=digest(JSON.stringify(folds));
for(const row of folds){
  // The 8 native registrations require original independent signal sources.
  // No native inputs are reconstructed from this close-only collection.
  const values=Array(registry.length).fill('?');
  if(row.available){
    const stock={code:row.code,symbol:row.code,bars:row.bars};
    assert.equal(row.bars.at(-1).date,row.day);
    const q=R.evaluateResearch36({stock,asOf:archiveAt});
    assert.equal(q.researchOnly,true);
    for(const k of ['canTrade','canNotify','productionWeightsChanged'])assert.equal(q[k],false);
    const p=P.evaluatePlaybooks(stock);
    assert.equal(q.evaluations.length,36);
    assert.equal(p.playbooks.length,10);
    for(const [start,family,list] of [[8,'research36',q.evaluations],[44,'playbook',p.playbooks]]){
      for(const [k,v] of list.entries()){
        assert.equal(family+':'+v.id,registry[start+k].declaredKey);
        assert.ok(!v.productionEnabled&&!v.autoTrade&&Object.hasOwn(states,v.status));
        values[start+k]=states[v.status];
        if(family==='research36'){
          for(const check of v.checks){
            if(check.missing)missing.set(check.missing,(missing.get(check.missing)||0)+1);
            else{
              assert.equal(check.evidence.code,row.code);
              assert.equal(check.evidence.recordedAt,archiveAt);
              assert.equal(check.evidence.observedAt,row.bars.at(-1).observedAt);
            }
          }
        }
      }
    }
  }
  for(const [i,status] of values.entries())keyStates[i][status]++;
  if(!calendar.has(row.day))calendar.set(row.day,[]);
  calendar.get(row.day).push(values);
  rows.push(values.join(''));
}
assert.equal(digest(JSON.stringify(folds)),originalState);
assert.equal(calendar.size,60);
const eligible=folds.filter(row=>row.available).length;
const comparable=keyStates.filter(k=>k.p+k.f===eligible);
const indices=comparable.map(k=>keyStates.indexOf(k));
for(const k of keyStates)assert.equal(k.p+k.f+k['?'],folds.length);
const noHitDays=[], daily=[];
for(const [day,obs] of calendar){
  assert.equal(obs.length,24);
  const hitGroups=indices.filter(i=>obs.some(row=>row[i]==='p')).length;
  if(hitGroups<comparable.length)noHitDays.push(day);
  daily.push(hitGroups);
}
const sum=k=>keyStates.reduce((n,x)=>n+x[k],0);
assert.equal(sum('p')+sum('f')+sum('?'),54*1440);
const groupCounts={};
for(const [index,k] of keyStates.entries()){
  const family=k.key.split(':')[0], group=groupCounts[family]??={passes:0,fails:0,unknown:0};
  group.passes+=k.p;group.fails+=k.f;group.unknown+=k['?'];
  if(index<8)assert.equal(k['?'],folds.length);
}
assert.equal(sharedDates(),daily.length-noHitDays.length);
function sharedDates(){
  // Cross-check by original symbol-major offsets, independent of day grouping.
  return Array.from({length:60},(_,t)=>t).filter(t=>indices.every(i=>
    stocks.some((_,j)=>rows[j*60+t][i]==='p'))).length;
}
const report={archive:original,planDigest,decisions:digest(rows.join('\n')),
  registered:keyStates.length,eligible,late,missingStatus,days:daily.length,
  passes:sum('p'),fails:sum('f'),unknown:sum('?'),
  comparable:comparable.map(x=>x.key),unranked:54-comparable.length,
  groupCounts,staleChecks:missing.get('证据超过研究时效')||0,
  sharedSignalDays:sharedDates(),exactExecutionDays:0,
  productionRanking:false, historicalStudyOnly:true, dispatch:false, formalSignoff:false};
console.log(JSON.stringify(report));
