'use strict';
// Read the predeclared observations only. The provider's index list is kept
// intact, never optimised for the divergence count. No live sources.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const code=require.resolve('../../../../src/core/market-regime');
const methodSha256=sha(fs.readFileSync(code));
assert.equal(methodSha256,'42df8be8520960728d91801ef37452ea8ccf3226188f21dae783620dcc95ce29');
const {projectIndexBreadthDivergence}=require(code);
const dates=require('../../../../config/research-calendar-2026.json').sessions
 .filter(s=>s.open&&s.date>='2026-11-20'&&s.date<='2026-12-07').map(s=>s.date);
const asOf=Date.parse('2026-12-15T16:31:00+08:00');
const bound=require('./index-10-inputs.json');
assert.deepEqual(bound.map(x=>x.day),dates);
const records=bound.map(({day,sha256,revision,distribution:w})=>{
 const filename=path.join(process.argv[2],'dabanke-'+(day==='2026-12-07'?'20261207':day)+'.json');
 assert(fs.lstatSync(filename).isFile());
 const raw=fs.readFileSync(filename);
 assert.equal(sha(raw),sha256);
 const doc=JSON.parse(raw),{index}=doc,m=index.market;
 for(const [k,v] of Object.entries(w))assert.equal(index.distribution[k],v);
 assert.deepEqual([doc.day,index.day,w.day],[day,day,day]);
 assert.equal(doc.revision,revision);
 assert.equal(index.source,'打板客连板复盘');
 assert.equal(index.mode,'收盘');
 assert.equal(w.kind,'market-distribution');
 assert.equal(w.source,'打板客收盘涨跌分布');
 assert.equal(w.scope,'沪深京 A 股（含 ST）');
 const inSession=t=>Number.isSafeInteger(t)&&t>=Date.parse(day+'T15:00:00+08:00')&&t<=Date.parse(day+'T23:59:59.999+08:00');
 assert(inSession(m.quoteAt)&&m.quoteAt<=index.knownAt&&index.knownAt<=doc.knownAt&&doc.knownAt<=asOf);
 assert(inSession(w.quoteAt)&&w.quoteAt<=w.knownAt&&w.knownAt<=index.knownAt);
 assert.equal(w.adv+w.dec+w.flat,w.observed);assert(w.observed<=w.total);
 const indices=Object.fromEntries(m.indices.map(x=>[x.name,x.change]));
 assert.equal(Object.keys(indices).length,m.indices.length);
 return {day,indexAt:m.quoteAt,indexKnownAt:index.knownAt,breadthAt:w.quoteAt,breadthKnownAt:w.knownAt,
  observed:w.observed,total:w.total,adv:w.adv,dec:w.dec,flat:w.flat,indices};
});
const names=[...new Set(records.flatMap(x=>Object.keys(x.indices)))];
const result=names.map(name=>{
 const r=projectIndexBreadthDivergence(records.map(x=>({date:x.day,indexReturnPct:x.indices[name]??null,
  advancers:x.adv,decliners:x.dec,flat:x.flat})));
 const divergence=r.sessions.filter(x=>x.divergence);
 const weight=divergence.filter(x=>x.weightSupportPattern);
 const majority=weight.filter(x=>records.some(y=>y.day===x.date&&2*y.dec>y.total));
 return {name,known:r.knownSessions,unknown:r.unknownSessions,earningEffect:r.earningEffect,
  divergence:divergence.map(x=>x.date),weightSupportPattern:weight.map(x=>x.date),
  indexUpMajorityDownEvenIfAllMissingUp:majority.map(x=>x.date)};
});
console.log(JSON.stringify({asOf,methodSha256,scope:'沪深京 A 股（含 ST）',records,result,
  heavyWeightAttributionVerified:false,netReturnMeasured:false,acceptanceClaimed:false},null,2));
