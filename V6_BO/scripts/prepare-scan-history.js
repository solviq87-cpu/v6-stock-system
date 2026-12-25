#!/usr/bin/env node
'use strict';
// One bounded pass per invocation. Reuse validated per-stock files from
// interrupted runs. Never overwrite a receipt or rotate around a restriction.
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {readBoundedJson}=require('../src/core/bounded-evidence-json');
const {aShareCalendarDate,isAShareCalendarDate,assessDailyBarFinality}=require('../src/core/a-share-calendar');
const {prescreen,selectHistory,reportedCloseMatches,evaluate}=require('../src/core/close-market-scan');
const A=require('../analysis');
const {dailyKlineResearchEvidenceValid,dailySecurityIdentity,dailyKlineMetadataValid,dailyProviderRowsValid}=require('../src/core/kline-source-continuity');
function completedHistory(k,code,provider,day,now=Date.now()){
 return !!(k?.code===code&&k.src===provider&&Array.isArray(k.rows)&&k.rows.at(-1)?.date===day&&
  k.adjust==='qfq'&&dailySecurityIdentity(k,code)==='matched'&&dailyKlineMetadataValid(k,{expectedBasis:'qfq'})&&
  dailyProviderRowsValid(k.rows,now)&&dailyKlineResearchEvidenceValid(k,{observedAt:k.receivedAt,now}));
}
async function prepare(directory,day,dest,provider='ths',scope='all',em=require('../em'),inspect=false,limit=null,historyDirs=[],pass=null,rosterDir=null){
 // A caller may share the attempted symbols within one dated, single-source
 // pass. Never infer completion from this set: only validated files count.
 if(pass!==null&&(!(pass instanceof Set)||limit===null||inspect))throw Error('续采记录仅适用于限量批次');
 if(limit!==null&&(!Number.isSafeInteger(limit)||limit<1||limit>256))throw Error('单批上限须为 1 至 256 的整数');
 if(!['all','eligible'].includes(scope)||!isAShareCalendarDate(day)||!['ths','tx','em'].includes(provider))throw Error('日期或日线供应商无效');
 const now=Date.now();
 if(!assessDailyBarFinality(day,{observedAt:now,now}).usable)throw Error('不能提前采集尚未完成的交易日日线');
 const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
 const breadth=require('../src/core/local-close-breadth').localReviewContext(state,directory);
 if(!breadth)throw Error('名册和当日快照未通过核验');
 const snapshot={stocks:[...breadth.observations()]};
 const {set}=prescreen(snapshot.stocks,day);
 const codes=new Set([...set.keys(),...snapshot.stocks.filter(q=>q.floatCap>=40e8&&!A.isJunkName(q.name)).map(q=>q.code)]);
 if(scope==='all')for(const q of snapshot.stocks)codes.add(q.code);
 if(path.resolve(dest).toLowerCase().split(path.sep).some(p=>['public','www','htdocs'].includes(p)))throw Error('禁止归档到公开目录');
 if(!inspect&&!fs.existsSync(dest))fs.mkdirSync(dest,{mode:0o700});
 if(!fs.lstatSync(dest).isDirectory()||(fs.statSync(dest).mode&0o077)!==0||fs.realpathSync(dest).toLowerCase().split(path.sep).some(p=>['public','www','htdocs'].includes(p)))throw Error('需要独立私有归档目录');
 // The shared scan selects reported amounts over compatible estimates.
 // A damaged original is not a missing file.
 const dirs=[...new Set(historyDirs.map(d=>path.resolve(d)))];
 const destination=path.resolve(dest);
 const selectedFiles=inspect==='prior'?new Map():null;
 if(dirs.length){
  if(scope!=='eligible'||limit===null&&!inspect)throw Error('共享日线仅支持离线清点或限量补缺');
  if(!dirs.includes(destination))dirs.push(destination);
  if(dirs.length>3||dirs.some(dir=>!fs.lstatSync(dir).isDirectory()||(fs.statSync(dir).mode&0o077)!==0))
   throw Error('日线目录须与收盘扫描一致，至多三个私有目录');
 }
 const quotes=new Map(snapshot.stocks.map(q=>[q.code,q]));
 const resolve=dirs.length?require('../src/core/close-turnover-check').resolver(dirs,day,now,breadth.rosterCodes):null;
 const get={tx:em.fetchKlineTx,em:em.fetchKlineEM,ths:em.fetchKlineThs}[provider];
 const queue=[],result={day,provider,requested:codes.size,retained:0,received:0,missing:0,paused:false,
  pauseReason:null,failures:{},examples:[]};
 if(dirs.length)Object.assign(result,{shared:0,quarantined:0,bySource:{}});
 function retained(code,asOf){
  if(dirs.length){
   const q=quotes.get(code);
   let selected;
   try{selected=selectHistory(dirs,q,day,asOf);}
   catch{result.quarantined++;return true;}
   if(!selected)return false;
   const {dir,k}=selected;
   if(evaluate(q,k,day,asOf,null,null,resolve)){
    selectedFiles?.set(code,{dir,k});
    result.retained++;
    if(dir!==destination)result.shared++;
    result.bySource[k.src]=(result.bySource[k.src]||0)+1;
   }else result.quarantined++;
   return true;
  }
  const file=path.join(dest,code+'.json');
  if(!fs.lstatSync(file,{throwIfNoEntry:false}))return false;
  const previous=readBoundedJson(file,{maxBytes:2*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true});
  if(!completedHistory(previous,code,provider,day,asOf))
   throw Error(code+' 已有日线未通过身份、日期或收盘时点核对，请保留原件并换独立目录');
  result.retained++;
  return true;
 }
 // Validate the entire retained set before dispatch.
 for(const code of codes)if(!retained(code,now))queue.push(code);
 // An IPO can supply at most one bar per open session. Only defer when
 // the dated exchange roster proves the original close screen cannot run.
 if(rosterDir!=null){
  if(!dirs.length||scope!=='eligible')throw Error('上市日核验需要原收盘筛选的共享日线目录');
  const roster=require('../src/server/exchange-roster').readRoster(rosterDir,day);
  if(!roster||roster.receivedAt>now)throw Error('同日交易所名册未通过核验');
  const calendar=require('../src/core/research-calendar-source').readResearchCalendar({symbol:'600000',asOf:now});
  const end=calendar.tradeDates?.indexOf(day)??-1;
  if(calendar.status!=='available'||end<20)throw Error('缺少收盘核验所需的21个交易日');
  const dates=calendar.tradeDates.slice(end-20,end+1);
  result.rosterSha256=roster.sha256;
  result.shortListings=[];
  for(const code of queue){
   const listedDate=roster.listedDates.get(code);
   if(listedDate>dates[0])result.shortListings.push({code,listedDate,maxBars:dates.filter(d=>d>=listedDate).length});
  }
 }
 if(inspect)return {...result,inspect:true,remaining:queue.length,
  ...(inspect==='codes'?{missingCodes:queue}:{}),...(selectedFiles?{selectedFiles}:{})};
 // Keep unsuccessful attempts in the outstanding denominator without
 // spending the next batch on the same leading holes.
 let held=0;
 if(pass||result.shortListings?.length){
  const short=new Set(result.shortListings?.map(row=>row.code));
  const pending=queue.filter(code=>!short.has(code)&&!pass?.has(code));
  held=queue.length-pending.length;
  queue.length=0;queue.push(...pending);
  result.held=held;
 }
 // Count attempted symbols, including failed calls. Never discard the deferred tail.
 const deferred=limit===null?0:Math.max(0,queue.length-limit);
 queue.length-=deferred;
 if(limit!==null)Object.assign(result,{limit,deferred});
 // Some THS series end at the previous session. Only the existing
 // same-source close verifier can accept that missing final candle.
 const supplement=dirs.length&&provider==='ths'&&typeof em.fetchThsCloseHead==='function';
 const sessions=supplement?require('../src/core/research-calendar-source').readResearchCalendar({symbol:'600000',asOf:now}).tradeDates:[];
 const previous=sessions[sessions.indexOf(day)-1];
 let streak=0;
 async function worker(){
  while(queue.length&&!result.paused){
   const code=queue.shift(),file=path.join(dest,code+'.json');
   // Another module can publish during the batch's rate-limited wait.
   if(retained(code,Date.now()))continue;
   pass?.add(code);
   let k,reason,original;
   try{
    k=await get(code,100);
    if(previous&&k?.rows?.length>=24&&completedHistory(k,code,'ths',previous)&&aShareCalendarDate(k.receivedAt)===day&&
       k.rows.every((r,i)=>r.date===sessions[sessions.indexOf(day)-k.rows.length+i])){
     const head=await em.fetchThsCloseHead(code);
     const closed=require('../src/core/ths-close-history').withThsSessionClose(k,head,quotes.get(code),day);
     if(closed){original={kind:'ths-close-input-v1',day,code,history:k,head};k=closed;}
    }
   }
   catch(e){
    const status=Number(e?.status??e?.statusCode??/^market HTTP ([1-5][0-9]{2})$/.exec(e?.message)?.[1]);
    if(e?.code==='MARKET_RESTRICTED'||[401,403,429].includes(status)){
     reason=e?.stateUnavailable?'governor-unavailable':'restricted';
     result.paused=true;result.pauseReason=reason;
    }else reason=status>=500&&status<=599?'upstream-5xx':
     e?.message==='market timeout'||['ECONNRESET','ETIMEDOUT','ENOTFOUND','ECONNREFUSED'].includes(e?.code)?'network':'provider-error';
   }
   let completed=completedHistory(k,code,provider,day);
   if(dirs.length&&completed&&
      ((dirs.length>1&&k.src==='ths'&&k.amountMethod==='reported'&&k.rows.length>=21&&
        !reportedCloseMatches(quotes.get(code),k,day,Date.now()))||
       !evaluate(quotes.get(code),k,day,Date.now(),null,null,resolve))){
    reason='close-conflict';completed=false;
   }
   if(completed){
    const tmp=path.join(dest,'.'+randomUUID()+'.partial');
    fs.writeFileSync(tmp,JSON.stringify(original||k),{mode:0o600,flag:'wx',flush:true});
    try{
     fs.linkSync(tmp,file);
     result.received++;
    }catch(error){
     // Never replace the first writer. Only reuse a revalidated receipt.
     if(error.code!=='EEXIST'||!retained(code,Date.now()))throw error;
    }finally{fs.unlinkSync(tmp);}
    streak=0;
   }else{
    reason??=!k?'no-series':k.code!==code||k.src!==provider?'identity':
     Array.isArray(k.rows)&&k.rows.at(-1)?.date!==day?'wrong-day':'invalid-evidence';
    result.missing++;
    result.failures[reason]=(result.failures[reason]||0)+1;
    if(result.examples.length<12)result.examples.push({code,reason});
    if(++streak>=8){result.paused=true;result.pauseReason??='consecutive-failures';}
   }
   await new Promise(resolve=>setTimeout(resolve,limit===null?200:500));
  }
 }
 const jobs=await Promise.allSettled(Array.from({length:limit===null?4:1},async()=>{
  try{await worker();}catch(error){result.paused=true;throw error;}
 }));
 const failure=jobs.find(job=>job.status==='rejected');
 if(failure)throw failure.reason;
 return {...result,remaining:queue.length+deferred+held};
}
// Copy only verified vendor daily series for the existing prior-session
// fallback. No quote, signal, credentials, reconstructed bar or calendar fill.
async function stagePrior(directory,day,dirs,out){
 if(!dirs.length||typeof out!=='string'||!path.isAbsolute(out)||path.resolve(out)!==out||out.includes(path.delimiter)||fs.realpathSync(path.dirname(out))!==path.dirname(out)||
    out.split(path.sep).some(p=>/^(public|www|htdocs)$/i.test(p)))throw Error('需要独立私有目标');
 const {selectedFiles,...inventory}=await prepare(directory,day,dirs.at(-1),'tx','eligible',{},'prior',null,dirs);
 const now=Date.now();
 const calendar=require('../src/core/research-calendar-source').readResearchCalendar({symbol:'600000',asOf:now});
 const end=calendar.tradeDates.indexOf(day);
 if(calendar.status!=='available'||end<0||!calendar.tradeDates[end+1])throw Error('缺少交易日历');
 const result={inventory,next:calendar.tradeDates[end+1],copied:0,notDirect:0,calendarGap:0,bySource:{}};
 const tmp=fs.mkdtempSync(out+'.stage-');
 let published=false;
 try{
  for(const [code,{dir,k}] of selectedFiles){
   if(k.sessionClose||k.historicalOnly||!completedHistory(k,code,k.src,day,now)){
    result.notDirect++;continue;
   }
   if(k.rows.some((r,i)=>r.date!==calendar.tradeDates[end+1-k.rows.length+i])){
    result.calendarGap++;continue;
   }
   const name=code+'.json',file=path.join(tmp,name);
   fs.copyFileSync(path.join(dir,name),file,fs.constants.COPYFILE_EXCL);
   const copied=readBoundedJson(file,{maxBytes:2*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true});
   if(JSON.stringify(copied)!==JSON.stringify(k))throw Error('原件已变化');
   result.copied++;
   result.bySource[k.src]=(result.bySource[k.src]||0)+1;
  }
  if(!result.copied||fs.lstatSync(out,{throwIfNoEntry:false}))throw Error('无可用原件或目标已存在');
  fs.renameSync(tmp,out);published=true;
  return result;
 }finally{if(!published)fs.rmSync(tmp,{recursive:true,force:true});}
}
module.exports={prescreen,prepare,completedHistory,stagePrior};
async function collectTurnover(directory,day,dest,...symbols){
 const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
 const context=require('../src/core/local-close-breadth').localReviewContext(state,directory);
 if(!context||!symbols.length||symbols.length>50||new Set(symbols).size!==symbols.length)throw Error('请提供收盘名册和 1 至 50 个冲突代码');
 return require('../src/core/close-turnover-check').collect(dest,day,context.rosterCodes,symbols);
}
const sharedDirs=scope=>scope==='eligible'?(process.env.V6_CLOSE_HISTORY_DIR||'').split(path.delimiter).filter(Boolean):[];
// --batch LIMIT DIRECTORY DAY DEST PROVIDER [SCOPE] [EXCHANGE_ROSTER_DIR] is one resumable pass.
if(require.main===module)(process.argv[2]==='--stage-prior'?
 stagePrior(process.argv[3],process.argv[4],sharedDirs('eligible'),process.argv[5]):
 process.argv[2]==='--batch'?
 prepare(process.argv[4],process.argv[5],process.argv[6],process.argv[7],process.argv[8],undefined,false,Number(process.argv[3]),sharedDirs(process.argv[8]),null,process.argv[9]):
 process.argv[2]==='--inspect'?
 prepare(process.argv[3],process.argv[4],process.argv[5],process.argv[6],process.argv[7],{},true,null,sharedDirs(process.argv[7]),null,process.argv[8]):
 process.argv[2]==='--context'?
 require('../src/core/close-stock-context').collectContext(...process.argv.slice(3)):
 process.argv[2]==='--turnover'?collectTurnover(...process.argv.slice(3)):
 process.argv[2]==='--index' ?
 require('../src/core/close-shanghai-index').collectIndex(process.argv[3],process.argv[4]).then(x=>({
  symbol:x.symbol,receivedAt:x.retrievedAt,bars:x.records.length,day:x.records.at(-1).tradeDate,sha256:x.rawHash
 })) : prepare(...process.argv.slice(2))).then(r=>{
 console.log(r);if(r.paused||r.missing)process.exitCode=2;
}).catch(e=>{console.error(e.message);process.exitCode=1;});
