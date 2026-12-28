'use strict';
// #168 51.a–d, FN096, C04. Run from V6_BO with Node 22.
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-51-protocol-'));
const experimentId='independent51';
const makeOptions=root=>({experiment:{root,experimentId,seed:19}});
try{
  const original=path.join(dir,'original');
  runUnifiedStrategyProject(h,makeOptions(original));
  const [reg,result]=S.readEvents(original);
  assert.equal(E.archiveReportReadable(result.data.report,reg.data),true);
  const checks = [['same',()=>{},true],['json-clone',r=>r.strategyComparison=JSON.parse(JSON.stringify(r.strategyComparison)),true]];
  const tweak=(id,fn)=>checks.push([id,r=>fn(r.strategyComparison,r)]);
  const c=result.data.report.strategyComparison;
  for(const [field,value] of Object.entries(c.protocol)){
    const changed=typeof value==='number'?value+1:field==='exitPolicy'?'same-day':dates[2];
    tweak('protocol.'+field,x=>x.protocol[field]=changed);
  }
  for(const field of ['source','asOf','totalCandidateSignals','commonEvaluatedSignals']){
    const value=c[field];tweak(field,x=>x[field]=typeof value==='number'?1e8:field==='asOf'?dates[9]:'another');
  }
  for(const field of ['source','asOf','firstDate','lastDate','barsPerStock','stocks']){
    const value=c.dataset[field];
    tweak('dataset.'+field,x=>x.dataset[field]=typeof value==='number'?value+1:field==='source'?'another':dates[6]);
  }
  tweak('portfolio.config.feeBps',(x,r)=>r.independentPortfolios.config.feeBps++);
  tweak('protocolFingerprint',x=>x.protocolFingerprint='1'.repeat(64));
  tweak('fairComparisonGroup.rankingAuthorized',x=>x.fairComparisonGroup.rankingAuthorized=true);
  tweak('strategyComparison.canTrain',x=>x.canTrain=true);
  tweak('strategyComparison.canTrade',x=>x.canTrade=true);
  tweak('strategyComparison.canNotify',x=>x.canNotify=true);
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
