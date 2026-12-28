'use strict';
const fs=require('node:fs'),path=require('node:path'), assert=require('node:assert/strict'), sha=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
const root=path.resolve('..'),load=require('node:module').createRequire(path.resolve('server.js'));
const c=load('./src/core/total-taskbook-closure-runtime.cjs'),v=load('./src/core/taskbook-real-verification-runtime.cjs');
const file=path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json'),text=fs.readFileSync(file);
const d=JSON.parse(text), symbols=d.stocks.map(s=>s.symbol), dates=d.tradeDates;
const p=load('./src/core/learning-restore-proof.cjs');
const fp=v.factorDefinitions(root).defs.map(r=>r.id);
let out={node:process.version,head:process.env.AUDIT_SHA,scope:'WB122 archived unadjusted observations, historical research only. Mutations on isolated in-memory copies. No broker orders, simulated orders submitted externally, signals, notifications or investment performance.',archive:sha(text),versions:{},cases:{}};
for(const f of ['taskbook-real-verification-runtime.cjs','total-taskbook-closure-runtime.cjs'])out.versions[f]=sha(fs.readFileSync('src/core/'+f));
const sample = dates.length-2;
const rows = d.stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]);
const original = new Map(rows),target=dates.at(-1),prev=dates.at(-2),first=symbols[0],other=symbols[1];
assert.notEqual(original.get(first).get(target).close,original.get(other).get(target).close);
const control=(key,patch)=>{
 const map=structuredClone(original);
 const row=map.get(first).get(target);
 if(patch===null)map.get(first).delete(target);else Object.assign(row,patch);
 const l=v.dailyLearning(root,dates,symbols,map,sample,fp);
 const last=l.dailyReport.at(-1);
 const f=v.verifyFactors(root,dates,symbols,map,d.splitDay);
 out.cases[key]={newSignals:last.newSamples.signalsFrozen,byHorizon:last.returnDrift.byHorizon,matured:last.returnDrift.maturedLabels,excluded:last.returnDrift.excludedLabels,meanReturnPct:last.returnDrift.meanReturnPct,changes:l.dailyReport[0].health.map(r=>[r.factorId,r.meanIC,r.meanShift]),missing:last.health.filter(r=>r.meanIC===null).map(r=>[r.factorId,r.meanShift]),ic:f.validity.map(x=>[x.id,x.meanIC]),forecastUnchanged:sha(JSON.stringify(l.dailyReport[0]))};
}
for(const [key,patch] of Object.entries({normal:{},foreign:{...original.get(other).get(target),symbol:other},late:{...original.get(other).get(target),observedAt:target+'T15:10:01.001+08:00'},absent:null})){
 try{control(key,patch)}catch(error){console.error(key,error.stack)}
}
const learning=c.learningLoop(root,c.marketFoundation(root),c.businessLoop(root));
const reports=learning.dailyLearning.dailyReport;
out.native={days:reports.length,distinctHealth:learning.dailyLearning.distinctHealthResults,invalidShifts:reports.reduce((n,r,i)=>n+r.health.filter(m=>Number.isFinite(m.meanShift)&&(!Number.isFinite(m.meanIC)||!Number.isFinite(reports[i-1]?.health.find(t=>t.factorId===m.factorId)?.meanIC))).length,0),unknownFactor:reports.filter(r=>r.health.some(m=>m.meanIC===null&&m.meanShift===0)).length,head:learning.dailyLearning.versionChainHead,proof:p.verifiedRestore(root,learning,JSON.parse(fs.readFileSync(path.join(root,'docs/validation',c.SUBSTANCE_EVIDENCE.learningRestore)))),reportsWithoutShifts:sha(JSON.stringify(reports,(k,v)=>['meanShift','version'].includes(k)?undefined:v))};
const api=load('./src/core/fayo-integration-runtime.cjs'), taskbook={learning,verification:{dailyLearning:learning.dailyLearning}};
const digest=sha(JSON.stringify(taskbook));
const read=q=>JSON.parse(JSON.stringify(api.replyFor(root,c.ROUTE,new URL(c.ROUTE+q,'http://localhost'),'edit',{taskbook}).body));
const detail=read('?view=detail');
const projected={learning:detail.learning,verification:detail.verification,learnSection:read('?section=learning').data,verifySection:read('?section=verification').data};
out.views={};
for(const [k,r] of Object.entries(projected)){
 const daily=r.dailyLearning.dailyReport;
 if(r.dailyReport){
   assert.deepEqual(daily.map(x=>x.health),r.dailyReport.map(x=>x.inputQuality));
   assert.deepEqual(daily.at(-1).health,r.factorHealth.factors);
 }
 assert.equal(daily.length,reports.length);
 let valid=0,missing=0,bad=0,zero=0;
 for(const [i,row] of daily.entries()){
   const base=reports[i];
   assert.deepEqual(row.version,base.version);
   for(const factor of row.health){
    const id=factor.factorId;
    const prev=reports[i-1]?.factorEffect.find(t=>t.id===id),now=base.factorEffect.find(t=>t.id===id);
    const ok=Number.isFinite(prev?.ic)&&Number.isFinite(now?.ic)&&Number.isFinite(prev?.meanIC)&&Number.isFinite(now?.meanIC);
    const expected=ok?+(now.meanIC-prev.meanIC).toFixed(6):null;
    valid+=ok; missing+=!ok; bad+=factor.meanShift!==expected;zero+=factor.meanShift===0;
   }
 }
 out.views[k]={valid,missing,bad,zero};
}
assert.equal(sha(JSON.stringify(taskbook)),digest);
assert.equal(sha(fs.readFileSync(file)),sha(text));
process.stdout.write(JSON.stringify(out,null,2)+'\n');
