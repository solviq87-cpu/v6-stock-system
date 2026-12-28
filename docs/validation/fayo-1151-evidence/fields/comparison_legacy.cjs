'use strict';
// #168 51.a-d, STR13. Node 22 in V6_BO. Pass each independent legacy
// git archive root (containing V6_BO/) as an argument. Reads only test
// fixtures. The archived implementation writes only to a fresh directory.
// For each of def91171c and c1a8e6f3, extract V6_BO or at minimum
// src, strategies, config, scripts/unified-strategy-project.js, myrules.js,
// bazi.js, analysis.js, package.json under the original V6_BO directory.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'), req=createRequire(path.resolve('server.js'));
const {experimentInput,dates,symbol,last,at}=req('./tests/helpers/native-experiment-fixture.cjs');
const E=req('./src/core/native-strategy-experiment'), V=req('./src/core/native-strategy-experiment-view');
const S=req('./src/core/research-workspace-store');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-native-archive-'));
function prepare(workspace,caseId){
 const {history:h,options}=experimentInput(workspace);
 if(caseId!=='basic'){
  const snap=options.snapshots[symbol+'/'+last];
  for(const date of dates.slice(25))options.snapshots[symbol+'/'+date]={...snap,
    gptSnapshotObservedThrough:date,knownAt:at(date),observedThrough:date,marketObservedThrough:date};
  h.stocks[0].market='main';
  options.strategyHealth={minClosedTrades:2,maxDrawdownAlertPct:6};options.splitDay=32;
  if(caseId==='fees'){
   h.maxPositionPct=5;
   h.riskPolicy={version:'r1',maxPositionPct:6};
   h.feeSchedules=[{version:'fixture-v1',effectiveFrom:'2024-12-01',feeBps:1,minFee:1,sellTaxBps:0}];
  }
 }
 return {h,options};
}
const sources=process.argv.slice(2);
assert.ok(sources.length);
const records=[];
try{
 for(const [index,base] of sources.entries()){
  const old=createRequire(path.resolve(base,'V6_BO','server.js'));
  const oldRun=old('./src/core/unified-strategy-project').runUnifiedStrategyProject;
  const oldReader=old('./src/core/native-strategy-experiment-view').readNativeExperiment;
  for(const scenario of ['basic','funded','fees']){
   const workspace=path.join(temp,'test-'+index+'-'+scenario);
   const {h,options}=prepare(workspace,scenario);
   let born;
   try{born=oldRun(h,options).report;}catch(error){
    if(scenario!=='fees'||!/同条件回放配置/.test(error.message))throw error;
    records.push({source:index,scenario,prior:false,reason:'old-writer-rejected-terms'});continue;
   }
   const prior=oldReader(workspace,{experimentId:'registered',includeReport:true});
   assert.ok(prior.report);
   const stored=S.readEvents(workspace),[reg,result]=stored;
   const current=V.readNativeExperiment(workspace,{experimentId:'registered',includeReport:true});
   const direct=E.archiveReportReadable(result.data.report,reg.data,result.data.matches);
   const match=!!current.report && S.digest(current.report)===S.digest(born);
   assert.deepEqual(S.readEvents(workspace),stored);
   records.push({source:index,scenario,prior:true,accepted:direct,current:!!current.report,match,
     holdout:born.strategyDiagnostics.systems.gpt.holdoutTrades,
     closed:born.strategyDiagnostics.systems.gpt.paperClosedTrades});
  }
 }
 console.log(JSON.stringify({synthetic:true,dispatch:false,records}));
 if(records.some(x=>x.prior&&(!x.accepted||!x.current||!x.match)))process.exitCode=1;
}finally{fs.rmSync(temp,{recursive:true,force:true});}
