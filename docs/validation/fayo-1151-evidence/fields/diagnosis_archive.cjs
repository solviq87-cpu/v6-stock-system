'use strict';
// #168 STR13, 51.a–d, FN096. Run from V6_BO with Node 22.
// Import a controlled copy using the original append-only journal. Never modify an existing record.
// This probe tests handling of conflicting claims, not trading or return eligibility.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const req = require('node:module').createRequire(path.resolve('server.js'));
const {runUnifiedStrategyProject} = req('./src/core/unified-strategy-project');
const E = req('./src/core/native-strategy-experiment'), S = req('./src/core/research-workspace-store');
const V = req('./src/core/native-strategy-experiment-view');
const dates = Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const h = {source:'fixture',asOf:dates.at(-1),stocks:['600001','600002'].map(code=>({code,
  bars:dates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}))};
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-13-diagnosis-'));
const experimentId='independent13';
const makeOptions=root=>({experiment:{root,experimentId,seed:19}});
try{
  const original=path.join(dir,'original');
  runUnifiedStrategyProject(h,makeOptions(original));
  const [reg,result]=S.readEvents(original);
  assert.equal(E.archiveReportReadable(result.data.report,reg.data),true);
  const originalDiagnosis=result.data.report.strategyDiagnostics;
  assert.deepEqual(originalDiagnosis.summary,{productionReady:0,systemsWithObservedEvidence:0,systemsWithWarnings:4});
  const checks=[];
  const edit=(label,fn)=>checks.push([label,r=>fn(r.strategyDiagnostics)]);
  for(const id of Object.keys(originalDiagnosis.systems)){
    const zero=originalDiagnosis.systems[id];
    assert.equal(zero.review.status,'insufficient-evidence');
    assert.equal(zero.holdoutTrades,0);
    checks.push([id+'.preserved',r=>r.strategyDiagnostics.systems[id]=structuredClone(zero),true]);
    for(const [key,expected] of Object.entries({liveEligible:true,holdoutTrades:300,holdoutMeanReturnPct:42,unknown:1e6,evaluated:1e6})){
      edit(id+'.'+key,d=>d.systems[id][key]=expected);
    }
    for(const [key,expected] of Object.entries({
      canApprove:true,canTrade:true,changesProduction:true,automaticRetirement:true,
      verifiedIneffective:true,preserveHistory:false,system: id==='fourteen'?'gpt':'fourteen',
      holdoutTrades:300,portfolioClosedTrades:60,portfolioReturnPct:42,
      status:'continue-research',rollingStatus:'paper-deterioration-review',
      datasetFingerprint:'a'.repeat(64),fingerprint:'0'.repeat(64)
    })){
      edit(id+'.review.'+key,d=>d.systems[id].review[key]=expected);
    }
    for(const [key,expected] of Object.entries({status:'paper-deterioration-review',canTrade:true,verifiedDecay:true,changePp:-5})){
      edit(id+'.rolling.'+key,d=>d.systems[id].rollingDiagnosis[key]=expected);
    }
  }
  edit('canTrade',d=>d.canTrade=true);
  edit('verifiedLive',d=>d.verifiedLive=true);
  edit('productionReady',d=>d.summary.productionReady=4);
  edit('observed',d=>d.summary.systemsWithObservedEvidence=4);
  edit('warnings',d=>d.summary.systemsWithWarnings=0);
  checks.push(['gate.eligible',r=>r.gate.eligible=true]);
  const hits={direct:[],read:[],retry:[]}, misses=[];
  let controls=0,denials=0;
  for(const [i,[name,mutate,positive=false]] of checks.entries()){
    const root=path.join(dir,'import-'+i),options=makeOptions(root);
    const imported=S.appendEvent(root,'diagnostic',reg.data,{requestId:'registration'});
    const terminal={...structuredClone(result.data),registrationId:imported.hash};
    mutate(terminal.report);
    S.appendEvent(root,'diagnostic',terminal,{requestId:'terminal-result'});
    const stored=S.readEvents(root);
    const direct=E.archiveReportReadable(terminal.report,reg.data);
    const read=V.readNativeExperiment(root,{experimentId,includeReport:true});
    let retry;
    try{ retry=runUnifiedStrategyProject(h,options); }catch(error){assert.match(error.message,/权限|身份|比较|冲突|拒绝/);}
    assert.deepEqual(S.readEvents(root),stored);
    assert.equal(!!read.report,read.selected.status!=='stored-result-unavailable-or-contradictory',name);
    if(positive){
      controls++;
      if(!direct||!read.report||!retry?.experiment?.reused)misses.push(name);
    }else{
      denials++;
      if(direct)hits.direct.push(name);
      if(read.report)hits.read.push(name);
      if(retry?.report)hits.retry.push(name);
    }
  }
  console.log(JSON.stringify({controlled:true,dispatch:false,controls,denials,misses,hits}));
  if(misses.length||Object.values(hits).some(a=>a.length))process.exitCode=1;
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
