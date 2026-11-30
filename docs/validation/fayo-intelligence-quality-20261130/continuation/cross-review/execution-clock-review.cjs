'use strict';
// Independent review of the frozen execution-clock repair, through actual
// decision and archived scorecard consumers. No source edits or market I/O.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const Module=require('node:module'),{execFileSync}=require('node:child_process');
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../../..'));
const bo=path.join(repo,'V6_BO'),D=require(path.join(bo,'src/core/research-workspace-decision')),
 A=require(path.join(bo,'src/core/research-workspace-analytics')),
 F=require(path.join(bo,'tests/helpers/research-workspace-fixtures'));
const files=['V6_BO/src/core/research-workspace-analytics.js','V6_BO/tests/research-execution-clock-integrity.test.js'];
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(path.join(repo,file))).digest('hex');
const frozen=Object.fromEntries(files.map(file=>[file,hash(file)]));
const base='15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb',relative='V6_BO/src/core/research-workspace-analytics.js';
const originalSource=execFileSync('git',['show',base+':'+relative],{cwd:repo,encoding:'utf8'});
const old=new Module(path.join(repo,relative),module);old.filename=path.join(repo,relative);
old.paths=Module._nodeModulePaths(path.dirname(old.filename));old._compile(originalSource,old.filename);
function decision(index){return D.buildWorkspaceDecision(F.fixture({index}),F.native(index));}
const first=F.event(decision(70),1),last=F.event(decision(140),2),validEvents=[first,last],asOf=F.at(140);
const row=(analytics,events,horizon)=>{
 const result=analytics.scorecards(events,{asOf});
 return (result.attempts||result.observations).find(x=>x.runId===events[0].hash&&x.system==='python'&&x.horizon===horizon);
};
const results=[];
for(const horizon of [1,5,20,60]){
 const before=row(old.exports,validEvents,horizon),after=row(A,validEvents,horizon);
 assert.equal(before.status,'paper-estimate');assert.equal(after.status,before.status);
 assert.equal(after.netReturnPct,before.netReturnPct);assert.equal(after.priceReturnPct,before.priceReturnPct);
 results.push({kind:'baseline-compatibility',horizon,status:after.status,netReturnPct:after.netReturnPct});
}
const invalid=[['zero',0],['negative',-20],['NaN',NaN],['infinite',Infinity],['unsafe-integer',Number.MAX_SAFE_INTEGER+1],
 ['fraction',1.5],['numeric-string','1'],['ISO-string','2026-04-10T09:00:00+08:00'],['boolean',true],['boxed-number',new Number(1)],['null',null],['absent',undefined]];
const keys=['statusKnownAt','corporateActionKnownAt','limitKnownAt'];
for(const key of keys)for(const index of [71,72]){
 for(const [label,value]of [...invalid,['just-after-open',F.at(index,'09:30')+1],['after-receipt',asOf+1]]){
  // Simulate a persisted legacy event after the current builder, to ensure a
  // bad historical value cannot rely solely on newer ingestion validation.
  const events=structuredClone(validEvents),bar=events[1].data.bars.find(x=>x.date===F.dates[index]);
  if(value===undefined)delete bar[key];else bar[key]=value;
  const actual=row(A,events,1);assert.equal(actual.status,'unverified-execution',key+':'+index+':'+label);
  assert.equal(actual.netReturnPct,null);assert.equal(actual.entryOutcomeRunId,last.hash);
  results.push({kind:index===71?'entry-rejection':'exit-rejection',key,value:label,status:actual.status});
 }
 // The meaningful inclusive boundary is the session open, not midnight or
 // outcome acquisition time; exactly-at-open evidence stays valid.
 const events=structuredClone(validEvents),bar=events[1].data.bars.find(x=>x.date===F.dates[index]);bar[key]=F.at(index,'09:30');
 const actual=row(A,events,1);assert.equal(actual.status,'paper-estimate');assert.equal(actual.netReturnPct,-.3162);
 results.push({kind:'exact-open-control',key,index,status:actual.status,netReturnPct:actual.netReturnPct});
}
for(const horizon of [5,20,60])for(const index of [72,70+Math.ceil(horizon/2),70+horizon]){
 for(const [label,value]of [['zero',0],['negative',-1],['after-session-open',F.at(index,'09:30')+1],['after-receipt',asOf+1]]){
  const events=structuredClone(validEvents);events[1].data.bars.find(x=>x.date===F.dates[index]).corporateActionKnownAt=value;
  const actual=row(A,events,horizon);assert.equal(actual.status,'unverified-execution');assert.equal(actual.netReturnPct,null);
  results.push({kind:'holding-window-rejection',horizon,index,key:'corporateActionKnownAt',value:label,status:actual.status});
 }
}
for(const key of keys){
 const input=F.fixture({index:140});input.stock.bars.find(x=>x.date===F.dates[71])[key]=0;
 const built=F.event(D.buildWorkspaceDecision(input,F.native(140)),3);
 const actual=row(A,[first,built],1);assert.equal(actual.status,'unverified-execution');assert.equal(actual.netReturnPct,null);
 results.push({kind:'actual-builder-rejection',key,status:actual.status});
}
assert.deepEqual(Object.fromEntries(files.map(file=>[file,hash(file)])),frozen);
const output={schemaVersion:1,scope:'independent-execution-clock-review',baselineCommit:base,sourceHashes:frozen,
 sourceMutations:0,externalCalls:0,checks:results.length,allPassed:true,results,
 interpretation:'Endpoint execution requires status, corporate-action and limit clocks. Intermediate sessions require corporate-action clocks; no intermediate buy/sell is assumed.',
 limitations:['Synthetic functionality checks, not investment results.','Baseline compatibility loads the original analytics module with current adjacent dependencies.','Source timestamps remain declarations and do not authenticate a provider.'],investmentPerformanceVerified:false};
fs.writeFileSync(path.join(__dirname,'execution-clock-review.json'),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({checks:results.length,allPassed:true,sourceMutations:0,baselineWindows:4,sourceHashes:frozen}));
