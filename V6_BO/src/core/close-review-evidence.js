'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

const {requestResearchBytes}=require('./research-curl-bytes');
const {fetchReviewLimitPool}=require('./public-market-context');
const {normalizeDay,normalizeReasonEvidence,reasonMatchesDay}=require('./limit-reason-evidence');
const {normalizeSeat}=require('./lhb-evidence');
const height=row=>Number.isSafeInteger(row.consecutiveLimits)&&row.consecutiveLimits>0?row.consecutiveLimits:null;

function summarizePromotion(sealed,previous){
 if(!completePool(sealed,sealed?.tradeDate)||!completePool(previous,previous?.tradeDate)||!samePoolScope(sealed,previous)||previous.tradeDate>=sealed.tradeDate||
    sealed.records.some(row=>height(row)===null)||previous.records.some(row=>height(row)===null))return null;
 const today=new Map(sealed.records.map(row=>[row.symbol,row]));
 const stages=new Map();
 const failed=[];
 for(const row of previous.records){
  const level=height(row),current=today.get(row.symbol);
  const stage=stages.get(level)||{level,total:0,promoted:0};
  stage.total++;
  if(current&&height(current)===level+1)stage.promoted++;
  else if(level>=2)failed.push({code:row.symbol,name:row.name,level});
  stages.set(level,stage);
 }
 return {previousDay:previous.tradeDate,stages:[...stages.values()].sort((a,b)=>b.level-a.level),failed};
}

function seatFrom(row,day){
 const s=normalizeSeat(row,day);
 if(!s)return null;
 const {code,name,dept,reason,net}=s;
 const category=/机构专用/.test(dept)?'机构专用':/股通专用/.test(dept)?'互联互通':'营业部';
 return {code,name,dept,category,net,reason};
}

async function northTurnover(day,get){
 // Eastmoney's DEAL_AMT is in CNY millions. Type 001 is Shanghai;
 // type 003 is Shenzhen. Never use net flow or quota fields here.
 const fetch=async type=>{
  const params=new URLSearchParams({reportName:'RPT_MUTUAL_DEAL_HISTORY',columns:'MUTUAL_TYPE,TRADE_DATE,DEAL_AMT',
   sortColumns:'TRADE_DATE',sortTypes:'-1',pageSize:'8',pageNumber:'1',filter:'(MUTUAL_TYPE="'+type+'")'});
  const data=await get('https://datacenter-web.eastmoney.com/api/data/v1/get?'+params,8500);
  const candidates=Array.isArray(data?.result?.data)?data.result.data.filter(item=>item?.MUTUAL_TYPE===type&&normalizeDay(String(item.TRADE_DATE).slice(0,10))===day):[];
  const row=candidates.length===1?candidates[0]:null;
  return row&&!poolBad(row)&&typeof row.DEAL_AMT==='number'&&Number.isFinite(row.DEAL_AMT)&&row.DEAL_AMT>=0?row.DEAL_AMT:null;
 };
 const [sh,sz]=await Promise.all([fetch('001'),fetch('003')]);
 return sh===null||sz===null?null:(sh+sz)*1e6;
}

function marketTurnover(rows,day){
 const close=Date.parse(day+'T15:00:00+08:00');
 const end=Date.parse(day+'T23:59:59+08:00');
 if(!Array.isArray(rows)||normalizeDay(day)!==day||!Number.isSafeInteger(close)||!Number.isSafeInteger(end))return null;
 const parts=['1.000001','0.399001'].map(code=>{
  // A contradictory second receipt for the same exchange/date is not a
  // second market; never choose whichever response happened to be first.
  const matches=rows.filter(row=>row?.code===code&&row.tradeDate===day),row=matches.length===1?matches[0]:null;
  return row&&!poolBad(row)&&(row.symbol==null||row.symbol===code)&&Number.isSafeInteger(row.quoteAt)&&row.quoteAt>=close&&row.quoteAt<=end&&
   Number.isSafeInteger(row.turnoverAmountYuan)&&row.turnoverAmountYuan>0?row:null;
 });
 const total=parts.every(Boolean)?parts.reduce((sum,row)=>sum+row.turnoverAmountYuan,0):null;
 return Number.isSafeInteger(total)?total:null;
}

function reasonFromF10(html,day){
 const hits=[];
 for(const row of String(html).split(/<tr\b/i)){
  const content=row.split(/<\/tr\s*>/i)[0];
  if(!content.includes('异动提醒')||!content.includes('触及涨停'))continue;
  const date=content.match(/(?:[?&]|&amp;)w=(\d{4}-\d{2}-\d{2})(?:%|[&"'])/i)?.[1]||
   content.match(/<td\b[^>]*>\s*(\d{4}-\d{2}-\d{2})\s*<\/td>/i)?.[1];
  if(date!==day)continue;
  const text=content.match(/分析或为[：:]\s*([^<>]{1,180})/)?.[1]?.trim();
  if(text)hits.push(text.replaceAll('&amp;','&').replaceAll('&nbsp;',' ').trim());
 }
 const unique=[...new Set(hits)];
 return unique.length===1?unique[0]:null;
}

function thsDailyBrief(html,day,knownAt){
 if(normalizeDay(day)!==day||!Number.isSafeInteger(knownAt)||knownAt<Date.parse(day+'T15:00:00+08:00'))return null;
 const packet=String(html);
 // The page first sets a static default, then assigns its actual session.
 const date=[...packet.matchAll(/\bGlobal\.date\s*=\s*["'](\d{8})["']/g)].at(-1)?.[1];
 if(normalizeDay(date)!==day||!packet.includes('复盘必读'))return null;
 const block=id=>{
  const value=packet.match(new RegExp('<div\\s+id=["\']block_'+id+'["\'][^>]*>([\\s\\S]{1,3500}?)<\\/div>','i'))?.[1]||'';
  return value.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
 };
 const summary=block(1887),focus=block(1890);
 if(!summary||!/(?:收盘|收报|收涨|收跌)/.test(summary))return null;
 return {day,knownAt,source:'同花顺每日复盘',summary:summary.slice(0,220),
  themes:[...new Set(focus.split(/[、，,；;]/).map(s=>s.trim()).filter(s=>s&&s.length<=36))].slice(0,12),
  url:'https://stock.10jqka.com.cn/fupan/'+date+'.shtml'};
}
async function fetchThsDailyBrief(day,clock=Date.now){
 if(normalizeDay(day)!==day)return null;
 const root='https://stock.10jqka.com.cn/fupan/';
 for(const url of [root+day.replaceAll('-','')+'.shtml',root]){
  try{
   const response=await requestResearchBytes(url,{timeoutMs:5500,maxBytes:512*1024});
   const encoding=/charset\s*=\s*["']?utf-8/i.test(response.raw.subarray(0,4096).toString('ascii'))?'utf-8':'gbk';
   const brief=thsDailyBrief(new TextDecoder(encoding).decode(response.raw),day,clock());
   if(brief)return brief;
  }catch(error){if(error?.code==='MARKET_RESTRICTED')break;}
 }
 return null;
}

async function fetchF10Reason(code,day){
 if(!/^\d{6}$/.test(code))return null;
 const url='https://basic.10jqka.com.cn/'+code+'/event.html';
 const result=await requestResearchBytes(url,{timeoutMs:4500,maxBytes:1024*1024});
 const charset=/charset\s*=\s*["']?utf-8/i.test(result.raw.subarray(0,4096).toString('ascii'))?'utf-8':'gbk';
 const text=reasonFromF10(new TextDecoder(charset).decode(result.raw),day);
 return text?{code,text,source:'同花顺 F10',url}:null;
}

const retryInterval=2*60000;
const readyInterval=5*60000;
const keepSessions=4;
const maxStoreBytes=8*1024*1024;
const poolMatches=(pool,day)=>Boolean(day&&normalizeDay(day)===day&&pool?.tradeDate===day&&Array.isArray(pool.records)&&pool.records.length<=10000);
const invalidPoolFlags=['sourceConflict','quoteSourceConflict','conflict','synthetic','simulated','mock','fixture','retracted','withdrawn','revoked','invalidated','superseded','expired'];
const invalidPoolClocks=['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt'];
const invalidPoolState=/^(?:unknown|partial-evidence|conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired|unavailable|simulat(?:ed|ion)|synthetic|mock|fixture)$/i;
const badPoolDeclaration=row=>!!row&&typeof row==='object'&&(
 invalidPoolFlags.some(k=>Object.hasOwn(row,k)&&row[k]!==false)||
 ['status','evidenceStatus'].some(k=>typeof row[k]==='string'&&invalidPoolState.test(row[k].trim()))||
 invalidPoolClocks.some(k=>row[k]!=null));
const poolBad=row=>!row||typeof row!=='object'||Array.isArray(row)||badPoolDeclaration(row)||badPoolDeclaration(row.quality)||badPoolDeclaration(row.feed);
// A missing/partial response can fall back to retained evidence. An explicit
// same-session rejection cannot: this is an invalidation, not mere absence.
const rejectedPoolState=/^(?:conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired|simulat(?:ed|ion)|synthetic|mock|fixture)$/i;
const rejectedPoolDeclaration=row=>!!row&&typeof row==='object'&&(
 invalidPoolFlags.some(k=>Object.hasOwn(row,k)&&row[k]!==false)||
 ['status','evidenceStatus'].some(k=>typeof row[k]==='string'&&rejectedPoolState.test(row[k].trim()))||
 invalidPoolClocks.some(k=>row[k]!=null));
const rejectedPoolRow=row=>!!row&&(rejectedPoolDeclaration(row)||rejectedPoolDeclaration(row.quality)||rejectedPoolDeclaration(row.feed));
const explicitlyRejectedPool=(pool,day)=>!!day&&normalizeDay(day)===day&&pool?.tradeDate===day&&(
 rejectedPoolRow(pool)||Array.isArray(pool.records)&&pool.records.length<=10000&&pool.records.some(rejectedPoolRow));
const poolScopeKeys=['source','provider','scope','universeScope','board','universe','universeId','scopeId'];
const poolScopeValid=row=>poolScopeKeys.every(k=>row[k]==null||typeof row[k]==='string'&&row[k].trim().length>0);
const poolRowValid=(row,pool,day)=>!poolBad(row)&&typeof row.symbol==='string'&&/^\d{6}$/.test(row.symbol)&&
 (row.code==null||row.code===row.symbol)&&(row.tradeDate==null||row.tradeDate===day)&&
 poolScopeValid(row)&&poolScopeKeys.every(k=>row[k]==null||pool[k]!=null&&row[k]===pool[k]);
const samePoolScope=(a,b)=>poolScopeKeys.every(k=>a[k]==null&&b[k]==null||a[k]!=null&&a[k]===b[k]);
const completePool=(pool,day)=>poolMatches(pool,day)&&pool.complete===true&&pool.partial!==true&&!poolBad(pool)&&
 poolScopeValid(pool)&&
 Number.isSafeInteger(pool.totalCount)&&pool.totalCount===pool.records.length&&
 (pool.requestedDate==null||pool.requestedDate===day)&&(pool.dateMatched==null||pool.dateMatched===true)&&
 (pool.fetchedCount==null||pool.fetchedCount===pool.records.length)&&(pool.invalidCount==null||pool.invalidCount===0)&&
 Array.from(pool.records).every(row=>poolRowValid(row,pool,day))&&new Set(pool.records.map(row=>row.symbol)).size===pool.records.length;

function promotionPool(pool){
 if(!completePool(pool,normalizeDay(pool?.tradeDate))||pool.records.length>10000)return null;
 const seen=new Set();
 const records=[];
 for(const row of pool.records){
  const symbol=row?.symbol;
  if(!/^\d{6}$/.test(symbol||'')||seen.has(symbol)||height(row)===null)return null;
  seen.add(symbol);
  records.push({symbol,name:typeof row.name==='string'?row.name.slice(0,80):null,consecutiveLimits:height(row)});
 }
 return {tradeDate:pool.tradeDate,complete:true,totalCount:records.length,records,...Object.fromEntries(poolScopeKeys.filter(k=>pool[k]!=null).map(k=>[k,pool[k]]))};
}

function createPromotionStore(file,canPersist){
 let initial=[],rejected=new Set(),archiveReadable=true;
 const key=(day,kind)=>kind+':'+day;
 const validKey=k=>typeof k==='string'&&/^(?:sealed|broken):\d{4}-\d{2}-\d{2}$/.test(k)&&normalizeDay(k.slice(k.indexOf(':')+1))===k.slice(k.indexOf(':')+1);
 if(file){
  try{
   if(fs.statSync(file).size>maxStoreBytes)throw Error('snapshot exceeds size limit');
   const source=JSON.parse(fs.readFileSync(file,'utf8'));
   if(source?.version!==1||!Array.isArray(source.pools)||source.pools.length>keepSessions||
    source.rejected!==undefined&&(!Array.isArray(source.rejected)||source.rejected.length>keepSessions*4||
      source.rejected.some(k=>!validKey(k))||new Set(source.rejected).size!==source.rejected.length))throw Error('unexpected snapshot schema');
   rejected=new Set(source.rejected||[]);
   initial=source.pools.map(promotionPool).filter(p=>p&&!rejected.has(key(p.tradeDate,'sealed')));
  }catch(error){
   if(error.code!=='ENOENT'){
    archiveReadable=false;
    console.warn('[close-review] previous-session snapshot could not be read:',error.message);
   }
  }
 }
 let pools=new Map(initial.map(pool=>[pool.tradeDate,pool]));
 const snapshot=()=>({version:1,pools:[...pools.values()],rejected:[...rejected].sort()});
 let saved=file?JSON.stringify(snapshot()):'';
 function save(){
  if(!file||!archiveReadable||!canPersist())return;
  const next=JSON.stringify(snapshot());
  if(next===saved)return;
  const temp=file+'.'+randomUUID()+'.tmp';
  try{
   fs.mkdirSync(path.dirname(file),{recursive:true});
   fs.writeFileSync(temp,next,{flag:'wx',mode:0o600});
   fs.renameSync(temp,file);
   saved=next;
  }catch(error){
   console.warn('[close-review] previous-session snapshot could not be saved:',error.message);
   try{fs.unlinkSync(temp);}catch{}
  }
 }
 return {
  archiveReadable:()=>archiveReadable,
  get:day=>rejected.has(key(day,'sealed'))?null:pools.get(day)||null,
  isRejected:(day,kind='sealed')=>rejected.has(key(day,kind)),
  reject(day,kind='sealed'){
   if(!['sealed','broken'].includes(kind)||normalizeDay(day)!==day)return;
   rejected.add(key(day,kind));
   if(kind==='sealed')pools.delete(day);
   // Keep both pool kinds for the newest eight rejected sessions.
   const dates=[...new Set([...rejected].map(k=>k.slice(k.indexOf(':')+1)))].sort().reverse();
   for(const d of dates.slice(keepSessions*2))for(const k of ['sealed','broken'])rejected.delete(key(d,k));
   save();
  },
  accept(day,kind){
   if(kind==='broken'&&rejected.delete(key(day,kind)))save();
  },
  remember(...observations){
   for(const observation of observations){
    const pool=promotionPool(observation);
    if(pool){pools.set(pool.tradeDate,pool);rejected.delete(key(pool.tradeDate,'sealed'));}
   }
   pools=new Map([...pools].sort(([a],[b])=>b.localeCompare(a)).slice(0,keepSessions));
   save();
  }
 };
}

function createCloseReviewReader({market,fetchPool=fetchReviewLimitPool,fetchReason=fetchF10Reason,fetchBrief,clock=Date.now,poolFile,reportDirectory,canPersist=()=>true,supplementMs=16000}){
 // Slow optional suppliers cannot hold an already received close pair.
 // Keep unfinished work registered until it settles, even after the caller
 // times out. A later batch must never inherit a late callback or receipt.
 const active=new Set();
 async function supplement(id,load,ms=supplementMs){
  if(active.has(id))throw Error('supplement-pending');
  active.add(id);
  let timer;
  const work=Promise.resolve().then(load).finally(()=>active.delete(id));
  try{
   return await Promise.race([work,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('supplement-timeout')),ms);
   })]);
  }finally{clearTimeout(timer);}
 }
 const previousPools=createPromotionStore(poolFile,canPersist);
 const days=new Map(), pending=new Map();
 function denials(day,previousDay){
  if(!day||normalizeDay(day)!==day)return null;
  const result={day,sealed:previousPools.isRejected(day),broken:previousPools.isRejected(day,'broken'),
   previousSealed:previousPools.isRejected(previousDay),archiveUnavailable:!previousPools.archiveReadable()};
  return result.sealed||result.broken||result.previousSealed||result.archiveUnavailable?result:null;
 }
 function retained(day){
  if(!day||normalizeDay(day)!==day)return null;
  // A retained report is not a new source receipt. A persisted denial must
  // not be bypassed through the separate report cache after a restart.
  const currentRejected=previousPools.isRejected(day)||previousPools.isRejected(day,'broken');
  if(currentRejected)return null;
  const sanitize=report=>{
   if(!report)return report;
   const brokenValid=completePool(report.broken,day),sealedValid=completePool(report.sealed,day);
   const symbols=sealedValid?new Set(report.sealed.records.map(row=>row.symbol)):null;
   const paired=sealedValid&&brokenValid&&samePoolScope(report.sealed,report.broken)&&
    !report.broken.records.some(row=>symbols.has(row.symbol));
   if(!paired)report={...report,sealRate:null,
    broken:report.broken&&!brokenValid?{...report.broken,complete:false,partial:true}:report.broken,
    poolPair:{...report.poolPair,compatible:false,basis:'retained-pair-invalid',quoteTimeVerified:false,canTrade:false}};
   const rejected=denials(day,report.promotion?.previousDay);
   return rejected?{...report,promotion:rejected.previousSealed?null:report.promotion,poolRejections:rejected}:report;
  };
  const memory=days.get(day)?.report;
  if(memory||!reportDirectory)return sanitize(memory||null);
  if(!previousPools.archiveReadable())return null;
  try{
   const file=path.join(reportDirectory,day+'.json');
   const stat=fs.lstatSync(file);if(!stat.isFile()||stat.size>maxStoreBytes)return null;
   const report=JSON.parse(fs.readFileSync(file,'utf8'));
   return report.day===day&&completePool(report.sealed,day)&&Array.isArray(report.reasons)&&Array.isArray(report.seats)?sanitize(report):null;
  }catch{return null;}
 }
 function saveReport(report){
  if(!reportDirectory||!canPersist()||!completePool(report.sealed,report.day))return;
  const file=path.join(reportDirectory,report.day+'.json'),tmp=file+'.'+randomUUID()+'.tmp';
  try{
   const bytes=JSON.stringify(report);if(Buffer.byteLength(bytes)>maxStoreBytes)return;
   fs.mkdirSync(reportDirectory,{recursive:true,mode:0o700});
   fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});fs.renameSync(tmp,file);
  }catch{try{fs.unlinkSync(tmp);}catch{}}
 }
 async function read(day,previousDay,{seatsReady}){
  if(!day||normalizeDay(day)!==day)throw Error('交易日格式无效');
  const key=day+':'+seatsReady;
  if(!days.has(day)){
   const report=retained(day);
   if(report)days.set(day,{key:day+':'+(report.seatsStatus==='observed'),at:0,report});
  }
  const cached=days.get(day);
  const cachedRejected=cached&&(previousPools.isRejected(day)&&cached.report.sealed!=null||
   previousPools.isRejected(day,'broken')&&cached.report.broken!=null||
   previousPools.isRejected(previousDay)&&cached.report.promotion!=null);
  if(cached?.key===key&&!cachedRejected&&clock()-cached.at<(cached.report.retryAfterMs??readyInterval))return cached.report;
  if(pending.has(key))return pending.get(key);
  const task=(async()=>{
   // Reserve the close pair before other Eastmoney jobs. The pool transport
   // prepares a private directory asynchronously; array order alone lets
   // synchronous optional requests occupy the entire shared supplier FIFO.
   const pool=(date,kind)=>Promise.resolve().then(()=>fetchPool(date,kind));
   const [sealedResult,brokenResult]=await Promise.allSettled([pool(day,'sealed'),pool(day,'broken')]);
   const pairReceivedAt=clock();
   const [previousResult]=await Promise.allSettled([previousDay?pool(previousDay,'sealed'):null]);
   const seats=new Map(),deadline=clock()+supplementMs;
   let receivingSeats=true;
   const optional=(name,load)=>supplement(day+':'+name,load);
   const [reasonResult,downResult,northResult,indexResult,seatResult,briefResult]=await Promise.allSettled([
    optional('reasons',()=>market.fetchZtReason(day,{deadline})),
    optional('down',()=>market.fetchDTCount(day.replaceAll('-',''))),
    optional('north',()=>northTurnover(day,market.get)),optional('index',()=>market.fetchIdxRt()),
    seatsReady?optional('seats',()=>market.fetchLhb(day,{deadline,onSeat:raw=>{
     if(!receivingSeats)return;
     const row=seatFrom(raw,day);
     if(row)seats.set(JSON.stringify(row),row);
    }})).finally(()=>{receivingSeats=false;}):null,
    fetchBrief?optional('brief',()=>fetchBrief(day,clock)):null
   ]);
   const result=x=>x.status==='fulfilled'?x.value:null;
   const freshSealed=result(sealedResult),freshBroken=result(brokenResult),freshPrevious=result(previousResult);
   const down=result(downResult);
   const reasons=[];
   for(const [code,row] of result(reasonResult)||[]){
    const normalized=normalizeReasonEvidence(row,{requestedDate:day,receivedAt:clock(),source:'ths'});
    if(/^\d{6}$/.test(code)&&reasonMatchesDay(normalized,day))reasons.push({code,text:normalized.reason,source:'同花顺涨停聚焦'});
   }
   const primaryCount=reasons.length;
   const known=new Set([...reasons,...(days.get(day)?.report?.reasons||[])].map(row=>row.code));
   const priority=(poolMatches(freshSealed,day)&&!poolBad(freshSealed)?freshSealed.records:[]).filter(row=>poolRowValid(row,freshSealed,day)&&!known.has(row.symbol))
    .sort((a,b)=>(height(b)||0)-(height(a)||0)||(b.amountCny||0)-(a.amountCny||0)).slice(0,4);
   const backups=await Promise.allSettled(priority.map(row=>supplement(day+':f10:'+row.symbol,()=>fetchReason(row.symbol,day),Math.min(5000,supplementMs))));
   for(const [i,response] of backups.entries()){
    const row=result(response);
    if(row&&row.code===priority[i].symbol&&typeof row.text==='string'&&row.text.trim()&&row.source==='同花顺 F10'&&
     (row.tradeDate==null||row.tradeDate===day)&&(row.day==null||row.day===day)&&!poolBad(row))reasons.push(row);
   }
   const reasonChannels={primaryCount,f10Count:reasons.length-primaryCount,f10Attempted:priority.length};
   const priorBatch=days.get(day);
   const older=priorBatch?.report;
   const retained=[];
   function recover(field,value){
    if(value!=null)return value;
    if(older?.[field]==null)return null;
    retained.push(field);
    return older[field];
   }
   function choosePool(field,fresh){
    if(explicitlyRejectedPool(fresh,day)){
     previousPools.reject(day,field);
     return null;
    }
    if(completePool(fresh,day)){
     if(field==='broken')previousPools.accept(day,field);
     return fresh;
    }
    if(previousPools.isRejected(day,field))return null;
    if(completePool(older?.[field],day))return recover(field,null);
    // Retain partial diagnostics, but never pass the supplier's rejected
    // completeness declaration to consumers that use it as their gate.
    return poolMatches(fresh,day)?{...fresh,complete:false,partial:true}:null;
   }
   const sealed=choosePool('sealed',freshSealed);
   const broken=choosePool('broken',freshBroken);
   if(explicitlyRejectedPool(freshPrevious,previousDay))previousPools.reject(previousDay);
   const previous=completePool(freshPrevious,previousDay)?freshPrevious:previousPools.get(previousDay);
   previousPools.remember(completePool(freshSealed,day)?freshSealed:null,previous===freshPrevious?freshPrevious:null);
   const sealedCodes=new Set(sealed?.records.map(row=>row.symbol));
   const sealedRetained=retained.includes('sealed'),brokenRetained=retained.includes('broken');
   // Never combine a newly received pool with a different retained batch.
   // If both are retained, the previous pair must itself have been compatible.
   const pairBatch=sealedRetained===brokenRetained&&(!sealedRetained||older?.poolPair?.compatible===true||
    older?.poolPair==null&&typeof older?.sealRate==='number');
   const compatible=completePool(sealed,day)&&completePool(broken,day)&&samePoolScope(sealed,broken)&&pairBatch&&!broken.records.some(row=>sealedCodes.has(row.symbol));
   const touched=compatible?sealed.records.length+broken.records.length:0;
   const freshSeatsStatus=!seatsReady?'pending':!seats.size?'unavailable':seatResult.status==='rejected'?'partial':'observed';
   const keepSeats=older?.seats.length&&freshSeatsStatus!=='observed'&&(older.seatsStatus==='observed'||!seats.size);
   if(keepSeats)retained.push('seats');
   const mergedReasons=new Map(reasons.map(row=>[row.code,row]));
   for(const row of older?.reasons||[]){
    const fresh=mergedReasons.get(row.code);
    if(!fresh||fresh.source==='同花顺 F10'&&row.source==='同花顺涨停聚焦'){
     mergedReasons.set(row.code,row);
     if(!retained.includes('reasons'))retained.push('reasons');
    }
   }
   const promotion=summarizePromotion(sealed,previous);
   if(promotion&&previous!==freshPrevious)retained.push('previousPool');
   const freshDown=normalizeDay(String(down?.qdate||''))===day&&Number.isSafeInteger(down?.tc)&&down.tc>=0?down.tc:null;
   const published=seatsReady||priorBatch?.key===day+':true';
   const preservePublication=!seatsReady&&published;
   const finalSeatsStatus=keepSeats||preservePublication?older.seatsStatus:freshSeatsStatus;
   const missingReasons=sealed?.records.some(row=>!mergedReasons.has(row.symbol));
   const completeNow=compatible&&completePool(freshSealed,day)&&completePool(freshBroken,day)&&freshDown!==null&&
    (!published||finalSeatsStatus==='observed')&&!missingReasons;
   const brief=result(briefResult);
   const freshEvidence=poolMatches(freshSealed,day)||poolMatches(freshBroken,day)||explicitlyRejectedPool(freshSealed,day)||explicitlyRejectedPool(freshBroken,day)||explicitlyRejectedPool(freshPrevious,previousDay)||freshDown!==null||
    reasons.length>0||seats.size>0||brief?.day===day||Number.isFinite(result(northResult))||Number.isFinite(marketTurnover(result(indexResult),day));
   const report={day,poolRejections:denials(day,previousDay),receivedAt:freshEvidence?clock():older?.receivedAt??null,source:'东方财富',thsBrief:recover('thsBrief',brief?.day===day?brief:null),sealed,broken,reasons:[...mergedReasons.values()],reasonChannels,retained,
    retryAfterMs:completeNow?null:retryInterval,northTurnover:recover('northTurnover',result(northResult)),
    marketTurnover:recover('marketTurnover',marketTurnover(result(indexResult),day)),
    sealRate:touched?sealed.records.length/touched:null,
    poolPair:{compatible,basis:!compatible?'incomplete-conflicting-or-mixed-batch':sealedRetained?'retained-same-pair':'same-read-batch',
     originalPairReceivedAt:compatible?sealedRetained?older?.poolPair?.originalPairReceivedAt??older?.receivedAt??null:pairReceivedAt:null,
     quoteTimeVerified:false,canTrade:false},promotion,
    down:recover('down',freshDown),
    seats:keepSeats?older.seats:[...seats.values()].sort((a,b)=>Math.abs(b.net)-Math.abs(a.net)),
    seatsStatus:finalSeatsStatus};
   // A request started before the publication threshold may finish after a
   // published request. Reuse its evidence without reverting the cache phase.
   days.set(day,{key:day+':'+published,at:clock(),report});
   saveReport(report);
   if(days.size>keepSessions)days.delete([...days.keys()].sort()[0]);
   return report;
  })();
  pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
 }
 return Object.assign(read,{retained,denials});
}

module.exports={createCloseReviewReader,summarizePromotion,seatFrom,marketTurnover,reasonFromF10,thsDailyBrief,fetchThsDailyBrief};

// Compare final prices and percentage changes with a separately received
// closing tape. This does not certify the vendor's intraday seal timestamps.
function pairedClosePrices(report,context,day,now=Date.now()){
 const pair=report?.poolPair,at=pair?.originalPairReceivedAt;
 if(context?.breadth?.day!==day||report?.day!==day||report.source!=='东方财富'||
    poolBad(report)||poolBad(pair)||report.poolRejections||pair.compatible!==true||
    !['same-read-batch','retained-same-pair'].includes(pair.basis)||pair.canTrade!==false||
    !Number.isSafeInteger(at)||at<Date.parse(day+'T15:00:00+08:00')||at>now||
    !completePool(report.sealed,day)||!completePool(report.broken,day)||
    !samePoolScope(report.sealed,report.broken))return null;
 const quotes=new Map(Array.from(context.observations(),q=>[q.code,q]));
 const seen=new Set(),items=[];
 for(const kind of ['sealed','broken']){
  const pool=report[kind];
  if(pool.source!=='eastmoney'||pool.unit!=='CNY'||pool.dateMatched!==true||
     pool.status!=='observed-unverified'||pool.requestedDate!==day)return null;
  for(const r of pool.records){
   const q=quotes.get(r.symbol);
   if(!q||seen.has(r.symbol)||q.name!==r.name||q.price!==r.price||q.tradeDate!==day||
      !Number.isFinite(r.changePct)||!Number.isFinite(q.pct)||Math.abs(q.pct-r.changePct)>.011||
      q.quoteSource!=='tencent'||q.canTrade!==false||q.canNotify!==false)return null;
   seen.add(q.code);
   items.push({code:q.code,name:q.name,kind,price:q.price,pct:q.pct,reportedPct:r.changePct,
    quoteAt:q.quoteAt,receivedAt:q.receivedAt});
  }
 }
 const sealed=report.sealed.records.length,broken=report.broken.records.length;
 if(!items.length||report.sealRate!==sealed/items.length)return null;
 return {day,sealed,broken,sealRate:report.sealRate,items,source:'eastmoney+tencent',
  poolReceivedAt:at,knownAt:Math.max(at,context.breadth.knownAt),historicalOnly:true,
  intradayTimeVerified:false,canTrade:false,canNotify:false,decisionUsable:false};
}
module.exports.pairedClosePrices=pairedClosePrices;
module.exports.invalidPoolEvidence=poolBad;

// Only the two dated pools provide sector membership here. The public
// industry label is kept verbatim and never expanded into a full roster.
function datedMainline(report,context,day,compute){
 const pair=pairedClosePrices(report,context,day);
 if(!pair||!pair.sealed)return null;
 const ztPool=[],members=[];
 for(const kind of ['sealed','broken'])for(const row of report[kind].records){
  const sector=row.industry;
  if(typeof sector!=='string'||!sector.trim()||sector==='未知'||sector.length>48||Object.hasOwn(Object.prototype,sector)){
   if(kind==='sealed')return null;
   continue;
  }
  const member={code:row.symbol,name:row.name,sector,kind};
  members.push(member);
  if(kind==='sealed'){
   if(!Number.isSafeInteger(row.consecutiveLimits)||row.consecutiveLimits<1)return null;
   ztPool.push({...member,limitUpCount:row.consecutiveLimits});
  }
 }
 const top=compute({ztPool,ztDay:day,sectors:[]})?.items;
 if(!top?.length)return null;
 return {day,source:'eastmoney+tencent',knownAt:pair.knownAt,sealed:pair.sealed,broken:pair.broken,
  members,top:top.map(({sector,count,maxLb,lbSum})=>({sector,count,maxLb,lbSum,points:2*count+lbSum})),
  historicalOnly:true,fullMarketVerified:false,canTrade:false,canNotify:false};
}
module.exports.datedMainline=datedMainline;
