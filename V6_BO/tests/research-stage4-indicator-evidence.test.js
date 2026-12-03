'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildStage4IndicatorEvidence:build}=require('../src/core/research-stage4-indicator-evidence');
function input(n=360){
 const dates=[];for(let t=Date.UTC(2024,0,1);dates.length<n;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 const asOf=Date.parse(dates.at(-1)+'T16:00:00+08:00');
 return {asOf,ohlcSeries:[{symbol:'600001',source:'tencent',priceBasis:'unadjusted',sampleSet:'test',bars:dates.map((date,i)=>{const close=100+i*.1+Math.sin(i)*.2;return {date,open:close-.05,close,high:close+.3,low:close-.3,knownAt:Date.parse(date+'T15:10:00+08:00'),complete:true};})}]};
}
test('original nine formulas share receipted bars and expose research numbers with independent units and raw risk denominators',()=>{
 const x=input(),frozen=JSON.stringify(x),r=build(x),s=r.series[0];assert.equal(s.items.length,9);
 assert.ok(s.items.every(i=>i.evidenceIds[0]===s.inputFingerprint&&i.canTrade===false&&i.canNotify===false&&i.canTrain===false));
 const item=id=>s.items.find(i=>i.taskId===id);
 for(const id of ['A01','A02','A03','A04','A05','A06','A07','A08'])assert.equal(item(id).status,'ok',id+': '+JSON.stringify(item(id)));
 const bars=x.ohlcSeries[0].bars;
 assert.ok(Math.abs(item('A06').metrics.midMomentumPct-(bars.at(-22).close/bars.at(-253).close-1)*100)<1e-10);
 assert.ok(item('A08').metrics.downsideDeviation>0);assert.equal(item('A08').metrics.residualRisk,null);
 assert.equal(item('A07').counts.limitTruncatedDays,null,'unknown institutional truncation count is not fabricated zero');
 const target=item('E01');assert.equal(target.status,'mature-label-only');assert.ok(target.label.labelKnownDay>target.label.signalDay);assert.equal(target.label.inputKnownAt,bars.at(-1).knownAt);
 assert.equal(JSON.stringify(x),frozen);assert.equal(r.canTrade,false);
});
test('bad civil dates, duplicate order, incomplete and late bars invalidate their entire formula scope without leaking a score',()=>{
 for(const mutate of [b=>b[10].date='2024-02-30',b=>b[10].date=b[9].date,b=>b[10].complete=false,b=>b[10].knownAt=Date.parse('2030-01-01'),b=>b[10].knownAt=Date.parse(b[10].date+'T14:59:00+08:00'),b=>b[10].high=b[10].low-1,b=>b[10].code='600002']){
  const x=input();mutate(x.ohlcSeries[0].bars);const r=build(x);assert.ok(r.series[0].items.every(i=>i.status==='unknown'&&i.metrics===null));assert.equal(r.series[0].inputKnownAt,null);
 }
});
test('same cutoff prefix is invariant; changed price or receipt invalidates original input identity, scope and budget remain independent',()=>{
 const x=input(),s=x.ohlcSeries[0],prefix={...x,asOf:s.bars[299].knownAt,ohlcSeries:[{...s,bars:s.bars.slice(0,300)}]},before=build(prefix);
 s.bars[359].close+=.01;assert.deepEqual(build(prefix),before);
 const changed=structuredClone(prefix);changed.ohlcSeries[0].bars[100].knownAt+=1;assert.notEqual(build(changed).series[0].inputFingerprint,before.series[0].inputFingerprint);
 const short=build({asOf:x.asOf,ohlcSeries:[{...s,bars:s.bars.slice(0,30)}]}).series[0];assert.equal(short.items.find(i=>i.taskId==='A06').reason,'insufficient-history');
 assert.throws(()=>build({...x,ohlcSeries:Array(5).fill(s)}),/预算/);
 assert.equal(build({asOf:x.asOf}).status,'not-evaluated');
});
