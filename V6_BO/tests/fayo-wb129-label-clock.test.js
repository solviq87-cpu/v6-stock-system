'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../src/core/wb129-research-evidence.cjs');
const archives=E.loadEvidenceArchives(require('node:path').resolve(__dirname,'../..'));
const defs=E.factorFormulaRegistry(archives);
const input=archives.wb122,start=input.splitDay-20;
const days=input.tradeDates.slice(start,start+41);
const sample={wb122:{tradeDates:days,splitDay:20,stocks:input.stocks.map(s=>({
  symbol:s.symbol,bars:s.bars.filter(b=>days.includes(b.date))
}))}};
const symbol='600008';
function frameWith(delta={},index=21) {
  const subset=structuredClone(sample);
  const row=subset.wb122.stocks.find(s=>s.symbol===symbol);
  Object.assign(row.bars.find(b=>b.date===days[index]),delta);
  return E.buildFrozenPanels(subset,defs);
}
const read=frame=>frame.panels[20].rows.find(r=>r.symbol===symbol);

test('WB129 label stops at the first unavailable close and does not change the frozen signal',()=>{
  const expected=read(frameWith());
  assert.ok(Number.isFinite(expected.labels[20])&&expected.values);
  for(const delta of [
    {closed:false},{volume:0},{suspended:true},{halt:true},{corporateAction:true},
    {priceBasis:'adjusted'},{symbol:'600004'},
    {knownAt:days[21]+'T14:59:59.999+08:00'},{knownAt:null},
    {knownAt:days[21]+'T15:00:00.001+08:00'},
    {observedAt:days[21]+'T15:00:00'},{observedAt:days[21]+'T15:10:01.001+08:00'},
    {observedAt:days[22]+'T15:00:00+08:00'}
  ]){
    const bad=read(frameWith(delta));
    assert.deepEqual(bad.values,expected.values);
    for(const h of E.REVIEW_HORIZONS){
      assert.equal(bad.labels[h],null,JSON.stringify(delta));
      assert.equal(bad.targetDates[h],null);
    }
  }
  const partial=read(frameWith({closed:false},24));
  assert.equal(partial.labels[1],expected.labels[1]);
  assert.equal(partial.labels[3],expected.labels[3]);
  for(const h of [5,10,20])assert.equal(partial.labels[h],null);
});

test('WB129 labels admit the receipt boundary in UTC and date a cross section by its last receipt',()=>{
  const exact=days[21]+'T07:10:01.000Z';
  const valid=frameWith({knownAt:days[21]+'T07:00:00Z',observedAt:exact});
  assert.deepEqual(read(valid).labels,read(frameWith()).labels);
  const day=E.dailyCrossSectionRankIC(valid,['qlib_cord20']).byFactor.qlib_cord20[1].days[20];
  assert.equal(day.status,'evaluated');
  assert.equal(Date.parse(day.labelKnownAt),Date.parse(exact));
});

test('STR08 keeps a fixed proxy denominator across a delayed close and its successor',()=>{
  const normal=frameWith();
  const late=frameWith({observedAt:days[21]+'T15:10:01.001+08:00'});
  assert.equal(normal.regimeBasis.proxy,'equal-weight-24-symbol-close-return');
  for(const i of [21,22]){
    assert.ok(Number.isFinite(normal.panels[i].marketProxyReturn));
    assert.equal(late.panels[i].marketProxyReturn,null);
  }
  for(let i=21;i<27;i++){
    assert.equal(late.panels[i].regimeScore,null);
    assert.equal(late.panels[i].regime,'unknown');
  }
  assert.equal(late.panels[27].regimeScore,normal.panels[27].regimeScore);
  for(const duplicate of ['stocks','tradeDates']){
    const altered=structuredClone(sample);
    altered.wb122[duplicate][1]=altered.wb122[duplicate][0];
    assert.throws(()=>E.buildFrozenPanels(altered,defs),/重复/);
    assert.throws(()=>E.factorFormulaRegistry({...archives,...altered}),/重复/);
  }
});
