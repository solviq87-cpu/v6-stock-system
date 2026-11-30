#!/usr/bin/env node
'use strict';
// Offline only: consumes existing evidence or an explicitly supplied frozen study.
// This CLI never fetches data, trains a model, sends a message or edits an account.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const E=require('../src/strategy/repair-pattern-evaluation');
const {validateHistoricalBars}=require('../src/strategy/feed-quality');
const {auditRetainedHistorySources,readBoundedResearchFile}=require('../src/strategy/repair-history-source-audit');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const close=d=>Date.parse(d+'T23:59:59.999+08:00');
const localDay=t=>Number.isSafeInteger(t)?new Date(t+8*3600000).toISOString().slice(0,10):null;
const repoRoot=path.resolve(__dirname,'../..');
const SOURCES=Object.freeze([
  {file:'docs/validation/fayo-strategy-comparison-20261128/history.json',classification:'public-provider-receipt',receipt:'docs/validation/fayo-strategy-comparison-20261128/source-receipt.json'},
  {file:'docs/validation/fayo-dated-rules-20261127/history.json',classification:'test-history-without-availability-provenance'},
  {file:'V6_WEB/dist/assets/kline-600519.json',classification:'five-row-ui-asset-without-provenance'},
  {file:'V6_BO/public/nova/shortline/sample-kline.csv',classification:'explicit-synthetic-teaching-sample'}
]);
const INVENTORY_MAX_BYTES=30*1024*1024;
function decodeText(bytes) {
  const text=bytes.toString('utf8');
  if(!Buffer.from(text,'utf8').equals(bytes))throw Error('retained-response-encoding');
  return text;
}
function decodeJson(bytes) {
  const value=JSON.parse(decodeText(bytes));
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('retained-response-shape');
  return value;
}
function readJson(file) {
  const bytes=readBoundedResearchFile(file,INVENTORY_MAX_BYTES);
  return {bytes,value:decodeJson(bytes)};
}
function inventoryFailure(error) {
  if(error.code==='ENOENT')return 'inventory-file-missing';
  if(error instanceof SyntaxError)return 'inventory-json-invalid';
  const known=['retained-response-size','retained-response-not-regular-file','retained-response-encoding',
    'retained-response-shape','retained-response-changed-during-read'];
  return known.includes(error.message)?error.message:'inventory-file-invalid';
}
function inventoryFiles(root=repoRoot,{asOf=Date.now()}={}) {
  const files=[];
  for(const item of SOURCES){
    const p=path.join(root,item.file);
    let file;
    try {
      const bytes=readBoundedResearchFile(p,INVENTORY_MAX_BYTES);
      file={...item,present:true,byteLength:bytes.length,sha256:sha(bytes)};
      if(p.endsWith('.csv')){
        const text=decodeText(bytes),lines=text.trim().split(/\r?\n/);file.rows=lines.length-1;
        file.explicitTeachingMarker=text.includes('合成教学样本');file.effectEligible=false;files.push(file);continue;
      }
      const data=decodeJson(bytes);
      if((data.stocks!==undefined&&!Array.isArray(data.stocks))||
        (data.rows!==undefined&&!Array.isArray(data.rows))||
        (!Array.isArray(data.stocks)&&!Array.isArray(data.rows)))throw Error('retained-response-shape');
      file.source=data.source??null;file.priceBasis=data.priceBasis??null;
      file.retrievedAt=data.retrievedAt??null;file.originalRawHash=data.rawHash??null;
      if(item.receipt){
        const receiptPath=path.join(root,item.receipt);
        let receipt;
        try{receipt=readJson(receiptPath);}
        catch(error){if(error.code!=='ENOENT')throw error;file.receiptStatus='missing';}
        if(receipt){
          const raw=receipt.value.raw;
          file.receiptSha256=sha(receipt.bytes);
          // Existing archive layouts are inspected explicitly; absence remains unknown.
          const payload=raw?.base64??receipt.value.bodyBase64??receipt.value.rawResponse?.base64??
            (receipt.value.rawEvidence?.encoding==='base64'?receipt.value.rawEvidence.data:null);
          file.rawBytesVerified=typeof payload==='string' && sha(Buffer.from(payload,'base64'))===data.rawHash;
        }
      }
      file.stocks=(data.stocks||[]).map(stock=>{
        const bars=Array.isArray(stock.bars)?stock.bars:[],known=bars.map(b=>b.knownAt??b.availableAt),
          availableDates=[...new Set(known.map(localDay).filter(Boolean))].sort();
        const coverage={};
        for(const k of ['open','high','low','close','volume','amount','knownAt','statusKnownAt','tradable','suspended','corporateAction','corporateActionKnownAt','limitKnownAt','limitUpPrice','limitDownPrice'])
          coverage[k]=bars.filter(b=>b[k]!==undefined&&b[k]!==null).length;
        let pointInTimeSixtyBarWindows=0;
        for(let i=59;i<bars.length;i++)if(bars.slice(i-59,i+1).every(b=>Number.isSafeInteger(b.knownAt)&&b.knownAt<=close(bars[i].date)))pointInTimeSixtyBarWindows++;
        return {code:stock.symbol??stock.code??null,source:stock.source??data.source??null,priceBasis:stock.priceBasis??data.priceBasis??null,
          bars:bars.length,firstDate:bars[0]?.date??null,lastDate:bars.at(-1)?.date??null,
          fields:[...new Set(bars.flatMap(b=>Object.keys(b)))].sort(),fieldCoverage:coverage,ohlcvUsable:validateHistoricalBars(bars,{requireDates:true}).usable,
          knownAtDistinct:new Set(known.filter(Number.isSafeInteger)).size,availableDates,
          barsKnownOnOriginalDay:bars.filter(b=>Number.isSafeInteger(b.knownAt)&&localDay(b.knownAt)===b.date).length,
          pointInTimeSixtyBarWindows,
          futureSessionsAfterFirstActualAvailability:bars.filter(b=>availableDates[0]&&b.date>availableDates[0]).length,
          effectEligible:false};
      });
      if(Array.isArray(data.rows))file.rows=data.rows.length;
      file.effectEligible=false;files.push(file);
    }catch(error){
      // A malformed fixture/receipt must not prevent auditing the other source.
      // Do not publish partial fields from a failed inventory entry.
      files.push({...item,present:file?.present===true||error.code!=='ENOENT',
        status:error.code==='ENOENT'?'missing':'rejected',reason:inventoryFailure(error),effectEligible:false});
    }
  }
  const sourceAudit=auditRetainedHistorySources(root,{asOf});
  return {schemaVersion:1,version:E.VERSION,asOf,scope:'original repository evidence sources plus retained public cross-source audit; no private runtime data read',
    files,sourceAudit,actualPublicStocks:sourceAudit.actualPublicStocks,
    actualPublicBars:sourceAudit.uniqueStockDates,actualPublicProviderRows:sourceAudit.providerRows,
    frozenWholeUniverseScans:0,marketBenchmarkSeries:0,sectorBenchmarkSeries:0,
    originalStrategyFrozenDecisions:0,matureRepairSignalOutcomes:0,effectStatus:'unverified',
    gaps:['真实归档为单票回补日线；原收件时间不等于过去各日已知时间',
      '没有本版规则事先冻结的完整扫描股票池和逐日信号，不能倒选大涨样本',
      '历史成交额、证券状态、公司行为与涨跌停原始时点证据不足',
      '同日期市场/板块序列、原策略冻结选择与可靠分市场环境证据缺失',
      '新版本未积累独立成熟前向观察；真实效果尚未验证']};
}
function inventoryEvaluation(inventory) {
  return {schemaVersion:1,version:E.VERSION,asOf:inventory.asOf,evidence:'existing-public-archive-inventory',
    status:'unverified',effectVerified:false,forwardObservationComplete:false,autoPromotion:false,
    actualPublicStocks:inventory.actualPublicStocks,actualPublicBars:inventory.actualPublicBars,
    actualPublicProviderRows:inventory.actualPublicProviderRows,sourceAudit:inventory.sourceAudit,
    eligibleFrozenScans:0,matureOutcomes:0,independentTestSamples:0,
    fakeSignalRate:null,missRate:null,netReturnPct:null,maximumDrawdownPct:null,signalLeadSessions:null,confirmationDelaySessions:null,
    comparison:{market:'missing-matched-series',sector:'missing-matched-series',original:'missing-frozen-decisions',simpleTrend:'descriptive-features-only'},
    cohorts:{ordinary:{verifiedSamples:0},extreme:{verifiedSamples:0,isolated:true}},
    pairedAblation:{status:'unverified',baseline:'original frozen rules without added volume/profile feature group',
      augmented:'same frozen rules with declared volume/profile feature group',pairedSamples:0,deltaNetReturnPct:null,
      deltaFalseSignals:null,deltaMissedSelections:null,deltaDrawdownPct:null,deltaConfirmationDelaySessions:null,winnerSelected:false},
    volumeProfile:{historicalPriceVolumeLevelsAvailable:false,reliableHistoricalFloatSharesAvailable:false,
      trueHoldingCostAvailable:false,approximationStatus:'daily close/range allocation available only as explicitly labeled approximation'},
    costAssumptions:E.DEFAULT_COSTS,resultCriteria:E.DEFAULT_CRITERIA,horizons:[5,10],
    assumptionsStatus:'proposed-frozen-defaults; not a claim of historical preregistration or broker-specific actual fees',
    exclusions:inventory.gaps,
    engineeringStatus:'see independent test receipts; synthetic tests are not effect observations',
    nextRequiredEvidence:['先按冻结规则记录全部扫描标的及原始可得时点','保存同日市场/板块/原策略对照与不可成交原因',
      '等预注册期限成熟后用本CLI离线评价，保留全部版本和失败结果','最终时间外与前向证据由原发布流程独立复核']};
}
function archiveVolumeReplay(root,inventory){
  const entry=inventory.files.find(f=>f.classification==='public-provider-receipt');
  const audited=inventory.sourceAudit?.verifiedSources?.find(source=>source.source==='sina'&&
    source.rawHash===entry?.originalRawHash&&source.paths[0]===entry?.file&&source.paths[1]===entry?.receipt&&
    source.fileHashes[0]===entry?.sha256&&source.fileHashes[1]===entry?.receiptSha256);
  if(!entry?.present||!entry.rawBytesVerified||!audited)
    return {status:'unavailable',reason:'verified-source-bytes-not-present',effectVerified:false};
  // Both exact files were audited. Never replay a changed history or receipt
  // after inventory creation, even when the replacement has valid JSON/units.
  let historySnapshot,receiptSnapshot;
  try {
    historySnapshot=readJson(path.join(root,entry.file));
    receiptSnapshot=readJson(path.join(root,entry.receipt));
  } catch {
    return {status:'unavailable',reason:'retained-source-changed-after-audit',effectVerified:false};
  }
  if(sha(historySnapshot.bytes)!==audited.fileHashes[0]||sha(receiptSnapshot.bytes)!==audited.fileHashes[1])
    return {status:'unavailable',reason:'retained-source-changed-after-audit',effectVerified:false};
  const data=historySnapshot.value,receipt=receiptSnapshot.value,
    stock=data.stocks[0],bars=stock?.bars??[];
  if(bars.length<20||receipt.units?.volume!=='shares')return {status:'unavailable',reason:'source-history-or-volume-unit-missing',effectVerified:false};
  const P=require('../src/strategy/volume-profile-research'),selected=bars.slice(-20),
    profile=P.buildVolumeProfile({rows:selected,tradeDates:bars.map(b=>b.date),source:stock.source??data.source,
      asOf:inventory.asOf,priceBasis:stock.priceBasis??data.priceBasis,volumeUnit:'shares',
      binEdges:[8,8.5,9,9.5,10,10.5,11,11.5,12],window:{startDate:selected[0].date,endDate:selected.at(-1).date},
      allocation:'close-allocation',estimateHoldings:true});
  return {schemaVersion:1,status:profile.status,evidence:'actual-existing-public-provider-bytes; current descriptive replay',
    symbol:stock.symbol,sourceHistoryPath:entry.file,sourceHistorySha256:entry.sha256,originalRawHash:entry.originalRawHash,
    originalRetrievalAt:data.retrievedAt,calendarBasis:'source-declared provided session dates; completeness not independently certified',
    fixedBinsRegisteredBeforeHistoricalOutcomes:false,
    currentPriceAvailable:false,effectVerified:false,forwardObservationComplete:false,
    profile,summary:P.summarizeVolumeProfile(profile),
    limitation:'历史成交量全部归收盘箱，仅展示现有数据可计算的近似；没有逐价成交、真实持仓或当时股本证据，B必须不可用。该回放不是选股效果或历史预注册试验。'};
}
function writeJson(file,value) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const temp=file+'.tmp-'+process.pid;
  fs.writeFileSync(temp,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  try{fs.renameSync(temp,file);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
}
function main(args=process.argv.slice(2)) {
  const options={};
  for(let i=0;i<args.length;i++){
    if(args[i]==='--inventory')options.inventory=true;
    else if(['--input','--output','--root'].includes(args[i])){
      if(!args[i+1]||args[i+1].startsWith('--'))throw Error(args[i]+'缺少参数');
      options[args[i].slice(2)]=args[++i];
    }else if(args[i]==='--help'){
      process.stdout.write('Offline repair-pattern research\n  --inventory [--root REPOSITORY] [--output DIRECTORY]\n  --input FROZEN_STUDY.json [--output REPORT.json]\n');return;
    }else throw Error('未知参数：'+args[i]);
  }
  if(options.input && (options.inventory||options.root))throw Error('--input 与 --inventory/--root 不能同时使用');
  if(options.input){
    const {value}=readJson(path.resolve(options.input)),report=E.evaluateRepairStudy(value);
    if(options.output)writeJson(path.resolve(options.output),report);
    process.stdout.write(JSON.stringify({status:report.status,scans:report.scans,rows:report.rows.length,effectVerified:report.effectVerified,reportFingerprint:report.fingerprint})+'\n');return;
  }
  const root=options.root?path.resolve(options.root):repoRoot,inventory=inventoryFiles(root),evaluation=inventoryEvaluation(inventory),
    volumeReplay=archiveVolumeReplay(root,inventory);
  if(options.output){
    const out=path.resolve(options.output);writeJson(path.join(out,'DATA_INVENTORY.json'),inventory);writeJson(path.join(out,'EVALUATION.json'),evaluation);
    writeJson(path.join(out,'VOLUME_PROFILE_REPLAY.json'),volumeReplay);
  }
  process.stdout.write(JSON.stringify({status:evaluation.status,actualPublicStocks:inventory.actualPublicStocks,
    actualPublicBars:inventory.actualPublicBars,matureRepairOutcomes:0,effectVerified:false,missingEvidence:inventory.gaps})+'\n');
}
if(require.main===module){try{main();}catch(error){process.stderr.write(error.message+'\n');process.exitCode=1;}}
module.exports={inventoryFiles,inventoryEvaluation,archiveVolumeReplay,main};
