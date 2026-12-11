'use strict';
// Original32 continuation: consume ONLY two original fourteen pattern receipts.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const HERE=__dirname,ROOT=path.resolve(HERE,'../../../..'),SOURCE='docs/validation/fayo-intelligence-quality-20261130/live-intake/';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=x=>sha(JSON.stringify(x)),read=p=>fs.readFileSync(path.join(ROOT,p));
const IDS=['fourteen/volume-left-peak','fourteen/ma-glue-break'],COUNTS=[61,60],HS=[1,3,5,10,20];
const EXPECTED={
 [SOURCE+'archive/000001.json.gz']:'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8',
 [SOURCE+'history-response.json']:'26132842d5b3568f8c8b9a6e195ea893faf0cb2895153299915ad52d11c6647b',
 [SOURCE+'receipt.json']:'d7f00861665ef25bf343cb4f75d5d02ca0e9e96b7537dd16885e417698449574',
 'V6_BO/config/research-calendar-2026.json':'013dbddcd5b60175000d82c18051ccaebcf7476c72a13d9a6da7c48942d8e00f',
 'V6_BO/myrules.js':'d5a6516d64821bc258e69800a4fb04ab3a7c410db1f9afb404d91e68720a2528',
 'V6_BO/analysis.js':'31cbd2f7d8d3d8cd95dbe626348270acbf9712fb134daa0de6bba16bebb68e72',
 'V6_BO/src/core/native-pattern-receipt.js':'dca5e68f6c156270ac29362b69fbe47b6ab06ac8bd60257297c2018d9df2feff',
 'V6_BO/src/core/native-technical-pattern-evidence.js':'38b949b93335b98edcc1c324a67b35873b1bb25c86e1bfdba3e735eace49d247',
 'V6_BO/src/core/research-pattern-candidates.js':'714be6edf92ca4d252be1e2355a9ebd0dca0dec613b910af37af586e4ae007a2',
 'V6_BO/src/core/radar-pattern-execution.js':'6852399105ba6497edfba910200a0a7bda0be19ed849e5b7e6c72e45c6ea2111',
 'V6_BO/docs/validation/digital-twin-20261211/pattern-window-baseline-public.json':'ea77eb0ef50564d0155415db592f03e91dfacb6769647eed3cb7664527c78986'};
const bindings=()=>Object.entries(EXPECTED).map(([p,h])=>{const b=read(p);assert.equal(sha(b),h,p);return {path:p,sha256:h,bytes:b.length};});
function stats(v){v=[...v].sort((a,b)=>a-b);const n=v.length;return {n,up:v.filter(x=>x>0).length,down:v.filter(x=>x<0).length,flat:v.filter(x=>x===0).length,meanPct:n?v.reduce((a,b)=>a+b,0)/n:null,medianPct:n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null,minPct:n?v[0]:null,maxPct:n?v.at(-1):null};}
function summarize(rows,id){
 const states=rows.map(r=>r.patterns.find(p=>p.id===id).status),dates=rows.filter((r,i)=>states[i]==='pass').map(r=>r.date);
 let episodeStarts=0,continuing=0,run=0,longest=0;states.forEach((s,i)=>{if(s==='pass'){states[i-1]==='pass'?continuing++:episodeStarts++;longest=Math.max(longest,++run);}else run=0;});
 return {id,counts:Object.fromEntries(['pass','fail','unknown'].map(s=>[s,states.filter(x=>x===s).length])),matchedDates:dates,
  repeatedMatching:{firstMatchedDate:dates[0]??null,matchEpisodeStarts:episodeStarts,continuingMatches:continuing,longestConsecutiveRun:longest},
  groups:HS.map(h=>({horizon:h,byPatternState:Object.fromEntries(['pass','fail','unknown'].map(s=>{
   const selected=rows.filter((r,i)=>states[i]===s),labels=selected.map(r=>r.labels.find(l=>l.horizon===h)),labelStates={};labels.forEach(l=>labelStates[l.state]=(labelStates[l.state]||0)+1);
   return [s,{formationRows:selected.length,labelStates,...stats(labels.filter(l=>l.state==='available-price-change').map(l=>l.priceChangePct))}];
  }))}))};
}
function main(){
 assert.equal(process.argv[2],'--run-id');assert.equal(process.argv.length,4);const runId=process.argv[3];assert.match(runId,/^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/);
 const prefix=`native-pattern-window-${runId}`;for(const name of ['plan','result'])assert.equal(fs.existsSync(path.join(HERE,prefix+`-${name}.json`)),false,'old evidence must not be overwritten');
 const sources=bindings(),raw=zlib.gunzipSync(read(SOURCE+'archive/000001.json.gz'));assert.equal(sha(raw),'2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67');
 const archive=JSON.parse(raw),d=archive.data,prior=JSON.parse(fs.readFileSync(path.join(HERE,'pattern-window-baseline-public.json')));
 assert.equal(prior.originalArchive.asOf,d.asOf);assert.equal(d.bars.length,120);assert.equal(d.priceBasis,'unadjusted');
 const bars=d.bars.map((b,i)=>({...b,priceBasis:d.priceBasis,...(i?{pct:(b.close/d.bars[i-1].close-1)*100}:{})}));
 assert.equal(hash(bars),prior.input.normalizedInputFingerprint);assert.deepEqual(bars.map(b=>b.date),prior.rows.map(r=>r.date));assert.ok(bars.every(b=>b.knownAt===1796043917596&&b.knownAt<=d.asOf));
 const {evaluateOne,DEFAULTS}=require(path.join(ROOT,'V6_BO/myrules'));
 const {createTechnicalPatternWindow}=require(path.join(ROOT,'V6_BO/src/core/native-technical-pattern-evidence'));
 assert.equal(DEFAULTS.glueSpread,5);assert.equal(DEFAULTS.volRatio,1.8);
 const plan={schemaVersion:1,version:'dtl32-two-native-pattern-prefix-v1',sourceCommit:'1c4fc67cb51a6db6768b61515f3dba46c69085e4',priorArtifactCommit:'4b720cbb05ad31382294d5c7184acb12a43e3665',runId,
  ledger:'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7617574574',sources,driverSha256:sha(fs.readFileSync(__filename)),patterns:IDS.map((id,i)=>({id,windowBars:COUNTS[i],version:'v6-fourteen-native-2'})),horizons:HS,
  thresholds:{glueSpread:DEFAULTS.glueSpread,volRatio:DEFAULTS.volRatio},inputSelection:'original window(61)||window(60)||[]; first pct missing stays missing',
  consumed:'only exact ma-glue-break and volume-left-peak receipts; no group3 bull/channel OR or aggregate fourteen verdict consumed',
  volumeFormula:'current volume / previous volume >= 1.8 AND current close > max(high of preceding 60 bars excluding current)',
  glueFormula:'(max(MA5,MA10,MA20)-min(...))/min(...)*100 < 5 AND close > max(...); original60-bar gate',
  sourceFirstKnownAt:1796043917596,analysisCutoff:d.asOf,classification:'post-receipt-prefix-mathematical-description-price-only-unverified',
  labelReuse:'all600 saved 4b public labels, unchanged; no prior three research-pattern calculations rerun',seed:'not-applicable; deterministic fixed formulas',canTrade:false,canNotify:false};
 fs.writeFileSync(path.join(HERE,prefix+'-plan.json'),JSON.stringify(plan,null,2)+'\n',{flag:'wx'});
 const rows=bars.map((bar,i)=>{
  const {window}=createTechnicalPatternWindow({stock:{code:d.symbol,name:''},rows:bars.slice(0,i+1)}),input=window(61)||window(60)||[];
  const receipt=evaluateOne({stock:{code:d.symbol,name:'',price:input.at(-1)?.close},rows:input},{...DEFAULTS},{includePatternEvidence:true}).patternEvidence;
  const patterns=IDS.map((id,j)=>{const matches=receipt.patterns.filter(p=>p.id===id);assert.equal(matches.length,1);const p=matches[0],observed={...p.observed};delete observed.close;delete observed.priorHigh60;
   return {id,ruleId:p.ruleId,version:receipt.evaluatorVersion,status:p.status,observed,observedOriginalFingerprint:hash(p.observed),threshold:p.threshold,
    windowGateState:p.status!=='unknown'?'accepted-supplied-price-window':i+1<COUNTS[j]?'prefix-insufficient':i+1===COUNTS[j]?'required-pct-missing':'window-or-formula-unavailable',formalSelection:null};});
  return {date:bar.date,prefixLength:i+1,prefixFingerprint:hash(bars.slice(0,i+1)),inputWindowBars:input.length,inputWindowFingerprint:hash(input),sourceFirstKnownAt:bar.knownAt,
   patterns,labels:prior.rows[i].labels};
 });
 const body={schemaVersion:1,methodVersion:plan.version,runId,planFile:prefix+'-plan.json',planSha256:sha(fs.readFileSync(path.join(HERE,prefix+'-plan.json'))),
  classification:plan.classification,sourceFirstKnownAt:1796043917596,analysisCutoff:d.asOf,originalArchiveHash:archive.hash,originalCodeVersion:d.codeVersion,
  input:{symbol:d.symbol,name:'',from:bars[0].date,through:bars.at(-1).date,bars:120,priceBasis:d.priceBasis,normalizedInputFingerprint:hash(bars)},
  sourceCalendar:prior.calendar,rows,summaries:IDS.map(id=>summarize(rows,id)),
  execution:{originalEvaluateOneCalls:120,consumedPatternRows:240,oldResearchDefinitionsCalled:0,aggregateNativeVerdictsConsumed:0,formalSelectionsProduced:0,priceLabelsReused:600},
  remainingPattern:{id:'analysis/strong-trend-shape',state:'not-evaluable',sampleCount:null,reason:'original gate requires historical name/limit identity; supplied archive has no per-date historical name/status, no current name backfill',notExecuted:true},
  formalFourSampleClasses:prior.formalFourSampleClasses,independentMatureFormalEffectSamples:0,
  limitations:prior.limitations,originalRawOHLCVOrIndividualCloseFieldsRepublished:false,
  environment:{node:process.version,platform:process.platform,arch:process.arch,execArgv:process.execArgv},canTrade:false,canNotify:false,verifiedLive:false};
 assert.deepEqual(bindings(),sources);const resultFingerprint=hash(body);
 fs.writeFileSync(path.join(HERE,prefix+'-result.json'),JSON.stringify({...body,resultFingerprint},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({state:'completed-two-native-receipt-descriptions',resultFingerprint,patterns:body.summaries.map(s=>({id:s.id,counts:s.counts,repeated:s.repeatedMatching})),oldResearchDefinitionsCalled:0}));
}
if(require.main===module)main();
