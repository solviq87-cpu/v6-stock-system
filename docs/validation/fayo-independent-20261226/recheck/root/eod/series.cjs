'use strict';
// Only synthetic test data in the repository's disposable fixture. No scheduling.
// From V6_BO in a private offline netns: node /dir/series.cjs fresh-output.json full|sparse|mixed
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),cp=require('node:child_process'),os=require('node:os'),assert=require('node:assert/strict');
const [,,filename,mode]=process.argv;
assert(['full','sparse','mixed'].includes(mode));
assert(!fs.existsSync(filename));
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);
const req=require('node:module').createRequire(path.resolve('server.js'));
const {makeScenario,read,at,hash,fingerprintDir}=req('./tests/helpers/fayo-forward-fixture.cjs');
const {inspectLearningRuntime}=req('./src/core/learning-runtime-preflight');
const {verifyDailyCapture}=req('./src/core/factor-maturity-manifest');
const {readProgress}=req('./src/core/factor-forward-progress');
const digest=f=>hash(fs.readFileSync(f));
const noGrant=p=>{
 for(const key of ['verifiedLive','prospectiveCertified','canTrade','canNotify','autoPromotion','eligibleForPromotion','productionWeightsChanged'])assert.equal(p[key],false,key);
};
async function run(){
 const s=makeScenario();
 const selected=mode==='full'?Array.from({length:61},(_,i)=>i):mode==='sparse'?[0,60]:[0,1,5,20,59,60];
 const start=new Date().toISOString(),rows=[],gates=[];
 let seal,last,prefix;
 try{
  for(const [i,k] of selected.entries()){
   const {now,history,day}=s.prepare(k);
   if(mode==='mixed'&&k===60){
    // One suspended security, one unresolved corporate action, one exactly flat, three priced.
    history.stocks[0].bars.at(-1).suspended=true;
    history.stocks[0].bars.at(-1).volume=0;
    history.stocks[1].corporateActions.push(day);
    const stock=history.stocks[2];
    const close=stock.bars.find(b=>b.date===s.days[0]).close;
    Object.assign(stock.bars.at(-1),{open:close,high:close,low:close,close});
    fs.writeFileSync(s.cycle.historyFile,JSON.stringify(history),{mode:0o600});
   }
   const head=fingerprintDir(s.dir);
   await s.preview(now);
   assert.equal(fingerprintDir(s.dir),head);
   const evt=await s.apply(now),p=evt.forward60;
   assert.equal(evt.status,'research-cycle-completed-not-certified',JSON.stringify({k,mode,state:evt.status,stage:evt.stage,reason:evt.reason}));
   assert.equal(p.status,'recorded'); assert.equal(p.signals,6);
   assert.equal(p.frozenDays,1); noGrant(p);
   assert.deepEqual([p.elapsed,p.recorded,p.missing],[k,i,k-i]);
   assert.equal(p.targetDay,k===60?s.days[60]:null);
   assert.equal(p.immature,k===60?0:6);
   assert.equal(p.observed,k===60?(mode==='mixed'?4:6):0);
   assert.equal(p.missingOrSuspended,k===60&&mode==='mixed'?1:0);
   assert.equal(p.corporateAction,k===60&&mode==='mixed'?1:0);
   const c=verifyDailyCapture(s.receiptFile,{now});
   const identity=[digest(c.cohortFile),digest(c.featuresFile),digest(s.receiptFile)];
   if(!seal)seal=identity;
   assert.deepEqual(identity,seal);
   const snap=s.state(),report=snap.report;
   assert.equal(s.archives().length,i+1);
   assert.equal(s.captures().length,1);
   assert.equal(report.asOf,day);
   assert.equal(report.cohortFingerprint,c.cohort.fingerprint);
   const tally={};
   for(const record of report.records){
    assert.ok(record.signalId);const signal=c.cohort.signals.find(x=>x.signalId===record.signalId);
    assert.equal(signal.symbol,record.symbol);
    const stock=history.stocks.find(x=>x.symbol===record.symbol);
    const base=stock.bars.find(b=>b.date===s.days[0]).close;
    assert.equal(signal.baselineClose,base);
    assert.deepEqual(record.windows.map(v=>v.tradingDays),[1,5,20,60]);
    for(const w of record.windows){
     const h=w.tradingDays,target=s.days[h],bar=stock.bars.find(x=>x.date===target);
     const cat=h>k?'calendar-incomplete':stock.corporateActions.some(t=>s.days[0]<t&&t<=target)?'corporate-action-unresolved':!bar||bar.suspended||!bar.volume?'missing-or-suspended':'observed';
     assert.equal(w.targetDate,h>k?null:target);
     assert.equal(w.status,cat);
     const t=tally[h]??={};
     t[cat]=(t[cat]||0)+1;
     if(cat==='observed'){
      const a=Math.round(100*base),b=Math.round(100*bar.close);
      assert(Math.abs(w.priceReturnPct-(b-a)*100/a)<1e-10);
      if(w.priceReturnPct===0)t.exactZero=(t.exactZero||0)+1;
     }else assert.equal(w.priceReturnPct,null);
    }
   }
   if(k===60&&mode==='mixed')assert.equal(tally[60].exactZero,1);
   const after=fingerprintDir(s.dir);
   assert.equal((await s.apply(now+1)).status,'unchanged');
   assert.deepEqual(readProgress(s.config,evt,now+1),p);
   const runtime=await inspectLearningRuntime({now:now+1,env:{V6_FACTOR_AGENT_DIR:s.config.outputDir,V6_FACTOR_AGENT_CONFIG_FILE:s.file}});
   assert.deepEqual(runtime.forward60,p);
   if([0,1,5,20,59,60].includes(k)){
    const child=cp.spawnSync(process.execPath,['-e',`const {readProgress}=require('./src/core/factor-forward-progress');const {config,event,now}=JSON.parse(require('fs').readFileSync(0));console.log(JSON.stringify(readProgress(config,event,now)))`],{input:JSON.stringify({config:s.config,event:evt,now:now+1}),encoding:'utf8',timeout:30000});
    assert.equal(child.status,0);
    assert.deepEqual(JSON.parse(child.stdout),p); gates.push(k);
   }
   assert.equal(fingerprintDir(s.dir),after);
   const old=s.archives().map(name=>digest(path.join(s.archivesDir,name)));
   assert.deepEqual(old.slice(0,-1),prefix||[]);prefix=old;
   last=p;
   rows.push({day,k,recorded:p.recorded,missing:p.missing,tally,readVerified:true,previewReadOnly:true,duplicate:'unchanged',archive:old.at(-1)});
   if(k%10===0)console.log(mode,k,i,day);
  }
  const meta={start,end:new Date().toISOString(),mode,node:process.version,head:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),synthetic:true,realForwardAdded:0,scheduleChanged:false,originalFixture:digest('tests/helpers/fayo-forward-fixture.cjs'),source:Object.fromEntries(cp.execFileSync('git',['diff','--relative','--name-only'],{encoding:'utf8'}).trim().split('\n').filter(Boolean).map(f=>[f,digest(f)])),seal,subprocessReads:gates,last,rows};
  fs.writeFileSync(filename,JSON.stringify(meta,null,1)+'\n',{mode:0o600,flag:'wx'});
 }finally{s.cleanup()}
}
run().catch(e=>{console.error(e.stack?.split('\n').slice(0,9).join('\n'));process.exitCode=1});
