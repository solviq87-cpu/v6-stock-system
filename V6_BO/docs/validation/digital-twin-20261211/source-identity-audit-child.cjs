'use strict';
// Original08: inspect the real registered API in an isolated program copy.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const [program,journal,stage]=process.argv.slice(2);assert.ok(['baseline','analysis-comment','myrules-comment-control'].includes(stage));
assert.equal(process.env.V6_OPTIONAL_RESEARCH_FILE,undefined);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const S=require(path.join(program,'src/core/research-workspace-store'));
const E=require(path.join(program,'src/core/native-strategy-experiment'));
const {validateDataset}=require(path.join(program,'src/core/historical-validation'));
// Load both original direct dependants and analysis in each NEW Node process.
require(path.join(program,'myrules.js'));require(path.join(program,'bazi.js'));
require(path.join(program,'analysis.js'));
const dates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const history={source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',bars:dates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}]};
const options={experiment:{root:journal,experimentId:'source-closure-audit',seed:19}};
function files(){
 if(!fs.existsSync(journal))return [];
 return fs.readdirSync(journal).sort().map(name=>{const full=path.join(journal,name),s=fs.lstatSync(full);assert.ok(s.isFile()&&!s.isSymbolicLink());return {name,bytes:s.size,sha256:sha(fs.readFileSync(full))};});
}
const beforeFiles=files(),beforeEvents=S.readEvents(journal);let value=null,error=null,executeCalls=0;
try{
 if(stage==='baseline')value=require(path.join(program,'src/core/unified-strategy-project')).runUnifiedStrategyProject(history,options);
 else{
  const resolved=E.experimentOptions(history,options,validateDataset(history));
  value=E.runRegisteredExperiment({history,options:resolved},()=>{
   executeCalls++;throw Error('AUDIT_EXECUTE_REQUESTED_STOP_WITHOUT_REPLAY');
  });
 }
}catch(e){error={name:e.name,message:e.message,lockCode:e.lockCode??null};}
const afterEvents=S.readEvents(journal),reg=afterEvents.find(e=>e.data.type===E.REGISTER);
const listed=reg?.data.implementation?.modules||[];
const currentListed=listed.map(m=>({path:m.path,sha256:sha(fs.readFileSync(path.join(program,m.path)))}));
const originalReader=require(path.join(program,'src/core/native-strategy-experiment-view')).readNativeExperiment(journal,{experimentId:'source-closure-audit',includeReport:true});
const sourceFiles=['analysis.js','myrules.js','bazi.js','src/core/native-strategy-experiment.js','scripts/unified-strategy-project.js'].map(relative=>({path:relative,sha256:sha(fs.readFileSync(path.join(program,relative)))}));
const output={schemaVersion:1,stage,classification:'synthetic-comment-only-source-identity-audit-not-market-or-return',
 freshProcess:{pid:process.pid,node:process.version,analysisLoaded:require.cache[path.join(program,'analysis.js')]?.loaded===true,
  myrulesLoaded:require.cache[path.join(program,'myrules.js')]?.loaded===true,baziLoaded:require.cache[path.join(program,'bazi.js')]?.loaded===true},
 fixture:{symbol:'600001',bars:44,from:dates[0],through:dates.at(-1),source:'fixture',naturalDays:true,seed:19},
 historyFingerprint:S.digest(history),sourceFiles,executeCallbackCalls:executeCalls,
 response:value?{mode:value.mode,experiment:value.experiment,reportDigest:S.digest(value.report),canTrade:value.canTrade,canNotify:value.canNotify,verifiedLive:value.verifiedLive}:null,error,
 before:{eventCount:beforeEvents.length,files:beforeFiles},after:{eventCount:afterEvents.length,files:files(),eventTypes:afterEvents.map(e=>e.data.type)},
 journalBytesUnchanged:JSON.stringify(beforeFiles)===JSON.stringify(files()),
 registration:reg?{id:reg.hash,observedProgramFingerprint:reg.data.implementation.fingerprint,observedModuleCount:listed.length,
  observedHasAnalysis:listed.some(m=>m.path==='analysis.js'),observedHasMyrules:listed.some(m=>m.path==='myrules.js'),
  reconstructedCurrentListedCorpusFingerprint:S.digest(currentListed),
  reconstructionBasis:'original registration module path list, current copied-file bytes and original S.digest; no private sourceObservation export/patch',
  listedPathsSameAsRegistration:currentListed.map(m=>m.path).join('\n')===listed.map(m=>m.path).join('\n')}:null,
 reader:{status:originalReader.status,reportStatus:originalReader.reportStatus,reportPresent:originalReader.report!==null,
  selectedResultId:originalReader.selected?.resultId??null,reportDigest:originalReader.report?S.digest(originalReader.report):null,
  canTrade:originalReader.canTrade,canNotify:originalReader.canNotify},
 originalFullReportOrAccountMetricsRepublished:false,canTrade:false,canNotify:false,productionChanged:false};
process.stdout.write(JSON.stringify(output)+'\n');
if(stage==='baseline'&&(!value||error))process.exitCode=2;
if(executeCalls)process.exitCode=3;
