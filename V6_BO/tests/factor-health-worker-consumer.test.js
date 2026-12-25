'use strict';
// 真实链路：scripts/factor-health.js evaluate 产出冻结输入质量诊断 →
// 私有模型目录 factor-health-diagnostic.json →
// scripts/factor-shadow-worker.js health 读取并交给原健康消费者。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),
 crypto=require('node:crypto');
const {freezeCohort}=require('../src/core/forward-signal-observer');
const {freezeFeatureEpisode}=require('../src/core/factor-shadow-evolution');
const {runHealth,writeWatchHeartbeat,readWatchHeartbeat}=require('../scripts/factor-shadow-worker');
const {runtimeAttempt}=require('../src/core/fayo-final-model-review');
// scripts/factor-health.js#main uses the same producer; its directory fsync is
// an existing Windows environment gate, so the fixture calls the producer
// directly and writes the identical immutable report into the private dir.
const {freezeHealthBaseline,evaluateFactorHealth}=require('../src/core/factor-health');

const at=(d,clock='16:00:00')=>Date.parse(d+'T'+clock+'+08:00');
const priceFeed={source:'imported',provider:'unverified-unit-only-eod',datasetId:'test-unadjusted',priceBasis:'unadjusted'};
const featureFeed={source:'imported',provider:'unverified-unit-only-factors',datasetId:'test-factors'};
const factorIds=['sector_heat','leader_strength'],scores=[10,25,40,55,70,85];
function weekdays(n){
 const out=[];let day=Date.parse('2026-05-04T00:00:00Z');
 while(out.length<n){
  const d=new Date(day),w=d.getUTCDay();
  if(w>0&&w<6)out.push(d.toISOString().slice(0,10));
  day+=86400000;
 }
 return out;
}
const dates=weekdays(36);
function features(index){
 const d=dates[index],signals=[],rows=[];
 for(let j=0;j<6;j++){
  const symbol=String(600000+j),id=d+'-'+symbol,score=scores[j];
  signals.push({signalId:id,symbol,system:'manual',cohort:'research',
   provenance:'synthetic-protocol-test-not-market',signalDate:d,signalAt:at(d),baselineClose:10});
  rows.push({signalId:id,symbol,signalDate:d,values:{sector_heat:score,leader_strength:100-score},
   evidence:{sector_heat:{source:featureFeed.provider,observedAt:at(d)},
    leader_strength:{source:featureFeed.provider,observedAt:at(d)}}});
 }
 const cohort=freezeCohort({schemaVersion:1,feed:priceFeed,signals},{now:at(d,'16:01:00')});
 return freezeFeatureEpisode({cohort,feed:featureFeed,factorIds,rows},{now:at(d,'16:02:00')});
}
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-factor-health-worker-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const outputDir=path.join(dir,'models'),manifestFile=path.join(dir,'manifest.json');
 fs.mkdirSync(outputDir);
 const episodes=dates.map((_,i)=>{
  const ff=path.join(dir,'features-'+i+'.json');
  fs.writeFileSync(ff,JSON.stringify(features(i)));
  return {featuresFile:ff,reportFile:path.join(dir,'H5-NOT-YET-MATURE-'+i+'.json')};
 });
 const body={schemaVersion:1,mode:'v6-forward-training-manifest',
  evidenceBasis:'first-matured-sealed-5-trading-day',episodes,
  canTrade:false,productionWeightsChanged:false};
 const integrity=crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
 fs.writeFileSync(manifestFile,JSON.stringify({...body,integrity}));
 const now=Date.now()+60000;
 return {dir,outputDir,manifestFile,now};
}
function frozenBaseline(now){
 const feed={source:'imported',provider:'factor-source',datasetId:'historical-test-fixture'};
 const t=now-3600000;
 const rows=(value,stamp)=>['600000','000001'].map(symbol=>({symbol,
  sectorHeatScore:value,factorEvidence:{sectorHeatScore:{source:feed.provider,timestamp:stamp}}}));
 const frozen=freezeHealthBaseline({schemaVersion:1,feed,factorIds:['sector_heat'],
  policy:{maxAgeMs:3600000,minValidSamples:2,minValidFraction:1,maxMeanShift:10},
  baseline:{schemaVersion:1,feed,asOf:t,rows:rows(40,t)}},{now:t+1000});
 return {frozen,feed,rows};
}

test('health 命令缺诊断档案时原回执完全不变，不伪造缺证据',t=>{
 const {outputDir,manifestFile,now}=setup(t);
 const r=runHealth({manifestFile,outputDir,now});
 assert.equal(r.status,'missing-research-evidence');
 assert.equal(r.missingReportCount,36);
 assert.equal(r.factorInputHealth,null);
 assert.equal(r.issues.some(x=>x.startsWith('factor-input')),false);
 assert.equal(r.issues.includes('market-shock-learning-deferred'),false);
 assert.equal(r.verifiedLive,false);
 assert.equal(r.canTrade,false);
 assert.deepEqual(fs.readdirSync(outputDir),[]);
});

test('真实链路：原 CLI 诊断档案被 worker health 读取并进入消费者 issues',t=>{
 const {dir,outputDir,manifestFile,now}=setup(t);
 const {frozen,feed,rows}=frozenBaseline(now);
 const frozenFile=path.join(dir,'frozen-baseline.json'),snapshotFile=path.join(dir,'snapshot.json');
 fs.writeFileSync(frozenFile,JSON.stringify(frozen));
 const asOf=now-60000;
 fs.writeFileSync(snapshotFile,JSON.stringify({schemaVersion:1,feed,asOf,rows:rows(75,asOf)}));
 const reportFile=path.join(outputDir,'factor-health-diagnostic.json');
 const diagnostic=evaluateFactorHealth(JSON.parse(fs.readFileSync(frozenFile,'utf8')),
  {schemaVersion:1,feed,asOf,rows:rows(75,asOf)},{now});
 fs.writeFileSync(reportFile,JSON.stringify(diagnostic));
 assert.equal(JSON.parse(fs.readFileSync(reportFile,'utf8')).mode,'factor-health-diagnostic');
 const r=runHealth({manifestFile,outputDir,now});
 assert.equal(r.factorInputHealth.mode,'factor-health-diagnostic');
 assert.equal(r.factorInputHealth.watchCount,1);
 assert.equal(r.factorInputHealth.insufficientDataCount,0);
 assert.deepEqual(r.factorInputHealth.reasons,['mean-shift']);
 assert.equal(r.factorInputHealth.learningGateStatus,'not-supplied');
 assert.equal(r.factorInputHealth.baselineFingerprint,frozen.fingerprint);
 assert.ok(r.issues.includes('factor-input-watch'));
 assert.ok(r.issues.includes('factor-input-mean-shift'));
 assert.equal(r.issues.includes('market-shock-learning-deferred'),false);
 assert.equal(r.status,'missing-research-evidence');
 assert.equal(r.productionWeightsChanged,false);
 assert.equal(r.readOnly,true);
});

const seal=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const heartbeatFile=outputDir=>path.join(outputDir,'.shadow-worker-heartbeat.json');
function currentManifest(manifestFile){
 return JSON.parse(fs.readFileSync(manifestFile,'utf8')).integrity;
}
function presentH5(manifestFile){
 for(const e of JSON.parse(fs.readFileSync(manifestFile,'utf8')).episodes)
  fs.writeFileSync(e.reportFile,'{}');
}
function legalAttempt(manifestFile,startedAt){
 return runtimeAttempt({manifestFingerprint:currentManifest(manifestFile),canonical:true,
  operatorMode:true,startedAt,elapsedMs:1,outcome:'tick-success',
  lastStatus:'shadow-retained'});
}
function forgeHeartbeat(outputDir){
 const file=heartbeatFile(outputDir),saved=JSON.parse(fs.readFileSync(file,'utf8')),
  {integrity,...body}=saved;
 body.attempt={...body.attempt,canTrade:true};
 fs.writeFileSync(file,JSON.stringify({...body,integrity:seal(body)}));
}

test('真实 CLI 链反例：heartbeat 内被改写的运行回执经 health 命令 fail-closed',t=>{
 const {outputDir,manifestFile,now}=setup(t);
 presentH5(manifestFile);
 const observedAt=now-30000;
 writeWatchHeartbeat(outputDir,{now:observedAt,intervalMs:60000,
  outcome:'tick-success',lastStatus:'shadow-retained',
  attempt:legalAttempt(manifestFile,observedAt)});
 forgeHeartbeat(outputDir);
 assert.equal(readWatchHeartbeat(outputDir).attempt.canTrade,true,
  '原私有心跳读取器不检查 attempt，改写后的文件仍能进入消费者');
 const r=runHealth({manifestFile,outputDir,now});
 assert.equal(r.runtimeReceipt.status,'invalid-runtime-receipt');
 assert.ok(r.issues.includes('invalid-runtime-receipt'));
 assert.equal(r.status,'watch-not-confirmed');
 assert.notEqual(r.status,'recent-heartbeat-only-not-live-certified');
 assert.equal(r.missingReportCount,0);
 assert.equal(r.canTrade,false);
 assert.equal(r.verifiedLive,false);
});

test('真实 CLI 链正例：合法同源回执与无 attempt 的旧心跳沿用原健康状态',t=>{
 const {outputDir,manifestFile,now}=setup(t);
 presentH5(manifestFile);
 const observedAt=now-30000,
  tick={now:observedAt,intervalMs:60000,outcome:'tick-success',
   lastStatus:'shadow-retained'};
 writeWatchHeartbeat(outputDir,{...tick,attempt:null});
 const legacy=runHealth({manifestFile,outputDir,now});
 assert.equal(legacy.runtimeReceipt.status,'unknown');
 assert.equal(legacy.heartbeat.status,'recent-heartbeat-observed');
 assert.equal(legacy.status,'research-calendar-age-needs-review');
 assert.equal(legacy.issues.includes('invalid-runtime-receipt'),false);
 assert.equal(legacy.issues.includes('runtime-manifest-unmatched'),false);
 writeWatchHeartbeat(outputDir,{...tick,attempt:legalAttempt(manifestFile,observedAt)});
 const r=runHealth({manifestFile,outputDir,now});
 assert.equal(r.runtimeReceipt.status,'local-process-receipt');
 assert.equal(r.runtimeReceipt.currentManifestMatches,true);
 assert.equal(r.heartbeat.status,'recent-heartbeat-observed');
 assert.equal(r.status,'research-calendar-age-needs-review');
 assert.equal(r.issues.includes('invalid-runtime-receipt'),false);
 assert.equal(r.issues.includes('runtime-manifest-unmatched'),false);
 assert.equal(r.missingReportCount,0);
});

test('损坏、越权或错误模式的诊断档案 fail-closed，不降级为缺档',t=>{
 const {outputDir,manifestFile,now}=setup(t);
 const file=path.join(outputDir,'factor-health-diagnostic.json');
 fs.writeFileSync(file,'{not-json');
 assert.throws(()=>runHealth({manifestFile,outputDir,now}),/JSON|格式/);
 fs.writeFileSync(file,JSON.stringify({mode:'invented',schemaVersion:1}));
 assert.throws(()=>runHealth({manifestFile,outputDir,now}),/模式无效/);
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,mode:'factor-health-diagnostic',
  canTrade:true}));
 assert.throws(()=>runHealth({manifestFile,outputDir,now}),/因子健康诊断/);
 fs.unlinkSync(file);
 assert.equal(runHealth({manifestFile,outputDir,now}).factorInputHealth,null);
});
