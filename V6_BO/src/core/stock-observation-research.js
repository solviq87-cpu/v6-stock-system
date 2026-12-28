'use strict';
// Public observations flow into isolated research archives, never the quote or order cache.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {fetchPublicStockHistory}=require('./public-stock-history');
const {fetchPublicContext}=require('./public-market-context');
const {retainStockObservation,readObservedStock,observationLimits}=require('./stock-observation-store');
const {analyzeStockHistory,appendSnapshot,readStockMemory}=require('./stock-intelligence-memory');
const {studyPatternOutcomes}=require('../strategy/pattern-outcome-study');
const {detectPatterns}=require('../strategy/a-share-patterns');
const {publicContextView}=require('./linked-market-intelligence');
const {readResearchCalendar}=require('./research-calendar-source');
const {fetchPublicStockStatusEvidence}=require('./public-stock-status-evidence');
const {freezeResearchEvidenceBundle,readResearchEvidenceBundle}=require('./research-evidence-bundle');
const {advancePriceEventResearch,readPriceEventResearch}=require('./price-event-research-agent');
const {scheduleStockResearchFollowup}=require('./stock-research-followups');
const {buildDecisionReview}=require('./research-decision-review');
const {workspacePriceReceipt}=require('./research-workspace-decision');
function researchPaths(options){
 const base=path.dirname(options.observationRoot);
 return {evidenceRoot:options.evidenceRoot||path.join(base,'stock-research-evidence'),
  priceEventRoot:options.priceEventRoot||path.join(base,'stock-price-event-research'),
  followupRoot:options.followupRoot||path.join(base,'stock-research-followups'),
  watchRoot:options.watchRoot||path.join(base,'stock-research-watchlist'),
  publicSectorRoot:options.publicSectorRoot||path.join(base,'public-sector-research')};
}
function sourceReferences(root,evidence=[],assertCurrent){
 return evidence.map(e=>({...archiveRawEvidence(root,e,assertCurrent),source:e.source||'unknown',url:e.url||null,receivedAt:e.receivedAt}));
}
async function currentPublicSectors(root,{now=Date.now,assertCurrent}={}){
 const {readPublicSectorResearch,capturePublicSectorResearch}=require('./public-sector-research');
 const prior=readPublicSectorResearch(root,{now});
 const selection=Array.isArray(prior.selection)?prior.selection:prior.selection?.boards;
 // A user chooses the fixed board universe; a stock capture never selects winners.
 if(!selection?.length)return prior;
 const last=prior.current?.retrievedAt??prior.current?.observedAt??prior.retrievedAt;
 return Number.isSafeInteger(last)&&now()-last<15*60000?prior:capturePublicSectorResearch(root,{}, {now,assertCurrent});
}

const flags={researchOnly:true,canTrade:false,canNotify:false,verifiedLive:false,productionWeightsChanged:false,autoPromotion:false};
const symbolOK=s=>typeof s==='string'&&/^(?:(?:600|601|603|605|688|000|001|002|003|300|301)\d{3}|302132|(?:43|83|87|88|92)\d{4})$/.test(s);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function privateDirectory(dir){
 if(typeof dir!=='string'||!path.isAbsolute(dir)||dir.includes('\0'))throw Error('需要私有绝对存储路径');
 const full=path.resolve(dir);if(full===path.parse(full).root||full.split(path.sep).some(p=>p.toLowerCase()==='public'))throw Error('禁止公开存储');
 let part=path.parse(full).root;for(const p of full.slice(part.length).split(path.sep).filter(Boolean)){
  part=path.join(part,p);try{if(fs.lstatSync(part).isSymbolicLink())throw Error('禁止符号链接存储');}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 fs.mkdirSync(full,{recursive:true,mode:0o700});if(fs.statSync(full).mode&0o077)throw Error('需要私有0700目录');return full;
}
function archiveRawEvidence(root,evidence,assertCurrent){
 if(!evidence||evidence.encoding!=='base64'||typeof evidence.data!=='string'||evidence.data.length>3*1024*1024||!/^[a-f0-9]{64}$/.test(evidence.sha256||''))throw Error('缺少有界原始响应证据');
 const raw=Buffer.from(evidence.data,'base64');
 if(raw.length>2*1024*1024||raw.length!==evidence.byteLength||hash(raw)!==evidence.sha256)throw Error('原始响应哈希或大小不一致');
 const dir=privateDirectory(path.join(privateDirectory(root),'source-responses')),file=path.join(dir,evidence.sha256+'.json');
 const verify=()=>{const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));try{const st=fs.fstatSync(fd);if(!st.isFile()||st.mode&0o077||st.size!==raw.length||!fs.readFileSync(fd).equals(raw))throw Error('已有原始响应证据不一致');}finally{fs.closeSync(fd);}};
 if(fs.existsSync(file)){verify();return {sha256:evidence.sha256,byteLength:raw.length,reused:true};}
 const files=fs.readdirSync(dir).filter(n=>!/^\.[a-f0-9]{64}\.[a-f0-9]{16}\.tmp$/.test(n));let bytes=0;
 if(files.length>=2000||files.some(n=>! /^[a-f0-9]{64}\.json$/.test(n)))throw Error('原始响应档案达到上限或目录损坏');
 for(const name of files){const st=fs.lstatSync(path.join(dir,name));if(!st.isFile()||st.isSymbolicLink())throw Error('原始响应文件类型无效');bytes+=st.size;}
 if(bytes+raw.length>128*1024*1024)throw Error('原始响应档案超过128MiB，需要人工归档');
 const temp=path.join(dir,'.'+evidence.sha256+'.'+crypto.randomBytes(8).toString('hex')+'.tmp');let fd;
 try{fd=fs.openSync(temp,'wx',0o600);fs.writeFileSync(fd,raw);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  try{assertCurrent?.();fs.linkSync(temp,file);}catch(e){if(e.code!=='EEXIST')throw e;verify();}
  const d=fs.openSync(dir,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}
 }finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(temp);}catch{}}
 return {sha256:evidence.sha256,byteLength:raw.length,reused:false};
}
function historySummary(history){
 return Object.fromEntries(['status','source','provider','priceBasis','retrievedAt','sourceTimestamp','rawHash','units','errors','attempts','metadataAvailability','finality','completeness'].map(k=>[k,history[k]??null]));
}
function priceFormation(stock,asOf){
 const bars=stock.bars.filter(b=>b.knownAt<=asOf&&Date.parse(b.date+'T15:10:00+08:00')<=asOf);
 return {status:'price-only-unverified',date:bars.at(-1)?.date||null,availableAt:bars.length?Math.max(...bars.map(b=>b.knownAt)):null,
  historicalEligible:false,calendarContinuityVerified:false,patterns:detectPatterns({...stock,bars}),...flags};
}
const {dailyMemberMatch}=require('./market-sector-stock-linkage');
const {stockFundSessions}=require('./market-evidence-quality');
function observedLinkage(result){
 const date=result.history.tradeDate,market=result.marketContext,sector=result.evidenceBundle?.sectorContext;
 const current=sector?.current,boards=Array.isArray(current?.boards)?current.boards:[];
 const memberBoards=boards.filter(b=>b.membershipComplete&&Array.isArray(b.members)&&b.members.includes(result.stock.symbol));
 const sameDate=market?.tradeDate===date;
 const [flow]=stockFundSessions(market,result.stock.symbol,[date],result.asOf);
 const index=sameDate?market?.indices?.records?.find(r=>r.tradeDate===date):null;
 return {status:'descriptive-unverified',tradeDate:date,marketTradeDate:market?.tradeDate||null,
  sameMarketTradeDate:sameDate,indices:index||null,stockMainNetInflow:typeof flow?.mainNetInflow==='number'?flow.mainNetInflow:null,
  sentiment:sameDate?market?.sentiment:null,
  memberBoards:memberBoards.map(b=>({category:b.category,code:b.code,name:b.name,quoteDate:b.quoteDate,quoteAt:b.quoteAt,
   membersObservedAt:b.membersObservedAt,sameQuoteDate:b.quoteDate===date,changePct:dailyMemberMatch(current,b,date,result.asOf)?b.changePct:null,
   mainNetInflow:dailyMemberMatch(current,b,date,result.asOf)?b.mainNetInflow:null,membershipScope:'current-observation-only'})),
  patternIds:result.currentFormation?.patterns?.matched?.map(p=>p.id)||[],
  limitation:'同日共现与当前成员归属用于解释；不证明指数导致个股涨跌，不作为过去样本特征或策略权重',...flags};
}
function sectorCaptureResearch({captureRoot,calendarFile,asOf,sectorIds,directoryOnly=false}={}){
 if(!captureRoot)return {status:'unconfigured',reason:'尚未配置同时冻结的板块成员和行情档案',...flags};
 try{
  const input=require('./sector-relations-capture-bridge').readSectorRelationsCaptureInput({captureRoot,
   calendarFile:calendarFile||path.resolve(__dirname,'../../config/research-calendar-2026.json'),asOf,sectorIds,directoryOnly});
  if(directoryOnly)return {...input,...flags};
  const report=require('../strategy/sector-relations').analyzeSectorRelations({asOf,tradeDates:input.tradeDates,history:input.sectorHistory,current:input.sectorCurrent});
  return {status:input.status,report,provenance:input.provenance,limitations:input.limitations,...flags};
 }catch{return {status:'unavailable',reason:'冻结板块档案、日历或明确成员选择未通过校验',...flags};}
}
function buildObservationResearch({stock,history,observation,asOf,context=null,marketContext=null,evidenceBundle=null,saveMemory=false,research36Config={}},{memoryRoot,calendarFile,readCalendar=readResearchCalendar,sectorCaptureRoot,sectorIds,assertCurrent}={}){
 const cal=readCalendar({asOf,symbol:stock.symbol,calendarFile}),blockers=[];
 const result={schemaVersion:1,status:'captured',asOf,stock,history:{...history,tradeDate:stock.bars.at(-1)?.date||null},observation,
  calendar:{status:cal.status,source:cal.metadata?.source||null,from:cal.metadata?.from||null,to:cal.metadata?.to||null,
   nextTradeDate:cal.tradeDates?.find(d=>d>stock.bars.at(-1)?.date)||null,nextSessionAfterAsOfDate:cal.nextTradeDate||null,
   metadata:cal.metadata||null,reason:cal.reason||null},analysis:null,patternStudy:null,currentFormation:priceFormation(stock,asOf),
  marketContext:marketContext||publicContextView(context,asOf),evidenceBundle,sectorRelations:null,memory:{status:'not-requested'},...flags,
  limitations:['原始响应接收时间不是供应商历史发布时间；初次下载的旧K线不会变成过去已知的样本',
   '当前价格形态与严格历史概率分开；状态、公司行为和涨停价证据缺失不会补造',
   '重复同版数据复用原档案，来源或价格口径不同的记录独立留存']};
 if(cal.status!=='available')blockers.push(cal.reason||'缺少明确交易日历');
 else{
  const dates=new Set(cal.tradeDates),from=cal.calendar.from,to=cal.calendar.to;
  const contradictory=stock.bars.some(b=>b.date>=from&&b.date<=to&&!dates.has(b.date));
  if(contradictory)blockers.push('供应商K线日期与明确交易日历冲突');
  else{
   const bars=stock.bars.filter(b=>dates.has(b.date)),study={...stock,bars};
   result.coverage={providedBars:stock.bars.length,calendarMatchedBars:bars.length,excludedOutsideCalendar:stock.bars.length-bars.length};
   try{
    result.analysis=analyzeStockHistory(study,{asOf,tradeDates:cal.tradeDates});
    result.patternStudy=studyPatternOutcomes(study,{asOf,tradeDates:cal.tradeDates});
    result.currentFormation=result.analysis.currentFormation;
    if(!result.analysis.coverage.latestFormationUsable)blockers.push('交易状态或公司行为的原始可得时点证据不足');
    if(result.analysis.direction.probability===null)blockers.push('严格历史条件样本不足20个');
    if(saveMemory&&memoryRoot){
     try{
      const {asOf:forecastTime,...forecastEvidence}=result.analysis;
      const researchKey=hash(JSON.stringify({observationHash:observation.observationHash,forecastEvidence,calendarHash:cal.metadata?.sha256||null}));
      const prior=readStockMemory(memoryRoot,stock.symbol,{asOf,limit:500}).revisions.find(e=>e.context?.researchKey===researchKey);
      result.memory=prior?{status:'saved',revision:prior.revision,eventHash:prior.eventHash,reused:true}: {status:'saved',...appendSnapshot(memoryRoot,{stock:study,forecast:result.analysis,decisionAt:asOf,
       context:{researchKey,observationHash:observation.observationHash,sourceRawHash:history.rawHash||null,calendarHash:cal.metadata?.sha256||null,evidenceBundleHash:evidenceBundle?.hash||null}},assertCurrent)};
     }catch{result.memory={status:'failed',reason:'研究预测档案未完成，原有不可变档案保留'};blockers.push('研究预测封存尚未成功，可以重试；原始行情观察已保留');}
    }
   }catch{blockers.push('逐日来源、数据口径或研究证据不满足严格协议');}
  }
 }
 result.sectorCapture=sectorCaptureResearch({captureRoot:sectorCaptureRoot,calendarFile,asOf,sectorIds});
 result.sectorRelations=result.sectorCapture.report||null;
 result.linkage=observedLinkage(result);
 result.readiness={blockers};
 result.research36=require('../strategy/research36-observation').compileObservation(result,{tradingDates:cal.tradeDates||[],config:research36Config,closeIndex:result.marketContext?.closeIndex}).result;
 return result;
}
function validateOptions(options){
 if(!options||!symbolOK(options.symbol)||!['auto','eastmoney','tencent'].includes(options.provider||'auto')||
  !Number.isSafeInteger(options.historyDays??120)||(options.historyDays??120)<1||(options.historyDays??120)>500||
  options.includeContext!==undefined&&typeof options.includeContext!=='boolean'||options.includeFinancials!==undefined&&typeof options.includeFinancials!=='boolean'||options.sectorCode!==undefined&&!/^BK\d{4}$/.test(options.sectorCode))throw Error('股票、来源、历史长度或板块参数无效');
}
async function observeStock(options,dependencies={}){
 const {assertCurrent}=dependencies;
 assertCurrent?.();
 const stage=typeof dependencies.onResearchStage==='function'?dependencies.onResearchStage:()=>{};
 stage('校验研究输入','started');
 validateOptions(options);
 require('../strategy/research36').settings(options.research36Config||{});
 stage('校验研究输入','completed');
 const {observationRoot,memoryRoot,calendarFile,sectorCaptureRoot,sectorIds,fetchHistory=fetchPublicStockHistory,fetchContext=fetchPublicContext,fetchStatus=fetchPublicStockStatusEvidence,fetchSectors=currentPublicSectors,fetchFinancials=require('./public-stock-financials').fetchPublicStockFinancials,readCalendar=readResearchCalendar,now=Date.now}=dependencies;
 const roots=researchPaths(dependencies);
 const clock=typeof now==='function'?now:()=>now;
 stage('行情与上下文采集','started');
 const outcomes=await Promise.allSettled([fetchHistory({symbol:options.symbol,provider:options.provider||'auto',historyDays:options.historyDays??120},{now:clock}),
  options.includeContext?fetchContext({symbol:options.symbol,sectorCode:options.sectorCode},{now:clock,retainRawEvidence:true}):Promise.resolve(null),
  options.includeContext?fetchStatus({symbol:options.symbol},{now:clock}):Promise.resolve(null),
  options.includeContext?fetchSectors(roots.publicSectorRoot,{now:clock,assertCurrent}):Promise.resolve(null),
  options.includeFinancials?fetchFinancials({symbol:options.symbol},{now:clock}):Promise.resolve(null)]);
 assertCurrent?.();
 stage('行情与上下文采集','completed');
 const history=outcomes[0].status==='fulfilled'?outcomes[0].value:null;
 const asOf=clock();if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now())throw Error('研究观察时点无效');
 const context=outcomes[1].status==='fulfilled'?outcomes[1].value:null;
 const stockStatus=outcomes[2].status==='fulfilled'?outcomes[2].value:null;
 const sectorContext=outcomes[3].status==='fulfilled'?outcomes[3].value:null;
 const financials=outcomes[4].status==='fulfilled'?outcomes[4].value:null;
 stage('保存原始行情','started');
 const rawEvidence=history?.rawEvidence?archiveRawEvidence(observationRoot,history.rawEvidence,assertCurrent):null;
 if(!history||history.status!=='observed-unverified'||!history.stock?.bars?.length)return {schemaVersion:1,status:'unavailable',asOf,
  history:history?historySummary(history):{status:'unknown',errors:[{code:'history-source-unavailable'}]},stock:null,analysis:null,currentFormation:null,
  sourceEvidence:rawEvidence,calendar:{status:'unavailable'},observation:null,memory:{status:'not-requested'},readiness:{blockers:['没有取得可归档的日K']},...flags};
 if(!rawEvidence)throw Error('可用历史缺少原始响应档案');
 const proof=history.provenance;
 // Validate before the store projects out the raw declarations. A mismatch
 // may retain the original bytes but must never create a stock observation.
 const captureReceipt=row=>workspacePriceReceipt(row,history.stock,history.retrievedAt);
 if(history.source!==history.provider||!captureReceipt(history)||!captureReceipt(history.stock)||proof!=null&&!captureReceipt(proof)||
  !Array.isArray(history.stock.bars)||history.stock.bars.some(b=>!b||!workspacePriceReceipt(
    {...b,knownAt:b.knownAt??history.retrievedAt},history.stock,history.retrievedAt,{daily:true})||
    b.provenance!=null&&!captureReceipt(b.provenance))||
  options.provider&&options.provider!=='auto'&&options.provider!==history.provider||
  history.priceBasis!==undefined&&history.priceBasis!==history.stock.priceBasis||
  history.stock.code!==undefined&&history.stock.code!==options.symbol||
  proof?.rawHash!==undefined&&proof.rawHash!==history.rawHash||
  proof?.provider!==undefined&&proof.provider!==history.provider||
  proof?.source!==undefined&&proof.source!==history.source||
  proof?.firstObservedAt!==undefined&&proof.firstObservedAt!==history.retrievedAt||
  proof?.retrievedAt!==undefined&&proof.retrievedAt!==history.retrievedAt||
  history.rawHash!==rawEvidence.sha256||history.stock.symbol!==options.symbol||history.stock.source!==history.source||
  history.stock.provider!==history.provider||history.stock.priceBasis!=='unadjusted'||history.stock.observedAt!==history.retrievedAt||
  !['eastmoney','tencent'].includes(history.provider)||history.retrievedAt>asOf||history.units?.volume!=='shares')throw Error('历史来源、证券身份、单位或可得时点不一致');
 const stock={...history.stock,name:typeof history.stock.name==='string'?history.stock.name.slice(0,64):''};
 const observation=retainStockObservation(observationRoot,{stock,observedAt:history.retrievedAt,
  context:{sourceEvidence:history.provenance,units:history.units,rawEvidence,trigger:options.trigger||'manual-research'}},assertCurrent);
 const {stock:merged,...receipt}=observation;
 const sourceRefs=[{...rawEvidence,source:history.source,url:history.provenance?.requestUrl||null,receivedAt:history.retrievedAt},
  ...sourceReferences(observationRoot,context?.rawEvidence,assertCurrent),...sourceReferences(observationRoot,stockStatus?.rawEvidence,assertCurrent),...sourceReferences(observationRoot,financials?.rawEvidence,assertCurrent)];
 const marketContext=publicContextView(context,asOf);
 if(options.research36Config&&process.env.V6_CLOSE_HISTORY_DIR){
  const day=merged.bars.at(-1)?.date;
  const dirs=process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter).filter(Boolean).slice(0,3);
  const cash=require('./close-stock-context').readCash(dirs,merged.symbol,day,asOf,financials);
  if(cash)marketContext.cash=cash;
  const benchmark=!marketContext.indices&&require('./close-shanghai-index').readIndex(dirs,day,asOf);
  if(benchmark)marketContext.closeIndex=benchmark;
 }
 if(financials){const {rawEvidence,...summary}=financials;marketContext.financials=summary;}
 const compactStatus=stockStatus?Object.fromEntries(Object.entries(stockStatus).filter(([k])=>k!=='rawEvidence')):null;
 const evidenceBundle=freezeResearchEvidenceBundle(roots.evidenceRoot,{symbol:merged.symbol,provider:merged.provider,priceBasis:merged.priceBasis,
  decisionAt:asOf,observationHash:receipt.observationHash,history:historySummary(history),marketContext,stockStatus:compactStatus,sectorContext,
  sourceRefs,trigger:options.origin||{kind:options.trigger||'manual-research'}},assertCurrent);
 stage('保存原始行情','completed');stage('分析与复访登记','started');
 const result=buildObservationResearch({stock:merged,history:historySummary(history),observation:receipt,asOf,context,marketContext,evidenceBundle,saveMemory:true,research36Config:options.research36Config||{}},
  {memoryRoot,calendarFile,readCalendar,sectorCaptureRoot,sectorIds,assertCurrent});
 result.stockStatus=compactStatus;result.publicSectors=sectorContext;
 const cal=readCalendar({asOf,symbol:merged.symbol,calendarFile});
 result.priceEventResearch={status:'unavailable',reason:cal.reason||'明确交易日历与价格尚不满足研究条件',...flags};
 if(cal.status==='available'){
  const dates=new Set(cal.tradeDates),bars=merged.bars.filter(b=>dates.has(b.date));
  const conflict=merged.bars.some(b=>b.date>=cal.calendar.from&&b.date<=cal.calendar.to&&!dates.has(b.date));
  if(bars.length&&!conflict)try{
   result.priceEventResearch=advancePriceEventResearch(roots.priceEventRoot,{stock:{...merged,bars},observationHash:receipt.observationHash,
    evidenceBundleHash:evidenceBundle.hash,decisionAt:asOf,tradeDates:cal.tradeDates},assertCurrent);
   const scheduled=result.priceEventResearch.pendingTargets.map(target=>scheduleStockResearchFollowup(roots.followupRoot,target,assertCurrent));
   result.researchFollowups={status:scheduled.some(r=>!r.scheduled)?'blocked':'scheduled',targets:scheduled,...flags};
  }catch{result.priceEventResearch={status:'failed',reason:'研究结果或复访任务尚未完整封存，价格档案已保留',...flags};}
 }
 try{result.watch=require('./stock-research-watchlist').registerResearchWatch(roots.watchRoot,{symbol:merged.symbol,provider:merged.provider,registeredAt:asOf},assertCurrent);}
 catch{result.watch={status:'failed',reason:'日终观察登记未完成',...flags};}
 const frozenHash=result.priceEventResearch.currentHypothesis?.evidenceBundleHash;
 result.hypothesisEvidence=frozenHash?(frozenHash===evidenceBundle.hash?evidenceBundle:readResearchEvidenceBundle(roots.evidenceRoot,{symbol:merged.symbol,provider:merged.provider,asOf:Date.now(),hash:frozenHash})):null;
 result.decisionReview=buildDecisionReview(result,{viewAt:Date.now()});
 assertCurrent?.();
 stage('分析与复访登记','completed');
 return result;
}
function readStockObservationResearch({symbol,provider},dependencies={}){
 const sina=provider==='sina'&&dependencies.barsOnly===true&&typeof dependencies.verifiedSinaBars==='function';
 if(!symbolOK(symbol)||!sina&&!['eastmoney','tencent'].includes(provider))throw Error('读取档案需要明确股票与来源');
 const {observationRoot,memoryRoot,calendarFile,sectorCaptureRoot,sectorIds,now=Date.now,readCalendar=readResearchCalendar}=dependencies;
 const asOf=typeof now==='function'?now():now;
 if(dependencies.untilHash!==undefined&&dependencies.barsOnly!==true)throw Error('指定版本只允许读取原始日线');
 const stored=readObservedStock(observationRoot,symbol,{provider,priceBasis:'unadjusted',asOf,untilHash:dependencies.untilHash});
 if(!stored.stock)return {schemaVersion:1,status:'empty',asOf,stock:null,
  history:{status:'empty',symbol,provider,priceBasis:'unadjusted',archiveReadOnly:true,tradeDate:null},observation:{revision:0},calendar:{status:'unavailable'},analysis:null,
  currentFormation:null,memory:{status:'not-requested'},readiness:{blockers:['该来源尚无股票观察档案']},...flags};
 const latest=stored.observations.at(-1),roots=researchPaths(dependencies);
 if(dependencies.barsOnly===true){
  // A single read of the immutable observation. No sector, model or workspace
  // result participates in this response or grants permission to train.
  const stock=sina?{...stored.stock,bars:dependencies.verifiedSinaBars(observationRoot,symbol,asOf,stored)}:stored.stock;
  return {schemaVersion:1,status:'captured',scope:'archive-bars-only',asOf,stock,observationLimits,
   observation:{revision:stored.revision,observationHash:latest.observationHash,observationCount:stored.observationCount,
    recordedAt:latest.recordedAt,observedAt:latest.observedAt},
   history:{status:'stored-observation',source:stock.source,provider,priceBasis:'unadjusted',
    retrievedAt:stock.observedAt,sourceTimestamp:null,archiveReadOnly:true,tradeDate:stock.bars.at(-1)?.date||null},
   ...flags};
 }
 const evidenceBundle=readResearchEvidenceBundle(roots.evidenceRoot,{symbol,provider,asOf});
 const result=buildObservationResearch({stock:stored.stock,observation:{revision:stored.revision,changed:false,observationHash:latest.observationHash,observationCount:stored.observationCount},asOf,
  marketContext:evidenceBundle?.marketContext,evidenceBundle,
  history:{status:'stored-observation',source:stored.stock.source,provider,priceBasis:'unadjusted',retrievedAt:stored.stock.observedAt,sourceTimestamp:null,errors:[],archiveReadOnly:true}},
  {memoryRoot,calendarFile,readCalendar,sectorCaptureRoot,sectorIds});
 result.observationLimits=observationLimits;
 result.stockStatus=evidenceBundle?.stockStatus||null;result.publicSectors=evidenceBundle?.sectorContext||null;
 const research=readPriceEventResearch(roots.priceEventRoot,{symbol,provider,asOf});
 result.priceEventResearch=research.streams[0]||{status:'empty',...flags};
 const frozenHash=result.priceEventResearch.currentHypothesis?.evidenceBundleHash;
 result.hypothesisEvidence=frozenHash?readResearchEvidenceBundle(roots.evidenceRoot,{symbol,provider,asOf,hash:frozenHash}):null;
 result.decisionReview=buildDecisionReview(result);
 return result;
}
module.exports={validateOptions,observeStock,readStockObservationResearch,buildObservationResearch,archiveRawEvidence,sectorCaptureResearch,researchPaths};
