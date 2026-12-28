'use strict';
/** Independent read-only account audit. Hashes alone are not authentication: replay every trade. */
const fs=require('node:fs');
const {loadSession,assertAppend}=require('./paper-session');
const {replayPaperAccount}=require('./paper-replay');
const {validateDataset}=require('./historical-validation');
const crypto=require('node:crypto');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function auditSnapshot(s){
 const failures=[];
 if(!Number.isSafeInteger(s.revision)||s.revision<1)failures.push('账户版本号无效');
 try{
  const dataset=validateDataset(s.history);
  if(dataset.lastDate!==s.lastDate)failures.push('最后交易日与历史行情不一致');
  const replay=replayPaperAccount(s.history,s.config);
  if(hash(replay)!==hash(s.report))failures.push('报告与独立重新撮合结果不一致');
 }catch(e){failures.push('独立回放失败: '+e.message);}
 return failures;
}
function auditOfflineSession(filename,{checkBackup=true}={}){
 const failures=[],warnings=[];
 let current;
 try{current=loadSession(filename);}catch(e){return {ok:false,failures:['账户文件校验失败: '+e.message],warnings,canTrade:false};}
 failures.push(...auditSnapshot(current));
 if(checkBackup){
  const backup=filename+'.bak';
  if(fs.existsSync(backup)){
   try{
    const prev=loadSession(backup);
    failures.push(...auditSnapshot(prev).map(x=>'备份: '+x));
    if(current.revision!==prev.revision+1)failures.push('当前版本与备份版本不连续');
    if(hash(current.config)!==hash(prev.config))failures.push('备份与当前交易参数不一致');
    try{assertAppend(prev.history,current.history);}catch(e){failures.push('备份与当前历史不连续: '+e.message);}
   }catch(e){failures.push('备份文件校验失败: '+e.message);}
  }else if(current.revision>1)warnings.push('缺少上一版本备份，无法核对版本连续性');
 }
 return {ok:failures.length===0,format:'offline-paper-session',mode:'offline-paper-session-audit',revision:current.revision,lastDate:current.lastDate,failures,warnings,readOnly:true,accountMutated:false,independentReplay:true,canTrade:false,verifiedLive:false};
}
// Both formats use schemaVersion=1. The original offline session has an
// explicit mode; the authoritative order/ledger snapshot has its own original
// validator. Never reinterpret one as the other after validation fails.
function readAuditInput(filename){
 const before=fs.lstatSync(filename);
 if(!before.isFile()||before.isSymbolicLink()||before.size>60*1024*1024)throw Error('账户审计输入不是有界普通文件');
 const fd=fs.openSync(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 const same=(a,b)=>['dev','ino','size','mtimeMs','ctimeMs','mode'].every(k=>a[k]===b[k]);
 try{
  const opened=fs.fstatSync(fd);if(!opened.isFile()||!same(before,opened))throw Error('账户审计输入在读取前已变化');
  const bytes=Buffer.alloc(opened.size+1);let offset=0;
  while(offset<bytes.length){const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);if(!n)break;offset+=n;}
  if(offset!==opened.size||!same(opened,fs.fstatSync(fd)))throw Error('账户审计输入在读取期间已变化');
  return JSON.parse(bytes.subarray(0,offset).toString('utf8'));
 }finally{fs.closeSync(fd);}
}
function inputFormat(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||value.schemaVersion!==1)return null;
 if(value.mode==='offline-paper-session')return 'offline-paper-session';
 if(value.mode===undefined&&Object.hasOwn(value,'initialCash')&&Object.hasOwn(value,'account')&&Object.hasOwn(value,'orders'))return 'authoritative-paper-snapshot-v1';
 return null;
}
function readAuthority(filename,expected){
 const current=require('./paper-application-service').createPaperApplicationService({file:filename,readOnly:true}).read();
 if(hash(current)!==hash(expected)||hash(readAuditInput(filename))!==hash(expected))throw Error('权威账户快照在审计期间已变化，请重新执行');
 return current;
}
function auditAuthority(filename,input,{checkBackup=true}={}){
 const failures=[],warnings=[],flags={format:'authoritative-paper-snapshot-v1',mode:'authoritative-paper-snapshot-audit',readOnly:true,accountMutated:false,independentReplay:false,canTrade:false,verifiedLive:false};
 let current;
 try{current=readAuthority(filename,input);}catch(e){return {ok:false,...flags,failures:['权威账户原生校验失败: '+e.message],warnings};}
 const checkedAt=Date.now();
 const reconciliation=require('./account-safety-state').reconcileAccountSnapshot(current,{tradeDate:require('./a-share-calendar').aShareCalendarDate(checkedAt),checkedAt});
 if(reconciliation.corporateAmountEvidence?.requiresProtection||reconciliation.openingAmountEvidence?.requiresProtection){
  failures.push('权威账户金额证据处于只读保护：'+reconciliation.reasonCodes.filter(code=>['CORPORATE_SETTLEMENT_AMOUNT_CONFLICT','CORPORATE_SETTLEMENT_AMOUNT_UNVERIFIED','OPENING_CASH_PRECISION_CONFLICT'].includes(code)).join(','));
 }
 const backup={status:checkBackup?'not-present':'not-requested',checked:false,consecutiveRevision:null};
 if(checkBackup){
  try{
   // The atomic authority writer does not promise a .bak per revision. Check
   // any supplied backup as its own snapshot and expose continuity separately.
   const previousInput=readAuditInput(filename+'.bak');
   if(inputFormat(previousInput)!==flags.format)throw Error('备份不是同格式权威账户');
   const previous=readAuthority(filename+'.bak',previousInput);
   const previousCheck=require('./account-safety-state').reconcileAccountSnapshot(previous,{tradeDate:require('./a-share-calendar').aShareCalendarDate(checkedAt),checkedAt});
   if(previousCheck.corporateAmountEvidence?.requiresProtection||previousCheck.openingAmountEvidence?.requiresProtection)
    throw Error('备份金额证据处于只读保护：'+previousCheck.reasonCodes.filter(code=>['CORPORATE_SETTLEMENT_AMOUNT_CONFLICT','CORPORATE_SETTLEMENT_AMOUNT_UNVERIFIED','OPENING_CASH_PRECISION_CONFLICT'].includes(code)).join(','));
   Object.assign(backup,{status:'validated-authoritative-snapshot',checked:true,revision:previous.revision,consecutiveRevision:current.revision===previous.revision+1});
   if(!backup.consecutiveRevision)warnings.push('权威备份已单独校验，但不是当前快照的上一连续修订');
  }catch(e){if(e.code!=='ENOENT'){backup.status='invalid';failures.push('权威备份文件校验失败: '+e.message);}}
  if(backup.status==='not-present')warnings.push('未提供上一版权威快照，本次不认证备份连续性');
 }
 return {ok:failures.length===0&&reconciliation.internallyConsistent,...flags,revision:current.revision,lastDate:current.lastTradeDate??null,
  accountFingerprint:current.fingerprint,orderCount:Object.keys(current.orders).length,ledgerEventCount:current.account.events.length,
  reconciliation,backup,failures,warnings};
}
function auditPaperAccount(filename,options={}){
 let input;
 try{input=readAuditInput(filename);}catch(e){return {ok:false,format:'unrecognized',failures:['账户文件校验失败: '+e.message],warnings:[],readOnly:true,accountMutated:false,canTrade:false,verifiedLive:false};}
 const format=inputFormat(input);
 if(format==='offline-paper-session')return auditOfflineSession(filename,options);
 if(format==='authoritative-paper-snapshot-v1')return auditAuthority(filename,input,options);
 return {ok:false,format:'unsupported',failures:['不支持的账户格式：需要原offline-paper-session或schemaVersion=1权威订单/账本快照；不能据版本号单独认定格式'],warnings:[],readOnly:true,accountMutated:false,canTrade:false,verifiedLive:false};
}
module.exports={auditPaperAccount,auditSnapshot};
