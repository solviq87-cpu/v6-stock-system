'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const {stage,sha,loadWb122,patch,evidence} = require('./candidate.cjs');
const {checkArchive} = require('./replay.cjs');
const {settingsFor} = require('../../../V6_BO/src/core/dtl40-capacity-intake');
const {executionCapacity} = require('../../../V6_BO/src/core/execution-risk');
const {paperBuyLotSize,maxAffordableQuantity} = require('../../../V6_BO/src/core/trading-fees');
const {projectStrategyExtremeExposure} = require('../../../V6_BO/src/core/market-mechanism-risk');
const source = 'c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52:docs/validation/fayo-independent-20261226/recheck/market/regime-daily.csv';
const breadthSha = '570bcb1b2fba5e4ad0b79c1bb8affd703f7551ca2874427468e202213aa5aa0d';
const direction = (now,prior) => !Number.isFinite(prior)?'unknown':now>prior?'up':now<prior?'down':'flat';
const mean = a => a.length ? a.reduce((s,v) => s+v,0)/a.length : null;
const raw = fs.readFileSync(path.join(__dirname,'regime-daily.csv'));
function breadth(bytes=raw) {
  assert.equal(sha(bytes),breadthSha);
  const rows = bytes.toString().trim().split(/\r?\n/).slice(1).map(line => {
    const [day,total,observed,suspended,outside,up,down,flat,qualified,amount,,,,knownAt] = line.split(',');
    assert.equal(+up + +down + +flat,+observed);
    assert.equal(+observed + +suspended + +outside,+total);
    assert.ok(+amount > 0 && +qualified===0 && Date.parse(knownAt)>Date.parse(day+'T15:00:00+08:00'));
    return [day,{down:+down,observed:+observed,observedCny:+amount,knownAt}];
  });
  assert.equal(new Set(rows.map(([d]) => d)).size,84);
  return new Map(rows);
}
const dtl = settingsFor();
const capScenarios = [dtl.maxParticipationPct,5,0.001];
// Retrospective size sensitivity only. WB122 did not declare volumeUnit or
// amount on these bars. Test one explicit shares scenario separately and
// preserve the rejection of the undeclared raw record.
function capacity(symbol,prior,capital,policy) {
  const lot = paperBuyLotSize(symbol);
  const requested = maxAffordableQuantity({budget:capital,lotSize:lot,price:prior.close,tradeDate:prior.date,policy});
  const rawGate = executionCapacity({},prior,requested,lot,{maxParticipationPct:1});
  assert.equal(rawGate.shares,0);
  const caps = capScenarios.map(pct => executionCapacity({volumeUnit:'shares'},prior,requested,lot,
    {maxParticipationPct:pct}).shares);
  return {requested,caps,volume:prior.volume};
}
function capStats(rows,capital) {
  const xs = rows.map(r => r.capacity[capital]);
  return {n:xs.length,belowLot:xs.filter(r=>r.requested===0).length,byPct:capScenarios.map((pct,i)=>{
    const planned = xs.filter(r=>r.requested>0);
    const full = planned.filter(r=>r.caps[i]===r.requested);
    const blocked = planned.filter(r=>!r.caps[i]);
    return {pct,full:full.length,blocked:blocked.length,partial:planned.length-full.length-blocked.length,
      meanFraction:mean(planned.map(r=>r.caps[i]/r.requested))};
  })};
}
function readDetail(summary,bytes) {
  const raw = gunzipSync(bytes);
  assert.equal(sha(raw),summary.dailySha);
  const days = JSON.parse(raw);
  assert.equal(summary.patchSha,sha(fs.readFileSync(patch)));
  assert.equal(summary.pitVerified,false);
  return days;
}
function pairByDay(rows,group,control) {
  const map = new Map();
  for (const r of rows) {
    if (!r.netBp) continue;
    if (!map.has(r.date)) map.set(r.date,[]);
    map.get(r.date).push(r);
  }
  const paired = [];
  for (const [date,all] of map) {
    const a = all.filter(group), b = all.filter(control);
    if (!a.length || !b.length) continue;
    paired.push({date,delta:a[0].netBp.map((_,i) => mean(a.map(x=>x.netBp[i]))-mean(b.map(x=>x.netBp[i]))),
      lossDelta:mean(a.map(x=>+(x.netBp[0]<0)))-mean(b.map(x=>+(x.netBp[0]<0)))});
  }
  return {days:paired.length,deltaBp:paired.length?paired[0].delta.map((_,i)=>mean(paired.map(p=>p.delta[i]))):null,
    lossRateDelta:mean(paired.map(p=>p.lossDelta)),dates:paired.map(p=>p.date)};
}

function study(candidate) {
  const summary = JSON.parse(fs.readFileSync(path.join(evidence,'summary.json')));
  const days = readDetail(summary,fs.readFileSync(path.join(evidence,'daily.json.gz')));
  const market = breadth(), a = loadWb122();
  checkArchive(a);
  assert.equal(a.sha256,summary.archiveSha);
  assert.deepEqual(days.map(d=>d.date),a.tradeDates.slice(a.splitDay));
  assert.deepEqual([...market.keys()],days.slice(-84).map(d=>d.date));
  const capital = [summary.budget,...dtl.capitalLevels];
  const r36 = candidate.load('strategy/research36');
  const rules = r36.settings().filter(r => summary.comparable.includes('research36:'+r.id));
  const indices = summary.comparable.map(key=>({key,k:summary.matrix.findIndex(r=>r.key===key)}));
  const evaluation = [], dailyCapacity = [];
  const marketDirection = date => {
    const prev = a.tradeDates[a.tradeDates.indexOf(date)-1];
    return direction(market.get(date)?.observedCny,market.get(prev)?.observedCny);
  };
  for (const [j,d] of days.entries()) {
    const i = j+a.splitDay;
    const observations = [];
    assert.deepEqual(d.rows.map(x=>x.symbol),a.stocks.map(x=>x.symbol));
    for (const [n,item] of d.rows.entries()) {
      if (item.excluded) continue;
      const prefix = a.stocks[n].bars.slice(i-summary.lookback+1,i+1);
      assert.equal(sha(JSON.stringify(prefix)),item.digest);
      assert.ok(indices.every(({k}) => k>=0 && ['+','-'].includes(item.status[k])));
      const values = r36.dailyValues(prefix);
      const reasons = {};
      for (const rule of rules) {
        const name = 'research36:'+rule.id;
        assert.ok(rule.rules.every(r => typeof values[r.field]==='boolean'||Number.isFinite(values[r.field])));
        const failed = rule.rules.filter(r=>!r36.accepts(values[r.field],r)).map(r=>r.field);
        assert.equal(failed.length===0,item.status[indices.find(x=>x.key===name).k]==='+');
        reasons[name] = failed;
      }
      const capacities = Object.fromEntries(capital.map(c=>[c,capacity(item.symbol,prefix.at(-1),c,summary.fees)]));
      observations.push({...item,date:d.date,reasons,capacity:capacities,
        volumeDirection:direction(prefix.at(-1).volume,prefix.at(-2).volume),marketDirection:marketDirection(d.date)});
    }
    const limits = Object.fromEntries(capital.map(c => [c,capStats(observations,c)]));
    dailyCapacity.push({date:d.date,market:market.get(d.date)||null,limits});
    evaluation.push(...observations);
  }
  const historical = evaluation.flatMap(r => indices.map(({key,k}) => ({
    strategyId:key,symbol:r.symbol,date:r.date,selected:r.status[k]==='+',
    // Exactly one veto in the original conjunction. No transformation
    // of incomplete fields, or of other engines' non-hits, into rejects.
    filteredOut:r.reasons[key]?.length===1,maturedReturnPct:r.netBp?r.netBp[0]/100:null
  })));
  const all = days.map(d=>d.date);
  const dates = where => [...market].filter(([,v])=>where(v.down/v.observed)).map(([d])=>d);
  const groups = {all,missing:all.filter(d=>!market.has(d)),majority:dates(f=>f>.5),
    severe:dates(f=>f>.8),other:dates(f=>f<=.5)};
  const stratified = {};
  for (const [key,subset] of Object.entries(groups)) {
    const set = new Set(subset);
    const exposure = projectStrategyExtremeExposure(historical,subset);
    assert.equal(exposure.status,'descriptive-unverified');
    assert.equal(exposure.strategies.length,indices.length);
    for (const r of exposure.strategies) {
      if (!r.strategyId.startsWith('research36:')) {
        r.notSelected = r.neither;
        r.filteredOut = r.neither = null;
      }
    }
    const cells = evaluation.filter(x => set.has(x.date));
    const contrasts = indices.map(({key,k}) => {
      const hit = r=>r.status[k]==='+';
      const kept = cells.filter(hit);
      const limits = Object.fromEntries(capital.map(c=>[c,capStats(kept,c)]));
      const filters = rules.find(r=>'research36:'+r.id===key)?.rules.map(({field})=> {
        const vetoed = r=>r.reasons[key].length===1 && r.reasons[key][0]===field;
        const rejected = cells.filter(vetoed);
        return {field,rejected:rejected.length,priced:rejected.filter(r=>r.netBp).length,
          keptMinusVetoed:pairByDay(cells,hit,vetoed)};
      });
      return {key,hitMinusEqual:pairByDay(cells,hit,()=>true),limits,filters};
    });
    stratified[key] = {sessions:subset.length,cells:cells.length,
      excludedPrefix:subset.length*a.stocks.length-cells.length,exposure,contrasts};
  }
  const volumes = {};
  for (const key of ['volumeDirection','marketDirection']) {
    volumes[key] = {};
    for (const d of ['up','down','flat','unknown']) {
      const cohort = evaluation.filter(r=>r[key]===d);
      volumes[key][d] = Object.fromEntries(capital.map(c=>[c,capStats(cohort,c)]));
    }
  }
  return {source,breadthSha,dailySha:summary.dailySha,archiveSha:a.sha256,formationSha:summary.formationSha,
    priceSensitivityBp:summary.slips,capital,capScenarios,strictCapacity:null,marketCap:null,
    canTrade:false,eligibilityVerified:false,automaticPromotion:false,
    volumes,dailyCapacity,stratified};
}
module.exports = {breadth,capacity,readDetail,pairByDay,study};
if (require.main===module) {
  const copy=stage();
  try {
    const out = study(copy);
    const text = JSON.stringify(out,(k,v)=>typeof v==='number'?Number(v.toFixed(8)):v,2)+'\n';
    fs.writeFileSync(path.join(evidence,'exposure.json'),text);
    for(const [g,s] of Object.entries(out.stratified)) {
      const ct=s.contrasts.map(c=>c.hitMinusEqual).filter(x=>x.days);
      const paired=s.contrasts.flatMap(c=>c.filters||[]).filter(x=>x.keptMinusVetoed.days);
      console.log(g,s.sessions,s.cells,ct.length,ct.filter(x=>x.deltaBp[0]<0).length,paired.length);
    }
  } finally {copy.cleanup();}
}
