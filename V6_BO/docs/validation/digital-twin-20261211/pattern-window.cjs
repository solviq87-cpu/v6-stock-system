'use strict';
// Original32/38/52: post-receipt mathematical descriptions, never a decision replay.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const HERE=__dirname,ROOT=path.resolve(HERE,'../../../..');
const BASE='1c4fc67cb51a6db6768b61515f3dba46c69085e4',VERSION='dtl32-three-pattern-window-price-description-v1';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),digest=x=>sha(JSON.stringify(x));
const SOURCE='docs/validation/fayo-intelligence-quality-20261130/live-intake/';
const expected={
 [SOURCE+'archive/000001.json.gz']:'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8',
 [SOURCE+'history-response.json']:'26132842d5b3568f8c8b9a6e195ea893faf0cb2895153299915ad52d11c6647b',
 [SOURCE+'receipt.json']:'d7f00861665ef25bf343cb4f75d5d02ca0e9e96b7537dd16885e417698449574',
 'V6_BO/config/research-calendar-2026.json':'013dbddcd5b60175000d82c18051ccaebcf7476c72a13d9a6da7c48942d8e00f',
 'V6_BO/src/core/research-pattern-candidates.js':'714be6edf92ca4d252be1e2355a9ebd0dca0dec613b910af37af586e4ae007a2',
 'V6_BO/src/core/native-technical-pattern-evidence.js':'38b949b93335b98edcc1c324a67b35873b1bb25c86e1bfdba3e735eace49d247',
 'V6_BO/src/core/trading-calendar.js':'c09992f58875ed69fde2f062f5bf2e94ec872dde22549a02361d73e61e0c2162',
 'V6_BO/src/core/a-share-calendar.js':'10ada82f03f7703f9d152ebaedd7fc05e7da508469d01bdd9e625a1c38135a10',
 'V6_BO/analysis.js':'31cbd2f7d8d3d8cd95dbe626348270acbf9712fb134daa0de6bba16bebb68e72'};
const read=p=>fs.readFileSync(path.join(ROOT,p));
const bindings=()=>Object.entries(expected).map(([p,h])=>{const body=read(p);assert.equal(sha(body),h,`fixed source changed: ${p}`);return {path:p,sha256:h,bytes:body.length};});
const HORIZONS=[1,3,5,10,20],SPECS=[['research/n-reversal',7],['research/web-box-break-close',16],['research/old-duck-head',80]];
const stats=values=>{const v=[...values].sort((a,b)=>a-b),n=v.length;return {n,up:v.filter(x=>x>0).length,down:v.filter(x=>x<0).length,flat:v.filter(x=>x===0).length,
 meanPct:n?v.reduce((a,b)=>a+b,0)/n:null,medianPct:n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null,minPct:n?v[0]:null,maxPct:n?v.at(-1):null};};
function summarize(rows){
 return SPECS.map(([id])=>{
  const states=rows.map(r=>r.candidates.find(c=>c.id===id).status),matchedDates=rows.filter((r,i)=>states[i]==='pass').map(r=>r.date);
  let starts=0,continued=0,streak=0,longest=0;states.forEach((s,i)=>{if(s==='pass'){if(states[i-1]==='pass')continued++;else starts++;streak++;longest=Math.max(longest,streak);}else streak=0;});
  const groups=HORIZONS.map(h=>({horizon:h,byPatternState:Object.fromEntries(['pass','fail','unknown'].map(status=>{
   const subset=rows.filter((r,i)=>states[i]===status),labels=subset.map(r=>r.labels.find(l=>l.horizon===h));
   const stateCounts={};for(const label of labels)stateCounts[label.state]=(stateCounts[label.state]||0)+1;
   return [status,{formationRows:subset.length,labelStates:stateCounts,...stats(labels.filter(l=>l.state==='available-price-change').map(l=>l.priceChangePct))}];
  }))}));
  return {id,counts:Object.fromEntries(['pass','fail','unknown'].map(s=>[s,states.filter(v=>v===s).length])),matchedDates,
   repeatedMatching:{firstMatchedDate:matchedDates[0]??null,matchEpisodeStarts:starts,continuingMatches:continued,longestConsecutiveRun:longest,
    definition:'episode start means prior provided session was not pass; these are pattern states, not new/continued formal recommendations'},groups};
 });
}
function main(){
 assert.equal(process.argv[2],'--run-id');assert.equal(process.argv.length,4);const runId=process.argv[3];assert.match(runId,/^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/);
 const target=`pattern-window-${runId}-result.json`,planFile=`pattern-window-${runId}-plan.json`;
 for(const file of [target,planFile])assert.equal(fs.existsSync(path.join(HERE,file)),false,'old evidence cannot be overwritten');
 const sources=bindings(),raw=zlib.gunzipSync(read(SOURCE+'archive/000001.json.gz'));
 assert.equal(sha(raw),'2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67');
 const archive=JSON.parse(raw),d=archive.data,receipt=JSON.parse(read(SOURCE+'receipt.json')),packet=JSON.parse(read(SOURCE+'history-response.json'));
 const original=d.bars;assert.equal(original.length,120);assert.equal(d.symbol,'600000');assert.equal(d.priceBasis,'unadjusted');
 assert.equal(receipt.history.rawHash,expected[SOURCE+'history-response.json']);assert.equal(receipt.history.units.volumeMultiplier,100);
 const rawBars=packet.data.sh600000.day;assert.equal(rawBars.length,original.length);
 rawBars.forEach((r,i)=>{const b=original[i];assert.deepEqual([r[0],...r.slice(1,6).map(Number)],[b.date,b.open,b.close,b.high,b.low,b.volume/100]);assert.equal(b.knownAt,1796043917596);assert.ok(b.knownAt<=d.asOf);});
 const calendarData=JSON.parse(read('V6_BO/config/research-calendar-2026.json'));
 assert.equal(d.calendarEvidence.sha256,expected['V6_BO/config/research-calendar-2026.json']);
 const sessions=calendarData.sessions.filter(s=>s.open).map(s=>s.date);assert.deepEqual(sessions,d.tradeDates);
 const {createTradingCalendar}=require(path.join(ROOT,'V6_BO/src/core/trading-calendar'));
 const calendar=createTradingCalendar(calendarData),dates=original.map(b=>b.date),calendarCoverage=calendar.assertDates(dates);
 const cutoffDate=new Date(d.asOf+8*3600000).toISOString().slice(0,10);
 const bars=original.map((b,i)=>({...b,priceBasis:d.priceBasis,...(i?{pct:(b.close/original[i-1].close-1)*100}:{})}));
 assert.equal(Object.hasOwn(bars[0],'pct'),false);
 const {createTechnicalPatternWindow}=require(path.join(ROOT,'V6_BO/src/core/native-technical-pattern-evidence'));
 const {projectResearchPatternCandidates}=require(path.join(ROOT,'V6_BO/src/core/research-pattern-candidates'));
 const plan={version:VERSION,baselineCommit:BASE,runId,patterns:SPECS,horizons:HORIZONS,sources,driverSha256:sha(fs.readFileSync(__filename)),
  classification:'post-receipt-supplied-OHLCV-prefix-mathematical-description-not-historical-decision',analysisCutoff:d.asOf,
  knownAtPolicy:'all source bars retain 1796043917596; never assign historical day as first-known time',
  sourcePriceBasis:d.priceBasis,stock:{code:d.symbol,name:''},pctPolicy:'only prior original close; first missing, never zero-filled',
  futureLabel:'100*(calendar H-session target close/formation close-1), only targets at/before original cutoff with original knownAt<=cutoff',
  statistics:'raw arithmetic mean, standard median, min/max; strict up/down/flat separated; compare pass/fail on same symbol, unknown separate',
  episodeRule:'pass after non-pass starts an episode; adjacent pass continues it',seed:{state:'not-applicable',reason:'fixed original formulas; no sampling/fitting'},
  randomization:false,training:false,formalStrategiesExecuted:false,canTrade:false,canNotify:false};
 fs.writeFileSync(path.join(HERE,planFile),JSON.stringify(plan,null,2)+'\n',{flag:'wx'});
 const byDate=new Map(bars.map(b=>[b.date,b]));
 const rows=bars.map((b,i)=>{
  const prefix=bars.slice(0,i+1),gate=createTechnicalPatternWindow({stock:{code:d.symbol,name:''},rows:prefix});
  const projection=projectResearchPatternCandidates(gate.window);
  const candidates=projection.candidates.map(c=>{const count=SPECS.find(s=>s[0]===c.id)[1],w=gate.window(count);
   return {...c,windowGateState:w?'accepted-supplied-price-window':prefix.length<count?'prefix-insufficient':prefix.slice(-count).some(r=>!Object.hasOwn(r,'pct'))?'required-pct-missing':'window-gate-rejected',
    sourceFirstKnownAt:1796043917596,formalSelection:null};});
  const labels=HORIZONS.map(h=>{
   const index=sessions.indexOf(b.date),targetDate=index<0?null:sessions[index+h]??null,target=byDate.get(targetDate);
   const base={horizon:h,targetDate,formationDate:b.date,classification:'unadjusted-close-price-change-not-return',targetFirstKnownAt:target?.knownAt??null};
   if(!targetDate)return {...base,state:'calendar-target-unknown',priceChangePct:null};
   if(targetDate>cutoffDate)return {...base,state:'immature-at-archive-cutoff',priceChangePct:null};
   if(!target)return {...base,state:'target-date-not-provided',priceChangePct:null};
   if(![b.close,target.close].every(x=>Number.isFinite(x)&&x>0))return {...base,state:'price-missing-or-invalid',priceChangePct:null};
   if(target.knownAt>d.asOf)return {...base,state:'target-not-known-at-cutoff',priceChangePct:null};
   return {...base,state:'available-price-change',formationClose:b.close,targetClose:target.close,priceChangePct:(target.close/b.close-1)*100};
  });
  return {date:b.date,prefixLength:prefix.length,prefixFingerprint:digest(prefix),sourceFirstKnownAt:b.knownAt,gateChronology:gate.chronology,candidates,labels};
 });
 const summaries=summarize(rows),body={schemaVersion:1,methodVersion:VERSION,runId,planFile,planSha256:sha(read(path.relative(ROOT,path.join(HERE,planFile)))),
  originalArchive:{runId:archive.hash,recordedAt:archive.recordedAt,asOf:d.asOf,originalCodeVersion:d.codeVersion,firstKnownAt:1796043917596,
   provider:d.provider,sourceStatus:d.sourceStatus,priceBasis:d.priceBasis,units:receipt.history.units,sourceRefs:d.sourceRefs,
   license:'existing user-authorized local public-source archive reuse; commercial/continuous rights not certified',supplierFinalityConfirmed:false},
  calendar:{source:calendarData.source,rawFileSha256:expected['V6_BO/config/research-calendar-2026.json'],archiveCalendarSha256:d.calendarEvidence.sha256,
   firstKnownAt:calendarData.firstObservedAt,sourceAuthenticated:false,scope:'explicit research calendar agreement, not independent supplier/session certification',
   suppliedSessions:120,expectedSessionsInWindow:120,missingSessions:[],nonSessionDates:[],coverage:calendarCoverage},
  input:{from:dates[0],through:dates.at(-1),bars:bars.length,securities:1,normalizedInputFingerprint:digest(bars),name:'',firstPctMissing:true},
  definitions:rows.at(-1).candidates.map(({id,label,version,origin,thresholds})=>({id,label,version,origin,thresholds})),rows,summaries,
  formalFourSampleClasses:['selected-good','selected-poor','unselected-later-strong','excluded-later-poor'].map(name=>({name,state:'not-evaluable',sampleCount:null})),
  independentMatureFormalEffectSamples:0,canTrade:false,canNotify:false,verifiedLive:false,sourceAndFinalityCertified:false,
  limitations:['price-only-unverified supplied windows; missing corporate actions, historic security status and execution evidence',
   'unadjusted close changes are not total/executable returns; dividends, splits, fees and liquidity not certified',
   'one symbol, one overlapping window; horizons/patterns are dependent observations, no causal/probability/ranking/optimization claim',
   'prefix formation date is a mathematical index, not a historical system signal or availability time; original knownAt retained',
   'three existing research definitions do not cover all six formal shapes or strategies; pattern cross-tabs are not original41 sample classes']};
 assert.deepEqual(bindings(),sources);const fingerprint=digest(body);
 fs.writeFileSync(path.join(HERE,target),JSON.stringify({...body,resultFingerprint:fingerprint},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({state:'completed-descriptive-prefix-price-study',file:target,resultFingerprint:fingerprint,rows:rows.length,patterns:summaries.map(s=>({id:s.id,counts:s.counts,repeated:s.repeatedMatching}))}));
}
if(require.main===module)main();
