'use strict';
const fs=require('node:fs'),path=require('node:path');
const {dateKey,collectAcceptedGroups,reviewPushedOutcomes,summarizeOutcomes,validateStoredReview}=require('../src/core/pushed-outcome-review');
const notificationIdentityReconciliation=require('../src/core/notification-identity-reconciliation');
function readJson(file,optional=false){
 try{const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>32*1024*1024)throw Error('复盘输入文件不安全或过大');return JSON.parse(fs.readFileSync(file,'utf8'));}
 catch(e){if(optional&&e.code==='ENOENT')return undefined;throw e;}
}
// Batch41 #5 identity-level reconciliation is a read-only projection of the
// SAME original receipts and stored review samples already read under this lock.
// Archive/opportunity-pool sources are deliberately not supplied: an unread
// source stays unknown (partial), never an "accepted-not-archived" verdict or
// a fabricated match. Attach only a report that still carries the diagnostic
// contract; otherwise keep the field unknown instead of filling in zero evidence.
function reconcileIdentities({date,pushlog,samples,now}){
 let report;
 try{report=notificationIdentityReconciliation.reconcileNotificationIdentities({date,receipts:pushlog,reviewSamples:samples,now});}catch{return null;}
 const r=report,counts=r?.inputCounts,rows=r?.rows;
 if(!r||r.schemaVersion!==1||r.kind!=='notification-identity-reconciliation'||r.diagnosticOnly!==true||
    r.canTrade!==false||r.canNotify!==false||r.receiverConfirmed!==false||r.archiveVerified!==false||
    r.date!==date||r.generatedAt!==now||!r.summary||!Array.isArray(rows)||
    counts?.receipts!==pushlog.length||counts?.reviewSamples!==samples.length||
    counts?.archive!==null||counts?.opportunityPool!==null||
    rows.some(row=>row.receiverConfirmed!==false||row.sources?.archive!==null||row.sources?.opportunityPool!==null||
     row.issues.includes('accepted-not-archived')))return null;
 return r;
}
function writePushedOutcomeReview({date,root=process.env.V6_PUSH_OUTCOME_ROOT||path.join(__dirname,'..'),now=Date.now()}={}){
 if(!dateKey(date))throw Error('复盘日期无效');root=path.resolve(root);
 if(!fs.lstatSync(root).isDirectory()||fs.lstatSync(root).isSymbolicLink())throw Error('复盘目录无效');
 const output=path.join(root,'learn_pushed_outcomes_review.json'),lock=output+'.lock',lockFd=fs.openSync(lock,'wx',0o600);let tmp,retryAt;
 // Only an original future receipt can change eligibility as the clock advances.
 // This schedules a later revalidation; it never replaces the receipt timestamp.
 const noteFuture=at=>{if(Number.isSafeInteger(at)&&at>now&&at<8e15)retryAt=retryAt===undefined?at:Math.min(retryAt,at);};
 try{
  const prior=readJson(output,true);if(prior!==undefined){for(const sample of Array.isArray(prior?.samples)?prior.samples:[])noteFuture(sample?.outcomeReceivedAt);validateStoredReview(prior,now);}
  const pushlog=readJson(path.join(root,'pushlog.json')),histories=new Map(),cache=path.join(root,'.kline_cache');
  if(fs.lstatSync(cache).isSymbolicLink()||!fs.lstatSync(cache).isDirectory())throw Error('K线目录无效');
  const cacheReadErrors={missing:0,invalid:0};
  const noteOriginalClocks=row=>{for(const k of ['receivedAt','knownAt','availableAt','recordedAt'])noteFuture(row?.[k]);};
  // Read only codes with accepted records; one broken cache must not discard other observations.
  for(const code of collectAcceptedGroups({date,pushlog,now}).groups.keys()){
   try{const history=readJson(path.join(cache,code+'.json'));histories.set(code,history);noteOriginalClocks(history);
    for(const bar of Array.isArray(history)?history:Array.isArray(history?.rows)?history.rows:[])if(dateKey(bar?.date)===dateKey(date))noteOriginalClocks(bar);}
   catch(e){cacheReadErrors[e.code==='ENOENT'?'missing':'invalid']++;}
  }
  const report={...reviewPushedOutcomes({date,pushlog,histories,now}),cacheReadErrors};
  const merged=new Map((prior?.samples||[]).map(s=>[s.id,s]));if(merged.size!==(prior?.samples||[]).length)throw Error('既有复盘存在重复记录');
  for(const sample of report.samples){const old=merged.get(sample.id);
   // A later cache retrieval alone is not a revision of the observed close.
   const comparable=x=>JSON.stringify({...x,outcomeReceivedAt:null});
   if(old&&comparable(old)!==comparable(sample))throw Error('已封存同日结果发生变化，拒绝覆盖');if(!old)merged.set(sample.id,sample);}
  const samples=[...merged.values()].sort((a,b)=>a.id.localeCompare(b.id)),result={...report,samples,summary:summarizeOutcomes(samples,{now}),updatedAt:now,
  identityReconciliation:reconcileIdentities({date:report.date,pushlog,samples,now})};
  tmp=output+'.'+process.pid+'.tmp';const fd=fs.openSync(tmp,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(result,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  fs.renameSync(tmp,output);tmp=null;
  const directoryFd=fs.openSync(root,'r');try{fs.fsyncSync(directoryFd);}finally{fs.closeSync(directoryFd);}
  return result;
 }catch(error){if(retryAt!==undefined)error.reviewRetryAt=retryAt;throw error;
 }finally{if(tmp)try{fs.unlinkSync(tmp);}catch{}fs.closeSync(lockFd);fs.unlinkSync(lock);}
}

// A cheap retry key, not evidence of integrity or approval. The sole writer above
// still re-reads and validates every input under its original exclusive lock.
// Directory mtimes are intentionally excluded: creating/removing that lock must
// not make an unchanged failed input look new on every original scheduler tick.
function fileRevision(file,directory=false){
 try{const s=fs.lstatSync(file,{bigint:true}),identity=[s.dev,s.ino,s.mode];return (directory&&s.isDirectory()&&!s.isSymbolicLink()?
  identity:[...identity,s.size,s.mtimeNs,s.ctimeNs]).map(String);}
 catch(error){if(['ENOENT','ENOTDIR'].includes(error.code))return error.code;throw error;}
}
function createPushedOutcomeReviewTask(){
 let priorLog,failed;
 return function generate(options){
  const date=dateKey(options.date),now=options.now??Date.now(),root=path.resolve(options.root||process.env.V6_PUSH_OUTCOME_ROOT||path.join(__dirname,'..'));
  const directory=fs.lstatSync(root);if(!directory.isDirectory()||directory.isSymbolicLink())throw Error('复盘目录无效');
  const log=path.join(root,'pushlog.json'),cache=path.join(root,'.kline_cache'),output=path.join(root,'learn_pushed_outcomes_review.json');
  const closeAt=date&&Date.parse(`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6,8)}T15:00:00+08:00`);
  const logKey=JSON.stringify([root,date,now>=closeAt,fileRevision(log)]);
  if(priorLog?.key!==logKey){
   let codes=[];try{codes=[...collectAcceptedGroups({date,pushlog:readJson(log),now}).groups.keys()].sort();}
   catch(error){if(error.code&&!['ENOENT','ENOTDIR'].includes(error.code))throw error;}
   priorLog={key:logKey,codes};
  }
  const revision=JSON.stringify([logKey,fileRevision(root,true),fileRevision(cache,true),fileRevision(output),fileRevision(output+'.lock'),
   priorLog.codes.map(code=>[code,fileRevision(path.join(cache,code+'.json'))])]);
  if(failed?.revision===revision&&now>=failed.at&&(failed.retryAt===undefined||now<failed.retryAt))return null;
  try{const result=writePushedOutcomeReview({...options,date,root,now});failed=null;return result;}
  catch(error){
   // Do not memoize transient IO/permission errors: the original next tick retries.
   failed=!error.code||['ENOENT','EEXIST','ENOTDIR'].includes(error.code)?{revision,at:now,retryAt:error.reviewRetryAt}:null;
   throw error;
  }
 };
}
function main(args=process.argv.slice(2)){
 if(args.length>1)throw Error('用法：node _learn_pushed_outcomes.js [YYYYMMDD]');
 const now=Date.now(),date=args[0]||new Date(now+28800000).toISOString().slice(0,10).replace(/-/g,'');
 const result=writePushedOutcomeReview({date,now});
 console.log(JSON.stringify({date:result.date,newDaySamples:result.targetDayCoverage.observedSymbols,totalSamples:result.samples.length,skipped:result.skipped,cacheReadErrors:result.cacheReadErrors,mode:result.mode,trainEligible:false,output:'learn_pushed_outcomes_review.json'}));return result;
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main,writePushedOutcomeReview,createPushedOutcomeReviewTask};
