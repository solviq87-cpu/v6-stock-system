'use strict';
// Local isolated SYS46 probes. All prices, times, factors and flags below are TEST CONTROLS.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {makeScenario,read,fingerprintDir}=req('./tests/helpers/fayo-forward-fixture.cjs');
const {inspectLearningRuntime}=req('./src/core/learning-runtime-preflight');
const {readProgress}=req('./src/core/factor-forward-progress');
const {hash}=req('./src/core/factor-maturity-manifest');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const st=v=>v?.forward60?.status??v?.status;
const output={mode:'engine fixtures only. No new forward day or market signal.',files:Object.fromEntries(['src/core/factor-forward-progress.js','src/core/learning-runtime-preflight.js','scripts/factor-research-agent.js','scripts/factor-daily-research.js','tests/helpers/fayo-forward-fixture.cjs'].map(p=>[p,sha(fs.readFileSync(p))])),run:[],controls:{},sourceFlags:[]};
const wrap=async action=>{
 const s=makeScenario({root:process.cwd()});
 try{await action(s);}finally{s.cleanup();}
};
const checkPrior=async(s,now)=>{
 const before=fingerprintDir(s.dir);
 const rv=await inspectLearningRuntime({env:{V6_FACTOR_AGENT_DIR:s.config.outputDir,V6_FACTOR_AGENT_CONFIG_FILE:s.file},now:now+1});
 assert.deepEqual(fingerprintDir(s.dir),before);
 return rv;
};
const select=p=>Object.fromEntries(['status','firstDay','asOf','targetDay','elapsed','recorded','missing','observed','missingOrSuspended','corporateAction','immature','signals','eligibleForPromotion','prospectiveCertified','verifiedLive','autoPromotion','canTrade','canNotify'].filter(k=>p&&k in p).map(k=>[k,p[k]]));
const fail=async(fn)=>{try{const x=await fn();return x?.status??'no-status';}catch(e){return 'rejected: '+e.message;}};
(async()=>{
 await wrap(async s=>{
  for(const [j,k]of [0,1,4,5,19,20,59,60].entries()){
   const {now,history}=s.prepare(k);
   if(k===60){
    history.stocks[0].corporateActions=[s.days[56]];
    const b=history.stocks[1].bars.at(-1);b.suspended=true;b.volume=0;
    const neutral=history.stocks[2].bars;
    const z=neutral.find(t=>t.date===s.days[0]).close;
    Object.assign(neutral.at(-1),{open:z,high:z,low:z,close:z});
    fs.writeFileSync(s.cycle.historyFile,JSON.stringify(history));
   }
   const x=await s.apply(now),p=x.forward60;
   assert(!p.canTrade&&!p.canNotify&&!p.verifiedLive&&!p.autoPromotion&&!p.prospectiveCertified&&!p.eligibleForPromotion);
   assert.equal(p.status,'recorded');assert.equal(p.elapsed,k);assert.equal(p.recorded,j);assert.equal(p.missing,k-j);
   const daily=s.state().report.records;assert.equal(daily.length,6);
   const observed=[];
   for(const h of [1,5,20,60]){
    const a=daily.map(d=>d.windows.find(w=>w.tradingDays===h));
    if(h>k)assert(a.every(r=>r.priceReturnPct===null&&r.targetDate===null));
    else assert(a.every(r=>r.targetDate===s.days[h]));
    observed.push(a.filter(w=>w.status==='observed').length);
   }
   if(k===60){
    assert.deepEqual([p.observed,p.missingOrSuspended,p.corporateAction,p.immature],[4,1,1,0]);
    assert.equal(daily.filter(r=>r.windows.at(-1).priceReturnPct===0).length,1);
   }
   const pre=await checkPrior(s,now);
   assert.deepEqual(select(pre.forward60),select(p));
   const repeat=await s.apply(now+1);assert.equal(s.archives().length,j+1);
   output.run.push({k,asOf:s.days[k],projection:select(p),observed,repeat:repeat.status,preflight:pre.overall,archives:s.archives().length});
   if(k!==60)continue;
   const file=path.join(s.config.outputDir,'forward-60',x.eventFingerprint+'.json');
   const original=fs.readFileSync(file),{integrity,...summary}=read(file);
   const mutate=structuredClone(summary);
   Object.assign(mutate,{observed:6,missingOrSuspended:0,corporateAction:0});
   fs.writeFileSync(file,JSON.stringify({...mutate,integrity:hash(mutate)}));
   output.controls.changedComposition={real:select(p),read:select(readProgress(s.config,x,now+20)),preflight:select((await checkPrior(s,now+20)).forward60)};
   fs.writeFileSync(file,original);
   assert.equal(st(await checkPrior(s,now+21)),'recorded');
   const earlier=s.events().filter(n=>!n.includes(x.eventFingerprint)).length;output.controls.events=earlier;
   const file0=path.join(s.archivesDir,s.archives()[1]);
   const b=fs.readFileSync(file0);fs.writeFileSync(file0,'{}');
   output.controls.corruptEarlierArchive=select((await checkPrior(s,now+22)).forward60);
   fs.writeFileSync(file0,b);
   output.controls.replacedByteIdenticalArchive=select((await checkPrior(s,now+23)).forward60);
  }
 });
 const variants=[
 ['historyFile','stocks.0.bars.44.stale',true],
 ['historyFile','stocks.0.bars.44.status','withdrawn'],
 ['historyFile','stocks.0.bars.44.feedStatus','withdrawn'],
 ['historyFile','stocks.0.bars.44.firstObservedAt','2026-11-16T16:04:05+08:00'],
 ['historyFile','stocks.0.bars.44.knownAt','2026-11-16T16:04:05+08:00'],
 ['historyFile','stocks.0.bars.44.complete',false],
 ['historyFile','stocks.0.bars.44.simulated',true],
 ['historyFile','stocks.0.bars.44.quality',{status:'retracted'}],
 ['factorsFile','rows.0.feed.stale',true],
 ['factorsFile','rows.0.feed.status','retracted'],
 ['factorsFile','rows.0.feed.feedStatus','withdrawn'],
 ['factorsFile','rows.0.feed.source','fixture'],
 ['picksFile','items.0.hit.0.status','revoked'],
 ['picksFile','items.0.hit.0.stale',true],
 ['picksFile','items.0.hit.0.evidenceStatus','revoked'],
 ['picksFile','items.0.canTrade',true],
 ['picksFile','productionWeightsChanged',true],
 ['factorsFile','rows.0.feed.autoPromotion',true],
 ['historyFile','stocks.0.bars.44.eligibleForPromotion',true],
 ['historyFile','stocks.0.bars.44.readOnlyBackup',true],
 ['historyFile','stocks.0.bars.44.firstObservedAt',null],
 ['historyFile','stocks.0.bars.44.firstObservedAt','2026-11-16T14:59:59+08:00'],
 ['historyFile','stocks.0.bars.44.firstObservedAt','2026-11-16T16:02:59+08:00'],
 ['historyFile','stocks.0.bars.44.stale',false]
 ];
 for(const [kind,field,value] of variants)await wrap(async s=>{
  const {now}=s.prepare(0),f=s.cycle[kind],z=read(f),keys=field.split('.'),k=keys.pop();keys.reduce((v,n)=>v[n],z)[k]=value;
  fs.writeFileSync(f,JSON.stringify(z));const p=await checkPrior(s,now),preview=await fail(()=>s.preview(now)),status=await fail(()=>s.apply(now));
  output.sourceFlags.push({kind,field,value,preflight:p.overall,preview,status,recorded:s.captures().length});
 });
 fs.writeFileSync(process.argv[2],JSON.stringify(output,null,2)+'\n');
 console.log(output.run.at(-1),output.controls.changedComposition,output.sourceFlags.map(x=>[x.field,x.recorded]));
})().catch(e=>{console.error(e);process.exitCode=1;});
