'use strict';
// DTL-only admission wrapper. No rule table, data repair, scheduler or transport.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const core=path.resolve(__dirname,'../../../../src/core');
const {validateDataset,assertAdmissibleHistoricalEvidence,runValidatedBacktest}=require(path.join(core,'historical-validation'));
const {assertUnadjustedExecutionPriceBasis}=require(path.join(core,'historical-execution-price-basis'));
const {rateBpFor,exactLimitPrices,priceToTickCents}=require(path.join(core,'a-share-price-limit'));
const {aShareCalendarDate,isAShareCalendarDate}=require(path.join(core,'a-share-calendar'));
const {isLearningTestSample}=require(path.join(core,'sample-quality'));
const {marketEvidenceAdverse}=require(path.join(core,'market-evidence-quality'));
const {readBoundedJsonEvidence}=require(path.join(core,'bounded-evidence-json'));
const {digest,privateRoot}=require(path.join(core,'research-workspace-store'));
const {writeNew,safeNew}=require('../../../../scripts/factor-shadow-evolution');
const MAX_BYTES=8*1024*1024,MAX_TOTAL_BARS=10000;
const flags={researchOnly:true,verifiedExternal:false,pointInTimeCertified:false,
 historicalDecisionCertified:false,executionCertified:false,releaseEligible:false,
 canTrade:false,canNotify:false,canTrain:false,productionWeightsChanged:false};
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex');
function reject(code){const e=new Error(code);e.code=code;throw e;}
function gate(code,action){try{return action();}catch(e){if(e.code?.startsWith('DATED_'))throw e;reject(code);}}
const own=(r,k)=>r&&Object.hasOwn(r,k);
const atOpen=b=>Date.parse(b.date+'T09:30:00+08:00');
const visible=(n,cut)=>Number.isSafeInteger(n)&&n>0&&n<=cut;
function frozen(value){if(value&&typeof value==='object'){for(const v of Object.values(value))frozen(v);Object.freeze(value);}return value;}
function budget(history){
 if(!history||!Array.isArray(history.stocks)||history.stocks.length<1||history.stocks.length>500)reject('DATED_DATASET_REQUIRED');
 if(history.stocks.some(s=>!s||!Array.isArray(s.bars)))reject('DATED_DATASET_REQUIRED');
 const total=history.stocks.reduce((n,s)=>n+(Array.isArray(s?.bars)?s.bars.length:0),0);
 if(total<1||total>MAX_TOTAL_BARS)reject('DATED_RESEARCH_BUDGET');
}
function* evidenceRows(history){
 yield history;
 for(const stock of history.stocks){yield stock;for(const bar of stock.bars||[]){yield bar;if(bar?.corporateAction)yield bar.corporateAction;}}
 for(const row of Array.isArray(history.universeHistory)?history.universeHistory:[]){yield row;if(row?.securityMaster)yield row.securityMaster;}
 for(const row of Array.isArray(history.feeSchedules)?history.feeSchedules:[])yield row;
 for(const row of Array.isArray(history.settlements)?history.settlements:[])yield row;
}
// Actual-now bounds and per-dependency availability are separate from the
// mathematical rule diagnostic. Never compare today's full OHLC receipt to
// that same day's opening time; only its later use as the prior bar is fenced.
function inspectPriceAvailability(history,{now=Date.now()}={}){
 budget(history);
 if(!Number.isSafeInteger(now)||now<=0||!isAShareCalendarDate(history.asOf))reject('DATED_ACTUAL_CLOCK_REQUIRED');
 if(history.asOf>aShareCalendarDate(now))reject('DATED_FUTURE_ASOF');
 let edges=0;
 for(const stock of history.stocks)for(const [i,bar] of stock.bars.entries()){
  if(!bar||!isAShareCalendarDate(bar.date)||bar.date>history.asOf)reject('DATED_PRICE_DATE_INVALID');
  if(!Number.isSafeInteger(bar.knownAt)||bar.knownAt<Date.parse(bar.date+'T15:00:00+08:00'))reject('DATED_ORIGINAL_PRICE_RECEIPT_REQUIRED');
  if(bar.knownAt>now)reject('DATED_FUTURE_PRICE_RECEIPT');
  if(i){
   if(stock.bars[i-1].date>=bar.date)reject('DATED_PRICE_DATE_INVALID');
   if(stock.bars[i-1].knownAt>atOpen(bar))reject('DATED_PRIOR_BAR_LATE_AT_OPEN');
   edges++;
  }
 }
 return {status:'prior-bar-availability-consistent',admissionChecked:false,checkedDecisionEdges:edges,
  actualNow:now,meaning:'prior OHLCV receipt must precede the following provided session open; current full close is not required before its own open',...flags};
}

// Pure consistency diagnostic, not admission. Explicit synthetic/test markers
// stay present and this function never calls a backtest or certifies their PIT.
function inspectDeclaredRules(history){
 if(!history||history.requirePointInTime!==true)reject('DATED_EXPLICIT_PIT_REQUIRED');
 budget(history);
 const inputHash=gate('DATED_FINITE_JSON_REQUIRED',()=>digest(history));
 const dataset=gate('DATED_ORIGINAL_DATASET_GATE',()=>validateDataset(history));
 gate('DATED_ORIGINAL_BASIS_GATE',()=>assertUnadjustedExecutionPriceBasis(history));
 if(dataset.historicalCoverage?.complete!==true)reject('DATED_PIT_COVERAGE_REQUIRED');
 const regimes=new Set();let checked=0;
 for(const stock of history.stocks){
  const code=stock.symbol??stock.code;
  for(const [i,bar] of stock.bars.entries()){
   if(!['isST','suspended','tradable'].every(k=>own(bar,k)&&typeof bar[k]==='boolean'))reject('DATED_EXPLICIT_STATUS_REQUIRED');
   if(bar.priceBasis!=='unadjusted')reject('DATED_DAILY_EXECUTION_BASIS_REQUIRED');
   const open=atOpen(bar),close=Date.parse(bar.date+'T15:00:00+08:00');
   if(!['statusKnownAt','limitKnownAt','corporateActionKnownAt'].every(k=>visible(bar[k],open)))reject('DATED_OPEN_KNOWLEDGE_REQUIRED');
   // This is the actual upstream OHLC receipt, not an opening decision clock.
   if(!Number.isSafeInteger(bar.knownAt)||bar.knownAt<close)reject('DATED_ORIGINAL_PRICE_RECEIPT_REQUIRED');
   if(bar.noPriceLimit===true||bar.ipoNoLimit===true||bar.noLimit===true)reject('DATED_UNLIMITED_SESSION_UNSUPPORTED');
   if(bar.noPriceLimit!==false||bar.ipoNoLimit!==false||own(bar,'noLimit')&&bar.noLimit!==false)reject('DATED_LIMIT_STATE_UNKNOWN');
   if(!(bar.corporateAction===false||bar.corporateAction?.type==='cash-and-shares'))reject('DATED_CA_STATE_UNKNOWN');
   if(bar.corporateAction&&Date.parse(bar.corporateAction.publishedAt)>bar.corporateActionKnownAt)reject('DATED_CA_KNOWLEDGE_CONFLICT');
   const rate=rateBpFor({code,st:bar.isST,asOf:bar.date});
   if(rate.status!=='ok')reject('DATED_BASELINE_RULE_UNAVAILABLE');
   const board=rate.board.endsWith('-main')?'main':rate.board;
   if(stock.market!==board)reject('DATED_BOARD_IDENTITY_CONFLICT');
   if(!own(bar,'limitPct')||!Number.isFinite(bar.limitPct)||bar.limitPct*100!==rate.rateBp)reject('DATED_RATE_CONFLICT');
   const reference=priceToTickCents(bar.limitReferencePrice);
   if(reference===null)reject('DATED_EXPLICIT_REFERENCE_REQUIRED');
   // Match the reference the original engine actually consumes. The first
   // warmup row has no prior; its explicit reference is checked but not filled.
   const engineReference=bar.corporateAction?.referenceClose??(i?stock.bars[i-1].close:bar.limitReferencePrice);
   if(priceToTickCents(engineReference)!==reference)reject('DATED_ENGINE_REFERENCE_CONFLICT');
   if(own(bar,'preClose')&&priceToTickCents(bar.preClose)!==reference)reject('DATED_REFERENCE_ALIAS_CONFLICT');
   const limit=exactLimitPrices({code,st:bar.isST,asOf:bar.date,preClose:bar.limitReferencePrice});
   if(limit.status!=='ok'||limit.noLimit||limit.rateBp!==rate.rateBp)reject('DATED_EXACT_LIMIT_UNAVAILABLE');
   if(priceToTickCents(bar.limitUpPrice)!==limit.limitUpCents)reject('DATED_DECLARED_UPPER_CONFLICT');
   // Do not add boundaries: an existing override must match the dated helper.
   for(const [key,cents] of [['upperLimit',limit.limitUpCents],['lowerLimit',limit.limitDownCents]])
    if(own(bar,key)&&priceToTickCents(bar[key])!==cents)reject('DATED_ENGINE_BOUNDARY_CONFLICT');
   if(limit.evidenceStatus!=='baseline-table-pending-2026-audit')reject('DATED_RULE_EVIDENCE_STATUS_CHANGED');
   regimes.add(limit.regime);checked++;
  }
 }
 if(digest(history)!==inputHash)reject('DATED_INPUT_CHANGED');
 return {status:'declared-rule-consistent',admissionChecked:false,backtestInvoked:false,
  inputHash,checkedBars:checked,checkedSymbols:history.stocks.length,regimes:[...regimes].sort(),
  ruleEvidenceStatus:'baseline-table-pending-2026-audit',coverageScope:'provided-symbols-and-dates-only',...flags};
}
function preflight(history){
 budget(history);
 gate('DATED_ORIGINAL_NEGATIVE_EVIDENCE_GATE',()=>assertAdmissibleHistoricalEvidence(history));
 // Reuse the existing purpose classifier as well: source='fixture' must not
 // bypass the negative gate merely because no boolean fixture alias exists.
 for(const row of evidenceRows(history)){
  if(marketEvidenceAdverse(row,{historical:true}))reject('DATED_ORIGINAL_NEGATIVE_EVIDENCE_GATE');
  if(isLearningTestSample(row))reject('DATED_TEST_PURPOSE_NOT_ADMITTED');
 }
 const availability=inspectPriceAvailability(history);
 return {...inspectDeclaredRules(history),priceAvailability:availability,status:'ready-for-original-backtest',admissionChecked:true};
}
function runDatedExecution(history){
 let copy,audit;let backtestInvoked=false;
 try{
  budget(history);
  copy=gate('DATED_FINITE_JSON_REQUIRED',()=>{digest(history);return frozen(structuredClone(history));});
  audit=preflight(copy);
  backtestInvoked=true;
  const result=gate('DATED_ORIGINAL_BACKTEST_GATE',()=>runValidatedBacktest(copy));
  if(result.releaseEligible!==false||digest(copy)!==audit.inputHash)reject('DATED_ENGINE_CONTRACT_CHANGED');
  return {schemaVersion:1,status:'replayed',stage:'backtest',backtestInvoked,preflight:audit,backtest:result,...flags};
 }catch(e){return {schemaVersion:1,status:backtestInvoked?'rejected':'needs-data',stage:backtestInvoked?'backtest':'preflight',
  code:typeof e.code==='string'&&e.code.startsWith('DATED_')?e.code:'DATED_LOCAL_FAILURE',backtestInvoked,...flags};}
}
function runFile(inputFile,reportFile){
 if(!path.isAbsolute(inputFile)||!path.isAbsolute(reportFile)||path.extname(reportFile)!=='.json')reject('DATED_LOCAL_ABSOLUTE_JSON_REQUIRED');
 const repo=path.resolve(__dirname,'../../../../..'),target=safeNew(reportFile);
 if(target.split(path.sep).some(p=>['public','www','htdocs'].includes(p.toLowerCase())))reject('DATED_PRIVATE_OUTPUT_REQUIRED');
 if(target===repo||target.startsWith(repo+path.sep)||target===path.resolve(inputFile))reject('DATED_OUTPUT_OVERLAP');
 if(!fs.existsSync(path.dirname(target)))reject('DATED_EXISTING_PRIVATE_DIRECTORY_REQUIRED');
 privateRoot(path.dirname(target));
 try{fs.lstatSync(target);reject('DATED_REPORT_ALREADY_EXISTS');}catch(e){if(e.code!=='ENOENT')throw e;}
 const policy={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:MAX_BYTES};
 const input=readBoundedJsonEvidence(inputFile,policy),report=runDatedExecution(input.data);
 const after=readBoundedJsonEvidence(inputFile,policy);
 if(!input.raw.equals(after.raw))reject('DATED_SOURCE_FILE_CHANGED');
 const envelope={...report,inputSha256:sha(input.raw),consumerSha256:sha(fs.readFileSync(__filename)),
  recordedAt:Date.now(),clockMeaning:'actual report write time; never a historical decision or upstream receipt clock'};
 if(Buffer.byteLength(JSON.stringify(envelope))>MAX_BYTES)reject('DATED_REPORT_BUDGET');
 writeNew(target,envelope); // Original atomic hard-link O_EXCL writer; no overwrite.
 return {status:report.status,code:report.code??null,backtestInvoked:report.backtestInvoked,releaseEligible:false};
}
if(require.main===module){
 try{
  if(process.argv.length!==5||process.argv[2]!=='--once')reject('DATED_EXPLICIT_ONCE_REQUIRED');
  const result=runFile(process.argv[3],process.argv[4]);console.log(JSON.stringify(result));
  process.exitCode=result.status==='replayed'?0:2;
 }catch(e){console.error(typeof e.code==='string'&&e.code.startsWith('DATED_')?e.code:'DATED_LOCAL_FAILURE');process.exitCode=1;}
}
module.exports={inspectDeclaredRules,inspectPriceAvailability,preflight,runDatedExecution,runFile,MAX_BYTES,MAX_TOTAL_BARS};
