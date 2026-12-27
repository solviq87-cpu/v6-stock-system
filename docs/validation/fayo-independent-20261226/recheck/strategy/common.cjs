'use strict';
// A frozen historical-common-input cross-section. Produces decisions without reading subsequent prices.
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const D=process.env.FAYO_PRIVATE,O=__dirname,sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const req=require('node:module').createRequire(path.resolve('server.js'));
const R=req('./src/strategy/research36.js'),B=req('./src/strategy/research-playbook-engine.js'),G=req('./src/core/strategy-registry-coverage.js');
const packed=n=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,n+'.json.gz'))));
const X=packed('warm'),P=packed('warm-panel'),E=packed('panel-extra');
const registry=G.declaredLeaves(),day=X.calendar;
assert.deepEqual(JSON.parse(JSON.stringify(registry)),E.summary.registry);
assert.equal(sha(path.join(O,'common-plan.json')),'2da503e81f02c000e299e7349777a1bffdf0d1c4834ec015e350719a4ecee784');
assert.equal(P.summary.archive,sha(path.join(D,'warm.json.gz')));
const clocks=day.map(d=>{
 const groups=X.sources.filter(s=>s.days?.includes(d)||s.name.startsWith('quotes')&&s.name.slice(6,16)<=d&&s.name.slice(16,26)>=d);
 assert.equal(groups.length,1);return Date.parse(groups[0].knownAt);
});
const asOf=Math.max(...clocks),statuses=[],observed={},missing={},badClock=0;
let rows=0,known=0,unknown=0,nativeHits=0;
for(const [i,r]of P.rows.entries()){
 const {code,day:d,prefix:n}=r,j=day.indexOf(d);
 assert.equal(code,X.codes[Math.floor(i/60)]);assert.equal(j,day.length-60+i%60);
 if(n<61){statuses.push('?'.repeat(46));continue;}
 rows++;
 const bars=X.prices[code].slice(j-60,j+1).map((v,k)=>{
  const at=clocks[j-60+k];assert.ok(at>Date.parse(d+'T16:00:00+08:00'));
  return {code,symbol:code,date:day[j-60+k],open:v[2]/100,high:v[3]/100,low:v[4]/100,close:v[5]/100,pct:v[6]/100,volume:v[7],amount:v[8],
   source:'szse-1815-stock-snapshot-all-trades',observedAt:at,recordedAt:at,availableAt:at,knownAt:at,firstObservedAt:at,final:true,complete:true,closed:true,priceBasis:'unadjusted'};
 });
 assert.equal(bars.length,61);assert.equal(bars.at(-1).date,d);
 const q=R.evaluateResearch36({stock:{code,bars},asOf});
 assert.ok(q.researchOnly&&!q.canTrade&&!q.canNotify&&!q.productionWeightsChanged);
 const p=B.evaluatePlaybooks({symbol:code,bars});
 const mapped=q.evaluations.map((v,k)=>{
  const label='research36:'+v.id;assert.equal(label,registry[k+8].declaredKey);
  assert.ok(!v.productionEnabled&&v.experimental&&v.predictionProbability===null);
  for(const check of v.checks){
   if(check.missing){
    unknown++;
    const key=label+'|'+check.field;missing[key]=(missing[key]??0)+1;
   }else{
    known++;
    assert.equal(check.evidence.code,code);
    assert.ok(check.evidence.observedAt>Date.parse(d+'T16:00:00+08:00')&&check.evidence.recordedAt<=asOf);
   }
  }
  const a=({research_candidate:'p',not_matched:'f',insufficient_data:'?',disabled:'?'})[v.status];assert.ok(a);return a;
 }).join('');
 const plays=p.playbooks.map((v,k)=>{
  assert.equal(registry[k+44].declaredKey,'playbook:'+v.id);assert.ok(!v.autoTrade);
  const a=({candidate:'p',not_matched:'f',insufficient_data:'?'})[v.status];assert.ok(a);return a;
 }).join('');
 assert.equal(mapped.length,36);assert.equal(plays.length,10);statuses.push(mapped+plays);
 if(rows%10000===0)console.log('eligible',rows);
}
assert.equal(statuses.length,70020);
const versions=Object.fromEntries(['src/strategy/research36.js','src/strategy/research-playbook-engine.js','src/core/strategy-registry-coverage.js','strategies/research36.json','strategies/research-playbooks.json'].map(f=>[f,sha(f)]));
const out={plan:sha(path.join(O,'common-plan.json')),source:P.summary.archive,window:61,total:statuses.length,admitted:rows,knownFieldChecks:known,missingFieldChecks:unknown,missing,versions,cutoff:new Date(asOf).toISOString()};
const f=path.join(D,'common.json.gz');fs.writeFileSync(f,z.gzipSync(JSON.stringify({summary:out,statuses})));
fs.writeFileSync(path.join(O,'common-source.json'),JSON.stringify({...out,privateDecisions:sha(f)},null,2)+'\n');
console.log({rows,known,unknown,sha:sha(f)});
