'use strict';

// Read-only chart projection. A closed minute is not a closed session, a
// current quote or a training sample. Never publish these rows to the archive.
const path=require('node:path');
const fs=require('node:fs');
const {isDeepStrictEqual}=require('node:util');
const {privateRoot}=require('../core/research-workspace-store');
const {createHash}=require('node:crypto');
const {knownOnMarketDay,assessDailyBarFinality}=require('../core/a-share-calendar');
const {readBoundedJson,readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {buildBank,buildBaoStockMinuteBank}=require('../core/six-photo-backups');
const {negativeQuoteDeclaration}=require('../core/quote-observation-view');
const {assessDailyTurnoverBar}=require('../core/daily-turnover-sanity');
const {createResearchRequest,requestResearchBytes}=require('../core/research-curl-bytes');
const {stockMinutePlans}=require('./shortline-quote-fallback');
const {minuteEnd}=require('./shortline-minute-archive');

const digest=raw=>createHash('sha256').update(raw).digest('hex');
const stamp=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
const statusFlags={sessionMode:'intraday',completeForScope:false,canTrade:false,canNotify:false,canTrain:false,verifiedLive:false};
const marketSecid=code=>(code.startsWith('6')?'1.':'0.')+code;
const config=name=>readBoundedJson(path.join(__dirname,'../../config',name),{maxBytes:256*1024,localOnly:true});
const sdkColumns='date,time,code,open,high,low,close,volume,amount,adjustflag'.split(',');
const nameKey=s=>typeof s==='string'?s.replace(/\s/g,'').toUpperCase():'';
function check(ok){if(!ok)throw Error('盘中分钟原始证据待核验');}

// Read the same operator policy at admission, at actual dispatch under the
// shared governor, and again on return. Registries never confer entitlement.
function permissions(){
 const catalog=config('data-source-catalog.json'),registry=config('data-source-registry-2026.json');
 check(catalog.schemaVersion===1&&catalog.scope==='private-research'&&registry.schemaVersion===1&&
   registry.scope==='source-discovery-and-research-governance');
 return ['baostock','eastmoney','tencent'].filter(id=>{
  const local=id==='baostock',rows=catalog.sources.filter(x=>x?.id===id),refs=registry.sources.filter(x=>x?.id===id);
  return rows.length===1&&rows[0].upstream===id&&rows[0].adapter===(local?'optional-python':'public-quotes')&&
    rows[0].access==='enabled-private-research'&&refs.length===1&&refs[0].upstreamGroup===id&&
    refs[0].access==='guarded-research'&&(local||process.env.V6_LOCAL_READONLY_MARKET!=='1'&&process.env.V6_ISOLATED_BOOT_SMOKE!=='1');
 });
}
function checkEnvelope(row,code,day,provider){
 for(const r of [row,row?.quality,row?.integrity]){
  if(r==null)continue;
  check(!negativeQuoteDeclaration(r)&&r.canTrade!==true&&r.verifiedLive!==true&&!['sourceConflict','conflict','quoteConflict','quoteSourceConflict','withdrawn','retracted',
   'revoked','invalidated','superseded','expired','mock','fixture','volumeUnitConflict','adjusted'].some(k=>r[k]!=null&&r[k]!==false));
  for(const [k,want] of Object.entries({provider,upstream:provider,source:provider,quoteSource:provider,
   quoteProvider:provider,secid:marketSecid(code),symbol:code,
   tradeDate:day,priceBasis:'unadjusted',amountUnit:'CNY',volumeUnit:provider==='baostock'?'shares':'lots'}))
   check(r[k]==null||r[k]===want);
 }
}
function coverage(day,now,step){
 let expectedBars=0,nextCloseAt=null;
 for(const t of ['09:30','13:00']){
  const start=Date.parse(day+'T'+t+':00+08:00');
  const n=Math.max(0,Math.min(120/step,Math.floor((now-start)/(60000*step))));
  expectedBars+=n;
  if(n<120/step&&nextCloseAt===null)nextCloseAt=start+(n+1)*60000*step;
 }
 return {expectedBars,nextCloseAt};
}
function packet(scope,{rows,receivedAt,source,period,rawHash,startedAt=receivedAt}){
 const {code,day,name}=scope,secid=marketSecid(code);
 check(knownOnMarketDay(receivedAt,day,scope.now)&&startedAt<=receivedAt);
 const base={code,secid,source,period,rawHash,priceBasis:'unadjusted',volumeUnit:'shares'};
 const minuteBars=[];let last=0;
 for(const row of rows){
  const sourceAt=minuteEnd(row.date,day,period);
  check(sourceAt>last);
  last=sourceAt;
  // A supplier may include an in-progress row labelled with its future end.
  // Never promote it from a cached packet once the wall clock has advanced.
  if(sourceAt>startedAt)continue;
  const {open,high,low,close,volume,amount}=row;
  if(source!=='V6/tencent')check(['in-range','no-trades'].includes(assessDailyTurnoverBar(row).status));
  minuteBars.push({...base,role:'stock',name,date:row.date,open,high,low,close,volume,
    ...(amount!=null?{amount,amountUnit:'CNY'}:{}),sourceAt,knownAt:receivedAt,availableAt:stamp(receivedAt)});
 }
 if(!minuteBars.length)return null;
 return {...base,day,status:'observed',...statusFlags,receivedAt,through:minuteBars.at(-1).date,
  observedBars:minuteBars.length,...(minuteBars[0].amountUnit?{amountUnit:'CNY'}:{}),minuteBars};
}

// The native collector stores the date, time and exchange-qualified code as
// distinct SDK fields. An unrelated quote refresh can update generatedAt;
// only this source's original observedAt may date the packet.
function fromBank(file,scope,slot){
 if(!file)return null;
 const {code,day,now}=scope;
 const options={maxBytes:slot?256*1024:8*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true};
 const {raw,data,stat}=readBoundedJsonEvidence(file,options);
 check(stat.nlink===1n&&stat.uid===BigInt(process.getuid()));
 if(!slot&&(data.code!==code||data.end!==day))return null;
 const bank=slot?buildBaoStockMinuteBank(data,now):buildBank(data,now);
 const source=bank.sources.find(s=>s.id==='baostock.minute'),origin=data.sources.find(s=>s.id==='baostock.minute');
 check(origin.instrument?.kind==='stock'&&origin.instrument.code===code);
 let rawHash=digest(raw);
 for(const layer of [data,origin,origin.instrument,origin.data])checkEnvelope(layer,code,day,'baostock');
 if(slot){
  const end=minuteEnd(day+' '+slot.slice(0,2)+':'+slot.slice(2),day,'5m');
  const attempt=readBoundedJsonEvidence(file.slice(0,-5)+'.attempt',{...options,maxBytes:1024});
  check(attempt.stat.nlink===1n&&attempt.stat.uid===stat.uid&&isDeepStrictEqual(attempt.data,{code,day,slot,startedAt:data.startedAt})&&
   data.code===code&&data.end===day&&data.slot===slot&&data.rosterHash===scope.rosterHash&&
   data.startedAt>=scope.rosterAt&&knownOnMarketDay(data.startedAt,day,source.observedAt)&&
   data.startedAt>=end&&data.startedAt<end+300000&&knownOnMarketDay(source.observedAt,day,now));
 }
 if(origin.status!=='returned'){
  if(origin.status==='timeout'&&origin.requestAttempted===true&&knownOnMarketDay(origin.observedAt,day,now))
   return {temporaryFailure:slot?'baostock-sdk-worker':'six-photo-receipt',reportedAt:origin.observedAt};
  return null;
 }
 if(slot){
  const worker=Buffer.from(origin.workerBytes,'base64');
  rawHash=digest(worker);
  check(worker.toString('base64')===origin.workerBytes&&rawHash===origin.workerSha256&&
   isDeepStrictEqual(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(worker)),
    {status:'returned',data:origin.data,sdkVersion:origin.sdkVersion}));
 }
 check(bank.status==='research-bank'&&source.status==='research-backup'&&source.instrument.code===code&&
  source.adjustment==='unadjusted-requested'&&source.frequency==='5min'&&source.sdkVersion&&
  origin.requires==='public'&&origin.requestAttempted===true&&origin.data.truncated===false&&
  Array.isArray(origin.data.columns)&&origin.data.columns.length===sdkColumns.length&&
  origin.data.columns.every((key,i)=>key===sdkColumns[i])&&origin.data.records.every(row=>
    Object.keys(row).length===sdkColumns.length&&sdkColumns.every(k=>typeof row[k]==='string')&&
    /^\d+(?:\.0+)?$/.test(row.volume)));
 if(!knownOnMarketDay(source.observedAt,day,now))return null;
 const rows=source.records.filter(r=>r.date===day).map(r=>({...r,date:stamp(r.timestamp)}));
 const result=packet(scope,{rows,period:'5m',source:'V6/baostock',receivedAt:source.observedAt,
  startedAt:slot?data.startedAt:source.observedAt,rawHash});
 if(result)result.rawKind=slot?'baostock-sdk-worker':'six-photo-receipt';
 return result;
}
function localMinutes(scope,localRoot){
 const root=localRoot||process.env.V6_MINUTE_RECEIPT_DIR;let dedicated,failed;
 function ownerDirectory(dir){
  const full=privateRoot(dir);
  if(fs.existsSync(full))check(fs.lstatSync(full).uid===process.getuid());
  return full;
 }
 if(root){
  const folder=ownerDirectory(path.join(ownerDirectory(path.join(ownerDirectory(root),scope.day)),scope.code));
  if(fs.existsSync(folder)){
   const names=fs.readdirSync(folder).filter(f=>/^\d{4}\.json$/.test(f)).sort().reverse();
   check(names.length<=48);
   for(const file of names){
    const result=fromBank(path.join(folder,file),scope,file.slice(0,4));
    // A failed request is not a withdrawal of earlier verified bars. Explicit
    // conflicts and invalid evidence throw, never silently fall back.
    if(result?.temporaryFailure){failed??=result;continue;}
    dedicated=result;break;
   }
  }
 }
 let bank;
 try{if(!localRoot)bank=fromBank(process.env.V6_SIX_PHOTO_FILE,scope);}
 catch(error){if(!dedicated||error.code!=='ENOENT')throw error;}
 if(bank?.temporaryFailure){
  if(!failed||failed.reportedAt<bank.reportedAt)failed=bank;
  bank=null;
 }
 const [latest,prior]=[bank,dedicated].filter(Boolean).sort((a,b)=>b.receivedAt-a.receivedAt);
 if(!latest)return failed;
 check(unchangedPrefix(prior,latest));
 // A timeout does not advance the accepted source/receipt clock.
 return failed?.reportedAt>=latest.receivedAt?{...latest,refreshStatus:'temporary-failure'}:latest;
}
function unchangedPrefix(previous,next){
 if(!previous)return true;
 if(next.receivedAt<previous.receivedAt||next.through<previous.through||
    next.receivedAt===previous.receivedAt&&next.through!==previous.through)return false;
 if(previous.period!==next.period){
  // Compare the complete shared interval, not just two matching closing ticks.
  // A coarser replacement cannot prove an incomplete earlier 5-minute group.
  const [fine,coarse]=previous.period==='1m'?[previous,next]:[next,previous];
  const byEnd=new Map(fine.minuteBars.map(row=>[row.sourceAt,row]));
  const overlap=coarse.minuteBars.filter(row=>row.date<=previous.through);
  if(!overlap.length||fine===previous&&overlap.length*5!==byEnd.size)return false;
  return overlap.every(bar=>{
   const rows=Array.from({length:5},(_,i)=>byEnd.get(bar.sourceAt-(4-i)*60000));
   return rows.every(Boolean)&&rows[0].open===bar.open&&rows[4].close===bar.close&&
    Math.max(...rows.map(r=>r.high))===bar.high&&Math.min(...rows.map(r=>r.low))===bar.low&&
    rows.reduce((v,r)=>v+r.volume,0)===bar.volume&&
    (bar.amount==null||rows.some(r=>r.amount==null)||Math.abs(rows.reduce((v,r)=>v+r.amount,0)-bar.amount)<0.005);
  });
 }
 const current=new Map(next.minuteBars.map(row=>[row.date,row]));
 return previous.minuteBars.every(bar=>{
  const row=current.get(bar.date);
  return row&&['open','high','low','close','volume'].every(k=>row[k]===bar[k])&&
   (row.amount==null||bar.amount==null||row.amount===bar.amount);
 });
}

function identity(roster,code,day,now){
 if(roster?.day!==day||roster.identity?.verifiedMembership!==true||roster.changes?.status==='differences-pending'||
    !knownOnMarketDay(roster.receivedAt,day,now)||!roster.codes?.has(code)||!nameKey(roster.names?.get(code))||
    !/^[a-f0-9]{64}$/.test(roster.sha256))return null;
 return [roster.sha256,roster.receivedAt,roster.names.get(code)].join('/');
}

function createSessionMinutes({session,sample,run,historyRange,intraday}){
 const {rosterFor,primary,authority,capitalOf,request=requestResearchBytes,requestGovernor}=intraday;
 const send=createResearchRequest(request,requestResearchBytes,requestGovernor);
 const accepted=new Map();
 async function retrieve(scope,plans,valid){
  const signal=AbortSignal.timeout(4500);let temporaryOnly=true;
  for(const {target,provider,step,parse} of plans){
   if(signal.aborted)break;
   const startedAt=valid();
   let response,wireAt;
   try{
    response=await send(target,{timeoutMs:1800,processTimeoutMs:2500,maxBytes:600000,signal,
      beforeStart(){wireAt=valid();return {};}});
   }catch(error){
    const status=error.response?.status??error.status;
    if(status===401||status===403||error.code==='MARKET_RESTRICTED')throw error;
    if(!signal.aborted&&![408,502,503,504].includes(status)&&
       ![6,7,18,28,52,55,56,'ETIMEDOUT','ECONNRESET','EAI_AGAIN','ECONNREFUSED'].includes(error.code))temporaryOnly=false;
    continue;
   }
   const receivedAt=valid(),raw=response.raw;
   check(!signal.aborted&&wireAt>=startedAt&&receivedAt>=wireAt&&response.status===200&&response.ok!==false&&
    !response.redirected&&response.type!=='opaqueredirect'&&(!response.url||response.url===target)&&
    Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=600000);
   const text=raw.toString('utf8');
   check(Buffer.from(text,'utf8').equals(raw));
   const verify=layer=>checkEnvelope(layer,scope.code,scope.day,provider);
   verify(response);verify(JSON.parse(text));
   const {rows,name}=parse(text,verify);
   check(nameKey(name)===nameKey(scope.name));
   const data=packet({...scope,now:receivedAt},{rows,period:step+'m',source:'V6/'+provider,
    receivedAt,startedAt:wireAt,rawHash:digest(raw)});
   if(data)return {...data,rawKind:'vendor-response'};
   temporaryOnly=false;
  }
  return temporaryOnly?{temporaryFailure:'vendor-response'}:null;
 }
 return async function read(code,day,now,authorized,localOnly=false){
  const receiptKey=day+'/'+code;
  const empty=(status,more)=>{
   // An explicit rejection or withdrawal must outlive a subsequent timeout.
   if(accepted.has(receiptKey)&&status!=='busy')accepted.get(receiptKey).reusable=false;
   return {code,day,...statusFlags,status,minuteBars:[],...more};
  };
  try{
   const modeAllowed=()=>localOnly===true?
    primary()===false&&process.env.V6_LOCAL_READONLY_MARKET==='1'&&process.env.V6_ISOLATED_BOOT_SMOKE!=='1'&&
      typeof intraday.localArchive==='string'&&path.isAbsolute(intraday.localArchive):
    localOnly===false&&primary()===true;
   if(authorized?.()!==true||!modeAllowed())return empty('minute-not-authorized');
   const roster=rosterFor(day),key=identity(roster,code,day,now);
   if(!key)return empty('minute-identity-unverified');
   const scope={code,day,now,name:roster.names.get(code),rosterHash:roster.sha256,rosterAt:roster.receivedAt};
   const role=authority(),allowed=permissions();
   if(!allowed.length)return empty('minute-not-authorized');
   const plans=localOnly?[]:stockMinutePlans(marketSecid(code),day).filter(p=>allowed.includes(p.provider));
   const step=plans.length?1:5,grid=coverage(day,now,step);
   if(!grid.expectedBars)return empty('waiting-interval',grid);
   const valid=()=>{
    const at=sample();
    check(at!==null&&at>=now&&assessDailyBarFinality(day,{now:at,observedAt:at}).status==='intraday-unfinished'&&
     session(day)===true&&modeAllowed()&&authorized()===true&&authority()===role&&
     identity(rosterFor(day),code,day,at)===key&&permissions().join()===allowed.join());
    return at;
   };
   const scopeKey=JSON.stringify([key,role,allowed,localOnly,localOnly?intraday.localArchive:process.env.V6_MINUTE_RECEIPT_DIR,localOnly?null:process.env.V6_SIX_PHOTO_FILE]);
   let data=allowed.includes('baostock')?localMinutes(scope,localOnly?intraday.localArchive:null):null;
   if((!data||data.temporaryFailure)&&plans.length){
    const work=()=>retrieve(scope,plans,valid);
    data=await run(['intraday',day,code,key,role,allowed.join()].join('/'),now,work);
    if(data?.status==='busy')return empty('busy');
   }
   const finished=valid(),prior=accepted.get(receiptKey),retained=!!data?.temporaryFailure;
   if(retained){
    // Reuse only the original, same-source receipt after an explicit transport
    // failure. No re-stamping and no reuse across a denial or identity change.
    data=prior?.reusable&&prior.scopeKey===scopeKey&&data.temporaryFailure===prior.packet.rawKind&&
     knownOnMarketDay(prior.packet.receivedAt,day,data.reportedAt??finished)?prior.packet:null;
   }
   if(!data)return empty('minute-source-unavailable',{...coverage(day,finished,step),historyRange:historyRange(code,day,finished)});
   const {expectedBars,nextCloseAt}=coverage(day,finished,parseInt(data.period,10));
   if(data.refreshStatus&&prior&&!prior.reusable||!unchangedPrefix(prior?.packet,data))return empty('disputed-session');
   if(accepted.size>=64&&!accepted.has(receiptKey))accepted.delete(accepted.keys().next().value);
   accepted.set(receiptKey,{packet:structuredClone(data),scopeKey,reusable:true});
   const capital=capitalOf?.(roster,code,day,finished);
   return {...data,checkedAt:finished,expectedBars,nextCloseAt,gapBars:expectedBars-data.observedBars,
    ...(retained?{refreshStatus:'temporary-failure'}:{}),...(capital?{capital}:{})};
  }catch{return empty('unavailable');}
 };
}
module.exports={createSessionMinutes};
