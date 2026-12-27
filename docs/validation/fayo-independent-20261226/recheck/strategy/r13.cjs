'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [archive,base,patched,scope]=process.argv.slice(2).map(x=>path.resolve(x)),O=__dirname,D=process.env.FAYO_PRIVATE;
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p));
const X=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,'warm.json.gz'))));
const P=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,'warm-panel.json.gz'))));
assert.equal(P.summary.archive,require('./warm-receipts.json').digest);
const proof=read(path.join(scope,'sources.json')).proofs,radar=read(path.join(scope,'radar.json'));
const retained={};
for(const key of ['E062','E070']){
 const file=path.join(base,proof[key].path);
 assert.equal(hash(file),proof[key].sha256);retained[key]=proof[key];
}
const r=read(path.join(base,proof.E062.path)),p=read(path.join(base,proof.E070.path));
assert.deepEqual(r.originalPatterns,radar.originalPatternRows);assert.deepEqual(r.dec23Patterns,radar.december23PatternCounts);
const dual=[];
for(const panel of p.panels){
 const counts=[...panel.coverage.matchAll(/^(.+?)：实算 命中 (\d+) \/ 未命中 (\d+) \/ 未检查 (\d+)/gm)].map(m=>m.slice(1));
 assert.deepEqual(counts,r.originalPatterns);
 const sums=counts.map(t=>t.slice(1).reduce((s,n)=>s+Number(n),0));
 assert.deepEqual(sums,[...Array(6).fill(5582),...Array(6).fill(2)]);dual.push({archivedRole:panel.role,width:panel.width,sums});
}
assert.deepEqual(dual.map(d=>d.width).sort(),[1440,390]);
assert.equal(Object.keys(r.dec23Patterns).length,6);
for(const t of Object.values(r.dec23Patterns))assert.equal(t.reduce((s,n)=>s+n,0),5583);
const targets=require('./warm-cases.json').filter(r=>Object.keys(r.changes).some(k=>k.startsWith('six/')));
assert.equal(targets.length,15);
const files=['analysis.js','myrules.js','src/core/radar-pattern-execution.js','src/core/native-technical-pattern-evidence.js'];
function run(dir,fix){
 const req=require('node:module').createRequire(path.join(dir,'V6_BO/server.js'));
 const R=req('./src/core/radar-pattern-execution.js');
 const hashes=Object.fromEntries(files.map(f=>[f,hash(path.join(dir,'V6_BO',f))]));
 const changes=[],reports=[];
 for(const r of targets){
  const {code,day}=r,j=X.calendar.indexOf(day);
  assert.ok(!['2026-12-21','2026-12-23'].includes(day));
  const ref=P.rows.find(y=>y.code===code&&y.day===day),n=Math.min(80,ref.prefix);
  const rows=X.prices[code].slice(j-n+1,j+1).map((v,k)=>({code,date:X.calendar[j-n+1+k],open:v[2]/100,high:v[3]/100,low:v[4]/100,close:v[5]/100,pct:v[6]/100,volume:v[7],amount:v[8],priceBasis:'unadjusted',final:true}));
  const q={},stock={code,price:rows.at(-1).close,name:X.prices[code][j][0]};
  R.capturePatternChecks(q,{stock,rows});
  const [key,flip]=Object.entries(r.changes).find(([k])=>k.startsWith('six/')),id=key.slice(4);
  const verdict=q.patternChecks.find(y=>y.id===id);
  assert.ok(verdict);
  const expected=flip.split('>')[+fix]==='p'?'pass':'fail';assert.equal(expected,verdict.status);
  const sign=u=>u.status==='pass'?'p':u.status==='fail'?'f':'?';
  if(!fix)assert.equal(q.patternChecks.map(sign).join(''),ref.six);
  for(const publication of [false,true]){
   const batch=R.createPatternBatch({publication});
   batch.record('evaluated',q.patternChecks);
   batch.record('reused',q.patternChecks);
   batch.record('reused',null);
   const projected=R.projectPatternBatch(batch.finish(),{evaluated:1,reused:2},{publication});
   assert.ok(projected&&!projected.canTrade&&!projected.canNotify&&!projected.verifiedLive);
   for(const q0 of q.patternChecks){
    const t=projected.patterns.find(y=>y.id===q0.id);
    assert.equal(t.version,q0.version);assert.equal(t.reusedUnknown,1);
    assert.deepEqual([t.matched,t.checkedNoHit,t.notChecked],[+(q0.status==='pass'),+(q0.status==='fail'),+(q0.status==='unknown')]);
    assert.deepEqual([t.reusedMatched,t.reusedCheckedNoHit,t.reusedNotChecked],[t.matched,t.checkedNoHit,t.notChecked]);
   }
   reports.push(projected);
  }
  changes.push({code,day,row:r.szseRow,n,id,version:verdict.version,status:verdict.status});
 }
 return {hashes,reports:reports.length,digest:crypto.createHash('sha256').update(JSON.stringify(reports)).digest('hex'),changes};
}
const prior=run(archive,false),original=run(base,false),after=run(patched,true);
assert.equal(prior.digest,original.digest);assert.notEqual(prior.digest,after.digest);
const output={order:'R13',issue831:'https://github.com/solviq87-cpu/v6-stock-system/pull/831',issueUpdated:'2026-12-07T09:26:50Z',
 legacyEvidence:retained,origins:{prior:radar.sha,original:'3e29ad446a3b3f053d8090ed46a85015617723fe',after:['trend-exact','trend-admission','trend-value-label']},
 dual,dec23:r.dec23Patterns,warm:P.summary.archive,prior,original,after};
fs.writeFileSync(path.join(O,'r13.json'),JSON.stringify(output,null,2)+'\n');
console.log({prior:prior.digest,original:original.digest,after:after.digest});
