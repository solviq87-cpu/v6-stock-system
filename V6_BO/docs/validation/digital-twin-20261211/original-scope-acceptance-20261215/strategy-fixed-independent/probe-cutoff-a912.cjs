'use strict';
// Read-only frozen-source probe; synthetic fixtures only. Does not import
// an author's later uncommitted source as evidence for the audited commit.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),cp=require('node:child_process'),crypto=require('node:crypto');
const root='/workspace/next-strategy',head='a91296cdbee1312bb88f20db7cc594a3c07c77d9';
const sources=[];
function frozen(rel){const filename=path.join(root,rel),raw=cp.execFileSync('git',['show',head+':'+rel],{cwd:root});sources.push({path:rel,sha256:crypto.createHash('sha256').update(raw).digest('hex')});const m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));m._compile(raw.toString('utf8'),filename);return m;}
const native=frozen('V6_BO/src/core/native-strategy-daily-runner.js');require.cache[native.filename]=native;
const {buildFinalEvaluationEvidence}=frozen('V6_BO/src/core/final-evaluation-evidence.js').exports;
const results=[];
for(const scenario of ['undated-bars-compatible','prior-day16-known-before-today15','current-day16-not-known-at-today15']){
 const bars=Array.from({length:43},(_,i)=>{const date=new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),close=10+i/100;const bar={date,open:close,high:close,low:close,close,volume:100000,amount:1000000};
  if(scenario!=='undated-bars-compatible')bar.recordedAt=Date.parse(date+((scenario==='prior-day16-known-before-today15'&&i<42||scenario==='current-day16-not-known-at-today15'&&i===42)?'T16:00:00+08:00':'T15:00:00+08:00'));return bar;});
 const day=bars.at(-1).date,at=Date.parse(day+'T14:00:00+08:00'),cutoff=Date.parse(day+'T15:00:00+08:00');
 const features=Object.fromEntries(['lowVolatilityScore','roeQualityScore'].map(field=>[field,{code:'000001',source:'declared-fixture',evidenceId:field,unit:'score',value:90,observedAt:at,availableAt:at,recordedAt:at}]));
 const history={source:'fixture',asOf:day,stocks:[{symbol:'000001',market:'main',volumeUnit:'shares',bars}]};
 const native={details:bars.map(b=>({symbol:'000001',date:b.date})),subStrategyDetails:bars.map(b=>({symbol:'000001',date:b.date,subStrategies:[]}))};
 const report=buildFinalEvaluationEvidence(history,native,{[day]:{'000001':features}}),leaf=report.leafEvaluations.find(l=>l.declaredKey==='playbook:low_vol_quality');
 const expected=scenario==='current-day16-not-known-at-today15'?0:1;
 results.push({scenario,allBarsKnownByDecision:bars.every(b=>b.recordedAt===undefined||b.recordedAt<=cutoff),expectedPasses:expected,actualPasses:leaf.pass,pass:expected===leaf.pass});
}
const out={head,sources,scope:'Original31.b/51 input cutoff compatibility; no market study, no source mutations',results,pass:results.filter(r=>r.pass).length,fail:results.filter(r=>!r.pass).length};
fs.writeFileSync('/workspace/recovery-evidence/a-final-review/strategy-a912/probe-cutoff-a912-result.json',JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out,null,2));process.exitCode=out.fail?1:0;
