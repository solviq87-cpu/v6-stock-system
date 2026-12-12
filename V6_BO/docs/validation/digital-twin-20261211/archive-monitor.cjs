'use strict';
// Original DTL archive -> existing research operations. One original server
// timer, no provider transport, no new budget, no changes to incoming originals.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const core=path.resolve(__dirname,'../../../src/core');
const store=require(path.join(core,'research-workspace-store'));
const {readBoundedJsonEvidence,readBoundedEvidenceBytes}=require(path.join(core,'bounded-evidence-json'));
const history=require(path.join(core,'history-receipt-projection'));
const backfill=require(path.join(core,'../strategy/history-receipt-backfill'));
const {makeOperations,createResearchOpsServer}=require(path.join(core,'continuous-research-ops'));
const {atomicWrite,validateImport}=require(path.join(core,'market-data-center'));
const {writeImmutable}=require(path.join(core,'forward-tracking-store'));
const {acquireAccountGuard}=require(path.join(core,'account-process-lock'));
const {symbolExchange}=require(path.join(core,'research-calendar-source'));
const {validateSourceCommit}=require('./daily-archive-study.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const json=value=>JSON.stringify(store.canonical(value),null,2)+'\n';
const policy={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:4*1024*1024};
const FLAGS={researchOnly:true,canTrade:false,canNotify:false,training:false,pointInTimeCertified:false,sourceAuthenticated:false};
const POLL_MS=5*60000,MODE='dtl-archive-monitor-v1';
function diagnosticMessage(error){
 return String(error?.message??'unknown error').slice(0,4096)
  .replace(/[\x00-\x1f\x7f]/g,' ')
  .replace(/\bBearer\s+\S+/gi,'Bearer [redacted]')
  .replace(/\b(token|password|passwd|api[_-]?key|sharecode|authorization|cookie)\s*[:=]\s*(?:"[^"]*"|'[^']*'|\S+)/gi,'$1=[redacted]')
  .replace(/https?:\/\/[^\s"'<>]+/gi,'[url]')
  .replace(/(?:[A-Za-z]:[\\/]|\/)[^\s"'<>;,]*/g,'[path]').slice(0,1024);
}
function privateDirectory(dir,create=false){
 const full=store.privateRoot(dir,create);
 if(!fs.existsSync(full)||!fs.statSync(full).isDirectory())throw Error('需要已存在的私有目录');
 return full;
}
function fileBytes(file){return readBoundedEvidenceBytes(file,policy).raw;}
function planAt(root){
 const r=readBoundedJsonEvidence(path.join(root,'plan.json'),{...policy,maxBytes:1024*1024}),p=r.data;
 if(p.schemaVersion!==1||!['tencent','eastmoney','sina'].includes(p.provider)||
    !Array.isArray(p.tasks)||p.tasks.length!==1||!/^[0-9]{6}$/.test(p.tasks[0]?.symbol))
  throw Error('监控只接受明确单股的原私有计划');
 return {plan:p,hash:sha(r.raw),symbol:p.tasks[0].symbol,provider:p.provider};
}
// CLI identity includes the new caller and original archive/scheduler/writers,
// as well as the bounded source corpus checked by the original daily driver.
function validateMonitorSource(sourceCommit){
 validateSourceCommit(sourceCommit);
 const root=path.resolve(__dirname,'../../../..');
 const git=args=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','ignore'],maxBuffer:4*1024*1024});
 if(git(['status','--porcelain','--untracked-files=all']).length)throw Error('监控CLI需要干净的固定源码检出');
 const files=[__filename,'history-receipt-projection.js','history-session-inventory.js','research-workspace-store.js',
  'data-archive-append.js','research-calendar-source.js','trading-calendar.js','continuous-research-ops.js',
  'market-data-center.js','forward-tracking-store.js','account-process-lock.js','bounded-evidence-json.js',
  '../strategy/history-receipt-backfill.js','../strategy/history-backfill-budget.js','../server/settings-paths.js']
  .map(n=>path.isAbsolute(n)?n:path.resolve(core,n));
 for(const file of files){
  const rel=path.relative(root,file).split(path.sep).join('/');
  if(!git(['show',sourceCommit+':'+rel]).equals(fs.readFileSync(file)))throw Error('监控依赖字节不匹配固定源码');
 }
 return sourceCommit;
}
function createArchiveMonitor({archiveRoot,monitorRoot,sourceCommit,sourceGuard=()=>validateMonitorSource(sourceCommit),dependencies={}}={}){
 if(!/^[a-f0-9]{40}$/.test(sourceCommit||''))throw Error('需要完整固定源码commit');
 if(typeof sourceGuard!=='function')throw Error('需要源码身份核验器');
 sourceGuard();
 const archive=privateDirectory(archiveRoot),output=store.privateRoot(monitorRoot);
 if(archive===output||output.startsWith(archive+path.sep)||archive.startsWith(output+path.sep))
  throw Error('监控输出必须与原输入和档案目录独立');
 privateDirectory(output,true);
 const versions=privateDirectory(path.join(output,'datasets'),true),runs=privateDirectory(path.join(output,'runs'),true);
 const diagnostics=privateDirectory(path.join(output,'diagnostics'),true);
 const current=path.join(output,'current-history.json');
 const guard=acquireAccountGuard(path.join(output,'archive-monitor'),'同一监控目录已有运行者');
 let stopped=false,inFlight=null,lastError=null,lastResult=null,lastTick=null,lastFailure=null,stage='source';
 let cache=null,pendingCache=null;
 const dep={runHistoryTick:backfill.runHistoryTick,readHistoryStatus:backfill.readHistoryStatus,
  readEvents:store.readEvents,consumeHistory:history.consumeHistory,makeOperations,createResearchOpsServer,...dependencies};
 let ops;
 try{
  planAt(archive);
  if(fs.existsSync(current)){
   const saved=readBoundedJsonEvidence(current,policy).data;
   if(saved.archiveMonitor?.mode!==MODE||saved.archiveMonitor.archiveIdentity!==sha(archive))
    throw Error('拒绝采用已有的非本监控输入');
  }
  ops=dep.makeOperations({historyPath:current,outputRoot:runs,pollMs:POLL_MS,maxInputBytes:4*1024*1024});
 }catch(error){fs.closeSync(guard);throw error;}
 function selection(){
  const config=planAt(archive),status=dep.readHistoryStatus(archive);
  if(status.rows.length!==1||status.rows[0].symbol!==config.symbol)throw Error('监控计划与原状态不一致');
  const row=status.rows[0];
  return {config,status,row,key:store.digest([config.hash,row.status,row.resultHash,row.seriesHead])};
 }
 function derive(){
  stage='source';sourceGuard();
  stage='projection';
  privateDirectory(archive);privateDirectory(output);privateDirectory(versions);privateDirectory(runs);
  const selected=selection(),{config,status,row}=selected;
  if(config.plan.paused||config.plan.dailyLimit===0)return {updated:false,reason:'paused-by-plan'};
  if(row.status!=='projected')return {updated:false,reason:'awaiting-current-projection',projectionStatus:row.status};
  const projections=dep.readEvents(path.join(archive,'projections'),{asOf:status.asOf});
  const event=projections.find(e=>e.hash===row.resultHash),p=event?.data;
  if(!event||event.kind!=='diagnostic'||p.protocol!=='history-receipt-backfill-v1'||
     p.task?.symbol!==config.symbol||p.task.provider!==config.provider||
     (p.seriesHead??p.archiveHash)!==row.seriesHead||!Number.isSafeInteger(p.asOf)||p.asOf>event.recordedAt)
   throw Error('当前投影缺少精确原件身份');
  const exchange=symbolExchange(config.symbol),candidate=path.join(archive,exchange+'-calendar.json');
  const calendarFile=fs.existsSync(candidate)?candidate:undefined;
  const calendarBytes=calendarFile?fileBytes(calendarFile):readBoundedEvidenceBytes(
   path.resolve(core,'../../config/research-calendar-2026.json'),{maxBytes:1024*1024,localOnly:true}).raw;
  if(sha(calendarBytes)!==p.calendarHash)throw Error('当前日历字节与投影不一致');
  const scope={...p.task,root:path.join(archive,'receipts'),calendarFile,asOf:p.asOf,seriesHead:row.seriesHead};
  // All committed chains are still verified on EVERY poll. Only the expensive
  // consumer projection is cached, never a historical-status or integrity read.
  const originals=dep.readEvents(scope.root,{asOf:status.asOf});
  const chainId=rows=>[rows.length,rows.at(-1)?.hash??null];
  const cacheKey=store.digest([selected.key,event.hash,row.seriesHead,p.calendarHash,sourceCommit,
   chainId(projections),chainId(originals)]);
  const assertCurrent=()=>{
   privateDirectory(output);privateDirectory(versions);privateDirectory(runs);
   if(selection().key!==selected.key)throw Error('发布前当前投影或计划已变化');
  };
  stage='publication';
  if(cache?.key===cacheKey&&fs.existsSync(current)&&sha(fileBytes(current))===cache.datasetHash&&
     sha(fileBytes(cache.version))===cache.datasetHash){
   assertCurrent();pendingCache=cache;
   return {updated:false,reused:true,consumerReused:true,datasetHash:cache.datasetHash,projectionHash:event.hash};
  }
  stage='projection';
  const consumer=dep.consumeHistory(scope),h=consumer.history;
  if(h.generation!==p.generation||h.calendarHash!==p.calendarHash||h.seriesHead!==row.seriesHead||
     consumer.consumerHash!==p.consumerHash||h.symbol!==config.symbol||h.provider!==config.provider||
     h.asOf!==p.asOf||h.from!==p.task.from||h.to!==p.task.to)
   throw Error('投影与固定截点消费者不一致');
  // The research dataset cannot silently compact gaps, suspensions or unknown
  // sessions into an apparently continuous price sequence.
  if(!h.sessions.length||h.sessions.some(s=>s.status!=='observed'||!s.bar)||h.missing.length)
   throw Error('原投影含未提供成交日，未发布压缩行情');
  const byHash=new Map(originals.map(e=>[e.hash,e]));
  const refs=new Map();
  for(const ref of h.lineage){if(refs.has(ref.date))throw Error('日线lineage重复');refs.set(ref.date,ref);}
  if(refs.size!==h.sessions.length)throw Error('日线lineage数量不符');
  const bars=h.sessions.map(({date,bar})=>{
   const ref=refs.get(date),original=byHash.get(ref?.archiveHash),r=original?.data.receipt;
   const rawBar=r?.stock?.bars?.find(b=>b.date===date);
   if(!ref||!original||original.kind!=='diagnostic'||original.data.protocol!==history.historyReceiptProtocol||
      original.data.provider!==config.provider||original.data.symbol!==config.symbol||
      r.provider!==config.provider||r.stock.symbol!==config.symbol||r.rawHash!==ref.rawHash||
      original.data.rawHash!==ref.rawHash||original.recordedAt!==ref.recordedAt||
      original.recordedAt>p.asOf||r.retrievedAt>original.recordedAt||bar.knownAt!==r.retrievedAt||
      store.digest(rawBar)!==store.digest(bar))throw Error('日线lineage未绑定原取得时间及原件');
   return {...bar,priceBasis:'unadjusted',retrievedAt:r.retrievedAt,recordedAt:ref.recordedAt,
    availableAt:ref.recordedAt,archiveLineage:{archiveHash:ref.archiveHash,receiptHash:original.data.receiptHash,
     rawHash:ref.rawHash,recordedAt:ref.recordedAt,retrievedAt:r.retrievedAt}};
  });
  const identity={mode:MODE,archiveIdentity:sha(archive),sourceCommit,projectionHash:event.hash,
   seriesHead:row.seriesHead,calendarHash:p.calendarHash,projectionAsOf:p.asOf,consumerHash:p.consumerHash};
  const dataset={source:'imported',provider:config.provider,datasetId:MODE+':'+store.digest(identity),
   asOf:bars.at(-1).date,observedAt:Math.max(...bars.map(b=>b.recordedAt)),volumeUnit:'shares',
   priceAdjustment:{mode:'unadjusted'},priceBasis:'unadjusted',...FLAGS,
   ...(config.provider==='eastmoney'?{amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover'}:{}),
   stocks:[{symbol:config.symbol,priceBasis:'unadjusted',bars}],
   ...(p.task.universeHistory?.length?{universeHistory:p.task.universeHistory}:{}),
   archiveMonitor:{...identity,missingAmount:h.missingAmount,unknownMembership:h.unknown,coverageTo:h.to}};
  validateImport(dataset,{provider:dataset.provider,datasetId:dataset.datasetId,now:p.asOf});
  const bytes=json(dataset),datasetHash=sha(bytes),version=path.join(versions,datasetHash+'.json');
  stage='publication';
  assertCurrent();writeImmutable(version,bytes);
  pendingCache={key:cacheKey,datasetHash,version};
  if(fs.existsSync(current)&&fileBytes(current).equals(Buffer.from(bytes))){
   assertCurrent();return {updated:false,reused:true,consumerReused:false,datasetHash,projectionHash:event.hash};
  }
  atomicWrite(current,bytes,{beforeRename:assertCurrent});
  return {updated:true,reused:false,consumerReused:false,datasetHash,projectionHash:event.hash};
 }
 async function cycle(){
  pendingCache=null;stage='source';
  sourceGuard();
  stage='backfill';
  lastTick=await dep.runHistoryTick(archive);
  // Existing single-slot lock also excludes a second history scheduler during
  // synchronous pin/derive/publication. It does not reserve extra provider work.
  const fd=acquireAccountGuard(path.join(archive,'history-tick'));
  try{
   const publication=derive();
   if(publication.reason)return {...publication,tickStatus:lastTick.status};
   stage='research';
   const research=ops.runOnce();
   if(research.error)throw Error('原研究消费者未完成: '+research.error);
   cache=pendingCache;
   return {...publication,research,tickStatus:lastTick.status};
  }finally{fs.closeSync(fd);}
 }
 function runOnce(){
  if(stopped)return {updated:false,reason:'stopped'};
  if(inFlight)return {updated:false,reason:'busy'};
  // Deferring entry makes inFlight visible before even a synchronous dependency
  // throws. The original server intentionally ignores this method's return.
  lastError=null;lastFailure=null;
  inFlight=Promise.resolve().then(cycle).then(r=>{lastResult=r;return r;})
   .catch(error=>{
    cache=null;pendingCache=null;
    const code='DTL_MONITOR_'+stage.toUpperCase()+'_FAILED';
    let diagnosticSaved=false;
    try{
     privateDirectory(output);privateDirectory(diagnostics);
     if(fs.readdirSync(diagnostics).length<256){
      writeImmutable(path.join(diagnostics,Date.now()+'-'+crypto.randomBytes(8).toString('hex')+'.json'),
       json({schemaVersion:1,sourceCommit,stage,code,at:Date.now(),message:diagnosticMessage(error)}));
      diagnosticSaved=true;
     }
    }catch{/* A diagnostic failure cannot replace or leak the original failure. */}
    lastFailure={stage,code,diagnosticSaved};
    lastError='归档监控未完成；原输入与历史档案保留';
    lastResult={updated:false,error:lastError,...lastFailure};return lastResult;
   })
   .finally(()=>{inFlight=null;});
  return {updated:false,reason:'started'};
 }
 const drain=()=>inFlight??Promise.resolve(lastResult);
 const status=()=>{
  const original=ops.status();
  return {...original,running:original.running||!!inFlight,lastError,
   archiveMonitor:{mode:MODE,running:!!inFlight,stopped,lastError,lastFailure,lastResult,lastTick}};
 };
 const facade={runOnce,status,pollMs:POLL_MS};
 let service=null,closing=null;
 const listen=options=>{
  if(service||stopped)throw Error('监控服务已启动或停止');
  service=dep.createResearchOpsServer({...options,operations:facade});
  return service.listen();
 };
 const close=()=>{
  if(closing)return closing;
  stopped=true;
  // close() synchronously stops the sole original timer before awaiting I/O.
  let serverClosed;
  try{serverClosed=service?service.close():Promise.resolve();}catch(error){serverClosed=Promise.reject(error);}
  closing=(async()=>{try{
   // A server-close error cannot release the single-writer guard while a
   // successful or failed archive slot is still draining.
   const settled=await Promise.allSettled([serverClosed,drain()]);
   const failure=settled.find(r=>r.status==='rejected');if(failure)throw failure.reason;
  }finally{fs.closeSync(guard);}})();
  return closing;
 };
 return {runOnce,drain,status,listen,close,paths:{current,versions,runs,diagnostics}};
}
async function main(argv=process.argv.slice(2)){
 const [archiveRoot,monitorRoot,sourceCommit,...extra]=argv;
 if(!archiveRoot||!monitorRoot||extra.length>1||extra.length&&extra[0]!=='--once')
  throw Error('用法: node archive-monitor.cjs 原私有计划目录 新专用监控目录 完整固定commit [--once]');
 const sourceGuard=()=>validateMonitorSource(sourceCommit);sourceGuard();
 const monitor=createArchiveMonitor({archiveRoot,monitorRoot,sourceCommit,sourceGuard});
 if(extra[0]==='--once'){
  try{monitor.runOnce();const r=await monitor.drain();console.log(JSON.stringify(r));if(r?.error)process.exitCode=1;return r;}
  finally{await monitor.close();}
 }
 try{
  const token=process.env.V6_RESEARCH_TOKEN,port=Number(process.env.V6_RESEARCH_PORT||8789);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('研究端口无效');
  const address=await monitor.listen({token,port});
  console.log(JSON.stringify({mode:MODE,host:'127.0.0.1',port:address.port,pollMs:POLL_MS,...FLAGS}));
  const stop=()=>{monitor.close().then(()=>process.exit(0),()=>{process.exitCode=1;});};
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
  return monitor;
 }catch(error){await monitor.close();throw error;}
}
if(require.main===module)main().catch(()=>{console.error('归档监控启动失败；核验固定源码和私有计划');process.exitCode=1;});
module.exports={createArchiveMonitor,validateMonitorSource,main,POLL_MS};
