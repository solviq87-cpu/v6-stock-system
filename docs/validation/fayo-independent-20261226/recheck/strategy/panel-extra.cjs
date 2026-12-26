'use strict';
// Match the original 54 source-enumerated leaves. Late receipts stay late. Observations below are research only.
const fs=require('node:fs'),crypto=require('node:crypto'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const G=req('./src/core/strategy-registry-coverage.js'),N=req('./src/core/native-strategy-daily-runner.js'),B=req('./src/strategy/research-playbook-engine.js');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(p),D=process.env.FAYO_PRIVATE;
const load=f=>JSON.parse(z.gunzipSync(read(path.join(D,f+'.json.gz')))),P=load('panel'),X=load('extended');
const pilot=Number(process.argv[3])||0,all=X.codes.slice(0,pilot||undefined),selected=new Set(all),days=X.calendar;
const leaves=G.declaredLeaves(),plays=leaves.filter(a=>a.declaredKey.startsWith('playbook:')),rules=leaves.filter(a=>a.declaredKey.startsWith('research36:'));
assert.equal(leaves.length,54);assert.equal(new Set(leaves.map(r=>r.declaredKey)).size,54);assert.equal(plays.length,10);
assert.deepEqual(rules.map(v=>v.declaredKey),P.summary.mapped.research36.map(v=>'research36:'+v.ref));
const clock=days.map(d=>{
 const q=X.sources.filter(x=>x.name.startsWith('quotes')&&x.name.slice(6,16)<=d&&x.name.slice(16,26)>=d);
 assert.equal(q.length,1);return Date.parse(q[0].knownAt);
});
const prices=(c)=>X.prices[c].map((r,i)=>r?{date:days[i],symbol:c,open:r[2]/100,high:r[3]/100,low:r[4]/100,close:r[5]/100,volume:r[7],amount:r[8],
 priceBasis:'unadjusted',knownAt:clock[i],observedAt:clock[i],firstObservedAt:clock[i],availableAt:clock[i],closed:true,complete:true}:null);
const statuses=[],candidates=[],omitted=[],run=[],states={};let trials=0;
for(const c of all){
 const bars=prices(c);
 if(bars.some(b=>!b||!(b.volume>0&&b.amount>0&&b.low>0&&b.open>0&&b.close>0)))omitted.push(c);
 else candidates.push({symbol:c,bars});
}
const submitted=new Set(candidates.map(s=>s.symbol)),counts={};
const size=40;
for(let i=0;i<candidates.length;i+=size){
 const stocks=candidates.slice(i,i+size),input={source:'imported',provider:'SZSE',datasetId:'1815-all-trades',asOf:days.at(-1),stocks},start=Date.now();
 const view=N.runNativeDaily(input,{splitDay:54,generatedAt:new Date(start).toISOString()});
 assert.ok(!view.canTrade&&!view.verifiedLive);
 assert.ok(view.barTiming.unavailable===stocks.length*84&&view.barTiming.missingReceipt===0);
 assert.ok(view.signals.every(r=>r.verdict==='unknown'));
 const recent=view.signals.filter(s=>s.date>=days[24]).length;
 assert.equal(recent,stocks.length*60*4);
 run.push({sha256:view.dataFingerprint,symbols:stocks.length,first:stocks[0].symbol,last:stocks.at(-1).symbol,timing:view.barTiming,coverage:view.coverage,signalsH60:recent});
 trials+=recent;
}
for(const r of P.rows){
 if(!selected.has(r.code))continue;
 const i=days.indexOf(r.day);
 let status='?'.repeat(10);
 if(r.prefix>0){
  const stock={symbol:r.code,bars:prices(r.code).slice(i+1-r.prefix,i+1)};
  const q=B.evaluatePlaybooks(stock);
  status=q.playbooks.map((p,k)=>{
   assert.equal('playbook:'+p.id,plays[k].declaredKey);
   const key=({candidate:'p',not_matched:'f',insufficient_data:'?'})[p.status];assert.ok(key&&!p.autoTrade);
   const c=counts[p.id]??={};c[key]=(c[key]??0)+1;
   return key;
  }).join('');
 }
 statuses.push(status);
}
const summary={sha:sha(read('src/core/strategy-registry-coverage.js')),dailySha:sha(read('src/core/native-strategy-daily-runner.js')),engineSha:sha(read('src/strategy/research-playbook-engine.js')),panel:sha(read(path.join(D,'panel.json.gz'))),registry:leaves,rawCodeCount:all.length,alignedFull84:candidates.length,unsubmittedMissingOHLCV:omitted,fullUnknownSignals:run.reduce((n,r)=>n+4*r.timing.total,0),recentUnknownSignals:trials,batches:run,playbookCellsRun:counts,scope:'Native four-system daily runner with true late receipt clocks. No side snapshots or historical Python round substituted. Independent playbook replay over uninterrupted prefixes, only for diagnostics.'};
if(!pilot){
 fs.writeFileSync(path.join(D,'panel-extra.json.gz'),z.gzipSync(JSON.stringify({statuses,summary})));
 fs.writeFileSync(path.join(process.argv[2],'panel-extra.json'),JSON.stringify(summary,null,2)+'\n');
}
console.log({stocks:candidates.length,trials,counts});
