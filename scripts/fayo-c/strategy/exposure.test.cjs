'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {stage,evidence} = require('./candidate.cjs');
const {breadth,capacity,readDetail,pairByDay,study} = require('./exposure.cjs');
const saved = JSON.parse(readFileSync(join(evidence,'exposure.json')));
const proof = JSON.parse(readFileSync(join(evidence,'summary.json')));
test('11.b/28.a/40.a/45.b whole ledger regenerates from archived prefixes, original gates and receipts',()=>{
  const copy = stage();
  try {
    const measured = study(copy);
    assert.deepEqual(JSON.parse(JSON.stringify(measured,(k,v)=>typeof v==='number'?Number(v.toFixed(8)):v)),saved);
  } finally { copy.cleanup(); }
});
test('11.b/28.a distinguish missing dates, non-hits, single veto and unpriced hits',()=>{
  assert.equal(breadth().size,84);
  assert.throws(()=>breadth(Buffer.from('2026-11-21,0,0')));
  assert.throws(()=>readDetail({...proof,dailySha:'0'.repeat(64)},readFileSync(join(evidence,'daily.json.gz'))));
  const {all,majority,severe,other,missing} = saved.stratified;
  assert.equal(all.cells,majority.cells+other.cells+missing.cells);
  assert.deepEqual([majority.sessions,severe.sessions,other.sessions,missing.sessions],[47,21,37,25]);
  for(const grouping of Object.values(saved.stratified)) {
    for(const {selected,filteredOut,neither,notSelected,strategyId} of grouping.exposure.strategies) {
      if (grouping===all) {
        const original = proof.matrix.find(x=>x.key===strategyId);
        assert.deepEqual([selected.count,selected.matured,selected.errorSelected],[original.pass,original.priced,original.loss]);
      }
      const parts = filteredOut ? [selected,filteredOut,neither] : [selected,notSelected];
      assert.equal(parts.reduce((s,g)=>s+g.count,0),grouping.cells);
      for(const sample of parts) {
        assert.equal(sample.count,sample.matured+sample.unknownLabel);
        if (!sample.matured) assert.equal(sample.errorRate,null);
      }
    }
  }
});
test('45.b single-veto controls do not repeat failures and require the same day with known outcomes',()=>{
  for (const g of Object.values(saved.stratified)) for (const r of g.contrasts.filter(c=>c.filters)) {
    const counts = g.exposure.strategies.find(x=>x.strategyId===r.key).filteredOut;
    assert.equal(r.filters.reduce((s,x)=>s+x.rejected,0),counts.count);
    assert.equal(r.filters.reduce((s,x)=>s+x.priced,0),counts.matured);
  }
  const xs = [{date:'2026-11-20',hit:true,netBp:[0]},{date:'2026-11-20',hit:false},
    {date:'2026-11-23',hit:false,netBp:[-8]}];
  const compare = () => pairByDay(xs,x=>x.hit,x=>!x.hit);
  assert.equal(compare().deltaBp,null);
  xs[1].netBp=[-3];
  assert.deepEqual(compare().deltaBp,[3]);
  assert.equal(compare().days,1);
});
test('40.a lot, prior-volume only, partial capacity and strict metadata rejection',()=>{
  const r = capacity('600000',{date:'2026-11-20',close:10,volume:10000},100000,proof.fees);
  assert.deepEqual(r.caps,[100,500,0]);
  assert.equal(saved.strictCapacity,null);
  assert.equal(saved.marketCap,null);
  for (const cohorts of Object.values(saved.volumes)) {
    for (const amount of saved.capital) {
      const groups = Object.values(cohorts).map(d=>d[amount]);
      assert.equal(groups.reduce((s,x)=>s+x.n,0),proof.eligible);
      for(const group of groups) for(const {full,partial,blocked} of group.byPct)
        assert.equal(full+partial+blocked+group.belowLot,group.n);
    }
  }
});
