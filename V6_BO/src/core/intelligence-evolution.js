'use strict';
// One read model over the existing shortline archive and research event chain.
// It owns no quotes, cash, positions, execution, notifications or model approval.
const crypto=require('node:crypto');
const store=require('./research-workspace-store');
const {causalHistory}=require('../research/automatic-research');
const rows=x=>Array.isArray(x)?x:[];
const flags={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false,autoPromotion:false};
const fingerprint=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const chinaDay=at=>new Date(at+28800000).toISOString().slice(0,10);
function instant(value){
 if(Number.isSafeInteger(value)&&value>0)return value;
 if(typeof value!=='string')return null;
 const raw=/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(?::\d\d)?$/.test(value)?value.replace(' ','T')+(value.length===16?':00':'')+'+08:00':value;
 const at=Date.parse(raw);return Number.isSafeInteger(at)&&at>0?at:null;
}
function known(row,asOf){
 const times=['knownAt','receivedAt','recordedAt','createdAt','observedAtMs','observedAt','frozenAt'].filter(k=>row?.[k]!=null).map(k=>instant(row[k]));
 return times.length>0&&times.every(at=>at!==null&&at<=asOf);
}
function causalQuote(quote,code,asOf){
 if(!quote||quote.code!==code||!Number.isSafeInteger(quote.quoteAt)||!Number.isSafeInteger(quote.receivedAt))return null;
 const times=['quoteAt','timestamp','receivedAt','knownAt','recordedAt'].filter(k=>quote[k]!=null).map(k=>instant(quote[k]));
 return times.every(at=>at!==null&&at<=asOf)?quote:null;
}
function causalArchive(archive,asOf){
 const out={...archive};
 for(const key of ['checks','plans','trades','explanations','candidates','versions','notes','checkins','market','marketHistory','bars','corrections','executionReports','feedbackRuns','manualLoopLinks'])
  out[key]=rows(archive[key]).filter(row=>known(row,asOf));
 if(!known(archive.v6Observation,asOf))delete out.v6Observation;
 if(!known(archive.executionReport,asOf))delete out.executionReport;
 return out;
}
function modelDiagnosticArchive(archive,asOf){
 const visible=causalArchive(archive,asOf),out={};
 // Bind only inputs used by the original numeric learning projection. A later
 // preference, report or account revision must not rewrite a past model audit.
 for(const key of ['scope','sampleSet','sampleScope','testSample','isTest','synthetic','mock','source','sampleSource','provider','quality','name','dictionaryVersion','catalog'])
  if(Object.hasOwn(visible,key))out[key]=visible[key];
 for(const key of ['checks','plans','trades','bars'])out[key]=visible[key];
 return out;
}
function modelCacheProjection(value,asOf){
 if(Array.isArray(value))return value.map(item=>modelCacheProjection(item,asOf)).filter(item=>item!==undefined);
 if(!value||typeof value!=='object')return value;
 const times=['knownAt','receivedAt','recordedAt','createdAt','observedAtMs','observedAt','frozenAt','availableAt','asOf'].filter(key=>Object.hasOwn(value,key));
 if(times.some(key=>instant(value[key])===null||instant(value[key])>asOf))return undefined;
 return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,modelCacheProjection(item,asOf)]).filter(([,item])=>item!==undefined));
}
async function modelDiagnosticIdentity(archive,asOf,trustedPython,history=null){
 const input=modelDiagnosticArchive(archive,asOf),cutoff=history?.stocks?.[0]?.bars?.at(-2)?.date;
 const cutoffAt=cutoff?Math.min(asOf,Date.parse(cutoff+'T23:59:59.999+08:00')):asOf;
 const effective=await require('./evolution-model-causality').numericDiagnosticInputState({archive:input,cutoffAt});
 // Use the original reader's actual temporal eligibility, including its strict
 // settlementKnownAt < cutoff boundary. Milliseconds with identical eligible
 // evidence remain reusable. Do not alter source objects or frozen checksums.
 return fingerprint({archive:modelCacheProjection(input,asOf),numeric:modelCacheProjection(effective,asOf),
  cutoffDay:chinaDay(cutoffAt),python:trustedPython.identity});
}
function evidenceBars(archive,events,asOf){
 const byIdentity=new Map(),quarantined=new Set(),withdrawnScopes=[],pending=[],gaps=new Map(),diagnostics={sourceRows:0,duplicates:0,lateEnrichmentsOmitted:0,workspaceReceiptFloorApplied:0,rejected:0,quarantinedRows:0,conflicts:[]};
 const {isTestSample}=require('./sample-quality.js');
 const at=value=>{
  if(typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)){
   const date=Date.parse(value);return Number.isFinite(date)&&new Date(date).toISOString().slice(0,10)===value?Date.parse(value+'T15:00:00+08:00'):null;
  }
  const parsed=instant(value);return parsed!==null&&parsed<8e15?parsed:null;
 };
 const test=bar=>isTestSample(bar)||bar?.simulated===true||['source','sampleSource','provider'].some(k=>/synthetic|fixture|mock|demo|simulated|教学|测试/i.test(String(bar?.[k]||'')))||/^合成验证股票/.test(bar?.name||'');
 const normalizePeriod=value=>({daily:'日K','1d':'日K',D:'日K','日线':'日K',weekly:'周K',W:'周K','周线':'周K',monthly:'月K',M:'月K','月线':'月K'})[value]||value;
 const values=['open','high','low','close','volume','amount','turnover','limitUp','limitDown','sessionOpen','sessionClose'];
 const declarationVisible=row=>['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt'].every(key=>
  row?.[key]==null||at(row[key])!==null&&at(row[key])<=asOf);
 const declarationProblem=row=>{
  if(['quality','feed','provenance'].some(k=>Object.hasOwn(row,k)&&
   (!row[k]||typeof row[k]!=='object'||Array.isArray(row[k]))))return true;
  const normalized={...row};
  // Teaching records remain in their original isolated partition. This gate
  // reviews withdrawals and price validity, without erasing that partition.
  if(test(row))for(const key of ['simulated','synthetic','mock','fixture','testSample'])delete normalized[key];
  for(const key of ['sourceTimestamp','observedAt','knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt'])
   if(row?.[key]!=null)normalized[key]=at(row[key])??NaN;
  const identity={symbol:row.code??row.symbol,provider:row.provider,priceBasis:row.priceBasis};
  return [normalized,normalized.quality,normalized.feed,normalized.provenance].filter(x=>x!=null).some(x=>
   ['complete','final','closed','isClosed'].some(k=>Object.hasOwn(x,k)&&x[k]!==true)||
   require('./research-workspace-decision').declaredObservationProblem(x,identity,asOf));
 };

 const gap=(bar,identity,knownAt=bar.knownAt)=>{
  const previous=gaps.get(identity);
  if(previous&&previous.knownAt>=knownAt)return;
  // Keep the dated rejection boundary for every numerical consumer. Keeping
  // its old OHLC would let callers that only check price shape reuse it.
  const value={...bar,knownAt,evidenceGap:true,evidenceGapReason:'source-declared-unavailable',
   open:null,high:null,low:null,close:null,amount:null,turnover:null,limitUp:null,limitDown:null};
  value.invalidated=true;
  gaps.set(identity,value);
 };
 const add=input=>{
  diagnostics.sourceRows++;
  if(!input||!known(input,asOf)||!declarationVisible(input)){diagnostics.rejected++;return;}
  const received=['knownAt','receivedAt','recordedAt'].filter(k=>input[k]!=null).map(k=>at(input[k])),ended=at(input.date),available=at(input.availableAt||input.date);
  if(!received.length||received.some(v=>!Number.isSafeInteger(v))||!Number.isSafeInteger(ended)||!Number.isSafeInteger(available)||Math.max(...received)>asOf||ended>asOf||available>asOf||available<ended||Math.max(...received)<ended){diagnostics.rejected++;return;}
  const bar={...input,role:input.role||'stock',period:normalizePeriod(input.period||(String(input.date).length>10?'分时':'日K')),knownAt:Math.max(...received),sampleSet:test(input)?'test':input.sampleSet||'real'};
  const identity=[bar.sampleSet,bar.role,bar.code,bar.period,bar.date].join('/');
  if(declarationProblem(input)){
   diagnostics.rejected++;gap(bar,identity);
   withdrawnScopes.push({code:bar.code,provider:bar.provider??bar.source??null,day:bar.date,
    knownAt:bar.knownAt,test:test(bar),role:bar.role,period:bar.period});return;
  }
  pending.push({bar,identity});
 };
 const merge=(bar,identity)=>{
  if(quarantined.has(identity)){diagnostics.quarantinedRows++;return;}
  const previous=byIdentity.get(identity);
  if(!previous){byIdentity.set(identity,bar);return;}
  const conflict=values.some(k=>previous[k]!=null&&bar[k]!=null&&previous[k]!==bar[k])||previous.priceBasis&&bar.priceBasis&&previous.priceBasis!==bar.priceBasis;
  if(conflict){
   byIdentity.delete(identity);quarantined.add(identity);diagnostics.quarantinedRows+=2;
   diagnostics.conflicts.push({identity,reason:'同一时点来源或修订值冲突，已隔离研究计算',receipts:[previous.knownAt,bar.knownAt]});
   return;
  }
  diagnostics.duplicates++;
  // Keep the whole earliest available observation. Copying later optional
  // fields onto its old receipt would silently backdate that enrichment.
  const previousVisible=Math.max(previous.knownAt,at(previous.availableAt||previous.date)),currentVisible=Math.max(bar.knownAt,at(bar.availableAt||bar.date));
  if(values.some(k=>(previous[k]==null)!==(bar[k]==null)))diagnostics.lateEnrichmentsOmitted++;
  if(currentVisible<previousVisible)byIdentity.set(identity,bar);
 };
 for(const row of rows(archive.bars))add(test(archive)?{...row,sampleSet:'test'}:row);
 for(const event of rows(events)){
  if(event?.kind!=='analysis'||!Number.isSafeInteger(event.recordedAt)||event.recordedAt<=0||event.recordedAt>asOf||!Number.isSafeInteger(event.data?.asOf)||event.data.asOf<=0||event.data.asOf>event.recordedAt)continue;
  const d=event.data;
  if(!declarationVisible(d))continue;
  // A withdrawal can intentionally contain no replacement prices. Retain its
  // scope until after merging, so an old equal-price snapshot cannot return.
  if(declarationProblem(d)){
   if(!rows(d.bars).length){diagnostics.sourceRows++;diagnostics.rejected++;}
   const dates=rows(d.bars).length?[...new Set(d.bars.map(b=>typeof b?.date==='string'?b.date:d.tradeDate??null))]:[d.tradeDate??null];
   for(const day of dates)withdrawnScopes.push({code:d.symbol,provider:d.provider??d.source??null,day,
    knownAt:event.recordedAt,test:test(event)||test(d),role:'stock',period:'日K'});
  }
  const append=(b,identity,ancestor)=>{
   if(!declarationVisible(ancestor))return;
   const received=['knownAt','receivedAt','recordedAt'].filter(k=>b?.[k]!=null).map(k=>at(b[k]));
   if(!received.length||received.some(t=>t===null)||Math.max(...received)>d.asOf||b.code&&b.code!==identity.code){diagnostics.sourceRows++;diagnostics.rejected++;return;}
   const originalKnownAt=Math.max(...received),knownAt=Math.max(originalKnownAt,event.recordedAt);
   if(knownAt>originalKnownAt)diagnostics.workspaceReceiptFloorApplied++;
   // The workspace chain proves receipt of this snapshot, not the earlier
   // client/provider timestamp. An already archived identical bar can retain
   // its own proven earlier receipt through the identity deduplication above.
   add({...b,...identity,knownAt,originalKnownAt,workspaceRecordedAt:event.recordedAt,
    workspaceEventHash:/^[a-f0-9]{64}$/.test(event.hash||'')?event.hash:null,receiptPolicy:'first-workspace-server-receipt',
    ...(declarationProblem(d)||declarationProblem(ancestor)?{invalidated:true}:{}),
    sampleSet:test(event)||test(d)||test(ancestor)||test(b)?'test':b.sampleSet||d.sampleSet||'real'});
  };
  for(const b of rows(d.bars))append(b,{code:d.symbol,name:d.name,role:'stock',period:'日K',source:b.source||b.provider||d.provider,provider:b.provider||d.provider,priceBasis:b.priceBasis||d.priceBasis},d);
  const benchmark=d.benchmarkSeries;
  if(benchmark&&declarationVisible(benchmark)&&!rows(benchmark.bars).length&&declarationProblem(benchmark)){
   diagnostics.sourceRows++;diagnostics.rejected++;
   withdrawnScopes.push({code:benchmark.symbol||benchmark.code||'unknown-index',provider:benchmark.provider??benchmark.source??null,day:benchmark.tradeDate??null,
    knownAt:event.recordedAt,test:test(event)||test(d)||test(benchmark),role:'index',period:'日K'});
  }
  for(const b of rows(benchmark?.bars))append(b,{role:'index',code:benchmark.symbol||benchmark.code||'unknown-index',period:'日K',source:b.source||b.provider||benchmark.provider,provider:b.provider||benchmark.provider,priceBasis:b.priceBasis||benchmark.priceBasis},benchmark);
 }
 // Select source-valid rows before the original cross-source deduplication.
 // A withdrawal of one provider must not discard an equal independent receipt.
 for(const {bar,identity} of pending){
  const rejected=withdrawnScopes.filter(scope=>scope.code===bar.code&&scope.provider===(bar.provider??bar.source??null)&&
   scope.test===test(bar)&&scope.role===bar.role&&scope.period===bar.period&&(scope.day===null||scope.day===bar.date));
  if(rejected.length){diagnostics.quarantinedRows++;gap(bar,identity,Math.max(bar.knownAt,...rejected.map(s=>s.knownAt)));}
  else merge(bar,identity);
 }
 const valid=[...byIdentity.values()];
 const missing=[...gaps].filter(([identity])=>!byIdentity.has(identity)).map(([,bar])=>bar);
 const result=[...valid,...missing].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.code).localeCompare(String(b.code))||String(a.period).localeCompare(String(b.period)));
 diagnostics.admittedRows=valid.length;diagnostics.testRows=valid.filter(test).length;diagnostics.realRows=valid.length-diagnostics.testRows;diagnostics.gapRows=missing.length;
 Object.defineProperty(result,'evidenceDiagnostics',{value:diagnostics,enumerable:false});
 return result;
}
function historyFrom(events,code,asOf,calendar={}){
 const {isTestSample}=require('./sample-quality.js');
 const test=row=>isTestSample(row)||row?.simulated===true||['source','sampleSource','provider'].some(k=>/synthetic|fixture|mock|demo|simulated|教学|测试/i.test(String(row?.[k]||'')))||/^合成验证股票/.test(row?.name||'');
 const realStock=bar=>bar.role==='stock'&&bar.code===code&&bar.priceBasis==='unadjusted'&&!test(bar);
 const eligible=rows(events).filter(e=>e?.kind==='analysis'&&Number.isSafeInteger(e.recordedAt)&&e.recordedAt>0&&e.recordedAt<=asOf&&
  Number.isSafeInteger(e.data?.asOf)&&e.data.asOf>0&&e.data.asOf<=e.recordedAt&&e.data.symbol===code&&e.data.priceBasis==='unadjusted'&&
  typeof e.data.provider==='string'&&e.data.provider.trim()&&!test(e)&&!test(e.data))
  .sort((a,b)=>b.data.asOf-a.data.asOf||b.recordedAt-a.recordedAt||(b.sequence||0)-(a.sequence||0));
 // A later import of an older observation must not change the effective
 // provider. Pick the latest analysis with at least one admissible real bar.
 const latest=eligible.find(e=>evidenceBars({bars:[]},[e],asOf).some(b=>realStock(b)&&b.evidenceGap!==true));
 if(!latest)return null;
 const bars=evidenceBars({bars:[]},eligible.filter(e=>e.data.provider===latest.data.provider),asOf).filter(realStock)
  .map(b=>({...b,priceKnownAt:b.knownAt}));
 const tradeDates=Array.isArray(calendar?.tradeDates)?calendar.tradeDates:rows(latest.data.tradeDates);
 return causalHistory({...latest.data,bars},tradeDates);
}
// A recently obtained old bar cannot train or certify a past decision, but it
// can describe a price path as of its REAL receipt. Keep that input separate
// from causalHistory and include it in the existing diagnostic cache identity.
function volatilityInputs(bars,code){
 const groups=new Map();
 for(const b of bars){
  if(b.code!==code||b.role!=='stock'||b.period!=='日K'||!['unadjusted','qfq','hfq'].includes(b.priceBasis))continue;
  const source=typeof b.provider==='string'?b.provider:typeof b.source==='string'?b.source:'unknown';
  const sampleSet=b.sampleSet==='test'?'test':'source-observation-unverified',key=JSON.stringify([source,b.priceBasis,sampleSet]);
  if(!groups.has(key))groups.set(key,{symbol:code,source,priceBasis:b.priceBasis,sampleSet,bars:[]});
  groups.get(key).bars.push(b);
 }
 if(groups.size>4)return [{symbol:code,source:'source-group-budget',priceBasis:'unadjusted',sampleSet:'unknown',bars:[],inputIssue:'描述性OHLC来源与样本组超过4组，未计算；原研究报告继续可读'}];
 return [...groups.values()].map(s=>({...s,bars:s.bars.slice(-601)}));
}
function stage4DiagnosticInputs(events,code,asOf){
 const protocol=require('./research-stage4-crossasset').PROTOCOL;
 const selected=events.filter(e=>Number.isSafeInteger(e?.recordedAt)&&e.recordedAt<=asOf&&
  Number.isSafeInteger(e.data?.asOf)&&e.data.asOf<=e.recordedAt&&
  (e.kind==='analysis'&&(!code||e.data.symbol===code)||e.kind==='diagnostic'&&e.data.protocol===protocol));
 // The original journal hash binds the immutable payload. Exclude our own
 // diagnostic receipts, otherwise saving a result would invalidate itself.
 return {events:selected,code,asOf,inputCount:selected.length,
  fingerprint:fingerprint(selected.map(e=>[e.hash,e.recordedAt,e.data.asOf]))};
}
function validationDiagnosticInputs(archive,events,code,asOf){
 const visible=causalArchive(archive,asOf);
 const selected=events.filter(e=>e?.kind==='analysis'&&Number.isSafeInteger(e.recordedAt)&&e.recordedAt<=asOf&&
  Number.isSafeInteger(e.data?.asOf)&&e.data.asOf<=e.recordedAt);
 const validationArchive={candidates:visible.candidates,versions:visible.versions};
 // The paired denominator is global. Another security's actual new evidence
 // must invalidate this review even when the selected stock is unchanged.
 return {events:selected,validationArchive,code,inputCount:selected.length,
  fingerprint:fingerprint({protocol:'stage4-validation-input-v1',code,
   events:selected.map(e=>[e.hash,e.recordedAt,e.data.asOf]),validationArchive})};
}
async function buildEvolutionReport({archive={},events=[],code,asOf=Date.now(),calendar={},financials=null,financialMissing=null,latestQuote=null,ledger={},preferences=null,history=null,trialInputs=null,options={}}={}){
 if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now())throw Error('研究时点无效');
 if(code!==undefined&&code!==''&&!/^\d{6}$/.test(code))throw Error('研究证券无效');
 calendar=calendar||{};
 if(preferences&&preferences.revision!==0&&(!Number.isSafeInteger(preferences.recordedAt)||preferences.recordedAt>asOf))preferences=null;
 const visibleEvents=events.filter(e=>Number.isSafeInteger(e.recordedAt)&&e.recordedAt<=asOf&&
  (e.kind==='analysis'?Number.isSafeInteger(e.data?.asOf)&&e.data.asOf<=asOf:!Number.isSafeInteger(e.data?.asOf)||e.data.asOf<=asOf));
 const visible=causalArchive(archive,asOf);
 visible.bars=evidenceBars(visible,visibleEvents,asOf);
 visible.tradeDates=calendar?.tradeDates||[];
 visible.calendar=calendar||{};
 code=code||preferences?.value?.selectedCode||visible.v6Observation?.code||visible.checks.at(-1)?.code||visibleEvents.findLast(e=>e.kind==='analysis')?.data.symbol||visible.bars.find(b=>!b.role||b.role==='stock')?.code||'';
 const symbols=new Map();
 for(const row of [...visible.bars,...visible.checks,...visible.plans])if(/^\d{6}$/.test(row.code)&&(!row.role||row.role==='stock'))symbols.set(row.code,row.name||row.code);
 for(const e of visibleEvents)if(e.kind==='analysis')symbols.set(e.data.symbol,e.data.name||e.data.symbol);
 const signal=visible.plans.filter(p=>p.code===code).at(-1)||visible.checks.filter(c=>c.code===code).at(-1);
 const latestObservation=rows(archive.planObservations).filter(row=>row.code===code&&row.planId===signal?.id&&
  Number.isSafeInteger(row.observedAt)&&row.observedAt<=asOf).sort((a,b)=>b.observedAt-a.observedAt)[0]||null;
 const market=require('./evolution-market-evidence').buildEvolutionMarketEvidence({archive:visible,code,asOf,financials,signal,
  latestQuote:causalQuote(latestQuote,code,asOf),latestObservation,
  latestEvidence:visible.checks.filter(c=>c.code===code).at(-1),calendar});
 if(financialMissing&&!financials)market.financialHealth={...market.financialHealth,sourceReason:financialMissing};
 const originalHistory=history||historyFrom(visibleEvents,code,asOf,calendar),ohlcSeries=volatilityInputs(visible.bars,code),historyFingerprint=ohlcSeries.length?fingerprint({history:originalHistory,ohlcSeries}):fingerprint(originalHistory);
 const nativeInputsFingerprint=fingerprint(require('./evolution-research-statistics').diagnosticInputsFromEvents(visibleEvents,originalHistory,{asOf}));
 const stage4Inputs=stage4DiagnosticInputs(visibleEvents,code,asOf);
 const validationInputs=validationDiagnosticInputs(archive,visibleEvents,code,asOf);
 const trustedPython=require('./evolution-model-causality').readTrustedPythonConfig();
 const modelInputsFingerprint=await modelDiagnosticIdentity(archive,asOf,trustedPython,originalHistory);
 const implementationFingerprint=require('./evolution-diagnostic-version').diagnosticImplementationFingerprint();
 const diagnostic=visibleEvents.findLast(e=>e.kind==='diagnostic'&&e.data.protocol==='evolution-diagnostics-v1'&&e.data.code===code&&
  e.data.historyFingerprint===historyFingerprint&&e.data.nativeInputsFingerprint===nativeInputsFingerprint&&
  e.data.stage4InputsFingerprint===stage4Inputs.fingerprint&&
  e.data.stage4ValidationInputsFingerprint===validationInputs.fingerprint&&
  e.data.modelInputsFingerprint===modelInputsFingerprint&&e.data.implementationFingerprint===implementationFingerprint&&e.data.horizon===(options.horizon||5));
 const statisticsModule=require('./evolution-research-statistics');
 const statisticalRows=options.rows||statisticsModule.workspaceStatisticalRows(visibleEvents,{asOf,...options});
 const statistics=await statisticsModule.buildEvolutionStatistics({archive:visible,events:visibleEvents,
  asOf,history:originalHistory,trialInputs,options:{...options,rows:statisticalRows,...(diagnostic?{diagnostics:diagnostic.data.result}:{})}});
 if(trialInputs)statistics.overfitting.archive={status:trialInputs.status,source:trialInputs.source||null,reason:trialInputs.reason||null,
  archiveCount:trialInputs.archiveCount??0,limitations:trialInputs.limitations||[]};
 // DTL: same evaluation function stratified four ways on the identical rows,
 // and the original competition rank fails closed until independently
 // verified. Descriptive metrics are preserved; nothing auto-promotes.
 const stratifiedModule=require('./evolution-stratified-evaluation');
 statistics.stratified=stratifiedModule.stratifiedEvaluation(statisticalRows,
  {asOf,horizon:options.horizon||5,verifications:options.verifications||[]});
 // DTL: multi-horizon x regime matrix over the horizons actually present in
 // the identical rows (original 1/5/20/60 set only); cross-horizon
 // consistency and environment coverage qualify the original competition
 // ranking instead of leaving a single-horizon, single-environment rank
 // readable as a long-term advantage. Thresholds are unchanged.
 const presentHorizons=[...new Set((Array.isArray(statisticalRows)?statisticalRows:[])
  .map(r=>r?.horizon).filter(h=>stratifiedModule.HORIZONS.includes(h)))].sort((a,b)=>a-b);
 statistics.multiHorizonRegime=stratifiedModule.multiHorizonRegimeEvaluation(statisticalRows,
  {asOf,horizons:presentHorizons.length?presentHorizons:[options.horizon||5],
   verifications:options.verifications||[]});
 statistics.competition=stratifiedModule.gateCompetitionRanking(statistics.competition,
  options.verifications||[],asOf,statistics.multiHorizonRegime.crossHorizonConsistency,
  statistics.stratified.conclusions);
 // DTL 消费接线：分层结论有序消费投影恒披露；调用方给出修正通知时
 // 沿纠错补跑链隔离/撤回受影响结论（无原增量重算则 pending，
 // 不消费为已恢复），独立验证回执复验后才进排名。
 statistics.stratifiedConsumption=stratifiedModule.consumeRecoveredConclusions(statistics.stratified.conclusions);
 if(options.correction)statistics.correctionRerun=stratifiedModule.correctionConsumption(
  statistics.stratified.conclusions,options.correction,
  {recompute:options.correctionRecompute||null,verifications:options.verifications||[],asOf});
 const workflow=await require('./evolution-workflow').buildEvolutionWorkflow({archive:visible,events:visibleEvents,asOf,code,ledger,calendar});
 if(preferences)workflow.preferences=preferences;
 const {observations,similarCases}=await import('./shortline/backtest.mjs');
 const point=new Date(asOf+28800000).toISOString().slice(0,16).replace('T',' ');
 const observed=observations(visible,point,{all:true,causal:true});
 const selected=observed.filter(r=>r.code===code).sort((a,b)=>String(b.decisionAt||b.date).localeCompare(String(a.decisionAt||a.date)))[0];
 const similar=selected?similarCases(visible,selected,point):{status:'not-evaluated',reason:'尚无当时已取得证据的历史观察',neighbours:[],success:[],failure:[],neutral:[],missing:[]};
 // A report may await research/model work after selecting a saved result.
 // Do not publish a diagnosis selected under an implementation that has changed.
 require('./evolution-diagnostic-version').assertDiagnosticImplementationFingerprint(implementationFingerprint);
 const sources={archiveRevision:archive.revision??0,visibleBars:visible.bars.length,visibleChecks:visible.checks.length,visibleEvents:visibleEvents.length,
  observedThrough:visible.bars.reduce((d,b)=>b.evidenceGap!==true&&b.date>d?b.date:d,''),selectedCode:code,day:chinaDay(asOf),barEvidence:visible.bars.evidenceDiagnostics,
  implementationFingerprint,modelInputsFingerprint,stage4InputsFingerprint:stage4Inputs.fingerprint,stage4ValidationInputsFingerprint:validationInputs.fingerprint,pythonIdentity:trustedPython.identity,diagnosticRecord:diagnostic?.hash||null};
 const result={schemaVersion:1,mode:'fayo-intelligence-evolution',asOf,code,symbols:[...symbols].map(([code,name])=>({code,name})),
  sources,market,similar,statistics,workflow,...flags};
 result.fingerprint=fingerprint(result);
 result.visibleEvidenceFingerprint=fingerprint({asOf,code,market,similar,statistics,workflow,
  historyFingerprint,nativeInputsFingerprint,modelInputsFingerprint,stage4InputsFingerprint:stage4Inputs.fingerprint,stage4ValidationInputsFingerprint:validationInputs.fingerprint,implementationFingerprint});
 return result;
}
async function readEvolutionReport({root,workspaceRoot,paths={},query={},calendar,latestQuote=null,replica=false,now=Date.now()}={}){
 const {shortlineJob}=await import('../research/shortline/store.mjs');
 const archive=await shortlineJob({root,book:'main',replica});
 if(!archive.ok)return archive;
 const asOf=query.asOf??now,events=store.readEvents(workspaceRoot,{asOf});
 const workflow=require('./evolution-workflow');
 const preferences=workflow.readEvolutionPreferences(workspaceRoot,{asOf});
 const visible=causalArchive(archive.state,asOf);
 const code=query.code||preferences.value?.selectedCode||visible.v6Observation?.code||visible.checks.at(-1)?.code||events.findLast(e=>e.kind==='analysis')?.data.symbol||'';
 let financials=null,financialMissing='尚无原始财报回执';
 if(code&&paths.evidenceRoot&&paths.observationRoot){
  const read=require('./decision-evidence').createDecisionFinancialReader({...paths,ttlMs:0}).read([code],{now:asOf});
  financials=read.byCode[code]||null;financialMissing=read.missingByCode[code]||null;
 }
 let trialInputs;
 try{const statistics=require('./evolution-research-statistics');trialInputs=statistics.readEvolutionTrialInputs({asOf,configFile:paths.factorConfigFile,
  modelDir:paths.factorModelDir,captureDir:paths.factorCaptureDir,signalDays:statistics.researchSignalDays(events,{asOf})});}
 catch{trialInputs={status:'not-evaluated',reason:'原试验档案完整性校验未通过，不能计算过拟合验证',trialReports:[],signalDays:[]};}
 const operating=await require('./evolution-operating-evidence').readEvolutionOperatingEvidence({root,asOf});
 const result=await buildEvolutionReport({archive:{...archive.state,...operating},events,code,asOf,calendar,financials,financialMissing,preferences,latestQuote,
  trialInputs,ledger:paths.manualLedgerRoot?require('./manual-decision-loop').view(paths.manualLedgerRoot,{asOf,workspaceRoot}):{},options:{horizon:query.horizon||5}});
 return {ok:true,result};
}
async function runStoredEvolutionDiagnostics({root,workspaceRoot,query={},input={},calendar,replica=false,now=Date.now()}={}, {beforeCommit}={}){
 if(replica)throw Error('副本不能保存研究诊断');
 const command={symbol:input.symbol??null,asOf:input.asOf??null,horizon:input.horizon??'5'},commandFingerprint=fingerprint(command);
 const previous=store.readEvents(workspaceRoot).find(e=>e.requestId===input.requestId);
 if(previous){
  if(previous.kind!=='diagnostic'||previous.data.protocol!=='evolution-diagnostics-v1'||previous.data.commandFingerprint!==commandFingerprint)throw Error('同请求ID内容冲突');
  if(beforeCommit&&beforeCommit()!==true){const e=Error('编辑授权已撤销');e.code='WORKSPACE_AUTH_REVOKED';throw e;}
  // Preserve the immutable old receipt, but an idempotent retry must not
  // bypass implementation identity or present an obsolete result as current.
  require('./evolution-diagnostic-version').assertDiagnosticImplementationFingerprint(previous.data.implementationFingerprint);
  return {ok:true,result:previous.data.result,recordedAt:previous.recordedAt,recordId:previous.hash,reused:true,...flags};
 }
 const asOf=query.asOf??now,events=store.readEvents(workspaceRoot,{asOf});
 const {shortlineJob}=await import('../research/shortline/store.mjs');
 const stored=await shortlineJob({root,book:'main',replica});
 if(!stored.ok)return stored;
 const archive=modelDiagnosticArchive(stored.state,asOf);
 const prefs=require('./evolution-workflow').readEvolutionPreferences(workspaceRoot,{asOf});
 const visible=causalArchive(stored.state,asOf);
 const code=query.code||prefs.value.selectedCode||visible.v6Observation?.code||visible.checks.at(-1)?.code||events.findLast(e=>e.kind==='analysis')?.data.symbol||'';
 const history=historyFrom(events,code,asOf,calendar),ohlcSeries=volatilityInputs(evidenceBars(visible,events,asOf),code),historyFingerprint=ohlcSeries.length?fingerprint({history,ohlcSeries}):fingerprint(history),horizon=query.horizon||5;
 const implementationFingerprint=require('./evolution-diagnostic-version').diagnosticImplementationFingerprint();
 const statistics=require('./evolution-research-statistics');
 const nativeInputs=statistics.diagnosticInputsFromEvents(events,history,{asOf});
 const nativeInputsFingerprint=fingerprint(nativeInputs);
 const stage4Inputs=stage4DiagnosticInputs(events,code,asOf);
 const validationInputs=validationDiagnosticInputs(stored.state,events,code,asOf);
 const trustedPython=require('./evolution-model-causality').readTrustedPythonConfig();
 const modelInputsFingerprint=await modelDiagnosticIdentity(stored.state,asOf,trustedPython,history);
 const result=await statistics.runEvolutionDiagnostics({history:history?{...history,holdDays:horizon}:null,ohlcSeries,archive,trustedPython,asOf,stage4Inputs,validationInputs,...nativeInputs});
 const verifyImplementation=()=>{require('./evolution-diagnostic-version').assertDiagnosticImplementationFingerprint(implementationFingerprint);return true;};
 // Recheck after async diagnostics and immediately before the original CAS
 // publishes the receipt. Reuse the existing journal guard, not another lock.
 verifyImplementation();
 const event=store.appendEvent(workspaceRoot,'diagnostic',{protocol:'evolution-diagnostics-v1',code,asOf,horizon,commandFingerprint,historyFingerprint,nativeInputsFingerprint,stage4InputsFingerprint:stage4Inputs.fingerprint,stage4ValidationInputsFingerprint:validationInputs.fingerprint,modelInputsFingerprint,implementationFingerprint,result},
  {requestId:input.requestId,now:Date.now(),beforeCommit,beforeCommitLocked:verifyImplementation});
 return {ok:true,result,recordedAt:event.recordedAt,recordId:event.hash,reused:event.reused,...flags};
}
module.exports={buildEvolutionReport,readEvolutionReport,runStoredEvolutionDiagnostics,causalArchive,evidenceBars,historyFrom,causalQuote,modelDiagnosticArchive,modelDiagnosticIdentity,validationDiagnosticInputs};
