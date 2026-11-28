'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {makeBundle,verifyBundle}=require('../src/core/integrated-run-bundle');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
test('strategy review evidence is preserved in the immutable research bundle when a later evaluation is created',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'g-review-archive-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const input=path.join(dir,'history.json'),outputRoot=path.join(dir,'runs');
 const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 const history={source:'fixture',asOf:dates.at(-1),splitDay:32,stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]};
 fs.writeFileSync(input,JSON.stringify(history));
 const first=makeBundle({historyPath:input,outputRoot});
 const names=fs.readdirSync(first.directory).sort();
 const before=Object.fromEntries(names.map(n=>[n,sha(fs.readFileSync(path.join(first.directory,n)))]));
 const report=JSON.parse(fs.readFileSync(path.join(first.directory,'report.json'),'utf8'));
 const systems=report.strategyDiagnostics.systems;
 assert.deepEqual(Object.keys(systems),['fourteen','bazi','gpt','python']);
 for(const row of Object.values(systems)){
  const {fingerprint,...review}=row.review;
  assert.equal(sha(JSON.stringify(review)),fingerprint);
  assert.equal(review.preserveHistory,true);assert.equal(review.automaticRetirement,false);
  assert.equal(review.verifiedIneffective,false);assert.equal(review.canApprove,false);
  assert.ok(Object.hasOwn(review,'holdoutIntegrity'));
 }
 assert.equal(verifyBundle(first.directory,{replay:true}).replayed,true);
 // Independent later dataset revision; a new report must not overwrite old evidence.
 history.stocks[0].bars.at(-1).volume=10001;
 fs.writeFileSync(input,JSON.stringify(history));
 const later=makeBundle({historyPath:input,outputRoot});
 assert.notEqual(first.runId,later.runId);
 assert.equal(verifyBundle(later.directory,{replay:true}).replayed,true);
 assert.deepEqual(Object.fromEntries(names.map(n=>[n,sha(fs.readFileSync(path.join(first.directory,n)))])),before);
 assert.equal(verifyBundle(first.directory,{replay:true}).replayed,true);
});
