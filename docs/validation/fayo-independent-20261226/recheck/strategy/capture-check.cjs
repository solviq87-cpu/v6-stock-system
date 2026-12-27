'use strict';
// Isolated engineering fixtures only. Uses the original capture worker, no side effects outside temporary directories.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {makeScenario,read,fingerprintDir,at}=req('./tests/helpers/fayo-forward-fixture.cjs');
const {inspectLearningRuntime}=req('./src/core/learning-runtime-preflight');
const {readProgress}=req('./src/core/factor-forward-progress');
const {hash,verifyDailyCapture}=req('./src/core/factor-maturity-manifest');
const {adaptAuthorizedHistory}=req('./src/core/factor-authorized-market-bridge');
const E=req('./scripts/factor-eod-capture');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const source=['src/core/factor-forward-progress.js','src/core/factor-research-agent.js','src/core/factor-maturity-manifest.js','src/core/learning-runtime-preflight.js','scripts/factor-research-agent.js','scripts/factor-eod-capture.js','src/core/factor-evidence-capture.js','src/core/quant-picks-eod-freeze.js','src/core/factor-authorized-market-bridge.js','tests/helpers/fayo-forward-fixture.cjs'];
const out={owner:'synthetic SYS46 integration only. No natural observations, trades, messages, approvals or trials.',source:Object.fromEntries(source.map(p=>[p,sha(fs.readFileSync(p))])),events:[],reads:[],sources:[]};
const wrap=async action=>{const s=makeScenario({root:process.cwd()});try{await action(s);}finally{s.cleanup();}};
const write=(file,v)=>fs.writeFileSync(file,JSON.stringify(v),{mode:0o600});
const summaries=async(s,now,event,title)=>{
 const before=fingerprintDir(s.dir);
 const direct=readProgress(s.config,event,now+1),pre=await inspectLearningRuntime({env:{V6_FACTOR_AGENT_DIR:s.config.outputDir,V6_FACTOR_AGENT_CONFIG_FILE:s.file},now:now+1});
 assert.deepEqual(fingerprintDir(s.dir),before);
 const view=q=>q?{status:q.status,signals:q.signals,recorded:q.recorded,frozenDays:q.frozenDays,prospectiveCertified:q.prospectiveCertified,eligibleForPromotion:q.eligibleForPromotion,autoPromotion:q.autoPromotion,canTrade:q.canTrade,canNotify:q.canNotify}:null;
 assert.ok(!direct.prospectiveCertified&&!direct.canTrade&&!direct.autoPromotion&&!direct.canNotify);
 return {title,direct:view(direct),preflight:pre.overall,readback:view(pre.forward60),untouched:true};
};
const attempt=async fn=>{try{return (await fn())?.status??'ok';}catch(e){return 'refused';}};
const capture=(s,now,outputDir=s.cycle.captureDir)=>E.runOnce({picksFile:s.cycle.picksFile,marketFile:s.cycle.marketFile,factorFile:s.cycle.factorsFile,outputDir,now});
const setAt=(obj,x,v)=>{const parts=x.split('.'),k=parts.pop();parts.reduce((t,n)=>t[n],obj)[k]=v};
const file=(s,d,k)=>path.join(s.cycle.captureDir,k+'-'+s.days[d]+'.json');
(async()=>{
 await wrap(async s=>{
  let event,now;
  const originalPicks=read(s.cycle.picksFile),originalFactors=read(s.cycle.factorsFile);
  for(const k of [0,1,5]){
   const current=s.prepare(k);now=current.now;
   const shift=x=>JSON.parse(JSON.stringify(x,(key,v)=>['timestamp','asOf'].includes(key)?v+now-at(s.days[0]):v));
   write(s.cycle.picksFile,shift(originalPicks));write(s.cycle.factorsFile,shift(originalFactors));
   event=await s.apply(now);
   assert.equal(event.forward60?.status,'recorded',JSON.stringify({status:event.status,reason:event.nextAction,forward:event.forward60}));
   const archived=file(s,k,'receipt'),receipt=read(archived),cohort=verifyDailyCapture(archived,{now});
   assert.equal(receipt.inputFingerprint,hash({picks:read(s.cycle.picksFile),market:read(s.cycle.marketFile),factorSnapshot:read(s.cycle.factorsFile)}));
   assert.equal(read(s.cycle.marketFile).externalSnapshotFingerprint,hash(current.history));
   assert.ok(receipt.canTrade===false&&cohort.features.features.length===6);
   const replay=await attempt(()=>capture(s,now+999));
   assert.equal(replay,'already-frozen-identical');
   out.events.push({k,day:current.day,receipts:s.captures().length,status:event.forward60.status,recorded:event.forward60.recorded,exactReplay:replay,originalBound:true});
  }
  assert.equal(s.captures().length,3);
  out.reads.push(await summaries(s,now,event,'unchanged'));
  for(const [slot,kind]of [[0,'receipt'],[1,'receipt'],[5,'receipt'],[1,'cohort'],[5,'features']]){
   const current=file(s,slot,kind),orig=fs.readFileSync(current);
   write(current,{});
   out.reads.push(await summaries(s,now,event,'unreadable-'+slot+'-'+kind));
   fs.writeFileSync(current,orig);
  }
  // A distinct input with a different optional diagnostic, frozen by the original writer. Never impersonate a real source.
  const oldText=read(s.cycle.picksFile);
  write(s.cycle.picksFile,{...oldText,auditNote:'second engineering input only'});
  const reject=await attempt(()=>capture(s,now));assert.equal(reject,'refused');
  const other=path.join(s.dir,'other');
  const second=capture(s,now,other);assert.equal(second.status,'new-frozen-evidence');
  write(s.cycle.picksFile,oldText);
  const p=file(s,5,'receipt'),earlier=read(p),alt=read(path.join(other,path.basename(p)));
  assert.equal(earlier.cohortFingerprint,alt.cohortFingerprint);assert.equal(earlier.featureFingerprint,alt.featureFingerprint);
  assert.notEqual(earlier.inputFingerprint,alt.inputFingerprint);assert.notEqual(earlier.integrity,alt.integrity);
  const saved=fs.readFileSync(p);
  fs.copyFileSync(path.join(other,path.basename(p)),p);
  const x=await summaries(s,now,event,'unrelated-input-same-frozen-values');
  Object.assign(x,{directWriterChangedInput:reject,cohortEqual:true,featuresEqual:true,inputEqual:false});
  out.reads.push(x);fs.writeFileSync(p,saved);
  out.reads.push(await summaries(s,now,event,'restored-exact-original'));
 });
 const date='2026-11-16',after=at(date,'16:04:01'),early=at(date,'15:00:01'),late=at(date,'16:01:05');
 const variants=[
  ['picksFile','items.0.symbol','600002'],['picksFile','items.0.hit.0.code','600002'],['picksFile','items.0.hit.0.status','revoked'],
  ['picksFile','items.0.hit.0.stale',true],['picksFile','items.0.hit.0.knownAt',after],['picksFile','items.0.hit.0.firstObservedAt',after],
  ['picksFile','items.0.availableAt',after],['picksFile','observedAt',after],['picksFile','items.0.hit.0.timestamp',after],['picksFile','items.0.hit.0.canTrade',true],
  ['factorsFile','rows.0.symbol','600002'],['factorsFile','rows.0.feed.symbol','600002'],['factorsFile','rows.0.feed.datasetId','another'],
  ['factorsFile','rows.0.feed.firstObservedAt',after],['factorsFile','rows.0.feed.status','withdrawn'],['factorsFile','rows.0.feed.stale',true],
  ['factorsFile','rows.0.industryEvidence.availableAt',late],['factorsFile','rows.0.industryEvidence.firstKnownAt',after],
  ['factorsFile','rows.0.industryEvidence.sourceConflict',true],['factorsFile','rows.0.factorEvidence.sectorHeatScore.firstObservedAt',late],
  ['factorsFile','rows.0.factorEvidence.sectorHeatScore.stale',true],['factorsFile','rows.0.factorEvidence.sectorHeatScore.canNotify',true],
  ['marketFile','stocks.0.bars.44.firstObservedAt',after],['marketFile','stocks.0.bars.44.feedStatus','revoked'],['marketFile','stocks.0.bars.44.stale',true],
  ['marketFile','stocks.0.bars.44.code','600002'],['marketFile','stocks.0.bars.44.availableAt',after],
  ['picksFile','items.0.hit.0.code','600001',true],['picksFile','items.0.hit.0.firstObservedAt',early,true],
  ['factorsFile','rows.0.industryEvidence.availableAt',early,true],['factorsFile','rows.0.feed.stale',false,true],
  ['marketFile','stocks.0.bars.44.code','600001',true],['marketFile','stocks.0.bars.44.firstObservedAt',early,true]
 ];
 for(const [kind,field,value,positive=false]of variants)await wrap(async s=>{
  const {now,history}=s.prepare(0);
  const target=kind==='marketFile'?'historyFile':kind;
  const f=s.cycle[target],p=read(f);setAt(p,field,value);
  write(f,p);
  const market=adaptAuthorizedHistory(history,{now});
  if(kind==='marketFile')setAt(market,field,value);
  write(s.cycle.marketFile,market);
  const direct=await attempt(()=>capture(s,now,path.join(s.dir,'standalone')));
  fs.unlinkSync(s.cycle.marketFile);
  const cli=await attempt(()=>s.apply(now));
  out.sources.push({kind,field,value,positive,direct,cli,agentFrozen:s.captures().length===1,directFrozen:direct==='new-frozen-evidence'});
 });
 out.counts={bad:out.sources.filter(v=>!v.positive).length,ok:out.sources.filter(v=>v.positive).length};
 for(const k of ['directFrozen','agentFrozen'])for(const flag of [true,false])out.counts[(flag?'ok':'bad')+k]=out.sources.filter(v=>v.positive===flag&&v[k]).length;
 fs.writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');
 console.log(out.counts,out.reads.map(r=>[r.title,r.direct.status,r.preflight,r.readback?.status]));
})().catch(e=>{console.error(e.message);process.exitCode=1});
