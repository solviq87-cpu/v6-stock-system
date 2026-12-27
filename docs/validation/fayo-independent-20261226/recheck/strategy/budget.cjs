'use strict';
// Native historical monitoring records plus an explicitly synthetic sixth-slot control in memory only.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js')),V=req('./src/core/taskbook-real-verification-runtime.cjs'),L=req('./src/core/wb129-learning-ledger.cjs'),B=req('./src/core/factor-global-trial-budget');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const reject=fn=>{try{fn();}catch(e){return e.message;}throw Error('Expected guard');};
const ctx=L.loadContext('..'),{dates,syms,bySym}=ctx,pack=ctx.packHash;
const inherited=L.persistentRecords(ctx),base=L.trialWindow(inherited.trialArchives,dates,pack);
const N=V.dailyLearning('..',dates,syms,bySym,ctx.input.splitDay,V.factorDefinitions('..').defs.map(d=>d.id));
const records=N.trialLedger.entries;
const charge=records.filter(r=>r.trialAudit?.status==='consumed');assert.equal(charge.length,5);
assert(records.every(r=>r.shadowOnly&&!r.canTrade&&!r.productionWeightsChanged&&!r.productionStrategyChanged&&!r.autoPromotion&&!r.verifiedLive));
for(const r of records){const {fingerprint,...payload}=r;assert.equal(fingerprint,sha(JSON.stringify(payload)));}
const result={originalFiles:{'src/core/wb129-learning-ledger.cjs':sha(fs.readFileSync('src/core/wb129-learning-ledger.cjs')),'src/core/factor-global-trial-budget.js':sha(fs.readFileSync('src/core/factor-global-trial-budget.js'))},originalInventory:{searchedFiles:inherited.filesScanned,trialRecords:inherited.trialArchives.length,registered:inherited.preregistrations.length,verifiedSeeds:inherited.preregistrations.filter(x=>x.verified).length,promotionReviews:inherited.promotionReviews.length,linkedReversals:inherited.rollbackReceipts.length,evidence:base.budget.archiveEvidence},historicalReplay:{entries:records.length,ledgerHash:sha(JSON.stringify(records)),pack,inspected:charge.map(r=>({day:r.lastObservationDay,first:r.trialAudit.firstHoldoutDay,days:r.trialAudit.holdoutDays,n:r.trialAudit.trialNumber,fingerprint:r.fingerprint}))}};
assert.equal(records.length,114);const original=B.assessGlobalTrialBudget(records,dates,pack);assert.equal(original.usedTrials,5);assert.equal(original.remainingTrials,1);
const reversed=B.assessGlobalTrialBudget(records.slice().reverse(),dates,pack);assert.deepEqual(reversed,original);result.historicalReplay.budget=original;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-budget-history-'));const store=path.join(dir,'docs','validation');fs.mkdirSync(store,{recursive:true});
function inspect(){const inv=L.persistentRecords({...ctx,root:dir});return L.trialWindow(inv.trialArchives,dates,pack);}
try{
 for(let i=0;i<2603;i++)fs.writeFileSync(path.join(store,'ancillary-'+String(i).padStart(4,'0')+'.json'),'{}');
 for(const [i,row]of records.entries())fs.writeFileSync(path.join(store,'shadow-'+String(i).padStart(4,'0')+'.json'),JSON.stringify(row));
 const disk=inspect();assert.equal(disk.files.length,114);assert.deepEqual(disk.budget,original);
 const code=`const W=require('./src/core/wb129-learning-ledger.cjs'),ctx=W.loadContext('..'),e=W.persistentRecords({...ctx,root:process.argv[1]});const b=W.trialWindow(e.trialArchives,ctx.dates,ctx.packHash);console.log(JSON.stringify({n:e.trialArchives.length,budget:b.budget}));`;
 const run=cp.spawnSync(process.execPath,['-e',code,dir],{encoding:'utf8'});
 assert.equal(run.status,0);const cold=JSON.parse(run.stdout);assert.equal(cold.n,114);assert.deepEqual(cold.budget,original);
 result.disk={unrelated:2603,accepted:disk.files.length,cold: cold.n,hashMatched:true};
 for(let i=0;i<2501-114;i++)fs.writeFileSync(path.join(store,'prereg-cap-test-'+i+'.json'),'{}');
 result.disk.tooManyCandidates=reject(inspect);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
const audit=(r,d=dates,p=pack)=>B.assessGlobalTrialBudget(r,d,p);
const sixth=structuredClone(charge.at(-1));
sixth.packFingerprint=sha('isolated-different-model-version');
sixth.lastObservationDay=dates.at(-1);sixth.holdout.firstFreshDay=dates.at(-5);
Object.assign(sixth.trialAudit,{firstHoldoutDay:dates.at(-5),lastHoldoutDay:dates.at(-1),holdoutDays:5,trialNumber:6,candidateFingerprint:sha('isolated-threshold-test-not-an-economic-or-production-trial'),previousTrialFingerprint:charge.at(-1).fingerprint});
function reseal(r){const {fingerprint,...payload}=r;return {...payload,fingerprint:sha(JSON.stringify(payload))};}
const all=records.concat(reseal(sixth)),control=audit(all);
assert.equal(control.status,'budget-exhausted');assert.equal(control.usedTrials,6);assert.equal(control.remainingTrials,0);assert(!control.canTrade&&!control.productionWeightsChanged);
const future=req('./config/research-calendar-2026.json').sessions.filter(r=>r.open&&r.date>dates.at(-1)).map(r=>r.date);
const expiry=[dates,...future.map((_,i)=>dates.concat(future.slice(0,i+1)))].map(d=>{
 const a=audit(all,d);const used=all.filter(e=>e.trialAudit&&d.slice(-90).includes(e.lastObservationDay)).length;
 assert.equal(used,a.usedTrials);assert.equal(a.allTimeTrialCount,6);
 return {asOf:d.at(-1),windowStart:a.windowStartDay,used,remaining:a.remainingTrials};
});
const bad=structuredClone(sixth);bad.status='paused-shadow-cooldown';
const overlap=structuredClone(sixth);overlap.trialAudit.firstHoldoutDay=charge.at(-1).lastObservationDay;overlap.holdout.firstFreshDay=overlap.trialAudit.firstHoldoutDay;
const guards={overlap:reject(()=>audit(records.concat(reseal(overlap)))),duplicate:reject(()=>audit(records.concat(charge[0]))),tamper:reject(()=>audit(records.concat(sixth))),disguise:reject(()=>audit(records.concat(reseal(bad)))),chain:reject(()=>audit(all.filter(r=>r!==charge[2]))),clock:reject(()=>audit(all,dates.slice(0,-1))),dayDuplicate:reject(()=>audit(records,dates.concat(dates.at(-1)))),resetModelStillUsed:audit(all,dates,sha('unrelated-pack')).usedTrials};
assert.equal(guards.resetModelStillUsed,6);result.syntheticControls={sixthReceipt:control.status,noAutoPromotion:true,remaining:control.remainingTrials,expiry,guards};
result.scope='Original inventory is separate from the 114 in-memory replay diagnostics. Six-slot stress was synthetic, never submitted to an account or invoked as a strategy trial.';
fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');console.log(result.originalInventory,result.disk,result.syntheticControls);
